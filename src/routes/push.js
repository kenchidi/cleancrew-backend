'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { getVapidConfig, sendPushToUser } = require('../services/push');

function createPushRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    router.get('/api/push/vapid-key', authMiddleware, (req, res) => {
        const cfg = getVapidConfig();
        res.json({
            configured: cfg.configured,
            publicKey: cfg.configured ? cfg.publicKey : null
        });
    });

    router.get('/api/push/status', authMiddleware, async (req, res) => {
        try {
            const cfg = getVapidConfig();
            const { data, error } = await db
                .from('push_subscriptions')
                .select('id, endpoint, updated_at')
                .eq('user_id', req.user.id);
            if (error) {
                if (/relation|does not exist|push_subscriptions/i.test(error.message || '')) {
                    return res.json({ configured: cfg.configured, subscribed: false, count: 0, migration_required: true });
                }
                throw error;
            }
            const rows = Array.isArray(data) ? data : [];
            res.json({
                configured: cfg.configured,
                subscribed: rows.length > 0,
                count: rows.length
            });
        } catch (error) {
            console.error('push status:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/push/subscribe', authMiddleware, async (req, res) => {
        try {
            const sub = req.body && (req.body.subscription || req.body);
            const endpoint = String((sub && sub.endpoint) || '').trim();
            const p256dh = String((sub && sub.keys && sub.keys.p256dh) || '').trim();
            const auth = String((sub && sub.keys && sub.keys.auth) || '').trim();

            if (!endpoint || !p256dh || !auth) {
                return res.status(400).json({ error: 'Valid push subscription (endpoint and keys) is required.' });
            }

            const now = new Date().toISOString();
            const row = {
                user_id: req.user.id,
                endpoint,
                p256dh,
                auth,
                user_agent: String(req.headers['user-agent'] || '').slice(0, 240) || null,
                actor_role: req.actor ? req.actor.accessRole : 'owner',
                updated_at: now
            };

            const { data: existing } = await db
                .from('push_subscriptions')
                .select('id')
                .eq('endpoint', endpoint)
                .maybeSingle();

            if (existing && existing.id) {
                const { error } = await db
                    .from('push_subscriptions')
                    .update(row)
                    .eq('id', existing.id);
                if (error) throw error;
            } else {
                const { error } = await db
                    .from('push_subscriptions')
                    .insert(row);
                if (error) {
                    if (/relation|does not exist|push_subscriptions/i.test(error.message || '')) {
                        return res.status(503).json({
                            error: 'Run migrations_push_notifications.sql in Supabase first.',
                            code: 'MIGRATION_REQUIRED'
                        });
                    }
                    throw error;
                }
            }

            res.json({ success: true });
        } catch (error) {
            console.error('push subscribe:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/push/unsubscribe', authMiddleware, async (req, res) => {
        try {
            const endpoint = String((req.body && req.body.endpoint) || '').trim();
            if (!endpoint) {
                return res.status(400).json({ error: 'endpoint is required' });
            }
            const { error } = await db
                .from('push_subscriptions')
                .delete()
                .eq('user_id', req.user.id)
                .eq('endpoint', endpoint);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('push unsubscribe:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/push/test', authMiddleware, async (req, res) => {
        try {
            const cfg = getVapidConfig();
            if (!cfg.configured) {
                return res.status(503).json({
                    error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured on the server yet.',
                    code: 'VAPID_NOT_CONFIGURED'
                });
            }
            const result = await sendPushToUser(req.user.id, {
                title: '🔔 CleanCrew Alerts Active',
                body: 'You will now receive instant alerts for missing tools, voids, cash closes & new bookings.',
                url: '/dashboard.html',
                tag: 'cleancrew-test'
            }, { db, webpush: deps.webpush });
            res.json({ success: true, ...result });
        } catch (error) {
            console.error('push test:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createPushRouter };
