# Museum & Art Gallery Catalog — Assignment 3 (PostgreSQL & External API)

**Student:** Nursultan Maratov (`253161`)  
**Variant 24:** Museum and Art Gallery Catalog  
**Stack:** Node.js, Express 5, PostgreSQL 18 (`pg`), EJS, Art Institute of Chicago API  
**Branch / Tag:** `a3` / `a3-final`

---

## 1. Setup on a Clean Database

```bash
npm install
cp .env.example .env
# Edit .env and set DATABASE_URL to your PostgreSQL database
npm run db:setup
npm start
```

Verify all automated integration and unit tests:

```bash
npm test
```

Open `http://localhost:3000` for the A2 server-rendered pages, or import the Postman files from `postman/` to test all JSON API endpoints.

### Environment Variables (`.env.example`)

| Variable | Purpose | Example |
| :--- | :--- | :--- |
| `PORT` | HTTP server port | `3000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgres://postgres:changeme@localhost:5432/museum_catalog` |
| `EXTERNAL_API_BASE_URL` | Art Institute of Chicago API base URL | `https://api.artic.edu/api/v1` |
| `EXTERNAL_API_TIMEOUT_MS` | Fetch timeout (`AbortSignal.timeout`) | `5000` |
| `EXTERNAL_API_KEY` | Optional API key header (not required by AIC) | `not-required-for-artic-public-api` |

---

## 2. Database Design & ER Diagram (R1 & R2)

The relational schema models **1:N** (`artists` → `artworks`) and **M:N** (`exhibitions` ↔ `artworks` via `exhibition_artworks` with `position`), plus a bonus persistent `api_cache` table.

```mermaid
erDiagram
    artists {
        uuid id PK
        varchar full_name UK
        varchar nationality
        integer birth_year
        integer death_year
        text biography
        timestamptz created_at
    }

    artworks {
        uuid id PK
        varchar inventory_code UK
        varchar title
        uuid artist_id FK
        integer year
        varchar medium
        varchar dimensions
        boolean on_display
        integer external_api_id UK
        text image_url
        timestamptz created_at
    }

    exhibitions {
        uuid id PK
        varchar catalog_code UK
        varchar title
        varchar curator
        varchar category
        varchar status
        numeric hall_area_sqm
        integer max_capacity
        date opening_date
        date closing_date
        varchar description
        timestamptz created_at
        timestamptz updated_at
    }

    exhibition_artworks {
        uuid id PK
        uuid exhibition_id FK
        uuid artwork_id FK
        integer position
        varchar gallery_room
        varchar curatorial_note
        timestamptz created_at
    }

    api_cache {
        text key PK
        jsonb payload
        timestamptz fetched_at
    }

    artists ||--o{ artworks : "1:N creates"
    exhibitions ||--o{ exhibition_artworks : "1:N hosts"
    artworks ||--o{ exhibition_artworks : "1:N placed in"
```

### `ON DELETE` Policy Choices & Justifications

| Foreign Key | Action | Justification |
| :--- | :--- | :--- |
| `artworks.artist_id → artists(id)` | `ON DELETE RESTRICT` | Protects artwork provenance: an artist cannot be deleted while cataloged artworks still reference them. |
| `exhibition_artworks.exhibition_id → exhibitions(id)` | `ON DELETE RESTRICT` | Protects active curatorial lineups: an exhibition with assigned artworks cannot be deleted until artworks are removed, triggering HTTP `409 Conflict` when attempted. |
| `exhibition_artworks.artwork_id → artworks(id)` | `ON DELETE CASCADE` | If an artwork is permanently deaccessioned from the museum catalog, its wall-placement rows in `exhibition_artworks` are automatically removed without leaving orphaned links. |

### Key Constraints & Indexes (`db/schema.sql`)

- **CHECK constraints (9 total):**
  - `exhibitions`: `closing_date >= opening_date`, `hall_area_sqm BETWEEN 20 AND 5000`, `max_capacity BETWEEN 5 AND 1000`, `category IN (...)`, `status IN (...)`.
  - `artworks`: `year BETWEEN -5000 AND 2100` (negative years represent BCE works), `medium IN (...)`.
  - `exhibition_artworks`: `position >= 1`.
  - `artists`: `death_year IS NULL OR birth_year IS NULL OR death_year >= birth_year`.
- **UNIQUE constraints:** `exhibitions.catalog_code` (plus case-insensitive `LOWER(catalog_code)` index), `artists.full_name`, `artworks.inventory_code`, `artworks.external_api_id`, `(exhibition_id, artwork_id)`, and `(exhibition_id, position)`.
- **Indexes:** Every foreign key (`artist_id`, `exhibition_id`, `artwork_id`), search/filter columns (`exhibitions.title`, `exhibitions.category`, `exhibitions.opening_date`, `artworks.title`), and `api_cache.fetched_at`.

