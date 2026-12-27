import pool from '../db/pool.js';

/**
 * R7 Report Query: Category-level exhibition & artwork curation summary.
 * Uses LEFT JOIN (preserving categories with zero placed artworks), GROUP BY e.category,
 * and COUNT / SUM / AVG aggregates without join fan-out distortion.
 */
export async function getExhibitionsSummary({ from = null, to = null } = {}) {
  const sql = `
    SELECT
      e.category,
      COUNT(e.id)::int AS exhibitions_count,
      COALESCE(SUM(ea_stats.artworks_count), 0)::int AS artworks_placed,
      COALESCE(SUM(e.max_capacity), 0)::int AS total_slot_capacity,
      ROUND(AVG(e.hall_area_sqm)::numeric, 2)::float AS avg_hall_area_sqm,
      COALESCE(SUM(ea_stats.unique_artists), 0)::int AS artist_appearances
    FROM exhibitions e
    LEFT JOIN (
      SELECT
        ea.exhibition_id,
        COUNT(ea.artwork_id)::int AS artworks_count,
        COUNT(DISTINCT a.artist_id)::int AS unique_artists
      FROM exhibition_artworks ea
      INNER JOIN artworks a ON a.id = ea.artwork_id
      GROUP BY ea.exhibition_id
    ) ea_stats ON ea_stats.exhibition_id = e.id
    WHERE ($1::date IS NULL OR e.opening_date >= $1::date)
      AND ($2::date IS NULL OR e.opening_date <= $2::date)
    GROUP BY e.category
    ORDER BY artworks_placed DESC, e.category ASC
  `;

  const { rows } = await pool.query(sql, [from, to]);

  return rows.map((row) => ({
    category: row.category,
    exhibitionsCount: row.exhibitions_count,
    artworksPlaced: row.artworks_placed,
    totalSlotCapacity: row.total_slot_capacity,
    avgHallAreaSqm: row.avg_hall_area_sqm,
    artistAppearances: row.artist_appearances
  }));
}
