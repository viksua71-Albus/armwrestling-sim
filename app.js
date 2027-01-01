/* Armwrestling Sim v1.0 — Controlador principal de interfaz, persistencia, torneos WAF, retransmisión y parte médico. */
(function (root) {
  'use strict';

  const DB = root.ADb;
  const SIM = root.ASim;
  const TBL = root.ATable;
  const FACES = root.AFaces;
  const AUDIO = root.AAudio;
  const BULK = root.ABulk;
  const CD = root.ACountdown;
  const ELO = root.AElo;
  const CAR = root.ACareer;
  const TRN = root.ATourney;
  const HOF = root.AHof;
  const PROF = root.AProfile;
  const BCAST = root.ABroadcast;
  const CMP = root.ACompare;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    view: 'tourney', // Pestaña inicial por defecto: Torneo
    profiles: [],
    fights: [],
    tourney: null,
    hof: { history: [], players: {}, challenges: [] },
    elo: {},
    h2h: {},
    reigningBelt: null,
    records: null,
    medSusp: {},
    libDivFilter: 'all',
    openProfileName: null,
    lastSim100Ctx: null,
    countdown: null,
    nextEdition: 1,
    excludedNotice: [],
    // Filtros del cuadro
    searchQuery: '',
    finalPhaseOnly: false,
    // Combate actual en mesa
    activeMatch: null, // { res, profA, profB, context, tourneyMatchId, isAlbaChallenge, flatSteps, stepPtr, timer, playing }
    lastResult: null,  // { res, profA, profB, context }
    // Retransmisión automática
    broadcast: { active: false, queue: [] },
    // Pendiente tras modal Cara a Cara
    pendingLaunch: null,
    // Doble clic para limpiar baja médica
    pendingMedClearKey: null,
    // Control de campana de cuenta atrás
    cdBellRungFor: null
  };

  // ==================== UTILIDADES DE ESTADO ====================
  function getProfileById(id) {
    return state.profiles.find((p) => p.id === id) || null;
  }
  function getProfileByName(name) {
    const k = CAR.normName(name);
    return state.profiles.find((p) => CAR.normName(p.name) === k) || null;
  }
  function getAlbaProfile() {
    return state.profiles.find((p) => /\balba\b/i.test(String(p.name || '')))
      || state.profiles.find((p) => p.protected || CAR.isProtectedName(p.name))
      || null;
  }
  function sortedProfiles() {
    return state.profiles.slice().sort((a, b) => {
      if (!!a.protected !== !!b.protected) return a.protected ? -1 : 1;
      return a.name.localeCompare(b.name, 'es');
    });
  }

  async function saveMetaAll() {
    await Promise.all([
      DB.setMeta('tourney', state.tourney),
      DB.setMeta('hof', state.hof),
      DB.setMeta('elo', state.elo),
      DB.setMeta('h2h', state.h2h),
      DB.setMeta('reigningBelt', state.reigningBelt),
      DB.setMeta('records', state.records),
      DB.setMeta('medSusp', state.medSusp),
      DB.setMeta('countdown', state.countdown),
      DB.setMeta('nextEdition', state.nextEdition)
    ]);
  }

  async function saveProfile(p) {
    await DB.put('profiles', p);
  }

  async function loadAll() {
    try {
      const [profiles, fights, tourney, hof, elo, h2h, belt, records, medSusp, countdown, nextEd] = await Promise.all([
        DB.getAll('profiles'),
        DB.getAll('fights'),
        DB.getMeta('tourney'),
        DB.getMeta('hof'),
        DB.getMeta('elo'),
        DB.getMeta('h2h'),
        DB.getMeta('reigningBelt'),
        DB.getMeta('records'),
        DB.getMeta('medSusp'),
        DB.getMeta('countdown'),
        DB.getMeta('nextEdition')
      ]);
      state.profiles = (profiles || []).map((p) => {
        if (p.protected === undefined && CAR.isProtectedName(p.name)) p.protected = true;
        CAR.ensureCareer(p);
        return p;
      });
      state.fights = (fights || []).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      state.tourney = tourney || null;
      state.hof = hof && typeof hof === 'object' ? hof : { history: [], players: {}, challenges: [] };
      state.elo = elo && typeof elo === 'object' ? elo : {};
      state.h2h = h2h && typeof h2h === 'object' ? h2h : {};
      state.reigningBelt = belt || null;
      state.records = Object.assign(HOF.emptyRecords(), records || {});
      state.medSusp = medSusp && typeof medSusp === 'object' ? medSusp : {};
      state.countdown = countdown || null;
      state.nextEdition = Number(nextEd) >= 1 ? Number(nextEd) : ((state.hof.history ? state.hof.history.length : 0) + 1);
      const migration = HOF.migrateExhibitionBelt(state);
      if (migration.changed) {
        await saveMetaAll();
        await Promise.all(migration.fights.map((f) => DB.put('fights', f)));
        await Promise.all(migration.profiles.map((p) => saveProfile(p)));
      }
    } catch (e) {
      console.error('Error cargando IndexedDB:', e);
    }
  }


  async function syncHeal(nowMs) {
    const t = nowMs != null ? nowMs : Date.now();
    const changed = CAR.syncRealTimeHeal(state.profiles, t);
    if (changed.length) {
      await Promise.all(changed.map((p) => saveProfile(p)));
    }
    const dlg = $('#dlg-profile');
    if (dlg && dlg.open && state.openProfileName) {
      const p = getProfileByName(state.openProfileName);
      $('#profile-body').innerHTML = PROF.renderProfileModal({
        name: state.openProfileName, profile: p,
        eloMap: state.elo, hof: state.hof, h2h: state.h2h, medSusp: state.medSusp, fights: state.fights
      });
    }
    return changed.length;
  }

  function openCdOverlay() {
    const ov = $('#cd-fs-overlay');
    ov.classList.remove('hidden');
    $('#cd-fs-body').dataset.cdKey = '';
    renderCountdownUI();
  }
  function closeCdOverlay() {
    $('#cd-fs-overlay').classList.add('hidden');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  // ==================== NAVEGACIÓN ====================
  function setView(v) {
    state.view = v;
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + v));
    if (v === 'setup') renderSetup();
    if (v === 'fight') renderFightView();
    if (v === 'summary') renderSummaryView();
    if (v === 'career') renderCareerView();
    if (v === 'tourney') renderTourneyView();
    if (v === 'hof') renderHofView();
  }

  // ==================== COMPETIDORES (SETUP) ====================
  function updateAnthroPreview() {
    const raw = {
      sex: $('#f-sex').value,
      age: +$('#f-age').value,
      height: +$('#f-height').value,
      weight: +$('#f-weight').value,
      weighInKg: ($('#f-weighin') && $('#f-weighin').value !== '') ? +$('#f-weighin').value : undefined,
      bodyFat: +$('#f-bf').value,
      grip: +$('#f-grip').value,
      tendon: +$('#f-tendon').value,
      exp: +$('#f-exp').value,
      dom: $('#f-dom').value,
      domArm: $('#f-dom').value
    };
    const f = SIM.normalize(raw);
    const st = SIM.STYLES[f.preferredStyle];
    $('#anthro-preview').innerHTML = `
      <span>Antebrazo: <b>${f.forearmCm} cm</b></span>
      <span>Bíceps: <b>${f.bicepCm} cm</b></span>
      <span>Muñeca: <b>${f.wristCm} cm</b></span>
      <span>Palanca: <b>${f.leverCm} cm</b></span>
      <span>Mano: <b>${f.handCm} cm</b></span>
      <span>Estilo natural: <b>${st.icon} ${st.label}</b></span>
      <span>Cat.: <b>${esc(f.weightClass)}</b></span>
      <span>⚖️ Pesaje: <b>${f.weighInKg} kg${f.weightCutKg > 0 ? ` (-${f.weightCutKg} kg)` : ''}</b></span>
    `;
  }

  function renderSetup() {
    CAR.syncRealTimeHeal(state.profiles);
    const allList = sortedProfiles();
    const divId = state.libDivFilter || 'all';
    const list = allList.filter((p) => SIM.matchesDivision(p.weighInKg != null && isFinite(+p.weighInKg) && +p.weighInKg > 0 ? +p.weighInKg : p.weight, divId));
    $('#lib-count').textContent = divId === 'all' ? String(allList.length) : `${list.length}/${allList.length}`;
    const wrap = $('#lib-list');
    if (!list.length) {
      wrap.innerHTML = allList.length
        ? '<div class="empty-state muted">No hay competidores en esta categoría de peso WAF.</div>'
        : '<div class="empty-state muted">No hay competidores todavía. Crea uno a la derecha o usa <b>📥 Carga masiva</b>.</div>';
    } else {
      wrap.innerHTML = list.map((p) => {
        const f = SIM.normalize(p);
        const susp = CAR.getActiveSuspension(state.medSusp, p.name);
        const elo = ELO.getRating(state.elo, p.name);
        const st = SIM.STYLES[f.preferredStyle];
        return `<div class="lib-item ${p.protected ? 'protected' : ''}">
          <div class="lib-left">
            <div class="lib-av">${FACES.avatarSVG(p, -1)}</div>
            <div>
              <div>
                ${p.protected ? '<span class="badge gold">🔒 Protegido</span> ' : ''}
                <button type="button" class="link-fighter" data-profile-name="${esc(p.name)}">${esc(p.name)}</button>
                <span class="badge">ELO ${elo}</span>
                ${susp ? `<span class="badge danger">🏥 Baja ${susp.daysLeft}d</span>` : ''}
              </div>
              <div class="lib-meta">${f.height} cm · ${f.weight} kg · Antebr. ${f.forearmCm} cm · Palanca ${f.leverCm} cm · ${st.icon} ${st.label} · ${p.career ? `${p.career.wins || 0}-${p.career.losses || 0}` : '0-0'}</div>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn ghost small" type="button" data-edit-id="${esc(p.id)}">✏️</button>
            ${p.protected ? '' : `<button class="btn ghost small" type="button" data-del-id="${esc(p.id)}" title="Eliminar">🗑</button>`}
          </div>
        </div>`;
      }).join('');
    }

    // Selectores de combate individual
    const selA = $('#sel-corner-a'), selB = $('#sel-corner-b');
    const prevA = selA.value, prevB = selB.value;
    const optsHtml = allList.map((p) => {
      const susp = CAR.getActiveSuspension(state.medSusp, p.name);
      return `<option value="${esc(p.id)}">${p.protected ? '🔒 ' : ''}${esc(p.name)} (${p.weight} kg)${susp ? ' [BAJA ' + susp.daysLeft + 'd]' : ''}</option>`;
    }).join('');
    selA.innerHTML = optsHtml;
    selB.innerHTML = optsHtml;
    if (prevA && allList.some((p) => p.id === prevA)) selA.value = prevA;
    if (prevB && prevB !== selA.value && allList.some((p) => p.id === prevB)) selB.value = prevB;
    else if (allList.length >= 2) selB.value = (allList.find((p) => p.id !== selA.value) || allList[1]).id;
    updateAnthroPreview();
  }

  function clearFighterForm() {
    $('#f-id').value = '';
    $('#f-name').value = '';
    $('#f-sex').value = 'M';
    $('#f-age').value = 29;
    $('#f-height').value = 180;
    $('#f-weight').value = 85;
    if ($('#f-weighin')) $('#f-weighin').value = '';
    $('#f-bf').value = 17;
    $('#f-dom').value = 'D';
    $('#f-grip').value = 6;
    $('#f-tendon').value = 6;
    $('#f-exp').value = 3;
    $('#f-skin').value = 2;
    $('#form-title').textContent = '➕ Nuevo competidor';
    updateAnthroPreview();
  }

  function editFighter(id) {
    const p = getProfileById(id);
    if (!p) return;
    $('#f-id').value = p.id;
    $('#f-name').value = p.name;
    $('#f-sex').value = p.sex || 'M';
    $('#f-age').value = p.age || 29;
    $('#f-height').value = p.height || 180;
    $('#f-weight').value = p.weight || 85;
    if ($('#f-weighin')) $('#f-weighin').value = p.weighInKg != null ? p.weighInKg : '';
    $('#f-bf').value = p.bodyFat != null ? p.bodyFat : 17;
    $('#f-dom').value = p.domArm || p.dom || 'D';
    $('#f-grip').value = p.grip != null ? p.grip : 6;
    $('#f-tendon').value = p.tendon != null ? p.tendon : 6;
    $('#f-exp').value = p.exp != null ? p.exp : 3;
    $('#f-skin').value = p.skin != null ? p.skin : 2;
    $('#form-title').textContent = '✏️ Editar: ' + p.name;
    updateAnthroPreview();
  }

  // ==================== REGISTRO DE RESULTADO DE COMBATE ====================
  async function commitMatchOutcome(res, profA, profB, opts) {
    opts = opts || {};
    const s = res.summary;
    const isAlba = !!opts.isAlbaChallenge;
    const isTourney = !!opts.tourneyMatchId && !isAlba;

    // Actualizar carreras y bajas médicas permanentes en tiempo real
    CAR.applyMatchToProfile(profA, res, 0, state.medSusp);
    CAR.applyMatchToProfile(profB, res, 1, state.medSusp);
    await Promise.all([saveProfile(profA), saveProfile(profB)]);

    // Actualizar ELO y H2H
    ELO.updateElo(state.elo, profA.name, profB.name, s.winner, s.method, res.ts);
    HOF.updateH2H(state.h2h, profA.name, profB.name, s.winner, s.scores, s.method, s.arm);

    // Guardar en historial de combates
    const fightRec = {
      id: 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      ts: res.ts,
      nameA: profA.name,
      nameB: profB.name,
      fighterA: profA,
      fighterB: profB,
      winnerName: s.winnerName,
      scores: s.scores.slice(),
      method: s.method,
      arm: s.arm,
      context: isAlba ? ('Superpelea de exhibición vs 🔒 ' + profB.name + ' (no vale título)') : (opts.context || 'Combate individual'),
      ...(isAlba ? { isAlbaChallenge: true, exhibition: true } : {})
    };
    state.fights.unshift(fightRec);
    await DB.put('fights', fightRec);

    // Si es combate de torneo
    if (isTourney && state.tourney) {
      const stats = Object.assign({}, HOF.matchStats(res), { flashPinCount: s.flashPinCount || 0 });
      if (TRN.updateNightWear && s.medical) {
        TRN.updateNightWear(state.tourney, profA.id, s.medical[0], s.arm);
        TRN.updateNightWear(state.tourney, profB.id, s.medical[1], s.arm);
      }
      TRN.recordResult(state.tourney, opts.tourneyMatchId, s.winner, s.scores, s.method, stats);
      if (state.tourney.done && !state.tourney.recordedInHof) {
        state.tourney.recordedInHof = true;
        HOF.recordTournament(state.hof, state.tourney);
        const champP = getProfileById(state.tourney.champion);
        const runnerName = state.tourney.runnerUp ? (state.tourney.names[state.tourney.runnerUp] || '') : '';
        if (champP) {
          champP.career.titles = (champP.career.titles || 0) + 1;
          await saveProfile(champP);
          state.reigningBelt = HOF.updateBelt(state.reigningBelt, champP.name, runnerName, state.tourney.arm, state.tourney.edition);
        }
        state.nextEdition = Math.max(state.nextEdition, (state.hof.history.length || 0) + 1);
      }
    }

    // Superpelea de exhibición contra 🔒 Alba: no modifica cinturón, títulos ni defensas.
    if (isAlba && state.tourney) {
      const winnerName = s.winnerName;
      HOF.recordAlbaChallenge(state.hof, profA.name, profB.name, winnerName, s.arm, s.scores, s.method);
      state.tourney.albaChallenge = { winnerName, scores: s.scores.slice(), method: s.method, ts: Date.now(), exhibition: true };
    }

    state.records = HOF.updateRecords(state.records, { res, profiles: [profA, profB], belt: isAlba ? null : state.reigningBelt });
    state.lastResult = { res, profA, profB, context: isAlba ? fightRec.context : (opts.context || 'Pulso oficial') };
    await saveMetaAll();
  }

  // ==================== REPRODUCCIÓN EN MESA (COMBATE) ====================
  function buildFlatSteps(res) {
    const flat = [];
    const scores = [0, 0];
    const pushRefSequence = (r, isRegrip) => {
      flat.push({
        kind: 'ref_grip', refPhase: isRegrip ? 'ref_grip' : 'grip', round: r.round, styles: r.styles, angle: 0, strapped: false, tension: 24,
        foulBy: -1, pinWinner: -1, maneuver: null, scores: scores.slice(), roundTrace: [],
        text: isRegrip
          ? `⚖️ REFEREE'S GRIP — El árbitro impone el agarre oficial tras la infracción. ¡Prohibido moverse hasta el ¡GO!!`
          : `Ronda ${r.round} · 🤝 GRIP — ${res.fighters[0].name} (${SIM.STYLES[r.styles[0]].icon} ${SIM.STYLES[r.styles[0]].label}) vs ${res.fighters[1].name} (${SIM.STYLES[r.styles[1]].icon} ${SIM.STYLES[r.styles[1]].label}). Cuadrando muñecas y pulgares.`
      });
      flat.push({
        kind: 'ref_ready', refPhase: 'ready', round: r.round, styles: r.styles, angle: 0, strapped: false, tension: 42,
        foulBy: -1, pinWinner: -1, maneuver: null, scores: scores.slice(), roundTrace: [],
        text: `✋ READY… — Codos clavados en la almohadilla. Máxima tensión previa al arranque.`
      });
      flat.push({
        kind: 'ref_go', refPhase: 'go', round: r.round, styles: r.styles, angle: 0, strapped: false, tension: 58,
        foulBy: -1, pinWinner: -1, maneuver: null, scores: scores.slice(), roundTrace: [],
        setup: r.setup || null, freshness: r.freshnessStart || [100, 100], bleedingBy: r.bleedingBy != null ? r.bleedingBy : -1,
        text: `💥 ¡GO! — ¡Arranca la Ronda ${r.round}!${r.setup && r.setup.winner >= 0 ? ' · ' + r.setup.label : ''}`
      });
    };

    res.rounds.forEach((r, rIdx) => {
      if (rIdx > 0 && res.summary.bestOf >= 3) {
        const prev = res.rounds[rIdx - 1];
        const rest = (res.summary.restLog || []).find((x) => x.afterRound === prev.round) || null;
        const restSec = rest ? rest.restSec : (res.summary.bestOf >= 5 ? 45 : 30);
        flat.push({
          kind: 'rest', refPhase: null, round: r.round, styles: r.styles, angle: 0, strapped: false, tension: 15,
          foulBy: -1, pinWinner: -1, maneuver: null, scores: scores.slice(), roundTrace: [],
          rest, restSec, prevRound: prev,
          pace: prev.pace || res.summary.pacePlan || null,
          reaction: prev.reaction || null,
          text: `⏱ Descanso oficial de ${restSec} s antes de la Ronda ${r.round} — el pump baja rápido; tendón, ligamento y codo recuperan despacio.`
        });
      }
      const trace = [];
      pushRefSequence(r, false);
      const pushMedCheckStages = (mc, lastAngle, lastStrapped, isTkoStop, tkoNote) => {
        for (let stg = 0; stg <= 3; stg++) {
          if (stg === 3 && isTkoStop) scores[r.winner]++;
          let txt = `🩺 Médico de mesa evaluando el brazo de ${mc.fighterName}… Revisión médica en curso (sin veredicto aún).`;
          if (stg === 1) txt = `🩺 Control 1/3 (${mc.fighterName}): ${mc.checks[0].label} — ${mc.checks[0].value}/100. Revisión en curso…`;
          else if (stg === 2) txt = `🩺 Control 2/3 (${mc.fighterName}): ${mc.checks[1].label} — ${mc.checks[1].value}/100. Evaluando húmero…`;
          else if (stg === 3) {
            txt = mc.verdict === 'tko'
              ? (tkoNote || `⛔ PARADA MÉDICA (TKO): El médico detiene el combate por riesgo en el brazo de ${mc.fighterName}.`)
              : `✅ Veredicto médico (${mc.fighterName}): Apto para continuar a la siguiente ronda.`;
          }
          flat.push({
            kind: 'med_check', refPhase: null, round: r.round, styles: r.styles,
            angle: lastAngle, strapped: lastStrapped, tension: 20,
            foulBy: -1, pinWinner: -1, maneuver: null,
            medCheck: mc, medStage: stg,
            scores: scores.slice(),
            roundTrace: trace.slice(),
            isRoundEnd: stg === 3 && isTkoStop,
            text: txt
          });
        }
      };

      const attempts = (r.attempts && r.attempts.length) ? r.attempts : [{ start: 0, review: null }];
      const attemptOf = (idx) => { let k = 0; attempts.forEach((a, j) => { if (idx >= a.start) k = j; }); return k; };
      const extra = (st) => ({ handCtrl: st.handCtrl != null ? st.handCtrl : 0, cracked: st.cracked != null ? st.cracked : null, muscles: st.muscles || null, pump: st.pump || null, foulType: st.foulType || null, fouls: st.fouls || null, setup: st.setup || r.setup || null, shoulderCommit: st.shoulderCommit != null ? st.shoulderCommit : -1, armBreakRisk: st.armBreakRisk || [0, 0], dangerBy: st.dangerBy != null ? st.dangerBy : -1, freshness: st.freshness || r.freshnessStart || [100, 100], bleedingBy: st.bleedingBy != null ? st.bleedingBy : (r.bleedingBy != null ? r.bleedingBy : -1), fingers: st.fingers || [100, 100], riser: st.riser != null ? st.riser : 0, tendonStrain: st.tendonStrain || [0, 0], stickyPoint: st.stickyPoint != null ? st.stickyPoint : -1, autoPin: !!st.autoPin });
      r.steps.forEach((st, stIdx) => {
        if (st.event === 'medical_stop' && r.medCheck && r.medCheck.verdict === 'tko') {
          // Cero spoilers: primero los 3 controles médicos sin revelar el TKO hasta el último instante
          pushMedCheckStages(r.medCheck, st.angle, st.strapped, true, st.note);
          return;
        }
        const isEnd = st.event === 'pin' || st.event === 'safety_concede' || st.event === 'foul_loss' || st.event === 'medical_stop';
        const ai = attemptOf(stIdx);
        const rv = attempts[ai] ? attempts[ai].review : null;
        const continues = ai < attempts.length - 1;
        if (isEnd && rv) {
          // 📺 Revisión arbitral: sin spoilers — ni marcador ni ganador hasta el veredicto
          trace.push({ angle: st.angle, forceKgA: st.forceKgA || 0, forceKgB: st.forceKgB || 0, event: st.event, flashPin: false, maneuver: st.maneuver || null });
          const base = { refPhase: null, round: r.round, styles: r.styles, angle: st.angle, strapped: st.strapped, tension: st.tension,
            maneuver: st.maneuver || null, forceKgA: st.forceKgA || 0, forceKgB: st.forceKgB || 0, roundTrace: trace.slice() };
          flat.push(Object.assign({}, base, extra(st), { kind: 'review_pending', review: rv, reviewStage: 0, foulBy: -1, pinWinner: -1, scores: scores.slice(), text: `📺 REVISIÓN ARBITRAL EN CURSO · Comprobando pad y codo… (${rv.reason})` }));
          const isFinalAttempt = !continues;
          if (isFinalAttempt) scores[r.winner]++;
          let vText = rv.text;
          if (rv.verdict === 'elbow_foul') vText += rv.outcome === 'round_lost' ? ` · 2.ª falta: la ronda es para ${res.fighters[r.winner].name}.` : ` · +1 falta oficial, se repite el agarre.`;
          if (rv.verdict === 'restart') vText += ` · Se repite el agarre.`;
          if (isFinalAttempt && rv.verdict !== 'elbow_foul') vText += ` Ronda para ${res.fighters[r.winner].name}.`;
          flat.push(Object.assign({}, base, extra(st), { kind: 'review_verdict', review: rv, reviewStage: 1,
            foulBy: rv.verdict === 'elbow_foul' && rv.foulBy != null ? rv.foulBy : -1,
            pinWinner: isFinalAttempt && (st.event === 'pin' || (st.event === 'foul_loss' && st.autoPin)) && rv.verdict === 'pin_valid' ? r.winner : -1,
            scores: scores.slice(), isRoundEnd: isFinalAttempt, text: vText }));
          return;
        }
        if (isEnd) scores[r.winner]++;
        trace.push({
          angle: st.angle, forceKgA: st.forceKgA || 0, forceKgB: st.forceKgB || 0,
          riser: st.riser != null ? st.riser : 0,
          event: st.event, flashPin: !!st.flashPin, maneuver: st.maneuver || null
        });
        flat.push({
          kind: st.event, refPhase: st.refPhase || null, round: r.round, styles: r.styles, angle: st.angle, strapped: st.strapped,
          handCtrl: st.handCtrl != null ? st.handCtrl : 0, cracked: st.cracked != null ? st.cracked : null, muscles: st.muscles || null, pump: st.pump || null, foulType: st.foulType || null, fouls: st.fouls || null,
          setup: st.setup || r.setup || null, shoulderCommit: st.shoulderCommit != null ? st.shoulderCommit : -1,
          armBreakRisk: st.armBreakRisk || [0, 0], dangerBy: st.dangerBy != null ? st.dangerBy : -1,
          elbowPos: st.elbowPos || [0, 0],
          reaction: st.reaction || r.reaction || null,
          pace: st.pace || r.pace || null,
          peg: st.peg || null,
          freeHand: st.freeHand || null,
          pegReleased: st.pegReleased || null,
          structural: st.structural || null,
          vec3D: st.vec3D || null,
          humerusFracture: !!st.humerusFracture,
          freshness: st.freshness || r.freshnessStart || [100, 100], bleedingBy: st.bleedingBy != null ? st.bleedingBy : (r.bleedingBy != null ? r.bleedingBy : -1),
          fingers: st.fingers || [100, 100], riser: st.riser != null ? st.riser : 0,
          tendonStrain: st.tendonStrain || [0, 0], stickyPoint: st.stickyPoint != null ? st.stickyPoint : -1, autoPin: !!st.autoPin,
          stances: st.stances || r.stances || ['leg_hook', 'leg_hook'],
          bodyPos: st.bodyPos || [78, 78],
          readCounter: st.readCounter || r.readCounter || null,
          sweat: st.sweat != null ? st.sweat : 0,
          sweatSlip: st.event === 'sweat_slip',
          sweatSlipStrap: !!st.sweatSlipStrap,
          tension: st.tension, foulBy: st.foulBy != null ? st.foulBy : -1,
          pinWinner: (st.event === 'pin' || st.event === 'safety_concede' || (st.event === 'foul_loss' && st.autoPin)) ? r.winner : -1,
          maneuver: st.maneuver || null,
          forceKgA: st.forceKgA || 0, forceKgB: st.forceKgB || 0,
          scores: scores.slice(),
          roundTrace: trace.slice(),
          isRoundEnd: isEnd,
          text: st.note
        });
        if (st.event === 'false_start') {
          pushRefSequence(r, true);
        }
        if (st.event === 'review_restart' || st.event === 'sweat_slip') {
          pushRefSequence(r, true);
        }
      });

      if (r.medCheck && r.medCheck.verdict === 'fit') {
        pushMedCheckStages(r.medCheck, 0, false, false, null);
      }
    });
    return flat;
  }

  function stopReplay(silent) {
    const am = state.activeMatch;
    if (am && am.replay) {
      if (am.replay.timer) { clearTimeout(am.replay.timer); am.replay.timer = null; }
      am.replay.active = false;
    }
    if (!silent) renderFightView();
  }

  function startReplay(speed) {
    const am = state.activeMatch;
    if (!am || !am.flatSteps.length) return;
    stopPlaybackTimer();
    stopReplay(true);
    const maxIdx = am.committed ? am.flatSteps.length - 1 : Math.max(0, am.stepPtr);
    const curRound = am.flatSteps[maxIdx] ? am.flatSteps[maxIdx].round : 1;
    let frames = am.flatSteps.slice(0, maxIdx + 1).filter((s) => s.round === curRound && s.kind !== 'rest');
    if (frames.length < 2) frames = am.flatSteps.slice(0, maxIdx + 1);
    if (!frames.length) return;

    am.replay = {
      active: true,
      speed,
      label: speed === 0.25 ? '0,25×' : '0,5×',
      frames,
      ptr: 0,
      timer: null
    };
    renderFightView();
    const delay = Math.round(240 / speed);
    const tick = () => {
      if (!state.activeMatch || !state.activeMatch.replay || !state.activeMatch.replay.active) return;
      const rp = state.activeMatch.replay;
      if (rp.ptr >= rp.frames.length - 1) {
        rp.timer = setTimeout(() => stopReplay(), 900);
        return;
      }
      rp.ptr++;
      renderFightView();
      rp.timer = setTimeout(tick, delay);
    };
    am.replay.timer = setTimeout(tick, delay);
  }

  function downloadMatchPPVCard(lr) {
    if (!lr || !lr.res) return null;
    const url = BCAST.generateMatchCardDataURL(lr.res, lr.profA, lr.profB, { context: lr.context });
    const a = document.createElement('a');
    a.href = url;
    const slug = (lr.profA.name + '-vs-' + lr.profB.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    a.download = `armwrestling-ppv-${slug || 'combate'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return url;
  }

  function openCompareModal(profA, profB) {
    const list = sortedProfiles();
    if (list.length < 2) return;
    const pA = profA || list[0];
    const pB = (profB && profB.id !== pA.id) ? profB : (list.find((p) => p.id !== pA.id) || list[0]);
    const selA = $('#cmp-sel-a'), selB = $('#cmp-sel-b');
    const optsHtml = list.map((p) => `<option value="${p.id}">${p.protected ? '🔒 ' : ''}${esc(p.name)} (${p.weight} kg)</option>`).join('');
    selA.innerHTML = optsHtml;
    selB.innerHTML = optsHtml;
    selA.value = pA.id;
    selB.value = pB.id;
    renderCompareModalBody();
    const dlg = $('#dlg-compare');
    if (!dlg.open) dlg.showModal();
  }

  function renderCompareModalBody() {
    const pA = getProfileById($('#cmp-sel-a').value);
    const pB = getProfileById($('#cmp-sel-b').value);
    if (!pA || !pB) return;
    const h2h = HOF.getH2H(state.h2h, pA.name, pB.name);
    $('#compare-body').innerHTML = CMP.renderCompareHTML(pA, pB, {
      eloA: ELO.getRating(state.elo, pA.name),
      eloB: ELO.getRating(state.elo, pB.name),
      h2h
    });
  }

  function stopPlaybackTimer() {
    if (state.activeMatch && state.activeMatch.timer) {
      clearTimeout(state.activeMatch.timer);
      state.activeMatch.timer = null;
    }
    if (state.activeMatch) state.activeMatch.playing = false;
  }

  function launchMatch(profA, profB, opts) {
    opts = opts || {};
    const needFaceOff = opts.forceFaceOff || (opts.showFaceOff && !state.broadcast.active);
    if (needFaceOff) {
      state.pendingLaunch = { profA, profB, opts: Object.assign({}, opts, { forceFaceOff: false, showFaceOff: false }) };
      const h2h = HOF.getH2H(state.h2h, profA.name, profB.name);
      $('#faceoff-body').innerHTML = BCAST.renderFaceOff(profA, profB, {
        arm: opts.arm,
        bestOf: opts.bestOf,
        label: opts.context,
        h2h,
        eloA: ELO.getRating(state.elo, profA.name),
        eloB: ELO.getRating(state.elo, profB.name)
      });
      $('#dlg-faceoff').showModal();
      return;
    }

    stopPlaybackTimer();
    const res = SIM.simulateMatch(profA, profB, {
      arm: opts.arm || 'D',
      bestOf: opts.bestOf || 3,
      runningFoul: opts.runningFoul != null ? !!opts.runningFoul : !!($('#chk-running-foul') && $('#chk-running-foul').checked),
      stateA: profA.career,
      stateB: profB.career,
      nightWearA: opts.nightWearA || null,
      nightWearB: opts.nightWearB || null
    });

    const flatSteps = buildFlatSteps(res);
    state.activeMatch = {
      res, profA, profB, opts,
      flatSteps,
      stepPtr: -1,
      committed: false,
      timer: null,
      playing: false,
      replay: { active: false, speed: 0.25, label: '0,25×', frames: [], ptr: 0, timer: null }
    };

    setView('fight');
    AUDIO.speak(`En la mesa, brazo ${res.summary.arm === 'I' ? 'izquierdo' : 'derecho'}: ${profA.name} contra ${profB.name}.`);
    if (state.broadcast.active || opts.autoPlay) {
      startPlayback();
    }
  }

  let restClockTimer = null;
  function stopRestClock() {
    if (restClockTimer) { clearInterval(restClockTimer); restClockTimer = null; }
  }
  function startRestClock(totalSec) {
    stopRestClock();
    const el = $('#rest-clock');
    if (!el) return;
    const started = Date.now();
    const span = Math.max(900, Number($('#sel-speed') && $('#sel-speed').value) || 280) * 4;
    const tick = () => {
      const node = $('#rest-clock');
      if (!node) { stopRestClock(); return; }
      const frac = Math.min(1, (Date.now() - started) / span);
      const left = Math.max(0, Math.ceil(totalSec * (1 - frac)));
      node.textContent = left + ' s';
      if (frac >= 1) stopRestClock();
    };
    tick();
    restClockTimer = setInterval(tick, 120);
  }

  function renderFightView() {
    $('#broadcast-bar').classList.toggle('hidden', !state.broadcast.active);
    const am = state.activeMatch;
    if (!am) {
      $('#fight-empty').classList.remove('hidden');
      $('#fight-stage').classList.add('hidden');
      return;
    }
    $('#fight-empty').classList.add('hidden');
    $('#fight-stage').classList.remove('hidden');

    const { res, profA, profB, opts, flatSteps, stepPtr } = am;
    const rp = am.replay && am.replay.active ? am.replay : null;
    const cur = rp ? rp.frames[Math.min(rp.ptr, rp.frames.length - 1)] : (stepPtr >= 0 ? flatSteps[Math.min(stepPtr, flatSteps.length - 1)] : {
      round: 1, styles: res.rounds[0].styles, angle: 0, strapped: false, tension: 20, foulBy: -1, pinWinner: -1, maneuver: null, refPhase: null, scores: [0, 0],
      text: 'Atletas posicionados en la mesa. Pulsa «Reproducir» para comenzar.'
    });

    $('#sb-av-a').innerHTML = FACES.avatarSVG(profA, 0);
    $('#sb-av-b').innerHTML = FACES.avatarSVG(profB, 1);
    $('#sb-name-a').innerHTML = `<button type="button" class="link-fighter" data-profile-name="${esc(profA.name)}">${profA.protected ? '🔒 ' : ''}${esc(profA.name)}</button>`;
    $('#sb-name-b').innerHTML = `<button type="button" class="link-fighter" data-profile-name="${esc(profB.name)}">${profB.protected ? '🔒 ' : ''}${esc(profB.name)}</button>`;
    $('#sb-meta-a').textContent = `${res.fighters[0].weight} kg · Antebr. ${res.fighters[0].forearmCm} cm · ELO ${ELO.getRating(state.elo, profA.name)}`;
    $('#sb-meta-b').textContent = `${res.fighters[1].weight} kg · Antebr. ${res.fighters[1].forearmCm} cm · ELO ${ELO.getRating(state.elo, profB.name)}`;

    const stA = SIM.STYLES[cur.styles[0]], stB = SIM.STYLES[cur.styles[1]];
    $('#sb-style-a').innerHTML = `<span class="badge">${stA.icon} ${stA.label}</span>`;
    $('#sb-style-b').innerHTML = `<span class="badge">${stB.icon} ${stB.label}</span>`;

    $('#sb-score-a').textContent = String(cur.scores[0]);
    $('#sb-score-b').textContent = String(cur.scores[1]);
    $('#sb-context').textContent = `${opts.context || 'PULSO OFICIAL'} · ${res.summary.armLabel.toUpperCase()}`;
    $('#sb-round').textContent = am.committed ? `FINAL · ${res.summary.scores[0]}-${res.summary.scores[1]}` : `Ronda ${cur.round} (Bo${res.summary.bestOf})`;

    const h2h = HOF.getH2H(state.h2h, profA.name, profB.name);
    const curRoundObj = res.rounds[(cur.round || 1) - 1] || res.rounds[0];
    const setupInfo = cur.setup || (curRoundObj && curRoundObj.setup);
    $('#sb-badges').innerHTML = [
      setupInfo && setupInfo.winner >= 0 ? `<span class="badge setup-badge ${setupInfo.winner === 0 ? 'danger' : 'blue'}">✊ SETUP GANADO: ${esc(setupInfo.winnerName)} (+altura)</span>` : '',
      cur.strapped ? '<span class="badge gold">🪢 Correa oficial</span>' : '',
      cur.sweat != null && cur.sweat >= 20 ? `<span class="badge ${cur.sweat >= 65 ? 'warn' : ''}">💧 Sudor ${Math.round(cur.sweat)}%</span>` : '',
      cur.readCounter ? '<span class="badge blue">👁️ TÉCNICA LEÍDA</span>' : '',
      cur.bleedingBy >= 0 ? `<span class="badge warn">🩸 Bleeding: ${esc(cur.bleedingBy === 0 ? profA.name : profB.name)}</span>` : '',
      h2h ? `<span class="badge warn">🔥 Revancha (${h2h.winsA}-${h2h.winsB})</span>` : ''
    ].join('');

    // Marcador PPV por rondas (visible en Bo3/Bo5/Bo7)
    const strip = $('#sb-rounds-strip');
    if (res.summary.bestOf >= 3) {
      strip.classList.remove('hidden');
      const completedCount = cur.scores[0] + cur.scores[1];
      const pills = [];
      for (let i = 0; i < res.summary.bestOf; i++) {
        const rd = res.rounds[i];
        if (rd && i < completedCount) {
          const wCls = rd.winner === 0 ? 'win-red' : 'win-blue';
          const tag = (rd.roundTag === 'flash' || rd.flashPin) ? ' ⚡ Flash Pin' : rd.roundTag === 'war' ? ' 🔥 Guerra' : rd.strapped ? ' 🪢' : rd.method.includes('Faltas') ? ' ⚖️' : '';
          pills.push(`<div class="r-pill ${wCls}">R${i + 1} · ${rd.winner === 0 ? 'ROJO' : 'AZUL'}${tag}</div>`);
        } else if (!am.committed && i + 1 === cur.round) {
          pills.push(`<div class="r-pill current">R${i + 1} · EN MESA</div>`);
        } else {
          pills.push(`<div class="r-pill">R${i + 1}</div>`);
        }
      }
      strip.innerHTML = (res.summary.isSupermatch ? `<span class="badge gold">🔥 SUPERMATCH Bo${res.summary.bestOf}</span>` : '') + pills.join('');
    } else {
      strip.classList.add('hidden');
    }

    // Revisión médica en vivo sin spoilers (3 controles paso a paso)
    const mcPanel = $('#med-check-panel');
    if (mcPanel) {
      if (cur.kind === 'med_check' && cur.medCheck) {
        const mc = cur.medCheck;
        const stg = cur.medStage || 0;
        const rowsHtml = mc.checks.map((ck, idx) => {
          const revealed = stg >= idx + 1;
          const ico = !revealed ? '⏳' : ck.ok ? '✅' : '⛔';
          const statusTxt = !revealed ? 'Evaluando…' : `${ck.value}/100 · ${ck.ok ? 'Estable' : 'Riesgo crítico'}`;
          const cls = !revealed ? 'pending' : ck.ok ? 'ok' : 'danger';
          return `<div class="mc-row ${cls}"><span>${ico} ${esc(ck.label)}</span><b>${statusTxt}</b></div>`;
        }).join('');
        const verdictHtml = stg < 3
          ? '<div class="mc-verdict pending">⏳ Revisión médica en curso… (sin veredicto aún)</div>'
          : (mc.verdict === 'tko'
            ? '<div class="mc-verdict danger">⛔ Parada médica · TKO oficial</div>'
            : '<div class="mc-verdict ok">✅ Apto para seguir en la mesa</div>');
        mcPanel.innerHTML = `
          <div class="mc-head"><span>🩺 MÉDICO DE MESA EN DIRECTO</span><b>Evaluando a ${esc(mc.fighterName)}</b></div>
          <div class="mc-rows">${rowsHtml}</div>
          ${verdictHtml}
        `;
        mcPanel.classList.remove('hidden');
      } else {
        mcPanel.classList.add('hidden');
        mcPanel.innerHTML = '';
      }
    }

    // Aviso de descanso entre rondas en Supermatch
    const restBar = $('#sm-rest-bar');
    if (cur.kind === 'rest') {
      const rest = cur.rest || {};
      const prev = cur.prevRound || {};
      const beforePump = prev.pumpBeforeRest || (prev.musclesAfter ? prev.musclesAfter.map((m) => Math.round((m.grip + m.wrist) / 2)) : [null, null]);
      const afterPump = rest.pumpAfter || [null, null];
      const structBefore = prev.structuralBeforeRest || prev.structuralAfter || [0, 0];
      const struct = rest.structuralAfter || structBefore;
      const tend = rest.tendonAfter || prev.tendonStrainAfter || [0, 0];
      const fh = rest.freeHandAfter || [100, 100];
      const line = (i, name) => `<div class="rest-line"><b>${esc(name)}</b><br>🔥 Pump/antebrazo: ${beforePump[i] != null ? beforePump[i] : '—'}% → ${afterPump[i] != null ? afterPump[i] : '—'}%<br>🦴 Estructural (tendón/ligamento/codo): ${structBefore[i]}% → ${struct[i]}% · ⚡ Tendón ${tend[i]}%<br>✊ Mano del agarrador: ${fh[i]}%</div>`;
      restBar.innerHTML = `<div>⏱ DESCANSO ENTRE RONDAS · antes de la Ronda ${cur.round}</div><span class="rest-clock" id="rest-clock">${cur.restSec || 45} s</span><div class="rest-grid">${line(0, profA.name)}${line(1, profB.name)}</div>`;
      restBar.classList.remove('hidden');
      startRestClock(cur.restSec || 45);
    } else {
      restBar.classList.add('hidden');
      stopRestClock();
    }

    const rpBadge = $('#replay-badge');
    if (rpBadge) {
      if (rp) { rpBadge.textContent = `🔴 REPETICIÓN · ${rp.label}`; rpBadge.classList.remove('hidden'); }
      else rpBadge.classList.add('hidden');
    }

    const manBanner = $('#arena-maneuver-banner');
    if (manBanner) {
      if (cur.maneuver) {
        const byName = cur.maneuver.by === 0 ? profA.name : profB.name;
        manBanner.innerHTML = `<span class="man-ico">${cur.maneuver.icon}</span> <b>${esc(cur.maneuver.label.toUpperCase())}</b> · ${esc(byName)}`;
        manBanner.className = 'arena-maneuver-banner ' + (cur.maneuver.by === 0 ? 'red' : 'blue');
      } else {
        manBanner.className = 'arena-maneuver-banner hidden';
      }
    }

    // v2.1: HUD de Fuerza en 3D (Lateral / Atrás / Subida) y Desplazamiento del Codo en el Pad
    const v3El = $('#vec3d-hud');
    if (v3El) {
      const v3 = cur.vec3D || [
        { side: Math.round(res.fighters[0].sidePressure || 50), back: Math.round(res.fighters[0].backPressure || 50), rise: Math.round(res.fighters[0].rise || 50) },
        { side: Math.round(res.fighters[1].sidePressure || 50), back: Math.round(res.fighters[1].backPressure || 50), rise: Math.round(res.fighters[1].rise || 50) }
      ];
      const ep = cur.elbowPos || [0, 0];
      const epLbl = (v) => {
        const n = Math.round(v || 0);
        const pos = n >= 25 ? 'Adelante (+palanca)' : n <= -25 ? 'Atrás (estira rival)' : 'Centro';
        const warn = Math.abs(n) >= 80 ? ' ⚠️ BORDE' : '';
        return `${pos} (${n > 0 ? '+' : ''}${n}%)${warn}`;
      };
      const vRow = (ico, lbl, aVal, bVal) => {
        const sum = Math.max(1, aVal + bVal);
        const aPct = Math.round((aVal / sum) * 100);
        return `<div class="vec3d-row">
          <span class="v3-a ${aVal > bVal + 4 ? 'win' : ''}">${Math.round(aVal)}</span>
          <div class="v3-mid">
            <div class="v3-lbl">${ico} ${lbl}</div>
            <div class="v3-track"><div class="v3-fill-a" style="width:${aPct}%"></div></div>
          </div>
          <span class="v3-b ${bVal > aVal + 4 ? 'win' : ''}">${Math.round(bVal)}</span>
        </div>`;
      };
      v3El.innerHTML = `
        <div class="vec3d-head">
          <span class="v3-name red">🔴 ${esc(profA.name)}</span>
          <b>🧭 FUERZA EN 3D · VECTORES EN MESA</b>
          <span class="v3-name blue">${esc(profB.name)} 🔵</span>
        </div>
        <div class="vec3d-grid">
          ${vRow('↔️', 'Presión lateral (Side)', v3[0].side, v3[1].side)}
          ${vRow('⬅️', 'Presión atrás (Back)', v3[0].back, v3[1].back)}
          ${vRow('⬆️', 'Subida (Rise)', v3[0].rise, v3[1].rise)}
        </div>
        <div class="elbow-pad-row">
          <span class="elbow-pad-chip red ${Math.abs(ep[0] || 0) >= 80 ? 'warn' : ''}">📍 Codo A: <b>${epLbl(ep[0])}</b></span>
          <span class="elbow-pad-chip blue ${Math.abs(ep[1] || 0) >= 80 ? 'warn' : ''}">📍 Codo B: <b>${epLbl(ep[1])}</b></span>
        </div>`;
    }

    // v2.2: reacción, mano del agarrador y estrategia de ritmo
    const v22 = $('#v22-hud');
    if (v22) {
      const react = cur.reaction || (curRoundObj && curRoundObj.reaction) || null;
      const pace = cur.pace || (curRoundObj && curRoundObj.pace) || res.summary.pacePlan || [res.fighters[0].pace, res.fighters[1].pace];
      const paceLbl = (k) => k === 'allout' ? 'Todo al inicio' : 'Dosificar para el final';
      const fh = cur.freeHand || [100, 100];
      const peg = cur.peg || [Math.round(res.fighters[0].pegGrip || 0), Math.round(res.fighters[1].pegGrip || 0)];
      const rel = cur.pegReleased || [false, false];
      const chip = (i, name, cls) => `<div class="v22-chip ${cls}"><b>${esc(name)}</b>
        ⚡ Reacción: <b style="display:inline">${react ? react.ms[i] + ' ms' : (res.fighters[i].reactionMs + ' ms')}</b>${react && react.winner === i ? ' · gana la salida' : ''}<br>
        ✊ Agarrador: ${peg[i]} · mano libre ${fh[i]}%${rel[i] ? ' · ⚠️ soltó el agarrador' : ''}<br>
        🧠 Ritmo: ${paceLbl(pace[i])}</div>`;
      v22.innerHTML = chip(0, profA.name, 'red') + chip(1, profB.name, 'blue');
    }

    // v1.6: Control de Muñeca + reservas musculares + revisión arbitral
    const hcBar = $('#hand-ctrl-bar');
    if (hcBar) {
      const hc = cur.handCtrl != null ? cur.handCtrl : 0;
      const aShare = Math.round((100 - hc) / 2);
      const labA = hc <= -55 ? 'Muñeca doblada' : hc >= 55 ? 'Muñeca abierta' : 'Neutra';
      const labB = hc >= 55 ? 'Muñeca doblada' : hc <= -55 ? 'Muñeca abierta' : 'Neutra';
      const rs = cur.riser != null ? cur.riser : 0;
      const rShare = Math.round((100 - rs) / 2);
      const rLabA = rs <= -20 ? 'Riser alto (+palanca)' : rs >= 20 ? 'Riser cedido' : 'Equilibrado';
      const rLabB = rs >= 20 ? 'Riser alto (+palanca)' : rs <= -20 ? 'Riser cedido' : 'Equilibrado';
      hcBar.innerHTML = `<div class="hc-head"><span class="hc-a ${cur.cracked === 0 ? 'cracked' : ''}">${esc(profA.name)} · ${labA}</span><b>🖐 CONTROL DE MUÑECA (${hc > 0 ? '+' : ''}${Math.round(hc)})</b><span class="hc-b ${cur.cracked === 1 ? 'cracked' : ''}">${labB} · ${esc(profB.name)}</span></div>
        <div class="hc-track"><div class="hc-fill-a" style="width:${aShare}%"></div><div class="hc-mark l"></div><div class="hc-mark r"></div></div>
        <div class="hc-head riser-head"><span class="hc-a ${rs <= -20 ? 'riser-win' : ''}">${rLabA}</span><b>📐 RISER · NUDILLOS (${rs > 0 ? '+' : ''}${Math.round(rs)})</b><span class="hc-b ${rs >= 20 ? 'riser-win' : ''}">${rLabB}</span></div>
        <div class="hc-track riser-track"><div class="hc-fill-a" style="width:${rShare}%"></div><div class="hc-mark mid"></div></div>`;
    }
    const musHud = (m, pump, fresh, fing, tStrain, bPos, stanceKey) => {
      const mm = m || { grip: 100, wrist: 100, bicep: 100 };
      const fg = fing != null ? fing : 100;
      const ts = tStrain != null ? tStrain : 0;
      const bp = bPos != null ? Math.round(bPos) : 78;
      const stObj = (SIM.STANCES && stanceKey && SIM.STANCES[stanceKey]) ? SIM.STANCES[stanceKey] : null;
      const row = (lbl, v, cls) => `<div class="mus-row"><span>${lbl}</span><div class="mus-track"><div class="mus-fill ${cls || (v < 32 ? 'low' : '')}" style="width:${v}%"></div></div><b>${v}%</b></div>`;
      const fRow = row('✋ Dedos', fg, (!cur.strapped && fg < 35) ? 'low' : (cur.strapped ? 'strap-muted' : ''));
      const tRow = row('⚡ Tendón', ts, ts >= 55 ? 'tendon-high' : 'tendon');
      const pRow = row('🦵 Posición', bp, bp < 40 ? 'pos-low' : 'pos');
      const stHtml = stObj ? `<div class="stance-tag">${stObj.icon} ${esc(stObj.label)}</div>` : '';
      const pWarn = bp < 40 ? '<div class="pos-warn">🦵 Posición perdida (-fuerza / +riesgo hombro-pectoral)</div>' : '';
      const freshHtml = (res.summary.isSupermatch && fresh != null) ? `<div class="fresh-tag ${fresh < 65 ? 'low' : ''}">🔋 Frescura Supermatch: ${fresh}%</div>` : '';
      const tWarn = ts >= 55 ? '<div class="tendon-warn">⚡ Sobrecarga tendón (-Side Pressure)</div>' : '';
      return row('Agarre', mm.grip) + row('Muñeca', mm.wrist) + row('Bíceps', mm.bicep) + fRow + tRow + pRow + stHtml + pWarn + freshHtml + tWarn + (pump ? '<div class="pump-tag">🔥 Forearm Pump</div>' : '');
    };
    let mSrc = cur;
    if (!cur.muscles) {
      const upto = rp ? flatSteps.length : Math.max(0, stepPtr);
      for (let k = Math.min(upto, flatSteps.length - 1); k >= 0; k--) { if (flatSteps[k].muscles && flatSteps[k].round === cur.round) { mSrc = flatSteps[k]; break; } }
    }
    const mA = $('#mus-hud-a'), mB = $('#mus-hud-b');
    if (mA && mB) {
      const prevRd = (cur.round || 1) > 1 ? res.rounds[(cur.round || 1) - 2] : null;
      const fr = cur.freshness || (curRoundObj && curRoundObj.freshnessStart) || [100, 100];
      const mm = mSrc.muscles || (prevRd && prevRd.musclesAfter ? prevRd.musclesAfter.map((m, idx) => ({ grip: Math.min(m.grip, fr[idx]), wrist: Math.min(m.wrist, fr[idx]), bicep: Math.min(m.bicep, fr[idx]) })) : null);
      const fgArr = cur.fingers || (prevRd && prevRd.fingersAfter) || [100, 100];
      const tsArr = cur.tendonStrain || (prevRd && prevRd.tendonStrainAfter) || [0, 0];
      const bpArr = mSrc.bodyPos || cur.bodyPos || [78, 78];
      const stArr = cur.stances || (curRoundObj && curRoundObj.stances) || ['leg_hook', 'leg_hook'];
      mA.innerHTML = musHud(mm ? mm[0] : null, mSrc.pump && mSrc.pump[0], fr[0], fgArr[0], tsArr[0], bpArr[0], stArr[0]);
      mB.innerHTML = musHud(mm ? mm[1] : null, mSrc.pump && mSrc.pump[1], fr[1], fgArr[1], tsArr[1], bpArr[1], stArr[1]);
    }
    const rvBar = $('#ref-review-banner');
    if (rvBar) {
      if (cur.kind === 'review_pending') { rvBar.className = 'ref-review-banner pending'; rvBar.textContent = '📺 REVISIÓN ARBITRAL EN CURSO · Comprobando pad y codo…'; }
      else if (cur.kind === 'review_verdict') { rvBar.className = 'ref-review-banner verdict ' + cur.review.verdict; rvBar.textContent = cur.review.text; }
      else if (cur.kind === 'running_foul') { rvBar.className = 'ref-review-banner running'; rvBar.textContent = `⚡ RUNNING FOUL (sigue el pulso) · Faltas ${esc(cur.foulBy === 0 ? profA.name : profB.name)}: ${cur.fouls ? cur.fouls[cur.foulBy] : 1}/2`; }
      else if (cur.kind === 'foul_loss' && cur.autoPin) { rvBar.className = 'ref-review-banner autopin'; rvBar.textContent = `⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO · Ronda para ${esc(cur.pinWinner === 0 ? profA.name : profB.name)}`; }
      else if (cur.kind === 'sticky_point' || cur.stickyPoint >= 0) { const sn = (cur.stickyPoint === 0 ? profA.name : profB.name); rvBar.className = 'ref-review-banner sticky'; rvBar.textContent = `🧱 STICKY POINT · ${esc(sn)} frena el estallido inicial a centímetros del pad`; }
      else if (cur.sweatSlip) { rvBar.className = 'ref-review-banner sweat'; rvBar.textContent = cur.sweatSlipStrap ? '💧 RESBALÓN POR SUDOR → CORREA OBLIGATORIA · El árbitro ata las muñecas' : '💧 RESBALÓN INVOLUNTARIO POR SUDOR · Tiza y reinicio arbitral'; }
      else if (cur.humerusFracture) { rvBar.className = 'ref-review-banner armbreak'; rvBar.textContent = '🦴 ¡FRACTURA ESPIRAL DE HÚMERO! · El árbitro detiene el combate de inmediato (baja larga)'; }
      else if (cur.armBreakRisk && (cur.armBreakRisk[0] >= 58 || cur.armBreakRisk[1] >= 58)) { const di = cur.armBreakRisk[0] >= cur.armBreakRisk[1] ? 0 : 1; rvBar.className = 'ref-review-banner armbreak'; rvBar.textContent = `🦴 ¡CUIDADO BRAZO! · ${esc(di === 0 ? profA.name : profB.name)} en posición de rotura (${Math.round(cur.armBreakRisk[di])}%)`; }
      else if (cur.readCounter) { const readerName = cur.readCounter.reader === 0 ? profA.name : profB.name; rvBar.className = 'ref-review-banner read'; rvBar.textContent = `👁️ TÉCNICA LEÍDA · ${esc(readerName)} anticipa ${esc(cur.readCounter.targetStyle)} (contra activa)`; }
      else rvBar.className = 'ref-review-banner hidden';
    }

    $('#table-svg-wrap').innerHTML = TBL.renderTableSVG({
      angle: cur.angle,
      strapped: cur.strapped,
      tension: cur.tension,
      nameA: profA.name,
      nameB: profB.name,
      fighterA: profA,
      fighterB: profB,
      arm: res.summary.arm,
      foulBy: cur.foulBy,
      foulType: cur.foulType || null,
      pinWinner: cur.pinWinner,
      refPhase: cur.refPhase || null,
      maneuver: cur.maneuver || null,
      shoulderCommit: cur.shoulderCommit != null ? cur.shoulderCommit : -1,
      armBreakRisk: cur.armBreakRisk || [0, 0],
      dangerBy: cur.dangerBy != null ? cur.dangerBy : -1,
      elbowPos: cur.elbowPos || [0, 0],
      bodyPos: cur.bodyPos || [78, 78],
      stances: cur.stances || (curRoundObj && curRoundObj.stances) || ['leg_hook', 'leg_hook'],
      replaySpeed: rp ? rp.label : null
    });

    // Gráfica en vivo de telemetría de la ronda actual
    const trace = cur.roundTrace || [];
    $('#live-telemetry-wrap').innerHTML = TBL.renderLiveTelemetrySVG(trace, [profA.name, profB.name], cur.round);

    $('#live-call').textContent = rp
      ? `🔴 REPETICIÓN (${rp.label}) · ${cur.text}`
      : (am.committed
        ? `🏆 VICTORIA DE ${res.summary.winnerName.toUpperCase()} (${res.summary.scores[0]}-${res.summary.scores[1]} · ${res.summary.method})`
        : cur.text);

    const hasRoundDone = am.committed || flatSteps.slice(0, Math.max(0, stepPtr + 1)).some((s) => s.isRoundEnd);
    const rpWrap = $('#replay-controls');
    if (rpWrap) rpWrap.classList.toggle('hidden', !hasRoundDone);
    const btnRpStop = $('#btn-replay-stop');
    if (btnRpStop) btnRpStop.classList.toggle('hidden', !rp);

    $('#btn-play-toggle').textContent = am.playing ? '⏸ Pausar' : '▶ Reproducir';
    $('#btn-go-summary').classList.toggle('hidden', !am.committed);
    const btnPpv = $('#btn-fight-ppv-card');
    if (btnPpv) btnPpv.classList.toggle('hidden', !am.committed);
    $('#btn-back-tourney').classList.toggle('hidden', !opts.tourneyMatchId && !opts.isAlbaChallenge);

    const logItems = flatSteps.slice(0, Math.max(0, stepPtr + 1)).reverse();
    $('#fight-log').innerHTML = logItems.map((x) => `<li><b>R${x.round}</b> · ${esc(x.text)}</li>`).join('');
  }

  async function finishActiveMatch() {
    const am = state.activeMatch;
    if (!am || am.committed) return;
    stopPlaybackTimer();
    am.stepPtr = am.flatSteps.length - 1;
    am.committed = true;
    AUDIO.bell();
    AUDIO.speak(`¡Victoria para ${am.res.summary.winnerName} por ${am.res.summary.method}!`);
    await commitMatchOutcome(am.res, am.profA, am.profB, am.opts);
    renderFightView();

    // Si estamos en modo retransmisión automática, avanzar al siguiente combate
    if (state.broadcast.active) {
      setTimeout(() => {
        if (!state.broadcast.active) return;
        runNextBroadcastMatch();
      }, 1500);
    }
  }

  function advanceStep() {
    const am = state.activeMatch;
    if (!am || am.committed) return;
    am.stepPtr++;
    const cur = am.flatSteps[am.stepPtr];
    if (cur) {
      if (cur.kind === 'ref_grip_imposed') { AUDIO.whistle(); AUDIO.chalkGrip(); }
      else if (cur.kind === 'ref_grip') AUDIO.chalkGrip();
      else if (cur.kind === 'ref_ready') AUDIO.readyTone();
      else if (cur.kind === 'ref_go') AUDIO.goHit();
      else if (cur.kind === 'round_start') AUDIO.readyGo();
      else if (cur.kind === 'strap') { AUDIO.strapClick(); AUDIO.speak('¡Slip! Se ata la correa oficial.'); }
      else if (cur.kind === 'false_start' || cur.kind === 'foul_warn') AUDIO.whistle();
      else if (cur.kind === 'foul_loss') AUDIO.foulBuzzer();
      else if (cur.kind === 'running_foul') AUDIO.whistle();
      else if (cur.kind === 'review_verdict' && cur.review && cur.review.verdict === 'elbow_foul') AUDIO.whistle();
      else if (cur.kind === 'pin') AUDIO.pinThud();
      else if (Math.abs(cur.angle || 0) >= 55) AUDIO.crowdSwell(Math.abs(cur.angle));
    }
    if (am.stepPtr >= am.flatSteps.length - 1) {
      finishActiveMatch();
      return;
    }
    renderFightView();
    if (am.playing) {
      let delay = Math.max(80, Number($('#sel-speed').value) || 280);
      const shown = am.flatSteps[am.stepPtr];
      if (shown && shown.kind === 'review_pending') delay = Math.max(500, Math.round(1500 * delay / 280));
      am.timer = setTimeout(advanceStep, delay);
    }
  }

  function startPlayback() {
    const am = state.activeMatch;
    if (!am || am.committed) return;
    am.playing = true;
    renderFightView();
    advanceStep();
  }

  // ==================== RESUMEN MÉDICO ====================
  function renderSummaryView() {
    const lr = state.lastResult;
    if (!lr) {
      $('#summary-empty').classList.remove('hidden');
      $('#summary-content').classList.add('hidden');
      return;
    }
    $('#summary-empty').classList.add('hidden');
    $('#summary-content').classList.remove('hidden');

    const { res, profA, profB, context } = lr;
    const s = res.summary;
    const cards = [0, 1].map((i) => {
      const p = i === 0 ? profA : profB;
      const m = s.medical[i];
      const won = s.winner === i;
      return `<div class="card">
        <div class="card-head">
          <h3>${won ? '🏆 ' : ''}<button type="button" class="link-fighter" data-profile-name="${esc(p.name)}">${esc(p.name)}</button></h3>
          <span class="badge ${m.suspensionDays >= 15 ? 'danger' : m.suspensionDays > 0 ? 'warn' : 'ok'}">${esc(m.status)}${m.suspensionDays > 0 ? ` (${m.suspensionDays} días)` : ''}</span>
        </div>
        ${TBL.renderArmMedicalSVG(m, p.name)}
        <div class="med-stats">
          <div class="stat-pill"><span>Pico de tracción</span><b>${m.peakForceKg} kg</b></div>
          <div class="stat-pill"><span>Resistencia final</span><b>${m.staminaEnd}%</b></div>
          <div class="stat-pill"><span>Faltas de codo</span><b>${m.fouls}</b></div>
          <div class="stat-pill"><span>Índice de estrés</span><b>${m.overallStress}/100</b></div>
          <div class="stat-pill"><span>⚖️ Pesaje / corte</span><b>${m.weighInKg != null ? m.weighInKg : res.fighters[i].weighInKg} kg ${m.weightCutKg > 0 ? `(-${m.weightCutKg} kg)` : ''}</b></div>
          <div class="stat-pill"><span>🦾 Carga codo (+combate)</span><b>+${(m.elbowLoadGain || 0).toFixed(1)}%</b></div>
        </div>
        ${m.injuries.length ? `<ul class="recent-list" style="margin-top:10px">${m.injuries.map((inj) => `<li><span class="badge ${inj.level === 'grave' ? 'danger' : 'warn'}">${esc(inj.zone)}</span> ${esc(inj.text)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:10px 0 0">Sin lesiones agudas registradas.</p>'}
      </div>`;
    }).join('');

    $('#summary-content').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h2>🏥 Parte médico oficial · ${esc(context)} (${esc(s.armLabel)})</h2>
          <div class="btn-row">
            <button id="btn-summary-ppv-card" class="btn gold small" type="button">🖼 Descargar tarjeta PPV (PNG)</button>
            <span class="badge gold">🏆 ${esc(s.winnerName)} (${s.scores[0]}-${s.scores[1]} · ${esc(s.method)})</span>
          </div>
        </div>
        <div class="muted">Duración total en mesa: <b>${s.durationSec} s</b> · Correas atadas: <b>${s.strapCount}</b> · Faltas totales: <b>${s.totalFouls}</b> · Salidas en falso: <b>${s.falseStartCount || 0}</b>${s.elbowShiftEvents ? ` · 📍 Ajustes codo: <b>${s.elbowShiftEvents}</b>` : ''}${s.armBreakWarnings ? ` · 🦴 Avisos brazo: <b>${s.armBreakWarnings}</b>` : ''}${s.humerusFractureBy >= 0 ? ` · <b style="color:#f87171">🦴 FRACTURA DE HÚMERO (${esc(res.fighters[s.humerusFractureBy].name)})</b>` : ''}</div>
        <div class="man-pills" id="summary-v22" style="margin-top:8px">
          ${[0, 1].map((i) => `<span class="badge ${i === 0 ? 'danger' : 'blue'}">${esc(res.fighters[i].name)} · ⚡ Reacción ${s.reactionMs ? s.reactionMs[i] : res.fighters[i].reactionMs} ms · ✊ Agarrador ${s.pegGrip ? s.pegGrip[i] : res.fighters[i].pegGrip} · 🧠 Ritmo: ${esc((s.paceLabels && s.paceLabels[i]) || '')}</span>`).join('')}
          ${s.pegFoulCount ? `<span class="badge warn">✊ Faltas por soltar el agarrador: ${s.pegFoulCount}</span>` : ''}
          ${s.reactionWins ? `<span class="badge">⚡ Salidas ganadas por reacción: ${esc(res.fighters[0].name)} ${s.reactionWins[0]} · ${esc(res.fighters[1].name)} ${s.reactionWins[1]}</span>` : ''}
          ${(s.restLog && s.restLog.length) ? `<span class="badge gold">⏱ Descansos entre rondas: ${s.restLog.length} (${s.restLog[0].restSec} s)</span>` : ''}
        </div>
        ${s.vec3D ? `<div class="vec3d-summary-grid" id="summary-vec3d">
          ${[0, 1].map((i) => `<div class="stat-pill"><span>🧭 Vectores 3D · ${esc(res.fighters[i].name)}</span><b>Lat ${s.vec3D.avg[i].side} (pico ${s.vec3D.peak[i].side}) · Atrás ${s.vec3D.avg[i].back} · Subida ${s.vec3D.avg[i].rise}</b></div>`).join('')}
        </div>` : ''}
        ${(s.maneuvers && s.maneuvers.length) ? `<div class="man-pills" style="margin-top:8px">${s.maneuvers.map((m) => `<span class="badge gold">${m.icon} ${esc(m.label)} · ${esc(m.byName)} (R${m.round})</span>`).join('')}</div>` : ''}
        <div class="man-pills" id="summary-waf-detail" style="margin-top:8px">${[0, 1].map((i) => { const ft = s.medical[i].foulTypes || {}; const parts = Object.keys(ft).filter((k) => ft[k] > 0).map((k) => `${SIM.FOUL_TYPES[k].label} ×${ft[k]}`); const me = s.medical[i].musclesEnd; const fgE = s.medical[i].fingersEnd; const tsE = s.medical[i].tendonStrainEnd; return `<span class="badge ${i === 0 ? 'danger' : 'blue'}">${esc(res.fighters[i].name)} · Faltas WAF: ${parts.length ? esc(parts.join(', ')) : 'ninguna'}${me ? ` · Agarre ${me.grip}% / Muñeca ${me.wrist}% / Bíceps ${me.bicep}%` : ''}${fgE != null ? ` · ✋ Dedos ${fgE}%` : ''}${tsE != null ? ` · ⚡ Tendón ${tsE}%` : ''}${s.medical[i].forearmPump ? ' · 🔥 Forearm Pump' : ''}</span>`; }).join('')}<span class="badge">⚡ Running Foul: ${s.runningFoul ? `ON (${s.runningFoulCount || 0})` : 'OFF'}</span>${s.stickyPointCount ? `<span class="badge gold">🧱 Sticky Points: ${s.stickyPointCount}</span>` : ''}${s.losingFoulAutoPins ? `<span class="badge danger">⚠️ Pin automático por falta: ${s.losingFoulAutoPins}</span>` : ''}${res.rounds.filter((rd) => (rd.attempts || []).some((a) => a.review)).map((rd) => `<span class="badge warn">📺 R${rd.round}: ${(rd.attempts || []).filter((a) => a.review).map((a) => esc(a.review.text)).join(' → ')}</span>`).join('')}${s.posLostEvents ? `<span class="badge warn">🦵 Pérdidas de posición: ${s.posLostEvents}</span>` : ''}${s.readCounterCount ? `<span class="badge blue">👁️ Lecturas tácticas: ${s.readCounterCount} (cambios IA: ${s.readAdaptSwitches || 0})</span>` : ''}${s.sweatSlipCount ? `<span class="badge">💧 Resbalones por sudor: ${s.sweatSlipCount}</span>` : ''}</div>
      </div>
      <div class="med-grid">${cards}</div>
      <div class="card">
        <h3>📊 Evolución de carga tendinosa por ronda</h3>
        ${TBL.renderStrainChartSVG(res.rounds, [profA.name, profB.name])}
      </div>
    `;
  }

  // ==================== CARRERA ====================
  function renderCareerView() {
    CAR.syncRealTimeHeal(state.profiles);
    const list = sortedProfiles();
    const wrap = $('#career-table-wrap');
    if (!list.length) {
      wrap.innerHTML = '<div class="empty-state muted">No hay competidores en la biblioteca.</div>';
      return;
    }
    const campHost = $('#camp-log');
    if (campHost) {
      const logs = [];
      state.profiles.forEach((p) => {
        const c = CAR.ensureCareer(p);
        (c.campLog || []).forEach((e) => logs.push(e));
      });
      logs.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      campHost.innerHTML = logs.length
        ? `<div class="card"><h3>🏋️ Campamentos entre torneos</h3><ul>${logs.slice(0, 12).map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul></div>`
        : '<div class="card"><h3>🏋️ Campamentos entre torneos</h3><p class="muted">Todavía no hay campamentos. Se realizan al crear el siguiente torneo, cuando el anterior ya está cerrado.</p></div>';
    }
    wrap.innerHTML = `<table class="data-table">
      <thead><tr><th>Competidor</th><th>División WAF</th><th>⚖️ Pesaje</th><th>ELO</th><th>Récord</th><th>Daño actual (tiempo real)</th><th>🦾 Carga codo (tiempo real)</th><th>Fatiga</th><th>Estado médico (tiempo real)</th></tr></thead>
      <tbody>
        ${list.map((p) => {
          const f = SIM.normalize(p);
          const susp = CAR.getActiveSuspension(state.medSusp, p.name);
          const c = CAR.ensureCareer(p);
          const dmg = CAR.currentDamage(c);
          const elb = CAR.currentElbowLoad ? CAR.currentElbowLoad(c) : 0;
          return `<tr>
            <td>${p.protected ? '🔒 ' : ''}<button type="button" class="link-fighter" data-profile-name="${esc(p.name)}">${esc(p.name)}</button></td>
            <td><span class="badge blue">${esc(f.weightClass)}</span></td>
            <td><b>${f.weighInKg} kg</b> ${f.weightCutKg > 0 ? `<span class="muted">(-${f.weightCutKg})</span>` : ''}</td>
            <td><b>${ELO.getRating(state.elo, p.name)}</b></td>
            <td>${c.wins || 0}-${c.losses || 0} (racha ${c.streak || 0})</td>
            <td><b>${dmg.toFixed(1)}%</b> <span class="muted">(crón. ${(c.chronic || 0).toFixed(1)}%)</span></td>
            <td><b class="${elb >= 55 ? 'text-danger' : elb >= 25 ? 'text-warn' : ''}">${elb.toFixed(1)}%</b></td>
            <td>${c.fatigue || 0}%</td>
            <td>${susp ? `<span class="badge danger">🏥 Baja ${susp.daysLeft} d (alta ${CAR.formatDateEs(susp.untilTs)})</span>` : '<span class="badge ok">✅ Apto</span>'}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
  }

  // ==================== TORNEO ====================
  function renderCountdownUI() {
    const host = $('#countdown-host');
    const nowMs = Date.now();
    if (host) {
      const k = CD.shapeKey(state.countdown, nowMs, 'banner');
      if (host.dataset.cdKey !== k) { host.innerHTML = CD.renderBanner(state.countdown, nowMs); host.dataset.cdKey = k; }
      else CD.patch(host, state.countdown, nowMs);
    }
    const fsHost = $('#cd-fs-body');
    if (fsHost && !$('#cd-fs-overlay').classList.contains('hidden')) {
      const k2 = CD.shapeKey(state.countdown, nowMs, 'fs');
      if (fsHost.dataset.cdKey !== k2) { fsHost.innerHTML = CD.renderBanner(state.countdown, nowMs, 'fs'); fsHost.dataset.cdKey = k2; }
      else CD.patch(fsHost, state.countdown, nowMs);
    }
    const pill = $('#btn-cd-pill');
    if (state.countdown && state.countdown.targetTs) {
      pill.textContent = CD.pillText(state.countdown);
      pill.classList.remove('hidden');
      const rem = CD.computeRemaining(state.countdown.targetTs);
      if (rem.done && state.cdBellRungFor !== state.countdown.targetTs) {
        state.cdBellRungFor = state.countdown.targetTs;
        AUDIO.bell();
      }
    } else {
      pill.classList.add('hidden');
    }
  }

  function renderMatchCard(t, m, highlightIds) {
    const n0 = m.slots[0] === 'BYE' ? 'BYE (pase directo)' : m.slots[0] ? (t.names[m.slots[0]] || '—') : 'Por definir';
    const n1 = m.slots[1] === 'BYE' ? 'BYE (pase directo)' : m.slots[1] ? (t.names[m.slots[1]] || '—') : 'Por definir';
    const playable = !m.done && m.slots[0] && m.slots[1] && m.slots[0] !== 'BYE' && m.slots[1] !== 'BYE';
    const hl = highlightIds && ((m.slots[0] && highlightIds.has(m.slots[0])) || (m.slots[1] && highlightIds.has(m.slots[1])));
    const h2h = (m.slots[0] && m.slots[1] && m.slots[0] !== 'BYE' && m.slots[1] !== 'BYE') ? HOF.getH2H(state.h2h, n0, n1) : null;

    const slotHtml = (idx, name) => {
      const id = m.slots[idx];
      const cls = id === 'BYE' ? 'bye' : (m.done && m.winner === id ? 'winner' : m.done && m.loser === id ? 'loser' : '');
      const seed = (id && id !== 'BYE' && t.order === 'elo' && t.seeds[id]) ? `#${t.seeds[id]} ` : '';
      const score = (m.done && !m.bye && m.scores) ? `<b>${m.scores[idx]}</b>` : '';
      const wear = (id && id !== 'BYE' && TRN.getNightWear) ? TRN.getNightWear(t, id, m.arm || t.arm) : null;
      const wearHtml = (wear && wear.matches > 0)
        ? (wear.retired
          ? '<span class="wear-pill crit" title="Retirado por chequeo médico de torneo">🩺 Baja</span>'
          : `<span class="wear-pill ${wear.tendon >= 65 ? 'crit' : ''}" title="Desgaste nocturno acumulado: Fatiga ${wear.fatigue}% · Tendón ${wear.tendon}%">⚡T${wear.tendon}% F${wear.fatigue}%</span>`)
        : '';
      const nameHtml = (id && id !== 'BYE')
        ? `<button type="button" class="link-fighter" data-profile-name="${esc(name)}">${seed}${esc(name)}</button>${wearHtml}`
        : esc(name);
      return `<div class="m-slot ${cls}"><span>${nameHtml}</span>${m.walkover && m.winner === id ? '<span class="wo-badge">WO</span>' : score}</div>`;
    };

    return `<div class="m-card ${playable ? 'playable' : ''} ${m.done ? 'done' : ''} ${hl ? 'hl-path' : ''}" data-match-id="${esc(m.id)}">
      <div class="m-top">
        <span>${esc(m.label)} · Bo${m.bestOf}</span>
        ${h2h ? `<span class="badge warn" title="Revancha ${h2h.winsA}-${h2h.winsB}">🔥 Revancha</span>` : ''}
      </div>
      ${slotHtml(0, n0)}
      ${slotHtml(1, n1)}
      <div class="m-foot">
        <span class="muted" style="font-size:11px">${m.bye ? 'Pase directo' : m.done ? esc(m.method || 'Completado') : playable ? 'Listo para mesa' : 'Esperando rival'}</span>
        ${playable ? `<div class="btn-row">
          <button class="btn primary small" type="button" data-play-match="${esc(m.id)}">▶ Mesa</button>
          <button class="btn ghost small" type="button" data-sim-match="${esc(m.id)}" title="Simular al instante">⚡</button>
        </div>` : ''}
      </div>
    </div>`;
  }

  function renderTourneyView() {
    renderCountdownUI();
    $('#tourney-belt-host').innerHTML = HOF.renderBeltCard(state.reigningBelt);
    $('#tourney-excl-host').innerHTML = state.excludedNotice.length
      ? `<div class="warn-box" style="margin-bottom:16px">⛔ Excluidos del torneo por baja médica: ${state.excludedNotice.map((x) => `<b>${esc(x.name)}</b> (alta ${CAR.formatDateEs(x.untilTs)})`).join(', ')}.</div>`
      : '';

    const edInput = $('#t-edition');
    if (edInput && !state.tourney && edInput.value === 'Edición #1' && state.nextEdition > 1) {
      edInput.value = 'Edición #' + state.nextEdition;
    }

    const wrap = $('#tourney-active-wrap');
    const t = state.tourney;
    if (!t) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');

    // Coincidencias del buscador para iluminar toda la ruta
    const q = state.searchQuery.trim().toLowerCase();
    let hlIds = null;
    if (q) {
      hlIds = new Set();
      Object.entries(t.names).forEach(([id, nm]) => {
        if (nm.toLowerCase().includes(q)) hlIds.add(id);
      });
    }

    const fmtLabel = t.format === 'two_arm' ? '🏆 Campeonato a dos brazos (Absoluto: Derecho + Izquierdo)' : t.format === 'league' ? '🏅 Liga (todos contra todos + Playoffs Top 4)' : t.format === 'double' ? '🏆 Doble eliminación oficial (WAF)' : '⚡ Eliminación directa';
    const armLabel = t.arm === 'A' ? '💪 Derecho + Izquierdo' : t.arm === 'I' ? '💪 Brazo izquierdo' : '💪 Brazo derecho';
    const playable = TRN.playableMatches(t);

    // Podio + Desafío 🔒 Alba + Crónica si terminó
    let postHtml = '';
    if (t.done) {
      const champName = t.names[t.champion] || '—';
      const runnerName = t.runnerUp ? (t.names[t.runnerUp] || '—') : '—';
      const thirdName = t.third ? (t.names[t.third] || '—') : '—';
      const alba = getAlbaProfile();
      const champIsAlba = alba && alba.id === t.champion;

      postHtml += `<div class="podium-banner">
        <div>
          <div class="chronicle-kicker">🏆 TORNEO COMPLETADO · ${esc(t.edition)}</div>
          <h2 style="font-size:22px; margin-top:4px">🥇 ${t.format === 'two_arm' ? 'Campeón Absoluto' : 'Campeón'}: ${esc(champName)}</h2>${t.format === 'two_arm' ? `<div style="margin-top:6px; display:flex; gap:8px; flex-wrap:wrap"><span class="badge ok">💪 Brazo Derecho: ${esc(t.names[t.champD] || '—')}</span><span class="badge blue">💪 Brazo Izquierdo: ${esc(t.names[t.champI] || '—')}</span></div>` : ''}
        </div>
        <div class="podium-medals">
          <div class="medal-box"><span>🥇 Oro</span><b>${esc(champName)}</b></div>
          <div class="medal-box"><span>🥈 Plata</span><b>${esc(runnerName)}</b></div>
          ${thirdName !== '—' ? `<div class="medal-box"><span>🥉 Bronce</span><b>${esc(thirdName)}</b></div>` : ''}
        </div>
      </div>`;

      if (alba && !champIsAlba) {
        postHtml += `<div class="alba-card">
          <div>
            <div class="chronicle-kicker">⭐ SUPERPELEA DE EXHIBICIÓN VS 🔒 ALBA · AL MEJOR DE 5 RONDAS (${esc(armLabel)}) · NO VALE TÍTULO</div>
            <h3 style="margin:4px 0 2px">${esc(champName)} vs 🔒 ${esc(alba.name)}</h3>
            ${t.albaChallenge ? '<div class="muted">Última superpelea de exhibición: ganó <b>' + esc(t.albaChallenge.winnerName) + '</b> (' + t.albaChallenge.scores.join('-') + ' · ' + esc(t.albaChallenge.method) + ')</div>' : ''}
            <div class="muted">No se juega el cinturón: no da ni quita el título ni cuenta como defensa. Sí cuenta para historial, récord, H2H y ELO.</div>
          </div>
          <button id="btn-challenge-alba" class="btn primary" type="button">⭐ Superpelea de exhibición vs 🔒 ${esc(alba.name)}</button>
        </div>`;
      }

      const chron = BCAST.buildChronicle(t);
      postHtml += BCAST.renderChronicleHTML(chron);
    }

    // Filtrado de rondas si está activo "Solo fase final"
    const wRounds = (t.winners || []).map((r, idx) => ({ r, idx })).filter(({ idx }) => !state.finalPhaseOnly || idx >= Math.max(0, (t.winners || []).length - 3));
    const lRounds = (t.losers || []).map((r, idx) => ({ r, idx })).filter(({ idx }) => !state.finalPhaseOnly || idx >= Math.max(0, t.losers.length - 2));

    let bracketsHtml = '';
    if (t.format === 'two_arm') {
      const absRows = TRN.computeAbsoluteStandings ? TRN.computeAbsoluteStandings(t) : (t.absoluteStandings || []);
      bracketsHtml += `<div class="bracket-section">
        <div class="bracket-section-title win">
          <span>🏆 Clasificación Absoluta (Suma Brazo Derecho + Brazo Izquierdo)</span>
          <span>${t.champD ? '💪 Der: ' + esc(t.names[t.champD]) : 'Derecho en juego'} · ${t.champI ? '💪 Izq: ' + esc(t.names[t.champI]) : 'Izquierdo en juego'}</span>
        </div>
        <div class="league-table-wrap">
          <table class="league-table">
            <thead><tr><th>Pos</th><th>Competidor</th><th>Pts Derecho</th><th>Pts Izquierdo</th><th>Total Absoluto</th><th>Títulos</th></tr></thead>
            <tbody>
              ${absRows.map((row, idx) => {
                const hlRow = hlIds && hlIds.has(row.id);
                return `<tr class="${idx === 0 ? 'league-top4' : ''} ${hlRow ? 'hl-path' : ''}">
                  <td><b>${idx + 1}º</b></td>
                  <td><button type="button" class="link-fighter" data-profile-name="${esc(row.name)}">${esc(row.name)}</button></td>
                  <td>${row.ptsD}</td><td>${row.ptsI}</td>
                  <td><b style="color:#fde047">${row.total}</b></td>
                  <td>${row.champD ? '<span class="badge ok">🥇 Der</span> ' : ''}${row.champI ? '<span class="badge blue">🥇 Izq</span>' : ''}${!row.champD && !row.champI ? '—' : ''}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

      const renderSubArm = (sub, title) => {
        const ms = TRN.allMatches(sub);
        const byLabel = {};
        ms.forEach((m) => { const k = m.label || 'Ronda'; if (!byLabel[k]) byLabel[k] = []; byLabel[k].push(m); });
        return `<div class="two-arm-col">
          <h4><span>${title}</span><span class="badge ${sub.done ? 'ok' : ''}">${sub.done ? '🥇 ' + esc(sub.names[sub.champion] || '—') : 'En juego'}</span></h4>
          <div class="bracket-scroll"><div class="bracket-rounds">
            ${Object.entries(byLabel).map(([lbl, list]) => `<div class="bracket-col">
              <div class="bracket-col-head">${esc(lbl)}</div>
              ${list.map((m) => renderMatchCard(t, m, hlIds)).join('')}
            </div>`).join('')}
          </div></div>
        </div>`;
      };
      bracketsHtml += `<div class="two-arm-grid">${renderSubArm(t.subD, '💪 Cuadro Brazo Derecho')}${renderSubArm(t.subI, '💪 Cuadro Brazo Izquierdo')}</div>`;
    } else if (t.format === 'league') {
      const standings = TRN.computeLeagueStandings(t);
      const regPending = (t.leagueRounds || []).some((r) => r.some((m) => !m.done));
      bracketsHtml += `<div class="bracket-section">
        <div class="bracket-section-title win">
          <span>🏅 Clasificación General de la Liga · Top 4 clasifican a Playoffs</span>
          <span>3 pts victoria · +1 pt bonus (Flash Pin o barrida limpia)</span>
        </div>
        <div class="league-table-wrap">
          <table class="league-table">
            <thead>
              <tr><th>Pos</th><th>Competidor</th><th>PJ</th><th>V</th><th>D</th><th>FP</th><th>Dif. rondas</th><th>Pts</th></tr>
            </thead>
            <tbody>
              ${standings.map((row, idx) => {
                const top4 = idx < 4;
                const hlRow = hlIds && hlIds.has(row.id);
                return `<tr class="${top4 ? 'league-top4' : ''} ${hlRow ? 'hl-path' : ''}">
                  <td><b>${idx + 1}º</b>${top4 ? ' <span class="badge ok" style="font-size:10px">PO</span>' : ''}</td>
                  <td><button type="button" class="link-fighter" data-profile-name="${esc(row.name)}">${esc(row.name)}</button></td>
                  <td>${row.pj}</td><td>${row.v}</td><td>${row.d}</td><td>${row.fp}</td>
                  <td>${row.diff > 0 ? '+' + row.diff : row.diff}</td>
                  <td><b style="color:#fde047">${row.pts}</b></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

      if (!state.finalPhaseOnly) {
        bracketsHtml += `<div class="bracket-section">
          <div class="bracket-section-title los">
            <span>📅 Fase Regular · Jornadas (${(t.leagueRounds || []).length} jornadas)</span>
            ${regPending ? '<button id="btn-sim-regular" class="btn small gold" type="button">⚡ Simular fase regular → Playoffs</button>' : '<span class="badge ok">✅ Fase regular completada</span>'}
          </div>
          <div class="bracket-scroll"><div class="bracket-rounds">
            ${(t.leagueRounds || []).map((r, rIdx) => `<div class="bracket-col">
              <div class="bracket-col-head">Jornada ${rIdx + 1}</div>
              ${r.map((m) => renderMatchCard(t, m, hlIds)).join('')}
            </div>`).join('')}
          </div></div>
        </div>`;
      }

      if (t.playoffs) {
        bracketsHtml += `<div class="bracket-section">
          <div class="bracket-section-title fin">
            <span>🔥 Playoffs Top 4 (1.º vs 4.º · 2.º vs 3.º → Final y 3.º puesto)</span>
            <span>${t.playoffs.active ? 'En juego (Bo5)' : 'Se desbloquean al cerrar la fase regular'}</span>
          </div>
          ${t.playoffs.active ? `<div class="bracket-rounds">
            <div class="bracket-col">
              <div class="bracket-col-head">Semifinales (Bo5)</div>
              ${renderMatchCard(t, t.playoffs.sf[0], hlIds)}
              ${renderMatchCard(t, t.playoffs.sf[1], hlIds)}
            </div>
            <div class="bracket-col">
              <div class="bracket-col-head">Final y Bronce</div>
              ${renderMatchCard(t, t.playoffs.final, hlIds)}
              ${renderMatchCard(t, t.playoffs.thirdPlace, hlIds)}
            </div>
          </div>` : '<p class="muted" style="margin:8px 0">Completa todas las jornadas de la fase regular para cruzar a los 4 primeros clasificados.</p>'}
        </div>`;
      }
    } else {
    // Cuadro de Ganadores
    bracketsHtml += `<div class="bracket-section">
      <div class="bracket-section-title win"><span>${t.format === 'double' ? '🏆 Cuadro de Ganadores (Invictos)' : '⚡ Cuadro Principal'}</span><span>${t.participantIds.length} competidores</span></div>
      <div class="bracket-scroll"><div class="bracket-rounds">
        ${wRounds.map(({ r }) => `<div class="bracket-col">
          <div class="bracket-col-head">${esc(r[0] ? r[0].label : 'Ronda')}</div>
          ${r.map((m) => renderMatchCard(t, m, hlIds)).join('')}
        </div>`).join('')}
      </div></div>
    </div>`;

    // 3.º puesto en eliminación directa
    if (t.format === 'single' && t.thirdPlace) {
      bracketsHtml += `<div class="bracket-section">
        <div class="bracket-section-title los"><span>🥉 Combate por el 3.º puesto (Bronce)</span><span>Al mejor de 3</span></div>
        <div style="max-width:300px">${renderMatchCard(t, t.thirdPlace, hlIds)}</div>
      </div>`;
    }

    // Cuadro de Repesca + Gran Final (+ Bracket Reset) en Doble Eliminación
    if (t.format === 'double') {
      bracketsHtml += `<div class="bracket-section">
        <div class="bracket-section-title los"><span>🔄 Cuadro de Repesca (1 derrota — quien pierde aquí queda eliminado)</span><span>${t.losers.length} rondas</span></div>
        <div class="bracket-scroll"><div class="bracket-rounds">
          ${lRounds.map(({ r }) => `<div class="bracket-col">
            <div class="bracket-col-head">${esc(r[0] ? r[0].label : 'Repesca')}</div>
            ${r.map((m) => renderMatchCard(t, m, hlIds)).join('')}
          </div>`).join('')}
        </div></div>
      </div>`;

      bracketsHtml += `<div class="bracket-section">
        <div class="bracket-section-title fin"><span>🔥 Gran Final Oficial (Invicto vs Repesca)</span><span>Al mejor de 5</span></div>
        <div class="bracket-rounds">
          <div class="bracket-col">${renderMatchCard(t, t.gf, hlIds)}</div>
          ${t.gfReset && t.gfReset.active ? `<div class="bracket-col">${renderMatchCard(t, t.gfReset, hlIds)}</div>` : ''}
        </div>
      </div>`;
    }

    }

    wrap.innerHTML = `
      ${postHtml}
      <div class="card">
        <div class="tourney-toolbar">
          <div>
            <h2>${esc(t.edition)} · ${fmtLabel} · ${armLabel}</h2>
            <div class="muted">${t.done ? 'Torneo finalizado' : `${playable.length} cruce(s) listo(s) para disputar`}</div>
          </div>
          <div class="btn-row">
            <input id="inp-t-search" class="tourney-search" type="text" placeholder="🔍 Buscar luchador en el cuadro..." value="${esc(state.searchQuery)}">
            <button id="btn-t-final-only" class="btn small ${state.finalPhaseOnly ? 'active-toggle' : 'ghost'}" type="button">🏆 Solo fase final</button>
            ${!t.done ? `
              <button id="btn-sim-wave" class="btn small ghost" type="button">⚡ Simular ronda actual</button>
              <button id="btn-sim-all" class="btn small primary" type="button">⚡ Simular torneo entero</button>
              <button id="btn-broadcast-finals" class="btn small gold" type="button">📺 Retransmitir fase final</button>
            ` : ''}
            <button id="btn-del-tourney" class="btn small ghost" type="button">🗑 Cerrar cuadro</button>
          </div>
        </div>
        ${bracketsHtml}
      </div>
    `;
  }

  function createTournamentFromProfiles(pool, opts) {
    state.excludedNotice = [];
    const eligible = [];
    pool.forEach((p) => {
      const susp = CAR.getActiveSuspension(state.medSusp, p.name);
      if (susp) state.excludedNotice.push({ name: p.name, untilTs: susp.untilTs, daysLeft: susp.daysLeft });
      else eligible.push(p);
    });

    const minReq = opts.format === 'league' ? 4 : opts.format === 'double' ? 3 : 2;
    if (eligible.length < minReq) {
      const msg = `Se necesitan al menos ${minReq} competidores aptos (sin baja médica) para este formato. Aptos actuales: ${eligible.length}.`;
      $('#t-create-msg').textContent = msg;
      $('#t-create-msg').classList.remove('hidden');
      renderTourneyView();
      return false;
    }
    $('#t-create-msg').classList.add('hidden');
    // v2.2: campamento entre torneos si el torneo anterior ya se cerró
    const campRes = CAR.runCampBetweenTournaments ? CAR.runCampBetweenTournaments(state.profiles, state.tourney) : { changed: [], logs: [] };
    state.campLogs = campRes.logs || [];
    if (campRes.changed && campRes.changed.length) {
      campRes.changed.forEach((cp) => { saveProfile(cp); });
    }

    state.tourney = TRN.createTournament(eligible, {
      format: opts.format,
      arm: opts.arm,
      order: opts.order,
      edition: opts.edition || ('Edición #' + state.nextEdition),
      eloMap: state.elo
    });
    state.searchQuery = '';
    state.finalPhaseOnly = false;
    saveMetaAll();
    renderTourneyView();
    return true;
  }

  async function quickSimMatch(matchId) {
    const t = state.tourney;
    if (!t) return;
    const m = TRN.findMatch(t, matchId);
    if (!m || m.done) return;
    const matchArm = m.arm || (t.arm === 'A' ? 'D' : t.arm) || 'D';
    const medChk = TRN.checkPreMatchMedical ? TRN.checkPreMatchMedical(t, m.id) : null;
    if (medChk && medChk.walkover) {
      TRN.recordResult(t, m.id, medChk.winnerSlotIdx, [0, 0], 'Walkover (retiro médico)', { walkover: true, retiredId: medChk.retiredId, reason: medChk.reason });
      if (t.done && !t.recordedInHof) {
        t.recordedInHof = true;
        HOF.recordTournament(state.hof, t);
        const champP = getProfileById(t.champion);
        const runnerName = t.runnerUp ? (t.names[t.runnerUp] || '') : '';
        if (champP) {
          champP.career.titles = (champP.career.titles || 0) + 1;
          await saveProfile(champP);
          state.reigningBelt = HOF.updateBelt(state.reigningBelt, champP.name, runnerName, t.arm === 'A' ? 'D' : t.arm, t.edition);
        }
        state.nextEdition = Math.max(state.nextEdition, (state.hof.history.length || 0) + 1);
      }
      await saveMetaAll();
      return;
    }
    const profA = getProfileById(m.slots[0]), profB = getProfileById(m.slots[1]);
    if (!profA || !profB) return;
    const res = SIM.simulateMatch(profA, profB, {
      arm: matchArm, bestOf: m.bestOf, runningFoul: !!t.runningFoul, stateA: profA.career, stateB: profB.career,
      nightWearA: TRN.getNightWear ? TRN.getNightWear(t, profA.id, matchArm) : null,
      nightWearB: TRN.getNightWear ? TRN.getNightWear(t, profB.id, matchArm) : null
    });
    await commitMatchOutcome(res, profA, profB, { tourneyMatchId: m.id, context: `${t.edition} · ${m.label}` });
  }

  async function simCurrentWave() {
    if (!state.tourney || state.tourney.done) return;
    const wave = TRN.currentWaveMatches(state.tourney);
    for (const m of wave) await quickSimMatch(m.id);
    renderTourneyView();
  }

  async function simEntireTourney() {
    if (!state.tourney || state.tourney.done) return;
    let guard = 0;
    while (!state.tourney.done && guard < 400) {
      guard++;
      const ready = TRN.playableMatches(state.tourney);
      if (!ready.length) break;
      for (const m of ready) await quickSimMatch(m.id);
    }
    renderTourneyView();
  }

  function runNextBroadcastMatch() {
    if (!state.tourney || state.tourney.done) {
      state.broadcast.active = false;
      setView('tourney');
      return;
    }
    const ready = TRN.playableMatches(state.tourney);
    if (!ready.length) {
      state.broadcast.active = false;
      setView('tourney');
      return;
    }
    const m = ready[0];
    const matchArm = m.arm || (state.tourney.arm === 'A' ? 'D' : state.tourney.arm) || 'D';
    const medChk = TRN.checkPreMatchMedical ? TRN.checkPreMatchMedical(state.tourney, m.id) : null;
    if (medChk && medChk.walkover) {
      quickSimMatch(m.id).then(() => runNextBroadcastMatch());
      return;
    }
    const profA = getProfileById(m.slots[0]), profB = getProfileById(m.slots[1]);
    if (!profA || !profB) { state.broadcast.active = false; setView('tourney'); return; }
    $('#broadcast-label').textContent = `📺 RETRANSMISIÓN EN DIRECTO · ${state.tourney.edition} · ${m.label}`;
    launchMatch(profA, profB, {
      runningFoul: !!state.tourney.runningFoul,
      arm: matchArm,
      bestOf: m.bestOf,
      tourneyMatchId: m.id,
      context: `${state.tourney.edition} · ${m.label}`,
      nightWearA: TRN.getNightWear ? TRN.getNightWear(state.tourney, profA.id, matchArm) : null,
      nightWearB: TRN.getNightWear ? TRN.getNightWear(state.tourney, profB.id, matchArm) : null,
      autoPlay: true
    });
  }

  // ==================== SALÓN DE LA FAMA ====================
  function renderHofView() {
    CAR.syncRealTimeHeal(state.profiles);
    $('#hof-belt-host').innerHTML = HOF.renderBeltCard(state.reigningBelt);
    $('#hof-records-wrap').innerHTML = HOF.renderRecordsHTML(state.records);

    // 1. Ranking ELO P4P
    const ranked = ELO.topRank(state.elo);
    const eloWrap = $('#hof-elo-wrap');
    if (!ranked.length) {
      eloWrap.innerHTML = '<div class="muted">Disputa combates o torneos para generar el ranking ELO Libra por Libra.</div>';
    } else {
      eloWrap.innerHTML = `<table class="data-table">
        <thead><tr><th>#</th><th>Competidor</th><th>ELO</th><th>Pico</th><th>Medallas</th><th>Pulsos</th></tr></thead>
        <tbody>
          ${ranked.slice(0, 30).map((r, i) => {
            const hp = (state.hof.players && state.hof.players[r.key]) || {};
            return `<tr>
              <td>${i === 0 ? '<span class="badge gold">#1 P4P</span>' : i + 1}</td>
              <td><button type="button" class="link-fighter" data-profile-name="${esc(r.name)}">${esc(r.name)}</button></td>
              <td><b>${Math.round(r.rating)}</b></td>
              <td>${Math.round(r.peak || r.rating)}</td>
              <td>${hp.titles ? `🥇${hp.titles} ` : ''}${hp.silver ? `🥈${hp.silver} ` : ''}${hp.bronze ? `🥉${hp.bronze}` : ''}</td>
              <td>${r.matches || 0}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
    }

    // 2. Bajas médicas activas (tiempo real)
    const activeMed = CAR.listActiveSuspensions(state.medSusp);
    const medWrap = $('#hof-med-wrap');
    if (!activeMed.length) {
      medWrap.innerHTML = '<div class="muted">✅ No hay competidores con baja médica activa en este momento.</div>';
    } else {
      medWrap.innerHTML = `<table class="data-table">
        <thead><tr><th>Competidor</th><th>Restan</th><th>Fecha de alta</th><th>Motivo</th><th></th></tr></thead>
        <tbody>
          ${activeMed.map((m) => `<tr>
            <td><button type="button" class="link-fighter" data-profile-name="${esc(m.name)}">${esc(m.name)}</button></td>
            <td><span class="badge danger">${m.daysLeft} d</span></td>
            <td>${CAR.formatDateEs(m.untilTs)}</td>
            <td class="muted">${esc(m.reason || '')}</td>
            <td><button class="btn ghost small" type="button" data-clear-med="${esc(m.key)}">${state.pendingMedClearKey === m.key ? '¿Confirmar?' : 'Alta'}</button></td>
          </tr>`).join('')}
        </tbody>
      </table>`;
    }

    // 3. Historial permanente de torneos
    const hist = state.hof.history || [];
    $('#hof-history-wrap').innerHTML = !hist.length
      ? '<div class="muted">Todavía no se ha completado ningún torneo.</div>'
      : `<table class="data-table">
          <thead><tr><th>Edición</th><th>Formato</th><th>Brazo</th><th>🥇 Campeón</th><th>🥈 Plata</th><th>🥉 Bronce</th><th>Notas</th></tr></thead>
          <tbody>
            ${hist.map((h) => `<tr>
              <td><b>${esc(h.edition)}</b></td>
              <td>${h.format === 'two_arm' ? 'Absoluto (2 brazos)' : h.format === 'league' ? 'Liga + Playoffs' : h.format === 'double' ? 'Doble eliminación (WAF)' : 'Eliminación directa'} (${h.participants})</td>
              <td>${h.arm === 'A' ? 'Derecho + Izq.' : h.arm === 'I' ? 'Izquierdo' : 'Derecho'}</td>
              <td><button type="button" class="link-fighter" data-profile-name="${esc(h.champion)}">${esc(h.champion)}</button></td>
              <td>${h.runnerUp ? `<button type="button" class="link-fighter" data-profile-name="${esc(h.runnerUp)}">${esc(h.runnerUp)}</button>` : '—'}</td>
              <td>${h.third ? `<button type="button" class="link-fighter" data-profile-name="${esc(h.third)}">${esc(h.third)}</button>` : '—'}</td>
              <td>${h.hadReset ? '<span class="badge warn">🔥 Bracket Reset</span> ' : ''}${h.format === 'two_arm' ? `<span class="badge ok">Der: ${esc(h.champD || '—')}</span> <span class="badge blue">Izq: ${esc(h.champI || '—')}</span>` : (!h.hadReset ? '—' : '')}</td>
            </tr>`).join('')}
          </tbody>
        </table>`;

    // 4. Desafíos contra 🔒 Alba
    const ch = state.hof.challenges || [];
    $('#hof-alba-wrap').innerHTML = !ch.length
      ? '<div class="muted">Sin desafíos contra 🔒 Alba registrados todavía.</div>'
      : `<table class="data-table">
          <thead><tr><th>Campeón del torneo</th><th>Rival de exhibición</th><th>Brazo</th><th>Resultado</th><th>Ganador</th></tr></thead>
          <tbody>
            ${ch.map((c) => `<tr>
              <td>${esc(c.challenger)}</td>
              <td>🔒 ${esc(c.defender)}</td>
              <td>${c.arm === 'I' ? 'Izquierdo' : 'Derecho'}</td>
              <td>${c.scores ? c.scores.join('-') : ''} · ${esc(c.method || '')}</td>
              <td><b>${esc(c.winner)}</b></td>
            </tr>`).join('')}
          </tbody>
        </table>`;
  }

  // ==================== MODAL FICHA COMPLETA ====================
  function openProfileModal(name) {
    if (!name) return;
    CAR.syncRealTimeHeal(state.profiles);
    state.openProfileName = name;
    const p = getProfileByName(name);
    $('#profile-body').innerHTML = PROF.renderProfileModal({
      name,
      profile: p,
      eloMap: state.elo,
      hof: state.hof,
      h2h: state.h2h,
      medSusp: state.medSusp,
      fights: state.fights
    });
    $('#dlg-profile').showModal();
  }

  function openSim100Modal(profA, profB, arm, bestOf) {
    if (!profA || !profB || profA.id === profB.id) {
      alert('Selecciona dos competidores distintos para simular 100 combates.');
      return;
    }
    state.lastSim100Ctx = { profA, profB, arm, bestOf };
    const r = SIM.simulateBatch(profA, profB, { count: 100, arm, bestOf, stateA: profA.career, stateB: profB.career });
    const armLbl = arm === 'I' ? 'Brazo izquierdo' : 'Brazo derecho';
    const boLbl = bestOf >= 5 ? `Supermatch Bo${bestOf}` : `Al mejor de ${bestOf}`;
    $('#sim100-body').innerHTML = `
      <div class="muted" style="margin-bottom:8px">100 combates silenciosos · <b>${armLbl}</b> · <b>${boLbl}</b> · Sin alterar récords, ELO, daño ni bajas médicas.</div>
      <div class="sim100-bar-wrap">
        <div class="sim100-bar-head">
          <span style="color:#f87171">🔴 ${esc(r.nameA)}: ${r.pctA}% (${r.winsA}/100)</span>
          <span style="color:#38bdf8">${r.pctB}% (${r.winsB}/100) · ${esc(r.nameB)} 🔵</span>
        </div>
        <div class="sim100-bar"><div class="sim100-bar-a" style="width:${r.pctA}%"></div></div>
      </div>
      <h4>📋 Desglose por método de victoria</h4>
      <div class="sim100-grid">
        <div class="stat-pill"><span>⚡ Flash Pin</span><b>${r.methods.flashPin}</b></div>
        <div class="stat-pill"><span>💥 Pin normal</span><b>${r.methods.pin}</b></div>
        <div class="stat-pill"><span>🪢 Strap Match</span><b>${r.methods.strap}</b></div>
        <div class="stat-pill"><span>⚖️ 2 faltas de codo</span><b>${r.methods.fouls}</b></div>
        <div class="stat-pill"><span>🛑 Parada médica (TKO)</span><b>${r.methods.medicalStop}</b></div>
      </div>
      <h4 style="margin-top:14px">💪 Telemetría media (100 combates)</h4>
      <div class="sim100-grid">
        <div class="stat-pill"><span>Pico medio 🔴 ${esc(r.nameA)}</span><b>${r.avgForceA} kg</b></div>
        <div class="stat-pill"><span>Pico medio 🔵 ${esc(r.nameB)}</span><b>${r.avgForceB} kg</b></div>
        <div class="stat-pill"><span>Duración media por ronda</span><b>${r.avgRoundSec} s</b></div>
      </div>
    `;
    if (!$('#dlg-sim100').open) $('#dlg-sim100').showModal();
  }

  // ==================== CARGA MASIVA ====================
  function updateBulkPreview() {
    const txt = $('#bulk-text').value;
    const res = BULK.parse(txt, { defSex: $('#bulk-def-sex').value });
    const prev = $('#bulk-preview');
    if (!txt.trim()) { prev.innerHTML = ''; return; }
    const esc2 = esc;
    const warns = res.warnings || [];
    let html = '<div>✅ Detectados: <b>' + res.rows.length + ' competidores válidos</b> · Formato: ' + esc2(res.delims.join(', ') || '—') +
      (res.errors.length ? ' · <span style="color:#fca5a5">⚠️ ' + res.errors.length + ' error(es)</span>' : '') + '</div>';
    html += res.errors.slice(0, 4).map((e) => '<div style="color:#fca5a5; font-size:12px">Línea ' + e.line + ': ' + esc2(e.error) + '</div>').join('');
    if (warns.length) {
      html += '<div class="bulk-warnings">' + warns.slice(0, 5).map((w) => '<div>Línea ' + w.line + ' (' + esc2(w.name) + '): ' + esc2(w.warning) + '</div>').join('') +
        (warns.length > 5 ? '<div>… y ' + (warns.length - 5) + ' competidores más con avisos.</div>' : '') + '</div>';
    }
    if (res.rows.length) {
      html += '<div class="bulk-detected"><table><thead><tr><th>#</th><th>Nombre</th><th>Sexo</th><th>Edad</th><th>Altura</th><th>Peso</th></tr></thead><tbody>' +
        res.rows.map((r, i) => {
          const d = r.data;
          return '<tr><td>' + (i + 1) + '</td><td>' + esc2(d.name) + '</td><td>' + (d.sex === 'F' ? 'Femenino' : 'Masculino') +
            (r.sexGiven ? '' : ' <span class="muted">(def.)</span>') + '</td><td>' + d.age + ' años</td><td>' + d.height + ' cm</td><td>' + d.weight + ' kg</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    prev.innerHTML = html;
  }

  async function runBulkImport() {
    const txt = $('#bulk-text').value;
    const res = BULK.parse(txt, { defSex: $('#bulk-def-sex').value });
    if (!res.rows.length) { alert('No hay líneas válidas para importar.'); return; }

    const mode = $('#bulk-mode').value;
    const preservedAlba = state.profiles.filter((p) => p.protected || CAR.isProtectedName(p.name));

    if (mode === 'replace') {
      const keepIds = new Set(preservedAlba.map((p) => p.id));
      for (const p of state.profiles) {
        if (!keepIds.has(p.id)) await DB.del('profiles', p.id);
      }
      state.profiles = preservedAlba.slice();
    }

    const existingByNorm = new Map(state.profiles.map((p) => [CAR.normName(p.name), p]));
    const imported = [];
    for (const row of res.rows) {
      const k = CAR.normName(row.data.name);
      if (existingByNorm.has(k)) {
        const prev = existingByNorm.get(k);
        // No sobreescribir el perfil protegido Alba si ya existía
        if (prev.protected) { imported.push(prev); continue; }
        Object.assign(prev, row.data);
        await saveProfile(prev);
        imported.push(prev);
      } else {
        const np = CAR.createProfile(row.data);
        state.profiles.push(np);
        existingByNorm.set(k, np);
        await saveProfile(np);
        imported.push(np);
      }
    }

    // Cuenta atrás opcional desde Carga masiva
    const cdDate = $('#bulk-cd-date').value, cdTime = $('#bulk-cd-time').value;
    if (cdDate && cdTime) {
      const ts = CD.madridToUtcTs(cdDate, cdTime);
      if (ts) {
        state.countdown = {
          date: cdDate, time: cdTime, targetTs: ts,
          title: ($('#bulk-cd-title').value || '').trim() || ($('#bulk-t-edition').value || 'TORNEO DE PULSOS')
        };
      }
    }

    $('#dlg-bulk').close();
    renderSetup();

    if ($('#bulk-auto-tourney').checked) {
      // Para el torneo automático, incluimos los importados (sin meter a Alba salvo que viniera en la lista)
      const pool = imported.filter((p) => !p.protected || res.rows.some((r) => CAR.normName(r.data.name) === CAR.normName(p.name)));
      createTournamentFromProfiles(pool, {
        format: $('#bulk-t-format').value,
        arm: $('#bulk-t-arm').value,
        order: $('#bulk-t-order').value,
        edition: ($('#bulk-t-edition').value || '').trim() || ('Edición #' + state.nextEdition),
        runningFoul: !!($('#t-running-foul') && $('#t-running-foul').checked)
      });
      setView('tourney');
    } else {
      await saveMetaAll();
    }
  }

  // ==================== EVENTOS GLOBALES ====================
  function bindEvents() {
    // Pestañas superiores
    $$('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    // Botones barra superior
    $('#btn-cd-pill').addEventListener('click', () => setView('tourney'));
    $('#btn-sound').addEventListener('click', () => {
      AUDIO.setSound(!AUDIO.isSoundOn());
      $('#btn-sound').textContent = AUDIO.isSoundOn() ? '🔊' : '🔇';
      $('#btn-sound').setAttribute('aria-pressed', String(AUDIO.isSoundOn()));
    });
    $('#btn-announcer').addEventListener('click', () => {
      AUDIO.setAnnouncer(!AUDIO.isAnnouncerOn());
      $('#btn-announcer').classList.toggle('active-toggle', AUDIO.isAnnouncerOn());
      $('#btn-announcer').setAttribute('aria-pressed', String(AUDIO.isAnnouncerOn()));
      if (AUDIO.isAnnouncerOn()) AUDIO.speak('Locutor activado. ¡Bienvenidos a Armwrestling Sim!');
    });
    $('#btn-reset').addEventListener('click', () => $('#dlg-reset').showModal());

    // Formulario de competidor
    ['#f-sex', '#f-age', '#f-height', '#f-weight', '#f-weighin', '#f-bf', '#f-grip', '#f-tendon', '#f-exp', '#f-dom'].forEach((s) => {
      if (!$(s)) return;
      $(s).addEventListener('input', updateAnthroPreview);
      $(s).addEventListener('change', updateAnthroPreview);
    });
    $('#btn-form-clear').addEventListener('click', clearFighterForm);
    $('#fighter-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const id = $('#f-id').value;
      const raw = {
        id: id || undefined,
        name: $('#f-name').value.trim(),
        sex: $('#f-sex').value,
        age: +$('#f-age').value,
        height: +$('#f-height').value,
        weight: +$('#f-weight').value,
        weighInKg: ($('#f-weighin') && $('#f-weighin').value !== '') ? +$('#f-weighin').value : undefined,
        bodyFat: +$('#f-bf').value,
        dom: $('#f-dom').value,
        domArm: $('#f-dom').value,
        grip: +$('#f-grip').value,
        tendon: +$('#f-tendon').value,
        exp: +$('#f-exp').value,
        skin: +$('#f-skin').value
      };
      if (!raw.name) return;
      const existing = id ? getProfileById(id) : null;
      if (existing) {
        Object.assign(existing, SIM.normalize(raw));
        if (CAR.isProtectedName(existing.name)) existing.protected = true;
        await saveProfile(existing);
      } else {
        const np = CAR.createProfile(raw);
        state.profiles.push(np);
        await saveProfile(np);
      }
      clearFighterForm();
      renderSetup();
    });

    // Biblioteca: editar / eliminar
    $('#lib-list').addEventListener('click', async (ev) => {
      const editBtn = ev.target.closest('[data-edit-id]');
      if (editBtn) { editFighter(editBtn.dataset.editId); return; }
      const delBtn = ev.target.closest('[data-del-id]');
      if (delBtn) {
        const p = getProfileById(delBtn.dataset.delId);
        if (!p || p.protected) return;
        state.profiles = state.profiles.filter((x) => x.id !== p.id);
        await DB.del('profiles', p.id);
        renderSetup();
      }
    });

    // Combate individual
    $('#btn-start-fight').addEventListener('click', () => {
      const warn = $('#fight-setup-warn');
      const pA = getProfileById($('#sel-corner-a').value);
      const pB = getProfileById($('#sel-corner-b').value);
      if (!pA || !pB || pA.id === pB.id) {
        warn.textContent = 'Selecciona dos competidores distintos para disputar el pulso.';
        warn.classList.remove('hidden');
        return;
      }
      const sA = CAR.getActiveSuspension(state.medSusp, pA.name);
      const sB = CAR.getActiveSuspension(state.medSusp, pB.name);
      if (sA || sB) {
        const parts = [];
        if (sA) parts.push(`${pA.name} (baja médica hasta ${CAR.formatDateEs(sA.untilTs)})`);
        if (sB) parts.push(`${pB.name} (baja médica hasta ${CAR.formatDateEs(sB.untilTs)})`);
        warn.textContent = '⛔ No se puede iniciar el pulso: ' + parts.join(' y ') + '.';
        warn.classList.remove('hidden');
        return;
      }
      warn.classList.add('hidden');
      launchMatch(pA, pB, {
        arm: $('#sel-fight-arm').value,
        bestOf: Number($('#sel-fight-bo').value) || 3,
        showFaceOff: $('#chk-faceoff').checked,
        context: 'Pulso individual'
      });
    });

    // Controles de reproducción en Combate
    $('#btn-open-radar').addEventListener('click', () => {
      const pA = getProfileById($('#sel-corner-a').value);
      const pB = getProfileById($('#sel-corner-b').value);
      if (!pA || !pB) return;
      openCompareModal(pA, pB);
    });
    $('#btn-fight-radar').addEventListener('click', () => {
      const am = state.activeMatch;
      if (am) openCompareModal(am.profA, am.profB);
    });
    $('#cmp-sel-a').addEventListener('change', renderCompareModalBody);
    $('#cmp-sel-b').addEventListener('change', renderCompareModalBody);
    $('#btn-cmp-close').addEventListener('click', () => $('#dlg-compare').close());

    $('#btn-replay-025').addEventListener('click', () => startReplay(0.25));
    $('#btn-replay-050').addEventListener('click', () => startReplay(0.5));
    $('#btn-replay-stop').addEventListener('click', () => stopReplay());

    $('#btn-fight-ppv-card').addEventListener('click', () => {
      const am = state.activeMatch;
      if (!am) return;
      downloadMatchPPVCard({ res: am.res, profA: am.profA, profB: am.profB, context: am.opts.context || 'Pulso oficial' });
    });
    $('#summary-content').addEventListener('click', (ev) => {
      if (ev.target.closest('#btn-summary-ppv-card') && state.lastResult) {
        downloadMatchPPVCard(state.lastResult);
      }
    });

    const syncRf = (src, dst) => { const a = $(src), b = $(dst); if (a && b) a.addEventListener('change', () => { b.checked = a.checked; }); };
    syncRf('#chk-running-foul', '#chk-running-foul-arena');
    syncRf('#chk-running-foul-arena', '#chk-running-foul');

    $('#btn-play-toggle').addEventListener('click', () => {
      const am = state.activeMatch;
      if (!am || am.committed) return;
      if (am.playing) { stopPlaybackTimer(); renderFightView(); }
      else startPlayback();
    });
    $('#btn-step-next').addEventListener('click', () => {
      const am = state.activeMatch;
      if (!am || am.committed) return;
      stopPlaybackTimer();
      advanceStep();
    });
    $('#btn-skip-end').addEventListener('click', () => finishActiveMatch());
    $('#btn-go-summary').addEventListener('click', () => setView('summary'));
    $('#btn-back-tourney').addEventListener('click', () => setView('tourney'));
    $('#btn-stop-broadcast').addEventListener('click', () => {
      state.broadcast.active = false;
      stopPlaybackTimer();
      setView('tourney');
    });

    // Filtro de división WAF en Biblioteca
    $('#lib-div-filter').addEventListener('change', (ev) => {
      state.libDivFilter = ev.target.value;
      renderSetup();
    });

    // Laboratorio Simular 100 combates (desde Competidores y desde Combate)
    $('#btn-sim-100').addEventListener('click', () => {
      const pA = getProfileById($('#sel-corner-a').value);
      const pB = getProfileById($('#sel-corner-b').value);
      openSim100Modal(pA, pB, $('#sel-fight-arm').value, Number($('#sel-fight-bo').value) || 3);
    });
    $('#btn-fight-sim-100').addEventListener('click', () => {
      if (!state.activeMatch) return;
      const { profA, profB, res } = state.activeMatch;
      openSim100Modal(profA, profB, res.summary.arm, res.summary.bestOf);
    });
    $('#btn-sim100-rerun').addEventListener('click', () => {
      if (!state.lastSim100Ctx) return;
      const { profA, profB, arm, bestOf } = state.lastSim100Ctx;
      openSim100Modal(profA, profB, arm, bestOf);
    });
    $('#btn-sim100-close').addEventListener('click', () => $('#dlg-sim100').close());

    // Carrera: descansar plantilla (reduce fatiga y actualiza lastHealTs, nunca acorta baja médica real)
    $('#btn-rest-all').addEventListener('click', async () => {
      const now = Date.now();
      for (const p of state.profiles) {
        const c = CAR.ensureCareer(p, now);
        c.damage = CAR.currentDamage(c, now);
        c.fatigue = 0;
        c.lastHealTs = now;
        await saveProfile(p);
      }
      renderCareerView();
    });

    // Torneo: crear (respetando filtro de categoría de peso WAF)
    $('#btn-create-tourney').addEventListener('click', () => {
      const divId = $('#t-division') ? $('#t-division').value : 'all';
      const nonProt = state.profiles.filter((p) => !p.protected && SIM.matchesDivision(p.weighInKg != null && isFinite(+p.weighInKg) && +p.weighInKg > 0 ? +p.weighInKg : p.weight, divId));
      const allDiv = state.profiles.filter((p) => SIM.matchesDivision(p.weighInKg != null && isFinite(+p.weighInKg) && +p.weighInKg > 0 ? +p.weighInKg : p.weight, divId));
      const minNeed = $('#t-format').value === 'league' ? 4 : ($('#t-format').value === 'two_arm' ? 3 : 2);
      const usePool = nonProt.length >= minNeed ? nonProt : allDiv;
      createTournamentFromProfiles(usePool, {
        format: $('#t-format').value,
        arm: $('#t-arm').value,
        order: $('#t-order').value,
        edition: ($('#t-edition').value || '').trim() || ('Edición #' + state.nextEdition),
        runningFoul: !!($('#t-running-foul') && $('#t-running-foul').checked)
      });
    });

    $('#tourney-active-wrap').addEventListener('click', async (ev) => {
      const playBtn = ev.target.closest('[data-play-match]');
      if (playBtn && state.tourney) {
        const m = TRN.findMatch(state.tourney, playBtn.dataset.playMatch);
        if (!m) return;
        const pA = getProfileById(m.slots[0]), pB = getProfileById(m.slots[1]);
        if (!pA || !pB) return;
        launchMatch(pA, pB, {
          runningFoul: !!state.tourney.runningFoul,
          arm: m.arm || (state.tourney.arm === 'A' ? 'D' : state.tourney.arm),
          nightWearA: TRN.getNightWear ? TRN.getNightWear(state.tourney, pA.id, m.arm || state.tourney.arm) : null,
          nightWearB: TRN.getNightWear ? TRN.getNightWear(state.tourney, pB.id, m.arm || state.tourney.arm) : null,
          bestOf: m.bestOf,
          tourneyMatchId: m.id,
          context: `${state.tourney.edition} · ${m.label}`,
          forceFaceOff: TRN.isFinalPhaseMatch(state.tourney, m)
        });
        return;
      }
      const simBtn = ev.target.closest('[data-sim-match]');
      if (simBtn && state.tourney) {
        await quickSimMatch(simBtn.dataset.simMatch);
        renderTourneyView();
        return;
      }
      if (ev.target.closest('#btn-sim-regular') && state.tourney && state.tourney.format === 'league') {
        const regMatches = [];
        (state.tourney.leagueRounds || []).forEach((r) => r.forEach((m) => { if (!m.done) regMatches.push(m); }));
        for (const m of regMatches) { await quickSimMatch(m.id); }
        renderTourneyView();
        return;
      }
      if (ev.target.closest('#btn-sim-wave')) { await simCurrentWave(); return; }
      if (ev.target.closest('#btn-sim-all')) { await simEntireTourney(); return; }
      if (ev.target.closest('#btn-broadcast-finals')) {
        state.broadcast.active = true;
        runNextBroadcastMatch();
        return;
      }
      if (ev.target.closest('#btn-t-final-only')) {
        state.finalPhaseOnly = !state.finalPhaseOnly;
        renderTourneyView();
        return;
      }
      if (ev.target.closest('#btn-del-tourney')) {
        state.tourney = null;
        await saveMetaAll();
        renderTourneyView();
        return;
      }
      if (ev.target.closest('#btn-challenge-alba') && state.tourney && state.tourney.done) {
        const champ = getProfileById(state.tourney.champion);
        const alba = getAlbaProfile();
        if (!champ || !alba) return;
        launchMatch(champ, alba, {
          arm: state.tourney.arm === 'A' ? 'D' : state.tourney.arm,
          bestOf: 5,
          isAlbaChallenge: true,
          context: `Superpelea de exhibición vs 🔒 ${alba.name} (no vale título)`,
          forceFaceOff: true
        });
        return;
      }
      if (ev.target.closest('#btn-download-poster') && state.tourney && state.tourney.done) {
        const chron = BCAST.buildChronicle(state.tourney);
        const url = BCAST.generatePosterDataURL(chron);
        const a = document.createElement('a');
        a.href = url;
        a.download = `armwrestling-poster-${state.tourney.id}.png`;
        a.click();
      }
    });

    $('#tourney-active-wrap').addEventListener('input', (ev) => {
      if (ev.target && ev.target.id === 'inp-t-search') {
        state.searchQuery = ev.target.value;
        const pos = ev.target.selectionStart;
        renderTourneyView();
        const inp = $('#inp-t-search');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      }
    });

    // Cuenta atrás: acciones delegadas
    $('#countdown-host').addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-cd-action]');
      if (!btn) return;
      const act = btn.dataset.cdAction;
      if (act === 'edit') {
        $('#cd-in-title').value = (state.countdown && state.countdown.title) || 'NOCHE DE PULSOS · TORNEO OFICIAL';
        $('#cd-in-date').value = (state.countdown && state.countdown.date) || new Date().toISOString().slice(0, 10);
        $('#cd-in-time').value = (state.countdown && state.countdown.time) || '21:00';
        $('#dlg-countdown').showModal();
      } else if (act === 'clear') {
        state.countdown = null;
        await saveMetaAll();
        renderCountdownUI();
      } else if (act === 'fullscreen') {
        openCdOverlay();
      }
    });

    $('#btn-cd-fs-close').addEventListener('click', closeCdOverlay);
    $('#btn-cd-fs-real').addEventListener('click', () => {
      const ov = $('#cd-fs-overlay');
      if (ov.requestFullscreen) ov.requestFullscreen().catch(() => {});
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !$('#cd-fs-overlay').classList.contains('hidden')) closeCdOverlay();
    });
    $('#btn-cd-cancel').addEventListener('click', () => $('#dlg-countdown').close());
    $('#btn-cd-save').addEventListener('click', async () => {
      const date = $('#cd-in-date').value, time = $('#cd-in-time').value;
      const ts = CD.madridToUtcTs(date, time);
      if (!ts) { alert('Introduce una fecha y hora válidas.'); return; }
      state.countdown = { date, time, targetTs: ts, setAt: Date.now(), title: ($('#cd-in-title').value || '').trim() || 'NOCHE DE PULSOS · TORNEO OFICIAL' };
      state.cdBellRungFor = null;
      await saveMetaAll();
      $('#dlg-countdown').close();
      renderCountdownUI();
    });

    // Carga masiva
    const openBulk = () => {
      $('#bulk-t-edition').value = 'Edición #' + state.nextEdition;
      updateBulkPreview();
      $('#dlg-bulk').showModal();
    };
    $('#btn-open-bulk').addEventListener('click', openBulk);
    $('#btn-tourney-bulk').addEventListener('click', openBulk);
    $('#bulk-text').addEventListener('input', updateBulkPreview);
    $('#bulk-def-sex').addEventListener('change', updateBulkPreview);
    $('#btn-bulk-cancel').addEventListener('click', () => $('#dlg-bulk').close());
    $('#btn-bulk-import').addEventListener('click', runBulkImport);
    $('#btn-bulk-template').addEventListener('click', () => {
      const blob = new Blob([BULK.templateCSV()], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'plantilla-armwrestling.csv';
      a.click();
    });

    // Exportar / Importar JSON
    $('#btn-export-json').addEventListener('click', async () => {
      const dump = await DB.exportAll();
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `armwrestling-sim-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });
    $('#inp-import-json').addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        await DB.importAll(data);
        await loadAll();
        setView(state.view);
      } catch (e) {
        alert('Error al importar JSON: ' + e.message);
      }
      ev.target.value = '';
    });

    // Cara a Cara modal
    $('#btn-fo-cancel').addEventListener('click', () => { state.pendingLaunch = null; $('#dlg-faceoff').close(); });
    $('#btn-fo-start').addEventListener('click', () => {
      $('#dlg-faceoff').close();
      const p = state.pendingLaunch;
      state.pendingLaunch = null;
      if (p) launchMatch(p.profA, p.profB, p.opts);
    });

    // Ficha completa modal (delegación global en document)
    document.addEventListener('click', (ev) => {
      const link = ev.target.closest('[data-profile-name]');
      if (link) openProfileModal(link.dataset.profileName);
    });
    $('#btn-prof-close').addEventListener('click', () => $('#dlg-profile').close());

    // Bajas médicas en Salón de la Fama (botón discreto de dos clics)
    $('#hof-med-wrap').addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-clear-med]');
      if (!btn) return;
      const k = btn.dataset.clearMed;
      if (state.pendingMedClearKey === k) {
        CAR.clearSuspension(state.medSusp, k);
        state.pendingMedClearKey = null;
        await saveMetaAll();
      } else {
        state.pendingMedClearKey = k;
      }
      renderHofView();
    });

    // Reiniciar modal
    $('#btn-reset-cancel').addEventListener('click', () => $('#dlg-reset').close());
    $('#btn-reset-tourney-only').addEventListener('click', async () => {
      state.tourney = null;
      await saveMetaAll();
      $('#dlg-reset').close();
      renderTourneyView();
    });
    $('#btn-reset-all').addEventListener('click', async () => {
      // Conservar 🔒 Alba, Salón de la Fama, ELO, H2H, Cinturón y bajas médicas activas
      const albaOnly = state.profiles.filter((p) => p.protected || CAR.isProtectedName(p.name));
      const keepIds = new Set(albaOnly.map((p) => p.id));
      for (const p of state.profiles) {
        if (!keepIds.has(p.id)) await DB.del('profiles', p.id);
      }
      state.profiles = albaOnly;
      state.tourney = null;
      state.activeMatch = null;
      state.lastResult = null;
      state.excludedNotice = [];
      await saveMetaAll();
      $('#dlg-reset').close();
      setView(state.view);
    });
  }

  // ==================== ARRANQUE ====================
  async function init() {
    await loadAll();
    await syncHeal();
    bindEvents();
    $('#btn-sound').textContent = AUDIO.isSoundOn() ? '🔊' : '🔇';
    $('#btn-announcer').classList.toggle('active-toggle', AUDIO.isAnnouncerOn());
    setView('tourney'); // Arrancar siempre en Torneo
    setInterval(renderCountdownUI, 1000);
    setInterval(() => { syncHeal(); }, 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) syncHeal();
    });
  }

  root.AApp = {
    syncRealTimeHeal: (nowMs) => syncHeal(nowMs),
    getState: () => state
  };

  init();
})(typeof self !== 'undefined' ? self : this);