---

## 3. Why `pg` (`node-postgres`) Instead of an ORM (R3)

This project uses **`pg` (`node-postgres`)** with a single shared `Pool` (`db/pool.js`, gracefully closed on `SIGINT`/`SIGTERM` in `server.js`) and strict parameterized queries (`$1, $2, ...`) instead of Sequelize because:
1. **Explicit SQL control:** Single-query `LEFT JOIN` detail loading, `SELECT ... FOR UPDATE` row locking in transactions, and fan-out-safe `LEFT JOIN + GROUP BY` analytics are transparent and exact.
2. **Defense clarity & performance:** Every SQL statement executed against PostgreSQL is directly readable without hidden ORM query generation or N+1 surprises.
3. **SQL injection prevention:** All user values are bound as query parameters (`$1, $2, ...`); `ORDER BY` column names and directions are strictly mapped through a server-side whitelist (`SORT_COLUMN_WHITELIST`).

### Controller Changes Since A2 (R4)

`controllers/exhibitions.controller.js` kept all A2 EJS routes working unchanged on top of PostgreSQL and was extended to:
- Return `{ data, meta: { page, limit, total } }` on `GET /api/exhibitions` (matching R5 pagination spec).
- Support JSON responses for `POST` (`201` + `Location` header), `PUT` (`200`), and `DELETE` (`204`) under `/api/exhibitions`.

### PostgreSQL Error Mapping (`middlewares/error-handler.js`)

Raw PostgreSQL messages are logged on the server only and never leaked to clients:

| PostgreSQL Code | Meaning | HTTP Status |
| :--- | :--- | :--- |
| `23505` | Unique constraint violation | `409 Conflict` |
| `23001` / `23503` (on `DELETE`) | Referenced row (`ON DELETE RESTRICT` / FK) | `409 Conflict` |
| `23503` (on `POST`/`PUT`) | Unknown foreign key reference | `400 Bad Request` |
| `23514` | Check constraint violation | `400 Bad Request` |
| `22P02` | Invalid input syntax (e.g., malformed UUID) | `400 Bad Request` |

---

## 4. API Endpoints (R5)

### JSON API

| Method | Path | Body / Query Params | Success | Errors |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/exhibitions` | `q`, `category`, `sort`, `order`, `page`, `limit` (≤ 50) | `200`, `{ data: [...], meta: { page, limit, total } }` | `400` |
| `GET` | `/api/exhibitions/:id` | optional `?include=external` | `200`, exhibition with `artworks[]` (single `LEFT JOIN`) + optional `externalEnrichment` | `400`, `404`, `502`, `504` |
| `POST` | `/api/exhibitions` | JSON exhibition body | `201`, created row + `Location: /api/exhibitions/<id>` | `400`, `409` |
| `PUT` | `/api/exhibitions/:id` | JSON all editable fields | `200`, updated row | `400`, `404`, `409` |
| `DELETE` | `/api/exhibitions/:id` | — | `204` (empty body) | `400`, `404`, `409` |
| `GET` | `/api/exhibitions/:id/artworks` | optional `medium`, `onDisplay` | `200`, ordered array of artworks | `400`, `404` |
| `POST` | `/api/exhibitions/:id/artworks` | `{ artworkId, position, galleryRoom, curatorialNote }` | `201`, placement + updated artwork (**R6 transaction**) | `400`, `404`, `409` |
| `GET` | `/api/reports/exhibitions-summary` | optional `from=YYYY-MM-DD`, `to=YYYY-MM-DD` | `200`, `{ filters, rows }` (**R7 report**) | `400` |
| `GET` | `/api/external/artic` | `q` (search, optional `limit` 1–10) or `id` (artwork ID) | `200`, cleaned JSON (**R8 external API**) | `400`, `404`, `502`, `504` |
| `GET` | `/api/artworks` | optional `q`, `medium`, `onDisplay` | `200`, array of catalog artworks | `400` |
| `POST` | `/api/artworks` | JSON artwork body (optional `externalApiId` enrichment) | `201`, created artwork + `Location` | `400`, `404`, `409`, `502`, `504` |
| `GET` | `/api/artists` | — | `200`, array of artists | — |
| `GET` | `/api/calculate` | `areaSqm`, `sqmPerVisitor`, `openHours`, `slotMinutes` | `200`, capacity & slot schedule (A1/A2) | `400` |

### Server-Rendered Pages (A2 — Preserved on PostgreSQL)

- `GET /`, `GET /about`, `GET /calculator`
- `GET /exhibitions`, `GET /exhibitions/new`, `POST /exhibitions`
- `GET /exhibitions/:id` (now also displays curated artworks & Art Institute reference), `GET /exhibitions/:id/edit`, `POST /exhibitions/:id`, `POST /exhibitions/:id/delete`

---

## 5. Two-Table ACID Transaction (R6)

**Endpoint:** `POST /api/exhibitions/:id/artworks` (`models/artworks.repository.js` → `placeArtworkInExhibitionTx`)

Runs inside an explicit `BEGIN ... COMMIT / ROLLBACK` block on a single `pg` client:
1. Locks the target exhibition row (`SELECT ... FROM exhibitions WHERE id = $1 FOR UPDATE`) and rejects closed exhibitions.
2. Locks the target artwork row (`SELECT ... FROM artworks WHERE id = $1 FOR UPDATE`).
3. **Statement 1 (`artworks` table):** `UPDATE artworks SET on_display = TRUE WHERE id = $1`.
4. **Statement 2 (`exhibition_artworks` table):** `INSERT INTO exhibition_artworks (exhibition_id, artwork_id, position, gallery_room, curatorial_note) VALUES (...)`.
5. Commits only if both statements succeed; otherwise executes `ROLLBACK`.

**Rollback demonstration:** Submitting an unplaced storage artwork (`ART-010`, `on_display = false`) with an already-occupied `position: 1` causes Statement 2 to fail with PostgreSQL `23505` (`uq_exhibition_position`), rolling back Statement 1 so `ART-010` remains `on_display = false` and no placement row is saved.

---

## 6. Report Query SQL (R7)

**Endpoint:** `GET /api/reports/exhibitions-summary?from=2026-01-01&to=2027-12-31` (`models/reports.repository.js`)

```sql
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
ORDER BY artworks_placed DESC, e.category ASC;
```

**Why `LEFT JOIN`?** Using `LEFT JOIN` ensures exhibition categories with `0` currently placed artworks (such as `digital`) remain visible in the summary report with `artworks_placed = 0`, whereas an `INNER JOIN` would silently drop them. Aggregating `exhibition_artworks` in the subquery also avoids join fan-out distortion on `SUM(e.max_capacity)` and `AVG(e.hall_area_sqm)`.

---

## 7. External API Integration & Persistent Cache (R8 + Bonus)

- **Provider:** [Art Institute of Chicago API](https://api.artic.edu/docs/) (`https://api.artic.edu/api/v1`, public no-key API; base URL and timeout configured in `.env`).
- **Client:** `services/artic.client.js` using Node global `fetch` with `AbortSignal.timeout(5000)`. Never called from the browser.
- **Error mapping:**
  - Invalid `q` / `id` → `400 Bad Request` before calling the upstream API.
  - Upstream `404` or empty search result → `404 Not Found`.
  - Upstream `5xx`, network error, or invalid JSON → `502 Bad Gateway`.
  - Request exceeds timeout → `504 Gateway Timeout`.
