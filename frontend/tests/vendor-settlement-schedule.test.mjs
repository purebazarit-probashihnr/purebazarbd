import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { cutoffDateErrors, settlementPeriods } = require(
  '../src/components/settings/vendor-settlement-schedule.cjs',
);

test('allows legacy empty cut-off configuration and validates full cycle schedules', () => {
  assert.deepEqual(cutoffDateErrors(1, []), []);
  assert.deepEqual(cutoffDateErrors(3, [1, 11, 21]), ['', '', '']);
  assert.equal(cutoffDateErrors(3, [1, '', 21])[1], 'Enter a whole cut-off day from 1 to 31.');
  assert.equal(cutoffDateErrors(3, [1, 20, 20])[2], 'Each cut-off date must be greater than the previous date.');
  assert.equal(cutoffDateErrors(4, [1, 8, 16])[3], 'Enter a whole cut-off day from 1 to 31.');
  assert.equal(cutoffDateErrors(2, [1.5, 16])[0], 'Enter a whole cut-off day from 1 to 31.');
  assert.equal(cutoffDateErrors(2, [1, 32])[1], 'Enter a whole cut-off day from 1 to 31.');
});

test('previews each scheduled period through month-end', () => {
  assert.deepEqual(settlementPeriods(3, [1, 11, 21]), [
    { cycle: 1, startDay: 1, endDay: 10 },
    { cycle: 2, startDay: 11, endDay: 20 },
    { cycle: 3, startDay: 21, endDay: 31 },
  ]);
  assert.deepEqual(settlementPeriods(4, [1, 8, 16, 24]), [
    { cycle: 1, startDay: 1, endDay: 7 },
    { cycle: 2, startDay: 8, endDay: 15 },
    { cycle: 3, startDay: 16, endDay: 23 },
    { cycle: 4, startDay: 24, endDay: 31 },
  ]);
});
