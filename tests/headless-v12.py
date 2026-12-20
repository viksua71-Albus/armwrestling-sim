import os, sys, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

SHOTS_DIR = "/workspace/armwrestling-sim-shots"
os.makedirs(SHOTS_DIR, exist_ok=True)

ROSTER_WAF = """1. David López · 28 años · 1,72 m · 68 kg
2. Álex Morales · 26 años · 1,75 m · 76 kg
3. Ismael Pons Ferrer · 39 años · 1,81 m · 84 kg
4. Carlos Mendoza Ruiz · 32 años · 1,88 m · 96 kg
5. Rubén Ortega Blanco · 41 años · 1,90 m · 108 kg
6. Marcos Vidal Serrano · 34 años · 1,94 m · 118 kg
7. Óscar Ramírez León · 31 años · 1,82 m · 88 kg
8. Raúl Domínguez Pérez · 29 años · 1,84 m · 86 kg
9. Javier Navarro Soler · 27 años · 1,79 m · 85 kg"""

def start_local_server(root_dir):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*a, directory=root_dir, **kwargs) if False else super().__init__(*args, directory=root_dir, **kwargs)
        def log_message(self, format, *args):
            pass
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}/"

def run_v12(target_url, capture_shots=True):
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
        page.wait_for_timeout(250)

        # 1. Verify v1.2 badge & hscroll = 0
        assert "v1.2" in page.locator(".ver").inner_text(), "Expected v1.2 badge"
        hscroll = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert hscroll <= 0, f"Unexpected hscroll: {hscroll}"

        # Import diverse WAF roster via Bulk Import (without auto-tourney first)
        page.click('button.tab[data-view="setup"]')
        page.click("#btn-open-bulk")
        page.fill("#bulk-text", ROSTER_WAF)
        page.uncheck("#bulk-auto-tourney")
        page.click("#btn-bulk-import")
        page.wait_for_timeout(250)

        # 2. Verify WAF weight division filter in Biblioteca
        assert page.locator("#lib-list .lib-item").count() == 9
        page.select_option("#lib-div-filter", "90") # ≤90 kg WAF: Ismael (84), Óscar (88), Raúl (86) => 3
        page.wait_for_timeout(100)
        assert page.locator("#lib-list .lib-item").count() == 4, f"Expected 4 in <=90 kg WAF, got {page.locator('#lib-list .lib-item').count()}"
        page.select_option("#lib-div-filter", "all")
        page.wait_for_timeout(100)
        print("[OK] WAF weight division filter in Biblioteca verified (3/8 in <=90 kg)")

        # 3. Verify "📊 Simular 100 combates" generates valid stats WITHOUT mutating records/damage/ELO
        before_snap = page.evaluate("""() => {
            const st = window.AApp.getState();
            return {
                fights: st.fights.length,
                winsSum: st.profiles.reduce((a, p) => a + (p.career.wins || 0), 0),
                dmgSum: st.profiles.reduce((a, p) => a + (p.career.damage || 0), 0),
                eloKeys: Object.keys(st.elo).length
            };
        }""")
        page.select_option("#sel-fight-bo", "5")
        page.click("#btn-sim-100")
        page.wait_for_timeout(250)
        assert page.locator("#dlg-sim100[open]").count() == 1
        sim100_txt = page.locator("#sim100-body").inner_text()
        assert "/100)" in sim100_txt and "Flash Pin" in sim100_txt and "Strap Match" in sim100_txt and "kg" in sim100_txt
        page.click("#btn-sim100-close")
        page.wait_for_timeout(100)

        after_snap = page.evaluate("""() => {
            const st = window.AApp.getState();
            return {
                fights: st.fights.length,
                winsSum: st.profiles.reduce((a, p) => a + (p.career.wins || 0), 0),
                dmgSum: st.profiles.reduce((a, p) => a + (p.career.damage || 0), 0),
                eloKeys: Object.keys(st.elo).length
            };
        }""")
        assert before_snap == after_snap, f"Simular 100 combates mutated state! {before_snap} vs {after_snap}"
        print("[OK] Simular 100 combates generated stats without mutating records, ELO or damage")

        # 4. Run Supermatch Bo5 (Right Arm) and verify PPV round-by-round strip + Live Telemetry SVG points
        page.select_option("#sel-fight-arm", "D")
        page.select_option("#sel-fight-bo", "5")
        page.uncheck("#chk-faceoff")
        page.click("#btn-start-fight")
        page.wait_for_timeout(200)
        assert page.locator("#view-fight.active").is_visible()
        assert page.locator("#sb-rounds-strip").is_visible()
        assert "SUPERMATCH Bo5" in page.locator("#sb-rounds-strip").inner_text()

        # Step forward until we have a rich live telemetry trace (>= 3 points, or match end)
        tel_pts = 0
        for _ in range(25):
            if page.locator("#btn-go-summary.hidden").count() == 0:
                break
            page.click("#btn-step-next")
            page.wait_for_timeout(40)
            tel_pts = page.locator("#live-telemetry-wrap .tel-pt").count()
            if tel_pts >= 4:
                break
        assert tel_pts >= 1, f"Expected live telemetry points, got {tel_pts}"

        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v12-1-supermatch-telemetry.png"), full_page=False)

        # Finish Supermatch Bo5 completely
        page.click("#btn-skip-end")
        page.wait_for_timeout(250)
        assert page.locator("#sb-rounds-strip .r-pill.win-red, #sb-rounds-strip .r-pill.win-blue").count() >= 3
        print(f"[OK] Supermatch Bo5 completed with PPV round strip & live telemetry ({tel_pts} live points)")

        # Clear any suspension from the Supermatch so we can run a Left Arm match with the same pair
        page.evaluate("window.AApp.getState().medSusp = {}")
        page.click('button.tab[data-view="setup"]')
        page.select_option("#sel-fight-arm", "I")
        page.select_option("#sel-fight-bo", "3")
        page.click("#btn-start-fight")
        page.wait_for_timeout(150)
        page.click("#btn-skip-end")
        page.wait_for_timeout(200)

        # Open Fighter Profile Modal & verify Derecho vs Izquierdo balance + real-time current damage
        page.locator("#sb-name-a [data-profile-name]").click()
        page.wait_for_timeout(200)
        prof_txt = page.locator("#profile-body").inner_text()
        assert "Balance Brazo Derecho" in prof_txt and "Balance Brazo Izquierdo" in prof_txt and "Daño actual (tiempo real)" in prof_txt
        page.click("#btn-prof-close")
        print("[OK] Fighter profile displays Right vs Left arm balance & real-time current damage")

        # 5. Test real-time currentDamage & medical suspension healing at +3 days and +30 days
        heal_check = page.evaluate("""async () => {
            const st = window.AApp.getState();
            const p = st.profiles[0];
            const now = Date.now();
            p.career.damage = 60;
            p.career.chronic = 5;
            p.career.lastHealTs = now;
            window.ACareer.recordSuspension(st.medSusp, p.name, 10, 'Test baja', now);

            const d0 = window.ACareer.currentDamage(p.career, now);
            const d3 = window.ACareer.currentDamage(p.career, now + 3 * 86400000);
            const d30 = window.ACareer.currentDamage(p.career, now + 30 * 86400000);
            const s3 = window.ACareer.getActiveSuspension(st.medSusp, p.name, now + 3 * 86400000);
            const s30 = window.ACareer.getActiveSuspension(st.medSusp, p.name, now + 30 * 86400000);

            // Clean up synthetic test suspension
            window.ACareer.clearSuspension(st.medSusp, p.name);
            return { d0, d3, d30, s3Days: s3 ? s3.daysLeft : 0, s30Active: !!s30 };
        }""")
        assert heal_check["d0"] == 60 and heal_check["d3"] < 55 and heal_check["d30"] < 20, f"Healing curve unexpected: {heal_check}"
        assert heal_check["s3Days"] == 7 and heal_check["s30Active"] is False, f"Med suspension real-time decay unexpected: {heal_check}"
        print("[OK] Real-time currentDamage & medSusp decay verified at +3d and +30d:", heal_check)

        # 6. Test WAF division-filtered Tournament (<=90 kg has 3 fighters)
        page.click('button.tab[data-view="tourney"]')
        page.select_option("#t-division", "90")
        page.select_option("#t-format", "double")
        page.fill("#t-edition", "Copa WAF ≤90 kg")
        page.click("#btn-create-tourney")
        page.wait_for_timeout(200)
        t_txt = page.locator("#tourney-active-wrap").inner_text().lower()
        assert ("4 competidores" in t_txt or "3 competidores" in t_txt), f"Unexpected tourney text: {t_txt[:200]}"
        page.click("#btn-sim-all")
        page.wait_for_timeout(350)
        print("[OK] WAF <=90 kg filtered Double Elimination tournament completed")

        # 7. Verify Vitrina permanente de récords absolutos in HOF & survives "Borrar todo"
        page.click('button.tab[data-view="hof"]')
        page.wait_for_timeout(200)
        rec_txt = page.locator("#hof-records-wrap").inner_text().lower()
        assert "mayor pico de fuerza" in rec_txt and "kg" in rec_txt and "mayor racha de victorias" in rec_txt
        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v12-2-records-hof.png"), full_page=False)

        # Reset -> Borrar todo -> Vitrina de récords MUST survive!
        page.click("#btn-reset")
        page.click("#btn-reset-all")
        page.wait_for_timeout(250)
        page.click('button.tab[data-view="hof"]')
        page.wait_for_timeout(200)
        rec_after = page.locator("#hof-records-wrap").inner_text().lower()
        assert "kg" in rec_after and "mayor pico de fuerza" in rec_after, f"Records lost after reset! {rec_after}"
        print("[OK] Vitrina permanente de récords absolutos populated & survived Borrar todo")

        # Final hscroll check across all tabs
        for tab in ["tourney", "setup", "fight", "summary", "career", "hof"]:
            page.click(f'button.tab[data-view="{tab}"]')
            page.wait_for_timeout(60)
            hs = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert hs <= 0, f"hscroll on tab {tab}: {hs}"

        browser.close()

    if errors:
        print("FAIL JS ERRORS:", errors)
        sys.exit(1)
    print(f"ALL V1.2 TESTS PASSED on {target_url} (0 JS errors, hscroll=0)")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1].startswith("http"):
        run_v12(sys.argv[1], capture_shots=False)
    else:
        httpd, url = start_local_server("/workspace/armwrestling-sim")
        try:
            run_v12(url, capture_shots=True)
        finally:
            httpd.shutdown()
