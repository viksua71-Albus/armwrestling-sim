/* Armwrestling Sim v2.2 — Campamento, mano del agarrador, reacción a la salida, descanso diferencial y estrategia de ritmo · Motor biomecánico 3D (Side/Back/Rise), rotura espiral de húmero, desplazamiento de codo en pad, pesaje/corte de peso y carga crónica de codo. */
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

  const STANCES = {
    leg_hook: { id: 'leg_hook', label: 'Pierna enganchada', icon: '🦵', bonusStyle: 'toproll' },
    hip_turn: { id: 'hip_turn', label: 'Cadera girada', icon: '🔄', bonusStyle: 'hook' },
    shoulder_behind: { id: 'shoulder_behind', label: 'Hombro tras la mano', icon: '🛡️', bonusStyle: 'press' }
  };
  const STYLES = {
    toproll: { id: 'toproll', label: 'Toproll', icon: '🌀', short: 'Palanca y pronación' },
    hook: { id: 'hook', label: 'Hook', icon: '🪝', short: 'Agarre interior y bíceps' },
    press: { id: 'press', label: 'Press', icon: '💥', short: 'Empuje de hombro y tríceps' }
  };
  const MANEUVERS = {
    kings_move: { id: 'kings_move', label: "King's Move", icon: '👑', short: 'Bloqueo defensivo extremo con ángulo abierto', color: '#f59e0b' },
    flop_wrist_press: { id: 'flop_wrist_press', label: 'Flop Wrist Press', icon: '🔨', short: 'Muñeca vencida + hombro encima aplastando al pad', color: '#ef4444' },
    posting_toproll: { id: 'posting_toproll', label: 'Posting Toproll', icon: '🦅', short: 'Arranque alto de nudillos rompiendo el agarre rival', color: '#38bdf8' },
    press_transition: { id: 'press_transition', label: 'Transición a Press', icon: '💥', short: 'Mete el hombro detrás de la mano para romper el bloqueo y rematar el pin', color: '#f97316' }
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

  // v2.1: Mezcla de vectores 3D (Presión lateral, Presión atrás, Subida) según estilo/maniobra
  const VECTOR_WEIGHTS = {
    toproll:          { side: 0.22, back: 0.44, rise: 0.34 },
    hook:             { side: 0.44, back: 0.38, rise: 0.18 },
    press:            { side: 0.56, back: 0.16, rise: 0.28 },
    kings_move:       { side: 0.12, back: 0.56, rise: 0.32 },
    flop_wrist_press: { side: 0.62, back: 0.14, rise: 0.24 },
    press_transition: { side: 0.60, back: 0.16, rise: 0.24 },
    posting_toproll:  { side: 0.16, back: 0.38, rise: 0.46 }
  };

  // v2.1: Pesaje y corte de peso automático razonable frente al límite WAF
  const WAF_LIMITS_KG = [70, 80, 90, 100, 110];
  function autoWeighIn(weight) {
    const w = clamp(Number(weight) || 82, LIMITS.weight[0], LIMITS.weight[1]);
    // Si está hasta 6.5 kg por encima de un límite WAF, recorta para dar el peso de esa categoría
    let targetLimit = null;
    for (let i = WAF_LIMITS_KG.length - 1; i >= 0; i--) {
      const lim = WAF_LIMITS_KG[i];
      if (w > lim && (w - lim) <= 6.5) { targetLimit = lim; break; }
    }
    if (targetLimit != null) {
      return { weighInKg: round1(targetLimit), limitKg: targetLimit };
    }
    // Si ya está dentro de categoría, pesaje natural (0–0.8 kg menos de margen)
    const upper = WAF_LIMITS_KG.find((lim) => w <= lim) || null;
    return { weighInKg: round1(w), limitKg: upper };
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
    d.divisionId = weightDivisionId(d.weight);

    const sexPower = d.sex === 'F' ? 0.78 : 1.0;
    // v2.2: la curva de edad alcanza la meseta hacia los 30 y la mantiene hasta los 40; después llega el declive.
    const ageFactor = d.age < 30
      ? Math.min(1.0, 0.965 + (d.age - 18) * 0.0029)
      : d.age <= 40 ? 1.0 : Math.max(0.82, 1 - (d.age - 40) * 0.0075);
    const baseMass = Math.pow(anthro.leanKg / 68, 0.72) * sexPower * ageFactor;
    const expMult = 0.90 + d.exp * 0.045;

    // v2.1: Pesaje y corte de peso (auto-generado si no se editó manualmente)
    const autoW = autoWeighIn(d.weight);
    const hasManualWeighIn = raw && raw.weighInKg != null && raw.weighInKg !== '' && isFinite(Number(raw.weighInKg)) && Number(raw.weighInKg) > 0;
    d.weighInKg = round1(clamp(hasManualWeighIn ? Number(raw.weighInKg) : autoW.weighInKg, Math.max(40, d.weight * 0.78), d.weight));
    d.weighInLimit = WAF_LIMITS_KG.find((lim) => d.weighInKg <= lim) || null;
    d.weighInClass = weightClass(d.weighInKg);
    d.weightClass = d.weighInClass; // v2.1.2: la categoría WAF la marca el pesaje en báscula
    d.weightCutKg = round1(Math.max(0, d.weight - d.weighInKg));
    d.weightCutPct = round1((d.weightCutKg / Math.max(1, d.weight)) * 100);

    d.pronation = round1(clamp((42 + anthro.leverCm * 0.95 + anthro.handCm * 1.15 + d.grip * 3.1) * baseMass * expMult, 25, 130));
    d.cupping = round1(clamp((40 + anthro.forearmCm * 1.35 + anthro.wristCm * 1.45 + d.grip * 2.8) * baseMass * expMult, 25, 130));
    d.backPressure = round1(clamp((42 + anthro.bicepCm * 1.18 + d.tendon * 3.4) * baseMass * expMult, 25, 135));
    d.sidePressure = round1(clamp((38 + anthro.bicepCm * 0.95 + d.tendon * 3.0 + (d.weight / 100) * 14) * baseMass * expMult, 25, 135));
    d.rise = round1(clamp((40 + anthro.leverCm * 1.15 + anthro.wristCm * 1.2 + d.grip * 2.9) * baseMass * expMult, 25, 135));

    // Permitir sobrescrituras explícitas de vectores 3D en tests/simulaciones controladas
    if (raw && raw.sidePressureOverride != null && isFinite(Number(raw.sidePressureOverride))) d.sidePressure = round1(clamp(Number(raw.sidePressureOverride), 20, 160));
    if (raw && raw.backPressureOverride != null && isFinite(Number(raw.backPressureOverride))) d.backPressure = round1(clamp(Number(raw.backPressureOverride), 20, 160));
    if (raw && raw.riseOverride != null && isFinite(Number(raw.riseOverride))) d.rise = round1(clamp(Number(raw.riseOverride), 20, 160));

    d.styleAffinity = {
      toproll: round1(d.pronation * 0.45 + d.backPressure * 0.30 + d.rise * 0.25 + (anthro.leverCm - 27) * 2.2),
      hook: round1(d.cupping * 0.48 + d.backPressure * 0.32 + d.sidePressure * 0.25),
      press: round1(d.sidePressure * 0.55 + (d.weight * 0.35) + d.tendon * 2.8 - (anthro.leverCm - 28) * 1.6)
    };
    const bestStyle = Object.keys(d.styleAffinity).sort((a, b) => d.styleAffinity[b] - d.styleAffinity[a])[0];
    d.preferredStyle = bestStyle;
    d.overallPower = round1((d.pronation + d.cupping + d.backPressure + d.sidePressure + d.rise) / 5);

    // v2.2: Campamento, adaptación tendinosa por años de carrera y óxido tras un parón largo.
    const career = raw && raw.career && typeof raw.career === 'object' ? raw.career : null;
    const camp = career && career.camp && typeof career.camp === 'object' ? career.camp : null;
    const gainOf = (k) => camp ? clamp(Number(camp[k]) || 0, 0, 0.12) : 0;
    d.campGains = { wrist: gainOf('wrist'), fingers: gainOf('fingers'), side: gainOf('side'), back: gainOf('back'), tendons: gainOf('tendons') };
    d.campCount = camp ? (Number(camp.camps) || 0) : 0;
    const DAY = 86400000;
    const years = career && career.careerStartTs ? Math.max(0, (Date.now() - Number(career.careerStartTs)) / (365.25 * DAY)) : 0;
    d.careerYears = round1(years);
    const adapt = career ? clamp(years * 0.010 + d.campCount * 0.005, 0, 0.09) : 0;
    d.tendonAdapt = Math.round(adapt * 1000) / 1000;
    let rust = 0;
    if (career && career.lastFightTs) {
      const lay = Math.max(0, (Date.now() - Number(career.lastFightTs)) / DAY);
      if (lay > 50) {
        const relief = camp ? clamp(Number(camp.rustRelief) || 0, 0, 1) : 0;
        rust = Math.min(0.14, (lay - 50) / 220) * (1 - relief * 0.7);
      }
    }
    d.rust = Math.round(rust * 1000) / 1000;
    const wristM = (1 + d.campGains.wrist) * (1 - rust);
    const fingM = (1 + d.campGains.fingers * 0.8) * (1 - rust);
    d.pronation = round1(d.pronation * wristM * (1 + d.campGains.fingers * 0.25));
    d.cupping = round1(d.cupping * (1 + d.campGains.wrist * 0.85) * fingM);
    d.rise = round1(d.rise * (1 + d.campGains.wrist * 0.55) * (1 - rust));
    const tendM = (1 + d.campGains.tendons + adapt) * (1 - rust);
    d.sidePressure = round1(d.sidePressure * (1 + d.campGains.side) * (1 + (tendM - 1) * 0.45) * (1 - rust * 0.55));
    d.backPressure = round1(d.backPressure * (1 + d.campGains.back) * (1 + (tendM - 1) * 0.55) * (1 - rust * 0.45));
    d.fingerCampMult = fingM;
    d.overallPower = round1((d.pronation + d.cupping + d.backPressure + d.sidePressure + d.rise) / 5);

    // v2.2: Mano libre en el agarrador (peg): agarre y empuje de cuerpo.
    const pegBase = 36 + d.grip * 4.2 + d.tendon * 1.4 + Math.min(d.weight, 130) * 0.16 + d.exp * 1.6 + (d.anthro.bicepCm - 34) * 0.35;
    d.pegGrip = round1(clamp(raw && raw.pegGripOverride != null && isFinite(Number(raw.pegGripOverride)) ? Number(raw.pegGripOverride) : pegBase, 25, 150));

    // v2.2: Reacción a la salida «Ready… Go!», anticipación y nervios.
    const nameHash = String(d.name || '').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) & 0xffff, 11);
    const reactBase = 286 - d.exp * 13 - (d.age >= 26 && d.age <= 38 ? 8 : 0) + (d.age > 42 ? (d.age - 42) * 1.8 : 0) + ((nameHash % 25) - 12) + rust * 90;
    d.reactionMs = Math.round(clamp(raw && raw.reactionMsOverride != null && isFinite(Number(raw.reactionMsOverride)) ? Number(raw.reactionMsOverride) : reactBase, 125, 430));
    d.anticipation = Math.round(clamp(raw && raw.anticipationOverride != null ? Number(raw.anticipationOverride) : (0.30 + (d.grip >= 8 ? 0.08 : 0) + (d.preferredStyle !== 'hook' ? 0.05 : 0) - d.exp * 0.03 + ((nameHash % 11) - 5) * 0.01), 0.04, 0.8) * 100) / 100;
    d.nerves = round1(clamp(0.46 - d.exp * 0.055 + (d.age < 23 ? 0.08 : 0) + ((nameHash % 7) - 3) * 0.012, 0.06, 0.78) * 100) / 100;

    // v2.2: Estrategia de ritmo automática según perfil.
    // El ritmo sale de resistencia, experiencia y agarre, no del reparto de vectores 3D.
    const explosive = d.grip * 7.2 + (6 - d.tendon) * 3.4 + d.exp * 1.2 + (d.weight >= 95 ? 3 : 0);
    const endurance = d.tendon * 8.6 + d.exp * 4.0 + d.grip * 1.4;
    d.paceScore = { explosive: round1(explosive), endurance: round1(endurance) };
    if (raw && (raw.paceOverride === 'allout' || raw.paceOverride === 'pace')) d.pace = raw.paceOverride;
    else d.pace = explosive >= endurance ? 'allout' : 'pace';
    d.paceLabel = d.pace === 'allout' ? 'Todo al inicio' : 'Dosificar para el final';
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

  // v1.6: 4 faltas oficiales WAF
  const FOUL_TYPES = {
    elbow_off: { id: 'elbow_off', label: 'Codo fuera del pad', short: 'CODO FUERA DEL PAD', icon: '⚖️' },
    peg_release: { id: 'peg_release', label: 'Soltar el agarrador', short: 'SOLTAR EL AGARRADOR', icon: '✊' },
    losing_foul: { id: 'losing_foul', label: 'Falta en posición perdedora', short: 'FALTA EN POSICIÓN PERDEDORA', icon: '🚫' },
    shoulder_below: { id: 'shoulder_below', label: 'Hombro bajo la mesa', short: 'HOMBRO BAJO LA MESA', icon: '⬇️' },
    intentional_slip: { id: 'intentional_slip', label: 'Slip intencionado en posición perdedora', short: 'SLIP INTENCIONADO', icon: '🪢' }
  };
  const REVIEW_TEXT = {
    pin_valid: '✅ Revisión arbitral: Pin válido, codo dentro del pad',
    elbow_foul: '⚖️ Revisión arbitral: codo levantado en el Pin — falta oficial',
    restart: '🔄 Revisión arbitral: acción dudosa — se repite el agarre'
  };

  function chooseStyle(f, opp, stamina, rng, pump, readStyle) {
    const scores = {
      toproll: f.styleAffinity.toproll + (f.leverCm > opp.leverCm ? 6 : -2) + (rng() - 0.5) * 14,
      hook: f.styleAffinity.hook + (f.bicepCm > opp.bicepCm ? 5 : -2) + (stamina < 0.65 ? -4 : 3) + (rng() - 0.5) * 14,
      press: f.styleAffinity.press + (stamina < 0.55 ? 8 : 0) + (rng() - 0.5) * 16
    };
    let best = Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0];
    // 🔥 Forearm Pump: la IA cambia automáticamente de estilo si perdió agarre/muñeca
    if (pump && pump.pump) {
      if (pump.lastStyle === 'toproll' && best === 'toproll') best = scores.hook >= scores.press ? 'hook' : 'press';
      else if (pump.lastStyle === 'hook' && best === 'hook') best = scores.toproll >= scores.press ? 'toproll' : 'press';
      else if (best === pump.lastStyle) best = best === 'press' ? 'hook' : 'press';
    }
    // v2.0: Si el rival leyó nuestra técnica repetida, la IA tiende a cambiar de estilo (~78%)
    if (readStyle && best === readStyle && rng() < 0.78) {
      const alts = Object.keys(scores).filter((k) => k !== readStyle).sort((a, b) => scores[b] - scores[a]);
      if (alts.length) best = alts[0];
    }
    return best;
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

    // v2.1: Corte de peso reduce agarre y resistencia, y sube riesgo de calambres y tendón
    const cutPct = [fighters[0].weightCutPct || 0, fighters[1].weightCutPct || 0];
    const cutGripMult = cutPct.map((p) => clamp(1 - Math.max(0, p - 2.0) * 0.024, 0.76, 1.0));
    const cutStamPen = cutPct.map((p) => clamp(Math.max(0, p - 2.0) * 0.024, 0, 0.24));
    const cutTendonMult = cutPct.map((p) => 1 + Math.max(0, p - 2.0) * 0.055);
    const cutCrampProb = cutPct.map((p) => clamp(Math.max(0, p - 2.5) * 0.045, 0, 0.35));

    // v2.1: Carga crónica de codo acumulada entre torneos (0..100)
    const elbowLoadInit = [
      clamp(Number(initState[0].elbowLoad) || 0, 0, 100),
      clamp(Number(initState[1].elbowLoad) || 0, 0, 100)
    ];
    const chronicElbowMult = elbowLoadInit.map((v) => 1 + (v / 100) * 0.55);

    // Daño actual, fatiga inicial y corte de peso penalizan resistencia
    const dmgPen = [
      clamp((Number(initState[0].damage) || 0) * 0.0028, 0, 0.22),
      clamp((Number(initState[1].damage) || 0) * 0.0028, 0, 0.22)
    ];

    const stamina = [
      clamp(1.0 - (Number(initState[0].fatigue) || 0) * 0.004 - dmgPen[0] - cutStamPen[0], 0.42, 1.0),
      clamp(1.0 - (Number(initState[1].fatigue) || 0) * 0.004 - dmgPen[1] - cutStamPen[1], 0.42, 1.0)
    ];
    // En Supermatch (Bo5/Bo7), la fatiga acumulada de agarre/antebrazo se arrastra entre rondas
    const gripFatigue = [0, 0];
    // v1.6: 3 reservas musculares independientes (0..1) que se arrastran entre rondas
    const mus = [0, 1].map((i) => ({ grip: clamp(stamina[i] * cutGripMult[i], 0.35, 1.0), wrist: stamina[i], bicep: stamina[i] }));
    const pumpCarry = [false, false];
    const lastStyle = [null, null];
    const styleSwitches = [];
    const foulTypes = [{ elbow_off: 0, losing_foul: 0, shoulder_below: 0, intentional_slip: 0, peg_release: 0 }, { elbow_off: 0, losing_foul: 0, shoulder_below: 0, intentional_slip: 0, peg_release: 0 }];
    let runningFoulCount = 0;
    let reviewCount = 0;
    let crackedCount = 0;
    // v1.8: Setup battle, Tactical Slip, Press Transition, Arm Break danger, Supermatch freshness/bleeding
    const setupWins = [0, 0];
    let tacticalSlipCount = 0;
    let pressTransitionCount = 0;
    let armBreakWarnings = 0;
    let safetyConcedeCount = 0;
    const freshness = [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)];
    const residualFatigue = [0, 0]; // 0..0.60 acumulado en Supermatch
    // v1.9: Contención de dedos, Riser, Sticky Point, Pin automático por falta en posición perdedora, Sobrecarga de tendón
    // v2.0: Desgaste de la noche del torneo (nightWearA/B) arrastra fatiga, tendón y desgaste de dedos/muñeca
    const nw = [opts.nightWearA || null, opts.nightWearB || null];
    for (let i = 0; i < 2; i++) {
      if (nw[i]) {
        const fPen = clamp((nw[i].fatigue || 0) / 100, 0, 0.52);
        const gPen = clamp((nw[i].gripLoss || 0) / 100, 0, 0.45);
        const wPen = clamp((nw[i].wristLoss || 0) / 100, 0, 0.45);
        mus[i].grip = clamp(mus[i].grip - fPen * 0.45 - gPen * 0.65, 0.18, 1.0);
        mus[i].wrist = clamp(mus[i].wrist - fPen * 0.45 - wPen * 0.65, 0.18, 1.0);
        mus[i].bicep = clamp(mus[i].bicep - fPen * 0.55, 0.18, 1.0);
        stamina[i] = (mus[i].grip + mus[i].wrist + mus[i].bicep) / 3;
        freshness[i] = Math.round(stamina[i] * 100);
      }
    }
    const tendonStrain = [
      clamp(Math.round(((opts.stateA && opts.stateA.damage) || 0) * 0.40 + ((nw[0] && nw[0].tendon) || 0) * 0.75 + elbowLoadInit[0] * 0.28 + Math.max(0, cutPct[0] - 2.5) * 1.8), 0, 88),
      clamp(Math.round(((opts.stateB && opts.stateB.damage) || 0) * 0.40 + ((nw[1] && nw[1].tendon) || 0) * 0.75 + elbowLoadInit[1] * 0.28 + Math.max(0, cutPct[1] - 2.5) * 1.8), 0, 88)
    ];
    let fingerOpenEvents = 0;
    const riserWins = [0, 0];
    let stickyPointCount = 0;
    let stickyComebacks = 0;
    let losingFoulAutoPins = 0;
    // v2.0: Posición de cuerpo/pierna, lectura del rival en Supermatch, sudor/resbalón involuntario
    const pecStrain = [0, 0];
    let posLostEvents = 0;
    const styleHistory = [[], []];
    const readAgainst = [null, null]; // estilo que fue leído en la ronda anterior
    let readCounterCount = 0;
    let readAdaptSwitches = 0;
    let sweatSlipCount = 0;
    const handDiffCm = round1(Math.abs((fighters[0].handCm || 20) - (fighters[1].handCm || 20)));
    // Estrategia de Bleeding en Supermatch: luchador con mayor resistencia/experiencia busca desgastar al explosivo en R1-R2
    let bleedingSpecialist = -1;
    if (isSupermatch) {
      const endu0 = fighters[0].tendon * 4.5 + fighters[0].exp * 3.5 + (fighters[0].weight < fighters[1].weight ? 4 : 0);
      const endu1 = fighters[1].tendon * 4.5 + fighters[1].exp * 3.5 + (fighters[1].weight < fighters[0].weight ? 4 : 0);
      if (Math.abs(endu0 - endu1) >= 4) bleedingSpecialist = endu0 > endu1 ? 0 : 1;
    }
    const runningFoulOn = !!opts.runningFoul;
    const musSnap = () => mus.map((m) => ({ grip: Math.round(m.grip * 100), wrist: Math.round(m.wrist * 100), bicep: Math.round(m.bicep * 100) }));
    const pumpNow = () => [mus[0].grip < 0.32 || mus[0].wrist < 0.32, mus[1].grip < 0.32 || mus[1].wrist < 0.32];
    const avgStam = (i) => (mus[i].grip + mus[i].wrist + mus[i].bicep) / 3;

    const med = [
      { bicepTendon: 0, elbowStrain: round1(elbowLoadInit[0] * 0.18), wristPronator: 0, humerusRisk: 0, humerusFracture: false, fouls: 0, foulRoundsLost: 0, peakForceKg: 0, cramps: 0 },
      { bicepTendon: 0, elbowStrain: round1(elbowLoadInit[1] * 0.18), wristPronator: 0, humerusRisk: 0, humerusFracture: false, fouls: 0, foulRoundsLost: 0, peakForceKg: 0, cramps: 0 }
    ];
    // v2.1: Contadores de 3D, desplazamiento de codo, fractura espiral y calambres por corte de peso
    const vec3DSum = [{ side: 0, back: 0, rise: 0, n: 0 }, { side: 0, back: 0, rise: 0, n: 0 }];
    const vec3DPeak = [{ side: 0, back: 0, rise: 0 }, { side: 0, back: 0, rise: 0 }];
    let backDefeatedSideRounds = 0;
    let elbowFoulFromShift = 0;
    let elbowShiftEvents = 0;
    let humerusFractureBy = -1;
    let armBreakRefStops = 0;
    let weightCutCrampEvents = 0;
    let lastVec3D = [{ side: 0, back: 0, rise: 0 }, { side: 0, back: 0, rise: 0 }];
    let elbowPos = [0, 0]; // -100 (borde trasero) .. 0 (centro) .. +100 (borde delantero)
    // v2.2: mano del agarrador, reacción, descanso diferencial y ritmo
    const freeHand = [1, 1];
    const pegReleased = [false, false];
    const structural = [0, 0]; // fatiga de tendón, ligamento y codo (0..100), recupera despacio
    let pegFoulCount = 0;
    const reactionWins = [0, 0];
    const pacePlan = [fighters[0].pace, fighters[1].pace];
    const restLog = [];
    const roundWinsByPhase = { early: [0, 0], late: [0, 0] };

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
        chooseStyle(fighters[0], fighters[1], avgStam(0), rng, { pump: pumpCarry[0], lastStyle: lastStyle[0] }, readAgainst[0]),
        chooseStyle(fighters[1], fighters[0], avgStam(1), rng, { pump: pumpCarry[1], lastStyle: lastStyle[1] }, readAgainst[1])
      ];
      for (let i = 0; i < 2; i++) {
        if (readAgainst[i] && styles[i] !== readAgainst[i]) readAdaptSwitches++;
      }
      // v2.0: Lectura y contra del rival si repite técnica ronda tras ronda en Supermatch / Bo3+
      let readCounter = null;
      for (let i = 0; i < 2; i++) {
        const hist = styleHistory[i];
        const repeated = hist.length >= 1 && hist[hist.length - 1] === styles[i] && (hist.length >= 2 || isSupermatch || bestOf >= 3);
        if (repeated && !readCounter) {
          const opp = 1 - i;
          const readProb = opts.forceReadCounter ? 1.0 : clamp(0.45 + fighters[opp].exp * 0.045, 0.45, 0.88);
          if (rng() < readProb) {
            readCounter = {
              by: opp, target: i, style: styles[i],
              label: '👁️ TÉCNICA LEÍDA: ' + fighters[opp].name + ' contrarresta ' + STYLES[styles[i]].label + ' repetido'
            };
            readAgainst[i] = styles[i];
            readCounterCount++;
            events.push({ type: 'read_counter', round: roundNum, by: opp, target: i, style: styles[i], text: 'Ronda ' + roundNum + ': ' + readCounter.label });
          } else {
            readAgainst[i] = null;
          }
        } else {
          readAgainst[i] = null;
        }
        hist.push(styles[i]);
      }
      // v2.0: Elección automática de apoyo de cuerpo y pierna
      const stances = [0, 1].map((i) => styles[i] === 'toproll' ? 'leg_hook' : styles[i] === 'hook' ? 'hip_turn' : 'shoulder_behind');
      const bodyPos = [
        clamp(Math.round(84 + fighters[0].exp * 1.1 + (rng() - 0.5) * 8), 68, 98),
        clamp(Math.round(84 + fighters[1].exp * 1.1 + (rng() - 0.5) * 8), 68, 98)
      ];
      let posLostWarned = [false, false];
      let sweat = clamp(Math.round((roundNum - 1) * 11 + rng() * 10), 4, 48);
      let chalk = 100;
      let roundSweatSlips = 0;
      for (let i = 0; i < 2; i++) {
        if (pumpCarry[i] && lastStyle[i] && styles[i] !== lastStyle[i]) {
          styleSwitches.push({ round: roundNum, by: i, byName: fighters[i].name, from: lastStyle[i], to: styles[i] });
        }
      }
      if (roundNum > 1 && (pumpCarry[0] || pumpCarry[1])) {
        events.push({ type: 'pump', round: roundNum, text: `Ronda ${roundNum}: 🔥 Forearm Pump — ${[0, 1].filter((i) => pumpCarry[i]).map((i) => fighters[i].name).join(' y ')} llega(n) con el antebrazo acalambrado y adapta(n) su estilo.` });
      }
      lastStyle[0] = styles[0]; lastStyle[1] = styles[1];
      const roundAttempts = [];
      let handCtrl = 0;
      let attempt = 0;

      let strapped = false;
      let refGrip = false;
      let review = null;
      const roundFouls = [0, 0];
      let angle = 0;
      let roundWinner = null; let rVec3DSum = [{ side: 0, back: 0, rise: 0, n: 0 }, { side: 0, back: 0, rise: 0, n: 0 }];
      let roundMethod = 'Pin';
      let isFlashPin = false;
      const steps = [];
      let peakTension = 0;
      let stepIdx = 0;
      let slipTriggered = false;
      let cracked = -1;
      let lastF0 = 0, lastF1 = 0, lastTension = 0;
      // v1.8: Batalla de Setup (Rising / altura de nudillos) antes del ¡GO!
      const setupScore = [0, 1].map((i) => {
        const f = fighters[i];
        const stB = styles[i] === 'toproll' ? 11 : styles[i] === 'hook' ? 4 : -3;
        return f.leverCm * 1.9 + f.forearmCm * 1.2 + stB + f.exp * 2.1 + f.pronation * 0.24 + f.cupping * 0.18 + f.grip * 1.6 + (rng() - 0.5) * 14;
      });
      const setupEdge = clamp(Math.round((setupScore[1] - setupScore[0]) * 3.2), -100, 100);
      const setupWinner = setupEdge <= -14 ? 0 : setupEdge >= 14 ? 1 : -1;
      if (setupWinner >= 0) setupWins[setupWinner]++;
      const roundSetup = {
        winner: setupWinner,
        edge: setupEdge,
        winnerName: setupWinner >= 0 ? fighters[setupWinner].name : null,
        label: setupWinner >= 0 ? ('✊ SETUP GANADO: ' + fighters[setupWinner].name + ' (+altura)') : '⚖️ Setup equilibrado'
      };
      if (setupWinner >= 0) {
        handCtrl = clamp(handCtrl + (setupWinner === 0 ? -1 : 1) * (12 + Math.min(10, Math.abs(setupEdge) * 0.1)), -100, 100);
        events.push({ type: 'setup', round: roundNum, by: setupWinner, edge: setupEdge, text: 'Ronda ' + roundNum + ': ' + roundSetup.label });
      }
      const bleedingBy = (isSupermatch && roundNum <= 2 && bleedingSpecialist >= 0) ? bleedingSpecialist : -1;
      const freshnessStart = freshness.slice();
      let tacticalSlipper = -1;
      let shoulderCommit = -1;
      let stallTicks = 0;
      let prevAngle = 0;
      const armBreakRisk = [0, 0];
      let dangerWarned = [false, false];
      // v1.9: Contención de dedos (100% -> 0%), duelo de Riser (-100..+100), Sticky Point
      const fingers = [clamp(Math.round(88 + mus[0].grip * 12), 45, 100), clamp(Math.round(88 + mus[1].grip * 12), 45, 100)];
      // v2.2: la mejor reacción a «Ready… Go!» gana la posición inicial de muñeca y dedos.
      const reactJitter = [(rng() - 0.5) * 36, (rng() - 0.5) * 36];
      const reactMs = [fighters[0].reactionMs + reactJitter[0] + (1 - freeHand[0]) * 28, fighters[1].reactionMs + reactJitter[1] + (1 - freeHand[1]) * 28];
      const reactDiff = reactMs[1] - reactMs[0]; // >0: A reacciona antes
      const reactWinner = Math.abs(reactDiff) < 8 ? -1 : (reactDiff > 0 ? 0 : 1);
      if (reactWinner >= 0) reactionWins[reactWinner]++;
      handCtrl = clamp(handCtrl - reactDiff * 0.26, -100, 100);
      if (reactWinner === 0) fingers[1] = clamp(fingers[1] - Math.min(9, Math.abs(reactDiff) * 0.045), 0, 100);
      if (reactWinner === 1) fingers[0] = clamp(fingers[0] - Math.min(9, Math.abs(reactDiff) * 0.045), 0, 100);
      const reactionInfo = {
        ms: [Math.round(reactMs[0]), Math.round(reactMs[1])],
        winner: reactWinner,
        winnerName: reactWinner >= 0 ? fighters[reactWinner].name : null
      };
      pegReleased[0] = false; pegReleased[1] = false;
      let fingerWarned = [false, false];
      let riser = clamp(Math.round(setupEdge * 0.72), -75, 75);
      if (riser <= -18) riserWins[0]++; else if (riser >= 18) riserWins[1]++;
      let stickyTriggered = [false, false];
      let stickyBy = -1;
      const mkStep = (o) => Object.assign({
        tick: stepIdx, angle: 0, strapped, tension: round1(lastTension),
        forceKgA: lastF0, forceKgB: lastF1,
        stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)],
        muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null,
        fouls: roundFouls.slice(),
        setup: roundSetup,
        shoulderCommit: shoulderCommit >= 0 ? shoulderCommit : -1,
        armBreakRisk: [Math.round(armBreakRisk[0]), Math.round(armBreakRisk[1])],
        dangerBy: armBreakRisk[0] >= 65 ? 0 : (armBreakRisk[1] >= 65 ? 1 : -1),
        freshness: freshness.slice(),
        bleedingBy,
        fingers: [Math.round(fingers[0]), Math.round(fingers[1])],
        riser: Math.round(riser),
        tendonStrain: [Math.round(tendonStrain[0]), Math.round(tendonStrain[1])],
        stickyPoint: -1,
        stances: stances.slice(),
        bodyPos: [Math.round(bodyPos[0]), Math.round(bodyPos[1])],
        readCounter,
        sweat: Math.round(sweat),
        vec3D: [
          { side: round1(lastVec3D[0].side), back: round1(lastVec3D[0].back), rise: round1(lastVec3D[0].rise) },
          { side: round1(lastVec3D[1].side), back: round1(lastVec3D[1].back), rise: round1(lastVec3D[1].rise) }
        ],
        elbowPos: [Math.round(elbowPos[0]), Math.round(elbowPos[1])],
        peg: [Math.round(fighters[0].pegGrip), Math.round(fighters[1].pegGrip)],
        freeHand: [Math.round(freeHand[0] * 100), Math.round(freeHand[1] * 100)],
        pegReleased: pegReleased.slice(),
        reaction: reactionInfo,
        pace: pacePlan.slice(),
        structural: [Math.round(structural[0]), Math.round(structural[1])]
      }, o);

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


      for (attempt = 0; attempt < 3; attempt++) {
      roundAttempts.push({ start: steps.length, review: null });
      roundWinner = null; isFlashPin = false; roundMethod = 'Pin';
      // Protocolo del árbitro: posible disputa de agarre (Referee's Grip) y Salida en falso (False Start)
      const gripBattleProb = opts.forceRefGrip && roundNum === 1 ? 1.0 : 0.16;
      if (rng() < gripBattleProb) {
        refGrip = true;
        refGripCount++;
        stepIdx++;
        steps.push({
          tick: stepIdx, angle: 0, strapped, tension: 36,
          forceKgA: round1(powerBase[0] * 0.36), forceKgB: round1(powerBase[1] * 0.36),
          stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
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
          // v2.2: la salida en falso depende de la anticipación y los nervios del luchador, no solo del azar.
          const nervesNow = clamp((fc.nerves || 0.3) + (isSupermatch ? 0.03 : 0) + (roundNum > 1 && scores[ci] < scores[1 - ci] ? 0.05 : 0) + (refGrip ? -0.03 : 0), 0.04, 0.9);
          const anticip = fc.anticipation != null ? fc.anticipation : 0.3;
          const fsProb = opts.forceFalseStart === ci && fsChecks === 1 && roundNum === 1
            ? 1.0
            : clamp(0.004 + anticip * 0.062 + nervesNow * 0.032 + (styles[ci] !== 'hook' ? 0.004 : 0), 0.010, 0.12);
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
                stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
                event: 'foul_loss', foulBy: ci, refPhase: 'false_start',
                note: `🚫 ¡2.ª FALTA (SALIDA EN FALSO) de ${fc.name}! Pierde la ronda por reglamento WAF.`
              });
              events.push({ type: 'foul_loss', round: roundNum, by: ci, winner: roundWinner, text: `Ronda ${roundNum}: 🚫 2.ª falta por salida en falso de ${fc.name}. Ronda perdida.` });
            } else {
              if (!refGrip) { refGrip = true; refGripCount++; }
              steps.push({
                tick: stepIdx, angle: 0, strapped, tension: 32,
                forceKgA: round1(powerBase[0] * 0.38), forceKgB: round1(powerBase[1] * 0.38),
                stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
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

      const roundManeuvers = { kings_move: [false, false], flop_wrist_press: [false, false], posting_toproll: [false, false], press_transition: [false, false] };
      stallTicks = 0; prevAngle = 0; shoulderCommit = -1; armBreakRisk[0] = 0; armBreakRisk[1] = 0;
      elbowPos = [0, 0];
      rVec3DSum = [{ side: 0, back: 0, rise: 0, n: 0 }, { side: 0, back: 0, rise: 0, n: 0 }];
      stickyTriggered = [false, false];
      for (let tick = 0; tick < 18 && roundWinner === null; tick++) {
        stepIdx++;
        // v1.9: Duelo continuo de Riser (altura de nudillos)
        {
          const rPow = [0, 1].map((i) => {
            const f = fighters[i];
            const stM = styles[i] === 'toproll' ? 1.14 : styles[i] === 'hook' ? 0.96 : 0.90;
            return (f.leverCm * 2.1 + f.pronation * 0.52 + f.grip * 1.9) * stM * (0.55 + 0.45 * mus[i].wrist) * (strapped ? 1.0 : (0.78 + 0.22 * (fingers[i] / 100)));
          });
          const rd = (rPow[1] - rPow[0]) / Math.max(20, rPow[0] + rPow[1]);
          riser = clamp(riser + rd * 44 + (rng() - 0.5) * 8, -100, 100);
        }

        // Ventaja real de altura/palanca del Setup (0.0-1.5 s) + Riser + penalización por dedos abiertos (mínima en Strap) + corte por Tendon Strain
        const setupBoost0 = (tick <= 1 && setupWinner === 0) ? (1.09 + Math.min(0.06, Math.abs(setupEdge) / 1600)) : 1.0;
        const setupBoost1 = (tick <= 1 && setupWinner === 1) ? (1.09 + Math.min(0.06, Math.abs(setupEdge) / 1600)) : 1.0;
        const riserBoost0 = riser <= -20 ? (1.06 + Math.min(0.07, (-riser - 20) / 1100) + (styles[0] === 'toproll' ? 0.03 : 0)) : 1.0;
        const riserBoost1 = riser >= 20 ? (1.06 + Math.min(0.07, (riser - 20) / 1100) + (styles[1] === 'toproll' ? 0.03 : 0)) : 1.0;
        const fingerPen0 = (!strapped && fingers[0] < 35) ? 0.86 : (strapped && fingers[0] < 35 ? 0.97 : 1.0);
        const fingerPen1 = (!strapped && fingers[1] < 35) ? 0.86 : (strapped && fingers[1] < 35 ? 0.97 : 1.0);
        const tendonPen0 = tendonStrain[0] >= 55 ? clamp(1 - ((tendonStrain[0] - 55) / 45) * (styles[0] === 'press' ? 0.28 : 0.16), 0.72, 1.0) : 1.0;
        const tendonPen1 = tendonStrain[1] >= 55 ? clamp(1 - ((tendonStrain[1] - 55) / 45) * (styles[1] === 'press' ? 0.28 : 0.16), 0.72, 1.0) : 1.0;
        const strapBoost0 = strapped ? (tacticalSlipper === 0 ? 1.15 : 1.08) : 1.0;
        const strapBoost1 = strapped ? (tacticalSlipper === 1 ? 1.15 : 1.08) : 1.0;
        const bleedDrag0 = (bleedingBy === 0 && tick <= 5) ? 0.94 : 1.0;
        const bleedDrag1 = (bleedingBy === 1 && tick <= 5) ? 0.94 : 1.0;
        // v2.0: Posición de cuerpo/pierna (fuerza real al Hook/Toproll si >=70%, penalización y riesgo hombro/pectoral si <40%) + Lectura del rival
        const posMult0 = bodyPos[0] >= 70 ? (1.06 + (bodyPos[0] - 70) / 750) : (bodyPos[0] < 40 ? clamp(0.82 + bodyPos[0] / 300, 0.80, 0.92) : 1.0);
        const posMult1 = bodyPos[1] >= 70 ? (1.06 + (bodyPos[1] - 70) / 750) : (bodyPos[1] < 40 ? clamp(0.82 + bodyPos[1] / 300, 0.80, 0.92) : 1.0);
        const readMult0 = (readCounter && readCounter.by === 0) ? 1.12 : 1.0;
        const readMult1 = (readCounter && readCounter.by === 1) ? 1.12 : 1.0;
        // v2.1: Desplazamiento del codo en el pad (-100 atrás .. 0 centro .. +100 adelante)
        // Toproll/Back tira del codo hacia atrás para alargar la palanca rival; Press/Hook empuja adelante para acortar la propia.
        const elbowLeverMult = [1, 1];
        const elbowOverShift = [false, false];
        for (let i = 0; i < 2; i++) {
          const opp = 1 - i;
          const losing = (i === 0 && angle > 20) || (i === 1 && angle < -20);
          const styleDir = styles[i] === 'toproll' ? -16 : styles[i] === 'press' ? 18 : 6;
          const dragFromOppBack = ((fighters[opp].backPressure - fighters[i].backPressure) - (fighters[opp].sidePressure - fighters[i].sidePressure) * 0.5) * 0.16;
          const shiftDelta = styleDir + (losing ? 14 : 0) + dragFromOppBack + (rng() - 0.5) * 26;
          // v2.1.1: el atleta corrige su apoyo; solo a veces se desliza hasta el borde del pad
          const elbowSlip = rng() < (0.004 + (1 - stamina[i]) * 0.012 + (bodyPos[i] < 40 ? 0.005 : 0));
          const target = clamp(shiftDelta * 2.2, -76, 76);
          if (elbowSlip) elbowPos[i] = clamp((elbowPos[i] < 0 || (elbowPos[i] === 0 && styleDir < 0) ? -1 : 1) * (90 + rng() * 10), -100, 100);
          else elbowPos[i] = clamp(elbowPos[i] * 0.35 + target * 0.65, -100, 100);
          const absE = Math.abs(elbowPos[i]);
          if (absE >= 82) {
            elbowOverShift[i] = true;
            elbowLeverMult[i] = clamp(1 - (absE - 80) * 0.005, 0.88, 0.96); // pierde apoyo al borde del pad
          } else if ((styles[i] === 'toproll' && elbowPos[i] <= -15) || (styles[i] !== 'toproll' && elbowPos[i] >= 15)) {
            elbowLeverMult[i] = clamp(1 + (absE / 80) * 0.075, 1.0, 1.075); // palanca táctica efectiva
            if (tick === 2) elbowShiftEvents++;
          }
        }

        // v2.1: Calambres por corte de peso elevado (drena agarre/muñeca y sube Forearm Pump)
        for (let i = 0; i < 2; i++) {
          if (cutCrampProb[i] > 0 && tick >= 2 && rng() < cutCrampProb[i] * 0.22) {
            mus[i].grip = clamp(mus[i].grip - 0.12, 0.05, 1.0);
            mus[i].wrist = clamp(mus[i].wrist - 0.09, 0.05, 1.0);
            tendonStrain[i] = clamp(tendonStrain[i] + 5.5 * cutTendonMult[i] * boScale, 0, 100);
            med[i].cramps++;
            weightCutCrampEvents++;
          }
        }

        // v2.1: Fuerza en 3D — Presión lateral (Side), Presión atrás (Back) y Subida (Rise) por separado
        const strapBoostArr = [strapBoost0, strapBoost1];
        const setupBoostArr = [setupBoost0, setupBoost1];
        const riserBoostArr = [riserBoost0, riserBoost1];
        const fingerPenArr = [fingerPen0, fingerPen1];
        const tendonPenArr = [tendonPen0, tendonPen1];
        const posMultArr = [posMult0, posMult1];
        const readMultArr = [readMult0, readMult1];
        const bleedDragArr = [bleedDrag0, bleedDrag1];

        const rawVec = [0, 1].map((i) => {
          const f = fighters[i];
          const af = armFactor(f, arm);
          const stamF = (0.48 + 0.52 * stamina[i]);
          const noise = 0.88 + rng() * 0.24;
          // v2.1.1: los estados corporales afectan a los tres vectores; cada dirección conserva sus propias particularidades.
          const commonPos = 0.45 + 0.55 * posMultArr[i];
          const side = f.sidePressure * af * stamF * tendonPenArr[i] * posMultArr[i] * (0.5 + 0.5 * cutGripMult[i]) * (0.72 + 0.28 * mus[i].bicep) * noise;
          const back = f.backPressure * af * stamF * (0.65 + 0.35 * tendonPenArr[i]) * commonPos * (0.5 + 0.5 * fingerPenArr[i]) * cutGripMult[i] * (0.72 + 0.28 * mus[i].bicep) * noise;
          const rise = f.rise * af * stamF * (0.65 + 0.35 * tendonPenArr[i]) * commonPos * (1 + (setupBoostArr[i] - 1) * 0.5) * (1 + (riserBoostArr[i] - 1) * 0.5) * cutGripMult[i] * (0.68 + 0.32 * mus[i].wrist) * noise;
          return { side: round1(side * 0.68), back: round1(back * 0.68), rise: round1(rise * 0.68) };
        });

        // v2.1.1: Contrapesos entre vectores. Back alarga el brazo rival; Side lo cierra y lo descentra; Rise abre la altura.
        const vec3D = [0, 1].map((i) => {
          const opp = 1 - i;
          const adv = (k) => Math.max(0, (rawVec[opp][k] - rawVec[i][k]) / Math.max(20, rawVec[opp][k] + rawVec[i][k]));
          return {
            side: round1(rawVec[i].side * clamp(1 - adv('back') * 0.28, 0.86, 1)),
            back: round1(rawVec[i].back * clamp(1 - adv('side') * 0.32, 0.86, 1)),
            rise: round1(rawVec[i].rise * clamp(1 - adv('side') * 0.20 - adv('rise') * 0.10, 0.86, 1))
          };
        });
        lastVec3D = vec3D;
        for (let i = 0; i < 2; i++) {
          vec3DSum[i].side += vec3D[i].side; vec3DSum[i].back += vec3D[i].back; vec3DSum[i].rise += vec3D[i].rise; vec3DSum[i].n++;
          rVec3DSum[i].side += vec3D[i].side; rVec3DSum[i].back += vec3D[i].back; rVec3DSum[i].rise += vec3D[i].rise; rVec3DSum[i].n++;
          if (vec3D[i].side > vec3DPeak[i].side) vec3DPeak[i].side = vec3D[i].side;
          if (vec3D[i].back > vec3DPeak[i].back) vec3DPeak[i].back = vec3D[i].back;
          if (vec3D[i].rise > vec3DPeak[i].rise) vec3DPeak[i].rise = vec3D[i].rise;
        }

        const effArr = [0, 1].map((i) => {
          const styleW = VECTOR_WEIGHTS[styles[i]] || VECTOR_WEIGHTS.hook;
          const v = vec3D[i], o = vec3D[1 - i];
          // El especialista desplaza parte del esfuerzo hacia el vector en el que domina, sin perder su estilo.
          const rel = (k) => Math.pow(Math.max(5, v[k]) / Math.max(5, o[k]), 0.20);
          const rawW = { side: styleW.side * rel('side'), back: styleW.back * rel('back'), rise: styleW.rise * rel('rise') };
          const wSum = rawW.side + rawW.back + rawW.rise;
          const weighted = (v.side * rawW.side + v.back * rawW.back + v.rise * rawW.rise) / wSum * 0.75
            + (v.side + v.back + v.rise) / 3 * 0.25;
          const base3D = weighted / 0.68;
          // v2.2: empuje de la mano libre en el agarrador, reducido por su fatiga y anulado si se suelta.
          const pegDrive = pegReleased[i] ? 0.975 : (1 + (0.006 + clamp((fighters[i].pegGrip - 55) / 90, 0, 1) * 0.028) * freeHand[i] * clamp(bodyPos[i] / 85, 0.72, 1.08));
          // v2.2: estrategia de ritmo. Todo al inicio rinde en las primeras rondas; dosificar rinde al final.
          const earlyRound = roundNum <= 2;
          let paceM = 1;
          if (pacePlan[i] === 'allout') {
            paceM = earlyRound ? 1.046 : (0.994 - structural[i] * 0.0005);
            if (tick <= 2) paceM += 0.022;
          } else {
            paceM = earlyRound ? 0.978 : 1.022;
            if (tick >= 6) paceM += 0.014;
          }
          const structM = 1 - clamp(structural[i] / 100, 0, 1) * 0.10;
          return base3D * (1 + styleBonus(styles[i], styles[1 - i])) * gripMult[i] * strapBoostArr[i] * readMultArr[i] * bleedDragArr[i] * elbowLeverMult[i] * pegDrive * paceM * structM;
        });
        const eff0 = effArr[0];
        const eff1 = effArr[1];

        const totalEff = eff0 + eff1;
        const tension = clamp((Math.min(eff0, eff1) / Math.max(1, Math.max(eff0, eff1))) * 100, 25, 100);
        if (tension > peakTension) peakTension = tension;

        const forceKg0 = round1(eff0 * 0.68);
        const forceKg1 = round1(eff1 * 0.68);
        lastF0 = forceKg0; lastF1 = forceKg1; lastTension = tension;
        if (forceKg0 > med[0].peakForceKg) med[0].peakForceKg = forceKg0;
        if (forceKg1 > med[1].peakForceKg) med[1].peakForceKg = forceKg1;

        // v1.9: Fase explosiva inicial (Flash Hit 0.0-0.8s en tick 0) vs frenado límite en Sticky Point (60°-80°)
        const diffRatio = (eff1 - eff0) / Math.max(20, totalEff);
        const flashMult = tick === 0
          ? (1.28 + (setupWinner >= 0 ? 0.16 : 0) + (Math.abs(riser) >= 20 ? 0.14 : 0) + (Math.abs(diffRatio) > 0.12 ? 0.25 : 0))
          : 1.0;
        const delta = diffRatio * 96 * flashMult + (rng() - 0.5) * 16;
        angle = clamp(angle + delta, -90, 90);
        let stickyHitThisTick = -1;
        let stickyNote = null;
        if (Math.abs(angle) >= 60 && Math.abs(angle) <= 86) {
          const def = angle > 0 ? 0 : 1;
          const atk = 1 - def;
          const fDef = fighters[def];
          const staticStop = clamp(0.18 + fDef.tendon * 0.032 + fDef.exp * 0.018 + mus[def].bicep * 0.18 - (tendonStrain[def] >= 65 ? 0.10 : 0), 0.12, 0.68);
          if (!stickyTriggered[def] && (opts.forceStickyPoint || rng() < staticStop)) {
            stickyTriggered[def] = true;
            stickyBy = def;
            stickyHitThisTick = def;
            stickyPointCount++;
            // Frena el estallido a centímetros del pad (62°-76°) y vacía al atacante
            const stopAng = clamp(Math.abs(angle) - (4 + rng() * 6), 60, 78);
            angle = def === 0 ? stopAng : -stopAng;
            stamina[atk] = clamp(stamina[atk] - 0.14, 0.08, 1.0);
            mus[atk].bicep = clamp(mus[atk].bicep - 0.12, 0.05, 1.0);
            stickyNote = '🧱 ¡STICKY POINT de ' + fDef.name + '! Frena el estallido inicial a centímetros del pad (' + Math.round(Math.abs(angle)) + '°) y vacía el tanque de ' + fighters[atk].name + '.';
            events.push({ type: 'sticky_point', round: roundNum, by: def, angle: round1(angle), text: 'Ronda ' + roundNum + ': ' + stickyNote });
          }
        }
        let activeManeuver = null;
        // v1.6+v1.9: Control de Muñeca (handCtrl) + Contención de Dedos (fingers) afectada por Toproll y Riser
        {
          const hPow = [0, 1].map((i) => {
            const f = fighters[i];
            const st = styles[i];
            // Quien pierde el Riser tiene serias dificultades para cerrar un Hook
            const riserHookPen = (st === 'hook' && ((i === 0 && riser >= 20) || (i === 1 && riser <= -20))) ? 0.68 : 1.0;
            const base = st === 'toproll' ? f.pronation * 0.62 + f.cupping * 0.22 + f.grip * 2.2
              : st === 'hook' ? (f.cupping * 0.64 + f.backPressure * 0.2 + f.grip * 2.0) * riserHookPen
              : f.cupping * 0.42 + f.sidePressure * 0.3 + f.grip * 1.6;
            return base * armFactor(f, arm) * (0.45 + 0.55 * mus[i].wrist) * (0.7 + 0.3 * mus[i].grip);
          });
          const hd = (hPow[1] - hPow[0]) / Math.max(20, hPow[0] + hPow[1]);
          handCtrl = clamp(handCtrl + hd * 62 + (rng() - 0.5) * 9, -100, 100);
          // v2.2: la ventaja de reacción se mantiene en el arranque (primeros ticks) sobre muñeca y dedos.
          if (tick <= 1 && reactWinner >= 0) {
            const rPush = Math.min(10, Math.abs(reactDiff) * 0.06);
            handCtrl = clamp(handCtrl + (reactWinner === 0 ? -rPush : rPush), -100, 100);
          }

          // Contención de dedos: los ataques de Toproll abren los dedos del rival (peso muy reducido en Strap Match)
          const strapFScale = strapped ? 0.22 : 1.0;
          for (let i = 0; i < 2; i++) {
            const opp = 1 - i;
            const oppTop = styles[opp] === 'toproll';
            const oppRiserAdv = (opp === 0 && riser <= -20) || (opp === 1 && riser >= 20);
            const fDrain = ((oppTop ? 15 : 5.5) + (oppRiserAdv ? 6 : 0) + (tension / 100) * 5 - fighters[i].grip * 0.7) * strapFScale;
            fingers[i] = clamp(fingers[i] - Math.max(1.5, fDrain), 0, 100);
            if (!strapped && fingers[i] < 35 && !fingerWarned[i]) {
              fingerWarned[i] = true;
              fingerOpenEvents++;
              events.push({ type: 'finger_open', round: roundNum, by: i, text: 'Ronda ' + roundNum + ': ✋ Contención de dedos rota para ' + fighters[i].name + ' (' + Math.round(fingers[i]) + '%): pierde palanca de Backpressure.' });
            }
          }
          // v2.0: Evolución de posición de cuerpo/pierna + riesgo hombro/pectoral si se pierde el apoyo
          for (let i = 0; i < 2; i++) {
            const losingPos = (i === 0 && angle > 28) || (i === 1 && angle < -28);
            const winningPos = (i === 0 && angle < -20) || (i === 1 && angle > 20);
            const pDelta = losingPos ? -(12 + (Math.abs(angle) - 28) * 0.26 + (1 - stamina[i]) * 8) : (winningPos ? 5 : -2.5);
            bodyPos[i] = clamp(bodyPos[i] + pDelta, 8, 100);
            if (bodyPos[i] < 40) {
              pecStrain[i] = clamp(pecStrain[i] + (7.5 + (40 - bodyPos[i]) * 0.28) * (tension / 80) * boScale, 0, 100);
              if (!posLostWarned[i]) {
                posLostWarned[i] = true;
                posLostEvents++;
                events.push({ type: 'pos_lost', round: roundNum, by: i, text: 'Ronda ' + roundNum + ': 🦵 ' + fighters[i].name + ' pierde la posición de cuerpo y pierna (' + Math.round(bodyPos[i]) + '%): brazo estirado y riesgo en hombro/pectoral.' });
              }
            }
          }
          // v2.0: Sudor acumulado reducido por tiza
          chalk = clamp(chalk - (6 + tension * 0.08), 0, 100);
          const chalkShield = 1 - (chalk / 100) * 0.55;
          sweat = clamp(sweat + (7.5 + (tension / 100) * 8.5) * chalkShield, 0, 100);
        }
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
              const push = (ci === 0 ? -1 : 1) * (16 + rng() * 14) * clamp(1 + 1.2 * ((vec3D[ci].back * 0.45 + vec3D[ci].rise * 0.55) - (vec3D[1-ci].side * 0.35 + vec3D[1-ci].back * 0.30 + vec3D[1-ci].rise * 0.35)) / Math.max(20, vec3D[ci].rise + vec3D[1-ci].rise), 0.60, 1.25);
              angle = clamp(angle + push, -90, 90);
              med[ci].wristPronator = clamp(med[ci].wristPronator + 3.2 * boScale, 0, 100);
              if (!strapped) fingers[1 - ci] = clamp(fingers[1 - ci] - 24, 0, 100);
              riser = clamp(riser + (ci === 0 ? -24 : 24), -100, 100);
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
            const pullBack = (def === 0 ? -1 : 1) * (14 + rng() * 10) * clamp(1 + ((vec3D[def].back + vec3D[def].rise) / 2 - vec3D[atk].side) / Math.max(40, vec3D[def].back + vec3D[atk].side) * 1.4, 0.60, 1.20);
            angle = clamp(angle + pullBack, -82, 82);
            stamina[atk] = clamp(stamina[atk] - 0.085, 0.10, 1.0);
            mus[atk].bicep = clamp(mus[atk].bicep - 0.085, 0.05, 1.0);
            const kmRes = (1.12 - fDef.tendon * 0.035) * boScale;
            med[def].bicepTendon = clamp(med[def].bicepTendon + 8.5 * kmRes, 0, 100);
            med[def].elbowStrain = clamp(med[def].elbowStrain + 4.5 * kmRes, 0, 100);
            tendonStrain[def] = clamp(tendonStrain[def] + 13 * kmRes, 0, 100);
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
              const crush = (ci === 0 ? -1 : 1) * (24 + rng() * 14) * clamp(1 + (vec3D[ci].side - (vec3D[1-ci].side + vec3D[1-ci].back + vec3D[1-ci].rise) / 3) / Math.max(40, vec3D[ci].side + vec3D[1-ci].side) * 1.2, 0.65, 1.35);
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

        // v1.8: Transición real a Press para rematar (Shoulder Commitment) si el atacante domina >=50° pero se atasca >1.2 s
        if (Math.abs(angle) >= 50 && Math.abs(angle) < 90 && (Math.abs(angle - prevAngle) < 11 || (activeManeuver && activeManeuver.id === 'kings_move'))) {
          stallTicks++;
        } else if (Math.abs(angle) < 46) {
          stallTicks = 0;
        }
        prevAngle = angle;
        let pressCommitFoulRisk = false;
        shoulderCommit = -1;
        if (!activeManeuver && Math.abs(angle) >= 50 && Math.abs(angle) < 89 && (stallTicks >= 2 || (opts.forcePressTransition && tick >= 2))) {
          const atk = angle < 0 ? 0 : 1;
          const fAtk = fighters[atk];
          const qual = styles[atk] === 'press' || fAtk.sidePressure >= 58 || fAtk.weight >= 75 || !!opts.forcePressTransition;
          if (qual && !roundManeuvers.press_transition[atk] && (opts.forcePressTransition || rng() < 0.55)) {
            roundManeuvers.press_transition[atk] = true;
            shoulderCommit = atk;
            pressTransitionCount++;
            const boostPct = 22 + Math.round(rng() * 8); // +22%..+30% empuje vertical
            const push = (atk === 0 ? -1 : 1) * (20 + (boostPct - 22) * 1.4);
            angle = clamp(angle + push, -90, 90);
            activeManeuver = { id: 'press_transition', by: atk, label: MANEUVERS.press_transition.label, icon: MANEUVERS.press_transition.icon };
            maneuversUsed.push({ round: roundNum, id: 'press_transition', label: MANEUVERS.press_transition.label, icon: MANEUVERS.press_transition.icon, by: atk, byName: fAtk.name });
            maneuverNote = '💥 ¡TRANSICIÓN A PRESS de ' + fAtk.name + '! Mete el hombro detrás de la mano (+' + boostPct + '% empuje vertical) para romper el bloqueo.';
            events.push({ type: 'maneuver', maneuver: 'press_transition', round: roundNum, by: atk, text: 'Ronda ' + roundNum + ': ' + maneuverNote });
            // Si el defensor logra frenarlo, sube carga sobre codo/húmero y riesgo de shoulder_below
            if (Math.abs(angle) < 89) {
              const prRes = (1.12 - fAtk.tendon * 0.035) * boScale;
              med[atk].elbowStrain = clamp(med[atk].elbowStrain + 5.8 * prRes, 0, 100);
              med[atk].humerusRisk = clamp(med[atk].humerusRisk + 4.4 * prRes, 0, 100);
              if (rng() < 0.22) pressCommitFoulRisk = true;
            }
          }
        }

        // Muñeca abierta (cracked) si |handCtrl| > 55: pierde palanca salvo compensación con Flop Wrist Press / King's Move
        cracked = -1;
        if (Math.abs(handCtrl) > 55) {
          cracked = handCtrl > 55 ? 0 : 1;
          crackedCount++;
          const compensated = activeManeuver && activeManeuver.by === cracked && (activeManeuver.id === 'flop_wrist_press' || activeManeuver.id === 'kings_move');
          if (!compensated) {
            const pen = 0.15 + 0.09 * Math.min(1, (Math.abs(handCtrl) - 55) / 45);
            const push = (cracked === 0 ? 1 : -1) * pen * 34;
            angle = clamp(angle + push, -90, 90);
          }
        }

        const drainBase = (0.032 + (tension / 100) * 0.038) * (isSupermatch ? 1.08 : 1.0);
        const mDrain = drainBase * 0.26;
        stamina[0] = clamp(stamina[0] - drainBase * (angle > 20 ? 1.25 : 0.92), 0.12, 1.0);
        stamina[1] = clamp(stamina[1] - drainBase * (angle < -20 ? 1.25 : 0.92), 0.12, 1.0);
        // Reservas musculares diferenciadas por estilo (+Bleeding en R1-R2 en Supermatch)
        for (let i = 0; i < 2; i++) {
          const losing = (i === 0 && angle > 20) || (i === 1 && angle < -20);
          const lf = losing ? 1.25 : 0.95;
          const st = styles[i];
          const gW = st === 'toproll' ? 1.35 : st === 'hook' ? 1.0 : 0.85;
          const wW = st === 'toproll' ? 1.3 : st === 'hook' ? 1.2 : 0.8;
          const bW = st === 'press' ? 1.45 : st === 'hook' ? 1.3 : 0.8;
          mus[i].grip = clamp(mus[i].grip - mDrain * gW * lf * (cracked === i ? 1.3 : 1), 0.05, 1.0);
          mus[i].wrist = clamp(mus[i].wrist - mDrain * wW * lf * (cracked === i ? 1.35 : 1), 0.05, 1.0);
          const bleedMult = (bleedingBy >= 0 && bleedingBy !== i) ? 1.24 : 1.0;
          const riserBicepMult = ((i === 0 && riser >= 20) || (i === 1 && riser <= -20)) ? 1.22 : 1.0;
          mus[i].bicep = clamp(mus[i].bicep - mDrain * bW * lf * bleedMult * riserBicepMult, 0.05, 1.0);
          // v1.9: Sobrecarga real de tendón por abuso de Side Pressure extremo
          const sideAbuse = (st === 'press' || (activeManeuver && activeManeuver.by === i && (activeManeuver.id === 'flop_wrist_press' || activeManeuver.id === 'press_transition')));
          if (sideAbuse && tension >= 66) {
            const tsAdd = (isSupermatch ? 4.2 : 2.5) * (1.15 - fighters[i].tendon * 0.04) * (tension / 85);
            tendonStrain[i] = clamp(tendonStrain[i] + tsAdd * cutTendonMult[i] * chronicElbowMult[i], 0, 100);
          } else if (tension >= 82 && losing) {
            tendonStrain[i] = clamp(tendonStrain[i] + (isSupermatch ? 1.5 : 0.8) * (1.15 - fighters[i].tendon * 0.04), 0, 100);
          }
        }
        // v2.2: fatiga de la mano libre del agarrador y posible suelta (falta WAF, tasa baja).
        for (let i = 0; i < 2; i++) {
          const effort = pacePlan[i] === 'allout' ? 1.18 : 0.90;
          freeHand[i] = clamp(freeHand[i] - (0.010 + (tension / 100) * 0.016) * effort * (isSupermatch ? 1.12 : 1), 0.22, 1);
          structural[i] = clamp(structural[i] + (0.55 + (tension / 100) * 0.85) * (pacePlan[i] === 'allout' ? 1.28 : 0.82) * boScale * 1.15, 0, 100);
        }
        let pegFoulThisTick = null;
        if (tick >= 1 && roundWinner === null) {
          for (const ci of (rng() < 0.5 ? [0, 1] : [1, 0])) {
            if (pegReleased[ci]) continue;
            const losing = (ci === 0 && angle > 25) || (ci === 1 && angle < -25);
            const relProb = opts.forcePegRelease === ci && roundNum === 1 ? 1.0
              : clamp(0.0016 + (1 - freeHand[ci]) * 0.006 + (losing ? 0.0022 : 0) + (bodyPos[ci] < 40 ? 0.0018 : 0) - fighters[ci].exp * 0.00025, 0.0006, 0.012);
            if (rng() < relProb) {
              pegReleased[ci] = true;
              pegFoulCount++;
              roundFouls[ci]++;
              med[ci].fouls++;
              totalFouls++;
              foulTypes[ci].peg_release++;
              if (roundFouls[ci] >= 2) {
                roundWinner = 1 - ci;
                roundMethod = 'Faltas (soltar el agarrador · 2.ª falta)';
                med[ci].foulRoundsLost++;
                steps.push(mkStep({ angle: round1(angle), event: 'foul_loss', foulBy: ci, foulType: 'peg_release',
                  note: '🚫 ¡2.ª falta de ' + fighters[ci].name + '! Suelta la mano libre del agarrador y pierde la ronda (WAF).' }));
                events.push({ type: 'foul_loss', round: roundNum, by: ci, foulType: 'peg_release', winner: roundWinner, text: 'Ronda ' + roundNum + ': 🚫 2.ª falta por soltar el agarrador de ' + fighters[ci].name + '.' });
                pegFoulThisTick = 'loss';
              } else {
                steps.push(mkStep({ angle: 0, event: 'foul_warn', foulBy: ci, foulType: 'peg_release',
                  note: '✊⚖️ ¡FALTA! ' + fighters[ci].name + ' suelta la mano libre del agarrador. Aviso oficial y reinicio.' }));
                events.push({ type: 'foul_warn', round: roundNum, by: ci, foulType: 'peg_release', text: 'Ronda ' + roundNum + ': ✊ Falta de ' + fighters[ci].name + ' por soltar el agarrador.' });
                angle = 0;
                pegFoulThisTick = 'warn';
              }
              break;
            }
          }
        }
        if (pegFoulThisTick === 'loss') break;
        if (pegFoulThisTick === 'warn') continue;

        gripFatigue[0] = clamp(gripFatigue[0] + (isSupermatch ? 0.018 : 0.008), 0, 0.75);
        gripFatigue[1] = clamp(gripFatigue[1] + (isSupermatch ? 0.018 : 0.008), 0, 0.75);

        for (let i = 0; i < 2; i++) {
          const losing = (i === 0 && angle > 28) || (i === 1 && angle < -28);
          const s = styles[i];
          const tendRes = (1.12 - fighters[i].tendon * 0.035) * boScale;
          med[i].bicepTendon = clamp(med[i].bicepTendon + (s === 'hook' ? 3.2 : 2.0) * (tension / 85) * tendRes * (losing ? 1.35 : 0.9), 0, 100);
          med[i].elbowStrain = clamp(med[i].elbowStrain + (s === 'press' ? 3.5 : 2.1) * (tension / 85) * tendRes * (losing ? 1.3 : 0.95) * chronicElbowMult[i] * cutTendonMult[i], 0, 100);
          med[i].wristPronator = clamp(med[i].wristPronator + (s === 'toproll' ? 3.2 : 2.0) * (tension / 85) * (strapped ? 1.22 : 1.0) * tendRes, 0, 100);
          const armBreak = (losing && Math.abs(angle) > 55) || (s === 'press' && tension > 82);
          med[i].humerusRisk = clamp(med[i].humerusRisk + (armBreak ? 4.4 : 0.9) * tendRes, 0, 100);
        }

        // v2.0: Resbalón involuntario por sudor (distinto del Slip táctico y del Slip intencionado ilegal)
        if (!strapped && tick >= 1 && Math.abs(angle) < 52 && (opts.forceSweatSlip || (sweat >= 42 && tension >= 58))) {
          const swProb = opts.forceSweatSlip ? 1.0 : clamp((sweat - 38) * 0.0048 + handDiffCm * 0.025, 0.02, 0.24);
          if (rng() < swProb) {
            roundSweatSlips++;
            sweatSlipCount++;
            angle = 0;
            if (roundSweatSlips >= 2 || sweat >= 82) {
              strapped = true;
              slipTriggered = true;
              strapCount++;
              steps.push(mkStep({
                angle: 0, strapped: true, tension: round1(tension),
                event: 'sweat_slip', sweatSlipStrap: true,
                note: '💧🪢 ¡RESBALÓN INVOLUNTARIO POR SUDOR (' + Math.round(sweat) + '%)! Tras varios resbalones, el árbitro impone Correa oficial obligatoria (Strap Match).'
              }));
              events.push({ type: 'sweat_slip', round: roundNum, strapped: true, text: 'Ronda ' + roundNum + ': 💧🪢 Resbalón involuntario por sudor → Correa obligatoria.' });
            } else {
              chalk = 85;
              sweat = clamp(sweat - 22, 10, 100);
              steps.push(mkStep({
                angle: 0, strapped: false, tension: round1(tension),
                event: 'sweat_slip', sweatSlipStrap: false,
                note: '💧 ¡RESBALÓN INVOLUNTARIO POR SUDOR! Manos húmedas' + (handDiffCm >= 1.2 ? ' y diferencia de tamaño de mano' : '') + ': se aplica tiza y el árbitro reinicia el agarre.'
              }));
              events.push({ type: 'sweat_slip', round: roundNum, strapped: false, text: 'Ronda ' + roundNum + ': 💧 Resbalón involuntario por sudor — tiza y reinicio arbitral.' });
            }
            continue;
          }
        }

        // v1.8: Slip táctico legal a Correa (|angle| < 25°, primeros ~3 s) si un toproller/pronador pierde el setup o queda atrapado
        if (!strapped && !slipTriggered && tick <= 3 && Math.abs(angle) < 25) {
          for (const ci of (rng() < 0.5 ? [0, 1] : [1, 0])) {
            const fc = fighters[ci], opp = fighters[1 - ci];
            const wantsStrap = styles[ci] === 'toproll' || (fc.pronation >= 64 && fc.grip <= opp.grip) || fingers[ci] < 35;
            const lostSetup = setupWinner === 1 - ci || fingers[ci] < 35;
            const prob = opts.forceTacticalSlip && roundNum === 1 ? 1.0 : (wantsStrap ? (lostSetup ? 0.28 : 0.14) : 0);
            if (prob > 0 && rng() < prob) {
              strapped = true;
              slipTriggered = true;
              tacticalSlipper = ci;
              strapCount++;
              tacticalSlipCount++;
              angle = 0;
              steps.push(mkStep({
                angle: 0, strapped: true, tension: round1(tension),
                event: 'tactical_slip', by: ci,
                note: '🔀 ¡SLIP TÁCTICO A CORREA de ' + fc.name + '! Suelta el agarre en zona neutra (sin falta) para reiniciar en Strap Match y explotar su pronación.'
              }));
              events.push({ type: 'tactical_slip', round: roundNum, by: ci, text: 'Ronda ' + roundNum + ': 🔀 Slip táctico a Correa de ' + fc.name + ' (Strap Match).' });
              break;
            }
          }
          if (tacticalSlipper >= 0 && steps[steps.length - 1] && steps[steps.length - 1].event === 'tactical_slip') continue;
        }

        // v1.6: Slip intencionado en posición perdedora (|angle| >= 50° en contra)
        if (!strapped && tick >= 1 && Math.abs(angle) >= 50 && Math.abs(angle) < 88) {
          const loser = angle > 0 ? 0 : 1;
          const tend = 0.03 + (styles[loser] === 'toproll' ? 0.035 : 0) + (Math.abs(angle) >= 70 ? 0.02 : 0) - fighters[loser].exp * 0.004;
          if (rng() < Math.max(0.01, tend)) {
            roundFouls[loser]++;
            med[loser].fouls++;
            totalFouls++;
            foulTypes[loser].intentional_slip++;
            const losingPos = Math.abs(angle) >= 55;
            const lost = losingPos || roundFouls[loser] >= 2;
            if (lost) {
              roundWinner = 1 - loser;
              if (losingPos) losingFoulAutoPins++;
              roundMethod = losingPos ? 'Falta en posición perdedora → Pin automático (Slip intencionado)' : 'Faltas (Slip intencionado · 2.ª falta)';
              med[loser].foulRoundsLost++;
              steps.push(mkStep({ angle: losingPos ? (roundWinner === 0 ? -90 : 90) : round1(angle), event: 'foul_loss', foulBy: loser, foulType: 'intentional_slip', autoPin: losingPos,
                note: losingPos
                  ? `⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO: ${fighters[loser].name} fuerza slip intencionado a ${Math.round(Math.abs(angle))}° de su pad. Ronda automática para ${fighters[roundWinner].name} (WAF/EvW).`
                  : `🚫 ¡SLIP INTENCIONADO de ${fighters[loser].name}! 2.ª falta: pierde la ronda.` }));
              events.push({ type: 'foul_loss', round: roundNum, by: loser, foulType: 'intentional_slip', winner: roundWinner, autoPin: losingPos, text: `Ronda ${roundNum}: ${losingPos ? '⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO' : '🚫 Slip intencionado (2.ª falta)'} de ${fighters[loser].name}.` });
              break;
            }
            steps.push(mkStep({ angle: 0, event: 'foul_warn', foulBy: loser, foulType: 'intentional_slip',
              note: `🪢⚖️ ¡SLIP INTENCIONADO de ${fighters[loser].name} yendo claramente perdiendo! El árbitro pita falta oficial (no hay correa gratis) y reinicia.` }));
            events.push({ type: 'foul_warn', round: roundNum, by: loser, foulType: 'intentional_slip', text: `Ronda ${roundNum}: ⚖️ Slip intencionado de ${fighters[loser].name} (+1 falta).` });
            angle = 0;
            continue;
          }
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
              stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
              event: 'strap',
              note: '🪢 ¡SLIP! Se sueltan las manos bajo máxima tensión. El árbitro ata la correa oficial (Strap Match).'
            });
            events.push({ type: 'strap', round: roundNum, text: `Ronda ${roundNum}: 🪢 ¡Slip! Se coloca la correa oficial.` });
            continue;
          }
        }

        // v1.6 + v2.1: Faltas oficiales WAF integradas con el desplazamiento excesivo del codo en el pad
        const shoulderFoulTrig = kmShoulderFoul || pressCommitFoulRisk;
        const shiftFoulIdx = elbowOverShift[0] && Math.abs(elbowPos[0]) >= 90 ? 0 : (elbowOverShift[1] && Math.abs(elbowPos[1]) >= 90 ? 1 : -1);
        const shiftFoulTrig = shiftFoulIdx >= 0 && rng() < (Math.abs(elbowPos[shiftFoulIdx]) >= 96 ? 0.34 : 0.18);
        const foulCandidate = shoulderFoulTrig && activeManeuver ? activeManeuver.by : (shiftFoulTrig ? shiftFoulIdx : (angle > 36 ? 0 : angle < -36 ? 1 : (rng() < 0.5 ? 0 : 1)));
        const fCand = fighters[foulCandidate];
        const foulBase = (styles[foulCandidate] === 'press' ? 0.065 : 0.035) + (Math.abs(angle) > 45 ? 0.045 : 0) - fCand.exp * 0.006;
        const candidateWouldElbowOff = !shoulderFoulTrig && !((foulCandidate === 0 && angle >= 55) || (foulCandidate === 1 && angle <= -55));
        const randomFoulProb = Math.max(0.012, foulBase) * (candidateWouldElbowOff ? 0.03 : 0.55);
        if ((shoulderFoulTrig || shiftFoulTrig || (tick >= 1 && Math.abs(angle) < 88 && rng() < randomFoulProb))) {
          if (!shoulderFoulTrig && (shiftFoulTrig || elbowOverShift[foulCandidate])) elbowFoulFromShift++;
          elbowPos[foulCandidate] = 0;
          const candLosingPos = (foulCandidate === 0 && angle >= 55) || (foulCandidate === 1 && angle <= -55);
          const fType = shoulderFoulTrig ? 'shoulder_below' : candLosingPos ? 'losing_foul' : 'elbow_off';
          const candWinning = (foulCandidate === 0 && angle < -10) || (foulCandidate === 1 && angle > 10);
          roundFouls[foulCandidate]++;
          med[foulCandidate].fouls++;
          totalFouls++;
          foulTypes[foulCandidate][fType]++;
          const FT = FOUL_TYPES[fType];
          if (candLosingPos) {
            roundWinner = 1 - foulCandidate;
            losingFoulAutoPins++;
            roundMethod = fType === 'shoulder_below'
              ? 'Falta en posición perdedora → Pin automático (hombro bajo)'
              : 'Falta en posición perdedora → Pin automático';
            med[foulCandidate].foulRoundsLost++;
            steps.push(mkStep({ angle: roundWinner === 0 ? -90 : 90, event: 'foul_loss', foulBy: foulCandidate, foulType: fType, autoPin: true,
              note: `⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO: ${fCand.name} comete ${FT.label.toLowerCase()} a ${Math.round(Math.abs(angle))}° de su pad. Ronda automática para ${fighters[roundWinner].name} (WAF/EvW).` }));
            events.push({ type: 'foul_loss', round: roundNum, by: foulCandidate, foulType: fType, winner: roundWinner, autoPin: true, text: `Ronda ${roundNum}: ⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO (${FT.label}) de ${fCand.name}.` });
            break;
          } else if (roundFouls[foulCandidate] >= 2) {
            roundWinner = 1 - foulCandidate;
            roundMethod = `Faltas (${FT.label} · 2.ª falta)`;
            med[foulCandidate].foulRoundsLost++;
            steps.push(mkStep({ angle: round1(angle), event: 'foul_loss', foulBy: foulCandidate, foulType: fType,
              note: `🚫 ¡2.ª falta (${FT.label}) de ${fCand.name}! El árbitro otorga la ronda a ${fighters[roundWinner].name}.` }));
            events.push({ type: 'foul_loss', round: roundNum, by: foulCandidate, foulType: fType, winner: roundWinner, text: `Ronda ${roundNum}: 🚫 2.ª falta (${FT.label}) de ${fCand.name}. Ronda perdida.` });
            break;
          } else if (runningFoulOn && fType === 'elbow_off' && candWinning) {
            runningFoulCount++;
            steps.push(mkStep({ angle: round1(angle), event: 'running_foul', foulBy: foulCandidate, foulType: fType,
              note: `⚡ RUNNING FOUL (sigue el pulso): ${fCand.name} comete falta leve de codo atacando. +1 falta (${roundFouls[foulCandidate]}/2), la ronda continúa.` }));
            events.push({ type: 'running_foul', round: roundNum, by: foulCandidate, foulType: fType, text: `Ronda ${roundNum}: ⚡ Running Foul de ${fCand.name} (sigue el pulso).` });
          } else {
            angle = 0;
            steps.push(mkStep({ angle: 0, event: 'foul_warn', foulBy: foulCandidate, foulType: fType,
              note: `⚖️ 1.ª falta de ${fCand.name}: ${FT.label}${fType === 'shoulder_below' ? ' (abuso del King\'s Move)' : ''}. Aviso oficial y reinicio al centro.` }));
            events.push({ type: 'foul_warn', round: roundNum, by: foulCandidate, foulType: fType, text: `Ronda ${roundNum}: ⚖️ ${FT.label} de ${fCand.name}. Aviso y reinicio.` });
            continue;
          }
        }

        // v2.1.1: Posición de rotura de brazo (hombro girado lejos de la mano + codo por detrás bajo torsión, ligada a 🦵 Posición y fatiga)
        for (let i = 0; i < 2; i++) {
          const trapped = (i === 0 && angle >= 60) || (i === 1 && angle <= -60);
          const posMisaligned = bodyPos[i] < 38; // hombro girado lejos de la mano y codo atrás
          const fatigued = stamina[i] < 0.52 || mus[i].bicep < 0.28 || mus[i].wrist < 0.28;
          const forcedHere = opts.forceArmBreak && i === (angle >= 0 ? 0 : 1);
          const fatigueLoad = clamp((1 - stamina[i]) * 0.7 + (Number(initState[i].fatigue) || 0) / 100 * 0.8 + elbowLoadInit[i] / 100 * 0.65, 0, 2.2);
          // La mayoría de los perdedores mantiene el hombro alineado; la torsión peligrosa es una excepción.
          const exposureProb = clamp((0.025 + (posMisaligned ? (40 - bodyPos[i]) * 0.0008 : 0) + fatigueLoad * 0.050) * (armBreakRisk[i] > 0 ? 0.45 : 1), 0.015, 0.20);
          if (forcedHere || (trapped && Math.abs(angle) < 89 && tension >= 60 && (posMisaligned || (fatigued && bodyPos[i] < 50)) && rng() < exposureProb)) {
            const add = 52 + Math.max(0, Math.abs(angle) - 60) * 0.30
              + (posMisaligned ? (40 - bodyPos[i]) * 0.22 : 0)
              + fatigueLoad * 9
              + (forcedHere ? 58 : 0);
            armBreakRisk[i] = clamp(armBreakRisk[i] + add, 0, 100);
            med[i].humerusRisk = clamp(med[i].humerusRisk + (4.2 + (posMisaligned ? 3.2 : 0)) * boScale, 0, 100);
            if (armBreakRisk[i] >= 58 && !dangerWarned[i]) {
              dangerWarned[i] = true;
              armBreakWarnings++;
              events.push({ type: 'arm_break_warn', round: roundNum, by: i, risk: Math.round(armBreakRisk[i]), text: 'Ronda ' + roundNum + ': 🦴 ¡Cuidado brazo! ' + fighters[i].name + ' gira el hombro lejos de la mano (torsión humeral ' + Math.round(armBreakRisk[i]) + '%).' });
            }
          } else {
            armBreakRisk[i] = clamp(armBreakRisk[i] - 14, 0, 100);
          }
        }

        // Tras el aviso, lo habitual es realinear el hombro; el resultado crítico (fractura o parada) es raro.
        const abCrit = armBreakRisk[0] >= 58 ? 0 : (armBreakRisk[1] >= 58 ? 1 : -1);
        if (abCrit >= 0 && (Math.abs(angle) >= 60 || opts.forceArmBreak)) {
          const fractureRoll = rng();
          const stressFill = clamp((1 - stamina[abCrit]), 0, 1);
          const fractureProb = clamp(0.018 + (bodyPos[abCrit] < 26 ? 0.004 : 0) + stressFill * 0.008
            + (Number(initState[abCrit].fatigue) || 0) / 100 * 0.016
            + (Number(initState[abCrit].damage) || 0) / 100 * 0.008
            + elbowLoadInit[abCrit] / 100 * 0.026, 0.016, 0.085);
          const isFracture = opts.forceArmBreak === 'fracture' ? true : (opts.forceArmBreak === 'tko' || opts.forceArmBreak === 'concede') ? false : (fractureRoll < fractureProb);
          if (isFracture) {
            roundWinner = 1 - abCrit;
            roundMethod = 'Parada médica (fractura de húmero)';
            matchStopReason = 'Parada médica';
            humerusFractureBy = abCrit;
            med[abCrit].humerusFracture = true;
            med[abCrit].humerusRisk = 100;
            med[abCrit].elbowStrain = clamp(med[abCrit].elbowStrain + 18, 0, 100);
            steps.push(mkStep({
              angle: abCrit === 0 ? 90 : -90, tension: 100,
              event: 'medical_stop', by: abCrit, humerusFracture: true,
              note: '🦴 ¡FRACTURA ESPIRAL DE HÚMERO! El brazo de ' + fighters[abCrit].name + ' cede bajo torsión con el hombro fuera de línea. El árbitro detiene el combate de inmediato.'
            }));
            events.push({ type: 'humerus_fracture', round: roundNum, by: abCrit, winner: roundWinner, text: 'Ronda ' + roundNum + ': 🦴 FRACTURA ESPIRAL DE HÚMERO de ' + fighters[abCrit].name + ' — Parada médica inmediata.' });
            break;
          }
          const outcomeRoll = rng();
          const stopProb = clamp(0.045 + (bodyPos[abCrit] < 20 ? 0.015 : 0) + (1 - stamina[abCrit]) * 0.025, 0.045, 0.09);
          const stopsMatch = outcomeRoll < stopProb;
          if (!opts.forceArmBreak && !stopsMatch && outcomeRoll < 0.88) {
            steps.push(mkStep({
              angle: round1(angle), strapped, tension: round1(tension), forceKgA: forceKg0, forceKgB: forceKg1,
              event: 'pull',
              note: '🦴 ¡Cuidado brazo! ' + fighters[abCrit].name + ' gira el hombro lejos de la mano (' + Math.round(armBreakRisk[abCrit]) + '%); el árbitro le ordena realinearse.'
            }));
            armBreakRisk[abCrit] = 30;
            bodyPos[abCrit] = clamp(bodyPos[abCrit] + 22, 8, 100);
            events.push({ type: 'arm_break_corrected', round: roundNum, by: abCrit, text: 'Ronda ' + roundNum + ': 🛡️ ' + fighters[abCrit].name + ' realinea el hombro tras el aviso «¡Cuidado brazo!».' });
          } else if (opts.forceArmBreak === 'tko' ? false : (opts.forceArmBreak === 'concede' ? true : !stopsMatch)) {
            roundWinner = 1 - abCrit;
            roundMethod = 'Cede pin (evita fractura)';
            safetyConcedeCount++;
            if (med[abCrit].humerusRisk >= 60) {
              med[abCrit].humerusRisk = clamp(med[abCrit].humerusRisk + 9, 0, 100);
              med[abCrit].elbowStrain = clamp(med[abCrit].elbowStrain + 6, 0, 100);
            }
            steps.push(mkStep({
              angle: abCrit === 0 ? 90 : -90, tension: round1(tension),
              event: 'safety_concede', winner: roundWinner, by: abCrit,
              note: '🦴 ¡Cuidado brazo! ' + fighters[abCrit].name + ' cede el pin voluntariamente por seguridad (evita fractura espiral de húmero · riesgo ' + Math.round(armBreakRisk[abCrit]) + '%).'
            }));
            events.push({ type: 'safety_concede', round: roundNum, by: abCrit, winner: roundWinner, text: 'Ronda ' + roundNum + ': 🛡️ ' + fighters[abCrit].name + ' cede el pin tras aviso «¡Cuidado brazo!».' });
            break;
          } else {
            roundWinner = 1 - abCrit;
            roundMethod = 'Parada médica (TKO)';
            matchStopReason = 'Parada médica';
            armBreakRefStops++;
            med[abCrit].humerusRisk = clamp(Math.max(med[abCrit].humerusRisk, 86), 0, 100);
            steps.push(mkStep({
              angle: abCrit === 0 ? 90 : -90, tension: 100,
              event: 'medical_stop', by: abCrit,
              note: '🛑 ¡CUIDADO BRAZO! PARADA DE SEGURIDAD (TKO): el árbitro detiene el pulso para evitar la fractura espiral de húmero de ' + fighters[abCrit].name + '.'
            }));
            events.push({ type: 'medical_stop', round: roundNum, by: abCrit, winner: roundWinner, text: 'Ronda ' + roundNum + ': 🛑 Parada de seguridad («¡Cuidado brazo!») para ' + fighters[abCrit].name + '.' });
            break;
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
            stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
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
            stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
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

        steps.push(mkStep({
          angle: round1(angle), strapped, tension: round1(tension),
          forceKgA: forceKg0, forceKgB: forceKg1,
          event: activeManeuver ? 'maneuver' : (stickyHitThisTick >= 0 ? 'sticky_point' : 'pull'),
          maneuver: activeManeuver,
          stickyPoint: stickyHitThisTick,
          note: maneuverNote || stickyNote || (armBreakRisk[0] >= 55 ? '🦴 ¡Cuidado brazo! ' + fighters[0].name + ' en posición de rotura (' + Math.round(armBreakRisk[0]) + '%) · ' + note : armBreakRisk[1] >= 55 ? '🦴 ¡Cuidado brazo! ' + fighters[1].name + ' en posición de rotura (' + Math.round(armBreakRisk[1]) + '%) · ' + note : note)
        }));
      }

      if (roundWinner === null) {
        roundWinner = angle <= 0 ? 0 : 1;
        roundMethod = strapped ? 'Pin tras guerra con correa' : 'Pin por agotamiento';
        const lastS = steps[steps.length - 1] || { forceKgA: 55, forceKgB: 55 };
        steps.push({
          tick: stepIdx + 1, angle: roundWinner === 0 ? -90 : 90, strapped, tension: round1(peakTension),
          forceKgA: lastS.forceKgA, forceKgB: lastS.forceKgB,
          stamina: [Math.round(avgStam(0) * 100), Math.round(avgStam(1) * 100)], muscles: musSnap(), pump: pumpNow(), handCtrl: round1(handCtrl), cracked: cracked >= 0 ? cracked : null, fouls: roundFouls.slice(),
          event: 'pin', winner: roundWinner,
          note: `💥 ¡PIN POR AGOTAMIENTO! ${fighters[roundWinner].name} remata una batalla épica.`
        });
        events.push({ type: 'pin', round: roundNum, winner: roundWinner, strapped, method: roundMethod, text: `Ronda ${roundNum}: 💥 ¡PIN por agotamiento de ${fighters[roundWinner].name}!` });
      }

      // v1.6: Revisión arbitral en Pins milimétricos y faltas al límite
      review = null;
      const isPinEnd = roundMethod.indexOf('Pin') >= 0;
      const isLosingFoulEnd = roundMethod.indexOf('posición perdedora') >= 0;
      const rvRoll = rng();
      const forced = opts.forceReview && roundNum === 1 && attempt === 0 ? opts.forceReview : null;
      const wantReview = forced ? true : (isPinEnd && !isFlashPin && rvRoll < 0.17) || (isLosingFoulEnd && rvRoll < 0.45);
      if (wantReview) {
        const vRoll = forced ? ({ pin_valid: 0.1, elbow_foul: 0.5, restart: 0.9 }[forced] != null ? { pin_valid: 0.1, elbow_foul: 0.5, restart: 0.9 }[forced] : rng()) : rng();
        const reviewEdge = Math.abs(elbowPos[roundWinner] || 0) >= 70;
        const elbowReviewEnd = forced === 'elbow_foul' ? 0.82 : (0.62 + (reviewEdge ? 0.20 : 0.05));
        const verdict = vRoll < 0.62 ? 'pin_valid' : vRoll < elbowReviewEnd ? 'elbow_foul' : vRoll < 0.82 ? 'pin_valid' : 'restart';
        review = {
          reason: isLosingFoulEnd ? 'Falta en posición perdedora al límite' : 'Pin milimétrico',
          verdict,
          text: REVIEW_TEXT[verdict],
          detail: verdict === 'pin_valid' ? 'Los árbitros confirman que el codo del ganador permaneció dentro del pad.'
            : verdict === 'elbow_foul' ? 'La revisión detecta el codo levantado del ganador en el instante del Pin.'
            : 'Las imágenes no son concluyentes: se repite el agarre con Referee\'s Grip.',
          originalWinner: roundWinner
        };
        reviewCount++;
      }
      roundAttempts[roundAttempts.length - 1].review = review;
      if (review && review.verdict === 'restart' && attempt < 2) {
        steps.push(mkStep({ angle: 0, event: 'review_restart', note: '🔄 Se repite el agarre de la ronda ' + roundNum + ' tras la revisión arbitral.' }));
        continue;
      }
      if (review && review.verdict === 'restart') { review.verdict = 'pin_valid'; review.text = REVIEW_TEXT.pin_valid; }
      if (review && review.verdict === 'elbow_foul' && isPinEnd) {
        const fw = roundWinner;
        roundFouls[fw]++;
        med[fw].fouls++;
        totalFouls++;
        foulTypes[fw].elbow_off++;
        review.foulBy = fw;
        if (roundFouls[fw] >= 2) {
          review.outcome = 'round_lost';
          roundWinner = 1 - fw;
          roundMethod = 'Revisión arbitral: falta de codo en el Pin (2.ª falta)';
          med[fw].foulRoundsLost++;
        } else {
          review.outcome = 'redo';
          steps.push(mkStep({ angle: 0, event: 'review_restart', foulBy: fw, foulType: 'elbow_off', note: `⚖️ Falta oficial a ${fighters[fw].name} tras la revisión. Se repite el agarre.` }));
          if (attempt < 2) continue;
        }
      } else if (review && review.verdict === 'elbow_foul') {
        review.verdict = 'pin_valid';
        review.text = '✅ Revisión arbitral: falta confirmada, la decisión se mantiene';
      }
      break;
      }
      if (roundWinner === null) { roundWinner = angle <= 0 ? 0 : 1; }

      const warScale = (steps.length >= 10 && peakTension >= 68) ? 1.65 : 1.18;
      const durSec = isFlashPin ? round1(0.6 + steps.length * 0.45 + rng() * 0.35) : round1(steps.length * warScale);
      const roundTag = (isFlashPin || durSec < 3.0) ? 'flash' : (durSec >= 18.0 || (steps.length >= 11 && peakTension >= 74)) ? 'war' : 'normal';
      if (isFlashPin && (!fastestFlashPin || durSec < fastestFlashPin.sec)) {
        fastestFlashPin = { sec: durSec, by: roundWinner, byName: fighters[roundWinner].name, vsName: fighters[1 - roundWinner].name };
      }

      if (stickyBy === roundWinner) stickyComebacks++;
      scores[roundWinner]++;
      // Revisión médica en vivo (sin spoilers) si algún brazo entra en zona crítica (>=74) o hay TKO médico
      let medCheck = null;
      const isTkoRound = roundMethod.indexOf('Parada médica') >= 0;
      const rVecAvg = [0, 1].map((i) => ({
        side: round1(rVec3DSum[i].side / Math.max(1, rVec3DSum[i].n)),
        back: round1(rVec3DSum[i].back / Math.max(1, rVec3DSum[i].n)),
        rise: round1(rVec3DSum[i].rise / Math.max(1, rVec3DSum[i].n))
      }));
      if (rVecAvg[roundWinner].side < rVecAvg[1 - roundWinner].side && (rVecAvg[roundWinner].back > rVecAvg[1 - roundWinner].back || rVecAvg[roundWinner].rise > rVecAvg[1 - roundWinner].rise)) {
        backDefeatedSideRounds++;
      }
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
        setup: roundSetup,
        bleedingBy,
        roundTag,
        freshnessStart,
        strapped,
        refGrip,
        medCheck,
        review,
        attempts: roundAttempts,
        musclesAfter: musSnap(),
        pumpAfter: pumpNow(),
        fingersAfter: [Math.round(fingers[0]), Math.round(fingers[1])],
        riserEnd: Math.round(riser),
        tendonStrainAfter: [Math.round(tendonStrain[0]), Math.round(tendonStrain[1])],
        stickyBy,
        stances: stances.slice(),
        bodyPosAfter: [Math.round(bodyPos[0]), Math.round(bodyPos[1])],
        vec3D: rVecAvg,
        elbowPosEnd: [Math.round(elbowPos[0]), Math.round(elbowPos[1])],
        structuralBeforeRest: [Math.round(structural[0]), Math.round(structural[1])],
        pumpBeforeRest: [Math.round(((mus[0].grip + mus[0].wrist) / 2) * 100), Math.round(((mus[1].grip + mus[1].wrist) / 2) * 100)],
        readCounter,
        sweatEnd: Math.round(sweat),
        roundSweatSlips,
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

      // v1.8: Fatiga residual real proporcional a duración y dureza en Supermatch (Flash Pin ~4-6% vs Guerra >18s ~18-32%)
      const baseRes = roundTag === 'flash' ? (0.04 + rng() * 0.02)
        : roundTag === 'war' ? (0.18 + Math.min(0.14, (durSec - 16) * 0.008 + (peakTension / 100) * 0.06))
        : (0.09 + Math.min(0.06, durSec * 0.004));
      for (let i = 0; i < 2; i++) {
        const bleedExtra = (bleedingBy >= 0 && bleedingBy !== i) ? 1.25 : (bleedingBy === i ? 0.82 : 1.0);
        const loseExtra = i !== roundWinner ? 1.12 : 0.94;
        const addRes = isSupermatch ? (baseRes * bleedExtra * loseExtra) : (baseRes * 0.55);
        residualFatigue[i] = clamp(residualFatigue[i] + addRes, 0, 0.68);
        const maxCap = clamp(1.0 - residualFatigue[i], 0.28, 0.98);
        const recov = isSupermatch ? (roundTag === 'war' ? 0.09 : 0.16) : 0.12;
        // v2.2: descanso entre rondas con recuperación diferencial.
        // El pump y la congestión del antebrazo bajan rápido; tendón, ligamento y codo recuperan despacio y se acumulan.
        const pumpRec = isSupermatch ? recov * 2.2 : recov * 1.8;
        const structRec = isSupermatch ? 0.05 : 0.07;
        const recoverUp = (cur, add) => {
          const next = cur + add;
          if (cur >= maxCap) return cur;
          return clamp(Math.min(next, maxCap), 0.08, 1);
        };
        mus[i].grip = recoverUp(mus[i].grip, pumpRec * 0.95);
        mus[i].wrist = recoverUp(mus[i].wrist, pumpRec * 0.90);
        mus[i].bicep = recoverUp(mus[i].bicep, recov * 1.05);
        freeHand[i] = clamp(freeHand[i] + (isSupermatch ? 0.42 : 0.30), 0.22, 1);
        structural[i] = clamp(structural[i] * (1 - structRec), 0, 100);
        stamina[i] = avgStam(i);
        freshness[i] = Math.round(maxCap * 100);
        pumpCarry[i] = mus[i].grip < 0.32 || mus[i].wrist < 0.32;
        // Sobrecarga de tendón apenas recupera en el descanso entre rondas
        tendonStrain[i] = clamp(tendonStrain[i] - (isSupermatch ? 3.0 : 4.2), 0, 100);
      }
      rounds[rounds.length - 1].freshnessAfter = freshness.slice();
      rounds[rounds.length - 1].residualAdded = round1(baseRes * 100);
      rounds[rounds.length - 1].reaction = reactionInfo;
      rounds[rounds.length - 1].pace = pacePlan.slice();
      rounds[rounds.length - 1].structuralAfter = [Math.round(structural[0]), Math.round(structural[1])];
      rounds[rounds.length - 1].freeHandAfter = [Math.round(freeHand[0] * 100), Math.round(freeHand[1] * 100)];
      if (roundNum <= 2) roundWinsByPhase.early[roundWinner]++;
      else roundWinsByPhase.late[roundWinner]++;
      if (scores[0] < pinsToWin && scores[1] < pinsToWin && matchStopReason !== 'Parada médica') {
        const restSec = bestOf >= 5 ? 45 : 30;
        restLog.push({
          afterRound: roundNum,
          restSec,
          pumpAfter: [Math.round(((mus[0].grip + mus[0].wrist) / 2) * 100), Math.round(((mus[1].grip + mus[1].wrist) / 2) * 100)],
          structuralAfter: [Math.round(structural[0]), Math.round(structural[1])],
          tendonAfter: [Math.round(tendonStrain[0]), Math.round(tendonStrain[1])],
          freeHandAfter: [Math.round(freeHand[0] * 100), Math.round(freeHand[1] * 100)]
        });
      }

      if (matchStopReason === 'Parada médica') {
        winner = roundWinner;
        method = humerusFractureBy >= 0 ? 'Parada médica (fractura de húmero)' : 'Parada médica (TKO)';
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

      const hasFracture = humerusFractureBy === i;
      const chronicBonus = elbowLoadInit[i] * 0.22;
      const injuries = [];
      if (hasFracture) injuries.push({ zone: 'Húmero (fractura espiral)', level: 'grave', text: '🦴 Fractura espiral de húmero por posición de rotura bajo torsión (baja de larga duración)' });
      else if (humerus >= 78) injuries.push({ zone: 'Húmero', level: 'grave', text: 'Sobrecarga espiral de húmero (posición de ruptura)' });
      else if (humerus >= 55) injuries.push({ zone: 'Húmero', level: 'moderada', text: 'Torsión humeral alta bajo presión lateral' });
      if (bicep >= 75) injuries.push({ zone: 'Tendón del bíceps', level: 'grave', text: 'Microdesgarro / tendinitis aguda del bíceps distal' });
      else if (bicep >= 50) injuries.push({ zone: 'Tendón del bíceps', level: 'moderada', text: 'Sobrecarga en el tendón del bíceps' });
      if (elbow + chronicBonus >= 74) injuries.push({ zone: 'Codo', level: 'grave', text: elbowLoadInit[i] >= 35 ? 'Epicondilitis / epitrocleitis aguda agravada por carga crónica de codo' : 'Epicondilitis medial aguda (codo de pulsista)' });
      else if (elbow + chronicBonus >= 48) injuries.push({ zone: 'Codo', level: 'moderada', text: elbowLoadInit[i] >= 35 ? 'Epitrocleitis / inflamación de codo por sobrecarga acumulada' : 'Inflamación articular de codo' });
      if (wrist >= 72) injuries.push({ zone: 'Muñeca y pronador', level: 'moderada', text: 'Distensión de pronador redondo y flexores de muñeca' });
      const tsEnd = Math.round(tendonStrain[i]);
      if (tsEnd + chronicBonus * 0.8 >= 76) injuries.push({ zone: 'Tendón braquiorradial / epitróclea', level: 'grave', text: 'Epitrocleitis aguda / rotura parcial de tendón de codo (carga crónica + tensión)' });
      else if (tsEnd + chronicBonus * 0.6 >= 54) injuries.push({ zone: 'Tendón braquiorradial / epitróclea', level: 'moderada', text: 'Tendinitis / sobrecarga de tendón en codo y braquiorradial' });
      if (m.cramps > 0) injuries.push({ zone: 'Antebrazo / corte de peso', level: 'leve', text: 'Calambres por deshidratación de corte de peso (' + m.cramps + '×)' });
      const pecEnd = Math.round(pecStrain[i]);
      if (pecEnd >= 72) injuries.push({ zone: 'Hombro / Pectoral', level: 'grave', text: 'Rotura fibrilar de pectoral / lesión aguda de hombro por pérdida de posición' });
      else if (pecEnd >= 45) injuries.push({ zone: 'Hombro / Pectoral', level: 'moderada', text: 'Distensión de hombro / pectoral por brazo estirado fuera de posición' });

      let suspensionDays = 0;
      if (hasFracture) suspensionDays = 120 + Math.round(rng() * 60); // 4 a 6 meses reales
      else if (matchStopReason === 'Parada médica' && i !== winner) suspensionDays = 35 + Math.round(rng() * 15);
      else if (matchStopReason === 'Parada de seguridad (brazo)' && i !== winner) suspensionDays = 10 + Math.round(rng() * 8);
      else if (humerus >= 82 || bicep >= 82 || elbow + chronicBonus >= 82 || tsEnd >= 78 || pecEnd >= 72) suspensionDays = 18 + Math.round(Math.max(0, Math.max(overall, tsEnd, pecEnd) - 58) * 0.45);
      else if (overall >= 66 || tsEnd >= 55 || pecEnd >= 45) suspensionDays = 7 + Math.round(Math.max(0, Math.max(overall - 66, tsEnd - 55, pecEnd - 45)) * 0.45);
      else if (overall >= 56 && i !== winner) suspensionDays = 3 + Math.round((overall - 56) * 0.35);
      suspensionDays = clamp(suspensionDays, 0, hasFracture ? 180 : 60);

      let status = 'Apto';
      if (hasFracture) status = 'Fractura de húmero (baja larga)';
      else if (suspensionDays >= 21) status = 'Baja médica grave';
      else if (suspensionDays >= 7) status = 'Baja médica moderada';
      else if (suspensionDays > 0) status = 'Reposo preventivo';

      return {
        bicepTendon: bicep, elbowStrain: elbow, wristPronator: wrist, humerusRisk: humerus,
        overallStress: overall, peakForceKg: round1(m.peakForceKg), fouls: m.fouls,
        staminaEnd: Math.round(avgStam(i) * 100), musclesEnd: musSnap()[i], forearmPump: pumpNow()[i],
        fingersEnd: (rounds.length && rounds[rounds.length - 1].fingersAfter) ? rounds[rounds.length - 1].fingersAfter[i] : 100, tendonStrainEnd: tsEnd,
        pecStrainEnd: pecEnd, bodyPosEnd: (rounds.length && rounds[rounds.length - 1].bodyPosAfter) ? rounds[rounds.length - 1].bodyPosAfter[i] : 85,
        humerusFracture: !!m.humerusFracture, cramps: m.cramps || 0, elbowLoadGain: round1((elbow * 0.16) + (tsEnd * 0.10) + (hasFracture ? 18 : 0)), weighInKg: fighters[i].weighInKg, weightCutKg: fighters[i].weightCutKg,
        weightCutKg: fighters[i].weightCutKg, weightCutPct: fighters[i].weightCutPct, weighInKg: fighters[i].weighInKg,
        elbowLoadBefore: elbowLoadInit[i],
        foulTypes: Object.assign({}, foulTypes[i]), injuries, suspensionDays, status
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
      runningFoul: runningFoulOn,
      runningFoulCount,
      reviewCount,
      crackedCount,
      styleSwitches,
      setupWins,
      tacticalSlipCount,
      pressTransitionCount,
      armBreakWarnings,
      safetyConcedeCount,
      armBreakRefStops,
      humerusFractureBy,
      elbowFoulFromShift,
      elbowShiftEvents,
      weightCutCrampEvents,
      backDefeatedSideRounds,
      vec3D: {
        avg: [0, 1].map((i) => ({
          side: round1(vec3DSum[i].side / Math.max(1, vec3DSum[i].n)),
          back: round1(vec3DSum[i].back / Math.max(1, vec3DSum[i].n)),
          rise: round1(vec3DSum[i].rise / Math.max(1, vec3DSum[i].n))
        })),
        peak: [0, 1].map((i) => ({
          side: round1(vec3DPeak[i].side),
          back: round1(vec3DPeak[i].back),
          rise: round1(vec3DPeak[i].rise)
        }))
      },
      freshnessEnd: freshness.slice(),
      bleedingSpecialist,
      fingerOpenEvents,
      riserWins,
      stickyPointCount,
      stickyComebacks,
      losingFoulAutoPins,
      tendonStrainEnd: [Math.round(tendonStrain[0]), Math.round(tendonStrain[1])],
      posLostEvents,
      pecStrainEnd: [Math.round(pecStrain[0]), Math.round(pecStrain[1])],
      readCounterCount,
      readAdaptSwitches,
      sweatSlipCount,
      pegFoulCount,
      reactionWins,
      pacePlan: pacePlan.slice(),
      paceLabels: [fighters[0].paceLabel, fighters[1].paceLabel],
      restLog,
      roundWinsByPhase,
      structuralEnd: [Math.round(structural[0]), Math.round(structural[1])],
      freeHandEnd: [Math.round(freeHand[0] * 100), Math.round(freeHand[1] * 100)],
      reactionMs: [fighters[0].reactionMs, fighters[1].reactionMs],
      pegGrip: [fighters[0].pegGrip, fighters[1].pegGrip],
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
    LIMITS, WAF_DIVISIONS, STYLES, STANCES, MANEUVERS, FOUL_TYPES, VECTOR_WEIGHTS,
    weightDivisionId, weightClass, matchesDivision, autoWeighIn,
    estimateAnthro, normalize, armFactor, domLabel, winOdds, simulateMatch, simulateBatch
  };
});
