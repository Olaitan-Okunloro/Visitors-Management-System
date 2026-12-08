import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';

export async function authenticate(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'visitorsms-api', audience: 'visitorsms-client' });
    if (claims.sid) {
      const [sessionRows] = await pool.execute(
        `SELECT id FROM auth_sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() LIMIT 1`,
        [claims.sid, claims.sub]
      );
      if (!sessionRows[0]) return res.status(401).json({ error: 'Your session has been signed out or has expired. Please sign in again.' });
      req.authSessionId = claims.sid;
    }
    const [rows] = await pool.execute(
      `SELECT u.id, u.full_name, u.email, u.status, u.is_platform_admin,
              tm.tenant_id, tm.role, tm.status AS membership_status, t.name AS tenant_name, t.slug AS tenant_slug, t.type AS tenant_type, t.status AS tenant_status,
              s.id AS subscription_id, s.status AS subscription_record_status,
              s.ends_at AS subscription_ends_at, s.trial_ends_at AS subscription_trial_ends_at
       FROM users u
       LEFT JOIN tenant_memberships tm ON tm.user_id = u.id AND tm.tenant_id = ?
       LEFT JOIN tenants t ON t.id = tm.tenant_id
       LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status IN ('trial','active')
       WHERE u.id = ? ORDER BY s.created_at DESC LIMIT 1`,
      [claims.tenantId || null, claims.sub]
    );
    const user = rows[0];
    if (!user || user.status !== 'active') return res.status(401).json({ error: 'Account is unavailable.' });
    if (!user.is_platform_admin && (!user.tenant_id || user.membership_status !== 'active' || !['active','trial'].includes(user.tenant_status))) {
      return res.status(403).json({ error: 'You do not have an active membership in this organisation.' });
    }
    const now = Date.now();
    const expiryValue = user.subscription_record_status === 'trial'
      ? (user.subscription_trial_ends_at || user.subscription_ends_at)
      : user.subscription_ends_at;
    const subscriptionExpired = Boolean(
      user.subscription_record_status && expiryValue && new Date(expiryValue).getTime() <= now
    );
    req.user = {
      id: user.id, fullName: user.full_name, email: user.email,
      isPlatformAdmin: Boolean(user.is_platform_admin), tenantId: user.tenant_id,
      tenantName: user.tenant_name, tenantSlug: user.tenant_slug,
      tenantType: user.tenant_type, role: user.is_platform_admin ? 'super_admin' : user.role,
      subscriptionExpired,
      subscriptionStatus: user.subscription_record_status || null,
      subscriptionEndsAt: expiryValue || null
    };
    // Expired workspaces may still access the subscription/billing API so an
    // administrator can renew. All operational APIs remain blocked.
    const isBillingRequest = req.baseUrl === '/api/subscription';
    if (!user.is_platform_admin && subscriptionExpired && !(isBillingRequest && user.role === 'tenant_admin')) {
      return res.status(402).json({
        error: 'This organisation subscription has expired. Renew the subscription to restore access.',
        code: 'SUBSCRIPTION_EXPIRED',
        subscriptionEndsAt: expiryValue || null,
        billingAccess: true
      });
    }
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
