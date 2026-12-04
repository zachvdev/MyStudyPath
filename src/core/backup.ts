/* A full backup as one JSON file, and restoring from one. Restoring adds what's missing and
   replaces what has the same id, so it's safe to restore onto a library that's in use. */
import { Activity, loadYear, yearBody } from "./activity";
import { Courses, cleanCourses } from "./courses";
import { Notes, loadNote, noteBody } from "./notes";
import { Planner, loadPlanner, plannerBody } from "./planner";
import { Learn, cleanPrefs } from "./prefs";
import { Cfg, cleanSettings } from "./settings";
import { Deck, deckBody, loadDeck } from "./srs";
import type { Path } from "./types";
import { arr, clone, obj } from "./util";

export function backup(paths: Path[]) {
  const years = [...new Set(Object.keys(Activity.days).map((k) => k.slice(0, 4)))];
  return {
    app: "MyStudyPath", version: 3, exportedAt: new Date().toISOString(),
    settings: { prefs: Learn.prefs, courses: Courses.list, settings: Cfg.s },
    paths: clone(paths), planner: plannerBody(), notes: Notes.list.map((n) => ({ id: n.id, ...noteBody(n) })),
    decks: Object.fromEntries(Object.keys(Deck.byPath).map((id) => [id, deckBody(id)])),
    activity: Object.fromEntries(years.map((y) => [y, yearBody(y)])),
  };
}
export interface Restored { paths: Path[]; notes: number; cards: number }
/* Applies a backup to memory. The caller saves what changed and merges the paths. */
export function restore(raw: unknown, migratePath: (x: unknown) => Path | null): Restored {
  const o = obj(raw);
  if (o.app !== "MyStudyPath") throw new Error("This isn't a MyStudyPath backup.");
  const st = obj(o.settings);
  Learn.prefs = { ...Learn.prefs, ...cleanPrefs(st.prefs) };
  Cfg.s = cleanSettings({ ...Cfg.s, ...obj(st.settings) });
  const incoming = cleanCourses(st.courses);
  Courses.list = [...Courses.list.filter((c) => !incoming.some((x) => x.id === c.id)), ...incoming];
  const pl = obj(o.planner), before = { events: Planner.events, tasks: Planner.tasks };
  loadPlanner(pl);
  Planner.events = [...before.events.filter((e) => !Planner.events.some((x) => x.id === e.id)), ...Planner.events];
  Planner.tasks = [...before.tasks.filter((t) => !Planner.tasks.some((x) => x.id === t.id)), ...Planner.tasks];
  let notes = 0;
  for (const n of arr(o.notes)) { const id = String(obj(n).id || ""); const note = id ? loadNote(id, n) : null; if (note) { Notes.list = [note, ...Notes.list.filter((x) => x.id !== id)]; notes++; } }
  let cards = 0;
  for (const [id, d] of Object.entries(obj(o.decks))) { loadDeck(id, d); cards += (Deck.byPath[id] || []).length; }
  for (const y of Object.values(obj(o.activity))) loadYear(y);
  const paths = arr(o.paths).map(migratePath).filter(Boolean) as Path[];
  return { paths, notes, cards };
}
