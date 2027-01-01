/* Armwrestling Sim v2.2 — Campamento y evolución de carrera · Perfiles, protección de 🔒 Alba y ALBUCHIS, pesaje, carga crónica de codo y daño actual en tiempo real, balance D/I y bajas médicas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else root.ACareer = factory(root.ASim);
})(typeof self !== 'undefined' ? self : this, function (SIM) {
  'use strict';

  const DAY_MS = 86400000;
  const ALBA_RX = /\b(alba|albuchis)\b/i;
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
      elbowLoad: 0, lastElbowTs: ts,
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
    if (!isFinite(+c.elbowLoad) || +c.elbowLoad < 0) c.elbowLoad = 0;
    if (!c.lastElbowTs || !isFinite(+c.lastElbowTs)) c.lastElbowTs = c.lastHealTs || ts;
    if (!c.armStats || typeof c.armStats !== 'object') c.armStats = { D: { w: 0, l: 0 }, I: { w: 0, l: 0 } };
    if (!c.armStats.D) c.armStats.D = { w: 0, l: 0 };
    if (!c.armStats.I) c.armStats.I = { w: 0, l: 0 };
    if (!isFinite(+c.bestStreak)) c.bestStreak = c.streak || 0;
    // v2.2: campamento entre torneos (ganancias persistentes) y años de carrera
    if (!c.camp || typeof c.camp !== 'object') c.camp = {};
    ['wrist', 'fingers', 'side', 'back', 'tendons'].forEach((k) => {
      if (!isFinite(+c.camp[k]) || +c.camp[k] < 0) c.camp[k] = 0;
      c.camp[k] = Math.min(0.12, +c.camp[k]);
    });
    if (!isFinite(+c.camp.camps)) c.camp.camps = 0;
    if (!isFinite(+c.camp.rustRelief)) c.camp.rustRelief = 0;
    if (!Array.isArray(c.campLog)) c.campLog = [];
    if (!c.careerStartTs || !isFinite(+c.careerStartTs)) c.careerStartTs = ts;
    p.career = c;
    return c;
  }

  function createProfile(raw) {
    const f = SIM.normalize(raw);
    const id = raw && raw.id ? String(raw.id) : ('p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const prot = raw && raw.protected !== undefined ? !!raw.protected : isProtectedName(f.name);
    const p = {
      id, name: f.name, sex: f.sex, height: f.height, weight: f.weight, weighInKg: f.weighInKg, age: f.age,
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

  // v2.1: Carga crónica de codo en tiempo real (baja gradualmente con los días de descanso, semivida ~18 días)
  function currentElbowLoad(c, now) {
    if (!c || typeof c !== 'object') return 0;
    const t = now != null ? now : Date.now();
    const load = Math.max(0, Math.min(100, Number(c.elbowLoad) || 0));
    if (load <= 0.05) return 0;
    const last = Number(c.lastElbowTs) || Number(c.lastHealTs) || t;
    const elapsedDays = Math.max(0, (t - last) / DAY_MS);
    const cur = load * Math.exp(-elapsedDays / 26);
    return cur < 0.05 ? 0 : Math.round(cur * 10) / 10;
  }

  // Sincroniza el daño actual y la carga crónica de codo de toda la plantilla con el reloj real
  function syncRealTimeHeal(profiles, now) {
    const t = now != null ? now : Date.now();
    const changed = [];
    (profiles || []).forEach((p) => {
      if (!p) return;
      const c = ensureCareer(p, t);
      const prevDmg = Number(c.damage) || 0;
      const prevTs = Number(c.lastHealTs) || 0;
      const nextDmg = currentDamage(c, t);
      const prevElb = Number(c.elbowLoad) || 0;
      const prevElbTs = Number(c.lastElbowTs) || 0;
      const nextElb = currentElbowLoad(c, t);
      let dirty = false;
      if (Math.abs(nextDmg - prevDmg) >= 0.05 || !prevTs) {
        c.damage = nextDmg;
        c.lastHealTs = t;
        dirty = true;
      }
      if (Math.abs(nextElb - prevElb) >= 0.05 || !prevElbTs) {
        c.elbowLoad = nextElb;
        c.lastElbowTs = t;
        dirty = true;
      }
      if (p.weighInKg == null || !isFinite(+p.weighInKg)) {
        p.weighInKg = SIM.autoWeighIn(p.weight);
        dirty = true;
      }
      if (dirty) changed.push(p);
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

    // Sincronizar recuperación previa antes de sumar nuevo daño y carga crónica de codo
    const baseDmg = currentDamage(c, now);
    const baseElbow = currentElbowLoad(c, now);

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
    const elbowAdd = med.elbowLoadGain != null ? Number(med.elbowLoadGain) : ((med.elbowStrain || 0) * 0.16 + (med.tendonStrainEnd || 0) * 0.10);
    c.elbowLoad = Math.round(Math.min(100, baseElbow + elbowAdd) * 10) / 10;
    c.lastHealTs = now;
    c.lastElbowTs = now;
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


  // v2.2: Campamento entre torneos. Cada luchador trabaja su punto débil; la ganancia es persistente y con rendimientos decrecientes.
  const CAMP_FOCUS = {
    wrist: 'muñeca',
    fingers: 'dedos',
    side: 'presión lateral',
    back: 'presión atrás',
    tendons: 'tendones'
  };

  function careerYears(c, now) {
    const t = now != null ? now : Date.now();
    const start = Number(c && c.careerStartTs) || t;
    return Math.max(0, (t - start) / (365.25 * DAY_MS));
  }

  function tendonAdaptation(c, now) {
    if (!c) return 0;
    const years = careerYears(c, now);
    const camps = c.camp ? (Number(c.camp.camps) || 0) : 0;
    return Math.round(Math.min(0.09, years * 0.010 + camps * 0.005) * 1000) / 1000;
  }

  function layoffDays(c, now) {
    const t = now != null ? now : Date.now();
    if (!c || !c.lastFightTs) return 0;
    return Math.max(0, (t - Number(c.lastFightTs)) / DAY_MS);
  }

  function rustLevel(c, now) {
    const days = layoffDays(c, now);
    if (days <= 50) return 0;
    const raw = Math.min(0.14, (days - 50) / 220);
    const relief = c && c.camp ? Math.min(1, Number(c.camp.rustRelief) || 0) : 0;
    return Math.round(raw * (1 - relief * 0.7) * 1000) / 1000;
  }

  function weakPointOf(profile) {
    const f = SIM.normalize(profile);
    const vals = {
      wrist: (f.pronation + f.cupping) / 2,
      fingers: (Number(f.grip) || 6) * 12,
      side: f.sidePressure,
      back: f.backPressure,
      tendons: (Number(f.tendon) || 6) * 12
    };
    return Object.keys(vals).sort((a, b) => vals[a] - vals[b])[0];
  }

  // Se ejecuta al crear el torneo siguiente, solo si el anterior ya se cerró y aún no hubo campamento por ese cierre.
  function runCampBetweenTournaments(profiles, prevTourney, now) {
    const t = now != null ? now : Date.now();
    if (!prevTourney || !prevTourney.done) return { changed: [], logs: [] };
    const tid = String(prevTourney.id || prevTourney.edition || 'cerrado');
    const changed = [];
    const logs = [];
    (profiles || []).forEach((p) => {
      if (!p) return;
      const c = ensureCareer(p, t);
      if (c.camp.fromTourneyId === tid) return;
      const focus = weakPointOf(p);
      const cur = Number(c.camp[focus]) || 0;
      const gain = Math.max(0.003, 0.018 * (1 - cur / 0.12));
      c.camp[focus] = Math.round(Math.min(0.12, cur + gain) * 1000) / 1000;
      c.camp.camps = (Number(c.camp.camps) || 0) + 1;
      c.camp.fromTourneyId = tid;
      const lay = layoffDays(c, t);
      if (lay > 50) c.camp.rustRelief = Math.min(1, (Number(c.camp.rustRelief) || 0) + 0.5);
      else c.camp.rustRelief = Math.max(0, (Number(c.camp.rustRelief) || 0) - 0.25);
      c.tendonAdapt = tendonAdaptation(c, t);
      const pct = Math.round(gain * 1000) / 10;
      const rust = rustLevel(c, t);
      const entry = {
        ts: t,
        name: p.name,
        focus,
        gainPct: pct,
        camps: c.camp.camps,
        rustPct: Math.round(rust * 1000) / 10,
        text: '🏋️ Campamento: ' + p.name + ' trabaja su punto débil, ' + CAMP_FOCUS[focus] + ' (+' + pct.toFixed(1) + '%)'
          + (lay > 50 ? ' · vuelve tras ' + Math.round(lay) + ' días de parón' : '')
      };
      c.campLog = [entry].concat(c.campLog || []).slice(0, 20);
      changed.push(p);
      logs.push(entry);
    });
    return { changed, logs };
  }

  return {
    DAY_MS, normName, isProtectedName, ensureCareer, createProfile,
    currentDamage, currentElbowLoad, syncRealTimeHeal, getArmStats,
    getActiveSuspension, listActiveSuspensions, recordSuspension, clearSuspension, formatDateEs,
    applyMatchToProfile,
    CAMP_FOCUS, careerYears, tendonAdaptation, layoffDays, rustLevel, weakPointOf, runCampBetweenTournaments
  };
});
