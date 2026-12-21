// Checks for the prediction maths in js/cycle.js.
// Run with:  node --test tests/
// Dates are local 'YYYY-MM-DD' keys, so these should pass in any time zone;
// tests/run-all-timezones.sh runs them in several, including daylight-saving changes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toKey, fromKey, addDays, diffDays, findPeriods, learn, predict, dayMarks } from '../js/cycle.js';

// ---------- helpers for building logs ----------

// Period days for each start date, `len` days long.
function logPeriods(starts, len = 5) {
  const days = {};
  for (const s of starts) for (let i = 0; i < len; i++) days[addDays(s, i)] = { period: true, flow: 'Medium' };
  return days;
}
// Start dates: first, then each cycle length after the last.
function starts(first, cycles) {
  const out = [first];
  for (const c of cycles) out.push(addDays(out[out.length - 1], c));
  return out;
}
const settings = (cycleLength = 28, periodLength = 5) => ({ cycleLength, periodLength });

// ---------- dates ----------

test('dates: key round trip', () => {
  for (const k of ['2026-01-01', '2026-12-31', '2028-02-29', '2027-03-28', '2027-10-31']) {
    assert.equal(toKey(fromKey(k)), k);
  }
});

test('dates: adding days across month, year and leap day', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2026-12-21', 28), '2027-01-18');
  assert.equal(addDays('2026-12-21', 0), '2026-12-21');
  assert.equal(addDays('2026-01-31', 365), '2027-01-31');
});

test('dates: day differences are whole days, even across daylight-saving changes', () => {
  // UK and EU clocks change on these dates; US on 2027-03-14 / 2027-11-07; Australia 2027-04-04 / 2027-10-03
  for (const [a, b, n] of [
    ['2027-03-27', '2027-03-29', 2],
    ['2027-10-30', '2027-11-01', 2],
    ['2027-03-13', '2027-03-15', 2],
    ['2027-11-06', '2027-11-08', 2],
    ['2027-04-03', '2027-04-05', 2],
    ['2027-10-02', '2027-10-04', 2],
    ['2026-12-21', '2027-12-21', 365],
    ['2027-12-21', '2028-12-21', 366],
  ]) {
    assert.equal(diffDays(a, b), n, `${a} -> ${b}`);
    assert.equal(diffDays(b, a), -n, `${b} -> ${a}`);
    assert.equal(addDays(a, n), b, `${a} + ${n}`);
  }
});

test('dates: every day of a year steps by exactly one', () => {
  let k = '2027-01-01';
  for (let i = 0; i < 400; i++) {
    const next = addDays(k, 1);
    assert.equal(diffDays(k, next), 1, k);
    assert.ok(next > k, `${next} after ${k}`);
    k = next;
  }
});

// ---------- grouping logged days into periods ----------

test('periods: nothing logged', () => {
  assert.deepEqual(findPeriods({}), []);
});

test('periods: five days in a row make one period', () => {
  const p = findPeriods(logPeriods(['2026-12-01']));
  assert.deepEqual(p, [{ start: '2026-12-01', end: '2026-12-05', length: 5 }]);
});

test('periods: one forgotten day does not split a period', () => {
  const days = { '2026-12-01': { period: true }, '2026-12-03': { period: true } };
  assert.deepEqual(findPeriods(days), [{ start: '2026-12-01', end: '2026-12-03', length: 3 }]);
});

test('periods: two missing days start a new period', () => {
  const days = { '2026-12-01': { period: true }, '2026-12-04': { period: true } };
  assert.equal(findPeriods(days).length, 2);
});

test('periods: days with only symptoms or mood are not period days', () => {
  const days = { ...logPeriods(['2026-12-01'], 3), '2026-12-10': { period: false, symptoms: ['Cramps'] }, '2026-12-11': null };
  assert.deepEqual(findPeriods(days).map((p) => p.start), ['2026-12-01']);
});

test('periods: order the days were logged in does not matter', () => {
  const days = { '2026-12-03': { period: true }, '2026-11-05': { period: true }, '2026-12-02': { period: true }, '2026-11-04': { period: true } };
  assert.deepEqual(findPeriods(days).map((p) => [p.start, p.end]), [['2026-11-04', '2026-11-05'], ['2026-12-02', '2026-12-03']]);
});

test('periods: across the new year', () => {
  const p = findPeriods(logPeriods(['2026-12-30'], 5));
  assert.deepEqual(p, [{ start: '2026-12-30', end: '2027-01-03', length: 5 }]);
});

// ---------- learning her cycle ----------

