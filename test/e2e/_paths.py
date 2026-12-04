# Shared locations for the end-to-end suites, relative to the repository.
#   ROOT      the repository root
#   HTML_URL  the built app (run `npm run build` first)
#   SHOTS     where suites save screenshots (test/shots, git-ignored)
#   CHROME    launch options: set CHROME_PATH to use an installed Chrome; otherwise Playwright's own Chromium
import os, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
HTML_URL = (ROOT / "dist" / "index.html").as_uri()
SHOTS = ROOT / "test" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
CHROME = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
