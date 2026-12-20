/* Armwrestling Sim v1.0 — Retratos SVG estilizados por competidor. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AFaces = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SKINS = ['#fde4cf', '#f3cfa9', '#dda87d', '#b87d52', '#825132', '#52301d'];
  const HAIRS = ['#18181b', '#3f2718', '#78350f', '#b45309', '#52525b', '#d4d4d8'];
  const SHIRTS = ['#991b1b', '#1d4ed8', '#0f766e', '#7c2d12', '#4c1d95', '#374151'];

  function hash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function avatarSVG(fighter, corner) {
    const f = fighter || {};
    const h = hash(f.name || 'Competidor');
    const skin = SKINS[Math.min(SKINS.length - 1, Math.max(0, Number(f.skin) || (h % SKINS.length)))];
    const hair = HAIRS[(h >> 3) % HAIRS.length];
    const shirt = corner === 0 ? '#991b1b' : corner === 1 ? '#1d4ed8' : SHIRTS[(h >> 6) % SHIRTS.length];
    const isFem = f.sex === 'F';
    const hasBeard = !isFem && ((h >> 9) % 3 === 0);
    const bg = corner === 0 ? '#2b0f14' : corner === 1 ? '#0e1e36' : '#141a26';

    return `<svg class="avatar-svg" viewBox="0 0 96 96" aria-hidden="true">
      <rect x="0" y="0" width="96" height="96" rx="14" fill="${bg}"/>
      <!-- Hombros y camiseta sin mangas de pulsos -->
      <path d="M12 96 Q16 68 48 68 Q80 68 84 96 Z" fill="${shirt}"/>
      <rect x="40" y="58" width="16" height="15" rx="6" fill="${skin}"/>
      <!-- Pelo largo detrás si femenino -->
      ${isFem ? `<ellipse cx="48" cy="44" rx="26" ry="30" fill="${hair}"/>` : ''}
      <!-- Cabeza -->
      <ellipse cx="48" cy="42" rx="21" ry="24" fill="${skin}"/>
      <!-- Pelo superior -->
      <path d="M27 38 Q29 14 48 15 Q67 14 69 38 Q60 25 48 26 Q36 25 27 38 Z" fill="${hair}"/>
      <!-- Cejas y ojos decididos -->
      <line x1="36" y1="38" x2="44" y2="39" stroke="#1e1b18" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="52" y1="39" x2="60" y2="38" stroke="#1e1b18" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="40" cy="43" r="2.3" fill="#0f172a"/>
      <circle cx="56" cy="43" r="2.3" fill="#0f172a"/>
      <!-- Barba opcional -->
      ${hasBeard ? `<path d="M31 50 Q48 70 65 50 Q58 62 48 63 Q38 62 31 50 Z" fill="${hair}" opacity="0.82"/>` : ''}
      <!-- Boca -->
      <path d="M42 54 Q48 56 54 54" fill="none" stroke="#6b3b2a" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }

  return { avatarSVG };
});
