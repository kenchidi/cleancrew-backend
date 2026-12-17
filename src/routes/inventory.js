'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { insertWithSchemaFallback, updateWithSchemaFallback } = require('../services/dbHelpers');
const { checkPlanLimit } = require('../services/credits');

function sanitizePhotoUrl(val) {
    if (val === null) return null;
    if (val === undefined) return undefined;
    const s = String(val || '').trim();
    if (!s) return null;
    if ((s.startsWith('data:image/') || s.startsWith('https://') || s.startsWith('http://')) && s.length <= 280000) {
        return s;
    }
    return undefined;
}

function createInventoryRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    router.get('/api/inventory', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('inventory')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false });
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error fetching inventory:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/inventory', authMiddleware, async (req, res) => {
        try {
            const limitCheck = await checkPlanLimit(req.user.id, 'inventory', db);
            if (!limitCheck.allowed) {
                return res.status(403).json({
                    error: limitCheck.message,
                    limit: limitCheck.limit,
                    count: limitCheck.count,
                    plan: limitCheck.plan,
                    code: limitCheck.code || 'LIMIT_REACHED'
                });
            }

            const item = {
                name: req.body.name,
                category: req.body.category || 'cleaning',
                quantity: req.body.quantity,
                min_stock: req.body.min_stock,
                unit: req.body.unit,
                notes: req.body.notes,
                location_id: req.body.location_id || null,
                photo_url: sanitizePhotoUrl(req.body.photo_url),
                user_id: req.user.id
            };
            Object.keys(item).forEach((k) => {
                if (item[k] === undefined) delete item[k];
            });

            const { data, error } = await insertWithSchemaFallback(
                'inventory',
                item,
                ['location_id', 'unit', 'notes', 'min_stock', 'category', 'mode', 'photo_url'],
                db
            );
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error creating inventory item:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/inventory/:id', authMiddleware, async (req, res) => {
        try {
            const updates = {
                name: req.body.name,
                category: req.body.category,
                quantity: req.body.quantity,
                min_stock: req.body.min_stock,
                unit: req.body.unit,
                notes: req.body.notes,
                location_id: req.body.location_id,
                photo_url: sanitizePhotoUrl(req.body.photo_url)
            };
            Object.keys(updates).forEach((k) => {
                if (updates[k] === undefined) delete updates[k];
            });

            const { data, error } = await updateWithSchemaFallback(
                'inventory',
                req.params.id,
                req.user.id,
                updates,
                ['location_id', 'unit', 'notes', 'min_stock', 'category', 'mode', 'photo_url'],
                db
            );
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error updating inventory item:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/inventory/:id', authMiddleware, async (req, res) => {
        try {
            const { error } = await db
                .from('inventory')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('Error deleting inventory item:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createInventoryRouter };
