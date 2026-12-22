// The reminder timer. It wakes the phone at the time she chose, and that is all it does.
//
// Each phone gets its own small store (a Durable Object) holding only:
//   endpoint  the phone's push address
//   key       the key that proves a push for that address comes from this timer
//   times     when the next reminders are due (usually one, or a run of days around her period)
//   every     how many days to repeat after the last of those (0: stop and delete)
//   seen      when the app last checked in
// It is never told her name or anything she logs. The push itself is empty: the words of
// the notification are already on the phone (sw.js).

const DAY = 24 * 60 * 60 * 1000;
const FORGET_AFTER = 60 * DAY; // stop and delete if the app hasn't been opened for this long
const RETRY_AFTER = 5 * 60 * 1000;
const PUSH_LIFE = 4 * 60 * 60; // seconds: a phone that was off doesn't get last night's reminder

// Only send to the browsers' own push services, so the timer can't be aimed at other sites
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/];

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (s) => new TextEncoder().encode(s);

const importKey = (key) =>
  crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: key.x, y: key.y, d: key.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);

// The signed "VAPID" header push services ask for (RFC 8292)
export async function pushAuth(endpoint, key, contact, now = Date.now()) {
  const head = b64url(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: contact })));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await importKey(key), text(`${head}.${body}`));
  const publicKey = b64url([4, ...unb64url(key.x), ...unb64url(key.y)]);
  return `vapid t=${head}.${body}.${b64url(signature)}, k=${publicKey}`;
}

// Returns just the fields the timer keeps, or null if anything about the request is wrong
export async function readReminder(raw, now = Date.now()) {
  try {
    const { endpoint, key, next, times = [next], every } = JSON.parse(raw); // app v35 and earlier sent only `next`
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
    if (!Array.isArray(times) || !times.length || times.length > 40) return null;
    if (!times.every((t, i) => Number.isFinite(t) && t > now - DAY && t < now + 100 * DAY && (!i || t > times[i - 1]))) return null;
    if (!Number.isInteger(every) || every < 0 || every > 7) return null;
    await importKey(key);
    return { endpoint: url.href, key: { x: key.x, y: key.y, d: key.d }, times, every, seen: now };
  } catch (e) {
    return null;
  }
}

const timesOf = (r) => r.times || [r.next]; // saved by the first version of the timer

export class Reminder {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
  }

  async fetch(request) {
    if (request.method === 'DELETE') {
      await this.forget();
      return new Response(null, { status: 204 });
    }
    const reminder = await readReminder(await request.text());
    if (!reminder) return new Response('Bad reminder', { status: 400 });
    await this.storage.put('reminder', reminder);
    await this.storage.setAlarm(Math.max(reminder.times[0], Date.now()));
    return new Response(null, { status: 204 });
  }

  async alarm() {
    const r = await this.storage.get('reminder');
    if (!r) return;
    const times = timesOf(r);
    const now = Date.now();
    if (r.every && now - r.seen > FORGET_AFTER) return this.forget();

    let status = 0;
    try {
      const res = await fetch(r.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await pushAuth(r.endpoint, r.key, this.env.APP_ORIGIN, now),
          TTL: String(PUSH_LIFE),
          Urgency: 'high',
          Topic: 'log-reminder',
          'Content-Length': '0',
        },
      });
      status = res.status;
    } catch (e) {
      /* the push service couldn't be reached: try again below */
    }

    // She may have logged, changed the time or turned reminders off while that was sending
    const latest = await this.storage.get('reminder');
    if (!latest || latest.endpoint !== r.endpoint || String(timesOf(latest)) !== String(times)) return;

    // The phone turned notifications off or the app was removed: nothing left to remind
    if (status === 404 || status === 410) return this.forget();

    const busy = status === 0 || status === 429 || status >= 500;
    if (busy && now - times[0] < 60 * 60 * 1000) return this.storage.setAlarm(now + RETRY_AFTER);

    const left = times.slice(1).filter((t) => t > now);
    if (!left.length) {
      if (!r.every) return this.forget(); // that was the last one; the app asks again when it's opened
      let next = times[times.length - 1];
      while (next <= now) next += r.every * DAY;
      left.push(next);
    }
    const { next, ...rest } = latest;
    await this.storage.put('reminder', { ...rest, times: left });
    await this.storage.setAlarm(left[0]);
  }

  async forget() {
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }
}

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.APP_ORIGIN,
      'Access-Control-Allow-Methods': 'PUT, DELETE',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const reply = (status, body = null) => new Response(body, { status, headers: cors });

    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return reply(200, 'The Cycle reminder timer is running.');
    if (request.method === 'OPTIONS') return reply(204);

    // Each phone makes up its own long random id, so nobody else can guess it
    const id = pathname.match(/^\/r\/([0-9a-f]{64})$/)?.[1];
    if (!id) return reply(404, 'Not found');
    if (request.headers.get('Origin') !== env.APP_ORIGIN) return reply(403, 'Not allowed');
    if (request.method !== 'PUT' && request.method !== 'DELETE') return reply(405, 'Not allowed');
    const body = request.method === 'PUT' ? await request.text() : null;
    if (body && body.length > 4000) return reply(413, 'Too long');

    const phone = env.REMINDERS.get(env.REMINDERS.idFromName(id));
    const res = await phone.fetch('https://timer/', { method: request.method, body });
    return reply(res.status, res.status === 204 ? null : await res.text());
  },
};
