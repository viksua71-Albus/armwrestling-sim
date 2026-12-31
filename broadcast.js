/* Armwrestling Sim v1.0 — Cara a cara previo, Crónica oficial del torneo y generador de Póster PNG (1200×675). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.ABroadcast = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderFaceOff(pA, pB, opts) {
    opts = opts || {};
    const a = root.ASim.normalize(pA), b = root.ASim.normalize(pB);
    const arm = opts.arm === 'I' ? 'I' : 'D';
    const odds = root.ASim.winOdds(a, b, arm);
    const h2h = opts.h2h || null;
    const eloA = opts.eloA || 1000, eloB = opts.eloB || 1000;
    const stA = root.ASim.STYLES[a.preferredStyle], stB = root.ASim.STYLES[b.preferredStyle];

    const rows = [
      ['ELO P4P', eloA, eloB],
      ['Altura', a.height + ' cm', b.height + ' cm'],
      ['Peso', a.weight + ' kg', b.weight + ' kg'],
      ['Antebrazo', a.forearmCm + ' cm', b.forearmCm + ' cm'],
      ['Bíceps', a.bicepCm + ' cm', b.bicepCm + ' cm'],
      ['Muñeca', a.wristCm + ' cm', b.wristCm + ' cm'],
      ['Palanca', a.leverCm + ' cm', b.leverCm + ' cm'],
      ['Mano', a.handCm + ' cm', b.handCm + ' cm'],
      ['Estilo', stA.icon + ' ' + stA.label, stB.icon + ' ' + stB.label],
      ['Cuotas', odds.oddsA.toFixed(2) + ' (' + odds.probA + '%)', odds.oddsB.toFixed(2) + ' (' + odds.probB + '%)']
    ];

    return `<div class="faceoff-box">
      <div class="faceoff-kicker">🔥 CARA A CARA OFICIAL · ${esc(opts.label || 'COMBATE')} · BRAZO ${arm === 'I' ? 'IZQUIERDO' : 'DERECHO'} · AL MEJOR DE ${opts.bestOf || 3}</div>
      ${h2h ? `<div class="faceoff-h2h">🔥 REVANCHA · Balance directo: <b>${esc(a.name)} ${h2h.winsA} - ${h2h.winsB} ${esc(b.name)}</b></div>` : ''}
      <div class="faceoff-fighters">
        <div class="fo-side red">
          ${root.AFaces.avatarSVG(a, 0)}
          <div class="fo-name">${pA.protected ? '🔒 ' : ''}${esc(a.name)}</div>
          <div class="fo-sub">Récord: ${pA.career ? `${pA.career.wins || 0}-${pA.career.losses || 0}` : '0-0'}</div>
        </div>
        <div class="fo-vs">VS</div>
        <div class="fo-side blue">
          ${root.AFaces.avatarSVG(b, 1)}
          <div class="fo-name">${pB.protected ? '🔒 ' : ''}${esc(b.name)}</div>
          <div class="fo-sub">Récord: ${pB.career ? `${pB.career.wins || 0}-${pB.career.losses || 0}` : '0-0'}</div>
        </div>
      </div>
      <table class="fo-table">
        <tbody>
          ${rows.map(([lbl, va, vb]) => `<tr><td class="r">${esc(va)}</td><td class="c">${esc(lbl)}</td><td class="l">${esc(vb)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>`;
  }

  function buildChronicle(t) {
    if (!t || !t.done) return null;
    const played = root.ATourney.allMatches(t).filter((m) => m.done && !m.bye && m.stats);
    let fastest = null, strongest = null, longest = null, worstSusp = null, strapMatches = 0, totalFouls = 0;

    played.forEach((m) => {
      const st = m.stats;
      const nA = t.names[m.slots[0]] || 'A', nB = t.names[m.slots[1]] || 'B';
      if (st.strapCount > 0) strapMatches++;
      totalFouls += (st.totalFouls || 0);
      if (!fastest || st.durationSec < fastest.durationSec) fastest = { durationSec: st.durationSec, winner: t.names[m.winner], label: m.label };
      if (!longest || st.durationSec > longest.durationSec) longest = { durationSec: st.durationSec, pair: `${nA} vs ${nB}`, label: m.label };
      if (!strongest || st.maxForceKg > strongest.kg) strongest = { kg: st.maxForceKg, by: st.maxForceBy === 0 ? nA : nB, label: m.label };
      if (st.maxSuspDays > 0 && (!worstSusp || st.maxSuspDays > worstSusp.days)) worstSusp = { days: st.maxSuspDays, by: st.maxSuspBy === 0 ? nA : nB, label: m.label };
    });

    return {
      edition: t.edition,
      formatLabel: t.format === 'league' ? 'Liga (todos contra todos + Playoffs Top 4)' : t.format === 'two_arm' ? 'Campeonato a dos brazos (Absoluto)' : t.format === 'league' ? 'Liga + Playoffs Top 4' : t.format === 'double' ? 'Doble eliminación oficial (WAF)' : 'Eliminación directa',
      armLabel: t.arm === 'A' ? 'Derecho + Izquierdo' : t.arm === 'I' ? 'Brazo izquierdo' : 'Brazo derecho',
      participants: t.participantIds.length,
      totalMatches: played.length,
      champion: t.names[t.champion] || '—',
      runnerUp: t.runnerUp ? (t.names[t.runnerUp] || '—') : '—',
      third: t.third ? (t.names[t.third] || '—') : '—',
      hadReset: !!(t.gfReset && t.gfReset.active && t.gfReset.done),
      exhibitionWinner: t.albaChallenge ? t.albaChallenge.winnerName : '',
      strapMatches,
      totalFouls,
      fastest,
      strongest,
      longest,
      worstSusp
    };
  }

  function renderChronicleHTML(c) {
    if (!c) return '';
    return `<div class="chronicle-card">
      <div class="chronicle-head">
        <div>
          <div class="chronicle-kicker">📰 CRÓNICA OFICIAL · ${esc(c.edition)}</div>
          <h3>🏆 ${esc(c.champion)} conquista el título (${esc(c.armLabel)})</h3>
        </div>
        <button id="btn-download-poster" class="btn primary small" type="button">🖼 Descargar póster PNG</button>
      </div>
      <p class="chronicle-lead">
        Tras <b>${c.totalMatches} pulsos oficiales</b> en formato <b>${esc(c.formatLabel)}</b> con ${c.participants} competidores,
        <b>${esc(c.champion)}</b> se coronó campeón por delante de <b>${esc(c.runnerUp)}</b> (🥈 Plata)${c.third && c.third !== '—' ? ` y <b>${esc(c.third)}</b> (🥉 Bronce)` : ''}.${c.hadReset ? ' La Gran Final llegó a un épico <b>desempate (Bracket Reset)</b> desde la repesca.' : ''}${c.exhibitionWinner ? ' En la superpelea de exhibición (no vale título), ganó <b>' + esc(c.exhibitionWinner) + '</b>. El campeón del torneo no cambia.' : ''}
      </p>
      <div class="chronicle-grid">
        ${c.strongest ? `<div class="ch-stat"><span>💥 Máximo pico de tracción</span><b>${c.strongest.kg} kg · ${esc(c.strongest.by)}</b></div>` : ''}
        ${c.fastest ? `<div class="ch-stat"><span>⚡ Pin más rápido</span><b>${c.fastest.durationSec} s · ${esc(c.fastest.winner)}</b></div>` : ''}
        ${c.longest ? `<div class="ch-stat"><span>🔥 Batalla más dura</span><b>${c.longest.durationSec} s · ${esc(c.longest.pair)}</b></div>` : ''}
        <div class="ch-stat"><span>🪢 Correas / ⚖️ Faltas</span><b>${c.strapMatches} con correa · ${c.totalFouls} faltas</b></div>
        ${c.worstSusp ? `<div class="ch-stat"><span>🏥 Baja médica más larga</span><b>${c.worstSusp.days} días · ${esc(c.worstSusp.by)}</b></div>` : ''}
      </div>
    </div>`;
  }

  // Genera un póster oficial 1200×675 en PNG (dataURL)
  function generatePosterDataURL(c) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const g = canvas.getContext('2d');

    // Fondo acero oscuro + destellos carmesí y oro
    const bg = g.createLinearGradient(0, 0, 1200, 675);
    bg.addColorStop(0, '#090c12');
    bg.addColorStop(0.5, '#131926');
    bg.addColorStop(1, '#1c1014');
    g.fillStyle = bg;
    g.fillRect(0, 0, 1200, 675);

    const glow = g.createRadialGradient(600, 260, 40, 600, 260, 480);
    glow.addColorStop(0, 'rgba(234, 179, 8, 0.24)');
    glow.addColorStop(0.55, 'rgba(220, 38, 38, 0.12)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 1200, 675);

    // Marco dorado
    g.strokeStyle = '#eab308';
    g.lineWidth = 4;
    g.strokeRect(24, 24, 1152, 627);
    g.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    g.lineWidth = 1.5;
    g.strokeRect(36, 36, 1128, 603);

    // Cabecera
    g.fillStyle = '#eab308';
    g.font = '800 22px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.fillText(`💪 ARMWRESTLING SIM · ${(c.edition || 'EDICIÓN OFICIAL').toUpperCase()}`, 600, 88);

    g.fillStyle = '#cbd5e1';
    g.font = '700 18px system-ui, -apple-system, sans-serif';
    g.fillText(`${c.formatLabel.toUpperCase()}  ·  ${c.armLabel.toUpperCase()}  ·  ${c.participants} COMPETIDORES`, 600, 122);

    // Campeón principal
    g.fillStyle = '#facc15';
    g.font = '800 26px system-ui, -apple-system, sans-serif';
    g.fillText('🏆 CAMPEÓN OFICIAL', 600, 200);

    g.fillStyle = '#ffffff';
    g.font = '900 62px system-ui, -apple-system, sans-serif';
    g.fillText((c.champion || '—').slice(0, 28), 600, 272);

    // Podio Plata y Bronce
    g.fillStyle = '#1e293b';
    g.fillRect(140, 320, 430, 86);
    g.fillRect(630, 320, 430, 86);
    g.strokeStyle = '#94a3b8';
    g.lineWidth = 2;
    g.strokeRect(140, 320, 430, 86);
    g.strokeStyle = '#d97706';
    g.strokeRect(630, 320, 430, 86);

    g.fillStyle = '#cbd5e1';
    g.font = '700 16px system-ui, -apple-system, sans-serif';
    g.fillText('🥈 SUBCAMPEÓN (PLATA)', 355, 352);
    g.fillStyle = '#f8fafc';
    g.font = '800 26px system-ui, -apple-system, sans-serif';
    g.fillText((c.runnerUp || '—').slice(0, 24), 355, 388);

    g.fillStyle = '#fbbf24';
    g.font = '700 16px system-ui, -apple-system, sans-serif';
    g.fillText('🥉 TERCER PUESTO (BRONCE)', 845, 352);
    g.fillStyle = '#f8fafc';
    g.font = '800 26px system-ui, -apple-system, sans-serif';
    g.fillText((c.third || '—').slice(0, 24), 845, 388);

    // Destacados
    const stats = [
      c.strongest ? `💥 Pico tracción: ${c.strongest.kg} kg (${c.strongest.by})` : '💥 Pulsos oficiales WAF',
      c.fastest ? `⚡ Pin más rápido: ${c.fastest.durationSec} s (${c.fastest.winner})` : `⚔️ ${c.totalMatches} pulsos disputados`,
      `🪢 Correas: ${c.strapMatches}  ·  ⚖️ Faltas de codo: ${c.totalFouls}`
    ];
    g.fillStyle = '#0f172a';
    g.fillRect(100, 448, 1000, 128);
    g.strokeStyle = '#334155';
    g.strokeRect(100, 448, 1000, 128);

    g.fillStyle = '#e2e8f0';
    g.font = '700 21px system-ui, -apple-system, sans-serif';
    stats.forEach((line, idx) => {
      g.fillText(line.slice(0, 68), 600, 488 + idx * 34);
    });

    g.fillStyle = '#94a3b8';
    g.font = '600 15px system-ui, -apple-system, sans-serif';
    g.fillText('ARMWRESTLING SIM v1.5 · SIMULADOR DE PULSOS PROFESIONALES', 600, 618);

    return canvas.toDataURL('image/png');
  }

  
  // Tarjeta PPV descargable en PNG (1200x675) de cualquier combate o Supermatch
  function generateMatchCardDataURL(res, profA, profB, opts) {
    opts = opts || {};
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const g = canvas.getContext('2d');
    const s = res.summary;
    const fA = res.fighters[0], fB = res.fighters[1];
    const mA = s.medical[0], mB = s.medical[1];

    // Fondo PPV arena con focos rojo/azul y halo dorado
    g.fillStyle = '#060910';
    g.fillRect(0, 0, 1200, 675);

    const redGlow = g.createRadialGradient(140, 320, 20, 140, 320, 480);
    redGlow.addColorStop(0, 'rgba(220, 38, 38, 0.36)');
    redGlow.addColorStop(1, 'rgba(6, 9, 16, 0)');
    g.fillStyle = redGlow;
    g.fillRect(0, 0, 1200, 675);

    const blueGlow = g.createRadialGradient(1060, 320, 20, 1060, 320, 480);
    blueGlow.addColorStop(0, 'rgba(14, 165, 233, 0.34)');
    blueGlow.addColorStop(1, 'rgba(6, 9, 16, 0)');
    g.fillStyle = blueGlow;
    g.fillRect(0, 0, 1200, 675);

    const goldGlow = g.createRadialGradient(600, 220, 10, 600, 220, 360);
    goldGlow.addColorStop(0, 'rgba(234, 179, 8, 0.22)');
    goldGlow.addColorStop(1, 'rgba(6, 9, 16, 0)');
    g.fillStyle = goldGlow;
    g.fillRect(0, 0, 1200, 675);

    // Rejilla sutil de estadio
    g.strokeStyle = 'rgba(255,255,255,0.03)';
    g.lineWidth = 1;
    for (let x = 0; x <= 1200; x += 36) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 675); g.stroke(); }
    for (let y = 0; y <= 675; y += 36) { g.beginPath(); g.moveTo(0, y); g.lineTo(1200, y); g.stroke(); }

    // Marco dorado exterior
    g.strokeStyle = '#ca8a04';
    g.lineWidth = 5;
    g.strokeRect(20, 20, 1160, 635);
    g.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    g.lineWidth = 1.5;
    g.strokeRect(30, 30, 1140, 615);

    // Cabecera PPV
    g.textAlign = 'center';
    g.fillStyle = '#eab308';
    g.font = '900 18px system-ui, -apple-system, sans-serif';
    const ctxLabel = (opts.context || (s.isSupermatch ? ('SUPERMATCH Bo' + s.bestOf) : 'PULSO OFICIAL')).toUpperCase();
    g.fillText(`🏆 ${ctxLabel}  ·  💪 ${s.armLabel.toUpperCase()}  ·  Bo${s.bestOf}`, 600, 72);

    g.fillStyle = '#f8fafc';
    g.font = '900 34px system-ui, -apple-system, sans-serif';
    g.fillText(`${fA.name.toUpperCase().slice(0, 20)}   VS   ${fB.name.toUpperCase().slice(0, 20)}`, 600, 118);

    // Paneles de ambos competidores
    function drawCorner(x, f, m, idx, isWin) {
      const col = idx === 0 ? '#ef4444' : '#38bdf8';
      g.fillStyle = 'rgba(15, 23, 42, 0.86)';
      g.fillRect(x, 150, 360, 286);
      g.strokeStyle = isWin ? '#facc15' : col;
      g.lineWidth = isWin ? 3.5 : 2;
      g.strokeRect(x, 150, 360, 286);

      // Avatar circular con iniciales
      const cx = x + 180, cy = 224;
      g.beginPath();
      g.arc(cx, cy, 44, 0, Math.PI * 2);
      g.fillStyle = idx === 0 ? '#7f1d1d' : '#0c4a6e';
      g.fill();
      g.lineWidth = 3.5;
      g.strokeStyle = isWin ? '#facc15' : col;
      g.stroke();

      const initials = f.name.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';
      g.fillStyle = '#ffffff';
      g.font = '900 30px system-ui, -apple-system, sans-serif';
      g.textAlign = 'center';
      g.fillText(initials, cx, cy + 11);

      if (isWin) {
        g.fillStyle = '#facc15';
        g.font = '900 15px system-ui, -apple-system, sans-serif';
        g.fillText('🏆 GANADOR OFICIAL', cx, 174);
      } else {
        g.fillStyle = col;
        g.font = '800 13px system-ui, -apple-system, sans-serif';
        g.fillText(idx === 0 ? 'ESQUINA ROJA' : 'ESQUINA AZUL', cx, 174);
      }

      g.fillStyle = '#f8fafc';
      g.font = '900 24px system-ui, -apple-system, sans-serif';
      g.fillText(f.name.slice(0, 22), cx, 304);

      g.fillStyle = '#94a3b8';
      g.font = '600 15px system-ui, -apple-system, sans-serif';
      g.fillText(`${f.weight} kg · ${f.weightClass} · Antebr. ${f.forearmCm} cm`, cx, 332);

      g.fillStyle = '#fde68a';
      g.font = '800 18px system-ui, -apple-system, sans-serif';
      g.fillText(`💥 Pico: ${m.peakForceKg} kg`, cx, 368);

      g.fillStyle = '#cbd5e1';
      g.font = '600 14px system-ui, -apple-system, sans-serif';
      g.fillText(`Resistencia: ${m.staminaEnd}%  ·  Faltas: ${m.fouls}  ·  Estrés: ${m.overallStress}/100`, cx, 400);
    }

    drawCorner(56, fA, mA, 0, s.winner === 0);
    drawCorner(784, fB, mB, 1, s.winner === 1);

    // Marcador central
    g.textAlign = 'center';
    g.fillStyle = '#facc15';
    g.font = '900 84px system-ui, -apple-system, sans-serif';
    g.fillText(`${s.scores[0]} - ${s.scores[1]}`, 600, 265);

    // Pastilla de método de victoria
    g.fillStyle = 'rgba(234, 179, 8, 0.16)';
    g.fillRect(435, 290, 330, 38);
    g.strokeStyle = '#eab308';
    g.lineWidth = 1.5;
    g.strokeRect(435, 290, 330, 38);
    g.fillStyle = '#fef08a';
    g.font = '800 16px system-ui, -apple-system, sans-serif';
    g.fillText(String(s.method || 'Pin').toUpperCase().slice(0, 32), 600, 315);

    // Rondas R1 R2 ...
    const rList = res.rounds || [];
    const pillW = Math.min(82, Math.floor(330 / Math.max(1, rList.length)) - 6);
    const totalW = rList.length * (pillW + 6) - 6;
    let rx = 600 - totalW / 2;
    rList.forEach((rd, idx) => {
      g.fillStyle = rd.winner === 0 ? 'rgba(220,38,38,0.85)' : 'rgba(2,132,199,0.85)';
      g.fillRect(rx, 348, pillW, 34);
      g.strokeStyle = 'rgba(255,255,255,0.28)';
      g.lineWidth = 1;
      g.strokeRect(rx, 348, pillW, 34);
      g.fillStyle = '#fff';
      g.font = '800 13px system-ui, -apple-system, sans-serif';
      const icon = rd.flashPin ? '⚡' : rd.strapped ? '🪢' : '';
      g.fillText(`R${idx + 1}${icon}`, rx + pillW / 2, 370);
      rx += pillW + 6;
    });

    g.fillStyle = '#94a3b8';
    g.font = '600 14px system-ui, -apple-system, sans-serif';
    g.fillText(`Duración en mesa: ${s.durationSec} s  ·  Correas: ${s.strapCount}  ·  Faltas: ${s.totalFouls}`, 600, 416);

    // Franja inferior: maniobras destacadas y sello oficial
    g.fillStyle = 'rgba(15, 23, 42, 0.85)';
    g.fillRect(56, 464, 1088, 118);
    g.strokeStyle = '#334155';
    g.lineWidth = 1.5;
    g.strokeRect(56, 464, 1088, 118);

    const mans = (s.maneuvers || []).slice(0, 4).map((m) => `${m.icon} ${m.label} (${m.byName})`);
    g.fillStyle = '#fde68a';
    g.font = '800 17px system-ui, -apple-system, sans-serif';
    g.fillText(
      mans.length ? ('MANIOBRAS DESTACADAS:  ' + mans.join('  ·  ')).slice(0, 96) : `💥 PICO DE TRACCIÓN COMBINADO: ${mA.peakForceKg} kg vs ${mB.peakForceKg} kg`,
      600, 508
    );

    g.fillStyle = '#e2e8f0';
    g.font = '700 16px system-ui, -apple-system, sans-serif';
    g.fillText(`Ganador: ${s.winnerName}  ·  Método: ${s.method}  ·  Salidas en falso: ${s.falseStartCount || 0}`, 600, 550);

    g.fillStyle = '#94a3b8';
    g.font = '800 14px system-ui, -apple-system, sans-serif';
    g.fillText('ARMWRESTLING SIM v1.5  ·  TARJETA OFICIAL PPV', 600, 622);

    return canvas.toDataURL('image/png');
  }

  return { renderFaceOff, buildChronicle, renderChronicleHTML, generatePosterDataURL, generateMatchCardDataURL };
});
