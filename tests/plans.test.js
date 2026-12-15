'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    PLANS,
    CREDIT_CONFIG,
    isSubscriptionActive,
    computeSubscriptionEnd,
    resolveCreditPurchaseInput
} = require('../src/config/plans');
const {
    computePricing,
    computeDueAt,
    sanitizeBusinessSettings,
    sanitizePriceList,
    sanitizeOrderItems
} = require('../src/services/pricing');
const {
    cleanPhoneValue,
    normalizePhoneKey
} = require('../src/services/dbHelpers');
const { supabase, supabaseAuth } = require('../src/config/supabase');

test('supabase DB client and supabaseAuth client are separate instances', () => {
    assert.notStrictEqual(supabase, supabaseAuth);
});

test('PLANS reflects Free (25), Monthly (₦7,500), Annual (₦75,000)', () => {
    assert.equal(PLANS.free.limits.jobs, 25);
    assert.equal(PLANS.monthly.amount, 750000);
    assert.equal(PLANS.monthly.interval, 'month');
    assert.equal(PLANS.annual.amount, 7500000);
    assert.equal(PLANS.annual.interval, 'year');
    assert.equal(CREDIT_CONFIG.nairaPerJobTopup, 200);
    assert.equal(CREDIT_CONFIG.minTopupNaira, 3000);
    assert.equal(CREDIT_CONFIG.minTopupJobs, 15);
});

test('resolveCreditPurchaseInput validates minimum ₦3,000 and multiples of ₦200', () => {
    assert.equal(resolveCreditPurchaseInput({ amount_naira: 2800 }).ok, false);
    assert.equal(resolveCreditPurchaseInput({ amount_naira: 3100 }).ok, false);
    assert.equal(resolveCreditPurchaseInput({ amount_naira: 3000.5 }).ok, false);

    const min = resolveCreditPurchaseInput({ amount_naira: 3000 });
    assert.equal(min.ok, true);
    assert.equal(min.jobs, 15);
    assert.equal(min.amountKobo, 300000);

    const flex = resolveCreditPurchaseInput({ amount_naira: 3600 });
    assert.equal(flex.ok, true);
    assert.equal(flex.jobs, 18);
    assert.equal(flex.amountKobo, 360000);
});

test('subscription expiry & renewal extension work for monthly and annual plans', () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    const monthlyEnd = computeSubscriptionEnd('monthly', null, now);
    const annualEnd = computeSubscriptionEnd('annual', null, now);

    assert.equal(monthlyEnd.slice(0, 10), '2026-07-01');
    assert.equal(annualEnd.slice(0, 10), '2027-06-01');

    // Extending an active subscription adds on top of existing end date
    const extended = computeSubscriptionEnd('monthly', monthlyEnd, now);
    assert.equal(extended.slice(0, 10), '2026-08-01');

    assert.equal(isSubscriptionActive({ plan: 'monthly', status: 'active', trial_end: monthlyEnd }, now.getTime()), true);
    assert.equal(isSubscriptionActive({ plan: 'monthly', status: 'active', trial_end: '2026-05-01T00:00:00.000Z' }, now.getTime()), false);
    assert.equal(isSubscriptionActive({ plan: 'free', status: 'active' }, now.getTime()), false);
});

test('computePricing and computeDueAt calculate laundry totals and turnaround dates accurately', () => {
    const settings = sanitizeBusinessSettings({
        tax: { enabled: true, rate: 10, label: 'VAT' },
        express: { next24_pct: 50, sameday_pct: 100 },
        turnaround: { standard_days: 3, cutoff_time: '14:00', closed_weekdays: [0], holidays: ['2026-06-15'] }
    });

    const p = computePricing({
        subtotal: 1000,
        turnaround: 'next24',
        discount_type: 'fixed',
        discount_value: 200
    }, settings);
    // 1000 + 50% (500) = 1500; -200 = 1300; +10% tax (130) = 1430
    assert.equal(p.express_amount, 500);
    assert.equal(p.discount_amount, 200);
    assert.equal(p.tax_amount, 130);
    assert.equal(p.total, 1430);

    // 2026-06-13 is Saturday, 10:00 Lagos (09:00 UTC): standard_days=3 skips Sun (14th) & holiday Mon (15th)
    const due = computeDueAt(new Date('2026-06-13T09:00:00.000Z'), 'standard', settings);
    assert.equal(due.due_at.slice(0, 10), '2026-06-17');
});

test('sanitizePriceList and sanitizeOrderItems clean invalid entries', () => {
    const list = sanitizePriceList([
        { name: '  Agbada  ', category: 'Native wear', prices: { dry_cleaning: 5000, bad: 100 } },
        { name: 'Agbada', category: 'Other', prices: { wash_iron: 3000 } },
        { name: '   ', prices: { wash_fold: 500 } }
    ]);
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Agbada');
    assert.equal(list[0].prices.dry_cleaning, 5000);
    assert.equal(list[0].prices.wash_iron, 3000);
    assert.equal(list[0].prices.bad, undefined);

    const items = sanitizeOrderItems([{ name: 'Shirt', qty: 3, price: 800, service: 'Iron Only' }]);
    assert.equal(items.length, 1);
    assert.equal(items[0].service, 'iron_only');
});

test('phone cleaning and normalization treats N/A as null and unifies Nigerian formats', () => {
    assert.equal(cleanPhoneValue('N/A'), null);
    assert.equal(cleanPhoneValue('  '), null);
    assert.equal(cleanPhoneValue('08133309128'), '08133309128');

    assert.equal(normalizePhoneKey('08133309128'), '2348133309128');
    assert.equal(normalizePhoneKey('+234 813-330-9128'), '2348133309128');
    assert.equal(normalizePhoneKey('8133309128'), '2348133309128');
    assert.equal(normalizePhoneKey('N/A'), '');
});
