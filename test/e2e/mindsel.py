# Mind map: clicking an empty spot clears the selection (a drag doesn't); Escape clears, then
# closes; "When should concepts be added?" shows exactly the right concepts. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
SEED = open(ROOT / "test" / "e2e" / "bigmap.js").read()
OUT = str(SHOTS) + "/W-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)
SEL = "window.__msp.app().ui.mind && window.__msp.app().ui.mind.sel"
OPEN = "document.querySelector('.mm-overlay') !== null"
COUNTS = "(() => { const q = (s) => document.querySelectorAll(s).length; return { all: q('#mm-svg .mm-con'), solid: q('#mm-svg .mm-lv.solid'), learning: q('#mm-svg .mm-lv.learning'), shaky: q('#mm-svg .mm-lv.shaky'), new: q('#mm-svg .mm-lv.new') }; })()"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg = await (await b.new_context(viewport={"width": 1440, "height": 900})).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.goto(HTML); await pg.wait_for_timeout(700)
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "Cell division basics for intro biology please")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
        pid = await pg.evaluate(SEED + "; seedBigMap(true)")
        # one concept taught but never practised: on the map "when introduced", not "when shaky"
        await pg.evaluate("(() => { const M = window.__msp, p = M.app().paths[0]; p.meta['c7'] = { taught: true }; M.update(); })()")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
        await pg.locator("button:has-text('Mind map'), button:has-text('My mind map')").first.click(); await pg.wait_for_timeout(700)

        # select, then click an empty spot
        await pg.locator("[data-k='c:c10'] .mm-hit").click(); await pg.wait_for_timeout(200)
        ok(await pg.evaluate(SEL) == "c:c10", "clicking a concept selects it")
        box = await pg.locator(".mm-canvas").bounding_box()
        empty = await pg.evaluate("""(() => { const c = document.querySelector('.mm-canvas').getBoundingClientRect();
          for (let y = c.top + 20; y < c.bottom - 80; y += 17) for (let x = c.left + 20; x < c.right - 20; x += 17) {
            const el = document.elementFromPoint(x, y); if (el && !el.closest('.mm-node, .mm-tools, .mm-show')) return [x, y]; } return null; })()""")
        # a drag that ends on empty space keeps the selection
        await pg.mouse.move(empty[0], empty[1]); await pg.mouse.down(); await pg.mouse.move(empty[0] + 60, empty[1] + 30, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(150)
        ok(await pg.evaluate(SEL) == "c:c10", "dragging the map keeps the selection")
        e2 = await pg.evaluate("""(() => { const c = document.querySelector('.mm-canvas').getBoundingClientRect();
          for (let y = c.top + 20; y < c.bottom - 80; y += 17) for (let x = c.left + 20; x < c.right - 20; x += 17) {
            const el = document.elementFromPoint(x, y); if (el && !el.closest('.mm-node, .mm-tools, .mm-show')) return [x, y]; } return null; })()""")
        await pg.mouse.click(e2[0], e2[1]); await pg.wait_for_timeout(200)
        ok(not await pg.evaluate(SEL), "clicking an empty spot clears the selection")
        ok(await pg.evaluate("!document.querySelector('#mm-svg .dim')"), "nothing stays dimmed")
        # zoom buttons don't clear it
        await pg.locator("[data-k='c:c10'] .mm-hit").click(); await pg.wait_for_timeout(150)
        await pg.click(".mm-tools button:has-text('Fit')"); await pg.wait_for_timeout(150)
        ok(await pg.evaluate(SEL) == "c:c10", "the zoom buttons keep the selection")
        # Escape clears first, then closes
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        ok(not await pg.evaluate(SEL) and await pg.evaluate(OPEN), "Escape clears the selection and keeps the map open")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        ok(not await pg.evaluate(OPEN), "a second Escape closes the map")

        # Show filter: each choice includes those to its left
        await pg.locator("button:has-text('Mind map'), button:has-text('My mind map')").first.click(); await pg.wait_for_timeout(600)
        HL = "[...document.querySelectorAll('.mm-show-track button')].map(b => (b.classList.contains('in') ? 'in' : '-') + (b.getAttribute('aria-checked') === 'true' ? '*' : ''))"
        base = await pg.evaluate(COUNTS); print("   all", base)
        ok(base["all"] == 36 and base["new"] == 1, "All: every concept you've met, practised or not (36)")
        ok(await pg.evaluate(HL) == ["in", "in", "in", "in*"], "All highlights every option")
        await pg.click(".mm-show-track button:has-text('Shaky')"); await pg.wait_for_timeout(400)
        c = await pg.evaluate(COUNTS); print("   shaky", c)
        ok(c["all"] == base["solid"] + base["learning"] + base["shaky"] and c["new"] == 0, "Shaky: Solid, Getting there and Shaky")
        ok(await pg.evaluate(HL) == ["in", "in", "in*", "-"], "Shaky highlights the three to its left")
        await pg.click(".mm-show-track button:has-text('Getting there')"); await pg.wait_for_timeout(400)
        c = await pg.evaluate(COUNTS); print("   learning", c)
        ok(c["all"] == base["solid"] + base["learning"] and c["shaky"] == 0, "Getting there: Solid and Getting there")
        ok(await pg.evaluate(HL) == ["in", "in*", "-", "-"], "Getting there highlights two")
        await pg.click(".mm-show-track button:has-text('Solid')"); await pg.wait_for_timeout(400)
        c = await pg.evaluate(COUNTS); print("   solid", c)
        ok(c["all"] == base["solid"] and c["all"] == c["solid"], "Solid: Solid only")
        ok(await pg.evaluate(HL) == ["in*", "-", "-", "-"], "Solid highlights one")
        await pg.screenshot(path=OUT + "solid.png")
        ok(await pg.evaluate("window.__msp.Cfg.s.mindShow") == "solid", "the choice is remembered")
        ok("35 of 42" in await pg.inner_text(".mm-count") or "36 of 42" in await pg.inner_text(".mm-count"), "header still counts everything met")
        await pg.click(".mm-show-track button:has-text('Shaky')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "shaky.png")
        # nothing Solid yet -> an empty state with Show all
        await pg.click(".mm-show-track button:has-text('Solid')"); await pg.wait_for_timeout(200)
        await pg.evaluate("(() => { const M = window.__msp, p = M.app().paths[0]; for (const k in p.meta) if (p.meta[k].tested) delete p.meta[k].tested; M.update(); })()"); await pg.wait_for_timeout(400)
        ok("Nothing Solid yet" in await pg.inner_text(".mm-canvas"), "nothing Solid: says so")
        await pg.screenshot(path=OUT + "empty-solid.png")
        await pg.click(".mm-empty button:has-text('Show all')"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("document.querySelectorAll('#mm-svg .mm-con').length") == 36, "Show all brings everything back")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        # not in Preferences any more
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(400)
        ok(await pg.locator(".card2:has-text('When should concepts')").count() == 0, "Preferences no longer has the old setting")
        await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(200)
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
        await pg.evaluate("[...document.querySelectorAll('button')].find(b => /mind map/i.test(b.textContent)).click()"); await pg.wait_for_timeout(700)
        await pg.click(".mm-show-track button:has-text('Getting there')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "phone.png")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:8]]
        await b.close()
asyncio.run(main())
