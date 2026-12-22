'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { updateWithSchemaFallback } = require('../services/dbHelpers');
const { round2, getBusinessSettings } = require('../services/pricing');
const { requireOwnerPinForAction, recordAuditLog } = require('../services/audit');
const { requirePermission, getActorLabel } = require('../services/staffAuth');
const { sendPushToUser } = require('../services/push');
const { effectiveDiscountPct, findBelowListItems } = require('./jobs');

function localDateYmd(utcOffsetMinutes, now = new Date()) {
    const local = new Date(now.getTime() + (Number(utcOffsetMinutes) || 0) * 60000);
    const pad = (n) => String(n).padStart(2, '0');
    return local.getUTCFullYear() + '-' + pad(local.getUTCMonth() + 1) + '-' + pad(local.getUTCDate());
}

function localDayUtcBounds(ymd, utcOffsetMinutes) {
    const parts = String(ymd || '').split('-').map(Number);
    const offsetMs = (Number(utcOffsetMinutes) || 0) * 60000;
    const startUtc = Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0) - offsetMs;
    const endUtc = Date.UTC(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999) - offsetMs;
    return {
        startIso: new Date(startUtc).toISOString(),
        endIso: new Date(endUtc).toISOString()
    };
}

function findOrderNumberGaps(jobs) {
    const bySeries = new Map();
    (jobs || []).forEach((j) => {
        const num = String(j.order_number || j.number || '').trim();
        const m = num.match(/^([A-Z0-9]+-[A-Z0-9]+-\d{4}-)(\d{1,6})$/);
        if (!m) return;
        const prefix = m[1];
        const seq = parseInt(m[2], 10);
        if (!seq || seq < 1) return;
        if (!bySeries.has(prefix)) bySeries.set(prefix, new Set());
        bySeries.get(prefix).add(seq);
    });

    const gaps = [];
    for (const [prefix, set] of bySeries.entries()) {
        const nums = Array.from(set).sort((a, b) => a - b);
        const max = nums[nums.length - 1];
        const min = nums[0];
        // Only check reasonable series window to avoid noise on legacy imports
        if (max - min > 1000) continue;
        for (let n = min; n < max; n++) {
            if (!set.has(n)) {
                gaps.push({
                    prefix,
                    missing_number: prefix + String(n).padStart(4, '0'),
                    seq: n
                });
            }
        }
    }
    return gaps.slice(0, 50);
}

function createControlsRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    // ─── JOB PAYMENTS ───────────────────────────────────────────
    router.get('/api/jobs/:id/payments', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const { data: job, error: jErr } = await db
                .from('jobs')
                .select('id, amount, amount_paid, payment_status')
                .eq('id', jobId)
                .eq('user_id', userId)
                .maybeSingle();
            if (jErr) throw jErr;
            if (!job) return res.status(404).json({ error: 'Job not found' });

            const { data, error } = await db
                .from('payments')
                .select('*')
                .eq('job_id', jobId)
                .eq('user_id', userId)
                .order('paid_at', { ascending: true });
            res.json(error ? [] : (data || []));
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/jobs/:id/payments', authMiddleware, requirePermission('record_payments'), async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const { data: job, error: jErr } = await db
                .from('jobs')
                .select('*')
                .eq('id', jobId)
                .eq('user_id', userId)
                .maybeSingle();
            if (jErr) throw jErr;
            if (!job) return res.status(404).json({ error: 'Job not found' });
            if (String(job.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Cannot record payment on a voided order.' });
            }

            const kind = ['payment', 'refund'].indexOf(req.body.kind) !== -1 ? req.body.kind : 'payment';
            const amount = round2(Number(req.body.amount));
            if (!(amount > 0)) return res.status(400).json({ error: 'Enter an amount greater than zero' });

            let pinApproved = false;
            if (kind === 'refund') {
                const biz = await getBusinessSettings(userId, db);
                if (biz.controls.require_pin_for_refund) {
                    const pinCheck = await requireOwnerPinForAction(userId, req.body || {}, db);
                    if (!pinCheck.ok) {
                        return res.status(pinCheck.status).json({
                            error: pinCheck.error,
                            code: pinCheck.code
                        });
                    }
                    pinApproved = !!pinCheck.pinApproved;
                }
            }

            const method = ['cash', 'transfer', 'pos', 'other'].indexOf(req.body.method) !== -1 ? req.body.method : 'cash';
            const reference = String(req.body.reference || '').trim().slice(0, 80) || null;
            const note = String(req.body.note || '').trim().slice(0, 300) || null;

            const due = round2(Number(job.amount) || 0);
            // Compute existing paid from job.amount_paid or payments rows
            let paid = round2(Number(job.amount_paid) || 0);
            if (job.amount_paid == null) {
                const { data: prevPays } = await db
                    .from('payments')
                    .select('kind, amount')
                    .eq('job_id', jobId)
                    .eq('user_id', userId);
                if (Array.isArray(prevPays) && prevPays.length) {
                    paid = round2(prevPays.reduce((s, p) => s + (p.kind === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0)), 0));
                }
            }

            const balance = round2(Math.max(0, due - paid));
            if (kind === 'payment' && due > 0 && amount > balance + 0.005) {
                return res.status(400).json({
                    error: `Amount exceeds remaining balance of ${balance}.`,
                    code: 'OVERPAYMENT',
                    balance
                });
            }
            if (kind === 'refund' && amount > paid + 0.005) {
                return res.status(400).json({
                    error: `You can only refund what has been paid (${paid}).`,
                    code: 'REFUND_TOO_LARGE',
                    paid
                });
            }

            const entry = {
                user_id: userId,
                job_id: jobId,
                invoice_id: null,
                kind,
                amount,
                method,
                reference,
                note,
                paid_at: new Date().toISOString(),
                recorded_by: getActorLabel(req)
            };
            const inserted = await db.from('payments').insert(entry).select().single();
            if (inserted.error) {
                const missing = /job_id|null value in column "invoice_id"|relation|does not exist|schema cache/i.test(inserted.error.message || '');
                if (missing) {
                    return res.status(503).json({
                        error: 'Job payment ledger needs the latest SQL migration. Run migrations_anti_theft_receipts.sql in Supabase.',
                        code: 'MIGRATION_REQUIRED'
                    });
                }
                throw inserted.error;
            }

            const newPaid = round2(kind === 'payment' ? paid + amount : Math.max(0, paid - amount));
            const newPayStatus = (due > 0 && newPaid >= due - 0.005) ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');

            const upd = await updateWithSchemaFallback(
                'jobs',
                jobId,
                userId,
                { amount_paid: newPaid, payment_status: newPayStatus },
                ['amount_paid', 'payment_status'],
                db
            );

            await recordAuditLog({
                userId,
                entityType: 'job',
                entityId: jobId,
                action: kind === 'refund' ? 'refund' : 'payment',
                reason: note || `${kind} (${method}) of ${amount}`,
                beforeData: { amount_paid: paid, payment_status: job.payment_status || 'unpaid' },
                afterData: { amount_paid: newPaid, payment_status: newPayStatus, method },
                pinApproved,
                actorLabel: getActorLabel(req)
            }, db);

            res.status(201).json({
                job: upd.data || { ...job, amount_paid: newPaid, payment_status: newPayStatus },
                payment: inserted.data,
                amount_paid: newPaid,
                payment_status: newPayStatus,
                balance: round2(Math.max(0, due - newPaid))
            });
        } catch (error) {
            console.error('Job payment error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── AUDIT LOGS ─────────────────────────────────────────────
    router.get('/api/audit-logs', authMiddleware, requirePermission('view_audit_logs'), async (req, res) => {
        try {
            const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 80));
            let query = db
                .from('audit_logs')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false })
                .limit(limit);
            if (req.query.entity_type) query = query.eq('entity_type', String(req.query.entity_type));
            if (req.query.action) query = query.eq('action', String(req.query.action));

            const { data, error } = await query;
            if (error) {
                if (/relation|does not exist|schema cache/i.test(error.message || '')) return res.json([]);
                throw error;
            }
            res.json(data || []);
        } catch (error) {
            console.error('audit-logs error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── EXCEPTIONS REPORT ──────────────────────────────────────
    router.get('/api/controls/exceptions', authMiddleware, requirePermission('view_exceptions'), async (req, res) => {
        try {
            const userId = req.user.id;
            const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
            const cutoffIso = new Date(Date.now() - days * 86400000).toISOString();

            const [biz, jobsRes, invoicesRes, paymentsRes, auditRes] = await Promise.all([
                getBusinessSettings(userId, db),
                db.from('jobs').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
                db.from('invoices').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
                db.from('payments').select('*').eq('user_id', userId).order('paid_at', { ascending: false }),
                db.from('audit_logs').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(200)
            ]);

            const jobs = (jobsRes && jobsRes.data) || [];
            const invoices = (invoicesRes && invoicesRes.data) || [];
            const payments = (paymentsRes && !paymentsRes.error && paymentsRes.data) || [];
            const auditLogs = (auditRes && !auditRes.error && auditRes.data) || [];

            const paidByJobId = {};
            payments.forEach((p) => {
                if (p.job_id) {
                    paidByJobId[p.job_id] = (paidByJobId[p.job_id] || 0) +
                        (p.kind === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0));
                }
            });
            const invoiceByJobId = {};
            invoices.forEach((inv) => {
                if (inv.job_id && String(inv.status || '').toLowerCase() !== 'void') {
                    invoiceByJobId[inv.job_id] = inv;
                }
            });

            const recent = (row) => !row.created_at || String(row.created_at) >= cutoffIso;

            const voids = [];
            jobs.filter((j) => String(j.status || '').toLowerCase() === 'void' && (!j.voided_at || String(j.voided_at) >= cutoffIso))
                .forEach((j) => voids.push({
                    type: 'job',
                    id: j.id,
                    number: j.order_number || j.number || null,
                    client: j.client,
                    amount: Number(j.amount || 0),
                    reason: j.void_reason || 'Voided',
                    at: j.voided_at || j.created_at
                }));
            invoices.filter((inv) => String(inv.status || '').toLowerCase() === 'void' && (!inv.voided_at || String(inv.voided_at) >= cutoffIso))
                .forEach((inv) => voids.push({
                    type: 'invoice',
                    id: inv.id,
                    number: inv.number || inv.invoice_numb || null,
                    client: inv.client,
                    amount: Number(inv.amount_due != null ? inv.amount_due : inv.amount || 0),
                    reason: inv.void_reason || 'Voided',
                    at: inv.voided_at || inv.created_at
                }));

            const refunds_and_writeoffs = payments
                .filter((p) => (p.kind === 'refund' || p.kind === 'writeoff') && (!p.paid_at || String(p.paid_at) >= cutoffIso))
                .map((p) => ({
                    id: p.id,
                    kind: p.kind,
                    amount: Number(p.amount || 0),
                    method: p.method || null,
                    note: p.note || null,
                    job_id: p.job_id || null,
                    invoice_id: p.invoice_id || null,
                    at: p.paid_at || p.created_at
                }));

            const maxDiscPct = biz.controls.max_discount_pct;
            const high_discounts = jobs
                .filter((j) => String(j.status || '').toLowerCase() !== 'void' && recent(j))
                .filter((j) => effectiveDiscountPct(j.pricing) > maxDiscPct)
                .map((j) => ({
                    id: j.id,
                    number: j.order_number || j.number || null,
                    client: j.client,
                    discount_pct: round2(effectiveDiscountPct(j.pricing)),
                    discount_amount: Number(j.pricing && j.pricing.discount_amount || 0),
                    total: Number(j.amount || 0),
                    at: j.created_at
                }));

            const below_list_prices = [];
            jobs.filter((j) => String(j.status || '').toLowerCase() !== 'void' && recent(j)).forEach((j) => {
                const low = findBelowListItems(j.items);
                if (low.length) {
                    below_list_prices.push({
                        id: j.id,
                        number: j.order_number || j.number || null,
                        client: j.client,
                        items: low.map((it) => ({
                            name: it.name,
                            charged: Number(it.price),
                            list_price: Number(it.list_price)
                        })),
                        at: j.created_at
                    });
                }
            });

            const unpaid_completed = jobs
                .filter((j) => {
                    const st = String(j.status || '').toLowerCase();
                    return (st === 'completed' || st === 'collected' || st === 'delivered') &&
                        Number(j.amount || 0) > 0 && recent(j);
                })
                .filter((j) => {
                    const directPaid = Math.max(Number(j.amount_paid || 0), Number(paidByJobId[j.id] || 0));
                    if (directPaid >= Number(j.amount || 0) - 0.01) return false;
                    const linkedInv = invoiceByJobId[j.id];
                    if (linkedInv) {
                        const invSt = String(linkedInv.status || '').toLowerCase();
                        const invDue = Number(linkedInv.amount_due != null ? linkedInv.amount_due : linkedInv.amount || 0);
                        const invPaid = Number(linkedInv.amount_paid || 0);
                        if (invSt === 'paid' || (invDue > 0 && invPaid >= invDue - 0.01)) return false;
                    }
                    return true;
                })
                .map((j) => ({
                    id: j.id,
                    number: j.order_number || j.number || null,
                    client: j.client,
                    status: j.status,
                    amount: Number(j.amount || 0),
                    amount_paid: round2(Math.max(Number(j.amount_paid || 0), Number(paidByJobId[j.id] || 0))),
                    at: j.date || j.created_at
                }));

            const collection_overrides = auditLogs
                .filter((a) => a.action === 'collection_override' && (!a.created_at || String(a.created_at) >= cutoffIso))
                .map((a) => ({
                    id: a.entity_id,
                    reason: a.reason,
                    at: a.created_at
                }));

            const order_number_gaps = findOrderNumberGaps(jobs);

            const summary = {
                voids: voids.length,
                refunds_and_writeoffs: refunds_and_writeoffs.length,
                high_discounts: high_discounts.length,
                below_list_prices: below_list_prices.length,
                unpaid_completed: unpaid_completed.length,
                collection_overrides: collection_overrides.length,
                order_number_gaps: order_number_gaps.length
            };
            summary.total = Object.values(summary).reduce((a, b) => a + b, 0);

            res.json({
                days,
                max_discount_pct: maxDiscPct,
                summary,
                items: {
                    voids,
                    refunds_and_writeoffs,
                    high_discounts,
                    below_list_prices,
                    unpaid_completed,
                    collection_overrides,
                    order_number_gaps
                }
            });
        } catch (error) {
            console.error('Exceptions report error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── END-OF-DAY CASH CLOSE ──────────────────────────────────
    async function computeCashClosePreview(userId, dateYmd) {
        const biz = await getBusinessSettings(userId, db);
        const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateYmd || ''))
            ? String(dateYmd)
            : localDateYmd(biz.utc_offset_minutes);
        const bounds = localDayUtcBounds(targetDate, biz.utc_offset_minutes);

        const { data: rows, error } = await db
            .from('payments')
            .select('*')
            .eq('user_id', userId)
            .gte('paid_at', bounds.startIso)
            .lte('paid_at', bounds.endIso);

        const list = (!error && Array.isArray(rows)) ? rows : [];
        let cashIn = 0;
        let cashRefund = 0;
        let transferTotal = 0;
        let posTotal = 0;
        let otherTotal = 0;

        list.forEach((p) => {
            if (p.kind === 'writeoff') return;
            const amt = Number(p.amount || 0);
            const sign = p.kind === 'refund' ? -1 : 1;
            const m = String(p.method || 'cash').toLowerCase();
            if (m === 'cash') {
                if (p.kind === 'refund') cashRefund += amt;
                else cashIn += amt;
            } else if (m === 'transfer') {
                transferTotal += sign * amt;
            } else if (m === 'pos') {
                posTotal += sign * amt;
            } else {
                otherTotal += sign * amt;
            }
        });

        let cashExpenses = 0;
        let otherExpenses = 0;
        let expenseCount = 0;
        try {
            const expRes = await db
                .from('expenses')
                .select('*')
                .eq('user_id', userId)
                .eq('expense_date', targetDate);
            if (!expRes.error && Array.isArray(expRes.data)) {
                expenseCount = expRes.data.length;
                expRes.data.forEach((ex) => {
                    const a = Number(ex.amount || 0);
                    const m = String(ex.method || 'cash').toLowerCase();
                    if (m === 'cash') cashExpenses += a;
                    else otherExpenses += a;
                });
            }
        } catch (_) {}

        const expectedCash = round2(cashIn - cashRefund - cashExpenses);
        let lastClose = null;
        try {
            const lc = await db
                .from('cash_closes')
                .select('*')
                .eq('user_id', userId)
                .eq('close_date', targetDate)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (lc && !lc.error && lc.data) lastClose = lc.data;
        } catch (e) {}

        return {
            date: targetDate,
            expected_cash: expectedCash,
            cash_in: round2(cashIn),
            cash_refunds: round2(cashRefund),
            cash_expenses: round2(cashExpenses),
            other_expenses: round2(otherExpenses),
            expenses_total: round2(cashExpenses + otherExpenses),
            expense_count: expenseCount,
            transfer_total: round2(transferTotal),
            pos_total: round2(posTotal),
            other_total: round2(otherTotal),
            payment_count: list.length,
            last_close: lastClose
        };
    }

    router.get('/api/cash-close/preview', authMiddleware, requirePermission('cash_close'), async (req, res) => {
        try {
            res.json(await computeCashClosePreview(req.user.id, req.query.date));
        } catch (error) {
            console.error('Cash close preview error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/cash-close', authMiddleware, requirePermission('cash_close'), async (req, res) => {
        try {
            const { data, error } = await db
                .from('cash_closes')
                .select('*')
                .eq('user_id', req.user.id)
                .order('close_date', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(30);
            if (error) {
                if (/relation|does not exist|schema cache/i.test(error.message || '')) return res.json([]);
                throw error;
            }
            res.json(data || []);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/cash-close', authMiddleware, requirePermission('cash_close'), async (req, res) => {
        try {
            const userId = req.user.id;
            const countedCash = round2(Number(req.body.counted_cash));
            if (!isFinite(countedCash) || countedCash < 0) {
                return res.status(400).json({ error: 'Enter a valid counted cash amount (0 or more).' });
            }

            const preview = await computeCashClosePreview(userId, req.body.date || req.body.close_date);
            const difference = round2(countedCash - preview.expected_cash);
            const notes = String(req.body.notes || '').trim().slice(0, 500) || null;

            const row = {
                user_id: userId,
                close_date: preview.date,
                expected_cash: preview.expected_cash,
                counted_cash: countedCash,
                difference,
                transfer_total: preview.transfer_total,
                pos_total: preview.pos_total,
                other_total: preview.other_total,
                refund_cash_total: preview.cash_refunds,
                notes,
                closed_by: getActorLabel(req)
            };

            const { data, error } = await db.from('cash_closes').insert(row).select().single();
            if (error) {
                if (/relation|does not exist|schema cache/i.test(error.message || '')) {
                    return res.status(503).json({
                        error: 'Cash close is not set up yet. Run migrations_anti_theft_receipts.sql in Supabase first.',
                        code: 'MIGRATION_REQUIRED'
                    });
                }
                throw error;
            }

            await recordAuditLog({
                userId,
                entityType: 'cash_close',
                entityId: data.id,
                action: difference === 0 ? 'cash_close' : 'cash_close_variance',
                reason: notes || `Counted ${countedCash} vs expected ${preview.expected_cash} (diff ${difference})`,
                afterData: row,
                actorLabel: req.user.email || userId
            }, db);

            sendPushToUser(userId, {
                title: '💵 Cash Close Submitted',
                body: `Expected ₦${Math.round(preview.expected_cash).toLocaleString()} · Counted ₦${Math.round(countedCash).toLocaleString()} (${difference === 0 ? '₦0 variance' : 'diff ₦' + Math.round(difference).toLocaleString()})`,
                url: '/dashboard.html#till',
                tag: `cash-close-${preview.date}`
            }, { db }).catch(() => {});

            res.status(201).json(data);
        } catch (error) {
            console.error('Cash close submit error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    // ─── DAILY EXPENSES ──────────────────────────────────────────
    router.get('/api/expenses', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 60));
            let query = db
                .from('expenses')
                .select('*')
                .eq('user_id', userId)
                .order('expense_date', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(limit);
            if (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date))) {
                query = query.eq('expense_date', String(req.query.date));
            }
            const { data, error } = await query;
            if (error) {
                if (/relation|does not exist|schema cache/i.test(error.message || '')) return res.json([]);
                throw error;
            }
            res.json(data || []);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/expenses', authMiddleware, requirePermission('record_payments'), async (req, res) => {
        try {
            const userId = req.user.id;
            const amount = round2(Number(req.body && req.body.amount));
            if (!isFinite(amount) || amount <= 0) {
                return res.status(400).json({ error: 'Enter a valid expense amount greater than 0.' });
            }
            const biz = await getBusinessSettings(userId, db);
            const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(String((req.body && req.body.expense_date) || ''))
                ? String(req.body.expense_date)
                : localDateYmd(biz.utc_offset_minutes);
            const category = String((req.body && req.body.category) || 'Supplies').trim().slice(0, 50) || 'Supplies';
            const rawMethod = String((req.body && req.body.method) || 'Cash').trim().toLowerCase();
            const method = rawMethod === 'transfer' ? 'Transfer' : (rawMethod === 'pos' ? 'POS' : 'Cash');
            const note = String((req.body && req.body.note) || '').trim().slice(0, 240) || null;

            const row = {
                user_id: userId,
                expense_date: expenseDate,
                category,
                amount,
                method,
                note,
                recorded_by: getActorLabel(req)
            };
            const { data, error } = await db.from('expenses').insert(row).select().single();
            if (error) {
                const missing = /relation|does not exist|schema cache/i.test(error.message || '');
                return res.status(missing ? 503 : 500).json({
                    error: missing
                        ? 'Expenses table is not set up yet. Run migrations_photos_expenses.sql in Supabase.'
                        : error.message,
                    code: missing ? 'MIGRATION_REQUIRED' : undefined
                });
            }
            res.status(201).json(data);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/expenses/:id', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
        try {
            const { error } = await db
                .from('expenses')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = {
    createControlsRouter,
    findOrderNumberGaps,
    localDateYmd,
    localDayUtcBounds
};
