/* The Director loop: ask Opus for the next 1 to 3 steps and merge them into the path. */
import { isOpen } from "../core/path";
import type { Path, Stage } from "../core/types";
import { MIN, arr, similar, str } from "../core/util";
import { TYPE_CATS } from "../core/catalog";
import { runtime } from "../runtime/claude";
import { normStage } from "../stages/registry";
import { touch, update } from "../state/store";
import { askJSON, errMsg, isCancel } from "./opus";
import { directorPrompt, takesRequest, type PlanReason } from "./prompts";
import { normFill } from "../core/answers";
import type { RequestKind } from "../core/prefs";

export const Plan = {
  inflight: null as null | { pathId: string; ctl: AbortController; t0: number; reason: PlanReason },
  error: "", chars: 0,
};
export const planning = (p: Path) => !!Plan.inflight && Plan.inflight.pathId === p.id;

const stageKey = (s: Stage) => s.type + "|" + normFill(s.title).join(" ");
export const recentNotes = (p: Path) => p.stages.filter((s) => s.note).slice(-6).map((s) => s.note as string);
/* A note is shown once: never when an earlier step already said much the same. */
export function noteToShow(p: Path, st: Stage): string {
  if (!st.note) return "";
  if (st.requested) return st.note;
  const before = p.stages.slice(0, p.stages.indexOf(st)).filter((s) => s.note).slice(-4);
  return before.some((s) => similar(s.note as string, st.note as string)) ? "" : st.note;
}

export async function requestPlan(p: Path | null, reason: PlanReason = "after") {
  if (!p || p.phase === "complete") return;
  if (Plan.inflight) {
    // A request replaces an ordinary plan already on its way; it waits for any other kind to finish.
    const r0 = Plan.inflight.reason, replaces = reason === "request" && (r0 === "after" || r0 === "request");
    if (Plan.inflight.pathId === p.id && reason !== "back" && !replaces) return;
    Plan.inflight.ctl.abort();
  }
  if (runtime.status !== "ok") { Plan.error = errMsg({ code: "unavailable_here" }); update(); return; }
  const ctl = new AbortController(), seenAsked = p.askedNew.length;
  const req = takesRequest(p, reason) ? p.request : undefined;
  Plan.inflight = { pathId: p.id, ctl, t0: Date.now(), reason }; Plan.error = ""; Plan.chars = 0;
  update();
  try {
    const value = await askJSON<{ stages?: unknown; keepPlanned?: unknown; note?: unknown }>("director", directorPrompt(p, reason), {
      signal: ctl.signal, path: p, onText: (t) => { Plan.chars = t.length; update(); },
    });
    let stages = arr(value.stages).map((x) => normStage(p, x)).filter((s): s is Stage => !!s).slice(0, 4);
    if (!stages.length) throw { code: "incomplete" };
    const note = str(value.note);

    if (reason === "back") {
      // A welcome-back review goes in front of whatever was next; nothing else changes.
      if (p.back && p.back.pending) {
        stages = stages.filter((s) => s.type !== "break").slice(0, 3);
        if (!stages.length) throw { code: "incomplete" };
        for (const s of stages) { s.back = true; if (TYPE_CATS[s.type].includes("review")) s.category = "review"; }
        if (note) stages[0].note = note;
        const i = p.stages.findIndex(isOpen);
        p.stages.splice(i < 0 ? p.stages.length : i, 0, ...stages);
        p.back.pending = false; p.askedNew = p.askedNew.slice(seenAsked);
        touch(p);
      }
    } else {
      // A request comes next, so what was queued goes (except the app's own steps, the opening
      // diagnose steps and a welcome-back review, which stay in front of it).
      if (value.keepPlanned === false || req) p.stages = p.stages.filter((s) => s.status !== "planned" || s.origin === "app" || (req && (s.category === "diagnose" || s.back)));
      const lined = new Set(p.stages.filter(isOpen).map(stageKey));
      let breakLined = p.stages.some((s) => isOpen(s) && s.type === "break");
      stages = stages.filter((s) => {
        if (lined.has(stageKey(s))) return false;
        if (s.type === "break" && (breakLined || p.time.sinceBreakMs < 20 * MIN)) return false;
        lined.add(stageKey(s)); if (s.type === "break") breakLined = true;
        return true;
      });
      if (!stages.length && !p.stages.some(isOpen)) throw { code: "incomplete" };
      if (stages.length) {
        if (req) { stages[0].requested = true; stages[0].note = note || "Here's the step you asked for."; }
        else if (note && !recentNotes(p).some((n) => similar(n, note))) stages[0].note = note;
        if (p.phase === "review") for (const s of stages) s.reviewN = p.reviewN;
        p.stages.push(...stages);
      }
      p.askedNew = p.askedNew.slice(seenAsked);
      if (req && stages.length && p.request === req) p.request = undefined;
      touch(p);
    }
  } catch (e) {
    if (!isCancel(e) && (reason !== "back" || (p.back && p.back.pending))) Plan.error = errMsg(e);
  }
  if (Plan.inflight && Plan.inflight.ctl === ctl) Plan.inflight = null;
  update();
  // A request made while another kind of plan was running goes next.
  if (!ctl.signal.aborted && !Plan.error && !Plan.inflight && !req && reason !== "after" && p.request && takesRequest(p, "request")) requestPlan(p, "request");
}

/* "Ask for a step": what the very next step should be, once. */
export function makeRequest(p: Path, kind: RequestKind = "quiz", concepts?: string[]) {
  p.request = { kind, at: Date.now(), ...(concepts && concepts.length ? { concepts } : {}) };
  touch(p); requestPlan(p, "request");
}
export function cancelRequest(p: Path) {
  p.request = undefined;
  if (Plan.inflight && Plan.inflight.pathId === p.id && Plan.inflight.reason === "request") { Plan.inflight.ctl.abort(); Plan.inflight = null; }
  // Already prepared: take it out. The quiz had replaced what was queued, so plan the next step again.
  const had = p.stages.length;
  p.stages = p.stages.filter((s) => !(s.status === "planned" && s.requested));
  touch(p);
  if (p.stages.length < had && !p.stages.some((s) => s.status === "planned" && s.origin !== "app")) requestPlan(p, "after");
}
