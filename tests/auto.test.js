'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createApp } = require('../src/app');
const {
    sanitizeAutoPriceList,
    vehicleTypeToSizeKey,
    lookupAutoListPrice
} = require('../src/services/pricing');
const {
    normalizePlate,
    parseVehicleFromNotes,
    searchVehicles
} = require('../src/services/vehicles');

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
            eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
            neq(col, val) { state.filters.push({ op: 'neq', col, val }); return builder; },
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
            req.user = { id: 'user-auto-1', email: 'wash@cleancrew.ng' };
            next();
        }
    });
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
    });
}

test('Auto pricing matrix helpers sanitize sizes and resolve prices accurately', () => {
    assert.equal(vehicleTypeToSizeKey('SUV'), 'suv');
    assert.equal(vehicleTypeToSizeKey('Hatchback'), 'sedan');
    assert.equal(vehicleTypeToSizeKey('Bus'), 'van_bus');
    assert.equal(vehicleTypeToSizeKey('Truck'), 'truck');
    assert.equal(vehicleTypeToSizeKey('Bike'), 'bike');

    const cleaned = sanitizeAutoPriceList([
        { name: 'Full Wash', prices: { sedan: 4000, suv: 5500, truck: -5, bad: 100 } },
        { name: 'full wash', prices: { sedan: 9999 } }, // duplicate ignored
        { name: '', prices: { sedan: 1000 } }
    ]);
    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].prices.sedan, 4000);
    assert.equal(cleaned[0].prices.suv, 5500);
    assert.equal(cleaned[0].prices.truck, undefined);

    const hit = lookupAutoListPrice(cleaned, 'Full Wash', 'SUV');
    assert.equal(hit.matched, true);
    assert.equal(hit.list_price, 5500);
    assert.equal(hit.size_key, 'suv');
});

test('Plate normalization and legacy job notes fallback search work', async () => {
    assert.equal(normalizePlate(' abc-123 xy '), 'ABC123XY');
    const parsed = parseVehicleFromNotes('Vehicle: Plate: KJA-442-AB · SUV · Toyota Highlander · Silver · At shop');
    assert.equal(parsed.plate, 'KJA-442-AB');
    assert.equal(parsed.vehicle_type, 'SUV');
    assert.equal(parsed.vehicle_make, 'Toyota Highlander');
    assert.equal(parsed.vehicle_colour, 'Silver');

    const db = createMockDb({
        jobs: [
            {
                id: 'job-old-1',
                user_id: 'user-auto-1',
                mode: 'auto',
                client: 'Mrs. Ada',
                phone: '08031234567',
                notes: 'Vehicle: Plate: KJA-442-AB · SUV · Toyota Highlander · Silver · At shop'
            }
        ]
    });
    const found = await searchVehicles('user-auto-1', 'kja442', db);
    assert.equal(found.length, 1);
    assert.equal(found[0].client_name, 'Mrs. Ada');
    assert.equal(found[0].vehicle_type, 'SUV');
});

test('Auto price list endpoints, vehicle saving on job creation, plate search, and below-list audit', async () => {
    const db = createMockDb({
        subscriptions: [{ user_id: 'user-auto-1', plan: 'monthly_unlimited', status: 'active' }]
    });
    const { server, baseUrl } = await startServer(db);
    try {
        const putRes = await fetch(`${baseUrl}/api/auto-price-list`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                items: [
                    { id: 'fw', name: 'Full Wash', prices: { sedan: 4000, suv: 6000 } }
                ]
            })
        });
        assert.equal(putRes.status, 200);
        const putData = await putRes.json();
        assert.equal(putData.items.length, 1);
        assert.equal(putData.items[0].prices.suv, 6000);

        const jobRes = await fetch(`${baseUrl}/api/jobs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client: 'Tunde Bello',
                phone: '08090001111',
                mode: 'auto',
                service_type: 'auto',
                service: 'Full Wash',
                amount: 4500, // below ₦6,000 SUV matrix price
                date: '2026-12-17',
                vehicle_plate: 'lnd-889-gc',
                vehicle_type: 'SUV',
                vehicle_make: 'Lexus RX350',
                vehicle_colour: 'Black',
                notes: 'Vehicle: Plate: LND-889-GC · SUV · Lexus RX350 · Black · At shop'
            })
        });
        assert.equal(jobRes.status, 200);
        assert.equal(db.tables.vehicles.length, 1);
        assert.equal(db.tables.vehicles[0].plate_norm, 'LND889GC');

        const belowAudit = db.tables.audit_logs.find((l) => l.action === 'below_list_price');
        assert.ok(belowAudit, 'expected below_list_price audit log for undercharged Auto wash');

        const vehRes = await fetch(`${baseUrl}/api/vehicles?q=lnd889`);
        assert.equal(vehRes.status, 200);
        const vehData = await vehRes.json();
        assert.equal(vehData.vehicles.length, 1);
        assert.equal(vehData.vehicles[0].client_name, 'Tunde Bello');
        assert.equal(vehData.vehicles[0].vehicle_make, 'Lexus RX350');
    } finally {
        server.close();
    }
});
