'use strict';

const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const { cleanPhoneValue, updateWithSchemaFallback } = require('../services/dbHelpers');
const { checkPlanLimit } = require('../services/credits');
const {
    round2,
    getBusinessSettings,
    orderNumberPrefix,
    nextSequentialNumber
} = require('../services/pricing');
const { generateInvoicePdfBuffer } = require('../services/pdf');
const { requireOwnerPinForAction, recordAuditLog } = require('../services/audit');
const { requirePermission, getActorLabel } = require('../services/staffAuth');

function createInvoicesRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    async function ensureJobFromPaidInvoice(userId, inv) {
        if (!inv || !userId) return null;
        const amount = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0;
        const paid = Number(inv.amount_paid) || 0;
        const st = String(inv.status || '').toLowerCase();
        const fullyPaid = st === 'paid' || (amount > 0 && paid >= amount);
        if (!fullyPaid) return null;

        if (inv.job_id) {
            try {
                await db
                    .from('jobs')
                    .update({ status: 'completed', amount: amount || undefined })
                    .eq('id', inv.job_id)
                    .eq('user_id', userId);
            } catch (e) {
                console.warn('ensureJobFromPaidInvoice update', e.message || e);
            }
            return inv.job_id;
        }

        const job = {
            user_id: userId,
            client: inv.client || 'Customer',
            phone: cleanPhoneValue(inv.phone),
            service: inv.service || inv.description || 'Invoiced service',
            amount,
            date: (inv.date && String(inv.date).slice(0, 10)) || new Date().toISOString().slice(0, 10),
            status: 'completed',
            notes: 'From paid invoice ' + (inv.invoice_numb || inv.number || inv.id || ''),
            mode: inv.mode || 'cleaning',
            service_type: inv.mode || 'cleaning'
        };
        Object.keys(job).forEach((k) => {
            if (job[k] === null || job[k] === undefined) delete job[k];
        });
        job.user_id = userId;

        let data, error;
        let attempt = await db.from('jobs').insert(job).select().single();
        data = attempt.data;
        error = attempt.error;
        if (error && /column|schema cache|mode|service_type/i.test(error.message || '')) {
            delete job.mode;
            delete job.service_type;
            attempt = await db.from('jobs').insert(job).select().single();
            data = attempt.data;
            error = attempt.error;
        }
        if (error) {
            console.warn('ensureJobFromPaidInvoice create', error.message || error);
            return null;
        }

        try {
            await db.from('invoices').update({ job_id: data.id }).eq('id', inv.id).eq('user_id', userId);
        } catch (e2) {
            console.warn('link invoice job_id', e2.message || e2);
        }
        return data.id;
    }

    async function loadOwnInvoice(userId, invoiceId) {
        const { data, error } = await db
            .from('invoices')
            .select('*')
            .eq('id', invoiceId)
            .eq('user_id', userId)
            .maybeSingle();
        return error ? null : data;
    }

    router.get('/api/invoices', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('invoices')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false });
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error fetching invoices:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/invoices', authMiddleware, async (req, res) => {
        try {
            const limitCheck = await checkPlanLimit(req.user.id, 'invoices', db);
            if (!limitCheck.allowed) {
                return res.status(403).json({
                    error: limitCheck.message,
                    limit: limitCheck.limit,
                    count: limitCheck.count,
                    plan: limitCheck.plan,
                    code: limitCheck.code || 'LIMIT_REACHED'
                });
            }

            const amount = req.body.amount_due ?? req.body.amount;
            const docType = (req.body.doc_type === 'quotation' || req.body.doc_type === 'quote')
                ? 'quotation'
                : 'invoice';

            let invoiceNumber = req.body.number;
            if (!invoiceNumber) {
                const biz = await getBusinessSettings(req.user.id, db);
                invoiceNumber = await nextSequentialNumber(
                    'invoices',
                    'number',
                    req.user.id,
                    orderNumberPrefix(biz, docType === 'quotation' ? 'QT' : 'INV'),
                    db
                );
            }

            const invoice = {
                user_id: req.user.id,
                number: invoiceNumber,
                client: req.body.client,
                phone: cleanPhoneValue(req.body.phone),
                service: req.body.description || req.body.service || 'Service',
                description: req.body.description || req.body.service || null,
                amount,
                amount_due: amount,
                amount_paid: docType === 'quotation' ? 0 : (req.body.amount_paid ?? 0),
                date: req.body.date,
                status: docType === 'quotation'
                    ? (req.body.quote_status || req.body.status || 'draft')
                    : (req.body.status || 'unpaid'),
                doc_type: docType,
                valid_until: req.body.valid_until || null,
                line_items: Array.isArray(req.body.line_items) ? req.body.line_items : [],
                quote_status: docType === 'quotation' ? (req.body.quote_status || 'draft') : null,
                job_id: req.body.job_id || null,
                paid_at: docType === 'quotation' ? null : (req.body.paid_at || null)
            };

            const { data, error } = await db.from('invoices').insert(invoice).select().single();
            if (error) {
                if (/doc_type|valid_until|line_items|quote_status|column/i.test(error.message || '')) {
                    delete invoice.doc_type;
                    delete invoice.valid_until;
                    delete invoice.description;
                    delete invoice.line_items;
                    delete invoice.quote_status;
                    const retry = await db.from('invoices').insert(invoice).select().single();
                    if (!retry.error) return res.json(retry.data);
                    return res.status(400).json({ error: (retry.error.message || error.message) + ' — run migrations_quotations.sql' });
                }
                return res.status(400).json({ error: error.message });
            }

            res.json(data);
        } catch (error) {
            console.error('Error creating invoice:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/invoices/:id', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const invoiceId = req.params.id;
            const invoiceIdClean = String(invoiceId || '').trim();
            if (!invoiceIdClean) {
                return res.status(400).json({ error: 'Missing invoice id' });
            }

            const existing = await db.from('invoices').select('*').eq('id', invoiceIdClean).maybeSingle();
            if (existing.error) throw existing.error;
            if (!existing.data) return res.status(404).json({ error: 'Invoice not found' });
            if (String(existing.data.user_id) !== String(userId)) {
                return res.status(403).json({ error: 'You do not have access to this invoice' });
            }

            const inv = existing.data;
            if (String(inv.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Voided invoices cannot be edited.' });
            }
            if (String((req.body || {}).status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Use the Void action (with a reason) to void an invoice.' });
            }

            const statusNow = String(inv.status || '').toLowerCase();
            const amountDueNow = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0;
            const amountPaidNow = Number(inv.amount_paid) || 0;
            const isPaid = statusNow === 'paid' || (amountDueNow > 0 && amountPaidNow >= amountDueNow);

            const body = req.body || {};
            const isPaymentUpdate = body.amount_paid !== undefined;
            const isQuoteRow = inv.doc_type === 'quotation' ||
                ['draft', 'sent', 'approved', 'expired', 'quotation'].indexOf(statusNow) !== -1;
            if (isPaid && !isQuoteRow && !isPaymentUpdate) {
                return res.status(400).json({
                    error: 'This invoice is paid and cannot be edited. Create a new invoice if you need a correction.'
                });
            }

            const updates = {};
            const changes = [];

            if (body.client !== undefined) {
                const v = String(body.client || '').trim();
                if (v && v !== inv.client) {
                    updates.client = v;
                    changes.push('client: ' + (inv.client || '') + ' → ' + v);
                }
            }
            if (body.phone !== undefined) {
                const v = String(body.phone || '').trim();
                if (v !== String(inv.phone || '').trim()) {
                    updates.phone = cleanPhoneValue(v) || '';
                    changes.push('phone updated');
                }
            }
            if (body.amount_due !== undefined || body.amount !== undefined) {
                const v = Number(body.amount_due != null ? body.amount_due : body.amount);
                if (!isNaN(v) && v >= 0 && v !== amountDueNow) {
                    updates.amount_due = v;
                    updates.amount = v;
                    changes.push('amount: ' + amountDueNow + ' → ' + v);
                }
            }
            if (body.date !== undefined && body.date) {
                const v = String(body.date).slice(0, 10);
                const prev = inv.date ? String(inv.date).slice(0, 10) : '';
                if (v !== prev) {
                    updates.date = v;
                    changes.push('date: ' + prev + ' → ' + v);
                }
            }
            if (body.amount_paid !== undefined) {
                const v = Number(body.amount_paid);
                if (!isNaN(v) && v >= 0) {
                    if (v !== amountPaidNow) {
                        updates.amount_paid = v;
                        changes.push('amount_paid: ' + amountPaidNow + ' → ' + v);
                    }
                    const due = body.amount_due !== undefined ? Number(body.amount_due) : amountDueNow;
                    let derived = 'unpaid';
                    if (v <= 0) derived = 'unpaid';
                    else if (due > 0 && v >= due) derived = 'paid';
                    else if (v > 0 && v < due) derived = 'partial';
                    else if (v > 0) derived = 'paid';
                    updates.status = derived;
                    if (derived === 'paid') updates.paid_at = body.paid_at || new Date().toISOString();
                    else if (body.paid_at === null) updates.paid_at = null;
                    changes.push('status: ' + statusNow + ' → ' + derived);
                }
            }
            if (body.paid_at !== undefined && updates.paid_at === undefined) {
                updates.paid_at = body.paid_at || null;
            }
            if (body.status !== undefined || body.quote_status !== undefined) {
                const v = String(body.quote_status || body.status || '').toLowerCase();
                const allowed = ['unpaid', 'partial', 'pending', 'paid', 'overdue', 'cancelled', 'draft', 'sent', 'approved', 'expired', 'quotation'];
                if (body.amount_paid === undefined && allowed.indexOf(v) !== -1 && v !== statusNow) {
                    if (v === 'paid') {
                        return res.status(400).json({
                            error: 'Mark as paid using Record payment so amount paid is tracked correctly.'
                        });
                    }
                    updates.status = v;
                    if (['draft', 'sent', 'approved', 'expired', 'converted'].indexOf(v) !== -1) {
                        updates.quote_status = v;
                    }
                    changes.push('status: ' + statusNow + ' → ' + v);
                }
            }
            if (body.line_items !== undefined && Array.isArray(body.line_items)) {
                updates.line_items = body.line_items;
                changes.push('line items updated');
            }
            if (body.quote_status !== undefined && !updates.quote_status) {
                const qs = String(body.quote_status).toLowerCase();
                if (['draft', 'sent', 'approved', 'expired', 'converted'].indexOf(qs) !== -1) {
                    updates.quote_status = qs;
                    updates.status = qs;
                    changes.push('quote_status: ' + qs);
                }
            }
            if (body.description !== undefined || body.service !== undefined) {
                const v = String(body.description != null ? body.description : body.service || '').trim();
                const prev = inv.service || inv.description || '';
                if (v && v !== prev) {
                    updates.service = v;
                    changes.push('description updated');
                }
            }

            if (!Object.keys(updates).length) {
                return res.json(inv);
            }

            const stamp = new Date().toISOString();
            const auditLine = '[' + stamp + ' edit] ' + changes.join('; ');
            const prevNotes = inv.audit_log || inv.notes || '';
            updates.updated_at = stamp;
            updates.audit_log = (prevNotes && String(prevNotes).indexOf('[') === 0 ? prevNotes + '\n' : (prevNotes ? prevNotes + '\n' : '')) + auditLine;

            const attempt = await db
                .from('invoices')
                .update(updates)
                .eq('id', invoiceId)
                .eq('user_id', userId)
                .select()
                .single();
            let data = attempt.data;
            let error = attempt.error;

            if (error && /audit_log|paid_at|amount_paid|column/i.test(error.message || '')) {
                delete updates.audit_log;
                if (/paid_at/i.test(error.message || '')) delete updates.paid_at;
                const retry = await db
                    .from('invoices')
                    .update(updates)
                    .eq('id', invoiceId)
                    .eq('user_id', userId)
                    .select()
                    .single();
                data = retry.data;
                error = retry.error;
                if (error && /amount_paid/i.test(error.message || '')) {
                    return res.status(400).json({
                        error: 'amount_paid column missing — run invoice payment migration in Supabase'
                    });
                }
            }

            if (error) throw error;

            await recordAuditLog({
                userId,
                entityType: 'invoice',
                entityId: invoiceIdClean,
                action: isPaid || amountPaidNow > 0 ? 'post_payment_edit' : 'invoice_edit',
                reason: changes.join('; '),
                beforeData: {
                    amount: inv.amount,
                    amount_due: inv.amount_due,
                    amount_paid: inv.amount_paid,
                    status: inv.status
                },
                afterData: {
                    amount: data.amount,
                    amount_due: data.amount_due,
                    amount_paid: data.amount_paid,
                    status: data.status
                },
                actorLabel: getActorLabel(req)
            }, db);

            try {
                const paidNow = data && (
                    String(data.status || '').toLowerCase() === 'paid' ||
                    (Number(data.amount_paid) > 0 &&
                        Number(data.amount_due != null ? data.amount_due : data.amount) > 0 &&
                        Number(data.amount_paid) >= Number(data.amount_due != null ? data.amount_due : data.amount))
                );
                if (paidNow) {
                    await ensureJobFromPaidInvoice(userId, data);
                    const refreshed = await db
                        .from('invoices')
                        .select('*')
                        .eq('id', invoiceId)
                        .eq('user_id', userId)
                        .maybeSingle();
                    if (refreshed.data) data = refreshed.data;
                }
            } catch (ej) {
                console.warn('paid invoice → job', ej.message || ej);
            }

            res.json(data);
        } catch (error) {
            console.error('Error updating invoice:', error);
            res.status(500).json({ error: error.message });
        }
    });

    async function voidInvoiceHandler(req, res) {
        try {
            const userId = req.user.id;
            const invoiceId = req.params.id;
            const input = Object.assign({}, req.query || {}, req.body || {});
            const reason = String(input.reason || '').trim();
            if (!reason) {
                return res.status(400).json({
                    error: 'A reason is required to void an invoice.',
                    code: 'VOID_REASON_REQUIRED'
                });
            }

            const prev = await loadOwnInvoice(userId, invoiceId);
            if (!prev) return res.status(404).json({ error: 'Invoice not found' });
            if (String(prev.status || '').toLowerCase() === 'void') {
                return res.json({ success: true, already_voided: true, invoice: prev });
            }

            const biz = await getBusinessSettings(userId, db);
            let pinApproved = false;
            if (biz.controls.require_pin_for_void) {
                const pinCheck = await requireOwnerPinForAction(userId, input, db);
                if (!pinCheck.ok) {
                    return res.status(pinCheck.status).json({
                        error: pinCheck.error,
                        code: pinCheck.code
                    });
                }
                pinApproved = !!pinCheck.pinApproved;
            }

            const nowIso = new Date().toISOString();
            const { data, error } = await updateWithSchemaFallback(
                'invoices',
                invoiceId,
                userId,
                { status: 'void', voided_at: nowIso, void_reason: reason },
                ['voided_at', 'void_reason'],
                db
            );
            if (error) throw error;

            await recordAuditLog({
                userId,
                entityType: 'invoice',
                entityId: invoiceId,
                action: 'void',
                reason,
                beforeData: {
                    number: prev.number || prev.invoice_numb || null,
                    client: prev.client,
                    amount: prev.amount,
                    amount_paid: prev.amount_paid,
                    status: prev.status
                },
                afterData: { status: 'void', voided_at: nowIso, void_reason: reason },
                pinApproved,
                actorLabel: getActorLabel(req)
            }, db);

            res.json({ success: true, voided: true, invoice: data });
        } catch (error) {
            console.error('Error voiding invoice:', error);
            res.status(500).json({ error: error.message });
        }
    }

    router.post('/api/invoices/:id/void', authMiddleware, voidInvoiceHandler);
    router.delete('/api/invoices/:id', authMiddleware, voidInvoiceHandler);

    router.post('/api/invoices/:id/convert-to-invoice', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const id = req.params.id;
            const { data: row, error: fetchErr } = await db
                .from('invoices')
                .select('*')
                .eq('id', id)
                .eq('user_id', userId)
                .single();
            if (fetchErr || !row) return res.status(404).json({ error: 'Quotation not found' });

            const isQuote = row.doc_type === 'quotation' || row.status === 'quotation';
            if (!isQuote) return res.status(400).json({ error: 'Only quotations can be converted to invoices' });

            const updates = {
                doc_type: 'invoice',
                status: 'unpaid',
                quote_status: 'converted',
                amount_paid: 0,
                paid_at: null
            };
            const { data, error } = await db
                .from('invoices')
                .update(updates)
                .eq('id', id)
                .eq('user_id', userId)
                .select()
                .single();
            if (error) {
                if (/doc_type|column/i.test(error.message || '')) {
                    const { data: d2, error: e2 } = await db
                        .from('invoices')
                        .update({ status: 'unpaid', amount_paid: 0, paid_at: null })
                        .eq('id', id)
                        .eq('user_id', userId)
                        .select()
                        .single();
                    if (e2) return res.status(400).json({ error: e2.message });
                    return res.json(d2);
                }
                return res.status(400).json({ error: error.message });
            }
            res.json(data);
        } catch (error) {
            console.error('Convert quotation error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/invoice-settings', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('invoice_settings')
                .select('*')
                .eq('user_id', req.user.id)
                .maybeSingle();
            if (error) throw error;
            res.json(data || {});
        } catch (error) {
            console.error('Get invoice settings error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/invoice-settings', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const body = req.body || {};
            const payload = {
                user_id: userId,
                business_name: body.business_name != null ? String(body.business_name).trim() : '',
                business_address: body.business_address != null ? String(body.business_address).trim() : '',
                phone: body.phone != null ? String(body.phone).trim() : '',
                email: body.email != null ? String(body.email).trim() : '',
                bank_name: body.bank_name != null ? String(body.bank_name).trim() : '',
                account_name: body.account_name != null ? String(body.account_name).trim() : '',
                account_number: body.account_number != null ? String(body.account_number).trim() : '',
                payment_whatsapp: body.payment_whatsapp != null ? String(body.payment_whatsapp).trim() : '',
                terms_and_conditions: body.terms_and_conditions != null ? String(body.terms_and_conditions).trim() : '',
                logo_url: body.logo_url != null ? String(body.logo_url).trim() : '',
                invoice_accent: body.invoice_accent != null ? String(body.invoice_accent).trim() : '#1a6ddb',
                invoice_template: body.invoice_template != null ? String(body.invoice_template).trim() : 'classic',
                invoice_title: body.invoice_title != null ? String(body.invoice_title).trim() : '',
                invoice_tagline: body.invoice_tagline != null ? String(body.invoice_tagline).trim() : '',
                invoice_options: body.invoice_options && typeof body.invoice_options === 'object' ? JSON.stringify(body.invoice_options) : '{}',
                updated_at: new Date().toISOString()
            };

            const existing = await db.from('invoice_settings').select('id').eq('user_id', userId).maybeSingle();
            if (existing.error) throw existing.error;

            let data, error;
            if (existing.data && existing.data.id) {
                const updated = await db.from('invoice_settings').update(payload).eq('user_id', userId).select().single();
                data = updated.data;
                error = updated.error;
            } else {
                const inserted = await db.from('invoice_settings').upsert(payload, { onConflict: 'user_id' }).select().single();
                data = inserted.data;
                error = inserted.error;
            }

            if (error && /logo_url|terms_and_conditions|invoice_accent|invoice_template|invoice_title|column/i.test(error.message || '')) {
                ['logo_url', 'terms_and_conditions', 'invoice_accent', 'invoice_template', 'invoice_title', 'invoice_tagline', 'invoice_options']
                    .forEach((col) => { if (new RegExp(col, 'i').test(error.message || '')) delete payload[col]; });
                const retry = existing.data && existing.data.id
                    ? await db.from('invoice_settings').update(payload).eq('user_id', userId).select().single()
                    : await db.from('invoice_settings').upsert(payload, { onConflict: 'user_id' }).select().single();
                if (retry.error) throw retry.error;
                return res.json(Object.assign({}, retry.data || payload, {
                    warning: 'logo_url column missing — run ALTER TABLE invoice_settings ADD COLUMN logo_url TEXT'
                }));
            }

            if (error) throw error;
            res.json(data || payload);
        } catch (error) {
            console.error('Save invoice settings error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/invoices/:id/generate-pdf', authMiddleware, async (req, res) => {
        try {
            const { id } = req.params;
            const userId = req.user.id;

            const { data: invoice, error: invoiceError } = await db
                .from('invoices')
                .select('*')
                .eq('id', id)
                .eq('user_id', userId)
                .single();
            if (invoiceError) throw invoiceError;
            if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

            const { data: settings, error: settingsError } = await db
                .from('invoice_settings')
                .select('*')
                .eq('user_id', userId)
                .maybeSingle();
            if (settingsError) throw settingsError;

            let branchLocation = null;
            if (invoice.job_id) {
                try {
                    const jobRes = await db
                        .from('jobs')
                        .select('location_id')
                        .eq('id', invoice.job_id)
                        .eq('user_id', userId)
                        .maybeSingle();
                    if (jobRes.data && jobRes.data.location_id) {
                        const locRes = await db
                            .from('locations')
                            .select('*')
                            .eq('id', jobRes.data.location_id)
                            .eq('user_id', userId)
                            .maybeSingle();
                        branchLocation = locRes.data || null;
                    }
                } catch (locErr) {
                    console.warn('Location lookup for invoice failed', locErr.message || locErr);
                }
            }

            const pdfBuffer = await generateInvoicePdfBuffer({
                invoice,
                settings,
                branchLocation,
                body: req.body || {}
            });

            const fileName = `invoice_${invoice.id}_${Date.now()}.pdf`;
            const { data: buckets, error: listBucketsError } = await db.storage.listBuckets();
            if (listBucketsError) console.error('Could not list Storage buckets:', listBucketsError);

            const invoicesBucketExists = (buckets || []).some((b) => b.name === 'invoices');
            if (!invoicesBucketExists) {
                const { error: createBucketError } = await db.storage.createBucket('invoices', { public: true });
                if (createBucketError) console.error('Failed to create invoices bucket:', createBucketError);
            }

            const { error: uploadError } = await db.storage
                .from('invoices')
                .upload(fileName, Buffer.from(pdfBuffer), {
                    contentType: 'application/pdf',
                    cacheControl: '3600',
                    upsert: true
                });

            if (uploadError) {
                return res.status(500).json({
                    error: 'PDF was created but could not be saved.',
                    details: uploadError.message
                });
            }

            const { data: urlData } = db.storage.from('invoices').getPublicUrl(fileName);
            const pdfUrl = urlData.publicUrl;

            const { error: updateError } = await db
                .from('invoices')
                .update({ pdf_url: pdfUrl })
                .eq('id', id)
                .eq('user_id', userId);

            if (updateError) {
                return res.status(500).json({
                    error: 'PDF was uploaded, but the invoice could not be updated with its PDF URL.',
                    details: updateError.message
                });
            }

            res.json({
                success: true,
                pdf_url: pdfUrl,
                message: 'PDF generated successfully'
            });
        } catch (error) {
            console.error('PDF generation error:', error);
            res.status(500).json({ error: error.message || 'Failed to generate PDF' });
        }
    });

    router.get('/api/invoices/:id/pdf', authMiddleware, async (req, res) => {
        try {
            const { data: invoice, error: invoiceError } = await db
                .from('invoices')
                .select('*')
                .eq('id', req.params.id)
                .eq('user_id', req.user.id)
                .single();
            if (invoiceError) throw invoiceError;
            if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
            if (invoice.pdf_url) return res.json({ pdf_url: invoice.pdf_url });
            return res.status(404).json({ error: 'PDF not generated yet' });
        } catch (error) {
            console.error('Get invoice PDF error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/invoices/:id/payments', authMiddleware, async (req, res) => {
        try {
            const invoice = await loadOwnInvoice(req.user.id, req.params.id);
            if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
            const { data, error } = await db
                .from('payments')
                .select('*')
                .eq('invoice_id', invoice.id)
                .eq('user_id', req.user.id)
                .order('paid_at', { ascending: true });
            res.json(error ? [] : (data || []));
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/invoices/:id/payments', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const invoice = await loadOwnInvoice(userId, req.params.id);
            if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
            if (invoice.doc_type === 'quotation') {
                return res.status(400).json({ error: 'A quotation cannot take payments. Convert it to an invoice first.' });
            }
            if (String(invoice.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Cannot record payment on a voided invoice.' });
            }

            const kind = ['payment', 'refund', 'writeoff'].indexOf(req.body.kind) !== -1 ? req.body.kind : 'payment';
            let pinApproved = false;
            if (kind === 'refund' || kind === 'writeoff') {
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
            const amount = round2(Number(req.body.amount));
            if (!(amount > 0)) return res.status(400).json({ error: 'Enter an amount greater than zero' });
            const method = kind === 'writeoff'
                ? null
                : (['cash', 'transfer', 'pos', 'other'].indexOf(req.body.method) !== -1 ? req.body.method : 'cash');
            const reference = String(req.body.reference || '').trim().slice(0, 80) || null;
            const note = String(req.body.note || '').trim().slice(0, 300) || null;

            const figures = (inv) => {
                const due = round2(Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0);
                const paid = round2(Number(inv.amount_paid) || 0);
                return { due, paid, balance: round2(due - paid) };
            };
            const check = (f) => {
                if (kind === 'payment' && amount > f.balance + 0.005) {
                    return { error: 'That is more than the balance of ' + f.balance + '.', code: 'OVERPAYMENT', balance: f.balance };
                }
                if (kind === 'refund' && amount > f.paid + 0.005) {
                    return { error: 'You can only refund what has been paid (' + f.paid + ').', code: 'REFUND_TOO_LARGE', paid: f.paid };
                }
                if (kind === 'writeoff' && amount > f.balance + 0.005) {
                    return { error: 'A write-off cannot be more than the balance of ' + f.balance + '.', code: 'WRITEOFF_TOO_LARGE', balance: f.balance };
                }
                return null;
            };
            const problem = check(figures(invoice));
            if (problem) return res.status(400).json(problem);

            const entry = {
                user_id: userId,
                invoice_id: invoice.id,
                kind,
                amount,
                method,
                reference,
                note,
                paid_at: new Date().toISOString(),
                recorded_by: getActorLabel(req)
            };
            const inserted = await db.from('payments').insert(entry).select().single();
            const ledgerMissing = inserted.error && /relation|does not exist|schema cache/i.test(inserted.error.message || '');
            if (inserted.error && !ledgerMissing) throw inserted.error;
            if (ledgerMissing && kind !== 'payment') {
                return res.status(503).json({
                    error: 'Refunds and write-offs need the payment ledger. Run migrations_laundry_ops.sql in Supabase first.',
                    code: 'MIGRATION_REQUIRED'
                });
            }

            let updated = null;
            for (let attempt = 0; attempt < 4 && !updated; attempt++) {
                const cur = attempt === 0 ? invoice : await loadOwnInvoice(userId, invoice.id);
                if (!cur) break;
                const f = figures(cur);
                const again = check(f);
                if (again) {
                    if (inserted.data) await db.from('payments').delete().eq('id', inserted.data.id);
                    return res.status(400).json(again);
                }
                let newPaid = f.paid;
                let newDue = f.due;
                if (kind === 'payment') newPaid = round2(f.paid + amount);
                if (kind === 'refund') newPaid = round2(f.paid - amount);
                if (kind === 'writeoff') newDue = round2(f.due - amount);
                const settled = newDue > 0 ? newPaid >= newDue - 0.005 : newPaid > 0 || newDue === 0;
                const status = settled ? 'paid' : (newPaid > 0 ? 'partial' : (String(cur.status).toLowerCase() === 'overdue' ? 'overdue' : 'pending'));
                const fields = { amount_paid: newPaid, amount_due: newDue, status, paid_at: settled ? new Date().toISOString() : null };

                let q = db.from('invoices').update(fields).eq('id', invoice.id).eq('user_id', userId);
                q = cur.amount_paid == null ? q.is('amount_paid', null) : q.eq('amount_paid', cur.amount_paid);
                const result = await q.select();
                if (!result.error && result.data && result.data.length) updated = result.data[0];
            }
            if (!updated) {
                if (inserted.data) await db.from('payments').delete().eq('id', inserted.data.id);
                return res.status(409).json({ error: 'Another payment was saved at the same moment. Please try again.' });
            }

            try {
                if (String(updated.status).toLowerCase() === 'paid') await ensureJobFromPaidInvoice(userId, updated);
            } catch (e) {
                console.warn('Paid-invoice follow-up failed:', e.message || e);
            }

            await recordAuditLog({
                userId,
                entityType: 'invoice',
                entityId: invoice.id,
                action: kind,
                reason: note || `${kind} (${method || 'none'}) of ${amount}`,
                beforeData: { amount_paid: invoice.amount_paid, amount_due: invoice.amount_due, status: invoice.status },
                afterData: { amount_paid: updated.amount_paid, amount_due: updated.amount_due, status: updated.status, method },
                pinApproved,
                actorLabel: getActorLabel(req)
            }, db);

            res.status(201).json({
                invoice: updated,
                payment: inserted.data || null,
                ledger: !ledgerMissing,
                balance: round2((Number(updated.amount_due) || 0) - (Number(updated.amount_paid) || 0))
            });
        } catch (error) {
            console.error('Payment error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    return router;
}

module.exports = { createInvoicesRouter };
