// Food suggestions: what's good to eat today, and a shopping list for the next few days.
// Pure functions (no storage or DOM), so they can be tested on their own.
//
// Suggestions are built from three things:
//   1. where she is in her cycle (phase), worked out from the same predictions as the Today screen
//   2. what she has logged today (symptoms, moods, heavy flow)
//   3. her own patterns: symptoms she has logged at the same point in at least 2 past cycles
// Each food comes with a plain-English reason, so she can see how it helps.

import { addDays, diffDays, findPeriods } from './cycle.js';

// ---------- foods ----------
// id: [name, emoji, shop aisle, things it contains (for her food preferences)]
export const FOODS = {
  spinach: ['Spinach', '🥬', 'veg', []],
  lentils: ['Lentils', '🫘', 'cupboard', []],
  chickpeas: ['Chickpeas', '🫘', 'cupboard', []],
  beef: ['Lean beef', '🥩', 'protein', ['meat']],
  chicken: ['Chicken', '🍗', 'protein', ['meat']],
  salmon: ['Salmon', '🐟', 'protein', ['fish']],
  sardines: ['Sardines', '🐟', 'protein', ['fish']],
  eggs: ['Eggs', '🥚', 'protein', ['egg']],
  tofu: ['Tofu', '🍱', 'protein', []],
  oranges: ['Oranges', '🍊', 'fruit', []],
  peppers: ['Red peppers', '🫑', 'veg', []],
  strawberries: ['Strawberries', '🍓', 'fruit', []],
  kiwi: ['Kiwi', '🥝', 'fruit', []],
  berries: ['Blueberries', '🫐', 'fruit', []],
  bananas: ['Bananas', '🍌', 'fruit', []],
  avocado: ['Avocado', '🥑', 'fruit', []],
  cucumber: ['Cucumber', '🥒', 'veg', []],
  broccoli: ['Broccoli', '🥦', 'veg', []],
  sweetpotato: ['Sweet potatoes', '🍠', 'veg', []],
  potatoes: ['Potatoes', '🥔', 'veg', []],
  oats: ['Porridge oats', '🥣', 'cupboard', []],
  brownrice: ['Brown rice', '🍚', 'cupboard', []],
  bread: ['Wholegrain bread', '🍞', 'cupboard', ['gluten']],
  quinoa: ['Quinoa', '🌾', 'cupboard', []],
  crackers: ['Plain crackers', '🍘', 'cupboard', ['gluten']],
  darkchoc: ['Dark chocolate', '🍫', 'treats', []],
  pumpkinseeds: ['Pumpkin seeds', '🎃', 'cupboard', []],
  almonds: ['Almonds', '🌰', 'cupboard', ['nuts']],
  walnuts: ['Walnuts', '🌰', 'cupboard', ['nuts']],
  cashews: ['Cashews', '🥜', 'cupboard', ['nuts']],
  chia: ['Chia seeds', '🌱', 'cupboard', []],
  flax: ['Ground flaxseed', '🌱', 'cupboard', []],
  yogurt: ['Greek yogurt', '🥛', 'dairy', ['dairy']],
  soyayogurt: ['Soya yogurt (with calcium)', '🥛', 'dairy', []],
  milk: ['Milk', '🥛', 'dairy', ['dairy']],
  kefir: ['Kefir', '🥛', 'dairy', ['dairy']],
  kimchi: ['Kimchi or sauerkraut', '🫙', 'veg', []],
  ginger: ['Fresh ginger', '🫚', 'veg', []],
  peppermint: ['Peppermint tea', '🍵', 'drinks', []],
  chamomile: ['Chamomile tea', '🍵', 'drinks', []],
};

export const AISLES = [
  ['fruit', 'Fruit'],
  ['veg', 'Veg'],
  ['protein', 'Meat, fish, eggs and tofu'],
  ['dairy', 'Dairy and yogurts'],
  ['cupboard', 'Cupboard'],
  ['drinks', 'Drinks'],
  ['treats', 'Treats'],
];

