/* Armwrestling Sim v1.7 — Service Worker */
const CACHE = 'armwrestling-sim-v1.7';
const ASSETS = [
  './', './index.html', './styles.css?v=1.7',
  './db.js?v=1.7', './sim.js?v=1.7', './table.js?v=1.7', './faces.js?v=1.7',
  './audio.js?v=1.7', './bulk.js?v=1.7', './countdown.js?v=1.7', './elo.js?v=1.7',
  './career.js?v=1.7', './tourney.js?v=1.7', './hof.js?v=1.7', './profile.js?v=1.7',
  './compare.js?v=1.7', './broadcast.js?v=1.7', './app.js?v=1.7', './manifest.json', './icons/icon.svg'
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
