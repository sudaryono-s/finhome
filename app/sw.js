// Service worker: menyimpan kerangka aplikasi agar bisa dibuka tanpa sinyal.
// Naikkan VERSI setiap rilis supaya HP mengambil berkas baru.
const VERSI = 'finhome-0.10.0';
const BERKAS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/config.js',
  './js/format.js',
  './js/jurnal.js',
  './js/db.js',
  './js/kunci.js',
  './js/api.js',
  './js/sync.js',
  './js/main.js',
  './js/pilih.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSI).then((c) => c.addAll(BERKAS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API tidak di-cache
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
  );
});
