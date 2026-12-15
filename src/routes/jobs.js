'use strict';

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
    sanitizeOrderItems
} = require('../services/pricing');
const {
    getCreditBalance,
    addCredits,
    consumeCredit,
    getFreeJobsRemaining,
    canCreateJob
} = require('../services/credits');
const { ensureClientFromJob } = require('../services/clients');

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

            const mode = req.body.mode || req.body.service_type || 'cleaning';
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
                items: sanitizeOrderItems(req.body.items || req.body.laundry_items),
                rooms: req.body.rooms != null && req.body.rooms !== '' ? Number(req.body.rooms) : null,
                property_size: req.body.property_size || null,
                number: req.body.number || null,
                staff_cost: req.body.staff_cost != null ? Number(req.body.staff_cost) : undefined,
                materials_cost: req.body.materials_cost != null ? Number(req.body.materials_cost) : undefined,
                other_cost: req.body.other_cost != null ? Number(req.body.other_cost) : undefined,
                location_id: req.body.location_id || null,
                location: (req.body.location || '').toString().trim() || null
            };

            const bizSettings = await getBusinessSettings(userId, db);
            if (mode === 'laundry') {
                const lines = Array.isArray(job.items) ? job.items : [];
                const itemsTotal = lines.reduce(
                    (sum, it) => sum + (Number(it && it.qty) || 0) * (Number(it && it.price) || 0),
                    0
                );
                const subtotal = Number(req.body.subtotal) > 0
                    ? Number(req.body.subtotal)
                    : (itemsTotal > 0 ? itemsTotal : (Number(req.body.amount) || 0));
                const turnaround = TURNAROUNDS.indexOf(req.body.turnaround) !== -1 ? req.body.turnaround : 'standard';
                const pricing = computePricing({
                    subtotal,
                    turnaround,
                    discount_type: req.body.discount_type,
                    discount_value: req.body.discount_value
                }, bizSettings);
                const receivedAt = new Date();
                job.amount = pricing.total;
                job.pricing = pricing;
                job.turnaround = turnaround;
                job.received_at = receivedAt.toISOString();
                job.due_at = computeDueAt(receivedAt, turnaround, bizSettings).due_at;
            }

            Object.keys(job).forEach((k) => {
                if (job[k] === null || job[k] === undefined) delete job[k];
            });
            job.user_id = userId;

            const attempt = await insertJobWithOrderNumber(job, userId, bizSettings, db);
            let data = attempt.data;
            let error = attempt.error;

            // Only fall back to minimal columns on schema-cache / missing-column errors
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
                'staff_cost', 'materials_cost', 'other_cost', 'location_id', 'location'
            ];
            const patch = {};
            allowed.forEach((key) => {
                if (req.body[key] !== undefined) patch[key] = req.body[key];
            });
            if (patch.phone !== undefined) patch.phone = cleanPhoneValue(patch.phone);
            if (patch.location_id === '' || patch.location_id === undefined) delete patch.location_id;
            if (req.body.location_id === '' || req.body.location_id === null) patch.location_id = null;
            if (typeof patch.location === 'string') patch.location = patch.location.trim() || null;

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
            if (touchesPricing) {
                const found = await db.from('jobs').select('*').eq('id', jobId).eq('user_id', userId).maybeSingle();
                const prev = found && found.data;
                if (prev && (patch.mode || prev.mode || prev.service_type) === 'laundry') {
                    const biz = await getBusinessSettings(userId, db);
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
                    patch.pricing = pricing;
                    patch.amount = pricing.total;
                    patch.turnaround = turnaround;
                    if (turnaround !== (prev.turnaround || 'standard') || !prev.due_at) {
                        const base = prev.received_at || prev.created_at || new Date().toISOString();
                        patch.due_at = computeDueAt(base, turnaround, biz).due_at;
                        if (prev.due_at && !prev.original_due_at) patch.original_due_at = prev.due_at;
                    }
                }
            }

            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }

            const { data, error } = await updateWithSchemaFallback('jobs', jobId, userId, patch, [], db);
            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Job not found' });

            if (Array.isArray(req.body.staff_assignments)) {
                try {
                    await replaceJobStaff(userId, jobId, req.body.staff_assignments);
                } catch (staffErr) {
                    console.error('Job updated but staff assign failed:', staffErr.message || staffErr);
                }
            }

            res.json(data);
        } catch (error) {
            console.error('Error updating job:', error);
            res.status(500).json({ error: error.message });
        }
    });

    router.delete('/api/jobs/:id', authMiddleware, async (req, res) => {
        try {
            const { error } = await db
                .from('jobs')
                .delete()
                .eq('id', req.params.id)
                .eq('user_id', req.user.id);
            if (error) throw error;
            res.json({ success: true });
        } catch (error) {
            console.error('Error deleting job:', error);
            res.status(500).json({ error: error.message });
        }
    });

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

module.exports = { createJobsRouter };
