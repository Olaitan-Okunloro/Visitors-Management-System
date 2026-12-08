import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate, requireTenant } from '../middleware/auth.js';
import { randomUUID, randomToken, sha256 } from '../utils/crypto.js';
import { sendPasswordResetEmail } from '../services/emailService.js';

const router = Router();
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().min(2).optional()
});
const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(30).optional().or(z.literal(''))
});
const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10).max(128)
});
const preferencesSchema = z.object({
  emailNotifications: z.boolean().optional(),
  securityAlerts: z.boolean().optional(),
  visitorUpdates: z.boolean().optional(),
  appearance: z.enum(['system','light','dark']).optional(),
  language: z.enum(['en']).optional()
});

function expiryDateFromJwt(expiresIn) {
  const match = String(expiresIn).match(/^(\d+)(s|m|h|d)$/);
  const value = match ? Number(match[1]) * ({s:1000,m:60000,h:3600000,d:86400000}[match[2]]) : 900000;
  return new Date(Date.now() + value);
}

router.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const [users] = await pool.execute(
      'SELECT id, full_name, email, password_hash, status, is_platform_admin FROM users WHERE email = ? LIMIT 1',
      [input.email.toLowerCase()]
    );
    const user = users[0];
    if (!user || user.status !== 'active' || !(await bcrypt.compare(input.password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    let membership = null;
    if (user.is_platform_admin) {
      if (input.tenantSlug) return res.status(400).json({ error: 'Platform administrators sign in without an organisation.' });
    } else {
      if (!input.tenantSlug) return res.status(400).json({ error: 'Organisation identifier is required.' });
      const [memberships] = await pool.execute(
        `SELECT tm.tenant_id, tm.role, tm.status, t.name AS tenant_name, t.slug AS tenant_slug,
                t.type AS tenant_type, t.status AS tenant_status
         FROM tenant_memberships tm JOIN tenants t ON t.id = tm.tenant_id
         WHERE tm.user_id = ? AND t.slug = ? LIMIT 1`,
        [user.id, input.tenantSlug]
      );
      membership = memberships[0];
      if (!membership || membership.status !== 'active' || !['active','trial'].includes(membership.tenant_status)) {
        return res.status(403).json({ error: 'No active account exists for this organisation.' });
      }
    }
    const sessionId = randomUUID();
    const payload = { sub: user.id, tenantId: membership?.tenant_id || null, role: membership?.role || 'super_admin', sid: sessionId };
    const accessToken = jwt.sign(payload, env.JWT_SECRET, {
      algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN,
      issuer: 'visitorsms-api', audience: 'visitorsms-client'
    });
    const decoded = jwt.decode(accessToken);
    await pool.execute(
      `INSERT INTO auth_sessions (id,user_id,tenant_id,expires_at,ip_address,user_agent)
       VALUES (?,?,?,?,?,?)`,
      [sessionId,user.id,membership?.tenant_id || null,new Date(decoded.exp * 1000),
       String(req.ip || '').slice(0,45) || null,String(req.get('user-agent') || '').slice(0,500) || null]
    );
    await pool.execute('UPDATE users SET last_login_at=UTC_TIMESTAMP() WHERE id=?',[user.id]);
    res.json({
      accessToken, tokenType: 'Bearer', expiresIn: env.JWT_EXPIRES_IN,
      user: {
        id:user.id, fullName:user.full_name, email:user.email,
        role:membership?.role || 'super_admin',
        tenant:membership ? {id:membership.tenant_id,name:membership.tenant_name,slug:membership.tenant_slug,type:membership.tenant_type} : null
      }
    });
  } catch (error) { next(error); }
});

router.get('/me', authenticate, (req,res) => res.json({user:req.user}));

