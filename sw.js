/* Armwrestling Sim v1.6 — Service Worker */
const CACHE = 'armwrestling-sim-v1.6';
const ASSETS = [
  './', './index.html', './styles.css?v=1.6',
  './db.js?v=1.6', './sim.js?v=1.6', './table.js?v=1.6', './faces.js?v=1.6',
  './audio.js?v=1.6', './bulk.js?v=1.6', './countdown.js?v=1.6', './elo.js?v=1.6',
  './career.js?v=1.6', './tourney.js?v=1.6', './hof.js?v=1.6', './profile.js?v=1.6',
  './compare.js?v=1.6', './broadcast.js?v=1.6', './app.js?v=1.6', './manifest.json', './icons/icon.svg'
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
