/* Courses group paths (a class, an exam, a subject). Each has a colour slot, used for it
   everywhere: charts, calendar, cards. Slots follow a fixed, colour-blind-checked order and
   are never cycled into new hues. The list lives in the settings document. Older libraries
   had folders: each folder becomes a course the first time they load. */
import type { Path } from "./types";
import { num, obj, rid, str } from "./util";

export interface Course {
  id: string; name: string; code: string; color: number;
  instructor: string; term: string; createdAt: number; archived?: boolean;
}
export const Courses = { list: [] as Course[] };
export const COLOR_SLOTS = 8;

export function cleanCourses(v: unknown): Course[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.map(obj).filter((c) => str(c.id) && str(c.name) && !seen.has(str(c.id)) && !!seen.add(str(c.id))).map((c) => ({
    id: str(c.id), name: str(c.name).slice(0, 80), code: str(c.code).slice(0, 24), color: Math.round(num(c.color, 0, COLOR_SLOTS - 1, 0)),
    instructor: str(c.instructor).slice(0, 80), term: str(c.term).slice(0, 40), createdAt: num(c.createdAt, 0, 1e15, 0), ...(c.archived ? { archived: true } : {}),
  }));
}
/* Folders from older versions become courses, keeping their ids so paths stay inside them. */
export function coursesFromFolders(folders: unknown, have: Course[]): Course[] {
  if (!Array.isArray(folders)) return have;
  const out = have.slice();
  for (const f of folders.map(obj)) {
    const id = str(f.id), name = str(f.name);
    if (!id || !name || out.some((c) => c.id === id)) continue;
    out.push({ id, name: name.slice(0, 80), code: "", color: nextColor(out), instructor: "", term: "", createdAt: num(f.createdAt, 0, 1e15, Date.now()) });
  }
  return out;
}
/* The first colour slot no live course is using, else the least used. */
export function nextColor(list: Course[] = Courses.list): number {
  const used = new Array(COLOR_SLOTS).fill(0);
  for (const c of list) if (!c.archived) used[c.color]++;
  const min = Math.min(...used);
  return used.indexOf(min);
}
export const newCourse = (name: string, over: Partial<Course> = {}): Course =>
  ({ id: "c-" + rid(), name: name.trim().slice(0, 80), code: "", color: nextColor(), instructor: "", term: "", createdAt: Date.now(), ...over });

export const courseById = (id: string | null | undefined) => (id ? Courses.list.find((c) => c.id === id) || null : null);
/* A path's course id, or null when it has none (or its course was deleted). */
export function courseOf(p: Path): string | null {
  const id = p.course || p.folder;
  return id && Courses.list.some((c) => c.id === id) ? id : null;
}
export const sortedCourses = (all = false) => Courses.list.filter((c) => all || !c.archived)
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
export const courseLabel = (c: Course) => (c.code ? `${c.code} · ${c.name}` : c.name);
export const colorVar = (slot: number | null | undefined) => (slot == null ? "var(--c-none)" : `var(--c${slot})`);
export const pathColor = (p: Path) => { const c = courseById(courseOf(p)); return colorVar(c ? c.color : null); };
