'use strict';

const { supabase } = require('../config/supabase');
const { insertWithSchemaFallback } = require('./dbHelpers');

const TURNAROUNDS = ['standard', 'next24', 'sameday'];
const JOB_CODES = { laundry: 'LAU', cleaning: 'CLN', auto: 'AUT' };

const DEFAULT_BUSINESS_SETTINGS = {
    order_prefix: 'CC',
    utc_offset_minutes: 60, // Lagos (UTC+1)
    tax: { enabled: false, rate: 7.5, label: 'VAT' },
    express: { next24_pct: 50, sameday_pct: 100 },
    turnaround: { standard_days: 3, cutoff_time: '14:00', closed_weekdays: [0], holidays: [] },
    controls: {
        max_discount_pct: 10,
        require_pin_for_void: true,
        require_pin_for_discount: true,
        require_pin_for_refund: true,
        require_pickup_code: true,
        receipt_size: '58mm'
    },
    auto_price_list: []
};

const AUTO_VEHICLE_SIZES = [
    { key: 'sedan', label: 'Sedan / Hatchback' },
    { key: 'suv', label: 'SUV / 4x4' },
    { key: 'truck', label: 'Truck / Pickup' },
    { key: 'van_bus', label: 'Van / Bus' },
    { key: 'bike', label: 'Bike / Keke' }
];

const DEFAULT_AUTO_PRICE_STARTER = [
    { id: 'auto_basic_wash', name: 'Basic Wash', prices: { sedan: 2500, suv: 3500, truck: 4500, van_bus: 5000, bike: 1000 } },
    { id: 'auto_full_wash', name: 'Full Wash', prices: { sedan: 4000, suv: 5500, truck: 7000, van_bus: 8000, bike: 1500 } },
    { id: 'auto_interior_detail', name: 'Interior Detail', prices: { sedan: 12000, suv: 16000, truck: 18000, van_bus: 22000 } },
    { id: 'auto_full_detail', name: 'Full Detail', prices: { sedan: 25000, suv: 35000, truck: 40000, van_bus: 45000 } },
    { id: 'auto_engine_wash', name: 'Engine Wash', prices: { sedan: 3500, suv: 4500, truck: 5500, van_bus: 6000 } },
    { id: 'auto_wax_polish', name: 'Wax & Polish', prices: { sedan: 10000, suv: 14000, truck: 16000, van_bus: 18000 } }
];

const LAUNDRY_SERVICES = [
    { key: 'wash_fold', label: 'Wash & Fold' },
    { key: 'wash_iron', label: 'Wash & Iron' },
    { key: 'dry_cleaning', label: 'Dry Cleaning' },
    { key: 'iron_only', label: 'Iron Only' },
    { key: 'commercial_laundry', label: 'Commercial Laundry' }
];
const PRICE_CATEGORIES = ['Tops', 'Bottoms', 'Native wear', 'Suits & formal', 'Dresses', 'Home & bedding', 'Other'];

const round2 = function (n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
};

