// Keeps the app working offline. Bump VERSION whenever any file changes,
// so phones pick up the update.
const VERSION = 'v33';
const CACHE = 'cycle-' + VERSION;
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
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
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
