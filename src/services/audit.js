'use strict';

const crypto = require('crypto');
const { PIN_PEPPER } = require('../config/env');
const { supabase } = require('../config/supabase');

function hashPinLegacy(pin) {
    return crypto
        .createHash('sha256')
        .update(String(pin) + PIN_PEPPER)
        .digest('hex');
}

function hashPinScrypt(pin) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(pin) + PIN_PEPPER, salt, 32).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifyPinHash(pin, storedHash) {
    const hashStr = String(storedHash || '');
    if (hashStr.startsWith('scrypt$')) {
        const parts = hashStr.split('$');
        if (parts.length !== 3) return { valid: false, needsUpgrade: false };
        const [, salt, expectedHex] = parts;
        const derived = crypto.scryptSync(String(pin) + PIN_PEPPER, salt, 32);
        const expected = Buffer.from(expectedHex, 'hex');
        if (derived.length !== expected.length) return { valid: false, needsUpgrade: false };
        return { valid: crypto.timingSafeEqual(derived, expected), needsUpgrade: false };
    }
    const legacy = Buffer.from(hashPinLegacy(pin));
    const stored = Buffer.from(hashStr);
    const valid = legacy.length === stored.length && crypto.timingSafeEqual(legacy, stored);
    return { valid, needsUpgrade: valid };
}

/**
 * Issue a short-lived HMAC token (valid for 2 minutes) so a frontend modal
 * can verify the Owner PIN once and attach pin_token to the immediate action
 * without toggling global revenue_locked.
 */
function signPinApprovalToken(userId, action = 'risky_action', ttlMs = 2 * 60 * 1000) {
    const exp = Date.now() + ttlMs;
    const payload = `${userId}:${action}:${exp}`;
    const sig = crypto.createHmac('sha256', PIN_PEPPER).update(payload).digest('hex');
    return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

function verifyPinApprovalToken(token, userId) {
    try {
        const decoded = Buffer.from(String(token || ''), 'base64url').toString('utf8');
        const parts = decoded.split(':');
        if (parts.length !== 4) return false;
        const [tokUser, action, expStr, sig] = parts;
        if (tokUser !== String(userId)) return false;
        const exp = Number(expStr);
        if (!isFinite(exp) || Date.now() > exp) return false;
        const expected = crypto.createHmac('sha256', PIN_PEPPER).update(`${tokUser}:${action}:${expStr}`).digest('hex');
        const a = Buffer.from(sig);
        const b = Buffer.from(expected);
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch (e) {
        return false;
    }
}

/**
 * Per-action Owner PIN gate (does NOT unlock global revenue_locked).
 * If the account has NO owner_pin_hash configured yet, returns { ok: true, hasPin: false, pinApproved: false }.
 * If an owner_pin_hash IS configured, requires valid owner_pin or pin_token.
 */
async function requireOwnerPinForAction(userId, bodyOrQuery = {}, db = supabase) {
    const { data, error } = await db
        .from('subscriptions')
        .select('owner_pin_hash')
        .eq('user_id', userId)
        .maybeSingle();

    if (error) throw error;
    if (!data || !data.owner_pin_hash) {
        return { ok: true, hasPin: false, pinApproved: false };
    }

    const token = bodyOrQuery.pin_token;
    if (token && verifyPinApprovalToken(token, userId)) {
        return { ok: true, hasPin: true, pinApproved: true };
    }

    const pin = String(bodyOrQuery.owner_pin || bodyOrQuery.pin || '').trim();
    if (!pin) {
        return {
            ok: false,
            hasPin: true,
            status: 403,
            code: 'PIN_REQUIRED',
            error: 'Owner PIN is required to approve this action.'
        };
    }

    const verified = verifyPinHash(pin, data.owner_pin_hash);
    if (!verified.valid) {
        return {
            ok: false,
            hasPin: true,
            status: 403,
            code: 'INVALID_PIN',
            error: 'Incorrect Owner PIN.'
        };
    }

    if (verified.needsUpgrade) {
        await db
            .from('subscriptions')
            .update({ owner_pin_hash: hashPinScrypt(pin) })
            .eq('user_id', userId);
    }

    return { ok: true, hasPin: true, pinApproved: true };
}

/**
 * Append-only audit log writer. Non-fatal if migration hasn't been run yet.
 */
async function recordAuditLog({
    userId,
    entityType,
    entityId,
    action,
    reason = null,
    beforeData = null,
    afterData = null,
    pinApproved = false,
    actorLabel = null
}, db = supabase) {
    try {
        const row = {
            user_id: userId,
            entity_type: String(entityType || 'unknown'),
            entity_id: String(entityId || ''),
            action: String(action || 'update'),
            reason: reason ? String(reason).trim().slice(0, 400) : null,
            before_data: beforeData || null,
            after_data: afterData || null,
            pin_approved: !!pinApproved,
            actor_label: actorLabel ? String(actorLabel).slice(0, 120) : null
        };
        const { data, error } = await db.from('audit_logs').insert(row).select().single();
        if (error) {
            if (!/relation|does not exist|schema cache/i.test(error.message || '')) {
                console.warn('audit_logs insert:', error.message);
            }
            return null;
        }
        return data;
    } catch (e) {
        console.warn('recordAuditLog:', e.message || e);
        return null;
    }
}

module.exports = {
    hashPinLegacy,
    hashPinScrypt,
    verifyPinHash,
    signPinApprovalToken,
    verifyPinApprovalToken,
    requireOwnerPinForAction,
    recordAuditLog
};
