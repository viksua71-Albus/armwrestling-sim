/* Armwrestling Sim v1.0 — Perfiles, protección de 🔒 Alba, bajas médicas permanentes en tiempo real y estadísticas de carrera. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else root.ACareer = factory(root.ASim);
})(typeof self !== 'undefined' ? self : this, function (SIM) {
  'use strict';

  const DAY_MS = 86400000;
  const ALBA_RX = /\balba\b/i;
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function isProtectedName(name) {
    return ALBA_RX.test(String(name || ''));
  }

  function createProfile(raw) {
    const f = SIM.normalize(raw);
    const id = raw && raw.id ? String(raw.id) : ('p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const prot = raw && raw.protected !== undefined ? !!raw.protected : isProtectedName(f.name);
    return {
      id,
      name: f.name,
      sex: f.sex,
      height: f.height,
      weight: f.weight,
      age: f.age,
      bodyFat: f.bodyFat,
      grip: f.grip,
      tendon: f.tendon,
      exp: f.exp,
      dom: f.dom,
      skin: f.skin,
      protected: prot,
      career: (raw && raw.career) ? Object.assign({
        wins: 0, losses: 0, pins: 0, strapWins: 0, dqLosses: 0,
        titles: 0, streak: 0, fatigue: 0, lastFightTs: 0,
        injuries: []
      }, raw.career) : {
        wins: 0, losses: 0, pins: 0, strapWins: 0, dqLosses: 0,
        titles: 0, streak: 0, fatigue: 0, lastFightTs: 0,
        injuries: []
      }
    };
  }

  // Bajas médicas permanentes en tiempo real (meta.medSusp)
  function getActiveSuspension(medSusp, name, nowMs) {
    if (!medSusp || typeof medSusp !== 'object') return null;
    const key = normName(name);
    const rec = medSusp[key];
    if (!rec || !rec.untilTs) return null;
    const now = nowMs != null ? nowMs : Date.now();
    const remMs = rec.untilTs - now;
    if (remMs <= 0) return null;
    const daysLeft = Math.ceil(remMs / DAY_MS);
    return Object.assign({}, rec, { key, daysLeft, remMs });
  }

  function listActiveSuspensions(medSusp, nowMs) {
    if (!medSusp || typeof medSusp !== 'object') return [];
    const now = nowMs != null ? nowMs : Date.now();
    return Object.values(medSusp)
      .filter((r) => r && r.untilTs && r.untilTs > now)
      .map((r) => Object.assign({}, r, { daysLeft: Math.ceil((r.untilTs - now) / DAY_MS) }))
      .sort((a, b) => b.untilTs - a.untilTs);
  }

  function recordSuspension(medSusp, name, days, reason, nowMs) {
    if (!medSusp || typeof medSusp !== 'object' || !days || days <= 0) return null;
    const key = normName(name);
    if (!key) return null;
    const now = nowMs != null ? nowMs : Date.now();
    const newUntil = now + Math.round(days) * DAY_MS;
    const prev = medSusp[key];
    const untilTs = prev && prev.untilTs > newUntil ? prev.untilTs : newUntil;
    medSusp[key] = {
      key,
      name: String(name).trim(),
      days: Math.ceil((untilTs - now) / DAY_MS),
      untilTs,
      reason: reason || 'Sobrecarga tendinosa / articular de pulsos',
      updatedAt: now
    };
    return medSusp[key];
  }

  function clearSuspension(medSusp, keyOrName) {
    if (!medSusp || typeof medSusp !== 'object') return;
    const k = medSusp[keyOrName] ? keyOrName : normName(keyOrName);
    delete medSusp[k];
  }

  function formatDateEs(ts) {
    try {
      return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(ts));
    } catch (e) {
      return new Date(ts).toISOString().slice(0, 10);
    }
  }

  function applyMatchToProfile(profile, result, idx, medSusp) {
    if (!profile) return;
    const c = profile.career || (profile.career = { wins: 0, losses: 0, pins: 0, strapWins: 0, dqLosses: 0, titles: 0, streak: 0, fatigue: 0, lastFightTs: 0, injuries: [] });
    const won = result.summary.winner === idx;
    const med = result.summary.medical[idx];
    if (won) {
      c.wins = (c.wins || 0) + 1;
      c.streak = Math.max(0, c.streak || 0) + 1;
      if (String(result.summary.method).toLowerCase().includes('pin') || String(result.summary.method).toLowerCase().includes('barrida')) c.pins = (c.pins || 0) + 1;
      if (result.summary.strapCount > 0) c.strapWins = (c.strapWins || 0) + 1;
    } else {
      c.losses = (c.losses || 0) + 1;
      c.streak = 0;
      if (String(result.summary.method).toLowerCase().includes('descalific')) c.dqLosses = (c.dqLosses || 0) + 1;
    }
    c.fatigue = Math.min(100, Math.round((c.fatigue || 0) * 0.4 + med.overallStress * 0.55));
    c.lastFightTs = Date.now();
    if (med.injuries && med.injuries.length) {
      const top = med.injuries[0];
      c.injuries = [{ ts: Date.now(), zone: top.zone, level: top.level, text: top.text, days: med.suspensionDays }].concat(c.injuries || []).slice(0, 12);
    }
    if (med.suspensionDays > 0 && medSusp) {
      const reason = med.injuries && med.injuries.length ? med.injuries[0].text : med.status;
      recordSuspension(medSusp, profile.name, med.suspensionDays, reason);
    }
  }

  return {
    DAY_MS, normName, isProtectedName, createProfile,
    getActiveSuspension, listActiveSuspensions, recordSuspension, clearSuspension, formatDateEs,
    applyMatchToProfile
  };
});
