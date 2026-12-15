'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

const { createApp } = require('../src/app');
const { fulfillCreditPurchase, addCredits, consumeCredit } = require('../src/services/credits');
const { ensureClientFromJob } = require('../src/services/clients');
const { generateInvoicePdfBuffer } = require('../src/services/pdf');
const { hashPinLegacy } = require('../src/routes/settings');

/**
 * Minimal in-memory Supabase query mock supporting the subset of PostgREST operations used by routes/services.
 */
function createMockDb(initial = {}) {
    const tables = {
        subscriptions: [],
        credit_wallets: [],
        credit_transactions: [],
        transactions: [],
        jobs: [],
        clients: [],
        staff: [],
        job_staff: [],
        inventory: [],
        invoices: [],
        payments: [],
        business_settings: [],
        price_lists: [],
        locations: [],
        business_pages: [],
        website_bookings: [],
        invoice_settings: [],
        laundry_pricing: [],
        usage_events: [],
        ...initial
    };
    let idSeq = 1;
    let failNextInsertOn = null;

    function clone(v) {
        return JSON.parse(JSON.stringify(v));
    }

    function applyFilters(rows, filters) {
        return rows.filter((row) =>
            filters.every((f) => {
                if (f.op === 'eq') return String(row[f.col]) === String(f.val);
                if (f.op === 'gt') return Number(row[f.col]) > Number(f.val);
                if (f.op === 'gte') return String(row[f.col] || '') >= String(f.val);
                if (f.op === 'is') return row[f.col] === f.val;
                if (f.op === 'in') return (f.val || []).map(String).includes(String(row[f.col]));
                if (f.op === 'like') return String(row[f.col] || '').startsWith(String(f.val).replace(/%$/, ''));
                if (f.op === 'ilike') return String(row[f.col] || '').toLowerCase() === String(f.val).toLowerCase();
                return true;
            })
        );
    }

    function makeQuery(table) {
        const state = {
            op: 'select',
            filters: [],
            payload: null,
            upsertOpts: null,
            head: false,
            countMode: null,
            orderCol: null,
            orderAsc: true,
            limitN: null,
            singleMode: null
        };

        const q = {
            select(_cols, opts) {
                if (opts && opts.count) state.countMode = opts.count;
                if (opts && opts.head) state.head = true;
                return q;
            },
            insert(payload) {
                state.op = 'insert';
                state.payload = payload;
                return q;
            },
            update(payload) {
                state.op = 'update';
                state.payload = payload;
                return q;
            },
            upsert(payload, opts) {
                state.op = 'upsert';
                state.payload = payload;
                state.upsertOpts = opts || {};
                return q;
            },
            delete() {
                state.op = 'delete';
                return q;
            },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return q; },
            gt(col, val) { state.filters.push({ op: 'gt', col, val }); return q; },
            gte(col, val) { state.filters.push({ op: 'gte', col, val }); return q; },
            is(col, val) { state.filters.push({ op: 'is', col, val }); return q; },
            in(col, val) { state.filters.push({ op: 'in', col, val }); return q; },
            like(col, val) { state.filters.push({ op: 'like', col, val }); return q; },
            ilike(col, val) { state.filters.push({ op: 'ilike', col, val }); return q; },
            order(col, opts) {
                state.orderCol = col;
                state.orderAsc = !(opts && opts.ascending === false);
                return q;
            },
            limit(n) { state.limitN = n; return q; },
            single() { state.singleMode = 'single'; return q; },
            maybeSingle() { state.singleMode = 'maybeSingle'; return q; },
            then(resolve, reject) {
                try {
                    resolve(exec());
                } catch (e) {
                    reject(e);
                }
            }
        };

        function exec() {
            const list = tables[table] || (tables[table] = []);

            if (state.op === 'insert') {
                if (failNextInsertOn && failNextInsertOn.table === table) {
                    const err = failNextInsertOn.error;
                    failNextInsertOn = null;
                    return { data: null, error: err };
                }
                const items = Array.isArray(state.payload) ? state.payload : [state.payload];
                const inserted = [];
                for (const item of items) {
                    if (table === 'credit_transactions' && item.type === 'purchase' && item.reference) {
                        const dup = list.find((r) => r.type === 'purchase' && r.reference === item.reference);
                        if (dup) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
                    }
                    const row = {
                        id: item.id || `${table}_${idSeq++}`,
                        created_at: item.created_at || new Date().toISOString(),
                        ...clone(item)
                    };
                    list.push(row);
                    inserted.push(clone(row));
                }
                if (state.singleMode) return { data: inserted[0] || null, error: null };
                return { data: inserted, error: null };
            }

            if (state.op === 'upsert') {
                const items = Array.isArray(state.payload) ? state.payload : [state.payload];
                const conflictCols = String(state.upsertOpts.onConflict || 'user_id').split(',').map((s) => s.trim());
                const out = [];
                for (const item of items) {
                    const idx = list.findIndex((r) => conflictCols.every((c) => String(r[c]) === String(item[c])));
                    if (idx >= 0) {
                        if (!state.upsertOpts.ignoreDuplicates) {
                            list[idx] = { ...list[idx], ...clone(item) };
                        }
                        out.push(clone(list[idx]));
                    } else {
                        const row = {
                            id: item.id || `${table}_${idSeq++}`,
                            created_at: item.created_at || new Date().toISOString(),
                            ...clone(item)
                        };
                        list.push(row);
                        out.push(clone(row));
                    }
                }
                if (state.singleMode) return { data: out[0] || null, error: null };
                return { data: out, error: null };
            }

            if (state.op === 'update') {
                const matches = applyFilters(list, state.filters);
                matches.forEach((row) => Object.assign(row, clone(state.payload)));
                const out = matches.map(clone);
                if (state.singleMode === 'single' && out.length === 0) {
                    return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
                }
                if (state.singleMode) return { data: out[0] || null, error: null };
                return { data: out, error: null };
            }

            if (state.op === 'delete') {
                const matches = applyFilters(list, state.filters);
                const ids = new Set(matches);
                tables[table] = list.filter((r) => !ids.has(r));
                return { data: matches.map(clone), error: null };
            }

            // select
            let rows = applyFilters(list, state.filters).map(clone);
            if (state.orderCol) {
                rows.sort((a, b) => {
                    const av = String(a[state.orderCol] || '');
                    const bv = String(b[state.orderCol] || '');
                    return state.orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
                });
            }
            const total = rows.length;
            if (state.limitN != null) rows = rows.slice(0, state.limitN);
            if (state.head) return { data: null, count: total, error: null };
            if (state.singleMode === 'single') {
                if (!rows.length) return { data: null, error: { code: 'PGRST116', message: 'No rows' } };
                return { data: rows[0], error: null };
            }
            if (state.singleMode === 'maybeSingle') {
                return { data: rows[0] || null, error: null };
            }
            return { data: rows, count: total, error: null };
        }

        return q;
    }

    return {
        tables,
        from: makeQuery,
        setNextInsertFailure(table, error) {
            failNextInsertOn = { table, error };
        }
    };
}

