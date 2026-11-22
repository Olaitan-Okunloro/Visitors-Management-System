import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
const name = process.env.BOOTSTRAP_TENANT_NAME || 'Greenfield Estate';
const slug = process.env.BOOTSTRAP_TENANT_SLUG || 'greenfield-estate';
const type = process.env.BOOTSTRAP_TENANT_TYPE || 'estate';
const adminName = process.env.BOOTSTRAP_ADMIN_NAME;
const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.toLowerCase();
const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!adminName || !adminEmail || !adminPassword || adminPassword.length < 12) {
  console.error('Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD (at least 12 characters) in .env before seeding.');
  process.exit(1);
}
const connection = await pool.getConnection();
try {
  await connection.beginTransaction();
  const [tenantRows] = await connection.execute('SELECT id FROM tenants WHERE slug = ? LIMIT 1', [slug]);
  const tenantId = tenantRows[0]?.id || randomUUID();
  if (!tenantRows.length) await connection.execute('INSERT INTO tenants (id, name, slug, type, status) VALUES (?, ?, ?, ?, \'active\')', [tenantId, name, slug, type]);
  const [userRows] = await connection.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [adminEmail]);
  const userId = userRows[0]?.id || randomUUID();
  if (!userRows.length) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await connection.execute('INSERT INTO users (id, full_name, email, password_hash, status) VALUES (?, ?, ?, ?, \'active\')', [userId, adminName, adminEmail, passwordHash]);
  }
  const [membershipRows] = await connection.execute('SELECT id FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? LIMIT 1', [tenantId, userId]);
  if (!membershipRows.length) await connection.execute('INSERT INTO tenant_memberships (id, tenant_id, user_id, role, status) VALUES (?, ?, ?, \'tenant_admin\', \'active\')', [randomUUID(), tenantId, userId]);
  await connection.commit();
  console.log(`Bootstrap complete. Tenant: ${slug}; admin: ${adminEmail}`);
  console.log('Keep the administrator password private. Do not commit your .env file.');
} catch (error) { await connection.rollback(); throw error; }
finally { connection.release(); await pool.end(); }
