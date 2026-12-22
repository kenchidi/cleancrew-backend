'use strict';

const crypto = require('crypto');
const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/authenticate');
const {
    cleanPhoneValue,
    updateWithSchemaFallback,
    stripVehicleLine
} = require('../services/dbHelpers');
const {
    TURNAROUNDS,
    getBusinessSettings,
    computePricing,
    computeDueAt,
    insertJobWithOrderNumber,
    sanitizeOrderItems,
    lookupAutoListPrice
} = require('../services/pricing');
const { upsertVehicleFromJob } = require('../services/vehicles');
const {
    getCreditBalance,
    addCredits,
    consumeCredit,
    getFreeJobsRemaining,
    canCreateJob
} = require('../services/credits');
const { ensureClientFromJob } = require('../services/clients');
const {
    requireOwnerPinForAction,
    recordAuditLog
} = require('../services/audit');
const { getActorLabel } = require('../services/staffAuth');
const { sendPushToUser } = require('../services/push');

function effectiveDiscountPct(pricing) {
    if (!pricing || !pricing.discount_amount) return 0;
    const base = Number(pricing.subtotal || 0) + Number(pricing.express_amount || 0);
    if (base <= 0) return 0;
    return (Number(pricing.discount_amount) / base) * 100;
}

function findBelowListItems(items) {
    return (Array.isArray(items) ? items : []).filter((it) =>
        it && it.list_price != null && Number(it.list_price) > 0 && Number(it.price) < Number(it.list_price)
    );
}

function sanitizePhotoList(list) {
    if (!Array.isArray(list)) return [];
    return list
        .map((v) => String(v || '').trim())
        .filter((s) => (s.startsWith('data:image/') || s.startsWith('https://') || s.startsWith('http://')) && s.length <= 280000)
        .slice(0, 4);
}

function sanitizeToolChecklist(list) {
    if (!Array.isArray(list)) return [];
    return list
        .filter((it) => it && typeof it === 'object')
        .map((it, idx) => {
            const name = String(it.name || '').trim().slice(0, 80);
            if (!name) return null;
            const qtyRaw = Number(it.qty);
            const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.min(99, Math.round(qtyRaw)) : 1;
            const returned = !!it.returned;
            const missing = !returned && !!it.missing;
            return {
                id: String(it.id || ('t_' + (idx + 1))).slice(0, 40),
                name,
                qty,
                packed: it.packed !== undefined ? !!it.packed : true,
                returned,
                missing,
                note: String(it.note || '').trim().slice(0, 160)
            };
        })
        .filter(Boolean)
        .slice(0, 40);
}