async function requestApp(app, method, path, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const raw = body != null ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
            const req = http.request({
                hostname: '127.0.0.1',
                port: addr.port,
                path,
                method,
                headers: {
                    ...(raw ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {}),
                    ...headers
                }
            }, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    server.close();
                    let json = null;
                    try { json = JSON.parse(data); } catch (e) {}
                    resolve({ status: res.statusCode, headers: res.headers, body: json, text: data });
                });
            });
            req.on('error', (err) => { server.close(); reject(err); });
            if (raw) req.write(raw);
            req.end();
        });
    });
}

test('fulfillCreditPurchase awards exact flexible integer credits from verified Paystack kobo and deduplicates', async () => {
    const db = createMockDb();
    const userId = 'user-1';

    // Below minimum ₦3,000 rejected
    const tooSmall = await fulfillCreditPurchase(userId, 'ref_small', { pack: 'custom' }, 200000, db);
    assert.equal(tooSmall.ok, false);

    // ₦3,600 (360000 kobo) -> 18 job credits
    const ok1 = await fulfillCreditPurchase(userId, 'ref_3600', { pack: 'custom', jobs: 999 }, 360000, db);
    assert.equal(ok1.ok, true);
    assert.equal(ok1.amount_added, 18);
    assert.equal(ok1.balance, 18);

    // Duplicate reference (webhook + verify firing together) must not double-credit
    const ok2 = await fulfillCreditPurchase(userId, 'ref_3600', { pack: 'custom' }, 360000, db);
    assert.equal(ok2.ok, true);
    assert.equal(ok2.already_processed, true);
    assert.equal(ok2.balance, 18);

    // Concurrent addCredits calls must not lose updates
    await Promise.all([
        addCredits(userId, 5, 'topup A', 'ref_a', {}, db),
        addCredits(userId, 10, 'topup B', 'ref_b', {}, db)
    ]);
    assert.equal(db.tables.credit_wallets[0].balance, 33);

    const consumed = await consumeCredit(userId, 'Test job', null, db);
    assert.equal(consumed.success, true);
    assert.equal(consumed.balance, 32);
});

