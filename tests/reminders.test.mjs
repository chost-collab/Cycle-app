// Checks when the next reminder is due (js/reminders.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../js/reminders.js';

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const log = (...keys) => Object.fromEntries(keys.map((k) => [k, { moods: ['Happy'] }]));
const show = (ms) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const run = (over) => plan({ days: {}, time: '20:00', when: 'day', gap: 3, lead: 1, during: true, since: '2026-12-01', now: at(2026, 12, 22, 12), ...over });
const next = (over) => {
  const { times, every } = run(over);
  assert.equal(times.length, 1);
  assert.equal(every, over.when === 'miss' ? over.gap || 3 : 1);
  return show(times[0]);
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
  assert.equal(next({ when: 'miss', days: log('2026-12-22') }), '12/25 20:00');
  assert.equal(next({ when: 'miss', days: log('2026-12-19') }), '12/22 20:00');
});
test('3 missed days: every 3 days after that', () =>
  assert.equal(next({ when: 'miss', days: log('2026-12-18') }), '12/24 20:00'));
test('3 missed days: counts from the day she turned it on, not from an old log', () => {
  assert.equal(next({ when: 'miss', since: '2026-12-22', days: log('2026-11-01') }), '12/24 20:00');
  assert.equal(next({ when: 'miss', since: '2026-12-22', days: log('2026-12-22') }), '12/25 20:00');
});
test('3 missed days: days the app filled in at setup are not logs', () =>
  assert.equal(next({ when: 'miss', since: '2026-12-20', days: { '2026-12-21': { period: true, estimated: true } } }), '12/22 20:00'));
test('other gaps', () => {
  assert.equal(next({ when: 'miss', gap: 2, days: log('2026-12-22') }), '12/24 20:00');
  assert.equal(next({ when: 'miss', gap: 7, days: log('2026-12-22') }), '12/29 20:00');
  assert.equal(next({ when: 'miss', gap: 5, days: log('2026-12-10') }), '12/25 20:00');
});

// ---------- When my period is due ----------

const settings = { cycleLength: 28, periodLength: 5 };
const period = (start, n) => {
  const [y, m, d] = start.split('-').map(Number);
  return Object.fromEntries(Array.from({ length: n }, (_, i) => {
    const x = at(y, m, d + i, 12);
    return [`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, { period: true, flow: 'Medium' }];
  }));
};
const due = (over) => {
  const { times, every } = run({ when: 'due', settings, ...over });
  assert.equal(every, 0);
  return times.map((t) => show(t).split(' ')[0]).join(' ');
};
// Last period 24-28 Nov, so the next is due 22 Dec
const NOV = period('2026-11-24', 5);

test('period due: from the day before until a week after', () =>
  assert.equal(due({ days: NOV, now: at(2026, 12, 10) }), '12/21 12/22 12/23 12/24 12/25 12/26 12/27 12/28 12/29'));
test('period due: start on the day, or 2 days before', () => {
  assert.match(due({ days: NOV, now: at(2026, 12, 10), lead: 0 }), /^12\/22 /);
  assert.match(due({ days: NOV, now: at(2026, 12, 10), lead: 2 }), /^12\/20 /);
});
test('period due: skips days logged without a period', () =>
  assert.match(due({ days: { ...NOV, ...log('2026-12-22') }, now: at(2026, 12, 22, 12) }), /^12\/23 /));
test('period due: once it is logged, the rest of the period and then the next one', () => {
  const days = { ...NOV, ...period('2026-12-22', 1) };
  assert.match(due({ days }), /^12\/23 12\/24 12\/25 12\/26 1\/18 1\/19 /);
  assert.match(due({ days, during: false }), /^1\/18 1\/19 /);
});
test('period due: a longer period than usual still gets the day after the last logged one', () =>
  assert.match(due({ days: { ...NOV, ...period('2026-12-16', 7) } }), /^12\/23 1\//));
test('period due: a day logged with no bleeding ends the reminders for that period', () =>
  assert.match(due({ days: { ...NOV, ...period('2026-12-20', 2), ...log('2026-12-22') } }), /^1\//));
test('period due: a period that went by without a log moves on to the next', () =>
  assert.match(due({ days: NOV, now: at(2026, 12, 30, 12) }), /^1\/18 /));
test('period due: today counts only until the time has passed', () =>
  assert.match(due({ days: NOV, now: at(2026, 12, 22, 21) }), /^12\/23 /));
test('period due: nothing to send before any period is logged', () => assert.equal(due({}), ''));
