/* Armwrestling Sim v1.0 — Motor de torneos: Eliminación directa (con 3.º puesto) y Doble eliminación oficial (WAF, con Bracket Reset). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.ATourney = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  function nextPow2(n) {
    let p = 1;
    while (p < n) p <<= 1;
    return p;
  }

  // Orden estándar de cabezas de serie para que #1 y #2 solo se crucen en la final y los BYE favorezcan a los favoritos
  function seedOrder(p) {
    let ord = [0, 1];
    while (ord.length < p) {
      const next = [], sum = ord.length * 2 - 1;
      for (let i = 0; i < ord.length; i++) {
        next.push(ord[i], sum - ord[i]);
      }
      ord = next;
    }
    return ord;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makeMatch(id, bracket, roundIdx, matchIdx, label, bestOf) {
    return {
      id,
      bracket, // 'W' | 'L' | 'GF' | 'GFR' | '3RD'
      roundIdx,
      matchIdx,
      label,
      bestOf: bestOf || 1,
      slots: [null, null],
      done: false,
      bye: false,
      winner: null,
      loser: null,
      scores: null,
      method: null,
      stats: null,
      winTo: null,  // { id, slot }
      loseTo: null  // { id, slot }
    };
  }

  function roundLabelSingle(r, totalRounds) {
    const rem = totalRounds - r;
    if (rem === 1) return 'Final';
    if (rem === 2) return 'Semifinales';
    if (rem === 3) return 'Cuartos de final';
    if (rem === 4) return 'Octavos de final';
    return `Ronda ${r + 1}`;
  }

  function createTournament(profiles, opts) {
    opts = opts || {};
    const format = (opts.format === 'double' && profiles.length >= 3) ? 'double' : 'single';
    const arm = opts.arm === 'I' ? 'I' : 'D';
    const order = opts.order || 'random'; // 'random' | 'list' | 'elo'
    const edition = String(opts.edition || 'Edición #1').trim() || 'Edición #1';
    const eloMap = opts.eloMap || {};

    let ordered = profiles.slice();
    if (order === 'random') ordered = shuffle(ordered);
    else if (order === 'elo' && root.AElo) ordered = root.AElo.seedList(ordered, eloMap);

    const N = ordered.length;
    const seeds = {};
    const names = {};
    ordered.forEach((p, i) => { seeds[p.id] = i + 1; names[p.id] = p.name; });

    const t = {
      id: 't_' + Date.now().toString(36),
      createdAt: Date.now(),
      edition,
      format,
      arm,
      order,
      participantIds: ordered.map((p) => p.id),
      seeds,
      names,
      winners: [],    // array de rondas (cada ronda = array de matches)
      losers: [],     // solo en doble eliminación
      thirdPlace: null, // solo en eliminación directa con N >= 4
      gf: null,       // solo en doble eliminación
      gfReset: null,  // solo en doble eliminación (si gana el de repesca)
      done: false,
      champion: null,
      runnerUp: null,
      third: null,
      recordedInHof: false,
      albaChallenge: null
    };

    const byId = {};
    const reg = (m) => { byId[m.id] = m; return m; };

    if (format === 'single') {
      const P = nextPow2(Math.max(2, N));
      const W = Math.round(Math.log2(P));
      const ord = seedOrder(P);

      for (let r = 0; r < W; r++) {
        const count = P >> (r + 1);
        const lbl = roundLabelSingle(r, W);
        const bestOf = r === W - 1 ? 5 : r === W - 2 ? 3 : 1;
        const round = [];
        for (let m = 0; m < count; m++) {
          const match = reg(makeMatch(`W_${r}_${m}`, 'W', r, m, lbl, bestOf));
          if (r === 0) {
            const s0 = ord[2 * m], s1 = ord[2 * m + 1];
            match.slots[0] = s0 < N ? ordered[s0].id : 'BYE';
            match.slots[1] = s1 < N ? ordered[s1].id : 'BYE';
          }
          round.push(match);
        }
        t.winners.push(round);
      }

      // Enlazar ganadores entre rondas
      for (let r = 0; r < W - 1; r++) {
        for (let m = 0; m < t.winners[r].length; m++) {
          t.winners[r][m].winTo = { id: `W_${r + 1}_${m >> 1}`, slot: m % 2 };
        }
      }

      // Combate por el 3.º puesto si N >= 4
      if (N >= 4 && W >= 2) {
        const m3 = reg(makeMatch('THIRD_0', '3RD', 0, 0, '3.º puesto (Bronce)', 3));
        t.thirdPlace = m3;
        t.winners[W - 2][0].loseTo = { id: 'THIRD_0', slot: 0 };
        t.winners[W - 2][1].loseTo = { id: 'THIRD_0', slot: 1 };
      }
    } else {
      // DOBLE ELIMINACIÓN OFICIAL (WAF) para cualquier N >= 3
      const P = nextPow2(Math.max(4, N));
      const W = Math.round(Math.log2(P)); // >= 2
      const L = 2 * (W - 1);              // >= 2
      const ord = seedOrder(P);

      // 1. Cuadro de Ganadores (Invictos)
      for (let r = 0; r < W; r++) {
        const count = P >> (r + 1);
        const lbl = r === W - 1 ? 'Final de Ganadores' : r === W - 2 ? 'Semis Ganadores' : `Ganadores R${r + 1}`;
        const bestOf = r === W - 1 ? 3 : 1;
        const round = [];
        for (let m = 0; m < count; m++) {
          const match = reg(makeMatch(`W_${r}_${m}`, 'W', r, m, lbl, bestOf));
          if (r === 0) {
            const s0 = ord[2 * m], s1 = ord[2 * m + 1];
            match.slots[0] = s0 < N ? ordered[s0].id : 'BYE';
            match.slots[1] = s1 < N ? ordered[s1].id : 'BYE';
          }
          round.push(match);
        }
        t.winners.push(round);
      }

      // 2. Cuadro de Repesca (1 derrota)
      for (let lr = 0; lr < L; lr++) {
        const k = Math.floor(lr / 2);
        const count = P >> (k + 2);
        const lbl = lr === L - 1 ? 'Final de Repesca' : lr === L - 2 ? 'Semis Repesca' : `Repesca R${lr + 1}`;
        const bestOf = lr === L - 1 ? 3 : 1;
        const round = [];
        for (let m = 0; m < count; m++) {
          round.push(reg(makeMatch(`L_${lr}_${m}`, 'L', lr, m, lbl, bestOf)));
        }
        t.losers.push(round);
      }

      // 3. Gran Final + Desempate (Bracket Reset)
      t.gf = reg(makeMatch('GF_0', 'GF', 0, 0, 'Gran Final (Invicto vs Repesca)', 5));
      t.gfReset = reg(makeMatch('GFR_0', 'GFR', 0, 0, '🔥 Final de desempate (Bracket Reset)', 5));
      t.gfReset.active = false;

      // Enlazar Ganadores → siguiente ronda de Ganadores y Gran Final
      for (let r = 0; r < W - 1; r++) {
        for (let m = 0; m < t.winners[r].length; m++) {
          t.winners[r][m].winTo = { id: `W_${r + 1}_${m >> 1}`, slot: m % 2 };
        }
      }
      t.winners[W - 1][0].winTo = { id: 'GF_0', slot: 0 };

      // Enlazar Perdedores de Ganadores → Repesca
      // WR[0] perdedores → LR[0]
      for (let m = 0; m < t.winners[0].length; m++) {
        t.winners[0][m].loseTo = { id: `L_0_${m >> 1}`, slot: m % 2 };
      }
      // WR[k+1] perdedores → LR[2k+1] slot 1 (con inversión alterna para evitar revancha inmediata)
      for (let k = 0; k < W - 1; k++) {
        const wr = t.winners[k + 1];
        const lrIdx = 2 * k + 1;
        const M = wr.length;
        for (let m = 0; m < M; m++) {
          const targetM = (k % 2 === 0) ? (M - 1 - m) : m;
          wr[m].loseTo = { id: `L_${lrIdx}_${targetM}`, slot: 1 };
        }
      }

      // Enlazar Ganadores dentro de Repesca
      for (let lr = 0; lr < L - 1; lr++) {
        const round = t.losers[lr];
        if (lr % 2 === 0) {
          // Par → Impar: mismo índice, slot 0
          for (let m = 0; m < round.length; m++) {
            round[m].winTo = { id: `L_${lr + 1}_${m}`, slot: 0 };
          }
        } else {
          // Impar → Par: mitad de combates
          for (let m = 0; m < round.length; m++) {
            round[m].winTo = { id: `L_${lr + 1}_${m >> 1}`, slot: m % 2 };
          }
        }
      }
      t.losers[L - 1][0].winTo = { id: 'GF_0', slot: 1 };
    }

    propagate(t);
    return t;
  }

  function allMatches(t) {
    const out = [];
    if (!t) return out;
    (t.winners || []).forEach((r) => r.forEach((m) => out.push(m)));
    (t.losers || []).forEach((r) => r.forEach((m) => out.push(m)));
    if (t.thirdPlace) out.push(t.thirdPlace);
    if (t.gf) out.push(t.gf);
    if (t.gfReset && t.gfReset.active) out.push(t.gfReset);
    return out;
  }

  function findMatch(t, id) {
    if (!t) return null;
    if (t.thirdPlace && t.thirdPlace.id === id) return t.thirdPlace;
    if (t.gf && t.gf.id === id) return t.gf;
    if (t.gfReset && t.gfReset.id === id) return t.gfReset;
    for (const r of (t.winners || [])) for (const m of r) if (m.id === id) return m;
    for (const r of (t.losers || [])) for (const m of r) if (m.id === id) return m;
    return null;
  }

  function propagate(t) {
    if (!t) return;
    let changed = true;
    let guard = 0;
    while (changed && guard < 200) {
      changed = false;
      guard++;
      const list = allMatches(t);
      for (const m of list) {
        // Auto-resolver BYEs en cualquier combate pendiente
        if (!m.done) {
          const a = m.slots[0], b = m.slots[1];
          if (a === 'BYE' && b === 'BYE') {
            m.done = true; m.bye = true; m.winner = 'BYE'; m.loser = 'BYE'; changed = true;
          } else if (a === 'BYE' && b && b !== 'BYE') {
            m.done = true; m.bye = true; m.winner = b; m.loser = 'BYE'; changed = true;
          } else if (b === 'BYE' && a && a !== 'BYE') {
            m.done = true; m.bye = true; m.winner = a; m.loser = 'BYE'; changed = true;
          }
        }
        // Propagar ganador y perdedor
        if (m.done) {
          if (m.winTo && m.winner != null) {
            const dst = findMatch(t, m.winTo.id);
            if (dst && dst.slots[m.winTo.slot] !== m.winner) {
              dst.slots[m.winTo.slot] = m.winner;
              changed = true;
            }
          }
          if (m.loseTo && m.loser != null) {
            const dst = findMatch(t, m.loseTo.id);
            if (dst && dst.slots[m.loseTo.slot] !== m.loser) {
              dst.slots[m.loseTo.slot] = m.loser;
              changed = true;
            }
          }
        }
      }

      // Estado final del torneo
      if (t.format === 'single') {
        const fin = t.winners[t.winners.length - 1][0];
        if (t.thirdPlace && t.thirdPlace.done && t.thirdPlace.winner !== 'BYE') {
          t.third = t.thirdPlace.winner;
        }
        const thirdOk = !t.thirdPlace || t.thirdPlace.done;
        if (fin && fin.done && thirdOk) {
          t.champion = fin.winner;
          t.runnerUp = fin.loser !== 'BYE' ? fin.loser : null;
          if (!t.done) { t.done = true; changed = true; }
        }
      } else {
        // Doble eliminación
        const lFin = t.losers[t.losers.length - 1][0];
        if (lFin && lFin.done && lFin.loser && lFin.loser !== 'BYE') {
          t.third = lFin.loser;
        }
        if (t.gf && t.gf.done) {
          if (t.gf.winner === t.gf.slots[0]) {
            // Ganó el invicto de Ganadores → Campeón directo
            t.champion = t.gf.slots[0];
            t.runnerUp = t.gf.slots[1];
            if (!t.done) { t.done = true; changed = true; }
          } else {
            // Ganó el superviviente de Repesca → Bracket Reset!
            if (t.gfReset && !t.gfReset.active) {
              t.gfReset.active = true;
              t.gfReset.slots = [t.gf.slots[0], t.gf.slots[1]];
              changed = true;
            }
            if (t.gfReset && t.gfReset.done) {
              t.champion = t.gfReset.winner;
              t.runnerUp = t.gfReset.loser;
              if (!t.done) { t.done = true; changed = true; }
            }
          }
        }
      }
    }
  }

  function recordResult(t, matchId, winnerSlotIdx, scores, method, stats) {
    const m = findMatch(t, matchId);
    if (!m || m.done) return null;
    m.done = true;
    m.winner = m.slots[winnerSlotIdx];
    m.loser = m.slots[1 - winnerSlotIdx];
    m.scores = scores ? scores.slice() : [1, 0];
    m.method = method || 'Pin';
    m.stats = stats || null;
    propagate(t);
    return m;
  }

  function playableMatches(t) {
    return allMatches(t).filter((m) => !m.done && m.slots[0] && m.slots[1] && m.slots[0] !== 'BYE' && m.slots[1] !== 'BYE');
  }

  // Combates pendientes de la ronda más temprana disponible
  function currentWaveMatches(t) {
    const ready = playableMatches(t);
    if (!ready.length) return [];
    // Prioridad: W temprano / L temprano / 3RD / GF / GFR
    const rankOf = (m) => {
      if (m.bracket === 'W') return m.roundIdx * 2;
      if (m.bracket === 'L') return m.roundIdx + 1;
      if (m.bracket === '3RD') return 90;
      if (m.bracket === 'GF') return 95;
      return 100;
    };
    const minRank = Math.min(...ready.map(rankOf));
    return ready.filter((m) => rankOf(m) === minRank);
  }

  // Comprueba si un combate es fase final (para Cara a Cara y filtro "Solo fase final")
  function isFinalPhaseMatch(t, m) {
    if (!t || !m) return false;
    if (m.bracket === 'GF' || m.bracket === 'GFR' || m.bracket === '3RD') return true;
    if (m.bracket === 'W') return m.roundIdx >= Math.max(0, t.winners.length - 3);
    if (m.bracket === 'L') return m.roundIdx >= Math.max(0, t.losers.length - 2);
    return false;
  }

  return {
    nextPow2, seedOrder, createTournament, allMatches, findMatch, propagate,
    recordResult, playableMatches, currentWaveMatches, isFinalPhaseMatch
  };
});
