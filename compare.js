/* Armwrestling Sim v1.4 — Comparador Cara a Cara con gráfico de radar SVG de 6 ejes y cuotas D/I. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'), require('./faces.js'));
  else root.ACompare = factory(root.ASim, root.AFaces);
})(typeof self !== 'undefined' ? self : this, function (SIM, FACES) {
  'use strict';

  const AXES = [
    { key: 'agarre', label: 'Agarre' },
    { key: 'muneca', label: 'Muñeca' },
    { key: 'biceps', label: 'Bíceps' },
    { key: 'palanca', label: 'Palanca' },
    { key: 'resistencia', label: 'Resistencia' },
    { key: 'explosividad', label: 'Explosividad' }
  ];

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function computeRadarAxes(raw) {
    const f = SIM.normalize(raw);
    const agarre = Math.round(clamp(f.grip * 5.2 + (f.forearmCm - 24) * 1.35 + (f.handCm - 16) * 1.5, 15, 99));
    const muneca = Math.round(clamp((f.cupping + f.pronation) * 0.31 + (f.wristCm - 14) * 1.8, 15, 99));
    const biceps = Math.round(clamp(f.backPressure * 0.48 + (f.bicepCm - 26) * 1.15 + f.tendon * 1.8, 15, 99));
    const palanca = Math.round(clamp((f.leverCm - 22) * 4.8 + f.pronation * 0.22 + (f.height - 155) * 0.22, 15, 99));
    const resistencia = Math.round(clamp(f.tendon * 4.8 + f.exp * 4.4 + (38 - Math.abs(f.age - 31)) * 0.58 + (30 - f.bodyFat) * 0.45, 15, 99));
    const explosividad = Math.round(clamp(f.sidePressure * 0.38 + f.overallPower * 0.25 + f.grip * 1.8 + (f.age <= 32 ? 9 : Math.max(0, 9 - (f.age - 32) * 0.45)), 15, 99));
    return { agarre, muneca, biceps, palanca, resistencia, explosividad, normalized: f };
  }

  function renderRadarSVG(rawA, rawB) {
    const a = computeRadarAxes(rawA);
    const b = computeRadarAxes(rawB);
    const cx = 210, cy = 192, R = 128;
    const n = AXES.length;

    const pt = (idx, val) => {
      const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      const r = (val / 100) * R;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    };

    const rings = [25, 50, 75, 100].map((lv) => {
      const pts = AXES.map((_, i) => pt(i, lv).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="#334155" stroke-width="${lv === 100 ? 1.5 : 1}" stroke-dasharray="${lv === 100 ? '' : '3 3'}"/>`;
    }).join('');

    const spokes = AXES.map((ax, i) => {
      const [x2, y2] = pt(i, 100);
      const [lx, ly] = pt(i, 121);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#334155" stroke-width="1"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="#e2e8f0" font-size="12" font-weight="800" text-anchor="${anchor}">${ax.label}</text>`;
    }).join('');

    const polyA = AXES.map((ax, i) => pt(i, a[ax.key]).map((v) => v.toFixed(1)).join(',')).join(' ');
    const polyB = AXES.map((ax, i) => pt(i, b[ax.key]).map((v) => v.toFixed(1)).join(',')).join(' ');

    const dotsA = AXES.map((ax, i) => {
      const [x, y] = pt(i, a[ax.key]);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#ef4444" stroke="#fff" stroke-width="1.3"/>`;
    }).join('');
    const dotsB = AXES.map((ax, i) => {
      const [x, y] = pt(i, b[ax.key]);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#38bdf8" stroke="#fff" stroke-width="1.3"/>`;
    }).join('');

    return `<svg class="radar-svg" viewBox="0 0 420 385" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Gráfico de radar comparativo de 6 ejes">
      <defs>
        <radialGradient id="radBg" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stop-color="#1e293b" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#0b101b" stop-opacity="0.95"/>
        </radialGradient>
      </defs>
      <rect width="420" height="385" rx="14" fill="url(#radBg)" stroke="#243045"/>
      ${rings}
      ${spokes}
      <polygon class="radar-poly-a" points="${polyA}" fill="rgba(239,68,68,0.28)" stroke="#ef4444" stroke-width="2.6"/>
      <polygon class="radar-poly-b" points="${polyB}" fill="rgba(56,189,248,0.26)" stroke="#38bdf8" stroke-width="2.6"/>
      ${dotsA}
      ${dotsB}
      <g transform="translate(22, 366)">
        <rect x="0" y="-10" width="12" height="12" rx="3" fill="#ef4444"/>
        <text x="18" y="0" fill="#fca5a5" font-size="11.5" font-weight="800">${esc(a.normalized.name.slice(0, 18))}</text>
        <rect x="200" y="-10" width="12" height="12" rx="3" fill="#38bdf8"/>
        <text x="218" y="0" fill="#7dd3fc" font-size="11.5" font-weight="800">${esc(b.normalized.name.slice(0, 18))}</text>
      </g>
    </svg>`;
  }

  function tacticalSummary(fA, fB) {
    const sA = fA.preferredStyle, sB = fB.preferredStyle;
    const stA = SIM.STYLES[sA], stB = SIM.STYLES[sB];
    if (sA === sB) {
      return `Choque espejo de <b>${stA.icon} ${stA.label}</b>: decidirá el detalle en ${sA === 'toproll' ? 'palanca y pronación' : sA === 'hook' ? 'bíceps y resistencia' : 'peso corporal y salida'}.`;
    }
    const aBeats = (sA === 'toproll' && sB === 'hook') || (sA === 'hook' && sB === 'press') || (sA === 'press' && sB === 'toproll');
    const win = aBeats ? fA : fB;
    const winSt = aBeats ? stA : stB;
    const loseSt = aBeats ? stB : stA;
    return `Ventaja táctica para <b>${esc(win.name)}</b>: su <b>${winSt.icon} ${winSt.label}</b> contrarresta naturalmente el <b>${loseSt.icon} ${loseSt.label}</b> rival (+7,5 % efectividad en mesa).`;
  }

  function renderCompareHTML(profA, profB, opts) {
    opts = opts || {};
    const a = computeRadarAxes(profA);
    const b = computeRadarAxes(profB);
    const fA = a.normalized, fB = b.normalized;
    const oddsD = SIM.winOdds(profA, profB, 'D');
    const oddsI = SIM.winOdds(profA, profB, 'I');
    const avA = FACES ? FACES.avatarSVG(profA, 0) : '';
    const avB = FACES ? FACES.avatarSVG(profB, 1) : '';
    const h2h = opts.h2h;

    const rows = AXES.map((ax) => {
      const va = a[ax.key], vb = b[ax.key];
      const winA = va > vb ? 'cmp-win-red' : '';
      const winB = vb > va ? 'cmp-win-blue' : '';
      return `<tr>
        <td class="num ${winA}"><b>${va}</b></td>
        <td class="cmp-ax-lbl">${ax.label}</td>
        <td class="num ${winB}"><b>${vb}</b></td>
      </tr>`;
    }).join('');

    return `
      <div class="cmp-head">
        <div class="cmp-side red">
          <div class="cmp-av">${avA}</div>
          <div>
            <div class="cmp-name">${profA.protected ? '🔒 ' : ''}${esc(fA.name)}</div>
            <div class="muted">${fA.weight} kg · ${esc(fA.weightClass)} · ${SIM.STYLES[fA.preferredStyle].icon} ${SIM.STYLES[fA.preferredStyle].label}</div>
            <div class="muted">ELO ${opts.eloA || 1500} · Brazo dom.: ${fA.dom === 'I' ? 'Izq.' : 'Der.'}</div>
          </div>
        </div>
        <div class="cmp-vs">
          <span>VS</span>
          ${h2h ? `<div class="badge warn">H2H ${h2h.winsA}-${h2h.winsB}</div>` : '<div class="badge">Primer cruce</div>'}
        </div>
        <div class="cmp-side blue">
          <div style="text-align:right">
            <div class="cmp-name">${profB.protected ? '🔒 ' : ''}${esc(fB.name)}</div>
            <div class="muted">${fB.weight} kg · ${esc(fB.weightClass)} · ${SIM.STYLES[fB.preferredStyle].icon} ${SIM.STYLES[fB.preferredStyle].label}</div>
            <div class="muted">ELO ${opts.eloB || 1500} · Brazo dom.: ${fB.dom === 'I' ? 'Izq.' : 'Der.'}</div>
          </div>
          <div class="cmp-av">${avB}</div>
        </div>
      </div>

      <div class="cmp-grid">
        <div class="cmp-radar-col">
          ${renderRadarSVG(profA, profB)}
        </div>
        <div class="cmp-stats-col">
          <table class="cmp-table">
            <thead><tr><th class="num" style="color:#f87171">ROJO</th><th style="text-align:center">EJE (0–100)</th><th class="num" style="color:#38bdf8">AZUL</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>

          <div class="cmp-tactic">${tacticalSummary(fA, fB)}</div>

          <div class="cmp-odds-grid">
            <div class="cmp-odds-box">
              <div class="cmp-odds-title">💪 Brazo Derecho</div>
              <div class="cmp-odds-row"><span style="color:#f87171"><b>${oddsD.probA}%</b> (${oddsD.oddsA}×)</span><span style="color:#38bdf8"><b>${oddsD.probB}%</b> (${oddsD.oddsB}×)</span></div>
              <div class="cmp-odds-bar"><div class="cmp-odds-fill-a" style="width:${oddsD.probA}%"></div></div>
            </div>
            <div class="cmp-odds-box">
              <div class="cmp-odds-title">💪 Brazo Izquierdo</div>
              <div class="cmp-odds-row"><span style="color:#f87171"><b>${oddsI.probA}%</b> (${oddsI.oddsA}×)</span><span style="color:#38bdf8"><b>${oddsI.probB}%</b> (${oddsI.oddsB}×)</span></div>
              <div class="cmp-odds-bar"><div class="cmp-odds-fill-a" style="width:${oddsI.probA}%"></div></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  return { AXES, computeRadarAxes, renderRadarSVG, renderCompareHTML };
});
