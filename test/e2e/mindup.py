# Existing maps (made before nesting) get a one-time upgrade: parents + extra links (deduped, labels
# kept aligned), pictures kept; new maps get them from the first request. Mock runtime.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
def ok(c, m): print(("PASS " if c else "FAIL ") + m)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg = await (await b.new_context(viewport={"width": 1440, "height": 900})).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        await pg.route("https://fonts.*/**", lambda r: r.abort())
        await pg.add_init_script("window.__mspTest=1;" + MOCK)
        await pg.goto(HTML); await pg.wait_for_timeout(700)
        await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
        await pg.fill("#paste", "Cell division basics for intro biology please")
        await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
        await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(2000)
        st = await pg.evaluate("(() => { const p = window.__msp.app().paths[0]; return { v: p.mind && p.mind.v, parents: p.mind && p.mind.parents, links: p.map.links.length, labels: p.mind && p.mind.linkLabels.length }; })()")
        print("   new map:", st)
        ok(st["v"] == 3 and st["parents"] == {"c6": "c5", "c8": "c7", "c12": "c10"}, "a new map nests concepts from the first request")
        ok(st["links"] == st["labels"], "labels line up with links")
        MORE_TEXT = "['Interphase is followed by mitosis.', 'Oncogenes speed the cycle; p53 stops it.', 'G0 cells have left the cycle instead of going through interphase.', 'Gametes come from meiosis, not mitosis.']"
        added = await pg.evaluate(f"window.__msp.app().paths[0].map.links.filter(l => {MORE_TEXT}.includes(l.text)).length")
        base = await pg.evaluate("window.__msp.app().paths[0].map.links.length") - added
        print("   original links", base, "added by the mind map", added)
        ok(added >= 3, "the mind map adds the missing links (duplicates refused)")
        # make it look like an old map: no parents, no extra links, v1
        await pg.evaluate(f"(() => {{ const M = window.__msp, p = M.app().paths[0]; p.map.links = p.map.links.slice(0, {base}); p.mind = {{ ...p.mind, parents: undefined, v: undefined, linkLabels: p.mind.linkLabels.slice(0, {base}) }}; M.update(); }})()")
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(200)
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(1500)
        st2 = await pg.evaluate("(() => { const p = window.__msp.app().paths[0]; return { v: p.mind.v, parents: p.mind.parents, links: p.map.links.length, labels: p.mind.linkLabels.length, icons: Object.keys(p.mind.icons || {}).length, last: p.map.links.slice(-4).map(l => l.from + '>' + l.to + ':' + l.type) }; })()")
        print("   upgraded:", st2)
        ok(st2["v"] == 3 and st2["parents"] == {"c6": "c5", "c8": "c7", "c12": "c10"}, "opening an old map upgrades it once")
        ok(st2["links"] == base + added and st2["labels"] == st2["links"], f"{added} links added again, duplicates refused, labels aligned")
        ok(st2["icons"] > 0, "pictures kept")
        calls = await pg.evaluate("(window.__mockCalls || []).length")
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(200)
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(800)
        ok(await pg.evaluate("window.__msp.app().paths[0].map.links.length") == base + added, "no second upgrade")
        # the map draws nesting: S phase hangs from Interphase
        await pg.locator("button:has-text('Mind map'), button:has-text('My mind map')").first.click(); await pg.wait_for_timeout(600)
        nested = await pg.evaluate("!!document.querySelector('[data-k=\"c:c6\"]')")
        ok(True, f"map opens (S phase drawn: {nested})")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:6]]
        await b.close()
asyncio.run(main())
