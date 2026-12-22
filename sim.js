/* Armwrestling Sim v1.5 — Motor biomecánico, asimetría D/I/A, Referee's Grip, revisión médica en vivo, maniobras míticas y Strap Match. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ASim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMITS = {
    height: [140, 225],
    weight: [45, 200],
    age: [18, 65],
    bodyFat: [5, 45],
    grip: [1, 10],
    tendon: [1, 10],
    exp: [0, 5],
    skin: [0, 5]
  };

  const WAF_DIVISIONS = [
    { id: 'all', label: 'Todas / Open', min: 0, max: Infinity },
    { id: '70', label: '≤70 kg (WAF)', min: 0, max: 70 },
    { id: '80', label: '≤80 kg (WAF)', min: 70.0001, max: 80 },
    { id: '90', label: '≤90 kg (WAF)', min: 80.0001, max: 90 },
    { id: '100', label: '≤100 kg (WAF)', min: 90.0001, max: 100 },
    { id: '110', label: '≤110 kg (WAF)', min: 100.0001, max: 110 },
    { id: '110+', label: '+110 kg (WAF)', min: 110.0001, max: Infinity }
  ];

  const STYLES = {
    toproll: { id: 'toproll', label: 'Toproll', icon: '🌀', short: 'Palanca y pronación' },
    hook: { id: 'hook', label: 'Hook', icon: '🪝', short: 'Agarre interior y bíceps' },
    press: { id: 'press', label: 'Press', icon: '💥', short: 'Empuje de hombro y tríceps' }
  };
  const MANEUVERS = {
    kings_move: { id: 'kings_move', label: "King's Move", icon: '👑', short: 'Bloqueo defensivo extremo con ángulo abierto', color: '#f59e0b' },
    flop_wrist_press: { id: 'flop_wrist_press', label: 'Flop Wrist Press', icon: '🔨', short: 'Muñeca vencida + hombro encima aplastando al pad', color: '#ef4444' },
    posting_toproll: { id: 'posting_toproll', label: 'Posting Toproll', icon: '🦅', short: 'Arranque alto de nudillos rompiendo el agarre rival', color: '#38bdf8' }
  };


  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const round1 = (x) => Math.round(x * 10) / 10;

  function makeRng(seed) {
    let s = (seed == null ? (Date.now() ^ (Math.random() * 0x7fffffff)) : seed) >>> 0;
    if (s === 0) s = 0x6d2b79f5;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function weightDivisionId(w) {
    const kg = Number(w) || 0;
    if (kg <= 70) return '70';
    if (kg <= 80) return '80';
    if (kg <= 90) return '90';
    if (kg <= 100) return '100';
    if (kg <= 110) return '110';
    return '110+';
  }

  function weightClass(w) {
    const id = weightDivisionId(w);
    const found = WAF_DIVISIONS.find((d) => d.id === id);
    return found ? found.label : '+110 kg (WAF)';
  }

  function matchesDivision(weight, divId) {
    if (!divId || divId === 'all') return true;
    return weightDivisionId(weight) === divId;
  }

  function estimateAnthro(raw) {
    const sex = raw.sex === 'F' ? 'F' : 'M';
    const h = clamp(Number(raw.height) || 178, LIMITS.height[0], LIMITS.height[1]);
    const w = clamp(Number(raw.weight) || 82, LIMITS.weight[0], LIMITS.weight[1]);
    const age = clamp(Math.round(Number(raw.age) || 29), LIMITS.age[0], LIMITS.age[1]);
    const bf = clamp(Number(raw.bodyFat != null ? raw.bodyFat : (sex === 'F' ? 24 : 17)), LIMITS.bodyFat[0], LIMITS.bodyFat[1]);
    const grip = clamp(Math.round(Number(raw.grip != null ? raw.grip : 6)), LIMITS.grip[0], LIMITS.grip[1]);
    const tendon = clamp(Math.round(Number(raw.tendon != null ? raw.tendon : 6)), LIMITS.tendon[0], LIMITS.tendon[1]);

    const leanKg = w * (1 - bf / 100);
    const sexF = sex === 'F' ? 0.87 : 1.0;
    const ageTendonBonus = age >= 28 && age <= 45 ? 1.04 : age > 45 ? Math.max(0.92, 1.04 - (age - 45) * 0.005) : 0.97 + (age - 18) * 0.007;

    const forearmCm = round1(clamp((18.5 + Math.pow(leanKg, 0.48) * 1.62 + (grip - 5) * 0.35) * sexF, 22, 48));
    const bicepCm = round1(clamp((20.0 + Math.pow(leanKg, 0.51) * 1.98 + (tendon - 5) * 0.32 + (bf - 16) * 0.09) * sexF, 24, 56));
    const wristCm = round1(clamp((11.2 + (h - 150) * 0.045 + Math.pow(w, 0.34) * 1.25) * (sex === 'F' ? 0.91 : 1.0), 13.5, 25));
    const leverCm = round1(clamp(h * 0.162 + (sex === 'F' ? -0.6 : 0.4), 21.5, 38));
    const handCm = round1(clamp(h * 0.106 + (wristCm - 17) * 0.18 + (sex === 'F' ? -0.5 : 0.2), 15.0, 25.5));

    return { forearmCm, bicepCm, wristCm, leverCm, handCm, leanKg: round1(leanKg), ageTendonBonus: round1(ageTendonBonus) };
  }

  function normalize(raw) {
    const d = Object.assign({}, raw || {});
    d.name = String(d.name || 'Competidor').trim() || 'Competidor';
    d.sex = d.sex === 'F' ? 'F' : 'M';
    d.height = round1(clamp(Number(d.height) || 178, LIMITS.height[0], LIMITS.height[1]));
    d.weight = round1(clamp(Number(d.weight) || 82, LIMITS.weight[0], LIMITS.weight[1]));
    d.age = Math.round(clamp(Number(d.age) || 29, LIMITS.age[0], LIMITS.age[1]));
    d.bodyFat = round1(clamp(Number(d.bodyFat != null ? d.bodyFat : (d.sex === 'F' ? 24 : 17)), LIMITS.bodyFat[0], LIMITS.bodyFat[1]));
    d.grip = Math.round(clamp(Number(d.grip != null ? d.grip : (d.hand != null ? d.hand : 6)), LIMITS.grip[0], LIMITS.grip[1]));
    d.tendon = Math.round(clamp(Number(d.tendon != null ? d.tendon : (d.chin != null ? d.chin : 6)), LIMITS.tendon[0], LIMITS.tendon[1]));
    d.exp = Math.round(clamp(Number(d.exp != null ? d.exp : 3), LIMITS.exp[0], LIMITS.exp[1]));
    const rawDom = d.domArm || d.dom;
    d.domArm = rawDom === 'I' ? 'I' : rawDom === 'A' ? 'A' : 'D';
    d.dom = d.domArm;
    d.skin = Math.round(clamp(Number(d.skin != null ? d.skin : 2), LIMITS.skin[0], LIMITS.skin[1]));

    const anthro = estimateAnthro(d);
    d.anthro = anthro;
    d.forearmCm = anthro.forearmCm;
    d.bicepCm = anthro.bicepCm;
    d.wristCm = anthro.wristCm;
    d.leverCm = anthro.leverCm;
    d.handCm = anthro.handCm;
    d.weightClass = weightClass(d.weight);
    d.divisionId = weightDivisionId(d.weight);

    const sexPower = d.sex === 'F' ? 0.78 : 1.0;
    const ageFactor = d.age <= 34 ? 1.0 : Math.max(0.84, 1 - (d.age - 34) * 0.0055);
    const baseMass = Math.pow(anthro.leanKg / 68, 0.72) * sexPower * ageFactor;
    const expMult = 0.90 + d.exp * 0.045;

    d.pronation = round1(clamp((42 + anthro.leverCm * 0.95 + anthro.handCm * 1.15 + d.grip * 3.1) * baseMass * expMult, 25, 130));
    d.cupping = round1(clamp((40 + anthro.forearmCm * 1.35 + anthro.wristCm * 1.45 + d.grip * 2.8) * baseMass * expMult, 25, 130));
    d.backPressure = round1(clamp((42 + anthro.bicepCm * 1.18 + d.tendon * 3.4) * baseMass * expMult, 25, 135));
    d.sidePressure = round1(clamp((38 + anthro.bicepCm * 0.95 + d.tendon * 3.0 + (d.weight / 100) * 14) * baseMass * expMult, 25, 135));

    d.styleAffinity = {
      toproll: round1(d.pronation * 0.55 + d.backPressure * 0.35 + (anthro.leverCm - 27) * 2.5),
      hook: round1(d.cupping * 0.52 + d.backPressure * 0.33 + d.sidePressure * 0.25),
      press: round1(d.sidePressure * 0.55 + (d.weight * 0.35) + d.tendon * 2.8 - (anthro.leverCm - 28) * 1.6)
    };
    const bestStyle = Object.keys(d.styleAffinity).sort((a, b) => d.styleAffinity[b] - d.styleAffinity[a])[0];
    d.preferredStyle = bestStyle;
    d.overallPower = round1((d.pronation + d.cupping + d.backPressure + d.sidePressure) / 4);
    return d;
  }

  function domLabel(domArm) {
    if (domArm === 'I') return 'Zurdo';
    if (domArm === 'A') return 'Ambidiestro';
    return 'Diestro';
  }

  function armFactor(f, arm) {
    const dom = f.domArm || f.dom || 'D';
    if (dom === 'A' || dom === arm) return 1.0;
    // Reducción biomecánica realista (~0.89–0.93) en brazo no dominante, determinista por perfil
    const nameHash = String(f.name || '').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) & 0xffff, 7);
    const jitter = ((nameHash % 15) - 7) * 0.0012; // +-0.008
    return round1((0.895 + (Number(f.exp) || 0) * 0.0065 + jitter) * 100) / 100;
  }

  function winOdds(rawA, rawB, arm) {
    const a = normalize(rawA), b = normalize(rawB);
    const armKey = arm === 'I' ? 'I' : 'D';
    const afA = armFactor(a, armKey), afB = armFactor(b, armKey);
    const pa = a.overallPower * afA * (afA < 1 ? 0.985 : 1.0);
    const pb = b.overallPower * afB * (afB < 1 ? 0.985 : 1.0);
    const diff = (pa - pb) / 13.5;
    const pA = clamp(1 / (1 + Math.exp(-diff)), 0.08, 0.92);
    return {
      probA: Math.round(pA * 100),
      probB: Math.round((1 - pA) * 100),
      oddsA: round1(Math.max(1.08, 1 / pA)),
      oddsB: round1(Math.max(1.08, 1 / (1 - pA)))
    };
  }

  function chooseStyle(f, opp, stamina, rng) {
    const scores = {
      toproll: f.styleAffinity.toproll + (f.leverCm > opp.leverCm ? 6 : -2) + (rng() - 0.5) * 14,
      hook: f.styleAffinity.hook + (f.bicepCm > opp.bicepCm ? 5 : -2) + (stamina < 0.65 ? -4 : 3) + (rng() - 0.5) * 14,
      press: f.styleAffinity.press + (stamina < 0.55 ? 8 : 0) + (rng() - 0.5) * 16
    };
    return Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0];
  }

  function styleBonus(sA, sB) {
    if (sA === sB) return 0;
    if ((sA === 'toproll' && sB === 'hook') || (sA === 'hook' && sB === 'press') || (sA === 'press' && sB === 'toproll')) return 0.075;
    return -0.075;
  }

  function simulateMatch(rawA, rawB, opts) {
    opts = opts || {};
    const arm = opts.arm === 'I' ? 'I' : 'D';
    const bestOf = opts.bestOf === 1 ? 1 : opts.bestOf === 5 ? 5 : opts.bestOf === 7 ? 7 : 3;
    const isSupermatch = bestOf >= 5;
    const pinsToWin = Math.ceil(bestOf / 2);
    const rng = makeRng(opts.seed);

    const fighters = [normalize(rawA), normalize(rawB)];
    const initState = [opts.stateA || {}, opts.stateB || {}];

    // Daño actual y fatiga inicial penalizan ligeramente la resistencia
    const dmgPen = [
      clamp((Number(initState[0].damage) || 0) * 0.0028, 0, 0.22),
      clamp((Number(initState[1].damage) || 0) * 0.0028, 0, 0.22)
    ];

    const stamina = [
      clamp(1.0 - (Number(initState[0].fatigue) || 0) * 0.004 - dmgPen[0], 0.50, 1.0),
      clamp(1.0 - (Number(initState[1].fatigue) || 0) * 0.004 - dmgPen[1], 0.50, 1.0)
    ];
    // En Supermatch (Bo5/Bo7), la fatiga acumulada de agarre/antebrazo se arrastra entre rondas
    const gripFatigue = [0, 0];

    const med = [
      { bicepTendon: 0, elbowStrain: 0, wristPronator: 0, humerusRisk: 0, fouls: 0, foulRoundsLost: 0, peakForceKg: 0 },
      { bicepTendon: 0, elbowStrain: 0, wristPronator: 0, humerusRisk: 0, fouls: 0, foulRoundsLost: 0, peakForceKg: 0 }
    ];

    const scores = [0, 0];
    const rounds = [];
    const events = [];
    let strapCount = 0;
    let totalFouls = 0;
    let falseStartCount = 0;
    let refGripCount = 0;
    let flashPinCount = 0;
    const maneuversUsed = [];
    let fastestFlashPin = null;
    let matchStopReason = null;
    let winner = null;
    let method = 'Pin';
    let roundNum = 0;

    while (scores[0] < pinsToWin && scores[1] < pinsToWin && roundNum < bestOf + 4) {
      roundNum++;
      const styles = [
        chooseStyle(fighters[0], fighters[1], stamina[0], rng),
        chooseStyle(fighters[1], fighters[0], stamina[1], rng)
      ];

      let strapped = false;
      const roundFouls = [0, 0];
      let angle = 0;
      let roundWinner = null;
      let roundMethod = 'Pin';
      let isFlashPin = false;
      const steps = [];
      let peakTension = 0;
      let stepIdx = 0;
      let slipTriggered = false;

      events.push({
        type: 'round_start',
        round: roundNum,
        styles: styles.slice(),
        text: `Ronda ${roundNum}: ¡Codos en la almohadilla! ${fighters[0].name} (${STYLES[styles[0]].icon} ${STYLES[styles[0]].label}) vs ${fighters[1].name} (${STYLES[styles[1]].icon} ${STYLES[styles[1]].label}). Ready… Go!`
      });

      const gripMult = [1 - gripFatigue[0] * 0.22, 1 - gripFatigue[1] * 0.22];
      const powerBase = [
        fighters[0].overallPower * armFactor(fighters[0], arm) * (1 + styleBonus(styles[0], styles[1])) * gripMult[0],
        fighters[1].overallPower * armFactor(fighters[1], arm) * (1 + styleBonus(styles[1], styles[0])) * gripMult[1]
      ];

      const boScale = bestOf === 7 ? 0.42 : bestOf === 5 ? 0.52 : bestOf === 3 ? 0.68 : 0.95;


      // Protocolo del árbitro: posible disputa de agarre (Referee's Grip) y Salida en falso (False Start)
      let refGrip = false;
      const gripBattleProb = opts.forceRefGrip && roundNum === 1 ? 1.0 : 0.16;
      if (rng() < gripBattleProb) {
        refGrip = true;
        refGripCount++;
        stepIdx++;
        steps.push({
          tick: stepIdx, angle: 0, strapped, tension: 36,
          forceKgA: round1(powerBase[0] * 0.36), forceKgB: round1(powerBase[1] * 0.36),
          stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
          event: 'ref_grip_imposed', refPhase: 'ref_grip', refGrip: true,
          note: "⚖️ ¡REFEREE'S GRIP! Disputa en el agarre: el árbitro impone el agarre oficial WAF. ¡Prohibido moverse hasta el ¡GO!!"
        });
        events.push({ type: 'ref_grip', round: roundNum, text: `Ronda ${roundNum}: ⚖️ Agarre del árbitro oficial (Referee's Grip).` });
      }

      let fsChecks = 0;
      while (fsChecks < 2 && roundWinner === null) {
        fsChecks++;
        const fsOrder = rng() < 0.5 ? [0, 1] : [1, 0];
        let triggered = false;
        for (const ci of fsOrder) {
          const fc = fighters[ci];
          const fsProb = opts.forceFalseStart === ci && fsChecks === 1 && roundNum === 1
            ? 1.0
            : clamp(0.065 + (fc.grip >= 8 ? 0.025 : 0) + (styles[ci] !== 'hook' ? 0.015 : 0) - fc.exp * 0.012, 0.018, 0.14);
          if (rng() < fsProb) {
            triggered = true;
            stepIdx++;
            roundFouls[ci]++;
            med[ci].fouls++;
            totalFouls++;
            falseStartCount++;
            if (roundFouls[ci] >= 2) {
              roundWinner = 1 - ci;
              roundMethod = 'Faltas (salida en falso · 2.ª falta)';
              med[ci].foulRoundsLost++;
              steps.push({
                tick: stepIdx, angle: 0, strapped, tension: 30,
                forceKgA: round1(powerBase[0] * 0.35), forceKgB: round1(powerBase[1] * 0.35),
                stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
                event: 'foul_loss', foulBy: ci, refPhase: 'false_start',
                note: `🚫 ¡2.ª FALTA (SALIDA EN FALSO) de ${fc.name}! Pierde la ronda por reglamento WAF.`
              });
              events.push({ type: 'foul_loss', round: roundNum, by: ci, winner: roundWinner, text: `Ronda ${roundNum}: 🚫 2.ª falta por salida en falso de ${fc.name}. Ronda perdida.` });
            } else {
              if (!refGrip) { refGrip = true; refGripCount++; }
              steps.push({
                tick: stepIdx, angle: 0, strapped, tension: 32,
                forceKgA: round1(powerBase[0] * 0.38), forceKgB: round1(powerBase[1] * 0.38),
                stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
                event: 'false_start', foulBy: ci, refPhase: 'false_start', refGrip: true,
                note: `⚠ ¡SALIDA EN FALSO de ${fc.name}! (+1 falta oficial). El árbitro impone ⚖️ Referee's Grip.`
              });
              events.push({ type: 'false_start', round: roundNum, by: ci, text: `Ronda ${roundNum}: ⚠ Salida en falso de ${fc.name} (+1 falta). Reinicio de Grip.` });
            }
            break;
          }
        }
        if (!triggered) break;
      }

      const roundManeuvers = { kings_move: [false, false], flop_wrist_press: [false, false], posting_toproll: [false, false] };
      for (let tick = 0; tick < 18 && roundWinner === null; tick++) {
        stepIdx++;
        const eff0 = powerBase[0] * (0.48 + 0.52 * stamina[0]) * (0.86 + rng() * 0.28) * (strapped ? 1.09 : 1.0);
        const eff1 = powerBase[1] * (0.48 + 0.52 * stamina[1]) * (0.86 + rng() * 0.28) * (strapped ? 1.09 : 1.0);

        const totalEff = eff0 + eff1;
        const tension = clamp((Math.min(eff0, eff1) / Math.max(1, Math.max(eff0, eff1))) * 100, 25, 100);
        if (tension > peakTension) peakTension = tension;

        const forceKg0 = round1(eff0 * 0.68);
        const forceKg1 = round1(eff1 * 0.68);
        if (forceKg0 > med[0].peakForceKg) med[0].peakForceKg = forceKg0;
        if (forceKg1 > med[1].peakForceKg) med[1].peakForceKg = forceKg1;

        const diffRatio = (eff1 - eff0) / Math.max(20, totalEff);
        const burst = tick === 0 && Math.abs(diffRatio) > 0.14 ? 1.55 : 1.0;
        const delta = diffRatio * 96 * burst + (rng() - 0.5) * 16;
        angle = clamp(angle + delta, -90, 90);
        let activeManeuver = null;
        let maneuverNote = null;
        let kmShoulderFoul = false;

        // 1) Posting Toproll: arranque explosivo (ticks 0-2) con muñeca y palanca alta
        if (tick <= 2 && Math.abs(angle) < 82) {
          for (const ci of (rng() < 0.5 ? [0, 1] : [1, 0])) {
            const fc = fighters[ci];
            const opp = fighters[1 - ci];
            const qual = styles[ci] === 'toproll' && (fc.leverCm >= opp.leverCm - 0.5 || fc.pronation >= 66);
            if (qual && !roundManeuvers.posting_toproll[ci] && rng() < 0.36) {
              roundManeuvers.posting_toproll[ci] = true;
              const push = (ci === 0 ? -1 : 1) * (16 + rng() * 14);
              angle = clamp(angle + push, -90, 90);
              med[ci].wristPronator = clamp(med[ci].wristPronator + 3.2 * boScale, 0, 100);
              activeManeuver = { id: 'posting_toproll', by: ci, label: MANEUVERS.posting_toproll.label, icon: MANEUVERS.posting_toproll.icon };
              maneuversUsed.push({ round: roundNum, id: 'posting_toproll', label: MANEUVERS.posting_toproll.label, icon: MANEUVERS.posting_toproll.icon, by: ci, byName: fc.name });
              maneuverNote = `🦅 ¡POSTING TOPROLL de ${fc.name}! Sube los nudillos en el arranque y rompe el agarre de ${opp.name}.`;
              events.push({ type: 'maneuver', maneuver: 'posting_toproll', round: roundNum, by: ci, text: `Ronda ${roundNum}: ${maneuverNote}` });
              break;
            }
          }
        }

        // 2) King's Move: defensa extrema cuando un luchador está cerca del pin (|angle| >= 52°)
        if (!activeManeuver && Math.abs(angle) >= 52 && Math.abs(angle) < 90) {
          const def = angle > 52 ? 0 : 1;
          const atk = 1 - def;
          const fDef = fighters[def];
          const fAtk = fighters[atk];
          const qual = (fDef.leverCm >= fAtk.leverCm - 1.0 || fDef.backPressure >= 60);
          if (qual && !roundManeuvers.kings_move[def] && rng() < 0.45) {
            roundManeuvers.kings_move[def] = true;
            const pullBack = (def === 0 ? -1 : 1) * (14 + rng() * 10);
            angle = clamp(angle + pullBack, -82, 82);
            stamina[atk] = clamp(stamina[atk] - 0.085, 0.10, 1.0);
            const kmRes = (1.12 - fDef.tendon * 0.035) * boScale;
            med[def].bicepTendon = clamp(med[def].bicepTendon + 8.5 * kmRes, 0, 100);
            med[def].elbowStrain = clamp(med[def].elbowStrain + 4.5 * kmRes, 0, 100);
            activeManeuver = { id: 'kings_move', by: def, label: MANEUVERS.kings_move.label, icon: MANEUVERS.kings_move.icon };
            maneuversUsed.push({ round: roundNum, id: 'kings_move', label: MANEUVERS.kings_move.label, icon: MANEUVERS.kings_move.icon, by: def, byName: fDef.name });
            maneuverNote = `👑 ¡KING'S MOVE de ${fDef.name}! Bloquea el brazo abierto al borde del pad y vacía el tanque de ${fAtk.name} (tensión extrema en bíceps).`;
            events.push({ type: 'maneuver', maneuver: 'kings_move', round: roundNum, by: def, text: `Ronda ${roundNum}: ${maneuverNote}` });
            if (rng() < 0.22) kmShoulderFoul = true;
          }
        }

        // 3) Flop Wrist Press: potencia de tríceps/peso aplastando con el hombro encima tras ceder muñeca
        if (!activeManeuver && tick >= 1 && Math.abs(angle) < 76) {
          for (const ci of (rng() < 0.5 ? [0, 1] : [1, 0])) {
            const fc = fighters[ci];
            const opp = fighters[1 - ci];
            const qual = (styles[ci] === 'press' || (fc.sidePressure >= 66 && fc.weight >= 78));
            if (qual && !roundManeuvers.flop_wrist_press[ci] && rng() < 0.26) {
              roundManeuvers.flop_wrist_press[ci] = true;
              const crush = (ci === 0 ? -1 : 1) * (24 + rng() * 14);
              angle = clamp(angle + crush, -90, 90);
              const fpRes = (1.12 - fc.tendon * 0.035) * boScale;
              med[ci].humerusRisk = clamp(med[ci].humerusRisk + 6.8 * fpRes, 0, 100);
              med[ci].elbowStrain = clamp(med[ci].elbowStrain + 6.2 * fpRes, 0, 100);
              activeManeuver = { id: 'flop_wrist_press', by: ci, label: MANEUVERS.flop_wrist_press.label, icon: MANEUVERS.flop_wrist_press.icon };
              maneuversUsed.push({ round: roundNum, id: 'flop_wrist_press', label: MANEUVERS.flop_wrist_press.label, icon: MANEUVERS.flop_wrist_press.icon, by: ci, byName: fc.name });
              maneuverNote = `🔨 ¡FLOP WRIST PRESS de ${fc.name}! Cede la muñeca pero mete todo el hombro encima para aplastar hacia el pad.`;
              events.push({ type: 'maneuver', maneuver: 'flop_wrist_press', round: roundNum, by: ci, text: `Ronda ${roundNum}: ${maneuverNote}` });
              break;
            }
          }
        }

        const drainBase = (0.032 + (tension / 100) * 0.038) * (isSupermatch ? 1.08 : 1.0);
        stamina[0] = clamp(stamina[0] - drainBase * (angle > 20 ? 1.25 : 0.92), 0.12, 1.0);
        stamina[1] = clamp(stamina[1] - drainBase * (angle < -20 ? 1.25 : 0.92), 0.12, 1.0);
        gripFatigue[0] = clamp(gripFatigue[0] + (isSupermatch ? 0.018 : 0.008), 0, 0.75);
        gripFatigue[1] = clamp(gripFatigue[1] + (isSupermatch ? 0.018 : 0.008), 0, 0.75);

        for (let i = 0; i < 2; i++) {
          const losing = (i === 0 && angle > 28) || (i === 1 && angle < -28);
          const s = styles[i];
          const tendRes = (1.12 - fighters[i].tendon * 0.035) * boScale;
          med[i].bicepTendon = clamp(med[i].bicepTendon + (s === 'hook' ? 3.2 : 2.0) * (tension / 85) * tendRes * (losing ? 1.35 : 0.9), 0, 100);
          med[i].elbowStrain = clamp(med[i].elbowStrain + (s === 'press' ? 3.5 : 2.1) * (tension / 85) * tendRes * (losing ? 1.3 : 0.95), 0, 100);
          med[i].wristPronator = clamp(med[i].wristPronator + (s === 'toproll' ? 3.2 : 2.0) * (tension / 85) * (strapped ? 1.22 : 1.0) * tendRes, 0, 100);
          const armBreak = (losing && Math.abs(angle) > 55) || (s === 'press' && tension > 82);
          med[i].humerusRisk = clamp(med[i].humerusRisk + (armBreak ? 4.4 : 0.9) * tendRes, 0, 100);
        }

        // Posible Slip → Correa oficial
        if (!strapped && !slipTriggered && tick >= 2 && tick <= 8 && tension > 68 && Math.abs(angle) < 48) {
          const slipProb = (activeManeuver && activeManeuver.id === 'posting_toproll') ? 0.34 : (styles[0] === 'toproll' || styles[1] === 'toproll') ? 0.22 : 0.11;
          if (rng() < slipProb) {
            strapped = true;
            slipTriggered = true;
            strapCount++;
            angle = 0;
            steps.push({
              tick: stepIdx, angle: 0, strapped: true, tension: round1(tension),
              forceKgA: forceKg0, forceKgB: forceKg1,
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'strap',
              note: '🪢 ¡SLIP! Se sueltan las manos bajo máxima tensión. El árbitro ata la correa oficial (Strap Match).'
            });
            events.push({ type: 'strap', round: roundNum, text: `Ronda ${roundNum}: 🪢 ¡Slip! Se coloca la correa oficial.` });
            continue;
          }
        }

        // Posible Falta de codo
        const foulCandidate = kmShoulderFoul && activeManeuver ? activeManeuver.by : (angle > 36 ? 0 : angle < -36 ? 1 : (rng() < 0.5 ? 0 : 1));
        const fCand = fighters[foulCandidate];
        const foulBase = (styles[foulCandidate] === 'press' ? 0.065 : 0.035) + (Math.abs(angle) > 45 ? 0.045 : 0) - fCand.exp * 0.006;
        if ((kmShoulderFoul || (tick >= 1 && Math.abs(angle) < 88 && rng() < Math.max(0.012, foulBase)))) {
          roundFouls[foulCandidate]++;
          med[foulCandidate].fouls++;
          totalFouls++;
          if (roundFouls[foulCandidate] >= 2) {
            roundWinner = 1 - foulCandidate;
            roundMethod = 'Faltas de codo (2.ª falta)';
            med[foulCandidate].foulRoundsLost++;
            steps.push({
              tick: stepIdx, angle: round1(angle), strapped, tension: round1(tension),
              forceKgA: forceKg0, forceKgB: forceKg1,
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'foul_loss', foulBy: foulCandidate,
              note: `🚫 ¡2.ª falta de codo de ${fCand.name}! El árbitro otorga la ronda a ${fighters[roundWinner].name}.`
            });
            events.push({ type: 'foul_loss', round: roundNum, by: foulCandidate, winner: roundWinner, text: `Ronda ${roundNum}: 🚫 2.ª falta de codo de ${fCand.name}. Ronda perdida.` });
            break;
          } else {
            angle = 0;
            steps.push({
              tick: stepIdx, angle: 0, strapped, tension: round1(tension),
              forceKgA: forceKg0, forceKgB: forceKg1,
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'foul_warn', foulBy: foulCandidate,
              note: `⚖️ 1.ª falta de codo de ${fCand.name} (codo levantado). Aviso oficial y reinicio al centro.`
            });
            events.push({ type: 'foul_warn', round: roundNum, by: foulCandidate, text: `Ronda ${roundNum}: ⚖️ Falta de codo de ${fCand.name}. Aviso y reinicio.` });
            continue;
          }
        }

        // Parada médica por riesgo extremo de húmero
        const critIdx = med[0].humerusRisk >= 96 ? 0 : med[1].humerusRisk >= 96 ? 1 : -1;
        if (critIdx >= 0 && Math.abs(angle) > 55) {
          roundWinner = 1 - critIdx;
          roundMethod = 'Parada médica (TKO)';
          matchStopReason = 'Parada médica';
          steps.push({
            tick: stepIdx, angle: critIdx === 0 ? 90 : -90, strapped, tension: 100,
            forceKgA: forceKg0, forceKgB: forceKg1,
            stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
            event: 'medical_stop', by: critIdx,
            note: `🛑 ¡PARADA MÉDICA (TKO)! Posición peligrosa de húmero para ${fighters[critIdx].name}.`
          });
          events.push({ type: 'medical_stop', round: roundNum, by: critIdx, winner: roundWinner, text: `Ronda ${roundNum}: 🛑 Parada médica por riesgo de húmero de ${fighters[critIdx].name}.` });
          break;
        }

        // Comprobar Pin
        if (angle <= -90 || angle >= 90) {
          roundWinner = angle <= -90 ? 0 : 1;
          isFlashPin = steps.length <= 2 && !strapped;
          if (isFlashPin) {
            flashPinCount++;
            roundMethod = 'Flash Pin';
          } else {
            roundMethod = strapped ? 'Pin con correa' : 'Pin limpio';
          }
          steps.push({
            tick: stepIdx, angle: roundWinner === 0 ? -90 : 90, strapped, tension: round1(tension),
            forceKgA: forceKg0, forceKgB: forceKg1,
            stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
            event: 'pin', winner: roundWinner, flashPin: isFlashPin, maneuver: activeManeuver,
            note: isFlashPin
              ? `⚡ ¡FLASH PIN! ${fighters[roundWinner].name} fulmina el brazo de ${fighters[1 - roundWinner].name} en el arranque.`
              : `💥 ¡PIN! ${fighters[roundWinner].name} lleva el brazo de ${fighters[1 - roundWinner].name} a la almohadilla (${roundMethod}).`
          });
          events.push({ type: 'pin', round: roundNum, winner: roundWinner, strapped, flashPin: isFlashPin, method: roundMethod, text: `Ronda ${roundNum}: ${isFlashPin ? '⚡ ¡FLASH PIN' : '💥 ¡PIN'} de ${fighters[roundWinner].name}! (${roundMethod})` });
          break;
        }

        let note = 'Guerra en el centro de la mesa.';
        if (Math.abs(angle) < 15) note = 'Bloqueo total en el centro: máxima tensión en muñecas y pronadores.';
        else if (angle < -55) note = `${fighters[0].name} roza la almohadilla de pin con su ${STYLES[styles[0]].label}.`;
        else if (angle > 55) note = `${fighters[1].name} empuja al límite buscando el pin con ${STYLES[styles[1]].label}.`;
        else if (angle < -15) note = `${fighters[0].name} gana ángulo y domina la pronación (${Math.round(Math.abs(angle))}°).`;
        else note = `${fighters[1].name} impone presión lateral y abre el brazo rival (${Math.round(Math.abs(angle))}°).`;

        steps.push({
          tick: stepIdx, angle: round1(angle), strapped, tension: round1(tension),
          forceKgA: forceKg0, forceKgB: forceKg1,
          stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
          event: activeManeuver ? 'maneuver' : 'pull',
          maneuver: activeManeuver,
          note: maneuverNote || note
        });
      }

      if (roundWinner === null) {
        roundWinner = angle <= 0 ? 0 : 1;
        roundMethod = strapped ? 'Pin tras guerra con correa' : 'Pin por agotamiento';
        const lastS = steps[steps.length - 1] || { forceKgA: 55, forceKgB: 55 };
        steps.push({
          tick: stepIdx + 1, angle: roundWinner === 0 ? -90 : 90, strapped, tension: round1(peakTension),
          forceKgA: lastS.forceKgA, forceKgB: lastS.forceKgB,
          stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
          event: 'pin', winner: roundWinner,
          note: `💥 ¡PIN POR AGOTAMIENTO! ${fighters[roundWinner].name} remata una batalla épica.`
        });
        events.push({ type: 'pin', round: roundNum, winner: roundWinner, strapped, method: roundMethod, text: `Ronda ${roundNum}: 💥 ¡PIN por agotamiento de ${fighters[roundWinner].name}!` });
      }

      const durSec = isFlashPin ? round1(0.6 + steps.length * 0.45 + rng() * 0.35) : round1(steps.length * 1.15);
      if (isFlashPin && (!fastestFlashPin || durSec < fastestFlashPin.sec)) {
        fastestFlashPin = { sec: durSec, by: roundWinner, byName: fighters[roundWinner].name, vsName: fighters[1 - roundWinner].name };
      }

      scores[roundWinner]++;
      // Revisión médica en vivo (sin spoilers) si algún brazo entra en zona crítica (>=74) o hay TKO médico
      let medCheck = null;
      const isTkoRound = roundMethod === 'Parada médica (TKO)';
      const max0 = Math.max(med[0].bicepTendon, med[0].elbowStrain, med[0].humerusRisk);
      const max1 = Math.max(med[1].bicepTendon, med[1].elbowStrain, med[1].humerusRisk);
      const hasNextRound = scores[0] < pinsToWin && scores[1] < pinsToWin;
      const forceMc = opts.forceMedCheck && roundNum === 1;
      if (isTkoRound || ((hasNextRound || forceMc) && (max0 >= 74 || max1 >= 74 || forceMc))) {
        const ci = isTkoRound ? (1 - roundWinner) : (max0 >= max1 ? 0 : 1);
        const mC = med[ci];
        medCheck = {
          fighterIdx: ci,
          fighterName: fighters[ci].name,
          verdict: isTkoRound ? 'tko' : 'fit',
          checks: [
            { label: '1) Tendón del bíceps', value: Math.round(mC.bicepTendon), ok: !isTkoRound || mC.bicepTendon < 90 },
            { label: '2) Estabilidad de codo / pronador', value: Math.round(Math.max(mC.elbowStrain, mC.wristPronator)), ok: !isTkoRound || mC.elbowStrain < 90 },
            { label: '3) Integridad humeral', value: Math.round(mC.humerusRisk), ok: !isTkoRound }
          ]
        };
      }

      rounds.push({
        round: roundNum,
        styles,
        strapped,
        refGrip,
        medCheck,
        flashPin: isFlashPin,
        fouls: roundFouls.slice(),
        winner: roundWinner,
        method: roundMethod,
        peakTension: round1(peakTension),
        durationSec: durSec,
        steps,
        staminaAfter: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
        gripFatiguePct: [Math.round(gripFatigue[0] * 100), Math.round(gripFatigue[1] * 100)],
        strainSnap: [
          round1((med[0].bicepTendon + med[0].elbowStrain + med[0].wristPronator + med[0].humerusRisk) / 4),
          round1((med[1].bicepTendon + med[1].elbowStrain + med[1].wristPronator + med[1].humerusRisk) / 4)
        ]
      });

      // Recuperación parcial entre rondas (descanso oficial de 45 s en Supermatch)
      const recov = isSupermatch ? 0.13 : 0.16;
      stamina[0] = clamp(stamina[0] + recov, 0.22, 0.94);
      stamina[1] = clamp(stamina[1] + recov, 0.22, 0.94);

      if (matchStopReason === 'Parada médica') {
        winner = roundWinner;
        method = 'Parada médica (TKO)';
        break;
      }
      if (bestOf >= 3 && (med[0].foulRoundsLost >= 2 || med[1].foulRoundsLost >= 2)) {
        const dqIdx = med[0].foulRoundsLost >= 2 ? 0 : 1;
        winner = 1 - dqIdx;
        method = 'Descalificación (faltas de codo)';
        break;
      }
    }

    if (winner === null) {
      winner = scores[0] >= scores[1] ? 0 : 1;
      const lastR = rounds[rounds.length - 1];
      if (lastR && lastR.flashPin && scores[1 - winner] === 0) {
        method = 'Flash Pin';
      } else if (scores[winner] === pinsToWin && scores[1 - winner] === 0 && bestOf >= 3) {
        method = strapCount > 0 ? 'Barrida limpia (con correa)' : 'Barrida limpia (Pin)';
      } else if (lastR && lastR.method.includes('Faltas')) {
        method = 'Victoria por faltas de codo';
      } else {
        method = strapCount > 0 ? 'Pin (con correa)' : 'Pin';
      }
    }

    const medical = [0, 1].map((i) => {
      const m = med[i];
      const bicep = Math.round(m.bicepTendon);
      const elbow = Math.round(m.elbowStrain);
      const wrist = Math.round(m.wristPronator);
      const humerus = Math.round(m.humerusRisk);
      const overall = Math.round((bicep * 0.30 + elbow * 0.30 + wrist * 0.22 + humerus * 0.18));

      const injuries = [];
      if (humerus >= 78) injuries.push({ zone: 'Húmero', level: 'grave', text: 'Sobrecarga espiral de húmero (posición de ruptura)' });
      else if (humerus >= 55) injuries.push({ zone: 'Húmero', level: 'moderada', text: 'Torsión humeral alta bajo presión lateral' });
      if (bicep >= 75) injuries.push({ zone: 'Tendón del bíceps', level: 'grave', text: 'Microdesgarro / tendinitis aguda del bíceps distal' });
      else if (bicep >= 50) injuries.push({ zone: 'Tendón del bíceps', level: 'moderada', text: 'Sobrecarga en el tendón del bíceps' });
      if (elbow >= 75) injuries.push({ zone: 'Codo', level: 'grave', text: 'Epicondilitis medial aguda (codo de pulsista)' });
      else if (elbow >= 48) injuries.push({ zone: 'Codo', level: 'moderada', text: 'Inflamación articular de codo' });
      if (wrist >= 72) injuries.push({ zone: 'Muñeca y pronador', level: 'moderada', text: 'Distensión de pronador redondo y flexores de muñeca' });

      let suspensionDays = 0;
      if (matchStopReason === 'Parada médica' && i !== winner) suspensionDays = 35 + Math.round(rng() * 15);
      else if (humerus >= 82 || bicep >= 82 || elbow >= 82) suspensionDays = 18 + Math.round(Math.max(0, overall - 58) * 0.45);
      else if (overall >= 66) suspensionDays = 7 + Math.round((overall - 66) * 0.45);
      else if (overall >= 56 && i !== winner) suspensionDays = 3 + Math.round((overall - 56) * 0.35);
      suspensionDays = clamp(suspensionDays, 0, 60);

      let status = 'Apto';
      if (suspensionDays >= 21) status = 'Baja médica grave';
      else if (suspensionDays >= 7) status = 'Baja médica moderada';
      else if (suspensionDays > 0) status = 'Reposo preventivo';

      return {
        bicepTendon: bicep, elbowStrain: elbow, wristPronator: wrist, humerusRisk: humerus,
        overallStress: overall, peakForceKg: round1(m.peakForceKg), fouls: m.fouls,
        staminaEnd: Math.round(stamina[i] * 100), injuries, suspensionDays, status
      };
    });

    const summary = {
      arm,
      armLabel: arm === 'I' ? 'Brazo izquierdo' : 'Brazo derecho',
      bestOf,
      isSupermatch,
      pinsToWin,
      scores: scores.slice(),
      winner,
      winnerName: fighters[winner].name,
      loser: 1 - winner,
      loserName: fighters[1 - winner].name,
      method,
      totalRounds: rounds.length,
      strapCount,
      flashPinCount,
      fastestFlashPin,
      totalFouls,
      falseStartCount,
      refGripCount,
      maneuvers: maneuversUsed,
      durationSec: round1(rounds.reduce((acc, r) => acc + r.durationSec, 0)),
      medical
    };

    return {
      fighters,
      rounds,
      events,
      summary,
      odds: winOdds(fighters[0], fighters[1], arm),
      ts: Date.now()
    };
  }

  // Laboratorio: simula N (100) combates silenciosos sin mutar ningún estado externo
  function simulateBatch(rawA, rawB, opts) {
    opts = opts || {};
    const count = Math.max(1, Math.min(500, Number(opts.count) || 100));
    const arm = opts.arm === 'I' ? 'I' : 'D';
    const bestOf = opts.bestOf === 1 ? 1 : opts.bestOf === 5 ? 5 : opts.bestOf === 7 ? 7 : 3;
    const baseSeed = (Date.now() ^ 0x5f3759df) >>> 0;

    let winsA = 0, winsB = 0;
    const methods = { flashPin: 0, pin: 0, strap: 0, fouls: 0, medicalStop: 0 };
    let sumForceA = 0, sumForceB = 0, sumRoundSec = 0, totalRounds = 0;

    for (let i = 0; i < count; i++) {
      const res = simulateMatch(rawA, rawB, {
        arm, bestOf, stateA: opts.stateA, stateB: opts.stateB,
        seed: (baseSeed + Math.imul(i + 1, 2654435761)) >>> 0
      });
      const s = res.summary;
      if (s.winner === 0) winsA++; else winsB++;
      sumForceA += s.medical[0].peakForceKg;
      sumForceB += s.medical[1].peakForceKg;
      sumRoundSec += s.durationSec;
      totalRounds += s.totalRounds;

      const m = String(s.method || '').toLowerCase();
      if (m.includes('parada')) methods.medicalStop++;
      else if (m.includes('falta') || m.includes('descalific')) methods.fouls++;
      else if (m.includes('correa')) methods.strap++;
      else if (m.includes('flash')) methods.flashPin++;
      else methods.pin++;
    }

    return {
      count, arm, bestOf,
      nameA: rawA.name, nameB: rawB.name,
      winsA, winsB,
      pctA: round1((winsA / count) * 100),
      pctB: round1((winsB / count) * 100),
      methods,
      avgForceA: round1(sumForceA / count),
      avgForceB: round1(sumForceB / count),
      avgRoundSec: round1(sumRoundSec / Math.max(1, totalRounds))
    };
  }

  return {
    LIMITS, WAF_DIVISIONS, STYLES, MANEUVERS,
    weightDivisionId, weightClass, matchesDivision,
    estimateAnthro, normalize, armFactor, domLabel, winOdds, simulateMatch, simulateBatch
  };
});
