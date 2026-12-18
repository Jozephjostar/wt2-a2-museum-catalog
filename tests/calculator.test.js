import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateExhibitionCapacity } from '../lib/calculator.js';

test('calculateExhibitionCapacity computes visitors per slot, slots per day, and schedule', () => {
  const result = calculateExhibitionCapacity({
    areaSqm: 400,
    sqmPerVisitor: 4,
    openHours: 8,
    slotMinutes: 60
  });

  assert.equal(result.maxVisitorsPerSlot, 100);
  assert.equal(result.slotsPerDay, 8);
  assert.equal(result.dailyCapacity, 800);
  assert.equal(result.schedule.length, 8);
  assert.deepEqual(result.schedule[0], {
    slotNumber: 1,
    startTime: '10:00',
    endTime: '11:00',
    capacity: 100
  });
});

test('calculateExhibitionCapacity floors partial capacities and slots', () => {
  const result = calculateExhibitionCapacity({
    areaSqm: 255,
    sqmPerVisitor: 4,
    openHours: 5,
    slotMinutes: 45
  });

  assert.equal(result.maxVisitorsPerSlot, 63);
  assert.equal(result.slotsPerDay, 6);
  assert.equal(result.dailyCapacity, 378);
});

test('calculateExhibitionCapacity throws 400 ValidationError on invalid inputs', () => {
  assert.throws(
    () =>
      calculateExhibitionCapacity({
        areaSqm: 5,
        sqmPerVisitor: 0,
        openHours: 30,
        slotMinutes: 10.5
      }),
    (err) => err.status === 400 && err.fieldErrors.length === 4
  );
});
