// Checks the reminder timer (timer/worker.js) with a pretend clock, store and push service.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { Reminder, pushAuth, readReminder } from '../timer/worker.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 22, 12);
const ORIGIN = 'https://chost-collab.github.io';
const ID = 'a'.repeat(64);

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { pair, key: { x, y, d } };
}
const { pair, key } = await keys();
const reminder = (over = {}) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', key, next: NOW + 8 * 3600e3, every: 1, ...over });

function setup(t, status = 201) {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const map = new Map();
  let alarm = null;
  const storage = {
    get: async (k) => map.get(k),
    put: async (k, v) => void map.set(k, structuredClone(v)),
    setAlarm: async (when) => void (alarm = when),
    deleteAlarm: async () => void (alarm = null),
    deleteAll: async () => map.clear(),
  };
  const phone = new Reminder({ storage }, { APP_ORIGIN: ORIGIN });
  const env = { APP_ORIGIN: ORIGIN, REMINDERS: { idFromName: (n) => n, get: () => ({ fetch: (u, i) => phone.fetch(new Request(u, i)) }) } };
  const sent = [];
  const ctl = { status, during: null };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push({ url, ...init });
    await ctl.during?.();
    if (!ctl.status) throw new Error('offline');
    return new Response(null, { status: ctl.status });
  });
  return {
    sent, ctl,
    stored: () => map.get('reminder'),
    alarmAt: () => alarm,
    call: (method, body, headers = { Origin: ORIGIN }, path = '/r/' + ID) =>
      worker.fetch(new Request('https://timer.example' + path, { method, headers, body: body && JSON.stringify(body) }), env),
    async fire() {
      t.mock.timers.setTime(alarm);
      await phone.alarm();
    },
  };
}

test('stores only what it needs and sets the alarm', async (t) => {
  const s = setup(t);
  const res = await s.call('PUT', reminder({ name: 'Sam', symptoms: ['Cramps'] }));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.deepEqual(Object.keys(s.stored()).sort(), ['endpoint', 'every', 'key', 'next', 'seen']);
  assert.equal(s.alarmAt(), NOW + 8 * 3600e3);
});

test('sends an empty push, then lines up the next day', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  await s.fire();
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].body, undefined);
  assert.equal(s.sent[0].headers.Urgency, 'high');
  assert.equal(s.alarmAt(), NOW + 8 * 3600e3 + DAY);
  await s.fire();
  assert.equal(s.sent.length, 2);
});

test('every 3 days', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder({ every: 3 }));
  await s.fire();
  assert.equal(s.alarmAt(), NOW + 8 * 3600e3 + 3 * DAY);
});

test('logging a day moves the reminder on, so that day is skipped', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  await s.call('PUT', reminder({ next: NOW + 8 * 3600e3 + DAY }));
  assert.equal(s.alarmAt(), NOW + 8 * 3600e3 + DAY);
});

test('logging while a push is being sent keeps the newer time', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  const later = NOW + 9 * 3600e3 + DAY;
  s.ctl.during = () => s.call('PUT', reminder({ next: later }));
  await s.fire();
  assert.equal(s.stored().next, later);
  assert.equal(s.alarmAt(), later);
});

test('turning reminders off deletes everything', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  assert.equal((await s.call('DELETE')).status, 204);
  assert.equal(s.stored(), undefined);
  assert.equal(s.alarmAt(), null);
});

test('turning reminders off while a push is being sent stays off', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  s.ctl.during = () => s.call('DELETE');
  await s.fire();
  assert.equal(s.stored(), undefined);
  assert.equal(s.alarmAt(), null);
});

for (const status of [404, 410]) {
  test(`deletes everything when the phone's push address is gone (${status})`, async (t) => {
    const s = setup(t, status);
    await s.call('PUT', reminder());
    await s.fire();
    assert.equal(s.stored(), undefined);
    assert.equal(s.alarmAt(), null);
  });
}

for (const status of [0, 429, 503]) {
  test(`tries again soon if the push service is busy, but not for ever (${status})`, async (t) => {
    const s = setup(t, status);
    await s.call('PUT', reminder());
    await s.fire();
    assert.equal(s.alarmAt(), NOW + 8 * 3600e3 + 5 * 60e3);
    while (s.alarmAt() < NOW + 10 * 3600e3) await s.fire();
    assert.equal(s.alarmAt(), NOW + 8 * 3600e3 + DAY);
    assert.ok(s.sent.length < 15);
  });
}

test('stops and deletes after 60 days without the app being opened', async (t) => {
  const s = setup(t);
  await s.call('PUT', reminder());
  let n = 0;
  while (s.alarmAt() && n++ < 100) await s.fire();
  assert.equal(s.stored(), undefined);
  assert.equal(s.sent.length, 60);
});

test('turns away bad requests', async (t) => {
  const s = setup(t);
  const status = async (...a) => (await s.call(...a)).status;
  assert.equal(await status('PUT', reminder({ endpoint: 'https://example.com/x' })), 400);
  assert.equal(await status('PUT', reminder({ endpoint: 'http://fcm.googleapis.com/x' })), 400);
  assert.equal(await status('PUT', reminder({ endpoint: 'https://fcm.googleapis.com.evil.com/x' })), 400);
  assert.equal(await status('PUT', reminder({ next: NOW + 30 * DAY })), 400);
  assert.equal(await status('PUT', reminder({ next: 'soon' })), 400);
  assert.equal(await status('PUT', reminder({ every: 0 })), 400);
  assert.equal(await status('PUT', reminder({ key: { x: 'a', y: 'b', d: 'c' } })), 400);
  assert.equal(await status('PUT', reminder({ pad: 'x'.repeat(5000) })), 413);
  assert.equal(await status('PUT', reminder(), { Origin: 'https://other.example' }), 403);
  assert.equal(await status('PUT', reminder(), {}, '/r/short'), 404);
  assert.equal(await status('GET', null), 405);
  assert.equal(await status('GET', null, {}, '/'), 200);
  assert.equal(await readReminder('not json'), null);
  assert.equal(s.stored(), undefined);
});

test('the push is signed the way push services expect', async () => {
  const [, jwt, k] = (await pushAuth('https://fcm.googleapis.com/fcm/send/abc', key, ORIGIN, NOW)).match(/^vapid t=([^,]+), k=(.+)$/);
  const [head, body, sig] = jwt.split('.');
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.exp, NOW / 1000 + 43200);
  const raw = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
  assert.equal(k, raw);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${head}.${body}`)));
});
