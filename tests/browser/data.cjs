// Test data for the app, as saved in localStorage. "Today" is fixed to 2026-12-21.
const base = () => ({
  version: 1,
  setupDone: true,
  profile: { name: 'Sam', from: '', msg: '' },
  settings: { cycleLength: 28, periodLength: 5, theme: 'auto', fertile: true },
  days: {},
  notes: [],
  noteShownForPeriod: null,
  pinHash: null,
  lastBackup: '2026-12-01T10:00:00.000Z',
  backupNudgeDismissed: null,
});

function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function periods(starts, len = 5, extra = {}) {
  const days = {};
  for (const s of starts) for (let i = 0; i < len; i++) days[addDays(s, i)] = { period: true, flow: i < 2 ? 'Heavy' : 'Light', symptoms: [], moods: [], note: '', ...extra };
  return days;
}

function chain(start, cycles) {
  const out = [start];
  for (const c of cycles) out.push(addDays(out[out.length - 1], c));
  return out;
}

const S = {};

S.fresh = { version: 1, setupDone: false, profile: { name: '', from: '', msg: '' }, settings: { cycleLength: 28, periodLength: 5, theme: 'auto', fertile: true }, days: {}, notes: [], pinHash: null, lastBackup: null };

S.freshGift = { ...S.fresh, profile: { name: 'Samantha-Jane Alexandra', from: 'Your favourite person in the world', msg: 'I made this little app just for you, so you can keep track of things in a way that is private and yours. I love you very much and I hope it makes the hard days a tiny bit easier. '.repeat(2).trim() } };

// 28-day cycles, next period tomorrow (Dec 22)
S.typical = (() => {
  const d = base();
  d.days = periods(chain('2026-09-01', [28, 28, 28]));
  d.days['2026-12-18'] = { period: false, flow: null, symptoms: ['Cramps', 'Bloating', 'Tender breasts', 'Back pain'], moods: ['Sensitive', 'Irritable'], note: 'Felt rough in the afternoon, took a long walk which helped.' };
  d.days['2026-12-20'] = { period: false, flow: null, symptoms: ['Headache'], moods: ['Low'], note: '' };
  d.notes = [{ id: 'a1', text: 'You are doing great. Have a hot water bottle and a nap.', created: '2026-11-01T10:00:00.000Z', openedAt: '2026-11-25T09:00:00.000Z' }, { id: 'a2', text: 'Chocolate is allowed today.', created: '2026-11-02T10:00:00.000Z', openedAt: null }];
  return d;
})();

// On period day 3 today
S.onPeriod = (() => {
  const d = base();
  d.days = periods(chain('2026-08-25', [28, 29, 27]));
  for (let i = 0; i < 3; i++) d.days[addDays('2026-12-19', i)] = { period: true, flow: 'Medium', symptoms: ['Cramps'], moods: ['Low'], note: '' };
  return d;
})();

// Cycle day 14: fertile window, likely ovulation
S.fertile = (() => {
  const d = base();
  d.days = periods(chain('2026-08-18', [28, 28, 28, 28]));
  d.reminderOffered = true; // so the note prompt gets its turn
  return d;
})();

// 13 days late
S.late = (() => {
  const d = base();
  d.days = periods(chain('2026-07-21', [28, 28, 28, 28]));
  return d;
})();

// Stopped logging for months
S.longGap = (() => {
  const d = base();
  d.days = periods(chain('2026-05-01', [28, 28, 28]));
  return d;
})();

// Irregular cycles
S.irregular = (() => {
  const d = base();
  d.days = periods(chain('2026-03-02', [24, 35, 29, 41, 26, 33, 38, 25]), 4);
  return d;
})();

// Forgot to log one period: 28, 28, 56(=two cycles)
S.missedOne = (() => {
  const d = base();
  d.days = periods(chain('2026-08-01', [28, 28, 56]));
  return d;
})();

// Long 40-day cycles: ovulation sits near the end of the cycle strip
S.longCycle = (() => {
  const d = base();
  d.settings.cycleLength = 40;
  d.days = periods(chain('2026-08-12', [40, 40, 40]));
  return d;
})();

