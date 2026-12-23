import * as store from './store.js';
import { STICKERS } from './stickers.js';
import { EXTRAS } from './extras.js';
import { FOOD_ICONS } from './food-icons.js';
import * as reminders from './reminders.js';
import { predict, dayMarks, findPeriods, learn, todayKey, addDays, diffDays, fromKey, toKey } from './cycle.js';
import { FOODS, AISLES, GOALS, EASY, FOOD_PHASES, todayFoods, shoppingList, loggedWord } from './food.js';

const app = document.getElementById('app');

const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Tender breasts', 'Back pain', 'Acne', 'Tired', 'Cravings', 'Nausea'];
const MOODS = ['Happy', 'Calm', 'Energetic', 'Sensitive', 'Irritable', 'Low', 'Anxious'];
const FLOWS = ['None', 'Spotting', 'Light', 'Medium', 'Heavy'];
const PERIOD_FLOWS = ['Light', 'Medium', 'Heavy']; // Spotting is not a period day
// The extra questions on step 4: [saved field, title, [[sticker key, tile label, chip label], ...]]
const EXTRA_QS = [
  ['social', 'Socialising', [['SocialAlone', 'Me time', 'Me time'], ['SocialSome', 'Small plans', 'Small plans'], ['SocialParty', 'Social butterfly', 'Social butterfly']]],
  ['libido', 'Sex drive', [['LibidoLow', 'Low', 'Low sex drive'], ['LibidoSome', 'Some', 'Some sex drive'], ['LibidoHigh', 'High', 'High sex drive']]],
  ['workout', 'Workout motivation', [['WorkoutRest', 'Rest day', 'Rest day'], ['WorkoutGentle', 'Gentle', 'Gentle workout'], ['WorkoutHard', 'Go hard', 'Go hard workout']]],
];

// Approved animal stickers (inline SVG). The visible text label always goes with them,
// so the picture itself is hidden from screen readers.
const sticker = (key, cls = 'sticker') =>
  STICKERS[key] || EXTRAS[key] ? `<span class="${cls}" aria-hidden="true">${STICKERS[key] || EXTRAS[key]}</span>` : '';
const bear = (key, size) =>
  EXTRAS[key] || STICKERS[key]
    ? `<span class="bear" aria-hidden="true" style="width:${size}px;height:${size}px">${EXTRAS[key] || STICKERS[key]}</span>`
    : '';
const BADGE = {
  drop: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5C8 1.5 3 7.2 3 10.2a5 5 0 0 0 10 0C13 7.2 8 1.5 8 1.5z" fill="#C2457A" stroke="#fff" stroke-width="1.5"/></svg>',
  spot: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5C8 3.5 4.5 7.6 4.5 9.8a3.5 3.5 0 0 0 7 0C11.5 7.6 8 3.5 8 3.5z" fill="#E27BA3" stroke="#fff" stroke-width="1.5"/></svg>',
  sparkle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0.8l1.7 4.9 4.9 1.7-4.9 1.7L8 14l-1.7-4.9L1.4 7.4l4.9-1.7z" fill="#F2C14E" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>',
};
const stickerChip = (key, label, style = '') =>
  `<span class="chip sticker-chip" ${style ? `style="${style}"` : ''}>${sticker(key, 'chip-sticker')}${esc(label)}</span>`;
// Sticker chips for everything logged on a day (Today and the Calendar day card)
function dayTags(entry) {
  const tags = [];
  if (!entry) return tags;
  if (entry.flow && entry.flow !== 'None')
    tags.push(stickerChip(entry.flow, entry.flow === 'Spotting' ? 'Spotting' : `${entry.flow} flow`, 'background:var(--rose-soft);color:var(--rose-text)'));
  (entry.moods || []).forEach((x) => tags.push(stickerChip(x, x)));
  (entry.symptoms || []).forEach((x) => tags.push(stickerChip(x, x, 'background:var(--peach);color:var(--peach-text)')));
  for (const [field, , opts] of EXTRA_QS) {
    const o = opts.find((x) => x[0] === entry[field]);
    if (o) tags.push(stickerChip(o[0], o[2], 'background:var(--ring-bg);color:var(--text)'));
  }
  return tags;
}

// Short-lived screen state (not saved)
const ui = {
  unlocked: false,
  pinEntry: '',
  pinError: '',
  calMonth: null, // 'YYYY-MM'
  selected: null,
  draft: null, // log being edited
  draftDate: null,
  installPrompt: null,
  waitingWorker: null,
  surprise: null, // note being shown
  remindAsk: null, // the pop-up saying what the timer can tell: 'on' or 'due'
  pinSetup: null, // { first: '' , stage: 'first'|'confirm', entry: '' }
};

// ---------- helpers ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function longDate(key) {
  const d = fromKey(key);
  return `${WD[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
function shortDate(key) {
  const d = fromKey(key);
  return `${WD[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}
function dayMonth(key) {
  const d = fromKey(key);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}
function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

const icon = {
  close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  gear: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  today: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>',
  cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  bars: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 19V11M12 19V5M19 19v-6"/></svg>',
  mail: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 7l8 6 8-6"/><rect x="3" y="5" width="18" height="14" rx="3"/></svg>',
  heart: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  food: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8c-1.6-1.4-5-1.4-6.4 1.2-1.5 2.8-.4 7.3 2.2 9.8 1.3 1.2 2.7 1 4.2.3 1.5.7 2.9.9 4.2-.3 2.6-2.5 3.7-7 2.2-9.8C17 6.6 13.6 6.6 12 8z"/><path d="M12 8c0-2 .8-3.6 2.8-4.6"/></svg>',
  chev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
};

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

function applyTheme() {
  const pref = store.get().settings.theme;
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#1f1629' : '#f8f2fb';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

// ---------- routing ----------

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  return { name: name || 'today', arg };
}
function go(hash) {
  if (location.hash === '#' + hash) render();
  else location.hash = hash;
}
window.addEventListener('hashchange', () => {
  const sheetMove = !!ui.sheet || route().name === 'log';
  ui.surprise = null;
  ui.phaseInfo = null;
  ui.remindAsk = null;
  if (ui.sheet && route().name !== 'log') commitSheet(); // closing the Log pop-up saves it
  if (!ui.sheet) ui.draft = null;
  render();
  if (!sheetMove) window.scrollTo(0, 0); // keep the screen under the pop-up where it was
});

function nav(current) {
  const tab = (hash, label, ic) =>
    `<a href="#${hash}" ${current === hash ? 'aria-current="page"' : ''}>${ic}${label}</a>`;
  return `<nav class="tabs" aria-label="Main">
    ${tab('today', 'Today', icon.today)}
    ${tab('calendar', 'Calendar', icon.cal)}
    ${tab('log', 'Log', icon.plus)}
    ${tab('food', 'Food', icon.food)}
    ${tab('history', 'History', icon.bars)}
  </nav>`;
}

// ---------- render ----------

function render() {
  applyTheme();
  const data = store.get();
  let html = '';
  let withNav = false;

  if (data.pinHash && !ui.unlocked) {
    html = lockScreen();
  } else if (!data.setupDone) {
    html = setupScreen();
  } else {
    const r = route();
    withNav = true;
    switch (r.name) {
      case 'calendar': html = calendarScreen(); break;
      case 'log': {
        const today = todayKey();
        let date = r.arg;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date > today) {
          date = today;
          history.replaceState(null, '', '#log/' + today); // pin the day, so midnight can't swap it
        }
        if (!ui.sheet || ui.sheet.date !== date) openSheet(date);
        html = { calendar: calendarScreen, history: historyScreen, food: foodScreen }[ui.sheet.under]?.() ?? todayScreen();
        break;
      }
      case 'history': html = historyScreen(); break;
      case 'food': html = foodScreen(); break;
      case 'settings': html = settingsScreen(); withNav = false; break;
      case 'notes': html = notesScreen(); withNav = false; break;
      case 'pin': html = pinSetupScreen(); withNav = false; break;
      case 'gift': html = `<section class="screen"><div class="header-left"><a class="icon-btn" href="#settings" aria-label="Back">${icon.back}</a></div>${giftCard()}</section>`; withNav = false; break;
      default: html = todayScreen();
    }
    if (withNav) html += nav(r.name === 'log' ? 'log' : r.name in { calendar: 1, history: 1, food: 1 } ? r.name : 'today');
    if (r.name === 'log' && ui.sheet) html += sheetHtml();
    else ui.lastRoute = r.name;
    if (ui.surprise) html += surpriseOverlay();
    else if (ui.remindAsk) html += remindAsk();
    else if (ui.phaseInfo && PHASES[ui.phaseInfo]) html += phaseInfo();
  }
  app.classList.toggle('with-nav', withNav);
  const oldBody = app.querySelector('.sheet-body');
  const keepScroll = oldBody && ui.sheet && oldBody.dataset.step === String(ui.sheet.step) ? oldBody.scrollTop : 0;
  app.innerHTML = html;
  document.body.classList.toggle('no-scroll', !!app.querySelector('.sheet'));
  fixStrip();
  const body = app.querySelector('.sheet-body');
  if (body) body.scrollTop = keepScroll;
  if (body && ui.sheet.focus) {
    const f = ui.sheet.focus === 'note' ? document.getElementById('note') : document.getElementById('sheet-q');
    ui.sheet.focus = null;
    f?.focus({ preventScroll: f.id !== 'note' });
  }
}

// ---------- setup ----------

// ---------- personal touches (from the link she was sent; saved on her phone only) ----------

function readGiftLink() {
  const q = new URLSearchParams(location.search);
  if (!q.has('name') && !q.has('from') && !q.has('msg')) return;
  store.update((d) => {
    d.profile = { ...(d.profile || {}) };
    if (q.get('name')) d.profile.name = q.get('name').slice(0, 40);
    if (q.get('from')) d.profile.from = q.get('from').slice(0, 40);
    if (q.get('msg')) d.profile.msg = q.get('msg').slice(0, 600);
  });
  // Tidy the address bar so the details aren't left in the link
  history.replaceState(null, '', location.pathname + location.hash);
}

