/* Armwrestling Sim v1.0 — Audio sintetizado (Web Audio), ambiente de arena y locutor en español (solo salida, sin micrófono). */
(function (root) {
  'use strict';
  let ctx = null, on = true, announcer = false, master = null;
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

  function tone(freq, dur, type, vol, delay) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function readyGo() {
    tone(520, 0.11, 'triangle', 0.18, 0);
    tone(880, 0.18, 'triangle', 0.24, 0.18);
  }

  function pinThud() {
    const c = ac(); if (!c) return;
    tone(110, 0.26, 'sine', 0.38, 0);
    tone(68, 0.32, 'triangle', 0.30, 0.02);
    crowd(0.7);
  }

  function strapClick() {
    tone(950, 0.06, 'square', 0.12, 0);
    tone(640, 0.09, 'triangle', 0.15, 0.08);
  }

  function foulBuzzer() {
    tone(220, 0.24, 'sawtooth', 0.20, 0);
    tone(185, 0.26, 'sawtooth', 0.20, 0.24);
  }

  function bell() {
    tone(1046, 0.65, 'sine', 0.24, 0);
    tone(1568, 0.55, 'triangle', 0.14, 0.01);
  }

  function crowd(intensity) {
    const c = ac(); if (!c) return;
    const dur = 0.65 + (intensity || 0.5) * 0.5;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = c.createBufferSource(); src.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 680; bp.Q.value = 0.9;
    const g = c.createGain(); g.gain.value = Math.min(0.32, 0.12 + (intensity || 0.5) * 0.18);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start();
  }

  // Locutor en español (solo salida de voz, sin micrófono)
  function speak(text) {
    if (!announcer || !root.speechSynthesis || !text) return;
    try {
      root.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      u.lang = 'es-ES';
      u.rate = 1.06;
      u.pitch = 0.96;
      const voices = root.speechSynthesis.getVoices ? root.speechSynthesis.getVoices() : [];
      const es = voices.find((v) => /^es[-_]?ES/i.test(v.lang)) || voices.find((v) => /^es/i.test(v.lang));
      if (es) u.voice = es;
      root.speechSynthesis.speak(u);
    } catch (e) { /* noop */ }
  }

  function stopSpeech() {
    try { if (root.speechSynthesis) root.speechSynthesis.cancel(); } catch (e) { /* noop */ }
  }

  function setSound(v) {
    on = !!v;
    try { localStorage.setItem('asim.sound', on ? '1' : '0'); } catch (e) { /* noop */ }
  }

  function setAnnouncer(v) {
    announcer = !!v;
    if (!announcer) stopSpeech();
    try { localStorage.setItem('asim.announcer', announcer ? '1' : '0'); } catch (e) { /* noop */ }
  }

  root.AAudio = {
    readyGo, pinThud, strapClick, foulBuzzer, bell, crowd, speak, stopSpeech,
    isSoundOn: () => on, setSound,
    isAnnouncerOn: () => announcer, setAnnouncer
  };
})(typeof self !== 'undefined' ? self : this);
