import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../middlewares/validate.js';

const TEST_SCHEMA = {
  title: { type: 'string', required: true, min: 2, max: 50 },
  hallAreaSqm: { type: 'number', required: true, min: 20, max: 5000 },
  maxCapacity: { type: 'integer', required: true, min: 5, max: 1000 },
  openingDate: { type: 'date', required: true },
  category: { type: 'enum', required: true, values: ['painting', 'sculpture'] },
  description: { type: 'string', required: false, min: 0, max: 200 }
};

test('validate(schema) passes and populates req.validatedBody on valid input', () => {
  const middleware = validate(TEST_SCHEMA);
  const req = {
    body: {
      title: '  Modern Light  ',
      hallAreaSqm: '250.5',
      maxCapacity: '60',
      openingDate: '2026-11-01',
      category: 'painting',
      description: ''
    }
  };

  let nextErr = 'not-called';
  middleware(req, {}, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, undefined);
  assert.deepEqual(req.validatedBody, {
    title: 'Modern Light',
    hallAreaSqm: 250.5,
    maxCapacity: 60,
    openingDate: '2026-11-01',
    category: 'painting',
    description: ''
  });
});

test('validate(schema) collects all field errors and calls next(err) with status 400', () => {
  const middleware = validate(TEST_SCHEMA);
  const req = {
    body: {
      title: 'A',
      hallAreaSqm: '10',
      maxCapacity: '12.5',
      openingDate: '2026-02-30',
      category: 'unknown'
    }
  };

  let capturedErr = null;
  middleware(req, {}, (err) => {
    capturedErr = err;
  });

  assert.ok(capturedErr instanceof Error);
  assert.equal(capturedErr.status, 400);
  assert.equal(capturedErr.fieldErrors.length, 5);
  assert.deepEqual(
    capturedErr.fieldErrors.map((e) => e.field),
    ['title', 'hallAreaSqm', 'maxCapacity', 'openingDate', 'category']
  );
});