function clampNumber(v, min, max, fallback) {
    const n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function sanitizeBusinessSettings(input) {
    const src = input && typeof input === 'object' ? input : {};
    const d = DEFAULT_BUSINESS_SETTINGS;
    const tax = src.tax && typeof src.tax === 'object' ? src.tax : {};
    const ex = src.express && typeof src.express === 'object' ? src.express : {};
    const ta = src.turnaround && typeof src.turnaround === 'object' ? src.turnaround : {};
    const ctrl = src.controls && typeof src.controls === 'object' ? src.controls : {};

    const prefix = String(src.order_prefix != null ? src.order_prefix : d.order_prefix)
        .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || d.order_prefix;
    const cutoff = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(ta.cutoff_time || ''))
        ? String(ta.cutoff_time) : d.turnaround.cutoff_time;
    let closed = Array.isArray(ta.closed_weekdays)
        ? Array.from(new Set(ta.closed_weekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)))
        : d.turnaround.closed_weekdays.slice();
    if (closed.length >= 7) closed = d.turnaround.closed_weekdays.slice();
    const holidays = Array.isArray(ta.holidays)
        ? Array.from(new Set(ta.holidays.map(String).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)))).sort().slice(0, 400)
        : [];

    return {
        order_prefix: prefix,
        utc_offset_minutes: Math.round(clampNumber(src.utc_offset_minutes, -720, 840, d.utc_offset_minutes)),
        tax: {
            enabled: !!tax.enabled,
            rate: round2(clampNumber(tax.rate, 0, 100, d.tax.rate)),
            label: String(tax.label || d.tax.label).replace(/[^A-Za-z0-9 %.\-]/g, '').slice(0, 12) || d.tax.label
        },
        express: {
            next24_pct: round2(clampNumber(ex.next24_pct, 0, 500, d.express.next24_pct)),
            sameday_pct: round2(clampNumber(ex.sameday_pct, 0, 500, d.express.sameday_pct))
        },
        turnaround: {
            standard_days: Math.round(clampNumber(ta.standard_days, 1, 30, d.turnaround.standard_days)),
            cutoff_time: cutoff,
            closed_weekdays: closed,
            holidays: holidays
        },
        controls: {
            max_discount_pct: round2(clampNumber(ctrl.max_discount_pct, 0, 100, d.controls.max_discount_pct)),
            require_pin_for_void: ctrl.require_pin_for_void !== false,
            require_pin_for_discount: ctrl.require_pin_for_discount !== false,
            require_pin_for_refund: ctrl.require_pin_for_refund !== false,
            require_pickup_code: ctrl.require_pickup_code !== false,
            receipt_size: ['58mm', '80mm', 'a4'].indexOf(String(ctrl.receipt_size || '').toLowerCase()) !== -1
                ? String(ctrl.receipt_size).toLowerCase()
                : d.controls.receipt_size
        },
        auto_price_list: sanitizeAutoPriceList(src.auto_price_list)
    };
}

async function getBusinessSettings(userId, db = supabase) {
    try {
        const { data, error } = await db
            .from('business_settings')
            .select('settings')
            .eq('user_id', userId)
            .maybeSingle();
        if (error || !data) return sanitizeBusinessSettings({});
        return sanitizeBusinessSettings(data.settings);
    } catch (e) {
        return sanitizeBusinessSettings({});
    }
}

function computePricing(input, settings) {
    const s = settings || sanitizeBusinessSettings({});
    const subtotal = round2(Math.max(0, Number(input && input.subtotal) || 0));
    const turnaround = TURNAROUNDS.indexOf(input && input.turnaround) !== -1 ? input.turnaround : 'standard';
    const expressPct = turnaround === 'next24' ? s.express.next24_pct
        : (turnaround === 'sameday' ? s.express.sameday_pct : 0);
    const expressAmount = round2(subtotal * expressPct / 100);
    const base = round2(subtotal + expressAmount);

    const dType = input && (input.discount_type === 'percent' || input.discount_type === 'fixed') ? input.discount_type : null;
    const dValue = dType ? Math.max(0, Number(input.discount_value) || 0) : 0;
    let discountAmount = 0;
    if (dType === 'percent') discountAmount = round2(base * Math.min(dValue, 100) / 100);
    if (dType === 'fixed') discountAmount = round2(Math.min(dValue, base));

    const afterDiscount = round2(base - discountAmount);
    const taxRate = s.tax.enabled ? s.tax.rate : 0;
    const taxAmount = round2(afterDiscount * taxRate / 100);

    return {
        subtotal,
        turnaround,
        express_pct: expressPct,
        express_amount: expressAmount,
        discount_type: dType,
        discount_value: dType ? dValue : 0,
        discount_amount: discountAmount,
        tax_label: s.tax.label,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total: round2(afterDiscount + taxAmount)
    };
}

