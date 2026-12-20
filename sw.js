/* Armwrestling Sim v1.4 — Service Worker */
const CACHE = 'armwrestling-sim-v1.4';
const ASSETS = [
  './', './index.html', './styles.css?v=1.4',
  './db.js?v=1.4', './sim.js?v=1.4', './table.js?v=1.4', './faces.js?v=1.4',
  './audio.js?v=1.4', './bulk.js?v=1.4', './countdown.js?v=1.4', './elo.js?v=1.4',
  './career.js?v=1.4', './tourney.js?v=1.4', './hof.js?v=1.4', './profile.js?v=1.4',
  './compare.js?v=1.4', './broadcast.js?v=1.4', './app.js?v=1.4', './manifest.json', './icons/icon.svg'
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
