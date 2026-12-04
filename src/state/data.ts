/* Wires every data module to storage: what to load at boot, and what to save when it changes.
   The modules themselves (activity, deck, planner, notes, settings, courses) know nothing
   about storage; they announce changes through their onChange hooks. */
import { Activity, loadYear, logAnswer, yearBody } from "../core/activity";
import { Courses, cleanCourses, coursesFromFolders } from "../core/courses";
import { Hooks } from "../core/hooks";
import { loadNote, noteBody, Notes } from "../core/notes";
import { loadPlanner, Planner, plannerBody } from "../core/planner";
import { Learn, cleanPrefs } from "../core/prefs";
import { Cfg, cleanSettings } from "../core/settings";
import { DEFAULT_LOOK, applyLook, readCachedLook } from "../core/look";
import { Deck, deckBody, loadDeck } from "../core/srs";
import { Storage, type Loaded } from "../runtime/storage";
import { update } from "./store";

export function settingsBody() {
  return { prefs: Learn.prefs, courses: Courses.list, settings: Cfg.s, updatedAt: Date.now() };
}
export const saveSettings = () => { applyLook(Cfg.s.theme, Cfg.s.mode, Cfg.s.lookSet); Storage.saveDoc("settings", settingsBody); update(); };

export function applyLoaded(d: Loaded) {
  const st = d.settings || {};
  Learn.prefs = cleanPrefs((st as any).prefs);
  Cfg.s = cleanSettings((st as any).settings);
  // A look the student never picked follows the default; one picked in this browser (but not
  // yet saved to the account) is kept.
  if (!Cfg.s.lookSet) {
    const cached = readCachedLook();
    Object.assign(Cfg.s, cached.chosen ? { theme: cached.theme, mode: cached.mode, lookSet: true } : DEFAULT_LOOK);
  }
  applyLook(Cfg.s.theme, Cfg.s.mode, Cfg.s.lookSet);
  Courses.list = coursesFromFolders((st as any).folders, cleanCourses((st as any).courses));
  // Anyone who already has paths has seen the app before.
  if (!Cfg.s.onboarded && d.paths.length) Cfg.s.onboarded = true;
  Notes.list = [];
  for (const [id, raw] of Object.entries(d.docs)) {
    if (id === "planner") loadPlanner(raw);
    else if (id.startsWith("act-")) loadYear(raw);
    else if (id.startsWith("deck-")) loadDeck(id.slice(5), raw);
    else if (id.startsWith("n-")) { const n = loadNote(id, raw); if (n) Notes.list.push(n); }
  }
  // Folders came in from an older version: write them back as courses once.
  if (Array.isArray((st as any).folders) && (st as any).folders.length) Storage.saveDoc("settings", settingsBody);
}

export function wireData() {
  Activity.onChange = (year) => Storage.saveDoc("act-" + year, () => yearBody(year), 2500);
  Deck.onChange = (pathId) => { Storage.saveDoc("deck-" + pathId, () => deckBody(pathId)); };
  Planner.onChange = () => { Storage.saveDoc("planner", plannerBody); update(); };
  Notes.onChange = (id, deleted) => {
    if (deleted) Storage.removeDoc(id);
    else Storage.saveDoc(id, () => { const n = Notes.list.find((x) => x.id === id); return n ? noteBody(n) : undefined; });
    update();
  };
  // Every answer counts toward the day's accuracy (light signals like "asked" and card flips don't).
  Hooks.evidence = (_p, e) => { if (e.k === "asked" || e.k === "card") return; if (e.o >= 0.75) logAnswer(true); else if (e.o < 0.5) logAnswer(false); };
}
