/* Armwrestling Sim v1.4 — Audio sintetizado 100% Web Audio (tiza, Ready/Go, correa, silbato, pin, grada dinámica) y locutor ES (sin micrófono). */
(function (root) {
  'use strict';
  let ctx = null, on = true, announcer = false, master = null, lastCrowdTs = 0;
  try { on = localStorage.getItem('asim.sound') !== '0'; } catch (e) { /* noop */ }
  try { announcer = localStorage.getItem('asim.announcer') === '1'; } catch (e) { /* noop */ }

  function ac() {
    if (!on) return null;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) { try { ctx = new AC(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!master) { master = ctx.createGain(); master.connect(ctx.destination); }
    return ctx;
  }

  function tone(freq, dur, type, vol, delay, endFreq) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, filterType, freq, q, vol, delay) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (delay || 0);
    const len = Math.max(64, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = c.createBufferSource(); src.buffer = buf;
    const flt = c.createBiquadFilter(); flt.type = filterType || 'bandpass';
    flt.frequency.setValueAtTime(freq || 900, t);
    flt.Q.setValueAtTime(q || 1.0, t);
    const g = c.createGain();
    g.gain.setValueAtTime(vol || 0.16, t);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t);
  }

  // Sonido seco de tiza / agarre al cuadrar manos en Grip
  function chalkGrip() {
    noiseBurst(0.14, 'highpass', 2400, 0.8, 0.14, 0);
    noiseBurst(0.09, 'bandpass', 1100, 1.4, 0.12, 0.06);
    tone(145, 0.09, 'triangle', 0.15, 0.04, 72);
  }

  // Tono de atención en Ready
  function readyTone() {
    tone(540, 0.14, 'triangle', 0.19, 0);
    tone(270, 0.18, 'sine', 0.10, 0.02);
  }

  // Golpe seco de salida en ¡GO!
  function goHit() {
    tone(920, 0.16, 'triangle', 0.25, 0, 620);
    noiseBurst(0.07, 'bandpass', 1600, 1.2, 0.18, 0);
    tone(180, 0.10, 'sine', 0.22, 0, 65);
  }

  function readyGo() {
    readyTone();
    setTimeout(() => goHit(), 170);
  }

  // Chasquido realista de correa oficial (Strap)
  function strapClick() {
    noiseBurst(0.06, 'highpass', 1900, 1.1, 0.22, 0);
    tone(1080, 0.045, 'square', 0.11, 0.01, 620);
    tone(680, 0.08, 'triangle', 0.16, 0.08, 420);
    noiseBurst(0.05, 'bandpass', 2600, 1.5, 0.16, 0.09);
  }

  // Silbato corto de árbitro (falta de codo o Salida en falso)
  function whistle() {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(), lfo = c.createOscillator(), lfoG = c.createGain(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(2820, t);
    lfo.frequency.setValueAtTime(36, t);
    lfoG.gain.setValueAtTime(110, t);
    lfo.connect(lfoG); lfoG.connect(o.frequency);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.20, t + 0.02);
    g.gain.setValueAtTime(0.18, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    o.connect(g); g.connect(master);
    o.start(t); lfo.start(t);
    o.stop(t + 0.32); lfo.stop(t + 0.32);
  }

  function foulBuzzer() {
    whistle();
    tone(215, 0.20, 'sawtooth', 0.14, 0.16, 175);
  }

  // Golpe seco e impactante contra el pad al hacer Pin / Flash Pin
  function pinThud() {
    tone(145, 0.24, 'sine', 0.42, 0, 46);
    tone(88, 0.30, 'triangle', 0.32, 0.01, 38);
    noiseBurst(0.11, 'lowpass', 720, 0.7, 0.30, 0);
    crowd(0.9);
  }

  function bell() {
    tone(1046, 0.65, 'sine', 0.24, 0);
    tone(1568, 0.55, 'triangle', 0.14, 0.01);
  }

  function crowd(intensity) {
    const c = ac(); if (!c) return;
    const inten = Math.max(0.15, Math.min(1, intensity || 0.5));
    const dur = 0.55 + inten * 0.55;
    const freq = 520 + inten * 620;
    noiseBurst(dur, 'bandpass', freq, 0.85, Math.min(0.32, 0.09 + inten * 0.21), 0);
  }

  // Rugido dinámico de la grada cuando el ángulo supera ±55°
  function crowdSwell(absAngle) {
    if (absAngle < 55) return;
    const now = Date.now();
    if (now - lastCrowdTs < 650) return;
    lastCrowdTs = now;
    const inten = Math.min(1, 0.45 + ((absAngle - 55) / 35) * 0.55);
    crowd(inten);
  }

  function speak(text) {
    if (!announcer || !root.speechSynthesis || !text) return;
    try {
      root.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-ES';
      u.rate = 1.05;
      root.speechSynthesis.speak(u);
    } catch (e) { /* noop */ }
  }

  function isSoundOn() { return on; }
  function toggleSound() {
    on = !on;
    try { localStorage.setItem('asim.sound', on ? '1' : '0'); } catch (e) { /* noop */ }
    if (on) tone(660, 0.09, 'sine', 0.14, 0);
    return on;
  }
  function isAnnouncerOn() { return announcer; }
  function toggleAnnouncer() {
    announcer = !announcer;
    try { localStorage.setItem('asim.announcer', announcer ? '1' : '0'); } catch (e) { /* noop */ }
    if (!announcer && root.speechSynthesis) { try { root.speechSynthesis.cancel(); } catch (e) { /* noop */ } }
    if (announcer) speak('Locutor oficial activado.');
    return announcer;
  }

  root.AAudio = {
    chalkGrip, readyTone, goHit, readyGo, pinThud, strapClick, whistle, foulBuzzer, bell,
    crowd, crowdSwell, speak, isSoundOn, toggleSound, isAnnouncerOn, toggleAnnouncer
  };
})(typeof self !== 'undefined' ? self : this);
