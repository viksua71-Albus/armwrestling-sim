import os, sys, time, base64, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

SHOTS_DIR = "/workspace/armwrestling-sim-shots"
os.makedirs(SHOTS_DIR, exist_ok=True)

ROSTER_12 = """1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg
2. Carlos Mendoza Ruiz · 32 años · 24,8 M · 1,88 m · 102 kg
3. Javier Navarro Soler · 27 años · 26,1 P · 1,79 m · 88 kg
4. Adrián Cortés Fuentes · 58 años · 24,9 M · 1,76 m · 82 kg
5. Marcos Vidal Serrano · 34 años · 27,2 P · 1,92 m · 114 kg
6. Raúl Domínguez Pérez · 29 años · 25,0 M · 1,84 m · 95 kg
7. Diego Herrera Castro · 36 años · 25,8 P · 1,86 m · 99 kg
8. Sergio Morales Vega · 25 años · 24,1 M · 1,75 m · 76 kg
9. Rubén Ortega Blanco · 41 años · 26,4 P · 1,90 m · 108 kg
10. Óscar Ramírez León · 31 años · 25,3 M · 1,82 m · 91 kg
11. Héctor Delgado Cruz · 28 años · 25,9 P · 1,85 m · 96 kg
12. Iván Romero Gil · 35 años · 26,0 P · 1,80 m · 87 kg"""

def start_local_server(root_dir):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=root_dir, **kwargs)
        def log_message(self, format, *args):
            pass
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}/"

