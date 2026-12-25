/* Armwrestling Sim v1.8 — Service Worker */
const CACHE = 'armwrestling-sim-v1.8';
const ASSETS = [
  './', './index.html', './styles.css?v=1.8',
  './db.js?v=1.8', './sim.js?v=1.8', './table.js?v=1.8', './faces.js?v=1.8',
  './audio.js?v=1.8', './bulk.js?v=1.8', './countdown.js?v=1.8', './elo.js?v=1.8',
  './career.js?v=1.8', './tourney.js?v=1.8', './hof.js?v=1.8', './profile.js?v=1.8',
  './compare.js?v=1.8', './broadcast.js?v=1.8', './app.js?v=1.8', './manifest.json', './icons/icon.svg'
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
