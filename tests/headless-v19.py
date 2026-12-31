#!/usr/bin/env python3
"""Armwrestling Sim v1.9 — Contención de dedos, Riser, Sticky Point, Pin automático por falta en posición perdedora y Tendon Strain."""
import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8819'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
url = 'http://127.0.0.1:8819/'

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(url); pg.wait_for_timeout(1200)

        check(any(v in pg.inner_text('.ver').lower() for v in ('v1.9', 'v2.')), 'badge v1.9+')

        # 1) Verificación del motor v1.9 (200 Supermatches Bo5)
        eng = pg.evaluate("""() => {
          const S = window.ASim;
          const A = { name: 'Devon Larratt', height: 196, weight: 118, sex: 'M', grip: 8, exp: 9, tendon: 9, forearmCm: 33.5 };
          const B = { name: 'Levan Saginashvili', height: 191, weight: 165, sex: 'M', grip: 10, exp: 8, tendon: 8, forearmCm: 36 };
          let fOpen=0, rW=0, stP=0, stCB=0, lfAP=0, ts55=0, epInj=0, strapLess=0, noStrapDrain=0, strapDrain=0;
          for (let k=0; k<200; k++) {
            const r = S.simulateMatch(A, B, { bestOf: 5, arm: 'D', seed: 4000+k, runningFoul: true });
            fOpen += r.summary.fingerOpenEvents;
            rW += r.summary.riserWins[0] + r.summary.riserWins[1];
            stP += r.summary.stickyPointCount;
            stCB += r.summary.stickyComebacks;
            lfAP += r.summary.losingFoulAutoPins;
            for (let i=0; i<2; i++) {
              if (r.summary.tendonStrainEnd[i] >= 55) ts55++;
              if (r.summary.medical[i].injuries.some(x => x.text.includes('Tendinitis') || x.text.includes('Epitrocleitis'))) epInj++;
            }
            for (const rd of r.rounds) {
              for (let j=1; j<rd.steps.length; j++) {
                const prev = rd.steps[j-1], cur = rd.steps[j];
                if (prev.fingers && cur.fingers && prev.strapped === cur.strapped) {
                  const d = Math.max(0, prev.fingers[0]-cur.fingers[0]) + Math.max(0, prev.fingers[1]-cur.fingers[1]);
                  if (cur.strapped) { strapDrain += d; strapLess++; } else noStrapDrain += d;
                }
              }
            }
          }
          return { fOpen, rW, stP, stCB, lfAP, ts55, epInj, avgStrapDrain: strapLess ? +(strapDrain/strapLess).toFixed(2) : 0, noStrapDrain: +noStrapDrain.toFixed(1) };
        }""")
        print('ENGINE v1.9:', eng)
        check(eng['fOpen'] > 50, 'Contención de dedos (✋ Dedos) se abre bajo Toproll')
        check(eng['rW'] > 100, 'Duelo de altura de nudillos (📐 Riser) activo')
        check(eng['stP'] > 80 and eng['stCB'] > 0, 'Flash Hit vs Sticky Point (🧱) + remontadas reales')
        check(eng['lfAP'] > 30, 'Falta en posición perdedora (>=55°) → Pin automático activo')
        check(eng['ts55'] > 30 and eng['epInj'] > 30, 'Tendon Strain (>=55%) + patología Tendinitis/Epitrocleitis real')

        # 2) Preparar combate Bo5 real en UI
        pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
        for name, h, w in [('Devon Larratt', '196', '118'), ('Levan Saginashvili', '191', '165')]:
            pg.fill('#f-name', name); pg.fill('#f-height', h); pg.fill('#f-weight', w)
            pg.click('#fighter-form button[type=submit]'); pg.wait_for_timeout(150)
        pg.uncheck('#chk-faceoff'); pg.select_option('#sel-fight-bo', '5')
        pg.click('#btn-start-fight'); pg.wait_for_timeout(500)
        for _ in range(5):
            pg.click('#btn-step-next'); pg.wait_for_timeout(80)

        # Comprobar HUD v1.9: ✋ Dedos, ⚡ Tendón y barra 📐 RISER
        hud = pg.evaluate("""() => ({
          musA: document.querySelector('#mus-hud-a').innerText,
          musB: document.querySelector('#mus-hud-b').innerText,
          hc: document.querySelector('#hand-ctrl-bar').innerText,
          tele: document.querySelector('#live-telemetry-wrap').innerText
        })""")
        check('Dedos' in hud['musA'] and 'Tendón' in hud['musA'], 'HUD muestra ✋ Dedos y ⚡ Tendón')
        check('RISER' in hud['hc'], 'Barra táctica muestra 📐 RISER')
        check('Riser:' in hud['tele'], 'Telemetría en vivo muestra 📐 Riser')

        def shot(fname):
            pg.evaluate('window.scrollTo(0, 0)')
            pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(SHOTS, fname))

        # Captura 1: 🧱 STICKY POINT + ✋ Dedos bajos + 📐 Riser + ⚡ Tendón sobrecargado
        pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          if (am.timer) { clearTimeout(am.timer); am.timer = null; }
          const idx = Math.max(0, Math.min(am.stepPtr, am.flatSteps.length - 1));
          const cur = am.flatSteps[idx];
          cur.kind = 'sticky_point'; cur.stickyPoint = 0; cur.angle = 72; cur.tension = 96;
          cur.riser = 48; cur.handCtrl = 38;
          cur.fingers = [26, 84]; cur.tendonStrain = [62, 34];
          cur.muscles = [{ grip: 42, wrist: 38, bicep: 52 }, { grip: 68, wrist: 70, bicep: 55 }];
          cur.text = '🧱 ¡STICKY POINT de Devon Larratt! Frena el estallido inicial a centímetros del pad (72°) y vacía el tanque de Levan Saginashvili.';
          cur.roundTrace = [{ angle: 0, forceKgA: 72, forceKgB: 96, riser: 18, event: 'pull' }, { angle: 62, forceKgA: 74, forceKgB: 94, riser: 42, event: 'pull' }, { angle: 72, forceKgA: 82, forceKgB: 84, riser: 48, event: 'sticky_point' }];
        }""")
        # Disparar re-render con cambio de velocidad (no avanza stepPtr)
        pg.evaluate("document.querySelector('#sel-speed').value='280'")
        # Re-render limpio vía click atrás/adelante no, forzamos render llamando a play+pause o stepPtr-1 + click next
        pg.evaluate("window.AApp.getState().activeMatch.stepPtr -= 1")
        pg.click('#btn-step-next'); pg.wait_for_timeout(200)
        b1 = pg.inner_text('#ref-review-banner')
        check('STICKY POINT' in b1, 'Banner 🧱 STICKY POINT visible en vivo')
        check('Sobrecarga tendón' in pg.inner_text('#mus-hud-a'), 'Aviso ⚡ Sobrecarga tendón (-Side Pressure) visible en HUD')
        pg.evaluate('window.scrollTo(0, 145)'); pg.wait_for_timeout(150); pg.screenshot(path=os.path.join(SHOTS, 'v19-1-sticky-fingers-riser.png'))

        # Captura 2: ⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO (y verificación CERO spoilers en revisión previa)
        pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          const idx = Math.max(0, Math.min(am.stepPtr, am.flatSteps.length - 1));
          const cur = am.flatSteps[idx];
          cur.kind = 'review_pending'; cur.pinWinner = -1; cur.foulBy = -1; cur.angle = 68;
          cur.review = { reason: 'Falta en posición perdedora al límite', verdict: 'pin_valid', text: '✅ Revisión arbitral: falta confirmada' };
          cur.text = '📺 REVISIÓN ARBITRAL EN CURSO · Comprobando pad y codo…';
        }""")
        pg.evaluate("window.AApp.getState().activeMatch.stepPtr -= 1")
        pg.click('#btn-step-next'); pg.wait_for_timeout(150)
        rv_txt = pg.inner_text('#ref-review-banner').lower()
        check('revisión arbitral en curso' in rv_txt and 'gana' not in rv_txt, 'Cero spoilers durante revisión arbitral de falta en posición perdedora')

        pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          const idx = Math.max(0, Math.min(am.stepPtr, am.flatSteps.length - 1));
          const cur = am.flatSteps[idx];
          cur.kind = 'foul_loss'; cur.autoPin = true; cur.foulBy = 0; cur.foulType = 'losing_foul';
          cur.pinWinner = 1; cur.angle = 90; cur.scores = [0, 1];
          cur.text = '⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO: Devon Larratt comete falta en posición perdedora a 68° de su pad. Ronda automática para Levan Saginashvili (WAF/EvW).';
        }""")
        pg.evaluate("window.AApp.getState().activeMatch.stepPtr -= 1")
        pg.click('#btn-step-next'); pg.wait_for_timeout(200)
        b2 = pg.inner_text('#ref-review-banner')
        check('PIN AUTOMÁTICO' in b2, 'Banner ⚠️ FALTA EN POSICIÓN PERDEDORA → PIN AUTOMÁTICO visible')
        geo = pg.evaluate("""() => {
          const s = document.querySelector('.arm-table-svg');
          return { ra: +s.dataset.ratioA, rb: +s.dataset.ratioB, bot: +s.dataset.handBottom, padTop: +s.dataset.padTop };
        }""")
        check(0.80 <= geo['ra'] <= 1.35 and 0.80 <= geo['rb'] <= 1.35 and geo['bot'] >= geo['padTop'], f'Geometría v1.7/v1.8 intacta en v1.9: {geo}')
        shot('v19-2-losing-foul-autopin.png')

        # Captura 3: Resumen médico con ✋ Dedos, ⚡ Tendón y patología real (Tendinitis / Epitrocleitis)
        pg.click('#btn-skip-end'); pg.wait_for_timeout(400)
        pg.click('#btn-go-summary'); pg.wait_for_timeout(400)
        sum_txt = pg.inner_text('#summary-waf-detail')
        check('Dedos' in sum_txt and 'Tendón' in sum_txt, 'Resumen del combate muestra ✋ Dedos y ⚡ Tendón')
        shot('v19-3-summary-tendon-fingers.png')

        hs = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        check(hs <= 0, f'hscroll: {hs}')
        check(not errors, '0 errores JS: ' + str(errors[:3]))
        b.close()
finally:
    srv.terminate()

print('RESULTADO:', 'ALL V1.9 OK' if not fails else f'{len(fails)} FALLOS')
sys.exit(1 if fails else 0)
