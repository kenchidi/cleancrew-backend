'use strict';

const { supabase } = require('../config/supabase');
const {
    LIFETIME_FREE_JOBS,
    PLANS,
    CREDIT_CONFIG,
    CREDIT_PACKS,
    isSubscriptionActive
} = require('../config/plans');

async function getUserSubscription(userId, db = supabase) {
    const { data: sub, error } = await db
        .from('subscriptions')
        .select('plan, status, trial_end')
        .eq('user_id', userId)
        .maybeSingle();

    if (error && error.code !== 'PGRST116') {
        throw new Error('Error checking subscription');
    }
    return sub || null;
}

async function getUserPlan(userId, db = supabase) {
    const sub = await getUserSubscription(userId, db);
    if (!sub || !sub.plan) return 'free';
    if (!PLANS[sub.plan]) return 'free';
    if (sub.plan !== 'free' && !isSubscriptionActive(sub)) return 'free';
    return sub.plan;
}

async function getCreditBalance(userId, db = supabase) {
    const { data, error } = await db
        .from('credit_wallets')
        .select('balance')
        .eq('user_id', userId)
        .maybeSingle();

    if (error) {
        console.error('getCreditBalance:', error.message);
        if (/row-level security|RLS/i.test(error.message || '')) return 0;
        throw new Error('Failed to fetch credit balance: ' + error.message);
    }

    return Number(data?.balance || 0);
}

