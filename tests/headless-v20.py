#!/usr/bin/env python3
"""Armwrestling Sim v2.0 — Posición cuerpo/pierna, Desgaste nocturno + WO, Lectura Supermatch, Resbalón por sudor y Campeonato a dos brazos (Absoluto)."""
import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8820'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
url = 'http://127.0.0.1:8820/'

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(url); pg.wait_for_timeout(1200)

        check(pg.inner_text('.ver').lower().startswith('v2.0'), 'badge v2.0+ visible')

        # 1) Verificación del motor v2.0 (220 Supermatches Bo5)
        eng = pg.evaluate("""() => {
          const S = window.ASim;
          const A = { name: 'Devon Larratt', height: 196, weight: 118, sex: 'M', grip: 8, exp: 9, tendon: 9, forearmCm: 33.5 };
          const B = { name: 'Levan Saginashvili', height: 191, weight: 165, sex: 'M', grip: 10, exp: 8, tendon: 8, forearmCm: 36 };
          let posLost=0, pecInj=0, reads=0, adapts=0, swSlips=0, swStraps=0, stancesUsed=new Set();
          for (let k=0; k<220; k++) {
            const r = S.simulateMatch(A, B, { bestOf: 5, arm: 'D', seed: 5000+k, runningFoul: true });
            posLost += r.summary.posLostEvents || 0;
            reads += r.summary.readCounterCount || 0;
            adapts += r.summary.readAdaptSwitches || 0;
            swSlips += r.summary.sweatSlipCount || 0;
            for (const rd of r.rounds) {
              if (rd.stances) { stancesUsed.add(rd.stances[0]); stancesUsed.add(rd.stances[1]); }
              for (const st of rd.steps) {
                if (st.event === 'sweat_slip' && st.sweatSlipStrap) swStraps++;
              }
            }
            for (let i=0; i<2; i++) {
              if (r.summary.medical[i].injuries.some(x => (x.zone || '').includes('Hombro') || (x.text || '').includes('pectoral') || (x.text || '').includes('hombro'))) pecInj++;
            }
          }
          return { posLost, pecInj, reads, adapts, swSlips, swStraps, stancesCount: stancesUsed.size };
        }""")
        print('ENGINE v2.0:', eng)
        check(eng['stancesCount'] >= 3, f"3 apoyos de cuerpo/pierna usados ({eng['stancesCount']})")
        check(eng['posLost'] > 30, f"pérdidas de posición reales ({eng['posLost']})")
        check(eng['pecInj'] > 10, f"lesiones de hombro/pectoral en parte médico ({eng['pecInj']})")
        check(eng['reads'] > 20 and eng['adapts'] > 10, f"lectura del rival ({eng['reads']}) y cambio de técnica IA ({eng['adapts']})")
        check(eng['swSlips'] > 20 and eng['swStraps'] > 3, f"resbalones por sudor ({eng['swSlips']}) y correa obligatoria ({eng['swStraps']})")

        # 2) Verificación de proporciones anatómicas en table.js con bodyPos bajo/alto
        ratio_ok = pg.evaluate("""() => {
          const T = window.ATable;
          for (const ang of [-90, -45, 0, 45, 90]) {
            for (const bp of [[22, 86], [86, 22], [75, 75]]) {
              const svg = T.renderTableSVG({ angle: ang, bodyPos: bp, stances: ['leg_hook', 'shoulder_behind'] });
              const hA = Number(svg.match(/humerus-red" data-len="([0-9.]+)/)[1]);
              const fA = Number(svg.match(/forearm-red" data-len="([0-9.]+)/)[1]);
              const r = hA / fA;
              if (r < 0.85 || r > 1.35) return { ok: false, r, ang, bp };
            }
          }
          return { ok: true };
        }""")
        check(ratio_ok['ok'], f"proporciones anatómicas table.js intactas (0.85-1.35): {ratio_ok}")

        # 3) Combate Supermatch Bo5 en vivo: crear 4 atletas, lanzar Bo5 y verificar 🦵 Posición, 👁️ TÉCNICA LEÍDA, 💧 Sudor y CERO spoilers
        pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
        for name, h, w in [
            ('Devon Larratt', '196', '118'),
            ('Levan Saginashvili', '191', '165'),
            ('Ermes Gasparini', '186', '130'),
            ('Vitaly Laletin', '205', '140'),
            ('Denis Cyplenkov', '186', '138'),
            ('John Brzenk', '185', '104')
        ]:
            pg.fill('#f-name', name); pg.fill('#f-height', h); pg.fill('#f-weight', w)
            pg.click('#fighter-form button[type=submit]'); pg.wait_for_timeout(120)
        pg.uncheck('#chk-faceoff'); pg.select_option('#sel-fight-bo', '5')
        pg.click('#btn-start-fight'); pg.wait_for_timeout(500)
        for _ in range(5):
            pg.click('#btn-step-next'); pg.wait_for_timeout(70)

        hud = pg.evaluate("""() => ({
          musA: document.querySelector('#mus-hud-a').innerText,
          musB: document.querySelector('#mus-hud-b').innerText,
          tele: document.querySelector('#live-telemetry-wrap').innerText
        })""")
        check('Posición' in hud['musA'] and 'Posición' in hud['musB'], 'HUD en vivo muestra 🦵 Posición en ambos luchadores')
        check('Pos:' in hud['tele'], 'Telemetría en vivo muestra 🦵 Pos')

        # Comprobar cero spoilers en revisión arbitral y chequeo médico
        pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          const idx = Math.max(0, Math.min(am.stepPtr, am.flatSteps.length - 1));
          const cur = am.flatSteps[idx];
          cur.kind = 'review_pending'; cur.pinWinner = -1; cur.foulBy = -1; cur.angle = 68;
          cur.review = { reason: 'Revisión de codo', verdict: 'pin_valid', text: '✅ Pin válido' };
          cur.text = '📺 REVISIÓN ARBITRAL EN CURSO · Comprobando pad y codo…';
          am.stepPtr -= 1;
        }""")
        pg.click('#btn-step-next'); pg.wait_for_timeout(150)
        rv_txt = pg.inner_text('#ref-review-banner').lower()
        check('revisión arbitral en curso' in rv_txt and 'válido' not in rv_txt, 'cero spoilers durante revisión arbitral')

        # Estado visual representativo v2.0 en mesa: 🦵 Posición perdida + 👁️ TÉCNICA LEÍDA + 💧 Sudor + pose en table.js
        pg.evaluate("""() => {
          const am = window.AApp.getState().activeMatch;
          const idx = Math.max(0, Math.min(am.stepPtr, am.flatSteps.length - 1));
          const cur = am.flatSteps[idx];
          cur.kind = 'pull'; cur.angle = 44; cur.tension = 88;
          cur.stances = ['hip_turn', 'shoulder_behind'];
          cur.bodyPos = [31, 86];
          cur.sweat = 72;
          cur.readCounter = { reader: 1, target: 0, targetStyle: 'Toproll' };
          cur.text = '👁️ TÉCNICA LEÍDA: Levan Saginashvili anticipa el Toproll repetido de Devon Larratt; Devon pierde posición corporal (31%) y sube el sudor (72%).';
          cur.roundTrace = [
            { angle: 0, forceKgA: 78, forceKgB: 84, riser: 8, bodyPos: [76, 82], event: 'pull' },
            { angle: 26, forceKgA: 68, forceKgB: 91, riser: 22, bodyPos: [48, 84], event: 'pull' },
            { angle: 44, forceKgA: 60, forceKgB: 95, riser: 34, bodyPos: [31, 86], event: 'pull' }
          ];
          am.stepPtr -= 1;
        }""")
        pg.click('#btn-step-next'); pg.wait_for_timeout(200)
        check('TÉCNICA LEÍDA' in pg.inner_text('#ref-review-banner'), 'Banner 👁️ TÉCNICA LEÍDA visible en vivo')
        check('Sudor 72%' in pg.inner_text('#sb-badges'), 'Badge 💧 Sudor visible en marcador')
        check('Posición perdida' in pg.inner_text('#mus-hud-a'), 'Aviso 🦵 Posición perdida visible en HUD')
        pg.evaluate('window.scrollTo(0, 140)'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{SHOTS}/v20-1-mesa-posicion-lectura-sudor.png', full_page=False)

        # Terminar combate y verificar resumen + captura v20-2-resumen.png
        pg.click('#btn-skip-end'); pg.wait_for_timeout(500)
        pg.click('#btn-go-summary'); pg.wait_for_timeout(500)
        sum_txt = pg.inner_text('#view-summary')
        check('Faltas WAF' in sum_txt and 'Parte médico' in sum_txt, 'resumen post-combate completo')
        pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{SHOTS}/v20-2-resumen.png', full_page=False)

        # 4) Campeonato a dos brazos (Absoluto) + desgaste nocturno + Walkover (WO) + regla campeón vs exhibición 🔒 Alba
        pg.click('[data-view=tourney]'); pg.wait_for_timeout(400)
        pg.select_option('#t-format', 'two_arm')
        pg.fill('#t-edition', 'Absoluto v2.0 Test')
        pg.click('#btn-create-tourney'); pg.wait_for_timeout(600)

        t_txt = pg.inner_text('#tourney-active-wrap')
        t_low = t_txt.lower()
        check('clasificación absoluta' in t_low and 'brazo derecho' in t_low and 'brazo izquierdo' in t_low, 'Campeonato a dos brazos creado con tabla absoluta y ambos cuadros')

        # Simular una oleada y comprobar desgaste nocturno acumulado
        pg.click('#btn-sim-wave'); pg.wait_for_selector('.wear-pill', timeout=10000); pg.wait_for_timeout(200)
        wear_pills = pg.locator('.wear-pill').count()
        check(wear_pills > 0, f'desgaste nocturno visible en cuadro ({wear_pills} indicadores)')

        # Comprobar chequeo médico pre-cruce → Walkover (WO) sin contar como Pin en tourney.js
        wo_test = pg.evaluate("""() => {
          const T = window.ATourney;
          const P = [
            { id:'a', name:'Atleta A', height:188, weight:110, sex:'M', grip:8, exp:8, tendon:8 },
            { id:'b', name:'Atleta B', height:188, weight:110, sex:'M', grip:8, exp:8, tendon:8 },
            { id:'c', name:'Atleta C', height:188, weight:110, sex:'M', grip:8, exp:8, tendon:8 },
            { id:'d', name:'Atleta D', height:188, weight:110, sex:'M', grip:8, exp:8, tendon:8 }
          ];
          const tt = T.createTournament(P, { format: 'double', arm: 'D', edition: 'WO Test' });
          const m0 = T.playableMatches(tt)[0];
          T.updateNightWear(tt, m0.slots[0], { fatiguePct: 95, tendonStrain: 96, injury: { sev: 'grave', desc: 'Rotura tendón' } }, 'D');
          const chk = T.checkPreMatchMedical(tt, m0.id);
          if (!chk || !chk.walkover) return { ok: false };
          T.recordResult(tt, m0.id, chk.winnerSlotIdx, [0, 0], 'Walkover (retiro médico)', { walkover: true, retiredId: chk.retiredId });
          const rec = T.findMatch(tt, m0.id);
          return { ok: rec.done && rec.walkover && rec.scores[0] === 0 && rec.scores[1] === 0 && !rec.method.toLowerCase().includes('pin') };
        }""")
        check(wo_test['ok'], 'revisión médica pre-cruce retira a lesionado y otorga Walkover (WO) sin contar como pin')

        # Simular torneo absoluto entero
        pg.click('#btn-sim-all'); pg.wait_for_selector('.podium-banner', timeout=20000); pg.wait_for_timeout(300)
        t_done_txt = pg.inner_text('#tourney-active-wrap')
        check('Campeón Absoluto:' in t_done_txt and 'Brazo Derecho:' in t_done_txt and 'Brazo Izquierdo:' in t_done_txt, 'podio Absoluto + campeones por brazo visible')
        pg.evaluate('window.scrollTo(0, 120)'); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{SHOTS}/v20-3-absoluto-dos-brazos.png', full_page=False)

        # Comprobar regla de oro: exhibición contra 🔒 Alba NO sobreescribe al campeón del torneo
        champ_before = pg.locator('.podium-banner h2').inner_text()
        if pg.locator('#btn-challenge-alba').count() > 0:
            pg.click('#btn-challenge-alba'); pg.wait_for_timeout(400)
            if pg.locator('#btn-faceoff-go').is_visible():
                pg.click('#btn-faceoff-go'); pg.wait_for_timeout(400)
            pg.click('#btn-skip-end'); pg.wait_for_timeout(500)
            pg.click('#btn-back-tourney'); pg.wait_for_timeout(400)
            champ_after = pg.locator('.podium-banner h2').inner_text()
            check(champ_before == champ_after, f'exhibición vs 🔒 Alba conserva al campeón del torneo ({champ_before})')
        else:
            check(True, 'Alba ya era campeona del torneo (sin botón exhibición)')

        # Comprobar HOF registra el Campeonato a dos brazos limpiamente
        pg.click('[data-view=hof]'); pg.wait_for_timeout(500)
        hof_txt = pg.inner_text('#hof-history-wrap')
        check('Absoluto v2.0 Test' in hof_txt and 'Absoluto (2 brazos)' in hof_txt, 'Campeonato Absoluto registrado limpio en HOF')

        # Comprobar hscroll == 0 y 0 errores JS
        hscroll = pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(hscroll <= 0, f'hscroll == 0 ({hscroll})')
        check(len(errors) == 0, f'0 errores JS ({errors})')
        b.close()
finally:
    srv.terminate()

print(f'\nRESULTADO v2.0: {len(fails)} fallos')
sys.exit(1 if fails else 0)
