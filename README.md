# Museum & Art Gallery Catalog — Assignment 2

**Student:** Nursultan Maratov (`253161`)  
**Domain:** Museum and Art Gallery Catalog  
**Calculator:** Exhibition Capacity & Time-Slot Scheduling (`lib/calculator.js`)  
**Stack:** Node.js, Express 5, EJS, JSON file storage (`fs/promises`)

## How to Run

```bash
npm install
npm test
npm start
```

For development with auto-reload:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Architecture (MVC + Service + Repository)

- `app.js` / `server.js` — Express app configuration is exported from `app.js` so tests can import it without opening a port; `server.js` calls `app.listen()`.
- `routes/` — Express routers (`pages.routes.js`, `exhibitions.routes.js`, `calculator.routes.js`, `api.routes.js`).
- `controllers/` — Shared HTTP handlers for server-rendered EJS pages and JSON API endpoints.
- `services/` — Business rules, filtering/sorting/pagination, and domain errors (no `req`, `res`, or HTTP status codes).
- `models/` — `exhibitions.repository.js` reads and writes `data/exhibitions.json` via `fs/promises`.
- `middlewares/` — Custom `logger`, `validate(schema)`, `loadExhibition`, `notFound`, and `errorHandler`.

### Middleware Order in `app.js`

1. Parsers & static files (`express.urlencoded`, `express.json`, `express.static`)
2. Custom request `logger`
3. Application routes (`/`, `/exhibitions`, `/calculator`, `/api`)
4. `notFound` (404 HTML or JSON)
5. `errorHandler` (400 / 404 / 409 / 500 HTML or JSON)

## Server-Rendered Pages

| Method | Path | Purpose | Success | Errors |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | Home page with domain overview & links | `200` | — |
| `GET` | `/exhibitions` | List with search (`?q=`), filter (`?category=`), sort (`?sort=&order=`), pagination (`?page=&limit=`) | `200` | `400` |
| `GET` | `/exhibitions/new` | Empty create form | `200` | — |
| `POST` | `/exhibitions` | Create exhibition (PRG) | `303` | `400`, `409` |
| `GET` | `/exhibitions/:id` | Exhibition details | `200` | `404` |
| `GET` | `/exhibitions/:id/edit` | Pre-filled edit form | `200` | `404` |
| `POST` | `/exhibitions/:id` | Update exhibition (PRG) | `303` | `400`, `404`, `409` |
| `POST` | `/exhibitions/:id/delete` | Delete exhibition | `303` | `404` |
| `GET` | `/calculator` | Exhibition capacity & slot schedule calculator | `200` | `400` |
| `GET` | `/about` | Student name, ID, variant, and domain | `200` | — |

## Read-Only JSON Endpoints

| Method | Path | Purpose | Success | Errors |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/exhibitions` | JSON array of exhibitions (supports `q`, `category`, `sort`, `order`, `page`, `limit`) | `200` | `400` |
| `GET` | `/api/exhibitions/:id` | Single exhibition JSON object | `200` | `404` |
| `GET` | `/api/calculate` | Exhibition capacity & slot schedule JSON | `200` | `400` |

## Business Rules (`services/exhibitions.service.js`)

1. **Unique Catalog Code (`409 Conflict`):** Each exhibition must have a unique `catalogCode` (case-insensitive). Creating or updating an exhibition with an existing `catalogCode` throws `DomainConflictError`, mapped to HTTP `409`.
2. **Valid Exhibition Dates (`400 Bad Request`):** `closingDate` must be on or after `openingDate`. Otherwise `DomainValidationError` is thrown and mapped to HTTP `400`.

## Testing

`npm test` runs 12 tests using `node:test` and `supertest`:
- `tests/calculator.test.js` — pure capacity & schedule calculator tests
- `tests/validate.test.js` — `validate(schema)` middleware unit tests
- `tests/api.test.js` — Supertest integration tests for JSON endpoints, 409 conflict, `/exhibitions/new` route order, and `<script>` XSS escaping

## Screenshots Checklist

> Capture and place screenshots in `docs/screenshots/` before submission:
> - `list-filters.png` (`GET /exhibitions` with active search/filter/sort)
> - `form-errors.png` (`POST /exhibitions` showing validation or 409 errors)
> - `details.png` (`GET /exhibitions/:id`)
> - `error-404.png` (`404` page)
> - `xss-test.png` (Exhibition created with `<script>alert(1)</script>` rendered safely as text)
