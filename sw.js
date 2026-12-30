/* Armwrestling Sim v2.0 — Service Worker */
const CACHE = 'armwrestling-sim-v2.0';
const ASSETS = [
  './', './index.html', './styles.css?v=2.0',
  './db.js?v=2.0', './sim.js?v=2.0', './table.js?v=2.0', './faces.js?v=2.0',
  './audio.js?v=2.0', './bulk.js?v=2.0', './countdown.js?v=2.0', './elo.js?v=2.0',
  './career.js?v=2.0', './tourney.js?v=2.0', './hof.js?v=2.0', './profile.js?v=2.0',
  './compare.js?v=2.0', './broadcast.js?v=2.0', './app.js?v=2.0', './manifest.json', './icons/icon.svg'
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
