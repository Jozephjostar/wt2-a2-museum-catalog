import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../app.js';
import pool, { closePool } from '../db/pool.js';
import { clearMemoryCache } from '../services/artic.client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEEDED_EXHIBITION_ID = 'a1b2c3d4-1111-4000-8000-000000000001';
const MISSING_UUID = '00000000-0000-4000-8000-000000000999';
const STORAGE_ARTWORK_ID = 'c1b2c3d4-3333-4000-8000-000000000009'; // Nighthawks (on_display=false)
const ROLLBACK_ARTWORK_ID = 'c1b2c3d4-3333-4000-8000-000000000010'; // Alatau Study (on_display=false)

before(async () => {
  const schemaSql = await readFile(path.join(__dirname, '../db/schema.sql'), 'utf8');
  const seedSql = await readFile(path.join(__dirname, '../db/seed.sql'), 'utf8');
  await pool.query(schemaSql);
  await pool.query(seedSql);
  clearMemoryCache();
});

after(async () => {
  await closePool();
});

test('GET /api/exhibitions returns 200 with { data, meta } and supports search, filter, sort, pagination', async () => {
  const res = await request(app).get(
    '/api/exhibitions?q=impressionism&category=painting&sort=maxCapacity&order=desc&page=1&limit=5'
  );
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].catalogCode, 'EXH-101');
  assert.deepEqual(res.body.meta, { page: 1, limit: 5, total: 1 });
});

test('GET /api/exhibitions rejects invalid sort field and limit > 50 with 400 JSON', async () => {
  const badSort = await request(app).get('/api/exhibitions?sort=invalidField');
  assert.equal(badSort.status, 400);
  assert.equal(badSort.body.error, 'BadRequest');

  const badLimit = await request(app).get('/api/exhibitions?limit=100');
  assert.equal(badLimit.status, 400);
  assert.equal(badLimit.body.error, 'BadRequest');
});

test('GET /api/exhibitions/:id returns related artworks via JOIN, 404 for missing UUID, and 400 for bad UUID (22P02)', async () => {
  const okRes = await request(app).get(`/api/exhibitions/${SEEDED_EXHIBITION_ID}`);
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.catalogCode, 'EXH-101');
  assert.ok(Array.isArray(okRes.body.artworks));
  assert.equal(okRes.body.artworks.length, 4);
  assert.equal(okRes.body.artworks[0].position, 1);
  assert.equal(okRes.body.artworks[0].artist.fullName, 'Claude Monet');

  const notFoundRes = await request(app).get(`/api/exhibitions/${MISSING_UUID}`);
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.body.error, 'NotFound');

  const badUuidRes = await request(app).get('/api/exhibitions/not-a-valid-uuid');
  assert.equal(badUuidRes.status, 400);
  assert.equal(badUuidRes.body.error, 'BadRequest');
  assert.ok(!badUuidRes.body.message.includes('invalid input syntax for type uuid'));
});

test('POST, PUT, DELETE /api/exhibitions full CRUD lifecycle + Location header + 409 conflict checks', async () => {
  // Duplicate catalogCode -> PG 23505 -> 409 Conflict
  const dupRes = await request(app).post('/api/exhibitions').send({
    catalogCode: 'EXH-101',
    title: 'Duplicate Code',
    curator: 'Tester',
    category: 'painting',
    status: 'upcoming',
    hallAreaSqm: 200,
    maxCapacity: 40,
    openingDate: '2027-01-01',
    closingDate: '2027-02-01'
  });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.body.error, 'Conflict');

  // Delete referenced exhibition -> PG 23503 ON DELETE RESTRICT -> 409 Conflict
  const restrictRes = await request(app).delete(`/api/exhibitions/${SEEDED_EXHIBITION_ID}`);
  assert.equal(restrictRes.status, 409);
  assert.equal(restrictRes.body.error, 'Conflict');

  // Create -> 201 + Location header
  const createRes = await request(app).post('/api/exhibitions').send({
    catalogCode: 'EXH-TEST-501',
    title: 'Contemporary Kazakh Sculpture',
    curator: 'Nursultan Maratov',
    category: 'sculpture',
    status: 'upcoming',
    hallAreaSqm: 310,
    maxCapacity: 60,
    openingDate: '2027-03-01',
    closingDate: '2027-06-01',
    description: 'Integration test exhibition.'
  });
  assert.equal(createRes.status, 201);
  assert.equal(createRes.headers.location, `/api/exhibitions/${createRes.body.id}`);

  const createdId = createRes.body.id;

  // Update -> 200
  const updateRes = await request(app).put(`/api/exhibitions/${createdId}`).send({
    catalogCode: 'EXH-TEST-501',
    title: 'Contemporary Kazakh Sculpture (Updated)',
    curator: 'Nursultan Maratov',
    category: 'sculpture',
    status: 'open',
    hallAreaSqm: 340,
    maxCapacity: 80,
    openingDate: '2027-03-01',
    closingDate: '2027-07-01',
    description: 'Updated description.'
  });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.title, 'Contemporary Kazakh Sculpture (Updated)');
  assert.equal(updateRes.body.maxCapacity, 80);

  // Delete -> 204
  const deleteRes = await request(app).delete(`/api/exhibitions/${createdId}`);
  assert.equal(deleteRes.status, 204);

  // Confirm deleted -> 404
  const afterDelete = await request(app).get(`/api/exhibitions/${createdId}`);
  assert.equal(afterDelete.status, 404);
});

