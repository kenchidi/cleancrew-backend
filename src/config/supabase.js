'use strict';

const { createClient } = require('@supabase/supabase-js');

function decodeJwtRole(jwt) {
    try {
        const parts = String(jwt || '').split('.');
        if (parts.length !== 3) return null;
        let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
        return payload.role || null;
    } catch (e) {
        return null;
    }
}

const clientOptions = {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
    }
};

const url = process.env.SUPABASE_URL || 'https://placeholder.supabase.co';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-key';

/**
 * Service-role DB client: NEVER call auth.signInWithPassword / auth.signUp /
 * auth.refreshSession on this client, because supabase-js v2 attaches the
 * resulting user JWT in memory and breaks service_role RLS bypass.
 */
const supabase = createClient(url, serviceKey, clientOptions);

/**
 * Separate auth client for user sign-up, login, refresh, and password resets.
 */
const supabaseAuth = createClient(url, serviceKey, clientOptions);

if (process.env.NODE_ENV !== 'test') {
    console.log('Supabase service role key loaded:', !!process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        console.error('CRITICAL: SUPABASE_SERVICE_ROLE_KEY is missing — job/price-list inserts will hit RLS.');
    } else {
        const role = decodeJwtRole(process.env.SUPABASE_SERVICE_ROLE_KEY);
        console.log('Supabase key role:', role || '(unknown)');
        if (role !== 'service_role') {
            console.warn('⚠️ SUPABASE_SERVICE_ROLE_KEY does not look like a service_role key.');
        }
    }
}

module.exports = {
    supabase,
    supabaseAuth,
    decodeJwtRole
};