async function ensureCreditWallet(userId, db = supabase) {
    const { data, error } = await db
        .from('credit_wallets')
        .upsert(
            {
                user_id: userId,
                balance: 0,
                updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id', ignoreDuplicates: true }
        )
        .select('user_id, balance')
        .maybeSingle();

    if (error) {
        throw new Error('Failed to create credit wallet: ' + error.message);
    }
    return data;
}

/**
 * Atomically add integer job credits using optimistic CAS (.eq('balance', currentBalance)).
 * De-dupes by purchase reference before mutating the wallet.
 */
async function addCredits(userId, amount, description, reference = null, metadata = {}, db = supabase) {
    amount = Number(amount);
    if (!Number.isInteger(amount) || amount <= 0) {
        throw new Error('Credit amount must be a positive integer');
    }

    await ensureCreditWallet(userId, db);

    if (reference) {
        const { data: existing } = await db
            .from('credit_transactions')
            .select('id, balance_after')
            .eq('type', 'purchase')
            .eq('reference', reference)
            .maybeSingle();

        if (existing) {
            return {
                balance: Number(existing.balance_after || 0),
                amount_added: 0,
                already_processed: true
            };
        }
    }

    let finalBalance = null;
    for (let attempt = 0; attempt < 5; attempt++) {
        const { data: wallet, error: walletError } = await db
            .from('credit_wallets')
            .select('balance')
            .eq('user_id', userId)
            .single();

        if (walletError) {
            throw new Error('Failed to fetch credit wallet: ' + walletError.message);
        }

        const currentBalance = Number(wallet.balance || 0);
        const newBalance = currentBalance + amount;

        const { data: updatedWallet, error: updateError } = await db
            .from('credit_wallets')
            .update({
                balance: newBalance,
                updated_at: new Date().toISOString()
            })
            .eq('user_id', userId)
            .eq('balance', currentBalance)
            .select('balance')
            .maybeSingle();

        if (updateError) {
            throw new Error('Failed to update credit balance: ' + updateError.message);
        }

        if (updatedWallet) {
            finalBalance = Number(updatedWallet.balance);
            break;
        }
    }

    if (finalBalance === null) {
        throw new Error('Concurrent credit wallet update conflict. Please retry.');
    }

    const { error: txError } = await db
        .from('credit_transactions')
        .insert({
            user_id: userId,
            type: 'purchase',
            amount,
            balance_after: finalBalance,
            description,
            reference,
            metadata
        });

    if (txError) {
        if (txError.code === '23505' || /duplicate|unique/i.test(txError.message || '')) {
            // Undo our increment atomically if another request already logged this reference
            for (let r = 0; r < 5; r++) {
                const { data: w } = await db
                    .from('credit_wallets')
                    .select('balance')
                    .eq('user_id', userId)
                    .single();
                if (!w) break;
                const cur = Number(w.balance || 0);
                const next = Math.max(0, cur - amount);
                const { data: rolled } = await db
                    .from('credit_wallets')
                    .update({ balance: next, updated_at: new Date().toISOString() })
                    .eq('user_id', userId)
                    .eq('balance', cur)
                    .select('balance')
                    .maybeSingle();
                if (rolled) break;
            }
            return {
                balance: await getCreditBalance(userId, db),
                amount_added: 0,
                already_processed: true
            };
        }
        console.error('Failed to log credit purchase:', txError.message);
    }

    return {
        balance: finalBalance,
        amount_added: amount,
        already_processed: false
    };
}

/**
 * Grant job credits for a verified Paystack charge.
 * Always computes/verifies job count against server-side ₦200/job & ₦3,000 min rule.
 */
async function fulfillCreditPurchase(userId, reference, meta, paidKobo, db = supabase) {
    meta = meta || {};
    const paid = Number(paidKobo) || 0;
    const minKobo = CREDIT_CONFIG.minTopupNaira * 100;
    const perJobKobo = CREDIT_CONFIG.nairaPerJobTopup * 100;
    const packDef = meta.pack && meta.pack !== 'custom' ? CREDIT_PACKS[meta.pack] : null;

    if (paid < minKobo) {
        return { ok: false, error: `Amount paid is below the minimum ₦${CREDIT_CONFIG.minTopupNaira.toLocaleString()} top-up` };
    }
    if (packDef && paid < packDef.amount) {
        return { ok: false, error: 'Amount paid does not match the selected credit pack' };
    }

    // Derive exact integer job credits from verified paidKobo (₦200 = 20,000 kobo per job)
    const jobs = packDef ? packDef.jobs : Math.floor(paid / perJobKobo);
    if (!jobs || jobs < 1) {
        return { ok: false, error: 'Credit amount could not be calculated' };
    }

    const nairaPaid = Math.round(paid / 100);
    const result = await addCredits(
        userId,
        jobs,
        `Credit top-up: ₦${nairaPaid.toLocaleString()} (${jobs} jobs)`,
        reference,
        { pack: meta.pack || 'custom', jobs, amount_naira: nairaPaid },
        db
    );

    await db
        .from('transactions')
        .update({ status: 'completed' })
        .eq('reference', reference);

    return {
        ok: true,
        amount_added: result.amount_added,
        balance: result.balance,
        already_processed: !!result.already_processed
    };
}

async function consumeCredit(userId, description, resourceId = null, db = supabase) {
    await ensureCreditWallet(userId, db);

    const { data: wallet, error: walletError } = await db
        .from('credit_wallets')
        .select('balance')
        .eq('user_id', userId)
        .single();

    if (walletError) {
        throw new Error('Failed to fetch credit wallet: ' + walletError.message);
    }

    const currentBalance = Number(wallet.balance || 0);
    if (currentBalance < 1) {
        return { success: false, balance: currentBalance, message: 'Insufficient credits' };
    }

    const { data: updatedWallet, error: updateError } = await db
        .from('credit_wallets')
        .update({
            balance: currentBalance - 1,
            updated_at: new Date().toISOString()
        })
        .eq('user_id', userId)
        .eq('balance', currentBalance)
        .gt('balance', 0)
        .select('balance')
        .maybeSingle();

    if (updateError) {
        throw new Error('Failed to consume credit: ' + updateError.message);
    }

    if (!updatedWallet) {
        return {
            success: false,
            balance: await getCreditBalance(userId, db),
            message: 'Credit balance changed. Please try again.'
        };
    }

    const newBalance = Number(updatedWallet.balance);

    const { error: txError } = await db
        .from('credit_transactions')
        .insert({
            user_id: userId,
            type: 'usage',
            amount: -1,
            balance_after: newBalance,
            description,
            metadata: { resource_id: resourceId }
        });

    if (txError) {
        console.error('Failed to log credit usage:', txError.message);
    }

    return { success: true, balance: newBalance };
}

async function checkPlanLimit(userId, type, db = supabase) {
    const planName = await getUserPlan(userId, db);
    const limit = PLANS[planName]?.limits?.[type];

    if (limit === undefined || limit === Infinity) {
        return { allowed: true, limit: Infinity, plan: planName, count: 0 };
    }

    if (type === 'inventory') {
        let credits = 0;
        try {
            credits = await getCreditBalance(userId, db);
        } catch (eCred) {
            credits = 0;
        }
        if (Number(credits) > 0) {
            return { allowed: true, limit: Infinity, plan: planName, count: 0, unlock: 'credits' };
        }
    }

    const isMonthly = (PLANS[planName].monthly || []).includes(type);
    let query;

    if (type === 'whatsapp_messages') {
        query = db
            .from('usage_events')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('action_type', 'whatsapp_sent');
    } else {
        query = db
            .from(type)
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId);
    }

    if (isMonthly) {
        const start = new Date();
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        query = query.gte('created_at', start.toISOString());
    }

    const { count, error: countError } = await query;
    if (countError) {
        if (type === 'whatsapp_messages') {
            return { allowed: true, limit, count: 0, plan: planName };
        }
        throw new Error('Error counting items');
    }

    const currentCount = count || 0;
    if (currentCount >= limit) {
        const period = isMonthly ? ' this month' : '';
        return {
            allowed: false,
            limit,
            count: currentCount,
            plan: planName,
            code: 'LIMIT_REACHED',
            message: type === 'inventory'
                ? `Free accounts can track up to ${limit} inventory items. Top up job credits or go Unlimited to add more.`
                : `You've reached your ${PLANS[planName].name} plan limit of ${limit} ${type.replace(/_/g, ' ')}${period}. Upgrade to Unlimited to add more.`
        };
    }

    return { allowed: true, limit, count: currentCount, plan: planName };
}

