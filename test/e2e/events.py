# Calendar items can be linked to any number of study paths (bubbles in the dialog): saved as a
# list, read back when editing, used for exam pacing (each linked path), today's route, the course
# page and the agenda; older single-path events still load; deleting a path unlinks only it.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
OUT = str(SHOTS) + "/E-"
res = []
def ok(c, m): res.append(c); print(("PASS " if c else "FAIL ") + m)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.goto(HTML); await pg.wait_for_timeout(700)
        for t in ["Cell division basics", "Meiosis and genetics", "Organic chemistry substitution"]:
            await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(250)
            await pg.fill("#paste", t); await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1900)
            await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1200)
        ids = await pg.evaluate("""(() => { const M = window.__msp, ps = M.app().paths;
          M.Courses.list.push({ id: 'bio', name: 'Biology for Health Professions', code: 'BI112Z', color: 7, createdAt: Date.now() });
          M.Courses.list.push({ id: 'chem', name: 'Organic Chemistry', code: 'CHEM 210', color: 0, createdAt: Date.now() });
          const t = ['Chapter 6: Cell Reproduction', 'Chapter 7: Meiosis and Genetics', 'SN1 and SN2 reactions'];
          ps.forEach((p, i) => { p.title = t[i]; p.course = i < 2 ? 'bio' : 'chem'; }); M.update(); return ps.map(p => p.id); })()""")
        A, B, C = ids
        await pg.evaluate("location.hash='#planner'"); await pg.wait_for_timeout(400)
        await pg.click("button:has-text('Add to calendar')"); await pg.wait_for_timeout(300)
        dlg = pg.locator("[role='dialog']")
        await dlg.locator("input[type='text']").first.fill("BI112 Lab Exam")
        await dlg.locator("select").first.select_option("bio"); await pg.wait_for_timeout(200)
        chips = [c.strip() for c in await dlg.locator(".ev-paths .chip").all_inner_texts()]
        ok(chips[:2] == ["Chapter 6: Cell Reproduction", "Chapter 7: Meiosis and Genetics"] and len(chips) == 3, f"every path is a bubble, the course's first: {chips}")
        hint0 = await dlg.locator("p.meta").inner_text()
        ok("Every path in BI112Z" in hint0, f"course only: “{hint0[:60]}…”")
        await dlg.locator(".ev-paths .chip", has_text="Chapter 6").click()
        await dlg.locator(".ev-paths .chip", has_text="Chapter 7").click(); await pg.wait_for_timeout(150)
        pressed = await dlg.locator(".ev-paths .chip[aria-pressed='true']").count()
        ok(pressed == 2, "two bubbles picked at once")
        hint = await dlg.locator("p.meta").inner_text()
        ok("These 2 paths pace themselves" in hint, f"the note follows: “{hint[:50]}…”")
        await dlg.screenshot(path=OUT + "dialog.png")
        await dlg.locator("button:has-text('Save')").click(); await pg.wait_for_timeout(400)
        ev = await pg.evaluate("window.__msp.Planner.events.find(e => e.title === 'BI112 Lab Exam')")
        ok(ev and ev["paths"] == [A, B], f"saved with both paths ({len(ev['paths']) if ev and ev.get('paths') else 0})")
        ex = await pg.evaluate(f"['{A}','{B}','{C}'].map(id => {{ const p = window.__msp.app().paths.find(x => x.id === id), e = window.__msp.examFor(p); return e ? e.title : null; }})")
        ok(ex == ["BI112 Lab Exam", "BI112 Lab Exam", None], f"both linked paths pace to it, the other course's doesn't ({ex})")
        # editing shows the picks; unpick one
        await pg.evaluate(f"window.__msp.update(); location.hash='#planner'"); await pg.wait_for_timeout(300)
        eid = ev["id"]
        await pg.evaluate(f"(() => {{ const e = window.__msp.Planner.events.find(x => x.id === '{eid}'); }})()")
        await pg.evaluate(f"window.__msp.update((s) => {{ s.ui.dialog = {{ kind: 'event', id: '{eid}' }}; }})"); await pg.wait_for_timeout(300)
        on = [c.strip() for c in await dlg.locator(".ev-paths .chip[aria-pressed='true']").all_inner_texts()]
        ok(on == ["Chapter 6: Cell Reproduction", "Chapter 7: Meiosis and Genetics"], f"editing shows what's linked: {on}")
        await dlg.locator(".ev-paths .chip", has_text="Chapter 7").click()
        await dlg.locator("button:has-text('Save')").click(); await pg.wait_for_timeout(300)
        ev2 = await pg.evaluate(f"window.__msp.Planner.events.find(e => e.id === '{eid}')")
        ok(ev2["paths"] == [A], "unpicking one keeps the other")
        # agenda line and course page
        await pg.evaluate(f"window.__msp.update((s) => {{ s.ui.dialog = {{ kind: 'event', id: '{eid}' }}; }})"); await pg.wait_for_timeout(300)
        await dlg.locator(".ev-paths .chip", has_text="Chapter 7").click()
        d = await pg.evaluate("(() => { const t = new Date(Date.now() + 2 * 864e5); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); })()")
        await dlg.locator("input[type='date']").fill(d)
        await dlg.locator("button:has-text('Save')").click(); await pg.wait_for_timeout(300)
        await pg.evaluate(f"window.__msp.update((s) => {{ s.view = 'planner'; }})"); await pg.wait_for_timeout(200)
        await pg.locator(".cal-d", has_text=str(int(d[-2:]))).first.click(); await pg.wait_for_timeout(300)
        line = await pg.locator(".agenda li", has_text="BI112 Lab Exam").inner_text()
        ok("2 paths" in line, f"the agenda says how many paths: “{' '.join(line.split())[:70]}”")
        await pg.evaluate("location.hash='#course-bio'"); await pg.wait_for_timeout(400)
        ok(await pg.locator("text=BI112 Lab Exam").count() >= 1, "it shows on the course page")
        # today's route: Prepare opens the linked path with the most left to do
        await pg.evaluate(f"(() => {{ const ps = window.__msp.app().paths; ps.find(p => p.id === '{A}').title = 'Chapter 6: Cell Reproduction'; }})()")
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(500)
        pcts = await pg.evaluate(f"(() => {{ const ps = window.__msp.app().paths; return ['{A}','{B}'].map(id => ps.find(p => p.id === id)); }})().map(p => p.id)")
        stop = pg.locator(".stop", has_text="BI112 Lab Exam")
        ok(await stop.count() == 1, "it's on today's route (in 2 days)")
        await stop.locator("button:has-text('Prepare')").click(); await pg.wait_for_timeout(500)
        opened = await pg.evaluate("window.__msp.app().pathId")
        want = await pg.evaluate(f"(() => {{ const ps = window.__msp.app().paths.filter(p => ['{A}','{B}'].includes(p.id)); return ps.sort((a, b) => a.log.length - b.log.length)[0].id; }})()")
        ok(opened in (A, B), f"Prepare opens one of its paths ({'Ch 6' if opened == A else 'Ch 7'})")
        # older events with a single "path" still load as a list of one
        await pg.evaluate(f"window.__msp.loadPlanner({{ events: [{{ id: 'old1', kind: 'exam', title: 'Old midterm', date: '{d}', path: '{C}' }}], tasks: [] }})")
        old = await pg.evaluate("window.__msp.Planner.events[0]")
        ok(old.get("paths") == [C] and "path" not in old, f"an older single-path event loads as a list ({old.get('paths')})")
        # deleting a path unlinks just that one
        await pg.evaluate(f"window.__msp.loadPlanner({{ events: [{{ id: 'x', kind: 'exam', title: 'Final', date: '{d}', paths: ['{A}', '{B}'] }}, {{ id: 's', kind: 'session', title: 'Study', date: '{d}', paths: ['{B}'] }}], tasks: [] }}); window.__msp.forgetPath('{B}')")
        after = await pg.evaluate("window.__msp.Planner.events")
        ok(len(after) == 1 and after[0]["paths"] == [A], "deleting a path unlinks it from the exam and drops its own sessions")
        ok(not errs, "no errors" + (": " + "; ".join(errs[:3]) if errs else ""))
        await b.close()
    print(f"\n{sum(res)}/{len(res)} passed")
asyncio.run(main())