test('learn: with nothing logged, uses the setup numbers', () => {
  const m = learn({}, settings(31, 6));
  assert.equal(m.cycleLength, 31);
  assert.equal(m.periodLength, 6);
  assert.equal(m.confidence, 0);
  assert.equal(m.spread, 3);
});

test('learn: missing settings fall back to 28 and 5', () => {
  const m = learn({}, {});
  assert.equal(m.cycleLength, 28);
  assert.equal(m.periodLength, 5);
});

test('learn: with fewer than 3 cycles, the setup guess still counts as one', () => {
  // guess 30 (weight 1), real 28 (weight 2): (30 + 56) / 3 = 28.67 -> 29
  const m = learn(logPeriods(starts('2026-10-01', [28])), settings(30));
  assert.deepEqual(m.cycles, [28]);
  assert.equal(m.cycleLength, 29);
  assert.equal(m.confidence, 1);
});

test('learn: from 3 cycles on, the setup guess is dropped', () => {
  const m = learn(logPeriods(starts('2026-08-01', [28, 28, 28])), settings(35));
  assert.equal(m.cycleLength, 28);
  assert.equal(m.confidence, 3);
});

test('learn: recent cycles count for more', () => {
  // weights 1..6: (26*(1+2+3) + 32*(4+5+6)) / 21 = 30.29 -> 30
  const m = learn(logPeriods(starts('2026-01-01', [26, 26, 26, 32, 32, 32])), settings());
  assert.equal(m.cycleLength, 30);
  // and the other way round leans short
  const m2 = learn(logPeriods(starts('2026-01-01', [32, 32, 32, 26, 26, 26])), settings());
  assert.equal(m2.cycleLength, 28);
});

test('learn: only the last 6 cycles are used', () => {
  const m = learn(logPeriods(starts('2025-01-01', [40, 40, 40, 40, 29, 29, 29, 29, 29, 29])), settings());
  assert.equal(m.cycleLength, 29);
  assert.equal(m.spread, 1);
});

test('learn: impossible gaps (under 15 or over 60 days) are ignored', () => {
  const s = starts('2026-01-01', [28, 28, 90, 28, 28]);
  s.push(addDays(s[s.length - 1], 10)); // a stray log 10 days later
  const m = learn(logPeriods(s, 2), settings());
  assert.deepEqual(m.cycles, [28, 28, 28, 28]);
  assert.equal(m.cycleLength, 28);
});

test('learn: regular cycles give a tight range', () => {
  const m = learn(logPeriods(starts('2026-01-01', [29, 29, 29, 29])), settings());
  assert.equal(m.cycleLength, 29);
  assert.equal(m.spread, 1);
});

test('learn: irregular cycles give a wider range, never more than a week', () => {
  const m = learn(logPeriods(starts('2026-01-01', [24, 35, 29, 41, 26, 33])), settings());
  assert.ok(m.spread >= 5 && m.spread <= 7, `spread ${m.spread}`);
  const wild = learn(logPeriods(starts('2026-01-01', [16, 60, 16, 60, 16, 60])), settings());
  assert.equal(wild.spread, 7);
});

test('learn: with one or two cycles the range is at least 2 days', () => {
  const m = learn(logPeriods(starts('2026-10-01', [28, 28])), settings());
  assert.ok(m.spread >= 2, `spread ${m.spread}`);
});

test(
  'learn: with two very different cycles, the range still stays within a week',
  () => {
    for (const cycles of [[22, 34], [16, 60], [25, 45]]) {
      const m = learn(logPeriods(starts('2026-01-01', cycles)), settings());
      assert.ok(m.spread <= 7, `cycles ${cycles}: spread ${m.spread}`);
    }
  }
);

test('learn: a missed log among many cycles is left out too', () => {
  const m = learn(logPeriods(starts('2026-01-01', [28, 29, 28, 57, 28])), settings());
  assert.equal(m.cycleLength, 28);
  assert.ok(!m.cycles.slice(-6).every((c) => c < 50), 'the 57-day gap is still listed in cycles for History');
});

test('learn: genuinely long cycles are learned once there are 3, even if setup said 28', () => {
  const m = learn(logPeriods(starts('2026-01-01', [47, 48, 46])), settings(28));
  assert.equal(m.cycleLength, 47);
});

test('learn: period length comes from her logged periods', () => {
  const m = learn(logPeriods(starts('2026-01-01', [28, 28, 28]), 4), settings(28, 6));
  assert.equal(m.periodLength, 4);
});

