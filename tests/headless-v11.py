import os, sys, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

SHOTS_DIR = "/workspace/armwrestling-sim-shots"
os.makedirs(SHOTS_DIR, exist_ok=True)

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

def run_v11(target_url, capture_shots=True):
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

        # Verify v1.1 badge
        assert "v1.1" in page.locator(".ver").inner_text(), "Expected v1.1 badge"
        hscroll = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert hscroll <= 0, f"Unexpected hscroll: {hscroll}"

        # Add two fighters (matching the screenshot names for clear visual comparison!)
        page.click('button.tab[data-view="setup"]')
        page.fill("#f-name", "Hugo Domínguez Rubio")
        page.fill("#f-height", "180")
        page.fill("#f-weight", "80")
        page.select_option("#f-skin", "2")
        page.click('#fighter-form button[type="submit"]')
        page.wait_for_timeout(100)

        page.fill("#f-name", "Jon Iglesias Marín")
        page.fill("#f-height", "183")
        page.fill("#f-weight", "84")
        page.select_option("#f-skin", "1")
        page.click('#fighter-form button[type="submit"]')
        page.wait_for_timeout(100)

        # Start individual match without Face-Off modal
        page.uncheck("#chk-faceoff")
        page.click("#btn-start-fight")
        page.wait_for_timeout(200)
        assert page.locator("#view-fight.active").is_visible()

        # Helper to render specific table states via window.ATable.renderTableSVG inside the real match stage
        def render_state(angle, strapped, tension, foul_by, pin_winner, score_a, score_b, call_text):
            page.evaluate("""([angle, strapped, tension, foulBy, pinWinner, sA, sB, callText]) => {
                const fA = { name: 'Hugo Domínguez Rubio', sex: 'M', skin: 2 };
                const fB = { name: 'Jon Iglesias Marín', sex: 'M', skin: 1 };
                document.querySelector('#table-svg-wrap').innerHTML = window.ATable.renderTableSVG({
                    angle, strapped, tension, foulBy, pinWinner,
                    nameA: fA.name, nameB: fB.name, fighterA: fA, fighterB: fB, arm: 'D'
                });
                document.querySelector('#sb-score-a').textContent = String(sA);
                document.querySelector('#sb-score-b').textContent = String(sB);
                document.querySelector('#live-call').textContent = callText;
            }""", [angle, strapped, tension, foul_by, pin_winner, score_a, score_b, call_text])
            page.wait_for_timeout(120)

        # State 1: Neutral center tension with official strap & high tension sparks
        render_state(0, True, 88, -1, -1, 0, 0, "🪢 ¡GUERRA CON CORREA EN EL CENTRO! Máxima tensión en muñecas y pronadores.")
        assert page.locator(".arm-table-svg .body-red").count() == 1
        assert page.locator(".arm-table-svg .body-blue").count() == 1
        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v11-1-center-tension.png"), full_page=False)

        # State 2: Blue wins by PIN (+90°) -> verify Blue forearm is LAST in DOM (on top) & Red is underneath!
        render_state(90, False, 76, -1, 1, 0, 1, "🏆 VICTORIA DE JON IGLESIAS MARÍN (0-1 · Pin limpio)")
        z_blue = page.evaluate("""() => {
            const gs = Array.from(document.querySelectorAll('.arm-table-svg .forearm-group'));
            return gs.map(g => g.getAttribute('class'));
        }""")
        assert len(z_blue) == 2 and "side-red" in z_blue[0] and "side-blue" in z_blue[1] and "dominant-top" in z_blue[1], f"Blue must be on top when angle=+90: {z_blue}"
        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v11-2-blue-wins-pin.png"), full_page=False)

        # State 3: Red wins by PIN (-90°) -> verify Red forearm is LAST in DOM (on top) & Blue is underneath!
        render_state(-90, False, 82, -1, 0, 1, 0, "🏆 VICTORIA DE HUGO DOMÍNGUEZ RUBIO (1-0 · Pin limpio)")
        z_red = page.evaluate("""() => {
            const gs = Array.from(document.querySelectorAll('.arm-table-svg .forearm-group'));
            return gs.map(g => g.getAttribute('class'));
        }""")
        assert len(z_red) == 2 and "side-blue" in z_red[0] and "side-red" in z_red[1] and "dominant-top" in z_red[1], f"Red must be on top when angle=-90: {z_red}"
        if capture_shots:
            page.screenshot(path=os.path.join(SHOTS_DIR, "v11-3-red-wins-pin.png"), full_page=False)

        # Also check hscroll = 0 on fight view
        hs = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert hs <= 0, f"hscroll on fight view: {hs}"

        browser.close()

    if errors:
        print("FAIL JS ERRORS:", errors)
        sys.exit(1)
    print(f"V1.1 TABLE TESTS PASSED on {target_url} (0 JS errors, hscroll=0, dynamic z-order verified)")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1].startswith("http"):
        run_v11(sys.argv[1], capture_shots=False)
    else:
        httpd, url = start_local_server("/workspace/armwrestling-sim")
        try:
            run_v11(url, capture_shots=True)
        finally:
            httpd.shutdown()