test('ensureClientFromJob and /api/clients deduplicate strictly by phone, allowing same name with different phones', async () => {
    const db = createMockDb();
    const userId = 'user-1';

    const c1 = await ensureClientFromJob(userId, 'Kaycee', '08133309128', 'Abuja', db);
    assert.equal(c1.name, 'Kaycee');

    // Same phone in +234 format reuses existing Kaycee
    const c1Same = await ensureClientFromJob(userId, 'Kaycee', '+234 813 330 9128', 'Abuja', db);
    assert.equal(c1Same.id, c1.id);
    assert.equal(db.tables.clients.length, 1);

    // Different phone with the SAME name creates a second distinct client
    const c2 = await ensureClientFromJob(userId, 'Kaycee', '08099998888', 'Lagos', db);
    assert.notEqual(c2.id, c1.id);
    assert.equal(db.tables.clients.length, 2);

    // Route-level duplicate phone check returns 409
    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: userId, email: 'a@b.com' }; next(); }
    });
    const dupRes = await requestApp(app, 'POST', '/api/clients', {
        name: 'Another Name',
        phone: '+2348133309128'
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.code, 'DUPLICATE_PHONE');

    const newRes = await requestApp(app, 'POST', '/api/clients', {
        name: 'Kaycee',
        phone: '07011112222',
        location: 'Lekki'
    });
    assert.equal(newRes.status, 200);
    assert.equal(db.tables.clients.length, 3);
});

test('POST /api/jobs refunds credit on insert failure and does not strip details on non-schema error', async () => {
    const jobs25 = Array.from({ length: 25 }, (_, i) => ({ id: `j${i}`, user_id: 'user-1', client: 'C', amount: 1000 }));
    const db = createMockDb({
        jobs: jobs25,
        credit_wallets: [{ user_id: 'user-1', balance: 4 }]
    });
    db.setNextInsertFailure('jobs', { code: '23514', message: 'check constraint violation' });

    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: 'user-1', email: 'a@b.com' }; next(); }
    });

    const res = await requestApp(app, 'POST', '/api/jobs', {
        client: 'Tunde',
        phone: '08012345678',
        mode: 'laundry',
        items: [{ name: 'Shirt', qty: 2, price: 1000 }],
        amount: 2000,
        date: '2026-12-13'
    });
    assert.equal(res.status, 500);
    // Wallet balance should be refunded back to 4
    assert.equal(db.tables.credit_wallets[0].balance, 4);
    assert.equal(db.tables.jobs.length, 25);
});

