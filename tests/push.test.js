'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const webpush = require('web-push');

const { createApp } = require('../src/app');
const { createAuthenticate } = require('../src/middleware/authenticate');
const { sendPushToUser } = require('../src/services/push');

function createMockDb(initial = {}) {
    const tables = {
        push_subscriptions: [],
        ...initial
    };
    const clone = (v) => JSON.parse(JSON.stringify(v));

    function applyFilters(rows, filters) {
        return rows.filter((row) =>
            filters.every((f) => (f.op === 'eq' ? String(row[f.col]) === String(f.val) : true))
        );
    }

    function query(table) {
        const state = { op: 'select', payload: null, filters: [], singleMode: null };
        const run = () => {
            if (!tables[table]) tables[table] = [];
            if (state.op === 'insert') {
                const rows = Array.isArray(state.payload) ? state.payload : [state.payload];
                const inserted = rows.map((r) => {
                    const row = { id: r.id || `${table}-${tables[table].length + 1}`, ...clone(r) };
                    tables[table].push(row);
                    return clone(row);
                });
                return { data: state.singleMode ? inserted[0] : inserted, error: null };
            }
            if (state.op === 'update') {
                const matched = applyFilters(tables[table], state.filters);
                const updated = matched.map((row) => {
                    Object.assign(row, clone(state.payload));
                    return clone(row);
                });
                return { data: state.singleMode ? updated[0] : updated, error: null };
            }
            if (state.op === 'delete') {
                const keep = [];
                tables[table].forEach((row) => {
                    if (!applyFilters([row], state.filters).length) keep.push(row);
                });
                tables[table] = keep;
                return { data: [], error: null };
            }
            const out = applyFilters(tables[table], state.filters).map(clone);
            if (state.singleMode === 'maybeSingle') return { data: out[0] || null, error: null };
            if (state.singleMode === 'single') return { data: out[0] || null, error: out[0] ? null : { message: 'Not found' } };
            return { data: out, error: null };
        };

        const b = {
            select() { return b; },
            insert(p) { state.op = 'insert'; state.payload = p; return b; },
            update(p) { state.op = 'update'; state.payload = p; return b; },
            delete() { state.op = 'delete'; return b; },
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return b; },
            maybeSingle() { state.singleMode = 'maybeSingle'; return Promise.resolve(run()); },
            single() { state.singleMode = 'single'; return Promise.resolve(run()); },
            then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); }
        };
        return b;
    }

    return {
        tables,
        from: (t) => query(t),
        auth: {
            getUser: async (tok) => (tok === 'owner-tok'
                ? { data: { user: { id: 'owner-1', email: 'owner@test.com', email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }
                : { data: { user: null }, error: { message: 'Invalid' } })
        }
    };
}

test('Web Push subscribe, status, test delivery, 410 cleanup, and unsubscribe work', async () => {
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:hello@cleancrewapp.com';

    const sentPayloads = [];
    const mockWebpush = {
        setVapidDetails() {},
        async sendNotification(sub, body) {
            if (sub.endpoint.includes('expired')) {
                const err = new Error('Gone');
                err.statusCode = 410;
                throw err;
            }
            sentPayloads.push({ endpoint: sub.endpoint, body: JSON.parse(body) });
        }
    };

    const db = createMockDb();
    const auth = createAuthenticate(db);
    const app = createApp({ db, authenticate: auth, webpush: mockWebpush });
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
        // 1. VAPID public key
        const vapidRes = await fetch(`${base}/api/push/vapid-key`, {
            headers: { Authorization: 'Bearer owner-tok' }
        });
        assert.equal(vapidRes.status, 200);
        const vapidJson = await vapidRes.json();
        assert.equal(vapidJson.configured, true);
        assert.equal(vapidJson.publicKey, keys.publicKey);

        // 2. Subscribe active & expired endpoints
        for (const ep of ['https://push.example/active', 'https://push.example/expired']) {
            const subRes = await fetch(`${base}/api/push/subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
                body: JSON.stringify({
                    subscription: { endpoint: ep, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } }
                })
            });
            assert.equal(subRes.status, 200);
        }

        // 3. Test push sends to active and auto-removes 410 expired
        const testRes = await fetch(`${base}/api/push/test`, {
            method: 'POST',
            headers: { Authorization: 'Bearer owner-tok' }
        });
        assert.equal(testRes.status, 200);
        const testJson = await testRes.json();
        assert.equal(testJson.sent, 1);
        assert.equal(testJson.removed, 1);
        assert.equal(sentPayloads.length, 1);
        assert.equal(sentPayloads[0].body.title, '🔔 CleanCrew Alerts Active');
        assert.equal(db.tables.push_subscriptions.length, 1);

        // 4. Direct helper sendPushToUser
        const pushRes = await sendPushToUser('owner-1', {
            title: '⚠️ Missing Tool',
            body: 'Extension cord flagged missing'
        }, { db, webpush: mockWebpush });
        assert.equal(pushRes.sent, 1);
        assert.equal(sentPayloads.length, 2);

        // 5. Unsubscribe removes remaining subscription
        const unsubRes = await fetch(`${base}/api/push/unsubscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
            body: JSON.stringify({ endpoint: 'https://push.example/active' })
        });
        assert.equal(unsubRes.status, 200);
        assert.equal(db.tables.push_subscriptions.length, 0);
    } finally {
        await new Promise((r) => server.close(r));
        delete process.env.VAPID_PUBLIC_KEY;
        delete process.env.VAPID_PRIVATE_KEY;
    }
});
