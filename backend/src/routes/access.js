import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { sha256, pinLookupHash, randomUUID } from '../utils/crypto.js';
const router = Router();
const safeSelect = `SELECT va.id, va.reference, va.visitor_name AS visitorName, va.visitor_phone AS visitorPhone,
  va.purpose, va.destination, va.expected_arrival AS expectedArrival, va.approval_status AS approvalStatus,
  va.visit_status AS visitStatus, u.full_name AS hostName, vv.plate AS vehiclePlate,
  vv.make AS vehicleMake, vv.model AS vehicleModel, vv.colour AS vehicleColour,
  vp.photo_storage_key AS photoStorageKey
  FROM visitor_applications va JOIN users u ON u.id = va.host_user_id
  LEFT JOIN visitor_profiles vp ON vp.id = va.visitor_profile_id AND vp.tenant_id = va.tenant_id
  LEFT JOIN visitor_vehicles vv ON vv.application_id = va.id`;

router.get('/history', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT ve.id, ve.event_type AS eventType, ve.verification_method AS verificationMethod,
              ve.event_at AS eventAt, va.reference, va.visitor_name AS visitorName,
              va.visitor_phone AS visitorPhone, va.destination, u.full_name AS actorName,
              ap.name AS accessPointName
       FROM visit_events ve
       JOIN visitor_applications va ON va.id = ve.application_id AND va.tenant_id = ve.tenant_id
       JOIN users u ON u.id = ve.actor_user_id
       LEFT JOIN access_points ap ON ap.id = ve.access_point_id AND ap.tenant_id = ve.tenant_id
       WHERE ve.tenant_id = ?
       ORDER BY ve.event_at DESC LIMIT 300`,
      [req.user.tenantId]
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ events: rows });
  } catch (error) { next(error); }
});
router.post('/lookup-pin', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => {
  try {
    const { pin } = z.object({ pin: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const [rows] = await pool.execute(
      `SELECT ap.pin_hash, ap.expires_at, ap.revoked_at, va.id AS application_id
       FROM access_passes ap JOIN visitor_applications va ON va.id = ap.application_id
       WHERE ap.tenant_id = ? AND ap.pin_lookup_hash = ? AND va.approval_status = 'approved'
         AND ap.revoked_at IS NULL AND ap.expires_at > UTC_TIMESTAMP() LIMIT 1`,
      [req.user.tenantId, pinLookupHash(pin)]
    );
    const match = rows[0];
    if (!match || !(await bcrypt.compare(pin, match.pin_hash))) return res.status(404).json({ error: 'No active approved visit matches this PIN.' });
    const [applicationRows] = await pool.execute(`${safeSelect} WHERE va.id = ? AND va.tenant_id = ? LIMIT 1`, [match.application_id, req.user.tenantId]);
    res.json({ application: applicationRows[0] });
  } catch (error) { next(error); }
});
router.post('/lookup-qr', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => {
  try {
    const { qrPayload } = z.object({ qrPayload: z.string().min(10).max(500) }).parse(req.body);
    const token = qrPayload.startsWith('VMS1:') ? qrPayload.slice(5) : qrPayload;
    const [rows] = await pool.execute(
      `SELECT va.id AS application_id FROM access_passes ap JOIN visitor_applications va ON va.id = ap.application_id
       WHERE ap.tenant_id = ? AND ap.qr_token_hash = ? AND ap.revoked_at IS NULL AND ap.expires_at > UTC_TIMESTAMP()
       AND va.approval_status = 'approved' LIMIT 1`, [req.user.tenantId, sha256(token)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'QR pass is invalid, expired, revoked or not approved.' });
    const [applicationRows] = await pool.execute(`${safeSelect} WHERE va.id = ? AND va.tenant_id = ? LIMIT 1`, [rows[0].application_id, req.user.tenantId]);
    res.json({ application: applicationRows[0] });
  } catch (error) { next(error); }
});
router.post('/:applicationId/check-in', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => recordMovement(req, res, next, 'check_in'));
router.post('/:applicationId/check-out', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => recordMovement(req, res, next, 'check_out'));
async function recordMovement(req, res, next, eventType) {
  const connection = await pool.getConnection();
  try {
    const { accessPointId, verificationMethod = 'manual' } = z.object({ accessPointId: z.string().uuid().optional(), verificationMethod: z.enum(['qr','pin','manual']).default('manual') }).parse(req.body);
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT * FROM visitor_applications WHERE id = ? AND tenant_id = ? LIMIT 1 FOR UPDATE', [req.params.applicationId, req.user.tenantId]);
    const app = rows[0];
    if (!app) { await connection.rollback(); return res.status(404).json({ error: 'Application not found.' }); }
    if (accessPointId) {
      const [points] = await connection.execute('SELECT id FROM access_points WHERE id = ? AND tenant_id = ? AND status = \'active\' LIMIT 1', [accessPointId, req.user.tenantId]);
      if (!points[0]) { await connection.rollback(); return res.status(400).json({ error: 'Access point does not belong to this organisation or is inactive.' }); }
    }
    if (app.approval_status !== 'approved') { await connection.rollback(); return res.status(403).json({ error: 'Only host-approved visitors can be checked in.' }); }
    if (eventType === 'check_in' && app.visit_status !== 'not_arrived') { await connection.rollback(); return res.status(409).json({ error: 'This visit has already been used. A new invitation is required for another visit.' }); }
    if (eventType === 'check_out' && app.visit_status !== 'checked_in') { await connection.rollback(); return res.status(409).json({ error: 'This visitor is not currently checked in.' }); }
    const nextStatus = eventType === 'check_in' ? 'checked_in' : 'checked_out';
    await connection.execute('UPDATE visitor_applications SET visit_status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [nextStatus, app.id]);
    if (eventType === 'check_out') await connection.execute('UPDATE access_passes SET revoked_at = UTC_TIMESTAMP() WHERE application_id = ? AND revoked_at IS NULL', [app.id]);
    await connection.execute(
      `INSERT INTO visit_events (id, tenant_id, application_id, actor_user_id, access_point_id, event_type, verification_method, event_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [randomUUID(), req.user.tenantId, app.id, req.user.id, accessPointId || null, eventType, verificationMethod]
    );
    await connection.execute(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, entity_type, entity_id, action, metadata_json, created_at)
       VALUES (?, ?, ?, 'visitor_application', ?, ?, JSON_OBJECT('method', ?), UTC_TIMESTAMP())`,
      [randomUUID(), req.user.tenantId, req.user.id, app.id, `visit.${eventType}`, verificationMethod]
    );
    await connection.commit();
    res.json({ message: eventType === 'check_in' ? 'Visitor checked in.' : 'Visitor checked out.', application: { id: app.id, reference: app.reference, visitStatus: nextStatus }, recordedAt: new Date().toISOString() });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
}
export default router;
