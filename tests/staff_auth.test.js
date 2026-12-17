'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');
const { createAuthenticate } = require('../src/middleware/authenticate');
const {
    signStaffSessionToken,
    verifyStaffSessionToken,
    defaultShopCode
} = require('../src/services/staffAuth');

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
                if (f.op === 'is') return row[f.col] === f.val;
                if (f.op === 'in') return Array.isArray(f.val) && f.val.map(String).includes(String(row[f.col]));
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
            if (state.mode === 'upsert') {
                const list = Array.isArray(state.payload) ? state.payload : [state.payload];
                const out = list.map((item) => {
                    const idx = rows.findIndex((r) => String(r.user_id) === String(item.user_id));
                    const row = { id: (idx >= 0 ? rows[idx].id : `${table}-${idSeq++}`), ...clone(item) };
                    if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
                    else rows.push(row);
                    return clone(row);
                });
                return { data: state.singleMode ? out[0] : out, error: null };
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
            upsert(p) { state.mode = 'upsert'; state.payload = p; return builder; },
            update(p) { state.mode = 'update'; state.payload = p; return builder; },
            delete() { state.mode = 'delete'; return builder; },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
            neq(col, val) { state.filters.push({ op: 'neq', col, val }); return builder; },
            is(col, val) { state.filters.push({ op: 'is', col, val }); return builder; },
            in(col, val) { state.filters.push({ op: 'in', col, val }); return builder; },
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

function startServerWithRealStaffAuth(db, ownerUser = { id: 'owner-123456', email: 'boss@cleancrew.ng', email_confirmed_at: '2026-01-01T00:00:00Z' }) {
    const authClient = {
        auth: {
            async getUser(token) {
                if (token === 'owner-jwt') return { data: { user: ownerUser }, error: null };
                return { data: { user: null }, error: { message: 'Invalid' } };
            }
        }
    };
    const app = createApp({ db, authenticate: createAuthenticate(authClient) });
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
    });
}

test('Staff session tokens sign, verify, and reject tampered/expired tokens', () => {
    const token = signStaffSessionToken({
        ownerId: 'owner-1',
        ownerEmail: 'boss@shop.ng',
        staffId: 'st-1',
        staffName: 'Chidi',
        accessRole: 'attendant'
    });
    const decoded = verifyStaffSessionToken(token);
    assert.equal(decoded.oid, 'owner-1');
    assert.equal(decoded.name, 'Chidi');
    assert.equal(decoded.role, 'attendant');

    assert.equal(verifyStaffSessionToken(token + 'x'), null);
    const expired = signStaffSessionToken({ ownerId: 'owner-1', staffId: 'st-1', staffName: 'Chidi', accessRole: 'attendant' }, -10);
    assert.equal(verifyStaffSessionToken(expired), null);
});

test('Staff creation, standalone /api/staff/login, /api/staff/switch, role enforcement, and audit attribution', async () => {
    const ownerId = 'owner-123456';
    const shopCode = defaultShopCode(ownerId);
    const db = createMockDb({
        subscriptions: [{ user_id: ownerId, plan: 'monthly_unlimited', status: 'active' }],
        business_settings: [{ user_id: ownerId, settings: { shop_code: shopCode, owner_email: 'boss@cleancrew.ng' } }]
    });
    const { server, baseUrl } = await startServerWithRealStaffAuth(db);
    try {
        // 1. Owner creates an Attendant and a Manager
        const createAtt = await fetch(`${baseUrl}/api/staff`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-jwt' },
            body: JSON.stringify({ name: 'Chidi', phone: '08031112222', role: 'Cashier', access_role: 'attendant', pin: '1234' })
        });
        assert.equal(createAtt.status, 200);
        const att = await createAtt.json();
        assert.equal(att.pin_hash, undefined);
        assert.equal(att.has_pin, true);
        assert.equal(att.login_enabled, true);

        const createMgr = await fetch(`${baseUrl}/api/staff`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-jwt' },
            body: JSON.stringify({ name: 'Ngozi', phone: '08039998888', role: 'Supervisor', access_role: 'manager', pin: '5678' })
        });
        assert.equal(createMgr.status, 200);
        const mgr = await createMgr.json();

        // 2. Wrong PIN fails
        const badLogin = await fetch(`${baseUrl}/api/staff/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ shop: shopCode, identifier: '08031112222', pin: '9999' })
        });
        assert.equal(badLogin.status, 401);

        // 3. Correct standalone Staff Login via Shop Code + Phone + PIN
        const attLogin = await fetch(`${baseUrl}/api/staff/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ shop: shopCode, identifier: '08031112222', pin: '1234' })
        });
        assert.equal(attLogin.status, 200);
        const attSession = await attLogin.json();
        assert.equal(attSession.actor.staffName, 'Chidi');
        assert.equal(attSession.actor.accessRole, 'attendant');

        // 4. Attendant is blocked from Owner-only endpoints
        const exRes = await fetch(`${baseUrl}/api/controls/exceptions`, {
            headers: { Authorization: `Bearer ${attSession.token}` }
        });
        assert.equal(exRes.status, 403);
        const exErr = await exRes.json();
        assert.equal(exErr.code, 'FORBIDDEN_ROLE');

        const setRes = await fetch(`${baseUrl}/api/business-settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attSession.token}` },
            body: JSON.stringify({ order_prefix: 'XX' })
        });
        assert.equal(setRes.status, 403);

        // 5. Attendant CAN create a job and record a Cash payment, attributed to "Chidi (Attendant)"
        const jobRes = await fetch(`${baseUrl}/api/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attSession.token}` },
            body: JSON.stringify({ client: 'Mrs. Kemi', phone: '08020001111', mode: 'cleaning', service: 'Home Cleaning', amount: 15000, date: '2026-12-17' })
        });
        assert.equal(jobRes.status, 200);
        const job = await jobRes.json();

        const payRes = await fetch(`${baseUrl}/api/jobs/${job.id}/payments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attSession.token}` },
            body: JSON.stringify({ amount: 15000, method: 'Cash' })
        });
        assert.equal(payRes.status, 201);
        assert.equal(db.tables.payments[0].recorded_by, 'Chidi (Attendant)');
        const payAudit = db.tables.audit_logs.find((l) => l.action === 'payment');
        assert.equal(payAudit.actor_label, 'Chidi (Attendant)');

        // 6. Switch to Manager on shared device: Manager CAN view exceptions, CANNOT add staff
        const swRes = await fetch(`${baseUrl}/api/staff/switch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-jwt' },
            body: JSON.stringify({ staff_id: mgr.id, pin: '5678' })
        });
        assert.equal(swRes.status, 200);
        const mgrSession = await swRes.json();

        const mgrEx = await fetch(`${baseUrl}/api/controls/exceptions`, {
            headers: { Authorization: `Bearer ${mgrSession.token}` }
        });
        assert.equal(mgrEx.status, 200);

        const mgrAddStaff = await fetch(`${baseUrl}/api/staff`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrSession.token}` },
            body: JSON.stringify({ name: 'Hacker', role: 'Manager', access_role: 'manager', pin: '0000' })
        });
        assert.equal(mgrAddStaff.status, 403);
    } finally {
        server.close();
    }
});
