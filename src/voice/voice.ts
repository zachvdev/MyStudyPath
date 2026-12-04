/* Voice: when the student picks a voice in the top bar, Claude's voice says what each step
   is, reads the questions and options on screen, and says whether an answer was right.
   Off by default. Claude voices only (the platform's tts); no device voices.
   What it says comes from each step's narrate(), keyed by what's on screen, so a re-render
   never makes it repeat itself. The line being spoken is highlighted: [data-say] elements. */
import { TYPE_NAME } from "../core/catalog";
import { currentStage, isCheckpoint, preNote } from "../core/path";
import type { Path, Stage } from "../core/types";
import { fmtGap, plural } from "../core/util";
import { useCapability } from "../runtime/claude";
import { stageDef, type Line, type Script } from "../stages/registry";
import { app, currentPath, toast, update } from "../state/store";
import { sayText, sentence } from "./speech";

export const RATES = [0.85, 1, 1.15, 1.3];
export const DEFAULT_RATE = 1.15;
const KNOWN = ["buttery", "airy", "glassy", "rounded"];
const PREF = "mystudypath.voice";

export const Voice = {
  t: null as any, ready: false, voices: KNOWN.slice(), voice: "off", rate: DEFAULT_RATE, rateSet: false, speaking: false, state: "idle", userStopAt: 0,
  lastKey: "", introduced: new Set<string>(), lines: [] as (Line & { id: string })[], retry: false,
};
try {
  const v = JSON.parse(localStorage.getItem(PREF) || "{}");
  if (typeof v.voice === "string") Voice.voice = v.voice;
  // A speed the student picked is kept (snapped to the nearest offered one). Before "rateSet" was
  // saved, the speed was stored with every voice change, so 1 there was the old default, not a choice.
  const picked = typeof v.rate === "number" && (v.rateSet === true || (v.rateSet === undefined && v.rate !== 1));
  if (picked) { Voice.rate = RATES.reduce((a, b) => (Math.abs(b - v.rate) < Math.abs(a - v.rate) ? b : a)); Voice.rateSet = true; }
} catch { /* no saved choice */ }
const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify({ voice: Voice.voice, rate: Voice.rate, rateSet: Voice.rateSet })); } catch { /* ignore */ } };
export const voiceOn = () => Voice.voice !== "off" && !!Voice.t;
export const voiceName = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

export async function initVoice() {
  Voice.t = await useCapability("tts");
  if (Voice.t) {
    try { Voice.t.onState(({ state }: { state: string }) => { Voice.state = state; Voice.speaking = state !== "idle"; if (state === "idle") mark(null); update(); }); } catch { /* ignore */ }
    try { Voice.t.onLine(({ id }: { id: string }) => mark(id)); } catch { /* ignore */ }
    try { const names = await Voice.t.voices(); if (Array.isArray(names) && names.length) Voice.voices = names.map(String); } catch { /* keep the known four */ }
  }
  if (Voice.voice !== "off" && (!Voice.t || !Voice.voices.includes(Voice.voice))) Voice.voice = "off";
  Voice.ready = true;
  update();
  // Speaking needs a click first. If a reading was refused for that reason only, try once more after
  // the next click or key, once whatever that click changed is on screen (not at the press, which
  // would read the old screen).
  const again = () => { if (Voice.retry) { Voice.retry = false; Voice.lastKey = ""; narrate(false); } };
  document.addEventListener("click", again);
  document.addEventListener("keyup", again);
}

export function setVoice(v: string) {
  const was = voiceOn();
  Voice.voice = v; savePref();
  if (!voiceOn()) { stopVoice(); update(); return; }
  Voice.lastKey = "";
  if (was) stopVoice(false);
  update();
  setTimeout(() => narrate(false), 0);
}
export function setRate(r: number) {
  Voice.rate = r; Voice.rateSet = true; savePref();
  try { Voice.t?.setRate?.(r)?.catch?.(() => {}); } catch { /* ignore */ }
  update();
}
/* Two kinds of stop. The student's (the Stop button) means "be quiet": nothing more is said until the
   screen changes or they press "Say it again". The app's own (the screen changed, so the old reading
   no longer fits) only clears the way for the new screen's reading, which must still be said. */
export function stopVoice(byStudent = true) {
  if (byStudent) Voice.userStopAt = Date.now();
  try { Voice.t?.stop()?.catch?.(() => {}); } catch { /* ignore */ }
  Voice.speaking = false; Voice.state = "idle"; mark(null); update();
}

function mark(id: string | null) {
  document.querySelectorAll(".saying").forEach((e) => e.classList.remove("saying"));
  const line = id != null ? Voice.lines.find((l) => l.id === id) : null;
  if (!line || !line.say) return;
  const els = document.querySelectorAll(`[data-say="${line.say}"]`);
  if (line.i == null) els.forEach((e) => e.classList.add("saying"));
  else els[line.i]?.classList.add("saying");
}

