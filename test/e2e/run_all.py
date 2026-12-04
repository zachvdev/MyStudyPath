# Runs every end-to-end suite against dist/index.html and sums the results.
#   python3 test/e2e/run_all.py            all suites
#   python3 test/e2e/run_all.py hyper menus   just those
import subprocess, sys, pathlib, re, time
HERE = pathlib.Path(__file__).parent
SUITES = ["tour", "features", "looks", "layout", "mind", "mindsel", "mindup", "mindbig", "voice", "hyper", "resume", "menus", "events"]
pick = sys.argv[1:] or SUITES
total_pass = total_fail = 0
for name in pick:
    t = time.time()
    r = subprocess.run([sys.executable, str(HERE / f"{name}.py")], capture_output=True, text=True)
    out = r.stdout + r.stderr
    p, f = len(re.findall(r"^PASS", out, re.M)), len(re.findall(r"^FAIL", out, re.M))
    errs = re.search(r"ERRORS (\d+)", out)
    if errs and int(errs.group(1)): f += int(errs.group(1))
    crashed = r.returncode != 0 or "Traceback" in out
    total_pass += p; total_fail += f + (1 if crashed else 0)
    status = "CRASHED" if crashed else ("ok" if not f else "FAILED")
    print(f"{name:9s} {p:3d} passed  {f:2d} failed  {status:7s} {time.time() - t:5.0f}s", flush=True)
    if f or crashed:
        for line in out.splitlines():
            if line.startswith("FAIL") or "Error" in line: print("    " + line)
print(f"\n{total_pass} passed, {total_fail} failed")
sys.exit(1 if total_fail else 0)
