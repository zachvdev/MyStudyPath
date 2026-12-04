# Layout check: on every masonry board and pair row, no holes between cards (beyond the gap),
# at four widths; pairs are equal height. Screenshots of each page. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio, json
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/G-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)
SEED = """() => { const M = window.__msp, A = M.Activity.days, p = M.app().paths[0]; const d = new Date();
  for (let i = 1; i < 60; i++) { const t = new Date(d); t.setDate(d.getDate() - i); if (i % 4 === 3) continue;
    const k = t.getFullYear() + '-' + String(t.getMonth()+1).padStart(2,'0') + '-' + String(t.getDate()).padStart(2,'0');
    const ms = (15 + (i * 37) % 50) * 60000, hrs = new Array(24).fill(0); hrs[19] = ms * 0.6; hrs[20] = ms * 0.4;
    A[k] = { ms, steps: 3 + i % 4, right: 8 + i % 7, wrong: 2 + i % 3, cards: i % 5 * 4, focus: 25, paths: { [p.id]: ms }, hours: hrs, types: { quiz: { n: 2, scored: 2, score: 1.5, ms: 600000 } } }; }
  M.update(); }"""
HOLES = """() => {
  const out = [];
  for (const b of document.querySelectorAll('.masonry')) {
    const gap = parseFloat(getComputedStyle(b).columnGap) || 18, top = b.getBoundingClientRect().top;
    const items = [...b.children].map(el => ({ el, r: el.getBoundingClientRect(), full: el.dataset.span === 'full' }));
    for (const it of items) {
      if (it.full) continue;
      const above = items.filter(o => o !== it && o.r.bottom <= it.r.top + 1 && Math.min(o.r.right, it.r.right) - Math.max(o.r.left, it.r.left) > 20);
      const ref = above.length ? Math.max(...above.map(o => o.r.bottom)) : top;
      const hole = it.r.top - ref - (above.length ? gap : 0);
      if (hole > 8) out.push({ board: b.getAttribute('aria-label'), card: it.el.getAttribute('aria-label') || it.el.className, hole: Math.round(hole) });
    }
    // cards overlapping each other would be worse than holes
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].r, c = items[j].r;
      if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2) out.push({ board: b.getAttribute('aria-label'), overlap: [items[i].el.getAttribute('aria-label'), items[j].el.getAttribute('aria-label')] });
    }
  }
  for (const p of document.querySelectorAll('.pair')) {
    const hs = [...p.children].map(c => Math.round(c.getBoundingClientRect().height)), tops = [...p.children].map(c => Math.round(c.getBoundingClientRect().top));
    if (new Set(tops).size === 1 && Math.max(...hs) - Math.min(...hs) > 1) out.push({ pair: hs });
  }
  const cols = [...document.querySelectorAll('.masonry')].map(b => b.style.getPropertyValue('--m-cols'));
  return { out, cols };
}"""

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
        for i in range(10):
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(250)
        await pg.evaluate(SEED)
        # a second path so Continue learning has more than one row
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "The French Revolution causes and timeline for a history class")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        pages = [("dashboard", "#dashboard"), ("insights", "#insights"), ("review", "#review"), ("preferences", "#preferences"), ("overview", f"#path-{pid}")]
        for w in [1440, 1200, 980, 390]:
            await pg.set_viewport_size({"width": w, "height": 900}); await pg.wait_for_timeout(250)
            for name, h in pages:
                await pg.evaluate(f"location.hash='{h}'"); await pg.wait_for_timeout(500)
                if name == "overview":
                    t = pg.locator(".tabs2 button:has-text('Overview')")
                    if await t.count(): await t.first.click(); await pg.wait_for_timeout(400)
                r = await pg.evaluate(HOLES)
                ok(not r["out"], f"{name} @ {w}px: no holes (columns {r['cols']}) {r['out'][:3] if r['out'] else ''}")
                if w in (1440, 980, 390): await pg.screenshot(path=OUT + f"{name}-{w}.png", full_page=True)
        # the old floating link is gone
        await pg.set_viewport_size({"width": 1440, "height": 900}); await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(400)
        ok(await pg.locator(".view.dash button:has-text('All paths')").count() == 0, "no floating All paths button")
        ok(await pg.locator(".prow").count() == 2, "Continue learning lists both paths as rows")
        # typing in the assistant survives a re-layout (no remount)
        await pg.fill(".assist-card textarea", "half-typed question")
        await pg.set_viewport_size({"width": 1100, "height": 900}); await pg.wait_for_timeout(300)
        await pg.set_viewport_size({"width": 1440, "height": 900}); await pg.wait_for_timeout(300)
        ok(await pg.input_value(".assist-card textarea") == "half-typed question", "text in a card survives the layout changing")
        # sidebar folding re-flows the board
        before = await pg.evaluate("document.querySelector('.masonry').style.getPropertyValue('--m-cols')")
        tog = pg.locator("button[aria-label*='ollapse'], button[aria-label*='sidebar']")
        if await tog.count():
            await tog.first.click(); await pg.wait_for_timeout(500)
            r = await pg.evaluate(HOLES); ok(not r["out"], f"after folding the sidebar: no holes (columns {before} -> {r['cols']})")
            await tog.first.click(); await pg.wait_for_timeout(300)
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:8]]
        await b.close()
asyncio.run(main())
