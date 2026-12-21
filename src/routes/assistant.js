'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { createRateLimiter } = require('../middleware/rateLimit');
const { round2, getBusinessSettings } = require('../services/pricing');
const { hasPermission, requirePermission } = require('../services/staffAuth');
const {
    parsePriceListText,
    extractTextFromPdfBuffer,
    extractTextFromImageDataUrl
} = require('../services/priceParser');

function localDateYmd(utcOffsetMinutes, now = new Date()) {
    const local = new Date(now.getTime() + (Number(utcOffsetMinutes) || 0) * 60000);
    const pad = (n) => String(n).padStart(2, '0');
    return local.getUTCFullYear() + '-' + pad(local.getUTCMonth() + 1) + '-' + pad(local.getUTCDate());
}

function createAssistantRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;
    const parseLimiter = deps.parseLimiter || createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 25,
        keyFn: (req) => `assist:${req.user ? req.user.id : req.ip}`,
        message: 'Too many import attempts. Please wait a few minutes.'
    });

    router.get('/api/assistant/insights', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const canSeeRevenue = hasPermission(req.actor, 'view_revenue');
            const canSeeExceptions = hasPermission(req.actor, 'view_exceptions');

            const [biz, jobsRes, invRes, expRes] = await Promise.all([
                getBusinessSettings(userId, db),
                db.from('jobs').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(250),
                db.from('invoices').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(150),
                db.from('expenses').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100)
            ]);

            const today = localDateYmd(biz.utc_offset_minutes);
            const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

            const jobs = (!jobsRes.error && Array.isArray(jobsRes.data)) ? jobsRes.data : [];
            const activeJobs = jobs.filter((j) => String(j.status || '').toLowerCase() !== 'void');
            const todayJobs = activeJobs.filter((j) => String(j.date || '').slice(0, 10) === today);
            const pendingJobs = activeJobs.filter((j) => {
                const s = String(j.status || '').toLowerCase();
                return s === 'pending' || s === 'in-progress';
            });

            const debtors = [];
            activeJobs.forEach((j) => {
                const amt = Number(j.amount || 0);
                const paid = Number(j.amount_paid || 0);
                const bal = round2(Math.max(0, amt - paid));
                if (amt > 0 && bal > 0 && String(j.payment_status || '') !== 'paid') {
                    debtors.push({
                        kind: 'job',
                        id: j.id,
                        ref: j.order_number || j.service || 'Job',
                        client: j.client || 'Customer',
                        phone: j.phone || '',
                        balance: bal
                    });
                }
            });

            const invoices = (!invRes.error && Array.isArray(invRes.data)) ? invRes.data : [];
            invoices.forEach((inv) => {
                if (String(inv.status || '').toLowerCase() === 'void') return;
                const due = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0;
                const paid = Number(inv.amount_paid || 0);
                const bal = round2(Math.max(0, due - paid));
                if (due > 0 && bal > 0 && String(inv.status || '').toLowerCase() !== 'paid') {
                    debtors.push({
                        kind: 'invoice',
                        id: inv.id,
                        ref: inv.invoice_number || 'Invoice',
                        client: inv.client || 'Customer',
                        phone: inv.phone || '',
                        balance: bal
                    });
                }
            });

            debtors.sort((a, b) => b.balance - a.balance);

            const missingTools = [];
            activeJobs.forEach((j) => {
                const list = Array.isArray(j.tool_checklist) ? j.tool_checklist : [];
                const missing = list.filter((it) => it && it.missing && !it.returned);
                if (missing.length) {
                    missingTools.push({
                        job_id: j.id,
                        client: j.client || 'Customer',
                        phone: j.phone || '',
                        date: j.date || '',
                        tools: missing.map((it) => ({ name: it.name, qty: Number(it.qty) || 1, note: it.note || '' })),
                        count: missing.length
                    });
                }
            });

            const summary = {
                date: today,
                role: req.actor ? req.actor.accessRole : 'owner',
                jobs_today: todayJobs.length,
                jobs_open: pendingJobs.length,
                unpaid_count: debtors.length,
                top_debtors: debtors.slice(0, 5),
                missing_tools_count: missingTools.reduce((s, x) => s + x.count, 0),
                missing_tools: missingTools.slice(0, 5),
                revenue_visible: canSeeRevenue
            };

            if (canSeeRevenue) {
                const revToday = round2(todayJobs.reduce((s, j) => s + Number(j.amount || 0), 0));
                const rev7d = round2(
                    activeJobs
                        .filter((j) => String(j.date || '').slice(0, 10) >= sevenDaysAgo)
                        .reduce((s, j) => s + Number(j.amount || 0), 0)
                );
                const expenses = (!expRes.error && Array.isArray(expRes.data)) ? expRes.data : [];
                const expToday = round2(
                    expenses
                        .filter((e) => String(e.expense_date || '').slice(0, 10) === today)
                        .reduce((s, e) => s + Number(e.amount || 0), 0)
                );
                summary.revenue_today = revToday;
                summary.revenue_7d = rev7d;
                summary.expenses_today = expToday;
                summary.total_unpaid = round2(debtors.reduce((s, d) => s + d.balance, 0));
            }

            if (canSeeExceptions) {
                const voidedCount = jobs.filter((j) => String(j.status || '').toLowerCase() === 'void').length;
                summary.voided_jobs_recent = voidedCount;
            }

            res.json(summary);
        } catch (error) {
            console.error('assistant insights:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/assistant/parse-price-list', authMiddleware, requirePermission('manage_settings'), parseLimiter, async (req, res) => {
        try {
            const mode = String((req.body && req.body.mode) || 'laundry').toLowerCase() === 'auto' ? 'auto' : 'laundry';
            let rawText = String((req.body && req.body.text) || '').trim();
            const fileDataUrl = String((req.body && req.body.file_data_url) || '').trim();

            if (!rawText && fileDataUrl) {
                if (fileDataUrl.startsWith('data:image/')) {
                    const extractFn = deps.extractTextFromImage || extractTextFromImageDataUrl;
                    rawText = await extractFn(fileDataUrl);
                } else if (fileDataUrl.startsWith('data:application/pdf;base64,')) {
                    const b64 = fileDataUrl.slice('data:application/pdf;base64,'.length);
                    rawText = extractTextFromPdfBuffer(Buffer.from(b64, 'base64'));
                } else if (/^data:text\/[^;]+;base64,/.test(fileDataUrl)) {
                    const b64 = fileDataUrl.split(',')[1] || '';
                    rawText = Buffer.from(b64, 'base64').toString('utf8');
                } else {
                    return res.status(400).json({ error: 'Unsupported file format. Upload a photo (JPG/PNG), PDF, CSV, or TXT file.' });
                }
            }

            if (!rawText || !rawText.trim()) {
                return res.status(400).json({
                    error: 'Could not read any price list text from that input. Try pasting the text or uploading a clearer photo.'
                });
            }

            const items = parsePriceListText(rawText, mode);
            res.json({
                mode,
                extracted_text: rawText.slice(0, 4000),
                items,
                count: items.length
            });
        } catch (error) {
            console.error('parse-price-list:', error);
            res.status(500).json({ error: error.message || 'Could not parse price list' });
        }
    });

    return router;
}

module.exports = { createAssistantRouter };
