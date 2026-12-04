/* Moving through the app and through a path: finishing steps, phases (learning, bonus,
   complete, review), breaks, welcome-back reviews after time away, opening views, and the
   library (courses, renaming, moving, deleting). */
import { Chat, chatStepDone } from "./ai/chat";
import { requestMind } from "./ai/mind";
import { Plan, planning, requestPlan } from "./ai/planner";
import { dayKey, logStep, logTime } from "./core/activity";
import { cardsFromStage } from "./core/cardsync";
import { Courses, newCourse } from "./core/courses";
import { markMindSeen, mindTotal } from "./core/mind";
import { allSolid, counts, markTaught, progressPct } from "./core/model";
import { markShown } from "./core/seen";
import { diagramSource } from "./ai/vistext";
import { AWAY, appStage, backOpen, currentStage, decidesPath, isOpen, lastActive, learnedSomething, makeReviews, reviewName } from "./core/path";
import { forgetPath } from "./core/planner";
import { Cfg, pathSettings } from "./core/settings";
import { dropDeck } from "./core/srs";
import type { Path, Stage } from "./core/types";
import { MIN, clamp, plural } from "./core/util";
import { Storage } from "./runtime/storage";
import { app, currentPath, toast, touch, update, type PathTab, type View } from "./state/store";
import { saveSettings } from "./state/data";
import { setView } from "./router";
import { toTop } from "./ui/dom";

export interface StageResult { summary?: string; score?: number | null; skipped?: boolean }

/* What a step showed besides its own text: its diagrams' words, and the mistakes a fix step went through. */
function shownExtra(p: Path, st: Stage): string[] {
  const out: string[] = [];
  const vis = st.state && st.state.vis;
  if (vis && typeof vis === "object") for (const v of Object.values(vis) as { html?: string }[]) if (v && v.html) out.push(diagramSource(v.html));
  if (st.type === "fixit" && st.state && Array.isArray(st.state.ids)) for (const id of st.state.ids) { const m = p.misses.find((x) => x.id === id); if (m) out.push(m.q, m.a, m.why); }
  return out;
}
/* Today's mastery snapshot (one per day, the latest wins), for the growth chart. */
export function snapshot(p: Path) {
  const c = counts(p), d = dayKey(), snap = { d, pct: progressPct(p), s: c.solid, l: c.learning, sh: c.shaky };
  p.history ||= [];
  const last = p.history[p.history.length - 1];
  if (last && last.d === d) p.history[p.history.length - 1] = snap; else p.history.push(snap);
}

export function completeStage(p: Path, st: Stage, res: StageResult = {}) {
  const now = Date.now();
  st.status = res.skipped ? "skipped" : "done"; st.doneAt = now;
  st.summary = res.summary || ""; st.score = res.score == null ? undefined : res.score;
  const dt = Math.min(now - (st.startedAt || now), 40 * MIN);
  p.time.totalMs += dt;
  p.time.sinceBreakMs = st.type === "break" ? 0 : p.time.sinceBreakMs + dt;
  p.time.lastActiveAt = now;
  if (st.type !== "break") { logTime(p.id, dt, now); if (!res.skipped) logStep(st.type, dt, st.score); }
  if (!res.skipped && st.category === "teach") markTaught(p, st.concepts);
  if (!res.skipped) { markShown(p, st, shownExtra(p, st)); cardsFromStage(p, st); }

  // The final test (or a retest in bonus rounds) decides whether the path is done. A checkpoint doesn't.
  if (!res.skipped && decidesPath(p, st)) {
    if (allSolid(p)) {
      p.phase = "complete"; p.reviews = makeReviews(Cfg.s.reviewDays, now);
      p.stages = p.stages.filter((s) => s.status !== "planned");
      toast(`Path complete: every concept is solid`);
    } else p.phase = "bonus";
  }
  if (p.phase === "review" && st.reviewN && !p.stages.some((s) => s.reviewN === st.reviewN && isOpen(s))) {
    const r = p.reviews.find((x) => x.n === st.reviewN); if (r) r.doneAt = now;
    p.phase = "complete"; p.reviewN = 0;
    toast(`${reviewName(st.reviewN)} done`);
  }
  const grown = mindTotal(p);
  if (p.mindLast != null && grown > p.mindLast) toast(`Your mind map grew: ${plural(grown - p.mindLast, "new item")}`);
  p.mindLast = grown;
  if (st.back && p.back && !backOpen(p)) { p.back = undefined; toast("Review done. Back to where you left off."); }
  chatStepDone(p);
  snapshot(p);

  // Break guardrail: after the session length the student chose for this path.
  const next = currentStage(p), limit = pathSettings(p).sessionMin * MIN;
  if (p.phase !== "complete" && p.phase !== "review" && p.time.sinceBreakMs >= limit && (!next || next.type !== "break")) {
    const brk = appStage("break", "rest", "Time for a break", `You've worked ${Math.round(p.time.sinceBreakMs / MIN)} minutes straight. A short break helps it stick.`, { minutes: limit >= 50 * MIN ? 10 : 5, suggestion: "Stand up, get water, look at something far away." });
    p.stages.splice(next ? p.stages.indexOf(next) : p.stages.length, 0, brk);
  }
  touch(p);

  // Keep a step or two planned ahead; re-plan early after a weak result.
  const ahead = p.stages.filter((s) => s.status === "planned" && s.origin === "director").length;
  const weak = st.score != null && st.score < 0.5 && !res.skipped;
  if ((p.phase === "learning" || p.phase === "bonus") && (ahead <= 1 || (weak && ahead <= 3))) requestPlan(p, "after");
  if (p.phase === "review" && !currentStage(p)) requestPlan(p, "review");
  toTop();
}

