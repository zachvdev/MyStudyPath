/* The planner: exams, deadlines, classes and study sessions on a calendar, plus a to-do list.
   Exams drive everything else: the dashboard counts down to them, paths get urgent as they
   near, and "Plan my week" spreads study time across paths by exam date and work left.
   Saved as one document ("planner"). Dates are local days, "YYYY-MM-DD". */
import { addDays, dayKey, keyTime } from "./activity";
import { courseOf } from "./courses";
import { level, progressPct } from "./model";
import type { Path } from "./types";
import { DAY, MIN, arr, num, obj, rid, str } from "./util";

export type EventKind = "exam" | "deadline" | "session" | "class" | "other";
export const EVENT_KINDS: { id: EventKind; name: string }[] = [
  { id: "exam", name: "Exam" }, { id: "deadline", name: "Deadline" }, { id: "session", name: "Study session" },
  { id: "class", name: "Class" }, { id: "other", name: "Other" },
];
export interface PlanEvent {
  id: string; kind: EventKind; title: string; date: string; time?: string; dur?: number;
  course?: string; done?: boolean; auto?: boolean; note?: string;
  paths?: string[];          // the study paths it's for (any number; none means "the whole course", if one is set)
}
/* The paths an event is linked to, and whether it's linked to one in particular. */
export const evPaths = (e: PlanEvent): string[] => e.paths || [];
export const linksPath = (e: PlanEvent, pathId: string) => !!e.paths && e.paths.includes(pathId);
export interface Task { id: string; title: string; due?: string; course?: string; path?: string; done: boolean; doneAt?: number; pri: 0 | 1 | 2; created: number }
export const Planner = { events: [] as PlanEvent[], tasks: [] as Task[], onChange: () => {} };
const changed = () => Planner.onChange();

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export function loadPlanner(raw: unknown) {
  const o = obj(raw);
  Planner.events = arr(o.events).map(obj).filter((e) => str(e.title) && isDay(str(e.date))).map((e) => ({
    id: str(e.id) || rid("e"), kind: (EVENT_KINDS.some((k) => k.id === e.kind) ? e.kind : "other") as EventKind, title: str(e.title).slice(0, 120), date: str(e.date),
    ...(/^\d{2}:\d{2}$/.test(str(e.time)) ? { time: str(e.time) } : {}), ...(e.dur ? { dur: num(e.dur, 5, 24 * 60, 60) } : {}),
    ...(str(e.course) ? { course: str(e.course) } : {}),
    // Older events linked a single path ("path"); they're read as a list of one.
    ...((ps) => (ps.length ? { paths: ps } : {}))([...new Set([...arr(e.paths).map(str), str(e.path)].filter(Boolean))]),
    ...(e.done ? { done: true } : {}), ...(e.auto ? { auto: true } : {}), ...(str(e.note) ? { note: str(e.note).slice(0, 500) } : {}),
  }));
  Planner.tasks = arr(o.tasks).map(obj).filter((t) => str(t.title)).map((t) => ({
    id: str(t.id) || rid("t"), title: str(t.title).slice(0, 160), ...(isDay(str(t.due)) ? { due: str(t.due) } : {}),
    ...(str(t.course) ? { course: str(t.course) } : {}), ...(str(t.path) ? { path: str(t.path) } : {}),
    done: !!t.done, ...(t.doneAt ? { doneAt: num(t.doneAt, 0, 1e15, 0) } : {}), pri: Math.round(num(t.pri, 0, 2, 1)) as 0 | 1 | 2, created: num(t.created, 0, 1e15, Date.now()),
  }));
}
export const plannerBody = () => ({ events: Planner.events, tasks: Planner.tasks, updatedAt: Date.now() });

/* ---- editing ---- */
export function addEvent(e: Omit<PlanEvent, "id">): PlanEvent { const ev = { ...e, id: rid("e") }; Planner.events.push(ev); changed(); return ev; }
export function updateEvent(id: string, patch: Partial<PlanEvent>) { const e = Planner.events.find((x) => x.id === id); if (e) { Object.assign(e, patch); changed(); } }
export function removeEvent(id: string) { Planner.events = Planner.events.filter((e) => e.id !== id); changed(); }
export function addTask(t: Omit<Task, "id" | "created" | "done">): Task { const task: Task = { ...t, id: rid("t"), created: Date.now(), done: false }; Planner.tasks.push(task); changed(); return task; }
export function toggleTask(id: string) { const t = Planner.tasks.find((x) => x.id === id); if (t) { t.done = !t.done; t.doneAt = t.done ? Date.now() : undefined; changed(); } }
export function updateTask(id: string, patch: Partial<Task>) { const t = Planner.tasks.find((x) => x.id === id); if (t) { Object.assign(t, patch); changed(); } }
export function removeTask(id: string) { Planner.tasks = Planner.tasks.filter((t) => t.id !== id); changed(); }
/* A deleted path takes its sessions with it; exams and tasks stay, unlinked from it. */
export function forgetPath(pathId: string) {
  Planner.events = Planner.events.filter((e) => !(e.kind === "session" && linksPath(e, pathId)));
  for (const e of Planner.events) if (linksPath(e, pathId)) { e.paths = e.paths!.filter((id) => id !== pathId); if (!e.paths.length) delete e.paths; }
  for (const t of Planner.tasks) if (t.path === pathId) delete t.path;
  changed();
}

