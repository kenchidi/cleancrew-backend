'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { createRateLimiter } = require('../middleware/rateLimit');
const {
    hashPinLegacy,
    hashPinScrypt,
    verifyPinHash,
    signPinApprovalToken
} = require('../services/audit');
const { requirePermission } = require('../services/staffAuth');
const {
    LAUNDRY_SERVICES,
    PRICE_CATEGORIES,
    AUTO_VEHICLE_SIZES,
    DEFAULT_AUTO_PRICE_STARTER,
    sanitizeBusinessSettings,
    getBusinessSettings,
    sanitizePriceList,
    getPriceList,
    sanitizeAutoPriceList
} = require('../services/pricing');

function createSettingsRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;
    const pinVerifyLimiter = deps.pinVerifyLimiter || createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 8,
        keyFn: (req) => `pin:${req.user ? req.user.id : req.ip}`,
        message: 'Too many PIN attempts. Please wait 15 minutes before trying again.'
    });

    // ─── LAUNDRY PRICING ────────────────────────────────────────
    router.get('/api/laundry-pricing', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('laundry_pricing')
                .select('*')
                .eq('user_id', req.user.id)
                .order('item_name', { ascending: true });
            if (error) throw error;
            res.json(data || []);
        } catch (error) {
            console.error('laundry-pricing list:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/laundry-pricing', authMiddleware, async (req, res) => {
        try {
            const item_name = (req.body.item_name || '').trim();
            const price = parseFloat(req.body.price);
            if (!item_name || isNaN(price) || price < 0) {
                return res.status(400).json({ error: 'item_name and valid price required' });
            }

            const { data, error } = await db
                .from('laundry_pricing')
                .upsert(
                    {
                        user_id: req.user.id,
                        item_name,
                        price,
                        updated_at: new Date().toISOString()
                    },
                    { onConflict: 'user_id,item_name' }
                )
                .select()
                .single();
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('laundry-pricing save:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/laundry-pricing/:id', authMiddleware, async (req, res) => {
        try {
            const { error } = await db
                .from('laundry_pricing')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('laundry-pricing delete:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── OWNER PIN ──────────────────────────────────────────────
    router.get('/api/owner-pin/status', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('subscriptions')
                .select('owner_pin_hash, revenue_locked')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;

            const hasPin = !!(data && data.owner_pin_hash);
            const locked = hasPin ? data.revenue_locked !== false : false;
            res.json({ has_pin: hasPin, locked });
        } catch (error) {
            console.error('owner-pin status:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/owner-pin/set', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
        try {
            const pin = String(req.body.pin || '').trim();
            const current = String(req.body.current_pin || '').trim();
            if (!/^\d{4,6}$/.test(pin)) {
                return res.status(400).json({ error: 'PIN must be 4–6 digits' });
            }

            const { data: sub, error: subErr } = await db
                .from('subscriptions')
                .select('user_id, owner_pin_hash, plan, status')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (subErr) throw subErr;

            if (sub && sub.owner_pin_hash) {
                const check = current ? verifyPinHash(current, sub.owner_pin_hash) : { valid: false };
                if (!check.valid) {
                    return res.status(403).json({
                        error: 'Current PIN is incorrect. Enter your existing PIN to change it.'
                    });
                }
            }

            const payload = {
                owner_pin_hash: hashPinScrypt(pin),
                revenue_locked: true
            };

            if (sub && sub.user_id) {
                const { error } = await db.from('subscriptions').update(payload).eq('user_id', req.user.id);
                if (error) throw error;
            } else {
                const { error } = await db
                    .from('subscriptions')
                    .insert({ user_id: req.user.id, plan: 'free', status: 'active', ...payload });
                if (error) throw error;
            }

            res.json({ success: true, has_pin: true, locked: true });
        } catch (error) {
            console.error('owner-pin set:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/owner-pin/verify', authMiddleware, pinVerifyLimiter, async (req, res) => {
        try {
            const pin = String(req.body.pin || '').trim();
            const { data, error } = await db
                .from('subscriptions')
                .select('owner_pin_hash, revenue_locked')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;

            if (!data || !data.owner_pin_hash) {
                return res.json({ ok: true, unlocked: true, has_pin: false, locked: false });
            }

            const verified = verifyPinHash(pin, data.owner_pin_hash);
            if (verified.valid) {
                const updateFields = { revenue_locked: false };
                if (verified.needsUpgrade) {
                    updateFields.owner_pin_hash = hashPinScrypt(pin);
                }
                await db.from('subscriptions').update(updateFields).eq('user_id', req.user.id);
                return res.json({ ok: true, unlocked: true, has_pin: true, locked: false });
            }

            return res.status(403).json({ ok: false, error: 'Incorrect PIN' });
        } catch (error) {
            console.error('owner-pin verify:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // Per-action PIN authorization (returns short-lived pin_token without unlocking revenue)
    router.post('/api/owner-pin/authorize', authMiddleware, pinVerifyLimiter, async (req, res) => {
        try {
            const pin = String(req.body.pin || req.body.owner_pin || '').trim();
            const action = String(req.body.action || 'risky_action').replace(/[^a-z0-9_:-]/gi, '').slice(0, 40) || 'risky_action';
            const { data, error } = await db
                .from('subscriptions')
                .select('owner_pin_hash')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;

            if (!data || !data.owner_pin_hash) {
                return res.json({
                    ok: true,
                    has_pin: false,
                    pin_token: signPinApprovalToken(req.user.id, action)
                });
            }

            if (!pin) {
                return res.status(403).json({ ok: false, code: 'PIN_REQUIRED', error: 'Enter your Owner PIN' });
            }

            const verified = verifyPinHash(pin, data.owner_pin_hash);
            if (!verified.valid) {
                return res.status(403).json({ ok: false, code: 'INVALID_PIN', error: 'Incorrect PIN' });
            }

            if (verified.needsUpgrade) {
                await db
                    .from('subscriptions')
                    .update({ owner_pin_hash: hashPinScrypt(pin) })
                    .eq('user_id', req.user.id);
            }

            return res.json({
                ok: true,
                has_pin: true,
                pin_token: signPinApprovalToken(req.user.id, action)
            });
        } catch (error) {
            console.error('owner-pin authorize:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── REVENUE LOCK ───────────────────────────────────────────
    router.get('/api/revenue/lock-status', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('subscriptions')
                .select('revenue_locked, owner_pin_hash')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;

            if (!data || !data.owner_pin_hash) {
                return res.json({ locked: false, has_pin: false });
            }
            const locked = data.revenue_locked !== undefined ? data.revenue_locked : true;
            res.json({ locked, has_pin: true });
        } catch (error) {
            console.error('Revenue lock status error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/revenue/lock', authMiddleware, async (req, res) => {
        try {
            const { lock } = req.body || {};
            const { data: sub, error: subError } = await db
                .from('subscriptions')
                .select('owner_pin_hash')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (subError) throw subError;

            if (!sub || !sub.owner_pin_hash) {
                return res.status(400).json({
                    error: 'Please set an owner PIN first before locking revenue.'
                });
            }

            const { data, error } = await db
                .from('subscriptions')
                .update({ revenue_locked: !!lock })
                .eq('user_id', req.user.id)
                .select('revenue_locked')
                .single();
            if (error) throw error;
            res.json({ locked: data.revenue_locked });
        } catch (error) {
            console.error('Revenue lock toggle error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── LOCATIONS ──────────────────────────────────────────────
    router.get('/api/locations', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('locations')
                .select('*')
                .eq('user_id', req.user.id)
                .order('is_default', { ascending: false })
                .order('name', { ascending: true });
            if (error) throw error;
            res.json(data || []);
        } catch (error) {
            console.error('List locations error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/locations', authMiddleware, async (req, res) => {
        try {
            const name = String(req.body.name || '').trim();
            if (!name) return res.status(400).json({ error: 'Location name is required' });
            const isDefault = !!req.body.is_default;
            if (isDefault) {
                await db.from('locations').update({ is_default: false }).eq('user_id', req.user.id);
            }
            const row = {
                user_id: req.user.id,
                name,
                address: String(req.body.address || '').trim() || null,
                phone: String(req.body.phone || '').trim() || null,
                is_default: isDefault
            };
            const { data, error } = await db.from('locations').insert(row).select().single();
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Create location error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/locations/:id', authMiddleware, async (req, res) => {
        try {
            const updates = {};
            if (req.body.name != null) updates.name = String(req.body.name).trim();
            if (req.body.address != null) updates.address = String(req.body.address).trim();
            if (req.body.phone != null) updates.phone = String(req.body.phone).trim();
            if (req.body.is_default != null) {
                updates.is_default = !!req.body.is_default;
                if (updates.is_default) {
                    await db.from('locations').update({ is_default: false }).eq('user_id', req.user.id);
                }
            }
            const { data, error } = await db
                .from('locations')
                .update(updates)
                .eq('id', req.params.id)
                .eq('user_id', req.user.id)
                .select()
                .single();
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Update location error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/locations/:id', authMiddleware, async (req, res) => {
        try {
            try {
                await db.from('jobs').update({ location_id: null }).eq('location_id', req.params.id).eq('user_id', req.user.id);
            } catch (eJ) { console.warn('clear job location_id', eJ.message || eJ); }
            try {
                await db.from('inventory').update({ location_id: null }).eq('location_id', req.params.id).eq('user_id', req.user.id);
            } catch (eI) { console.warn('clear inventory location_id', eI.message || eI); }
            const { error } = await db
                .from('locations')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('Delete location error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── BUSINESS SETTINGS ──────────────────────────────────────
    router.get('/api/business-settings', authMiddleware, async (req, res) => {
        try {
            res.json(await getBusinessSettings(req.user.id, db));
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/business-settings', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
        try {
            const settings = sanitizeBusinessSettings(req.body);
            const { error } = await db
                .from('business_settings')
                .upsert(
                    { user_id: req.user.id, settings, updated_at: new Date().toISOString() },
                    { onConflict: 'user_id' }
                );
            if (error) {
                const missing = /relation|does not exist|schema cache/i.test(error.message || '');
                return res.status(missing ? 503 : 500).json({
                    error: missing
                        ? 'Order settings are not set up yet. Run migrations_laundry_ops.sql in Supabase, then try again.'
                        : error.message,
                    code: missing ? 'MIGRATION_REQUIRED' : undefined
                });
            }
            res.json(settings);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // ─── LAUNDRY PRICE LIST ─────────────────────────────────────
    router.get('/api/price-list', authMiddleware, async (req, res) => {
        try {
            const list = await getPriceList(req.user.id, db);
            res.json({
                items: list.items,
                persisted: list.persisted,
                services: LAUNDRY_SERVICES,
                categories: PRICE_CATEGORIES
            });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/price-list', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
        try {
            const items = sanitizePriceList(req.body);
            const { error } = await db
                .from('price_lists')
                .upsert(
                    { user_id: req.user.id, items, updated_at: new Date().toISOString() },
                    { onConflict: 'user_id' }
                );
            if (error) {
                const missing = /relation|does not exist|schema cache/i.test(error.message || '');
                return res.status(missing ? 503 : 500).json({
                    error: missing
                        ? 'The price list is not set up yet. Run migrations_price_list.sql in Supabase, then try again.'
                        : error.message,
                    code: missing ? 'MIGRATION_REQUIRED' : undefined
                });
            }
            res.json({ items, persisted: true, services: LAUNDRY_SERVICES, categories: PRICE_CATEGORIES });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // ─── AUTO VEHICLE-SIZE PRICE MATRIX ─────────────────────────
    router.get('/api/auto-price-list', authMiddleware, async (req, res) => {
        try {
            const { settings, persisted } = await getBusinessSettings(req.user.id, db);
            res.json({
                items: Array.isArray(settings.auto_price_list) ? settings.auto_price_list : [],
                sizes: AUTO_VEHICLE_SIZES,
                starter: DEFAULT_AUTO_PRICE_STARTER,
                persisted: !!persisted
            });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/auto-price-list', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
        try {
            const incomingItems = Array.isArray(req.body) ? req.body : (req.body && req.body.items);
            const items = sanitizeAutoPriceList(incomingItems);
            const { settings: current } = await getBusinessSettings(req.user.id, db);
            const merged = sanitizeBusinessSettings({ ...current, auto_price_list: items });
            const { error } = await db
                .from('business_settings')
                .upsert(
                    { user_id: req.user.id, settings: merged, updated_at: new Date().toISOString() },
                    { onConflict: 'user_id' }
                );
            if (error) {
                const missing = /relation|does not exist|schema cache/i.test(error.message || '');
                return res.status(missing ? 503 : 500).json({
                    error: missing
                        ? 'Order settings are not set up yet. Run migrations_laundry_ops.sql in Supabase, then try again.'
                        : error.message,
                    code: missing ? 'MIGRATION_REQUIRED' : undefined
                });
            }
            res.json({ items: merged.auto_price_list, sizes: AUTO_VEHICLE_SIZES, starter: DEFAULT_AUTO_PRICE_STARTER, persisted: true });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = {
    createSettingsRouter,
    hashPinLegacy,
    hashPinScrypt,
    verifyPinHash
};