export function skipStage(p: Path, st: Stage) {
  toast("Skipped. Your next step will take that into account.");
  completeStage(p, st, { skipped: true, summary: "skipped" });
}

export function startReview(p: Path, n: number) {
  const r = p.reviews.find((x) => x.n === n); if (!r) return;
  p.phase = "review"; p.reviewN = n;
  touch(p); requestPlan(p, "review");
  openPath(p.id, "study");
}

/* Coming back after time away. Any real gap was a rest: the break clock resets and
   waiting breaks are dropped. After 6+ hours (quick) or a day (extended), a review
   goes first; the step that was in progress is set aside with its answers kept. */
export function checkReturn(p: Path): boolean {
  const now = Date.now(), last = lastActive(p), gap = last ? now - last : 0;
  p.time.lastActiveAt = now;
  if (gap < AWAY.breakMs) return false;
  p.time.sinceBreakMs = 0;
  let cur = p.stages.find((s) => s.status === "active") || null;
  if (cur && cur.type === "break") { cur.status = "done"; cur.doneAt = now; cur.summary = "Took a longer break"; cur = null; }
  p.stages = p.stages.filter((s) => !(s.status === "planned" && s.type === "break"));
  const spent = cur && cur.startedAt ? clamp(last - cur.startedAt, 0, 40 * MIN) : 0;
  let started = false;
  if (gap >= AWAY.quickMs && (p.phase === "learning" || p.phase === "bonus") && learnedSomething(p) && !backOpen(p)) {
    if (cur) { p.time.totalMs += spent; logTime(p.id, spent, last); cur.status = "planned"; cur.startedAt = undefined; }
    p.back = { kind: gap >= AWAY.longMs ? "long" : "quick", gapMs: gap, from: last, at: now, pending: true };
    Plan.error = "";
    requestPlan(p, "back"); started = true;
  } else if (cur && cur.startedAt) cur.startedAt = now - spent;
  touch(p);
  return started;
}
export function skipBack(p: Path) {
  if (planning(p) && Plan.inflight) Plan.inflight.ctl.abort();
  p.back = undefined; Plan.error = "";
  touch(p); toTop();
}

/* Any tap or key on a path's study screen counts as activity. After a long gap the first tap
   would land on a screen that's about to change, so it's swallowed and the welcome-back shows instead. */
let savedAt = 0, swallowAt = 0;
function markActive(): boolean {
  const s = app(), p = currentPath();
  if (!p || s.view !== "path" || s.pathTab !== "study" || s.boot !== "ready" || p.blueprint) return false;
  const now = Date.now();
  if (now - lastActive(p) >= AWAY.breakMs) {
    const before = currentStage(p), started = checkReturn(p);
    savedAt = now;
    const changed = started || currentStage(p) !== before;
    if (changed) toTop();
    return changed;
  }
  p.time.lastActiveAt = now;
  if (now - savedAt > MIN) { savedAt = now; Storage.save(p); }
  return false;
}
export function watchActivity() {
  const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); swallowAt = Date.now(); };
  document.addEventListener("pointerdown", (e) => { if (markActive()) swallow(e); }, true);
  document.addEventListener("keydown", (e) => { if (markActive()) swallow(e); }, true);
  document.addEventListener("click", (e) => { if (swallowAt && Date.now() - swallowAt < 1500) { swallowAt = 0; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") markActive(); });
  window.addEventListener("focus", () => markActive());
}

/* ---- navigation ---- */
export function go(view: View) {
  if (view === "path") return;
  setView(view, (s) => { if (view !== "course") s.courseId = null; s.ui.concept = null; });
}
export const goHome = () => go("dashboard");
export const goNew = (course?: string) => { if (course != null) app().ingest.course = course; setView(app().build ? "build" : "new"); };
export function openCourse(id: string) { setView("course", (s) => { s.courseId = id; }); }
/* When each path was last opened on this device, so the sidebar's Resume follows you even before
   you answer anything. The path you were last in is the later of that and its last saved change. */
const OPENED = "mystudypath.opened";
const opened: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(OPENED) || "{}") || {}; } catch { return {}; } })();
function markOpened(id: string) { opened[id] = Date.now(); try { localStorage.setItem(OPENED, JSON.stringify(opened)); } catch { /* ignore */ } }
export const lastPath = (paths: Path[]): Path | null => {
  const at = (p: Path) => Math.max(p.updatedAt || 0, opened[p.id] || 0);
  return paths.reduce<Path | null>((a, p) => (!p.archived && (!a || at(p) > at(a)) ? p : a), null);
};

