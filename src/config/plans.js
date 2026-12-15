'use strict';

const LIFETIME_FREE_JOBS = 25;

const UNLIMITED_LIMITS = {
    jobs: Infinity,
    clients: Infinity,
    staff: Infinity,
    invoices: Infinity,
    whatsapp_messages: Infinity,
    inventory: Infinity
};

const PLANS = {
    free: {
        amount: 0,
        name: 'Free',
        interval: null,
        features: '25 free jobs (lifetime), 25 clients, 3 staff, 15 invoices/mo, 10 inventory',
        limits: {
            jobs: 25,
            clients: 25,
            staff: 3,
            invoices: 15,
            whatsapp_messages: 30,
            inventory: 10
        },
        monthly: ['jobs', 'invoices', 'whatsapp_messages']
    },
    monthly: {
        amount: 750000, // ₦7,500 in kobo
        name: 'Unlimited Monthly',
        interval: 'month',
        features: 'Unlimited jobs, clients, staff, invoices, WhatsApp & inventory',
        limits: { ...UNLIMITED_LIMITS },
        monthly: []
    },
    annual: {
        amount: 7500000, // ₦75,000 in kobo (12 months for the price of 10)
        name: 'Unlimited Annual',
        interval: 'year',
        features: 'Unlimited jobs, clients, staff, invoices, WhatsApp & inventory (2 months free)',
        limits: { ...UNLIMITED_LIMITS },
        monthly: []
    },
    // Aliases for existing subscriptions & older clients
    starter: {
        amount: 750000,
        name: 'Unlimited Monthly',
        interval: 'month',
        features: 'Unlimited jobs, clients, staff, invoices, WhatsApp & inventory',
        limits: { ...UNLIMITED_LIMITS },
        monthly: []
    },
    unlimited: {
        amount: 750000,
        name: 'Unlimited Monthly',
        interval: 'month',
        features: 'Unlimited jobs, clients, staff, invoices, WhatsApp & inventory',
        limits: { ...UNLIMITED_LIMITS },
        monthly: []
    },
    professional: {
        amount: 1750000,
        name: 'Professional',
        interval: 'month',
        features: 'Unlimited jobs, clients, staff, invoices, WhatsApp & inventory',
        limits: { ...UNLIMITED_LIMITS },
        monthly: []
    },
    enterprise: {
        amount: 3500000,
        name: 'Enterprise',
        interval: 'month',
        features: 'Everything in Professional + team access & advanced reporting',
        limits: { ...UNLIMITED_LIMITS, team_access: true, advanced_reporting: true },
        monthly: []
    }
};

const CREDIT_CONFIG = {
    nairaPerJobTopup: 200,   // ₦200 = 1 job credit
    minTopupNaira: 3000,     // minimum top-up ₦3,000 (15 jobs)
    minTopupJobs: 15,
    stepNaira: 200,
    maxTopupNaira: 10000000,
    freeJobsLifetime: LIFETIME_FREE_JOBS
};

const CREDIT_PACKS = {
    topup:        { name: 'Minimum Top-up', amount: 300000,  jobs: 15,  kind: 'topup', perJobNaira: 200 },
    mini:         { name: 'Minimum Top-up', amount: 300000,  jobs: 15,  kind: 'topup', perJobNaira: 200 },
    starter:      { name: '25 Job Credits', amount: 500000,  jobs: 25,  kind: 'pack',  perJobNaira: 200 },
    growth:       { name: '50 Job Credits', amount: 1000000, jobs: 50,  kind: 'pack',  perJobNaira: 200 },
    scale:        { name: '100 Job Credits', amount: 2000000, jobs: 100, kind: 'pack', perJobNaira: 200 },
    business:     { name: '50 Job Credits', amount: 1000000, jobs: 50,  kind: 'pack',  perJobNaira: 200 },
    professional: { name: '50 Job Credits', amount: 1000000, jobs: 50,  kind: 'pack',  perJobNaira: 200 },
    enterprise:   { name: '100 Job Credits', amount: 2000000, jobs: 100, kind: 'pack', perJobNaira: 200 }
};

