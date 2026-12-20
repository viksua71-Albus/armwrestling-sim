/* Armwrestling Sim v1.0 — Ranking ELO (Libra por Libra), cabezas de serie y gráfica de evolución SVG. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AElo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const START = 1000, K = 32, SWEEP_MULT = 1.2;
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function ensure(map, name) {
    if (!map || typeof map !== 'object') return null;
    const nm = String(name || '').trim(), key = normName(nm);
    if (!key) return null;
    if (!map[key]) {
      map[key] = { key, name: nm, rating: START, peak: START, matches: 0, history: [] };
    } else if (nm) {
      map[key].name = nm;
    }
    return map[key];
  }

  function getRating(map, name) {
    if (!map || typeof map !== 'object') return START;
    const k = normName(name);
    return (k && map[k] && isFinite(+map[k].rating)) ? Math.round(+map[k].rating) : START;
  }

  function updateElo(map, nameA, nameB, winnerIdx, method, ts) {
    if (!map || typeof map !== 'object') return null;
    const a = ensure(map, nameA), b = ensure(map, nameB);
    if (!a || !b || a.key === b.key) return null;
    const ra = a.rating, rb = b.rating;
    const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
    const eb = 1 - ea;
    const sa = winnerIdx === 0 ? 1 : winnerIdx === 1 ? 0 : 0.5;
    const sb = 1 - sa;
    const m = String(method || '').toLowerCase();
    const mult = (m.includes('barrida') || m.includes('limpio') || m.includes('parada')) ? SWEEP_MULT : 1.0;
    const kEff = K * mult;

    const na = Math.max(400, Math.round(ra + kEff * (sa - ea)));
    const nb = Math.max(400, Math.round(rb + kEff * (sb - eb)));
    const dA = na - ra, dB = nb - rb;
    const now = ts || Date.now();

    a.rating = na; a.peak = Math.max(a.peak || START, na); a.matches = (a.matches || 0) + 1;
    a.history = (a.history || []).concat([{ ts: now, rating: na, delta: dA, opp: b.name }]).slice(-40);

    b.rating = nb; b.peak = Math.max(b.peak || START, nb); b.matches = (b.matches || 0) + 1;
    b.history = (b.history || []).concat([{ ts: now, rating: nb, delta: dB, opp: a.name }]).slice(-40);

    return { a: na, b: nb, dA, dB };
  }

  function topRank(map) {
    if (!map || typeof map !== 'object') return [];
    return Object.values(map)
      .filter((x) => x && x.name && (x.matches || 0) > 0)
      .sort((a, b) => (b.rating - a.rating) || (b.peak - a.peak) || a.name.localeCompare(b.name, 'es'));
  }

  function seedList(profiles, map) {
    return profiles.slice().sort((a, b) => {
      const ra = getRating(map, a.name), rb = getRating(map, b.name);
      if (rb !== ra) return rb - ra;
      return (b.weight || 0) - (a.weight || 0);
    });
  }

  function renderChartSVG(entry) {
    const hist = (entry && Array.isArray(entry.history)) ? entry.history : [];
    const pts = [{ rating: START }].concat(hist);
    const W = 460, H = 145, padL = 44, padR = 16, padT = 16, padB = 24;
    const iw = W - padL - padR, ih = H - padT - padB;
    const vals = pts.map((p) => p.rating);
    const minV = Math.min(900, ...vals) - 20;
    const maxV = Math.max(1100, ...vals) + 20;
    const span = Math.max(40, maxV - minV);
    const xOf = (i) => padL + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
    const yOf = (v) => padT + ih - ((v - minV) / span) * ih;
    const poly = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.rating).toFixed(1)}`).join(' ');

    return `<svg class="elo-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución ELO">
      <rect x="0" y="0" width="${W}" height="${H}" rx="10" fill="#0d121b" stroke="#1f2937"/>
      <line x1="${padL}" y1="${yOf(START)}" x2="${W - padR}" y2="${yOf(START)}" stroke="#334155" stroke-dasharray="4 4"/>
      <text x="${padL - 6}" y="${yOf(maxV) + 8}" fill="#64748b" font-size="10" text-anchor="end">${Math.round(maxV)}</text>
      <text x="${padL - 6}" y="${yOf(START) + 4}" fill="#94a3b8" font-size="10" text-anchor="end">1000</text>
      <text x="${padL - 6}" y="${yOf(minV)}" fill="#64748b" font-size="10" text-anchor="end">${Math.round(minV)}</text>
      ${pts.length > 1 ? `<polyline fill="none" stroke="#eab308" stroke-width="2.5" points="${poly}"/>` : ''}
      ${pts.map((p, i) => `<circle cx="${xOf(i)}" cy="${yOf(p.rating)}" r="3.2" fill="#facc15"/>`).join('')}
    </svg>`;
  }

  return { START, normName, ensure, getRating, updateElo, topRank, seedList, renderChartSVG };
});
