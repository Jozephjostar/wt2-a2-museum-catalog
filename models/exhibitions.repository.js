import pool from '../db/pool.js';

const SORT_COLUMN_WHITELIST = {
  title: 'e.title',
  maxCapacity: 'e.max_capacity',
  hallAreaSqm: 'e.hall_area_sqm',
  openingDate: 'e.opening_date',
  createdAt: 'e.created_at'
};

function mapExhibitionRow(row) {
  return {
    id: row.id,
    catalogCode: row.catalog_code,
    title: row.title,
    curator: row.curator,
    category: row.category,
    status: row.status,
    hallAreaSqm: Number(row.hall_area_sqm),
    maxCapacity: Number(row.max_capacity),
    openingDate: row.opening_date,
    closingDate: row.closing_date,
    description: row.description,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
  };
}

export async function findAll({
  q = '',
  category = '',
  sort = '',
  order = 'asc',
  page = 1,
  limit = 20
} = {}) {
  const conditions = [];
  const params = [];

  const searchTerm = String(q).trim();
  if (searchTerm) {
    params.push(`%${searchTerm}%`);
    const idx = params.length;
    conditions.push(
      `(e.title ILIKE $${idx} OR e.curator ILIKE $${idx} OR e.catalog_code ILIKE $${idx} OR e.description ILIKE $${idx})`
    );
  }

  if (category) {
    params.push(category);
    conditions.push(`e.category = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMN_WHITELIST[sort] || 'e.created_at';
  const sortDirection = order === 'desc' ? 'DESC' : 'ASC';

  const countQuery = `SELECT COUNT(*)::int AS total FROM exhibitions e ${whereClause}`;
  const countResult = await pool.query(countQuery, params);
  const total = countResult.rows[0].total;

  const dataParams = [...params];
  let paginationClause = '';
  if (limit !== null && limit !== undefined) {
    const offset = (page - 1) * limit;
    dataParams.push(limit, offset);
    paginationClause = `LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;
  }

  const dataQuery = `
    SELECT
      e.id,
      e.catalog_code,
      e.title,
      e.curator,
      e.category,
      e.status,
      e.hall_area_sqm,
      e.max_capacity,
      TO_CHAR(e.opening_date, 'YYYY-MM-DD') AS opening_date,
      TO_CHAR(e.closing_date, 'YYYY-MM-DD') AS closing_date,
      e.description,
      e.created_at,
      e.updated_at
    FROM exhibitions e
    ${whereClause}
    ORDER BY ${sortColumn} ${sortDirection}, e.id ASC
    ${paginationClause}
  `;

  const { rows } = await pool.query(dataQuery, dataParams);

  return {
    items: rows.map(mapExhibitionRow),
    total
  };
}

/**
 * Fetches a single exhibition together with its related artworks and artists
 * in ONE LEFT JOIN query (no N+1 queries).
 */
export async function findById(id) {
  const sql = `
    SELECT
      e.id,
      e.catalog_code,
      e.title,
      e.curator,
      e.category,
      e.status,
      e.hall_area_sqm,
      e.max_capacity,
      TO_CHAR(e.opening_date, 'YYYY-MM-DD') AS opening_date,
      TO_CHAR(e.closing_date, 'YYYY-MM-DD') AS closing_date,
      e.description,
      e.created_at,
      e.updated_at,
      ea.id AS placement_id,
      ea.position,
      ea.gallery_room,
      ea.curatorial_note,
      a.id AS artwork_id,
      a.inventory_code AS artwork_inventory_code,
      a.title AS artwork_title,
      a.year AS artwork_year,
      a.medium AS artwork_medium,
      a.dimensions AS artwork_dimensions,
      a.on_display AS artwork_on_display,
      a.external_api_id AS artwork_external_api_id,
      a.image_url AS artwork_image_url,
      ar.id AS artist_id,
      ar.full_name AS artist_name,
      ar.nationality AS artist_nationality
    FROM exhibitions e
    LEFT JOIN exhibition_artworks ea ON ea.exhibition_id = e.id
    LEFT JOIN artworks a ON a.id = ea.artwork_id
    LEFT JOIN artists ar ON ar.id = a.artist_id
    WHERE e.id = $1
    ORDER BY ea.position ASC NULLS LAST
  `;

  const { rows } = await pool.query(sql, [id]);
  if (rows.length === 0) {
    return null;
  }

  const exhibition = mapExhibitionRow(rows[0]);
  exhibition.artworks = rows
    .filter((row) => row.artwork_id !== null)
    .map((row) => ({
      placementId: row.placement_id,
      id: row.artwork_id,
      inventoryCode: row.artwork_inventory_code,
      title: row.artwork_title,
      year: row.artwork_year,
      medium: row.artwork_medium,
      dimensions: row.artwork_dimensions,
      onDisplay: row.artwork_on_display,
      externalApiId: row.artwork_external_api_id,
      imageUrl: row.artwork_image_url,
      position: row.position,
      galleryRoom: row.gallery_room,
      curatorialNote: row.curatorial_note,
      artist: {
        id: row.artist_id,
        fullName: row.artist_name,
        nationality: row.artist_nationality
      }
    }));

  return exhibition;
}

export async function create(data) {
  const sql = `
    INSERT INTO exhibitions (
      catalog_code,
      title,
      curator,
      category,
      status,
      hall_area_sqm,
      max_capacity,
      opening_date,
      closing_date,
      description
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING
      id,
      catalog_code,
      title,
      curator,
      category,
      status,
      hall_area_sqm,
      max_capacity,
      TO_CHAR(opening_date, 'YYYY-MM-DD') AS opening_date,
      TO_CHAR(closing_date, 'YYYY-MM-DD') AS closing_date,
      description,
      created_at,
      updated_at
  `;

  const params = [
    data.catalogCode,
    data.title,
    data.curator,
    data.category,
    data.status,
    data.hallAreaSqm,
    data.maxCapacity,
    data.openingDate,
    data.closingDate,
    data.description || ''
  ];

  const { rows } = await pool.query(sql, params);
  return mapExhibitionRow(rows[0]);
}

export async function update(id, data) {
  const sql = `
    UPDATE exhibitions
    SET
      catalog_code = $1,
      title = $2,
      curator = $3,
      category = $4,
      status = $5,
      hall_area_sqm = $6,
      max_capacity = $7,
      opening_date = $8,
      closing_date = $9,
      description = $10,
      updated_at = now()
    WHERE id = $11
    RETURNING
      id,
      catalog_code,
      title,
      curator,
      category,
      status,
      hall_area_sqm,
      max_capacity,
      TO_CHAR(opening_date, 'YYYY-MM-DD') AS opening_date,
      TO_CHAR(closing_date, 'YYYY-MM-DD') AS closing_date,
      description,
      created_at,
      updated_at
  `;

  const params = [
    data.catalogCode,
    data.title,
    data.curator,
    data.category,
    data.status,
    data.hallAreaSqm,
    data.maxCapacity,
    data.openingDate,
    data.closingDate,
    data.description || '',
    id
  ];

  const { rows } = await pool.query(sql, params);
  return rows[0] ? mapExhibitionRow(rows[0]) : null;
}

export async function remove(id) {
  const sql = 'DELETE FROM exhibitions WHERE id = $1 RETURNING id';
  const { rows } = await pool.query(sql, [id]);
  return rows.length > 0;
}
