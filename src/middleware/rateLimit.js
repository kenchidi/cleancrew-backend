'use strict';

/**
 * In-memory fixed/sliding window rate limiter (no external dependency).
 */
function createRateLimiter(options = {}) {
    const windowMs = Number(options.windowMs) || 15 * 60 * 1000;
    const max = Number(options.max) || 20;
    const message = options.message || 'Too many requests. Please wait a moment and try again.';
    const keyFn = typeof options.keyFn === 'function'
        ? options.keyFn
        : (req) => req.ip || req.headers['x-forwarded-for'] || 'unknown';

    const hits = new Map();

    const timer = setInterval(() => {
        const now = Date.now();
        for (const [k, entry] of hits.entries()) {
            if (entry.resetAt <= now) hits.delete(k);
        }
    }, Math.min(windowMs, 5 * 60 * 1000));
    if (timer.unref) timer.unref();

    return function rateLimit(req, res, next) {
        const now = Date.now();
        const key = String(keyFn(req) || 'unknown');
        let entry = hits.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(key, entry);
        }
        entry.count += 1;
        if (entry.count > max) {
            const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
            res.set('Retry-After', String(retryAfter));
            return res.status(429).json({
                error: message,
                code: 'RATE_LIMITED',
                retry_after_seconds: retryAfter
            });
        }
        next();
    };
}

module.exports = { createRateLimiter };
