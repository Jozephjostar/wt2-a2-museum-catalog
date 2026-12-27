import pool from '../db/pool.js';

function mapArtworkRow(row) {
  return {
    id: row.id,
    inventoryCode: row.inventory_code,
    title: row.title,
    artistId: row.artist_id,
    artistName: row.artist_name,
    artistNationality: row.artist_nationality,
    year: row.year,
    medium: row.medium,
    dimensions: row.dimensions,
    onDisplay: row.on_display,
    externalApiId: row.external_api_id,
    imageUrl: row.image_url,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
  };
}

export async function findAll({ q = '', medium = '', onDisplay = null } = {}) {
  const conditions = [];
  const params = [];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    const idx = params.length;
    conditions.push(`(a.title ILIKE $${idx} OR a.inventory_code ILIKE $${idx} OR ar.full_name ILIKE $${idx})`);
  }

  if (medium) {
    params.push(medium);
    conditions.push(`a.medium = $${params.length}`);
  }

  if (onDisplay !== null && onDisplay !== undefined) {
    params.push(Boolean(onDisplay));
    conditions.push(`a.on_display = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const sql = `
    SELECT
      a.id,
      a.inventory_code,
      a.title,
      a.artist_id,
      ar.full_name AS artist_name,
      ar.nationality AS artist_nationality,
      a.year,
      a.medium,
      a.dimensions,
      a.on_display,
      a.external_api_id,
      a.image_url,
      a.created_at
    FROM artworks a
    INNER JOIN artists ar ON ar.id = a.artist_id
    ${whereClause}
    ORDER BY a.created_at ASC, a.inventory_code ASC
  `;

  const { rows } = await pool.query(sql, params);
  return rows.map(mapArtworkRow);
}

export async function findById(id) {
  const sql = `
    SELECT
      a.id,
      a.inventory_code,
      a.title,
      a.artist_id,
      ar.full_name AS artist_name,
      ar.nationality AS artist_nationality,
      a.year,
      a.medium,
      a.dimensions,
      a.on_display,
      a.external_api_id,
      a.image_url,
      a.created_at
    FROM artworks a
    INNER JOIN artists ar ON ar.id = a.artist_id
    WHERE a.id = $1
  `;

  const { rows } = await pool.query(sql, [id]);
  return rows[0] ? mapArtworkRow(rows[0]) : null;
}

export async function findByExhibitionId(exhibitionId, { medium = '', onDisplay = null } = {}) {
  const conditions = ['ea.exhibition_id = $1'];
  const params = [exhibitionId];

  if (medium) {
    params.push(medium);
    conditions.push(`a.medium = $${params.length}`);
  }

  if (onDisplay !== null && onDisplay !== undefined) {
    params.push(Boolean(onDisplay));
    conditions.push(`a.on_display = $${params.length}`);
  }

  const sql = `
    SELECT
      ea.id AS placement_id,
      ea.exhibition_id,
      ea.position,
      ea.gallery_room,
      ea.curatorial_note,
      ea.created_at AS placed_at,
      a.id,
      a.inventory_code,
      a.title,
      a.artist_id,
      ar.full_name AS artist_name,
      ar.nationality AS artist_nationality,
      a.year,
      a.medium,
      a.dimensions,
      a.on_display,
      a.external_api_id,
      a.image_url,
      a.created_at
    FROM exhibition_artworks ea
    INNER JOIN artworks a ON a.id = ea.artwork_id
    INNER JOIN artists ar ON ar.id = a.artist_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY ea.position ASC
  `;

  const { rows } = await pool.query(sql, params);
  return rows.map((row) => ({
    placementId: row.placement_id,
    exhibitionId: row.exhibition_id,
    position: row.position,
    galleryRoom: row.gallery_room,
    curatorialNote: row.curatorial_note,
    placedAt: row.placed_at instanceof Date ? row.placed_at.toISOString() : row.placed_at,
    ...mapArtworkRow(row)
  }));
}

export async function create(data) {
  const sql = `
    INSERT INTO artworks (
      inventory_code,
      title,
      artist_id,
      year,
      medium,
      dimensions,
      on_display,
      external_api_id,
      image_url
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING id
  `;

  const params = [
    data.inventoryCode,
    data.title,
    data.artistId,
    data.year,
    data.medium,
    data.dimensions || '',
    Boolean(data.onDisplay),
    data.externalApiId ?? null,
    data.imageUrl || ''
  ];

  const { rows } = await pool.query(sql, params);
  return findById(rows[0].id);
}

/**
 * R6 Transaction: Places an artwork into an exhibition by modifying TWO tables atomically:
 *   1) UPDATE artworks SET on_display = TRUE WHERE id = $1
 *   2) INSERT INTO exhibition_artworks (exhibition_id, artwork_id, position, gallery_room, curatorial_note)
 *
 * Uses SELECT ... FOR UPDATE on both parent rows. If statement 2 fails (e.g., duplicate
 * position, duplicate artwork in exhibition, or CHECK violation), statement 1 is rolled back
 * so the artwork remains on_display = FALSE and nothing is persisted.
 */
export async function placeArtworkInExhibitionTx({
  exhibitionId,
  artworkId,
  position,
  galleryRoom = 'Main Hall',
  curatorialNote = ''
}) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock parent exhibition row to prevent concurrent placement races
    const exhibitionResult = await client.query(
      'SELECT id, title, status FROM exhibitions WHERE id = $1 FOR UPDATE',
      [exhibitionId]
    );
    if (exhibitionResult.rows.length === 0) {
      const err = new Error(`Exhibition with id "${exhibitionId}" was not found.`);
      err.name = 'DomainNotFoundError';
      throw err;
    }

    const exhibition = exhibitionResult.rows[0];
    if (exhibition.status === 'closed') {
      const err = new Error('Cannot place artworks into a closed exhibition.');
      err.name = 'DomainValidationError';
      err.fieldErrors = [{ field: 'exhibitionId', message: err.message }];
      throw err;
    }

    // Lock target artwork row
    const artworkResult = await client.query(
      'SELECT id, title, on_display FROM artworks WHERE id = $1 FOR UPDATE',
      [artworkId]
    );
    if (artworkResult.rows.length === 0) {
      const err = new Error(`Artwork with id "${artworkId}" was not found.`);
      err.name = 'DomainNotFoundError';
      throw err;
    }

    // Statement 1 (Table 1: artworks) — mark artwork as currently on display
    const updatedArtworkRes = await client.query(
      `UPDATE artworks
       SET on_display = TRUE
       WHERE id = $1
       RETURNING id, inventory_code, title, on_display`,
      [artworkId]
    );

    // Statement 2 (Table 2: exhibition_artworks) — create ordered M:N placement row
    // If this fails (e.g. duplicate position/artwork 23505 or CHECK 23514), Statement 1 rolls back!
    const placementRes = await client.query(
      `INSERT INTO exhibition_artworks (
         exhibition_id, artwork_id, position, gallery_room, curatorial_note
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, exhibition_id, artwork_id, position, gallery_room, curatorial_note, created_at`,
      [exhibitionId, artworkId, position, galleryRoom, curatorialNote]
    );

    await client.query('COMMIT');

    const placement = placementRes.rows[0];
    const artwork = updatedArtworkRes.rows[0];

    return {
      placementId: placement.id,
      exhibitionId: placement.exhibition_id,
      artworkId: placement.artwork_id,
      position: placement.position,
      galleryRoom: placement.gallery_room,
      curatorialNote: placement.curatorial_note,
      placedAt: placement.created_at instanceof Date ? placement.created_at.toISOString() : placement.created_at,
      artwork: {
        id: artwork.id,
        inventoryCode: artwork.inventory_code,
        title: artwork.title,
        onDisplay: artwork.on_display
      }
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
