'use strict';

const express = require('express');
const { FRONTEND_URL } = require('../config/env');
const { supabase, supabaseAuth } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { createRateLimiter } = require('../middleware/rateLimit');
const { ensureCreditWallet, getUserPlan } = require('../services/credits');
const { getBusinessSettings } = require('../services/pricing');
const { defaultShopCode, getPermissionsForRole } = require('../services/staffAuth');

function createAuthRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authClient = deps.authClient || supabaseAuth;
    const authMiddleware = deps.authenticate || authenticate;
    const authLimiter = deps.authLimiter || createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 25,
        message: 'Too many authentication attempts. Please wait a few minutes and try again.'
    });

    router.get('/api/test', (req, res) => {
        res.json({
            message: 'CORS is working!',
            timestamp: new Date().toISOString()
        });
    });

    router.get('/api/health', (req, res) => {
        res.json({
            status: 'ok',
            time: new Date().toISOString()
        });
    });

    router.post('/api/auth/signup', authLimiter, async (req, res) => {
        try {
            const { name, email, password } = req.body || {};
            if (!name || !email || !password) {
                return res.status(400).json({ error: 'All fields are required' });
            }

            const { data: authData, error: authError } = await authClient.auth.signUp({
                email,
                password,
                options: {
                    data: { name },
                    emailRedirectTo: `${FRONTEND_URL}/login.html?confirmed=1`
                }
            });

            if (authError) throw authError;

            await db
                .from('subscriptions')
                .insert({
                    user_id: authData.user.id,
                    status: 'active',
                    trial_end: null,
                    plan: 'free'
                });

            try {
                await ensureCreditWallet(authData.user.id, db);
            } catch (walletErr) {
                console.error('Credit wallet on signup (non-fatal):', walletErr.message || walletErr);
            }

            res.json({
                success: true,
                user: authData.user,
                requires_confirmation: true,
                message: 'Please check your email to confirm your account.'
            });
        } catch (error) {
            console.error('Signup error:', error);
            res.status(400).json({ error: error.message });
        }
    });

    router.post('/api/auth/login', authLimiter, async (req, res) => {
        try {
            const { email, password } = req.body || {};
            if (!email || !password) {
                return res.status(400).json({ error: 'Email and password are required' });
            }

            const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
                email,
                password
            });

            if (authError) throw authError;

            if (!authData.user.email_confirmed_at) {
                return res.status(403).json({
                    error: 'Please confirm your email address before logging in. Check your inbox for the confirmation link.',
                    requires_confirmation: true,
                    email
                });
            }

            const { data: sub } = await db
                .from('subscriptions')
                .select('*')
                .eq('user_id', authData.user.id)
                .maybeSingle();

            try {
                await ensureCreditWallet(authData.user.id, db);
            } catch (walletErr) {
                console.error('Credit wallet on login (non-fatal):', walletErr.message || walletErr);
            }

            try {
                const { settings: curBiz } = await getBusinessSettings(authData.user.id, db);
                const nextCode = curBiz.shop_code || defaultShopCode(authData.user.id);
                if (!curBiz.shop_code || !curBiz.owner_email) {
                    await db
                        .from('business_settings')
                        .upsert(
                            {
                                user_id: authData.user.id,
                                settings: { ...curBiz, shop_code: nextCode, owner_email: String(authData.user.email || '').toLowerCase() },
                                updated_at: new Date().toISOString()
                            },
                            { onConflict: 'user_id' }
                        );
                }
            } catch (_) {}

            res.json({
                token: authData.session.access_token,
                refresh_token: authData.session.refresh_token,
                expires_in: authData.session.expires_in,
                user: {
                    id: authData.user.id,
                    email: authData.user.email,
                    name: authData.user.user_metadata?.name,
                    subscription: sub || { status: 'active', plan: 'free' }
                }
            });
        } catch (error) {
            console.error('Login error:', error);
            res.status(401).json({ error: error.message });
        }
    });

    router.post('/api/auth/refresh', async (req, res) => {
        try {
            const { refresh_token } = req.body || {};
            if (!refresh_token) {
                return res.status(400).json({ error: 'refresh_token is required' });
            }

            const { data, error } = await authClient.auth.refreshSession({ refresh_token });
            if (error || !data.session) {
                return res.status(401).json({ error: 'Invalid or expired refresh token' });
            }

            res.json({
                token: data.session.access_token,
                refresh_token: data.session.refresh_token,
                expires_in: data.session.expires_in
            });
        } catch (error) {
            console.error('Token refresh error:', error);
            res.status(401).json({ error: error.message });
        }
    });

    router.post('/api/auth/reset-password', authLimiter, async (req, res) => {
        try {
            const { email } = req.body || {};
            if (!email) {
                return res.status(400).json({ error: 'Email is required' });
            }

            const { error } = await authClient.auth.resetPasswordForEmail(email, {
                redirectTo: `${FRONTEND_URL}/reset-password.html`
            });
            if (error) throw error;

            res.json({ success: true, message: 'Password reset email sent' });
        } catch (error) {
            console.error('Password reset error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/auth/resend-confirmation', authLimiter, async (req, res) => {
        try {
            const { email } = req.body || {};
            if (!email) {
                return res.status(400).json({ error: 'Email is required' });
            }

            const { error } = await authClient.auth.resend({
                type: 'signup',
                email,
                options: {
                    emailRedirectTo: `${FRONTEND_URL}/login.html?confirmed=1`
                }
            });
            if (error) throw error;

            res.json({
                success: true,
                message: 'Confirmation email resent successfully. Please check your inbox.'
            });
        } catch (error) {
            console.error('Resend confirmation error:', error);
            res.status(400).json({ error: error.message });
        }
    });

    router.get('/api/user', authMiddleware, async (req, res) => {
        try {
            const plan = await getUserPlan(req.user.id, db);
            let shopCode = defaultShopCode(req.user.id);
            try {
                const { settings: curBiz } = await getBusinessSettings(req.user.id, db);
                if (curBiz && curBiz.shop_code) {
                    shopCode = curBiz.shop_code;
                } else if (!req.actor || !req.actor.isStaff) {
                    await db
                        .from('business_settings')
                        .upsert(
                            {
                                user_id: req.user.id,
                                settings: { ...curBiz, shop_code: shopCode, owner_email: String(req.user.email || '').toLowerCase() },
                                updated_at: new Date().toISOString()
                            },
                            { onConflict: 'user_id' }
                        );
                }
            } catch (_) {}
            res.json({
                id: req.user.id,
                email: req.user.email,
                name: req.user.user_metadata?.name || '',
                email_confirmed: !!req.user.email_confirmed_at,
                plan,
                shop_code: shopCode,
                actor: req.actor || {
                    isStaff: false,
                    staffId: null,
                    staffName: (req.user.user_metadata && req.user.user_metadata.name) || req.user.email || 'Owner',
                    accessRole: 'owner',
                    permissions: getPermissionsForRole('owner')
                }
            });
        } catch (error) {
            console.error('Get user error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createAuthRouter };
