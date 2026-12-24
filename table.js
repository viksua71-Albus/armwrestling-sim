/* Armwrestling Sim v1.2 — Mesa oficial de pulsos SVG estilo retransmisión (920×400) y mapa anatómico de tensión del brazo. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ATable = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const SKINS = ['#fde4cf', '#f3cfa9', '#dda87d', '#b87d52', '#825132', '#52301d'];
  const SKIN_SHADE = ['#e5bc9c', '#d5a87c', '#b98259', '#945d36', '#63391f', '#3a1f10'];
  const HAIRS = ['#18181b', '#3f2718', '#78350f', '#b45309', '#52525b', '#d4d4d8'];

  function hash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function athleteColors(fighter, fallbackName) {
    const f = fighter || {};
    const h = hash(f.name || fallbackName || 'Atleta');
    const idx = Math.min(SKINS.length - 1, Math.max(0, f.skin != null ? Number(f.skin) : (h % SKINS.length)));
    return {
      skin: SKINS[idx],
      shade: SKIN_SHADE[idx],
      hair: HAIRS[(h >> 3) % HAIRS.length],
      isFem: f.sex === 'F',
      hasBeard: f.sex !== 'F' && ((h >> 9) % 3 === 0)
    };
  }

  function stressColor(v) {
    if (v >= 75) return '#ef4444';
    if (v >= 48) return '#f59e0b';
    return '#22c55e';
  }

  // Genera un segmento anatómico cónico (brazo o antebrazo) entre (x1,y1) con grosor r1 y (x2,y2) con grosor r2
  function taperedLimbPath(x1, y1, x2, y2, r1, r2, bulge) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const b = bulge || 0;
    const p1x = x1 + nx * r1, p1y = y1 + ny * r1;
    const p2x = x2 + nx * r2, p2y = y2 + ny * r2;
    const p3x = x2 - nx * r2, p3y = y2 - ny * r2;
    const p4x = x1 - nx * r1, p4y = y1 - ny * r1;
    const c1x = mx + nx * ((r1 + r2) / 2 + b), c1y = my + ny * ((r1 + r2) / 2 + b);
    const c2x = mx - nx * ((r1 + r2) / 2 + b * 0.35), c2y = my - ny * ((r1 + r2) / 2 + b * 0.35);
    return `M ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)} L ${p3x.toFixed(1)} ${p3y.toFixed(1)} Q ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p4x.toFixed(1)} ${p4y.toFixed(1)} Z`;
  }

  // Muñequera de color del equipo justo antes de la mano
  function wristWrapPath(x1, y1, x2, y2, r2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const t1 = Math.max(0.55, 1 - 30 / len);
    const t2 = Math.max(0.75, 1 - 12 / len);
    const ax = x1 + dx * t1, ay = y1 + dy * t1;
    const bx = x1 + dx * t2, by = y1 + dy * t2;
    const rw = r2 + 2.2;
    return `M ${(ax + nx * rw).toFixed(1)} ${(ay + ny * rw).toFixed(1)} L ${(bx + nx * rw).toFixed(1)} ${(by + ny * rw).toFixed(1)} L ${(bx - nx * rw).toFixed(1)} ${(by - ny * rw).toFixed(1)} L ${(ax - nx * rw).toFixed(1)} ${(ay - ny * rw).toFixed(1)} Z`;
  }

  // Arco SVG entre dos ángulos (en grados, donde 0° = arriba vertical, -90° = izquierda, +90° = derecha)
  function arcPath(cx, cy, r, degStart, degEnd) {
    const toRad = (d) => ((d - 90) * Math.PI) / 180;
    const a1 = toRad(degStart), a2 = toRad(degEnd);
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const sweep = degEnd >= degStart ? 1 : 0;
    const large = Math.abs(degEnd - degStart) > 180 ? 1 : 0;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  // Mesa de pulsos SVG estilo retransmisión (920×400)
  // angle: -90 (Pin Rojo / gana A a la izquierda) .. 0 (centro) .. +90 (Pin Azul / gana B a la derecha)
  const FOUL_SHORT = { elbow_off: 'CODO FUERA DEL PAD', losing_foul: 'POSICIÓN PERDEDORA', shoulder_below: 'HOMBRO BAJO LA MESA', intentional_slip: 'SLIP INTENCIONADO' };
  function foulLabel(t) { return FOUL_SHORT[t] || 'FALTA DE CODO'; }

  function renderTableSVG(st) {
    st = st || {};
    const angle = clamp(Number(st.angle) || 0, -90, 90);
    const strapped = !!st.strapped;
    const tension = clamp(Number(st.tension) || 35, 0, 100);
    const nameA = st.nameA || (st.fighterA && st.fighterA.name) || 'Esquina Roja';
    const nameB = st.nameB || (st.fighterB && st.fighterB.name) || 'Esquina Azul';
    const armLabel = st.arm === 'I' ? 'IZQUIERDO' : 'DERECHO';
    const refPhase = st.refPhase || null;
    const maneuver = st.maneuver || null;
    const replaySpeed = st.replaySpeed || null;
    const foulBy = st.foulBy != null ? st.foulBy : -1;
    const pinWinner = st.pinWinner != null ? st.pinWinner : (angle <= -85 ? 0 : angle >= 85 ? 1 : -1);

    const colA = athleteColors(st.fighterA, nameA);
    const colB = athleteColors(st.fighterB, nameB);

    const norm = angle / 90; // -1 (gana Rojo) .. 0 .. +1 (gana Azul)
    const blueOnTop = angle > 0; // Quien domina SIEMPRE se dibuja encima empujando al rival

    // Cinemática de cuerpos, hombros, codos y manos bloqueadas
    const pivotX = 460, pivotY = 266;
    const handRad = ((angle * 0.80 - 90) * Math.PI) / 180;
    const handR = 138;
    const hx = pivotX + handR * Math.cos(handRad);
    const hy = pivotY + handR * Math.sin(handRad);

    // Codos sobre las almohadillas centrales (se levantan visualmente si hay falta de codo)
    const exA = 426, eyA = foulBy === 0 ? 244 : 264;
    const exB = 494, eyB = foulBy === 1 ? 244 : 264;

    // Torsos y hombros unidos anatómicamente (sin huecos): quien gana inclina el cuerpo hacia su lado tirando
    const torsoXA = 186 + norm * 26;
    const torsoXB = 734 + norm * 26;
    const sxA = torsoXA + 42;
    const syA = 194 + (norm > 0 ? norm * 10 : -Math.abs(norm) * 6);
    const sxB = torsoXB - 42;
    const syB = 194 + (norm < 0 ? -norm * 10 : -Math.abs(norm) * 6);

    // Flexión de bíceps: mayor cuando el luchador tira hacia su lado
    const flexA = clamp(-norm, 0, 1);
    const flexB = clamp(norm, 0, 1);

    // Opacidad al sufrir pin
    const opA = pinWinner === 1 ? '0.58' : '1';
    const opB = pinWinner === 0 ? '0.58' : '1';

    // Barra de dominio
    const domPctA = Math.round(clamp(50 - norm * 50, 4, 96));
    const domPctB = 100 - domPctA;

    // Puntos de la aguja del transportador superior
    const arcR = 158;
    const needleRad = ((angle * 0.80 - 90) * Math.PI) / 180;
    const nxP = pivotX + arcR * Math.cos(needleRad);
    const nyP = pivotY + arcR * Math.sin(needleRad);
    const activeArcColor = angle < -4 ? '#ef4444' : angle > 4 ? '#38bdf8' : '#eab308';

    // Bloques reutilizables de antebrazo + mano para invertir el z-order dinámicamente
    const renderForearmAndHand = (side, isTop) => {
      const isA = side === 0;
      const ex = isA ? exA : exB;
      const ey = isA ? eyA : eyB;
      const col = isA ? colA : colB;
      const teamMain = isA ? '#ef4444' : '#0ea5e9';
      const teamLight = isA ? '#fca5a5' : '#7dd3fc';
      const teamDark = isA ? '#7f1d1d' : '#0c4a6e';
      // Ligero desplazamiento en la mano: el que domina (isTop) presiona DESDE ARRIBA; el que pierde queda DEBAJO
      const offY = isTop ? -7 : 7;
      const offX = isTop ? (isA ? -4 : 4) : (isA ? 5 : -5);
      const tx = hx + offX, ty = hy + offY;
      const forePath = taperedLimbPath(ex, ey, tx, ty, 15, 10.5, isTop ? 3.5 : 1.5);
      const wrapPath = wristWrapPath(ex, ey, tx, ty, 10.5);
      const fistRot = (angle * 0.72).toFixed(1);

      return `<g class="forearm-group ${isA ? 'side-red' : 'side-blue'} ${isTop ? 'dominant-top' : 'underneath'}" opacity="${isA ? opA : opB}">
        <!-- Antebrazo anatómico -->
        <path d="${forePath}" fill="${col.skin}" stroke="${col.shade}" stroke-width="2" ${isTop ? `filter="url(#${isA ? 'glowRed' : 'glowBlue'})"` : ''}/>
        <!-- Sombra muscular del antebrazo -->
        <line x1="${ex}" y1="${ey}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${col.shade}" stroke-width="2.5" opacity="0.35" stroke-linecap="round"/>
        <!-- Articulación de codo -->
        <circle cx="${ex}" cy="${ey}" r="13" fill="${col.skin}" stroke="${col.shade}" stroke-width="2"/>
        <!-- Muñequera del equipo (identidad inconfundible) -->
        <path d="${wrapPath}" fill="${teamMain}" stroke="${teamLight}" stroke-width="1.5"/>
        <!-- Mano / Puño -->
        <g transform="translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) rotate(${fistRot})">
          <ellipse cx="0" cy="0" rx="${isTop ? 20 : 18}" ry="${isTop ? 14 : 12}" fill="${col.skin}" stroke="${isTop ? teamLight : '#0f172a'}" stroke-width="${isTop ? 2.6 : 2}"/>
          <!-- Nudillos -->
          <path d="M-11 -3 Q0 -8 11 -3" fill="none" stroke="${col.shade}" stroke-width="2" stroke-linecap="round"/>
          <path d="M-9 3 Q0 7 9 3" fill="none" stroke="${col.shade}" stroke-width="1.8" stroke-linecap="round"/>
          <!-- Pulgar / banda de control -->
          <circle cx="${isA ? 11 : -11}" cy="-5" r="5" fill="${col.skin}" stroke="${col.shade}" stroke-width="1.6"/>
          ${isTop ? `<circle cx="0" cy="0" r="24" fill="none" stroke="${teamMain}" stroke-width="1.5" opacity="0.45"/>` : ''}
        </g>
        <!-- Banda de color en el codo -->
        <circle cx="${ex}" cy="${ey}" r="5" fill="${teamDark}" stroke="${teamLight}" stroke-width="1.5"/>
      </g>`;
    };

    // Chispas de tensión cuando hay guerra en el centro
    const showSparks = tension > 70 && Math.abs(angle) < 25 && pinWinner === -1;
    const sparksHtml = showSparks ? `<g transform="translate(${hx.toFixed(1)}, ${hy.toFixed(1)})" stroke="#fde047" stroke-width="2" stroke-linecap="round" opacity="0.88">
      <line x1="-30" y1="-16" x2="-40" y2="-24"/>
      <line x1="30" y1="-16" x2="40" y2="-24"/>
      <line x1="-34" y1="6" x2="-45" y2="10"/>
      <line x1="34" y1="6" x2="45" y2="10"/>
      <line x1="0" y1="-26" x2="0" y2="-38"/>
    </g>` : '';

    // Correa oficial WAF (Strap Match) envolviendo y atando ambas muñecas/manos, rotando pegada al ángulo
    const strapHighTension = Math.abs(angle) >= 35 || tension >= 75;
    const strapHtml = strapped ? `<g id="svg-strap-group" class="strap-group" transform="translate(${hx.toFixed(1)}, ${hy.toFixed(1)}) rotate(${(angle * 0.85).toFixed(1)})">
      ${strapHighTension ? '<ellipse cx="0" cy="0" rx="38" ry="22" fill="none" stroke="#facc15" stroke-width="2" stroke-dasharray="5 3" opacity="0.72"/>' : ''}
      <!-- Banda superior (envuelve muñecas entrelazadas) -->
      <rect x="-32" y="-11" width="64" height="10" rx="3.5" fill="#0f172a" stroke="#eab308" stroke-width="1.8"/>
      <line x1="-29" y1="-6" x2="29" y2="-6" stroke="#dc2626" stroke-width="2.4" stroke-dasharray="6 3"/>
      <!-- Banda inferior cruzada -->
      <rect x="-28" y="3" width="56" height="9" rx="3" fill="#111827" stroke="#eab308" stroke-width="1.6"/>
      <line x1="-25" y1="7.5" x2="25" y2="7.5" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>
      <!-- Lazo lateral de sujeción -->
      <path d="M -27 -10 Q -36 0 -26 11 M 27 -10 Q 36 0 26 11" fill="none" stroke="#eab308" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Hebilla metálica oficial -->
      <g class="strap-buckle">
        <rect x="-8" y="-13" width="16" height="18" rx="3" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="-4.5" y="-9.5" width="9" height="11" rx="1.5" fill="#334155"/>
        <line x1="0" y1="-12" x2="0" y2="4" stroke="#f8fafc" stroke-width="2"/>
      </g>
    </g>` : '';

    // Cuerpo + cabeza + brazo superior de un competidor
    const renderAthleteBody = (side) => {
      const isA = side === 0;
      const col = isA ? colA : colB;
      const tx = isA ? torsoXA : torsoXB;
      const sx = isA ? sxA : sxB, sy = isA ? syA : syB;
      const ex = isA ? exA : exB, ey = isA ? eyA : eyB;
      const flex = isA ? flexA : flexB;
      const op = isA ? opA : opB;
      const jerseyFill = isA ? 'url(#jerseyRed)' : 'url(#jerseyBlue)';
      const trim = isA ? '#ef4444' : '#38bdf8';
      const headX = isA ? tx + 18 : tx - 18;
      const headY = 128 + (flex > 0.3 ? -4 : 6);
      const upperArm = taperedLimbPath(sx, sy, ex, ey, 22 + flex * 5, 16, (isA ? -1 : 1) * (6 + flex * 10));
      const bicepGlow = flex > 0.25 ? `filter="url(#${isA ? 'glowRed' : 'glowBlue'})"` : '';

      return `<g class="athlete-body ${isA ? 'body-red' : 'body-blue'}" opacity="${op}">
        <!-- Torso atlético -->
        <path d="M ${(tx - 66).toFixed(1)} 330 Q ${(tx - 58).toFixed(1)} 192 ${(tx - 16).toFixed(1)} 172 L ${(tx + 16).toFixed(1)} 172 Q ${(tx + 58).toFixed(1)} 192 ${(tx + 66).toFixed(1)} 330 Z" fill="${jerseyFill}" stroke="${trim}" stroke-width="2.2"/>
        <!-- Franja de camiseta -->
        <path d="M ${(tx - 24).toFixed(1)} 176 L ${(tx + 24).toFixed(1)} 176 L ${(tx + 12).toFixed(1)} 232 L ${(tx - 12).toFixed(1)} 232 Z" fill="${trim}" opacity="0.22"/>
        <!-- Cuello -->
        <rect x="${(headX - 11).toFixed(1)}" y="${(headY + 20).toFixed(1)}" width="22" height="24" rx="8" fill="${col.skin}" stroke="${col.shade}" stroke-width="1.5"/>
        <!-- Cabello largo detrás si femenino -->
        ${col.isFem ? `<ellipse cx="${headX.toFixed(1)}" cy="${(headY + 2).toFixed(1)}" rx="28" ry="32" fill="${col.hair}"/>` : ''}
        <!-- Cabeza -->
        <ellipse cx="${headX.toFixed(1)}" cy="${headY.toFixed(1)}" rx="23" ry="26" fill="${col.skin}" stroke="${col.shade}" stroke-width="1.8"/>
        <!-- Cabello superior -->
        <path d="M ${(headX - 23).toFixed(1)} ${(headY - 4).toFixed(1)} Q ${(headX - 20).toFixed(1)} ${(headY - 30).toFixed(1)} ${headX.toFixed(1)} ${(headY - 28).toFixed(1)} Q ${(headX + 20).toFixed(1)} ${(headY - 30).toFixed(1)} ${(headX + 23).toFixed(1)} ${(headY - 4).toFixed(1)} Q ${(headX + 10).toFixed(1)} ${(headY - 16).toFixed(1)} ${headX.toFixed(1)} ${(headY - 15).toFixed(1)} Q ${(headX - 10).toFixed(1)} ${(headY - 16).toFixed(1)} ${(headX - 23).toFixed(1)} ${(headY - 4).toFixed(1)} Z" fill="${col.hair}"/>
        <!-- Mirada enfocada hacia el centro de la mesa -->
        <circle cx="${(headX + (isA ? 6 : -6)).toFixed(1)}" cy="${(headY + 1).toFixed(1)}" r="2.6" fill="#0f172a"/>
        <circle cx="${(headX + (isA ? 15 : -15)).toFixed(1)}" cy="${(headY + 1).toFixed(1)}" r="2.2" fill="#0f172a"/>
        <line x1="${(headX + (isA ? 2 : -18)).toFixed(1)}" y1="${(headY - 5).toFixed(1)}" x2="${(headX + (isA ? 18 : -2)).toFixed(1)}" y2="${(headY - 3).toFixed(1)}" stroke="#1e1b18" stroke-width="2.4" stroke-linecap="round"/>
        ${col.hasBeard ? `<path d="M ${(headX - 17).toFixed(1)} ${(headY + 10).toFixed(1)} Q ${headX.toFixed(1)} ${(headY + 32).toFixed(1)} ${(headX + 17).toFixed(1)} ${(headY + 10).toFixed(1)} Q ${headX.toFixed(1)} ${(headY + 23).toFixed(1)} ${(headX - 17).toFixed(1)} ${(headY + 10).toFixed(1)} Z" fill="${col.hair}" opacity="0.82"/>` : ''}
        <!-- Brazo superior (Bíceps/Tríceps) conectado al codo -->
        <path d="${upperArm}" fill="${col.skin}" stroke="${flex > 0.25 ? trim : col.shade}" stroke-width="${flex > 0.25 ? 2.6 : 1.8}" ${bicepGlow}/>
        <!-- Manga / Hombro integrado con la camiseta -->
        <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="24" fill="${jerseyFill}" stroke="${trim}" stroke-width="2.2"/>
      </g>`;
    };

    const pinBanner = pinWinner === 0
      ? `<g transform="translate(460, 56)"><rect x="-185" y="-17" width="370" height="32" rx="16" fill="#7f1d1d" stroke="#f87171" stroke-width="2.4" filter="url(#glowRed)"/><text x="0" y="4" fill="#fff" font-size="13.5" font-weight="900" text-anchor="middle" letter-spacing="0.06em">🏆 ¡PIN! GANA ROJO · ${esc(nameA.slice(0, 20).toUpperCase())}</text></g>`
      : pinWinner === 1
        ? `<g transform="translate(460, 56)"><rect x="-185" y="-17" width="370" height="32" rx="16" fill="#0c4a6e" stroke="#38bdf8" stroke-width="2.4" filter="url(#glowBlue)"/><text x="0" y="4" fill="#fff" font-size="13.5" font-weight="900" text-anchor="middle" letter-spacing="0.06em">🏆 ¡PIN! GANA AZUL · ${esc(nameB.slice(0, 20).toUpperCase())}</text></g>`
        : '';

    return `<svg class="arm-table-svg" viewBox="0 0 920 400" role="img" aria-label="Mesa oficial de pulsos en directo">
      <defs>
        <linearGradient id="tblSurface" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#222c3f"/>
          <stop offset="100%" stop-color="#0f1521"/>
        </linearGradient>
        <linearGradient id="jerseyRed" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#7f1d1d"/>
          <stop offset="100%" stop-color="#2a0a0e"/>
        </linearGradient>
        <linearGradient id="jerseyBlue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0c4a6e"/>
          <stop offset="100%" stop-color="#081c30"/>
        </linearGradient>
        <radialGradient id="spotCenter" cx="50%" cy="38%" r="52%">
          <stop offset="0%" stop-color="${activeArcColor}" stop-opacity="${(0.14 + (tension / 100) * 0.24).toFixed(2)}"/>
          <stop offset="100%" stop-color="#080b12" stop-opacity="0"/>
        </radialGradient>
        <filter id="glowRed" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#ef4444" flood-opacity="0.78"/>
        </filter>
        <filter id="glowBlue" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#38bdf8" flood-opacity="0.78"/>
        </filter>
      </defs>

      <!-- Fondo arena -->
      <rect x="0" y="0" width="920" height="400" rx="16" fill="#080b12"/>
      <rect x="0" y="0" width="920" height="400" rx="16" fill="url(#spotCenter)"/>

      <!-- Cabecera de transmisión -->
      <text x="26" y="28" fill="#f87171" font-size="14" font-weight="900" letter-spacing="0.04em">🔴 ${esc(nameA.slice(0, 26))}</text>
      <text x="460" y="28" fill="#eab308" font-size="12.5" font-weight="900" text-anchor="middle" letter-spacing="0.14em">MESA OFICIAL WAF · BRAZO ${armLabel}</text>
      <text x="894" y="28" fill="#38bdf8" font-size="14" font-weight="900" text-anchor="end" letter-spacing="0.04em">${esc(nameB.slice(0, 26))} 🔵</text>

      <!-- Transportador direccional superior -->
      <path d="${arcPath(pivotX, pivotY, arcR, -74, 74)}" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
      ${Math.abs(angle) >= 2 ? `<path d="${arcPath(pivotX, pivotY, arcR, Math.min(0, angle * 0.80), Math.max(0, angle * 0.80))}" fill="none" stroke="${activeArcColor}" stroke-width="6.5" stroke-linecap="round"/>` : ''}
      <line x1="460" y1="100" x2="460" y2="116" stroke="#eab308" stroke-width="2.5"/>
      <circle cx="${nxP.toFixed(1)}" cy="${nyP.toFixed(1)}" r="6" fill="${activeArcColor}" stroke="#fff" stroke-width="2"/>

      <text x="314" y="120" fill="#f87171" font-size="11.5" font-weight="900" text-anchor="end">◀ GANA ROJO</text>
      <text x="460" y="95" fill="#eab308" font-size="10.5" font-weight="800" text-anchor="middle">0° CENTRO</text>
      <text x="606" y="120" fill="#38bdf8" font-size="11.5" font-weight="900" text-anchor="start">GANA AZUL ▶</text>

      <!-- Cuerpos, cabezas y brazos superiores de ambos competidores -->
      ${renderAthleteBody(0)}
      ${renderAthleteBody(1)}

      <!-- Mesa oficial WAF en primer plano -->
      <path d="M 118 268 L 802 268 L 844 334 L 76 334 Z" fill="url(#tblSurface)" stroke="#334155" stroke-width="2.5"/>
      <rect x="118" y="264" width="684" height="10" rx="4" fill="#2c3850" stroke="#475569" stroke-width="1.5"/>

      <!-- Clavijas laterales (hand pegs) -->
      <rect x="142" y="226" width="10" height="42" rx="4" fill="#94a3b8" stroke="#1e293b"/>
      <rect x="768" y="226" width="10" height="42" rx="4" fill="#94a3b8" stroke="#1e293b"/>

      <!-- Almohadilla de PIN IZQUIERDA (GANA ROJO) -->
      <g>
        ${pinWinner === 0 ? `<ellipse cx="278" cy="252" rx="92" ry="26" fill="none" stroke="#ef4444" stroke-width="3" opacity="0.7"/><ellipse cx="278" cy="252" rx="108" ry="34" fill="none" stroke="#fca5a5" stroke-width="1.5" opacity="0.4"/>` : ''}
        <rect x="196" y="240" width="164" height="26" rx="7" fill="${pinWinner === 0 ? '#dc2626' : '#3b1118'}" stroke="#ef4444" stroke-width="${pinWinner === 0 ? 3 : 2}" ${pinWinner === 0 ? 'filter="url(#glowRed)"' : ''}/>
        <text x="278" y="257" fill="#fff" font-size="11.5" font-weight="900" text-anchor="middle" letter-spacing="0.04em">◀ PIN · GANA ROJO</text>
      </g>

      <!-- Almohadilla de PIN DERECHA (GANA AZUL) -->
      <g>
        ${pinWinner === 1 ? `<ellipse cx="642" cy="252" rx="92" ry="26" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.7"/><ellipse cx="642" cy="252" rx="108" ry="34" fill="none" stroke="#bae6fd" stroke-width="1.5" opacity="0.4"/>` : ''}
        <rect x="560" y="240" width="164" height="26" rx="7" fill="${pinWinner === 1 ? '#0284c7' : '#0c2742'}" stroke="#38bdf8" stroke-width="${pinWinner === 1 ? 3 : 2}" ${pinWinner === 1 ? 'filter="url(#glowBlue)"' : ''}/>
        <text x="642" y="257" fill="#fff" font-size="11.5" font-weight="900" text-anchor="middle" letter-spacing="0.04em">GANA AZUL · PIN ▶</text>
      </g>

      <!-- Almohadillas centrales de CODO -->
      <rect x="394" y="256" width="60" height="18" rx="5" fill="${foulBy === 0 ? '#92400e' : '#1e293b'}" stroke="${foulBy === 0 ? '#fbbf24' : '#ef4444'}" stroke-width="2"/>
      <rect x="466" y="256" width="60" height="18" rx="5" fill="${foulBy === 1 ? '#92400e' : '#1e293b'}" stroke="${foulBy === 1 ? '#fbbf24' : '#38bdf8'}" stroke-width="2"/>
      <text x="424" y="269" fill="#e2e8f0" font-size="9.5" font-weight="800" text-anchor="middle">CODO ROJO</text>
      <text x="496" y="269" fill="#e2e8f0" font-size="9.5" font-weight="800" text-anchor="middle">CODO AZUL</text>

      <!-- Aviso de falta de codo sobre la almohadilla afectada -->
      ${foulBy === 0 ? `<g><circle cx="426" cy="252" r="24" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="5 3"/><text x="424" y="294" fill="#fcd34d" font-size="10.5" font-weight="900" text-anchor="middle">⚖️ ${foulLabel(st.foulType)} (ROJO)</text></g>` : ''}
      ${foulBy === 1 ? `<g><circle cx="494" cy="252" r="24" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="5 3"/><text x="496" y="294" fill="#fcd34d" font-size="10.5" font-weight="900" text-anchor="middle">⚖️ ${foulLabel(st.foulType)} (AZUL)</text></g>` : ''}

      <!-- Antebrazos y manos entrelazadas con Z-ORDER DINÁMICO (el ganador SIEMPRE encima) -->
      ${blueOnTop
        ? (renderForearmAndHand(0, false) + renderForearmAndHand(1, true))
        : (renderForearmAndHand(1, false) + renderForearmAndHand(0, true))
      }

      <!-- Correa oficial y chispas de tensión -->
      ${strapHtml}
      ${sparksHtml}


      <!-- Protocolo oficial del árbitro (Grip / Ready / Go / Salida en falso) -->
      ${refPhase === 'ref_grip' ? `<g transform="translate(460, 128)"><rect x="-205" y="-24" width="410" height="48" rx="12" fill="rgba(120,53,15,0.96)" stroke="#facc15" stroke-width="2.8"/><text x="0" y="7" fill="#fef08a" font-size="16" font-weight="900" text-anchor="middle" letter-spacing="0.08em">⚖️ REFEREE'S GRIP · NO MOVERSE</text></g>` : ''}
      ${refPhase === 'grip' ? `<g transform="translate(460, 128)"><rect x="-152" y="-22" width="304" height="44" rx="12" fill="rgba(15,23,42,0.92)" stroke="#eab308" stroke-width="2.2"/><text x="0" y="6" fill="#fde047" font-size="16" font-weight="900" text-anchor="middle" letter-spacing="0.08em">🤝 GRIP · CUADRANDO AGARRE</text></g>` : ''}
      ${refPhase === 'ready' ? `<g transform="translate(460, 128)"><rect x="-118" y="-24" width="236" height="48" rx="12" fill="rgba(120,53,15,0.94)" stroke="#f59e0b" stroke-width="2.6"/><text x="0" y="7" fill="#fef08a" font-size="20" font-weight="900" text-anchor="middle" letter-spacing="0.14em">✋ READY…</text></g>` : ''}
      ${refPhase === 'go' ? `<g transform="translate(460, 128)"><rect x="-102" y="-26" width="204" height="52" rx="14" fill="rgba(185,28,28,0.95)" stroke="#fef08a" stroke-width="3"/><text x="0" y="9" fill="#ffffff" font-size="24" font-weight="900" text-anchor="middle" letter-spacing="0.14em">💥 ¡GO!</text></g>` : ''}
      ${refPhase === 'false_start' ? `<g transform="translate(460, 128)"><rect x="-195" y="-24" width="390" height="48" rx="12" fill="rgba(127,29,29,0.95)" stroke="#f59e0b" stroke-width="2.8"/><text x="0" y="7" fill="#fde68a" font-size="16" font-weight="900" text-anchor="middle" letter-spacing="0.07em">⚠ SALIDA EN FALSO · FALTA (${foulBy === 0 ? 'ROJO' : 'AZUL'})</text></g>` : ''}

      <!-- Pastilla de Maniobra Mítica en directo -->
      ${maneuver && pinWinner === -1 ? `<g transform="translate(460, 56)"><rect x="-185" y="-16" width="370" height="30" rx="15" fill="${maneuver.by === 0 ? 'rgba(153,27,27,0.95)' : 'rgba(3,105,161,0.95)'}" stroke="#facc15" stroke-width="2"/><text x="0" y="4" fill="#fef08a" font-size="12.5" font-weight="900" text-anchor="middle" letter-spacing="0.06em">${maneuver.icon} ${maneuver.label.toUpperCase()} · ${esc((maneuver.by === 0 ? nameA : nameB).slice(0, 16))}</text></g>` : ''}

      <!-- Insignias superiores de Pin o Correa -->
      ${pinBanner}
      ${strapped && pinWinner === -1 ? `<g transform="translate(460, 56)"><rect x="-98" y="-14" width="196" height="25" rx="12" fill="#422006" stroke="#eab308" stroke-width="1.8"/><text x="0" y="3" fill="#fde047" font-size="11.5" font-weight="900" text-anchor="middle">🪢 CORREA OFICIAL ATADA</text></g>` : ''}

      <!-- Telemetría inferior y barra de dominio dual -->
      <text x="86" y="360" fill="#f87171" font-size="12.5" font-weight="900">ROJO ${domPctA}%</text>
      <text x="460" y="360" fill="#94a3b8" font-size="12" font-weight="800" text-anchor="middle">ÁNGULO: <tspan fill="#f8fafc">${Math.round(angle)}°</tspan>  ·  TENSIÓN: <tspan fill="${stressColor(tension)}">${Math.round(tension)}%</tspan></text>
      <text x="834" y="360" fill="#38bdf8" font-size="12.5" font-weight="900" text-anchor="end">AZUL ${domPctB}%</text>

      <rect x="86" y="370" width="748" height="10" rx="5" fill="#0284c7"/>
      <rect x="86" y="370" width="${Math.round(748 * domPctA / 100)}" height="10" rx="5" fill="#ef4444"/>
      <line x1="460" y1="367" x2="460" y2="383" stroke="#f8fafc" stroke-width="2.5"/>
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


  // Gráfica en vivo de telemetría del pulso (ángulo -90°..+90°, fuerza instantánea kg Rojo/Azul y marcadores SLIP/STRAP/FALTA/PIN)
  function renderLiveTelemetrySVG(steps, names, roundNum) {
    steps = Array.isArray(steps) ? steps : [];
    const nA = (names && names[0]) || 'Rojo';
    const nB = (names && names[1]) || 'Azul';
    const W = 920, H = 178, padL = 52, padR = 52, padT = 32, padB = 26;
    const iw = W - padL - padR, ih = H - padT - padB;
    const count = Math.max(steps.length, 1);
    const maxSlots = Math.max(count, 8);
    const xOf = (i) => padL + (maxSlots <= 1 ? iw / 2 : (i / (maxSlots - 1)) * iw);
    const yAng = (a) => padT + ih / 2 - (clamp(Number(a) || 0, -90, 90) / 90) * (ih / 2);

    const maxKg = Math.max(90, ...steps.map((s) => Math.max(Number(s.forceKgA) || 0, Number(s.forceKgB) || 0)));
    const yKg = (kg) => padT + ih - (clamp(Number(kg) || 0, 0, maxKg) / maxKg) * ih;

    const last = steps[steps.length - 1] || { angle: 0, forceKgA: 0, forceKgB: 0 };
    const angPts = steps.map((s, i) => `${xOf(i).toFixed(1)},${yAng(s.angle).toFixed(1)}`).join(' ');
    const fAPts = steps.map((s, i) => `${xOf(i).toFixed(1)},${yKg(s.forceKgA).toFixed(1)}`).join(' ');
    const fBPts = steps.map((s, i) => `${xOf(i).toFixed(1)},${yKg(s.forceKgB).toFixed(1)}`).join(' ');

    const markers = steps.map((s, i) => {
      let tag = '', col = '#eab308';
      if (s.event === 'strap') { tag = 'STRAP'; col = '#facc15'; }
      else if (s.event === 'foul_warn' || s.event === 'foul_loss' || s.event === 'running_foul') { tag = s.event === 'running_foul' ? 'RUN.FOUL' : s.foulType ? foulLabel(s.foulType).split(' ')[0] : 'FALTA'; col = '#f97316'; }
      else if (s.event === 'pin') { tag = s.flashPin ? 'FLASH PIN' : 'PIN'; col = '#22c55e'; }
      else if (s.event === 'medical_stop') { tag = 'TKO'; col = '#ef4444'; }
      if (!tag) return '';
      const x = xOf(i), y = yAng(s.angle);
      const ly = y < padT + 26 ? y + 18 : y - 12;
      return `<g class="tel-marker">
        <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + ih}" stroke="${col}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${col}" stroke="#090c12" stroke-width="1.5"/>
        <rect x="${(x - 28).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="56" height="14" rx="4" fill="#090c12" stroke="${col}" stroke-width="1"/>
        <text x="${x.toFixed(1)}" y="${ly.toFixed(1)}" fill="${col}" font-size="8.5" font-weight="900" text-anchor="middle">${tag}</text>
      </g>`;
    }).join('');

    return `<svg class="telemetry-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Telemetría en vivo de la ronda ${roundNum || 1}">
      <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="#0a0e16" stroke="#253045"/>
      <!-- Cabecera -->
      <text x="16" y="20" fill="#eab308" font-size="11.5" font-weight="900" letter-spacing="0.08em">📡 TELEMETRÍA EN VIVO · RONDA ${roundNum || 1}</text>
      <text x="370" y="20" fill="#f87171" font-size="11.5" font-weight="800">🔴 ${esc(nA.slice(0, 18))}: ${Number(last.forceKgA || 0).toFixed(1)} kg</text>
      <text x="610" y="20" fill="#38bdf8" font-size="11.5" font-weight="800">🔵 ${esc(nB.slice(0, 18))}: ${Number(last.forceKgB || 0).toFixed(1)} kg</text>
      <text x="904" y="20" fill="#e2e8f0" font-size="11" font-weight="700" text-anchor="end">Ángulo: ${Math.round(Number(last.angle) || 0)}°</text>

      <!-- Zonas de ángulo -->
      <rect x="${padL}" y="${padT}" width="${iw}" height="${ih / 2}" fill="rgba(56,189,248,0.05)"/>
      <rect x="${padL}" y="${padT + ih / 2}" width="${iw}" height="${ih / 2}" fill="rgba(239,68,68,0.05)"/>
      <line x1="${padL}" y1="${padT + ih / 2}" x2="${W - padR}" y2="${padT + ih / 2}" stroke="#475569" stroke-dasharray="5 4" stroke-width="1.2"/>
      <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#1e293b"/>
      <line x1="${padL}" y1="${padT + ih}" x2="${W - padR}" y2="${padT + ih}" stroke="#1e293b"/>

      <!-- Eje izquierdo (Ángulo) y derecho (Fuerza kg) -->
      <text x="${padL - 8}" y="${padT + 8}" fill="#38bdf8" font-size="9.5" font-weight="800" text-anchor="end">+90°</text>
      <text x="${padL - 8}" y="${padT + ih / 2 + 3}" fill="#94a3b8" font-size="9.5" font-weight="700" text-anchor="end">0°</text>
      <text x="${padL - 8}" y="${padT + ih}" fill="#f87171" font-size="9.5" font-weight="800" text-anchor="end">-90°</text>

      <text x="${W - padR + 8}" y="${padT + 8}" fill="#94a3b8" font-size="9.5" font-weight="700">${Math.round(maxKg)} kg</text>
      <text x="${W - padR + 8}" y="${padT + ih}" fill="#64748b" font-size="9.5" font-weight="700">0 kg</text>

      <!-- Curvas de fuerza (kg) -->
      ${steps.length > 1 ? `<polyline class="tel-force-a" fill="none" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="4 3" opacity="0.82" points="${fAPts}"/>` : ''}
      ${steps.length > 1 ? `<polyline class="tel-force-b" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="4 3" opacity="0.82" points="${fBPts}"/>` : ''}

      <!-- Curva principal de ángulo -->
      ${steps.length > 1 ? `<polyline class="tel-angle-line" fill="none" stroke="#facc15" stroke-width="2.8" stroke-linejoin="round" points="${angPts}"/>` : ''}
      ${steps.map((s, i) => `<circle class="tel-pt" cx="${xOf(i).toFixed(1)}" cy="${yAng(s.angle).toFixed(1)}" r="2.8" fill="#fef08a"/>`).join('')}

      <!-- Marcadores de eventos clave -->
      ${markers}

      <!-- Pie leyenda -->
      <text x="${padL}" y="${H - 8}" fill="#facc15" font-size="10" font-weight="700">━ Ángulo mesa (-90° Rojo / +90° Azul)</text>
      <text x="${W / 2}" y="${H - 8}" fill="#94a3b8" font-size="10" text-anchor="middle">┄ Fuerza instantánea Rojo / Azul (kg)</text>
      <text x="${W - padR}" y="${H - 8}" fill="#94a3b8" font-size="10" text-anchor="end">${steps.length} fase(s) registrada(s)</text>
    </svg>`;
  }

  return { renderTableSVG, renderArmMedicalSVG, renderStrainChartSVG, renderLiveTelemetrySVG, stressColor };
});
