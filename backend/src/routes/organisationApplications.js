import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import { randomToken, sha256, randomUUID } from '../utils/crypto.js';
import { sendNewUserActivationEmail } from '../services/emailService.js';

const router = Router();
const publicSchema = z.object({
  organisationName: z.string().trim().min(2).max(160),
  organisationType: z.enum(['estate', 'company']),
  contactName: z.string().trim().min(2).max(160),
  contactEmail: z.string().trim().email().max(190),
  contactPhone: z.string().trim().min(7).max(30),
  proposedSlug: z.string().trim().min(3).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens only.')
});
const decisionSchema = z.object({ decision: z.enum(['approved','rejected']), reason: z.string().trim().max(500).optional() }).refine(v => v.decision !== 'rejected' || Boolean(v.reason), { message: 'A reason is required when rejecting an application.' });

// Public endpoint: organisation application only. It does not create a tenant or account.
router.post('/', async (req, res, next) => {
  try {
    const input = publicSchema.parse(req.body);
    const [slugRows] = await pool.execute('SELECT id FROM tenants WHERE slug=? LIMIT 1', [input.proposedSlug]);
    if (slugRows.length) return res.status(409).json({ error: 'That organisation URL is already in use. Please choose another.' });
    const [pendingRows] = await pool.execute("SELECT id FROM organisation_applications WHERE proposed_slug=? AND status='pending' LIMIT 1", [input.proposedSlug]);
    if (pendingRows.length) return res.status(409).json({ error: 'An application is already awaiting review for that organisation URL.' });
    const [emailRows] = await pool.execute("SELECT id FROM users WHERE email=? LIMIT 1", [input.contactEmail.toLowerCase()]);
    if (emailRows.length) return res.status(409).json({ error: 'This email address is already associated with a VisitorsMS account. Contact platform support.' });
    const id = randomUUID();
    await pool.execute(`INSERT INTO organisation_applications
      (id,organisation_name,organisation_type,contact_name,contact_email,contact_phone,proposed_slug,status)
      VALUES (?,?,?,?,?,?,?,'pending')`, [id,input.organisationName,input.organisationType,input.contactName,input.contactEmail.toLowerCase(),input.contactPhone,input.proposedSlug]);
    res.status(201).json({ message: 'Your organisation application has been submitted for review. You will receive an email after a decision is made.', applicationReference: id });
  } catch (error) { next(error); }
});

// Super Admin only: list provisioned organisations/estates across the platform.
router.get('/registered', authenticate, requirePlatformAdmin, async (req,res,next) => {
  try {
    const [rows] = await pool.execute(`SELECT
      t.id, t.name, t.slug, t.type, t.status, t.created_at AS createdAt,
      u.full_name AS adminName, u.email AS adminEmail, u.phone AS adminPhone,
      u.status AS adminAccountStatus
      FROM tenants t
      LEFT JOIN tenant_memberships tm
        ON tm.tenant_id=t.id AND tm.role='tenant_admin'
      LEFT JOIN users u ON u.id=tm.user_id
      ORDER BY t.created_at DESC, t.name ASC`);
    res.json({ organisations: rows });
  } catch (error) { next(error); }
});

// Super Admin only: list applications across all tenants.
router.get('/', authenticate, requirePlatformAdmin, async (req,res,next) => {
  try {
    const status = ['pending','approved','rejected'].includes(req.query.status) ? req.query.status : null;
    const [rows] = await pool.execute(`SELECT id,organisation_name AS organisationName,organisation_type AS organisationType,
      contact_name AS contactName,contact_email AS contactEmail,contact_phone AS contactPhone,
      proposed_slug AS proposedSlug,status,decision_reason AS decisionReason,tenant_id AS tenantId,
      submitted_at AS submittedAt,decided_at AS decidedAt
      FROM organisation_applications ${status ? 'WHERE status=?' : ''}
      ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, submitted_at DESC LIMIT 300`, status ? [status] : []);
    res.json({ applications: rows });
  } catch (error) { next(error); }
});

