-- Museum & Art Gallery Catalog (Variant 24) — PostgreSQL Schema
-- Tables: artists, exhibitions, artworks (1:N with artists), exhibition_artworks (M:N with position), api_cache (bonus)

DROP TABLE IF EXISTS exhibition_artworks CASCADE;
DROP TABLE IF EXISTS artworks CASCADE;
DROP TABLE IF EXISTS exhibitions CASCADE;
DROP TABLE IF EXISTS artists CASCADE;
DROP TABLE IF EXISTS api_cache CASCADE;

CREATE TABLE artists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(120) NOT NULL UNIQUE,
  nationality VARCHAR(80) NOT NULL,
  birth_year INTEGER CHECK (birth_year >= -5000 AND birth_year <= 2026),
  death_year INTEGER CHECK (death_year IS NULL OR birth_year IS NULL OR death_year >= birth_year),
  biography TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE exhibitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_code VARCHAR(20) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  curator VARCHAR(80) NOT NULL,
  category VARCHAR(20) NOT NULL CHECK (category IN ('painting', 'sculpture', 'photography', 'digital', 'mixed')),
  status VARCHAR(20) NOT NULL CHECK (status IN ('upcoming', 'open', 'closed')),
  hall_area_sqm NUMERIC(8, 2) NOT NULL CHECK (hall_area_sqm >= 20 AND hall_area_sqm <= 5000),
  max_capacity INTEGER NOT NULL CHECK (max_capacity >= 5 AND max_capacity <= 1000),
  opening_date DATE NOT NULL,
  closing_date DATE NOT NULL CHECK (closing_date >= opening_date),
  description VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE artworks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(160) NOT NULL,
  artist_id UUID NOT NULL REFERENCES artists(id) ON DELETE RESTRICT,
  year INTEGER NOT NULL CHECK (year >= -5000 AND year <= 2100),
  medium VARCHAR(30) NOT NULL CHECK (medium IN ('painting', 'sculpture', 'photography', 'digital', 'print', 'ceramic', 'textile', 'mixed')),
  dimensions VARCHAR(120) NOT NULL DEFAULT '',
  on_display BOOLEAN NOT NULL DEFAULT FALSE,
  external_api_id INTEGER UNIQUE,
  image_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE exhibition_artworks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exhibition_id UUID NOT NULL REFERENCES exhibitions(id) ON DELETE RESTRICT,
  artwork_id UUID NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  gallery_room VARCHAR(60) NOT NULL DEFAULT 'Main Hall',
  curatorial_note VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_exhibition_artwork UNIQUE (exhibition_id, artwork_id),
  CONSTRAINT uq_exhibition_position UNIQUE (exhibition_id, position)
);

-- Bonus: persistent external API cache surviving server restarts
CREATE TABLE api_cache (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Case-insensitive uniqueness on exhibition catalog_code
CREATE UNIQUE INDEX idx_exhibitions_catalog_code_lower ON exhibitions (LOWER(catalog_code));

-- Indexes on all foreign keys
CREATE INDEX idx_artworks_artist_id ON artworks (artist_id);
CREATE INDEX idx_exhibition_artworks_exhibition_id ON exhibition_artworks (exhibition_id);
CREATE INDEX idx_exhibition_artworks_artwork_id ON exhibition_artworks (artwork_id);

-- Indexes on search, filter, and report columns
CREATE INDEX idx_exhibitions_title ON exhibitions (title);
CREATE INDEX idx_exhibitions_category ON exhibitions (category);
CREATE INDEX idx_exhibitions_opening_date ON exhibitions (opening_date);
CREATE INDEX idx_artworks_title ON artworks (title);
CREATE INDEX idx_api_cache_fetched_at ON api_cache (fetched_at);