router.get('/profile', authenticate, async (req,res,next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id,full_name AS fullName,email,phone,last_login_at AS lastLoginAt,created_at AS createdAt
       FROM users WHERE id=? LIMIT 1`,[req.user.id]
    );
    if (!rows[0]) return res.status(404).json({error:'Account not found.'});
    res.json({profile:rows[0]});
  } catch(e) { next(e); }
});

router.patch('/profile', authenticate, async (req,res,next) => {
  try {
    const input = profileSchema.parse(req.body);
    await pool.execute('UPDATE users SET full_name=?,phone=? WHERE id=?',
      [input.fullName,input.phone || null,req.user.id]);
    res.json({message:'Profile updated successfully.',profile:{...input,phone:input.phone || ''}});
  } catch(e) { next(e); }
});

router.post('/change-password', authenticate, async (req,res,next) => {
  try {
    const input = passwordSchema.parse(req.body);
    const [rows] = await pool.execute('SELECT password_hash AS passwordHash FROM users WHERE id=? LIMIT 1',[req.user.id]);
    if (!rows[0] || !(await bcrypt.compare(input.currentPassword,rows[0].passwordHash))) {
      return res.status(400).json({error:'Your current password is incorrect.'});
    }
    if (await bcrypt.compare(input.newPassword,rows[0].passwordHash)) {
      return res.status(400).json({error:'Choose a new password different from your current password.'});
    }
    const hash = await bcrypt.hash(input.newPassword,12);
    await pool.execute('UPDATE users SET password_hash=? WHERE id=?',[hash,req.user.id]);
    // Revoke all other sessions. The current session remains active.
    if (req.authSessionId) {
      await pool.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND id<>? AND revoked_at IS NULL',[req.user.id,req.authSessionId]);
    }
    res.json({message:'Password changed. Other active sessions have been signed out.'});
  } catch(e) { next(e); }
});

router.get('/preferences', authenticate, async (req,res,next) => {
  try {
    const [rows] = await pool.execute('SELECT preferences_json AS preferences FROM user_preferences WHERE user_id=? LIMIT 1',[req.user.id]);
    const defaults = {emailNotifications:true,securityAlerts:true,visitorUpdates:true,appearance:'system',language:'en'};
    let saved = {};
    if (rows[0]?.preferences) {
      try { saved = typeof rows[0].preferences === 'string' ? JSON.parse(rows[0].preferences) : rows[0].preferences; } catch {}
    }
    res.json({preferences:{...defaults,...saved}});
  } catch(e) { next(e); }
});

router.put('/preferences', authenticate, async (req,res,next) => {
  try {
    const input = preferencesSchema.parse(req.body);
    const [rows] = await pool.execute('SELECT preferences_json AS preferences FROM user_preferences WHERE user_id=? LIMIT 1',[req.user.id]);
    let current = {};
    if (rows[0]?.preferences) {
      try { current = typeof rows[0].preferences === 'string' ? JSON.parse(rows[0].preferences) : rows[0].preferences; } catch {}
    }
    const preferences = {...current,...input};
    await pool.execute(
      `INSERT INTO user_preferences (user_id,preferences_json) VALUES (?,?)
       ON DUPLICATE KEY UPDATE preferences_json=VALUES(preferences_json),updated_at=UTC_TIMESTAMP()`,
      [req.user.id,JSON.stringify(preferences)]
    );
    res.json({message:'Preferences saved.',preferences});
  } catch(e) { next(e); }
});

router.get('/sessions', authenticate, async (req,res,next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id,ip_address AS ipAddress,user_agent AS userAgent,created_at AS createdAt,
              expires_at AS expiresAt,CASE WHEN id=? THEN TRUE ELSE FALSE END AS current
       FROM auth_sessions WHERE user_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()
       ORDER BY created_at DESC LIMIT 50`,[req.authSessionId || '',req.user.id]
    );
    res.json({sessions:rows});
  } catch(e) { next(e); }
});

router.delete('/sessions/:sessionId', authenticate, async (req,res,next) => {
  try {
    const [result] = await pool.execute(
      `UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP()
       WHERE id=? AND user_id=? AND revoked_at IS NULL`,
      [req.params.sessionId,req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({error:'Session not found or already signed out.'});
    res.json({message:'Session signed out.'});
  } catch(e) { next(e); }
});

router.post('/logout', authenticate, async (req,res,next) => {
  try {
    if (req.authSessionId) await pool.execute(
      'UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND user_id=? AND revoked_at IS NULL',
      [req.authSessionId,req.user.id]
    );
    res.json({message:'Signed out successfully.'});
  } catch(e) { next(e); }
});

router.post('/forgot-password', async (req,res,next) => {
  try {
    const input = z.object({email:z.string().email()}).parse(req.body);
    const email = input.email.toLowerCase();
    const [users] = await pool.execute('SELECT id,full_name AS fullName,email,status FROM users WHERE email=? LIMIT 1',[email]);
    // Always return the same response to prevent account enumeration.
    const genericMessage = 'If an active account exists for that email, password reset instructions will be sent.';
    if (!users[0] || users[0].status !== 'active') return res.json({message:genericMessage});
    await pool.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND used_at IS NULL',[users[0].id]);
    const token = randomToken(32);
    await pool.execute(
      `INSERT INTO password_reset_tokens (id,user_id,token_hash,expires_at)
       VALUES (?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 MINUTE))`,
      [randomUUID(),users[0].id,sha256(token)]
    );
    const resetUrl = new URL('/reset-password',env.FRONTEND_URL);
    resetUrl.searchParams.set('token',token);
    await sendPasswordResetEmail({to:users[0].email,fullName:users[0].fullName,resetUrl:resetUrl.toString()});
    res.json({message:genericMessage});
  } catch(e) { next(e); }
});

router.post('/reset-password', async (req,res,next) => {
  const connection = await pool.getConnection();
  try {
    const input = z.object({token:z.string().min(20),newPassword:z.string().min(10).max(128)}).parse(req.body);
    await connection.beginTransaction();
    const [tokens] = await connection.execute(
      `SELECT id,user_id AS userId FROM password_reset_tokens
       WHERE token_hash=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() LIMIT 1 FOR UPDATE`,
      [sha256(input.token)]
    );
    if (!tokens[0]) { await connection.rollback(); return res.status(400).json({error:'This password reset link is invalid or has expired.'}); }
    const hash = await bcrypt.hash(input.newPassword,12);
    await connection.execute('UPDATE users SET password_hash=? WHERE id=?',[hash,tokens[0].userId]);
    await connection.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND used_at IS NULL',[tokens[0].userId]);
    await connection.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL',[tokens[0].userId]);
    await connection.commit();
    res.json({message:'Password reset successfully. Please sign in with your new password.'});
  } catch(e) { await connection.rollback(); next(e); }
  finally { connection.release(); }
});

export default router;
