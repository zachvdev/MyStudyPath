# Sidebar "Resume <path>": sits under + New study path, above Dashboard; opens the path you were
# last in (last opened or last studied, never archived) on its Study tab; long titles end in "…";
# icon-only when the sidebar is collapsed; works from the phone menu.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
OUT = str(SHOTS) + "/R-"
res = []
def ok(c, m): res.append(c); print(("PASS " if c else "FAIL ") + m)

async def build(pg, text, start=True):
    await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(250)
    await pg.fill("#paste", text)
    await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1900)
    if start: await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)

async def page(b, vp, mobile=False):
    ctx = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
    await pg.route("https://fonts.*/**", lambda r: r.abort())
    await pg.add_init_script("window.__mspTest=1;" + MOCK)
    await pg.goto(HTML); await pg.wait_for_timeout(700)
    return pg, errs

R = ".side-nav .sn-resume"
async def label(pg): return (await pg.locator(R).inner_text()).strip()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg, errs = await page(b, {"width": 1440, "height": 900})
        ok(await pg.locator(R).count() == 0, "no paths yet: no Resume item")
        await build(pg, "Cell division basics for intro biology please", start=False)
        await pg.evaluate("window.__msp.update((s) => { s.paths[0].title = 'BI112 Ch 6: Cell Reproduction'; })")
        a = await pg.evaluate("(() => { const p = window.__msp.app().paths[0]; return { id: p.id, title: p.title }; })()")
        ok(await pg.locator(R).count() == 1 and await label(pg) == "Resume " + a["title"], f"after building a path: “{await label(pg)}”")
        order = await pg.evaluate("""(() => { const nav = document.querySelector('.side-nav');
          const items = [...nav.querySelectorAll('.sn-new, .sn-list > button')].map(e => e.classList.contains('sn-new') ? 'new' : e.classList.contains('sn-resume') ? 'resume' : e.textContent.trim());
          return items.slice(0, 3); })()""")
        ok(order[:2] == ["new", "resume"] and order[2].startswith("Dashboard"), f"order in the sidebar: {order}")
        cut = await pg.evaluate("(() => { const s = document.querySelector('.sn-resume span'); return [s.scrollWidth, s.clientWidth, getComputedStyle(s).textOverflow]; })()")
        ok(cut[0] > cut[1] and cut[2] == "ellipsis", f"a long title is cut off with … ({cut[0]}px of text in {cut[1]}px)")
        ok(await pg.locator(R).get_attribute("title") == "Resume " + a["title"], "hovering shows the full title")
        await pg.locator(".side-nav").screenshot(path=OUT + "sidebar-electric-dark.png")
        # from anywhere, it opens the path on its Study tab
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
        await pg.evaluate("location.hash='#insights'"); await pg.wait_for_timeout(300)
        ok(not await pg.locator(R + ".on").count(), "on another page it isn't highlighted")
        await pg.click(R); await pg.wait_for_timeout(600)
        st = await pg.evaluate("(() => { const s = window.__msp.app(); return [s.view, s.pathId, s.pathTab]; })()")
        ok(st == ["path", a["id"], "study"], f"clicking it opens the path on its Study tab ({st[0]}, {st[2]})")
        ok(await pg.locator(R + ".on").count() == 1 and await pg.locator(".side-nav .sn-item.on").count() == 1, "while you're in it, Resume is the highlighted item (Library isn't)")
        await pg.evaluate("window.__msp.update((s) => { s.pathTab = 'roadmap'; })"); await pg.wait_for_timeout(200)
        await pg.click(R); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("window.__msp.app().pathTab") == "study", "from another tab of the same path, it goes back to Study")
        # the most recent path wins
        await build(pg, "Meiosis and genetics, chapter 7")
        await pg.evaluate("window.__msp.update((s) => { s.paths.find(x => x.id !== '%s').title = 'BI112 Ch 7: Meiosis and Genetics'; })" % a["id"])
        b2 = await pg.evaluate("(() => { const p = window.__msp.app().paths.find(x => x.id !== '%s'); return { id: p.id, title: p.title }; })()" % a["id"])
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(300)
        ok(await label(pg) == "Resume " + b2["title"], f"a newer path takes over: “{await label(pg)}”")
        await pg.evaluate(f"location.hash='#path-{a['id']}'"); await pg.wait_for_timeout(500)
        await pg.evaluate("location.hash='#planner'"); await pg.wait_for_timeout(300)
        ok(await label(pg) == "Resume " + a["title"], "just opening a path (without answering anything) makes it the one to resume")
        await pg.reload(); await pg.wait_for_timeout(900)
        ok(await label(pg) == "Resume " + a["title"], "still right after a reload")
        await pg.evaluate("window.__msp.update((s) => { s.paths.find(p => p.id === '%s').archived = true; })" % a["id"]); await pg.wait_for_timeout(200)
        titles = await pg.evaluate("window.__msp.app().paths.map(p => p.title + (p.archived ? ' (archived)' : ''))")
        b2t = await pg.evaluate("window.__msp.app().paths.find(p => p.id === '%s').title" % b2["id"])
        ok(await label(pg) == "Resume " + b2t, f"an archived path is skipped: “{await label(pg)}” — paths now: {titles}")
        await pg.evaluate("window.__msp.update((s) => { s.paths.find(p => p.id === '%s').archived = false; })" % a["id"])
        # looks and collapsed
        await pg.evaluate("(() => { const r = document.documentElement; r.dataset.theme = 'elegant'; r.dataset.mode = 'light'; window.__msp.update(); })()"); await pg.wait_for_timeout(300)
        await pg.locator(".side-nav").screenshot(path=OUT + "sidebar-elegant-light.png")
        await pg.click("button[aria-label='Collapse sidebar']"); await pg.wait_for_timeout(400)
        ok(await pg.locator(R).is_visible() and not await pg.locator(R + " span").is_visible(), "collapsed sidebar: the arrow icon stays, the words hide")
        await pg.locator(".side-nav").screenshot(path=OUT + "sidebar-collapsed.png")
        ok(not errs, "no errors" + (": " + "; ".join(errs[:3]) if errs else ""))
        # phone menu
        ph, perrs = await page(b, {"width": 390, "height": 844}, mobile=True)
        await build(ph, "Cell division basics for intro biology please")
        await ph.evaluate("location.hash='#dashboard'"); await ph.wait_for_timeout(300)
        await ph.click("button[aria-label='Open menu']"); await ph.wait_for_timeout(400)
        ok(await ph.locator(R).is_visible(), "phone: Resume is in the menu")
        await ph.screenshot(path=OUT + "phone-menu.png")
        await ph.click(R); await ph.wait_for_timeout(600)
        ok(await ph.evaluate("window.__msp.app().view") == "path" and not await ph.evaluate("window.__msp.app().ui.nav"), "phone: it opens the path and closes the menu")
        ok(not perrs, "phone: no errors" + (": " + "; ".join(perrs[:3]) if perrs else ""))
        await b.close()
    print(f"\n{sum(res)}/{len(res)} passed")
asyncio.run(main())
