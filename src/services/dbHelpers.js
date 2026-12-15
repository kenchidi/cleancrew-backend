'use strict';

const { supabase } = require('../config/supabase');

/**
 * Strip placeholder strings like 'N/A', 'none', '-' and return trimmed phone or null.
 */
function cleanPhoneValue(phone) {
    const raw = String(phone == null ? '' : phone).trim();
    if (!raw || /^(n\/a|na|none|-)$/i.test(raw)) return null;
    return raw;
}

/**
 * Canonical digits key for Nigerian (and international) phone numbers so
 * '08133309128', '+234 813 330 9128', and '2348133309128' compare equal.
 */
function normalizePhoneKey(phone) {
    const clean = cleanPhoneValue(phone);
    if (!clean) return '';
    let digits = clean.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('0') && digits.length === 11) {
        digits = '234' + digits.slice(1);
    } else if (digits.length === 10 && /^[789]/.test(digits)) {
        digits = '234' + digits;
    }
    return digits;
}

/** Insert row; if PostgREST complains about unknown columns, strip them and retry. */
async function insertWithSchemaFallback(table, row, optionalKeys, db = supabase) {
    optionalKeys = optionalKeys || [];
    let payload = Object.assign({}, row);
    let attempt = await db.from(table).insert(payload).select().single();

    for (let i = 0; i < 6 && attempt.error; i++) {
        const msg = attempt.error.message || String(attempt.error);
        if (!/column|schema cache|Could not find/i.test(msg)) return attempt;

        const stripped = Object.assign({}, payload);
        if (i === 0) optionalKeys.forEach(function (k) { delete stripped[k]; });

        const m = msg.match(/'([^']+)' column/i) || msg.match(/column "([^"]+)"/i);
        if (m && m[1] && m[1] in stripped) delete stripped[m[1]];

        Object.keys(stripped).forEach(function (k) {
            if (stripped[k] === null || stripped[k] === undefined) {
                if (k !== 'user_id') delete stripped[k];
            }
        });

        if (Object.keys(stripped).length === Object.keys(payload).length) return attempt;
        console.warn('Schema fallback on', table, ':', msg);
        payload = stripped;
        attempt = await db.from(table).insert(payload).select().single();
    }
    return attempt;
}

async function updateWithSchemaFallback(table, id, userId, updates, optionalKeys, db = supabase) {
    optionalKeys = optionalKeys || [];
    let clean = Object.assign({}, updates);
    delete clean.id;
    delete clean.user_id;

    let attempt = await db
        .from(table)
        .update(clean)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

    for (let i = 0; i < 6 && attempt.error; i++) {
        const msg = attempt.error.message || String(attempt.error);
        if (!/column|schema cache|Could not find/i.test(msg)) return attempt;

        const next = Object.assign({}, clean);
        if (i === 0) optionalKeys.forEach(function (k) { delete next[k]; });
        const m = msg.match(/'([^']+)' column/i) || msg.match(/column "([^"]+)"/i);
        if (m && m[1] && m[1] in next) delete next[m[1]];
        if (Object.keys(next).length === Object.keys(clean).length) return attempt;

        console.warn('Schema fallback update on', table, ':', msg);
        clean = next;
        if (Object.keys(clean).length === 0) return attempt;
        attempt = await db
            .from(table)
            .update(clean)
            .eq('id', id)
            .eq('user_id', userId)
            .select()
            .single();
    }
    return attempt;
}

function stripVehicleLine(notes, line) {
    const lines = String(notes || '').split('\n');
    while (lines.length) {
        const first = lines[0].trim();
        if (first === line || /^Plate:/.test(first)) lines.shift();
        else break;
    }
    return lines.join('\n').trim();
}

module.exports = {
    cleanPhoneValue,
    normalizePhoneKey,
    insertWithSchemaFallback,
    updateWithSchemaFallback,
    stripVehicleLine
};
