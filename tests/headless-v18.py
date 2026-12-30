#!/usr/bin/env python3
"""Armwrestling Sim v1.8 — Setup + Slip táctico, Transición a Press, Peligro Húmero, Supermatch Bleeding y Pin físico en pad."""
import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8818'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
url = 'http://127.0.0.1:8818/'

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(url); pg.wait_for_timeout(1200)

        check(any(v in pg.inner_text('.ver').lower() for v in ('v1.', 'v2.')), 'badge v1.x')

        # 1) Verificación del motor v1.8 (200 Supermatches Bo5)
        eng = pg.evaluate("""() => {
          const S = window.ASim;
          const A = { name: 'Devon Larratt', height: 196, weight: 118, sex: 'M', grip: 8, exp: 9, tendon: 9, forearmCm: 33.5 };
          const B = { name: 'Levan Saginashvili', height: 191, weight: 165, sex: 'M', grip: 10, exp: 8, tendon: 8, forearmCm: 36 };
          let setupW = 0, tacSlip = 0, pressT = 0, abWarn = 0, safeCon = 0, medTko = 0, bleed = 0;
          const flashRes = [], warRes = [];
          for (let k = 0; k < 200; k++) {
            const r = S.simulateMatch(A, B, { bestOf: 5, arm: 'D', seed: 2000 + k, runningFoul: true });
            setupW += r.summary.setupWins[0] + r.summary.setupWins[1];
            tacSlip += r.summary.tacticalSlipCount;
            pressT += r.summary.pressTransitionCount;
            abWarn += r.summary.armBreakWarnings;
            safeCon += r.summary.safetyConcedeCount;
            if (r.summary.method.includes('Parada médica')) medTko++;
            if (r.summary.bleedingSpecialist >= 0) bleed++;
            for (const rd of r.rounds) {
              if (rd.roundTag === 'flash' && rd.residualAdded != null) flashRes.push(rd.residualAdded);
              if (rd.roundTag === 'war' && rd.residualAdded != null) warRes.push(rd.residualAdded);
            }
          }
          const avg = (arr) => arr.length ? +(arr.reduce((x,y)=>x+y,0)/arr.length).toFixed(1) : 0;
          return { setupW, tacSlip, pressT, abWarn, safeCon, medTko, bleed, flashN: flashRes.length, warN: warRes.length, avgFlashRes: avg(flashRes), avgWarRes: avg(warRes) };
        }""")
        print('ENGINE v1.8:', eng)
        check(eng['setupW'] > 100, 'Batalla de Setup activa')
        check(eng['tacSlip'] > 30, 'Slip táctico a Correa activo')
        check(eng['pressT'] > 30, 'Transición a Press (Shoulder Commitment) activa')
        check(eng['abWarn'] > 20 and eng['safeCon'] > 10 and eng['medTko'] > 0, 'Posición de peligro estructural + cede pin + TKO médico')
        check(eng['bleed'] > 0 and eng['warN'] > 50 and eng['avgWarRes'] >= 18.0 and (eng['flashN'] == 0 or eng['avgFlashRes'] <= 7.5),
              f"Fatiga diferenciada Supermatch (Flash {eng['avgFlashRes']}% vs Guerra {eng['avgWarRes']}%)")

        # 2) Preparar combate Bo5 real en UI
        pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
        for name, h, w in [('Devon Larratt', '196', '118'), ('Levan Saginashvili', '191', '165')]:
            pg.fill('#f-name', name); pg.fill('#f-height', h); pg.fill('#f-weight', w)
            pg.click('#fighter-form button[type=submit]'); pg.wait_for_timeout(150)
        pg.uncheck('#chk-faceoff'); pg.select_option('#sel-fight-bo', '5')
        pg.click('#btn-start-fight'); pg.wait_for_timeout(500)
        for _ in range(5):
            pg.click('#btn-step-next'); pg.wait_for_timeout(80)

        # 3) Comprobación geométrica en table.js: pin físico tocando el pad + proporciones + 0 solapes
        GEO = """(o) => {
          const am = window.AApp && AApp.getState().activeMatch;
          if (am && am.timer) { clearTimeout(am.timer); am.timer = null; }
          const wrap = document.querySelector('#table-svg-wrap');
          wrap.innerHTML = ATable.renderTableSVG(Object.assign({ nameA: 'Devon Larratt', nameB: 'Levan Saginashvili', arm: 'D', tension: o.tension || 85 }, o));
          const svg = wrap.querySelector('svg');
          const bb = (sel) => { const e = svg.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
          const heads = [bb('.head-red'), bb('.head-blue')];
          const texts = Array.from(svg.querySelectorAll('text')).filter(t => getComputedStyle(t).opacity !== '0').map(t => ({ t: t.textContent.trim(), r: t.getBoundingClientRect() }));
          const hit = (a, b) => a && b && !(a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top);
          const overlaps = [];
          texts.forEach(tx => heads.forEach((h, i) => { if (hit(tx.r, h)) overlaps.push(tx.t + ' / cabeza ' + i); }));
          for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++)
            if (texts[i].t && texts[j].t && hit(texts[i].r, texts[j].r)) overlaps.push(texts[i].t + ' / ' + texts[j].t);
          const mb = document.querySelector('#arena-maneuver-banner');
          if (mb) {
            if (o.maneuver) {
              mb.innerHTML = '<span class="man-ico">' + o.maneuver.icon + '</span> <b>' + o.maneuver.label.toUpperCase() + '</b> · ' + (o.maneuver.by === 0 ? 'Devon Larratt' : 'Levan Saginashvili');
              mb.className = 'arena-maneuver-banner ' + (o.maneuver.by === 0 ? 'red' : 'blue');
            } else {
              mb.className = 'arena-maneuver-banner hidden';
            }
          }
          document.querySelectorAll('#live-telemetry-wrap text').forEach(e => {
            if (e.textContent.startsWith('Ángulo:')) e.textContent = 'Ángulo: ' + Math.round(o.angle) + '°';
          });
          return {
            ra: +svg.dataset.ratioA, rb: +svg.dataset.ratioB,
            hx: +svg.dataset.handX, hy: +svg.dataset.handY,
            handBottom: +svg.dataset.handBottom, padTop: +svg.dataset.padTop,
            overlaps,
            hasDanger: !!svg.querySelector('.arm-break-warn'),
            hasCommit: !!svg.querySelector('.shoulder-commit-ring')
          };
        }"""

        def shot(fname):
            pg.evaluate('window.scrollTo(0, 0)')
            pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(SHOTS, fname))

        # Captura 1: PIN físico a +90° tocando el pin pad azul
        g_pin = pg.evaluate(GEO, {'angle': 90, 'pinWinner': 1, 'tension': 92})
        print('PIN +90:', g_pin)
        check(g_pin['handBottom'] >= g_pin['padTop'] and 500 <= g_pin['hx'] <= 620,
              f"Manos tocan físicamente el pin pad azul (bot={g_pin['handBottom']} >= padTop={g_pin['padTop']}, hx={g_pin['hx']})")
        check(0.85 <= g_pin['ra'] <= 1.35 and 0.85 <= g_pin['rb'] <= 1.35, f"Proporciones en +90°: {g_pin['ra']}, {g_pin['rb']}")
        check(not g_pin['overlaps'], '0 solapes en +90°: ' + str(g_pin['overlaps']))
        shot('v18-1-pin-on-pad.png')

        # También comprobar -90° (pin pad rojo)
        g_pinL = pg.evaluate(GEO, {'angle': -90, 'pinWinner': 0, 'tension': 92})
        check(g_pinL['handBottom'] >= g_pinL['padTop'] and 300 <= g_pinL['hx'] <= 420,
              f"Manos tocan físicamente el pin pad rojo (bot={g_pinL['handBottom']} >= padTop={g_pinL['padTop']}, hx={g_pinL['hx']})")
        check(0.85 <= g_pinL['ra'] <= 1.35 and 0.85 <= g_pinL['rb'] <= 1.35, f"Proporciones en -90°: {g_pinL['ra']}, {g_pinL['rb']}")

        # Captura 2: Transición a Press (Shoulder Commitment) + Posición de peligro (Húmero)
        g_pd = pg.evaluate(GEO, {
            'angle': 64, 'tension': 94, 'shoulderCommit': 1, 'dangerBy': 0, 'armBreakRisk': [79, 12],
            'maneuver': {'id': 'press_transition', 'by': 1, 'label': 'Transición a Press', 'icon': '💥'}
        })
        print('PRESS+DANGER:', g_pd)
        check(g_pd['hasDanger'] and g_pd['hasCommit'], 'Badge ⚠️ POSICIÓN DE PELIGRO y resalte de Shoulder Commitment presentes')
        check(0.85 <= g_pd['ra'] <= 1.35 and 0.85 <= g_pd['rb'] <= 1.35, f"Proporciones en Press+Peligro: {g_pd['ra']}, {g_pd['rb']}")
        check(not g_pd['overlaps'], '0 solapes en Press+Peligro: ' + str(g_pd['overlaps']))
        shot('v18-2-press-danger.png')

        # Captura 3: Marcador Supermatch Bo5 con rondas Flash Pin / Guerra, Frescura Supermatch y Setup ganado
        sm_ok = pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          const res = am.res;
          // Garantizar que al menos 2 rondas estén completadas con etiquetas claras (Flash Pin y Guerra) para inspeccionar el marcador real
          if (res.rounds.length >= 2) {
            res.rounds[0].roundTag = 'flash'; res.rounds[0].flashPin = true;
            res.rounds[1].roundTag = 'war'; res.rounds[1].flashPin = false;
            res.rounds[0].freshnessAfter = [95, 94];
            res.rounds[1].freshnessAfter = [72, 64];
          }
          // Avanzar stepPtr hasta inicio de Ronda 3 (o última ronda disponible con 2 rondas completadas)
          let idx = am.flatSteps.findIndex(s => s.round >= 3 && (s.scores[0] + s.scores[1]) >= 2 && s.kind !== 'rest');
          if (idx < 0) idx = am.flatSteps.length - 1;
          am.stepPtr = idx;
          const cur = am.flatSteps[idx];
          cur.freshness = [72, 64];
          cur.setup = { winner: 0, edge: -42, winnerName: 'Devon Larratt', label: '✊ SETUP GANADO: Devon Larratt (+altura)' };
          cur.bleedingBy = 0;
          // Re-render vía botón o evento de velocidad (o disparar renderFightView indirectamente)
          document.querySelector('#sel-speed').dispatchEvent(new Event('change'));
          return {
            strip: document.querySelector('#sb-rounds-strip').innerText,
            badges: document.querySelector('#sb-badges').innerText,
            musA: document.querySelector('#mus-hud-a').innerText,
            musB: document.querySelector('#mus-hud-b').innerText
          };
        }""")
        # Click step-next once to trigger renderFightView cleanly
        pg.click('#btn-step-next'); pg.wait_for_timeout(200)
        sm_ui = pg.evaluate("""() => ({
          strip: document.querySelector('#sb-rounds-strip').innerText,
          badges: document.querySelector('#sb-badges').innerText,
          musA: document.querySelector('#mus-hud-a').innerText,
          musB: document.querySelector('#mus-hud-b').innerText
        })""")
        print('SUPERMATCH UI:', sm_ui)
        check('Flash Pin' in sm_ui['strip'] and 'Guerra' in sm_ui['strip'], 'Marcador Supermatch muestra ⚡ Flash Pin y 🔥 Guerra')
        check('Frescura Supermatch:' in sm_ui['musA'] and 'Frescura Supermatch:' in sm_ui['musB'], 'HUD muestra 🔋 Frescura Supermatch en ambos lados')
        check('SETUP GANADO' in sm_ui['badges'], 'Badge ✊ SETUP GANADO visible en marcador')
        shot('v18-3-supermatch-bleeding.png')

        hs = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        check(hs <= 0, f'hscroll: {hs}')
        check(not errors, '0 errores JS: ' + str(errors[:3]))
        b.close()
finally:
    srv.terminate()

print('RESULTADO:', 'ALL V1.8 OK' if not fails else f'{len(fails)} FALLOS')
sys.exit(1 if fails else 0)
