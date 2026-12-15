'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');
const { hashPinScrypt } = require('../src/services/audit');
const { findOrderNumberGaps } = require('../src/routes/controls');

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
        audit_logs: [],
        cash_closes: [],
        ...initial
    };
    let idSeq = 1;
    const clone = (v) => JSON.parse(JSON.stringify(v));

    function applyFilters(rows, filters) {
        return rows.filter((row) =>
            filters.every((f) => {
                if (f.op === 'eq') return String(row[f.col]) === String(f.val);
                if (f.op === 'gt') return Number(row[f.col]) > Number(f.val);
                if (f.op === 'gte') return String(row[f.col] || '') >= String(f.val);
                if (f.op === 'lte') return String(row[f.col] || '') <= String(f.val);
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
            orderCol: null,
            orderAsc: true,
            limitN: null,
            singleMode: null
        };
        const q = {
            select(_cols, opts) { if (opts && opts.head) state.head = true; return q; },
            insert(payload) { state.op = 'insert'; state.payload = payload; return q; },
            update(payload) { state.op = 'update'; state.payload = payload; return q; },
            upsert(payload, opts) { state.op = 'upsert'; state.payload = payload; state.upsertOpts = opts || {}; return q; },
            delete() { state.op = 'delete'; return q; },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return q; },
            gt(col, val) { state.filters.push({ op: 'gt', col, val }); return q; },
            gte(col, val) { state.filters.push({ op: 'gte', col, val }); return q; },
            lte(col, val) { state.filters.push({ op: 'lte', col, val }); return q; },
            is(col, val) { state.filters.push({ op: 'is', col, val }); return q; },
            in(col, val) { state.filters.push({ op: 'in', col, val }); return q; },
            like(col, val) { state.filters.push({ op: 'like', col, val }); return q; },
            ilike(col, val) { state.filters.push({ op: 'ilike', col, val }); return q; },
            order(col, opts) { state.orderCol = col; state.orderAsc = !(opts && opts.ascending === false); return q; },
            limit(n) { state.limitN = n; return q; },
            single() { state.singleMode = 'single'; return q; },
            maybeSingle() { state.singleMode = 'maybeSingle'; return q; },
            then(resolve, reject) {
                try { resolve(exec()); } catch (e) { reject(e); }
            }
        };

        function exec() {
            const list = tables[table] || (tables[table] = []);
            if (state.op === 'insert') {
                const items = Array.isArray(state.payload) ? state.payload : [state.payload];
                const inserted = items.map((item) => {
                    const row = { id: item.id || `${table}_${idSeq++}`, created_at: item.created_at || new Date().toISOString(), ...clone(item) };
                    list.push(row);
                    return clone(row);
                });
                return state.singleMode ? { data: inserted[0] || null, error: null } : { data: inserted, error: null };
            }
            if (state.op === 'update') {
                const matches = applyFilters(list, state.filters);
                matches.forEach((row) => Object.assign(row, clone(state.payload)));
                const out = matches.map(clone);
                if (state.singleMode === 'single' && !out.length) return { data: null, error: { code: 'PGRST116', message: 'No rows' } };
                return state.singleMode ? { data: out[0] || null, error: null } : { data: out, error: null };
            }
            if (state.op === 'delete') {
                const matches = applyFilters(list, state.filters);
                const set = new Set(matches);
                tables[table] = list.filter((r) => !set.has(r));
                return { data: matches.map(clone), error: null };
            }
            let rows = applyFilters(list, state.filters).map(clone);
            if (state.orderCol) {
                rows.sort((a, b) => state.orderAsc
                    ? String(a[state.orderCol] || '').localeCompare(String(b[state.orderCol] || ''))
                    : String(b[state.orderCol] || '').localeCompare(String(a[state.orderCol] || '')));
            }
            const total = rows.length;
            if (state.limitN != null) rows = rows.slice(0, state.limitN);
            if (state.head) return { data: null, count: total, error: null };
            if (state.singleMode === 'single') return rows.length ? { data: rows[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'No rows' } };
            if (state.singleMode === 'maybeSingle') return { data: rows[0] || null, error: null };
            return { data: rows, count: total, error: null };
        }
        return q;
    }

    return { tables, from: makeQuery };
}