function giftCard() {
  const p = store.get().profile || {};
  if (!p.from && !p.msg) return '';
  return `<div class="card" style="align-items:center;text-align:center;gap:12px;padding:24px 20px">
    ${bear('Gift', 110)}
    ${p.from ? `<p class="muted small" style="font-weight:700">A little gift from ${esc(p.from)}</p>` : ''}
    ${p.name ? `<h2 style="font-size:22px">Made just for you, ${esc(p.name)}</h2>` : ''}
    ${p.msg ? `<p class="note-text" style="font-size:17px">${esc(p.msg)}</p>` : ''}
  </div>`;
}

let setupDraft = null;
function setupScreen() {
  const prof = store.get().profile || {};
  if (!setupDraft) {
    setupDraft = {
      step: prof.name || prof.from ? 'welcome' : 'gift',
      name: prof.name || '', from: prof.from || '', msg: prof.msg || '',
      last: '', unsure: false, cycle: 28, period: 5,
    };
  }
  const s = setupDraft;
  const stepper = (action, value) => `<div class="stepper" style="justify-content:center">
      <button class="icon-btn" style="background:var(--lilac-soft);color:var(--text);width:56px;height:56px;border-radius:28px;font-size:24px" data-action="${action}" data-v="-1" aria-label="Fewer days">−</button>
      <output aria-live="polite" style="font-size:44px">${value}</output>
      <button class="icon-btn" style="background:var(--lilac-soft);color:var(--text);width:56px;height:56px;border-radius:28px;font-size:24px" data-action="${action}" data-v="1" aria-label="More days">+</button>
    </div><p class="muted center">days</p>`;
  const steps = ['last', 'cycle', 'period'];
  const idx = steps.indexOf(s.step);
  const progress = idx < 0 ? '' : `<div class="pin-dots" aria-label="Question ${idx + 1} of 3">${steps
    .map((_, i) => `<i class="${i <= idx ? 'on' : ''}"></i>`).join('')}</div>`;
  const nav = (nextLabel = 'Next') => `<div class="btn-row" style="margin-top:auto">
      <button class="btn ghost" data-action="setup-back">Back</button>
      <button class="btn" data-action="setup-next">${nextLabel}</button></div>`;
  const q = (title, body) => `<section class="screen" style="min-height:100vh">
      <div style="padding-top:8px">${progress}</div>
      <div style="display:flex;flex-direction:column;gap:14px;margin-top:24px">${title}${body}</div>`;

  switch (s.step) {
    case 'gift':
      return `<section class="screen" style="min-height:100vh">
        <div style="padding-top:12px"><h1>Setting this up as a gift?</h1>
          <p class="muted" style="margin-top:6px;line-height:1.5">Fill this in before you hand the phone over. It's saved only on this phone.</p></div>
        <div class="card"><label for="g-name">Their name</label>
          <input type="text" id="g-name" value="${esc(s.name)}" data-input="setup-name" autocomplete="off"></div>
        <div class="card"><label for="g-from">Your name</label>
          <input type="text" id="g-from" value="${esc(s.from)}" data-input="setup-from" autocomplete="off"></div>
        <div class="card"><label for="g-msg">A message for them (optional)</label>
          <textarea id="g-msg" data-input="setup-msg" style="min-height:96px">${esc(s.msg)}</textarea></div>
        <button class="btn" data-action="gift-done">Continue</button>
        <button class="btn ghost small" data-action="gift-skip">Skip, I'm setting it up for myself</button>
        <button class="btn ghost small" data-action="restore">Restore from a backup file</button>
      </section>`;
    case 'welcome':
      return `<section class="screen" style="min-height:100vh;justify-content:center;text-align:center;align-items:center;gap:20px">
        ${bear('Gift', 130)}
        <h1 style="font-size:32px">${s.name ? `Welcome, ${esc(s.name)}` : 'Welcome'}</h1>
        ${s.from ? `<p class="muted" style="font-weight:700">A little gift from ${esc(s.from)}, made just for you</p>` : ''}
        ${s.msg ? `<div class="card" style="width:100%"><p class="note-text" style="font-size:17px">${esc(s.msg)}</p></div>` : ''}
        <p class="muted" style="line-height:1.5;max-width:320px">A private period tracker. Everything you log stays on this phone and is never sent anywhere.</p>
        <button class="btn" style="width:100%;margin-top:12px" data-action="setup-next">Let's begin</button>
      </section>`;
    case 'last':
      return q(`${bear('SetupCalendar', 130)}<h1>When did your last period start?</h1>`, `
        <input type="date" id="last" aria-label="Start date of your last period" value="${s.last}" max="${todayKey()}" data-input="setup-last" style="font-size:20px;padding:16px">
        <button class="btn ghost small" data-action="setup-unsure">I don't remember</button>
        <p class="muted small">No problem if not. Just log your next period when it starts.</p>`) + nav() + '</section>';
    case 'cycle':
      return q(`${bear('SetupCycle', 130)}<h1>How long is your cycle, usually?</h1>`, `
        <p class="muted" style="line-height:1.5">From the first day of one period to the first day of the next. Not sure? Leave it at 28. The app learns your real pattern as you go.</p>
        ${stepper('setup-cycle', s.cycle)}`) + nav() + '</section>';
    case 'period':
      return q(`${bear('Light', 130)}<h1>How many days does your period usually last?</h1>`, `
        <p class="muted" style="line-height:1.5">A rough guess is fine.</p>
        ${stepper('setup-period', s.period)}`) + nav("All set") + '</section>';
  }
  return '';
}

const SETUP_ORDER = ['gift', 'welcome', 'last', 'cycle', 'period'];
function setupMove(dir) {
  const s = setupDraft;
  let i = SETUP_ORDER.indexOf(s.step) + dir;
  if (i >= SETUP_ORDER.length) return finishSetup();
  if (i < 1 && dir < 0) i = (store.get().profile || {}).name || s.name ? 1 : 0; // don't send her back to the gift form
  s.step = SETUP_ORDER[Math.max(0, i)];
  render();
}

function finishSetup() {
  const s = setupDraft;
  const today = todayKey();
  store.update((d) => {
    d.profile = { ...(d.profile || {}), name: s.name.trim().slice(0, 40), from: s.from.trim().slice(0, 40), msg: s.msg.trim().slice(0, 600) };
    d.settings.cycleLength = s.cycle;
    d.settings.periodLength = s.period;
    // Mark her last period on the calendar so predictions have a starting point.
    for (let i = 0; s.last && i < s.period; i++) {
      const k = addDays(s.last, i);
      if (k >= today) break; // never assume today is a period day; the app asks instead
      d.days[k] = { ...(d.days[k] || {}), period: true, flow: d.days[k]?.flow || null, estimated: true };
    }
    d.setupDone = true;
  });
  setupDraft = null;
  go('today');
}

// ---------- Today ----------

function ringSvg(p) {
  const r = 96;
  const circ = 2 * Math.PI * r;
  const total = Math.max(p.cycleLength, p.cycleDay);
  const progress = Math.min(1, p.cycleDay / total);
  const periodPart = Math.min(1, p.periodLength / total);
  return `<svg viewBox="0 0 220 220" aria-hidden="true">
    <circle cx="110" cy="110" r="${r}" fill="none" stroke="var(--ring-bg)" stroke-width="18"/>
    <circle cx="110" cy="110" r="${r}" fill="none" stroke="var(--lilac)" stroke-width="18" stroke-linecap="round"
      stroke-dasharray="${circ * progress} ${circ}" transform="rotate(-90 110 110)"/>
    <circle cx="110" cy="110" r="${r}" fill="none" stroke="var(--pink)" stroke-width="18" stroke-linecap="round"
      stroke-dasharray="${circ * Math.min(progress, periodPart)} ${circ}" transform="rotate(-90 110 110)"/>
  </svg>`;
}

