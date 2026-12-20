/* Armwrestling Sim v1.3 — Cuenta atrás épica del torneo en horario peninsular español (Europe/Madrid · CET/CEST). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ACountdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TZ = 'Europe/Madrid';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

  const partsFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });

  function madridWallParts(utcMs) {
    const p = {};
    partsFmt.formatToParts(new Date(utcMs)).forEach((x) => { if (x.type !== 'literal') p[x.type] = +x.value; });
    return p;
  }

  // Convierte fecha (YYYY-MM-DD) y hora (HH:MM) en Europe/Madrid al instante UTC exacto (ms),
  // independiente de la zona horaria del navegador (Canarias, UTC, etc.) respetando CET/CEST.
  function madridToUtcTs(dateStr, timeStr) {
    const dm = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const tm = String(timeStr || '').trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!dm || !tm) return null;
    const y = +dm[1], m = +dm[2], d = +dm[3], H = +tm[1], M = +tm[2], S = +(tm[3] || 0);
    const targetWallUtc = Date.UTC(y, m - 1, d, H, M, S);
    let guess = targetWallUtc - 3600000;
    for (let i = 0; i < 3; i++) {
      const p = madridWallParts(guess);
      const wallAtGuess = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      const delta = targetWallUtc - wallAtGuess;
      if (delta === 0) break;
      guess += delta;
    }
    return guess;
  }

  function madridZoneLabel(utcMs) {
    const p = madridWallParts(utcMs);
    const wallUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offH = Math.round((wallUtc - utcMs) / 3600000);
    return offH === 2 ? 'CEST (UTC+2)' : 'CET (UTC+1)';
  }

  function formatMadridNow(utcMs) {
    const p = madridWallParts(utcMs || Date.now());
    return `${pad2(p.day)}/${pad2(p.month)}/${p.year} · ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)} ${madridZoneLabel(utcMs || Date.now())}`;
  }

  function formatMadridDateTime(utcMs) {
    const p = madridWallParts(utcMs);
    return `${pad2(p.day)}/${pad2(p.month)}/${p.year} a las ${pad2(p.hour)}:${pad2(p.minute)} h (hora peninsular · ${madridZoneLabel(utcMs)})`;
  }

  function computeRemaining(targetTs, nowMs) {
    const now = nowMs != null ? nowMs : Date.now();
    const diff = targetTs - now;
    if (diff <= 0) return { done: true, urgent: false, diff: 0, days: 0, hours: 0, minutes: 0, seconds: 0 };
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    return { done: false, urgent: totalSec < 3600, diff, days, hours, minutes, seconds };
  }

  function phaseOf(cfg, nowMs) {
    if (!cfg || !cfg.targetTs) return 'empty';
    const rem = computeRemaining(cfg.targetTs, nowMs);
    if (rem.done) return 'live';
    if (rem.diff <= 3600000) return 'urgent';
    return 'normal';
  }

  function tagText(phase) {
    if (phase === 'live') return '🔔 EN DIRECTO · ¡A LA MESA!';
    if (phase === 'urgent') return '⚡ RECTA FINAL';
    return '🔴 PRÓXIMO EVENTO PPV';
  }

  // Clave de estructura: solo se reconstruye el DOM cuando cambia la fase o el objetivo
  function shapeKey(cfg, nowMs, variant) {
    return [variant || 'banner', phaseOf(cfg, nowMs), cfg && cfg.targetTs || 0, cfg && cfg.title || ''].join('|');
  }

  function digits(rem) {
    const box = (k, v, lbl) => `<div class="cdx-card"><div class="cdx-num" data-cd-n="${k}">${v}</div><div class="cdx-lbl">${lbl}</div></div>`;
    const sep = '<div class="cdx-sep">:</div>';
    return `<div class="cdx-grid">${box('d', pad2(rem.days), 'DÍAS')}${sep}${box('h', pad2(rem.hours), 'HORAS')}${sep}${box('m', pad2(rem.minutes), 'MINUTOS')}${sep}${box('s', pad2(rem.seconds), 'SEGUNDOS')}</div>`;
  }

  function renderBanner(cfg, nowMs, variant) {
    const now = nowMs != null ? nowMs : Date.now();
    const fs = variant === 'fs';
    const phase = phaseOf(cfg, now);
    if (phase === 'empty') {
      return `<div class="cdx cdx-empty">
        <div class="cdx-empty-ico">⏱</div>
        <div class="cdx-empty-body">
          <div class="cdx-tag">🏆 CUENTA ATRÁS PPV · HORARIO PENINSULAR (EUROPE/MADRID)</div>
          <div class="cdx-empty-title">Programa la gran noche de pulsos</div>
          <div class="cdx-sub">Reloj peninsular: <b data-cd-now>${esc(formatMadridNow(now))}</b></div>
        </div>
        <button class="btn gold cdx-cta" type="button" data-cd-action="edit">📅 Programar cuenta atrás PPV</button>
      </div>`;
    }
    const rem = computeRemaining(cfg.targetTs, now);
    const title = cfg.title || 'NOCHE DE PULSOS · TORNEO OFICIAL';
    const total = Math.max(1, cfg.targetTs - (cfg.setAt || (cfg.targetTs - 7 * 86400000)));
    const pct = Math.max(0, Math.min(100, 100 - (rem.diff / total) * 100));
    return `<div class="cdx cdx-${phase} ${fs ? 'cdx-fs' : ''}" id="${fs ? 'cd-fs-stage' : 'cd-stage'}">
      <div class="cdx-sweep"></div>
      <div class="cdx-head">
        <div class="cdx-tag" data-cd-tag>${tagText(phase)}</div>
        ${fs ? '' : `<div class="cdx-actions">
          <button class="btn small ghost" type="button" data-cd-action="fullscreen">⛶ Pantalla completa</button>
          <button class="btn small ghost" type="button" data-cd-action="edit">✏️ Editar</button>
          <button class="btn small ghost" type="button" data-cd-action="clear">✖ Quitar</button>
        </div>`}
      </div>
      <div class="cdx-vs"><span class="cdx-red">ROJO</span><span class="cdx-title">${esc(title)}</span><span class="cdx-blue">AZUL</span></div>
      ${phase === 'live' ? '<div class="cdx-zero">🔔 ¡HORA DE LA MESA! EL TORNEO HA COMENZADO</div>' : digits(rem)}
      <div class="cdx-bar"><div class="cdx-bar-fill" data-cd-bar style="width:${pct.toFixed(2)}%"></div></div>
      <div class="cdx-sub">Inicio oficial: <b>${esc(formatMadridDateTime(cfg.targetTs))}</b> · Ahora en Península: <b data-cd-now>${esc(formatMadridNow(now))}</b></div>
    </div>`;
  }

  // Actualiza solo números, reloj y barra sin reconstruir el DOM (las animaciones CSS no se reinician)
  function patch(hostEl, cfg, nowMs) {
    if (!hostEl) return;
    const now = nowMs != null ? nowMs : Date.now();
    const nowEl = hostEl.querySelector('[data-cd-now]');
    if (nowEl) nowEl.textContent = formatMadridNow(now);
    if (!cfg || !cfg.targetTs) return;
    const rem = computeRemaining(cfg.targetTs, now);
    const map = { d: rem.days, h: rem.hours, m: rem.minutes, s: rem.seconds };
    hostEl.querySelectorAll('[data-cd-n]').forEach((el) => {
      const v = pad2(map[el.dataset.cdN]);
      if (el.textContent !== v) el.textContent = v;
    });
    const total = Math.max(1, cfg.targetTs - (cfg.setAt || (cfg.targetTs - 7 * 86400000)));
    const bar = hostEl.querySelector('[data-cd-bar]');
    if (bar) bar.style.width = Math.max(0, Math.min(100, 100 - (rem.diff / total) * 100)).toFixed(2) + '%';
  }

  function pillText(cfg, nowMs) {
    if (!cfg || !cfg.targetTs) return '';
    const rem = computeRemaining(cfg.targetTs, nowMs);
    if (rem.done) return '🔔 ¡EN DIRECTO!';
    return rem.days > 0
      ? `⏱ ${rem.days}d ${pad2(rem.hours)}:${pad2(rem.minutes)}:${pad2(rem.seconds)}`
      : `⏱ ${pad2(rem.hours)}:${pad2(rem.minutes)}:${pad2(rem.seconds)}`;
  }

  return { TZ, madridToUtcTs, madridZoneLabel, formatMadridNow, formatMadridDateTime, computeRemaining, renderBanner, patch, shapeKey, phaseOf, pillText };
});
