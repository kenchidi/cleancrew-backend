'use strict';

const webpush = require('web-push');
const { supabase } = require('../config/supabase');

let configuredSignature = '';

function getVapidConfig() {
    const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = String(process.env.VAPID_SUBJECT || 'mailto:hello@cleancrewapp.com').trim();
    return {
        publicKey,
        privateKey,
        subject,
        configured: Boolean(publicKey && privateKey)
    };
}

function ensureVapidConfigured(client = webpush) {
    const cfg = getVapidConfig();
    if (!cfg.configured) return false;
    const sig = `${cfg.subject}|${cfg.publicKey}|${cfg.privateKey}`;
    if (configuredSignature !== sig && typeof client.setVapidDetails === 'function') {
        client.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
        configuredSignature = sig;
    }
    return true;
}

async function sendPushToUser(userId, payload, deps = {}) {
    const db = deps.db || supabase;
    const client = deps.webpush || webpush;
    if (!userId || !ensureVapidConfigured(client)) {
        return { sent: 0, skipped: true };
    }

    try {
        const { data: subs, error } = await db
            .from('push_subscriptions')
            .select('id, endpoint, p256dh, auth')
            .eq('user_id', userId);
        if (error || !Array.isArray(subs) || !subs.length) {
            return { sent: 0, reason: error ? error.message : 'no_subscriptions' };
        }

        const body = JSON.stringify({
            title: String(payload && payload.title ? payload.title : 'CleanCrew'),
            body: String(payload && payload.body ? payload.body : ''),
            url: String(payload && payload.url ? payload.url : '/dashboard.html'),
            tag: String(payload && payload.tag ? payload.tag : 'cleancrew-alert'),
            icon: '/android-chrome-192x192.png',
            badge: '/favicon-32x32.png'
        });

        let sent = 0;
        let removed = 0;
        await Promise.all(subs.map(async (sub) => {
            try {
                await client.sendNotification(
                    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                    body
                );
                sent += 1;
            } catch (err) {
                const status = err && err.statusCode;
                if (status === 404 || status === 410) {
                    removed += 1;
                    await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).eq('user_id', userId);
                }
            }
        }));
        return { sent, removed };
    } catch (e) {
        console.warn('sendPushToUser:', e && e.message ? e.message : e);
        return { sent: 0, error: e && e.message };
    }
}

module.exports = {
    getVapidConfig,
    ensureVapidConfigured,
    sendPushToUser
};
