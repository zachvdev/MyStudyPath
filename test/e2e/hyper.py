# Hyper Focus: one switch on the step hides everything but the current step (sidebar, top bar,
# path header, route, progress, chat button, (i) notes), keeps a progress ring and an Exit button,
# survives moving between steps, and ends when you leave the Study tab. Desktop and phone.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
DRIVER = open(ROOT / "test" / "driver.js").read()
OUT = str(SHOTS) + "/H-"
res = []
def ok(c, m): res.append(c); print(("PASS " if c else "FAIL ") + m)
HIDDEN = [".side-nav", ".topbar2", ".ws-h", ".rail", ".side", ".chatbubble", ".fl-concepts", ".stagehead .why", ".stagehead .prenote", ".mtabs", ".cover-narrow"]

async def boot(b, vp, mobile=False):
    ctx = await b.new_context(viewport=vp, device_scale_factor=1 if not mobile else 2, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
    await pg.route("https://fonts.*/**", lambda r: r.abort())
    await pg.add_init_script("window.__mspTest=1;" + MOCK)
    await pg.goto(HTML); await pg.wait_for_timeout(700)
    await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
    await pg.fill("#paste", "Cell division basics for intro biology please")
    await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
    await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
    for _ in range(6):
        await pg.evaluate(DRIVER); await pg.wait_for_timeout(260)
    return pg, errs

async def visible(pg, sel):
    loc = pg.locator(sel)
    for i in range(await loc.count()):
        if await loc.nth(i).is_visible(): return True
    return False

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox"])
        pg, errs = await boot(b, {"width": 1440, "height": 900})
        ok(await visible(pg, ".stagetop .hyper-btn"), "the Hyper Focus button sits on the step's header line")
        ok(await visible(pg, ".side-nav") and await visible(pg, ".rail") and await visible(pg, ".side"), "normal layout first: sidebar, route and progress showing")
        await pg.screenshot(path=OUT + "before.png")
        await pg.click(".stagetop .hyper-btn"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("document.body.classList.contains('hyper')"), "clicking it turns Hyper Focus on")
        for sel in HIDDEN:
            ok(not await visible(pg, sel), f"hidden in Hyper Focus: {sel}")
        ok(await visible(pg, ".stagehead .stagename") and await visible(pg, ".layout>.panel"), "the current step stays on screen")
        await pg.evaluate("window.__msp.update((x) => { x.toast = { text: 'Your mind map grew: 3 new items', id: 1 }; })"); await pg.wait_for_timeout(200)
        ok(not await visible(pg, "#toast"), "news toasts wait while Hyper Focus is on")
        await pg.evaluate("window.__msp.update((x) => { x.toast = { text: 'Step skipped', id: 2, action: { label: 'Undo', run: () => {} } }; })"); await pg.wait_for_timeout(200)
        ok(await visible(pg, "#toast"), "a toast with an action (Undo) still shows")
        await pg.evaluate("window.__msp.update((x) => { x.toast = null; })")
        ring = await pg.locator(".hyperbar .ring").inner_text()
        ok(await visible(pg, ".hyperbar .ring") and ring.strip().endswith("%"), f"progress shows alone as a ring ({ring.strip()})")
        ok(await pg.evaluate("document.activeElement && document.activeElement.classList.contains('hyper-exit')"), "focus moves to Exit Hyper Focus")
        box = await pg.locator(".layout>.panel").bounding_box()
        ok(abs((box["x"] + box["width"] / 2) - 720) < 24 and box["width"] <= 790, f"the step is centred ({round(box['x'])}..{round(box['x'] + box['width'])})")
        rb = await pg.locator(".hyperbar .ring").bounding_box(); eb = await pg.locator(".hyperbar .hyper-exit").bounding_box()
        ok(rb["x"] < 80 and eb["x"] + eb["width"] > 1360 and rb["y"] < 40, "ring top-left, Exit top-right")
        ok(box["y"] >= rb["y"] + rb["height"] - 4, "the step starts below the ring, nothing overlaps")
        await pg.screenshot(path=OUT + "on-electric-dark.png")
        cur = "(() => { const s = window.__msp.currentStage(window.__msp.app().paths[0]); return s ? s.id + '|' + s.title : ''; })()"
        t0 = await pg.evaluate(cur); t1 = t0
        for _ in range(14):
            await pg.evaluate(DRIVER); await pg.wait_for_timeout(300)
            t1 = await pg.evaluate(cur)
            if t1 and t1 != t0: break
        t0, t1 = t0.split("|")[-1], t1.split("|")[-1]
        ok(t1 != t0 and await pg.evaluate("document.body.classList.contains('hyper')"), f"stays on from step to step ({t0} → {t1})")
        await pg.evaluate("(() => { const r = document.documentElement; r.dataset.theme = 'elegant'; r.dataset.mode = 'light'; })()"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + "on-elegant-light.png")
        await pg.evaluate("(() => { const r = document.documentElement; r.dataset.theme = 'electric'; r.dataset.mode = 'dark'; })()")
        await pg.click(".hyperbar .hyper-exit"); await pg.wait_for_timeout(500)
        ok(not await pg.evaluate("document.body.classList.contains('hyper')"), "Exit turns it off")
        ok(await visible(pg, ".side-nav") and await visible(pg, ".topbar2") and await visible(pg, ".rail") and await visible(pg, ".side") and await visible(pg, ".ws-h"), "everything comes back")
        ok(not await visible(pg, ".hyperbar"), "the Hyper Focus bar goes away")
        ok(await pg.evaluate("document.activeElement && document.activeElement.classList.contains('hyper-btn')"), "focus returns to the Hyper Focus button")
        # the command palette
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(200)
        await pg.keyboard.type("hyper"); await pg.wait_for_timeout(200)
        await pg.keyboard.press("Enter"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("document.body.classList.contains('hyper')"), "the command palette turns it on")
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(200)
        await pg.keyboard.type("hyper"); await pg.wait_for_timeout(200)
        lab = await pg.locator(".palette .hit, .pal-hit, [role='option']").first.inner_text() if await pg.locator("[role='option']").count() else ""
        ok("Exit Hyper Focus" in lab, f"…and offers to exit while it's on ({lab.splitlines()[0] if lab else 'no option'})")
        await pg.keyboard.press("Enter"); await pg.wait_for_timeout(400)
        ok(not await pg.evaluate("document.body.classList.contains('hyper')"), "…and turns it off")
        # leaving the Study tab ends it
        await pg.click(".stagetop .hyper-btn"); await pg.wait_for_timeout(300)
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(200)
        await pg.keyboard.type("dashboard"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(500)
        ok(not await pg.evaluate("document.body.classList.contains('hyper')") and await visible(pg, ".side-nav"), "leaving the Study tab brings the app back")
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(500)
        ok(not await pg.evaluate("document.body.classList.contains('hyper')") and not await pg.evaluate("window.__msp.app ? false : false"), "coming back to the path opens in the normal layout")
        ok(not errs, "no errors" + (": " + "; ".join(errs[:3]) if errs else ""))
        # narrower screens: laptop and phone
        await pg.set_viewport_size({"width": 1100, "height": 800}); await pg.wait_for_timeout(300)
        await pg.click(".stagetop .hyper-btn"); await pg.wait_for_timeout(400)
        ok(not await visible(pg, ".cover-narrow") and not await visible(pg, ".side-nav"), "small laptop: progress card and icon sidebar hidden too")
        await pg.screenshot(path=OUT + "on-1100.png")
        await pg.click(".hyperbar .hyper-exit"); await pg.wait_for_timeout(300)
        ph, perrs = await boot(b, {"width": 390, "height": 844}, mobile=True)
        await ph.click(".stagetop .hyper-btn"); await ph.wait_for_timeout(500)
        ok(not await visible(ph, ".mtabs") and not await visible(ph, ".topbar2") and not await visible(ph, ".cover-narrow"), "phone: tab bar, top bar and progress card hidden")
        ok(await visible(ph, ".hyperbar .ring") and await visible(ph, ".hyperbar .hyper-exit"), "phone: ring and Exit showing")
        pb = await ph.locator(".layout>.panel").bounding_box(); hb = await ph.locator(".hyperbar").bounding_box()
        ok(pb["y"] >= hb["y"] + hb["height"] - 2, "phone: the step starts below the bar")
        await ph.screenshot(path=OUT + "phone-on.png")
        await ph.evaluate("window.scrollTo(0, 400)"); await ph.wait_for_timeout(200)
        await ph.screenshot(path=OUT + "phone-on-scrolled.png")
        await ph.click(".hyperbar .hyper-exit"); await ph.wait_for_timeout(400)
        ok(await visible(ph, ".mtabs") and await visible(ph, ".topbar2"), "phone: Exit brings the tabs back")
        ok(not perrs, "phone: no errors" + (": " + "; ".join(perrs[:3]) if perrs else ""))
        await b.close()
    print(f"\n{sum(res)}/{len(res)} passed")
asyncio.run(main())
