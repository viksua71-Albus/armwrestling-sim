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
  const FOUL_SHORT = { elbow_off: 'CODO FUERA DEL PAD', losing_foul: 'POSICIÓN PERDEDORA', shoulder_below: 'HOMBRO BAJO LA MESA', intentional_slip: 'SLIP INTENCIONADO', sweat_slip: 'RESBALÓN (SUDOR)' };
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
    const foulBy = st.foulBy != null ? st.foulBy : -1;
    const shoulderCommit = st.shoulderCommit != null ? st.shoulderCommit : -1;
    const bodyPos = Array.isArray(st.bodyPos) ? st.bodyPos : [78, 78];
    const stances = Array.isArray(st.stances) ? st.stances : ['leg_hook', 'leg_hook'];
    const elbowPos = Array.isArray(st.elbowPos) ? st.elbowPos : [0, 0];
    const armBreakRisk = st.armBreakRisk || [0, 0];
    const dangerBy = st.dangerBy != null ? st.dangerBy : (armBreakRisk[0] >= 58 ? 0 : armBreakRisk[1] >= 58 ? 1 : -1);
    const pinWinner = st.pinWinner != null ? st.pinWinner : (angle <= -88 ? 0 : angle >= 88 ? 1 : -1);
    const colA = athleteColors(st.fighterA, nameA);
    const colB = athleteColors(st.fighterB, nameB);
    const norm = angle / 90;
    const absN = Math.abs(norm);
    const rad = (angle * Math.PI) / 180;
    const f1 = (v) => Number(v).toFixed(1);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    // ---- Geometría anatómica v1.8: proporción real (0.85–1.35) + pin físico tocando el pin pad a ±90° ----
    const pinDrop = Math.pow(absN, 1.8) * 62; // desciende hasta tocar el pad a ±90°
    const hx = 460 + 130 * Math.sin(rad);
    const hy = 156 + pinDrop;
    const epShiftA = clamp(Number(elbowPos[0]) || 0, -100, 100) * 0.08;
    const epShiftB = clamp(Number(elbowPos[1]) || 0, -100, 100) * 0.08;
    const exA = 426 + norm * 16 + epShiftA, eyA = (foulBy === 0 ? 266 : 286);
    const exB = 494 + norm * 16 - epShiftB, eyB = (foulBy === 1 ? 266 : 286);
    const epEdgeA = Math.abs(Number(elbowPos[0]) || 0) >= 80;
    const epEdgeB = Math.abs(Number(elbowPos[1]) || 0) >= 80;
    const winDropA = clamp(-norm, 0, 1) * 34, winDropB = clamp(norm, 0, 1) * 34;
    const commitA = shoulderCommit === 0 ? 12 : 0;
    const commitB = shoulderCommit === 1 ? -12 : 0;
    const sxA = 315 + norm * 18 + commitA + epShiftA * 0.85, syA = 178 + winDropA + (norm > 0 ? norm * 8 : 0);
    const sxB = 605 + norm * 18 + commitB - epShiftB * 0.85, syB = 178 + winDropB + (norm < 0 ? -norm * 8 : 0);
    const padTopAtPin = 268 - (28 + absN * 14);
    const handBottomY = hy + 18.5; // borde inferior del puño inferior entrelazado
    const flexA = clamp(-norm, 0, 1), flexB = clamp(norm, 0, 1);
    const humA = dist([sxA, syA], [exA, eyA]), forA = dist([exA, eyA], [hx, hy]);
    const humB = dist([sxB, syB], [exB, eyB]), forB = dist([exB, eyB], [hx, hy]);
    const blueOnTop = angle > 0;
    const domPctA = Math.round(clamp(50 - norm * 50, 0, 100));
    const domPctB = 100 - domPctA;

    const TEAM = [
      { main: '#dc2626', light: '#fca5a5', dark: '#7f1d1d', jersey: 'url(#jerseyRed)', glow: 'glowRed' },
      { main: '#0284c7', light: '#7dd3fc', dark: '#0c4a6e', jersey: 'url(#jerseyBlue)', glow: 'glowBlue' }
    ];

    // Cuerpo: torso con camiseta, cuello/trapecio, cabeza mirando a las manos, deltoides y húmero con bíceps
    const renderBody = (side) => {
      const isA = side === 0;
      const col = isA ? colA : colB, T = TEAM[side];
      const sx = isA ? sxA : sxB, sy = isA ? syA : syB;
      const ex = isA ? exA : exB, ey = isA ? eyA : eyB;
      const flex = isA ? flexA : flexB;
      const dir = isA ? 1 : -1; // hacia el centro
      const bp = clamp(Number(bodyPos[side] != null ? bodyPos[side] : 78), 0, 100);
      const posLost = bp < 40;
      const stanceKey = stances[side] || 'leg_hook';
      const stanceShift = posLost ? (-dir * 9) : (bp >= 75 ? (stanceKey === 'shoulder_behind' ? dir * 5 : dir * 3) : 0);
      const cx = sx - dir * 44 + stanceShift; // centro del torso refleja posición de cuerpo/pierna
      const lean = norm * 10 + (posLost ? -dir * 4 : 0);
      const headX = cx + dir * 22 + lean * 0.4, headY = 126;
      const upper = taperedLimbPath(sx, sy, ex, ey, 25, 16, (isA ? -1 : 1) * (7 + flex * 11));
      const losing = pinWinner === 1 - side;
      return '<g class="athlete-body ' + (isA ? 'body-red' : 'body-blue') + '" opacity="' + (losing ? '0.72' : '1') + '">' +
        // torso
        '<path d="M ' + f1(cx - 62) + ' 340 L ' + f1(cx - 60) + ' 236 Q ' + f1(cx - 56) + ' 184 ' + f1(cx - 22) + ' 168 L ' + f1(cx + 22) + ' 168 Q ' + f1(cx + 56) + ' 184 ' + f1(cx + 60) + ' 236 L ' + f1(cx + 62) + ' 340 Z" fill="' + T.jersey + '" stroke="' + T.main + '" stroke-width="2.4"/>' +
        // tirantes / ribete de camiseta
        '<path d="M ' + f1(cx - 20) + ' 170 L ' + f1(cx - 14) + ' 214 M ' + f1(cx + 20) + ' 170 L ' + f1(cx + 14) + ' 214" stroke="' + T.light + '" stroke-width="3" opacity="0.55"/>' +
        '<path d="M ' + f1(cx - 16) + ' 168 Q ' + f1(cx) + ' 184 ' + f1(cx + 16) + ' 168" fill="none" stroke="' + T.light + '" stroke-width="2.4"/>' +
        // trapecio y cuello
        '<path d="M ' + f1(headX - 26) + ' 176 Q ' + f1(headX - 12) + ' 158 ' + f1(headX) + ' 156 Q ' + f1(headX + 12) + ' 158 ' + f1(headX + 26) + ' 176 Z" fill="' + col.skin + '" stroke="' + col.shade + '" stroke-width="1.4"/>' +
        '<rect x="' + f1(headX - 10) + '" y="' + f1(headY + 16) + '" width="20" height="22" rx="7" fill="' + col.skin + '" stroke="' + col.shade + '" stroke-width="1.4"/>' +
        (col.isFem ? '<ellipse cx="' + f1(headX) + '" cy="' + f1(headY + 4) + '" rx="27" ry="31" fill="' + col.hair + '"/>' : '') +
        // cabeza (proporcionada)
        '<ellipse class="head head-' + (isA ? 'red' : 'blue') + '" data-cx="' + f1(headX) + '" data-cy="' + f1(headY) + '" data-rx="21" data-ry="24" cx="' + f1(headX) + '" cy="' + f1(headY) + '" rx="21" ry="24" fill="' + col.skin + '" stroke="' + col.shade + '" stroke-width="1.8"/>' +
        '<ellipse cx="' + f1(headX - dir * 20) + '" cy="' + f1(headY + 2) + '" rx="3.5" ry="5.5" fill="' + col.skin + '" stroke="' + col.shade + '" stroke-width="1.2"/>' +
        '<path d="M ' + f1(headX - 21) + ' ' + f1(headY - 4) + ' Q ' + f1(headX - 18) + ' ' + f1(headY - 29) + ' ' + f1(headX) + ' ' + f1(headY - 27) + ' Q ' + f1(headX + 18) + ' ' + f1(headY - 29) + ' ' + f1(headX + 21) + ' ' + f1(headY - 4) + ' Q ' + f1(headX + 8) + ' ' + f1(headY - 15) + ' ' + f1(headX) + ' ' + f1(headY - 14) + ' Q ' + f1(headX - 8) + ' ' + f1(headY - 15) + ' ' + f1(headX - 21) + ' ' + f1(headY - 4) + ' Z" fill="' + col.hair + '"/>' +
        // mirada hacia las manos
        '<circle cx="' + f1(headX + dir * 7) + '" cy="' + f1(headY + 2) + '" r="2.5" fill="#0f172a"/>' +
        '<circle cx="' + f1(headX + dir * 15) + '" cy="' + f1(headY + 3) + '" r="2.1" fill="#0f172a"/>' +
        '<path d="M ' + f1(headX + dir * 5) + ' ' + f1(headY + 13) + ' Q ' + f1(headX + dir * 11) + ' ' + f1(headY + 15) + ' ' + f1(headX + dir * 16) + ' ' + f1(headY + 12) + '" fill="none" stroke="' + col.shade + '" stroke-width="1.8" stroke-linecap="round"/>' +
        (col.hasBeard ? '<path d="M ' + f1(headX - 15) + ' ' + f1(headY + 10) + ' Q ' + f1(headX) + ' ' + f1(headY + 30) + ' ' + f1(headX + 15) + ' ' + f1(headY + 10) + ' Q ' + f1(headX) + ' ' + f1(headY + 21) + ' ' + f1(headX - 15) + ' ' + f1(headY + 10) + ' Z" fill="' + col.hair + '" opacity="0.8"/>' : '') +
        // húmero con bíceps que se abomba al flexionar
        '<path class="humerus humerus-' + (isA ? 'red' : 'blue') + '" data-len="' + f1(isA ? humA : humB) + '" d="' + upper + '" fill="' + col.skin + '" stroke="' + T.dark + '" stroke-width="2.2"/>' +
        '<path d="' + taperedLimbPath(sx + (ex - sx) * 0.25, sy + (ey - sy) * 0.25, sx + (ex - sx) * 0.7, sy + (ey - sy) * 0.7, 6, 3, (isA ? -1 : 1) * (3 + flex * 6)) + '" fill="' + col.shade + '" opacity="0.28"/>' +
        // manga de la camiseta + deltoides (resalte si hay Shoulder Commitment o pérdida de posición corporal)
        (shoulderCommit === side ? '<ellipse class="shoulder-commit-ring" cx="' + f1(sx) + '" cy="' + f1(sy) + '" rx="33" ry="29" fill="none" stroke="#f97316" stroke-width="3" stroke-dasharray="6 3" opacity="0.9"/>' : '') +
        (posLost ? '<ellipse class="pos-lost-ring" cx="' + f1(sx) + '" cy="' + f1(sy) + '" rx="34" ry="30" fill="none" stroke="#ef4444" stroke-width="2.6" stroke-dasharray="4 3" opacity="0.88"/>' : '') +
        '<ellipse cx="' + f1(sx) + '" cy="' + f1(sy) + '" rx="27" ry="24" fill="' + T.jersey + '" stroke="' + (shoulderCommit === side ? '#fb923c' : T.main) + '" stroke-width="' + (shoulderCommit === side ? 3 : 2.4) + '"/>' +
        '<path d="M ' + f1(sx - 20) + ' ' + f1(sy + 12) + ' Q ' + f1(sx) + ' ' + f1(sy + 20) + ' ' + f1(sx + 20) + ' ' + f1(sy + 12) + '" fill="none" stroke="' + T.light + '" stroke-width="2" opacity="0.7"/>' +
        '</g>';
    };

    // Antebrazo con manguito del equipo + muñequera + puño
    const renderForearm = (side, isTop) => {
      const isA = side === 0;
      const col = isA ? colA : colB, T = TEAM[side];
      const ex = isA ? exA : exB, ey = isA ? eyA : eyB;
      const ox = isTop ? (isA ? -3 : 3) : (isA ? 4 : -4), oy = isTop ? -6 : 6;
      const tx = hx + ox, ty = hy + oy;
      const fore = taperedLimbPath(ex, ey, tx, ty, 16.5, 9.5, isTop ? 3 : 1.5);
      // manguito: tramo 12%..62% del antebrazo
      const seg = (t0, t1, w) => {
        const ax = ex + (tx - ex) * t0, ay = ey + (ty - ey) * t0, bx = ex + (tx - ex) * t1, by = ey + (ty - ey) * t1;
        return taperedLimbPath(ax, ay, bx, by, w, w * 0.86, 0);
      };
      const rot = (angle * 0.8).toFixed(1);
      return '<g class="forearm-group ' + (isA ? 'side-red' : 'side-blue') + ' ' + (isTop ? 'dominant-top winner-on-top' : 'underneath') + '">' +
        '<path class="forearm forearm-' + (isA ? 'red' : 'blue') + '" data-len="' + f1(isA ? forA : forB) + '" d="' + fore + '" fill="' + col.skin + '" stroke="' + T.dark + '" stroke-width="' + (isTop ? 2.8 : 2) + '"' + (isTop ? ' filter="url(#' + T.glow + ')"' : '') + '/>' +
        // manguito deportivo del equipo
        '<path class="sleeve sleeve-' + (isA ? 'red' : 'blue') + '" d="' + seg(0.14, 0.62, 15) + '" fill="' + T.main + '" stroke="' + T.dark + '" stroke-width="1.6" opacity="0.95"/>' +
        '<path d="' + seg(0.34, 0.40, 15) + '" fill="' + T.light + '" opacity="0.85"/>' +
        // muñequera
        '<path d="' + seg(0.80, 0.97, 11) + '" fill="' + (isA ? '#991b1b' : '#075985') + '" stroke="' + T.light + '" stroke-width="1.4"/>' +
        // codo
        '<circle cx="' + f1(ex) + '" cy="' + f1(ey) + '" r="12" fill="' + col.skin + '" stroke="' + T.dark + '" stroke-width="2"/>' +
        // puño entrelazado con nudillos y pulgar
        '<g transform="translate(' + f1(tx) + ', ' + f1(ty) + ') rotate(' + rot + ')">' +
        '<ellipse cx="0" cy="0" rx="' + (isTop ? 19 : 17) + '" ry="' + (isTop ? 14 : 12.5) + '" fill="' + col.skin + '" stroke="' + (isTop ? T.light : T.dark) + '" stroke-width="' + (isTop ? 2.8 : 2) + '"/>' +
        '<path d="M -12 -4 Q -6 -9 0 -5 Q 6 -9 12 -4" fill="none" stroke="' + col.shade + '" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M -11 3 Q 0 8 11 3" fill="none" stroke="' + col.shade + '" stroke-width="1.6" stroke-linecap="round"/>' +
        '<ellipse cx="' + (isA ? 9 : -9) + '" cy="-9" rx="4.5" ry="7" transform="rotate(' + (isA ? 30 : -30) + ' ' + (isA ? 9 : -9) + ' -9)" fill="' + col.skin + '" stroke="' + col.shade + '" stroke-width="1.4"/>' +
        '</g></g>';
    };

    // Correa oficial (v1.5) sobre las manos, pegada al ángulo
    const strapHighTension = Math.abs(angle) >= 35 || tension >= 75;
    const strapHtml = strapped ? '<g id="svg-strap-group" class="strap-group" transform="translate(' + f1(hx) + ', ' + f1(hy) + ') rotate(' + (angle * 0.85).toFixed(1) + ')">' +
      (strapHighTension ? '<ellipse cx="0" cy="0" rx="38" ry="22" fill="none" stroke="#facc15" stroke-width="2" stroke-dasharray="5 3" opacity="0.72"/>' : '') +
      '<rect x="-32" y="-11" width="64" height="10" rx="3.5" fill="#0f172a" stroke="#eab308" stroke-width="1.8"/>' +
      '<line x1="-29" y1="-6" x2="29" y2="-6" stroke="#dc2626" stroke-width="2.4" stroke-dasharray="6 3"/>' +
      '<rect x="-28" y="3" width="56" height="9" rx="3" fill="#111827" stroke="#eab308" stroke-width="1.6"/>' +
      '<line x1="-25" y1="7.5" x2="25" y2="7.5" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>' +
      '<path d="M -27 -10 Q -36 0 -26 11 M 27 -10 Q 36 0 26 11" fill="none" stroke="#eab308" stroke-width="2.4" stroke-linecap="round"/>' +
      '<g class="strap-buckle"><rect x="-8" y="-13" width="16" height="18" rx="3" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.8"/><rect x="-4.5" y="-9.5" width="9" height="11" rx="1.5" fill="#334155"/><line x1="0" y1="-12" x2="0" y2="4" stroke="#f8fafc" stroke-width="2"/></g>' +
      '</g>' : '';

    const showSparks = tension > 70 && Math.abs(angle) < 25 && pinWinner === -1;
    const sparksHtml = showSparks ? '<g transform="translate(' + f1(hx) + ', ' + f1(hy) + ')" stroke="#fde047" stroke-width="2" stroke-linecap="round" opacity="0.88"><line x1="-30" y1="-16" x2="-40" y2="-24"/><line x1="30" y1="-16" x2="40" y2="-24"/><line x1="0" y1="-26" x2="0" y2="-38"/></g>' : '';

    // ---- Indicador de dominio (zona superior central despejada) ----
    const nA = esc(nameA.slice(0, 22).toUpperCase()), nB = esc(nameB.slice(0, 22).toUpperCase());
    let domHtml;
    const pill = (w, fill, stroke, txt, glow, cls) => '<g class="dom-indicator ' + cls + '" transform="translate(460, 62)"><rect x="' + (-w / 2) + '" y="-19" width="' + w + '" height="38" rx="19" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2.6"' + (glow ? ' filter="url(#' + glow + ')"' : '') + '/><text x="0" y="6" fill="#fff" font-size="16" font-weight="900" text-anchor="middle" letter-spacing="0.05em">' + txt + '</text></g>';
    if (pinWinner === 0) domHtml = pill(470, '#991b1b', '#fca5a5', '🏆 ¡PIN! GANA ' + nA, 'glowRed', 'pin-red');
    else if (pinWinner === 1) domHtml = pill(470, '#075985', '#7dd3fc', '🏆 ¡PIN! GANA ' + nB, 'glowBlue', 'pin-blue');
    else if (refPhase === 'grip') domHtml = pill(330, '#0f172a', '#eab308', '🤝 GRIP · CUADRANDO AGARRE', '', 'ref');
    else if (refPhase === 'ref_grip') domHtml = pill(430, '#78350f', '#facc15', "⚖️ REFEREE'S GRIP · NO MOVERSE", '', 'ref');
    else if (refPhase === 'ready') domHtml = pill(250, '#78350f', '#f59e0b', '✋ READY…', '', 'ref');
    else if (refPhase === 'go') domHtml = pill(220, '#b91c1c', '#fef08a', '💥 ¡GO!', '', 'ref');
    else if (refPhase === 'false_start') domHtml = pill(420, '#7f1d1d', '#f59e0b', '⚠ SALIDA EN FALSO · FALTA (' + (foulBy === 0 ? 'ROJO' : 'AZUL') + ')', '', 'ref');
    else if (angle <= -10) domHtml = pill(470, '#7f1d1d', '#ef4444', '◀◀ 🔴 ' + nA + ' DOMINA · ' + domPctA + '%', 'glowRed', 'dom-red');
    else if (angle >= 10) domHtml = pill(470, '#0c4a6e', '#38bdf8', '🔵 ' + nB + ' DOMINA · ' + domPctB + '% ▶▶', 'glowBlue', 'dom-blue');
    else domHtml = pill(360, '#1c1917', '#eab308', '⚖️ CENTRO · PULSO EQUILIBRADO', '', 'dom-center');

    // Maniobra mítica: posición fija despejada bajo el indicador (encima del arco), nunca tapa mesa ni cabezas
    const manHtml = maneuver && pinWinner === -1 && !refPhase ? '<g class="maneuver-pill" transform="translate(460, 100)"><rect x="-170" y="-12" width="340" height="24" rx="12" fill="' + (maneuver.by === 0 ? 'rgba(127,29,29,0.96)' : 'rgba(12,74,110,0.96)') + '" stroke="#facc15" stroke-width="1.8"/><text x="0" y="4.5" fill="#fef08a" font-size="12" font-weight="900" text-anchor="middle" letter-spacing="0.05em">' + maneuver.icon + ' ' + esc(maneuver.label.toUpperCase()) + ' · ' + esc((maneuver.by === 0 ? nameA : nameB).slice(0, 16)) + '</text></g>' : '';

    // Pin pads con relleno luminoso progresivo
    const proxL = clamp(-angle / 90, 0, 1), proxR = clamp(angle / 90, 0, 1);
    const pad = (side) => {
      const left = side === 0;
      const x = left ? 300 : 500, cx = x + 60;
      const prox = left ? proxL : proxR;
      const T = TEAM[side];
      const won = pinWinner === side;
      const top = 268 - (28 + prox * 14);
      const fillTop = 268 - (268 - top) * (won ? 1 : Math.max(0.12, prox));
      return '<g class="pin-pad pin-pad-' + (left ? 'red' : 'blue') + '">' +
        (won ? '<ellipse cx="' + cx + '" cy="' + f1(top + 10) + '" rx="80" ry="34" fill="' + T.main + '" opacity="0.35" filter="url(#' + T.glow + ')"/>' : '') +
        '<clipPath id="padClip' + side + '"><path d="M ' + x + ' 268 L ' + x + ' ' + f1(top + 8) + ' Q ' + x + ' ' + f1(top) + ' ' + (x + 8) + ' ' + f1(top) + ' L ' + (x + 112) + ' ' + f1(top) + ' Q ' + (x + 120) + ' ' + f1(top) + ' ' + (x + 120) + ' ' + f1(top + 8) + ' L ' + (x + 120) + ' 268 Z"/></clipPath>' +
        '<path d="M ' + x + ' 268 L ' + x + ' ' + f1(top + 8) + ' Q ' + x + ' ' + f1(top) + ' ' + (x + 8) + ' ' + f1(top) + ' L ' + (x + 112) + ' ' + f1(top) + ' Q ' + (x + 120) + ' ' + f1(top) + ' ' + (x + 120) + ' ' + f1(top + 8) + ' L ' + (x + 120) + ' 268 Z" fill="' + T.dark + '" stroke="' + (won ? T.light : T.main) + '" stroke-width="' + (won ? 3 : 2) + '"/>' +
        '<rect x="' + x + '" y="' + f1(fillTop) + '" width="120" height="' + f1(268 - fillTop) + '" fill="' + T.main + '" opacity="' + (won ? 1 : 0.55 + prox * 0.45).toFixed(2) + '" clip-path="url(#padClip' + side + ')"' + (won ? ' filter="url(#' + T.glow + ')"' : '') + '/>' +
        '<path d="M ' + (x + 6) + ' ' + f1(top + 7) + ' L ' + (x + 114) + ' ' + f1(top + 7) + '" stroke="' + T.light + '" stroke-width="2" opacity="0.7"/>' +
        '<rect x="' + (x - 4) + '" y="266" width="128" height="6" rx="2" fill="#0b1220"/>' +
        '</g>';
    };

    // Transportador de ángulo
    const arcR = 150, pivY = 262;
    const nrad = ((angle - 90) * Math.PI) / 180;
    const nxP = 460 + arcR * Math.cos(nrad), nyP = pivY + arcR * Math.sin(nrad);
    const arcColor = angle < -4 ? '#ef4444' : angle > 4 ? '#38bdf8' : '#eab308';

    const dangerHtml = (dangerBy >= 0 ? '<g class="arm-break-warn" transform="translate(' + (dangerBy === 0 ? 116 : 804) + ', 116)"><rect x="-108" y="-26" width="216" height="52" rx="10" fill="rgba(127,29,29,0.96)" stroke="#f97316" stroke-width="2.4" filter="url(#glowRed)"/><text x="0" y="-5" fill="#fef08a" font-size="12" font-weight="900" text-anchor="middle">🦴 ¡CUIDADO BRAZO!</text><text x="0" y="13" fill="#fed7aa" font-size="10.5" font-weight="800" text-anchor="middle">Torsión húmero · ' + Math.round(armBreakRisk[dangerBy] || 75) + '%</text></g>' : '') +
      (epEdgeA ? '<circle cx="' + f1(exA) + '" cy="' + f1(eyA) + '" r="14" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="4 3"/>' : '') +
      (epEdgeB ? '<circle cx="' + f1(exB) + '" cy="' + f1(eyB) + '" r="14" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="4 3"/>' : '');
    const foulTxt = foulBy >= 0 ? '<text class="foul-label" x="460" y="392" fill="#fcd34d" font-size="12" font-weight="900" text-anchor="middle">⚖️ ' + foulLabel(st.foulType) + ' · ' + (foulBy === 0 ? 'ROJO' : 'AZUL') + '</text>' : '';
    const strapTxt = strapped ? '<text x="460" y="392" fill="#fde047" font-size="12" font-weight="900" text-anchor="middle"' + (foulBy >= 0 ? ' opacity="0"' : '') + '>🪢 CORREA OFICIAL ATADA</text>' : '';

    return '<svg class="arm-table-svg" viewBox="0 0 920 420" role="img" aria-label="Mesa oficial de pulsos en directo" data-angle="' + angle + '" data-ratio-a="' + (humA / forA).toFixed(3) + '" data-ratio-b="' + (humB / forB).toFixed(3) + '" data-hand-x="' + f1(hx) + '" data-hand-y="' + f1(hy) + '" data-hand-bottom="' + f1(handBottomY) + '" data-pad-top="' + f1(padTopAtPin) + '">' +
      '<defs>' +
      '<linearGradient id="tblSurface" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#26324a"/><stop offset="100%" stop-color="#0f1521"/></linearGradient>' +
      '<linearGradient id="jerseyRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b91c1c"/><stop offset="100%" stop-color="#450a0a"/></linearGradient>' +
      '<linearGradient id="jerseyBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0369a1"/><stop offset="100%" stop-color="#082f49"/></linearGradient>' +
      '<radialGradient id="spotCenter" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="' + arcColor + '" stop-opacity="' + (0.12 + (tension / 100) * 0.22).toFixed(2) + '"/><stop offset="100%" stop-color="#080b12" stop-opacity="0"/></radialGradient>' +
      '<filter id="glowRed" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#ef4444" flood-opacity="0.85"/></filter>' +
      '<filter id="glowBlue" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#38bdf8" flood-opacity="0.85"/></filter>' +
      '</defs>' +
      '<rect x="0" y="0" width="920" height="420" rx="16" fill="#080b12"/>' +
      '<rect x="0" y="0" width="920" height="420" rx="16" fill="url(#spotCenter)"/>' +
      '<text x="24" y="28" fill="#f87171" font-size="14" font-weight="900">🔴 ' + esc(nameA.slice(0, 26)) + '</text>' +
      '<text x="460" y="28" fill="#eab308" font-size="12.5" font-weight="900" text-anchor="middle" letter-spacing="0.14em">MESA OFICIAL WAF · BRAZO ' + armLabel + '</text>' +
      '<text x="896" y="28" fill="#38bdf8" font-size="14" font-weight="900" text-anchor="end">' + esc(nameB.slice(0, 26)) + ' 🔵</text>' +
      // arco de ángulo (detrás de los brazos)
      '<path d="' + arcPath(460, pivY, arcR, -80, 80) + '" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>' +
      (Math.abs(angle) >= 2 ? '<path d="' + arcPath(460, pivY, arcR, Math.min(0, angle), Math.max(0, angle)) + '" fill="none" stroke="' + arcColor + '" stroke-width="5.5" stroke-linecap="round"/>' : '') +
      '<line x1="460" y1="104" x2="460" y2="116" stroke="#eab308" stroke-width="2.5"/>' +
      '<circle cx="' + f1(nxP) + '" cy="' + f1(nyP) + '" r="5.5" fill="' + arcColor + '" stroke="#fff" stroke-width="2"/>' +
      renderBody(0) + renderBody(1) +
      // mesa
      '<path d="M 150 268 L 770 268 L 812 344 L 108 344 Z" fill="url(#tblSurface)" stroke="#334155" stroke-width="2.5"/>' +
      '<rect x="150" y="264" width="620" height="9" rx="4" fill="#2c3850" stroke="#475569" stroke-width="1.5"/>' +
      '<rect x="176" y="222" width="10" height="46" rx="4" fill="#94a3b8" stroke="#1e293b"/>' +
      '<rect x="734" y="222" width="10" height="46" rx="4" fill="#94a3b8" stroke="#1e293b"/>' +
      pad(0) + pad(1) +
      // almohadillas de codo (se desplazan con el codo, sin texto encima)
      '<rect x="' + f1(exA - 28) + '" y="272" width="56" height="16" rx="5" fill="' + (foulBy === 0 ? '#92400e' : '#1e293b') + '" stroke="' + (foulBy === 0 ? '#fbbf24' : '#ef4444') + '" stroke-width="2"/>' +
      '<rect x="' + f1(exB - 28) + '" y="272" width="56" height="16" rx="5" fill="' + (foulBy === 1 ? '#92400e' : '#1e293b') + '" stroke="' + (foulBy === 1 ? '#fbbf24' : '#38bdf8') + '" stroke-width="2"/>' +
      (foulBy === 0 ? '<circle cx="' + f1(exA) + '" cy="' + f1(eyA) + '" r="22" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="5 3"/>' : '') +
      (foulBy === 1 ? '<circle cx="' + f1(exB) + '" cy="' + f1(eyB) + '" r="22" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="5 3"/>' : '') +
      (blueOnTop ? renderForearm(0, false) + renderForearm(1, true) : renderForearm(1, false) + renderForearm(0, true)) +
      strapHtml + sparksHtml +
      // etiquetas limpias bajo la mesa (nunca se solapan con brazos ni codos)
      '<text class="pad-label pad-label-red" x="296" y="372" fill="' + (pinWinner === 0 ? '#fecaca' : '#f87171') + '" font-size="12.5" font-weight="900" text-anchor="middle">◀ PIN · GANA ROJO</text>' +
      '<text class="pad-label pad-label-blue" x="624" y="372" fill="' + (pinWinner === 1 ? '#bae6fd' : '#38bdf8') + '" font-size="12.5" font-weight="900" text-anchor="middle">GANA AZUL · PIN ▶</text>' +
      '<text x="460" y="372" fill="#94a3b8" font-size="12" font-weight="800" text-anchor="middle">ÁNGULO: <tspan fill="#f8fafc">' + Math.round(angle) + '°</tspan> · TENSIÓN: <tspan fill="' + stressColor(tension) + '">' + Math.round(tension) + '%</tspan></text>' +
      foulTxt + strapTxt +
      domHtml + dangerHtml +
      '</svg>';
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
      <text x="540" y="20" fill="#38bdf8" font-size="11.5" font-weight="800">🔵 ${esc(nB.slice(0, 18))}: ${Number(last.forceKgB || 0).toFixed(1)} kg</text>
      <text x="904" y="20" fill="#e2e8f0" font-size="11" font-weight="700" text-anchor="end">📐 Riser: ${(last.riser || 0) > 0 ? '+' : ''}${Math.round(Number(last.riser) || 0)} · Ángulo: ${Math.round(Number(last.angle) || 0)}°</text>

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
      <text x="${W / 2}" y="${H - 8}" fill="#94a3b8" font-size="10" text-anchor="middle">┄ Fuerza (kg) · 🦵 Pos: ${Math.round(last.bodyPos ? last.bodyPos[0] : 78)}% / ${Math.round(last.bodyPos ? last.bodyPos[1] : 78)}%</text>
      <text x="${W - padR}" y="${H - 8}" fill="#94a3b8" font-size="10" text-anchor="end">${steps.length} fase(s) registrada(s)</text>
    </svg>`;
  }

  return { renderTableSVG, renderArmMedicalSVG, renderStrainChartSVG, renderLiveTelemetrySVG, stressColor };
});