test('R6 Transaction: POST /api/exhibitions/:id/artworks commits both tables on success and rolls back on failure', async () => {
  // 1. Verify ROLLBACK artwork starts with onDisplay = false
  const beforeRollback = await request(app).get(`/api/artworks/${ROLLBACK_ARTWORK_ID}`);
  assert.equal(beforeRollback.status, 200);
  assert.equal(beforeRollback.body.onDisplay, false);

  // 2. Attempt placement at already-occupied position 1 -> statement 2 fails (23505) -> ROLLBACK
  const failedTx = await request(app)
    .post(`/api/exhibitions/${SEEDED_EXHIBITION_ID}/artworks`)
    .send({
      artworkId: ROLLBACK_ARTWORK_ID,
      position: 1,
      galleryRoom: 'East Wing A'
    });
  assert.equal(failedTx.status, 409);
  assert.equal(failedTx.body.error, 'Conflict');

  // 3. Prove statement 1 (UPDATE artworks SET on_display = TRUE) was completely rolled back!
  const afterRollback = await request(app).get(`/api/artworks/${ROLLBACK_ARTWORK_ID}`);
  assert.equal(afterRollback.status, 200);
  assert.equal(afterRollback.body.onDisplay, false);

  // 4. Positive transaction: place STORAGE_ARTWORK_ID at free position 5
  const okTx = await request(app)
    .post(`/api/exhibitions/${SEEDED_EXHIBITION_ID}/artworks`)
    .send({
      artworkId: STORAGE_ARTWORK_ID,
      position: 5,
      galleryRoom: 'West Wing C',
      curatorialNote: 'Spotlight installation.'
    });
  assert.equal(okTx.status, 201);
  assert.equal(okTx.body.position, 5);
  assert.equal(okTx.body.artwork.onDisplay, true);

  // 5. Verify child endpoint GET /api/exhibitions/:id/artworks returns the newly placed artwork
  const listChildren = await request(app).get(`/api/exhibitions/${SEEDED_EXHIBITION_ID}/artworks`);
  assert.equal(listChildren.status, 200);
  assert.equal(listChildren.body.length, 5);
  assert.equal(listChildren.body[4].id, STORAGE_ARTWORK_ID);
});

test('R7 Report: GET /api/reports/exhibitions-summary returns JOIN+GROUP BY aggregates and validates dates', async () => {
  const res = await request(app).get(
    '/api/reports/exhibitions-summary?from=2026-01-01&to=2027-12-31'
  );
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.rows));
  assert.ok(res.body.rows.length >= 5);

  const paintingRow = res.body.rows.find((r) => r.category === 'painting');
  assert.ok(paintingRow);
  assert.equal(paintingRow.exhibitionsCount, 2);
  assert.equal(paintingRow.totalSlotCapacity, 150);

  // LEFT JOIN keeps digital category even though it has 0 placed artworks
  const digitalRow = res.body.rows.find((r) => r.category === 'digital');
  assert.ok(digitalRow);
  assert.equal(digitalRow.artworksPlaced, 0);

  // Invalid date range -> 400
  const badRange = await request(app).get(
    '/api/reports/exhibitions-summary?from=2027-05-01&to=2026-01-01'
  );
  assert.equal(badRange.status, 400);
  assert.equal(badRange.body.error, 'BadRequest');
});

