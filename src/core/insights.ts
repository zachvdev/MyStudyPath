/* Insights: everything the dashboard and the Insights page compute from the study log,
   the paths' student models and their history. Pure functions, no UI. */
import { Activity, addDays, dayAct, dayKey, keyTime, lastDays, sumDays, weekStart } from "./activity";
import { TYPE_NAME } from "./catalog";
import { courseById, courseOf } from "./courses";
import { level, retention, score, strength } from "./model";
import type { Level, Path, StageType } from "./types";
import { DAY, MIN } from "./util";

export interface Series { id: string; name: string; color: number | null; values: number[] }

/* Minutes per day, one series per course (paths without a course, or deleted ones, are "Other"). */
export function minutesByCourse(keys: string[], paths: Path[]): Series[] {
  const courseOfPath = new Map(paths.map((p) => [p.id, courseOf(p)]));
  const byId = new Map<string, Series>();
  keys.forEach((k, i) => {
    const d = dayAct(k);
    let counted = 0;
    for (const [pid, ms] of Object.entries(d.paths)) {
      const cid = courseOfPath.get(pid) || "", c = courseById(cid);
      const id = c ? c.id : "other";
      const s = byId.get(id) || (byId.set(id, { id, name: c ? c.name : "Other", color: c ? c.color : null, values: new Array(keys.length).fill(0) }), byId.get(id)!);
      s.values[i] += ms / MIN; counted += ms;
    }
    const rest = Math.max(0, d.ms - counted);   // cards and focus time that weren't tied to a path
    if (rest > 0) { const s = byId.get("other") || (byId.set("other", { id: "other", name: "Other", color: null, values: new Array(keys.length).fill(0) }), byId.get("other")!); s.values[i] += rest / MIN; }
  });
  const list = [...byId.values()].map((s) => ({ ...s, values: s.values.map((v) => Math.round(v)) }));
  // Fixed order: courses by colour slot, Other last, so a colour never moves to another course.
  return list.sort((a, b) => (a.color ?? 99) - (b.color ?? 99));
}
export const accuracyByDay = (keys: string[]) => keys.map((k) => { const d = dayAct(k), n = d.right + d.wrong; return n ? d.right / n : null; });
export function hourProfile(keys: string[]): number[] {
  const out = new Array(24).fill(0);
  for (const k of keys) dayAct(k).hours.forEach((ms, h) => (out[h] += ms / MIN));
  return out.map((m) => Math.round(m));
}
export function weekdayProfile(keys: string[]): number[] {
  const out = new Array(7).fill(0);   // Monday first
  for (const k of keys) out[(new Date(keyTime(k)).getDay() + 6) % 7] += dayAct(k).ms / MIN;
  return out.map((m) => Math.round(m));
}
export interface TypeRow { type: StageType; name: string; n: number; avg: number | null; min: number }
export function typeTable(keys: string[]): TypeRow[] {
  const acc: Record<string, { n: number; scored: number; score: number; ms: number }> = {};
  for (const k of keys) for (const [t, s] of Object.entries(dayAct(k).types)) {
    const a = (acc[t] ||= { n: 0, scored: 0, score: 0, ms: 0 });
    a.n += s.n; a.scored += s.scored; a.score += s.score; a.ms += s.ms;
  }
  return Object.entries(acc).filter(([t]) => t in TYPE_NAME && t !== "intro").map(([t, a]) => ({
    type: t as StageType, name: TYPE_NAME[t as StageType], n: a.n, avg: a.scored ? a.score / a.scored : null, min: a.n ? a.ms / a.n / MIN : 0,
  })).sort((a, b) => b.n - a.n);
}
/* Concepts that became Solid (passed a test) in each of the last n weeks, Monday-start, oldest first. */
export function masteredByWeek(paths: Path[], weeks = 8): { start: string; n: number }[] {
  const starts = Array.from({ length: weeks }, (_, i) => addDays(weekStart(), -7 * (weeks - 1 - i)));
  const out = starts.map((s) => ({ start: s, n: 0 }));
  const t0 = keyTime(starts[0]);
  for (const p of paths) for (const c of p.map.concepts) {
    const t = p.meta[c.id]?.tested;
    if (!t || !t.ok || t.at < t0) continue;
    const i = Math.floor((t.at - t0) / (7 * DAY));
    if (i >= 0 && i < weeks) out[i].n++;
  }
  return out;
}
export interface ConceptRisk { path: Path; id: string; name: string; level: Level; strength: number; fails: number; faded: number; guessed: number; lastAt: number }
/* Every concept the student has met, with what makes it risky: misses, fading, lucky guesses. */
export function conceptRisks(paths: Path[]): ConceptRisk[] {
  const now = Date.now(), out: ConceptRisk[] = [];
  for (const p of paths) for (const c of p.map.concepts) {
    const s = score(p, c.id);
    if (!s.n) continue;
    const fails = Object.entries(s.fails).filter(([k]) => k !== "asked").reduce((n, [, v]) => n + v, 0);
    const st = strength(p, c.id, now);
    out.push({ path: p, id: c.id, name: c.name, level: level(p, c.id), strength: st, fails, faded: Math.max(0, s.m - st), guessed: s.guessed, lastAt: s.lastAt });
  }
  return out;
}
/* Weakest first: low strength, many misses, faded since last practice. */
export const riskScore = (r: ConceptRisk) => (1 - r.strength) * 2 + Math.min(r.fails, 5) * 0.25 + r.faded * 3 + (r.guessed ? 0.2 : 0) + (r.level === "solid" ? -1 : 0);
export const needsAttention = (paths: Path[], n = 6) => conceptRisks(paths).filter((r) => r.level !== "solid" || r.faded > 0.08).sort((a, b) => riskScore(b) - riskScore(a)).slice(0, n);
/* Predicted retention of a concept in d days, if it isn't practiced. */
export const predicted = (p: Path, cid: string, days: number) => { const s = score(p, cid); return s.n ? strength(p, cid) * retention(days, s.stability) : 0; };

/* Headline numbers for a range of days, and the same for the range before it. */
export function rangeTotals(days: number) {
  const now = lastDays(days), before = lastDays(days, addDays(dayKey(), -days));
  return { now: sumDays(now), before: sumDays(before) };
}
export const pctChange = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
export const hasActivity = () => Object.keys(Activity.days).length > 0;

/* Per-concept strength through time, replayed from the evidence log (for the concept drawer). */
export function strengthTrail(p: Path, cid: string): { t: number; m: number; o: number }[] {
  const out: { t: number; m: number; o: number }[] = [];
  let m = 0.15, n = 0, last = 0, stab = 1;
  for (const e of p.log) {
    if (!e.c.includes(cid)) continue;
    const o = e.g ? Math.min(e.o, 0.5) : e.o;
    if (n) {
      const gap = (e.t - last) / DAY;
      m *= retention(gap, stab);
      if (o >= 0.75 && gap >= stab * 0.5) stab = Math.min(60, stab * (1.6 + o)); else if (o < 0.5) stab = Math.max(0.5, stab * 0.6);
    }
    m = Math.min(1, Math.max(0, m + (n ? 0.5 : 0.7) * e.w * (o - m)));
    n++; last = e.t;
    out.push({ t: e.t, m, o });
  }
  return out;
}