function hour(now = new Date()) {
  const h = now.getHours();
  if ((h === 11 || h === 23) && now.getMinutes() === 11) return "It's eleven eleven";
  return h >= 23 || h < 6 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
// Keep the greeting right while Today is open (for 11:11 and the changes of time of day)
setInterval(() => {
  const g = app.querySelector('.today-greeting');
  if (g && g.textContent !== hour()) g.textContent = hour();
}, 15000);

const BEAR_FACE = '<g><circle cx="-8" cy="-8" r="5.5" fill="#9A6445" stroke="#fff" stroke-width="2.5"/><circle cx="8" cy="-8" r="5.5" fill="#9A6445" stroke="#fff" stroke-width="2.5"/><circle r="12" fill="#9A6445" stroke="#fff" stroke-width="3"/><ellipse cy="3.5" rx="5" ry="3.6" fill="#F8E6D8"/><circle cx="-4.2" cy="-2" r="1.6" fill="#24122C"/><circle cx="4.2" cy="-2" r="1.6" fill="#24122C"/><ellipse cy="2" rx="1.6" ry="1.1" fill="#24122C"/></g>';
const SPARKLE = '<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="M0,-8 Q1.5,-1.5 8,0 Q1.5,1.5 0,8 Q-1.5,1.5 -8,0 Q-1.5,-1.5 0,-8Z" fill="#FFD15C" stroke="#3E2A4F" stroke-width="1"/></svg>';

// Her cycle as a labelled strip: period, fertile window and ovulation written on it, a bear above today.
// Period length and likely ovulation day, as cycle-day numbers for this cycle
function cycleDays(p, data) {
  const L = p.cycleLength;
  const current = findPeriods(data.days).filter((x) => x.start <= todayKey()).pop();
  const perLen = Math.min(L, Math.max(p.periodLength, current ? current.length : 0));
  const ov = Math.max(perLen + 2, Math.min(L, diffDays(p.lastStart, p.ovulation) + 1));
  return { perLen, ov };
}

// The four phases of the cycle, with a short plain-English explanation of each
const PHASES = {
  menstrual: ['Menstrual phase', 'Days 1 to about 5',
    "The lining of the womb sheds, which is the bleeding. Oestrogen and progesterone are at their lowest, so tiredness, cramps and low energy are common."],
  follicular: ['Follicular phase', 'From the period until ovulation',
    'Rising oestrogen helps an egg mature in the ovary, and the womb lining starts to build up again. Energy and mood often lift during these days.'],
  ovulatory: ['Ovulatory phase', 'Around the middle of the cycle',
    'A surge of luteinising hormone (LH) makes the ovary release an egg, which lives for about a day. This is the most fertile time of the cycle.'],
  luteal: ['Luteal phase', 'From ovulation until the next period',
    "Usually lasts about 14 days. Progesterone rises to get the womb ready. If there's no pregnancy, hormones fall in the last few days, which can bring PMS such as bloating, tender breasts or mood changes."],
};
function phaseFor(p, data, fertileOn) {
  if (p.onPeriod) return 'menstrual';
  if (p.cycleDay > p.cycleLength * 2) return null;
  const { ov } = cycleDays(p, data);
  const d = p.cycleDay;
  if (fertileOn && d >= ov - 1 && d <= ov + 1) return 'ovulatory';
  return d <= ov ? 'follicular' : 'luteal';
}

function phaseInfo() {
  const [name, when, text] = PHASES[ui.phaseInfo];
  return `<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="phase-title" data-action="close-phase">
    <div class="card phase-card">
      <h1 id="phase-title" style="font-size:24px">${name}</h1>
      <p class="muted small" style="margin-top:-8px;font-weight:700">${when}</p>
      <p style="text-align:left">${text}</p>
      <button class="btn purple" style="width:100%" data-action="close-phase">Got it</button>
    </div>
  </div>`;
}

function cycleStrip(p, data, fertileOn) {
  const L = p.cycleLength;
  const pct = (x) => `${(x / L) * 100}%`;
  const at = (d) => `${((d - 0.5) / L) * 100}%`;
  const { perLen, ov } = cycleDays(p, data);
  const day = Math.min(Math.max(1, p.cycleDay), L);
  const seg = (from, to, cls, text = '') =>
    to < from ? '' : `<div class="${cls}" style="left:${pct(from - 1)};width:${pct(to - from + 1)}">${text}</div>`;
  const fStart = Math.max(perLen + 1, ov - 5);
  const fertile = fertileOn
    ? seg(fStart, ov - 1, 'fe', 'Fertile') + seg(ov + 1, Math.min(L, ov + 1), 'fe') + seg(ov, ov, 'ov', SPARKLE)
    : '';
  const label = `Cycle strip: period days 1 to ${perLen}${fertileOn ? `, fertile days ${fStart} to ${Math.min(L, ov + 1)}, likely ovulation day ${ov}` : ''}, today is day ${p.cycleDay}`;
  return `<div class="strip${fertileOn ? '' : ' no-ov'}">
    <div class="mk" style="left:clamp(16px, ${at(day)}, calc(100% - 16px))" aria-hidden="true">${EXTRAS.BearMarker || `<svg viewBox="-16 -18 32 32">${BEAR_FACE}</svg>`}</div>
    <div class="bar" role="img" aria-label="${label}">${seg(1, perLen, 'pe', 'Period')}${fertile}</div>
    <div class="ends hide-compact" aria-hidden="true"><span>Day 1</span><span>Day ${L}</span></div>
    ${fertileOn ? `<div class="ovl" style="left:${at(ov)}" aria-hidden="true">Ovulation</div>` : ''}
  </div>`;
}

// Keep the strip's labels apart at big text sizes: the Ovulation label stays inside the
// card, and a Day 1 / Day N end label it would touch is hidden.
function fixStrip() {
  const strip = app.querySelector('.strip');
  // A segment too narrow for its word (short cycles at big text) drops the word
  strip?.querySelectorAll('.bar > .pe, .bar > .fe').forEach((e) => {
    e.classList.remove('no-text');
    if (e.textContent && e.scrollWidth > e.clientWidth + 1) e.classList.add('no-text');
  });
  const ovl = strip && strip.querySelector('.ovl');
  if (!ovl) return;
  ovl.style.marginLeft = '0px';
  const s = strip.getBoundingClientRect();
  let r = ovl.getBoundingClientRect();
  const shift = r.left < s.left ? s.left - r.left : r.right > s.right ? s.right - r.right : 0;
  if (shift) { ovl.style.marginLeft = shift + 'px'; r = ovl.getBoundingClientRect(); }
  strip.querySelectorAll('.ends span').forEach((e) => {
    e.style.visibility = '';
    const b = e.getBoundingClientRect();
    if (b.width && b.right + 6 > r.left && b.left - 6 < r.right) e.style.visibility = 'hidden';
  });
}
window.addEventListener('resize', fixStrip);

function buddyCard(phase, loggedToday) {
  const hello = 'Hi there';
  const idle = loggedToday ? 'All logged for today. Have a great day!' : 'Nothing to log yet. Have a great day!';
  const b = {
    period: ['BuddyPeriod', 'Be gentle with yourself', 'A warm hug, water and rest help.', 'var(--buddy-period)'],
    fertile: ['BuddyFertile', 'Blooming days', 'Energy is often higher this week.', 'var(--buddy-fertile)'],
    soon: ['BuddyPMS', 'Get ready', 'Pop pads and a treat in your bag.', 'var(--buddy-soon)'],
    steady: ['BuddyHello', hello, idle, 'var(--card)'],
    none: ['BuddyHello', hello, idle, 'var(--card)'],
  }[phase];
  return `<div class="buddy hide-compact" style="background:${b[3]}">${bear(b[0], 96)}<div><b>${b[1]}</b><span>${b[2]}</span></div></div>`;
}

function todayScreen() {
  const data = store.get();
  const today = todayKey();
  const p = predict(data.days, data.settings, today);
  const fertileOn = data.settings.fertile !== false;
  let main = '';
  let buddyPhase = 'none';

  if (!p.hasData) {
    main = `<div class="card ring-card"><p class="headline">No periods logged yet</p>
      <p class="muted">Log the day your next period starts and predictions will begin.</p></div>`;
  } else {
    let headline, sub;
    if (p.onPeriod) {
      headline = `Period day ${p.periodDay}`;
      sub = '';
    } else if (p.cycleDay > p.cycleLength * 2) {
      headline = "Haven't logged in a while?";
      sub = 'Log your latest period and predictions will catch up';
    } else if (p.late > 0) {
      headline = `Period ${plural(p.late, 'day')} later than expected`;
      sub = `Cycles vary, so this is often nothing to worry about`;
    } else if (p.daysUntil === 0) {
      headline = 'Period expected today';
      sub = `Likely between ${dayMonth(p.rangeStart)} and ${dayMonth(p.rangeEnd)}`;
    } else {
      headline = `Period in ${plural(p.daysUntil, 'day')}`;
      sub =
        p.spread <= 1
          ? `Expected around ${shortDate(p.nextStart)}`
          : `Likely between ${dayMonth(p.rangeStart)} and ${dayMonth(p.rangeEnd)}`;
    }
    // Phase: drives the pill and the buddy bear
    let phase = 'steady';
    if (p.onPeriod) phase = 'period';
    else if (fertileOn && p.inFertile) phase = 'fertile';
    else if (p.daysUntil <= 3 && p.cycleDay <= p.cycleLength * 2) phase = 'soon';
    const pill = {
      period: ['var(--rose-soft)', 'var(--rose-text)', 'On your period'],
      fertile: ['var(--lilac-soft)', 'var(--lilac-text)', 'Fertile window'],
      steady: ['var(--ring-bg)', 'var(--lilac-text)', 'In between'],
      soon: ['var(--peach)', 'var(--peach-text)', 'Period soon'],
    }[phase];
    buddyPhase = phase;
    const phaseKey = phaseFor(p, data, fertileOn);

    main = `<div class="card center today-card">
      <div class="big-day"><b>Day ${p.cycleDay}</b><span class="muted">of about ${p.cycleLength}</span></div>
      <span class="pill" style="background:${pill[0]};color:${pill[1]}">${pill[2]}</span>
      ${cycleStrip(p, data, fertileOn)}
      <p class="headline">${headline}</p>
      ${sub ? `<p class="muted hide-compact" style="margin-top:-4px">${sub}</p>` : ''}
      ${phaseKey ? `<button class="phase-btn hide-compact" data-action="phase-info" data-v="${phaseKey}" aria-label="${PHASES[phaseKey][0]}: what this means">${PHASES[phaseKey][0]}<span class="i" aria-hidden="true">i</span></button>` : ''}
    </div>`;
  }

  // Main action
  let action;
  // Days since her last logged period ended (-1 if none yet)
  const lastEnded = findPeriods(data.days).filter((x) => x.start <= today).pop();
  const sinceEnded = lastEnded && !p.onPeriod ? diffDays(lastEnded.end, today) : -1;
  const justEnded = sinceEnded >= 1 && sinceEnded <= 7; // too soon for a new period
  if (p.hasData && data.days[today] && (p.onPeriod || p.maybeStillOn || justEnded)) {
    // Today is already logged, so offer to change it rather than log it again
    action = `<button class="btn ghost" data-action="open-log" data-date="${today}">Edit today's log</button>`;
  } else if (p.hasData && p.onPeriod) {
    action = `<button class="btn" data-action="open-log" data-date="${today}">Log today's flow</button>`;
  } else if (p.hasData && p.maybeStillOn) {
    action = `<div class="card"><h2>Still on your period?</h2>
      <div class="btn-row"><button class="btn small" data-action="open-log" data-date="${today}" data-flow="${esc(data.days[lastEnded?.end]?.flow || 'Light')}">Yes, log today</button>
      <button class="btn ghost small" data-action="period-ended">It's ended</button></div></div>`;
    if (data.endedOn === today) action = `<button class="btn ghost" data-action="open-log" data-date="${today}">Log today</button>`;
  } else if (p.hasData && justEnded) {
    // Her period only just ended, so don't suggest a new one. Logging still opens the questions.
    action = `<button class="btn ghost" data-action="open-log" data-date="${today}">Log today</button>`;
  } else {
    action = `<button class="btn" data-action="open-log" data-date="${today}" data-flow="unset">Log period started</button>`;
  }

  // Prompt cards: only the first of these that applies shows, so the day card stays in view.
  // The next one appears once she has dealt with it.
  const prompts = { update: '', install: '', backup: '', remind: '', note: '' };
  if (ui.waitingWorker) {
    prompts.update = `<div class="banner"><p><b>Update ready</b></p><p class="muted small">A new version of the app is ready. Your data stays as it is.</p>
      <button class="btn purple small" data-action="update-now">Tap to refresh</button></div>`;
  }
  if (ui.installPrompt) {
    prompts.install = `<div class="banner hide-compact"><p><b>Add Cycle to your home screen</b></p><p class="muted small">So it opens like any other app, even offline.</p>
      <button class="btn purple small" data-action="install">Install</button></div>`;
  }
  const lastB = data.lastBackup ? diffDays(data.lastBackup.slice(0, 10), today) : null;
  const nudged = data.backupNudgeDismissed ? diffDays(data.backupNudgeDismissed, today) : 999;
  const firstDay = Object.keys(data.days).sort()[0];
  const usingFor = firstDay ? diffDays(firstDay, today) : 0;
  if (usingFor > 30 && (lastB === null || lastB > 30) && nudged > 30) {
    prompts.backup = `<div class="banner hide-compact"><p><b>Time for a backup</b></p>
      <p class="muted small">Save a copy of your data to this phone, just in case.</p>
      <div class="btn-row"><button class="btn purple small" data-action="backup">Save backup</button>
      <button class="btn ghost small" data-action="dismiss-backup">Later</button></div></div>`;
  }

  // Gentle nudge to write a note: a few days after her period ends, once per cycle.
  const lastP = findPeriods(data.days).filter((x) => x.start <= today).pop();
  const sinceEnd = lastP ? diffDays(lastP.end, today) : -1;
  if (data.notes && lastP && !p.onPeriod && sinceEnd >= 3 && sinceEnd <= 10 && data.notePromptFor !== lastP.start) {
    prompts.note = `<div class="banner note-banner hide-compact">
      ${bear('Note', 56)}
      <div class="note-banner-text">
        <p><b>Feeling good today?</b></p>
        <p class="muted small">Leave a kind note for your future self. It might pop up on a day you need it.</p>
        <div class="btn-row"><button class="btn purple small" data-action="note-nudge" data-v="write" data-p="${lastP.start}">Write a note</button>
        <button class="btn ghost small" data-action="note-nudge" data-v="later" data-p="${lastP.start}">Not now</button></div>
      </div></div>`;
  }

  // One-time offer of reminders to log
  if (reminders.available() && !reminders.isOn() && !data.reminderOffered && p.hasData) {
    prompts.remind = `<div class="banner note-banner hide-compact">
      ${bear('SetupCalendar', 56)}
      <div class="note-banner-text">
        <p><b>Want a reminder to log?</b></p>
        <p class="muted small">A small nudge in the evening, only on days you haven't logged yet.</p>
        <div class="btn-row"><button class="btn purple small" data-action="remind-ask">Turn on</button>
        <button class="btn ghost small" data-action="remind-no">No thanks</button></div>
      </div></div>`;
  }

  const quick = [
    ['Flow', 'Medium', 0],
    ['Symptoms', 'Cramps', 1],
    ['Mood', 'Happy', 2],
    ['Note', 'Note', 3],
  ]
    .map(([l, k, step]) => `<button data-action="open-log" data-date="${today}" data-step="${step}"${step === 3 ? ' data-note="1"' : ''}>${k ? sticker(k, 'quick-sticker') : '<span class="blob" style="background:#dce7f5"></span>'}${l}</button>`)
    .join('');
  const todayTags = dayTags(data.days[today]);

  return `<section class="screen">
    <div class="header today-header">
      <div class="hide-compact"><p class="muted small" style="font-weight:600">${longDate(today)}</p>
        <h1><span class="today-greeting">${hour()}</span>${(data.profile || {}).name ? ', ' + esc(data.profile.name) : ''}</h1></div>
      <a class="icon-btn" href="#settings" aria-label="Settings">${icon.gear}</a>
    </div>
    ${Object.values(prompts).find(Boolean) || ''}
    ${main}
    ${buddyCard(buddyPhase, !!data.days[today])}
    ${action}
    <div class="hide-compact" style="display:flex;flex-direction:column;gap:10px">
      <h2 style="font-size:15px">How are you today?</h2>
      <div class="quick">${quick}</div>
      ${todayTags.length ? `<div class="chips" aria-label="Logged today">${todayTags.join('')}</div>` : ''}
    </div>
  </section>`;
}

// ---------- Calendar ----------

function calendarScreen() {
  const data = store.get();
  const today = todayKey();
  if (!ui.calMonth) ui.calMonth = today.slice(0, 7);
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = toKey(new Date(y, m - 1, 1, 12));
  const daysIn = new Date(y, m, 0).getDate();
  const last = addDays(first, daysIn - 1);
  let marks = dayMarks(data.days, data.settings, first, last, today);
  if (data.settings.fertile === false) {
    marks = Object.fromEntries(Object.entries(marks).filter(([, v]) => v === 'period' || v === 'predicted'));
  }
  const lead = (fromKey(first).getDay() + 6) % 7; // Monday first
  const sel = ui.selected || today;

  let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="wd" aria-hidden="true">${d}</span>`).join('');
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  for (let d = 1; d <= daysIn; d++) {
    const k = addDays(first, d - 1);
    const spot = data.days[k]?.flow === 'Spotting' && marks[k] !== 'period' && marks[k] !== 'ovulation';
    const cls = ['cal-day', marks[k] || '', spot ? 'spotting' : '', k === today ? 'today' : '', k === sel ? 'selected' : ''].join(' ');
    const logged = data.days[k] && (data.days[k].symptoms?.length || data.days[k].moods?.length || data.days[k].note);
    const label = `${longDate(k)}${spot ? ', spotting' : ''}${marks[k] ? ', ' + ({ period: 'period', predicted: 'predicted period', fertile: 'fertile window', ovulation: 'likely ovulation' })[marks[k]] : ''}`;
    cells += `<button class="${cls}" data-action="select-day" data-date="${k}" aria-label="${label}"><span class="${logged ? 'has-log' : ''}">${d}${marks[k] === 'period' ? `<i class="cal-badge">${BADGE.drop}</i>` : spot ? `<i class="cal-badge">${BADGE.spot}</i>` : marks[k] === 'ovulation' ? `<i class="cal-badge">${BADGE.sparkle}</i>` : ''}</span></button>`;
  }

  // Selected day details
  const entry = data.days[sel];
  const p = predict(data.days, data.settings, today);
  const periods = findPeriods(data.days).filter((x) => x.start <= sel);
  const cd = periods.length ? diffDays(periods[periods.length - 1].start, sel) + 1 : null;
  const facts = [];
  if (cd && sel <= today) facts.push(`Cycle day ${cd}`);
  const mk = marks[sel];
  if (mk === 'period') facts.push('period');
  else if (entry?.flow === 'Spotting') facts.push('spotting');
  if (mk === 'predicted') facts.push('predicted period');
  if (mk === 'fertile') facts.push('fertile window');
  if (mk === 'ovulation') facts.push('likely ovulation');
  const tags = dayTags(entry);

  return `<section class="screen">
    <div class="cal-head">
      <button class="icon-btn" data-action="month" data-v="-1" aria-label="Previous month">${icon.back}</button>
      <h1>${MONTHS[m - 1]} ${y}</h1>
      <button class="icon-btn" data-action="month" data-v="1" aria-label="Next month">${icon.next}</button>
    </div>
    <div class="card" style="padding:16px 10px"><div class="cal-grid">${cells}</div></div>
    <div class="legend">
      <span><i style="background:var(--period);position:relative"><b class="cal-badge legend-badge">${BADGE.drop}</b></i>Period</span>
      <span><i style="background:var(--rose-soft);position:relative"><b class="cal-badge legend-badge">${BADGE.spot}</b></i>Spotting</span>
      ${data.settings.fertile === false ? '' : `<span><i style="background:var(--lilac-soft)"></i>Fertile window</span><span><i style="background:var(--purple);position:relative"><b class="cal-badge legend-badge">${BADGE.sparkle}</b></i>Likely ovulation</span>`}
      <span><i style="border:2px dashed var(--pink-strong)"></i>Predicted period</span>
    </div>
    <div class="card">
      <h2>${sel === today ? 'Today, ' : ''}${shortDate(sel)}</h2>
      ${facts.length ? `<p class="muted">${facts.join(' · ')}</p>` : ''}
      ${tags.length ? `<div class="chips">${tags.join('')}</div>` : ''}
      ${entry?.note ? `<div style="display:flex;gap:8px;align-items:flex-start">${sticker('Note', 'chip-sticker')}<p style="white-space:pre-wrap;min-width:0;overflow-wrap:anywhere">${esc(entry.note)}</p></div>` : ''}
      ${p.hasData && !p.onPeriod ? `<p class="muted">Next period expected around <b style="color:var(--text)">${shortDate(p.nextStart)}</b></p>` : ''}
      ${sel <= today ? `<button class="btn purple small" data-action="open-log" data-date="${sel}">${entry ? 'Edit this day' : 'Log this day'}</button>` : ''}
    </div>
  </section>`;
}

// ---------- Log ----------

// The Log pop-up: a bottom sheet in 4 steps over the screen she came from.
function openSheet(date) {
  const data = store.get();
  const e = data.days[date] || {};
  ui.draft = {
    flow: e.period ? e.flow || 'Medium' : e.flow === 'Spotting' ? 'Spotting' : 'None',
    symptoms: [...(e.symptoms || [])].filter((x) => SYMPTOMS.includes(x)),
    moods: [...(e.moods || [])],
    social: e.social || null,
    libido: e.libido || null,
    workout: e.workout || null,
    note: e.note || '',
  };
  const under = ['today', 'calendar', 'history', 'food'].includes(ui.lastRoute) ? ui.lastRoute : 'today';
  ui.sheet = {
    date,
    step: ui.nextStep || 0,
    noteOpen: !!ui.nextNote || !!ui.draft.note,
    under,
    pushed: !!ui.lastRoute, // she navigated here inside the app, so Back returns to that screen
    orig: JSON.stringify(ui.draft),
    focus: ui.nextNote ? 'note' : 'q',
  };
  // "Yes, log today" (still on her period): start with yesterday's flow picked, ready to change
  if (ui.nextFlow && !data.days[date] && FLOWS.includes(ui.nextFlow)) ui.draft.flow = ui.nextFlow;
  // "Log period started": nothing picked yet, so "None" doesn't look chosen
  if (ui.nextFlow === 'unset' && !data.days[date]) {
    ui.draft.flow = null;
    ui.sheet.orig = JSON.stringify(ui.draft);
  }
  ui.nextFlow = null;
  ui.nextStep = 0;
  ui.nextNote = false;
}

function sheetHtml() {
  const s = ui.sheet;
  const d = ui.draft;
  const today = todayKey();
  const tiles = (kind, list, chosen, cls = '') =>
    list
      .map((x) => `<button class="tile ${kind} ${cls}" aria-pressed="${chosen.includes(x)}" data-action="pick" data-kind="${kind}" data-v="${esc(x)}">${sticker(x)}<span>${esc(x)}</span></button>`)
      .join('');
  let q, hint, body;
  if (s.step === 0) {
    q = date0(s.date, today) ? 'Any bleeding today?' : 'Any bleeding that day?';
    hint = "Pick one. Spotting doesn't count as a period day.";
    body = `<div class="tiles three">${tiles('flow', FLOWS, [d.flow], 'big')}</div>`;
  } else if (s.step === 1) {
    q = 'How is your body feeling?';
    hint = 'Pick any that fit.';
    body = `<div class="tiles three">${tiles('sym', SYMPTOMS, d.symptoms)}</div>`;
  } else if (s.step === 2) {
    q = 'How are you feeling?';
    hint = 'Pick any that fit.';
    body = `<div class="tiles three">${tiles('mood', MOODS, d.moods)}</div>`;
  } else {
    q = 'A bit more about today';
    hint = 'All optional. Tap again to unpick.';
    body =
      EXTRA_QS.map(([field, title, opts]) => `<div class="grp" role="group" aria-labelledby="grp-${field}"><b id="grp-${field}">${title}</b><div class="tiles three">${opts
        .map(([k, label]) => `<button class="tile extra" aria-pressed="${d[field] === k}" data-action="pick" data-kind="extra" data-q="${field}" data-v="${k}">${sticker(k)}<span>${esc(label)}</span></button>`)
        .join('')}</div></div>`).join('') +
      (s.noteOpen
        ? `<div class="grp"><label for="note" class="note-label">${sticker('Note', 'quick-sticker')}Note</label>
           <textarea id="note" data-input="note" placeholder="Anything else to remember…">${esc(d.note)}</textarea></div>`
        : `<button class="note-row" data-action="sheet-note">${sticker('Note', 'quick-sticker')}Add a note</button>`);
  }
  const dots = [0, 1, 2, 3].map((i) => `<i class="${i <= s.step ? 'on' : ''}"></i>`).join('');
  return `<div class="sheet-dim" data-action="sheet-close" aria-hidden="true"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-q">
    <div class="grab" aria-hidden="true"></div>
    <div class="sheet-top">
      <div class="sheet-dots" role="img" aria-label="Step ${s.step + 1} of 4">${dots}</div>
      <span class="sheet-date">${s.date === today ? 'Today' : shortDate(s.date)}</span>
      <button class="sheet-x" data-action="sheet-close" aria-label="Close and save">${icon.close}</button>
    </div>
    <h2 id="sheet-q" tabindex="-1">${q}</h2>
    <p class="sheet-hint">${hint}</p>
    <div class="sheet-body" data-step="${s.step}">${body}</div>
    <div class="sheet-nav">
      <button class="btn ghost" data-action="sheet-back">${s.step ? 'Back' : 'Skip all'}</button>
      <button class="btn purple" data-action="sheet-next">${s.step === 3 ? 'Save' : 'Next'}</button>
    </div>
  </div>`;
}
const date0 = (date, today) => date === today;

// Leave the pop-up. Whatever she picked is saved (unless she chose Skip all).
function closeSheet(discard = false) {
  if (!ui.sheet) return;
  ui.sheet.discard = discard;
  if (ui.sheet.pushed) history.back();
  else go(ui.sheet.under);
}

// Called when the address leaves #log: save the picks, if anything changed.
function commitSheet() {
  const s = ui.sheet;
  const d = ui.draft;
  ui.sheet = null;
  if (!s || !d || s.discard || JSON.stringify(d) === s.orig) return;
  const date = s.date;
  const isPeriod = PERIOD_FLOWS.includes(d.flow);
  const flow = !d.flow || d.flow === 'None' ? null : d.flow;
  const empty = !flow && !d.symptoms.length && !d.moods.length && !d.social && !d.libido && !d.workout && !d.note.trim();
  store.update((data) => {
    if (empty) delete data.days[date];
    else
      data.days[date] = {
        period: isPeriod,
        flow,
        symptoms: d.symptoms,
        moods: d.moods,
        social: d.social,
        libido: d.libido,
        workout: d.workout,
        note: d.note.trim(),
      };
  });
  if (isPeriod && date === todayKey()) maybeSurprise();
  if (!ui.surprise) toast('Saved');
}

// ---------- Notes to future me ----------

// Sometimes (about 1 in 3 period days she logs), at most once per period,
// show one of her notes. Unopened ones first.
function maybeSurprise() {
  const data = store.get();
  if (!data.notes.length) return;
  const periods = findPeriods(data.days);
  const current = periods[periods.length - 1];
  if (!current || data.noteShownForPeriod === current.start) return;
  if (Math.random() >= 1 / 3) return;
  const unopened = data.notes.filter((n) => !n.openedAt);
  const pool = unopened.length ? unopened : data.notes;
  const note = pool[Math.floor(Math.random() * pool.length)];
  store.update((d) => {
    d.noteShownForPeriod = current.start;
    const n = d.notes.find((x) => x.id === note.id);
    if (n && !n.openedAt) n.openedAt = new Date().toISOString();
  });
  ui.surprise = note;
}

function surpriseOverlay() {
  const n = ui.surprise;
  return `<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="note-title">
    <span class="chip pink"><span class="dot"></span>Period day logged</span>
    <div class="card">
      ${bear('Letter', 130)}
      <h1 id="note-title" style="font-size:24px">A note from you</h1>
      <p class="muted small" style="margin-top:-8px;font-weight:600">Written ${dayMonth(n.created.slice(0, 10))}</p>
      <p class="note-text">“${esc(n.text)}”</p>
      <button class="btn purple" style="width:100%;margin-top:8px" data-action="close-surprise">Thanks, past me</button>
      <button class="btn ghost small" style="width:100%" data-action="close-surprise" data-v="write">Write one for future me</button>
    </div>
  </div>`;
}

function notesScreen() {
  const data = store.get();
  const waiting = data.notes.filter((n) => !n.openedAt);
  const opened = data.notes.filter((n) => n.openedAt).sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
  return `<section class="screen">
    <div class="header-left"><button class="icon-btn" data-action="back" aria-label="Back">${icon.back}</button><h1 style="font-size:22px">Notes to future me</h1></div>
    <p class="muted" style="line-height:1.5">Write something kind for a day when you might need it. Now and then, when you log a period day, one of these will appear.</p>
    <div class="card">
      <label for="newnote">New note</label>
      <textarea id="newnote" style="min-height:120px" placeholder="Dear future me…"></textarea>
      <button class="btn" data-action="add-note">Save for later</button>
    </div>
    <div class="card" style="flex-direction:row;align-items:center;gap:14px">
      ${bear('Mailbox', 76)}
      <div><h2>${plural(waiting.length, 'note')} waiting</h2><p class="muted small">Kept hidden so they're a surprise</p></div>
    </div>
    ${
      opened.length
        ? `<div class="card"><h2>Already opened</h2>${opened
            .map(
              (n) => `<div class="opened"><p style="white-space:pre-wrap">“${esc(n.text)}”</p>
          <div class="row" style="padding:0"><p class="muted small" style="font-weight:600">Opened ${dayMonth(n.openedAt.slice(0, 10))}</p>
          <button class="btn ghost small" style="flex:0" data-action="delete-note" data-id="${n.id}">Delete</button></div></div>`
            )
            .join('')}</div>`
        : ''
    }
  </section>`;
}

// ---------- History ----------

function historyScreen() {
  const data = store.get();
  const model = learn(data.days, data.settings);
  const periods = model.periods;
  const rows = [];
  for (let i = periods.length - 1; i >= 0; i--) {
    const pr = periods[i];
    const next = periods[i + 1];
    const cycle = next ? diffDays(pr.start, next.start) : null;
    rows.push(`<div class="row"><div><b>${dayMonth(pr.start)} ${pr.start.slice(0, 4)}</b>
      <p class="muted small">Period ${plural(pr.length, 'day')}</p></div>
      <p class="muted">${!cycle ? 'Current cycle' : cycle > model.missedGapOver ? 'Gap (a period was likely not logged)' : `${cycle}-day cycle`}</p></div>`);
  }
  const symCount = {};
  Object.values(data.days).forEach((d) => (d.symptoms || []).forEach((s) => (symCount[s] = (symCount[s] || 0) + 1)));
  const topSym = Object.entries(symCount).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const moodCount = {};
  Object.values(data.days).forEach((d) => (d.moods || []).forEach((m) => (moodCount[m] = (moodCount[m] || 0) + 1)));
  const topMood = Object.entries(moodCount).sort((a, b) => b[1] - a[1]).slice(0, 3);

  return `<section class="screen">
    <h1>History</h1>
    <div class="stats">
      <div class="stat"><b>${model.cycleLength}</b><p class="muted small">day cycle on average</p></div>
      <div class="stat"><b>${model.periodLength}</b><p class="muted small">day period on average</p></div>
    </div>
    <p class="muted small">${
      model.confidence === 0
        ? 'Based on the numbers from setup until two periods have been logged.'
        : `Learned from ${plural(model.confidence, 'cycle')}${model.confidence < 3 ? ' plus your setup numbers' : ''}, with recent ones counting most.`
    }</p>
    ${topSym.length ? `<div class="card"><h2>Most logged symptoms</h2><div class="chips">${topSym.map(([s, n]) => stickerChip(s, `${s} · ${n}`, 'background:var(--peach);color:var(--peach-text)')).join('')}</div></div>` : ''}
    ${topMood.length ? `<div class="card"><h2>Most logged moods</h2><div class="chips">${topMood.map(([s, n]) => stickerChip(s, `${s} · ${n}`)).join('')}</div></div>` : ''}
    <div class="card"><h2>Periods</h2>${rows.length ? rows.join('') : '<p class="muted">Nothing logged yet.</p>'}</div>
  </section>`;
}

// ---------- Food ----------

// Her food choices, with defaults for data saved before the Food screen existed
function foodState(d = store.get()) {
  const f = d.food || {};
  // Ticks last a week, then the item shows as still to buy
  const weekAgo = addDays(todayKey(), -7);
  // (a damaged backup can't break the screen: anything not in the right shape is dropped)
  const plain = f.ticked && typeof f.ticked === 'object' && !Array.isArray(f.ticked);
  const ticked = plain ? Object.fromEntries(Object.entries(f.ticked).filter(([, day]) => typeof day === 'string' && day > weekAgo)) : {};
  const extras = Array.isArray(f.extras)
    ? f.extras.filter((x) => x && typeof x.text === 'string' && x.text.trim()).map((x) => ({ id: String(x.id ?? Math.random().toString(36).slice(2)), text: x.text, done: !!x.done }))
    : [];
  return { ticked, extras, days: [3, 5, 7].includes(f.days) ? f.days : 5 };
}
function updateFood(fn) {
  store.update((d) => {
    d.food = foodState(d);
    fn(d.food);
  });
}
const SPAN_WORDS = {
  menstrual: 'menstrual phase', expected: 'menstrual phase (period expected)', follicular: 'follicular phase',
  ovulatory: 'ovulatory phase', luteal: 'luteal phase', pms: 'luteal phase, just before your period',
  late: 'period due any day', general: 'no cycle info yet',
};
const PHASE_FOR = {
  menstrual: 'your period', follicular: 'the days after your period', ovulatory: 'ovulation days',
  luteal: 'the second half of your cycle', pms: 'the days before your period', general: 'any day',
};
function dayWord(key, today) {
  if (key === today) return 'today';
  if (key === addDays(today, 1)) return 'tomorrow';
  return shortDate(key);
}
function dayRange(from, to, today) {
  if (from === to) return dayWord(from, today);
  return `${dayWord(from, today)} to ${dayWord(to, today)}`;
}
function listWords(list) {
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// A food's picture: a drawn SVG where no emoji fits, otherwise the emoji
const foodTile = (id) =>
  `<span class="food-emoji" aria-hidden="true">${FOOD_ICONS[id]?.img ? `<img src="${FOOD_ICONS[id].img}" alt="">` : FOODS[id][1]}</span>`;

function foodScreen() {
  const data = store.get();
  const today = todayKey();
  const fs = foodState(data);
  const fertileOn = data.settings.fertile !== false;
  const p = predict(data.days, data.settings, today);
  const t = todayFoods({ p, days: data.days, today, fertileOn });
  const list = shoppingList({ p, days: data.days, today, fertileOn, n: fs.days });

  // What today's suggestions are based on: "Based on you being in your luteal phase (day 24), ..."
  const basis = [];
  const phaseKey = t.plan.phase ? phaseFor(p, data, fertileOn) : null;
  if (phaseKey) basis.push(`you being in your <b>${PHASES[phaseKey][0].toLowerCase()} (day ${p.cycleDay})</b>`);
  if (t.logged.length) basis.push(`the ${listWords(t.logged.map(loggedWord))} you logged today`);
  if (t.patterns.length) basis.push(`the ${listWords(t.patterns.slice(0, 2).map(loggedWord))} you often get around now`);
  const ph = FOOD_PHASES[t.phase];

  const forText = (src) =>
    src.kind === 'logged' ? `for the ${loggedWord(src.thing)} you logged`
      : src.kind === 'pattern' ? `for the ${loggedWord(src.thing)} you often get now`
        : `for ${PHASE_FOR[src.phase] || 'today'}`;
  const items = t.items
    .map((it) => `<li class="food-item">${foodTile(it.food)}<div><p class="food-name"><b>${FOODS[it.food][0]}</b> <span class="food-tag">${GOALS[it.goal][0]}</span></p>
      <p class="muted small">${it.why}.${it.source.kind === 'phase' ? '' : ` <span class="for">${cap(forText(it.source))}.</span>`}</p></div></li>`)
    .join('');
  const easy = t.avoid
    .map(([k, src]) => `<p class="small easy"><b>Go easy on ${EASY[k][0].toLowerCase()}:</b> ${EASY[k][1]}${src.kind === 'logged' ? ` (you logged ${loggedWord(src.thing)})` : ''}.</p>`)
    .join('');

  // Shopping list
  const spanText = list.spans
    .map((s) => `<li><b>${cap(dayRange(s.from, s.to, today))}:</b> ${SPAN_WORDS[s.phase === 'menstrual' && s.expected ? 'expected' : s.phase === 'pms' && p.late > 0 ? 'late' : s.phase]}</li>`)
    .join('');
  const daysBtn = (n) => `<button class="pick" data-action="food-days" data-v="${n}" aria-pressed="${fs.days === n}">${n} days</button>`;
  const groups = AISLES.map(([aisle, name]) => {
    const rows = list.items.filter((x) => x.aisle === aisle);
    if (!rows.length) return '';
    return `<h3>${name}</h3><ul class="shop-list">${rows
      .map((x) => {
        const done = !!fs.ticked[x.food];
        const reason = `${forText(x.source)} (${dayRange(x.from, x.to, today)})`;
        return `<li><label class="shop-item${done ? ' done' : ''}"><input type="checkbox" data-input="food-tick" data-id="${x.food}" ${done ? 'checked' : ''}>${foodTile(x.food)}<span><b>${FOODS[x.food][0]}</b>
          <span class="muted small">${cap(reason)}.<span class="hide-compact"> ${x.why}.</span></span></span></label></li>`;
      })
      .join('')}</ul>`;
  }).join('');
  const extras = fs.extras
    .map((x) => `<li><label class="shop-item${x.done ? ' done' : ''}"><input type="checkbox" data-input="food-extra" data-id="${x.id}" ${x.done ? 'checked' : ''}><span><b>${esc(x.text)}</b></span></label>
      <button class="icon-btn small-x" data-action="food-extra-del" data-id="${x.id}" aria-label="Remove ${esc(x.text)}">${icon.close}</button></li>`)
    .join('');
  const anyTicked = list.items.some((x) => fs.ticked[x.food]) || fs.extras.some((x) => x.done);

  return `<section class="screen food-screen">
    <h1>Food</h1>
    <div class="card">
      <h2>Good to eat today</h2>
      ${basis.length ? `<p class="small basis">Based on ${listWords(basis)}.</p>` : ''}
      <p class="muted small hide-compact">${ph[1]}</p>
      <ul class="food-list">${items}</ul>
      ${easy}
    </div>
    <div class="card">
      <h2>Shopping list</h2>
      <div class="chips" role="group" aria-label="How many days to shop for">${daysBtn(3)}${daysBtn(5)}${daysBtn(7)}</div>
      <div class="basis small hide-compact"><p>Based on the next ${fs.days} days:</p><ul class="spans">${spanText}</ul>
        ${list.patterns.length ? `<p>You've often logged ${listWords(list.patterns.slice(0, 3).map(loggedWord))} at this point in past cycles, so there's something for that too.</p>` : ''}</div>
      ${groups}
      <h3>Your extras</h3>
      ${extras ? `<ul class="shop-list">${extras}</ul>` : ''}
      <div class="add-row"><input type="text" id="food-add" maxlength="60" placeholder="Add something else" aria-label="Add something else to the list"><button class="btn purple small" data-action="food-add">Add</button></div>
      <div class="btn-row"><button class="btn small" data-action="food-share">Share list</button>
      ${anyTicked ? '<button class="btn ghost small" data-action="food-clear">Clear ticked</button>' : ''}</div>
    </div>
    <p class="muted small hide-compact" style="line-height:1.5"><b>How this works:</b> ideas follow your cycle phase, anything you log today, and things you've logged at the same point in past cycles. The more you log, the more it fits you. The list changes once a week so your ticks stay put.</p>
  </section>`;
}

async function shareList() {
  const data = store.get();
  const fs = foodState(data);
  const today = todayKey();
  const p = predict(data.days, data.settings, today);
  const list = shoppingList({ p, days: data.days, today, fertileOn: data.settings.fertile !== false, n: fs.days });
  const lines = ['Shopping list', ''];
  for (const [aisle, name] of AISLES) {
    const rows = list.items.filter((x) => x.aisle === aisle && !fs.ticked[x.food]);
    if (rows.length) lines.push(name, ...rows.map((x) => `- ${FOODS[x.food][0]}`), '');
  }
  const own = fs.extras.filter((x) => !x.done);
  if (own.length) lines.push('Extras', ...own.map((x) => `- ${x.text}`), '');
  const text = lines.join('\n').trim();
  try {
    if (navigator.share) return await navigator.share({ text });
  } catch (e) {
    if (e && e.name === 'AbortError') return; // she closed the share sheet
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('List copied');
  } catch (e) {
    toast("Couldn't share the list");
  }
}

// ---------- Settings ----------

function settingsScreen() {
  const data = store.get();
  const s = data.settings;
  const opt = (v, l) => `<option value="${v}" ${s.theme === v ? 'selected' : ''}>${l}</option>`;
  return `<section class="screen">
    <div class="header-left"><a class="icon-btn" href="#today" aria-label="Back">${icon.back}</a><h1 style="font-size:22px">Settings</h1></div>
    <div class="card">
      <label for="pname">Your name</label>
      <input type="text" id="pname" value="${esc((data.profile || {}).name || '')}" data-input="profile-name" placeholder="Optional">
    </div>
    <div class="card">
      <a class="link-btn" href="#notes" style="text-decoration:none">Notes to future me ${icon.chev}</a>
      ${(data.profile || {}).from || (data.profile || {}).msg ? `<a class="link-btn" href="#gift" style="text-decoration:none">Your gift message ${icon.chev}</a>` : ''}
    </div>
    ${reminderCard()}
    <div class="card">
      <h2>Your data</h2>
      <p class="muted small">Everything you log is stored only on this phone. Save a backup now and then, so nothing is lost if the phone is reset.${data.lastBackup ? ` Last backup: ${dayMonth(data.lastBackup.slice(0, 10))}.` : ''}</p>
      <div class="btn-row"><button class="btn purple small" data-action="backup">Save backup</button>
      <button class="btn ghost small" data-action="restore">Restore</button></div>
    </div>
    <div class="card">
      <h2>PIN lock</h2>
      <p class="muted small">Asks for a 4-digit PIN when the app opens. It keeps casual eyes out. If you forget it, the only way back in is to reset the app.</p>
      ${data.pinHash
        ? `<button class="btn ghost small" data-action="pin-off">Turn off PIN</button>`
        : `<button class="btn purple small" data-action="pin-on">Set a PIN</button>`}
    </div>
    <div class="card">
      <label for="theme">Appearance</label>
      <select id="theme" data-input="theme" style="min-height:48px;border-radius:14px;border:1.5px solid var(--line);background:var(--note-bg);padding:0 12px;font-size:16px">
        ${opt('auto', 'Match phone')}${opt('light', 'Light')}${opt('dark', 'Dark')}
      </select>
    </div>
    <div class="card">
      <div class="row" style="padding:0"><div><h2>Show fertile window</h2><p class="muted small">An estimate only. Not reliable as contraception.</p></div>
      <input type="checkbox" data-input="fertile" ${s.fertile !== false ? 'checked' : ''} style="width:28px;height:28px;accent-color:var(--purple)" aria-label="Show fertile window"></div>
    </div>
    <div class="card">
      <h2>Starting guesses</h2>
      <p class="muted small">Used until enough periods are logged. Cycle: ${s.cycleLength} days. Period: ${s.periodLength} days.</p>
      <div class="btn-row">
        <button class="btn ghost small" data-action="set-num" data-k="cycleLength" data-v="-1">Cycle −</button>
        <button class="btn ghost small" data-action="set-num" data-k="cycleLength" data-v="1">Cycle +</button>
      </div>
      <div class="btn-row">
        <button class="btn ghost small" data-action="set-num" data-k="periodLength" data-v="-1">Period −</button>
        <button class="btn ghost small" data-action="set-num" data-k="periodLength" data-v="1">Period +</button>
      </div>
    </div>
    <div class="card">
      <h2>Delete everything</h2>
      <p class="muted small">Removes all logs, notes and settings from this phone. This can't be undone.</p>
      <button class="btn danger small" data-action="wipe">Delete all data</button>
    </div>
    <p class="muted small center">Cycle · private, on-device</p>
  </section>`;
}

// ---------- Reminders ----------

function reminderCard() {
  if (!reminders.available()) return '';
  const on = reminders.isOn();
  const { time, when, gap, lead, during } = reminders.prefs();
  const choice = (id, title, text, more = '') => `<div class="opt${when === id ? ' on' : ''}">
        <label for="when-${id}"><input type="radio" name="remind-when" id="when-${id}" value="${id}" data-input="remind-when" ${when === id ? 'checked' : ''}>
        <span><b>${title}</b><span class="small">${text}</span></span></label>
        ${when === id ? more : ''}
      </div>`;
  const pills = (action, label, now, list) => `<div class="pills" role="group" aria-label="${label}">${list
    .map(([n, t]) => `<button data-action="${action}" data-v="${n}" aria-pressed="${n === now}">${t}</button>`).join('')}</div>`;
  const known = findPeriods(store.get().days).length > 0;
  return `<div class="card">
      <div class="row" style="padding:0"><div><h2>Remind me to log</h2><p class="muted small">Skips days you've already logged.</p></div>
      <input type="checkbox" role="switch" class="switch" data-input="remind" ${on ? 'checked' : ''} aria-label="Remind me to log"></div>
      ${!on && reminders.isBlocked() ? `<p class="small">Notifications are blocked. Allow them for Cycle in your phone's settings first.</p>` : ''}
      ${on ? `<h3 id="when">When to remind me</h3>
      <div class="opts" role="radiogroup" aria-labelledby="when">
      ${choice('day', 'Every day', "Only on days you haven't logged.")}
      ${choice('miss', 'If I miss a few days', 'A nudge after a gap in your logs.',
        pills('remind-gap', 'Missed days', gap, reminders.GAPS.map((n) => [n, `${n} days`])))}
      ${choice('due', 'When my period is due', "Each evening until you log that it's started.",
        pills('remind-lead', 'Start', lead, [[0, 'On the day'], [1, '1 day before'], [2, '2 before']]) +
        `<div class="during"><label for="remind-during">Keep going during my period</label>
        <input type="checkbox" role="switch" class="switch" id="remind-during" data-input="remind-during" ${during ? 'checked' : ''}></div>
        ${known ? '' : '<p class="small">Log a period first, so the app knows when the next one is due.</p>'}`)}
      </div>
      <label for="remind-time">Around</label>
      <input type="time" id="remind-time" value="${time}" data-input="remind-time" required>` : ''}
    </div>`;
}

// What the timer can tell, said plainly before she turns reminders on or picks the period option
function remindAsk() {
  const from = (store.get().profile || {}).from;
  const who = from ? esc(from) : 'whoever looks after the timer';
  const Who = from ? esc(from) : 'Whoever looks after the timer';
  const switching = ui.remindAsk === 'due';
  const due = switching || reminders.prefs().when === 'due';
  const lines = [
    !switching && `Your phone tells a small online timer when to nudge you, and to skip days you've logged.${from ? ` ${who} looks after the timer.` : ''}`,
    due
      ? `For reminders around your period, the timer has to hold those dates. ${Who} could work out roughly when your period is.`
      : `${Who} could tell whether you've logged, but never what.`,
    `Everything you log ${switching ? 'still ' : ''}stays on this phone.`,
  ].filter(Boolean);
  return `<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="remind-title" data-action="remind-close">
    <div class="card phase-card">
      ${bear('SetupCalendar', 96)}
      <h1 id="remind-title" style="font-size:24px">${switching ? 'Before you pick this' : 'How reminders work'}</h1>
      ${lines.map((l) => `<p style="text-align:left;width:100%">${l}</p>`).join('')}
      <button class="btn purple" style="width:100%" data-action="${switching ? 'remind-due' : 'remind-on'}">${switching ? 'Use this option' : 'Turn on reminders'}</button>
      <button class="btn ghost" style="width:100%" data-action="remind-close">Not now</button>
    </div>
  </div>`;
}

