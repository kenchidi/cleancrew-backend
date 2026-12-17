'use strict';

const { supabase } = require('../config/supabase');
const { cleanPhoneValue } = require('./dbHelpers');

const KNOWN_VEHICLE_TYPES = ['Sedan', 'SUV', 'Hatchback', 'Truck', 'Van', 'Bus', 'Bike', 'Other'];

function normalizePlate(plate) {
    return String(plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
}

function formatPlateDisplay(plate) {
    return String(plate || '').toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 24);
}

function parseVehicleFromNotes(notes) {
    const raw = String(notes || '');
    const m = raw.match(/(?:^|\n)Vehicle:\s*([^\n]+)/i);
    if (!m) return null;
    const parts = m[1].split('·').map((s) => s.trim()).filter(Boolean);
    let plate = '';
    let vehicle_type = '';
    let vehicle_make = '';
    let vehicle_colour = '';
    for (const part of parts) {
        if (/^Plate:\s*/i.test(part)) {
            plate = formatPlateDisplay(part.replace(/^Plate:\s*/i, ''));
        } else if (!vehicle_type && KNOWN_VEHICLE_TYPES.some((t) => t.toLowerCase() === part.toLowerCase())) {
            vehicle_type = KNOWN_VEHICLE_TYPES.find((t) => t.toLowerCase() === part.toLowerCase());
        } else if (/^At (shop|client)$/i.test(part)) {
            // service location marker, skip
        } else if (!vehicle_make) {
            vehicle_make = part;
        } else if (!vehicle_colour) {
            vehicle_colour = part;
        }
    }
    if (!plate && !vehicle_make) return null;
    return {
        plate,
        plate_norm: normalizePlate(plate),
        vehicle_type: vehicle_type || 'Sedan',
        vehicle_make: vehicle_make || null,
        vehicle_colour: vehicle_colour || null
    };
}

async function upsertVehicleFromJob(userId, input = {}, db = supabase) {
    const plate = formatPlateDisplay(input.vehicle_plate || input.plate);
    const plate_norm = normalizePlate(plate);
    if (!plate_norm) return null;

    const record = {
        user_id: userId,
        plate_norm,
        plate,
        vehicle_type: String(input.vehicle_type || '').trim().slice(0, 30) || 'Sedan',
        vehicle_make: String(input.vehicle_make || '').trim().slice(0, 80) || null,
        vehicle_colour: String(input.vehicle_colour || '').trim().slice(0, 40) || null,
        client_name: String(input.client || input.client_name || '').trim().slice(0, 100) || null,
        phone: cleanPhoneValue(input.phone),
        last_visited_at: new Date().toISOString()
    };

    try {
        const { data: existing, error: selErr } = await db
            .from('vehicles')
            .select('id, visit_count')
            .eq('user_id', userId)
            .eq('plate_norm', plate_norm)
            .maybeSingle();

        if (selErr) return null;

        if (existing && existing.id) {
            const { data: updated } = await db
                .from('vehicles')
                .update({
                    plate: record.plate,
                    vehicle_type: record.vehicle_type,
                    vehicle_make: record.vehicle_make || undefined,
                    vehicle_colour: record.vehicle_colour || undefined,
                    client_name: record.client_name || undefined,
                    phone: record.phone || undefined,
                    visit_count: Number(existing.visit_count || 1) + 1,
                    last_visited_at: record.last_visited_at
                })
                .eq('id', existing.id)
                .eq('user_id', userId)
                .select()
                .single();
            return updated || record;
        }

        const { data: inserted } = await db
            .from('vehicles')
            .insert({ ...record, visit_count: 1 })
            .select()
            .single();
        return inserted || record;
    } catch (e) {
        return null;
    }
}

async function searchVehicles(userId, query = '', db = supabase) {
    const q = String(query || '').trim();
    const qNorm = normalizePlate(q);
    const qLower = q.toLowerCase();
    const byPlate = new Map();

    // 1. Primary source: vehicles table (if migrated)
    try {
        const { data, error } = await db
            .from('vehicles')
            .select('*')
            .eq('user_id', userId)
            .order('last_visited_at', { ascending: false })
            .limit(100);
        if (!error && Array.isArray(data)) {
            for (const row of data) {
                const pn = normalizePlate(row.plate_norm || row.plate);
                if (!pn) continue;
                byPlate.set(pn, {
                    id: row.id,
                    plate: formatPlateDisplay(row.plate),
                    plate_norm: pn,
                    vehicle_type: row.vehicle_type || 'Sedan',
                    vehicle_make: row.vehicle_make || '',
                    vehicle_colour: row.vehicle_colour || '',
                    client_name: row.client_name || '',
                    phone: row.phone || '',
                    visit_count: Number(row.visit_count || 1),
                    last_visited_at: row.last_visited_at || row.created_at || null
                });
            }
        }
    } catch (_) {
        // vehicles table may not exist yet; fall back to jobs history
    }

    // 2. Fallback / enrichment from recent auto jobs so existing users see plates right away
    try {
        const { data: autoJobs, error: jobsErr } = await db
            .from('jobs')
            .select('client, phone, notes, date, created_at, mode, service_type')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(200);
        if (!jobsErr && Array.isArray(autoJobs)) {
            for (const j of autoJobs) {
                const m = String(j.mode || j.service_type || '').toLowerCase();
                if (m && m !== 'auto' && !String(j.notes || '').includes('Vehicle:')) continue;
                const parsed = parseVehicleFromNotes(j.notes);
                if (!parsed || !parsed.plate_norm) continue;
                if (!byPlate.has(parsed.plate_norm)) {
                    byPlate.set(parsed.plate_norm, {
                        plate: parsed.plate,
                        plate_norm: parsed.plate_norm,
                        vehicle_type: parsed.vehicle_type || 'Sedan',
                        vehicle_make: parsed.vehicle_make || '',
                        vehicle_colour: parsed.vehicle_colour || '',
                        client_name: j.client || '',
                        phone: j.phone || '',
                        visit_count: 1,
                        last_visited_at: j.created_at || j.date || null
                    });
                }
            }
        }
    } catch (_) {
        // ignore fallback errors
    }

    const list = Array.from(byPlate.values());
    if (!q) return list.slice(0, 20);

    return list.filter((v) => {
        if (qNorm && v.plate_norm.includes(qNorm)) return true;
        if (v.vehicle_make && v.vehicle_make.toLowerCase().includes(qLower)) return true;
        if (v.client_name && v.client_name.toLowerCase().includes(qLower)) return true;
        if (v.phone && v.phone.toLowerCase().includes(qLower)) return true;
        return false;
    }).slice(0, 20);
}

module.exports = {
    normalizePlate,
    formatPlateDisplay,
    parseVehicleFromNotes,
    upsertVehicleFromJob,
    searchVehicles
};
