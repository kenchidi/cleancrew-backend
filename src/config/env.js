'use strict';

const DEFAULT_ALLOWED_ORIGINS = [
    'https://cleancrewapp.com',
    'https://www.cleancrewapp.com',
    'http://localhost:3000',
    'http://localhost:5000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5000',
    'http://127.0.0.1:5173'
];

function getAllowedOrigins() {
    const set = new Set(DEFAULT_ALLOWED_ORIGINS);
    if (process.env.FRONTEND_URL) {
        set.add(String(process.env.FRONTEND_URL).replace(/\/+$/, ''));
    }
    if (process.env.ALLOWED_ORIGINS) {
        String(process.env.ALLOWED_ORIGINS)
            .split(',')
            .map((s) => s.trim().replace(/\/+$/, ''))
            .filter(Boolean)
            .forEach((origin) => set.add(origin));
    }
    return set;
}

module.exports = {
    PORT: process.env.PORT || 5000,
    FRONTEND_URL: (process.env.FRONTEND_URL || 'https://cleancrewapp.com').replace(/\/+$/, ''),
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY || '',
    PAYSTACK_PUBLIC_KEY: process.env.PAYSTACK_PUBLIC_KEY || '',
    PIN_PEPPER: process.env.PIN_PEPPER || 'cleancrew-pin',
    getAllowedOrigins
};
