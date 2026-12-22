// Checks when the next reminder is due (js/reminders.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextReminder } from '../js/reminders.js';

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const log = (...keys) => Object.fromEntries(keys.map((k) => [k, { moods: ['Happy'] }]));
const next = (over) => {
  const ms = nextReminder({ days: {}, time: '20:00', every: 1, since: '2026-12-01', now: at(2026, 12, 22, 12), ...over });
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

test('every day: tonight if today is not logged', () => assert.equal(next({}), '12/22 20:00'));
test('every day: tomorrow once today is logged', () => assert.equal(next({ days: log('2026-12-22') }), '12/23 20:00'));
test('every day: tomorrow once the time has passed', () => {
  assert.equal(next({ now: at(2026, 12, 22, 20, 0) }), '12/23 20:00');
  assert.equal(next({ now: at(2026, 12, 22, 19, 59) }), '12/22 20:00');
});
test('every day: removing a log brings tonight back', () => assert.equal(next({ days: log('2026-12-21') }), '12/22 20:00'));
test('over new year', () => assert.equal(next({ now: at(2026, 12, 31, 23) }), '1/1 20:00'));
test('keeps her clock time when the clocks change', () => {
  assert.equal(next({ now: at(2027, 3, 27, 21), time: '20:30' }), '3/28 20:30');
  assert.equal(next({ now: at(2026, 10, 24, 21), time: '20:30' }), '10/25 20:30');
});

test('3 missed days: on the third evening without a log', () => {
  assert.equal(next({ every: 3, days: log('2026-12-22') }), '12/25 20:00');
  assert.equal(next({ every: 3, days: log('2026-12-19') }), '12/22 20:00');
});
test('3 missed days: every 3 days after that', () =>
  assert.equal(next({ every: 3, days: log('2026-12-18') }), '12/24 20:00'));
test('3 missed days: counts from the day she turned it on, not from an old log', () => {
  assert.equal(next({ every: 3, since: '2026-12-22', days: log('2026-11-01') }), '12/24 20:00');
  assert.equal(next({ every: 3, since: '2026-12-22', days: log('2026-12-22') }), '12/25 20:00');
});
test('3 missed days: days the app filled in at setup are not logs', () =>
  assert.equal(next({ every: 3, since: '2026-12-20', days: { '2026-12-21': { period: true, estimated: true } } }), '12/22 20:00'));
