'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');

function createMockDb(initial = {}) {
    const tables = {
        subscriptions: [],
        credit_wallets: [],
        credit_transactions: [],
        transactions: [],
        jobs: [],
        clients: [],
        vehicles: [],
        staff: [],
        job_staff: [],
        inventory: [],
        invoices: [],
        payments: [],
        expenses: [],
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
                if (f.op === 'neq') return String(row[f.col]) !== String(f.val);
                if (f.op === 'gte') return String(row[f.col] || '') >= String(f.val);
                if (f.op === 'lte') return String(row[f.col] || '') <= String(f.val);
                if (f.op === 'is') return row[f.col] === f.val;
                return true;
            })
        );
    }

    function query(table) {
        const state = { filters: [], orderCol: null, orderAsc: true, lim: null, mode: 'select', payload: null, singleMode: null };
        const run = () => {
            const rows = tables[table] || (tables[table] = []);
            if (state.mode === 'insert') {
                const list = Array.isArray(state.payload) ? state.payload : [state.payload];
                const inserted = list.map((item) => {
                    const row = { id: item.id || `${table}-${idSeq++}`, created_at: item.created_at || new Date().toISOString(), ...clone(item) };
                    rows.push(row);
                    return clone(row);
                });
                return { data: state.singleMode ? inserted[0] : inserted, error: null };
            }
            if (state.mode === 'update') {
                const matched = applyFilters(rows, state.filters);
                matched.forEach((r) => Object.assign(r, clone(state.payload)));
                const out = matched.map(clone);
                return { data: state.singleMode ? (out[0] || null) : out, error: null };
            }
            if (state.mode === 'delete') {
                const matched = applyFilters(rows, state.filters);
                tables[table] = rows.filter((r) => !matched.includes(r));
                return { data: matched.map(clone), error: null };
            }
            let out = applyFilters(rows, state.filters).map(clone);
            if (state.orderCol) {
                out.sort((a, b) => {
                    const av = a[state.orderCol] || '';
                    const bv = b[state.orderCol] || '';
                    return state.orderAsc ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
                });
            }
            if (state.lim) out = out.slice(0, state.lim);
            if (state.singleMode === 'maybeSingle') return { data: out[0] || null, error: null };
            if (state.singleMode === 'single') return { data: out[0] || null, error: out[0] ? null : { message: 'Not found' } };
            return { data: out, error: null };
        };
        const builder = {
            select() { return builder; },
            insert(p) { state.mode = 'insert'; state.payload = p; return builder; },
            update(p) { state.mode = 'update'; state.payload = p; return builder; },
            delete() { state.mode = 'delete'; return builder; },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
            neq(col, val) { state.filters.push({ op: 'neq', col, val }); return builder; },
            gte(col, val) { state.filters.push({ op: 'gte', col, val }); return builder; },
            lte(col, val) { state.filters.push({ op: 'lte', col, val }); return builder; },
            is(col, val) { state.filters.push({ op: 'is', col, val }); return builder; },
            order(col, opts = {}) { state.orderCol = col; state.orderAsc = opts.ascending !== false; return builder; },
            limit(n) { state.lim = n; return builder; },
            maybeSingle() { state.singleMode = 'maybeSingle'; return Promise.resolve(run()); },
            single() { state.singleMode = 'single'; return Promise.resolve(run()); },
            then(onFulfilled, onRejected) { return Promise.resolve(run()).then(onFulfilled, onRejected); }
        };
        return builder;
    }

    return { tables, from: query };
}

function startServer(db) {
    const app = createApp({
        db,
        authenticate: (req, res, next) => {
            req.user = { id: 'user-extra-1', email: 'owner@cleancrew.ng' };
            next();
        }
    });
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
    });
}

test('Before/After job photos and Inventory photo_url are sanitized and persisted', async () => {
    const db = createMockDb({
        subscriptions: [{ user_id: 'user-extra-1', plan: 'monthly_unlimited', status: 'active' }]
    });
    const { server, baseUrl } = await startServer(db);
    try {
        const sampleImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
        const jobRes = await fetch(`${baseUrl}/api/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client: 'Mrs. Bello',
                mode: 'auto',
                service: 'Full Wash',
                amount: 5500,
                date: '2026-12-17',
                before_photos: [sampleImg, 'javascript:alert(1)', sampleImg, sampleImg, sampleImg, sampleImg],
                after_photos: [sampleImg]
            })
        });
        assert.equal(jobRes.status, 200);
        const job = await jobRes.json();
        assert.equal(job.before_photos.length, 4);
        assert.equal(job.after_photos.length, 1);

        const invRes = await fetch(`${baseUrl}/api/inventory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Hypo Bleach 5L',
                category: 'laundry',
                quantity: 8,
                min_stock: 2,
                photo_url: sampleImg
            })
        });
        assert.equal(invRes.status, 200);
        const inv = await invRes.json();
        assert.equal(inv.photo_url, sampleImg);
    } finally {
        server.close();
    }
});

test('Daily expenses log cash/transfer spend and Cash Close deducts only Cash expenses', async () => {
    const db = createMockDb({
        subscriptions: [{ user_id: 'user-extra-1', plan: 'monthly_unlimited', status: 'active' }]
    });
    const { server, baseUrl } = await startServer(db);
    try {
        // Create a job and record ₦20,000 Cash payment
        const jobRes = await fetch(`${baseUrl}/api/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ client: 'Kemi', mode: 'cleaning', service: 'Home Cleaning', amount: 20000, date: '2026-12-17' })
        });
        const job = await jobRes.json();

        await fetch(`${baseUrl}/api/jobs/${job.id}/payments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 20000, method: 'Cash' })
        });

        const preview0 = await (await fetch(`${baseUrl}/api/cash-close/preview`)).json();
        const today = preview0.date;

        // Log ₦3,500 Cash expense + ₦5,000 Transfer expense on today's date
        const e1 = await fetch(`${baseUrl}/api/expenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 3500, category: 'Fuel / Diesel', method: 'Cash', expense_date: today, note: 'Gen fuel' })
        });
        assert.equal(e1.status, 201);

        const e2 = await fetch(`${baseUrl}/api/expenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 5000, category: 'Supplies / Detergent', method: 'Transfer', expense_date: today })
        });
        assert.equal(e2.status, 201);

        const list = await (await fetch(`${baseUrl}/api/expenses`)).json();
        assert.equal(list.length, 2);

        const preview1 = await (await fetch(`${baseUrl}/api/cash-close/preview?date=${today}`)).json();
        assert.equal(preview1.cash_in, 20000);
        assert.equal(preview1.cash_expenses, 3500);
        assert.equal(preview1.other_expenses, 5000);
        assert.equal(preview1.expected_cash, 16500);
    } finally {
        server.close();
    }
});