test('Paystack webhook verifies HMAC-SHA512, initializes flexible credits, and rejects free plan init', async () => {
    const db = createMockDb();
    const secret = 'sk_test_secret_123';
    const app = createApp({
        db,
        paystackSecretKey: secret,
        authenticate: (req, _res, next) => { req.user = { id: 'user-1', email: 'owner@clean.ng' }; next(); },
        fetch: async (_url, opts) => {
            const sent = JSON.parse(opts.body);
            return {
                json: async () => ({
                    status: true,
                    data: { authorization_url: 'https://paystack.test/pay', access_code: 'ac', reference: sent.reference }
                })
            };
        }
    });

    // Reject free plan init
    const freeInit = await requestApp(app, 'POST', '/api/paystack/initialize', { plan: 'free' });
    assert.equal(freeInit.status, 400);

    // Flexible credit init ₦4,000 -> 20 credits
    const flexInit = await requestApp(app, 'POST', '/api/credits/initialize', { amount_naira: 4000 });
    assert.equal(flexInit.status, 200);
    assert.equal(flexInit.body.jobs, 20);
    assert.equal(flexInit.body.amount, 4000);

    // Invalid webhook signature rejected
    const payload = JSON.stringify({
        event: 'charge.success',
        data: {
            reference: flexInit.body.reference,
            amount: 400000,
            metadata: { user_id: 'user-1', type: 'credit_purchase', pack: 'custom', jobs: 20 }
        }
    });
    const badSig = await requestApp(app, 'POST', '/api/paystack/webhook', payload, { 'x-paystack-signature': 'deadbeef' });
    assert.equal(badSig.status, 401);

    // Valid webhook signature fulfills 20 credits
    const sig = crypto.createHmac('sha512', secret).update(Buffer.from(payload)).digest('hex');
    const goodSig = await requestApp(app, 'POST', '/api/paystack/webhook', payload, { 'x-paystack-signature': sig });
    assert.equal(goodSig.status, 200);
    assert.equal(db.tables.credit_wallets[0].balance, 20);
});

test('Owner PIN verifies legacy SHA-256 and upgrades to scrypt, and CORS blocks unknown origins', async () => {
    const db = createMockDb({
        subscriptions: [{
            user_id: 'user-1',
            plan: 'free',
            status: 'active',
            owner_pin_hash: hashPinLegacy('1234'),
            revenue_locked: true
        }]
    });
    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: 'user-1', email: 'owner@clean.ng' }; next(); }
    });

    // Wrong PIN returns 403
    const badPin = await requestApp(app, 'POST', '/api/owner-pin/verify', { pin: '0000' });
    assert.equal(badPin.status, 403);

    // Correct legacy PIN returns 200 and upgrades stored hash to scrypt$
    const goodPin = await requestApp(app, 'POST', '/api/owner-pin/verify', { pin: '1234' });
    assert.equal(goodPin.status, 200);
    assert.equal(goodPin.body.unlocked, true);
    assert.match(db.tables.subscriptions[0].owner_pin_hash, /^scrypt\$/);

    // CORS blocks evil origin and allows cleancrewapp.com
    const blocked = await requestApp(app, 'GET', '/api/health', null, { Origin: 'https://evil.example' });
    assert.equal(blocked.status, 403);
    const allowed = await requestApp(app, 'GET', '/api/health', null, { Origin: 'https://cleancrewapp.com' });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://cleancrewapp.com');
});

test('generateInvoicePdfBuffer produces a valid PDF ArrayBuffer', async () => {
    const buf = await generateInvoicePdfBuffer({
        invoice: {
            id: 'inv-1',
            number: 'CC-INV-2026-0001',
            client: 'Kaycee',
            phone: '08133309128',
            amount: 15000,
            amount_due: 15000,
            amount_paid: 5000,
            status: 'partial',
            date: '2026-12-13',
            service: 'Deep Cleaning'
        },
        settings: {
            business_name: 'Sparkle Clean',
            phone: '08000000000',
            bank_name: 'GTBank',
            account_number: '0123456789'
        }
    });
    const bytes = Buffer.from(buf);
    assert.ok(bytes.length > 500);
    assert.equal(bytes.slice(0, 4).toString('utf8'), '%PDF');
});
