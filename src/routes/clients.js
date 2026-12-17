'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { cleanPhoneValue } = require('../services/dbHelpers');
const { checkPlanLimit } = require('../services/credits');
const { findClientByPhone } = require('../services/clients');
const { searchVehicles } = require('../services/vehicles');

function createClientsRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    router.get('/api/clients', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('clients')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false });
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error fetching clients:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/clients', authMiddleware, async (req, res) => {
        try {
            const limitCheck = await checkPlanLimit(req.user.id, 'clients', db);
            if (!limitCheck.allowed) {
                return res.status(403).json({
                    error: limitCheck.message,
                    limit: limitCheck.limit,
                    count: limitCheck.count,
                    plan: limitCheck.plan,
                    code: limitCheck.code || 'LIMIT_REACHED'
                });
            }

            const name = (req.body.name || '').toString().trim();
            if (!name) {
                return res.status(400).json({ error: 'Client name is required' });
            }

            const phone = cleanPhoneValue(req.body.phone);
            if (phone) {
                const existing = await findClientByPhone(req.user.id, phone, null, db);
                if (existing) {
                    return res.status(409).json({
                        error: `A client with this phone number already exists (${existing.name}).`,
                        code: 'DUPLICATE_PHONE',
                        existing_client: existing
                    });
                }
            }

            const client = {
                user_id: req.user.id,
                name,
                phone,
                email: (req.body.email || '').toString().trim() || null,
                location: (req.body.location || '').toString().trim() || null,
                notes: (req.body.notes || '').toString().trim() || null
            };

            let { data, error } = await db.from('clients').insert(client).select().single();

            if (error && /location|column|schema/i.test(error.message || '')) {
                const minimal = {
                    user_id: req.user.id,
                    name: client.name,
                    phone: client.phone,
                    email: client.email,
                    notes: client.notes
                };
                const retry = await db.from('clients').insert(minimal).select().single();
                data = retry.data;
                error = retry.error;
            }

            if (error) {
                return res.status(400).json({ error: error.message });
            }

            res.json(data);
        } catch (error) {
            console.error('Error creating client:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/clients/:id', authMiddleware, async (req, res) => {
        try {
            const patch = {};
            ['name', 'phone', 'email', 'location', 'notes'].forEach((k) => {
                if (req.body[k] !== undefined) {
                    const v = req.body[k];
                    patch[k] = typeof v === 'string' ? v.trim() : v;
                }
            });
            if (patch.phone !== undefined) {
                patch.phone = cleanPhoneValue(patch.phone);
                if (patch.phone) {
                    const dup = await findClientByPhone(req.user.id, patch.phone, req.params.id, db);
                    if (dup) {
                        return res.status(409).json({
                            error: `Another client already uses this phone number (${dup.name}).`,
                            code: 'DUPLICATE_PHONE'
                        });
                    }
                }
            }
            if (!Object.keys(patch).length) {
                return res.status(400).json({ error: 'No fields to update' });
            }

            const { data, error } = await db
                .from('clients')
                .update(patch)
                .eq('id', req.params.id)
                .eq('user_id', req.user.id)
                .select()
                .single();

            if (error) {
                if (/location|column|schema/i.test(error.message || '')) {
                    delete patch.location;
                    if (!Object.keys(patch).length) {
                        return res.status(400).json({
                            error: 'Add a location column on clients in Supabase to save location'
                        });
                    }
                    const retry = await db
                        .from('clients')
                        .update(patch)
                        .eq('id', req.params.id)
                        .eq('user_id', req.user.id)
                        .select()
                        .single();
                    if (retry.error) return res.status(400).json({ error: retry.error.message });
                    return res.json(retry.data);
                }
                return res.status(400).json({ error: error.message });
            }
            res.json(data);
        } catch (error) {
            console.error('Error updating client:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/clients/:id', authMiddleware, async (req, res) => {
        try {
            const { error } = await db
                .from('clients')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('Error deleting client:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/vehicles', authMiddleware, async (req, res) => {
        try {
            const vehicles = await searchVehicles(req.user.id, req.query.q || '', db);
            res.json({ vehicles });
        } catch (error) {
            console.error('Error searching vehicles:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createClientsRouter };
