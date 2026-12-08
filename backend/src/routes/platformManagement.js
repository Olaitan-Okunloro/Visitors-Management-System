import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
import { randomUUID, randomToken, sha256 } from '../utils/crypto.js';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { sendNewUserActivationEmail } from '../services/emailService.js';

const router = Router();
function requirePlatformAdmin(req, res, next) {
  if (!req.user?.isPlatformAdmin || req.user?.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can manage platform organisations and administrators.' });
  }
  next();
}
router.use(authenticate, requirePlatformAdmin);

router.get('/organisations', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT t.id,t.name,t.slug,t.type,t.status,t.subscription_status AS subscriptionStatus,t.trial_started_at AS trialStartedAt,t.trial_ends_at AS trialEndsAt,t.trial_duration_days AS trialDurationDays,t.created_at AS createdAt,
      COUNT(DISTINCT CASE WHEN tm.role='tenant_admin' THEN tm.user_id END) AS adminCount,
      COUNT(DISTINCT CASE WHEN tm.role='tenant_admin' AND tm.status='active' AND u.status='active' THEN tm.user_id END) AS activeAdminCount
      FROM tenants t LEFT JOIN tenant_memberships tm ON tm.tenant_id=t.id
      LEFT JOIN users u ON u.id=tm.user_id GROUP BY t.id ORDER BY t.created_at DESC,t.name ASC`);
    res.json({ organisations: rows });
  } catch (error) { next(error); }
});

router.get('/organisations/:tenantId', async (req, res, next) => {
  try {
    const [tenants] = await pool.execute(`SELECT id,name,slug,type,status,subscription_status AS subscriptionStatus,trial_started_at AS trialStartedAt,trial_ends_at AS trialEndsAt,trial_duration_days AS trialDurationDays,created_at AS createdAt,updated_at AS updatedAt
      FROM tenants WHERE id=? LIMIT 1`, [req.params.tenantId]);
    if (!tenants[0]) return res.status(404).json({ error: 'Organisation not found.' });
    const [admins] = await pool.execute(`SELECT tm.id AS membershipId,tm.user_id AS userId,tm.role,tm.status AS membershipStatus,
      tm.created_at AS joinedAt,u.full_name AS fullName,u.email,u.phone,u.status AS accountStatus,u.last_login_at AS lastLoginAt
      FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id
      WHERE tm.tenant_id=? AND tm.role='tenant_admin' ORDER BY tm.created_at ASC`, [req.params.tenantId]);
    res.json({ organisation: tenants[0], administrators: admins });
  } catch (error) { next(error); }
});

router.patch('/organisations/:tenantId/status', async (req, res, next) => {
  const allowed = ['active','trial','suspended'];
  const status = String(req.body?.status || '');
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Status must be active, trial or suspended. Offboarded organisations cannot be reactivated here.' });
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows] = await c.execute('SELECT id,name,status FROM tenants WHERE id=? FOR UPDATE', [req.params.tenantId]);
    if (!rows[0]) { await c.rollback(); return res.status(404).json({ error: 'Organisation not found.' }); }
    if (rows[0].status === 'offboarded') { await c.rollback(); return res.status(409).json({ error: 'This organisation is offboarded and cannot be reactivated from this screen.' }); }
    if (rows[0].status === status) { await c.rollback(); return res.json({ message: `Organisation is already ${status}.`, status }); }
    await c.execute('UPDATE tenants SET status=? WHERE id=?', [status, req.params.tenantId]);
    await c.execute(`INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
      VALUES (?,?, 'tenant',?,?,JSON_OBJECT('previousStatus',?,'newStatus',?),?,?)`,
      [randomUUID(), req.user.id, req.params.tenantId, `tenant.${status}`, rows[0].status, status, req.ip, req.get('user-agent') || null]);
    await c.commit();
    res.json({ message: `Organisation ${status === 'suspended' ? 'suspended' : 'access restored'}.`, status });
  } catch (error) { await c.rollback(); next(error); } finally { c.release(); }
});


router.patch('/organisations/:tenantId/trial', async (req, res, next) => {
  const durationDays = Number(req.body?.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
    return res.status(400).json({ error: 'Trial duration must be a whole number between 1 and 365 days.' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id,name,status FROM tenants WHERE id=? FOR UPDATE', [req.params.tenantId]);
    const tenant = rows[0];
    if (!tenant) { await connection.rollback(); return res.status(404).json({ error: 'Organisation not found.' }); }
    if (tenant.status === 'suspended' || tenant.status === 'offboarded') {
      await connection.rollback();
      return res.status(409).json({ error: 'Configure a trial only after workspace access has been restored.' });
    }
    await connection.execute(
      `UPDATE tenants SET subscription_status='trial', trial_started_at=UTC_TIMESTAMP(),
       trial_duration_days=?, trial_ends_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY), subscription_updated_at=UTC_TIMESTAMP()
       WHERE id=?`, [durationDays, durationDays, tenant.id]
    );
    await connection.execute(
      `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
       VALUES (?,?, 'tenant',?,'tenant.trial_configured',JSON_OBJECT('durationDays',?),?,?)`,
      [randomUUID(), req.user.id, tenant.id, durationDays, req.ip, req.get('user-agent') || null]
    );
    await connection.commit();
    res.json({ message: `A ${durationDays}-day trial has been configured.`, durationDays });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});

router.patch('/administrators/:membershipId/status', async (req, res, next) => {
  const requested = String(req.body?.status || '');
  if (!['active','suspended'].includes(requested)) return res.status(400).json({ error: 'Administrator status must be active or suspended.' });
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows] = await c.execute(`SELECT tm.id,tm.tenant_id,tm.user_id,tm.status AS membershipStatus,u.status AS accountStatus
      FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id
      WHERE tm.id=? AND tm.role='tenant_admin' FOR UPDATE`, [req.params.membershipId]);
    const admin = rows[0];
    if (!admin) { await c.rollback(); return res.status(404).json({ error: 'Organisation administrator not found.' }); }
    if (requested === 'active' && admin.accountStatus !== 'active') {
      await c.rollback(); return res.status(409).json({ error: 'This administrator account is not activated. Ask the administrator to complete account activation first.' });
    }
    if (admin.membershipStatus === requested) { await c.rollback(); return res.json({ message: `Administrator access is already ${requested}.`, status: requested }); }
    if (requested === 'suspended') {
      const [counts] = await c.execute(`SELECT COUNT(*) AS activeCount FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id
        WHERE tm.tenant_id=? AND tm.role='tenant_admin' AND tm.status='active' AND u.status='active' AND tm.id<>?`, [admin.tenant_id, admin.id]);
      if (Number(counts[0].activeCount) < 1) { await c.rollback(); return res.status(409).json({ error: 'You cannot suspend the last active Organisation Admin. Activate another administrator first.' }); }
    }
    await c.execute('UPDATE tenant_memberships SET status=? WHERE id=?', [requested, admin.id]);
    await c.execute(`INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
      VALUES (?,?, 'tenant_admin',?,?,JSON_OBJECT('tenantId',?,'previousStatus',?,'newStatus',?),?,?)`,
      [randomUUID(), req.user.id, admin.user_id, `tenant_admin.${requested}`, admin.tenant_id, admin.membershipStatus, requested, req.ip, req.get('user-agent') || null]);
    await c.commit();
    res.json({ message: `Organisation administrator access ${requested}.`, status: requested });
  } catch (error) { await c.rollback(); next(error); } finally { c.release(); }
});


const createAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(190),
  phone: z.string().trim().max(30).optional().or(z.literal(''))
});

router.post('/organisations/:tenantId/administrators', async (req, res, next) => {
  const connection = await pool.getConnection();
  let committed = false;
  try {
    const input = createAdminSchema.parse(req.body);
    const email = input.email.toLowerCase();
    await connection.beginTransaction();
    const [tenantRows] = await connection.execute(
      'SELECT id,name,status FROM tenants WHERE id=? FOR UPDATE', [req.params.tenantId]
    );
    const tenant = tenantRows[0];
    if (!tenant) { await connection.rollback(); return res.status(404).json({ error: 'Organisation not found.' }); }
    if (['suspended','offboarded'].includes(tenant.status)) {
      await connection.rollback();
      return res.status(409).json({ error: 'Administrators cannot be added while this organisation is suspended or offboarded.' });
    }
    const [existing] = await connection.execute('SELECT id FROM users WHERE email=? LIMIT 1', [email]);
    if (existing.length) {
      await connection.rollback();
      return res.status(409).json({ error: 'This email address is already associated with a VisitorsMS account.' });
    }
    const userId = randomUUID();
    const membershipId = randomUUID();
    const activationId = randomUUID();
    const activationToken = randomToken(32);
    const passwordHash = await bcrypt.hash(randomToken(48), 12);
    await connection.execute(
      `INSERT INTO users (id,full_name,email,phone,password_hash,status,is_platform_admin,created_at)
       VALUES (?,?,?,?,?,'inactive',FALSE,UTC_TIMESTAMP())`,
      [userId, input.fullName, email, input.phone || null, passwordHash]
    );
    await connection.execute(
      `INSERT INTO tenant_memberships (id,tenant_id,user_id,role,status,created_at)
       VALUES (?,?,?,'tenant_admin','invited',UTC_TIMESTAMP())`,
      [membershipId, tenant.id, userId]
    );
    await connection.execute(
      `INSERT INTO account_activation_tokens (id,user_id,tenant_id,token_hash,expires_at)
       VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR))`,
      [activationId, userId, tenant.id, sha256(activationToken)]
    );
    await connection.execute(
      `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
       VALUES (?,?, 'tenant_admin',?,'tenant_admin.invited',JSON_OBJECT('tenantId',?,'email',?),?,?)`,
      [randomUUID(), req.user.id, userId, tenant.id, email, req.ip, req.get('user-agent') || null]
    );
    await connection.commit();
    committed = true;
    const activationUrl = new URL('/activate', env.FRONTEND_URL);
    activationUrl.searchParams.set('token', activationToken);
    const emailDelivery = await sendNewUserActivationEmail({
      to: email, fullName: input.fullName, role: 'tenant_admin',
      organisationName: tenant.name, activationUrl: activationUrl.toString(),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000)
    });
    return res.status(201).json({
      message: 'Organisation Admin account created. The administrator must activate the account before signing in.',
      administrator: { membershipId, userId, fullName: input.fullName, email, phone: input.phone || null, role: 'tenant_admin', membershipStatus: 'invited', accountStatus: 'inactive' },
      activationUrl: activationUrl.toString(), expiresInHours: 48, emailDelivery
    });
  } catch (error) {
    if (!committed) await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.post('/administrators/:membershipId/resend-activation', async (req, res, next) => {
  const connection = await pool.getConnection();
  let committed = false;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT tm.id AS membershipId,tm.tenant_id AS tenantId,tm.user_id AS userId,tm.status AS membershipStatus,
              u.full_name AS fullName,u.email,t.name AS organisationName,t.status AS tenantStatus,u.status AS accountStatus
       FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id JOIN tenants t ON t.id=tm.tenant_id
       WHERE tm.id=? AND tm.role='tenant_admin' FOR UPDATE`, [req.params.membershipId]
    );
    const admin = rows[0];
    if (!admin) { await connection.rollback(); return res.status(404).json({ error: 'Organisation administrator not found.' }); }
    if (admin.membershipStatus === 'suspended' || admin.tenantStatus === 'suspended' || admin.tenantStatus === 'offboarded') {
      await connection.rollback();
      return res.status(409).json({ error: 'Activation invitations cannot be resent while administrator or organisation access is suspended.' });
    }
    if (admin.accountStatus === 'active' && admin.membershipStatus === 'active') {
      await connection.rollback();
      return res.status(409).json({ error: 'This administrator is already active.' });
    }
    await connection.execute(
      'UPDATE account_activation_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND tenant_id=? AND used_at IS NULL',
      [admin.userId, admin.tenantId]
    );
    const token = randomToken(32);
    await connection.execute(
      `INSERT INTO account_activation_tokens (id,user_id,tenant_id,token_hash,expires_at)
       VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR))`,
      [randomUUID(), admin.userId, admin.tenantId, sha256(token)]
    );
    await connection.execute(
      `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
       VALUES (?,?, 'tenant_admin',?,'tenant_admin.activation_resent',JSON_OBJECT('tenantId',?,'email',?),?,?)`,
      [randomUUID(), req.user.id, admin.userId, admin.tenantId, admin.email, req.ip, req.get('user-agent') || null]
    );
    await connection.commit();
    committed = true;
    const activationUrl = new URL('/activate', env.FRONTEND_URL);
    activationUrl.searchParams.set('token', token);
    const emailDelivery = await sendNewUserActivationEmail({
      to: admin.email, fullName: admin.fullName, role: 'tenant_admin',
      organisationName: admin.organisationName, activationUrl: activationUrl.toString(),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000)
    });
    return res.json({ message: 'A fresh activation invitation has been generated.', activationUrl: activationUrl.toString(), expiresInHours: 48, emailDelivery });
  } catch (error) {
    if (!committed) await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

export default router;
