import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';

const fullName = process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim();
const email = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD;

if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 12) {
  console.error('Set BOOTSTRAP_SUPER_ADMIN_NAME, BOOTSTRAP_SUPER_ADMIN_EMAIL and BOOTSTRAP_SUPER_ADMIN_PASSWORD (minimum 12 characters) in backend/.env.');
  process.exitCode = 1;
} else {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [platformAdmins] = await connection.execute(
      'SELECT id, email FROM users WHERE is_platform_admin = TRUE LIMIT 1 FOR UPDATE'
    );
    if (platformAdmins.length) {
      throw new Error(`A Super Admin already exists (${platformAdmins[0].email}). Bootstrap stopped; no account was changed.`);
    }
    const [existingUsers] = await connection.execute(
      'SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE', [email]
    );
    if (existingUsers.length) {
      throw new Error('This email already belongs to a VisitorsMS user. Use a different email for the first Super Admin; no account was changed.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute(
      `INSERT INTO users (id, full_name, email, password_hash, status, is_platform_admin)
       VALUES (?, ?, ?, ?, 'active', TRUE)`,
      [randomUUID(), fullName, email, passwordHash]
    );
    await connection.commit();
    console.log(`Super Admin created successfully for ${email}.`);
    console.log('Sign in with the Organisation ID field left blank.');
    console.log('Remove the BOOTSTRAP_SUPER_ADMIN_* entries from backend/.env now.');
  } catch (error) {
    await connection.rollback();
    console.error(`Super Admin bootstrap failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}