- **Cleaned Response Fields (10 fields total, ≤ 10):**
  1. `externalId`
  2. `title`
  3. `artist`
  4. `year`
  5. `dateDisplay`
  6. `medium`
  7. `origin`
  8. `imageUrl` *(computed on server from IIIF base URL + `image_id`)*
  9. `ageYears` *(computed on server: `currentYear - year`)*
  10. `eraLabel` *(computed on server, e.g., `"20th century CE"` or `"2nd century BCE"`)*
- **Domain Enrichment:**
  - **On read:** `GET /api/exhibitions/:id?include=external` and the exhibition details page (`GET /exhibitions/:id`) enrich exhibitions with Art Institute of Chicago artwork metadata and imagery.
  - **On create:** `POST /api/artworks` with `externalApiId` automatically fills `imageUrl` from the Art Institute API.
- **Caching (10-minute TTL + Bonus Persistent Cache):**
  - **L1:** In-memory `Map` (`cacheStatus: "HIT_MEMORY"`).
  - **L2 (Bonus +0.5):** PostgreSQL table `api_cache (key text primary key, payload jsonb, fetched_at timestamptz)` (`cacheStatus: "HIT_DB"`), surviving server restarts.

---

## 8. Postman Collection (R9)

Import both files from `postman/`:
- `postman/museum-gallery-catalog.postman_collection.json`
- `postman/museum-gallery-catalog.postman_environment.json`

The collection covers every R5 endpoint (with `pm.test` status + shape assertions, saving `createdExhibitionId` in a collection variable and reusing it in `PUT`, `GET /artworks`, and `DELETE`) plus **8 negative tests** (`400` validation, `400` bad UUID, `404` not found, `409` duplicate `catalogCode`, `409` delete referenced exhibition, `409` transaction rollback, `400` external API input validation, and `502`/`504` upstream failure test).

To test the `502` / `504` request in Postman:
- **502 Bad Gateway:** set `EXTERNAL_API_BASE_URL=http://127.0.0.1:1/invalid` in `.env`, restart server, and run the 502/504 request.
- **504 Gateway Timeout:** set `EXTERNAL_API_TIMEOUT_MS=1` in `.env`, restart server, and run the 502/504 request.
