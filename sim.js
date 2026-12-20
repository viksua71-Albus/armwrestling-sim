/* Armwrestling Sim v1.0 — Motor biomecánico, técnicas de pulsos y telemetría médica.
   Estilos: Toproll (palanca y pronación), Hook (agarre interior y bíceps), Press (hombro y tríceps).
   Reglas oficiales: correa (strap match), faltas de codo (2.ª falta = pérdida de ronda), formatos Bo1/Bo3/Bo5, brazo derecho e izquierdo. */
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

  const STYLES = {
    toproll: { id: 'toproll', label: 'Toproll', icon: '🌀', short: 'Palanca y pronación' },
    hook: { id: 'hook', label: 'Hook', icon: '🪝', short: 'Agarre interior y bíceps' },
    press: { id: 'press', label: 'Press', icon: '💥', short: 'Empuje de hombro y tríceps' }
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

  // Antropometría automática de pulsos a partir de sexo, edad, altura, peso y grasa corporal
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

    // Antebrazo (cm): muy ligado a masa magra y fuerza de agarre
    const forearmCm = round1(clamp((18.5 + Math.pow(leanKg, 0.48) * 1.62 + (grip - 5) * 0.35) * sexF, 22, 48));
    // Bíceps (cm)
    const bicepCm = round1(clamp((20.0 + Math.pow(leanKg, 0.51) * 1.98 + (tendon - 5) * 0.32 + (bf - 16) * 0.09) * sexF, 24, 56));
    // Muñeca (cm): estructura ósea (altura + peso)
    const wristCm = round1(clamp((11.2 + (h - 150) * 0.045 + Math.pow(w, 0.34) * 1.25) * (sex === 'F' ? 0.91 : 1.0), 13.5, 25));
    // Palanca / longitud de antebrazo (codo a nudillos, cm)
    const leverCm = round1(clamp(h * 0.162 + (sex === 'F' ? -0.6 : 0.4), 21.5, 38));
    // Tamaño de mano (cm)
    const handCm = round1(clamp(h * 0.106 + (wristCm - 17) * 0.18 + (sex === 'F' ? -0.5 : 0.2), 15.0, 25.5));

    return { forearmCm, bicepCm, wristCm, leverCm, handCm, leanKg: round1(leanKg), ageTendonBonus: round1(ageTendonBonus) };
  }

  function weightClass(w) {
    if (w <= 65) return 'Peso Pluma (≤65 kg)';
    if (w <= 75) return 'Peso Ligero (≤75 kg)';
    if (w <= 85) return 'Peso Wélter (≤85 kg)';
    if (w <= 95) return 'Peso Medio (≤95 kg)';
    if (w <= 105) return 'Peso Semipesado (≤105 kg)';
    if (w <= 115) return 'Peso Pesado (≤115 kg)';
    return 'Superpesado (+115 kg)';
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
    d.dom = d.dom === 'I' ? 'I' : 'D';
    d.skin = Math.round(clamp(Number(d.skin != null ? d.skin : 2), LIMITS.skin[0], LIMITS.skin[1]));

    const anthro = estimateAnthro(d);
    d.anthro = anthro;
    d.forearmCm = anthro.forearmCm;
    d.bicepCm = anthro.bicepCm;
    d.wristCm = anthro.wristCm;
    d.leverCm = anthro.leverCm;
    d.handCm = anthro.handCm;
    d.weightClass = weightClass(d.weight);

    // Puntuaciones biomecánicas derivadas (0–100 aprox.)
    const sexPower = d.sex === 'F' ? 0.78 : 1.0;
    const ageFactor = d.age <= 34 ? 1.0 : Math.max(0.84, 1 - (d.age - 34) * 0.0055);
    const baseMass = Math.pow(anthro.leanKg / 68, 0.72) * sexPower * ageFactor;
    const expMult = 0.90 + d.exp * 0.045;

    d.pronation = round1(clamp((42 + anthro.leverCm * 0.95 + anthro.handCm * 1.15 + d.grip * 3.1) * baseMass * expMult, 25, 130));
    d.cupping = round1(clamp((40 + anthro.forearmCm * 1.35 + anthro.wristCm * 1.45 + d.grip * 2.8) * baseMass * expMult, 25, 130));
    d.backPressure = round1(clamp((42 + anthro.bicepCm * 1.18 + d.tendon * 3.4) * baseMass * expMult, 25, 135));
    d.sidePressure = round1(clamp((38 + anthro.bicepCm * 0.95 + d.tendon * 3.0 + (d.weight / 100) * 14) * baseMass * expMult, 25, 135));

    // Afinidad natural por estilo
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

  function armFactor(f, arm) {
    // Brazo no dominante tiene ~8% menos pico de fuerza salvo experiencia alta
    if (f.dom === arm) return 1.0;
    return 0.91 + f.exp * 0.01;
  }

  function winOdds(rawA, rawB, arm) {
    const a = normalize(rawA), b = normalize(rawB);
    const armKey = arm === 'I' ? 'I' : 'D';
    const pa = a.overallPower * armFactor(a, armKey);
    const pb = b.overallPower * armFactor(b, armKey);
    const diff = (pa - pb) / 14;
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

  // Ventaja táctica piedra-papel-tijera en pulsos
  function styleBonus(sA, sB) {
    if (sA === sB) return 0;
    if ((sA === 'toproll' && sB === 'hook') || (sA === 'hook' && sB === 'press') || (sA === 'press' && sB === 'toproll')) return 0.075;
    return -0.075;
  }

  function simulateMatch(rawA, rawB, opts) {
    opts = opts || {};
    const arm = opts.arm === 'I' ? 'I' : 'D';
    const bestOf = opts.bestOf === 1 ? 1 : opts.bestOf === 5 ? 5 : 3;
    const pinsToWin = Math.ceil(bestOf / 2);
    const rng = makeRng(opts.seed);

    const fighters = [normalize(rawA), normalize(rawB)];
    const initState = [opts.stateA || {}, opts.stateB || {}];

    const stamina = [
      clamp(1.0 - (Number(initState[0].fatigue) || 0) * 0.004, 0.55, 1.0),
      clamp(1.0 - (Number(initState[1].fatigue) || 0) * 0.004, 0.55, 1.0)
    ];

    const med = [
      { bicepTendon: 0, elbowStrain: 0, wristPronator: 0, humerusRisk: 0, fouls: 0, foulRoundsLost: 0, peakForceKg: 0 },
      { bicepTendon: 0, elbowStrain: 0, wristPronator: 0, humerusRisk: 0, fouls: 0, foulRoundsLost: 0, peakForceKg: 0 }
    ];

    const scores = [0, 0];
    const rounds = [];
    const events = [];
    let strapCount = 0;
    let totalFouls = 0;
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
      let angle = 0; // -90 = Pin A (Rojo gana), +90 = Pin B (Azul gana)
      let roundWinner = null;
      let roundMethod = 'Pin';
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

      const powerBase = [
        fighters[0].overallPower * armFactor(fighters[0], arm) * (1 + styleBonus(styles[0], styles[1])),
        fighters[1].overallPower * armFactor(fighters[1], arm) * (1 + styleBonus(styles[1], styles[0]))
      ];

      // Simulación paso a paso del pulso (hasta 18 fases por ronda)
      for (let tick = 0; tick < 18 && roundWinner === null; tick++) {
        stepIdx++;
        const eff0 = powerBase[0] * (0.48 + 0.52 * stamina[0]) * (0.88 + rng() * 0.24) * (strapped ? 1.05 : 1.0);
        const eff1 = powerBase[1] * (0.48 + 0.52 * stamina[1]) * (0.88 + rng() * 0.24) * (strapped ? 1.05 : 1.0);

        const totalEff = eff0 + eff1;
        const tension = clamp((Math.min(eff0, eff1) / Math.max(1, Math.max(eff0, eff1))) * 100, 25, 100);
        if (tension > peakTension) peakTension = tension;

        const forceKg0 = round1(eff0 * 0.68);
        const forceKg1 = round1(eff1 * 0.68);
        if (forceKg0 > med[0].peakForceKg) med[0].peakForceKg = forceKg0;
        if (forceKg1 > med[1].peakForceKg) med[1].peakForceKg = forceKg1;

        // Desplazamiento angular (- hacia Pin Rojo / gana A, + hacia Pin Azul / gana B)
        const diffRatio = (eff1 - eff0) / Math.max(20, totalEff);
        const delta = diffRatio * 88 + (rng() - 0.5) * 14;
        angle = clamp(angle + delta, -90, 90);

        // Desgaste de resistencia y acumulación médica por fase
        const drainBase = 0.032 + (tension / 100) * 0.038;
        stamina[0] = clamp(stamina[0] - drainBase * (angle > 20 ? 1.25 : 0.92), 0.12, 1.0);
        stamina[1] = clamp(stamina[1] - drainBase * (angle < -20 ? 1.25 : 0.92), 0.12, 1.0);

        const boScale = bestOf === 5 ? 0.52 : bestOf === 3 ? 0.68 : 0.95;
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

        // Posible Slip → Correa oficial (solo si no están atados todavía)
        if (!strapped && !slipTriggered && tick >= 2 && tick <= 8 && tension > 68 && Math.abs(angle) < 48) {
          const slipProb = (styles[0] === 'toproll' || styles[1] === 'toproll') ? 0.22 : 0.11;
          if (rng() < slipProb) {
            strapped = true;
            slipTriggered = true;
            strapCount++;
            angle = 0;
            steps.push({
              tick: stepIdx, angle: 0, strapped: true, tension: round1(tension),
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'strap',
              note: '🪢 ¡SLIP! Se sueltan las manos bajo máxima tensión. El árbitro ata la correa oficial (Strap Match).'
            });
            events.push({ type: 'strap', round: roundNum, text: `Ronda ${roundNum}: 🪢 ¡Slip! Las manos se separan y se coloca la correa oficial.` });
            continue;
          }
        }

        // Posible Falta de codo (más probable si está sufriendo, usa Press o tiene poca experiencia)
        const foulCandidate = angle > 36 ? 0 : angle < -36 ? 1 : (rng() < 0.5 ? 0 : 1);
        const fCand = fighters[foulCandidate];
        const foulBase = (styles[foulCandidate] === 'press' ? 0.065 : 0.035) + (Math.abs(angle) > 45 ? 0.045 : 0) - fCand.exp * 0.006;
        if (tick >= 1 && Math.abs(angle) < 88 && rng() < Math.max(0.012, foulBase)) {
          roundFouls[foulCandidate]++;
          med[foulCandidate].fouls++;
          totalFouls++;
          if (roundFouls[foulCandidate] >= 2) {
            roundWinner = 1 - foulCandidate;
            roundMethod = 'Faltas de codo (2.ª falta)';
            med[foulCandidate].foulRoundsLost++;
            steps.push({
              tick: stepIdx, angle: round1(angle), strapped, tension: round1(tension),
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'foul_loss', foulBy: foulCandidate,
              note: `🚫 ¡2.ª falta de codo de ${fCand.name}! El árbitro otorga la ronda a ${fighters[roundWinner].name}.`
            });
            events.push({
              type: 'foul_loss', round: roundNum, by: foulCandidate, winner: roundWinner,
              text: `Ronda ${roundNum}: 🚫 2.ª falta de codo de ${fCand.name}. Ronda perdida por falta.`
            });
            break;
          } else {
            angle = 0;
            steps.push({
              tick: stepIdx, angle: 0, strapped, tension: round1(tension),
              stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
              event: 'foul_warn', foulBy: foulCandidate,
              note: `⚖️ 1.ª falta de codo de ${fCand.name} (codo levantado). Aviso oficial y reinicio al centro.`
            });
            events.push({
              type: 'foul_warn', round: roundNum, by: foulCandidate,
              text: `Ronda ${roundNum}: ⚖️ Falta de codo de ${fCand.name}. Aviso y reinicio.`
            });
            continue;
          }
        }

        // Comprobar parada médica por riesgo extremo de húmero (muy poco frecuente pero realista)
        const critIdx = med[0].humerusRisk >= 96 ? 0 : med[1].humerusRisk >= 96 ? 1 : -1;
        if (critIdx >= 0 && Math.abs(angle) > 55) {
          roundWinner = 1 - critIdx;
          roundMethod = 'Parada médica (posición de húmero)';
          matchStopReason = 'Parada médica';
          steps.push({
            tick: stepIdx, angle: critIdx === 0 ? 90 : -90, strapped, tension: 100,
            stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
            event: 'medical_stop', by: critIdx,
            note: `🛑 ¡PARADA MÉDICA! Posición peligrosa de húmero para ${fighters[critIdx].name}. El árbitro detiene el pulso.`
          });
          events.push({
            type: 'medical_stop', round: roundNum, by: critIdx, winner: roundWinner,
            text: `Ronda ${roundNum}: 🛑 Parada médica por riesgo de húmero de ${fighters[critIdx].name}.`
          });
          break;
        }

        // Comprobar Pin (-90° = gana A, +90° = gana B)
        if (angle <= -90 || angle >= 90) {
          roundWinner = angle <= -90 ? 0 : 1;
          roundMethod = strapped ? 'Pin con correa' : 'Pin limpio';
          steps.push({
            tick: stepIdx, angle: roundWinner === 0 ? -90 : 90, strapped, tension: round1(tension),
            stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
            event: 'pin', winner: roundWinner,
            note: `💥 ¡PIN! ${fighters[roundWinner].name} lleva el brazo de ${fighters[1 - roundWinner].name} a la almohadilla (${roundMethod}).`
          });
          events.push({
            type: 'pin', round: roundNum, winner: roundWinner, strapped, method: roundMethod,
            text: `Ronda ${roundNum}: 💥 ¡PIN de ${fighters[roundWinner].name}! (${roundMethod})`
          });
          break;
        }

        // Paso normal de forcejeo
        let note = 'Guerra en el centro de la mesa.';
        if (Math.abs(angle) < 15) note = 'Bloqueo total en el centro: máxima tensión en muñecas y pronadores.';
        else if (angle < -55) note = `${fighters[0].name} roza la almohadilla de pin con su ${STYLES[styles[0]].label}.`;
        else if (angle > 55) note = `${fighters[1].name} empuja al límite buscando el pin con ${STYLES[styles[1]].label}.`;
        else if (angle < -15) note = `${fighters[0].name} gana ángulo y domina la pronación (${Math.round(Math.abs(angle))}°).`;
        else note = `${fighters[1].name} impone presión lateral y abre el brazo rival (${Math.round(Math.abs(angle))}°).`;

        steps.push({
          tick: stepIdx, angle: round1(angle), strapped, tension: round1(tension),
          stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
          event: 'pull', note
        });
      }

      // Si pasaron los 18 ticks sin pin (guerra extrema), decide el ángulo final
      if (roundWinner === null) {
        roundWinner = angle <= 0 ? 0 : 1;
        roundMethod = strapped ? 'Pin tras guerra con correa' : 'Pin por agotamiento';
        steps.push({
          tick: stepIdx + 1, angle: roundWinner === 0 ? -90 : 90, strapped, tension: round1(peakTension),
          stamina: [Math.round(stamina[0] * 100), Math.round(stamina[1] * 100)],
          event: 'pin', winner: roundWinner,
          note: `💥 ¡PIN POR AGOTAMIENTO! ${fighters[roundWinner].name} remata una batalla épica.`
        });
        events.push({
          type: 'pin', round: roundNum, winner: roundWinner, strapped, method: roundMethod,
          text: `Ronda ${roundNum}: 💥 ¡PIN por agotamiento de ${fighters[roundWinner].name}!`
        });
      }

      scores[roundWinner]++;
      rounds.push({
        round: roundNum,
        styles,
        strapped,
        fouls: roundFouls.slice(),
        winner: roundWinner,
        method: roundMethod,
        peakTension: round1(peakTension),
        durationSec: round1(steps.length * 1.15),
        steps,
        strainSnap: [
          round1((med[0].bicepTendon + med[0].elbowStrain + med[0].wristPronator + med[0].humerusRisk) / 4),
          round1((med[1].bicepTendon + med[1].elbowStrain + med[1].wristPronator + med[1].humerusRisk) / 4)
        ]
      });

      // Recuperación parcial entre rondas
      stamina[0] = clamp(stamina[0] + 0.16, 0.25, 0.95);
      stamina[1] = clamp(stamina[1] + 0.16, 0.25, 0.95);

      if (matchStopReason === 'Parada médica') {
        winner = roundWinner;
        method = 'Parada médica';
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
      if (scores[winner] === pinsToWin && scores[1 - winner] === 0 && bestOf >= 3) {
        method = strapCount > 0 ? 'Barrida limpia (con correa)' : 'Barrida limpia (Pin)';
      } else if (rounds[rounds.length - 1] && rounds[rounds.length - 1].method.includes('Faltas')) {
        method = 'Victoria por faltas de codo';
      } else {
        method = strapCount > 0 ? 'Pin (con correa)' : 'Pin';
      }
    }

    // Telemetría médica final y cálculo de días de baja realistas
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
        bicepTendon: bicep,
        elbowStrain: elbow,
        wristPronator: wrist,
        humerusRisk: humerus,
        overallStress: overall,
        peakForceKg: round1(m.peakForceKg),
        fouls: m.fouls,
        staminaEnd: Math.round(stamina[i] * 100),
        injuries,
        suspensionDays,
        status
      };
    });

    const summary = {
      arm,
      armLabel: arm === 'I' ? 'Brazo izquierdo' : 'Brazo derecho',
      bestOf,
      pinsToWin,
      scores: scores.slice(),
      winner,
      winnerName: fighters[winner].name,
      loser: 1 - winner,
      loserName: fighters[1 - winner].name,
      method,
      totalRounds: rounds.length,
      strapCount,
      totalFouls,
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

  return {
    LIMITS,
    STYLES,
    estimateAnthro,
    weightClass,
    normalize,
    winOdds,
    simulateMatch
  };
});
