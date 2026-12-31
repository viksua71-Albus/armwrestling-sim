/* Armwrestling Sim v1.2 — Ficha oficial del competidor con daño actual en tiempo real y balance Derecho vs Izquierdo. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.AProfile = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderProfileModal(ctx) {
    const { name, profile, eloMap, hof, h2h, medSusp, fights } = ctx;
    const norm = root.AElo ? root.AElo.normName : (s) => String(s || '').toLowerCase();
    const key = norm(name);
    const eloEntry = (eloMap && eloMap[key]) ? eloMap[key] : { name, rating: 1000, peak: 1000, matches: 0, history: [] };
    const susp = root.ACareer ? root.ACareer.getActiveSuspension(medSusp, name) : null;
    const hofP = (hof && hof.players && hof.players[key]) ? hof.players[key] : { titles: 0, silver: 0, bronze: 0, albaWins: 0 };
    const fNorm = profile && root.ASim ? root.ASim.normalize(profile) : null;
    const curDmg = profile && root.ACareer ? root.ACareer.currentDamage(profile.career) : 0;
    const chDmg = profile && profile.career ? (Number(profile.career.chronic) || 0) : 0;
    const curElbow = profile && root.ACareer && root.ACareer.currentElbowLoad ? root.ACareer.currentElbowLoad(profile.career) : 0;
    const armStats = root.ACareer ? root.ACareer.getArmStats(profile || { name }, fights) : { D: { w: 0, l: 0 }, I: { w: 0, l: 0 } };

    const rivals = [];
    if (h2h && typeof h2h === 'object') {
      Object.values(h2h).forEach((rec) => {
        if (!rec) return;
        const ka = norm(rec.a), kb = norm(rec.b);
        if (ka === key) rivals.push({ opp: rec.b, w: rec.winsA, l: rec.winsB });
        else if (kb === key) rivals.push({ opp: rec.a, w: rec.winsB, l: rec.winsA });
      });
    }
    rivals.sort((a, b) => (b.w + b.l) - (a.w + a.l));

    const recent = (fights || []).filter((f) => norm(f.nameA) === key || norm(f.nameB) === key).slice(0, 8);
    const styleObj = fNorm && root.ASim.STYLES[fNorm.preferredStyle] ? root.ASim.STYLES[fNorm.preferredStyle] : null;

    return `<div class="prof-modal-wrap" data-open-profile-name="${esc(name)}">
      <div class="prof-header">
        <div class="prof-av">${root.AFaces ? root.AFaces.avatarSVG(profile || { name }, -1) : ''}</div>
        <div class="prof-title-col">
          <h3>${profile && profile.protected ? '🔒 ' : ''}${esc(name)}</h3>
          <div class="prof-badges">
            <span class="badge gold">ELO ${Math.round(eloEntry.rating)} (pico ${Math.round(eloEntry.peak || eloEntry.rating)})</span>
            ${fNorm ? `<span class="badge blue">${esc(fNorm.weightClass)}</span>` : ''}
            ${hofP.titles ? `<span class="badge">🥇 ${hofP.titles} títulos</span>` : ''}
            ${hofP.silver ? `<span class="badge">🥈 ${hofP.silver}</span>` : ''}
            ${hofP.bronze ? `<span class="badge">🥉 ${hofP.bronze}</span>` : ''}
            ${styleObj ? `<span class="badge">${styleObj.icon} ${styleObj.label}</span>` : ''}
            ${susp ? `<span class="badge danger">🏥 Baja médica: ${susp.daysLeft} d (alta ${root.ACareer.formatDateEs(susp.untilTs)})</span>` : '<span class="badge ok">✅ Apto para competir</span>'}
          </div>
        </div>
      </div>

      <div class="arm-balance-bar">
        <div class="stat-pill"><span>💪 Balance Brazo Derecho</span><b>${armStats.D.w} V - ${armStats.D.l} D</b></div>
        <div class="stat-pill"><span>💪 Balance Brazo Izquierdo</span><b>${armStats.I.w} V - ${armStats.I.l} D</b></div>
        <div class="stat-pill"><span>🩹 Daño actual (tiempo real)</span><b id="prof-cur-dmg">${curDmg.toFixed(1)}% <span class="muted">(crónico ${chDmg.toFixed(1)}%)</span></b></div>
        <div class="stat-pill"><span>🦾 Carga crónica de codo (tiempo real)</span><b id="prof-elbow-load">${curElbow.toFixed(1)}% <span class="muted">${curElbow >= 55 ? '⚠️ riesgo tendón' : curElbow >= 25 ? 'desgaste activo' : 'óptimo'}</span></b></div>
      </div>

      ${fNorm ? `
        <div class="prof-grid">
          <div class="stat-pill"><span>Altura / Peso</span><b>${fNorm.height} cm · ${fNorm.weight} kg</b></div>
          <div class="stat-pill"><span>⚖️ Pesaje báscula</span><b id="prof-weighin">${fNorm.weighInKg} kg ${fNorm.weightCutKg > 0 ? `<span class="muted">(corte -${fNorm.weightCutKg} kg)</span>` : '<span class="muted">(sin corte)</span>'}</b></div>
          <div class="stat-pill"><span>Antebrazo</span><b>${fNorm.forearmCm} cm</b></div>
          <div class="stat-pill"><span>Bíceps</span><b>${fNorm.bicepCm} cm</b></div>
          <div class="stat-pill"><span>Muñeca</span><b>${fNorm.wristCm} cm</b></div>
          <div class="stat-pill"><span>Palanca</span><b>${fNorm.leverCm} cm</b></div>
          <div class="stat-pill"><span>Mano</span><b>${fNorm.handCm} cm</b></div>
          <div class="stat-pill"><span>Brazo dom.</span><b>${fNorm.dom === 'I' ? 'Izquierdo' : 'Derecho'}</b></div>
          <div class="stat-pill"><span>Récord total</span><b>${profile.career ? `${profile.career.wins || 0}-${profile.career.losses || 0}` : '0-0'}</b></div>
        </div>
      ` : '<p class="muted">Este competidor ya no está en la lista activa, pero conserva su historial permanente en el Salón de la Fama.</p>'}

      <div class="prof-section">
        <h4>📈 Evolución ELO (Libra por Libra)</h4>
        ${root.AElo ? root.AElo.renderChartSVG(eloEntry) : ''}
      </div>

      ${rivals.length ? `
        <div class="prof-section">
          <h4>🔥 Historial de revanchas (Head-to-Head)</h4>
          <div class="h2h-chips">
            ${rivals.slice(0, 8).map((r) => `<span class="h2h-chip">${esc(r.opp)}: <b>${r.w}-${r.l}</b></span>`).join('')}
          </div>
        </div>
      ` : ''}

      ${recent.length ? `
        <div class="prof-section">
          <h4>📋 Últimos pulsos registrados</h4>
          <ul class="recent-list">
            ${recent.map((f) => {
              const isA = norm(f.nameA) === key;
              const opp = isA ? f.nameB : f.nameA;
              const won = norm(f.winnerName) === key;
              return `<li><span class="badge ${won ? 'ok' : 'danger'}">${won ? 'WIN' : 'LOSS'}</span> vs <b>${esc(opp)}</b> · ${f.scores ? f.scores.join('-') : ''} · ${esc(f.method || '')} (${f.arm === 'I' ? 'Izq' : 'Der'})</li>`;
            }).join('')}
          </ul>
        </div>
      ` : ''}
    </div>`;
  }

  return { renderProfileModal };
});