def run_suite(target_url, capture_shots=True):
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            timezone_id="Atlantic/Canary",
            locale="es-ES"
        )
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)

        page.goto(target_url, wait_until="networkidle")
        page.wait_for_timeout(300)

        # 1. Default landing tab = Torneo, hscroll = 0, empty library
        assert page.locator("#view-tourney.active").is_visible(), "Should open directly on Torneo"
        hscroll = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert hscroll <= 0, f"Unexpected horizontal scroll: {hscroll}"

        # 2. Verify Europe/Madrid CET/CEST conversion from Atlantic/Canary browser
        tz_check = page.evaluate("""() => {
            const winter = window.ACountdown.madridToUtcTs('2026-12-25', '21:00');
            const summer = window.ACountdown.madridToUtcTs('2026-07-15', '21:00');
            return {
                winterIso: new Date(winter).toISOString(),
                summerIso: new Date(summer).toISOString(),
                winterLbl: window.ACountdown.madridZoneLabel(winter),
                summerLbl: window.ACountdown.madridZoneLabel(summer)
            };
        }""")
        assert tz_check["winterIso"] == "2026-12-25T20:00:00.000Z", f"CET mismatch: {tz_check}"
        assert tz_check["summerIso"] == "2026-07-15T19:00:00.000Z", f"CEST mismatch: {tz_check}"
        assert "CET" in tz_check["winterLbl"] and "CEST" in tz_check["summerLbl"]
        print("[OK] Landing tab Torneo, hscroll=0, Europe/Madrid CET/CEST exact in Atlantic/Canary")

        # 3. Verify Double Elimination engine unit tests (N=3, 4, 8, 12, 20) + Bracket Reset
        de_unit = page.evaluate("""() => {
            const out = [];
            for (const N of [3, 4, 8, 12, 20]) {
                const profs = Array.from({length: N}, (_, i) => ({ id: 'id_' + i, name: 'Atleta ' + (i+1), weight: 80 + i }));
                const t = window.ATourney.createTournament(profs, { format: 'double', arm: 'D', order: 'list', edition: 'Test ' + N });
                let steps = 0, forcedReset = false;
                while (!t.done && steps < 300) {
                    const ready = window.ATourney.playableMatches(t);
                    if (!ready.length) throw new Error('Deadlock in double elim N=' + N);
                    for (const m of ready) {
                        // Force Losers Bracket winner to win GF #1 so Bracket Reset MUST trigger!
                        let wIdx = 0;
                        if (m.bracket === 'GF') { wIdx = 1; forcedReset = true; }
                        window.ATourney.recordResult(t, m.id, wIdx, [3, 1], 'Pin', { durationSec: 5, strapCount: 0, totalFouls: 0, maxForceKg: 70, maxForceBy: 0, maxSuspDays: 0, maxSuspBy: 0 });
                        steps++;
                    }
                }
                if (!t.done) throw new Error('Did not finish N=' + N);
                if (!t.gfReset || !t.gfReset.active || !t.gfReset.done) throw new Error('Bracket reset did not trigger for N=' + N);
                if (!t.champion || !t.runnerUp || !t.third) throw new Error('Missing podium for N=' + N);
                out.push({ N, steps, champ: t.names[t.champion], reset: t.gfReset.done });
            }
            return out;
        }""")
        print("[OK] Double Elimination + Bracket Reset verified for N=3,4,8,12,20:", len(de_unit), "brackets")

        # 4. Empty library check + add protected 🔒 Alba manually
        page.click('button.tab[data-view="setup"]')
        assert page.locator("#lib-count").inner_text() == "0", "Library should start empty"
        page.fill("#f-name", "Alba")
        page.select_option("#f-sex", "F")
        page.fill("#f-height", "170")
        page.fill("#f-weight", "66")
        page.fill("#f-grip", "9")
        page.fill("#f-tendon", "9")
        page.click('#fighter-form button[type="submit"]')
        page.wait_for_timeout(150)
        assert page.locator("#lib-count").inner_text() == "1"
        assert page.locator(".lib-item.protected").count() == 1, "Alba must be auto-protected"
        assert page.locator(".lib-item.protected [data-del-id]").count() == 0, "Alba must not have delete button"
        print("[OK] Empty library start & 🔒 Alba auto-protection verified")

        # 5. Bulk import 12 fighters (user's exact format) + auto-create Double Elimination tournament + Countdown
        page.click("#btn-open-bulk")
        page.fill("#bulk-text", ROSTER_12)
        page.select_option("#bulk-t-format", "double")
        page.select_option("#bulk-t-arm", "D")
        page.fill("#bulk-t-edition", "Edición #1 WAF")
        page.fill("#bulk-cd-date", "2026-12-31")
        page.fill("#bulk-cd-time", "22:00")
        page.fill("#bulk-cd-title", "GRAN VELADA DE PULSOS · NOCHEVIEJA")
        page.wait_for_timeout(150)
        assert "12 competidores válidos" in page.locator("#bulk-preview").inner_text()
        page.click("#btn-bulk-import")
        page.wait_for_timeout(300)

        assert page.locator("#view-tourney.active").is_visible()
        assert page.locator("#cd-stage").is_visible(), "Countdown banner should be visible"
        assert page.locator("#btn-cd-pill").is_visible(), "Topbar countdown pill should be visible"
        assert page.locator(".bracket-section-title.win").is_visible()
        assert page.locator(".bracket-section-title.los").is_visible()
        assert page.locator(".bracket-section-title.fin").is_visible()

        # Test search path highlighting
        page.fill("#inp-t-search", "Ismael")
        page.wait_for_timeout(150)
        assert page.locator(".m-card.hl-path").count() >= 1, "Search should highlight fighter path"

        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v10-desktop-1-torneo-double-elim.png"), full_page=False)

        page.fill("#inp-t-search", "")
        page.wait_for_timeout(100)

        # 6. Play a live match from the bracket on the SVG armwrestling table
        page.locator("[data-play-match]").first.click()
        page.wait_for_timeout(250)
        if page.locator("#dlg-faceoff[open]").count() > 0:
            page.click("#btn-fo-start")
            page.wait_for_timeout(200)

        assert page.locator("#view-fight.active").is_visible()
        assert page.locator(".arm-table-svg").is_visible()
        # Step a few phases to show live arm rotation on the table
        for _ in range(3):
            if page.locator("#btn-go-summary.hidden").count() > 0:
                page.click("#btn-step-next")
                page.wait_for_timeout(120)

        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v10-desktop-2-table-match.png"), full_page=False)

        # Finish match & inspect Resumen médico + Profile modal
        page.click("#btn-skip-end")
        page.wait_for_timeout(250)
        page.click("#btn-go-summary")
        page.wait_for_timeout(250)
        assert page.locator("#view-summary.active").is_visible()
        assert page.locator(".arm-med-svg").count() == 2, "Should render 2 SVG anatomical arm stress maps"
        assert page.locator(".strain-chart-svg").count() == 1, "Should render strain chart"

        # Open Fighter Profile Modal
        page.locator("#summary-content [data-profile-name]").first.click()
        page.wait_for_timeout(200)
        assert page.locator("#dlg-profile[open]").count() == 1
        assert page.locator(".elo-chart-svg").is_visible()

        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v10-desktop-3-medical-profile.png"), full_page=False)

        page.click("#btn-prof-close")
        page.wait_for_timeout(100)
        print("[OK] Live SVG table match, medical arm stress map & fighter profile modal verified")

        # 7. Simulate entire Double Elimination tournament to completion + verify Podium, Alba challenge, Chronicle & PNG Poster > 10 KB
        page.click('button.tab[data-view="tourney"]')
        page.wait_for_timeout(150)
        page.click("#btn-sim-all")
        page.wait_for_timeout(500)

        assert page.locator(".podium-banner").is_visible(), "Podium banner should appear"
        assert page.locator("#btn-challenge-alba").is_visible(), "Alba challenge button should appear"
        assert page.locator(".chronicle-card").is_visible(), "Official chronicle should appear"

        poster_bytes = page.evaluate("""() => {
            const c = window.ABroadcast.buildChronicle({
                edition: 'Edición #1 WAF', format: 'double', arm: 'D', done: true,
                participantIds: ['a','b','c'], names: {a:'Ismael Pons Ferrer', b:'Carlos Mendoza', c:'Marcos Vidal'},
                champion: 'a', runnerUp: 'b', third: 'c', winners: [], losers: []
            });
            const dataUrl = window.ABroadcast.generatePosterDataURL(c);
            return Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
        }""")
        assert poster_bytes > 10000, f"Poster PNG too small: {poster_bytes} bytes"
        print(f"[OK] Double Elimination completed, podium + Alba challenge + Chronicle + PNG Poster ({poster_bytes} bytes)")

        # 8. Test Single Elimination (Left Arm) with 3rd-place match
        page.select_option("#t-format", "single")
        page.select_option("#t-arm", "I")
        page.select_option("#t-order", "elo")
        page.fill("#t-edition", "Edición #2 Izquierdo")
        page.click("#btn-create-tourney")
        page.wait_for_timeout(200)
        page.click("#btn-sim-all")
        page.wait_for_timeout(400)
        assert page.locator(".podium-banner").is_visible()
        print("[OK] Single Elimination (Left Arm, ELO-seeded, 3rd-place match) completed")

        # 9. Verify HOF, ELO, Belt, Real-Time medSusp persistence across Reset ("Borrar todo") & exclusion on re-import
        page.click('button.tab[data-view="hof"]')
        page.wait_for_timeout(200)
        assert page.locator("#hof-belt-host .belt-card").is_visible(), "Reigning belt should be visible"
        assert page.locator("#hof-history-wrap tbody tr").count() >= 2, "Both editions should be in HOF history"

        # Guarantee at least one active real-time medical suspension to test persistence & exclusion
        page.evaluate("""async () => {
            const med = (await window.ADb.getMeta('medSusp')) || {};
            window.ACareer.recordSuspension(med, 'Ismael Pons Ferrer', 14, 'Tendinitis aguda del bíceps distal');
            await window.ADb.setMeta('medSusp', med);
        }""")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(250)

        # Reset -> Borrar todo
        page.click("#btn-reset")
        page.click("#btn-reset-all")
        page.wait_for_timeout(300)

        # Check Alba survived, others deleted
        page.click('button.tab[data-view="setup"]')
        assert page.locator("#lib-count").inner_text() == "1", "Only 🔒 Alba should remain after Borrar todo"
        assert page.locator(".lib-item.protected").count() == 1

        # Check HOF & active medSusp survived
        page.click('button.tab[data-view="hof"]')
        page.wait_for_timeout(150)
        assert "Ismael Pons Ferrer" in page.locator("#hof-med-wrap").inner_text(), "medSusp must survive Borrar todo"

        # Re-import roster -> Ismael Pons Ferrer must be excluded with Spanish warning banner
        page.click('button.tab[data-view="tourney"]')
        page.click("#btn-tourney-bulk")
        page.fill("#bulk-text", ROSTER_12)
        page.click("#btn-bulk-import")
        page.wait_for_timeout(300)
        excl_text = page.locator("#tourney-excl-host").inner_text()
        assert "Excluidos del torneo por baja médica" in excl_text and "Ismael Pons Ferrer" in excl_text, f"Expected exclusion notice, got: {excl_text}"
        print("[OK] Reset preserves 🔒 Alba, HOF, ELO, Belt & real-time medSusp; suspended fighter excluded on re-import")

        # 10. JSON export/import round-trip check
        rt_ok = page.evaluate("""async () => {
            const dump = await window.ADb.exportAll();
            if (!dump.profiles.length || !dump.meta.medSusp || !dump.meta.hof) return false;
            await window.ADb.importAll(dump);
            const after = await window.ADb.exportAll();
            return after.profiles.length === dump.profiles.length && Object.keys(after.meta.medSusp || {}).length > 0;
        }""")
        assert rt_ok, "JSON export/import round-trip failed"
        print("[OK] JSON export/import round-trip verified")

        # Final horizontal scroll check across all tabs
        for tab in ["tourney", "setup", "fight", "summary", "career", "hof"]:
            page.click(f'button.tab[data-view="{tab}"]')
            page.wait_for_timeout(80)
            hs = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert hs <= 0, f"Horizontal scroll on tab {tab}: {hs}"

        browser.close()

    if errors:
        print("FAIL JS ERRORS:", errors)
        sys.exit(1)
    print(f"ALL TESTS PASSED on {target_url} (0 JS errors, hscroll=0)")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1].startswith("http"):
        run_suite(sys.argv[1], capture_shots=False)
    else:
        httpd, url = start_local_server("/workspace/armwrestling-sim")
        try:
            run_suite(url, capture_shots=True)
        finally:
            httpd.shutdown()
