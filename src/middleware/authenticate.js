'use strict';

const { supabaseAuth } = require('../config/supabase');

function createAuthenticate(authClient = supabaseAuth) {
    return async function authenticate(req, res, next) {
        try {
            const token = req.headers.authorization?.split(' ')[1];
            if (!token) {
                return res.status(401).json({ error: 'Unauthorized' });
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