async function requestApp(app, method, path, body = null) {
    return new Promise((resolve, reject) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const raw = body != null ? JSON.stringify(body) : null;
            const req = http.request({
                hostname: '127.0.0.1',
                port: addr.port,
                path,
                method,
                headers: raw ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {}
            }, (res) => {
                let data = '';
                res.on('data', (c) => { data += c; });
                res.on('end', () => {
                    server.close();
                    let json = null;
                    try { json = JSON.parse(data); } catch (e) {}
                    resolve({ status: res.statusCode, body: json });
                });
            });
            req.on('error', (err) => { server.close(); reject(err); });
            if (raw) req.write(raw);
            req.end();
        });
    });
}

test('Voiding jobs and invoices soft-voids with PIN & reason, logs audit_logs, and preserves rows', async () => {
    const db = createMockDb({
        subscriptions: [{
            user_id: 'owner-1',
            plan: 'free',
            status: 'active',
            owner_pin_hash: hashPinScrypt('2468'),
            revenue_locked: true
        }],
        jobs: [{ id: 'job-1', user_id: 'owner-1', client: 'Ada', amount: 5000, status: 'pending', order_number: 'CC-LAU-2026-0001' }],
        invoices: [{ id: 'inv-1', user_id: 'owner-1', client: 'Ada', amount: 5000, amount_due: 5000, amount_paid: 5000, status: 'paid', number: 'CC-INV-2026-0001' }]
    });
    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: 'owner-1', email: 'owner@clean.ng' }; next(); }
    });

    // Missing reason rejected
    const noReason = await requestApp(app, 'POST', '/api/jobs/job-1/void', { owner_pin: '2468' });
    assert.equal(noReason.status, 400);

    // Missing PIN rejected
    const noPin = await requestApp(app, 'DELETE', '/api/jobs/job-1', { reason: 'Duplicate' });
    assert.equal(noPin.status, 403);
    assert.equal(noPin.body.code, 'PIN_REQUIRED');

    // Correct PIN soft-voids job and leaves revenue_locked = true
    const voidJob = await requestApp(app, 'DELETE', '/api/jobs/job-1', { reason: 'Customer cancelled', owner_pin: '2468' });
    assert.equal(voidJob.status, 200);
    assert.equal(db.tables.jobs.length, 1);
    assert.equal(db.tables.jobs[0].status, 'void');
    assert.equal(db.tables.jobs[0].void_reason, 'Customer cancelled');
    assert.equal(db.tables.subscriptions[0].revenue_locked, true);

    // Invoice void also soft-voids and logs audit
    const voidInv = await requestApp(app, 'POST', '/api/invoices/inv-1/void', { reason: 'Wrong amount', owner_pin: '2468' });
    assert.equal(voidInv.status, 200);
    assert.equal(db.tables.invoices.length, 1);
    assert.equal(db.tables.invoices[0].status, 'void');
    assert.equal(db.tables.audit_logs.length, 2);
});

test('Per-action PIN authorize protects high discounts without unlocking revenue, and logs below-list prices', async () => {
    const db = createMockDb({
        subscriptions: [{
            user_id: 'owner-1',
            plan: 'free',
            status: 'active',
            owner_pin_hash: hashPinScrypt('1357'),
            revenue_locked: true
        }]
    });
    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: 'owner-1', email: 'owner@clean.ng' }; next(); }
    });

    // 25% discount exceeds default 10% limit -> PIN_REQUIRED
    const blocked = await requestApp(app, 'POST', '/api/jobs', {
        client: 'Tunde',
        mode: 'laundry',
        items: [{ name: 'Agbada', qty: 1, price: 3000, list_price: 5000 }],
        subtotal: 3000,
        discount_type: 'percent',
        discount_value: 25,
        date: '2026-12-15'
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PIN_REQUIRED');

    // Authorize PIN -> returns pin_token, keeps revenue_locked = true
    const authRes = await requestApp(app, 'POST', '/api/owner-pin/authorize', { pin: '1357', action: 'discount' });
    assert.equal(authRes.status, 200);
    assert.ok(authRes.body.pin_token);
    assert.equal(db.tables.subscriptions[0].revenue_locked, true);

    // Retry with pin_token succeeds and writes both discount_override and below_list_price audit logs
    const ok = await requestApp(app, 'POST', '/api/jobs', {
        client: 'Tunde',
        mode: 'laundry',
        items: [{ name: 'Agbada', qty: 1, price: 3000, list_price: 5000 }],
        subtotal: 3000,
        discount_type: 'percent',
        discount_value: 25,
        date: '2026-12-15',
        pin_token: authRes.body.pin_token
    });
    assert.equal(ok.status, 200);
    assert.match(String(ok.body.pickup_code), /^\d{4}$/);
    const actions = db.tables.audit_logs.map((a) => a.action);
    assert.ok(actions.includes('discount_override'));
    assert.ok(actions.includes('below_list_price'));
});

