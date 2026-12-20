import sys, subprocess, time, os, base64
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
url = sys.argv[1] if len(sys.argv) > 1 else None
srv = None
if not url:
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8814'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    url = 'http://127.0.0.1:8814/'

errs = []
ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m)
    ok = ok and bool(c)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(url)
    pg.wait_for_timeout(1500)

    # 1. Version badge & layout
    check('v1.4' in pg.inner_text('.ver').lower(), 'badge v1.4')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll (Torneo)')

    # 2. Engine check: False Starts & 3 Mythical Maneuvers
    eng = pg.evaluate("""() => {
      const a = { name: 'Devon Larratt', sex: 'M', height: 196, weight: 118, age: 48, bodyFat: 15, grip: 10, tendon: 10, exp: 5, dom: 'D' };
      const b = { name: 'Levan Saginashvili', sex: 'M', height: 191, weight: 165, age: 36, bodyFat: 20, grip: 10, tendon: 10, exp: 5, dom: 'D' };
      let fs = 0, km = 0, fp = 0, pt = 0;
      for (let i = 0; i < 40; i++) {
        const r = window.ASim.simulateMatch(a, b, { arm: 'D', bestOf: 5, seed: 1000 + i });
        fs += (r.summary.falseStartCount || 0);
        (r.summary.maneuvers || []).forEach(m => {
          if (m.id === 'kings_move') km++;
          if (m.id === 'flop_wrist_press') fp++;
          if (m.id === 'posting_toproll') pt++;
        });
      }
      const forced = window.ASim.simulateMatch(a, b, { arm: 'D', bestOf: 3, seed: 42, forceFalseStart: 0 });
      const hasForcedFs = forced.rounds[0].steps.some(s => s.event === 'false_start' && s.foulBy === 0);
      return { fs, km, fp, pt, hasForcedFs };
    }""")
    check(eng['hasForcedFs'] and eng['fs'] > 0, f"false starts work ({eng['fs']} natural, forced={eng['hasForcedFs']})")
    check(eng['km'] > 0 and eng['fp'] > 0 and eng['pt'] > 0, f"all 3 mythical maneuvers fire (KM={eng['km']}, FP={eng['fp']}, PT={eng['pt']})")

    # 3. Audio Web Audio API check (all new effects, zero errors)
    aud_ok = pg.evaluate("""() => {
      try {
        const A = window.AAudio;
        A.chalkGrip(); A.readyTone(); A.goHit(); A.strapClick(); A.whistle(); A.pinThud(); A.crowdSwell(65);
        return true;
      } catch (e) { return String(e); }
    }""")
    check(aud_ok is True, f"synthesized Web Audio effects work ({aud_ok})")

    # 4. Create 2 fighters & test Radar Comparator
    pg.click('[data-view=setup]')
    pg.wait_for_timeout(400)
    for name, h, w, grip, tendon in [('Devon Larratt', '196', '118', '10', '10'), ('Levan Saginashvili', '191', '165', '10', '10')]:
        pg.fill('#f-name', name)
        pg.fill('#f-height', h)
        pg.fill('#f-weight', w)
        pg.fill('#f-grip', grip)
        pg.fill('#f-tendon', tendon)
        pg.click('#fighter-form button[type=submit]')
        pg.wait_for_timeout(250)

    # Select Devon vs Levan and open Radar Comparator
    pg.evaluate("""() => {
      const sA = document.querySelector('#sel-corner-a'), sB = document.querySelector('#sel-corner-b');
      const opts = Array.from(sA.options);
      const d = opts.find(o => o.text.includes('Devon'));
      const l = opts.find(o => o.text.includes('Levan'));
      if (d) sA.value = d.value;
      if (l) sB.value = l.value;
    }""")
    pg.click('#btn-open-radar')
    pg.wait_for_timeout(500)
    check(pg.is_visible('#dlg-compare'), 'radar compare modal opens')
    check(pg.locator('#dlg-compare .radar-poly-a').count() == 1 and pg.locator('#dlg-compare .radar-poly-b').count() == 1, '6-axis radar SVG polygons rendered')
    cmp_txt = pg.inner_text('#compare-body').lower()
    check('brazo derecho' in cmp_txt and 'brazo izquierdo' in cmp_txt and 'agarre' in cmp_txt and 'explosividad' in cmp_txt, 'radar axes + D/I odds visible')
    pg.screenshot(path=SHOTS + '/v14-1-radar-compare.png')
    pg.click('#btn-cmp-close')
    pg.wait_for_timeout(300)

    # 5. Launch fight, check Grip -> Ready -> Go protocol steps, then finish & test Instant Replay
    pg.uncheck('#chk-faceoff')
    pg.select_option('#sel-fight-bo', '5')
    pg.click('#btn-start-fight')
    pg.wait_for_timeout(400)

    # Step through Grip -> Ready -> Go
    pg.click('#btn-step-next'); pg.wait_for_timeout(200)
    check('grip' in pg.inner_text('#live-call').lower(), 'ref protocol step 1: GRIP')
    pg.click('#btn-step-next'); pg.wait_for_timeout(200)
    check('ready' in pg.inner_text('#live-call').lower(), 'ref protocol step 2: READY')
    pg.click('#btn-step-next'); pg.wait_for_timeout(200)
    check('go' in pg.inner_text('#live-call').lower(), 'ref protocol step 3: GO!')

    # Finish match cleanly
    pg.click('#btn-skip-end')
    pg.wait_for_timeout(500)
    before_scores = pg.evaluate("JSON.stringify(window.AApp.getState().lastResult.res.summary.scores)")
    before_fights = pg.evaluate("window.AApp.getState().fights.length")

    # Test Instant Replay 0.25x & 0.5x
    check(pg.is_visible('#replay-controls'), 'replay controls visible after match')
    pg.click('#btn-replay-025')
    pg.wait_for_timeout(4200)
    check(pg.is_visible('#replay-badge') and 'repetición' in pg.inner_text('#replay-badge').lower() and '0,25' in pg.inner_text('#replay-badge'), 'replay 0.25x badge active')
    pg.screenshot(path=SHOTS + '/v14-2-arena-replay-card.png')
    pg.click('#btn-replay-stop')
    pg.wait_for_timeout(300)
    check(not pg.is_visible('#replay-badge'), 'replay stops cleanly')

    pg.click('#btn-replay-050')
    pg.wait_for_timeout(500)
    check(pg.is_visible('#replay-badge') and '0,5' in pg.inner_text('#replay-badge'), 'replay 0.5x badge active')
    pg.click('#btn-replay-stop')
    pg.wait_for_timeout(200)

    after_scores = pg.evaluate("JSON.stringify(window.AApp.getState().lastResult.res.summary.scores)")
    after_fights = pg.evaluate("window.AApp.getState().fights.length")
    check(before_scores == after_scores and before_fights == after_fights, 'instant replay does not mutate match state')

    # 6. PPV Card PNG (1200x675) generation check
    card_info = pg.evaluate("""async () => {
      const lr = window.AApp.getState().lastResult;
      const url = window.ABroadcast.generateMatchCardDataURL(lr.res, lr.profA, lr.profB, { context: lr.context });
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      return { prefix: url.slice(0, 22), len: url.length, w: img.width, h: img.height };
    }""")
    check(card_info['prefix'] == 'data:image/png;base64,' and card_info['w'] == 1200 and card_info['h'] == 675 and card_info['len'] > 20000, f"PPV PNG card exact 1200x675 ({card_info})")

    # Check summary view has PPV button & no horizontal scroll
    pg.click('#btn-go-summary')
    pg.wait_for_timeout(400)
    check(pg.is_visible('#btn-summary-ppv-card'), 'PPV card download button in summary')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll (Resumen)')
    check(not errs, 'no JS errors ' + str(errs))

    b.close()

if srv:
    srv.terminate()
print('ALL V1.4 OK' if ok else 'SOME V1.4 FAILED')
sys.exit(0 if ok else 1)
