import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { randomUUID } from '../utils/crypto.js';

const router = Router();
const settingsSchema = z.object({
  organisationName: z.string().trim().min(2).max(160),
  contactEmail: z.string().trim().email().max(190).or(z.literal('')),
  contactPhone: z.string().trim().max(30),
  logoUrl: z.string().trim().max(500).refine(v => !v || /^https:\/\//i.test(v), 'Logo URL must use HTTPS.'),
  brandColour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  approvalRequired: z.boolean(),
  allowWalkIns: z.boolean(),
  visitingHoursStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  visitingHoursEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  maxVehiclesPerVisit: z.number().int().min(0).max(20),
  vehicleTypes: z.array(z.enum(['car','motorcycle','van','truck','bus','other'])).max(6),
  requireVehicleRegistration: z.boolean(),
  timezone: z.string().trim().min(1).max(80),
  notifications: z.object({
    email: z.boolean(), inApp: z.boolean(), whatsapp: z.boolean(),
    newApplication: z.boolean(), hostDecision: z.boolean(), visitorCheckIn: z.boolean(), visitorCheckOut: z.boolean()
  })
});

function defaults(tenant) {
  return {
    organisationName: tenant.name, contactEmail: '', contactPhone: '', logoUrl: '', brandColour: '#79008d',
    approvalRequired: true, allowWalkIns: true, visitingHoursStart: '06:00', visitingHoursEnd: '22:00',
    maxVehiclesPerVisit: Number(tenant.max_vehicles_per_visit ?? 1),
    vehicleTypes: ['car','motorcycle','van','truck','bus','other'], requireVehicleRegistration: true,
    timezone: tenant.timezone || 'Africa/Lagos',
    notifications: { email: true, inApp: true, whatsapp: false, newApplication: true, hostDecision: true, visitorCheckIn: true, visitorCheckOut: true }
  };
}

router.get('/', authenticate, requireTenant, allowRoles('tenant_admin'), async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT t.id,t.name,t.max_vehicles_per_visit,t.timezone, s.settings_json
       FROM tenants t LEFT JOIN tenant_settings s ON s.tenant_id=t.id WHERE t.id=? LIMIT 1`,
      [req.user.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Organisation not found.' });
    let stored = {};
    try { stored = rows[0].settings_json ? (typeof rows[0].settings_json === 'string' ? JSON.parse(rows[0].settings_json) : rows[0].settings_json) : {}; } catch { stored = {}; }
    res.json({ settings: { ...defaults(rows[0]), ...stored, notifications: { ...defaults(rows[0]).notifications, ...(stored.notifications || {}) } } });
  } catch (error) { next(error); }
});

router.put('/', authenticate, requireTenant, allowRoles('tenant_admin'), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const input = settingsSchema.parse(req.body);
    await connection.beginTransaction();
    const [tenantRows] = await connection.execute('SELECT id FROM tenants WHERE id=? FOR UPDATE', [req.user.tenantId]);
    if (!tenantRows[0]) { await connection.rollback(); return res.status(404).json({ error: 'Organisation not found.' }); }
    const { organisationName, maxVehiclesPerVisit, timezone, ...settings } = input;
    await connection.execute('UPDATE tenants SET name=?, max_vehicles_per_visit=?, timezone=? WHERE id=?', [organisationName, maxVehiclesPerVisit, timezone, req.user.tenantId]);
    await connection.execute(
      `INSERT INTO tenant_settings (tenant_id, settings_json, updated_by) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE settings_json=VALUES(settings_json), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP()`,
      [req.user.tenantId, JSON.stringify(settings), req.user.id]
    );
    await connection.execute(
      `INSERT INTO audit_logs (id,tenant_id,actor_user_id,entity_type,entity_id,action,metadata_json)
       VALUES (?,?,?,'organisation','00000000-0000-0000-0000-000000000000','organisation.settings.updated',JSON_OBJECT('maxVehiclesPerVisit',?,'timezone',?))`,
      [randomUUID(), req.user.tenantId, req.user.id, maxVehiclesPerVisit, timezone]
    );
    await connection.commit();
    res.json({ message: 'Organisation settings saved successfully.', settings: input });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});

export default router;
