import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const migrationDir = path.resolve(here, '../../database/migrations');
const connection = await pool.getConnection();
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (filename VARCHAR(255) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`);
  const files = (await fs.readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort();
  for (const filename of files) {
    const [applied] = await connection.execute('SELECT filename FROM schema_migrations WHERE filename = ?', [filename]);
    if (applied.length) { console.log(`Skipped ${filename} (already applied)`); continue; }
    const sql = await fs.readFile(path.join(migrationDir, filename), 'utf8');
    const statements = sql.split(/;\s*(?:\r?\n|$)/).map(s => s.trim()).filter(Boolean);
    await connection.beginTransaction();
    try {
      for (const statement of statements) await connection.query(statement);
      await connection.execute('INSERT INTO schema_migrations (filename) VALUES (?)', [filename]);
      await connection.commit();
      console.log(`Applied ${filename}`);
    } catch (error) { await connection.rollback(); throw error; }
  }
} finally { connection.release(); await pool.end(); }
