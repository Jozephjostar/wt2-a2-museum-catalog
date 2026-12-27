import pool from '../db/pool.js';

export async function getCachedResponse(key, ttlMs) {
  const sql = `
    SELECT payload, fetched_at
    FROM api_cache
    WHERE key = $1
      AND fetched_at >= now() - ($2 * INTERVAL '1 millisecond')
  `;

  const { rows } = await pool.query(sql, [key, ttlMs]);
  if (rows.length === 0) {
    return null;
  }

  return {
    payload: rows[0].payload,
    fetchedAt: rows[0].fetched_at instanceof Date ? rows[0].fetched_at.toISOString() : rows[0].fetched_at
  };
}

export async function setCachedResponse(key, payload) {
  const sql = `
    INSERT INTO api_cache (key, payload, fetched_at)
    VALUES ($1, $2::jsonb, now())
    ON CONFLICT (key)
    DO UPDATE SET payload = EXCLUDED.payload, fetched_at = now()
  `;

  await pool.query(sql, [key, JSON.stringify(payload)]);
}

export async function clearCache() {
  await pool.query('DELETE FROM api_cache');
}
