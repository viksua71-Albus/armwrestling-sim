/* Armwrestling Sim v2.1 — Service Worker */
const CACHE = 'armwrestling-sim-v2.1';
const ASSETS = [
  './', './index.html', './styles.css?v=2.1',
  './db.js?v=2.1', './sim.js?v=2.1', './table.js?v=2.1', './faces.js?v=2.1',
  './audio.js?v=2.1', './bulk.js?v=2.1', './countdown.js?v=2.1', './elo.js?v=2.1',
  './career.js?v=2.1', './tourney.js?v=2.1', './hof.js?v=2.1', './profile.js?v=2.1',
  './compare.js?v=2.1', './broadcast.js?v=2.1', './app.js?v=2.1', './banner.webp?v=2.1', './manifest.json', './icons/icon.svg'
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