function createJobsRouter(deps = {}) {
    const router = express.Router();
    const db = deps.db || supabase;
    const authMiddleware = deps.authenticate || authenticate;

    async function assertJobOwned(userId, jobId) {
        const { data, error } = await db
            .from('jobs')
            .select('id')
            .eq('id', jobId)
            .eq('user_id', userId)
            .maybeSingle();
        if (error) throw error;
        if (!data) {
            const err = new Error('Job not found');
            err.status = 404;
            throw err;
        }
        return data;
    }

    async function replaceJobStaff(userId, jobId, assignments) {
        await assertJobOwned(userId, jobId);

        const cleaned = (assignments || [])
            .filter((a) => a && a.staff_id)
            .map((a) => ({
                job_id: jobId,
                staff_id: a.staff_id,
                role: a.role === 'lead' ? 'lead' : 'crew'
            }));

        const leads = cleaned.filter((a) => a.role === 'lead');
        if (cleaned.length && leads.length === 0) cleaned[0].role = 'lead';
        if (leads.length > 1) {
            let seen = false;
            cleaned.forEach((a) => {
                if (a.role === 'lead') {
                    if (seen) a.role = 'crew';
                    else seen = true;
                }
            });
        }

        const { error: delErr } = await db.from('job_staff').delete().eq('job_id', jobId);
        if (delErr) throw delErr;
        if (!cleaned.length) return [];

        const staffIds = cleaned.map((a) => a.staff_id);
        const { data: ownedStaff, error: stErr } = await db
            .from('staff')
            .select('id')
            .eq('user_id', userId)
            .in('id', staffIds);
        if (stErr) throw stErr;

        const allowed = new Set((ownedStaff || []).map((s) => s.id));
        const rows = cleaned.filter((a) => allowed.has(a.staff_id));
        if (!rows.length) return [];

        const { data, error } = await db.from('job_staff').insert(rows).select();
        if (error) throw error;
        return data || [];
    }

    async function voidJobHandler(req, res) {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const input = Object.assign({}, req.query || {}, req.body || {});
            const reason = String(input.reason || '').trim();
            if (!reason) {
                return res.status(400).json({
                    error: 'A reason is required to void an order.',
                    code: 'VOID_REASON_REQUIRED'
                });
            }

            const { data: prev, error: prevErr } = await db
                .from('jobs')
                .select('*')
                .eq('id', jobId)
                .eq('user_id', userId)
                .maybeSingle();
            if (prevErr) throw prevErr;
            if (!prev) return res.status(404).json({ error: 'Job not found' });
            if (String(prev.status || '').toLowerCase() === 'void') {
                return res.json({ success: true, already_voided: true, job: prev });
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
            const updates = {
                status: 'void',
                voided_at: nowIso,
                void_reason: reason
            };
            const { data, error } = await updateWithSchemaFallback(
                'jobs',
                jobId,
                userId,
                updates,
                ['voided_at', 'void_reason'],
                db
            );
            if (error) throw error;

            await recordAuditLog({
                userId,
                entityType: 'job',
                entityId: jobId,
                action: 'void',
                reason,
                beforeData: {
                    order_number: prev.order_number || prev.number || null,
                    client: prev.client,
                    amount: prev.amount,
                    status: prev.status
                },
                afterData: { status: 'void', voided_at: nowIso, void_reason: reason },
                pinApproved,
                actorLabel: getActorLabel(req)
            }, db);

            sendPushToUser(userId, {
                title: '🔐 Order Voided',
                body: `${prev.order_number || prev.client || 'Job'} was voided by ${getActorLabel(req)} (${reason})`,
                url: '/dashboard.html#jobs',
                tag: `void-${jobId}`
            }, { db }).catch(() => {});

            res.json({ success: true, voided: true, job: data });
        } catch (error) {
            console.error('Error voiding job:', error);
            res.status(500).json({ error: error.message });
        }
    }

    router.get('/api/jobs', authMiddleware, async (req, res) => {
        try {
            const { data, error } = await db
                .from('jobs')
                .select('*')
                .eq('user_id', req.user.id)
                .order('created_at', { ascending: false });
            if (error) throw error;
            res.json(data);
        } catch (error) {
            console.error('Error fetching jobs:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/jobs', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const bizSettings = await getBusinessSettings(userId, db);
            const mode = req.body.mode || req.body.service_type || 'cleaning';
            const cleanItems = sanitizeOrderItems(req.body.items || req.body.laundry_items);

            let precomputedPricing = null;
            let discountPinApproved = false;
            if (mode === 'laundry') {
                const itemsTotal = cleanItems.reduce(
                    (sum, it) => sum + (Number(it && it.qty) || 0) * (Number(it && it.price) || 0),
                    0
                );
                const subtotal = Number(req.body.subtotal) > 0
                    ? Number(req.body.subtotal)
                    : (itemsTotal > 0 ? itemsTotal : (Number(req.body.amount) || 0));
                const turnaround = TURNAROUNDS.indexOf(req.body.turnaround) !== -1 ? req.body.turnaround : 'standard';
                precomputedPricing = computePricing({
                    subtotal,
                    turnaround,
                    discount_type: req.body.discount_type,
                    discount_value: req.body.discount_value
                }, bizSettings);

                const discPct = effectiveDiscountPct(precomputedPricing);
                if (bizSettings.controls.require_pin_for_discount && discPct > bizSettings.controls.max_discount_pct) {
                    const pinCheck = await requireOwnerPinForAction(userId, req.body, db);
                    if (!pinCheck.ok) {
                        return res.status(pinCheck.status).json({
                            error: `Discount (${discPct.toFixed(1)}%) exceeds your ${bizSettings.controls.max_discount_pct}% limit. ${pinCheck.error}`,
                            code: pinCheck.code
                        });
                    }
                    discountPinApproved = !!pinCheck.pinApproved;
                }
            }

            const canCreate = await canCreateJob(userId, db);
            if (!canCreate.allowed) {
                return res.status(403).json({
                    error: canCreate.message || "You've used all 25 free jobs. Top up credits or upgrade to continue.",
                    code: 'NO_JOBS_REMAINING',
                    free_used: true,
                    credits_remaining: await getCreditBalance(userId, db)
                });
            }

            let creditConsumed = false;
            if (canCreate.source === 'credit') {
                const result = await consumeCredit(
                    userId,
                    `Job creation: ${req.body.client || 'New job'}`,
                    null,
                    db
                );
                if (!result.success) {
                    return res.status(403).json({
                        error: result.message || 'Insufficient credits',
                        code: 'INSUFFICIENT_CREDITS'
                    });
                }
                creditConsumed = true;
            }

            let notes = req.body.notes || null;
            if (mode === 'auto') {
                const bits = [];
                if (req.body.vehicle_plate) bits.push('Plate: ' + String(req.body.vehicle_plate).trim());
                if (req.body.vehicle_type) bits.push(String(req.body.vehicle_type).trim());
                if (req.body.vehicle_make) bits.push(String(req.body.vehicle_make).trim());
                if (req.body.vehicle_colour) bits.push(String(req.body.vehicle_colour).trim());
                if (req.body.service_location) {
                    bits.push(req.body.service_location === 'client' ? 'At client' : 'At shop');
                }
                if (bits.length) {
                    const line = bits.join(' · ');
                    const rest = stripVehicleLine(notes, line);
                    notes = rest && rest !== 'None' ? line + '\n' + rest : line;
                }
            }

            const pickupCode = String(crypto.randomInt(1000, 10000));
            const job = {
                user_id: userId,
                client: req.body.client || '',
                phone: cleanPhoneValue(req.body.phone),
                service: req.body.service || null,
                amount: req.body.amount != null ? Number(req.body.amount) : 0,
                date: req.body.date || null,
                status: req.body.status || 'pending',
                notes,
                mode,
                service_type: mode,
                items: cleanItems,
                rooms: req.body.rooms != null && req.body.rooms !== '' ? Number(req.body.rooms) : null,
                property_size: req.body.property_size || null,
                number: req.body.number || null,
                staff_cost: req.body.staff_cost != null ? Number(req.body.staff_cost) : undefined,
                materials_cost: req.body.materials_cost != null ? Number(req.body.materials_cost) : undefined,
                other_cost: req.body.other_cost != null ? Number(req.body.other_cost) : undefined,
                location_id: req.body.location_id || null,
                location: (req.body.location || '').toString().trim() || null,
                pickup_code: pickupCode,
                before_photos: req.body.before_photos ? sanitizePhotoList(req.body.before_photos) : undefined,
                after_photos: req.body.after_photos ? sanitizePhotoList(req.body.after_photos) : undefined,
                tool_checklist: Array.isArray(req.body.tool_checklist) ? sanitizeToolChecklist(req.body.tool_checklist) : undefined
            };

            if (mode === 'laundry' && precomputedPricing) {
                const receivedAt = new Date();
                job.amount = precomputedPricing.total;
                job.pricing = precomputedPricing;
                job.turnaround = precomputedPricing.turnaround;
                job.received_at = receivedAt.toISOString();
                job.due_at = computeDueAt(receivedAt, precomputedPricing.turnaround, bizSettings).due_at;
            }

            Object.keys(job).forEach((k) => {
                if (job[k] === null || job[k] === undefined) delete job[k];
            });
            job.user_id = userId;

            const attempt = await insertJobWithOrderNumber(job, userId, bizSettings, db);
            let data = attempt.data;
            let error = attempt.error;

            if (error && /column|schema cache|Could not find/i.test(error.message || '')) {
                console.warn('Job insert schema fallback to minimal:', error.message || error);
                const minimalJob = {
                    user_id: userId,
                    client: job.client || 'Customer',
                    phone: job.phone || null,
                    service: job.service || null,
                    amount: job.amount != null ? Number(job.amount) : 0,
                    date: job.date || null,
                    status: job.status || 'pending',
                    notes: job.notes || null
                };
                Object.keys(minimalJob).forEach((k) => {
                    if (minimalJob[k] === null || minimalJob[k] === undefined) delete minimalJob[k];
                });
                minimalJob.user_id = userId;
                const retry = await db.from('jobs').insert(minimalJob).select().single();
                data = retry.data;
                error = retry.error;
            }

            if (error) {
                if (creditConsumed) {
                    try {
                        await addCredits(userId, 1, 'Refund: failed job creation', null, { reason: 'job_insert_failed' }, db);
                    } catch (refundError) {
                        console.error('CRITICAL: Failed to refund credit after job creation failure:', refundError);
                    }
                }

                const msg = error.message || String(error);
                if (/row-level security|RLS/i.test(msg)) {
                    return res.status(500).json({
                        error: 'Could not save this job right now. Please try again in a moment. If it keeps failing, contact support on WhatsApp.',
                        code: 'RLS_JOBS_INSERT',
                        detail: msg
                    });
                }
                throw error;
            }

            // Audit high discount or below-list pricing on creation
            if (data && data.id) {
                const discPct = effectiveDiscountPct(precomputedPricing);
                if (discPct > bizSettings.controls.max_discount_pct) {
                    await recordAuditLog({
                        userId,
                        entityType: 'job',
                        entityId: data.id,
                        action: 'discount_override',
                        reason: `Discount ${discPct.toFixed(1)}% above ${bizSettings.controls.max_discount_pct}% limit`,
                        afterData: { pricing: precomputedPricing, order_number: data.order_number || null },
                        pinApproved: discountPinApproved,
                        actorLabel: getActorLabel(req)
                    }, db);
                }
                const belowList = findBelowListItems(cleanItems);
                if (belowList.length) {
                    await recordAuditLog({
                        userId,
                        entityType: 'job',
                        entityId: data.id,
                        action: 'below_list_price',
                        reason: `${belowList.length} item(s) priced below price list`,
                        afterData: { items: belowList, order_number: data.order_number || null },
                        pinApproved: false,
                        actorLabel: getActorLabel(req)
                    }, db);
                }
            }

            if (mode === 'auto' && data) {
                try {
                    await upsertVehicleFromJob(
                        userId,
                        {
                            vehicle_plate: req.body.vehicle_plate,
                            vehicle_type: req.body.vehicle_type,
                            vehicle_make: req.body.vehicle_make,
                            vehicle_colour: req.body.vehicle_colour,
                            client: data.client || req.body.client,
                            phone: data.phone || req.body.phone
                        },
                        db
                    );
                } catch (vehErr) {
                    console.warn('Auto vehicle save skipped:', vehErr.message || vehErr);
                }
                const autoCheck = lookupAutoListPrice(
                    bizSettings && bizSettings.auto_price_list,
                    data.service || req.body.service,
                    req.body.vehicle_type
                );
                if (autoCheck.matched && autoCheck.list_price > 0 && Number(data.amount) < autoCheck.list_price) {
                    await recordAuditLog({
                        userId,
                        entityType: 'job',
                        entityId: data.id,
                        action: 'below_list_price',
                        reason: `${autoCheck.service_name} (${autoCheck.size_key}) priced below list (₦${data.amount} vs ₦${autoCheck.list_price})`,
                        afterData: {
                            service: autoCheck.service_name,
                            size_key: autoCheck.size_key,
                            charged: Number(data.amount),
                            list_price: autoCheck.list_price,
                            order_number: data.order_number || null
                        },
                        pinApproved: false,
                        actorLabel: getActorLabel(req)
                    }, db);
                }
            }

            try {
                await ensureClientFromJob(
                    userId,
                    data.client || req.body.client,
                    data.phone || req.body.phone,
                    req.body.location || req.body.client_location || null,
                    db
                );
            } catch (clientErr) {
                console.warn('Auto client save skipped:', clientErr.message || clientErr);
            }

            let staffAssignError = null;
            try {
                const assignments = Array.isArray(req.body.staff_assignments) ? req.body.staff_assignments : [];
                if (assignments.length && data && data.id) {
                    await replaceJobStaff(userId, data.id, assignments);
                }
            } catch (staffErr) {
                staffAssignError = staffErr.message || String(staffErr);
                console.error('Job created but staff assign failed:', staffAssignError);
            }

            const [free_remaining, credits_remaining] = await Promise.all([
                getFreeJobsRemaining(userId, db),
                getCreditBalance(userId, db)
            ]);

            res.json({
                ...data,
                _meta: {
                    source: canCreate.source,
                    free_remaining,
                    credits_remaining,
                    staff_assign_error: staffAssignError
                }
            });
        } catch (error) {
            console.error('Error creating job:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.put('/api/jobs/:id', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const allowed = [
                'status', 'client', 'service', 'amount', 'date', 'notes', 'mode',
                'service_type', 'items', 'rooms', 'property_size', 'phone', 'address',
                'staff_cost', 'materials_cost', 'other_cost', 'location_id', 'location',
                'collected_at', 'collection_override', 'before_photos', 'after_photos',
                'tool_checklist'
            ];
            const patch = {};
            allowed.forEach((key) => {
                if (req.body[key] !== undefined) patch[key] = req.body[key];
            });
            if (patch.before_photos !== undefined) patch.before_photos = sanitizePhotoList(patch.before_photos);
            if (patch.after_photos !== undefined) patch.after_photos = sanitizePhotoList(patch.after_photos);
            if (patch.tool_checklist !== undefined) patch.tool_checklist = sanitizeToolChecklist(patch.tool_checklist);
            if (patch.phone !== undefined) patch.phone = cleanPhoneValue(patch.phone);
            if (patch.location_id === '' || patch.location_id === undefined) delete patch.location_id;
            if (req.body.location_id === '' || req.body.location_id === null) patch.location_id = null;
            if (typeof patch.location === 'string') patch.location = patch.location.trim() || null;

            const { data: prev, error: prevErr } = await db
                .from('jobs')
                .select('*')
                .eq('id', jobId)
                .eq('user_id', userId)
                .maybeSingle();
            if (prevErr) throw prevErr;
            if (!prev) return res.status(404).json({ error: 'Job not found' });

            if (String(prev.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Voided orders cannot be edited.' });
            }
            if (String(patch.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Use the Void action (with a reason) to void an order.' });
            }

            const biz = await getBusinessSettings(userId, db);
            let discountPinApproved = false;
            let collectionOverride = false;

            // Pickup code check when marking collected
            if (String(patch.status || '').toLowerCase() === 'collected' && String(prev.status || '').toLowerCase() !== 'collected') {
                if (biz.controls.require_pickup_code && prev.pickup_code) {
                    const suppliedCode = String(req.body.pickup_code || '').trim();
                    if (suppliedCode && suppliedCode === String(prev.pickup_code).trim()) {
                        patch.collected_at = new Date().toISOString();
                    } else {
                        const pinCheck = await requireOwnerPinForAction(userId, req.body, db);
                        if (!pinCheck.ok) {
                            return res.status(403).json({
                                error: suppliedCode
                                    ? 'Pickup code does not match. Ask customer for their 4-digit pickup code or use Owner PIN override.'
                                    : 'Enter the customer\'s 4-digit pickup code (or Owner PIN to override).',
                                code: suppliedCode ? 'INVALID_PICKUP_CODE' : 'PICKUP_CODE_REQUIRED'
                            });
                        }
                        if (pinCheck.hasPin || !suppliedCode) {
                            collectionOverride = true;
                            patch.collection_override = true;
                            patch.collected_at = new Date().toISOString();
                        }
                    }
                } else {
                    patch.collected_at = new Date().toISOString();
                }
            }

            const mode = patch.mode || req.body.mode || req.body.service_type;
            if (mode === 'auto' || req.body.vehicle_plate || req.body.vehicle_type || req.body.vehicle_make) {
                const bits = [];
                if (req.body.vehicle_plate) bits.push('Plate: ' + String(req.body.vehicle_plate).trim());
                if (req.body.vehicle_type) bits.push(String(req.body.vehicle_type).trim());
                if (req.body.vehicle_make) bits.push(String(req.body.vehicle_make).trim());
                if (req.body.vehicle_colour) bits.push(String(req.body.vehicle_colour).trim());
                if (req.body.service_location) {
                    bits.push(req.body.service_location === 'client' ? 'At client' : 'At shop');
                }
                if (bits.length) {
                    const line = bits.join(' · ');
                    const existing = patch.notes != null ? String(patch.notes) : (req.body.notes || '');
                    const cleaned = stripVehicleLine(existing, line);
                    patch.notes = cleaned && cleaned !== 'None' ? line + '\n' + cleaned : line;
                }
            }

            if (patch.items !== undefined) patch.items = sanitizeOrderItems(patch.items);

            const touchesPricing = ['subtotal', 'turnaround', 'discount_type', 'discount_value']
                .some((k) => req.body[k] !== undefined);
            if (touchesPricing && (patch.mode || prev.mode || prev.service_type) === 'laundry') {
                const before = prev.pricing && typeof prev.pricing === 'object' ? prev.pricing : {};
                const subtotal = Number(req.body.subtotal) > 0
                    ? Number(req.body.subtotal)
                    : (before.subtotal != null ? Number(before.subtotal) : (Number(patch.amount) || Number(prev.amount) || 0));
                const turnaround = TURNAROUNDS.indexOf(req.body.turnaround) !== -1
                    ? req.body.turnaround
                    : (prev.turnaround || 'standard');
                const pricing = computePricing({
                    subtotal,
                    turnaround,
                    discount_type: req.body.discount_type !== undefined ? req.body.discount_type : before.discount_type,
                    discount_value: req.body.discount_value !== undefined ? req.body.discount_value : before.discount_value
                }, biz);

                const discPct = effectiveDiscountPct(pricing);
                const prevDiscPct = effectiveDiscountPct(before);
                if (biz.controls.require_pin_for_discount && discPct > biz.controls.max_discount_pct && discPct > prevDiscPct) {
                    const pinCheck = await requireOwnerPinForAction(userId, req.body, db);
                    if (!pinCheck.ok) {
                        return res.status(pinCheck.status).json({
                            error: `Discount (${discPct.toFixed(1)}%) exceeds your ${biz.controls.max_discount_pct}% limit. ${pinCheck.error}`,
                            code: pinCheck.code
                        });
                    }
                    discountPinApproved = !!pinCheck.pinApproved;
                }

                patch.pricing = pricing;
                patch.amount = pricing.total;
                patch.turnaround = turnaround;
                if (turnaround !== (prev.turnaround || 'standard') || !prev.due_at) {
                    const base = prev.received_at || prev.created_at || new Date().toISOString();
                    patch.due_at = computeDueAt(base, turnaround, biz).due_at;
                    if (prev.due_at && !prev.original_due_at) patch.original_due_at = prev.due_at;
                }
            }

            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }

            const { data, error } = await updateWithSchemaFallback(
                'jobs',
                jobId,
                userId,
                patch,
                ['collected_at', 'collection_override', 'before_photos', 'after_photos', 'tool_checklist'],
                db
            );
            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Job not found' });

            if (Array.isArray(req.body.staff_assignments)) {
                try {
                    await replaceJobStaff(userId, jobId, req.body.staff_assignments);
                } catch (staffErr) {
                    console.error('Job updated but staff assign failed:', staffErr.message || staffErr);
                }
            }

            // Audit changes
            if (patch.amount !== undefined && Number(patch.amount) !== Number(prev.amount)) {
                await recordAuditLog({
                    userId,
                    entityType: 'job',
                    entityId: jobId,
                    action: 'price_change',
                    beforeData: { amount: prev.amount, pricing: prev.pricing || null },
                    afterData: { amount: data.amount, pricing: data.pricing || null },
                    pinApproved: discountPinApproved,
                    actorLabel: getActorLabel(req)
                }, db);
            }
            if (Array.isArray(patch.tool_checklist)) {
                const missingNow = patch.tool_checklist.filter((it) => it && it.missing);
                const prevMissingCount = Array.isArray(prev.tool_checklist)
                    ? prev.tool_checklist.filter((it) => it && it.missing).length
                    : 0;
                if (missingNow.length > 0 && missingNow.length !== prevMissingCount) {
                    const names = missingNow.map((it) => it.qty > 1 ? `${it.name} (x${it.qty})` : it.name).join(', ');
                    await recordAuditLog({
                        userId,
                        entityType: 'job',
                        entityId: jobId,
                        action: 'tool_missing',
                        reason: `Missing tool(s) after job: ${names}`,
                        afterData: { client: data.client || prev.client, missing_tools: missingNow },
                        pinApproved: false,
                        actorLabel: getActorLabel(req)
                    }, db);

                    sendPushToUser(userId, {
                        title: `⚠️ Missing Tool — ${data.client || prev.client || 'Job'}`,
                        body: `${names} flagged missing at job completion.`,
                        url: '/dashboard.html#jobs',
                        tag: `tool-missing-${jobId}`
                    }, { db }).catch(() => {});
                }
            }
            if (patch.pricing && effectiveDiscountPct(patch.pricing) > biz.controls.max_discount_pct) {
                await recordAuditLog({
                    userId,
                    entityType: 'job',
                    entityId: jobId,
                    action: 'discount_override',
                    reason: `Discount ${effectiveDiscountPct(patch.pricing).toFixed(1)}% above ${biz.controls.max_discount_pct}% limit`,
                    beforeData: { pricing: prev.pricing || null },
                    afterData: { pricing: patch.pricing },
                    pinApproved: discountPinApproved,
                    actorLabel: getActorLabel(req)
                }, db);
            }
            if (patch.items) {
                const belowList = findBelowListItems(patch.items);
                if (belowList.length) {
                    await recordAuditLog({
                        userId,
                        entityType: 'job',
                        entityId: jobId,
                        action: 'below_list_price',
                        reason: `${belowList.length} item(s) priced below price list`,
                        afterData: { items: belowList },
                        actorLabel: getActorLabel(req)
                    }, db);
                }
            }
            if (patch.status && patch.status !== prev.status) {
                await recordAuditLog({
                    userId,
                    entityType: 'job',
                    entityId: jobId,
                    action: collectionOverride ? 'collection_override' : 'status_change',
                    reason: collectionOverride ? 'Collected without customer pickup code (Owner PIN override)' : null,
                    beforeData: { status: prev.status },
                    afterData: { status: patch.status },
                    pinApproved: collectionOverride,
                    actorLabel: getActorLabel(req)
                }, db);
            }

            res.json(data);
        } catch (error) {
            console.error('Error updating job:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/jobs/:id/collect', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const { data: prev, error: prevErr } = await db
                .from('jobs')
                .select('*')
                .eq('id', jobId)
                .eq('user_id', userId)
                .maybeSingle();
            if (prevErr) throw prevErr;
            if (!prev) return res.status(404).json({ error: 'Job not found' });
            if (String(prev.status || '').toLowerCase() === 'void') {
                return res.status(400).json({ error: 'Voided orders cannot be collected.' });
            }

            const biz = await getBusinessSettings(userId, db);
            const suppliedCode = String((req.body && req.body.pickup_code) || '').trim();
            let usedOverride = false;

            if (biz.controls.require_pickup_code && prev.pickup_code) {
                if (suppliedCode !== String(prev.pickup_code).trim()) {
                    const pinCheck = await requireOwnerPinForAction(userId, req.body || {}, db);
                    if (!pinCheck.ok) {
                        return res.status(403).json({
                            error: suppliedCode
                                ? 'Incorrect pickup code. Check the receipt or enter Owner PIN to override.'
                                : 'Enter the 4-digit pickup code from the customer\'s receipt (or Owner PIN to override).',
                            code: suppliedCode ? 'INVALID_PICKUP_CODE' : 'PICKUP_CODE_REQUIRED'
                        });
                    }
                    usedOverride = true;
                }
            }

            const nowIso = new Date().toISOString();
            const { data, error } = await updateWithSchemaFallback(
                'jobs',
                jobId,
                userId,
                {
                    status: 'collected',
                    collected_at: nowIso,
                    collection_override: usedOverride
                },
                ['collected_at', 'collection_override'],
                db
            );
            if (error) throw error;

            await recordAuditLog({
                userId,
                entityType: 'job',
                entityId: jobId,
                action: usedOverride ? 'collection_override' : 'status_change',
                reason: usedOverride ? 'Collected via Owner PIN override (no pickup code)' : 'Collected with pickup code',
                beforeData: { status: prev.status },
                afterData: { status: 'collected', collected_at: nowIso },
                pinApproved: usedOverride,
                actorLabel: getActorLabel(req)
            }, db);

            res.json(data);
        } catch (error) {
            console.error('Collect job error:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/api/jobs/:id/void', authMiddleware, voidJobHandler);
    router.delete('/api/jobs/:id', authMiddleware, voidJobHandler);

    router.get('/api/jobs/:id/staff', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            await assertJobOwned(userId, jobId);
            const { data, error } = await db
                .from('job_staff')
                .select('id, job_id, staff_id, role, created_at')
                .eq('job_id', jobId);
            if (error) return res.json([]);
            const rows = data || [];
            if (!rows.length) return res.json([]);

            const ids = rows.map((r) => r.staff_id);
            const { data: staffRows } = await db
                .from('staff')
                .select('id, name, phone, role')
                .eq('user_id', userId)
                .in('id', ids);
            const byId = {};
            (staffRows || []).forEach((s) => { byId[s.id] = s; });

            res.json(rows.map((r) => {
                const s = byId[r.staff_id] || {};
                return {
                    id: r.id,
                    job_id: r.job_id,
                    staff_id: r.staff_id,
                    role: r.role,
                    created_at: r.created_at,
                    name: s.name || null,
                    phone: s.phone || null,
                    staff_role: s.role || null
                };
            }));
        } catch (error) {
            console.error('GET job staff:', error);
            res.status(error.status || 500).json({ error: error.message });
        }
    });

    router.put('/api/jobs/:id/staff', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const jobId = req.params.id;
            const assignments = Array.isArray(req.body.staff_assignments)
                ? req.body.staff_assignments
                : (Array.isArray(req.body) ? req.body : []);
            const data = await replaceJobStaff(userId, jobId, assignments);
            res.json(data);
        } catch (error) {
            console.error('PUT job staff:', error);
            res.status(error.status || 500).json({ error: error.message });
        }
    });

    router.get('/api/staff/:id/jobs', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const staffId = req.params.id;
            const { data: st, error: stErr } = await db
                .from('staff')
                .select('id, name')
                .eq('id', staffId)
                .eq('user_id', userId)
                .maybeSingle();
            if (stErr) throw stErr;
            if (!st) return res.status(404).json({ error: 'Staff not found' });

            const { data: links, error } = await db
                .from('job_staff')
                .select('role, job_id')
                .eq('staff_id', staffId);
            if (error) throw error;

            const jobIds = (links || []).map((r) => r.job_id).filter(Boolean);
            if (!jobIds.length) return res.json({ staff: st, jobs: [] });

            const roleByJob = {};
            (links || []).forEach((r) => { roleByJob[r.job_id] = r.role; });

            const { data: jobs, error: jErr } = await db
                .from('jobs')
                .select('id, client, phone, service, amount, date, status, mode, service_type, notes')
                .eq('user_id', userId)
                .in('id', jobIds)
                .order('date', { ascending: false });
            if (jErr) throw jErr;

            const out = (jobs || []).map((j) => Object.assign({}, j, { assignment_role: roleByJob[j.id] || 'crew' }));
            res.json({ staff: st, jobs: out });
        } catch (error) {
            console.error('GET staff jobs:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.get('/api/staff-assignment-counts', authMiddleware, async (req, res) => {
        try {
            const userId = req.user.id;
            const { data: staffList, error: sErr } = await db.from('staff').select('id').eq('user_id', userId);
            if (sErr) throw sErr;
            const ids = (staffList || []).map((s) => s.id);
            if (!ids.length) return res.json({});

            const counts = {};
            ids.forEach((id) => { counts[String(id)] = 0; });

            const { data: links, error } = await db.from('job_staff').select('staff_id').in('staff_id', ids);
            if (error) return res.json(counts);

            (links || []).forEach((row) => {
                if (row.staff_id) {
                    const k = String(row.staff_id);
                    counts[k] = (counts[k] || 0) + 1;
                }
            });
            res.json(counts);
        } catch (error) {
            console.error('staff counts:', error);
            res.json({});
        }
    });

    return router;
}

module.exports = {
    createJobsRouter,
    effectiveDiscountPct,
    findBelowListItems
};
