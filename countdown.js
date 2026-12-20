/* Armwrestling Sim v1.0 — Cuenta atrás épica del torneo en horario peninsular español (Europe/Madrid · CET/CEST). */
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
    return { done: false, urgent: totalSec <= 60, diff, days, hours, minutes, seconds };
  }

  function renderBanner(cfg, nowMs) {
    const now = nowMs != null ? nowMs : Date.now();
    const nowStr = formatMadridNow(now);
    if (!cfg || !cfg.targetTs) {
      return `<div class="cd-card cd-empty">
        <div class="cd-head">
          <div>
            <div class="cd-kicker">⏱ CUENTA ATRÁS · HORARIO PENINSULAR ESPAÑOL (EUROPE/MADRID)</div>
            <div class="cd-sub">Reloj peninsular actual: <b>${esc(nowStr)}</b></div>
          </div>
          <button class="btn small primary" type="button" data-cd-action="edit">📅 Programar inicio del torneo</button>
        </div>
      </div>`;
    }
    const rem = computeRemaining(cfg.targetTs, now);
    const title = cfg.title || 'NOCHE DE PULSOS · TORNEO OFICIAL';
    const cls = rem.done ? 'cd-live' : rem.urgent ? 'cd-urgent' : '';
    return `<div class="cd-card ${cls}" id="cd-stage">
      <div class="cd-head">
        <div>
          <div class="cd-kicker">🔥 ${esc(title)}</div>
          <div class="cd-sub">Inicio oficial: <b>${esc(formatMadridDateTime(cfg.targetTs))}</b> · Ahora en Península: <b>${esc(nowStr)}</b></div>
        </div>
        <div class="cd-actions">
          <button class="btn small ghost" type="button" data-cd-action="fullscreen" title="Pantalla completa">⛶ Pantalla completa</button>
          <button class="btn small ghost" type="button" data-cd-action="edit">✏️ Editar</button>
          <button class="btn small ghost" type="button" data-cd-action="clear">✖ Quitar</button>
        </div>
      </div>
      ${rem.done ? `
        <div class="cd-zero">🔔 ¡HORA DE LA MESA! EL TORNEO HA COMENZADO</div>
      ` : `
        <div class="cd-grid">
          <div class="cd-box"><span class="cd-num">${pad2(rem.days)}</span><span class="cd-lbl">DÍAS</span></div>
          <div class="cd-sep">:</div>
          <div class="cd-box"><span class="cd-num">${pad2(rem.hours)}</span><span class="cd-lbl">HORAS</span></div>
          <div class="cd-sep">:</div>
          <div class="cd-box"><span class="cd-num">${pad2(rem.minutes)}</span><span class="cd-lbl">MINUTOS</span></div>
          <div class="cd-sep">:</div>
          <div class="cd-box"><span class="cd-num">${pad2(rem.seconds)}</span><span class="cd-lbl">SEGUNDOS</span></div>
        </div>
      `}
    </div>`;
  }

  function pillText(cfg, nowMs) {
    if (!cfg || !cfg.targetTs) return '';
    const rem = computeRemaining(cfg.targetTs, nowMs);
    if (rem.done) return '🔔 ¡EN DIRECTO!';
    return rem.days > 0
      ? `⏱ ${rem.days}d ${pad2(rem.hours)}:${pad2(rem.minutes)}:${pad2(rem.seconds)}`
      : `⏱ ${pad2(rem.hours)}:${pad2(rem.minutes)}:${pad2(rem.seconds)}`;
  }

  return { TZ, madridToUtcTs, madridZoneLabel, formatMadridNow, formatMadridDateTime, computeRemaining, renderBanner, pillText };
});
