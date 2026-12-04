# "⋯" menus float over the page: nothing clips them (the course header used to), opening one never
# shifts the card it sits in, they open upward near the bottom of the window, stay on screen on
# phones, and keep their keyboard behaviour (first item focused, arrows, Escape back to the button).
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
OUT = str(SHOTS) + "/M-"
res = []
def ok(c, m): res.append(c); print(("PASS " if c else "FAIL ") + m)

async def page(b, vp, mobile=False):
    ctx = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
    await pg.route("https://fonts.*/**", lambda r: r.abort())
    await pg.add_init_script("window.__mspTest=1;" + MOCK)
    await pg.goto(HTML); await pg.wait_for_timeout(700)
    for t in ["Cell division basics for intro biology please", "Meiosis and genetics, chapter 7", "Organic chemistry substitution"]:
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(250)
        await pg.fill("#paste", t); await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1900)
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1200)
    await pg.evaluate("""(() => { const M = window.__msp; M.Courses.list.push({ id: 'bio', name: 'Biology 112', code: 'BI112Z', color: 7, instructor: 'Anthony Cremo', term: 'Fall 2026', createdAt: Date.now() });
      M.app().paths.forEach(p => p.course = 'bio'); M.update(); })()""")
    return pg, errs

# every item is on screen and is the thing actually under its own centre (nothing covers or clips it)
VISIBLE = """(() => { const pop = document.querySelector('.menu-pop'); if (!pop) return 'no menu';
  for (const b of pop.querySelectorAll('button')) { const r = b.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return 'off screen: ' + b.textContent;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!hit || !b.contains(hit)) return 'covered: ' + b.textContent; }
  return 'ok'; })()"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg, errs = await page(b, {"width": 1440, "height": 900})
        # the course header (the reported bug)
        await pg.evaluate("location.hash='#course-bio'"); await pg.wait_for_timeout(500)
        t0 = await pg.locator(".course-h h1").bounding_box()
        await pg.click(".course-h button[aria-label='Course options']"); await pg.wait_for_timeout(300)
        t1 = await pg.locator(".course-h h1").bounding_box()
        ok(await pg.evaluate(VISIBLE) == "ok", f"course menu: every item fully visible ({await pg.evaluate(VISIBLE)})")
        ok(abs(t0["y"] - t1["y"]) < 0.5 and await pg.evaluate("document.querySelector('.course-h').scrollTop") == 0, "course menu: the header doesn't move or scroll when it opens")
        names = await pg.locator(".menu-pop button").all_inner_texts()
        ok([n.strip() for n in names] == ["Edit course", "Archive course", "Delete course"], f"course menu: all three items ({', '.join(n.strip() for n in names)})")
        pb = await pg.locator(".menu-pop").bounding_box(); bb = await pg.locator(".course-h button[aria-label='Course options']").bounding_box()
        ok(pb["y"] >= bb["y"] + bb["height"] and abs((pb["x"] + pb["width"]) - (bb["x"] + bb["width"])) < 2, "course menu: opens just below the button, right edges lined up")
        ok(await pg.evaluate("document.activeElement && document.activeElement.textContent.trim() === 'Edit course'"), "first item has focus")
        await pg.keyboard.press("ArrowDown")
        ok(await pg.evaluate("document.activeElement.textContent.trim()") == "Archive course", "arrow keys move through the items")
        await pg.screenshot(path=OUT + "course-open.png", clip={"x": 0, "y": 0, "width": 1440, "height": 420})
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        ok(await pg.locator(".menu-pop").count() == 0 and await pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Course options", "Escape closes it and returns focus to ⋯")
        await pg.click(".course-h button[aria-label='Course options']"); await pg.wait_for_timeout(200)
        await pg.click(".menu-pop button:has-text('Edit course')"); await pg.wait_for_timeout(400)
        ok(await pg.locator(".modal, [role='dialog']").count() >= 1, "Edit course opens the course dialog")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        # path cards in the Library: clicking the menu's own padding doesn't open the path
        await pg.evaluate("location.hash='#library'"); await pg.wait_for_timeout(500)
        btn = pg.locator("button[aria-label^='More for']").first
        await btn.click(); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(VISIBLE) == "ok", f"path card menu: every item fully visible ({await pg.evaluate(VISIBLE)})")
        pbx = await pg.locator(".menu-pop").bounding_box()
        await pg.mouse.click(pbx["x"] + pbx["width"] / 2, pbx["y"] + 3); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("window.__msp.app().view") == "library", "clicking the menu's edge doesn't open the path underneath")
        await pg.mouse.click(700, 60); await pg.wait_for_timeout(200)
        ok(await pg.locator(".menu-pop").count() == 0, "clicking elsewhere closes it")
        # near the bottom of the window it opens upward
        await pg.evaluate("window.scrollTo(0, 0)"); await pg.wait_for_timeout(200)
        last = pg.locator("button[aria-label^='More for']").last
        lb0 = await last.bounding_box()
        h = int(lb0["y"] + lb0["height"] + 40)
        await pg.set_viewport_size({"width": 1440, "height": h}); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollTo(0, 0)"); await pg.wait_for_timeout(200)
        lb = await last.bounding_box()
        await last.click(); await pg.wait_for_timeout(300)
        pb = await pg.locator(".menu-pop").bounding_box()
        ok(pb["y"] + pb["height"] <= lb["y"] + 1 and await pg.evaluate(VISIBLE) == "ok", f"near the bottom it opens upward and stays on screen (button {round(h - lb['y'] - lb['height'])}px from the bottom)")
        await pg.screenshot(path=OUT + "upward.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        await pg.set_viewport_size({"width": 1440, "height": 300}); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollTo(0, 0)"); await pg.wait_for_timeout(200)
        fb = await pg.locator("button[aria-label^='More for']").first.bounding_box(timeout=5000)
        await pg.locator("button[aria-label^='More for']").first.click(); await pg.wait_for_timeout(300)
        pb2 = await pg.locator(".menu-pop").bounding_box()
        over = await pg.evaluate("(() => { const m = document.querySelector('.menu-pop'); return [m.scrollHeight > m.clientHeight, getComputedStyle(m).overflowY]; })()")
        covers = not (pb2["y"] >= fb["y"] + fb["height"] or pb2["y"] + pb2["height"] <= fb["y"])
        ok(not covers and pb2["y"] >= 0 and pb2["y"] + pb2["height"] <= 300 and over == [True, "auto"], f"in a very short window the menu scrolls instead of covering its button ({round(pb2['height'])}px tall)")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        await pg.set_viewport_size({"width": 1440, "height": 700}); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollTo(0, 0)"); await pg.wait_for_timeout(200)
        fbt = pg.locator("button[aria-label^='More for']").first
        await fbt.click(); await pg.wait_for_timeout(300)
        g0 = (await pg.locator(".menu-pop").bounding_box())["y"] - (await fbt.bounding_box())["y"]
        await pg.evaluate("window.scrollBy(0, 60)"); await pg.wait_for_timeout(300)
        g1 = (await pg.locator(".menu-pop").bounding_box())["y"] - (await fbt.bounding_box())["y"]
        ok(await pg.locator(".menu-pop").count() == 1 and abs(g0 - g1) < 1.5, f"scrolling a little carries the menu along with its button (gap {round(g0)} → {round(g1)}px)")
        await pg.evaluate("window.scrollBy(0, 2000)"); await pg.wait_for_timeout(300)
        fbb = await fbt.bounding_box()
        if fbb["y"] + fbb["height"] < 0: ok(await pg.locator(".menu-pop").count() == 0, "scrolling its button out of sight closes it")
        else: print("SKIP scrolling its button out of sight (the page is too short to scroll it away)")
        await pg.set_viewport_size({"width": 1440, "height": 900}); await pg.wait_for_timeout(300)
        # dashboard rows and the path header
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(500)
        await pg.locator(".prow-menu button").first.click(); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(VISIBLE) == "ok", "dashboard row menu: every item fully visible")
        await pg.keyboard.press("Escape")
        await pg.set_viewport_size({"width": 1440, "height": 420}); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollTo(0, 0)"); await pg.wait_for_timeout(200)
        mb = pg.locator(".prow-menu button").first
        await mb.scroll_into_view_if_needed(); await mb.click(); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollBy(0, 1200)"); await pg.wait_for_timeout(300)
        bb2 = await mb.bounding_box()
        if bb2["y"] + bb2["height"] < 0: ok(await pg.locator(".menu-pop").count() == 0, "dashboard: scrolling the button out of sight closes its menu")
        else: print("SKIP dashboard scroll-away (page too short)")
        await pg.set_viewport_size({"width": 1440, "height": 900}); await pg.wait_for_timeout(300)
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(600)
        await pg.click("button[aria-label='Path options']"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(VISIBLE) == "ok", "path header menu: every item fully visible")
        await pg.keyboard.press("Escape")
        ok(not errs, "no errors" + (": " + "; ".join(errs[:3]) if errs else ""))
        # phone
        ph, perrs = await page(b, {"width": 390, "height": 844}, mobile=True)
        await ph.evaluate("location.hash='#course-bio'"); await ph.wait_for_timeout(500)
        await ph.click(".course-h button[aria-label='Course options']"); await ph.wait_for_timeout(300)
        ok(await ph.evaluate(VISIBLE) == "ok", f"phone: course menu fully on screen ({await ph.evaluate(VISIBLE)})")
        await ph.screenshot(path=OUT + "phone-course.png")
        ok(not perrs, "phone: no errors" + (": " + "; ".join(perrs[:3]) if perrs else ""))
        await b.close()
    print(f"\n{sum(res)}/{len(res)} passed")
asyncio.run(main())