// Food preferences she can tick, and what each one leaves out
export const PREFS = [
  ['vegetarian', 'Vegetarian', ['meat', 'fish']],
  ['vegan', 'Vegan', ['meat', 'fish', 'dairy', 'egg']],
  ['nofish', 'No fish', ['fish']],
  ['nodairy', 'No dairy', ['dairy']],
  ['noeggs', 'No eggs', ['egg']],
  ['nonuts', 'No nuts', ['nuts']],
  ['glutenfree', 'Gluten-free', ['gluten']],
];

// ---------- what each kind of food does ----------
// id: [short name, how it helps, foods (best first)]
export const GOALS = {
  iron: ['Iron', 'Tops up the iron your period uses, so you feel less wiped out', ['spinach', 'lentils', 'beef', 'chickpeas', 'tofu', 'eggs', 'pumpkinseeds']],
  vitc: ['Vitamin C', 'Vitamin C helps your body soak up iron from plants', ['oranges', 'peppers', 'strawberries', 'kiwi', 'broccoli']],
  magnesium: ['Magnesium', 'Magnesium helps muscles relax, which can ease cramps and headaches', ['darkchoc', 'pumpkinseeds', 'bananas', 'almonds', 'spinach', 'cashews']],
  omega3: ['Omega-3', 'Omega-3 fats calm inflammation, so cramps and aches can feel milder', ['salmon', 'walnuts', 'chia', 'sardines', 'flax']],
  ginger: ['Ginger', 'Ginger can ease period pain and settle a queasy tummy', ['ginger']],
  protein: ['Protein', 'Protein keeps your energy steady as it climbs this week', ['eggs', 'chicken', 'tofu', 'yogurt', 'lentils', 'salmon']],
  fibre: ['Fibre', 'Fibre keeps digestion moving and helps your body clear hormones it has finished with', ['berries', 'broccoli', 'quinoa', 'oats', 'chickpeas']],
  gut: ['Gut-friendly', 'Live and fermented foods feed the good bacteria in your gut', ['yogurt', 'kimchi', 'kefir', 'soyayogurt']],
  zinc: ['Zinc', 'Zinc helps skin heal, which can mean fewer breakouts', ['pumpkinseeds', 'chickpeas', 'cashews', 'beef', 'eggs']],
  hydrate: ['Water-rich', 'Watery fruit and veg keep you hydrated, which helps with headaches and bloating', ['cucumber', 'oranges', 'kiwi', 'strawberries']],
  carbs: ['Slow carbs', 'Slow-release carbs keep blood sugar and mood steady, and calm cravings', ['oats', 'sweetpotato', 'brownrice', 'bread', 'quinoa']],
  b6: ['Vitamin B6', 'Vitamin B6 helps your body make mood chemicals, which can soften PMS mood swings', ['bananas', 'chickpeas', 'salmon', 'potatoes', 'chicken']],
  calcium: ['Calcium', 'Calcium is linked to milder PMS, like mood swings and bloating', ['yogurt', 'soyayogurt', 'milk', 'tofu', 'almonds']],
  potassium: ['Potassium', 'Potassium balances out salt, so your body holds on to less water and you feel less bloated', ['bananas', 'avocado', 'cucumber', 'sweetpotato', 'potatoes']],
  mint: ['Peppermint', 'Peppermint relaxes the gut, which helps with bloating and nausea', ['peppermint']],
  calm: ['Calming', 'A warm cup of chamomile helps you wind down and can ease cramps', ['chamomile']],
  gentle: ['Gentle', 'Plain, simple foods are easiest on an unsettled stomach', ['crackers', 'bananas', 'brownrice']],
};

// Things to go easy on, and why
export const EASY = {
  salt: ['Salty snacks', 'salt makes your body hold water, which adds to bloating'],
  caffeine: ['Coffee and energy drinks', 'caffeine can make tender breasts and jitters worse, so maybe swap one for decaf'],
};

