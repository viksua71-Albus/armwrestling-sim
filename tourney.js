/* Armwrestling Sim v1.5 — Motor de torneos: Eliminación directa, Doble eliminación oficial (WAF) y Modo Liga (todos contra todos + Playoffs Top 4). */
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


  function buildRoundRobin(ids) {
    const arr = ids.slice();
    if (arr.length % 2 === 1) arr.push('BYE');
    const n = arr.length;
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i], b = arr[n - 1 - i];
        if (a !== 'BYE' && b !== 'BYE') pairs.push([a, b]);
      }
      rounds.push(pairs);
      // Rotar todos excepto arr[0]
      const last = arr.pop();
      arr.splice(1, 0, last);
    }
    return rounds;
  }

  function buildLeagueRounds(orderedIds) {
    const N = orderedIds.length;
    let rawRounds = [];
    if (N <= 8) {
      rawRounds = buildRoundRobin(orderedIds);
    } else {
      // Dividir en grupos equilibrados de 5-6 para mantener la fase regular ágil
      const gCount = Math.ceil(N / 6);
      const groups = Array.from({ length: gCount }, () => []);
      orderedIds.forEach((id, idx) => groups[idx % gCount].push(id));
      const groupScheds = groups.map((g) => buildRoundRobin(g));
      const maxR = Math.max(...groupScheds.map((s) => s.length));
      for (let r = 0; r < maxR; r++) {
        const merged = [];
        groupScheds.forEach((gs) => { if (gs[r]) merged.push(...gs[r]); });
        rawRounds.push(merged);
      }
    }
    return rawRounds.map((pairs, rIdx) => pairs.map((pair, mIdx) => {
      const m = makeMatch(`LG_${rIdx}_${mIdx}`, 'LG', rIdx, mIdx, `Jornada ${rIdx + 1}`, 3);
      m.slots = [pair[0], pair[1]];
      return m;
    }));
  }

  // Clasificación en directo de la Liga: 3 pts victoria + 1 pt bonus (Flash Pin o barrida limpia sin ceder rondas)
  function computeLeagueStandings(t) {
    if (!t || t.format !== 'league') return [];
    const map = {};
    (t.participantIds || []).forEach((id) => {
      map[id] = { id, name: t.names[id] || id, seed: t.seeds[id] || 99, pj: 0, v: 0, d: 0, fp: 0, pts: 0, rw: 0, rl: 0, diff: 0 };
    });
    (t.leagueRounds || []).forEach((round) => {
      round.forEach((m) => {
        if (!m.done || m.bye) return;
        const a = map[m.slots[0]], b = map[m.slots[1]];
        if (!a || !b) return;
        const sc = m.scores || [1, 0];
        a.pj++; b.pj++;
        a.rw += sc[0]; a.rl += sc[1];
        b.rw += sc[1]; b.rl += sc[0];
        const wRow = m.winner === a.id ? a : b;
        const lRow = m.winner === a.id ? b : a;
        const wScore = m.winner === a.id ? sc[0] : sc[1];
        const lScore = m.winner === a.id ? sc[1] : sc[0];
        wRow.v++;
        lRow.d++;
        const fpCount = (m.stats && Number(m.stats.flashPinCount)) || (String(m.method || '').toLowerCase().includes('flash') ? 1 : 0);
        const cleanSweep = lScore === 0 && wScore >= 2;
        if (fpCount > 0) wRow.fp += fpCount;
        wRow.pts += 3 + ((fpCount > 0 || cleanSweep) ? 1 : 0);
      });
    });
    const rows = Object.values(map);
    rows.forEach((r) => { r.diff = r.rw - r.rl; });
    rows.sort((x, y) => (y.pts - x.pts) || (y.v - x.v) || (y.diff - x.diff) || (y.fp - x.fp) || (y.rw - x.rw) || (x.seed - y.seed));
    return rows;
  }

  function createTournament(profiles, opts) {
    opts = opts || {};
    if (opts.format === 'two_arm' && profiles.length >= 3) {
      const subFmt = profiles.length <= 6 && profiles.length >= 4 ? 'league' : (profiles.length >= 3 ? 'double' : 'single');
      const prefixArm = (sub, armCode) => {
        for (const m of allMatches(sub)) {
          m.id = armCode + '_' + m.id;
          m.arm = armCode;
          if (m.winTo && m.winTo.id) m.winTo.id = armCode + '_' + m.winTo.id;
          if (m.loseTo && m.loseTo.id) m.loseTo.id = armCode + '_' + m.loseTo.id;
        }
        return sub;
      };
      const subD = prefixArm(createTournament(profiles, { ...opts, format: subFmt, arm: 'D' }), 'D');
      const subI = prefixArm(createTournament(profiles, { ...opts, format: subFmt, arm: 'I' }), 'I');
      const names = {};
      const seeds = {};
      profiles.forEach((p, i) => { names[p.id] = p.name; seeds[p.id] = i + 1; });
      const t2 = {
        id: 't_' + Date.now().toString(36),
        createdAt: Date.now(),
        edition: String(opts.edition || 'Campeonato Absoluto').trim() || 'Campeonato Absoluto',
        arm: 'A',
        format: 'two_arm',
        subFormat: subFmt,
        bestOf: opts.bestOf || 3,
        finalBestOf: opts.finalBestOf || 5,
        playerIds: profiles.map((p) => p.id),
        participantIds: profiles.map((p) => p.id),
        seeds,
        names,
        subD,
        subI,
        nightWear: {},
        done: false,
        champion: null, runnerUp: null, third: null,
        champD: null, champI: null,
        absoluteStandings: []
      };
      t2.absoluteStandings = computeAbsoluteStandings(t2);
      return t2;
    }
    const format = (opts.format === 'league' && profiles.length >= 4) ? 'league' : (opts.format === 'double' && profiles.length >= 3) ? 'double' : 'single';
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
      runningFoul: !!opts.runningFoul,
      order,
      participantIds: ordered.map((p) => p.id),
      seeds,
      names,
      winners: [],    // array de rondas (cada ronda = array de matches)
      losers: [],     // solo en doble eliminación
      thirdPlace: null, // solo en eliminación directa con N >= 4
      gf: null,       // solo en doble eliminación
      gfReset: null,  // solo en doble eliminación (si gana el de repesca)
      leagueRounds: [], // solo en Modo Liga
      playoffs: null,   // solo en Modo Liga (Top 4: SF, 3.º y Final)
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
    } else if (format === 'league') {
      // MODO LIGA: todos contra todos por jornadas + Playoffs Top 4
      t.leagueRounds = buildLeagueRounds(ordered.map((p) => p.id));
      const sf0 = reg(makeMatch('PL_SF_0', 'PL_SF', 0, 0, 'Playoff Semifinal 1 (1.º vs 4.º)', 5));
      const sf1 = reg(makeMatch('PL_SF_1', 'PL_SF', 0, 1, 'Playoff Semifinal 2 (2.º vs 3.º)', 5));
      const p3 = reg(makeMatch('PL_3RD', 'PL_3RD', 1, 0, 'Playoff 3.º puesto (Bronce)', 3));
      const pFin = reg(makeMatch('PL_FIN', 'PL_FIN', 1, 1, '🔥 Gran Final de Liga', 5));
      sf0.winTo = { id: 'PL_FIN', slot: 0 };
      sf1.winTo = { id: 'PL_FIN', slot: 1 };
      sf0.loseTo = { id: 'PL_3RD', slot: 0 };
      sf1.loseTo = { id: 'PL_3RD', slot: 1 };
      t.playoffs = { active: false, sf: [sf0, sf1], thirdPlace: p3, final: pFin };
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
    if (t.format === 'two_arm') return [...allMatches(t.subD), ...allMatches(t.subI)];
    const out = [];
    if (!t) return out;
    (t.winners || []).forEach((r) => r.forEach((m) => out.push(m)));
    (t.losers || []).forEach((r) => r.forEach((m) => out.push(m)));
    if (t.thirdPlace) out.push(t.thirdPlace);
    if (t.gf) out.push(t.gf);
    if (t.gfReset && t.gfReset.active) out.push(t.gfReset);
    (t.leagueRounds || []).forEach((r) => r.forEach((m) => out.push(m)));
    if (t.playoffs && t.playoffs.active) {
      t.playoffs.sf.forEach((m) => out.push(m));
      if (t.playoffs.thirdPlace) out.push(t.playoffs.thirdPlace);
      if (t.playoffs.final) out.push(t.playoffs.final);
    }
    return out;
  }

  function findMatch(t, id) {
    if (!t) return null;
    if (t.format === 'two_arm') return findMatch(t.subD, id) || findMatch(t.subI, id);
    if (t.thirdPlace && t.thirdPlace.id === id) return t.thirdPlace;
    if (t.gf && t.gf.id === id) return t.gf;
    if (t.gfReset && t.gfReset.id === id) return t.gfReset;
    for (const r of (t.winners || [])) for (const m of r) if (m.id === id) return m;
    for (const r of (t.losers || [])) for (const m of r) if (m.id === id) return m;
    for (const r of (t.leagueRounds || [])) for (const m of r) if (m.id === id) return m;
    if (t.playoffs) {
      for (const m of (t.playoffs.sf || [])) if (m.id === id) return m;
      if (t.playoffs.thirdPlace && t.playoffs.thirdPlace.id === id) return t.playoffs.thirdPlace;
      if (t.playoffs.final && t.playoffs.final.id === id) return t.playoffs.final;
    }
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
      } else if (t.format === 'league') {
        const regAll = [];
        (t.leagueRounds || []).forEach((r) => r.forEach((m) => regAll.push(m)));
        const regDone = regAll.length > 0 && regAll.every((m) => m.done);
        if (regDone && t.playoffs && !t.playoffs.active) {
          const st = computeLeagueStandings(t);
          if (st.length >= 4) {
            t.playoffs.active = true;
            t.playoffs.sf[0].slots = [st[0].id, st[3].id]; // 1.º vs 4.º
            t.playoffs.sf[1].slots = [st[1].id, st[2].id]; // 2.º vs 3.º
            changed = true;
          }
        }
        if (t.playoffs && t.playoffs.active) {
          const p3 = t.playoffs.thirdPlace, pf = t.playoffs.final;
          if (p3 && p3.done) t.third = p3.winner;
          if (pf && pf.done && (!p3 || p3.done)) {
            t.champion = pf.winner;
            t.runnerUp = pf.loser;
            if (!t.done) { t.done = true; changed = true; }
          }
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
    if (t.format === 'two_arm') {
      const sub = findMatch(t.subD, matchId) ? t.subD : t.subI;
      const m = recordResult(sub, matchId, winnerSlotIdx, scores, method, stats);
      const armCode = sub === t.subI ? 'I' : 'D';
      for (const sm of allMatches(sub)) {
        if (!String(sm.id).startsWith(armCode + '_')) sm.id = armCode + '_' + sm.id;
        sm.arm = armCode;
        if (sm.winTo && sm.winTo.id && !String(sm.winTo.id).startsWith(armCode + '_')) sm.winTo.id = armCode + '_' + sm.winTo.id;
        if (sm.loseTo && sm.loseTo.id && !String(sm.loseTo.id).startsWith(armCode + '_')) sm.loseTo.id = armCode + '_' + sm.loseTo.id;
      }
      t.champD = t.subD.champion || null;
      t.champI = t.subI.champion || null;
      t.absoluteStandings = computeAbsoluteStandings(t);
      if (t.subD.done && t.subI.done) {
        t.done = true;
        t.champion = t.absoluteStandings[0] ? t.absoluteStandings[0].id : t.champD;
        t.runnerUp = t.absoluteStandings[1] ? t.absoluteStandings[1].id : t.champI;
        t.third = t.absoluteStandings[2] ? t.absoluteStandings[2].id : null;
      }
      return m;
    }
    const m = findMatch(t, matchId);
    if (!m || m.done) return null;
    m.done = true;
    m.winner = m.slots[winnerSlotIdx];
    m.loser = m.slots[1 - winnerSlotIdx];
    m.scores = scores ? scores.slice() : [1, 0];
    m.method = method || 'Pin';
    m.walkover = !!(stats && stats.walkover);
    m.retiredId = (stats && stats.retiredId) || null;
    m.stats = stats || null;
    propagate(t);
    return m;
  }

  function playableMatches(t) {
    if (t.format === 'two_arm') return [...playableMatches(t.subD), ...playableMatches(t.subI)];
    return allMatches(t).filter((m) => !m.done && m.slots[0] && m.slots[1] && m.slots[0] !== 'BYE' && m.slots[1] !== 'BYE');
  }

  // Combates pendientes de la ronda más temprana disponible
  function currentWaveMatches(t) {
    if (t.format === 'two_arm') return [...currentWaveMatches(t.subD), ...currentWaveMatches(t.subI)];
    const ready = playableMatches(t);
    if (!ready.length) return [];
    // Prioridad: W temprano / L temprano / 3RD / GF / GFR
    const rankOf = (m) => {
      if (m.bracket === 'LG') return m.roundIdx;
      if (m.bracket === 'PL_SF') return 80;
      if (m.bracket === 'PL_3RD') return 90;
      if (m.bracket === 'PL_FIN') return 95;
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
    if (m.bracket === 'GF' || m.bracket === 'GFR' || m.bracket === '3RD' || m.bracket === 'PL_SF' || m.bracket === 'PL_3RD' || m.bracket === 'PL_FIN') return true;
    if (m.bracket === 'W') return m.roundIdx >= Math.max(0, t.winners.length - 3);
    if (m.bracket === 'L') return m.roundIdx >= Math.max(0, t.losers.length - 2);
    return false;
  }

  
  /* ===== v2.0: Desgaste nocturno de torneo + chequeo médico pre-cruce ===== */
  function _nwKey(pid, arm) { return (arm || 'D') + ':' + pid; }
  function getNightWear(t, pid, arm) {
    if (!t || !pid) return null;
    if (!t.nightWear) t.nightWear = {};
    const k = _nwKey(pid, arm || t.arm || 'D');
    return t.nightWear[k] || { fatigue: 0, tendon: 0, gripWear: 0, matches: 0, retired: false, retiredReason: '' };
  }
  function updateNightWear(t, pid, med, arm) {
    if (!t || !pid || !med) return;
    if (!t.nightWear) t.nightWear = {};
    const k = _nwKey(pid, arm || t.arm || 'D');
    const prev = t.nightWear[k] || { fatigue: 0, tendon: 0, gripWear: 0, matches: 0, retired: false, retiredReason: '' };
    const recovery = 0.52;
    const newFat = Math.min(85, Math.round(prev.fatigue * recovery + (med.fatiguePct || 0) * 0.42));
    const newTen = Math.min(100, Math.round(prev.tendon * 0.65 + (med.tendonStrain || 0) * 0.48));
    const newGrip = Math.min(70, Math.round(prev.gripWear * recovery + ((med.fatiguePct || 0) * 0.25) + (med.tendonStrain || 0) * 0.12));
    const grave = !!(med.injury && med.injury.sev === 'grave');
    const modSevere = !!(med.injury && med.injury.sev === 'moderada' && (newTen >= 72 || newFat >= 68));
    const retired = prev.retired || grave || modSevere || newTen >= 88;
    const retiredReason = prev.retiredReason || (grave ? (med.injury.desc || 'Lesión grave')
      : modSevere ? (med.injury.desc || 'Lesión moderada + sobrecarga')
      : newTen >= 88 ? ('Sobrecarga crítica de tendón (' + newTen + '%)') : '');
    t.nightWear[k] = {
      fatigue: newFat, tendon: newTen, gripWear: newGrip,
      matches: prev.matches + 1, retired, retiredReason
    };
  }
  function checkPreMatchMedical(t, matchId) {
    const m = findMatch(t, matchId);
    if (!m || m.done || !m.slots[0] || !m.slots[1]) return null;
    const arm = m.arm || t.arm || 'D';
    const w0 = getNightWear(t, m.slots[0], arm);
    const w1 = getNightWear(t, m.slots[1], arm);
    const ret0 = !!(w0 && (w0.retired || w0.tendon >= 88));
    const ret1 = !!(w1 && (w1.retired || w1.tendon >= 88));
    if (!ret0 && !ret1) return { walkover: false };
    let winnerSlotIdx = 0;
    let retiredSlotIdx = 1;
    if (ret0 && !ret1) { winnerSlotIdx = 1; retiredSlotIdx = 0; }
    else if (ret0 && ret1) {
      const score0 = (w0.tendon || 0) + (w0.fatigue || 0);
      const score1 = (w1.tendon || 0) + (w1.fatigue || 0);
      winnerSlotIdx = score0 <= score1 ? 0 : 1;
      retiredSlotIdx = 1 - winnerSlotIdx;
    }
    const rWear = retiredSlotIdx === 0 ? w0 : w1;
    const reason = (rWear && rWear.retiredReason) || 'Baja médica pre-combate (desgaste nocturno)';
    return {
      walkover: true,
      winnerSlotIdx,
      retiredSlotIdx,
      retiredId: m.slots[retiredSlotIdx],
      winnerId: m.slots[winnerSlotIdx],
      reason
    };
  }
  function _rankPointsForSub(sub) {
    const pts = {};
    for (const id of Object.keys(sub.names || {})) pts[id] = 0;
    for (const m of allMatches(sub)) {
      if (m.done && m.winner && m.winner !== 'BYE') pts[m.winner] = (pts[m.winner] || 0) + 1;
    }
    if (sub.champion) pts[sub.champion] = (pts[sub.champion] || 0) + 6;
    if (sub.runnerUp) pts[sub.runnerUp] = (pts[sub.runnerUp] || 0) + 4;
    if (sub.third) pts[sub.third] = (pts[sub.third] || 0) + 2;
    return pts;
  }
  function computeAbsoluteStandings(t) {
    if (!t || t.format !== 'two_arm') return [];
    const ptsD = _rankPointsForSub(t.subD);
    const ptsI = _rankPointsForSub(t.subI);
    const rows = t.playerIds.map((id) => ({
      id,
      name: t.names[id] || id,
      ptsD: ptsD[id] || 0,
      ptsI: ptsI[id] || 0,
      total: (ptsD[id] || 0) + (ptsI[id] || 0),
      champD: t.subD.champion === id,
      champI: t.subI.champion === id
    }));
    rows.sort((a, b) => (b.total - a.total) || ((b.champD ? 1 : 0) + (b.champI ? 1 : 0)) - ((a.champD ? 1 : 0) + (a.champI ? 1 : 0)) || (b.ptsD - a.ptsD));
    return rows;
  }

  return {
    nextPow2, seedOrder, createTournament, allMatches, findMatch, propagate,
    recordResult, playableMatches, currentWaveMatches, isFinalPhaseMatch, computeLeagueStandings,
    computeAbsoluteStandings, getNightWear, updateNightWear, checkPreMatchMedical
  };
});
