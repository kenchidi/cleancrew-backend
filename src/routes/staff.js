'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { checkPlanLimit } = require('../services/credits');

function createStaffRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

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

            res.json(list.map((s) => Object.assign({}, s, { jobs_assigned: counts[String(s.id)] || 0 })));
        } catch (error) {
            console.error('Error fetching staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/staff', authMiddleware, async (req, res) => {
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

            const staff = {
                user_id: req.user.id,
                name,
                phone: (req.body.phone || '').toString().trim() || null,
                email: (req.body.email || '').toString().trim() || null,
                role: (req.body.role || 'Cleaner').toString().trim() || 'Cleaner'
            };

            let { data, error } = await db.from('staff').insert(staff).select().single();
            if (error && /column|schema|email/i.test(error.message || '')) {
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

            res.json(data);
        } catch (error) {
            console.error('Error creating staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/staff/:id', authMiddleware, async (req, res) => {
        try {
            const patch = {};
            ['name', 'phone', 'email', 'role'].forEach((k) => {
                if (req.body[k] !== undefined) {
                    const v = req.body[k];
                    patch[k] = typeof v === 'string' ? v.trim() : v;
                }
            });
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
            res.json(data);
        } catch (error) {
            console.error('Error updating staff:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/staff/:id', authMiddleware, async (req, res) => {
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

    return router;
}

module.exports = { createStaffRouter };
