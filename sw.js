/* Armwrestling Sim v2.0.2 — Service Worker */
const CACHE = 'armwrestling-sim-v2.0.2';
const ASSETS = [
  './', './index.html', './styles.css?v=2.0.2',
  './db.js?v=2.0.2', './sim.js?v=2.0.2', './table.js?v=2.0.2', './faces.js?v=2.0.2',
  './audio.js?v=2.0.2', './bulk.js?v=2.0.2', './countdown.js?v=2.0.2', './elo.js?v=2.0.2',
  './career.js?v=2.0.2', './tourney.js?v=2.0.2', './hof.js?v=2.0.2', './profile.js?v=2.0.2',
  './compare.js?v=2.0.2', './broadcast.js?v=2.0.2', './app.js?v=2.0.2', './banner.webp?v=2.0.2', './manifest.json', './icons/icon.svg'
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
