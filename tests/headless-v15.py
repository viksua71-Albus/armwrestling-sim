import sys, subprocess, time, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
url = sys.argv[1] if len(sys.argv) > 1 else None
srv = None
if not url:
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8815'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    url = 'http://127.0.0.1:8815/'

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
    pg.wait_for_timeout(1400)

    check(any(v in pg.inner_text('.ver').lower() for v in ('v1.', 'v2.')), 'badge v1.5+')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll (Torneo)')

    asym = pg.evaluate("""() => {
      const righty = { name: 'Diestro Pro', sex: 'M', height: 185, weight: 95, age: 30, bodyFat: 15, grip: 8, tendon: 8, exp: 3, domArm: 'D' };
      const lefty  = { name: 'Zurdo Pro',   sex: 'M', height: 185, weight: 95, age: 30, bodyFat: 15, grip: 8, tendon: 8, exp: 3, domArm: 'I' };
      const ambi   = { name: 'Ambi Pro',    sex: 'M', height: 185, weight: 95, age: 30, bodyFat: 15, grip: 8, tendon: 8, exp: 3, domArm: 'A' };
      const oD = window.ASim.winOdds(righty, lefty, 'D');
      const oI = window.ASim.winOdds(righty, lefty, 'I');
      const afAmbiD = window.ASim.armFactor(ambi, 'D');
      const afAmbiI = window.ASim.armFactor(ambi, 'I');
      const html = window.ACompare.renderCompareHTML(righty, lefty, {});
      return { oD, oI, afAmbiD, afAmbiI, hasLabels: html.includes('Diestro') && html.includes('Zurdo') };
    }""")
    check(asym['oD']['probA'] > asym['oI']['probA'] and asym['oD']['probA'] > 50 and asym['oI']['probB'] > 50, f"D vs I odds flip for Diestro vs Zurdo (D={asym['oD']['probA']}% vs I={asym['oI']['probA']}%)")
    check(asym['afAmbiD'] == 1.0 and asym['afAmbiI'] == 1.0 and asym['hasLabels'], 'Ambidiestro 100% both arms & Compare shows Diestro/Zurdo')

    eng = pg.evaluate("""() => {
      const a = { name: 'Devon Larratt', sex: 'M', height: 196, weight: 118, age: 48, bodyFat: 15, grip: 10, tendon: 10, exp: 5, domArm: 'D' };
      const b = { name: 'Levan Saginashvili', sex: 'M', height: 191, weight: 165, age: 36, bodyFat: 20, grip: 10, tendon: 10, exp: 5, domArm: 'I' };
      const rg = window.ASim.simulateMatch(a, b, { arm: 'D', bestOf: 3, seed: 77, forceRefGrip: true, forceMedCheck: true });
      const hasRg = rg.rounds[0].steps.some(s => s.event === 'ref_grip_imposed' && s.refPhase === 'ref_grip');
      const hasMc = Boolean(rg.rounds[0].medCheck && rg.rounds[0].medCheck.checks.length === 3);
      const strapSvg = window.ATable.renderTableSVG({ angle: 42, strapped: true, tension: 85, nameA: a.name, nameB: b.name, arm: 'D', refPhase: 'ref_grip' });
      return {
        hasRg, hasMc, rgCount: rg.summary.refGripCount,
        hasStrapGroup: strapSvg.includes('svg-strap-group') && strapSvg.includes('strap-buckle'),
        hasRefGripBanner: strapSvg.includes("REFEREE'S GRIP")
      };
    }""")
    check(eng['hasRg'] and eng['rgCount'] >= 1 and eng['hasRefGripBanner'], f"Referee's Grip engine + SVG banner ({eng['rgCount']})")
    check(eng['hasStrapGroup'], 'Strap Match SVG with dual bands + metallic buckle rendered')
    check(eng['hasMc'], 'Live medical check object with 3 checks generated')

    pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
    fighters = [
      ('Devon Larratt', '196', '118', 'D'),
      ('Levan Saginashvili', '191', '165', 'D'),
      ('Oleg Zhokh', '179', '80', 'I'),
      ('Ermes Gasparini', '187', '130', 'D'),
      ('Vitaly Laletin', '205', '140', 'A'),
      ('John Brzenk', '185', '103', 'D')
    ]
    for name, h, w, dom in fighters:
        pg.fill('#f-name', name)
        pg.fill('#f-height', h)
        pg.fill('#f-weight', w)
        pg.select_option('#f-dom', dom)
        pg.click('#fighter-form button[type=submit]')
        pg.wait_for_timeout(120)

    pg.uncheck('#chk-faceoff')
    pg.select_option('#sel-fight-bo', '5')
    pg.click('#btn-start-fight'); pg.wait_for_timeout(300)

    pg.evaluate("""() => {
      const st = window.AApp.getState();
      const am = st.activeMatch;
      const mc = {
        fighterIdx: 0, fighterName: am.profA.name, verdict: 'tko',
        checks: [
          { label: '1) Tendón del bíceps', value: 84, ok: true },
          { label: '2) Estabilidad de codo / pronador', value: 86, ok: true },
          { label: '3) Integridad humeral', value: 96, ok: false }
        ]
      };
      am.flatSteps = [
        { kind: 'med_check', refPhase: null, round: 1, styles: ['toproll','press'], angle: 44, strapped: true, tension: 82, foulBy: -1, pinWinner: -1, maneuver: null, medCheck: mc, medStage: 0, scores: [0,0], roundTrace: [{angle:20,forceKgA:72,forceKgB:75},{angle:44,forceKgA:68,forceKgB:81}], text: '🩺 Médico de mesa evaluando… Revisión médica en curso.' },
        { kind: 'med_check', refPhase: null, round: 1, styles: ['toproll','press'], angle: 44, strapped: true, tension: 82, foulBy: -1, pinWinner: -1, maneuver: null, medCheck: mc, medStage: 1, scores: [0,0], roundTrace: [{angle:20,forceKgA:72,forceKgB:75},{angle:44,forceKgA:68,forceKgB:81}], text: '🩺 Control 1/3 completado. Revisión en curso…' },
        { kind: 'med_check', refPhase: null, round: 1, styles: ['toproll','press'], angle: 44, strapped: true, tension: 82, foulBy: -1, pinWinner: -1, maneuver: null, medCheck: mc, medStage: 2, scores: [0,0], roundTrace: [{angle:20,forceKgA:72,forceKgB:75},{angle:44,forceKgA:68,forceKgB:81}], text: '🩺 Control 2/3 completado. Evaluando húmero…' },
        { kind: 'med_check', refPhase: null, round: 1, styles: ['toproll','press'], angle: 44, strapped: true, tension: 82, foulBy: -1, pinWinner: -1, maneuver: null, medCheck: mc, medStage: 3, scores: [0,1], roundTrace: [{angle:20,forceKgA:72,forceKgB:75},{angle:44,forceKgA:68,forceKgB:81}], text: '⛔ PARADA MÉDICA (TKO).' }
      ];
      am.stepPtr = -1;
    }""")
    pg.click('#btn-step-next'); pg.wait_for_timeout(150)
    pg.click('#btn-step-next'); pg.wait_for_timeout(150)
    pg.click('#btn-step-next'); pg.wait_for_timeout(200)
    mc_txt_mid = pg.inner_text('#med-check-panel').lower()
    log_txt_mid = pg.inner_text('#fight-log').lower()
    check('revisión médica en curso' in mc_txt_mid and 'tko' not in mc_txt_mid and 'tko' not in log_txt_mid, 'NO SPOILERS during live medical check (stage 2/3)')
    check(pg.locator('#svg-strap-group').count() == 1 and pg.locator('.strap-buckle').count() == 1, 'Strap Match SVG + buckle visible on live arena')
    pg.locator('#med-check-panel').scroll_into_view_if_needed(); pg.wait_for_timeout(150); pg.screenshot(path=SHOTS + '/v15-1-strap-medcheck.png')

    pg.click('#btn-step-next'); pg.wait_for_timeout(250)

    # Modo Liga + Playoffs Top 4
    pg.click('[data-view=tourney]'); pg.wait_for_timeout(300)
    pg.evaluate("window.AApp.getState().medSusp = {};")
    pg.select_option('#t-format', 'league')
    pg.fill('#t-edition', 'Liga Mundial WAF #1')
    pg.click('#btn-create-tourney')
    pg.wait_for_timeout(500)

    check(pg.locator('.league-table tbody tr').count() >= 6, 'League standings table rendered with all participants')
    check(pg.locator('.league-table tbody tr.league-top4').count() == 4, 'Top 4 Playoff zone highlighted in green')

    pg.click('#btn-sim-regular')
    pg.wait_for_timeout(700)
    pl_state = pg.evaluate("""() => {
      const t = window.AApp.getState().tourney;
      const st = window.ATourney.computeLeagueStandings(t);
      const hasBonus = st.some(r => r.pts > r.v * 3);
      return { active: t.playoffs && t.playoffs.active, sf0: t.playoffs.sf[0].slots, sf1: t.playoffs.sf[1].slots, top4: st.slice(0,4).map(x=>x.id), hasBonus, pts0: st[0].pts, v0: st[0].v };
    }""")
    check(pl_state['active'] and pl_state['sf0'] == [pl_state['top4'][0], pl_state['top4'][3]] and pl_state['sf1'] == [pl_state['top4'][1], pl_state['top4'][2]], f"Playoffs Top 4 seeded 1v4 & 2v3 (bonus={pl_state['hasBonus']})")

    # Scroll slightly so both Standings Top 4 and Playoffs bracket are framed nicely
    pg.locator('.league-table').scroll_into_view_if_needed()
    pg.wait_for_timeout(200)
    pg.screenshot(path=SHOTS + '/v15-2-league-playoffs.png')

    pg.click('#btn-sim-all')
    pg.wait_for_timeout(600)
    done_info = pg.evaluate("(() => { const t = window.AApp.getState().tourney; return { done: t.done, champ: t.names[t.champion], runner: t.names[t.runnerUp], third: t.names[t.third] }; })()")
    check(done_info['done'] and bool(done_info['champ']) and bool(done_info['third']), f"League Playoffs crowned champion ({done_info})")
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll (Liga)')
    check(not errs, 'no JS errors ' + str(errs))

    b.close()

if srv:
    srv.terminate()
print('ALL V1.5 OK' if ok else 'SOME V1.5 FAILED')
sys.exit(0 if ok else 1)
