// Checks for the food suggestions in js/food.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, predict } from '../js/cycle.js';
import { FOODS, GOALS, FOOD_PHASES, FOR_LOGGED, dayPlan, patternsFor, todayFoods, shoppingList, allowed } from '../js/food.js';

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

test('food preferences and hidden foods are left out everywhere', () => {
  const days = logPeriods(starts);
  const food = { prefs: ['vegan', 'nonuts', 'glutenfree'], hidden: ['spinach', 'lentils'] };
  assert.equal(allowed('salmon', food), false);
  assert.equal(allowed('yogurt', food), false);
  assert.equal(allowed('soyayogurt', food), true);
  for (const today of ['2026-11-25', '2026-12-05', '2026-12-08', '2026-12-15', '2026-12-20']) {
    const p = predict(days, settings, today);
    const t = todayFoods({ p, days, today, food });
    const list = shoppingList({ p, days, today, food, n: 7 });
    for (const f of [...t.items.map((i) => i.food), ...list.items.map((i) => i.food)]) assert.ok(allowed(f, food), `${today}: ${f}`);
    assert.ok(t.items.length >= 3, today);
  }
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
