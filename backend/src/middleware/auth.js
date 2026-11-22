import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';

export async function authenticate(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'visitorsms-api', audience: 'visitorsms-client' });
    const [rows] = await pool.execute(
      `SELECT u.id, u.full_name, u.email, u.status, u.is_platform_admin,
              tm.tenant_id, tm.role, tm.status AS membership_status, t.name AS tenant_name, t.slug AS tenant_slug, t.type AS tenant_type, t.status AS tenant_status
       FROM users u
       LEFT JOIN tenant_memberships tm ON tm.user_id = u.id AND tm.tenant_id = ?
       LEFT JOIN tenants t ON t.id = tm.tenant_id
       WHERE u.id = ? LIMIT 1`,
      [claims.tenantId || null, claims.sub]
    );
    const user = rows[0];
    if (!user || user.status !== 'active') return res.status(401).json({ error: 'Account is unavailable.' });
    if (!user.is_platform_admin && (!user.tenant_id || user.membership_status !== 'active' || !['active','trial'].includes(user.tenant_status))) {
      return res.status(403).json({ error: 'You do not have an active membership in this organisation.' });
    }
    req.user = {
      id: user.id, fullName: user.full_name, email: user.email,
      isPlatformAdmin: Boolean(user.is_platform_admin), tenantId: user.tenant_id,
      tenantName: user.tenant_name, tenantSlug: user.tenant_slug,
      tenantType: user.tenant_type, role: user.role
    };
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError' || error.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Your session is invalid or has expired.' });
    }
    next(error);
  }
}

export function requireTenant(req, res, next) {
  if (!req.user?.tenantId) return res.status(403).json({ error: 'An organisation context is required.' });
  next();
}

export function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    next();
  };
}