test('Pickup code verification, job payments, cash close, and exceptions report work together', async () => {
    const db = createMockDb({
        subscriptions: [{
            user_id: 'owner-1',
            plan: 'free',
            status: 'active',
            owner_pin_hash: hashPinScrypt('9999'),
            revenue_locked: true
        }],
        jobs: [
            {
                id: 'job-a',
                user_id: 'owner-1',
                client: 'Bola',
                amount: 10000,
                amount_paid: 0,
                status: 'completed',
                order_number: 'CC-LAU-2026-0001',
                pickup_code: '4821',
                created_at: new Date().toISOString()
            },
            {
                id: 'job-b',
                user_id: 'owner-1',
                client: 'Chidi',
                amount: 6000,
                amount_paid: 0,
                status: 'collected',
                order_number: 'CC-LAU-2026-0003',
                created_at: new Date().toISOString()
            }
        ]
    });
    const app = createApp({
        db,
        authenticate: (req, _res, next) => { req.user = { id: 'owner-1', email: 'owner@clean.ng' }; next(); }
    });

    // Wrong pickup code fails
    const badCollect = await requestApp(app, 'POST', '/api/jobs/job-a/collect', { pickup_code: '0000' });
    assert.equal(badCollect.status, 403);
    assert.equal(badCollect.body.code, 'INVALID_PICKUP_CODE');

    // Correct pickup code succeeds
    const goodCollect = await requestApp(app, 'POST', '/api/jobs/job-a/collect', { pickup_code: '4821' });
    assert.equal(goodCollect.status, 200);
    assert.equal(goodCollect.body.status, 'collected');

    // Record cash + transfer payments on job-a
    const p1 = await requestApp(app, 'POST', '/api/jobs/job-a/payments', { kind: 'payment', amount: 6000, method: 'cash' });
    assert.equal(p1.status, 201);
    const p2 = await requestApp(app, 'POST', '/api/jobs/job-a/payments', { kind: 'payment', amount: 4000, method: 'transfer' });
    assert.equal(p2.status, 201);
    assert.equal(p2.body.payment_status, 'paid');

    // Cash close preview expects 6000 cash and 4000 transfer
    const preview = await requestApp(app, 'GET', '/api/cash-close/preview');
    assert.equal(preview.status, 200);
    assert.equal(preview.body.expected_cash, 6000);
    assert.equal(preview.body.transfer_total, 4000);

    // Submit counted cash = 5500 -> difference = -500
    const close = await requestApp(app, 'POST', '/api/cash-close', { counted_cash: 5500, notes: 'Short by 500' });
    assert.equal(close.status, 201);
    assert.equal(close.body.difference, -500);

    // Exceptions report catches job-b (collected with no payment) and gap CC-LAU-2026-0002
    const ex = await requestApp(app, 'GET', '/api/controls/exceptions');
    assert.equal(ex.status, 200);
    assert.equal(ex.body.summary.unpaid_completed, 1);
    assert.equal(ex.body.summary.order_number_gaps, 1);
    assert.equal(ex.body.items.order_number_gaps[0].missing_number, 'CC-LAU-2026-0002');
});

test('findOrderNumberGaps detects missing sequential numbers per prefix', () => {
    const gaps = findOrderNumberGaps([
        { order_number: 'CC-LAU-2026-0001' },
        { order_number: 'CC-LAU-2026-0002' },
        { order_number: 'CC-LAU-2026-0005' }
    ]);
    assert.deepEqual(gaps.map((g) => g.missing_number), ['CC-LAU-2026-0003', 'CC-LAU-2026-0004']);
});