/* ---- reading it ---- */
export const evTime = (e: PlanEvent) => keyTime(e.date) + (e.time ? (Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3))) * MIN : 0);
export const sortEvents = (a: PlanEvent, b: PlanEvent) => evTime(a) - evTime(b);
export const eventsOn = (k: string) => Planner.events.filter((e) => e.date === k).sort(sortEvents);
export function upcoming(days = 30, kinds: EventKind[] = ["exam", "deadline"]): PlanEvent[] {
  const today = dayKey(), end = addDays(today, days);
  return Planner.events.filter((e) => kinds.includes(e.kind) && e.date >= today && e.date <= end && !e.done).sort(sortEvents);
}
export const daysUntil = (k: string) => Math.round((keyTime(k) - keyTime(dayKey())) / DAY);
export function inDays(k: string): string {
  const n = daysUntil(k);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n < 0 ? `${-n} days ago` : `In ${n} days`;
}
/* The next exam for a path: one linked to it, or one for its whole course (no paths picked). */
export function examFor(p: Path): PlanEvent | null {
  const today = dayKey(), course = courseOf(p);
  return Planner.events.filter((e) => e.kind === "exam" && !e.done && e.date >= today && (linksPath(e, p.id) || (!evPaths(e).length && !!course && e.course === course))).sort(sortEvents)[0] || null;
}
export const openTasks = () => Planner.tasks.filter((t) => !t.done).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || b.pri - a.pri);

/* ---- Plan my week ---- */
/* About how many minutes a path still needs: its time budget left, or about 6 minutes for each
   concept that isn't solid yet when there's no limit. */
export function minutesLeft(p: Path): number {
  if (p.phase === "complete") return 0;
  const notSolid = p.map.concepts.filter((c) => level(p, c.id) !== "solid").length;
  const byConcepts = notSolid * 6;
  if (!p.hours) return byConcepts;
  return Math.max(Math.min(byConcepts, 30), p.hours * 60 - Math.round(p.time.totalMs / MIN));
}
export interface PlanInput { paths: Path[]; week: number[]; start?: string; days?: number; sessionMin: number; time: string; reviewMin: number }
/* Replaces the auto-planned sessions from `start` on. Each day's free minutes (from the weekly
   availability, minus what's already on the calendar) go to paths in proportion to how much
   they need, weighted up as their exam nears; a short card review goes first when cards are due. */
export function planWeek(o: PlanInput): PlanEvent[] {
  const start = o.start || dayKey(), days = o.days || 7, end = addDays(start, days - 1);
  Planner.events = Planner.events.filter((e) => !(e.auto && !e.done && e.date >= start && e.date <= end));
  const need = new Map<string, number>();
  for (const p of o.paths) if (!p.archived && p.phase !== "complete") need.set(p.id, minutesLeft(p));
  const made: PlanEvent[] = [];
  for (let i = 0; i < days; i++) {
    const k = addDays(start, i), dow = new Date(keyTime(k)).getDay();
    let free = o.week[dow] || 0;
    free -= eventsOn(k).filter((e) => e.kind === "session").reduce((n, e) => n + (e.dur || 0), 0);
    let clock = Number(o.time.slice(0, 2)) * 60 + Number(o.time.slice(3));
    const put = (title: string, dur: number, path?: string, course?: string) => {
      const ev: PlanEvent = { id: rid("e"), kind: "session", title, date: k, time: `${String(Math.floor(clock / 60) % 24).padStart(2, "0")}:${String(clock % 60).padStart(2, "0")}`, dur, auto: true, ...(path ? { paths: [path] } : {}), ...(course ? { course } : {}) };
      Planner.events.push(ev); made.push(ev); clock += dur + 10; free -= dur;
    };
    if (o.reviewMin > 0 && free >= 20) put("Flashcard review", Math.min(o.reviewMin, 20));
    const weight = (p: Path) => {
      const ex = examFor(p), dleft = ex ? Math.max(0, Math.round((keyTime(ex.date) - keyTime(k)) / DAY)) : 99;
      const urgency = ex && dleft < 0 ? 0 : 1 + (ex ? 8 / (dleft + 1) : 0);
      return (need.get(p.id) || 0) * urgency;
    };
    const used = new Set<string>();
    while (free >= 15) {
      // Each path once a day first; a second block only when nothing else needs time.
      const cands = o.paths.filter((p) => (need.get(p.id) || 0) > 0).sort((a, b) => (+used.has(a.id) - +used.has(b.id)) || weight(b) - weight(a));
      if (!cands.length) break;
      const p = cands[0], dur = Math.max(15, Math.min(o.sessionMin, free, Math.ceil((need.get(p.id) || 0) / 5) * 5));
      // A second block for the same path the same day just makes its session longer (up to 90 minutes).
      const prev = used.has(p.id) ? made.find((e) => e.date === k && linksPath(e, p.id)) : null;
      if (prev) {
        const add = Math.min(dur, 90 - (prev.dur || 0));
        if (add < 15) break;
        prev.dur = (prev.dur || 0) + add; free -= add; clock += add;
        need.set(p.id, (need.get(p.id) || 0) - add);
        continue;
      }
      put(p.title, dur, p.id, courseOf(p) || undefined);
      need.set(p.id, (need.get(p.id) || 0) - dur); used.add(p.id);
    }
  }
  changed();
  return made;
}
/* What the plan says for today, done or not, for the agenda. */
export const sessionsToday = () => eventsOn(dayKey()).filter((e) => e.kind === "session");
export const pathProgress = (p: Path) => progressPct(p);
