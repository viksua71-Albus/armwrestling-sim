/* Armwrestling Sim v2.0.3 — Service Worker */
const CACHE = 'armwrestling-sim-v2.0.3';
const ASSETS = [
  './', './index.html', './styles.css?v=2.0.3',
  './db.js?v=2.0.3', './sim.js?v=2.0.3', './table.js?v=2.0.3', './faces.js?v=2.0.3',
  './audio.js?v=2.0.3', './bulk.js?v=2.0.3', './countdown.js?v=2.0.3', './elo.js?v=2.0.3',
  './career.js?v=2.0.3', './tourney.js?v=2.0.3', './hof.js?v=2.0.3', './profile.js?v=2.0.3',
  './compare.js?v=2.0.3', './broadcast.js?v=2.0.3', './app.js?v=2.0.3', './banner.webp?v=2.0.3', './manifest.json', './icons/icon.svg'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
