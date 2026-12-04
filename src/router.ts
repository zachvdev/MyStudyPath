/* Hash routing: each main view has a plain #name, so it can be bookmarked and the back
   button works. Paths and courses carry their id: #path-p-abc123, #course-c-abc123. */
import { app, update, type View } from "./state/store";

const SIMPLE: View[] = ["dashboard", "library", "new", "review", "planner", "insights", "notebook", "assistant", "preferences"];
export interface Route { view: View; id?: string }

export function parse(hash: string): Route {
  const h = hash.replace(/^#/, "");
  if (h.startsWith("path-")) return { view: "path", id: h.slice(5) };
  if (h.startsWith("course-")) return { view: "course", id: h.slice(7) };
  if ((SIMPLE as string[]).includes(h)) return { view: h as View };
  return { view: "dashboard" };
}
export const hashOf = (r: Route) => (r.view === "path" ? `#path-${r.id}` : r.view === "course" ? `#course-${r.id}` : r.view === "build" ? "#new" : `#${r.view}`);

let applying = false;
/* Called when the hash changes (back/forward, a pasted link) to open that view. Set by main. */
export const Router = { open: (_r: Route) => {} };

/* Show the hash for the view now on screen (without re-opening it). */
export function syncHash() {
  const s = app(), want = hashOf({ view: s.view, id: s.view === "path" ? s.pathId || "" : s.view === "course" ? s.courseId || "" : undefined });
  if (location.hash !== want) { applying = true; try { history.pushState(null, "", want); } catch { location.hash = want; } applying = false; }
}
export function watchHash() {
  window.addEventListener("hashchange", () => { if (!applying) Router.open(parse(location.hash)); });
  window.addEventListener("popstate", () => { if (!applying) Router.open(parse(location.hash)); });
}
export function setView(view: View, extra?: (s: ReturnType<typeof app>) => void) {
  update((s) => { s.view = view; s.ui.nav = false; s.ui.palette = false; extra?.(s); });
  syncHash();
  requestAnimationFrame(() => { window.scrollTo(0, 0); const pane = document.querySelector<HTMLElement>(".layout > .panel"); if (pane) pane.scrollTop = 0; });
}
