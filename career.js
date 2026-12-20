/* Armwrestling Sim v1.2 — Perfiles, protección de 🔒 Alba, daño actual en tiempo real (lastHealTs), balance D/I y bajas médicas permanentes. */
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

  function defaultCareer(now) {
    const ts = now != null ? now : Date.now();
    return {
      wins: 0, losses: 0, pins: 0, strapWins: 0, dqLosses: 0,
      titles: 0, streak: 0, bestStreak: 0, fatigue: 0, lastFightTs: 0,
      damage: 0, chronic: 0, lastHealTs: ts,
      armStats: { D: { w: 0, l: 0 }, I: { w: 0, l: 0 } },
      injuries: []
    };
  }

  function ensureCareer(p, now) {
    const ts = now != null ? now : Date.now();
    const base = defaultCareer(ts);
    const c = p.career && typeof p.career === 'object' ? Object.assign(base, p.career) : base;
    if (!c.lastHealTs || !isFinite(+c.lastHealTs)) c.lastHealTs = ts;
    if (!isFinite(+c.damage)) c.damage = 0;
    if (!isFinite(+c.chronic)) c.chronic = 0;
    if (!c.armStats || typeof c.armStats !== 'object') c.armStats = { D: { w: 0, l: 0 }, I: { w: 0, l: 0 } };
    if (!c.armStats.D) c.armStats.D = { w: 0, l: 0 };
    if (!c.armStats.I) c.armStats.I = { w: 0, l: 0 };
    if (!isFinite(+c.bestStreak)) c.bestStreak = c.streak || 0;
    p.career = c;
    return c;
  }

  function createProfile(raw) {
    const f = SIM.normalize(raw);
    const id = raw && raw.id ? String(raw.id) : ('p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const prot = raw && raw.protected !== undefined ? !!raw.protected : isProtectedName(f.name);
    const p = {
      id, name: f.name, sex: f.sex, height: f.height, weight: f.weight, age: f.age,
      bodyFat: f.bodyFat, grip: f.grip, tendon: f.tendon, exp: f.exp, dom: f.dom, skin: f.skin,
      protected: prot,
      career: raw && raw.career ? raw.career : null
    };
    ensureCareer(p);
    return p;
  }

  // Recuperación exponencial en tiempo real del daño actual hacia el daño crónico base
  function currentDamage(c, now) {
    if (!c || typeof c !== 'object') return 0;
    const t = now != null ? now : Date.now();
    const ch = Math.max(0, Number(c.chronic) || 0);
    const dmg = Math.max(ch, Number(c.damage) || 0);
    const last = Number(c.lastHealTs) || t;
    const elapsedDays = Math.max(0, (t - last) / DAY_MS);
    const cur = ch + Math.max(0, dmg - ch) * Math.exp(-elapsedDays / 21);
    return (cur - ch) < 0.05 ? Math.round(ch * 10) / 10 : Math.round(cur * 10) / 10;
  }

  // Sincroniza el daño actual de toda la plantilla con el reloj real
  function syncRealTimeHeal(profiles, now) {
    const t = now != null ? now : Date.now();
    const changed = [];
    (profiles || []).forEach((p) => {
      if (!p) return;
      const c = ensureCareer(p, t);
      const prevDmg = Number(c.damage) || 0;
      const prevTs = Number(c.lastHealTs) || 0;
      const nextDmg = currentDamage(c, t);
      if (Math.abs(nextDmg - prevDmg) >= 0.05 || !prevTs) {
        c.damage = nextDmg;
        c.lastHealTs = t;
        changed.push(p);
      }
    });
    return changed;
  }

  // Reconstruye balance Derecho vs Izquierdo desde el historial si faltaba en perfiles previos
  function getArmStats(profile, fights) {
    const c = profile && profile.career ? profile.career : null;
    if (c && c.armStats && ((c.armStats.D.w + c.armStats.D.l + c.armStats.I.w + c.armStats.I.l) > 0)) {
      return { D: { w: c.armStats.D.w || 0, l: c.armStats.D.l || 0 }, I: { w: c.armStats.I.w || 0, l: c.armStats.I.l || 0 } };
    }
    const out = { D: { w: 0, l: 0 }, I: { w: 0, l: 0 } };
    const key = profile ? normName(profile.name) : '';
    if (!key || !Array.isArray(fights)) return out;
    fights.forEach((f) => {
      if (normName(f.nameA) !== key && normName(f.nameB) !== key) return;
      const arm = f.arm === 'I' ? 'I' : 'D';
      if (normName(f.winnerName) === key) out[arm].w++;
      else out[arm].l++;
    });
    return out;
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
      key, name: String(name).trim(),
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
    const now = Date.now();
    const c = ensureCareer(profile, now);
    const won = result.summary.winner === idx;
    const med = result.summary.medical[idx];
    const arm = result.summary.arm === 'I' ? 'I' : 'D';

    // Sincronizar recuperación previa antes de sumar nuevo daño
    const baseDmg = currentDamage(c, now);

    if (won) {
      c.wins = (c.wins || 0) + 1;
      c.streak = Math.max(0, c.streak || 0) + 1;
      c.bestStreak = Math.max(c.bestStreak || 0, c.streak);
      c.armStats[arm].w = (c.armStats[arm].w || 0) + 1;
      if (String(result.summary.method).toLowerCase().includes('pin') || String(result.summary.method).toLowerCase().includes('barrida')) c.pins = (c.pins || 0) + 1;
      if (result.summary.strapCount > 0) c.strapWins = (c.strapWins || 0) + 1;
    } else {
      c.losses = (c.losses || 0) + 1;
      c.streak = 0;
      c.armStats[arm].l = (c.armStats[arm].l || 0) + 1;
      if (String(result.summary.method).toLowerCase().includes('descalific')) c.dqLosses = (c.dqLosses || 0) + 1;
    }

    c.fatigue = Math.min(100, Math.round((c.fatigue || 0) * 0.4 + med.overallStress * 0.55));
    c.chronic = Math.round(Math.min(35, (c.chronic || 0) + (med.overallStress >= 70 ? 0.6 : 0.15)) * 10) / 10;
    c.damage = Math.round(Math.min(100, Math.max(c.chronic, baseDmg + med.overallStress * 0.42)) * 10) / 10;
    c.lastHealTs = now;
    c.lastFightTs = now;

    if (med.injuries && med.injuries.length) {
      const top = med.injuries[0];
      c.injuries = [{ ts: now, zone: top.zone, level: top.level, text: top.text, days: med.suspensionDays }].concat(c.injuries || []).slice(0, 12);
    }
    if (med.suspensionDays > 0 && medSusp) {
      const reason = med.injuries && med.injuries.length ? med.injuries[0].text : med.status;
      recordSuspension(medSusp, profile.name, med.suspensionDays, reason, now);
    }
  }

  return {
    DAY_MS, normName, isProtectedName, ensureCareer, createProfile,
    currentDamage, syncRealTimeHeal, getArmStats,
    getActiveSuspension, listActiveSuspensions, recordSuspension, clearSuspension, formatDateEs,
    applyMatchToProfile
  };
});