router.post('/:id/decision', authenticate, requirePlatformAdmin, async (req,res,next) => {
  const c = await pool.getConnection();
  let committed = false;
  try {
    const input = decisionSchema.parse(req.body);
    await c.beginTransaction();
    const [rows] = await c.execute('SELECT * FROM organisation_applications WHERE id=? FOR UPDATE', [req.params.id]);
    const application = rows[0];
    if (!application) { await c.rollback(); return res.status(404).json({ error: 'Organisation application not found.' }); }
    if (application.status !== 'pending') { await c.rollback(); return res.status(409).json({ error: 'This application has already been reviewed.' }); }

    if (input.decision === 'rejected') {
      await c.execute(`UPDATE organisation_applications SET status='rejected',decision_reason=?,decided_at=UTC_TIMESTAMP(),reviewed_by=? WHERE id=?`, [input.reason,req.user.id,application.id]);
      await c.execute(`INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
        VALUES (?,?, 'organisation_application',?,'organisation_application.rejected',JSON_OBJECT('reason',?),?,?)`,
        [randomUUID(),req.user.id,application.id,input.reason || null,req.ip,req.get('user-agent') || null]);
      await c.commit(); committed = true;
      return res.json({ message: 'Organisation application rejected.', status: 'rejected' });
    }

    const [existingTenant] = await c.execute('SELECT id FROM tenants WHERE slug=? LIMIT 1', [application.proposed_slug]);
    if (existingTenant.length) { await c.rollback(); return res.status(409).json({ error: 'The requested organisation URL has since been taken. Reject this application or resolve the URL before approval.' }); }
    const [existingUser] = await c.execute('SELECT id FROM users WHERE email=? LIMIT 1', [application.contact_email]);
    if (existingUser.length) { await c.rollback(); return res.status(409).json({ error: 'The contact email is now associated with an existing account. Resolve the account before approval.' }); }

    const tenantId = randomUUID(), userId = randomUUID(), membershipId = randomUUID(), activationId = randomUUID();
    const activationToken = randomToken(32);
    const temporaryPasswordHash = await bcrypt.hash(randomToken(48), 12);
    await c.execute(`INSERT INTO tenants (id,name,slug,type,status,subscription_status,trial_started_at,trial_duration_days,trial_ends_at,subscription_updated_at,created_at)
      VALUES (?,?,?,?,'trial','trial',UTC_TIMESTAMP(),30,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [tenantId,application.organisation_name,application.proposed_slug,application.organisation_type]);
    const trialSubscriptionId = randomUUID();
    await c.execute(`INSERT INTO subscriptions (id,tenant_id,plan_id,billing_interval,status,trial_starts_at,trial_ends_at,amount,currency,created_at)
      VALUES (?,?,NULL,'trial','trial',UTC_TIMESTAMP(),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),0,'NGN',UTC_TIMESTAMP())`, [trialSubscriptionId,tenantId]);
    await c.execute(`INSERT INTO subscription_history (id,tenant_id,subscription_id,actor_user_id,action,new_value,notes,created_at)
      VALUES (?,?,?,?,'trial.started',JSON_OBJECT('durationDays',30), 'Initial 30-day organisation trial',UTC_TIMESTAMP())`,
      [randomUUID(),tenantId,trialSubscriptionId,req.user.id]);
    await c.execute(`INSERT INTO users (id,full_name,email,phone,password_hash,status,is_platform_admin,created_at)
      VALUES (?,?,?,?,?,'inactive',FALSE,UTC_TIMESTAMP())`,
      [userId,application.contact_name,application.contact_email,application.contact_phone,temporaryPasswordHash]);
    await c.execute(`INSERT INTO tenant_memberships (id,tenant_id,user_id,role,status,created_at)
      VALUES (?,?,?,'tenant_admin','invited',UTC_TIMESTAMP())`, [membershipId,tenantId,userId]);
    await c.execute(`INSERT INTO account_activation_tokens (id,user_id,tenant_id,token_hash,expires_at)
      VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR))`, [activationId,userId,tenantId,sha256(activationToken)]);
    await c.execute(`UPDATE organisation_applications SET status='approved',tenant_id=?,decided_at=UTC_TIMESTAMP(),reviewed_by=? WHERE id=?`, [tenantId,req.user.id,application.id]);
    await c.execute(`INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
      VALUES (?,?, 'organisation_application',?,'organisation_application.approved',JSON_OBJECT('tenantId',?,'adminUserId',?),?,?)`,
      [randomUUID(),req.user.id,application.id,tenantId,userId,req.ip,req.get('user-agent') || null]);
    await c.commit(); committed = true;

    const activationUrl = new URL('/activate', env.FRONTEND_URL);
    activationUrl.searchParams.set('token', activationToken);
    const emailDelivery = await sendNewUserActivationEmail({
      to: application.contact_email, fullName: application.contact_name, role: 'tenant_admin',
      organisationName: application.organisation_name, activationUrl: activationUrl.toString(),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000)
    });
    return res.json({
      message: 'Organisation approved and provisioned. The Organisation Admin account has been created.',
      status: 'approved', tenant: { id: tenantId, name: application.organisation_name, slug: application.proposed_slug, type: application.organisation_type },
      admin: { fullName: application.contact_name, email: application.contact_email },
      activationUrl: activationUrl.toString(), expiresInHours: 48, emailDelivery
    });
  } catch (error) {
    if (!committed) await c.rollback();
    next(error);
  } finally { c.release(); }
});

function requirePlatformAdmin(req,res,next) {
  if (!req.user?.isPlatformAdmin || req.user?.role !== 'super_admin') return res.status(403).json({ error: 'Only a Super Admin can manage organisation applications.' });
  next();
}

export default router;
