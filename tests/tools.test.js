'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');
const { createAuthenticate } = require('../src/middleware/authenticate');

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
    const clone = (v) => JSON.parse(JSON.stringify(v));

    function applyFilters(rows, filters) {
        return rows.filter((row) =>
            filters.every((f) => {
                if (f.op === 'eq') return String(row[f.col]) === String(f.val);
                if (f.op === 'in') return f.val.map(String).includes(String(row[f.col]));
                return true;
            })
        );
    }

    function query(table) {
        const state = {
            op: 'select',
            payload: null,
            filters: [],
            orderCol: null,
            orderAsc: true,
            lim: null,
            singleMode: null,
            countOnly: false
        };

        const run = () => {
            if (!tables[table]) tables[table] = [];
            if (state.op === 'insert') {
                const rows = Array.isArray(state.payload) ? state.payload : [state.payload];
                const inserted = rows.map((r) => {
                    const row = {
                        id: r.id || `${table}-${tables[table].length + 1}`,
                        created_at: r.created_at || new Date().toISOString(),
                        ...clone(r)
                    };
                    tables[table].push(row);
                    return clone(row);
                });
                if (state.singleMode) return { data: inserted[0] || null, error: null };
                return { data: inserted, error: null };
            }
            if (state.op === 'update') {
                const matched = applyFilters(tables[table], state.filters);
                const updated = matched.map((row) => {
                    Object.assign(row, clone(state.payload));
                    return clone(row);
                });
                if (state.singleMode) return { data: updated[0] || null, error: null };
                return { data: updated, error: null };
            }
            let out = applyFilters(tables[table], state.filters).map(clone);
            if (state.countOnly) return { count: out.length, data: null, error: null };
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
            select(_cols, opts) {
                if (opts && opts.count === 'exact' && opts.head) state.countOnly = true;
                return builder;
            },
            insert(p) { state.op = 'insert'; state.payload = p; return builder; },
            update(p) { state.op = 'update'; state.payload = p; return builder; },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
            in(col, val) { state.filters.push({ op: 'in', col, val }); return builder; },
            order(col, opts) { state.orderCol = col; state.orderAsc = !opts || opts.ascending !== false; return builder; },
            limit(n) { state.lim = n; return builder; },
            maybeSingle() { state.singleMode = 'maybeSingle'; return Promise.resolve(run()); },
            single() { state.singleMode = 'single'; return Promise.resolve(run()); },
            then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); }
        };
        return builder;
    }

    return {
        tables,
        from: (t) => query(t),
        auth: {
            getUser: async (tok) => (tok === 'owner-tok'
                ? { data: { user: { id: 'owner-1', email: 'owner@test.com', email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }
                : { data: { user: null }, error: { message: 'Invalid token' } })
        }
    };
}

async function startServer(db) {
    const auth = createAuthenticate(db);
    const app = createApp({ db, authenticate: auth });
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return {
        base: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r))
    };
}

test('Cleaning job tool_checklist saves, audits missing tools, and surfaces in assistant insights', async () => {
    const db = createMockDb();
    const srv = await startServer(db);
    try {
        // 1. Create cleaning job with packed tools
        const createRes = await fetch(`${srv.base}/api/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
            body: JSON.stringify({
                client: 'Mrs Okeke',
                phone: '08012345678',
                service: 'Deep Cleaning',
                amount: 45000,
                date: '2026-12-21',
                mode: 'cleaning',
                tool_checklist: [
                    { name: 'Vacuum cleaner', qty: 1, packed: true },
                    { name: 'Extension cord', qty: 2, packed: true },
                    { name: '   ', qty: 1 } // blank should be dropped
                ]
            })
        });
        assert.equal(createRes.status, 200);
        const created = await createRes.json();
        assert.equal(created.tool_checklist.length, 2);
        assert.equal(created.tool_checklist[1].qty, 2);
        assert.equal(created.tool_checklist[1].returned, false);

        // 2. Complete job with 1 tool returned & 1 tool marked missing
        const updRes = await fetch(`${srv.base}/api/jobs/${created.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
            body: JSON.stringify({
                status: 'completed',
                tool_checklist: [
                    { id: created.tool_checklist[0].id, name: 'Vacuum cleaner', qty: 1, packed: true, returned: true, missing: false },
                    { id: created.tool_checklist[1].id, name: 'Extension cord', qty: 2, packed: true, returned: false, missing: true, note: 'Left in sitting room' }
                ]
            })
        });
        assert.equal(updRes.status, 200);
        const updated = await updRes.json();
        assert.equal(updated.status, 'completed');
        assert.equal(updated.tool_checklist[1].missing, true);
        assert.equal(updated.tool_checklist[1].note, 'Left in sitting room');

        // Verify audit log recorded missing tool
        const audit = db.tables.audit_logs.find((a) => a.action === 'tool_missing');
        assert.ok(audit, 'Expected tool_missing audit log entry');
        assert.match(audit.reason, /Extension cord \(x2\)/);

        // 3. Crew Assistant insights surfaces missing tools
        const insRes = await fetch(`${srv.base}/api/assistant/insights`, {
            headers: { Authorization: 'Bearer owner-tok' }
        });
        assert.equal(insRes.status, 200);
        const insights = await insRes.json();
        assert.equal(insights.missing_tools_count, 1);
        assert.equal(insights.missing_tools.length, 1);
        assert.equal(insights.missing_tools[0].client, 'Mrs Okeke');
        assert.equal(insights.missing_tools[0].tools[0].name, 'Extension cord');
    } finally {
        await srv.close();
    }
});