test('learn: one-day logs (only "period started" tapped) do not shrink the period length', () => {
  const m = learn(logPeriods(starts('2026-01-01', [28, 28, 28]), 1), settings(28, 5));
  assert.equal(m.periodLength, 5);
});

test(
  'learn: one forgotten period (a gap about twice her cycle) should not double the average',
  () => {
    const m = learn(logPeriods(starts('2026-08-01', [28, 28, 56])), settings());
    assert.ok(m.cycleLength <= 30, `cycleLength ${m.cycleLength}`);
  }
);

// ---------- predictions for a day ----------

test('predict: no periods logged', () => {
  const p = predict({}, settings(), '2026-12-21');
  assert.equal(p.hasData, false);
});

test('predict: regular 28-day cycles', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28])); // last starts 24 Nov
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.lastStart, '2026-11-24');
  assert.equal(p.cycleDay, 28);
  assert.equal(p.nextStart, '2026-12-22');
  assert.equal(p.daysUntil, 1);
  assert.equal(p.late, 0);
  assert.equal(p.onPeriod, false);
  assert.equal(p.rangeStart, '2026-12-21');
  assert.equal(p.rangeEnd, '2026-12-23');
});

test('predict: on her period', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  for (const k of ['2026-12-19', '2026-12-20', '2026-12-21']) days[k] = { period: true };
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.onPeriod, true);
  assert.equal(p.periodDay, 3);
  assert.equal(p.cycleDay, 3);
  assert.equal(p.inFertile, false);
});

test('predict: the day after the last logged period day asks if it is still on', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  days['2026-12-20'] = { period: true };
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.onPeriod, false);
  assert.equal(p.maybeStillOn, true);
  const later = predict(days, settings(), '2026-12-22');
  assert.equal(later.maybeStillOn, false);
});

test('predict: late period', () => {
  const days = logPeriods(starts('2026-07-21', [28, 28, 28, 28])); // last 10 Nov, due 8 Dec
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.nextStart, '2026-12-08');
  assert.equal(p.late, 13);
  assert.equal(p.daysUntil, -13);
  assert.equal(p.cycleDay, 42);
});

test('predict: period due today is not late', () => {
  const days = logPeriods(starts('2026-08-27', [28, 28, 28])); // last 19 Nov, due 17 Dec
  const p = predict(days, settings(), '2026-12-17');
  assert.equal(p.daysUntil, 0);
  assert.equal(p.late, 0);
});

test('predict: fertile window is 5 days before to 1 day after ovulation, 14 days before the next period', () => {
  const days = logPeriods(starts('2026-08-18', [28, 28, 28, 28])); // last 8 Dec, next 5 Jan
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.nextStart, '2027-01-05');
  assert.equal(p.ovulation, '2026-12-22');
  assert.equal(p.fertileStart, '2026-12-17');
  assert.equal(p.fertileEnd, '2026-12-23');
  assert.equal(p.inFertile, true);
  assert.equal(p.ovulationToday, false);
  assert.equal(predict(days, settings(), '2026-12-22').ovulationToday, true);
  assert.equal(predict(days, settings(), '2026-12-16').inFertile, false);
  assert.equal(predict(days, settings(), '2026-12-24').inFertile, false);
});

test('predict: logged days after "today" are not used as the last period', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28, 28])); // includes 22 Dec
  const p = predict(days, settings(), '2026-12-21');
  assert.equal(p.lastStart, '2026-11-24');
});

test('predict: setup estimate only (no full cycles yet)', () => {
  const days = logPeriods(['2026-12-10'], 4);
  const p = predict(days, settings(29, 4), '2026-12-21');
  assert.equal(p.cycleDay, 12);
  assert.equal(p.nextStart, '2027-01-08');
  assert.equal(p.spread, 3);
  assert.equal(p.confidence, 0);
});

test('predict: across the new year', () => {
  const days = logPeriods(starts('2026-10-10', [30, 30])); // last 9 Dec
  const p = predict(days, settings(30), '2027-01-02');
  assert.equal(p.nextStart, '2027-01-08');
  assert.equal(p.daysUntil, 6);
  assert.equal(p.cycleDay, 25);
});

// ---------- calendar marks ----------

test('calendar: logged period days, the next predicted period and fertile windows', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28])); // next 22 Dec
  const m = dayMarks(days, settings(), '2026-11-01', '2027-01-31', '2026-12-21');
  for (const k of ['2026-11-24', '2026-11-28']) assert.equal(m[k], 'period', k);
  for (const k of ['2026-12-22', '2026-12-26', '2027-01-19', '2027-01-23']) assert.equal(m[k], 'predicted', k);
  assert.equal(m['2026-12-27'], undefined);
  assert.equal(m['2026-12-08'], 'ovulation'); // 14 days before 22 Dec
  assert.equal(m['2026-12-03'], 'fertile');
  assert.equal(m['2026-12-09'], 'fertile');
  assert.equal(m['2026-12-10'], undefined);
  assert.equal(m['2027-01-05'], 'ovulation');
});

