'use strict';

const { supabaseAuth } = require('../config/supabase');
const {
    STAFF_TOKEN_PREFIX,
    verifyStaffSessionToken,
    getPermissionsForRole
} = require('../services/staffAuth');

function createAuthenticate(authClient = supabaseAuth) {
    return async function authenticate(req, res, next) {
        try {
            const token = req.headers.authorization?.split(' ')[1];
            if (!token) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            if (token.startsWith(STAFF_TOKEN_PREFIX)) {
                const staffPayload = verifyStaffSessionToken(token);
                if (!staffPayload) {
                    return res.status(401).json({ error: 'Staff session expired or invalid. Please sign in again.' });
                }
                req.user = {
                    id: staffPayload.oid,
                    email: staffPayload.oemail || staffPayload.name,
                    email_confirmed_at: 'staff',
                    is_staff: true
                };
                req.actor = {
                    isStaff: true,
                    staffId: staffPayload.sid,
                    staffName: staffPayload.name,
                    accessRole: staffPayload.role,
                    permissions: getPermissionsForRole(staffPayload.role)
                };
                return next();
            }

            const { data: { user }, error } = await authClient.auth.getUser(token);
            if (error || !user) {
                return res.status(401).json({ error: 'Invalid token' });
            }

            if (!user.email_confirmed_at) {
                return res.status(403).json({
                    error: 'Please confirm your email address before accessing the dashboard.',
                    requires_confirmation: true
                });
            }

            req.user = user;
            req.actor = {
                isStaff: false,
                staffId: null,
                staffName: (user.user_metadata && user.user_metadata.name) || user.email || 'Owner',
                accessRole: 'owner',
                permissions: getPermissionsForRole('owner')
            };
            next();
        } catch (error) {
            console.error('Authentication error:', error);
            return res.status(401).json({ error: 'Authentication failed' });
        }
    };
}

module.exports = {
    createAuthenticate,
    authenticate: createAuthenticate()
};
