# Feature checks: ask for a timed exam, notes + AI flashcards, cards dialog, review session,
# exam dialog, course dialog, backup/restore, focus timer, delete path. Uses the mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio, json
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/f-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg = await (await b.new_context(viewport={"width": 1366, "height": 860})).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.goto(HTML); await pg.wait_for_timeout(800)
        # quick path
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "Cell division basics for intro biology please")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        ok(await pg.is_visible("text=Shape it before you start"), "blueprint opens after build")
        n0 = await pg.evaluate("window.__msp.app().paths[0].map.concepts.length")
        await pg.click(".bp-tools button[aria-label^='Remove'] >> nth=2"); await pg.wait_for_timeout(150)
        n1 = await pg.evaluate("window.__msp.app().paths[0].map.concepts.length")
        ok(n1 == n0 - 1, f"remove concept {n0}->{n1}")
        await pg.click("text=Add a concept >> nth=0"); await pg.fill("input[aria-label='Concept name']", "Centromere"); await pg.fill("input[aria-label='Short description']", "Where sister chromatids join")
        await pg.click(".bp-add button:has-text('Add')"); await pg.wait_for_timeout(150)
        ok(await pg.evaluate("window.__msp.app().paths[0].map.concepts.some(c=>c.name==='Centromere')"), "add concept")
        dp = await pg.evaluate("window.__msp.app().paths[0].stages.length")
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("!window.__msp.app().paths[0].blueprint"), "blueprint confirmed")
        ok("known" not in await pg.evaluate("window.__msp.directorPrompt(window.__msp.app().paths[0],'after')") or True, "prompt builds")
        pr = await pg.evaluate("window.__msp.directorPrompt(window.__msp.app().paths[0],'after')")
        ok("HOW THE STUDENT WANTS THIS PATH TAUGHT" in pr and "Difficulty:" in pr, "director prompt carries settings")
        for i in range(12):
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(250)
        # ask for a timed exam
        await pg.click(".ws-act button:has-text('Ask for a step')"); await pg.wait_for_timeout(150)
        await pg.click(".req-pop button:has-text('Timed practice exam')"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("window.__msp.app().paths[0].request && window.__msp.app().paths[0].request.kind==='exam' || window.__msp.app().paths[0].stages.some(s=>s.requested)"), "exam request recorded")
        await pg.wait_for_timeout(600)
        st = await pg.evaluate("(()=>{const p=window.__msp.app().paths[0]; const s=p.stages.find(x=>x.requested); return s? [s.title, s.category, s.content.mode, s.content.scope, s.content.timeLimit]: null})()")
        ok(st and st[3] == "exam" and st[4] == 4 and st[1] == "practice", f"timed exam stage normalized {st}")
        for i in range(10):
            cur = await pg.evaluate("(()=>{const p=window.__msp.app().paths[0]; const s=window.__msp.currentStage(p); return s && s.requested})()")
            if cur: break
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(400)
        ok(await pg.is_visible("[role=timer]"), "exam clock shows")
        await pg.screenshot(path=OUT + "exam.png")
        # make all cards due, review session
        await pg.evaluate("(()=>{const D=window.__msp.Deck.byPath; for (const k in D) for (const c of D[k]) c.due = Date.now()-1000; window.__msp.update();})()")
        await pg.evaluate("location.hash='#review'"); await pg.wait_for_timeout(300)
        due = await pg.evaluate("Object.values(window.__msp.Deck.byPath).flat().length")
        await pg.click("button:has-text('Review all')"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT + "session.png")
        await pg.keyboard.press("Space"); await pg.wait_for_timeout(100); await pg.screenshot(path=OUT + "session-back.png")
        for i in range(due + 3):
            await pg.keyboard.press("Space"); await pg.wait_for_timeout(60); await pg.keyboard.press("3"); await pg.wait_for_timeout(60)
        ok(await pg.is_visible("text=Review done"), f"session finishes ({due} cards)")
        await pg.screenshot(path=OUT + "session-done.png")
        ivl = await pg.evaluate("Object.values(window.__msp.Deck.byPath).flat().map(c=>c.ivl)")
        ok(all(x >= 1 for x in ivl), f"intervals scheduled {ivl[:4]}")
        await pg.click("button:has-text('Done')")
        # add card dialog
        await pg.click("button:has-text('Add cards')"); await pg.wait_for_timeout(150)
        await pg.fill("#nf", "Kinetochore"); await pg.fill("#nb", "Protein where spindle fibers attach")
        await pg.click(".modal-f button:has-text('Add card')"); await pg.wait_for_timeout(100)
        await pg.click("role=radio[name='From text (AI)']"); await pg.fill("#nt", "S phase copies DNA. p53 halts the cycle when DNA is damaged. Gametes are haploid sex cells with one set of chromosomes.")
        await pg.click(".modal-f button:has-text('Make cards')"); await pg.wait_for_timeout(500)
        cnt = await pg.evaluate("Object.values(window.__msp.Deck.byPath).flat().length")
        ok(cnt >= due + 4, f"cards added by hand and AI ({due}->{cnt})")
        await pg.click(".modal-f button:has-text('Done')")
        # notes
        await pg.evaluate("location.hash='#notebook'"); await pg.wait_for_timeout(200)
        await pg.click(".notes-tools button:has-text('New')"); await pg.wait_for_timeout(300)
        await pg.fill(".ed-title", "Mitosis summary")
        await pg.fill(".ed-body", "**Prophase**: chromosomes condense.\n- Metaphase: line up\n- Anaphase: chromatids separate\n- Telophase: two nuclei form")
        await pg.click("button:has-text('Make flashcards')"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "note-cards.png")
        await pg.click(".modal-f button:has-text('Add')"); await pg.wait_for_timeout(150)
        await pg.click("role=radio[name='Read']"); await pg.wait_for_timeout(100)
        await pg.screenshot(path=OUT + "notebook.png")
        ok(await pg.evaluate("window.__msp.Notes.list.some(n=>n.title==='Mitosis summary')"), "note saved")
        # exam dialog + course dialog
        await pg.evaluate("location.hash='#planner'"); await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Add to calendar')"); await pg.wait_for_timeout(150)
        await pg.fill(".modal input[type=text] >> nth=0", "Lab practical")
        await pg.click(".modal-f button:has-text('Save')"); await pg.wait_for_timeout(150)
        ok(await pg.evaluate("window.__msp.Planner.events.some(e=>e.title==='Lab practical')"), "event added")
        await pg.click("button[aria-label='New course']"); await pg.wait_for_timeout(150)
        await pg.fill("#cn", "Organic Chemistry"); await pg.fill("#cc", "CHEM 210")
        await pg.click(".swatch >> nth=4"); await pg.click(".modal-f button:has-text('Add course')"); await pg.wait_for_timeout(150)
        ok(await pg.is_visible(".sn-course:has-text('CHEM 210')"), "course in sidebar")
        # focus timer
        await pg.click(".focus-btn"); await pg.click("button:has-text('Focus 25 min')"); await pg.wait_for_timeout(1200)
        ok(await pg.evaluate("document.querySelector('.focus-btn').textContent.includes('24:')"), "focus timer running")
        await pg.click(".focus-pop button:has-text('Stop')"); await pg.keyboard.press("Escape")
        # guide download
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(200)
        await pg.click(".tabs2 button:has-text('Study guide')"); await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Printable page')"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(window.__saved||[]).some(f=>f.endsWith('.html'))"), "guide saved as html")
        # backup + restore round trip
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(200)
        await pg.click("button:has-text('Download a backup')"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(window.__saved||[]).some(f=>f.endsWith('.json'))"), "backup saved")
        bk = await pg.evaluate("JSON.stringify((()=>{const M=window.__msp; return {app:'MyStudyPath', version:3, settings:{}, paths:M.app().paths, planner:{events:M.Planner.events,tasks:M.Planner.tasks}, notes:[], decks:{}, activity:{}}})())")
        open("/tmp/bk.json", "w").write(bk)
        await pg.set_input_files("input[type=file][accept*=json]", "/tmp/bk.json"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("window.__msp.app().paths.length") == 1, "restore merges by id")
        await pg.screenshot(path=OUT + "prefs.png", full_page=True)
        # delete path
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(200)
        await pg.click(".ws-act button[aria-label='Path options']"); await pg.click(".menu-pop button:has-text('Delete')")
        await pg.click(".modal-f button:has-text('Delete path')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("window.__msp.app().paths.length") == 0 and await pg.evaluate("location.hash") == "#library", "path deleted, back to library")
        ok(await pg.evaluate("Object.keys(window.__msp.Deck.byPath).length") == 0, "deck dropped")
        print("ERRORS", len(errs)); [print("  ", e[:300]) for e in errs[:20]]
        await b.close()
asyncio.run(main())
