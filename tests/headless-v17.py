#!/usr/bin/env python3
"""Armwrestling Sim v1.7 — rediseño de la mesa: proporciones anatómicas y dominio inequívoco."""
import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8817'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
url = 'http://127.0.0.1:8817/'
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(url); pg.wait_for_timeout(1400)
        check(any(v in pg.inner_text('.ver').lower() for v in ('v1.', 'v2.')), 'badge v1.x')

        pg.click('[data-view=setup]'); pg.wait_for_timeout(300)
        for name, h, w in [('Devon Larratt', '196', '118'), ('Levan Saginashvili', '191', '165')]:
            pg.fill('#f-name', name); pg.fill('#f-height', h); pg.fill('#f-weight', w)
            pg.click('#fighter-form button[type=submit]'); pg.wait_for_timeout(150)
        pg.uncheck('#chk-faceoff'); pg.select_option('#sel-fight-bo', '5')
        pg.click('#btn-start-fight'); pg.wait_for_timeout(500)
        for _ in range(7):
            pg.click('#btn-step-next'); pg.wait_for_timeout(120)
        check(pg.locator('.arm-table-svg').count() >= 1, 'mesa SVG presente')

        GEO = '''(o) => {
          const wrap = document.querySelector('#table-svg-wrap');
          // congelar la reproducción y sincronizar los rótulos exteriores con el estado forzado
          const am = window.AApp && AApp.getState().activeMatch;
          if (am && am.timer) { clearTimeout(am.timer); am.timer = null; }
          const angTxt = (o.angle > 0 ? '+' : '') + Math.round(o.angle) + '°';
          document.querySelectorAll('#live-telemetry-wrap text').forEach(e => { if (e.textContent.startsWith('Ángulo:')) e.textContent = 'Ángulo: ' + Math.round(o.angle) + '°'; });
          wrap.innerHTML = ATable.renderTableSVG(Object.assign({ nameA: o.a, nameB: o.b, arm: 'D', tension: o.t || 70 }, o));
          const svg = wrap.querySelector('svg');
          const bb = (sel) => { const e = svg.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
          const heads = [bb('.head-red'), bb('.head-blue')];
          const texts = Array.from(svg.querySelectorAll('text')).map(t => ({ t: t.textContent.trim(), r: t.getBoundingClientRect() }));
          const hit = (a, b) => a && b && !(a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top);
          const overlaps = [];
          texts.forEach(tx => heads.forEach((h, i) => { if (hit(tx.r, h)) overlaps.push(tx.t + ' / cabeza ' + i); }));
          for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++)
            if (texts[i].t && texts[j].t && hit(texts[i].r, texts[j].r)) overlaps.push(texts[i].t + ' / ' + texts[j].t);
          const dom = svg.querySelector('.dom-indicator text');
          return { ra: +svg.dataset.ratioA, rb: +svg.dataset.ratioB, overlaps, dom: dom ? dom.textContent.trim() : '',
                   domCls: svg.querySelector('.dom-indicator').getAttribute('class'),
                   strap: !!svg.querySelector('#svg-strap-group'),
                   humA: +svg.querySelector('.humerus-red').dataset.len, forA: +svg.querySelector('.forearm-red').dataset.len };
        }'''
        names = pg.evaluate('''() => { const s = document.querySelectorAll('.arm-table-svg text'); return [s[0] ? s[0].textContent.replace('🔴','').trim() : 'Rojo', s[2] ? s[2].textContent.replace('🔵','').trim() : 'Azul']; }''')
        A, B = names

        def shot(name):
            pg.evaluate('window.scrollTo(0, 0)')
            pg.wait_for_timeout(250)
            pg.screenshot(path=os.path.join(SHOTS, name))

        g = pg.evaluate(GEO, {'angle': 0, 'strapped': True, 'a': A, 'b': B, 't': 75})
        print('centro', g)
        check(g['strap'], 'correa Strap Match presente en el centro')
        check('CENTRO' in g['dom'] and 'EQUILIBRADO' in g['dom'], 'indicador CENTRO · PULSO EQUILIBRADO')
        ratios = [g]
        shot('v17-1-center-strap.png')

        g = pg.evaluate(GEO, {'angle': -60, 'a': A, 'b': B, 't': 82})
        print('rojo', g)
        check('DOMINA' in g['dom'] and A.upper()[:16] in g['dom'] and 'dom-red' in g['domCls'], 'indicador rojo de dominio: ' + g['dom'])
        ratios.append(g)
        shot('v17-2-red-dominating.png')

        g = pg.evaluate(GEO, {'angle': 90, 'pinWinner': 1, 'a': A, 'b': B, 't': 90})
        print('pin azul', g)
        check('¡PIN! GANA' in g['dom'] and B.upper()[:16] in g['dom'] and 'pin-blue' in g['domCls'], 'cartel PIN azul: ' + g['dom'])
        ratios.append(g)
        shot('v17-3-blue-pin.png')

        for ang in [-90, -65, -30, 30, 60, 65]:
            ratios.append(pg.evaluate(GEO, {'angle': ang, 'a': A, 'b': B}))
        for g in ratios:
            for k in ['ra', 'rb']:
                check(0.85 <= g[k] <= 1.35, f'proporción húmero/antebrazo {k}={g[k]} en [0.85, 1.35]')
            check(not g['overlaps'], 'sin solapes de texto: ' + str(g['overlaps']))

        hs = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        check(hs <= 0, f'hscroll: {hs}')
        check(not errors, '0 errores JS: ' + str(errors[:3]))
        b.close()
finally:
    srv.terminate()
print('RESULTADO:', 'TODO OK' if not fails else f'{len(fails)} FALLOS')
sys.exit(1 if fails else 0)
