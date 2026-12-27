# AI Usage Disclosure

- **Assistant used:** Antigravity (Google DeepMind)
- **Scope of assistance:**
  - **Assignment 2:** Scaffolding the Express 5 MVC + Service + Repository architecture, Exhibition Capacity & Time-Slot Scheduling calculator (`lib/calculator.js`), custom middlewares, EJS views, and `node:test` + `supertest` suite.
  - **Assignment 3:** Designing the PostgreSQL relational schema (`db/schema.sql`) and seed data (`db/seed.sql`) for Variant 24 (Museum and Art Gallery Catalog), migrating repositories to parameterized `pg` queries, implementing the two-table curatorial placement transaction (`BEGIN`/`COMMIT`/`ROLLBACK` + `SELECT ... FOR UPDATE`), writing the `LEFT JOIN + GROUP BY` summary report, integrating the Art Institute of Chicago API client (`services/artic.client.js`) with in-memory + PostgreSQL `api_cache` caching, building the Postman collection/environment (`postman/`), and expanding the automated integration test suite.
- **Verification:** Ran `npm run db:setup`, executed all 13 automated tests (`npm test`) against PostgreSQL 18, and verified live REST API and Art Institute of Chicago endpoints locally.