/* Speaking. Each narration gets a number; anything an older one reports afterwards is ignored. */
let seq = 0, gen = 0;
async function speak(lines: Line[], introFor: string | null, tries = 2): Promise<void> {
  const my = ++gen, started = Date.now();
  Voice.lines = lines.map((l) => ({ ...l, id: "v" + ++seq }));
  if (!Voice.t) return;
  Voice.retry = false;                                      // this reading supersedes any pending retry
  try {
    // No stop() first: a new reading replaces the old one by itself, and a stop sent now could
    // reach the platform after this reading has begun and end it instead.
    await Voice.t.speak(Voice.lines.map((l) => ({ text: l.text.slice(0, 1900), voice: Voice.voice, rate: Voice.rate, id: l.id })));
  } catch (e: any) {
    if (my !== gen) return;                                  // a newer narration took over
    const code = e && e.code, reason = e && e.reason;
    // Cut off by a stop the student didn't make (the app's own, sent when the screen changed, arriving
    // late): this screen's reading still needs saying, so say it again, once.
    if (code === "stopped" && (reason === "stopped" || !reason) && Voice.userStopAt < started && tries > 1) {
      setTimeout(() => { if (my === gen && voiceOn()) speak(lines, introFor, tries - 1); }, 250);
      return;
    }
    // Ended on purpose: the student's Stop or Escape, the platform's Stop, a newer reading, a pause
    // left too long, the view hidden. Stay quiet until the screen changes or they press "Say it again".
    if (code === "stopped" || code === "viewer_stopped" || code === "replaced") return;
    if (code === "not_granted") { Voice.voice = "off"; savePref(); toast("Voice is turned off for this page."); update(); return; }
    if (code === "busy" && tries > 1) { setTimeout(() => { if (my === gen) speak(lines, introFor, tries - 1); }, 400); return; }
    if (code === "no_gesture") {                             // nothing heard yet: try once more after their next click or key
      if (introFor) Voice.introduced.delete(introFor);
      Voice.lastKey = ""; Voice.retry = true;
    }
    // Anything else (rate limits, a service hiccup): stay quiet. "Say it again" is right there.
  }
}

const CAT_SAY: Record<string, string> = {
  start: "", diagnose: "Let's see what you already know.", teach: "Time to learn something new.", practice: "Let's practice.",
  apply: "Let's put it to use.", connect: "Let's connect some ideas.", fix: "Let's fix a few earlier mistakes.", rest: "Break time.",
  test: "Test time. Do your best. The chat sits this one out.", review: "Review time.",
};
function intro(p: Path, st: Stage): string {
  if (st.type === "clarify") return "Before we start, a few quick questions.";
  if (st.type === "intro") return `Here's your study path for ${sayText(p.title)}. Each step is picked as you go. Press Let's go when you're ready.`;
  if (st.say) return sentence(st.say);
  if (isCheckpoint(st)) return `Checkpoint time: a short test on what you just learned. ${sentence(st.title)}`;
  return `${CAT_SAY[st.category] || ""} ${/\?$/.test(st.title) ? "" : sentence(st.title || TYPE_NAME[st.type])}`.replace(/\s+/g, " ").trim();
}

/* What's on screen right now: a key that changes when the screen does, and the lines to say. */
function screenScript(): Script | null {
  const s = app(), p = currentPath();
  if (!p || s.view !== "path" || s.pathTab !== "study" || p.blueprint || s.ui.mind) return null;
  if (p.back && p.back.pending) return { key: "back:" + p.back.at, lines: [{ text: `Welcome back. It's been ${fmtGap(p.back.gapMs)}, so let's start with ${p.back.kind === "quick" ? "a quick review" : "a longer review"} while it gets ready.`, say: "title" }] };
  if (p.phase === "complete") return { key: "done:" + p.id, lines: [{ text: "You did it. Every concept on this path is solid. Your next review will come back to anything that starts to fade.", say: "verdict" }] };
  const st = currentStage(p);
  if (!st || st.status !== "active") return null;
  const body = stageDef(st.type).narrate(st, p);
  if (!body) return null;
  const lines: Line[] = [];
  if (!Voice.introduced.has(st.id)) { const t = intro(p, st); if (t) lines.push({ text: t, say: "title" }); if (preNote(st)) lines.push({ text: preNote(st), say: "prenote" }); }
  return { key: body.key, lines: lines.concat(body.lines).filter((l) => l.text) };
}
/* Called after every render. The voice only talks about what's on screen now:
   - When the screen changes, whatever it was saying stops (it belonged to the old screen).
   - It waits until the screen has settled (no change for SETTLE_MS) before it starts, then reads
     the screen as it is at that moment, so a step that's still loading is never read early. */
const SETTLE_MS = 450;
let timer = 0;
export function narrate(force: boolean) {
  if (!voiceOn()) return;
  const sc = screenScript(), key = sc ? sc.key : "";
  if (!force && key === Voice.lastKey) return;
  if (key !== Voice.lastKey) { gen++; if (Voice.speaking) stopVoice(false); }
  Voice.lastKey = key;
  clearTimeout(timer);
  if (sc) timer = window.setTimeout(sayNow, force ? 0 : SETTLE_MS);
}
function sayNow() {
  if (!voiceOn()) return;
  const sc = screenScript();
  if (!sc || sc.key !== Voice.lastKey) return;   // it changed while settling; the next render schedules it
  const p = currentPath(), st = p && currentStage(p);
  const intro = st && !Voice.introduced.has(st.id) && sc.lines.length ? st.id : null;
  if (intro) Voice.introduced.add(intro);
  if (sc.lines.length) speak(sc.lines, intro);
}
export const breakLine = (minutes: number, suggestion: string): Line => ({ text: `Take ${plural(minutes || 5, "minute")}. ${suggestion ? sentence(suggestion) : "Stand up, stretch, and get some water."} I'll be here when you're back.`, say: "title" });
