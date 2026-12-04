/* The student model.

   Every answer, card, drawing or explanation becomes one Evidence entry in
   path.log. Each concept's score is computed by replaying that log, so
   changing the rules below re-scores all past work correctly.

   For each concept:
     m          strength, 0..1 (starts at 0.15)
     stability  how many days a memory lasts; grows when a concept is
                recalled correctly after a real gap (spacing), shrinks on a miss
   Forgetting: strength fades between pieces of evidence, down to 60% of its
   value, at a speed set by stability. "Solid" needs a passed test AND
   strength (after fading) of at least 0.5, so a concept can slip back. */
import type { Evidence, Level, Path } from "./types";
import { DAY, clamp } from "./util";
import { Hooks } from "./hooks";

export interface Score {
  m: number; n: number; right: number; wrong: number; guessed: number;
  lastAt: number; stability: number; fails: Record<string, number>;
}
const fresh = (): Score => ({ m: 0.15, n: 0, right: 0, wrong: 0, guessed: 0, lastAt: 0, stability: 1, fails: {} });

/* How strongly each kind of answer counts. The harder it is to fake, the more it counts. */
export const WEIGHT = {
  mc: 0.6, tf: 0.45, fill: 0.85, reading: 0.6, explore: 0.6, flashcards: 0.7, order: 0.6, match: 0.6, sort: 0.6,
  explain: 1, connect: 0.7, synthesis: 1, draw: 1, blank: 1, fixitOk: 0.5, fixitNo: 0.4, testBoost: 1.4,
} as const;

export const retention = (days: number, stability: number) => 0.6 + 0.4 * Math.exp(-Math.max(0, days) / Math.max(0.25, stability));

function apply(s: Score, e: Evidence) {
  let o = e.g ? Math.min(e.o, 0.5) : e.o;
  if (s.n) {
    const gap = (e.t - s.lastAt) / DAY;
    s.m *= retention(gap, s.stability);
    if (o >= 0.75 && gap >= s.stability * 0.5) s.stability = Math.min(60, s.stability * (1.6 + o));
    else if (o < 0.5) s.stability = Math.max(0.5, s.stability * 0.6);
  }
  const a = (s.n ? 0.5 : 0.7) * e.w;
  s.m = clamp(s.m + a * (o - s.m), 0, 1);
  s.n++; s.lastAt = e.t;
  if (o >= 0.99) s.right++; else if (o <= 0.01) s.wrong++;
  if (e.g) s.guessed++;
  if (o < 0.5) s.fails[e.k] = (s.fails[e.k] || 0) + 1;
}

/* Replays are cached per path and only redone when the log changes. */
const cache = new WeakMap<Path, { len: number; first: number; scores: Map<string, Score> }>();
function scores(p: Path): Map<string, Score> {
  const first = p.log.length ? p.log[0].t : 0;
  const hit = cache.get(p);
  if (hit && hit.len === p.log.length && hit.first === first) return hit.scores;
  const map = new Map<string, Score>();
  for (const [cid, s] of Object.entries(p.base?.scores || {})) map.set(cid, { ...s, fails: { ...s.fails } });
  for (const e of p.log) for (const cid of e.c) { let s = map.get(cid); if (!s) { s = fresh(); map.set(cid, s); } apply(s, e); }
  cache.set(p, { len: p.log.length, first, scores: map });
  return map;
}

export const score = (p: Path, cid: string): Score => scores(p).get(cid) || fresh();
export function strength(p: Path, cid: string, now = Date.now()): number {
  const s = score(p, cid);
  return s.n ? s.m * retention((now - s.lastAt) / DAY, s.stability) : s.m;
}

export function addEvidence(p: Path, cids: string[], o: number, w: number, kind: string, opt: { guessed?: boolean } = {}) {
  const ids = new Set(p.map.concepts.map((c) => c.id));
  const c = [...new Set(cids)].filter((id) => ids.has(id));
  if (!c.length) return;
  const e: Evidence = { t: Date.now(), c, o: clamp(o, 0, 1), w, k: kind };
  if (opt.guessed) e.g = 1;
  p.log.push(e);
  Hooks.evidence?.(p, e);
}

export const meta = (p: Path, cid: string) => (p.meta[cid] ||= {});
export function markTaught(p: Path, cids: string[]) { for (const c of cids) meta(p, c).taught = true; }
export function setTested(p: Path, cid: string, ok: boolean) { meta(p, cid).tested = { ok, at: Date.now() }; }
/* Asking about a concept is a small sign it isn't settled yet. */
export function markAsked(p: Path, cids: string[]) {
  for (const c of cids) meta(p, c).asked = (meta(p, c).asked || 0) + 1;
  addEvidence(p, cids, 0.35, 0.08, "asked");
}

export function level(p: Path, cid: string): Level {
  const s = score(p, cid);
  if (!s.n) return "new";
  const m = strength(p, cid);
  if (p.meta[cid]?.tested?.ok && m >= 0.5) return "solid";
  return m >= 0.45 ? "learning" : "shaky";
}
export function counts(p: Path): Record<Level, number> {
  const c: Record<Level, number> = { solid: 0, learning: 0, shaky: 0, new: 0 };
  for (const k of p.map.concepts) c[level(p, k.id)]++;
  return c;
}
/* Partial credit: Not started 0, Shaky a third, Getting there two thirds, Solid all of it. */
const CREDIT: Record<Level, number> = { new: 0, shaky: 1 / 3, learning: 2 / 3, solid: 1 };
export function progressPct(p: Path): number {
  const cs = p.map.concepts; if (!cs.length) return 0;
  return Math.round((cs.reduce((n, c) => n + CREDIT[level(p, c.id)], 0) / cs.length) * 100);
}
export const allSolid = (p: Path) => p.map.concepts.every((c) => level(p, c.id) === "solid");
export const metConcepts = (p: Path) => p.map.concepts.filter((c) => score(p, c.id).n > 0 || p.meta[c.id]?.taught);
export function answerTotals(p: Path) {
  let right = 0, wrong = 0;
  for (const s of scores(p).values()) { right += s.right; wrong += s.wrong; }
  return { right, wrong };
}

/* Keeps the saved log small: folds the oldest entries into a snapshot. */
export function compactLog(p: Path, keep = 900, over = 1500) {
  if (p.log.length <= over) return;
  const fold = p.log.slice(0, p.log.length - keep);
  const snap: Record<string, Score> = {};
  for (const [cid, s] of Object.entries(p.base?.scores || {})) snap[cid] = { ...s, fails: { ...s.fails } };
  for (const e of fold) for (const cid of e.c) { snap[cid] ||= fresh(); apply(snap[cid], e); }
  p.base = { at: fold[fold.length - 1].t, scores: snap };
  p.log = p.log.slice(fold.length);
}
