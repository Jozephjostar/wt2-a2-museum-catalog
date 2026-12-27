import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function setupDatabase() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL is not set. Create a .env file from .env.example first.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const schemaSql = await readFile(path.join(__dirname, 'schema.sql'), 'utf8');
    const seedSql = await readFile(path.join(__dirname, 'seed.sql'), 'utf8');

    console.log('Applying db/schema.sql...');
    await pool.query(schemaSql);

    console.log('Applying db/seed.sql...');
    await pool.query(seedSql);

    const counts = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM artists) AS artists,
        (SELECT COUNT(*)::int FROM exhibitions) AS exhibitions,
        (SELECT COUNT(*)::int FROM artworks) AS artworks,
        (SELECT COUNT(*)::int FROM exhibition_artworks) AS exhibition_artworks
    `);

    console.log('Database setup complete:', counts.rows[0]);
  } finally {
    await pool.end();
  }
}

setupDatabase().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});
