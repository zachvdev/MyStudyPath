# Mind map dialog: Close button, backdrop click and Escape all close it; the page is usable
# afterwards; the canvas fills the dialog both when empty and with concepts. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/m-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)

OPEN = "button:has-text('Mind map'), button:has-text('My mind map')"

async def geometry(pg):
    return await pg.evaluate("""() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { h: Math.round(b.height), top: Math.round(b.top) }; };
      return { dialog: r('.mm-dialog'), body: r('.mm-body'), foot: r('.mm-foot'), canvas: r('.mm-canvas') };
    }""")

async def is_open(pg): return await pg.locator(".mm-overlay").count() > 0

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg = await (await b.new_context(viewport={"width": 1366, "height": 860})).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.emulate_media(color_scheme="dark")
        await pg.goto(HTML); await pg.wait_for_timeout(800)
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "Cell division basics for intro biology please")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)

        # 1. empty map
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(300)
        ok(await is_open(pg), "mind map opens (empty)")
        ok(await pg.evaluate("document.activeElement && document.activeElement.textContent === 'Close'"), "Close button has focus")
        g = await geometry(pg); print("   ", g)
        ok(g["body"]["h"] > g["dialog"]["h"] * 0.6 and g["foot"]["h"] < 80, "canvas fills the dialog, footer stays slim (empty)")
        await pg.screenshot(path=OUT + "empty-dark.png")
        await pg.locator(".mm-head button:has-text('Close')").click(timeout=3000)
        await pg.wait_for_timeout(250)
        ok(not await is_open(pg), "Close button closes it")
        ok(await pg.evaluate("![...document.querySelectorAll('[inert]')].length"), "nothing left inert after closing")
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(300)
        await pg.mouse.click(8, 8); await pg.wait_for_timeout(250)
        ok(not await is_open(pg), "clicking the backdrop closes it")
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(300)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(250)
        ok(not await is_open(pg), "Escape closes it")
        # sidebar is clickable again
        await pg.click(".sn-list .sn-item:has-text('Dashboard')", timeout=3000); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("location.hash") == "#dashboard", "page is usable after closing")
        await pg.evaluate("location.hash='#path-'+window.__msp.app().paths[0].id"); await pg.wait_for_timeout(800)

        # 2. map with concepts
        for i in range(14):
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(300)
        n = await pg.evaluate("window.__msp.app().paths[0].log.length")
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(500)
        has = await pg.locator(".mm-svg").count()
        ok(has > 0, f"map draws after studying (log {n})")
        g = await geometry(pg); print("   ", g)
        ok(g["body"]["h"] > g["dialog"]["h"] * 0.6, "canvas fills the dialog (with concepts)")
        if has:
            await pg.locator(".mm-node").first.click(); await pg.wait_for_timeout(200)
            await pg.locator(".mm-tools button:has-text('Fit')").click(); await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT + "full-dark.png")
        await pg.locator(".mm-head button:has-text('Close')").click(timeout=3000); await pg.wait_for_timeout(250)
        ok(not await is_open(pg), "Close works with a drawn map")

        # 3. light + phone
        await pg.emulate_media(color_scheme="light")
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=OUT + "full-light.png")
        await pg.locator(".mm-head button:has-text('Close')").click(); await pg.wait_for_timeout(250)
        await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(300)
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path=OUT + "phone.png")
        await pg.locator(".mm-head button:has-text('Close')").click(); await pg.wait_for_timeout(250)
        ok(not await is_open(pg), "Close works on a phone")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:8]]
        await b.close()
asyncio.run(main())