async function remindOn(button) {
  button.disabled = true;
  const problem = await reminders.turnOn();
  ui.remindAsk = null;
  if (!problem) store.update((d) => (d.reminderOffered = true));
  toast(problem || 'Reminders are on');
  render();
}

// ---------- PIN ----------

function keypad(action) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return `<div class="keypad">${keys
    .map((k) =>
      k === ''
        ? '<span></span>'
        : `<button data-action="${action}" data-v="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`
    )
    .join('')}</div>`;
}
function dots(n) {
  return `<div class="pin-dots" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
}

function lockScreen() {
  return `<section class="screen" style="justify-content:center;align-items:center;text-align:center">
    ${bear('NoPeek', 130)}
    <h1>Enter your PIN</h1>
    ${dots(ui.pinEntry.length)}
    <p class="muted small" role="alert" style="min-height:20px">${esc(ui.pinError)}</p>
    ${keypad('pin-key')}
    <button class="btn ghost small" data-action="forgot-pin">Forgot PIN</button>
  </section>`;
}

function pinSetupScreen() {
  if (!ui.pinSetup) ui.pinSetup = { stage: 'first', first: '', entry: '' };
  const s = ui.pinSetup;
  return `<section class="screen" style="justify-content:center;align-items:center;text-align:center">
    <h1>${s.stage === 'first' ? 'Choose a 4-digit PIN' : 'Enter it again'}</h1>
    ${dots(s.entry.length)}
    <p class="muted small" role="alert" style="min-height:20px">${esc(s.error || '')}</p>
    ${keypad('pinset-key')}
    <a class="btn ghost small" href="#settings" style="display:flex;align-items:center;text-decoration:none">Cancel</a>
  </section>`;
}

