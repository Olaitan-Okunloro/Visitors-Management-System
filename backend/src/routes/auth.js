import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
const router = Router();
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1), tenantSlug: z.string().min(2).optional() });
router.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const [users] = await pool.execute('SELECT id, full_name, email, password_hash, status, is_platform_admin FROM users WHERE email = ? LIMIT 1', [input.email.toLowerCase()]);
    const user = users[0];
    if (!user || user.status !== 'active' || !(await bcrypt.compare(input.password, user.password_hash))) return res.status(401).json({ error: 'Invalid email or password.' });
    let membership = null;
    if (user.is_platform_admin) {
      if (input.tenantSlug) return res.status(400).json({ error: 'Platform administrators sign in without an organisation.' });
    } else {
      if (!input.tenantSlug) return res.status(400).json({ error: 'Organisation identifier is required.' });
      const [memberships] = await pool.execute(
        `SELECT tm.tenant_id, tm.role, tm.status, t.name AS tenant_name, t.slug AS tenant_slug, t.type AS tenant_type, t.status AS tenant_status
         FROM tenant_memberships tm JOIN tenants t ON t.id = tm.tenant_id
         WHERE tm.user_id = ? AND t.slug = ? LIMIT 1`, [user.id, input.tenantSlug]
      );
      membership = memberships[0];
      if (!membership || membership.status !== 'active' || !['active','trial'].includes(membership.tenant_status)) return res.status(403).json({ error: 'No active account exists for this organisation.' });
    }
    const payload = { sub: user.id, tenantId: membership?.tenant_id || null, role: membership?.role || 'super_admin' };
    const accessToken = jwt.sign(payload, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN, issuer: 'visitorsms-api', audience: 'visitorsms-client' });
    res.json({ accessToken, tokenType: 'Bearer', expiresIn: env.JWT_EXPIRES_IN, user: { id: user.id, fullName: user.full_name, email: user.email, role: membership?.role || 'super_admin', tenant: membership ? { id: membership.tenant_id, name: membership.tenant_name, slug: membership.tenant_slug, type: membership.tenant_type } : null } });
  } catch (error) { next(error); }
});
router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));
export default router;
