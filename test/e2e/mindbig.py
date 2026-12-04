# The mind map on a big (42-concept) map: overview, zoomed in, a concept picked; both themes;
# checks label overlaps in the layout. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio, json, sys
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
SEED = open(ROOT / "test" / "e2e" / "bigmap.js").read()
OUT = str(SHOTS) + "/B-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)
OPEN = "button:has-text('Mind map'), button:has-text('My mind map')"
OVERLAPS = """() => {
  const nodes = [...document.querySelectorAll('#mm-svg .mm-node:not(.mm-hub)')].map(g => { const el = g.querySelector('.mm-hit, .mm-bub'), r = el.getBBox(), pad = el.classList.contains('mm-hit') ? 5 : 0; return { k: g.dataset.k, x0: r.x + pad, y0: r.y + pad, x1: r.x + r.width - pad, y1: r.y + r.height - pad }; });
  const bad = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const a = nodes[i], b = nodes[j];
    if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) bad.push(a.k + ' x ' + b.k); }
  const vb = document.querySelector('#mm-svg').viewBox.baseVal;
  const svg = document.querySelector('#mm-svg');
  return { n: nodes.length, bad, w: Math.round(vb.width), h: Math.round(vb.height), crossings: +svg.dataset.crossings, hits: +svg.dataset.hits, links: document.querySelectorAll('#mm-svg .mm-link').length };
}"""

async def main():
    wide = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg = await (await b.new_context(viewport={"width": wide, "height": 900}, device_scale_factor=1)).new_page()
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
        await pg.wait_for_timeout(300)
        for theme in ["electric", "elegant"]:
            await pg.evaluate(f"(() => {{ const M = window.__msp; M.Cfg.s = {{...M.Cfg.s, theme: '{theme}', mode: 'dark', lookSet: true}}; }})()")
            await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(150)
            await pg.click(".mode-seg button:has-text('Dark')"); await pg.wait_for_timeout(150)
            await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
            await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(700)
            r = await pg.evaluate(OVERLAPS); print("   ", theme, "nodes", r["n"], "size", r["w"], "x", r["h"], "overlaps", len(r["bad"]), r["bad"][:6], "crossings", r["crossings"], "label-on-branch", r["hits"], "links", r["links"])
            ok(len(r["bad"]) == 0, f"{theme}: no labels overlap")
            await pg.screenshot(path=OUT + f"{theme}-start.png")
            await pg.click(".mm-tools button:has-text('Fit')"); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f"{theme}-fit.png")
            # zoom in on the top right
            box = await pg.locator(".mm-canvas").bounding_box()
            for _ in range(2):
                await pg.mouse.move(box["x"] + box["width"] * 0.78, box["y"] + box["height"] * 0.5); await pg.mouse.wheel(0, -260); await pg.wait_for_timeout(80)
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f"{theme}-zoom.png")
            # pick a concept with links
            await pg.click(".mm-tools button:has-text('Fit')"); await pg.wait_for_timeout(200)
            await pg.evaluate("document.querySelector('[data-k=\"c:c10\"]').dispatchEvent(new MouseEvent('click', {bubbles: true}))"); await pg.wait_for_timeout(300)
            await pg.screenshot(path=OUT + f"{theme}-picked.png")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        # light electric, without AI pictures (fallback dictionary)
        await pg.evaluate("(() => { const M = window.__msp; M.Cfg.s = {...M.Cfg.s, theme: 'electric', mode: 'light', lookSet: true}; })()")
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(150)
        await pg.click(".mode-seg button:has-text('Light')"); await pg.wait_for_timeout(150)
        await pg.evaluate(SEED + "; seedBigMap(false)")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
        await pg.locator(OPEN).first.click(); await pg.wait_for_timeout(700)
        await pg.click(".mm-tools button:has-text('Fit')"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "light-fallback-fit.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        # phone, portrait: the map should grow up and down
        await pg.evaluate(SEED + "; seedBigMap(true)")
        await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(300)
        await pg.evaluate("(() => { const M = window.__msp; M.Cfg.s = {...M.Cfg.s, theme: 'electric', mode: 'dark', lookSet: true}; M.update(); })()")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
        await pg.evaluate("[...document.querySelectorAll('button')].find(b => /mind map/i.test(b.textContent)).click()"); await pg.wait_for_timeout(800)
        r = await pg.evaluate(OVERLAPS); print("   phone size", r["w"], "x", r["h"], "overlaps", len(r["bad"]), "crossings", r["crossings"], "label-on-branch", r["hits"])
        ok(len(r["bad"]) == 0 and r["h"] > r["w"], "phone: tall layout, no overlaps")
        await pg.screenshot(path=OUT + "phone-fit.png")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:8]]
        await b.close()
asyncio.run(main())
