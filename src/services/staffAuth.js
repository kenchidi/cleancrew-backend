'use strict';

const crypto = require('crypto');

const STAFF_TOKEN_PREFIX = 'ccstaff.';
const STAFF_TOKEN_TTL_SEC = 12 * 60 * 60; // 12 hours
const STAFF_ROLES = ['cleaner', 'attendant', 'manager'];

const ROLE_PERMISSIONS = {
    cleaner: [
        'manage_jobs',
        'view_clients',
        'view_inventory'
    ],
    attendant: [
        'manage_jobs',
        'view_clients',
        'manage_clients',
        'manage_invoices',
        'record_payments',
        'cash_close',
        'view_inventory',
        'manage_inventory',
        'send_messages'
    ],
    manager: [
        'manage_jobs',
        'view_clients',
        'manage_clients',
        'manage_invoices',
        'record_payments',
        'cash_close',
        'view_inventory',
        'manage_inventory',
        'send_messages',
        'view_revenue',
        'view_exceptions',
        'view_audit_logs'
    ],
    owner: [
        'manage_jobs',
        'view_clients',
        'manage_clients',
        'manage_invoices',
        'record_payments',
        'cash_close',
        'view_inventory',
        'manage_inventory',
        'send_messages',
        'view_revenue',
        'view_exceptions',
        'view_audit_logs',
        'manage_staff',
        'manage_settings',
        'manage_billing'
    ]
};

function getStaffTokenSecret() {
    return (
        process.env.PIN_TOKEN_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_KEY ||
        'cleancrew-dev-staff-secret-change-in-prod'
    );
}

function normalizeStaffRole(role) {
    const r = String(role || '').trim().toLowerCase();
    if (STAFF_ROLES.includes(r)) return r;
    if (r.includes('manager') || r.includes('supervisor') || r.includes('admin')) return 'manager';
    if (r.includes('clean') || r.includes('wash') || r.includes('iron') || r.includes('driver') || r.includes('detail')) return 'cleaner';
    return 'attendant';
}

function getPermissionsForRole(role) {
    const key = role === 'owner' ? 'owner' : normalizeStaffRole(role);
    return (ROLE_PERMISSIONS[key] || ROLE_PERMISSIONS.attendant).slice();
}

function hasPermission(actor, permission) {
    if (!actor || !actor.isStaff) return true; // owner or un-scoped mock auth
    const perms = Array.isArray(actor.permissions) ? actor.permissions : getPermissionsForRole(actor.accessRole);
    return perms.includes(permission);
}

function requirePermission(permission) {
    return function (req, res, next) {
        if (hasPermission(req.actor, permission)) return next();
        return res.status(403).json({
            error: `Your staff role (${req.actor.accessRole}) does not have permission for this action.`,
            code: 'FORBIDDEN_ROLE',
            required_permission: permission,
            role: req.actor.accessRole
        });
    };
}

function getActorLabel(req) {
    if (req && req.actor && req.actor.isStaff) {
        const roleLabel = req.actor.accessRole
            ? req.actor.accessRole.charAt(0).toUpperCase() + req.actor.accessRole.slice(1)
            : 'Staff';
        return `${req.actor.staffName || 'Staff'} (${roleLabel})`;
    }
    if (req && req.user) {
        return req.user.email || req.user.id;
    }
    return 'Owner';
}

function defaultShopCode(userId) {
    const raw = String(userId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    return 'CC-' + (raw || 'SHOP01');
}

function signStaffSessionToken({ ownerId, ownerEmail, staffId, staffName, accessRole }, ttlSec = STAFF_TOKEN_TTL_SEC) {
    const payload = {
        v: 1,
        kind: 'staff',
        oid: String(ownerId),
        oemail: String(ownerEmail || ''),
        sid: String(staffId),
        name: String(staffName || 'Staff'),
        role: normalizeStaffRole(accessRole),
        exp: Math.floor(Date.now() / 1000) + ttlSec
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
        .createHmac('sha256', getStaffTokenSecret())
        .update(body)
        .digest('base64url');
    return `${STAFF_TOKEN_PREFIX}${body}.${sig}`;
}

function verifyStaffSessionToken(token) {
    if (!token || typeof token !== 'string' || !token.startsWith(STAFF_TOKEN_PREFIX)) return null;
    const rest = token.slice(STAFF_TOKEN_PREFIX.length);
    const parts = rest.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expected = crypto
        .createHmac('sha256', getStaffTokenSecret())
        .update(body)
        .digest('base64url');
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'))) return null;
    try {
        const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (!parsed || parsed.kind !== 'staff' || !parsed.oid || !parsed.sid) return null;
        if (Number(parsed.exp) < Math.floor(Date.now() / 1000)) return null;
        return parsed;
    } catch (_) {
        return null;
    }
}

module.exports = {
    STAFF_TOKEN_PREFIX,
    STAFF_ROLES,
    ROLE_PERMISSIONS,
    normalizeStaffRole,
    getPermissionsForRole,
    hasPermission,
    requirePermission,
    getActorLabel,
    defaultShopCode,
    signStaffSessionToken,
    verifyStaffSessionToken
};
