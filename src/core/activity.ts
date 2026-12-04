/* The study log: one small record per day, kept across every path, so the dashboard and
   Insights can show time, streaks, accuracy, time of day and which kinds of steps work best,
   even after old steps are trimmed from a path. Saved as one document per year ("act-2026"). */
import { DAY, num, obj } from "./util";

export interface TypeStat { n: number; scored: number; score: number; ms: number }
export interface DayAct {
  ms: number;                        // study time (steps finished, cards, focus sessions)
  steps: number; right: number; wrong: number; cards: number; focus: number;   // focus: focus-timer minutes
  paths: Record<string, number>;     // ms per path
  hours: number[];                   // ms per hour of the day (24)
  types: Record<string, TypeStat>;   // per kind of step
}
export const Activity = { days: {} as Record<string, DayAct>, dirty: new Set<string>(), onChange: (_year: string) => {} };

export const dayKey = (t: number = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const keyTime = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
export const addDays = (k: string, n: number) => { const t = new Date(keyTime(k)); t.setDate(t.getDate() + n); return dayKey(t.getTime()); };

const fresh = (): DayAct => ({ ms: 0, steps: 0, right: 0, wrong: 0, cards: 0, focus: 0, paths: {}, hours: new Array(24).fill(0), types: {} });
function day(t: number): DayAct {
  const k = dayKey(t);
  const d = (Activity.days[k] ||= fresh());
  Activity.dirty.add(k.slice(0, 4)); Activity.onChange(k.slice(0, 4));
  return d;
}

export function logTime(pathId: string | null, ms: number, at = Date.now()) {
  if (!(ms > 0)) return;
  const d = day(at);
  d.ms += ms; d.hours[new Date(at).getHours()] += ms;
  if (pathId) d.paths[pathId] = (d.paths[pathId] || 0) + ms;
}
export function logStep(type: string, ms: number, score: number | null | undefined) {
  const d = day(Date.now()), t = (d.types[type] ||= { n: 0, scored: 0, score: 0, ms: 0 });
  d.steps++; t.n++; t.ms += ms;
  if (score != null && Number.isFinite(score)) { t.scored++; t.score += score; }
}
export function logAnswer(ok: boolean) { const d = day(Date.now()); if (ok) d.right++; else d.wrong++; }
export function logCards(n: number) { day(Date.now()).cards += n; }
export function logFocus(min: number) { day(Date.now()).focus += min; }

/* ---- loading and saving ---- */
export function loadYear(raw: unknown) {
  const days = obj(obj(raw).days);
  for (const [k, v] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const o = obj(v), hours = Array.isArray(o.hours) && o.hours.length === 24 ? o.hours.map((x) => num(x, 0, DAY, 0)) : new Array(24).fill(0);
    const types: Record<string, TypeStat> = {};
    for (const [t, s] of Object.entries(obj(o.types))) { const x = obj(s); types[t] = { n: num(x.n, 0, 1e6, 0), scored: num(x.scored, 0, 1e6, 0), score: num(x.score, 0, 1e6, 0), ms: num(x.ms, 0, 1e12, 0) }; }
    const paths: Record<string, number> = {};
    for (const [id, ms] of Object.entries(obj(o.paths))) paths[id] = num(ms, 0, 1e12, 0);
    Activity.days[k] = { ms: num(o.ms, 0, 1e12, 0), steps: num(o.steps, 0, 1e6, 0), right: num(o.right, 0, 1e6, 0), wrong: num(o.wrong, 0, 1e6, 0), cards: num(o.cards, 0, 1e6, 0), focus: num(o.focus, 0, 1e5, 0), paths, hours, types };
  }
}
export function yearBody(year: string) {
  const days: Record<string, DayAct> = {};
  for (const [k, v] of Object.entries(Activity.days)) if (k.startsWith(year)) days[k] = v;
  return { days, updatedAt: Date.now() };
}

/* ---- reading it ---- */
export const dayAct = (k: string): DayAct => Activity.days[k] || fresh();
export const studied = (d: DayAct) => d.ms >= 60_000 || d.steps > 0 || d.cards > 0;
/* Days in a row with any study, ending today (or yesterday, if today hasn't started yet). */
export function streak(): { current: number; best: number } {
  const keys = Object.keys(Activity.days).filter((k) => studied(Activity.days[k])).sort();
  let best = 0, run = 0, prev = "";
  for (const k of keys) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  const today = dayKey();
  let current = 0, k = studied(dayAct(today)) ? today : addDays(today, -1);
  while (studied(dayAct(k))) { current++; k = addDays(k, -1); }
  return { current, best: Math.max(best, current) };
}
/* The last n days, oldest first. */
export function lastDays(n: number, end = dayKey()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i));
  return out;
}
/* Monday-start week containing day k. */
export function weekStart(k = dayKey()): string { const dow = (new Date(keyTime(k)).getDay() + 6) % 7; return addDays(k, -dow); }
export function sumDays(keys: string[]) {
  const t = { ms: 0, steps: 0, right: 0, wrong: 0, cards: 0, focus: 0, active: 0 };
  for (const k of keys) { const d = dayAct(k); t.ms += d.ms; t.steps += d.steps; t.right += d.right; t.wrong += d.wrong; t.cards += d.cards; t.focus += d.focus; if (studied(d)) t.active++; }
  return t;
}
export const weekKeys = (offset = 0) => { const s = addDays(weekStart(), offset * 7); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