export function openPath(id: string, tab?: PathTab) {
  const s = app(), p = s.paths.find((x) => x.id === id); if (!p) return go("library");
  markOpened(p.id);
  if (!planning(p)) Plan.error = "";
  const changed = s.pathId !== p.id;
  setView("path", (x) => { x.pathId = p.id; x.ui.mind = null; x.ui.concept = null; if (tab) x.pathTab = tab; else if (changed) x.pathTab = "study"; });
  if (p.blueprint) return;
  checkReturn(p);
  requestMind(p);
  if (!currentStage(p) && p.phase !== "complete" && !p.back) requestPlan(p, p.phase === "review" ? "review" : "after");
}
export function setPathTab(tab: PathTab) { update((s) => { s.pathTab = tab; s.ui.concept = null; }); toTop(); }
export function showConcepts(on: boolean) { setPathTab(on ? "concepts" : "study"); }
/* Hyper Focus: everything but the current step steps away. Focus lands on the control that
   brings it back (Exit on the way in, the Hyper Focus button on the way out). */
export function setHyper(on: boolean) {
  update((s) => { s.ui.hyper = on; s.ui.nav = false; });
  requestAnimationFrame(() => document.querySelector<HTMLElement>(on ? ".hyperbar .hyper-exit" : ".stagetop .hyper-btn")?.focus());
}
export function openConcept(pathId: string, id: string) { update((s) => { s.ui.concept = { pathId, id }; }); }
export function openMind() { const p = currentPath(); if (!p) return; requestMind(p); update((s) => { s.ui.mind = { tab: 0, sel: null, view: null }; }); }
export function closeMind() { const p = currentPath(); if (p) { markMindSeen(p); touch(p); } update((s) => { s.ui.mind = null; }); }

/* ---- the library ---- */
export function renamePath(id: string, title: string) {
  const p = app().paths.find((x) => x.id === id), t = title.trim().slice(0, 120);
  app().ui.dialog = null;
  if (p && t && t !== p.title) { p.title = t; touch(p); } else update();
}
export function createCourse(name: string, over: Parameters<typeof newCourse>[1] = {}): string | null {
  const n = name.trim(); if (!n) return null;
  const c = newCourse(n, over);
  Courses.list = [...Courses.list, c]; saveSettings();
  return c.id;
}
export function updateCourse(id: string, patch: Partial<(typeof Courses.list)[number]>) {
  Courses.list = Courses.list.map((c) => (c.id === id ? { ...c, ...patch } : c)); saveSettings();
}
/* Deleting a course keeps its paths: they move back to the library without a course. */
export function deleteCourse(id: string) {
  const s = app();
  for (const p of s.paths) if (p.course === id) { delete p.course; Storage.save(p); }
  Courses.list = Courses.list.filter((c) => c.id !== id); saveSettings();
  update((x) => { x.ui.dialog = null; });
  if (s.view === "course" && s.courseId === id) go("library");
  toast("Course deleted. Its paths are still in your library.");
}
/* Moving a path doesn't change when it was last studied, so list order stays the same. */
export function movePath(id: string, course: string | null) {
  const p = app().paths.find((x) => x.id === id); if (!p) return;
  if (course) p.course = course; else delete p.course;
  Storage.save(p); update((s) => { s.ui.dialog = null; });
}
export function archivePath(id: string, on: boolean) {
  const p = app().paths.find((x) => x.id === id); if (!p) return;
  if (on) p.archived = true; else delete p.archived;
  Storage.save(p); update(); toast(on ? "Archived. Find it under Archived in your library." : "Back in your library");
}
export async function deletePath(id: string) {
  const s = app();
  if (Plan.inflight && Plan.inflight.pathId === id) { Plan.inflight.ctl.abort(); Plan.inflight = null; }
  if (Chat.pathId === id) { Chat.ctl?.abort(); Chat.pathId = null; }
  update((x) => { x.paths = x.paths.filter((p) => p.id !== id); x.ui.dialog = null; });
  dropDeck(id); forgetPath(id);
  if (s.view === "path" && s.pathId === id) go("library");
  await Storage.remove(id); toast("Path deleted");
}
