/* Armwrestling Sim v1.0 — Salón de la Fama, ranking ELO, historial de ediciones, cinturón vigente y bajas médicas activas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.AHof = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

    // Evitar duplicados por mismo ID de torneo
    if (hof.history.some((h) => h.id === t.id)) return hof;

    const champName = t.names[t.champion] || 'Campeón';
    const runnerName = t.runnerUp ? (t.names[t.runnerUp] || '') : '';
    const thirdName = t.third ? (t.names[t.third] || '') : '';

    hof.history.unshift({
      id: t.id,
      ts: Date.now(),
      edition: t.edition || 'Edición',
      format: t.format,
      arm: t.arm,
      participants: t.participantIds.length,
      champion: champName,
      runnerUp: runnerName,
      third: thirdName,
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
      ts: Date.now(),
      challenger: champName,
      defender: albaName,
      winner: winnerName,
      arm,
      scores: scores ? scores.slice() : [3, 0],
      method
    });
    hof.challenges = hof.challenges.slice(0, 40);
    const k = root.AElo ? root.AElo.normName(winnerName) : winnerName.toLowerCase();
    if (!hof.players[k]) hof.players[k] = { name: winnerName, titles: 0, silver: 0, bronze: 0, albaWins: 0 };
    hof.players[k].name = winnerName;
    hof.players[k].albaWins = (hof.players[k].albaWins || 0) + 1;
  }

  function updateBelt(belt, winnerName, loserName, arm, contextLabel) {
    const prev = belt && belt.holder ? belt : null;
    const norm = (s) => (root.AElo ? root.AElo.normName(s) : String(s || '').toLowerCase());
    if (prev && norm(prev.holder) === norm(winnerName)) {
      return {
        holder: winnerName,
        defenses: (prev.defenses || 0) + 1,
        arm,
        sinceTs: prev.sinceTs || Date.now(),
        lastDefenseTs: Date.now(),
        lastVictim: loserName,
        lastContext: contextLabel || 'Defensa del cinturón'
      };
    }
    return {
      holder: winnerName,
      defenses: 0,
      arm,
      sinceTs: Date.now(),
      lastDefenseTs: Date.now(),
      lastVictim: loserName,
      lastContext: contextLabel || 'Nuevo campeón'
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

  return { matchStats, recordTournament, recordAlbaChallenge, updateBelt, updateH2H, getH2H, renderBeltCard };
});
