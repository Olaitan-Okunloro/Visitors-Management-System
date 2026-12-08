import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { randomToken, sha256, makePin, pinLookupHash, randomUUID } from '../utils/crypto.js';
import { env } from '../config/env.js';
const router = Router();
router.get('/', authenticate, requireTenant, allowRoles('tenant_admin','resident','employee','receptionist','security'), async (req, res, next) => {
  try {
    const hostOnly = ['resident','employee'].includes(req.user.role);
    const [rows] = await pool.execute(
      `SELECT va.id, va.reference, va.visitor_name AS visitorName, va.visitor_phone AS visitorPhone,
              va.visitor_email AS visitorEmail, va.purpose, va.destination, va.expected_arrival AS expectedArrival,
              va.approval_status AS approvalStatus, va.decision_reason AS decisionReason,
              va.visit_status AS visitStatus, va.created_at AS createdAt,
              u.full_name AS hostName, vv.plate AS vehiclePlate, vv.make AS vehicleMake,
              vv.model AS vehicleModel, vv.colour AS vehicleColour,
              vp.photo_storage_key AS photoStorageKey
       FROM visitor_applications va JOIN users u ON u.id = va.host_user_id
       LEFT JOIN visitor_profiles vp ON vp.id = va.visitor_profile_id AND vp.tenant_id = va.tenant_id
       LEFT JOIN visitor_vehicles vv ON vv.application_id = va.id
       WHERE va.tenant_id = ? AND (? = 0 OR va.host_user_id = ?)
       ORDER BY va.created_at DESC LIMIT 200`,
      [req.user.tenantId, hostOnly ? 1 : 0, req.user.id]
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ applications: rows });
  } catch (error) { next(error); }
});
router.post('/:applicationId/decision', authenticate, requireTenant, allowRoles('tenant_admin','resident','employee'), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { decision, reason } = z.object({ decision: z.enum(['approved','rejected','more_info']), reason: z.string().max(500).optional() }).parse(req.body);
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT * FROM visitor_applications WHERE id = ? AND tenant_id = ? LIMIT 1 FOR UPDATE', [req.params.applicationId, req.user.tenantId]);
    const application = rows[0];
    if (!application) { await connection.rollback(); return res.status(404).json({ error: 'Application not found.' }); }
    if (req.user.role !== 'tenant_admin' && application.host_user_id !== req.user.id) { await connection.rollback(); return res.status(403).json({ error: 'Only the intended host can decide this application.' }); }
    if (application.approval_status !== 'pending' && application.approval_status !== 'more_info') { await connection.rollback(); return res.status(409).json({ error: 'This application already has a final decision.' }); }
    let issuedPass = null;
    await connection.execute('UPDATE visitor_applications SET approval_status = ?, decision_reason = ?, decided_by = ?, decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?', [decision, reason || null, req.user.id, application.id]);
    if (decision === 'approved') {
      const qrToken = randomToken(32);
      const pin = makePin();
      const pinHash = await bcrypt.hash(pin, 12);
      const qrHash = sha256(qrToken);
      const passBaseTime = Math.max(Date.now(), new Date(application.expected_arrival).getTime());
      const expiresAt = new Date(passBaseTime + env.ACCESS_PASS_TTL_HOURS * 3600_000);
      await connection.execute('UPDATE access_passes SET revoked_at = UTC_TIMESTAMP() WHERE application_id = ? AND revoked_at IS NULL', [application.id]);
      await connection.execute(
        `INSERT INTO access_passes (id, tenant_id, application_id, qr_token_hash, pin_hash, pin_lookup_hash, expires_at, issued_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
        [randomUUID(), req.user.tenantId, application.id, qrHash, pinHash, pinLookupHash(pin), expiresAt]
      );
      issuedPass = { qrPayload: `VMS1:${qrToken}`, accessPin: pin, expiresAt };
    }
    await connection.execute(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, entity_type, entity_id, action, metadata_json, created_at) VALUES (?, ?, ?, 'visitor_application', ?, ?, JSON_OBJECT('reason', ?), UTC_TIMESTAMP())`,
      [randomUUID(), req.user.tenantId, req.user.id, application.id, `host.${decision}`, reason || null]
    );
    await connection.commit();
    res.json({ message: `Application ${decision}.`, application: { id: application.id, reference: application.reference, approvalStatus: decision }, accessPass: issuedPass, note: issuedPass ? 'The QR payload and PIN are returned once. Deliver them securely to the visitor; do not log or store the raw credentials in the client.' : undefined });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});
export default router;
