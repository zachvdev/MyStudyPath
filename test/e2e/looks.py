# Themes and modes: pick each from Preferences / sidebar / palette; check <html> attributes,
# Auto following the device, the cached look surviving a reload; screenshot key pages in all
# four combinations (Elegant/Electric x light/dark) plus a phone. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/L-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)
SEED = """() => { const M = window.__msp, A = M.Activity.days, p = M.app().paths[0]; const d = new Date();
  for (let i = 1; i < 60; i++) { const t = new Date(d); t.setDate(d.getDate() - i); if (i % 4 === 3) continue;
    const k = t.getFullYear() + '-' + String(t.getMonth()+1).padStart(2,'0') + '-' + String(t.getDate()).padStart(2,'0');
    const ms = (15 + (i * 37) % 50) * 60000, hrs = new Array(24).fill(0); hrs[19] = ms * 0.6; hrs[20] = ms * 0.4;
    A[k] = { ms, steps: 3 + i % 4, right: 8 + i % 7, wrong: 2 + i % 3, cards: i % 5 * 4, focus: 25, paths: { [p.id]: ms }, hours: hrs, types: { quiz: { n: 2, scored: 2, score: 1.5, ms: 600000 } } }; }
  M.update(); }"""

async def attrs(pg):
    return await pg.evaluate("[document.documentElement.dataset.theme, document.documentElement.dataset.mode, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), getComputedStyle(document.body).fontFamily.split(',')[0]]")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1366, "height": 900})
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        # an old cache from the first theme release (never picked) must not win over the new default
        await pg.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('msp-look', JSON.stringify({theme:'elegant',mode:'auto'}));sessionStorage.setItem('seeded','1')}")
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.emulate_media(color_scheme="light")
        await pg.goto(HTML)
        first = await pg.evaluate("[document.documentElement.dataset.theme, document.documentElement.dataset.mode]")
        ok(first == ["electric", "dark"], f"first paint is the default, Electric dark {first}")
        await pg.wait_for_timeout(800)
        a = await attrs(pg); print("   boot", a)
        ok(a[0] == "electric" and a[1] == "dark" and a[2] == "#34d399", "default after load: Electric, Dark (even with the device in light)")
        ok(await pg.evaluate("window.__msp.Cfg.s.lookSet") is False, "default isn't recorded as a choice")
        # a saved-but-never-picked Elegant/Auto from the first release follows the new default
        await pg.evaluate("(() => { const M = window.__msp; M.Cfg.s = {...M.Cfg.s, theme:'elegant', mode:'auto', lookSet:false}; })()")
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(300)
        await pg.click(".mode-seg button:has-text('Auto')"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("window.__msp.Cfg.s.lookSet") is True, "picking a mode records the choice")
        await pg.emulate_media(color_scheme="dark"); await pg.wait_for_timeout(200)
        a = await attrs(pg); ok(a[1] == "dark", "Auto follows the device to dark")
        await pg.emulate_media(color_scheme="light"); await pg.wait_for_timeout(200)
        a = await attrs(pg); ok(a[1] == "light", "Auto follows the device back to light")
        bg = await pg.evaluate("getComputedStyle(document.body).backgroundImage")
        ok(a[0] == "elegant" and "linear-gradient" in bg, "Elegant draws the grid too")

        # a path with some progress
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "Cell division basics for intro biology please")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
        for i in range(10):
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(260)
        await pg.evaluate(SEED)
        pid = await pg.evaluate("window.__msp.app().paths[0].id")

        # Preferences controls
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(400)
        await pg.click(".look:has-text('Electric')"); await pg.wait_for_timeout(250)
        a = await attrs(pg); print("   electric", a)
        ok(a[0] == "electric" and a[2] == "#10a573", "Electric applies (light accent)")
        ok(await pg.evaluate("window.__msp.Cfg.s.theme") == "electric", "theme saved in settings")
        ok(await pg.evaluate("JSON.parse(localStorage.getItem('msp-look')).theme") == "electric", "look cached for next visit")
        await pg.click(".mode-seg button:has-text('Dark')"); await pg.wait_for_timeout(250)
        a = await attrs(pg); ok(a[1] == "dark" and a[2] == "#34d399", "Dark mode applies (mint)")
        await pg.emulate_media(color_scheme="light"); await pg.wait_for_timeout(150)
        a = await attrs(pg); ok(a[1] == "dark", "manual Dark ignores the device")
        await pg.screenshot(path=OUT + "prefs-electric-dark.png", full_page=False)
        # sidebar switch
        await pg.click(".sn-mode button[aria-label='Light mode']"); await pg.wait_for_timeout(200)
        a = await attrs(pg); ok(a[1] == "light" and await pg.evaluate("window.__msp.Cfg.s.mode") == "light", "sidebar switch sets Light")
        await pg.screenshot(path=OUT + "prefs-electric-light.png", full_page=False)
        # palette
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(200)
        await pg.keyboard.type("elegant"); await pg.wait_for_timeout(150); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(250)
        a = await attrs(pg); ok(a[0] == "elegant", "palette switches theme to Elegant")
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(200)
        await pg.keyboard.type("dark mode"); await pg.wait_for_timeout(150); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(250)
        a = await attrs(pg); ok(a[1] == "dark", "palette switches to Dark mode")
        await pg.screenshot(path=OUT + "prefs-elegant-dark.png", full_page=False)

        # four combinations across key pages
        combos = [("elegant", "light"), ("elegant", "dark"), ("electric", "light"), ("electric", "dark")]
        pages = [("dashboard", "#dashboard"), ("study", f"#path-{pid}"), ("insights", "#insights"), ("planner", "#planner"), ("library", "#library")]
        for th, md in combos:
            await pg.evaluate(f"(() => {{ const M = window.__msp; M.Cfg.s = {{...M.Cfg.s, theme: '{th}', mode: '{md}'}}; }})()")
            await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(200)
            await pg.click(f".mode-seg button:has-text('{md.title()}')"); await pg.wait_for_timeout(150)
            a = await attrs(pg); ok(a[0] == th and a[1] == md, f"combo {th}/{md} applied")
            for name, h in pages:
                await pg.evaluate(f"location.hash='{h}'"); await pg.wait_for_timeout(450)
                await pg.screenshot(path=OUT + f"{th}-{md}-{name}.png")
        # mind map in electric dark
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(400)
        await pg.locator("button:has-text('Mind map'), button:has-text('My mind map')").first.click(); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "electric-dark-mind.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)

        # reload keeps the look before settings load (cached copy)
        await pg.reload(); await pg.wait_for_timeout(50)
        early = await pg.evaluate("[document.documentElement.dataset.theme, document.documentElement.dataset.mode]")
        ok(early == ["electric", "dark"], f"reload paints the cached look immediately {early}")
        await pg.wait_for_timeout(800)
        # a picked look that differs from the default survives a reload
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(300)
        await pg.click(".look:has-text('Elegant')"); await pg.click(".mode-seg button:has-text('Light')"); await pg.wait_for_timeout(200)
        await pg.reload(); await pg.wait_for_timeout(50)
        early = await pg.evaluate("[document.documentElement.dataset.theme, document.documentElement.dataset.mode]")
        ok(early == ["elegant", "light"], f"reload keeps a picked Elegant/Light from first paint {early}")
        await pg.wait_for_timeout(800)
        a = await attrs(pg); ok(a[0] == "elegant" and a[1] == "light", "and after settings load")
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "elegant-light-grid.png")
        await pg.click(".sn-mode button[aria-label='Dark mode']"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "elegant-dark-grid.png")
        await pg.click(".sn-mode button[aria-label='Dark mode']")
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(300)
        await pg.click(".look:has-text('Electric')"); await pg.wait_for_timeout(200)

        # phone
        await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(300)
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "phone-electric-dark.png")
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "phone-prefs.png", full_page=True)
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:8]]
        await b.close()
asyncio.run(main())
