import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';

test('GET /api/exhibitions returns 200 and JSON array of seeded exhibitions', async () => {
  const res = await request(app).get('/api/exhibitions');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
  assert.ok(res.body.length >= 8);
});

test('GET /api/exhibitions supports search, category filter, and sort', async () => {
  const res = await request(app).get(
    '/api/exhibitions?q=impressionism&category=painting&sort=maxCapacity&order=desc'
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].catalogCode, 'EXH-101');
});

test('GET /api/exhibitions rejects invalid sort field with 400 JSON', async () => {
  const res = await request(app).get('/api/exhibitions?sort=invalidField');
  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'BadRequest');
});

test('GET /api/exhibitions/:id returns 200 for existing ID and 404 JSON for missing ID', async () => {
  const okRes = await request(app).get('/api/exhibitions/a1b2c3d4-1111-4000-8000-000000000001');
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.catalogCode, 'EXH-101');

  const notFoundRes = await request(app).get('/api/exhibitions/does-not-exist');
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.body.error, 'NotFound');
});

test('GET /api/calculate returns 200 JSON on valid query and 400 JSON on invalid query', async () => {
  const okRes = await request(app).get(
    '/api/calculate?areaSqm=400&sqmPerVisitor=4&openHours=8&slotMinutes=60'
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.dailyCapacity, 800);

  const badRes = await request(app).get('/api/calculate?areaSqm=2');
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.error, 'BadRequest');
});

test('GET /exhibitions/new renders form instead of treating "new" as an ID', async () => {
  const res = await request(app).get('/exhibitions/new');
  assert.equal(res.status, 200);
  assert.match(res.text, /New Exhibition/);
});

test('POST /exhibitions enforces unique catalogCode (409), escapes XSS, and supports delete', async () => {
  // 1. Duplicate catalogCode -> 409 Conflict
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
  assert.match(conflictRes.text, /already assigned/);

  // 2. Create with <script> in title -> 303 redirect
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

  // 3. Verify escaped output on details page
  const showRes = await request(app).get(location);
  assert.equal(showRes.status, 200);
  assert.ok(showRes.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!showRes.text.includes('<script>alert(1)</script>'));

  // 4. Clean up created test record
  const id = location.split('?')[0].split('/').pop();
  const deleteRes = await request(app).post(`/exhibitions/${id}/delete`);
  assert.equal(deleteRes.status, 303);
});
