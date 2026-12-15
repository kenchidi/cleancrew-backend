/**
 * CleanCrew API
 * Express + Supabase + Paystack
 *
 * Modular routes/services live in src/.
 */
'use strict';

require('dotenv').config();
const path = require('path');
const { PORT } = require('./src/config/env');
const { createApp } = require('./src/app');

const app = createApp();

function startServer(port = PORT) {
    return app.listen(port, '0.0.0.0', () => {
        console.log(`✅ CleanCrew server running on port ${port}`);
        console.log(`   Local: http://localhost:${port}`);
    });
}

const mainFile = require.main && path.basename(require.main.filename);
if (require.main === module || mainFile === 'server-hotfix.js') {
    startServer();
}

module.exports = app;
module.exports.startServer = startServer;
