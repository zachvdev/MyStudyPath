/* Small helpers about one path: its steps, mistakes and clock. */
import { level, meta, score } from "./model";
import type { Category, Concept, Miss, Path, Stage, StageType } from "./types";
import { CAT_NAME } from "./types";
import { DAY, MIN, rid, startOfDay } from "./util";

export const noLimit = (p: Path) => !p.hours;
export const conceptById = (p: Path, id: string): Concept | undefined => p.map.concepts.find((c) => c.id === id);
export const isOpen = (s: Stage) => s.status === "planned" || s.status === "active";

/* The step on screen: the one in progress, else the next one planned. */
export function currentStage(p: Path): Stage | null {
  return p.stages.find((s) => s.status === "active") || p.stages.find((s) => s.status === "planned") || null;
}
export function activate(p: Path, st: Stage): boolean {
  st.state ||= {};
  if (st.status === "planned") { st.status = "active"; st.startedAt = Date.now(); return true; }
  if (!st.startedAt) st.startedAt = Date.now();
  return false;
}

/* A step the app adds on its own (intro, clarifying questions, a break). */
export function appStage(type: StageType, category: Category, title: string, why: string, content: unknown): Stage {
  return { id: rid("st"), type, category, title, why, say: "", concepts: [], minutes: 2, content, state: {}, status: "planned", origin: "app", createdAt: Date.now() };
}

export function addMiss(p: Path, m: { q: string; a: string; why?: string; concepts?: string[]; yours?: string; kind?: Miss["kind"]; pre?: boolean }) {
  if (!m.q || !m.a) return;
  if (p.misses.some((x) => !x.fixed && x.q === m.q && x.a === m.a)) return;
  const miss: Miss = { id: rid("m"), q: m.q, a: m.a, why: m.why || "", concepts: m.concepts || [], at: Date.now(), fixed: false, kind: m.kind || "answer", pre: !!m.pre, ...(m.yours ? { yours: m.yours } : {}) };
  p.misses.push(miss);
  if (p.misses.length > 80) p.misses = p.misses.slice(-80);
}
/* A mistake on the pre-quiz (or pre-essay) is about something they haven't been taught yet, so it
   waits off the Fix list until every concept it's about has been taught or tested. Asking them to
   explain an answer they've never been taught only frustrates them. */
export const fixReady = (p: Path, m: Miss) => !m.pre || m.concepts.every((id) => { const x = meta(p, id); return !!(x.taught || x.tested); });
export const openMisses = (p: Path) => p.misses.filter((m) => !m.fixed && fixReady(p, m));

/* Tests come in two kinds. A checkpoint tests one section (one layer) right after it's learned;
   the final test covers everything. Both make concepts Solid; only the final test (or a retest
   in bonus rounds) can finish the path. Older saved tests have no scope and count as final. */
export const isCheckpoint = (s: Stage) => s.category === "test" && (s.scope === "checkpoint" || (!!s.content && s.content.scope === "checkpoint"));
export const isFinalTest = (s: Stage) => s.category === "test" && !isCheckpoint(s);
/* Has the final test been taken? Once it has, the path is past "learning" for good. */
export const tested = (p: Path) => p.phase !== "learning" || p.stages.some((s) => isFinalTest(s) && s.status === "done");
/* The final test, or a bonus-round retest: a step whose result can finish the path. */
export const decidesPath = (p: Path, s: Stage | null | undefined) => !!s && s.category === "test" && (p.phase === "learning" || p.phase === "bonus") && (p.phase === "bonus" || isFinalTest(s));
/* Shown (and read aloud) at the top of every "what do you already know" step. */
export const PRE_LEAD = "You're not expected to know this yet, but it's good to guess!";
export function preNote(s: Stage): string {
  if (s.category !== "diagnose") return "";
  const what = s.type === "quiz" ? "This pre-quiz" : s.type === "explain" ? "This pre-essay" : "This step";
  return `${PRE_LEAD} ${what} shows what you already know, and it gives you a first look at the material.`;
}
export const catLabel = (s: Stage) => (isCheckpoint(s) ? "Checkpoint" : CAT_NAME[s.category]);

/* For each section: how much is taught and Solid, and whether it has been tested: at least half
   of its concepts have been on a test. That's read from the concepts themselves, so it holds up
   after old steps are trimmed from the saved path. */
export interface SectionStatus { id: string; name: string; concepts: string[]; taught: number; solid: number; checked: boolean }
export function sectionStatus(p: Path): SectionStatus[] {
  return p.map.sections.map((sec) => {
    const ids = p.map.concepts.filter((c) => c.section === sec.id).map((c) => c.id);
    const checked = ids.length > 0 && ids.filter((id) => !!meta(p, id).tested).length * 2 >= ids.length;
    return { id: sec.id, name: sec.name, concepts: ids, taught: ids.filter((id) => meta(p, id).taught).length, solid: ids.filter((id) => level(p, id) === "solid").length, checked };
  });
}
export const nextCheckpoint = (p: Path) => sectionStatus(p).find((s) => !s.checked) || null;
export const learnedSomething = (p: Path) => p.map.concepts.some((c) => score(p, c.id).n > 0 || !!meta(p, c.id).taught);
export const backOpen = (p: Path) => p.stages.some((s) => s.back && isOpen(s));

/* When the student last did anything here. Saved with the path, so it survives the computer being off. */
export function lastActive(p: Path): number {
  if (p.time.lastActiveAt) return p.time.lastActiveAt;
  let t = p.createdAt || 0;
  for (const s of p.stages) t = Math.max(t, s.doneAt || 0, s.startedAt || 0);
  for (const e of p.log) t = Math.max(t, e.t);
  return t;
}

/* Spaced reviews after finishing: day 1, 3 and 7. */
export const makeReviews = (days: number[], now = Date.now()) => days.map((n) => ({ n, due: startOfDay(now) + n * DAY }));
export const reviewName = (n: number) => `Day ${n} review`;
export const dueReview = (p: Path, now = Date.now()) => (p.phase === "complete" ? p.reviews.find((r) => !r.doneAt && now >= r.due) || null : null);
export const nextReview = (p: Path) => p.reviews.find((r) => !r.doneAt) || null;

/* Time away: 20+ minutes is a break, 6+ hours earns a quick review, a day or more an extended one. */
export const AWAY = { breakMs: 20 * MIN, quickMs: 6 * 60 * MIN, longMs: DAY };
export function awayKind(p: Path, now = Date.now()): "quick" | "long" | null {
  if (p.back) return p.back.kind;
  const gap = now - lastActive(p);
  if (gap < AWAY.quickMs || (p.phase !== "learning" && p.phase !== "bonus") || !learnedSomething(p)) return null;
  return gap >= AWAY.longMs ? "long" : "quick";
}

export const PHASE_NAME = (p: Path) => p.blueprint ? "Blueprint" : ({ learning: "Learning", bonus: "Bonus rounds", complete: "Complete", review: p.reviewN ? reviewName(p.reviewN) : "Review" })[p.phase];