// ---------- phases ----------
// id: [name, what the food is for in this phase, goals (most important first)]
export const FOOD_PHASES = {
  menstrual: ['Period days', 'Your body is losing iron and energy dips, so these top up iron and help with cramps.', ['iron', 'vitc', 'magnesium', 'omega3', 'ginger']],
  follicular: ['Follicular phase', 'Energy is rising. Protein, fibre and fresh food keep it steady.', ['protein', 'fibre', 'gut', 'vitc']],
  ovulatory: ['Ovulation days', 'Energy is at its peak. Light, fresh food and fibre keep you feeling good.', ['fibre', 'zinc', 'hydrate', 'omega3']],
  luteal: ['Luteal phase', 'Your body uses a little more energy now. Slow carbs and B6 keep mood and blood sugar steady.', ['carbs', 'b6', 'magnesium', 'calcium']],
  pms: ['Days before your period', 'Your period is on its way. These help with bloating, cravings and mood.', ['calcium', 'carbs', 'potassium', 'magnesium', 'b6']],
  general: ['Everyday', 'A good mix for any day. Log your period to get ideas for each part of your cycle.', ['protein', 'fibre', 'vitc', 'omega3']],
};

// What helps with each thing she can log
export const FOR_LOGGED = {
  Cramps: ['magnesium', 'omega3', 'ginger', 'calm'],
  Headache: ['hydrate', 'magnesium'],
  Bloating: ['potassium', 'mint', 'hydrate', '-salt'],
  'Tender breasts': ['omega3', '-caffeine', '-salt'],
  'Back pain': ['omega3', 'magnesium'],
  Acne: ['zinc', 'omega3'],
  Tired: ['iron', 'vitc', 'carbs'],
  Cravings: ['carbs', 'magnesium'],
  Nausea: ['ginger', 'gentle', 'mint'],
  Low: ['omega3', 'b6', 'carbs'],
  Anxious: ['calm', 'magnesium', 'carbs', '-caffeine'],
  Irritable: ['carbs', 'calcium', 'b6'],
  Sensitive: ['calcium', 'omega3', 'b6'],
  Heavy: ['iron', 'vitc'],
};
const PATTERN_WORD = {
  Cramps: 'cramps', Headache: 'headaches', Bloating: 'bloating', 'Tender breasts': 'tender breasts', 'Back pain': 'back pain',
  Acne: 'breakouts', Tired: 'tiredness', Cravings: 'cravings', Nausea: 'nausea', Low: 'low moods', Anxious: 'anxiety',
  Irritable: 'irritability', Sensitive: 'feeling sensitive', Heavy: 'heavy flow',
};
export const loggedWord = (k) => PATTERN_WORD[k] || k.toLowerCase();

// ---------- where she'll be in her cycle ----------

// The plan for `i` days from today: cycle day, days before the next period, and phase.
// `p` is predict() for today. Returns { phase: null } when there's no cycle to go on.
export function dayPlan(p, i, days, fertileOn = true) {
  if (!p || !p.hasData || p.cycleDay > p.cycleLength * 2) return { phase: null };
  const L = p.cycleLength;
  const current = findPeriods(days).find((x) => x.start === p.lastStart);
  const curLen = current ? current.length : 0;
  let cd, before, expected = false;
  const du = p.daysUntil - i;
  if (p.onPeriod || du > 0) {
    cd = p.cycleDay + i;
    before = du;
  } else {
    // The next period is due by then (or already late): plan for a period
    cd = p.late > 0 ? 1 : 1 - du;
    before = L - cd + 1;
    expected = true;
  }
  const perLen = Math.min(L, Math.max(p.periodLength, expected ? 0 : curLen));
  const ov = Math.max(perLen + 2, L - 13);
  let phase;
  if (i === 0 && expected) phase = 'pms'; // due today or late: not bleeding yet
  else if ((i === 0 && p.onPeriod) || cd <= perLen) phase = 'menstrual';
  else if (fertileOn && Math.abs(cd - ov) <= 1) phase = 'ovulatory';
  else if (cd <= ov) phase = 'follicular';
  else phase = before <= 5 ? 'pms' : 'luteal';
  return { phase, cd, before, expected };
}

