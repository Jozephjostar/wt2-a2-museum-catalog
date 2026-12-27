import pool from '../db/pool.js';

function mapArtistRow(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    nationality: row.nationality,
    birthYear: row.birth_year,
    deathYear: row.death_year,
    biography: row.biography,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
  };
}

export async function findAll() {
  const sql = `
    SELECT id, full_name, nationality, birth_year, death_year, biography, created_at
    FROM artists
    ORDER BY full_name ASC
  `;
  const { rows } = await pool.query(sql);
  return rows.map(mapArtistRow);
}

export async function findById(id) {
  const sql = `
    SELECT id, full_name, nationality, birth_year, death_year, biography, created_at
    FROM artists
    WHERE id = $1
  `;
  const { rows } = await pool.query(sql, [id]);
  return rows[0] ? mapArtistRow(rows[0]) : null;
}
