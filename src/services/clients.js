'use strict';

const { supabase } = require('../config/supabase');
const { cleanPhoneValue, normalizePhoneKey } = require('./dbHelpers');

/**
 * Find an existing client for a user by normalized phone number.
 * Returns the matched client row or null.
 */
async function findClientByPhone(userId, phone, excludeId = null, db = supabase) {
    const key = normalizePhoneKey(phone);
    if (!key) return null;

    const { data, error } = await db
        .from('clients')
        .select('id, name, phone, location')
        .eq('user_id', userId);
    if (error || !data) return null;

    return data.find((c) => {
        if (excludeId && String(c.id) === String(excludeId)) return false;
        const ck = normalizePhoneKey(c.phone);
        return ck && ck === key;
    }) || null;
}

/**
 * Auto-save client when creating a job.
 * Deduplication rule:
 * - Phone number is the unique identifier. Two clients with the same name but
 *   different phone numbers are NEVER merged.
 * - Name-only fallback applies ONLY when no phone is provided AND the existing
 *   matched client also has no phone.
 */
async function ensureClientFromJob(userId, clientName, phone, location, db = supabase) {
    const name = String(clientName || '').trim();
    if (!name) return null;
    const phoneVal = cleanPhoneValue(phone);
    const phoneKey = normalizePhoneKey(phoneVal);
    const locationVal = String(location || '').trim() || null;

    try {
        if (phoneKey) {
            const byPhone = await findClientByPhone(userId, phoneVal, null, db);
            if (byPhone) {
                const patch = {};
                if (locationVal && !byPhone.location) patch.location = locationVal;
                if (Object.keys(patch).length) {
                    await db.from('clients').update(patch).eq('id', byPhone.id).eq('user_id', userId);
                }
                return byPhone;
            }
        } else {
            const { data: byName } = await db
                .from('clients')
                .select('id, name, phone, location')
                .eq('user_id', userId)
                .ilike('name', name);
            const phonelessMatch = (byName || []).find((c) => !normalizePhoneKey(c.phone));
            if (phonelessMatch) {
                const patch = {};
                if (locationVal && !phonelessMatch.location) patch.location = locationVal;
                if (Object.keys(patch).length) {
                    await db.from('clients').update(patch).eq('id', phonelessMatch.id).eq('user_id', userId);
                }
                return phonelessMatch;
            }
        }

        const row = { user_id: userId, name, phone: phoneVal, location: locationVal };
        const { data, error } = await db.from('clients').insert(row).select().single();
        if (error) {
            if (/location|column|schema/i.test(error.message || '')) {
                const minimal = { user_id: userId, name, phone: phoneVal };
                const retry = await db.from('clients').insert(minimal).select().single();
                return retry.error ? null : retry.data;
            }
            console.warn('ensureClientFromJob insert:', error.message);
            return null;
        }
        return data;
    } catch (e) {
        console.warn('ensureClientFromJob:', e.message || e);
        return null;
    }
}

module.exports = {
    findClientByPhone,
    ensureClientFromJob
};