test('R8 External API: maps 400/404/502/504, cleans fields (<=10), and uses memory + DB api_cache', async () => {
  // 1. Invalid input -> 400 before calling upstream
  const missingParam = await request(app).get('/api/external/artic');
  assert.equal(missingParam.status, 400);
  assert.equal(missingParam.body.error, 'BadRequest');

  // Spin up local mock upstream server to deterministically test 200, caching, 404, 502, and 504
  let upstreamHits = 0;
  const mockServer = http.createServer((req, res) => {
    upstreamHits += 1;
    if (req.url.includes('/artworks/16568')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        data: {
          id: 16568,
          title: 'Water Lilies',
          artist_title: 'Claude Monet',
          date_start: 1906,
          date_display: '1906',
          medium_display: 'Oil on canvas',
          place_of_origin: 'France',
          image_id: '3c27b499-af56-f0d5-93b5-a7f2f1ad5813',
          extra_unused_field_1: 'should be stripped',
          extra_unused_field_2: 'should be stripped'
        },
        config: { iiif_url: 'https://www.artic.edu/iiif/2' }
      }));
      return;
    }
    if (req.url.includes('/artworks/999999')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 404, error: 'Not found' }));
      return;
    }
    if (req.url.includes('/artworks/500000')) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Upstream unavailable' }));
      return;
    }
    if (req.url.includes('/artworks/502000')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('NOT_VALID_JSON{{{');
      return;
    }
    if (req.url.includes('/artworks/504000')) {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{}');
        }
      }, 400);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const origBase = process.env.EXTERNAL_API_BASE_URL;
  const origTimeout = process.env.EXTERNAL_API_TIMEOUT_MS;
  process.env.EXTERNAL_API_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.EXTERNAL_API_TIMEOUT_MS = '120';

  try {
    // 2. First call -> MISS, cleaned fields <= 10, computed ageYears & eraLabel
    const first = await request(app).get('/api/external/artic?id=16568');
    assert.equal(first.status, 200);
    assert.equal(first.body.cacheStatus, 'MISS');
    assert.ok(Object.keys(first.body.artwork).length <= 10);
    assert.equal(first.body.artwork.eraLabel, '20th century CE');
    assert.ok(typeof first.body.artwork.ageYears === 'number' && first.body.artwork.ageYears > 100);
    assert.equal(upstreamHits, 1);

    // 3. Second call -> HIT_MEMORY without calling upstream again
    const second = await request(app).get('/api/external/artic?id=16568');
    assert.equal(second.status, 200);
    assert.equal(second.body.cacheStatus, 'HIT_MEMORY');
    assert.equal(upstreamHits, 1);

    // 4. Simulate server restart by clearing in-memory Map -> HIT_DB from PostgreSQL api_cache!
    clearMemoryCache();
    const third = await request(app).get('/api/external/artic?id=16568');
    assert.equal(third.status, 200);
    assert.equal(third.body.cacheStatus, 'HIT_DB');
    assert.equal(upstreamHits, 1);

    // 5. Upstream 404 -> 404
    const notFound = await request(app).get('/api/external/artic?id=999999');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.error, 'NotFound');

    // 6. Upstream 5xx -> 502 Bad Gateway
    const upstream5xx = await request(app).get('/api/external/artic?id=500000');
    assert.equal(upstream5xx.status, 502);
    assert.equal(upstream5xx.body.error, 'BadGateway');

    // 7. Upstream invalid JSON -> 502 Bad Gateway
    const badJson = await request(app).get('/api/external/artic?id=502000');
    assert.equal(badJson.status, 502);
    assert.equal(badJson.body.error, 'BadGateway');

    // 8. Upstream timeout -> 504 Gateway Timeout
    const timedOut = await request(app).get('/api/external/artic?id=504000');
    assert.equal(timedOut.status, 504);
    assert.equal(timedOut.body.error, 'GatewayTimeout');
  } finally {
    process.env.EXTERNAL_API_BASE_URL = origBase;
    process.env.EXTERNAL_API_TIMEOUT_MS = origTimeout;
    clearMemoryCache();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('A2 compatibility: EJS pages, calculator API, 409 form conflict, and XSS escaping keep working', async () => {
  const calcRes = await request(app).get(
    '/api/calculate?areaSqm=400&sqmPerVisitor=4&openHours=8&slotMinutes=60'
  );
  assert.equal(calcRes.status, 200);
  assert.equal(calcRes.body.dailyCapacity, 800);

  const newFormRes = await request(app).get('/exhibitions/new');
  assert.equal(newFormRes.status, 200);
  assert.match(newFormRes.text, /New Exhibition/);

  // Duplicate catalogCode via HTML form -> 409 re-rendered form
  const conflictRes = await request(app)
    .post('/exhibitions')
    .type('form')
    .send({
      catalogCode: 'EXH-101',
      title: 'Duplicate Code Test',
      curator: 'Tester',
      category: 'painting',
      status: 'upcoming',
      hallAreaSqm: 100,
      maxCapacity: 20,
      openingDate: '2027-01-01',
      closingDate: '2027-02-01'
    });
  assert.equal(conflictRes.status, 409);
  assert.match(conflictRes.text, /already exists/);

  // Create with <script> in title -> 303 redirect -> escaped on details page -> delete
  const createRes = await request(app)
    .post('/exhibitions')
    .type('form')
    .send({
      catalogCode: 'EXH-XSS-999',
      title: '<script>alert(1)</script>',
      curator: 'XSS Tester',
      category: 'digital',
      status: 'upcoming',
      hallAreaSqm: 120,
      maxCapacity: 30,
      openingDate: '2027-01-01',
      closingDate: '2027-02-01'
    });
  assert.equal(createRes.status, 303);
  const location = createRes.headers.location;
  assert.ok(location.startsWith('/exhibitions/'));

  const showRes = await request(app).get(location);
  assert.equal(showRes.status, 200);
  assert.ok(showRes.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!showRes.text.includes('<script>alert(1)</script>'));

  const id = location.split('?')[0].split('/').pop();
  const deleteRes = await request(app).post(`/exhibitions/${id}/delete`);
  assert.equal(deleteRes.status, 303);
});
