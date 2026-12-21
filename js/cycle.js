// Cycle maths. Pure functions, no storage or DOM, so they can be tested on their own.

const DAY = 86400000;

// Dates are handled as 'YYYY-MM-DD' strings in local time.
export function toKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // midday avoids daylight-saving edge cases
}

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function diffDays(a, b) {
  // whole days from a to b
  return Math.round((fromKey(b) - fromKey(a)) / DAY);
}

export function todayKey() {
  return toKey(new Date());
}

// Group logged period days into periods. Days up to 2 apart count as the same period
// (so one forgotten day doesn't split a period in two).
export function findPeriods(days) {
  const keys = Object.keys(days).filter((k) => days[k] && days[k].period).sort();
  const periods = [];
  for (const k of keys) {
    const last = periods[periods.length - 1];
    if (last && diffDays(last.end, k) <= 2) {
      last.end = k;
    } else {
      periods.push({ start: k, end: k });
    }
  }
  for (const p of periods) p.length = diffDays(p.start, p.end) + 1;
  return periods;
}

function weightedMean(values) {
  // later values (more recent) count for more
  let sum = 0;
  let weight = 0;
  values.forEach((v, i) => {
    const w = i + 1;
    sum += v * w;
    weight += w;
  });
  return sum / weight;
}

export function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stdDev(values) {
  if (values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

// Learn her cycle from her own history.
// settings.cycleLength / settings.periodLength are her starting guesses from setup.
export function learn(days, settings) {
  const periods = findPeriods(days);
  const cycles = [];
  for (let i = 1; i < periods.length; i++) {
    const len = diffDays(periods[i - 1].start, periods[i].start);
    if (len >= 15 && len <= 60) cycles.push(len); // ignore obvious mistakes
  }
  const guessCycle = settings.cycleLength || 28;
  // A gap about twice her usual cycle is almost always a period that wasn't logged: leave it out.
  // Early on, trust her own shortest cycle over the setup guess, so a naturally long cycle is not mistaken for a gap.
  const ref = cycles.length >= 3 ? median(cycles) : Math.max(guessCycle, Math.min(...cycles, guessCycle * 10));
  const usable = cycles.filter((c) => c <= ref * 1.6);
  const recentCycles = usable.slice(-6);

  // With fewer than 3 real cycles, her setup guess still counts as one cycle.
  const pool = recentCycles.length < 3 ? [guessCycle, ...recentCycles] : recentCycles;
  const cycleLength = Math.round(weightedMean(pool));

  // How sure we are: spread of her cycles, wide while there's little data.
  const sd = stdDev(recentCycles);
  let spread;
  if (recentCycles.length === 0) spread = 3;
  else if (recentCycles.length < 3) spread = Math.min(7, Math.max(2, Math.round(sd ?? 3)));
  else spread = Math.min(7, Math.max(1, Math.round(sd)));

  // Period length: completed periods only (not one still in progress today).
  const lengths = periods.slice(0, -1).map((p) => p.length).filter((l) => l >= 2 && l <= 12);
  const lastP = periods[periods.length - 1];
  if (lastP && lastP.length >= 2) lengths.push(lastP.length);
  const recentLengths = lengths.slice(-6);
  const guessPeriod = settings.periodLength || 5;
  const periodLength = Math.round(
    weightedMean(recentLengths.length < 2 ? [guessPeriod, ...recentLengths] : recentLengths)
  );

  return { periods, cycles, cycleLength, periodLength, spread, confidence: recentCycles.length, missedGapOver: ref * 1.6 };
}

// Everything the screens need for one day ("today" by default).
export function predict(days, settings, today = todayKey()) {
  const model = learn(days, settings);
  const { periods, cycleLength, periodLength, spread } = model;
  const pastPeriods = periods.filter((p) => p.start <= today);
  const last = pastPeriods[pastPeriods.length - 1];
  if (!last) return { ...model, hasData: false };

  const cycleDay = diffDays(last.start, today) + 1;
  let nextStart = addDays(last.start, cycleLength);
  const daysUntil = diffDays(today, nextStart);
  const late = daysUntil < 0 ? -daysUntil : 0;
  const onPeriod = diffDays(last.end, today) <= 0 || (days[today] && days[today].period);
  const periodDay = onPeriod ? diffDays(last.start, today) + 1 : null;
  const yesterday = addDays(today, -1);
  const maybeStillOn = !onPeriod && last.end === yesterday && diffDays(last.start, today) < 10;

  // Ovulation is roughly 14 days before the next period.
  const ovulation = addDays(nextStart, -14);
  const fertileStart = addDays(ovulation, -5);
  const fertileEnd = addDays(ovulation, 1);
  const inFertile = today >= fertileStart && today <= fertileEnd && !onPeriod;

  return {
    ...model,
    hasData: true,
    lastStart: last.start,
    cycleDay,
    nextStart,
    rangeStart: addDays(nextStart, -spread),
    rangeEnd: addDays(nextStart, spread),
    daysUntil,
    late,
    onPeriod: !!onPeriod,
    periodDay,
    maybeStillOn,
    ovulation,
    fertileStart,
    fertileEnd,
    inFertile,
    ovulationToday: ovulation === today && !onPeriod,
  };
}

// Labels for every day in a range, for the calendar.
// Returns { 'YYYY-MM-DD': 'period' | 'predicted' | 'fertile' | 'ovulation' }
export function dayMarks(days, settings, from, to, today = todayKey()) {
  const marks = {};
  const model = learn(days, settings);
  const { periods, cycleLength, periodLength } = model;

  const setFertile = (nextStart) => {
    const ov = addDays(nextStart, -14);
    for (let i = -5; i <= 1; i++) {
      const k = addDays(ov, i);
      if (!marks[k]) marks[k] = i === 0 ? 'ovulation' : 'fertile';
    }
  };

  for (const k of Object.keys(days)) if (days[k] && days[k].period) marks[k] = 'period';

  // Fertile windows for past cycles (between logged periods)
  for (let i = 1; i < periods.length; i++) setFertile(periods[i].start);

  // Future: predicted periods and fertile windows
  const last = periods[periods.length - 1];
  if (last) {
    let start = addDays(last.start, cycleLength);
    // If the prediction has already passed, keep showing it from today
    if (start < today && !(days[today] && days[today].period)) start = today;
    setFertile(addDays(last.start, cycleLength));
    let guard = 0;
    while (start <= to && guard++ < 24) {
      for (let i = 0; i < periodLength; i++) {
        const k = addDays(start, i);
        if (!marks[k] && k >= today) marks[k] = 'predicted';
      }
      const next = addDays(start, cycleLength);
      setFertile(next);
      start = next;
    }
  }

  const out = {};
  for (const k of Object.keys(marks)) if (k >= from && k <= to) out[k] = marks[k];
  return out;
}
