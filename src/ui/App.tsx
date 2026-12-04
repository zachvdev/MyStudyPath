/* The app: sidebar, top bar, the page for the current view, and everything that floats over
   it (palette, dialogs, the tutor chat on a path, the mind map, the toast). */
import { useEffect } from "react";
import { closeMind, go } from "../flow";
import { runtime } from "../runtime/claude";
import { currentPath, update, useApp, type View } from "../state/store";
import { narrate, stopVoice, Voice } from "../voice/voice";
import { ChatBubble } from "./Chat";
import { Spinner } from "./common";
import { DialogHost } from "./dialogs";
import { Guard } from "./Guard";
import { MindMap } from "./MindMap";
import { PathWorkspace } from "./path/Workspace";
import { Dashboard } from "./pages/Dashboard";
import { Insights } from "./pages/Insights";
import { CoursePage, Library } from "./pages/Library";
import { BuildView, NewPath } from "./pages/NewPath";
import { AssistantPage, Notebook } from "./pages/Notebook";
import { PlannerPage } from "./pages/Planner";
import { Preferences } from "./pages/Preferences";
import { Review } from "./pages/Review";
import { MobileTabs, Palette, Sidebar, Toast, Topbar, VIEW_NAME } from "./shell";
import { HyperBar } from "./Hyper";
import { cx } from "./dom";
import { courseById } from "../core/courses";

const TITLE: Partial<Record<View, string>> = { ...VIEW_NAME, new: "New path", build: "New path", preferences: "Preferences" };

export function App() {
  const s = useApp(), p = s.view === "path" ? currentPath() : null;
  const studying = !!p && s.pathTab === "study" && !p.blueprint;
  const hyper = studying && s.ui.hyper;
  useEffect(() => { document.body.classList.toggle("studying", studying); }, [studying]);
  useEffect(() => { document.body.classList.toggle("hyper", hyper); }, [hyper]);
  // Hyper Focus belongs to a study session: leaving the Study tab (any way at all) ends it.
  useEffect(() => { if (!studying && s.ui.hyper && s.boot === "ready") update((x) => { x.ui.hyper = false; }); }, [studying]);
  // Read aloud whatever step is on screen (it only speaks when the screen changed).
  useEffect(() => { if (studying) narrate(false); else if (Voice.speaking) stopVoice(); });
  // ⌘K or Ctrl+K anywhere, or "/" when not typing, opens search.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); update((x) => { x.ui.palette = !x.ui.palette; }); }
      else if (e.key === "/" && !typing && !document.querySelector(".overlay")) { e.preventDefault(); update((x) => { x.ui.palette = true; }); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => { document.title = `${p ? p.title : s.view === "course" ? courseById(s.courseId)?.name || "Course" : TITLE[s.view] || "MyStudyPath"} · MyStudyPath`; });

  let body: any;
  if (s.boot === "loading") body = <div className="center"><Spinner /><p className="meta">Loading your studies…</p></div>;
  else if (s.loadError) body = <div className="view"><div className="banner" role="alert">{s.loadError}</div><button className="btn" onClick={() => location.reload()}>Reload</button></div>;
  else if (s.view === "path") body = p ? <PathWorkspace p={p} /> : <Library />;
  else if (s.view === "library") body = <Library />;
  else if (s.view === "course") body = <CoursePage />;
  else if (s.view === "new") body = <NewPath />;
  else if (s.view === "build") body = <BuildView />;
  else if (s.view === "review") body = <Review />;
  else if (s.view === "planner") body = <PlannerPage />;
  else if (s.view === "insights") body = <Insights />;
  else if (s.view === "notebook") body = <Notebook />;
  else if (s.view === "assistant") body = <AssistantPage />;
  else if (s.view === "preferences") body = <Preferences />;
  else body = <Dashboard />;
  return (
    <div className={cx("app", s.ui.collapsed && "collapsed")}>
      <Sidebar />
      {s.ui.nav ? <div className="nav-scrim" onClick={() => update((x) => { x.ui.nav = false; })} /> : null}
      <div className="appmain">
        <Topbar title={p ? p.title : TITLE[s.view] || ""} />
        <main className={cx("main2", studying && "study")} id="main">
          {s.boot === "ready" && runtime.status === "absent" ? <div className="banner top"><b>The tutor isn't connected.</b> Open MyStudyPath from its claude.ai page to build paths and get your next steps. Everything you've saved is still here.</div> : null}
          <Guard resetKey={`${s.view}:${s.pathId || ""}:${s.pathTab}:${s.courseId || ""}`} title="Something went wrong on this screen." detail="Your work is saved."
            actions={[{ label: "Go to the dashboard", run: () => go("dashboard"), primary: true }, { label: "Reload", run: () => location.reload() }]}>
            {body}
          </Guard>
        </main>
      </div>
      <MobileTabs />
      {s.ui.palette ? <Palette /> : null}
      <Guard resetKey={s.ui.dialog ? s.ui.dialog.kind : ""} title="" detail="" actions={[]}><DialogHost /></Guard>
      {studying && p ? <Guard resetKey={p.id} title="" detail="" actions={[]}><ChatBubble p={p} /></Guard> : null}
      {hyper && p ? <HyperBar p={p} /> : null}
      {p && s.ui.mind ? <Guard resetKey={p.id} title="The mind map hit a problem." detail="" actions={[{ label: "Close", run: closeMind }]}><MindMap p={p} /></Guard> : null}
      <Toast />
    </div>
  );
}