async function pinKey(v) {
  if (v === '⌫') ui.pinEntry = ui.pinEntry.slice(0, -1);
  else if (ui.pinEntry.length < 4) ui.pinEntry += v;
  ui.pinError = '';
  if (ui.pinEntry.length === 4) {
    const ok = (await store.hashPin(ui.pinEntry)) === store.get().pinHash;
    ui.pinEntry = '';
    if (ok) ui.unlocked = true;
    else ui.pinError = 'That PIN is not right. Try again.';
  }
  render();
}

async function pinSetKey(v) {
  const s = ui.pinSetup;
  if (v === '⌫') s.entry = s.entry.slice(0, -1);
  else if (s.entry.length < 4) s.entry += v;
  s.error = '';
  if (s.entry.length === 4) {
    if (s.stage === 'first') {
      s.first = s.entry;
      s.entry = '';
      s.stage = 'confirm';
    } else if (s.entry === s.first) {
      const hash = await store.hashPin(s.entry);
      store.update((d) => (d.pinHash = hash));
      ui.unlocked = true;
      ui.pinSetup = null;
      toast('PIN set');
      go('settings');
      return;
    } else {
      ui.pinSetup = { stage: 'first', first: '', entry: '', error: "Those didn't match. Try again." };
    }
  }
  render();
}

