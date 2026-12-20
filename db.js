/* Armwrestling Sim v1.0 — almacenamiento persistente en IndexedDB.
   Almacenes: profiles (perfiles con carrera), meta (ajustes, torneo, ELO, HOF, H2H, cinturón, medSusp, countdown), fights (historial). */
(function (root) {
  'use strict';
  const NAME = 'armwrestling-sim', VER = 1;
  let dbp = null, available = true;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) { reject(new Error('IndexedDB no disponible')); return; }
      const req = root.indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('fights')) {
          const s = db.createObjectStore('fights', { keyPath: 'id' });
          s.createIndex('ts', 'ts');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB bloqueada'));
    }).catch((e) => { available = false; throw e; });
    return dbp;
  }

  const done = (tx) => new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
  const reqP = (r) => new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  async function getAll(store) {
    const db = await open();
    return reqP(db.transaction(store, 'readonly').objectStore(store).getAll());
  }
  async function put(store, val) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(val);
    return done(tx);
  }
  async function del(store, key) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    return done(tx);
  }
  async function getMeta(key) {
    const db = await open();
    const r = await reqP(db.transaction('meta', 'readonly').objectStore('meta').get(key));
    return r ? r.value : undefined;
  }
  async function setMeta(key, value) {
    return put('meta', { key, value });
  }
  async function clearStore(store) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    return done(tx);
  }
  async function exportAll() {
    const [profiles, metaRows, fights] = await Promise.all([getAll('profiles'), getAll('meta'), getAll('fights')]);
    const meta = {};
    metaRows.forEach((r) => { meta[r.key] = r.value; });
    return { app: 'armwrestling-sim', version: 1, exportedAt: new Date().toISOString(), profiles, meta, fights };
  }
  async function importAll(data) {
    if (!data || !Array.isArray(data.profiles)) throw new Error('Archivo JSON no válido');
    const db = await open();
    const tx = db.transaction(['profiles', 'meta', 'fights'], 'readwrite');
    tx.objectStore('profiles').clear();
    tx.objectStore('meta').clear();
    tx.objectStore('fights').clear();
    data.profiles.forEach((p) => { if (p && p.id) tx.objectStore('profiles').put(p); });
    if (data.meta && typeof data.meta === 'object') {
      Object.keys(data.meta).forEach((k) => tx.objectStore('meta').put({ key: k, value: data.meta[k] }));
    }
    if (Array.isArray(data.fights)) {
      data.fights.forEach((f) => { if (f && f.id) tx.objectStore('fights').put(f); });
    }
    return done(tx);
  }

  root.ADb = {
    open, getAll, put, del, getMeta, setMeta, clearStore, exportAll, importAll,
    isAvailable: () => available
  };
})(typeof self !== 'undefined' ? self : this);