function computeDueAt(receivedAt, turnaround, settings) {
    const s = settings || sanitizeBusinessSettings({});
    const offsetMs = s.utc_offset_minutes * 60000;
    const received = receivedAt instanceof Date ? receivedAt : new Date(receivedAt);
    const local = new Date(received.getTime() + offsetMs);
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    const dayStart = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
    const isWorking = (d) => s.turnaround.closed_weekdays.indexOf(d.getUTCDay()) === -1 && s.turnaround.holidays.indexOf(ymd(d)) === -1;
    const nextWorking = (d) => {
        let x = addDays(dayStart(d), 1);
        while (!isWorking(x)) x = addDays(x, 1);
        return x;
    };
    const endOfDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59) - offsetMs);

    if (turnaround === 'next24') {
        return { due_at: new Date(received.getTime() + 24 * 3600000).toISOString(), rolled: false };
    }

    const parts = s.turnaround.cutoff_time.split(':').map(Number);
    const afterCutoff = local.getUTCHours() * 60 + local.getUTCMinutes() >= parts[0] * 60 + parts[1];
    let day = dayStart(local);
    const rolled = !isWorking(day) || afterCutoff;
    if (rolled) day = nextWorking(day);

    if (turnaround === 'sameday') {
        return { due_at: endOfDay(day).toISOString(), rolled };
    }
    for (let i = 1; i < s.turnaround.standard_days; i++) day = nextWorking(day);
    return { due_at: endOfDay(day).toISOString(), rolled };
}

function orderNumberPrefix(settings, code, when) {
    const local = new Date((when || new Date()).getTime() + settings.utc_offset_minutes * 60000);
    return settings.order_prefix + '-' + code + '-' + local.getUTCFullYear() + '-';
}

async function nextSequentialNumber(table, column, userId, prefix, db = supabase) {
    let max = 0;
    try {
        const { data } = await db
            .from(table)
            .select(column)
            .eq('user_id', userId)
            .like(column, prefix + '%')
            .order('created_at', { ascending: false })
            .limit(60);
        (data || []).forEach(function (r) {
            const tail = String(r[column] || '').slice(prefix.length);
            if (/^\d+$/.test(tail)) max = Math.max(max, parseInt(tail, 10));
        });
    } catch (e) { /* column missing on older schema */ }
    return prefix + String(max + 1).padStart(4, '0');
}

async function insertJobWithOrderNumber(job, userId, settings, db = supabase) {
    const prefix = orderNumberPrefix(settings, JOB_CODES[job.mode] || 'JOB');
    let attempt;
    for (let i = 0; i < 5; i++) {
        job.order_number = await nextSequentialNumber('jobs', 'order_number', userId, prefix, db);
        if (!job.number) job.number = job.order_number;
        attempt = await insertWithSchemaFallback('jobs', job, [], db);
        const dup = attempt.error && (attempt.error.code === '23505' || /duplicate|unique/i.test(attempt.error.message || ''));
        if (!dup) break;
    }
    return attempt;
}

