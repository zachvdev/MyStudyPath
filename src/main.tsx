/* MyStudyPath: a complete study workspace. Boot: connect to Claude and storage, load
   everything the student has saved, open the view in the address, render. */
import { createRoot } from "react-dom/client";
import "./stages/all";
import { go, goNew, openCourse, openPath, watchActivity } from "./flow";
import { currentStage } from "./core/path";
import { Focus } from "./core/focus";
import { Cfg } from "./core/settings";
import { extras, hot, initExtras, initSample } from "./runtime/claude";
import { Storage } from "./runtime/storage";
import { Router, parse, watchHash } from "./router";
import { app, toast, update } from "./state/store";
import { applyLoaded, wireData } from "./state/data";
import { App } from "./ui/App";
import { Voice, initVoice } from "./voice/voice";
import { Chat } from "./ai/chat";
import { Plan, requestPlan } from "./ai/planner";
import { Learn } from "./core/prefs";
import { Activity } from "./core/activity";
import { Planner } from "./core/planner";
import { Deck } from "./core/srs";
import { Notes } from "./core/notes";
import { directorPrompt } from "./ai/prompts";
import { Courses } from "./core/courses";
import { addCards } from "./core/srs";
import { addEvent, examFor, forgetPath, loadPlanner } from "./core/planner";
import { Look, applyLook, readCachedLook } from "./core/look";

// Paint the last-used look right away; settings take over once they load.
{ const c = readCachedLook(); applyLook(c.theme, c.mode, c.chosen); }
Look.onChange = () => update();
Storage.live = (id) => app().paths.find((p) => p.id === id);
// The test harness sets __mspTest before load to get a handle on the app's state.
if ((window as any).__mspTest) (window as any).__msp = { app, update, currentStage, Chat, Voice, Plan, Learn, directorPrompt, requestPlan, Cfg, Activity, Planner, Deck, Notes, Storage, Courses, addCards, addEvent, loadPlanner, examFor, forgetPath };
Storage.onError = (msg) => toast(msg);
let statusTimer = 0;
Storage.onStatus = () => { clearTimeout(statusTimer); statusTimer = window.setTimeout(() => update(), 120); };
Focus.onDone = (m) => toast(m === "focus" ? "Focus block done. Take a short break." : "Break's over. Ready for the next block?");
wireData();
watchActivity();
watchHash();
Router.open = (r) => {
  if (r.view === "path" && r.id) openPath(r.id);
  else if (r.view === "course" && r.id) openCourse(r.id);
  else if (r.view === "new" || r.view === "build") goNew();
  else go(r.view);
};

async function boot(data: any) {
  createRoot(document.getElementById("app") as HTMLElement).render(<App />);
  await Promise.all([initSample(), Storage.init(), initExtras()]);
  Cfg.accountName = extras.name;
  initVoice();
  const s = app();
  try { const d = await Storage.loadAll(); applyLoaded(d); s.paths = d.paths; }
  catch { s.loadError = "Couldn't load your saved work right now. Check your connection, then reload."; }
  s.boot = "ready";
  const r = data && data.view ? { view: data.view, id: data.pathId || data.courseId } : parse(location.hash);
  if (data && data.pathTab) s.pathTab = data.pathTab;
  Router.open(r);
  update();
}

hot.snapshot?.(() => ({ view: app().view, pathId: app().pathId, courseId: app().courseId, pathTab: app().pathTab }));
if (hot.ready) hot.ready(boot); else boot(hot.data || {});