// ---------- backup ----------

async function backup() {
  const { blob, name } = store.backupFile();
  const file = new File([blob], name, { type: 'application/json' });
  // Download straight to the phone's Downloads folder
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  store.markBackedUp();
  toast('Backup saved to Downloads');
  render();
}

function restore() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      if (store.hasAnyData() && !confirm('Replace everything in the app with this backup?')) return;
      store.restoreFrom(text);
      setupDraft = null;
      toast('Backup restored');
      go('today');
    } catch (e) {
      toast(e.message || "That file couldn't be read.");
    }
  };
  input.click();
}

// ---------- events ----------

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const v = el.dataset.v;
  const data = store.get();

  switch (a) {
    case 'setup-cycle':
      setupDraft.cycle = Math.min(60, Math.max(15, setupDraft.cycle + Number(v)));
      render();
      break;
    case 'setup-period':
      setupDraft.period = Math.min(12, Math.max(1, setupDraft.period + Number(v)));
      render();
      break;
    case 'setup-next':
      setupMove(1);
      break;
    case 'setup-back':
      setupMove(-1);
      break;
    case 'setup-unsure':
      setupDraft.last = '';
      setupMove(1);
      break;
    case 'gift-done':
      if (!setupDraft.name.trim()) return toast('Add their name first');
      store.update((d) => (d.profile = { name: setupDraft.name.trim().slice(0, 40), from: setupDraft.from.trim().slice(0, 40), msg: setupDraft.msg.trim().slice(0, 600) }));
      setupDraft.step = 'welcome';
      render();
      break;
    case 'gift-skip':
      setupDraft.name = setupDraft.from = setupDraft.msg = '';
      setupDraft.step = 'welcome';
      render();
      break;
    case 'open-log':
      ui.nextStep = Number(el.dataset.step || 0);
      ui.nextNote = !!el.dataset.note;
      ui.nextFlow = el.dataset.flow || null;
      go('log/' + el.dataset.date);
      break;
    case 'sheet-next':
      if (ui.sheet.step < 3) {
        ui.sheet.step++;
        ui.sheet.focus = 'q';
        render();
      } else closeSheet();
      break;
    case 'sheet-back':
      if (ui.sheet.step > 0) {
        ui.sheet.step--;
        ui.sheet.focus = 'q';
        render();
      } else closeSheet(true);
      break;
    case 'sheet-close':
      closeSheet();
      break;
    case 'sheet-note':
      ui.sheet.noteOpen = true;
      ui.sheet.focus = 'note';
      render();
      break;
    case 'period-ended':
      store.update((d) => (d.endedOn = todayKey()));
      toast("Noted. Hope you're feeling good");
      render();
      break;
    case 'back':
      history.length > 1 ? history.back() : go('today');
      break;
    case 'pick': {
      const d = ui.draft;
      const kind = el.dataset.kind;
      if (kind === 'flow') d.flow = v;
      else if (kind === 'extra') d[el.dataset.q] = d[el.dataset.q] === v ? null : v;
      else {
        const list = kind === 'sym' ? d.symptoms : d.moods;
        const i = list.indexOf(v);
        i >= 0 ? list.splice(i, 1) : list.push(v);
      }
      render();
      break;
    }
    case 'select-day':
      ui.selected = el.dataset.date;
      render();
      break;
    case 'month': {
      const [y, m] = ui.calMonth.split('-').map(Number);
      const d = new Date(y, m - 1 + Number(v), 1, 12);
      ui.calMonth = toKey(d).slice(0, 7);
      render();
      break;
    }
    case 'add-note': {
      const t = document.getElementById('newnote').value.trim();
      if (!t) return toast('Write something first');
      store.update((d) => d.notes.push({ id: Date.now().toString(36), text: t, created: new Date().toISOString(), openedAt: null }));
      toast('Saved for a future day');
      render();
      break;
    }
    case 'delete-note':
      if (confirm('Delete this note?')) {
        store.update((d) => (d.notes = d.notes.filter((n) => n.id !== el.dataset.id)));
        render();
      }
      break;
    case 'phase-info':
      ui.phaseInfo = v;
      render();
      app.querySelector('.phase-card .btn')?.focus();
      break;
    case 'close-phase':
      if (e.target.closest('.phase-card') && e.target.dataset.action !== 'close-phase') break; // taps inside the card
      ui.phaseInfo = null;
      render();
      break;
    case 'close-surprise':
      ui.surprise = null;
      if (v === 'write') go('notes');
      else render();
      break;
    case 'note-nudge':
      store.update((d) => (d.notePromptFor = el.dataset.p));
      if (v === 'write') go('notes');
      else render();
      break;
    case 'food-days':
      updateFood((f) => (f.days = Number(v)));
      render();
      break;
    case 'food-add': {
      const box = document.getElementById('food-add');
      const t = box.value.trim().slice(0, 60);
      if (!t) return toast('Type something to add');
      updateFood((f) => f.extras.push({ id: Date.now().toString(36), text: t, done: false }));
      render();
      document.getElementById('food-add')?.focus();
      break;
    }
    case 'food-extra-del':
      updateFood((f) => (f.extras = f.extras.filter((x) => x.id !== el.dataset.id)));
      render();
      break;
    case 'food-clear':
      updateFood((f) => {
        f.ticked = {};
        f.extras = f.extras.filter((x) => !x.done);
      });
      render();
      break;
    case 'food-share':
      shareList();
      break;
    case 'remind-ask':
      ui.remindAsk = 'on';
      render();
      app.querySelector('.phase-card .btn')?.focus();
      break;
    case 'remind-close':
      if (e.target.closest('.phase-card') && !e.target.closest('button')) break; // taps inside the card
      ui.remindAsk = null;
      render();
      break;
    case 'remind-due':
      ui.remindAsk = null;
      store.update((d) => (d.settings.remindWhen = 'due'));
      render();
      document.getElementById('when-due')?.focus({ preventScroll: true });
      break;
    case 'remind-on':
      remindOn(el);
      break;
    case 'remind-no':
      store.update((d) => (d.reminderOffered = true));
      toast('You can turn them on in Settings');
      render();
      break;
    case 'remind-gap':
      store.update((d) => (d.settings.remindEvery = Number(v)));
      render();
      break;
    case 'remind-lead':
      store.update((d) => (d.settings.remindLead = Number(v)));
      render();
      break;
    case 'backup':
      backup();
      break;
    case 'dismiss-backup':
      store.update((d) => (d.backupNudgeDismissed = todayKey()));
      render();
      break;
    case 'restore':
      restore();
      break;
    case 'pin-on':
      ui.pinSetup = null;
      go('pin');
      break;
    case 'pin-off':
      store.update((d) => (d.pinHash = null));
      toast('PIN turned off');
      render();
      break;
    case 'pin-key':
      pinKey(v);
      break;
    case 'pinset-key':
      pinSetKey(v);
      break;
    case 'forgot-pin':
      if (confirm('The only way in without the PIN is to reset the app, which deletes everything on this phone. Reset now?')) {
        reminders.turnOff();
        store.wipe();
        ui.unlocked = true;
        go('today');
      }
      break;
    case 'set-num': {
      const k = el.dataset.k;
      const [lo, hi] = k === 'cycleLength' ? [15, 60] : [1, 12];
      store.update((d) => (d.settings[k] = Math.min(hi, Math.max(lo, d.settings[k] + Number(v)))));
      render();
      break;
    }
    case 'wipe':
      if (confirm('Delete all logs and notes from this phone? This cannot be undone.')) {
        reminders.turnOff();
        store.wipe();
        go('today');
      }
      break;
    case 'install':
      ui.installPrompt?.prompt();
      ui.installPrompt = null;
      render();
      break;
    case 'update-now':
      updateRequested = true;
      ui.waitingWorker?.postMessage('update-now');
      break;
  }
});

