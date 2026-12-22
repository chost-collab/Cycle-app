// Reminders to log a day. A small online timer (the timer/ folder) wakes the phone at the time
// she chose. It holds this phone's push address, how often to remind, and when the next one is
// due. It is never told what she logs: logging a day only moves "next" past that day.

import * as store from './store.js';
import { todayKey, addDays, fromKey, toKey } from './cycle.js';

// The timer's web address. While this is empty, reminders don't show anywhere in the app.
export const TIMER_URL = 'https://cycle-timer.monthly-bear-app.workers.dev';

// Kept apart from her data, so a backup restored on another phone doesn't carry this phone's keys
const KEY = 'cycle-reminder-v1';
const LOGGED = 'cycle-reminder-logged'; // read by sw.js when a reminder arrives

const timerUrl = () => globalThis.CYCLE_TIMER_URL ?? TIMER_URL; // the browser checks use their own

let device = {}; // { on, id, key, since, sent, sentOn, off: [ids still to delete] }
try {
  device = JSON.parse(localStorage.getItem(KEY)) || {};
} catch (e) {
  /* start again */
}
const saveDevice = () => localStorage.setItem(KEY, JSON.stringify(device));

export const available = () =>
  !!timerUrl() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isOn = () => !!device.on;
export const isBlocked = () => available() && Notification.permission === 'denied';

export function prefs() {
  const s = store.get().settings;
  return {
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s.remindTime || '') ? s.remindTime : '20:00',
    every: s.remindEvery === 3 ? 3 : 1,
  };
}

// When the next reminder is due. Every day: the next time she hasn't logged for.
// Every 3: once 3 days in a row have gone by without a log.
export function nextReminder({ days, time, every, since, now = new Date() }) {
  const [h, m] = time.split(':').map(Number);
  const at = (day) => {
    const d = fromKey(day);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const today = toKey(now);
  let day = today;
  if (every === 3) {
    const last = Object.keys(days).filter((k) => k <= today && !days[k].estimated).sort().pop();
    // The day she turned reminders on counts as a day off if she hasn't logged it
    const from = last && last >= since ? last : addDays(since, -1);
    day = addDays(from, 3);
  }
  while (at(day) <= now.getTime() || days[day]) day = addDays(day, every);
  return at(day);
}

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function newKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { x, y, d };
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function subscription() {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  const publicKey = new Uint8Array([4, ...unb64url(device.key.x), ...unb64url(device.key.y)]);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

// keepalive lets the message finish even if she closes the app straight after logging
async function tell(method, id, body) {
  const res = await fetch(`${timerUrl().replace(/\/$/, '')}/r/${id}`, {
    method,
    keepalive: true,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error('timer said ' + res.status);
}

async function noteLoggedDay() {
  try {
    const today = todayKey();
    const cache = await caches.open(LOGGED);
    await cache.put('logged', new Response(store.get().days[today] ? today : ''));
  } catch (e) {
    /* only used for a nicer message */
  }
}

async function doSync() {
  for (const id of [...(device.off || [])]) {
    await tell('DELETE', id);
    device.off = device.off.filter((x) => x !== id);
    saveDevice();
  }
  if (!device.on) return;
  if (Notification.permission !== 'granted') return turnOff(); // turned off in the phone's settings
  await noteLoggedDay();
  const { time, every } = prefs();
  const { endpoint } = await subscription();
  if (!device.on) return; // turned off while waiting
  const next = nextReminder({ days: store.get().days, time, every, since: device.since });
  const body = { endpoint, key: device.key, next, every };
  const sent = JSON.stringify([device.id, endpoint, next, every]);
  // Check in once a day even if nothing changed, so the timer knows the app is still in use
  if (sent === device.sent && device.sentOn === todayKey()) return;
  const { id } = device;
  await tell('PUT', id, body);
  if (device.id !== id) return;
  device.sent = sent;
  device.sentOn = todayKey();
  saveDevice();
}

// One at a time, so an older message can't land after a newer one. If the phone is offline,
// it tries again on the next change, when the app opens, or when it's back online.
let queue = Promise.resolve();
export function sync() {
  if (!available() || (!device.on && !device.off?.length)) return queue;
  queue = queue.then(doSync).catch(() => {});
  return queue;
}

// Returns '' if reminders are now on, or a short reason why not
export async function turnOn() {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return "Notifications are blocked. Allow them for Cycle in your phone's settings.";
  if (permission !== 'granted') return 'Reminders are still off';
  const before = device;
  device = { on: true, id: newId(), key: await newKey(), since: todayKey(), off: before.off };
  try {
    const old = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (old) await old.unsubscribe(); // it was made with an older key
    await doSync();
  } catch (e) {
    const { id } = device;
    device = { off: [...(device.off || []), id] };
    saveDevice();
    return "Couldn't turn on reminders. Check you're online and try again.";
  }
  saveDevice();
  return '';
}

export async function turnOff() {
  if (!device.on) return;
  device = { off: [...(device.off || []), device.id] };
  saveDevice();
  try {
    await caches.delete(LOGGED);
    // Even if the timer can't be reached now, this makes the phone's push address stop working
    const old = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (old) await old.unsubscribe();
  } catch (e) {
    /* the timer is still told below */
  }
  sync();
}