// Short 21-day cycles: ovulation sits close to the period at the start of the strip
S.shortCycle = (() => {
  const d = base();
  d.settings.cycleLength = 21;
  d.days = periods(chain('2026-11-02', [21, 21]), 4);
  return d;
})();

// Lots of data, long text everywhere
S.longText = (() => {
  const d = base();
  d.profile = { name: 'Samantha-Jane Alexandra W', from: 'Your favourite person', msg: 'A long message. '.repeat(30) };
  d.days = periods(chain('2025-01-05', Array(23).fill(28)));
  const all = ['Cramps', 'Headache', 'Bloating', 'Tender breasts', 'Back pain', 'Acne', 'Tired', 'Cravings', 'Nausea', 'Spotting'];
  d.days['2026-12-21'] = { period: false, flow: null, symptoms: all, moods: ['Happy', 'Calm', 'Energetic', 'Sensitive', 'Irritable', 'Low', 'Anxious'], note: 'Supercalifragilisticexpialidocious_and_a_very_long_word_without_spaces_that_might_overflow '.repeat(3) };
  d.notes = Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, text: 'Note number ' + i + ' ' + 'with a fairly long body of kind words. '.repeat(i + 1), created: '2026-10-0' + (i + 1) + 'T10:00:00.000Z', openedAt: i < 3 ? '2026-11-1' + i + 'T10:00:00.000Z' : null }));
  d.lastBackup = null;
  return d;
})();

// Backup nudge showing (using for >30 days, never backed up)
S.nudge = (() => {
  const d = S.typical;
  return { ...JSON.parse(JSON.stringify(d)), lastBackup: null };
})();

// PIN 1234 set
S.pin = (() => {
  const d = JSON.parse(JSON.stringify(S.typical));
  d.pinHash = '8053002f318edb9f3934986ca4b2fe626071db35f609345c0ed89a71d99c8797';
  return d;
})();

// Fertile window turned off
S.fertileOff = (() => {
  const d = JSON.parse(JSON.stringify(S.fertile));
  d.settings.fertile = false;
  return d;
})();

// Ready for a surprise note when logging today
S.surprise = (() => {
  const d = JSON.parse(JSON.stringify(S.typical));
  d.notes = [{ id: 's1', text: 'Hey you. Remember how strong you are. ' + 'You have got through every single one of these so far, and you will get through this one too. '.repeat(3), created: '2026-11-01T10:00:00.000Z', openedAt: null }];
  return d;
})();

// Set up, but no period logged yet
S.foodEmpty = base();

// Food: items ticked, long own items, 7-day list
S.foodBusy = (() => {
  const d = JSON.parse(JSON.stringify(S.onPeriod));
  d.setupDone = true;
  d.food = {
    days: 7,
    ticked: { oranges: '2026-12-20', strawberries: '2026-12-21', kiwi: '2026-12-21' },
    extras: [
      { id: 'x1', text: 'Hot water bottle refill and the extra-soft tissues with balm', done: false },
      { id: 'x2', text: 'Supercalifragilisticexpialidociousbiscuits', done: true },
    ],
  };
  return d;
})();

// Spotting logged on a plain day, a fertile day, the likely ovulation day and today
S.spotting = (() => {
  const d = JSON.parse(JSON.stringify(S.typical));
  const spot = { period: false, flow: 'Spotting', symptoms: [], moods: [], note: '' };
  for (const k of ['2026-12-05', '2026-12-08', '2026-12-15', '2026-12-21']) d.days[k] = { ...spot };
  d.notes = [];
  return d;
})();

// Period logged until yesterday, and today already has a mood logged
S.loggedAfterPeriod = (() => {
  const d = base();
  d.days = periods(chain('2026-08-25', [28, 29, 27]));
  for (const k of ['2026-12-19', '2026-12-20']) d.days[k] = { period: true, flow: 'Medium', symptoms: [], moods: [], note: '' };
  d.days['2026-12-21'] = { period: false, flow: null, symptoms: [], moods: ['Calm'], note: '' };
  return d;
})();

module.exports = { S, addDays, chain, periods };
