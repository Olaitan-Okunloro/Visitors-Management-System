import mysql from 'mysql2/promise';
import { env } from './env.js';
export const pool = mysql.createPool({
  host: env.DB_HOST, port: env.DB_PORT, database: env.DB_NAME,
  user: env.DB_USER, password: env.DB_PASSWORD,
  waitForConnections: true, connectionLimit: env.DB_CONNECTION_LIMIT,
  queueLimit: 0, namedPlaceholders: true, timezone: 'Z',
  decimalNumbers: true
});
export async function pingDatabase() {
  const connection = await pool.getConnection();
  try { await connection.query('SELECT 1'); } finally { connection.release(); }
}