async function getLifetimeJobsUsed(userId, db = supabase) {
    const { count, error } = await db
        .from('jobs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);
    if (error) throw error;
    return count || 0;
}

async function getFreeJobsRemaining(userId, db = supabase) {
    const used = await getLifetimeJobsUsed(userId, db);
    return Math.max(0, LIFETIME_FREE_JOBS - used);
}

async function canCreateJob(userId, db = supabase) {
    const [sub, usedLifetime, creditBalance] = await Promise.all([
        getUserSubscription(userId, db),
        getLifetimeJobsUsed(userId, db),
        getCreditBalance(userId, db).catch(() => 0)
    ]);

    const freeLeft = Math.max(0, LIFETIME_FREE_JOBS - usedLifetime);

    if (isSubscriptionActive(sub)) {
        return {
            allowed: true,
            source: 'subscription',
            plan: sub.plan,
            used: usedLifetime,
            free_remaining: freeLeft,
            credits: creditBalance,
            unlimited: true
        };
    }

    if (usedLifetime < LIFETIME_FREE_JOBS) {
        return {
            allowed: true,
            source: 'free',
            plan: 'free',
            remaining: freeLeft,
            limit: LIFETIME_FREE_JOBS,
            used: usedLifetime,
            credits: creditBalance
        };
    }

    if (creditBalance > 0) {
        return {
            allowed: true,
            source: 'credit',
            balance: creditBalance,
            plan: 'free',
            used: usedLifetime,
            free_remaining: 0
        };
    }

    return {
        allowed: false,
        source: 'none',
        plan: 'free',
        used: usedLifetime,
        free_remaining: 0,
        credits: 0,
        message: "You've used all 25 free jobs and have no credits remaining. Top up from ₦3,000 (15 jobs) or go Unlimited (₦7,500/mo)."
    };
}

module.exports = {
    getUserSubscription,
    getUserPlan,
    getCreditBalance,
    ensureCreditWallet,
    addCredits,
    fulfillCreditPurchase,
    consumeCredit,
    checkPlanLimit,
    getLifetimeJobsUsed,
    getFreeJobsRemaining,
    canCreateJob
};