// Symptoms and moods she has logged at this same point in at least 2 past cycles.
// Early in the cycle, days are lined up by cycle day; later on, by days before the next period
// (PMS lines up with the period that follows, not the one before).
export function patternsFor(days, plan, minCycles = 2) {
  if (!plan.phase) return [];
  const periods = findPeriods(days);
  const seen = {}; // thing -> Set of cycles
  for (let c = 0; c < periods.length; c++) {
    const start = periods[c].start;
    const next = periods[c + 1] ? periods[c + 1].start : null;
    const end = next ? addDays(next, -1) : addDays(start, 59);
    for (const k of Object.keys(days)) {
      if (k < start || k > end) continue;
      const e = days[k];
      const things = [...(e.symptoms || []), ...(e.moods || []), ...(e.flow === 'Heavy' ? ['Heavy'] : [])].filter((x) => FOR_LOGGED[x]);
      if (!things.length) continue;
      const cd = diffDays(start, k) + 1;
      const before = next ? diffDays(k, next) : null;
      const match =
        (plan.cd <= 7 && Math.abs(cd - plan.cd) <= 1) ||
        (plan.before != null && plan.before <= 10 && before != null && Math.abs(before - plan.before) <= 1);
      if (!match) continue;
      for (const t of things) (seen[t] = seen[t] || new Set()).add(c);
    }
  }
  return Object.entries(seen)
    .filter(([, s]) => s.size >= minCycles)
    .sort((a, b) => b[1].size - a[1].size)
    .map(([t]) => t);
}

// ---------- choosing foods ----------

export function excludedTags(prefs = []) {
  const out = new Set();
  for (const [id, , tags] of PREFS) if (prefs.includes(id)) tags.forEach((t) => out.add(t));
  return out;
}
export function allowed(foodId, food = {}) {
  const f = FOODS[foodId];
  if (!f) return false;
  if ((food.hidden || []).includes(foodId)) return false;
  const ex = excludedTags(food.prefs);
  return !f[3].some((t) => ex.has(t));
}

const RANK = { phase: 1, pattern: 2, logged: 3 };

// Score goals from a phase and logged things. Earlier goals in a list count a little more.
function scoreGoals(phase, logged, patterns) {
  const score = {};
  const avoid = {};
  const add = (list, w, source) =>
    list.forEach((g, n) => {
      if (g.startsWith('-')) {
        const k = g.slice(1);
        avoid[k] = avoid[k] || source;
        return;
      }
      const s = (score[g] = score[g] || { goal: g, score: 0, source });
      s.score += w - n * 0.1;
      // Show the most personal reason: something she logged, then her pattern, then the phase
      if (RANK[source.kind] > RANK[s.source.kind]) s.source = source;
    });
  if (phase) add(FOOD_PHASES[phase][2], 2, { kind: 'phase', phase });
  logged.forEach((t) => add(FOR_LOGGED[t] || [], 3, { kind: 'logged', thing: t }));
  patterns.forEach((t) => add(FOR_LOGGED[t] || [], 1.5, { kind: 'pattern', thing: t }));
  return { goals: Object.values(score).sort((a, b) => b.score - a.score), avoid };
}

// A small number from a date, so the foods rotate from day to day (or week to week)
function seedOf(key) {
  return Math.floor(Date.parse(key + 'T12:00:00Z') / 86400000);
}

function pickFood(goal, food, used, seed) {
  const list = GOALS[goal][2].filter((f) => allowed(f, food) && !used.has(f));
  if (!list.length) return null;
  return list[Math.abs(seed) % list.length];
}

