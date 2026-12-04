# End-to-end tour of MyStudyPath 3 against the mock runtime: build a path, review the blueprint,
# study through steps, then visit every page and tab; desktop, phone and dark mode.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio, sys, json
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/"
STEPS = int(sys.argv[1]) if len(sys.argv) > 1 else 60

async def shot(pg, name, full=False):
    await pg.wait_for_timeout(350)
    await pg.screenshot(path=OUT + name + ".png", full_page=full)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.goto(HTML); await pg.wait_for_timeout(900)
        await shot(pg, "01-welcome")
        # new path wizard
        await pg.click("text=New study path >> nth=0"); await pg.wait_for_timeout(300)
        await pg.fill("#paste", "Cell division for Bio 112: mitosis, the cell cycle, checkpoints and cancer genes. My exam is multiple choice.")
        await shot(pg, "02-new-step1")
        await pg.click("button:has-text('Next')")
        await pg.fill("input[aria-label='New course name']", "Cell Biology")
        await pg.click("button:has-text('Add') >> nth=0")
        await pg.click("button:has-text('In 14 days')")
        await pg.fill("#pexamt", "Midterm 2")
        await pg.click("button:has-text('2 hours')")
        await shot(pg, "03-new-step2")
        await pg.click("button:has-text('Next')")
        await pg.click("role=radio[name='Challenging']")
        await shot(pg, "04-new-step3", True)
        await pg.click("button:has-text('Build my study path')"); await pg.wait_for_timeout(400)
        await shot(pg, "05-build")
        await pg.wait_for_timeout(1800)
        await shot(pg, "06-blueprint", True)
        await pg.click(".bp-tools button:has-text('Know it') >> nth=0")
        await pg.click(".bp-tools button:has-text('Focus') >> nth=3")
        await pg.click(".bp-name >> nth=1")
        await shot(pg, "07-blueprint-edited")
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
        await shot(pg, "08-study-intro")
        seen = set(); log = []
        for i in range(STEPS):
            r = await pg.evaluate(DRIVER); log.append(r)
            kind = r.split(":")[0]
            if kind not in seen and "/" in kind:
                seen.add(kind); await pg.wait_for_timeout(300)
                await pg.screenshot(path=OUT + f"s{len(seen):02d}-{kind.replace('/', '-')}.png")
            if r.startswith("none:complete"): break
            await pg.wait_for_timeout(260 if not r.startswith("none") else 900)
        print("STEPS", len(log), "SEEN", sorted(seen)); print("LAST", log[-8:])
        # seed some history so charts have shape
        await pg.evaluate("""() => { const M = window.__msp, A = M.Activity.days, p = M.app().paths[0]; const d = new Date();
          for (let i = 1; i < 60; i++) { const t = new Date(d); t.setDate(d.getDate() - i); if (i % 4 === 3) continue;
            const k = t.getFullYear() + '-' + String(t.getMonth()+1).padStart(2,'0') + '-' + String(t.getDate()).padStart(2,'0');
            const ms = (15 + (i * 37) % 50) * 60000, hrs = new Array(24).fill(0); hrs[19] = ms * 0.6; hrs[20] = ms * 0.4;
            A[k] = { ms, steps: 3 + i % 4, right: 8 + i % 7, wrong: 2 + i % 3, cards: i % 5 * 4, focus: 25, paths: { [p.id]: ms }, hours: hrs, types: { quiz: { n: 2, scored: 2, score: 1.5, ms: 600000 }, flashcards: { n: 1, scored: 1, score: 0.9, ms: 300000 }, reading: { n: 1, scored: 0, score: 0, ms: 420000 } } }; }
          M.update(); }""")
        for v in ["dashboard", "library", "review", "planner", "insights", "notebook", "assistant", "preferences"]:
            await pg.evaluate(f"location.hash = '#{v}'"); await pg.wait_for_timeout(500)
            await shot(pg, f"p-{v}", True)
        # course page
        await pg.evaluate("location.hash = '#library'"); await pg.wait_for_timeout(300)
        await pg.click(".lib-course >> nth=0"); await pg.wait_for_timeout(300); await shot(pg, "p-course", True)
        # path tabs
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        for t in ["Roadmap", "Concepts", "Cards", "Study guide", "Mistakes", "Notes", "Customize"]:
            await pg.evaluate(f"location.hash = '#path-{pid}'"); await pg.wait_for_timeout(300)
            await pg.click(f".tabs2 button:has-text('{t}')"); await pg.wait_for_timeout(400)
            await shot(pg, "t-" + t.replace(" ", "-").lower(), True)
        await pg.click(".tabs2 button:has-text('Concepts')"); await pg.wait_for_timeout(200)
        await pg.click(".ctable tbody tr >> nth=0"); await pg.wait_for_timeout(300); await shot(pg, "t-concept-drawer")
        await pg.keyboard.press("Escape")
        # review session
        await pg.evaluate("location.hash = '#review'"); await pg.wait_for_timeout(300)
        btn = await pg.query_selector("button:has-text('Review all')")
        if btn and await btn.is_enabled():
            await btn.click(); await pg.wait_for_timeout(300); await shot(pg, "r-session-front")
            await pg.keyboard.press("Space"); await pg.wait_for_timeout(200); await shot(pg, "r-session-back")
            for k in ["3", "Space", "1", "Space", "4"]: await pg.keyboard.press(k); await pg.wait_for_timeout(120)
        else: print("no cards due")
        # assistant + coach
        await pg.evaluate("location.hash = '#assistant'"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Plan my week around my exams')"); await pg.wait_for_timeout(1500)
        await shot(pg, "a-assistant-reply", True)
        await pg.evaluate("location.hash = '#insights'"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Get report')"); await pg.wait_for_timeout(600); await shot(pg, "i-coach", True)
        # palette
        await pg.keyboard.press("Control+k"); await pg.keyboard.type("mito"); await pg.wait_for_timeout(300); await shot(pg, "k-palette")
        await pg.keyboard.press("Escape")
        # planner: plan my week
        await pg.evaluate("location.hash = '#planner'"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Plan my week')"); await pg.wait_for_timeout(300)
        await pg.click("button:has-text('Plan the next 7 days')"); await pg.wait_for_timeout(300); await shot(pg, "pl-planned")
        await pg.click(".modal-f button:has-text('Done')"); await pg.wait_for_timeout(300); await shot(pg, "pl-calendar", True)
        await pg.evaluate("location.hash = '#dashboard'"); await pg.wait_for_timeout(400); await shot(pg, "d-dashboard-full", True)
        # phone
        await pg.set_viewport_size({"width": 390, "height": 844}); await pg.wait_for_timeout(300)
        for v in ["dashboard", "planner", "review", "insights"]:
            await pg.evaluate(f"location.hash = '#{v}'"); await pg.wait_for_timeout(400); await shot(pg, f"m-{v}", True)
        await pg.evaluate(f"location.hash = '#path-{pid}'"); await pg.wait_for_timeout(300)
        await pg.click(".tabs2 button:has-text('Study')"); await pg.wait_for_timeout(400); await shot(pg, "m-study", True)
        await pg.click(".tb-menu"); await pg.wait_for_timeout(300); await shot(pg, "m-nav")
        await pg.click(".sn-close")
        # dark
        await pg.set_viewport_size({"width": 1440, "height": 900})
        await pg.emulate_media(color_scheme="dark")
        for v in ["dashboard", "insights"]:
            await pg.evaluate(f"location.hash = '#{v}'"); await pg.wait_for_timeout(400); await shot(pg, f"dk-{v}", True)
        await pg.evaluate(f"location.hash = '#path-{pid}'"); await pg.wait_for_timeout(300)
        await pg.click(".tabs2 button:has-text('Study')"); await pg.wait_for_timeout(400); await shot(pg, "dk-study")
        # reload persists
        await pg.reload(); await pg.wait_for_timeout(1200)
        n = await pg.evaluate("[window.__msp.app().paths.length, window.__msp.app().view, Object.keys(window.__msp.Deck.byPath).length, window.__msp.Planner.events.length]")
        print("AFTER RELOAD", n)
        print("ERRORS", len(errs)); [print("  ", e[:300]) for e in errs[:20]]
        await b.close()
asyncio.run(main())
