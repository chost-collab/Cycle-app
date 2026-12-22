// Everything is saved on this phone only, in the browser's local storage for this app.
// None of it is ever sent anywhere. (Reminders, if she turns them on, only send a time: see reminders.js.)

const KEY = 'cycle-app-data-v1';

const empty = () => ({
  version: 1,
  setupDone: false,
  profile: { name: '', from: '', msg: '' },
  settings: { cycleLength: 28, periodLength: 5, theme: 'auto', fertile: true },
  days: {}, // 'YYYY-MM-DD' -> { period, flow, symptoms: [], moods: [], social, libido, workout, note }
  notes: [], // { id, text, created, openedAt }
  noteShownForPeriod: null, // start date of the period a note was last shown in
  pinHash: null,
  lastBackup: null,
  backupNudgeDismissed: null,
});

// Spotting used to be a symptom; it is now a flow choice (and never a period day).
function migrate(d) {
  let changed = false;
  for (const k of Object.keys(d.days || {})) {
    const e = d.days[k];
    if (e && Array.isArray(e.symptoms) && e.symptoms.includes('Spotting')) {
      e.symptoms = e.symptoms.filter((x) => x !== 'Spotting');
      if (!e.period && (!e.flow || e.flow === 'None')) e.flow = 'Spotting';
      changed = true;
    }
  }
  return changed;
}

let data = load();
if (migrate(data)) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* keep going */ }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch (e) {
    return empty();
  }
}

export function get() {
  return data;
}

let afterSave = null;
export function onSave(fn) {
  afterSave = fn;
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
  afterSave?.();
  askToKeepData();
}

export function update(fn) {
  fn(data);
  save();
}

// Ask the phone to never clear this app's storage on its own.
let asked = false;
export async function askToKeepData() {
  if (asked || !navigator.storage || !navigator.storage.persist) return;
  asked = true;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch (e) {
    /* not supported: fine */
  }
}

export function hasAnyData() {
  return Object.keys(data.days).length > 0 || data.notes.length > 0;
}

// ---- Backup and restore ----

export function backupFile() {
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify({ app: 'cycle-app', ...data }, null, 2)], {
    type: 'application/json',
  });
  return { blob, name: `cycle-backup-${stamp}.json` };
}

export function markBackedUp() {
  update((d) => {
    d.lastBackup = new Date().toISOString();
  });
}

export function restoreFrom(text) {
  const parsed = JSON.parse(text);
  const plain = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (!plain(parsed) || parsed.app !== 'cycle-app' || !plain(parsed.days) ||
      (parsed.notes !== undefined && !Array.isArray(parsed.notes)) ||
      (parsed.settings !== undefined && !plain(parsed.settings))) {
    throw new Error('This file is not a Cycle backup.');
  }
  delete parsed.app;
  const base = empty();
  data = { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) }, notes: parsed.notes || [], setupDone: true };
  migrate(data);
  save();
}

// Deletes all logs and notes. The gift details (names, message) stay unless everything is asked for.
export function wipe(keepGift = true) {
  const profile = data.profile;
  localStorage.removeItem(KEY);
  data = empty();
  if (keepGift && profile && profile.name) {
    data.profile = profile;
    save();
  }
}

// ---- PIN ----

export async function hashPin(pin) {
  const bytes = new TextEncoder().encode('cycle-app:' + pin);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
