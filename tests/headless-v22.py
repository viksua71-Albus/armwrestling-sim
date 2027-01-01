#!/usr/bin/env python3
"""Armwrestling Sim v2.2 — Campamento, mano del agarrador, reacción a la salida, descanso diferencial y estrategia de ritmo."""
import os, sys, time, subprocess, json, re
from playwright.sync_api import sync_playwright

ROOT = '/workspace/armwrestling-sim'
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
URL = 'http://127.0.0.1:8826/'
fails = []

def check(cond, msg):
    print(('PASS: ' if cond else 'FAIL: ') + msg)
    if not cond:
        fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8826'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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

        ver = pg.inner_text('.ver').strip()
        check(ver == 'v2.2', f'badge v2.2 visible ({ver})')
        sw_txt = open(os.path.join(ROOT, 'sw.js')).read()
        assets = pg.evaluate("""() => Array.from(document.querySelectorAll('script[src], link[rel=stylesheet], .hero-banner img')).map(e => e.getAttribute('src') || e.getAttribute('href'))""")
        check("'armwrestling-sim-v2.2'" in sw_txt and all(a.endswith('?v=2.2') for a in assets)
              and all(x == '2.2' for x in re.findall(r'\?v=([0-9.]+)', sw_txt)),
              'sw.js caché armwrestling-sim-v2.2 y assets ?v=2.2')
        banner_ok = pg.evaluate("""() => {
            const img = document.querySelector('.hero-banner img');
            return !!img && img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().height >= 240;
        }""")
        check(banner_ok, 'banner intacto y cargado')
        hscroll = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check(hscroll <= 0, f'sin scroll horizontal inicial (diff={hscroll})')

        eng = pg.evaluate("""() => {
            const SIM = window.ASim;
            const CAR = window.ACareer;
            const a = { name: 'Atleta A', sex: 'M', height: 182, weight: 88, age: 31, grip: 7, tendon: 6, exp: 3 };
            const b = { name: 'Atleta B', sex: 'M', height: 180, weight: 86, age: 33, grip: 6, tendon: 6, exp: 3 };
            const N = 3000;
            let fs = 0, peg = 0, frac = 0, elbow = 0, rounds = 0, fsMatches = 0;
            let restSeen = 0, restN = 0;
            for (let i = 0; i < N; i++) {
                const r = SIM.simulateMatch(a, b, { arm: 'D', bestOf: 5, seed: 7000 + i });
                const s = r.summary;
                fs += s.falseStartCount || 0;
                if (s.falseStartCount) fsMatches++;
                peg += s.pegFoulCount || 0;
                rounds += s.totalRounds;
                if (s.humerusFractureBy >= 0) frac++;
                elbow += (s.medical[0].foulTypes.elbow_off || 0) + (s.medical[1].foulTypes.elbow_off || 0);
                if (s.restLog && s.restLog.length) { restSeen++; restN += s.restLog.length; }
            }
            let fs3 = 0;
            for (let i = 0; i < N; i++) fs3 += SIM.simulateMatch(a, b, { arm: 'D', bestOf: 3, seed: 7000 + i }).summary.falseStartCount || 0;

            // reacción: el más rápido gana más salidas y más rondas iniciales
            const eq = { sex: 'M', height: 182, weight: 90, age: 31, grip: 7, tendon: 7, exp: 3 };
            const fast = Object.assign({}, eq, { name: 'Rápido', reactionMsOverride: 175 });
            const slow = Object.assign({}, eq, { name: 'Lento', reactionMsOverride: 285 });
            let fastReact = 0, slowReact = 0, fastR1 = 0, r1 = 0, fastWins = 0;
            for (let i = 0; i < 1200; i++) {
                const swap = i % 2 === 1;
                const r = swap ? SIM.simulateMatch(slow, fast, { arm: 'D', bestOf: 5, seed: 22000 + i }) : SIM.simulateMatch(fast, slow, { arm: 'D', bestOf: 5, seed: 22000 + i });
                const fi = swap ? 1 : 0;
                fastReact += r.summary.reactionWins[fi];
                slowReact += r.summary.reactionWins[1 - fi];
                if (r.summary.winner === fi) fastWins++;
                if (r.rounds[0]) { r1++; if (r.rounds[0].winner === fi) fastR1++; }
            }

            // agarrador: más peg ayuda
            const strongPeg = Object.assign({}, a, { name: 'Peg fuerte', pegGripOverride: 140 });
            const weakPeg = Object.assign({}, a, { name: 'Peg flojo', pegGripOverride: 40 });
            let pegWins = 0;
            for (let i = 0; i < 1200; i++) {
                const swap = i % 2 === 1;
                const r = swap ? SIM.simulateMatch(weakPeg, strongPeg, { arm: 'D', bestOf: 5, seed: 26000 + i }) : SIM.simulateMatch(strongPeg, weakPeg, { arm: 'D', bestOf: 5, seed: 26000 + i });
                if (r.summary.winner === (swap ? 1 : 0)) pegWins++;
            }

            // ritmo
            const base = { sex: 'M', height: 182, weight: 90, age: 31, grip: 7, tendon: 7, exp: 3 };
            const ex = Object.assign({ name: 'Explosivo' }, base, { paceOverride: 'allout' });
            const en = Object.assign({ name: 'Fondo' }, base, { paceOverride: 'pace' });
            let exWins = 0, earlyEx = 0, earlyN = 0, lateEx = 0, lateN = 0, r1Ex = 0, r1N = 0;
            const M = 2000;
            for (let i = 0; i < M; i++) {
                const swap = i % 2 === 1;
                const r = swap ? SIM.simulateMatch(en, ex, { arm: 'D', bestOf: 5, seed: 12000 + i }) : SIM.simulateMatch(ex, en, { arm: 'D', bestOf: 5, seed: 12000 + i });
                const ei = swap ? 1 : 0;
                if (r.summary.winner === ei) exWins++;
                r.rounds.forEach((rd) => {
                    const won = rd.winner === ei;
                    if (rd.round === 1) { r1N++; if (won) r1Ex++; }
                    if (rd.round <= 2) { earlyN++; if (won) earlyEx++; }
                    else { lateN++; if (won) lateEx++; }
                });
            }

            // descanso diferencial: comparar recuperación de pump vs estructural en un combate largo
            let pumpGain = 0, structDrop = 0, samples = 0;
            for (let i = 0; i < 400; i++) {
                const r = SIM.simulateMatch(a, b, { arm: 'D', bestOf: 5, seed: 33000 + i });
                for (let k = 1; k < r.rounds.length; k++) {
                    const prev = r.rounds[k - 1];
                    const rest = (r.summary.restLog || []).find((x) => x.afterRound === prev.round);
                    if (!rest || !prev.musclesAfter) continue;
                    const before = prev.pumpBeforeRest ? prev.pumpBeforeRest[0] : (prev.musclesAfter[0].grip + prev.musclesAfter[0].wrist) / 2;
                    pumpGain += rest.pumpAfter[0] - before;
                    const structBefore = prev.structuralBeforeRest ? prev.structuralBeforeRest[0] : 0;
                    structDrop += structBefore - rest.structuralAfter[0];
                    samples++;
                }
            }

            // campamento
            const now = Date.now();
            const mk = (name, extra) => {
                const p = CAR.createProfile(Object.assign({ name, sex: 'M', height: 180, weight: 86, age: 29, grip: 5, tendon: 6, exp: 3 }, extra || {}));
                return p;
            };
            const trainee = mk('Campista');
            const beforePow = SIM.normalize(trainee).overallPower;
            const closed = { id: 't_closed_1', done: true, edition: 'Edición prueba' };
            const openT = { id: 't_open', done: false };
            const noCamp = CAR.runCampBetweenTournaments([trainee], openT, now);
            const camp1 = CAR.runCampBetweenTournaments([trainee], closed, now);
            const campDup = CAR.runCampBetweenTournaments([trainee], closed, now);
            const afterPow = SIM.normalize(trainee).overallPower;
            const gains = Object.assign({}, trainee.career.camp);
            const focus = camp1.logs[0] ? camp1.logs[0].focus : null;
            const logText = camp1.logs[0] ? camp1.logs[0].text : '';

            // óxido
            const rusty = mk('Oxidado');
            rusty.career.lastFightTs = now - 160 * 86400000;
            const fresh = mk('Fresco');
            fresh.career.lastFightTs = now - 2 * 86400000;
            const rustPow = SIM.normalize(rusty).overallPower;
            const freshPow = SIM.normalize(fresh).overallPower;
            const rustVal = SIM.normalize(rusty).rust;

            // edad
            const powers = {};
            [22, 28, 32, 36, 40, 46, 52].forEach((age) => {
                powers[age] = SIM.normalize({ name: 'Edad' + age, sex: 'M', height: 180, weight: 88, age, grip: 7, tendon: 6, exp: 3 }).overallPower;
            });

            // adaptación tendinosa
            const vet = mk('Veterano');
            vet.career.careerStartTs = now - 8 * 365.25 * 86400000;
            const rookie = mk('Novato');
            rookie.career.careerStartTs = now;
            const vetAdapt = SIM.normalize(vet).tendonAdapt;
            const rookAdapt = SIM.normalize(rookie).tendonAdapt;
            const vetBack = SIM.normalize(vet).backPressure;
            const rookBack = SIM.normalize(rookie).backPressure;

            const alba = CAR.createProfile({ name: 'Alba', sex: 'F', height: 165, weight: 60 });
            const alb = CAR.createProfile({ name: 'ALBUCHIS', sex: 'M', height: 180, weight: 90 });

            return {
                N,
                fsPerBo5: +(fs / N).toFixed(3),
                fsPerBo3: +(fs3 / N).toFixed(3),
                fsMatchPct: +(100 * fsMatches / N).toFixed(1),
                pegPerBo5: +(peg / N).toFixed(3),
                fracPct: +(100 * frac / N).toFixed(2),
                elbowPer: +(elbow / N).toFixed(3),
                restSeen, restN,
                fastReact, slowReact, fastR1Pct: +(100 * fastR1 / Math.max(1, r1)).toFixed(1), fastWinPct: +(100 * fastWins / 1200).toFixed(1),
                pegWinPct: +(100 * pegWins / 1200).toFixed(1),
                exWinPct: +(100 * exWins / M).toFixed(1),
                r1ExPct: +(100 * r1Ex / Math.max(1, r1N)).toFixed(1),
                earlyExPct: +(100 * earlyEx / Math.max(1, earlyN)).toFixed(1),
                lateExPct: +(100 * lateEx / Math.max(1, lateN)).toFixed(1),
                pumpGain: +(pumpGain / Math.max(1, samples)).toFixed(2),
                structDrop: +(structDrop / Math.max(1, samples)).toFixed(2),
                samples,
                campApplied: camp1.changed.length, campDup: campDup.changed.length, noCamp: noCamp.changed.length,
                beforePow, afterPow, focus, logText, gains,
                rustPow, freshPow, rustVal,
                powers, vetAdapt, rookAdapt, vetBack, rookBack,
                albaProt: !!alba.protected, albProt: !!alb.protected
            };
        }""")
        print('ENGINE v2.2:', json.dumps(eng, ensure_ascii=False))

        check(0.18 <= eng['fsPerBo5'] <= 0.36, f"3) Salidas en falso Bo5 similares a la tasa previa (~0,27): {eng['fsPerBo5']} por Bo5, {eng['fsMatchPct']}% de combates")
        check(0 < eng['pegPerBo5'] <= 0.25, f"2) Soltar el agarrador es falta rara: {eng['pegPerBo5']} por Bo5")
        check(0.20 <= eng['fracPct'] <= 0.70, f"Fracturas siguen raras: {eng['fracPct']}% por Bo5")
        check(eng['elbowPer'] < 0.22, f"Faltas de codo fuera siguen contenidas: {eng['elbowPer']} por Bo5")
        check(eng['fastReact'] > eng['slowReact'] * 1.4 and eng['fastR1Pct'] >= 53, f"3) Mejor reacción gana la salida y la primera ronda: reacciones {eng['fastReact']} vs {eng['slowReact']}, R1 {eng['fastR1Pct']}%, combate {eng['fastWinPct']}%")
        check(eng['pegWinPct'] >= 54, f"2) Mejor mano de agarrador aporta empuje: {eng['pegWinPct']}% de victorias")
        check(eng['earlyExPct'] >= 56 and eng['lateExPct'] <= 46 and 40 <= eng['exWinPct'] <= 60,
              f"5) Ritmo: explosivo gana pronto y el de fondo remonta: R1 {eng['r1ExPct']}%, tempranas {eng['earlyExPct']}%, tardías {eng['lateExPct']}%, combate {eng['exWinPct']}%")
        check(eng['restSeen'] > eng['N'] * 0.5 and eng['pumpGain'] > eng['structDrop'],
              f"4) Descanso diferencial: combates con descanso {eng['restSeen']}/{eng['N']}, recuperación pump {eng['pumpGain']} pts vs estructural {eng['structDrop']} pts")
        check(eng['campApplied'] == 1 and eng['campDup'] == 0 and eng['noCamp'] == 0 and eng['afterPow'] > eng['beforePow'] and 'Campamento' in eng['logText'],
              f"1) Campamento persistente al cerrar torneo: aplicado {eng['campApplied']}, duplicado {eng['campDup']}, torneo abierto {eng['noCamp']}, potencia {eng['beforePow']} → {eng['afterPow']}, foco {eng['focus']}")
        check(eng['rustVal'] > 0.02 and eng['rustPow'] < eng['freshPow'], f"1) Óxido tras parón largo: rust {eng['rustVal']}, potencia {eng['rustPow']} < {eng['freshPow']}")
        pw = eng['powers']
        check(pw['32'] >= pw['22'] and pw['36'] >= pw['28'] and abs(pw['40'] - pw['32']) < 0.2 and pw['46'] < pw['40'] and pw['52'] < pw['46'],
              f"1) Curva de edad con meseta 30–40 y declive posterior: {pw}")
        check(eng['vetAdapt'] > eng['rookAdapt'] and eng['vetBack'] > eng['rookBack'],
              f"1) Adaptación tendinosa con años de carrera: {eng['vetAdapt']} vs {eng['rookAdapt']}, back {eng['vetBack']} vs {eng['rookBack']}")
        check(eng['albaProt'] and eng['albProt'], 'Alba y ALBUCHIS siguen protegidos')

        # UI: alta de competidores y combate Bo5
        pg.click('.tab[data-view="setup"]')
        pg.wait_for_timeout(200)
        for name, age, w in [('Alba', '27', '62'), ('Campista Rojo', '31', '88'), ('Campista Azul', '34', '90'), ('Fondo Azul', '36', '92')]:
            pg.fill('#f-name', name)
            pg.fill('#f-age', age)
            pg.fill('#f-height', '180')
            pg.fill('#f-weight', w)
            pg.click('#fighter-form button[type="submit"]')
            pg.wait_for_timeout(250)

        pg.evaluate("""() => {
            const a = document.querySelector('#sel-corner-a');
            const b = document.querySelector('#sel-corner-b');
            const pick = (sel, txt) => { const o = Array.from(sel.options).find(x => x.text.includes(txt)); if (o) sel.value = o.value; };
            pick(a, 'Campista Rojo'); pick(b, 'Campista Azul');
            document.querySelector('#sel-fight-bo').value = '5';
        }""")
        pg.click('#btn-start-fight')
        pg.wait_for_timeout(350)
        if pg.locator('#dlg-faceoff[open]').count() > 0:
            pg.click('#btn-fo-start')
            pg.wait_for_timeout(300)
        for _ in range(6):
            pg.click('#btn-step-next')
            pg.wait_for_timeout(60)
        hud = pg.inner_text('#v22-hud')
        check('Reacción' in hud and 'Agarrador' in hud and 'Ritmo' in hud, 'HUD muestra reacción, agarrador y ritmo')
        pg.evaluate("() => { const e = document.querySelector('#v22-hud'); window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - 220); }")
        pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(SHOTS, 'v22-combate-reaccion-agarrador.png'))

        # avanzar hasta un descanso
        rest_txt = ''
        for _ in range(80):
            if pg.locator('#sm-rest-bar:not(.hidden)').count() > 0:
                rest_txt = pg.inner_text('#sm-rest-bar')
                break
            if pg.locator('#btn-go-summary:not(.hidden)').count() > 0:
                break
            pg.click('#btn-step-next')
            pg.wait_for_timeout(40)
        check('DESCANSO ENTRE RONDAS' in rest_txt and 'Pump' in rest_txt and 'Estructural' in rest_txt, f'Descanso entre rondas visible con recuperación: {rest_txt[:180]}')
        clock1 = pg.inner_text('#rest-clock') if pg.locator('#rest-clock').count() else ''
        pg.wait_for_timeout(900)
        clock2 = pg.inner_text('#rest-clock') if pg.locator('#rest-clock').count() else ''
        check(clock1 != clock2 and clock1.endswith('s'), f'Cronómetro de descanso avanza en tiempo real ({clock1} → {clock2})')
        pg.evaluate("() => { const e = document.querySelector('#sm-rest-bar'); window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - 80); }")
        pg.wait_for_timeout(150)
        pg.screenshot(path=os.path.join(SHOTS, 'v22-descanso-rondas.png'))

        pg.click('#btn-skip-end')
        pg.wait_for_timeout(400)
        pg.click('#btn-go-summary')
        pg.wait_for_timeout(300)
        sum_txt = pg.inner_text('#summary-content')
        check('Reacción' in sum_txt and 'Agarrador' in sum_txt and 'Ritmo' in sum_txt, 'Resumen médico muestra reacción, agarrador y ritmo')

        # campamento al crear el siguiente torneo tras cerrar el anterior
        pg.evaluate("""async () => {
            const profs = await window.ADb.getAll('profiles');
            const pool = profs.filter(p => !p.protected);
            const t = window.ATourney.createTournament(pool, { format: 'single', arm: 'D', edition: 'Edición cerrada v2.2' });
            t.done = true;
            t.champion = pool[0].id;
            await window.ADb.setMeta('tourney', t);
            await window.ADb.setMeta('medSusp', {});
        }""")
        pg.reload(wait_until='networkidle')
        pg.wait_for_timeout(500)
        pg.click('.tab[data-view="tourney"]')
        pg.wait_for_timeout(250)
        pg.click('#btn-create-tourney')
        pg.wait_for_timeout(700)
        persisted = pg.evaluate("""async () => {
            const profs = await window.ADb.getAll('profiles');
            const p = profs.find(x => x.name === 'Campista Rojo');
            const alba = profs.find(x => x.name === 'Alba');
            const camps = p && p.career && p.career.camp ? p.career.camp.camps : 0;
            const log = p && p.career && p.career.campLog ? p.career.campLog.length : 0;
            return { camps, log, alba: !!(alba && alba.protected), names: profs.map(x => x.name) };
        }""")
        check(persisted['camps'] >= 1 and persisted['log'] >= 1 and persisted['alba'], f"Campamento guardado en IndexedDB al crear el torneo siguiente: {persisted}")

        pg.click('.tab[data-view="career"]')
        pg.wait_for_timeout(400)
        camp_log = pg.inner_text('#camp-log')
        check('Campamento' in camp_log and 'Campista' in camp_log, 'Registro de Carrera muestra los campamentos')
        pg.locator('#career-table-wrap button.link-fighter', has_text='Campista Rojo').first.click()
        pg.wait_for_timeout(400)
        prof_txt = pg.inner_text('#dlg-profile')
        check('campamento y evolución de carrera' in prof_txt.lower() and 'adaptación tendinosa' in prof_txt.lower() and 'óxido' in prof_txt.lower(),
              'Ficha muestra campamento, adaptación tendinosa y óxido')
        pg.screenshot(path=os.path.join(SHOTS, 'v22-ficha-campamento.png'))

        json_ok = pg.evaluate("""async () => {
            const dump = await window.ADb.exportAll();
            const parsed = JSON.parse(JSON.stringify(dump));
            await window.ADb.importAll(parsed);
            const profs = await window.ADb.getAll('profiles');
            const p = profs.find(x => x.name === 'Campista Rojo');
            return { camps: p && p.career && p.career.camp ? p.career.camp.camps : 0, log: p && p.career ? (p.career.campLog || []).length : 0 };
        }""")
        check(json_ok['camps'] >= 1 and json_ok['log'] >= 1, f'Export/Import JSON conserva el campamento: {json_ok}')
        check(len(js_errs) == 0, f'0 errores JS (obtenidos: {len(js_errs)}: {js_errs[:4]})')
        b.close()
finally:
    srv.terminate()

print(f'RESULTADO v2.2: {len(fails)} fallos')
sys.exit(1 if fails else 0)
