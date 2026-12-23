// Keeps the app working offline. Bump VERSION whenever any file changes,
// so phones pick up the update.
const VERSION = 'v38';
const CACHE = 'cycle-' + VERSION;
const LOGGED = 'cycle-reminder-logged'; // the last day she logged, written by js/reminders.js
const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/cycle.js',
  'js/store.js',
  'js/stickers.js',
  'js/extras.js',
  'js/food.js',
  'js/reminders.js',
  'js/food-icons.js',
  'img/food/almonds.svg',
  'img/food/bread.svg',
  'img/food/brownrice.svg',
  'img/food/cashews.svg',
  'img/food/chia.svg',
  'img/food/chickpeas.svg',
  'img/food/crackers.svg',
  'img/food/darkchoc.svg',
  'img/food/flax.svg',
  'img/food/kefir.svg',
  'img/food/kimchi.svg',
  'img/food/oats.svg',
  'img/food/peppers.svg',
  'img/food/pumpkinseeds.svg',
  'img/food/tofu.svg',
  'img/food/walnuts.svg',
  'img/food/yogurt.svg',
  'fonts/nunito-latin.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/reminder-bear.png',
  'icons/reminder-badge.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE && k !== LOGGED).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'update-now') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(
      (hit) => hit || fetch(event.request).catch(() => caches.match('index.html'))
    )
  );
});

// ---------- Reminders to log ----------
// The push is empty; the words are here. Keep the title short: Android cuts it to about 11 letters. It never mentions periods, since it can show on the lock screen.

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function remind() {
  const today = dayKey(new Date());
  const cache = await caches.open(LOGGED);
  const logged = await cache.match('logged').then((r) => (r ? r.text() : ''), () => '');
  // She logged with no signal, so the timer didn't know to skip. Chrome insists on showing
  // something for every push, so keep it quiet and kind.
  const done = logged === today;
  await self.registration.showNotification(done ? 'All done' : 'Log today', {
    body: done ? 'Today is already logged.' : 'How was your day? Tap to add it.',
    tag: 'log-reminder', // a new one replaces an old one
    icon: 'icons/reminder-bear.png',
    badge: 'icons/reminder-badge.png',
    silent: done,
    data: { open: done ? 'today' : 'log/' + today },
    actions: done ? [] : [{ action: 'log', title: 'Log today' }, { action: 'no', title: 'Not today' }],
  });
}

async function openApp(hash) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const app = windows.find((w) => w.url.startsWith(self.registration.scope));
  if (!app) return self.clients.openWindow('./#' + hash);
  await app.focus();
  app.postMessage({ open: hash });
}

self.addEventListener('push', (event) => event.waitUntil(remind()));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action !== 'no') event.waitUntil(openApp(event.notification.data?.open || 'today'));
});