test('calendar: only days in the requested range are returned', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  const m = dayMarks(days, settings(), '2026-12-01', '2026-12-31', '2026-12-21');
  for (const k of Object.keys(m)) assert.ok(k >= '2026-12-01' && k <= '2026-12-31', k);
});

test('calendar: when the period is late, the predicted days move to start today', () => {
  const days = logPeriods(starts('2026-07-21', [28, 28, 28, 28])); // due 8 Dec
  const m = dayMarks(days, settings(), '2026-12-01', '2026-12-31', '2026-12-21');
  assert.equal(m['2026-12-08'], undefined);
  assert.equal(m['2026-12-20'], undefined);
  for (const k of ['2026-12-21', '2026-12-25']) assert.equal(m[k], 'predicted', k);
});

test('calendar: predicted days are never in the past', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  const m = dayMarks(days, settings(), '2026-01-01', '2027-12-31', '2026-12-21');
  for (const [k, v] of Object.entries(m)) if (v === 'predicted') assert.ok(k >= '2026-12-21', k);
});

test('calendar: a logged period day is never relabelled as fertile or predicted', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  days['2026-12-08'] = { period: true }; // spotting on predicted ovulation day
  const m = dayMarks(days, settings(), '2026-11-01', '2027-01-31', '2026-12-21');
  assert.equal(m['2026-12-08'], 'period');
});

test('calendar: far-future months stop after a sensible number of cycles', () => {
  const days = logPeriods(starts('2026-09-01', [28, 28, 28]));
  const m = dayMarks(days, settings(), '2030-01-01', '2030-01-31', '2026-12-21');
  assert.ok(Object.values(m).every((v) => v !== 'period'));
});

// ---------- broad checks over many made-up histories ----------

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test('many histories: perfectly regular cycles of any length are learned exactly', () => {
  for (let len = 21; len <= 45; len++) {
    const s = starts('2026-01-03', Array(5).fill(len));
    const today = addDays(s[s.length - 1], 3);
    const p = predict(logPeriods(s), settings(), today);
    assert.equal(p.cycleLength, len, `length ${len}`);
    assert.equal(p.nextStart, addDays(s[s.length - 1], len), `length ${len}`);
    assert.equal(p.spread, 1, `length ${len}`);
  }
});

test('many histories: results always hang together', () => {
  const r = rng(42);
  for (let n = 0; n < 500; n++) {
    const count = Math.floor(r() * 9);
    const cycles = Array.from({ length: count }, () => 20 + Math.floor(r() * 25));
    const plen = 2 + Math.floor(r() * 6);
    const s = starts('2025-06-01', cycles);
    const today = addDays(s[s.length - 1], Math.floor(r() * 70));
    const set = settings(21 + Math.floor(r() * 15), 3 + Math.floor(r() * 5));
    const days = logPeriods(s, plen);
    const p = predict(days, set, today);
    const ctx = JSON.stringify({ cycles, plen, today, set });
    assert.equal(p.hasData, true, ctx);
    assert.ok(p.cycleLength >= 15 && p.cycleLength <= 60, ctx);
    assert.ok(p.spread >= 1 && p.spread <= 7, ctx);
    assert.ok(p.rangeStart <= p.nextStart && p.nextStart <= p.rangeEnd, ctx);
    assert.ok(p.fertileStart < p.ovulation && p.ovulation < p.fertileEnd, ctx);
    assert.equal(diffDays(p.ovulation, p.nextStart), 14, ctx);
    assert.ok(p.cycleDay >= 1, ctx);
    assert.ok(p.late >= 0, ctx);
    assert.ok(!(p.late > 0 && p.daysUntil > 0), ctx);
    assert.ok(!(p.onPeriod && p.inFertile), ctx);
    const marks = dayMarks(days, set, addDays(today, -40), addDays(today, 60), today);
    for (const [k, v] of Object.entries(marks)) {
      assert.ok(['period', 'predicted', 'fertile', 'ovulation'].includes(v), ctx);
      if (v === 'period') assert.ok(days[k]?.period, `${k} ${ctx}`);
      if (v === 'predicted') assert.ok(k >= today, `${k} ${ctx}`);
    }
  }
});