function serviceKeyFromLabel(label) {
    return String(label == null ? '' : label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function sanitizePriceList(input) {
    const src = Array.isArray(input) ? input : (input && Array.isArray(input.items) ? input.items : []);
    const byName = new Map();
    const out = [];
    src.slice(0, 400).forEach(function (raw) {
        if (!raw || typeof raw !== 'object') return;
        const name = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!name) return;
        const prices = {};
        LAUNDRY_SERVICES.forEach(function (svc) {
            const v = raw.prices && typeof raw.prices === 'object' ? raw.prices[svc.key] : null;
            if (v === '' || v == null) return;
            const n = Number(v);
            if (isFinite(n) && n >= 0 && n <= 100000000) prices[svc.key] = round2(n);
        });
        const key = name.toLowerCase();
        if (byName.has(key)) {
            const first = byName.get(key);
            Object.keys(prices).forEach(function (k) { if (first.prices[k] == null) first.prices[k] = prices[k]; });
            return;
        }
        const id = String(raw.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) ||
            ('i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
        const item = {
            id,
            name,
            category: PRICE_CATEGORIES.indexOf(raw.category) !== -1 ? raw.category : 'Other',
            prices
        };
        byName.set(key, item);
        out.push(item);
    });
    return out;
}

function sanitizeOrderItems(items) {
    if (!Array.isArray(items)) return [];
    return items.slice(0, 200).map(function (it) {
        if (!it || typeof it !== 'object') return null;
        const name = String(it.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!name) return null;
        const line = {
            name,
            qty: Math.min(9999, Math.max(1, parseInt(it.qty != null ? it.qty : it.quantity, 10) || 1)),
            price: round2(clampNumber(it.price, 0, 100000000, 0))
        };
        const svc = serviceKeyFromLabel(it.service).slice(0, 30);
        if (svc) line.service = svc;
        if (it.list_price != null && it.list_price !== '' && isFinite(Number(it.list_price))) {
            line.list_price = round2(clampNumber(it.list_price, 0, 100000000, 0));
        }
        if (it.custom === true) line.custom = true;
        return line;
    }).filter(Boolean);
}

function vehicleTypeToSizeKey(vehicleType) {
    const v = String(vehicleType || '').trim().toLowerCase();
    if (!v) return 'sedan';
    if (v === 'suv' || v.includes('4x4') || v.includes('jeep') || v.includes('crossover')) return 'suv';
    if (v === 'truck' || v.includes('pickup') || v.includes('hilux')) return 'truck';
    if (v === 'van' || v === 'bus' || v === 'van_bus' || v.includes('van') || v.includes('bus') || v.includes('minivan')) return 'van_bus';
    if (v === 'bike' || v.includes('keke') || v.includes('motor')) return 'bike';
    return 'sedan';
}

function sanitizeAutoPriceList(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < raw.length && out.length < 100; i++) {
        const it = raw[i];
        if (!it || typeof it !== 'object') continue;
        const name = String(it.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const prices = {};
        const srcP = it.prices && typeof it.prices === 'object' ? it.prices : {};
        AUTO_VEHICLE_SIZES.forEach(function (sz) {
            const val = srcP[sz.key];
            if (val != null && val !== '' && isFinite(Number(val)) && Number(val) >= 0) {
                prices[sz.key] = round2(clampNumber(val, 0, 100000000, 0));
            }
        });
        const id = String(it.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || ('auto_' + (out.length + 1));
        out.push({ id, name, prices });
    }
    return out;
}

function lookupAutoListPrice(autoPriceList, serviceName, vehicleType) {
    const list = Array.isArray(autoPriceList) ? autoPriceList : [];
    const target = String(serviceName || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const sizeKey = vehicleTypeToSizeKey(vehicleType);
    if (!target) return { matched: false, list_price: null, size_key: sizeKey, service_name: null };
    const row = list.find(function (it) { return String(it.name || '').trim().toLowerCase() === target; });
    if (!row || !row.prices) return { matched: false, list_price: null, size_key: sizeKey, service_name: null };
    const p = row.prices[sizeKey];
    if (p == null || !isFinite(Number(p))) {
        return { matched: false, list_price: null, size_key: sizeKey, service_name: row.name };
    }
    return { matched: true, list_price: round2(Number(p)), size_key: sizeKey, service_name: row.name };
}

async function getPriceList(userId, db = supabase) {
    try {
        const { data, error } = await db
            .from('price_lists')
            .select('items')
            .eq('user_id', userId)
            .maybeSingle();
        if (error) return { items: [], persisted: false };
        return { items: data ? sanitizePriceList(data.items) : [], persisted: !!data };
    } catch (e) {
        return { items: [], persisted: false };
    }
}

module.exports = {
    TURNAROUNDS,
    JOB_CODES,
    DEFAULT_BUSINESS_SETTINGS,
    LAUNDRY_SERVICES,
    PRICE_CATEGORIES,
    AUTO_VEHICLE_SIZES,
    DEFAULT_AUTO_PRICE_STARTER,
    round2,
    clampNumber,
    sanitizeBusinessSettings,
    getBusinessSettings,
    computePricing,
    computeDueAt,
    orderNumberPrefix,
    nextSequentialNumber,
    insertJobWithOrderNumber,
    serviceKeyFromLabel,
    sanitizePriceList,
    sanitizeOrderItems,
    getPriceList,
    vehicleTypeToSizeKey,
    sanitizeAutoPriceList,
    lookupAutoListPrice
};