// Enter (or Go on the keyboard) in "Add something else" adds it
app.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'food-add') {
    e.preventDefault();
    app.querySelector('[data-action="food-add"]')?.click();
  }
});

app.addEventListener('input', (e) => {
  const k = e.target.dataset.input;
  if (k === 'note' && ui.draft) ui.draft.note = e.target.value;
  if (k === 'setup-name') setupDraft.name = e.target.value;
  if (k === 'setup-from') setupDraft.from = e.target.value;
  if (k === 'setup-msg') setupDraft.msg = e.target.value;
  if (k === 'setup-last') setupDraft.last = !e.target.value ? '' : e.target.value > todayKey() ? todayKey() : e.target.value;
});
app.addEventListener('change', (e) => {
  const k = e.target.dataset.input;
  if (k === 'theme') {
    store.update((d) => (d.settings.theme = e.target.value));
    render();
  }
  if (k === 'profile-name') {
    store.update((d) => (d.profile = { ...(d.profile || {}), name: e.target.value.trim().slice(0, 40) }));
    toast('Saved');
  }
  if (k === 'remind') {
    if (e.target.checked) {
      ui.remindAsk = 'on'; // stays off until she has read how it works
      render();
      app.querySelector('.phase-card .btn')?.focus();
    } else {
      reminders.turnOff();
      toast('Reminders are off');
      render();
    }
  }
  if (k === 'remind-when') {
    const when = e.target.value;
    if (when === 'due') {
      ui.remindAsk = 'due'; // the timer can tell more with this one, so say so first
      render();
      app.querySelector('.phase-card .btn')?.focus();
    } else {
      // Fix the number of days too, so an older choice of 1 isn't read as "every day" later
      const { gap } = reminders.prefs();
      store.update((d) => Object.assign(d.settings, { remindWhen: when, remindEvery: gap }));
      render();
      document.getElementById('when-' + when)?.focus({ preventScroll: true });
    }
  }
  if (k === 'remind-during') {
    store.update((d) => (d.settings.remindDuring = e.target.checked));
  }
  if (k === 'remind-time') {
    if (e.target.value) store.update((d) => (d.settings.remindTime = e.target.value));
    else render(); // cleared: put the saved time back
  }
  if (k === 'fertile') {
    store.update((d) => (d.settings.fertile = e.target.checked));
  }
  if (k === 'food-tick' || k === 'food-extra') {
    const id = e.target.dataset.id;
    const on = e.target.checked;
    updateFood((f) => {
      if (k === 'food-extra') f.extras.forEach((x) => x.id === id && (x.done = on));
      else if (on) f.ticked[id] = todayKey();
      else delete f.ticked[id];
    });
    e.target.closest('.shop-item')?.classList.toggle('done', on);
    if (!app.querySelector('[data-action="food-clear"]')) render(); // show "Clear ticked"
  }
});

// ---------- install + updates ----------

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ui.installPrompt = e;
  render();
});
window.addEventListener('appinstalled', () => {
  ui.installPrompt = null;
  render();
});

let updateRequested = false;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (!reg) return;
    const watch = (w) => {
      if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) {
          ui.waitingWorker = w;
          render();
        }
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) {
      ui.waitingWorker = reg.waiting;
      render();
    }
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // Check for a new version each time the app comes back to the front
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
  // Tapping a reminder while the app is already open
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.open) go(e.data.open);
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload when she tapped "Tap to refresh", never on the very first open.
    if (reloading || !updateRequested) return;
    reloading = true;
    location.reload();
  });
}

// Re-lock when the app has been in the background for a while
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (store.get().pinHash && hiddenAt && Date.now() - hiddenAt > 60000) {
    ui.unlocked = false;
    render();
  } else if (route().name === 'today') render(); // refresh the date if the day changed
});

store.onSave(() => reminders.sync()); // logging a day moves the next reminder on
window.addEventListener('online', () => reminders.sync());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') reminders.sync();
});

readGiftLink();
render();
reminders.sync();
