'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');
const { createAuthenticate } = require('../src/middleware/authenticate');
const { signStaffSessionToken } = require('../src/services/staffAuth');
const { parsePriceListText } = require('../src/services/priceParser');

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
                return true;
            })
        );
    }

    function query(table) {
        const state = { filters: [], orderCol: null, orderAsc: true, lim: null, singleMode: null };
        const run = () => {
            let out = applyFilters(tables[table] || [], state.filters).map(clone);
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
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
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

function startServer(db, ownerId = 'owner-assist-1') {
    const authClient = {
        auth: {
            async getUser(token) {
                if (token === 'owner-jwt') {
                    return { data: { user: { id: ownerId, email: 'boss@cleancrewapp.com', email_confirmed_at: '2026-01-01' } }, error: null };
                }
                return { data: { user: null }, error: { message: 'Invalid' } };
            }
        }
    };
    const app = createApp({
        db,
        authenticate: createAuthenticate(authClient),
        extractTextFromImage: async () => 'Shirt - Wash & Iron 1200, Dry Clean 1800\nDuvet 4000'
    });
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
    });
}

test('parsePriceListText parses Laundry natural text, CSV, and Auto vehicle sizes', () => {
    const laundry = parsePriceListText(
        'Shirt - Wash & Iron 1200, Dry Clean 1800, Iron 800\nAgbada 3500\nDuvet - Wash & Fold 3000, Dry Clean 4500',
        'laundry'
    );
    assert.equal(laundry.length, 3);
    assert.equal(laundry[0].name, 'Shirt');
    assert.equal(laundry[0].category, 'Tops');
    assert.equal(laundry[0].prices.wash_iron, 1200);
    assert.equal(laundry[0].prices.dry_cleaning, 1800);
    assert.equal(laundry[0].prices.iron_only, 800);
    assert.equal(laundry[1].category, 'Native wear');
    assert.equal(laundry[1].prices.wash_iron, 3500);
    assert.equal(laundry[2].category, 'Home & bedding');

    const csv = parsePriceListText('Item, Wash & Fold, Wash & Iron, Dry Clean\nTrouser, 700, 1000, 1500', 'laundry');
    assert.equal(csv.length, 1);
    assert.equal(csv[0].category, 'Bottoms');
    assert.equal(csv[0].prices.wash_fold, 700);
    assert.equal(csv[0].prices.dry_cleaning, 1500);

    const auto = parsePriceListText('Full Wash: Sedan 4000, SUV 5500, Truck 7000, Bus 8000', 'auto');
    assert.equal(auto.length, 1);
    assert.equal(auto[0].prices.sedan, 4000);
    assert.equal(auto[0].prices.suv, 5500);
    assert.equal(auto[0].prices.truck, 7000);
    assert.equal(auto[0].prices.van_bus, 8000);
});

test('Assistant insights respect staff permissions and parse-price-list supports image OCR fallback', async () => {
    const ownerId = 'owner-assist-1';
    const today = new Date().toISOString().slice(0, 10);
    const db = createMockDb({
        jobs: [
            { id: 'j1', user_id: ownerId, client: 'Mrs. Ada', phone: '08031112222', order_number: 'CC-001', amount: 15000, amount_paid: 5000, payment_status: 'partial', status: 'in-progress', date: today }
        ],
        expenses: [
            { id: 'e1', user_id: ownerId, expense_date: today, amount: 2500, method: 'Cash', category: 'Fuel' }
        ]
    });
    const { server, baseUrl } = await startServer(db, ownerId);
    try {
        // Owner insights include revenue & expenses
        const ownerRes = await fetch(`${baseUrl}/api/assistant/insights`, {
            headers: { Authorization: 'Bearer owner-jwt' }
        });
        assert.equal(ownerRes.status, 200);
        const ownerData = await ownerRes.json();
        assert.equal(ownerData.revenue_visible, true);
        assert.equal(ownerData.revenue_today, 15000);
        assert.equal(ownerData.expenses_today, 2500);
        assert.equal(ownerData.top_debtors[0].balance, 10000);

        // Attendant insights hide revenue & expenses
        const attToken = signStaffSessionToken({ ownerId, staffId: 's1', staffName: 'Chidi', accessRole: 'attendant' });
        const attRes = await fetch(`${baseUrl}/api/assistant/insights`, {
            headers: { Authorization: `Bearer ${attToken}` }
        });
        assert.equal(attRes.status, 200);
        const attData = await attRes.json();
        assert.equal(attData.revenue_visible, false);
        assert.equal(attData.revenue_today, undefined);
        assert.equal(attData.unpaid_count, 1);

        // Attendant blocked from parse-price-list
        const attImport = await fetch(`${baseUrl}/api/assistant/parse-price-list`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attToken}` },
            body: JSON.stringify({ mode: 'laundry', text: 'Shirt 1000' })
        });
        assert.equal(attImport.status, 403);

        // Owner image OCR import works without API keys
        const ocrRes = await fetch(`${baseUrl}/api/assistant/parse-price-list`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-jwt' },
            body: JSON.stringify({ mode: 'laundry', file_data_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' })
        });
        assert.equal(ocrRes.status, 200);
        const ocrData = await ocrRes.json();
        assert.equal(ocrData.count, 2);
        assert.equal(ocrData.items[0].name, 'Shirt');
        assert.equal(ocrData.items[0].prices.wash_iron, 1200);
    } finally {
        server.close();
    }
});
