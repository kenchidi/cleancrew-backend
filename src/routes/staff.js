'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { createRateLimiter } = require('../middleware/rateLimit');
const { checkPlanLimit } = require('../services/credits');
const { hashPinScrypt, verifyPinHash } = require('../services/audit');
const { cleanPhoneValue } = require('../services/dbHelpers');
const {
    normalizeStaffRole,
    getPermissionsForRole,
    requirePermission,
    defaultShopCode,
    signStaffSessionToken
} = require('../services/staffAuth');

function sanitizeStaffRow(s) {
    if (!s || typeof s !== 'object') return s;
    const copy = Object.assign({}, s);
    const hasPin = !!copy.pin_hash;
    delete copy.pin_hash;
    copy.has_pin = hasPin;
    copy.access_role = normalizeStaffRole(copy.access_role || copy.role);
    copy.login_enabled = !!copy.login_enabled && hasPin;
    return copy;
}

function createStaffRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;
    const staffLoginLimiter = deps.staffLoginLimiter || createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 20,
        message: 'Too many staff PIN attempts. Please wait 15 minutes and try again.'
    });

    router.get('/api/staff', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const { data, error } = await db
                .from('staff')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            if (error) throw error;

            const list = data || [];
            const counts = {};
            list.forEach((s) => { counts[String(s.id)] = 0; });

            if (list.length) {
                try {
                    const ids = list.map((s) => s.id);
                    const { data: links, error: cErr } = await db
                        .from('job_staff')
                        .select('staff_id')
                        .in('staff_id', ids);
                    if (!cErr && links) {
                        links.forEach((row) => {
                            const k = String(row.staff_id);
                            if (counts[k] !== undefined) counts[k] += 1;
                        });
                    }
                } catch (e) {
                    console.warn('job_staff counts error:', e.message || e);
                }
            }

            res.json(list.map((s) => Object.assign(sanitizeStaffRow(s), { jobs_assigned: counts[String(s.id)] || 0 })));
        } catch (error) {
            console.error('Error fetching staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/staff', authMiddleware, requirePermission('manage_staff'), async (req, res) => {
        try {
            const limitCheck = await checkPlanLimit(req.user.id, 'staff', db);
            if (!limitCheck.allowed) {
                return res.status(403).json({
                    error: limitCheck.message,
                    limit: limitCheck.limit,
                    count: limitCheck.count,
                    plan: limitCheck.plan,
                    code: limitCheck.code || 'LIMIT_REACHED'
                });
            }

            const name = (req.body.name || req.body.full_name || '').toString().trim();
            if (!name) return res.status(400).json({ error: 'Staff name is required' });

            const roleLabel = (req.body.role || 'Cleaner').toString().trim() || 'Cleaner';
            const accessRole = normalizeStaffRole(req.body.access_role || roleLabel);
            const rawPin = req.body.pin != null ? String(req.body.pin).trim() : '';
            if (rawPin && !/^\d{4,6}$/.test(rawPin)) {
                return res.status(400).json({ error: 'Staff PIN must be 4 to 6 digits' });
            }

            const staff = {
                user_id: req.user.id,
                name,
                phone: cleanPhoneValue(req.body.phone) || (req.body.phone || '').toString().trim() || null,
                email: (req.body.email || '').toString().trim() || null,
                role: roleLabel,
                access_role: accessRole,
                login_enabled: rawPin ? (req.body.login_enabled !== false) : false
            };
            if (rawPin) {
                staff.pin_hash = hashPinScrypt(rawPin);
            }

            let { data, error } = await db.from('staff').insert(staff).select().single();
            if (error && /column|schema|access_role|pin_hash|login_enabled/i.test(error.message || '')) {
                if (rawPin) {
                    return res.status(503).json({
                        error: 'Staff login columns are not set up yet. Run migrations_staff_logins.sql in Supabase first.',
                        code: 'MIGRATION_REQUIRED'
                    });
                }
                const minimal = {
                    user_id: req.user.id,
                    name,
                    phone: staff.phone,
                    role: staff.role
                };
                const retry = await db.from('staff').insert(minimal).select().single();
                data = retry.data;
                error = retry.error;
            }

            if (error) {
                const msg = error.message || 'Failed to create staff';
                if (/row-level security|RLS/i.test(msg)) {
                    return res.status(500).json({
                        error: 'Could not save staff (database security). Check SUPABASE_SERVICE_ROLE_KEY on Render.',
                        code: 'RLS_STAFF_INSERT',
                        detail: msg
                    });
                }
                return res.status(400).json({ error: msg });
            }

            res.json(sanitizeStaffRow(data));
        } catch (error) {
            console.error('Error creating staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/staff/:id', authMiddleware, requirePermission('manage_staff'), async (req, res) => {
        try {
            const patch = {};
            ['name', 'phone', 'email', 'role'].forEach((k) => {
                if (req.body[k] !== undefined) {
                    const v = req.body[k];
                    patch[k] = typeof v === 'string' ? v.trim() : v;
                }
            });
            if (req.body.access_role !== undefined) {
                patch.access_role = normalizeStaffRole(req.body.access_role);
            }
            if (req.body.login_enabled !== undefined) {
                patch.login_enabled = !!req.body.login_enabled;
            }
            if (req.body.pin !== undefined && req.body.pin !== '') {
                const rawPin = String(req.body.pin).trim();
                if (!/^\d{4,6}$/.test(rawPin)) {
                    return res.status(400).json({ error: 'Staff PIN must be 4 to 6 digits' });
                }
                patch.pin_hash = hashPinScrypt(rawPin);
                if (req.body.login_enabled === undefined) {
                    patch.login_enabled = true;
                }
            }
            if (!Object.keys(patch).length) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }

            const { data, error } = await db
                .from('staff')
                .update(patch)
                .eq('id', req.params.id)
                .eq('user_id', req.user.id)
                .select()
                .single();
            if (error) throw error;
            res.json(sanitizeStaffRow(data));
        } catch (error) {
            console.error('Error updating staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/staff/:id', authMiddleware, requirePermission('manage_staff'), async (req, res) => {
        try {
            const { error } = await db
                .from('staff')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('Error deleting staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // Switch active shop device into a staff session using their PIN
    router.post('/api/staff/switch', authMiddleware, staffLoginLimiter, async (req, res) => {
        try {
            const staffId = req.body && req.body.staff_id;
            const pin = String((req.body && req.body.pin) || '').trim();
            if (!staffId || !pin) {
                return res.status(400).json({ error: 'Staff member and PIN are required' });
            }

            const { data: staff, error } = await db
                .from('staff')
                .select('*')
                .eq('id', staffId)
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;
            if (!staff || !staff.login_enabled || !staff.pin_hash) {
                return res.status(403).json({ error: 'Staff login is not enabled for this staff member' });
            }
            if (!verifyPinHash(pin, staff.pin_hash).valid) {
                return res.status(401).json({ error: 'Incorrect staff PIN' });
            }

            const accessRole = normalizeStaffRole(staff.access_role || staff.role);
            const token = signStaffSessionToken({
                ownerId: req.user.id,
                ownerEmail: req.user.email || '',
                staffId: staff.id,
                staffName: staff.name,
                accessRole
            });

            try {
                await db.from('staff').update({ last_login_at: new Date().toISOString() }).eq('id', staff.id);
            } catch (_) {}

            res.json({
                token,
                user: { id: req.user.id, email: req.user.email || staff.name, is_staff: true },
                actor: {
                    isStaff: true,
                    staffId: staff.id,
                    staffName: staff.name,
                    accessRole,
                    permissions: getPermissionsForRole(accessRole)
                }
            });
        } catch (error) {
            console.error('Staff switch error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // Standalone staff login from login.html using Shop Code / Owner Email + Staff Name/Phone + PIN
    router.post('/api/staff/login', staffLoginLimiter, async (req, res) => {
        try {
            const shop = String((req.body && req.body.shop) || '').trim();
            const identifier = String((req.body && req.body.identifier) || '').trim();
            const pin = String((req.body && req.body.pin) || '').trim();
            if (!shop || !identifier || !pin) {
                return res.status(400).json({ error: 'Shop code/email, staff name or phone, and PIN are required' });
            }

            const shopLower = shop.toLowerCase();
            const shopUpper = shop.toUpperCase();
            const { data: bizRows, error: bizErr } = await db
                .from('business_settings')
                .select('user_id, settings');
            if (bizErr) throw bizErr;

            const matchedBiz = (bizRows || []).find((row) => {
                const s = (row && row.settings) || {};
                const code = String(s.shop_code || defaultShopCode(row.user_id)).toUpperCase();
                const ownerEmail = String(s.owner_email || '').toLowerCase();
                return code === shopUpper || (ownerEmail && ownerEmail === shopLower);
            });
            if (!matchedBiz) {
                return res.status(404).json({ error: 'Shop not found. Check the Shop Code or Owner Email.' });
            }

            const ownerId = matchedBiz.user_id;
            const ownerEmail = (matchedBiz.settings && matchedBiz.settings.owner_email) || '';

            const { data: staffRows, error: staffErr } = await db
                .from('staff')
                .select('*')
                .eq('user_id', ownerId);
            if (staffErr) throw staffErr;

            const idLower = identifier.toLowerCase();
            const idPhone = cleanPhoneValue(identifier) || identifier.replace(/\D/g, '');
            const staff = (staffRows || []).find((s) => {
                const nameMatch = String(s.name || '').trim().toLowerCase() === idLower;
                const phoneClean = cleanPhoneValue(s.phone) || '';
                const phoneDigits = String(s.phone || '').replace(/\D/g, '');
                const phoneMatch = (idPhone && phoneClean === idPhone) || (idPhone && phoneDigits && phoneDigits === idPhone);
                return nameMatch || phoneMatch;
            });

            if (!staff || !staff.login_enabled || !staff.pin_hash) {
                return res.status(401).json({ error: 'Staff member not found or login not enabled' });
            }
            if (!verifyPinHash(pin, staff.pin_hash).valid) {
                return res.status(401).json({ error: 'Incorrect staff PIN' });
            }

            const accessRole = normalizeStaffRole(staff.access_role || staff.role);
            const token = signStaffSessionToken({
                ownerId,
                ownerEmail,
                staffId: staff.id,
                staffName: staff.name,
                accessRole
            });

            try {
                await db.from('staff').update({ last_login_at: new Date().toISOString() }).eq('id', staff.id);
            } catch (_) {}

            res.json({
                token,
                user: { id: ownerId, email: ownerEmail || staff.name, is_staff: true },
                actor: {
                    isStaff: true,
                    staffId: staff.id,
                    staffName: staff.name,
                    accessRole,
                    permissions: getPermissionsForRole(accessRole)
                }
            });
        } catch (error) {
            console.error('Staff login error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createStaffRouter };
