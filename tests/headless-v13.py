import sys, subprocess, time, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
url = sys.argv[1] if len(sys.argv) > 1 else None
srv = None
if not url:
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8813'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1); url = 'http://127.0.0.1:8813/'
errs = []
ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m); ok = ok and c
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(1500)
    check('v1.3' in pg.inner_text('.ver').lower(), 'badge v1.3')
    check(pg.locator('.cdx-empty').count() == 1, 'empty state')
    check('programar cuenta atrás ppv' in pg.inner_text('#countdown-host').lower(), 'empty CTA')
    # programar dentro de 3 días
    pg.evaluate("""() => { const n = Date.now() + 3*86400000 + 5*3600000; const d = new Date(n);
      const f = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(d).split(' ');
      window.__cd = f; }""")
    f = pg.evaluate('window.__cd')
    pg.click('[data-cd-action=edit]'); pg.wait_for_timeout(300)
    pg.fill('#cd-in-title', 'King of the Table · Este vs Oeste')
    pg.fill('#cd-in-date', f[0]); pg.fill('#cd-in-time', f[1])
    pg.click('#btn-cd-save'); pg.wait_for_timeout(800)
    check(pg.locator('#cd-stage.cdx-normal').count() == 1, 'scheduled banner')
    check('próximo evento ppv' in pg.inner_text('[data-cd-tag]').lower(), 'PPV tag')
    pg.evaluate("window.__mark = document.querySelector('#cd-stage'); window.__s = document.querySelector('[data-cd-n=s]').textContent")
    pg.wait_for_timeout(2200)
    same = pg.evaluate("window.__mark === document.querySelector('#cd-stage') && window.__mark.isConnected")
    changed = pg.evaluate("window.__s !== document.querySelector('[data-cd-n=s]').textContent")
    check(same, 'no DOM rebuild (no flicker)'); check(changed, 'seconds tick')
    check(pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal scroll')
    pg.screenshot(path=SHOTS + '/v13-1-countdown-banner.png')
    pg.click('[data-cd-action=fullscreen]'); pg.wait_for_timeout(1200)
    check(pg.is_visible('#cd-fs-overlay') and pg.locator('#cd-fs-body .cdx-num').count() == 4, 'overlay open')
    pg.screenshot(path=SHOTS + '/v13-2-countdown-fullscreen.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check(not pg.is_visible('#cd-fs-overlay'), 'overlay closes with Esc')
    pg.click('[data-cd-action=fullscreen]'); pg.wait_for_timeout(300); pg.click('#btn-cd-fs-close'); pg.wait_for_timeout(300)
    check(not pg.is_visible('#cd-fs-overlay'), 'overlay closes with button')
    CD = 'window.ACountdown'
    st = pg.evaluate(CD + ".phaseOf({targetTs: Date.now()+30*60000}, Date.now()) + '|' + " + CD + ".phaseOf({targetTs: Date.now()-1000}, Date.now()) + '|' + " + CD + ".computeRemaining(Date.now()+30*60000, Date.now()).urgent")
    check(st == 'urgent|live|true', 'urgent <1h and live phases: ' + st)
    html = pg.evaluate(CD + ".renderBanner({targetTs: Date.now()+30*60000, title:'X'}, Date.now()) + " + CD + ".renderBanner({targetTs: Date.now()-1000, title:'X'}, Date.now())")
    check('RECTA FINAL' in html and 'EN DIRECTO' in html and 'cdx-urgent' in html and 'cdx-live' in html, 'urgent/live markup')
    check(not errs, 'no JS errors ' + str(errs))
    b.close()
if srv: srv.terminate()
print('ALL OK' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
