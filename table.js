/* Armwrestling Sim v1.0 — Mesa oficial de pulsos SVG en directo y mapa anatómico de tensión del brazo. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ATable = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function stressColor(v) {
    if (v >= 75) return '#ef4444';
    if (v >= 48) return '#f59e0b';
    return '#22c55e';
  }

  // Mesa de pulsos SVG interactiva vista en perspectiva cenital-frontal
  // angle: -90 (Pin Rojo / gana A) .. 0 (centro) .. +90 (Pin Azul / gana B)
  function renderTableSVG(st) {
    st = st || {};
    const angle = clamp(Number(st.angle) || 0, -90, 90);
    const strapped = !!st.strapped;
    const tension = clamp(Number(st.tension) || 35, 0, 100);
    const nameA = st.nameA || 'Esquina Roja';
    const nameB = st.nameB || 'Esquina Azul';
    const armLabel = st.arm === 'I' ? 'IZQUIERDO' : 'DERECHO';
    const foulBy = st.foulBy != null ? st.foulBy : -1;
    const pinWinner = st.pinWinner != null ? st.pinWinner : -1;

    // El pivote de los antebrazos está en el centro (360, 232), largo de antebrazo ~126 px
    // rot = angle * 0.72 grados para que ±90° toque exactamente la almohadilla de pin visual
    const rot = angle * 0.74;
    const glowAlpha = (0.15 + (tension / 100) * 0.55).toFixed(2);
    const glowColor = tension >= 78 ? '#f59e0b' : angle < -30 ? '#ef4444' : angle > 30 ? '#38bdf8' : '#e2e8f0';

    // Barra de probabilidad / dominio en la parte inferior del SVG
    const domPctA = Math.round(clamp(50 - (angle / 90) * 50, 4, 96));

    return `<svg class="arm-table-svg" viewBox="0 0 720 340" role="img" aria-label="Mesa de pulsos en directo">
      <defs>
        <linearGradient id="tblTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e2636"/>
          <stop offset="100%" stop-color="#0f141e"/>
        </linearGradient>
        <linearGradient id="armRed" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f87171"/>
          <stop offset="100%" stop-color="#b91c1c"/>
        </linearGradient>
        <linearGradient id="armBlue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#1d4ed8"/>
        </linearGradient>
        <radialGradient id="tensionHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${glowColor}" stop-opacity="${glowAlpha}"/>
          <stop offset="100%" stop-color="${glowColor}" stop-opacity="0"/>
        </radialGradient>
        <filter id="softGlow">
          <feGaussianBlur stdDeviation="4" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      <!-- Fondo arena -->
      <rect x="0" y="0" width="720" height="340" rx="16" fill="#090c12"/>
      <ellipse cx="360" cy="140" rx="260" ry="120" fill="url(#tensionHalo)"/>

      <!-- Cabecera de mesa -->
      <text x="24" y="28" fill="#f87171" font-size="13" font-weight="800" letter-spacing="0.06em">🔴 ${esc(nameA.slice(0, 24))}</text>
      <text x="360" y="28" fill="#eab308" font-size="12" font-weight="800" text-anchor="middle" letter-spacing="0.14em">MESA WAF · BRAZO ${armLabel}</text>
      <text x="696" y="28" fill="#38bdf8" font-size="13" font-weight="800" text-anchor="end" letter-spacing="0.06em">${esc(nameB.slice(0, 24))} 🔵</text>

      <!-- Estructura metálica de la mesa -->
      <path d="M90 238 L630 238 L660 288 L60 288 Z" fill="url(#tblTop)" stroke="#334155" stroke-width="2.5"/>
      <rect x="90" y="230" width="540" height="12" rx="4" fill="#253045" stroke="#475569" stroke-width="1.5"/>

      <!-- Clavijas laterales (hand pegs) -->
      <rect x="112" y="198" width="10" height="36" rx="4" fill="#94a3b8"/>
      <rect x="598" y="198" width="10" height="36" rx="4" fill="#94a3b8"/>

      <!-- Almohadillas de PIN (izquierda = gana Rojo, derecha = gana Azul) -->
      <g>
        <rect x="148" y="206" width="84" height="24" rx="6" fill="${pinWinner === 0 ? '#ef4444' : '#3f151b'}" stroke="#ef4444" stroke-width="2"/>
        <text x="190" y="222" fill="#fecaca" font-size="11" font-weight="800" text-anchor="middle">PIN ROJO</text>
      </g>
      <g>
        <rect x="488" y="206" width="84" height="24" rx="6" fill="${pinWinner === 1 ? '#0ea5e9' : '#0f2842'}" stroke="#38bdf8" stroke-width="2"/>
        <text x="530" y="222" fill="#bae6fd" font-size="11" font-weight="800" text-anchor="middle">PIN AZUL</text>
      </g>

      <!-- Almohadillas de CODO (centrales) -->
      <rect x="292" y="218" width="60" height="18" rx="5" fill="${foulBy === 0 ? '#f59e0b' : '#1e293b'}" stroke="${foulBy === 0 ? '#fbbf24' : '#ef4444'}" stroke-width="2"/>
      <rect x="368" y="218" width="60" height="18" rx="5" fill="${foulBy === 1 ? '#f59e0b' : '#1e293b'}" stroke="${foulBy === 1 ? '#fbbf24' : '#38bdf8'}" stroke-width="2"/>
      <text x="322" y="230" fill="#cbd5e1" font-size="9" font-weight="700" text-anchor="middle">CODO A</text>
      <text x="398" y="230" fill="#cbd5e1" font-size="9" font-weight="700" text-anchor="middle">CODO B</text>

      <!-- Arco graduado de ángulo -->
      <path d="M220 226 A140 140 0 0 1 500 226" fill="none" stroke="#334155" stroke-width="1.5" stroke-dasharray="5 5"/>
      <line x1="360" y1="86" x2="360" y2="104" stroke="#eab308" stroke-width="2"/>

      <!-- Antebrazos y manos entrelazadas rotando alrededor de (360, 224) -->
      <g transform="translate(360, 224) rotate(${rot.toFixed(1)})">
        <!-- Antebrazo A (Rojo) -->
        <path d="M-24 0 L-10 -112 L4 -112 L-4 0 Z" fill="url(#armRed)" stroke="#fecaca" stroke-width="1.5"/>
        <!-- Antebrazo B (Azul) -->
        <path d="M24 0 L10 -112 L-4 -112 L4 0 Z" fill="url(#armBlue)" stroke="#bae6fd" stroke-width="1.5"/>
        <!-- Puños bloqueados -->
        <ellipse cx="0" cy="-118" rx="26" ry="18" fill="#e2b89b" stroke="#0f172a" stroke-width="2.5" filter="url(#softGlow)"/>
        <path d="M-16 -124 Q0 -110 16 -124" fill="none" stroke="#9a6b4e" stroke-width="2.5"/>
        <path d="M-14 -112 Q0 -104 14 -112" fill="none" stroke="#9a6b4e" stroke-width="2"/>
        ${strapped ? `
          <!-- Correa oficial WAF -->
          <rect x="-28" y="-127" width="56" height="8" rx="3" fill="#eab308" stroke="#111827" stroke-width="1.5"/>
          <rect x="-24" y="-114" width="48" height="6" rx="2" fill="#f59e0b" stroke="#111827" stroke-width="1.2"/>
        ` : ''}
      </g>

      <!-- Etiquetas de estado en vivo -->
      ${strapped ? `<g transform="translate(360, 56)"><rect x="-86" y="-14" width="172" height="24" rx="12" fill="#422006" stroke="#eab308" stroke-width="1.5"/><text x="0" y="2" fill="#fde047" font-size="11" font-weight="800" text-anchor="middle">🪢 CORREA OFICIAL ATADA</text></g>` : ''}
      ${foulBy >= 0 ? `<g transform="translate(360, 84)"><rect x="-94" y="-13" width="188" height="22" rx="11" fill="#451a03" stroke="#f59e0b" stroke-width="1.5"/><text x="0" y="2" fill="#fcd34d" font-size="11" font-weight="800" text-anchor="middle">⚖️ FALTA DE CODO (${foulBy === 0 ? 'ROJO' : 'AZUL'})</text></g>` : ''}

      <!-- Indicador numérico de ángulo y tensión -->
      <text x="86" y="315" fill="#94a3b8" font-size="11" font-weight="700">ÁNGULO: <tspan fill="#f8fafc">${Math.round(angle)}°</tspan></text>
      <text x="360" y="315" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">TENSIÓN EN MESA: <tspan fill="${stressColor(tension)}">${Math.round(tension)}%</tspan></text>
      <text x="634" y="315" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="end">DOMINIO ROJO: <tspan fill="#f87171">${domPctA}%</tspan></text>

      <!-- Barra de dominio -->
      <rect x="86" y="324" width="548" height="7" rx="3.5" fill="#1d4ed8"/>
      <rect x="86" y="324" width="${Math.round(548 * domPctA / 100)}" height="7" rx="3.5" fill="#ef4444"/>
      <line x1="360" y1="322" x2="360" y2="333" stroke="#f8fafc" stroke-width="2"/>
    </svg>`;
  }

  // Mapa anatómico de tensión del brazo (Húmero/Hombro, Tendón del bíceps, Codo, Antebrazo/Pronador, Muñeca/Mano)
  function renderArmMedicalSVG(med, fighterName) {
    med = med || { bicepTendon: 0, elbowStrain: 0, wristPronator: 0, humerusRisk: 0 };
    const cHum = stressColor(med.humerusRisk);
    const cBic = stressColor(med.bicepTendon);
    const cElb = stressColor(med.elbowStrain);
    const cWri = stressColor(med.wristPronator);

    return `<svg class="arm-med-svg" viewBox="0 0 380 220" role="img" aria-label="Mapa de tensión del brazo de ${esc(fighterName || '')}">
      <rect x="0" y="0" width="380" height="220" rx="12" fill="#0d121b" stroke="#1f2937"/>
      <text x="16" y="22" fill="#e2e8f0" font-size="12" font-weight="800">MAPA ANATÓMICO · ${esc((fighterName || '').slice(0, 26))}</text>

      <!-- Silueta anatómica del brazo flexionado en posición de pulso -->
      <!-- Hombro / Húmero -->
      <path d="M56 58 L108 134" stroke="${cHum}" stroke-width="22" stroke-linecap="round" opacity="0.32"/>
      <line x1="56" y1="58" x2="108" y2="134" stroke="${cHum}" stroke-width="7" stroke-linecap="round"/>
      <!-- Bíceps / Tendón distal -->
      <path d="M72 78 Q106 94 116 128" fill="none" stroke="${cBic}" stroke-width="11" stroke-linecap="round"/>
      <!-- Articulación de Codo -->
      <circle cx="112" cy="140" r="16" fill="${cElb}" opacity="0.32"/>
      <circle cx="112" cy="140" r="8" fill="${cElb}" stroke="#0f172a" stroke-width="2"/>
      <!-- Antebrazo / Pronador -->
      <line x1="112" y1="140" x2="196" y2="86" stroke="${cWri}" stroke-width="16" stroke-linecap="round" opacity="0.32"/>
      <line x1="112" y1="140" x2="196" y2="86" stroke="${cWri}" stroke-width="6" stroke-linecap="round"/>
      <!-- Muñeca y mano -->
      <circle cx="202" cy="82" r="11" fill="${cWri}" stroke="#0f172a" stroke-width="2"/>

      <!-- Etiquetas clínicas con porcentajes -->
      <g font-size="11" font-weight="700">
        <line x1="68" y1="64" x2="225" y2="48" stroke="#475569" stroke-dasharray="3 3"/>
        <circle cx="229" cy="48" r="4" fill="${cHum}"/>
        <text x="238" y="52" fill="#cbd5e1">Húmero: <tspan fill="${cHum}">${med.humerusRisk}%</tspan></text>

        <line x1="100" y1="98" x2="225" y2="86" stroke="#475569" stroke-dasharray="3 3"/>
        <circle cx="229" cy="86" r="4" fill="${cBic}"/>
        <text x="238" y="90" fill="#cbd5e1">Tendón bíceps: <tspan fill="${cBic}">${med.bicepTendon}%</tspan></text>

        <line x1="126" y1="140" x2="225" y2="128" stroke="#475569" stroke-dasharray="3 3"/>
        <circle cx="229" cy="128" r="4" fill="${cElb}"/>
        <text x="238" y="132" fill="#cbd5e1">Codo: <tspan fill="${cElb}">${med.elbowStrain}%</tspan></text>

        <line x1="186" y1="96" x2="225" y2="168" stroke="#475569" stroke-dasharray="3 3"/>
        <circle cx="229" cy="168" r="4" fill="${cWri}"/>
        <text x="238" y="172" fill="#cbd5e1">Muñeca/Pron.: <tspan fill="${cWri}">${med.wristPronator}%</tspan></text>
      </g>

      <text x="16" y="204" fill="#94a3b8" font-size="10">Verde &lt;48% (estable) · Ámbar 48–74% (sobrecarga) · Rojo ≥75% (riesgo alto)</text>
    </svg>`;
  }

  // Gráfica SVG de carga tendinosa acumulada por ronda
  function renderStrainChartSVG(rounds, names) {
    rounds = rounds || [];
    if (!rounds.length) return '';
    const W = 540, H = 170, padL = 38, padR = 16, padT = 20, padB = 28;
    const iw = W - padL - padR, ih = H - padT - padB;
    const n = rounds.length;
    const xOf = (i) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const yOf = (v) => padT + ih - (clamp(v, 0, 100) / 100) * ih;

    const ptsA = rounds.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r.strainSnap[0]).toFixed(1)}`).join(' ');
    const ptsB = rounds.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r.strainSnap[1]).toFixed(1)}`).join(' ');

    return `<svg class="strain-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de carga tendinosa por ronda">
      <rect x="0" y="0" width="${W}" height="${H}" rx="10" fill="#0d121b" stroke="#1f2937"/>
      ${[0, 25, 50, 75, 100].map((v) => `
        <line x1="${padL}" y1="${yOf(v)}" x2="${W - padR}" y2="${yOf(v)}" stroke="#1e293b" stroke-width="1"/>
        <text x="${padL - 6}" y="${yOf(v) + 4}" fill="#64748b" font-size="10" text-anchor="end">${v}%</text>
      `).join('')}
      ${n > 1 ? `<polyline fill="none" stroke="#ef4444" stroke-width="2.5" points="${ptsA}"/>` : ''}
      ${n > 1 ? `<polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="${ptsB}"/>` : ''}
      ${rounds.map((r, i) => `
        <circle cx="${xOf(i)}" cy="${yOf(r.strainSnap[0])}" r="4" fill="#ef4444"/>
        <circle cx="${xOf(i)}" cy="${yOf(r.strainSnap[1])}" r="4" fill="#38bdf8"/>
        <text x="${xOf(i)}" y="${H - 8}" fill="#94a3b8" font-size="10" text-anchor="middle">R${r.round}</text>
      `).join('')}
      <text x="${padL}" y="13" fill="#f87171" font-size="10" font-weight="700">● ${esc((names[0] || 'A').slice(0, 22))}</text>
      <text x="${W - padR}" y="13" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="end">● ${esc((names[1] || 'B').slice(0, 22))}</text>
    </svg>`;
  }

  return { renderTableSVG, renderArmMedicalSVG, renderStrainChartSVG, stressColor };
});
