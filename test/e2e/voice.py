# Voice: the top-bar menu on every screen (pick a voice, speed, stop/replay); steps are read aloud;
# where Claude's voice or the mic isn't offered the menu says so; mics add each phrase once.
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _paths import ROOT, HTML_URL, SHOTS, CHROME
import asyncio
from playwright.async_api import async_playwright
HTML = HTML_URL
MOCK = open(ROOT / "test" / "mock.js").read()
OUT = str(SHOTS) + "/V-"
def ok(c, m): print(("PASS " if c else "FAIL ") + m)

async def boot(b, pre=""):
    pg = await (await b.new_context(viewport={"width": 1440, "height": 900})).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text else None)
    await pg.route("https://fonts.*/**", lambda r: r.abort())
    await pg.add_init_script(pre + "window.__mspTest=1;" + MOCK)
    await pg.goto(HTML); await pg.wait_for_timeout(700)
    await pg.evaluate("location.hash='#new'"); await pg.wait_for_timeout(200)
    await pg.fill("#paste", "Cell division basics for intro biology please")
    await pg.click("button:has-text('Build now')"); await pg.wait_for_timeout(1800)
    await pg.click("button:has-text('Start learning') >> nth=0"); await pg.wait_for_timeout(1500)
    return pg, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        pg, errs = await boot(b)
        # on every screen
        for h in ["#dashboard", "#insights", "#review", "#library"]:
            await pg.evaluate(f"location.hash='{h}'"); await pg.wait_for_timeout(250)
            ok(await pg.locator(".topbar2 .voice-btn").count() == 1, f"voice button in the top bar on {h}")
        pid = await pg.evaluate("window.__msp.app().paths[0].id")
        await pg.evaluate(f"location.hash='#path-{pid}'"); await pg.wait_for_timeout(600)
        await pg.click(".topbar2 .voice-btn"); await pg.wait_for_timeout(200)
        ok(await pg.locator(".voice-pop").count() == 1, "the voice menu opens")
        await pg.screenshot(path=OUT + "menu-off.png")
        n0 = await pg.evaluate("window.__spoken.length")
        await pg.click(".voice-pop .voice-seg button:has-text('Airy')"); await pg.wait_for_timeout(900)
        ok(await pg.evaluate("window.__msp.Voice.voice") == "airy", "picking a voice turns reading on")
        ok(await pg.evaluate("window.__spoken.length") > n0, f"the current step is read aloud ({await pg.evaluate('window.__spoken.length') - n0} readings)")
        speeds = await pg.locator(".voice-pop .voice-seg").nth(1).locator("button").all_inner_texts()
        ok([x.strip() for x in speeds] == ["0.85×", "1.00×", "1.15×", "1.30×"], f"speed choices appear once a voice is on: {' · '.join(x.strip() for x in speeds)}")
        await pg.click(".voice-pop .voice-seg button:has-text('1.15')"); await pg.wait_for_timeout(150)
        ok(await pg.evaluate("window.__msp.Voice.rate") == 1.15, "speed changes")
        ok(await pg.evaluate("window.__msp.Voice.t ? true : true") and await pg.locator(".voice-pop .voice-seg button[aria-checked='true']:has-text('1.15')").count() == 1, "the chosen speed is marked")
        ok(await pg.locator(".voice-pop button:has-text('Say this step again'), .voice-pop button:has-text('Stop talking')").count() == 1, "stop / say again on the study screen")
        await pg.screenshot(path=OUT + "menu-on.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        ok(await pg.locator(".voice-pop").count() == 0, "Escape closes the menu")
        lbl = await pg.inner_text(".topbar2 .voice-btn")
        ok("Airy" in lbl, f"the button shows the voice ({lbl.strip()})")
        # preferences mirrors it
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(400)
        ok(await pg.input_value("#vc") == "airy", "Preferences shows the same voice")
        # mic: dashboard assistant box, twice, each phrase once
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(400)
        mic = pg.locator(".assist-card .mic-btn")
        ok(await mic.count() == 1, "mic beside the dashboard assistant box")
        await pg.fill(".assist-card textarea", "Quiz me on")
        await mic.click(); await pg.wait_for_timeout(100)
        await pg.evaluate("window.__dict._say('mitosis')"); await pg.wait_for_timeout(100)
        await mic.click(); await pg.wait_for_timeout(100)
        await mic.click(); await pg.wait_for_timeout(100)
        await pg.evaluate("window.__dict._say('and meiosis')"); await pg.wait_for_timeout(100)
        await mic.click(); await pg.wait_for_timeout(100)
        v = await pg.input_value(".assist-card textarea")
        ok(v == "Quiz me on mitosis and meiosis", f"spoken words join what's typed, each once ({v!r})")
        ok(await pg.evaluate("window.__dict._listeners()") == 1, "listeners attached once, however often the mic is used")
        # assistant page and study chat have it too
        await pg.evaluate("location.hash='#assistant'"); await pg.wait_for_timeout(400)
        ok(await pg.locator(".achat-in .mic-btn").count() == 1, "mic on the assistant page")
        await pg.locator(".achat-in .mic-btn").click(); await pg.evaluate("window.__dict._say('plan my week')"); await pg.wait_for_timeout(100)
        await pg.locator(".achat-in .mic-btn").click()
        ok("plan my week" in await pg.input_value(".achat-in textarea"), "assistant page takes spoken words")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:6]]
        await pg.context.close()

        # no voice service, no mic: the menu says so instead of vanishing
        pg, errs = await boot(b, "window.__noTts = true; window.__noDict = true;")
        ok(await pg.locator(".topbar2 .voice-btn.off").count() == 1, "without Claude's voice the button stays, dimmed")
        await pg.click(".topbar2 .voice-btn"); await pg.wait_for_timeout(200)
        t = await pg.inner_text(".voice-pop")
        ok("isn't available" in t and "Chrome" in t, "the menu explains what's missing")
        await pg.screenshot(path=OUT + "menu-missing.png")
        await pg.keyboard.press("Escape")
        await pg.evaluate("location.hash='#dashboard'"); await pg.wait_for_timeout(300)
        ok(await pg.locator(".mic-btn").count() == 0, "no mic buttons where dictation isn't offered")
        await pg.evaluate("location.hash='#preferences'"); await pg.wait_for_timeout(300)
        ok("isn't available" in await pg.inner_text(".card2:has-text('Focus timer and voice')"), "Preferences explains it too")
        print("ERRORS", len(errs)); [print("  ", e) for e in errs[:6]]
        # saved speeds from before the change snap to the nearest new one; Preferences lists the same four
        pm, _ = await boot(b)
        ok(await pm.evaluate("window.__msp.Voice.rate") == 1.15, "with nothing saved, the speed is 1.15×")
        await pm.click(".topbar2 .voice-btn"); await pm.wait_for_timeout(200)
        await pm.click(".voice-pop .voice-seg button:has-text('Airy')"); await pm.wait_for_timeout(300)
        ok(await pm.locator(".voice-pop .voice-seg button[aria-checked='true']:has-text('1.15')").count() == 1, "1.15× shows as the chosen speed when a voice is turned on")
        await pm.click(".voice-pop .voice-seg button:has-text('1.00')"); await pm.wait_for_timeout(150)
        await pm.reload(); await pm.wait_for_timeout(800)
        ok(await pm.evaluate("window.__msp.Voice.rate") == 1, "picking 1.00× on purpose is remembered after a reload")
        await pm.context.close()
        for old, want in [(1.5, 1.3), (1.25, 1.3), (0.75, 0.85), (1, 1.15)]:
            pm, _ = await boot(b, f"if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('mystudypath.voice', JSON.stringify({{voice: 'airy', rate: {old}}})); sessionStorage.setItem('seeded', '1'); }}")
            got = await pm.evaluate("window.__msp.Voice.rate")
            ok(got == want, f"an older saved speed of {old}× becomes {got}×" + (" (the old default, not a choice)" if old == 1 else ""))
            if old == 1:
                await pm.evaluate("location.hash='#preferences'"); await pm.wait_for_timeout(400)
                opts = await pm.locator("#vr option").all_inner_texts()
                ok(opts == ["0.85×", "1.00×", "1.15×", "1.30×"], f"Preferences offers the same speeds: {' · '.join(opts)}")
            await pm.context.close()
        await b.close()
asyncio.run(main())
