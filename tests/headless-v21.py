#!/usr/bin/env python3
"""Armwrestling Sim v2.1 — Fuerza en 3D, Posición de rotura de brazo, Desplazamiento de codo en el pad, Pesaje/corte de peso y Carga crónica de codo."""
import os, sys, time, subprocess, json, re
from playwright.sync_api import sync_playwright

ROOT = '/workspace/armwrestling-sim'
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
URL = 'http://127.0.0.1:8825/'
fails = []

def check(cond, msg):
    print(('PASS: ' if cond else 'FAIL: ') + msg)
    if not cond:
        fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8825'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        js_errs = []
        pg.on('pageerror', lambda e: js_errs.append(str(e)))
        pg.on('console', lambda m: js_errs.append(m.text) if m.type == 'error' else None)

        pg.goto(URL, wait_until='networkidle')
        pg.wait_for_timeout(500)

        # 0) Versión, caché sw.js, assets ?v=2.1, banner intacto, sin scroll horizontal
        ver = pg.inner_text('.ver').strip()
        check(ver == 'v2.1.2', f'badge v2.1.2 visible ({ver})')
        sw_txt = open(os.path.join(ROOT, 'sw.js')).read()
        assets = pg.evaluate("""() => Array.from(document.querySelectorAll('script[src], link[rel=stylesheet], .hero-banner img')).map(e => e.getAttribute('src') || e.getAttribute('href'))""")
        check("'armwrestling-sim-v2.1.2'" in sw_txt and all(a.endswith('?v=2.1.2') for a in assets)
              and all(x == '2.1.2' for x in re.findall(r'\?v=([0-9.]+)', sw_txt)),
              'sw.js caché armwrestling-sim-v2.1.2 y assets ?v=2.1.2')
        banner_ok = pg.evaluate("""() => {
            const img = document.querySelector('.hero-banner img');
            return !!img && img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().height >= 240;
        }""")
        check(banner_ok, 'banner v2.0.2 intacto y cargado')
        hscroll = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check(hscroll <= 0, f'sin scroll horizontal inicial (diff={hscroll})')

        # 1) Verificación cuantitativa del motor v2.1 en navegador
        eng = pg.evaluate("""() => {
            const SIM = window.ASim;
            const CAR = window.ACareer;

            // 1A) Fuerza en 3D — Caso EXTREMO: perfiles muy desiguales (se conservan atributos distintos y vectores extremos).
            // No representa un enfrentamiento equilibrado; sirve para comprobar que ganar atrás puede compensar perder de lado.
            const sideSpec = { name: 'Lado Puro', sex: 'M', height: 178, weight: 90, age: 30, grip: 6, tendon: 7, exp: 3, sidePressureOverride: 115, backPressureOverride: 55, riseOverride: 55 };
            const backSpec = { name: 'Atrás y Subida', sex: 'M', height: 185, weight: 90, age: 30, grip: 8, tendon: 7, exp: 3, sidePressureOverride: 62, backPressureOverride: 118, riseOverride: 110 };
            let backWins = 0, backDefeatedSideRounds = 0;
            for (let i = 0; i < 120; i++) {
                const r = SIM.simulateMatch(sideSpec, backSpec, { arm: 'D', bestOf: 5, seed: 1000 + i });
                if (r.summary.winner === 1) backWins++;
                backDefeatedSideRounds += r.summary.backDefeatedSideRounds || 0;
            }

            // 1A-equilibrada) Mismos atributos y misma suma de vectores (270); solo cambia el reparto. Se alternan las esquinas.
            const eqBase = { sex: 'M', height: 182, weight: 90, age: 30, grip: 7, tendon: 7, exp: 3 };
            const eqProfile = (name, v) => Object.assign({}, eqBase, { name, sidePressureOverride: v[0], backPressureOverride: v[1], riseOverride: v[2] });
            const eqDuel = (v1, v2, seed0) => {
                const x = eqProfile('Perfil X', v1), y = eqProfile('Perfil Y', v2);
                let xWins = 0;
                for (let i = 0; i < 300; i++) {
                    const o = { arm: 'D', bestOf: 5, seed: seed0 + i };
                    if (i % 2 === 0) { if (SIM.simulateMatch(x, y, o).summary.winner === 0) xWins++; }
                    else { if (SIM.simulateMatch(y, x, o).summary.winner === 1) xWins++; }
                }
                return +(xWins / 3).toFixed(1);
            };
            const eqSideVsBack = eqDuel([120, 75, 75], [75, 97.5, 97.5], 30000);
            const eqSideVsBalanced = eqDuel([120, 75, 75], [90, 90, 90], 31000);
            const eqBalancedVsBack = eqDuel([90, 90, 90], [80, 95, 95], 32000);
            const eqSideVsBackModerate = eqDuel([110, 80, 80], [80, 95, 95], 33000);

            // 1B) Posición de rotura de brazo (3000 Bo5 normales + 3000 fatigados con carga de codo)
            const a = { name: 'Atleta A', sex: 'M', height: 182, weight: 88, age: 31, grip: 7, tendon: 6, exp: 3 };
            const b = { name: 'Atleta B', sex: 'M', height: 180, weight: 86, age: 33, grip: 6, tendon: 6, exp: 3 };
            const N = 3000;
            let warns = 0, warnMatches = 0, concedes = 0, refStops = 0, fracsNorm = 0, maxFracDays = 0, minFracDays = 999;
            let shiftEvents = 0, shiftFouls = 0, elbowOff = 0;
            for (let i = 0; i < N; i++) {
                const r = SIM.simulateMatch(a, b, { arm: 'D', bestOf: 5, seed: 2000 + i });
                warns += r.summary.armBreakWarnings || 0;
                if (r.summary.armBreakWarnings > 0) warnMatches++;
                concedes += r.summary.safetyConcedeCount || 0;
                refStops += r.summary.armBreakRefStops || 0;
                if (r.summary.humerusFractureBy >= 0) {
                    fracsNorm++;
                    const d = r.summary.medical[r.summary.humerusFractureBy].suspensionDays;
                    maxFracDays = Math.max(maxFracDays, d);
                    minFracDays = Math.min(minFracDays, d);
                }
                shiftEvents += r.summary.elbowShiftEvents || 0;
                shiftFouls += r.summary.elbowFoulFromShift || 0;
                elbowOff += (r.summary.medical[0].foulTypes.elbow_off || 0) + (r.summary.medical[1].foulTypes.elbow_off || 0);
            }
            let fracsFat = 0, warnsFat = 0, refStopsFat = 0;
            for (let i = 0; i < N; i++) {
                const r = SIM.simulateMatch(a, b, { arm: 'D', bestOf: 5, stateA: { fatigue: 65, damage: 45, elbowLoad: 75 }, stateB: { fatigue: 65, damage: 45, elbowLoad: 75 }, seed: 90000 + i });
                if (r.summary.humerusFractureBy >= 0) fracsFat++;
                warnsFat += r.summary.armBreakWarnings || 0;
                refStopsFat += r.summary.armBreakRefStops || 0;
            }

            // 1C) Pesaje y corte de peso (150 Bo5: sin corte vs corte grande de 10 kg)
            const noCut = { name: 'Sin Corte', sex: 'M', height: 180, weight: 85, weighInKg: 85, age: 29, grip: 7, tendon: 7, exp: 3 };
            const bigCut = { name: 'Corte Grande', sex: 'M', height: 180, weight: 85, weighInKg: 75, age: 29, grip: 7, tendon: 7, exp: 3 };
            let noCutWins = 0, bigCutCramps = 0, tsNo = 0, tsBig = 0;
            for (let i = 0; i < 150; i++) {
                const r = SIM.simulateMatch(noCut, bigCut, { arm: 'D', bestOf: 5, seed: 8000 + i });
                if (r.summary.winner === 0) noCutWins++;
                bigCutCramps += r.summary.medical[1].cramps || 0;
                tsNo += r.summary.medical[0].tendonStrainEnd || 0;
                tsBig += r.summary.medical[1].tendonStrainEnd || 0;
            }
            const auto84 = SIM.normalize({ name: 'Auto84', weight: 84 });

            // 1D) Carga crónica de codo: acumulación, decaimiento en tiempo real, migración 0 y riesgo de epicondilitis/epitrocleitis
            let epi0 = 0, epi80 = 0;
            for (let i = 0; i < 150; i++) {
                const r = SIM.simulateMatch(a, b, { arm: 'D', bestOf: 5, stateA: { elbowLoad: 0 }, stateB: { elbowLoad: 80 }, seed: 9000 + i });
                if (r.summary.medical[0].injuries.some(x => /epicondilitis|epitrocleitis/i.test(x.text))) epi0++;
                if (r.summary.medical[1].injuries.some(x => /epicondilitis|epitrocleitis/i.test(x.text))) epi80++;
            }
            const legacy = { id: 'leg1', name: 'Veterano Legacy', weight: 88, career: { wins: 5, losses: 2, damage: 10, chronic: 2, lastHealTs: Date.now() } };
            CAR.ensureCareer(legacy);
            const legacyMigratedZero = legacy.career.elbowLoad === 0;
            const now = Date.now();
            const loadNow = CAR.currentElbowLoad({ elbowLoad: 60, lastElbowTs: now }, now);
            const loadAfter15d = CAR.currentElbowLoad({ elbowLoad: 60, lastElbowTs: now - 15 * CAR.DAY_MS }, now);

            // Protección Alba y ALBUCHIS
            const protAlba = CAR.isProtectedName('Alba');
            const protAlbuchis = CAR.isProtectedName('ALBUCHIS');

            return {
                backWins, backDefeatedSideRounds, eqSideVsBack, eqSideVsBalanced, eqBalancedVsBack, eqSideVsBackModerate, N, warnMatches, warnsFat, refStopsFat, elbowOff,
                warns, concedes, refStops, fracsNorm, fracsNormPct: +(fracsNorm / N * 100).toFixed(2),
                fracsFat, fracsFatPct: +(fracsFat / N * 100).toFixed(2), minFracDays, maxFracDays,
                shiftEvents, shiftFouls,
                noCutWins, bigCutCramps, avgTsNo: +(tsNo / 150).toFixed(1), avgTsBig: +(tsBig / 150).toFixed(1),
                auto84WeighIn: auto84.weighInKg, auto84Cut: auto84.weightCutKg,
                epi0, epi80, legacyMigratedZero, loadNow, loadAfter15d,
                protAlba, protAlbuchis
            };
        }""")
        print('ENGINE v2.1:', json.dumps(eng, ensure_ascii=False))

        check(all(40 <= eng[k] <= 60 for k in ('eqSideVsBack', 'eqSideVsBalanced', 'eqBalancedVsBack', 'eqSideVsBackModerate')),
              f"1) Fuerza 3D equilibrada (mismos atributos, suma 270): lateral vs atrás+subida {eng['eqSideVsBack']}%, lateral vs equilibrado {eng['eqSideVsBalanced']}%, equilibrado vs atrás+subida moderado {eng['eqBalancedVsBack']}%, moderado lateral vs atrás+subida {eng['eqSideVsBackModerate']}%")
        check(eng['backWins'] >= 78 and eng['backDefeatedSideRounds'] >= 150,
              f"1x) Caso EXTREMO (no equilibrado): Back+Rise vence a Side puro ({eng['backWins']}/120, rondas={eng['backDefeatedSideRounds']})")
        n = eng['N']
        check(0 < eng['warnMatches'] / n <= 0.25 and 0 < eng['refStops'] / n <= 0.03 and eng['refStopsFat'] / n <= 0.04
              and 0.30 <= eng['fracsNormPct'] <= 0.50 and eng['minFracDays'] >= 120 and eng['maxFracDays'] <= 180,
              f"2) Rotura de brazo: fracturas normales={eng['fracsNorm']}/{n} ({eng['fracsNormPct']}%), avisos={eng['warns']} en {eng['warnMatches']} combates ({100*eng['warnMatches']/n:.1f}%), cesiones={eng['concedes']}, paradas={eng['refStops']} ({100*eng['refStops']/n:.2f}%), baja={eng['minFracDays']}-{eng['maxFracDays']}d")
        check(eng['fracsFatPct'] > eng['fracsNormPct'] and eng['fracsFatPct'] <= 1.5,
              f"2b) Fatiga+carga: fracturas={eng['fracsFat']}/{n} ({eng['fracsFatPct']}%), avisos={eng['warnsFat']}, paradas={eng['refStopsFat']} (normal={eng['fracsNormPct']}%)")
        check(eng['shiftEvents'] >= 200 and 0 < eng['shiftFouls'] / n < 0.20 and 0 < eng['elbowOff'] / n < 0.20,
              f"3) Codo en el pad: eventos={eng['shiftEvents']}, faltas por desplazamiento={eng['shiftFouls']} ({eng['shiftFouls']/n:.3f}/Bo5), total codo fuera={eng['elbowOff']} ({eng['elbowOff']/n:.3f}/Bo5)")
        check(eng['noCutWins'] >= 100 and eng['bigCutCramps'] >= 40 and eng['avgTsBig'] > eng['avgTsNo'] + 8 and eng['auto84WeighIn'] == 80 and eng['auto84Cut'] == 4,
              f"4) Pesaje/corte: sinCorte={eng['noCutWins']}/150, calambres={eng['bigCutCramps']}, tendón {eng['avgTsNo']} vs {eng['avgTsBig']}, auto84->{eng['auto84WeighIn']}kg (-{eng['auto84Cut']}kg)")
        check(eng['epi80'] > eng['epi0'] + 30 and eng['legacyMigratedZero'] and eng['loadAfter15d'] < eng['loadNow'] - 15,
              f"5) Carga crónica codo: epi load0={eng['epi0']} vs load80={eng['epi80']}, migra0={eng['legacyMigratedZero']}, decae 15d {eng['loadNow']}->{eng['loadAfter15d']}%")
        check(eng['protAlba'] and eng['protAlbuchis'], 'Alba y ALBUCHIS protegidos')

        # 2) UI: crear competidor con pesaje editable + persistencia en IndexedDB + JSON export/import
        pg.click('.tab[data-view="setup"]')
        pg.wait_for_timeout(300)
        pg.fill('#f-name', 'ALBUCHIS')
        pg.fill('#f-age', '31')
        pg.fill('#f-height', '184')
        pg.fill('#f-weight', '95')
        pg.fill('#f-weighin', '90')
        pg.fill('#f-grip', '8')
        pg.fill('#f-tendon', '8')
        pg.click('#fighter-form button[type="submit"]')
        pg.wait_for_timeout(400)

        # Comprobar carga masiva tolerante sigue intacta sin columna de pesaje (y protege ALBUCHIS incluso al reemplazar)
        pg.click('#btn-open-bulk')
        pg.wait_for_timeout(250)
        pg.fill('#bulk-text', "1. Iker Lado; M; 30; 178; 86; 15; D; 7; 7; 4\n2. Bruno Toproll, M, 32, 188, 92, 14, D, 8, 7, 4")
        pg.wait_for_timeout(200)
        pg.click('#btn-bulk-import')
        pg.wait_for_timeout(450)
        pg.click('.tab[data-view="setup"]')
        pg.wait_for_timeout(250)

        # Añadir rival con corte de peso agresivo (88 kg -> 80 kg en báscula)
        pg.fill('#f-name', 'Marco Corte')
        pg.fill('#f-age', '28')
        pg.fill('#f-height', '181')
        pg.fill('#f-weight', '88')
        pg.fill('#f-weighin', '80')
        pg.fill('#f-grip', '7')
        pg.fill('#f-tendon', '6')
        pg.click('#fighter-form button[type="submit"]')
        pg.wait_for_timeout(400)

        persisted = pg.evaluate("""async () => {
            const profs = await window.ADb.getAll('profiles');
            const alb = profs.find(p => p.name === 'ALBUCHIS');
            const mc = profs.find(p => p.name === 'Marco Corte');
            const ik = profs.find(p => p.name === 'Iker Lado');
            return {
                albProtected: !!(alb && alb.protected),
                albWeighIn: alb && alb.weighInKg,
                mcWeighIn: mc && mc.weighInKg,
                ikWeighIn: ik && ik.weighInKg
            };
        }""")
        check(persisted['albProtected'] and persisted['albWeighIn'] == 90 and persisted['mcWeighIn'] == 80 and persisted['ikWeighIn'] == 80,
              f"Persistencia IndexedDB + pesaje editable + auto bulk: {persisted}")

        # 3) Captura 1: Combate en directo con vectores 3D y desplazamiento del codo en el pad
        pg.evaluate("""() => {
            const a = document.querySelector('#sel-corner-a');
            const b = document.querySelector('#sel-corner-b');
            const optsA = Array.from(a.options);
            const i1 = optsA.find(o => o.text.includes('ALBUCHIS'));
            const i2 = optsA.find(o => o.text.includes('Marco Corte'));
            if (i1) a.value = i1.value;
            if (i2) b.value = i2.value;
            document.querySelector('#sel-fight-bo').value = '5';
        }""")
        pg.click('#btn-start-fight')
        pg.wait_for_timeout(350)
        # Si hay modal faceoff, pulsar iniciar combate
        if pg.locator('#dlg-faceoff[open]').count() > 0:
            pg.click('#btn-fo-start')
            pg.wait_for_timeout(300)
        # Avanzar a un tick de pulso activo con vectores 3D y desplazamiento de codo visibles
        for _ in range(8):
            pg.click('#btn-step-next')
            pg.wait_for_timeout(80)
        v3_txt = pg.inner_text('#vec3d-hud')
        check('FUERZA EN 3D' in v3_txt and 'Presión lateral' in v3_txt and 'Presión atrás' in v3_txt and 'Subida' in v3_txt and 'Codo A:' in v3_txt,
              'HUD en directo muestra vectores 3D y posición de codo en el pad')
        hscroll_fight = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check(hscroll_fight <= 0, f'sin scroll horizontal en Combate (diff={hscroll_fight})')
        pg.evaluate("() => { const e = document.querySelector('#table-svg-wrap'); window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - 18); }")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(SHOTS, 'v21-combate-3d.png'))

        # Completar combate para acumular carga crónica de codo y daño
        pg.click('#btn-skip-end')
        pg.wait_for_timeout(450)

        # 4) Captura 2: Combate real con fractura espiral de húmero (forzada para verificar UI completa, baja larga en tiempo real y parte médico)
        pg.evaluate("() => window.ADb.setMeta('medSusp', {})")
        pg.reload(wait_until='networkidle')
        pg.wait_for_timeout(400)
        pg.click('.tab[data-view="setup"]')
        pg.wait_for_timeout(300)
        pg.evaluate("""() => {
            const selA = document.querySelector('#sel-corner-a');
            const selB = document.querySelector('#sel-corner-b');
            const opts = Array.from(selA.options);
            const i1 = opts.find(o => o.text.includes('ALBUCHIS'));
            const i2 = opts.find(o => o.text.includes('Marco Corte'));
            if (i1) selA.value = i1.value;
            if (i2) selB.value = i2.value;
            document.querySelector('#sel-fight-bo').value = '5';
            const orig = window.ASim.simulateMatch;
            window.ASim.simulateMatch = (a, b, o) => orig(a, b, Object.assign({}, o, { forceArmBreak: 'fracture', seed: 7777 }));
            window.setTimeout(() => { window.ASim.simulateMatch = orig; }, 1200);
        }""")
        pg.click('#btn-start-fight')
        pg.wait_for_timeout(350)
        if pg.locator('#dlg-faceoff[open]').count() > 0:
            pg.click('#btn-fo-start')
            pg.wait_for_timeout(300)
        # Verificar 0 spoilers durante med_check si hay, luego saltar al final y abrir resumen médico
        pg.click('#btn-skip-end')
        pg.wait_for_timeout(450)
        pg.click('#btn-go-summary')
        pg.wait_for_timeout(400)
        med_ok = pg.evaluate("""async () => {
            const profs = await window.ADb.getAll('profiles');
            const pA = profs.find(p => p.name === 'ALBUCHIS');
            const pB = profs.find(p => p.name === 'Marco Corte');
            const ms = (await window.ADb.getMeta('medSusp')) || {};
            const sB = window.ACareer.getActiveSuspension(ms, 'Marco Corte');
            const sA = window.ACareer.getActiveSuspension(ms, 'ALBUCHIS');
            const days = Math.max(sB ? sB.daysLeft : 0, sA ? sA.daysLeft : 0);
            return { days, elbowA: pA && pA.career.elbowLoad, elbowB: pB && pB.career.elbowLoad };
        }""")
        check(med_ok['days'] >= 120 and (med_ok['elbowA'] or 0) > 0 and (med_ok['elbowB'] or 0) > 0,
              f"Fractura espiral persistida + baja larga ({med_ok['days']}d) + carga codo A={med_ok['elbowA']}% B={med_ok['elbowB']}%")
        sum_txt = pg.inner_text('#summary-content')
        check('Fractura espiral de húmero' in sum_txt and 'Vectores 3D' in sum_txt and 'Pesaje / corte' in sum_txt and 'Carga codo' in sum_txt,
              'Resumen médico muestra fractura de húmero, baja larga, vectores 3D, pesaje y carga de codo')
        check('+0.0%' not in sum_txt, 'Resumen médico sin valores en +0.0% vacíos')
        pg.evaluate("() => document.querySelector('#summary-content').scrollIntoView({ behavior: 'instant', block: 'start' })")
        pg.wait_for_timeout(150)
        pg.screenshot(path=os.path.join(SHOTS, 'v21-rotura-medico.png'))

        # 5) Captura 3: Carrera + Ficha de competidor con pesaje/corte y carga crónica de codo en tiempo real
        pg.click('.tab[data-view="career"]')
        pg.wait_for_timeout(400)
        car_txt = pg.inner_text('#career-table-wrap')
        check('pesaje' in car_txt.lower() and 'carga codo (tiempo real)' in car_txt.lower() and 'Marco Corte' in car_txt,
              'Tabla de Carrera muestra columnas Pesaje y Carga codo en tiempo real')
        hscroll_car = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check(hscroll_car <= 0, f'sin scroll horizontal en Carrera (diff={hscroll_car})')
        # Abrir ficha modal de Marco Corte (tiene corte de peso -8 kg, carga crónica > 0 y baja médica real)
        pg.locator('#career-table-wrap button.link-fighter', has_text='Marco Corte').first.click()
        pg.wait_for_timeout(400)
        prof_txt = pg.inner_text('#dlg-profile')
        check('Pesaje báscula' in prof_txt and 'corte -8 kg' in prof_txt and 'Carga crónica de codo' in prof_txt,
              'Ficha muestra pesaje/corte de peso y carga crónica de codo en tiempo real')
        pg.screenshot(path=os.path.join(SHOTS, 'v21-ficha-pesaje-codo.png'))

        # 6) Export / Import JSON preserva weighInKg y elbowLoad
        json_ok = pg.evaluate("""async () => {
            const dump = await window.ADb.exportAll();
            const raw = JSON.stringify(dump);
            const parsed = JSON.parse(raw);
            await window.ADb.importAll(parsed);
            const profs = await window.ADb.getAll('profiles');
            const mc = profs.find(p => p.name === 'Marco Corte');
            return {
                weighIn: mc && mc.weighInKg,
                elbowLoad: mc && mc.career && mc.career.elbowLoad
            };
        }""")
        check(json_ok['weighIn'] == 80 and (json_ok['elbowLoad'] or 0) > 0, f"6) Export/Import JSON preserva weighInKg y elbowLoad: {json_ok}")
        check(len(js_errs) == 0, f'0 errores JS (obtenidos: {len(js_errs)}: {js_errs[:3]})')
        b.close()
finally:
    srv.terminate()

print(f'RESULTADO v2.1: {len(fails)} fallos')
sys.exit(1 if fails else 0)
