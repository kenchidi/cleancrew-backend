'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { getAllowedOrigins } = require('./config/env');
const { createAuthRouter } = require('./routes/auth');
const { createBillingRouter } = require('./routes/billing');
const { createJobsRouter } = require('./routes/jobs');
const { createClientsRouter } = require('./routes/clients');
const { createInventoryRouter } = require('./routes/inventory');
const { createInvoicesRouter } = require('./routes/invoices');
const { createStaffRouter } = require('./routes/staff');
const { createSettingsRouter } = require('./routes/settings');
const { createPublicRouter } = require('./routes/public');
const { createControlsRouter } = require('./routes/controls');
const { createAssistantRouter } = require('./routes/assistant');
const { createPushRouter } = require('./routes/push');

function createApp(deps = {}) {
    const app = express();
    const allowedOrigins = getAllowedOrigins();

    app.use(cors({
        origin(origin, callback) {
            // Allow same-origin / server-to-server / curl / mobile WebViews without Origin header
            if (!origin) return callback(null, true);
            const clean = String(origin).replace(/\/+$/, '');
            if (allowedOrigins.has(clean)) return callback(null, true);
            return callback(new Error('Origin not allowed by CORS'));
        },
        credentials: true
    }));

    app.use(express.json({
        limit: '3mb',
        verify(req, res, buf) {
            if (req.originalUrl && req.originalUrl.indexOf('/api/paystack/webhook') === 0) {
                req.rawBody = buf;
            }
        }
    }));
    app.use(express.urlencoded({ extended: true, limit: '3mb' }));

    const publicDir = path.join(__dirname, '..', 'public');
    if (fs.existsSync(publicDir)) {
        app.use(express.static(publicDir));
    }

    app.use(createAuthRouter(deps));
    app.use(createBillingRouter(deps));
    app.use(createJobsRouter(deps));
    app.use(createClientsRouter(deps));
    app.use(createInventoryRouter(deps));
    app.use(createInvoicesRouter(deps));
    app.use(createStaffRouter(deps));
    app.use(createSettingsRouter(deps));
    app.use(createPublicRouter(deps));
    app.use(createControlsRouter(deps));
    app.use(createAssistantRouter(deps));
    app.use(createPushRouter(deps));

    // Clean JSON error response for CORS or malformed JSON
    app.use((err, req, res, next) => {
        if (!err) return next();
        if (/CORS/i.test(err.message || '')) {
            return res.status(403).json({ error: err.message });
        }
        return res.status(err.status || 400).json({ error: err.message || 'Bad request' });
    });

    return app;
}

module.exports = { createApp };