// What's good to eat today.
// Returns { phase, plan, logged, patterns, items: [{ food, goal, why, source }], avoid: [[key, source]] }
export function todayFoods({ p, days, today, food = {}, fertileOn = true, count = 5 }) {
  const plan = dayPlan(p, 0, days, fertileOn);
  const e = days[today] || {};
  const logged = [...(e.symptoms || []), ...(e.moods || []), ...(e.flow === 'Heavy' ? ['Heavy'] : [])].filter((x) => FOR_LOGGED[x]);
  const patterns = patternsFor(days, plan).filter((t) => !logged.includes(t));
  const phase = plan.phase || 'general';
  const { goals, avoid } = scoreGoals(phase, logged, patterns);
  const used = new Set();
  const items = [];
  const seed = seedOf(today);
  for (let gi = 0; gi < goals.length && items.length < count; gi++) {
    const g = goals[gi];
    const f = pickFood(g.goal, food, used, seed + gi);
    if (!f) continue;
    used.add(f);
    items.push({ food: f, goal: g.goal, why: GOALS[g.goal][1], source: g.source });
  }
  return { phase, plan, logged, patterns, items, avoid: Object.entries(avoid) };
}

// A shopping list for the next `n` days (today included).
// Returns { spans: [{ phase, from, to, expected }], patterns, items: [{ food, aisle, goals, from, to, why }] }
export function shoppingList({ p, days, today, food = {}, fertileOn = true, n = 5, max = 12 }) {
  const plans = [];
  for (let i = 0; i < n; i++) plans.push({ key: addDays(today, i), ...dayPlan(p, i, days, fertileOn) });

  // Runs of days in the same phase, for the "based on" summary
  const spans = [];
  for (const d of plans) {
    const ph = d.phase || 'general';
    const last = spans[spans.length - 1];
    if (last && last.phase === ph) last.to = d.key;
    else spans.push({ phase: ph, from: d.key, to: d.key, expected: !!d.expected });
  }

  // Goals for each day, with the days they're for
  const need = {}; // goal -> { score, days: [], source }
  const patternsSeen = new Set();
  for (const d of plans) {
    const pats = patternsFor(days, d);
    pats.forEach((t) => patternsSeen.add(t));
    const { goals } = scoreGoals(d.phase || 'general', [], pats);
    goals.slice(0, 5).forEach((g) => {
      const x = (need[g.goal] = need[g.goal] || { goal: g.goal, score: 0, days: [], source: g.source });
      x.score += g.score;
      x.days.push(d.key);
      if (g.source.kind === 'pattern' && x.source.kind !== 'pattern') x.source = g.source;
    });
  }
  // Something for what she logged today too (it may well carry on for a day or two)
  const e = days[today] || {};
  const logged = [...(e.symptoms || []), ...(e.moods || []), ...(e.flow === 'Heavy' ? ['Heavy'] : [])].filter((x) => FOR_LOGGED[x]);
  logged.forEach((t) =>
    (FOR_LOGGED[t] || []).filter((g) => !g.startsWith('-')).forEach((g, j) => {
      const x = (need[g] = need[g] || { goal: g, score: 0, days: [today], source: { kind: 'logged', thing: t } });
      x.score += 2 - j * 0.2;
    })
  );

  // Two foods for the most important goals, one for the rest; a food that does two jobs is listed once
  const ranked = Object.values(need).sort((a, b) => b.score - a.score);
  const seed = Math.floor(seedOf(today) / 7); // the same picks all week, so ticks stay put
  const byFood = new Map();
  ranked.forEach((g, gi) => {
    const want = gi < 3 ? 2 : 1;
    let got = 0;
    const list = GOALS[g.goal][2].filter((f) => allowed(f, food));
    for (let j = 0; j < list.length && got < want; j++) {
      const f = list[(seed + gi + j) % list.length];
      if (byFood.has(f)) {
        const goals = byFood.get(f).goals;
        if (!goals.includes(g.goal)) goals.push(g.goal);
        continue;
      }
      if (byFood.size >= max) break;
      const ds = [...g.days].sort();
      byFood.set(f, { food: f, aisle: FOODS[f][2], goals: [g.goal], from: ds[0], to: ds[ds.length - 1], source: g.source, why: GOALS[g.goal][1] });
      got++;
    }
  });
  const order = AISLES.map((a) => a[0]);
  const items = [...byFood.values()].sort((a, b) => order.indexOf(a.aisle) - order.indexOf(b.aisle));
  return { spans, patterns: [...patternsSeen], items };
}
