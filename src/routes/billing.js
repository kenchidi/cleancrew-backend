'use strict';

const crypto = require('crypto');
const express = require('express');
const { FRONTEND_URL, PAYSTACK_SECRET_KEY } = require('../config/env');
const { supabase } = require('../config/supabase');
const {
    LIFETIME_FREE_JOBS,
    PLANS,
    CREDIT_CONFIG,
    CREDIT_PACKS,
    isUnlimitedPlanName,
    isSubscriptionActive,
    computeSubscriptionEnd,
    resolveCreditPurchaseInput
} = require('../config/plans');
const { authenticate } = require('../middleware/authenticate');
const {
    getUserSubscription,
    getUserPlan,
    getCreditBalance,
    fulfillCreditPurchase,
    checkPlanLimit,
    getLifetimeJobsUsed
} = require('../services/credits');

async function activateSubscription(userId, plan, reference, db) {
    const existing = await getUserSubscription(userId, db);
    const trialEnd = computeSubscriptionEnd(plan, existing?.trial_end);

    await db
        .from('subscriptions')
        .upsert({
            user_id: userId,
            status: 'active',
            plan,
            trial_end: trialEnd
        });

    if (reference) {
        await db
            .from('transactions')
            .update({ status: 'completed' })
            .eq('reference', reference);
    }

    return trialEnd;
}

function createBillingRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;
    const fetchImpl = deps.fetch || global.fetch;
    const paystackKey = deps.paystackSecretKey !== undefined ? deps.paystackSecretKey : PAYSTACK_SECRET_KEY;

    router.get('/api/subscription/status', authMiddleware, async (req, res) => {
        try {
            const sub = await getUserSubscription(req.user.id, db);
            const activePaid = isSubscriptionActive(sub);
            const plan = activePaid ? sub.plan : 'free';
            res.json({
                status: sub ? (activePaid || plan === 'free' ? (sub.status || 'active') : 'expired') : 'active',
                trial_end: sub?.trial_end || null,
                plan
            });
        } catch (error) {
            console.error('Subscription status error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/credits/balance', authMiddleware, async (req, res) => {
        try {
            const balance = await getCreditBalance(req.user.id, db);
            res.json({ balance });
        } catch (error) {
            console.error('Credit balance error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/credits/transactions', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('credit_transactions')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false })
                .limit(100);
            if (error) throw error;
            res.json(data || []);
        } catch (error) {
            console.error('Credit transactions error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/credits/packs', authMiddleware, (req, res) => {
        const list = ['topup', 'starter', 'growth', 'scale'].map(function (k) {
            const p = CREDIT_PACKS[k];
            return {
                key: k,
                name: p.name,
                jobs: p.jobs,
                amount_naira: p.amount / 100,
                per_job_naira: p.perJobNaira || Math.round((p.amount / 100) / p.jobs),
                kind: p.kind || 'pack'
            };
        });
        res.json({
            packs: list,
            config: {
                naira_per_job_topup: CREDIT_CONFIG.nairaPerJobTopup,
                min_topup_naira: CREDIT_CONFIG.minTopupNaira,
                min_topup_jobs: CREDIT_CONFIG.minTopupJobs,
                step_naira: CREDIT_CONFIG.stepNaira,
                free_jobs_lifetime: CREDIT_CONFIG.freeJobsLifetime
            }
        });
    });

    router.post('/api/credits/initialize', authMiddleware, async (req, res) => {
        try {
            if (!paystackKey) {
                return res.status(500).json({ error: 'Paystack is not configured on the server' });
            }

            const resolved = resolveCreditPurchaseInput(req.body);
            if (!resolved.ok) {
                return res.status(400).json({ error: resolved.error });
            }

            const userId = req.user.id;
            const email = req.user.email;
            const reference = `credit_${userId}_${Date.now()}`;

            const response = await fetchImpl('https://api.paystack.co/transaction/initialize', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${paystackKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email,
                    amount: resolved.amountKobo,
                    currency: 'NGN',
                    reference,
                    callback_url: `${FRONTEND_URL}/dashboard.html?credits=1`,
                    metadata: {
                        user_id: userId,
                        type: 'credit_purchase',
                        pack: resolved.pack,
                        jobs: resolved.jobs,
                        amount_naira: resolved.amountNaira,
                        pack_name: resolved.packName
                    }
                })
            });

            const data = await response.json();
            if (!data.status) {
                console.error('Paystack credit init failed:', data);
                return res.status(400).json({
                    error: data.message || 'Paystack could not start the payment. Check your secret key and that the amount is valid.'
                });
            }

            try {
                await db.from('transactions').insert({
                    user_id: userId,
                    reference,
                    amount: resolved.amountNaira,
                    status: 'pending',
                    type: 'credit_purchase',
                    metadata: { pack: resolved.pack, jobs: resolved.jobs, amount_naira: resolved.amountNaira }
                });
            } catch (txLogErr) {
                console.warn('transactions log skipped:', txLogErr.message || txLogErr);
            }

            res.json({
                authorization_url: data.data.authorization_url,
                access_code: data.data.access_code,
                reference: data.data.reference || reference,
                jobs: resolved.jobs,
                amount: resolved.amountNaira
            });
        } catch (error) {
            console.error('Credit purchase initialize error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/jobs/quota', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const [used, credits, sub] = await Promise.all([
                getLifetimeJobsUsed(userId, db),
                getCreditBalance(userId, db).catch(() => 0),
                getUserSubscription(userId, db)
            ]);
            const freeLeft = Math.max(0, LIFETIME_FREE_JOBS - used);
            const unlimited = isSubscriptionActive(sub);
            const plan = unlimited ? sub.plan : 'free';
            const status = sub && sub.status ? String(sub.status).toLowerCase() : 'free';

            res.json({
                lifetime_free_limit: LIFETIME_FREE_JOBS,
                jobs_used: used,
                free_jobs_remaining: unlimited ? null : freeLeft,
                credits: Number(credits) || 0,
                plan,
                status: unlimited ? status : (sub && sub.plan !== 'free' ? 'expired' : (status || 'free')),
                unlimited: !!unlimited
            });
        } catch (error) {
            console.error('quota error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/paystack/initialize', authMiddleware, async (req, res) => {
        try {
            if (!paystackKey) {
                return res.status(500).json({ error: 'Paystack is not configured on the server' });
            }

            const { plan = 'monthly' } = req.body || {};
            const planData = PLANS[plan];
            if (!planData || plan === 'free' || planData.amount <= 0) {
                return res.status(400).json({ error: 'Invalid paid plan selected' });
            }

            const { email } = req.user;
            const userId = req.user.id;
            const reference = `cleancrew_${userId}_${Date.now()}`;

            const response = await fetchImpl('https://api.paystack.co/transaction/initialize', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${paystackKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email,
                    amount: planData.amount,
                    currency: 'NGN',
                    reference,
                    callback_url: `${FRONTEND_URL}/dashboard.html`,
                    metadata: {
                        user_id: userId,
                        plan,
                        plan_name: planData.name,
                        amount: planData.amount / 100
                    }
                })
            });

            const data = await response.json();
            if (data.status) {
                await db.from('transactions').insert({
                    user_id: userId,
                    reference,
                    amount: planData.amount / 100,
                    plan,
                    status: 'pending'
                });

                return res.json({
                    authorization_url: data.data.authorization_url,
                    reference,
                    plan,
                    amount: planData.amount / 100
                });
            }

            res.status(400).json({ error: data.message });
        } catch (error) {
            console.error('Paystack error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/paystack/verify/:reference', authMiddleware, async (req, res) => {
        try {
            if (!paystackKey) {
                return res.status(500).json({ error: 'Paystack is not configured on the server' });
            }

            const { reference } = req.params;
            if (!/^[A-Za-z0-9_.=\-]{6,200}$/.test(String(reference))) {
                return res.status(400).json({ error: 'Invalid payment reference' });
            }

            const response = await fetchImpl(
                `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
                { headers: { Authorization: `Bearer ${paystackKey}` } }
            );
            const data = await response.json();

            if (!(data && data.status && data.data && data.data.status === 'success')) {
                return res.status(400).json({ error: 'Payment verification failed' });
            }

            const userId = req.user.id;
            const meta = data.data.metadata || {};
            const ownerId = meta.user_id || null;
            const referenceHasUser = String(reference).indexOf(userId) !== -1;
            if ((ownerId && ownerId !== userId) || (!ownerId && !referenceHasUser)) {
                return res.status(403).json({ error: 'This payment does not belong to your account' });
            }

            const paid = Number(data.data.amount) || 0;

            if (meta.type === 'credit_purchase') {
                const credited = await fulfillCreditPurchase(userId, reference, meta, paid, db);
                if (!credited.ok) {
                    return res.status(400).json({ error: credited.error });
                }
                return res.json({
                    success: true,
                    type: 'credit_purchase',
                    message: credited.already_processed
                        ? 'Credits were already added to your account'
                        : `${credited.amount_added} job credits added`,
                    credits_added: credited.amount_added,
                    balance: credited.balance
                });
            }

            const plan = meta.plan;
            const planDef = plan ? PLANS[plan] : null;
            if (planDef && plan !== 'free' && isUnlimitedPlanName(plan) && paid >= planDef.amount) {
                await activateSubscription(userId, plan, reference, db);
                return res.json({
                    success: true,
                    message: 'Subscription activated!'
                });
            }

            return res.status(400).json({ error: 'This payment does not match a plan or credit pack' });
        } catch (error) {
            console.error('Verify error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/paystack/webhook', async (req, res) => {
        try {
            if (!paystackKey) {
                return res.status(503).send('Paystack not configured');
            }

            const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body));
            const expected = crypto
                .createHmac('sha512', paystackKey)
                .update(rawBody)
                .digest('hex');
            const received = String(req.headers['x-paystack-signature'] || '');
            const signatureOk =
                expected.length === received.length &&
                crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));

            if (!signatureOk) {
                return res.status(401).send('Unauthorized');
            }

            const event = req.body;
            if (event && event.event === 'charge.success') {
                const { reference, amount, metadata } = event.data || {};
                const { user_id, plan, type } = metadata || {};

                if (type === 'credit_purchase' && user_id) {
                    const credited = await fulfillCreditPurchase(user_id, reference, metadata || {}, amount, db);
                    if (!credited.ok) {
                        console.error(`Credit purchase not fulfilled (${reference}): ${credited.error}`);
                    } else if (credited.already_processed) {
                        console.log(`ℹ️ Credit purchase already processed: ${reference}`);
                    } else {
                        console.log(`✅ Credits added: ${credited.amount_added} jobs for user ${user_id}`);
                    }
                } else if (user_id && plan && type !== 'credit_purchase' && isUnlimitedPlanName(plan)) {
                    const planDef = PLANS[plan];
                    const paid = Number(amount) || 0;
                    if (planDef && paid >= planDef.amount) {
                        await activateSubscription(user_id, plan, reference, db);
                        console.log(`✅ Subscription activated for user ${user_id} (${plan})`);
                    }
                }
            }

            res.sendStatus(200);
        } catch (error) {
            console.error('Webhook error:', error);
            res.sendStatus(500);
        }
    });

    router.get('/api/usage/limits', authMiddleware, async (req, res) => {
        try {
            const plan = await getUserPlan(req.user.id, db);
            const planDef = PLANS[plan] || PLANS.free;
            const types = ['jobs', 'clients', 'staff', 'invoices', 'inventory'];
            const usage = {};

            for (const type of types) {
                try {
                    const result = await checkPlanLimit(req.user.id, type, db);
                    usage[type] = {
                        used: result.count,
                        limit: result.limit === Infinity ? null : result.limit,
                        allowed: result.allowed
                    };
                } catch (e) {
                    usage[type] = {
                        used: 0,
                        limit: planDef.limits[type] ?? null,
                        allowed: true
                    };
                }
            }

            if (planDef.limits.jobs !== Infinity) {
                const lifetimeUsed = await getLifetimeJobsUsed(req.user.id, db);
                usage.jobs = {
                    used: lifetimeUsed,
                    limit: LIFETIME_FREE_JOBS,
                    allowed: lifetimeUsed < LIFETIME_FREE_JOBS,
                    lifetime: true
                };
            }

            res.json({
                plan,
                plan_name: planDef.name,
                features: planDef.features,
                usage
            });
        } catch (error) {
            console.error('Usage limits error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createBillingRouter };