function isUnlimitedPlanName(plan) {
    return (
        plan === 'monthly' ||
        plan === 'annual' ||
        plan === 'starter' ||
        plan === 'unlimited' ||
        plan === 'professional' ||
        plan === 'enterprise'
    );
}

function isSubscriptionActive(sub, nowMs = Date.now()) {
    if (!sub || !sub.plan || !isUnlimitedPlanName(sub.plan)) return false;
    const status = sub.status ? String(sub.status).toLowerCase() : 'active';
    if (status !== 'active' && status !== 'trial') return false;
    if (sub.trial_end) {
        const endMs = new Date(sub.trial_end).getTime();
        if (isFinite(endMs) && endMs <= nowMs) return false;
    }
    return true;
}

function computeSubscriptionEnd(plan, existingEndIso, now = new Date()) {
    const planDef = PLANS[plan] || PLANS.monthly;
    const baseMs = Math.max(
        now.getTime(),
        existingEndIso ? (new Date(existingEndIso).getTime() || 0) : 0
    );
    const end = new Date(baseMs);
    if (planDef.interval === 'year') {
        end.setFullYear(end.getFullYear() + 1);
    } else {
        end.setMonth(end.getMonth() + 1);
    }
    return end.toISOString();
}

/**
 * Resolve flexible credit purchase input:
 * - amount_naira / amount: integer >= 3000 in multiples of 200
 * - OR known pack key (mapped to >= ₦3,000)
 */
function resolveCreditPurchaseInput(body) {
    const src = body && typeof body === 'object' ? body : {};
    const rawAmt = src.amount_naira != null ? src.amount_naira : src.amount;
    if (rawAmt !== undefined && rawAmt !== null && rawAmt !== '') {
        const amountNaira = Number(rawAmt);
        if (!Number.isFinite(amountNaira) || !Number.isInteger(amountNaira)) {
            return { ok: false, error: 'Enter a whole Naira amount (e.g. 3000).' };
        }
        if (amountNaira < CREDIT_CONFIG.minTopupNaira) {
            return {
                ok: false,
                error: `Minimum top-up is ₦${CREDIT_CONFIG.minTopupNaira.toLocaleString()} (${CREDIT_CONFIG.minTopupJobs} job credits).`
            };
        }
        if (amountNaira > CREDIT_CONFIG.maxTopupNaira) {
            return { ok: false, error: 'Amount exceeds the single transaction limit.' };
        }
        if (amountNaira % CREDIT_CONFIG.nairaPerJobTopup !== 0) {
            return {
                ok: false,
                error: `Amount must be a multiple of ₦${CREDIT_CONFIG.nairaPerJobTopup} (₦${CREDIT_CONFIG.nairaPerJobTopup} per job credit).`
            };
        }
        const jobs = amountNaira / CREDIT_CONFIG.nairaPerJobTopup;
        return {
            ok: true,
            pack: src.pack && CREDIT_PACKS[src.pack] ? src.pack : 'custom',
            packName: `${jobs} Job Credits`,
            amountNaira,
            amountKobo: amountNaira * 100,
            jobs
        };
    }

    const packKey = String(src.pack || 'topup').toLowerCase();
    const packDef = CREDIT_PACKS[packKey];
    if (!packDef) {
        return {
            ok: false,
            error: `Invalid credit amount or pack. Minimum top-up is ₦${CREDIT_CONFIG.minTopupNaira.toLocaleString()} (${CREDIT_CONFIG.minTopupJobs} jobs).`
        };
    }
    return {
        ok: true,
        pack: packKey,
        packName: packDef.name,
        amountNaira: packDef.amount / 100,
        amountKobo: packDef.amount,
        jobs: packDef.jobs
    };
}

module.exports = {
    LIFETIME_FREE_JOBS,
    PLANS,
    CREDIT_CONFIG,
    CREDIT_PACKS,
    isUnlimitedPlanName,
    isSubscriptionActive,
    computeSubscriptionEnd,
    resolveCreditPurchaseInput
};
