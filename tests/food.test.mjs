// Checks for the food suggestions in js/food.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, predict } from '../js/cycle.js';
import { FOODS, GOALS, FOOD_PHASES, FOR_LOGGED, dayPlan, patternsFor, todayFoods, shoppingList } from '../js/food.js';

function logPeriods(starts, len = 5, extra = {}) {
  const days = {};
  for (const s of starts) for (let i = 0; i < len; i++) days[addDays(s, i)] = { period: true, flow: 'Medium', ...extra };
  return days;
}
const settings = { cycleLength: 28, periodLength: 5 };
const starts = ['2026-09-01', '2026-09-29', '2026-10-27', '2026-11-24']; // next due 2026-12-22

test('every goal, phase and logged thing points at foods and goals that exist', () => {
  for (const [, , foods] of Object.values(GOALS)) for (const f of foods) assert.ok(FOODS[f], f);
  for (const [, , goals] of Object.values(FOOD_PHASES)) for (const g of goals) assert.ok(GOALS[g], g);
  for (const list of Object.values(FOR_LOGGED)) for (const g of list) assert.ok(g.startsWith('-') || GOALS[g], g);
});

test('phase for each day: period, follicular, ovulation, luteal, days before the period', () => {
  const days = logPeriods(starts);
  const at = (today) => dayPlan(predict(days, settings, today), 0, days).phase;
  assert.equal(at('2026-11-26'), 'menstrual');
  assert.equal(at('2026-12-02'), 'follicular');
  assert.equal(at('2026-12-08'), 'ovulatory'); // day 15, ovulation estimated day 15
  assert.equal(at('2026-12-12'), 'luteal');
  assert.equal(at('2026-12-19'), 'pms');
  // Fertile window off: no ovulation phase
  assert.equal(dayPlan(predict(days, settings, '2026-12-08'), 0, days, false).phase, 'follicular');
});

test('the days ahead plan for the expected period', () => {
  const days = logPeriods(starts);
  const p = predict(days, settings, '2026-12-20');
  assert.equal(dayPlan(p, 0, days).phase, 'pms');
  const d2 = dayPlan(p, 2, days);
  assert.equal(d2.phase, 'menstrual');
  assert.ok(d2.expected);
  assert.equal(dayPlan(p, 7, days).phase, 'follicular');
});

test('no cycle info: general ideas, no crash', () => {
  const p = predict({}, settings, '2026-12-21');
  const t = todayFoods({ p, days: {}, today: '2026-12-21' });
  assert.equal(t.phase, 'general');
  assert.ok(t.items.length >= 3);
  const list = shoppingList({ p, days: {}, today: '2026-12-21' });
  assert.ok(list.items.length >= 3);
});

test('what she logged today shapes today\'s ideas, with a reason', () => {
  const days = logPeriods(starts);
  days['2026-12-12'] = { symptoms: ['Nausea'], moods: [] };
  const t = todayFoods({ p: predict(days, settings, '2026-12-12'), days, today: '2026-12-12' });
  assert.deepEqual(t.logged, ['Nausea']);
  assert.equal(t.items[0].source.kind, 'logged');
  assert.ok(['ginger', 'gentle', 'mint'].includes(t.items[0].goal));
  assert.ok(t.items.every((i) => i.why.length > 20));
});

test('symptoms from 2 or more past cycles at the same point become a pattern', () => {
  const days = logPeriods(starts);
  // Bloating 2 days before the period in two past cycles
  days['2026-09-27'] = { symptoms: ['Bloating'] };
  days['2026-10-25'] = { symptoms: ['Bloating'] };
  // Only once: not a pattern
  days['2026-11-22'] = { symptoms: ['Acne'] };
  const p = predict(days, settings, '2026-12-20');
  const plan = dayPlan(p, 0, days);
  assert.deepEqual(patternsFor(days, plan), ['Bloating']);
  const t = todayFoods({ p, days, today: '2026-12-20' });
  assert.ok(t.items.some((i) => i.source.kind === 'pattern' && i.source.thing === 'Bloating'));
  assert.ok(t.avoid.some(([k]) => k === 'salt'));
});

test('shopping list: no repeats, at most 12, grouped by aisle, stable through the week', () => {
  const days = logPeriods(starts);
  const a = shoppingList({ p: predict(days, settings, '2026-12-17'), days, today: '2026-12-17', n: 7 });
  const ids = a.items.map((i) => i.food);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length <= 12 && ids.length >= 6);
  assert.ok(a.spans.some((s) => s.phase === 'menstrual' && s.expected));
  const b = shoppingList({ p: predict(days, settings, '2026-12-17'), days, today: '2026-12-17', n: 7 });
  assert.deepEqual(b.items.map((i) => i.food), ids);
});

test('a period that ended early stays ended: the next day is follicular (QA R7-1)', () => {
  const days = logPeriods(['2026-10-01', '2026-10-29', '2026-11-26']);
  for (const k of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']) delete days[k];
  Object.assign(days, logPeriods(['2026-12-24'], 3));
  const p = predict(days, settings, '2026-12-27'); // day 4, period ended after day 3
  assert.equal(p.onPeriod, false);
  assert.equal(dayPlan(p, 0, days).phase, 'follicular');
  assert.equal(dayPlan(p, 1, days).phase, 'follicular');
  // ...but while she's still on her period, the next days still count as period days
  const q = predict(days, settings, '2026-12-25');
  assert.equal(dayPlan(q, 1, days).phase, 'menstrual');
});

test('the shopping list picks change on Mondays', () => {
  const days = logPeriods(starts);
  const ids = (today) => shoppingList({ p: { hasData: false }, days, today }).items.map((i) => i.food).join();
  // Mon 14 Dec to Sun 20 Dec 2026 is one week; Mon 21 Dec starts the next
  assert.equal(ids('2026-12-14'), ids('2026-12-20'));
  assert.notEqual(ids('2026-12-20'), ids('2026-12-21'));
});
