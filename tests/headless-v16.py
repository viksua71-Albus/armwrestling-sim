import sys, subprocess, time, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
url = sys.argv[1] if len(sys.argv) > 1 else None
srv = None
if not url:
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8816'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1); url = 'http://127.0.0.1:8816/'
errs = []; ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m); ok = ok and bool(c)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(1400)
    check('v1.6' in pg.inner_text('.ver').lower(), 'badge v1.6')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll')
    eng = pg.evaluate("""() => {
      const S = window.ASim;
      const A = { name: 'Devon Larratt', height: 196, weight: 118, age: 48, grip: 9, tendon: 9, exp: 5 };
      const B = { name: 'Levan Saginashvili', height: 191, weight: 165, age: 36, grip: 10, tendon: 9, exp: 5 };
      const C = { name: 'Novato', height: 175, weight: 80, age: 22, grip: 4, tendon: 4, exp: 0 };
      const out = { cracked: 0, hcMoved: 0, fouls: {}, reviews: {}, running: 0, runningStops: 0, muscles: 0, pump: 0, switches: 0 };
      for (let seed = 1; seed <= 500; seed++) {
        for (const rf of [false, true]) {
          const r = S.simulateMatch(seed % 2 ? A : C, B, { bestOf: 5, seed, runningFoul: rf });
          const s = r.summary;
          out.cracked += s.crackedCount; out.running += s.runningFoulCount; out.switches += s.styleSwitches.length;
          s.medical.forEach(m => { for (const k in (m.foulTypes||{})) out.fouls[k] = (out.fouls[k]||0) + m.foulTypes[k]; if (m.musclesEnd) out.muscles++; if (m.forearmPump) out.pump++; });
          r.rounds.forEach(rd => {
            (rd.attempts||[]).forEach(a => { if (a.review) out.reviews[a.review.verdict] = (out.reviews[a.review.verdict]||0)+1; });
            const h = rd.steps.map(x => x.handCtrl).filter(x => x != null); if (new Set(h).size > 2) out.hcMoved++;
            if (rf) rd.steps.forEach((st, i) => { if (st.event === 'running_foul' && rd.steps[i+1] && rd.steps[i+1].event !== 'review_restart' && Math.abs(rd.steps[i+1].angle) === 0 && rd.steps[i+1].refPhase) out.runningStops++; });
          });
        }
      }
      return out;
    }""")
    print(eng)
    check(eng['hcMoved'] > 100 and eng['cracked'] > 0, 'handCtrl evolves and cracked wrist occurs')
    f = eng['fouls']
    check(all(f.get(k, 0) > 0 for k in ['elbow_off', 'losing_foul', 'shoulder_below', 'intentional_slip']), 'all 4 WAF foul types occur')
    check(eng['muscles'] > 0 and eng['pump'] > 0 and eng['switches'] > 0, 'muscle reserves + Forearm Pump + style adaptation')
    check(len(eng['reviews']) >= 2 and sum(eng['reviews'].values()) > 0, 'referee reviews occur')
    check(eng['running'] > 0, 'runningFoul keeps round going on mild attacking elbow fouls')

    pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
    for name, h, w in [('Devon Larratt', '196', '118'), ('Levan Saginashvili', '191', '165')]:
        pg.fill('#f-name', name); pg.fill('#f-height', h); pg.fill('#f-weight', w)
        pg.click('#fighter-form button[type=submit]'); pg.wait_for_timeout(150)
    check(pg.is_checked('#chk-running-foul'), 'Running Foul toggle present in Combate setup')
    pg.click('[data-view=tourney]'); pg.wait_for_timeout(200)
    check(pg.locator('#t-running-foul').count() == 1, 'Running Foul toggle present in Torneo')
    pg.click('[data-view=setup]'); pg.wait_for_timeout(200)
    pg.uncheck('#chk-faceoff'); pg.select_option('#sel-fight-bo', '5')
    pg.click('#btn-start-fight'); pg.wait_for_timeout(400)
    for _ in range(7):
        pg.click('#btn-step-next'); pg.wait_for_timeout(120)
    check(pg.locator('#hand-ctrl-bar .hc-track').count() == 1, 'Hand Control bar rendered')
    check(pg.locator('#mus-hud-a .mus-row').count() == 3 and pg.locator('#mus-hud-b .mus-row').count() == 3, 'muscle mini-bars Agarre/Muñeca/Bíceps')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll (arena)')
    pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(200)
    pg.screenshot(path=SHOTS + '/v16-1-handcontrol-stamina.png', full_page=True)

    # find a review in playback
    found = False
    for _ in range(400):
        st = pg.evaluate("(() => { const am = window.AApp.getState().activeMatch; const c = am.flatSteps[am.stepPtr]; return { k: c && c.kind, committed: am.committed, scores: c && c.scores }; })()")
        if st['committed']: break
        if st['k'] == 'review_pending':
            found = True
            banner = pg.inner_text('#ref-review-banner').lower()
            log = pg.inner_text('#fight-log').lower()
            call = pg.inner_text('#live-call').lower()
            spoil = any(x in (log + call) for x in ['pin válido', 'codo levantado en el pin', 'acción dudosa', 'ronda para'])
            check('revisión arbitral en curso' in banner and not spoil, 'review pending without spoilers')
            sb = pg.inner_text('#sb-score-a') + '-' + pg.inner_text('#sb-score-b')
            check(sb == f"{st['scores'][0]}-{st['scores'][1]}", 'scoreboard matches hidden-score state during review')
            pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(150)
            pg.screenshot(path=SHOTS + '/v16-2-waf-review.png')
            pg.click('#btn-step-next'); pg.wait_for_timeout(150)
            check(pg.evaluate("window.AApp.getState().activeMatch.flatSteps[window.AApp.getState().activeMatch.stepPtr].kind") == 'review_verdict', 'verdict revealed after review')
            break
        pg.click('#btn-step-next'); pg.wait_for_timeout(40)
    if not found:
        # relaunch matches until a review appears
        for trial in range(12):
            pg.click('[data-view=setup]'); pg.wait_for_timeout(150)
            pg.click('#btn-start-fight'); pg.wait_for_timeout(250)
            hit = False
            for _ in range(400):
                st = pg.evaluate("(() => { const am = window.AApp.getState().activeMatch; const c = am.flatSteps[am.stepPtr]; return { k: c && c.kind, committed: am.committed }; })()")
                if st['committed']: break
                if st['k'] == 'review_pending':
                    hit = True; break
                pg.click('#btn-step-next'); pg.wait_for_timeout(30)
            if hit:
                found = True
                log = (pg.inner_text('#fight-log') + pg.inner_text('#live-call')).lower()
                check('revisión arbitral en curso' in pg.inner_text('#ref-review-banner').lower() and not any(x in log for x in ['pin válido', 'codo levantado en el pin', 'acción dudosa']), 'review pending without spoilers')
                pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(150)
                pg.screenshot(path=SHOTS + '/v16-2-waf-review.png')
                pg.click('#btn-step-next'); pg.wait_for_timeout(150)
                check(pg.evaluate("window.AApp.getState().activeMatch.flatSteps[window.AApp.getState().activeMatch.stepPtr].kind") == 'review_verdict', 'verdict revealed after review')
                break
    check(found, 'a referee review was shown live')
    pg.click('#btn-skip-end'); pg.wait_for_timeout(400)
    pg.click('#btn-go-summary'); pg.wait_for_timeout(300)
    check(pg.locator('#summary-waf-detail').count() == 1, 'summary shows WAF foul detail')
    check(not errs, 'no JS errors ' + str(errs))
    b.close()
if srv: srv.terminate()
print('ALL V1.6 OK' if ok else 'SOME V1.6 FAILED')
sys.exit(0 if ok else 1)
