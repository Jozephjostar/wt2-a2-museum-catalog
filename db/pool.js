import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn('[DB] Warning: DATABASE_URL is not set in environment.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (err) => {
  console.error('[DB Pool Error]', err.message);
});

let isClosed = false;

export async function closePool() {
  if (isClosed) return;
  isClosed = true;
  await pool.end();
}

export default pool;
