/* Armwrestling Sim v1.2 — Salón de la Fama, vitrina permanente de récords absolutos, historial de ediciones y cinturón vigente. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.AHof = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function emptyRecords() {
    return {
      maxForce: null,        // { kg, by, vs, arm, ts }
      fastestFlashPin: null, // { sec, by, vs, arm, ts }
      longestStrap: null,    // { sec, rounds, a, b, arm, ts }
      maxStreak: null,       // { streak, by, ts }
      maxBeltDefenses: null  // { defenses, by, arm, ts }
    };
  }

  function updateRecords(records, ctx) {
    const rec = Object.assign(emptyRecords(), records || {});
    if (!ctx) return rec;
    const now = Date.now();

    if (ctx.res) {
      const s = ctx.res.summary;
      const nA = ctx.res.fighters[0].name, nB = ctx.res.fighters[1].name;
      const arm = s.arm === 'I' ? 'I' : 'D';

      // 1. Mayor pico de fuerza
      [0, 1].forEach((i) => {
        const kg = s.medical[i].peakForceKg;
        if (kg > 0 && (!rec.maxForce || kg > rec.maxForce.kg)) {
          rec.maxForce = { kg, by: i === 0 ? nA : nB, vs: i === 0 ? nB : nA, arm, ts: now };
        }
      });

      // 2. Flash Pin más rápido
      if (s.fastestFlashPin && (!rec.fastestFlashPin || s.fastestFlashPin.sec < rec.fastestFlashPin.sec)) {
        rec.fastestFlashPin = {
          sec: s.fastestFlashPin.sec,
          by: s.fastestFlashPin.byName,
          vs: s.fastestFlashPin.vsName,
          arm, ts: now
        };
      }

      // 3. Combate más largo en Strap
      if (s.strapCount > 0 && (!rec.longestStrap || s.durationSec > rec.longestStrap.sec)) {
        rec.longestStrap = { sec: s.durationSec, rounds: s.totalRounds, a: nA, b: nB, arm, ts: now };
      }
    }

    // 4. Mayor racha de victorias
    if (ctx.profiles) {
      ctx.profiles.forEach((p) => {
        const st = p && p.career ? Math.max(p.career.streak || 0, p.career.bestStreak || 0) : 0;
        if (st > 0 && (!rec.maxStreak || st > rec.maxStreak.streak)) {
          rec.maxStreak = { streak: st, by: p.name, ts: now };
        }
      });
    }

    // 5. Campeón con más defensas del cinturón
    if (ctx.belt && ctx.belt.holder && (ctx.belt.defenses || 0) > 0) {
      if (!rec.maxBeltDefenses || ctx.belt.defenses > rec.maxBeltDefenses.defenses) {
        rec.maxBeltDefenses = { defenses: ctx.belt.defenses, by: ctx.belt.holder, arm: ctx.belt.arm || 'D', ts: now };
      }
    }

    return rec;
  }

  function renderRecordsHTML(records) {
    const r = Object.assign(emptyRecords(), records || {});
    const armTag = (a) => (a === 'I' ? 'Izq.' : 'Der.');
    const fmt1 = (n) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const card = (ico, title, val, sub) => `<div class="rec-card">
      <div class="rec-ico">${ico}</div>
      <div>
        <div class="rec-title">${title}</div>
        <div class="rec-val">${val}</div>
        <div class="rec-sub">${sub}</div>
      </div>
    </div>`;

    return `<div class="records-grid">
      ${card('💪', 'Mayor pico de fuerza',
        r.maxForce ? `${fmt1(r.maxForce.kg)} kg` : '—',
        r.maxForce ? `<button type="button" class="link-fighter" data-profile-name="${esc(r.maxForce.by)}">${esc(r.maxForce.by)}</button> vs ${esc(r.maxForce.vs)} (${armTag(r.maxForce.arm)})` : 'Sin registros aún')}
      ${card('⚡', 'Flash Pin más rápido',
        r.fastestFlashPin ? `${fmt1(r.fastestFlashPin.sec)} s` : '—',
        r.fastestFlashPin ? `<button type="button" class="link-fighter" data-profile-name="${esc(r.fastestFlashPin.by)}">${esc(r.fastestFlashPin.by)}</button> vs ${esc(r.fastestFlashPin.vs)} (${armTag(r.fastestFlashPin.arm)})` : 'Sin Flash Pin aún')}
      ${card('🪢', 'Combate más largo en Strap',
        r.longestStrap ? `${fmt1(r.longestStrap.sec)} s (${r.longestStrap.rounds} r.)` : '—',
        r.longestStrap ? `${esc(r.longestStrap.a)} vs ${esc(r.longestStrap.b)} (${armTag(r.longestStrap.arm)})` : 'Sin Strap Match aún')}
      ${card('🔥', 'Mayor racha de victorias',
        r.maxStreak ? `${r.maxStreak.streak} seguidas` : '—',
        r.maxStreak ? `<button type="button" class="link-fighter" data-profile-name="${esc(r.maxStreak.by)}">${esc(r.maxStreak.by)}</button>` : 'Sin racha aún')}
      ${card('🏆', 'Más defensas del cinturón',
        r.maxBeltDefenses ? `${r.maxBeltDefenses.defenses} defensas` : '—',
        r.maxBeltDefenses ? `<button type="button" class="link-fighter" data-profile-name="${esc(r.maxBeltDefenses.by)}">${esc(r.maxBeltDefenses.by)}</button> (${armTag(r.maxBeltDefenses.arm)})` : 'Sin defensas aún')}
    </div>`;
  }

  function matchStats(res) {
    const s = res.summary;
    const maxForce = Math.max(s.medical[0].peakForceKg, s.medical[1].peakForceKg);
    const maxForceBy = s.medical[1].peakForceKg > s.medical[0].peakForceKg ? 1 : 0;
    const maxSusp = Math.max(s.medical[0].suspensionDays, s.medical[1].suspensionDays);
    const maxSuspBy = s.medical[1].suspensionDays > s.medical[0].suspensionDays ? 1 : 0;
    return {
      durationSec: s.durationSec,
      strapCount: s.strapCount,
      totalFouls: s.totalFouls,
      maxForceKg: maxForce,
      maxForceBy,
      maxSuspDays: maxSusp,
      maxSuspBy,
      method: s.method,
      scores: s.scores.slice()
    };
  }

  function recordTournament(hof, t) {
    if (!hof || !t || !t.done || !t.champion) return hof;
    hof.history = Array.isArray(hof.history) ? hof.history : [];
    hof.players = hof.players && typeof hof.players === 'object' ? hof.players : {};
    hof.challenges = Array.isArray(hof.challenges) ? hof.challenges : [];
    if (hof.history.some((h) => h.id === t.id)) return hof;

    const champName = t.names[t.champion] || 'Campeón';
    const runnerName = t.runnerUp ? (t.names[t.runnerUp] || '') : '';
    const thirdName = t.third ? (t.names[t.third] || '') : '';

    hof.history.unshift({
      id: t.id, ts: Date.now(), edition: t.edition || 'Edición',
      format: t.format, arm: t.arm, participants: t.participantIds.length,
      champion: champName, runnerUp: runnerName, third: thirdName,
      champD: t.champD ? (t.names[t.champD] || '') : '',
      champI: t.champI ? (t.names[t.champI] || '') : '',
      hadReset: !!(t.gfReset && t.gfReset.active && t.gfReset.done)
    });
    hof.history = hof.history.slice(0, 50);

    const bump = (name, field) => {
      if (!name) return;
      const k = root.AElo ? root.AElo.normName(name) : name.toLowerCase();
      if (!hof.players[k]) hof.players[k] = { name, titles: 0, silver: 0, bronze: 0, albaWins: 0 };
      hof.players[k].name = name;
      hof.players[k][field] = (hof.players[k][field] || 0) + 1;
    };
    bump(champName, 'titles');
    bump(runnerName, 'silver');
    bump(thirdName, 'bronze');
    return hof;
  }

  function recordAlbaChallenge(hof, champName, albaName, winnerName, arm, scores, method) {
    hof.challenges = Array.isArray(hof.challenges) ? hof.challenges : [];
    hof.players = hof.players && typeof hof.players === 'object' ? hof.players : {};
    hof.challenges.unshift({
      ts: Date.now(), challenger: champName, defender: albaName, winner: winnerName, exhibition: true,
      arm, scores: scores ? scores.slice() : [3, 0], method
    });
    hof.challenges = hof.challenges.slice(0, 40);
    const k = root.AElo ? root.AElo.normName(winnerName) : winnerName.toLowerCase();
    if (!hof.players[k]) hof.players[k] = { name: winnerName, titles: 0, silver: 0, bronze: 0, albaWins: 0 };
    hof.players[k].name = winnerName;
    hof.players[k].albaWins = (hof.players[k].albaWins || 0) + 1;
  }

  function updateBelt(belt, winnerName, loserName, arm, contextLabel) {
    if (LEGACY_CHALLENGE.test(String(contextLabel || '')) || EXHIBITION_RX.test(String(contextLabel || ''))) return belt;
    const prev = belt && belt.holder ? belt : null;
    const norm = (s) => (root.AElo ? root.AElo.normName(s) : String(s || '').toLowerCase());
    if (prev && norm(prev.holder) === norm(winnerName)) {
      return {
        holder: winnerName, defenses: (prev.defenses || 0) + 1, arm,
        sinceTs: prev.sinceTs || Date.now(), lastDefenseTs: Date.now(),
        lastVictim: loserName, lastContext: contextLabel || 'Defensa del cinturón'
      };
    }
    return {
      holder: winnerName, defenses: 0, arm,
      sinceTs: Date.now(), lastDefenseTs: Date.now(),
      lastVictim: loserName, lastContext: contextLabel || 'Nuevo campeón'
    };
  }

  function updateH2H(h2h, nameA, nameB, winnerIdx, scores, method, arm) {
    if (!h2h || typeof h2h !== 'object') return;
    const norm = (s) => (root.AElo ? root.AElo.normName(s) : String(s || '').toLowerCase());
    const ka = norm(nameA), kb = norm(nameB);
    if (!ka || !kb || ka === kb) return;
    const [firstKey, secondKey] = ka < kb ? [ka, kb] : [kb, ka];
    const [firstName, secondName] = ka < kb ? [nameA, nameB] : [nameB, nameA];
    const pairKey = firstKey + '||' + secondKey;
    if (!h2h[pairKey]) h2h[pairKey] = { a: firstName, b: secondName, winsA: 0, winsB: 0, matches: [] };
    const rec = h2h[pairKey];
    const winnerName = winnerIdx === 0 ? nameA : nameB;
    if (norm(winnerName) === firstKey) rec.winsA++;
    else rec.winsB++;
    rec.matches.unshift({ ts: Date.now(), winner: winnerName, scores: scores ? scores.slice() : [1, 0], method, arm });
    rec.matches = rec.matches.slice(0, 12);
  }

  function getH2H(h2h, nameA, nameB) {
    if (!h2h || typeof h2h !== 'object') return null;
    const norm = (s) => (root.AElo ? root.AElo.normName(s) : String(s || '').toLowerCase());
    const ka = norm(nameA), kb = norm(nameB);
    if (!ka || !kb || ka === kb) return null;
    const pairKey = ka < kb ? (ka + '||' + kb) : (kb + '||' + ka);
    const rec = h2h[pairKey];
    if (!rec) return null;
    const aIsFirst = ka < kb;
    return {
      winsA: aIsFirst ? rec.winsA : rec.winsB,
      winsB: aIsFirst ? rec.winsB : rec.winsA,
      total: rec.winsA + rec.winsB,
      last: rec.matches[0] || null
    };
  }

  function renderBeltCard(belt) {
    if (!belt || !belt.holder) return '';
    const armTxt = belt.arm === 'I' ? 'Brazo izquierdo' : 'Brazo derecho';
    return `<div class="belt-card">
      <div class="belt-icon">🏆</div>
      <div class="belt-body">
        <div class="belt-kicker">CINTURÓN VIGENTE DE PULSOS · ${esc(armTxt.toUpperCase())}</div>
        <div class="belt-holder"><button type="button" class="link-fighter" data-profile-name="${esc(belt.holder)}">${esc(belt.holder)}</button></div>
        <div class="belt-meta">Defensas consecutivas: <b>${belt.defenses || 0}</b> · Último rival: ${esc(belt.lastVictim || '—')} (${esc(belt.lastContext || '')})</div>
      </div>
    </div>`;
  }

  const LEGACY_CHALLENGE = /desaf[ií]o por el t[ií]tulo vs/i;
  const EXHIBITION_RX = /^superpelea de exhibici[oó]n vs/i;
  const EXHIBITION_LABEL = 'Superpelea de exhibición vs 🔒 Alba (no vale título)';
  const normBelt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function isChallengeEntry(x) {
    if (!x || typeof x !== 'object') return false;
    if (x.isAlbaChallenge || x.exhibition) return true;
    return [x.lastContext, x.context, x.reason, x.edition, x.format, x.label].some((v) =>
      LEGACY_CHALLENGE.test(String(v || '')) || EXHIBITION_RX.test(String(v || '')));
  }

  // El cinturón depende exclusivamente de los ganadores de torneos completos.
  function migrateExhibitionBelt(st) {
    const hof = st.hof || { history: [], players: {}, challenges: [] };
    st.hof = hof;
    const history = Array.isArray(hof.history) ? hof.history : [];
    const challenges = Array.isArray(hof.challenges) ? hof.challenges : [];
    const fights = Array.isArray(st.fights) ? st.fights : [];
    const belt = st.reigningBelt;
    const records = st.records || emptyRecords();
    const t = st.tourney;
    const beltBad = isChallengeEntry(belt) || !!(belt && Array.isArray(belt.history) && belt.history.some(isChallengeEntry));
    const recordBad = isChallengeEntry(records.maxBeltDefenses);
    const legacyChallenges = challenges.filter((c) => c && !c.exhibition);
    const legacyFights = fights.filter((f) => f && LEGACY_CHALLENGE.test(String(f.context || '')));
    const badHistory = history.filter(isChallengeEntry);
    const legacyTour = !!(t && t.albaChallenge && !t.albaChallenge.exhibition);
    const result = { changed: false, fights: [], profiles: [] };
    if (!beltBad && !recordBad && !legacyChallenges.length && !legacyFights.length && !badHistory.length && !legacyTour) return result;

    result.changed = true;
    const tournaments = history.filter((h) => h && !isChallengeEntry(h) && h.champion);

    // Una superpelea que hubiera quedado como edición del HOF deja de contar como título.
    badHistory.forEach((h) => {
      const dec = (name, field) => {
        if (!name) return;
        const p = hof.players && hof.players[normBelt(name)];
        if (p && (p[field] || 0) > 0) p[field] -= 1;
        if (field === 'titles') (st.profiles || []).forEach((pr) => {
          if (pr.career && normBelt(pr.name) === normBelt(name) && (pr.career.titles || 0) > 0) {
            pr.career.titles -= 1;
            result.profiles.push(pr);
          }
        });
      };
      dec(h.champion, 'titles'); dec(h.runnerUp, 'silver'); dec(h.third, 'bronze');
    });
    if (badHistory.length) hof.history = tournaments.slice();

    // hof.history guarda primero el torneo más reciente.
    const ordered = tournaments.slice().reverse().sort((a, b) => (+a.ts || 0) - (+b.ts || 0));
    if (t && t.done && t.champion && t.names && !ordered.some((h) => h.id === t.id)) {
      ordered.push({
        id: t.id, ts: (t.albaChallenge && t.albaChallenge.ts) || Date.now(),
        edition: t.edition || 'Edición', arm: t.arm,
        champion: t.names[t.champion], runnerUp: t.runnerUp ? (t.names[t.runnerUp] || '') : ''
      });
    }

    let rebuilt = null, best = null;
    ordered.forEach((h) => {
      const ts = +h.ts || Date.now();
      if (rebuilt && normBelt(rebuilt.holder) === normBelt(h.champion)) {
        rebuilt = {
          holder: h.champion, defenses: rebuilt.defenses + 1, arm: h.arm || 'D',
          sinceTs: rebuilt.sinceTs, lastDefenseTs: ts,
          lastVictim: h.runnerUp || '', lastContext: h.edition || 'Defensa del cinturón'
        };
      } else {
        rebuilt = {
          holder: h.champion, defenses: 0, arm: h.arm || 'D',
          sinceTs: ts, lastDefenseTs: ts,
          lastVictim: h.runnerUp || '', lastContext: h.edition || 'Nuevo campeón'
        };
      }
      if (rebuilt.defenses > 0 && (!best || rebuilt.defenses > best.defenses)) {
        best = { defenses: rebuilt.defenses, by: rebuilt.holder, arm: rebuilt.arm || 'D', ts };
      }
    });

    st.reigningBelt = rebuilt;
    st.records = Object.assign(emptyRecords(), records, { maxBeltDefenses: best });

    hof.challenges = challenges.map((c) => c ? Object.assign(c, { exhibition: true }) : c);
    if (t && t.albaChallenge) t.albaChallenge.exhibition = true;
    legacyFights.forEach((f) => {
      f.context = EXHIBITION_LABEL;
      f.isAlbaChallenge = true;
      f.exhibition = true;
      result.fights.push(f);
    });
    return result;
  }

  return {
    migrateExhibitionBelt, isChallengeEntry,
    emptyRecords, updateRecords, renderRecordsHTML,
    matchStats, recordTournament, recordAlbaChallenge, updateBelt, updateH2H, getH2H, renderBeltCard
  };
});
