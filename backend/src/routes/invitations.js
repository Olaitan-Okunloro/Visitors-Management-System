import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { randomToken, sha256, makeReference, randomUUID } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { sendVisitorInvitationEmail } from '../services/emailService.js';
const router = Router();
const createSchema = z.object({
  visitorName: z.string().trim().min(2).max(150),
  visitorPhone: z.string().trim().min(7).max(30),
  visitorEmail: z.string().email().optional().or(z.literal('')),
  purpose: z.string().trim().min(2).max(500),
  expectedArrival: z.string().datetime(),
  destination: z.string().trim().max(200).optional(),
  vehicle: z.object({ plate: z.string().trim().max(30), make: z.string().trim().max(80).optional(), model: z.string().trim().max(80).optional(), colour: z.string().trim().max(50).optional() }).optional()
});

router.get('/validate/:token', async (req, res, next) => {
  try {
    const token = String(req.params.token || '');
    if (token.length < 20) return res.status(404).json({ error: 'Invitation is invalid or expired.' });
    const [rows] = await pool.execute(
      `SELECT i.reference, i.visitor_name AS visitorName, i.visitor_phone AS visitorPhone,
              i.visitor_email AS visitorEmail, i.purpose, i.expected_arrival AS expectedArrival,
              i.destination, i.vehicle_plate AS vehiclePlate, i.vehicle_make AS vehicleMake,
              i.vehicle_model AS vehicleModel, i.vehicle_colour AS vehicleColour,
              u.full_name AS hostName, t.name AS organisationName
       FROM invitations i
       JOIN users u ON u.id = i.host_user_id
       JOIN tenants t ON t.id = i.tenant_id
       WHERE i.token_hash = ? AND i.status = 'sent' AND i.expires_at > UTC_TIMESTAMP()
       LIMIT 1`,
      [sha256(token)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Invitation is invalid, expired or already used.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ invitation: rows[0] });
  } catch (error) { next(error); }
});

router.post('/', authenticate, requireTenant, allowRoles('tenant_admin','resident','employee'), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const input = createSchema.parse(req.body);
    const invitationId = randomUUID();
    const token = randomToken(32);
    const reference = makeReference();
    const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 3600_000);
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO invitations (id, tenant_id, host_user_id, reference, visitor_name, visitor_phone, visitor_email, purpose, expected_arrival, destination, vehicle_plate, vehicle_make, vehicle_model, vehicle_colour, token_hash, expires_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', UTC_TIMESTAMP())`,
      [invitationId, req.user.tenantId, req.user.id, reference, input.visitorName, input.visitorPhone, input.visitorEmail || null, input.purpose, new Date(input.expectedArrival), input.destination || null, input.vehicle?.plate || null, input.vehicle?.make || null, input.vehicle?.model || null, input.vehicle?.colour || null, sha256(token), expiresAt]
    );
    await connection.commit();
    const url = new URL(env.INVITATION_BASE_URL);
    url.searchParams.set('invite', token);

    let emailDelivery = { status: 'not_provided', message: 'No visitor email address was supplied.' };
    if (input.visitorEmail) {
      const [tenantRows] = await pool.execute(
        'SELECT name FROM tenants WHERE id = ? LIMIT 1',
        [req.user.tenantId]
      );
      emailDelivery = await sendVisitorInvitationEmail({
        to: input.visitorEmail,
        visitorName: input.visitorName,
        hostName: req.user.fullName,
        organisationName: tenantRows[0]?.name || 'your organisation',
        registrationUrl: url.toString(),
        expiresAt
      });
    }

    res.status(201).json({
      message: 'Invitation created. The visitor must complete registration and receive host approval before travelling.',
      invitation: { id: invitationId, reference, status: 'sent', expiresAt },
      registrationUrl: url.toString(),
      emailDelivery
    });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});
export default router;
