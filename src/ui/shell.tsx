/* The app's frame: the sidebar (pages, courses, weekly goal), the top bar (search, focus
   timer, save status), the bottom tab bar on phones, the command palette and the toast. */
import { useEffect, useRef, useState } from "react";
import { ModelSeen } from "../ai/opus";
import { sumDays, weekKeys } from "../core/activity";
import { colorVar, sortedCourses } from "../core/courses";
import { Focus, focusLeft, pauseFocus, startFocus, stopFocus, tickFocus } from "../core/focus";
import { dueReview } from "../core/path";
import { eventsOn, openTasks } from "../core/planner";
import { search, type Hit, type Searchable } from "../core/search";
import { Cfg, displayName } from "../core/settings";
import { dueCount } from "../core/srs";
import { MIN, mmss } from "../core/util";
import { dayKey } from "../core/activity";
import { Storage } from "../runtime/storage";
import { go, goNew, lastPath, openConcept, openCourse, openPath, setHyper } from "../flow";
import { app, openDialog, update, useApp, type View } from "../state/store";
import { cx } from "./dom";
import {
  IconBook, IconCal, IconCards, IconChart, IconCollapse, IconDash, IconGear, IconMenu, IconNote, IconPause, IconPlay, IconPlus, IconSearch,
  IconSpark, IconTimer, IconX, Logo, IconSpeaker, IconStop, IconAgain, IconArrowRight
} from "./icons";
import { Ring } from "./kit";
import { useTick } from "./common";
import { saveSettings } from "../state/data";
import { MODES, THEMES, type Mode, type Theme } from "../core/look";
import { ModeSwitch, setLook } from "./parts/Appearance";
import { RATES, Voice, narrate, setRate, setVoice, stopVoice, voiceName, voiceOn } from "../voice/voice";
import { canDictate } from "../voice/dictate";

export const NAV: { view: View; name: string; icon: any }[] = [
  { view: "dashboard", name: "Dashboard", icon: <IconDash /> },
  { view: "library", name: "Library", icon: <IconBook /> },
  { view: "review", name: "Review", icon: <IconCards /> },
  { view: "planner", name: "Planner", icon: <IconCal /> },
  { view: "insights", name: "Insights", icon: <IconChart /> },
  { view: "notebook", name: "Notebook", icon: <IconNote /> },
  { view: "assistant", name: "Assistant", icon: <IconSpark /> },
];
export const VIEW_NAME: Partial<Record<View, string>> = Object.fromEntries(NAV.map((n) => [n.view, n.name]));
const navActive = (v: View, cur: View) => v === cur || (v === "library" && (cur === "course" || cur === "path" || cur === "new" || cur === "build"));

export const reviewBadge = () => dueCount(undefined, Cfg.s.newCardsPerDay) + app().paths.filter((p) => !p.archived && dueReview(p)).length;
const plannerBadge = () => eventsOn(dayKey()).filter((e) => !e.done && e.kind !== "class").length + openTasks().filter((t) => t.due && t.due <= dayKey()).length;

export function WeekGoal({ compact }: { compact?: boolean }) {
  const goal = Cfg.s.dailyGoalMin * 7, done = Math.round(sumDays(weekKeys(0)).ms / MIN);
  const pct = goal ? Math.min(1, done / goal) : 0;
  return (
    <button className={cx("weekgoal", compact && "compact")} onClick={() => go("insights")} aria-label={`Weekly goal: ${done} of ${goal} minutes`}>
      <Ring value={pct} size={compact ? 40 : 48} stroke={5} label="" tone="on-ink"><span className="tnum">{Math.round(pct * 100)}%</span></Ring>
      {compact ? null : <span><b>Weekly goal</b><span className="meta-ink">{done} of {goal} min</span></span>}
    </button>
  );
}

export function Sidebar() {
  const s = useApp(), courses = sortedCourses(), col = s.ui.collapsed;
  const last = lastPath(s.paths), onLast = !!last && s.view === "path" && s.pathId === last.id;
  const badge: Partial<Record<View, number>> = { review: reviewBadge(), planner: plannerBadge() };
  return (
    <aside className={cx("side-nav", col && "col", s.ui.nav && "open")} aria-label="Main">
      <div className="sn-top">
        <button className="sn-brand" onClick={() => go("dashboard")} aria-label="MyStudyPath dashboard"><Logo size={30} /><span>MyStudyPath</span></button>
        <button className="iconbtn ink sn-col" aria-label={col ? "Expand sidebar" : "Collapse sidebar"} title={col ? "Expand" : "Collapse"} onClick={() => update((x) => { x.ui.collapsed = !x.ui.collapsed; })}><IconCollapse /></button>
        <button className="iconbtn ink sn-close" aria-label="Close menu" onClick={() => update((x) => { x.ui.nav = false; })}><IconX /></button>
      </div>
      <button className="btn sn-new" onClick={() => goNew("")} title="New study path"><IconPlus /><span>New study path</span></button>
      <nav className="sn-list">
        {last ? (
          <button className={cx("sn-item sn-resume", onLast && "on")} aria-current={onLast ? "page" : undefined} onClick={() => openPath(last.id, "study")}
            title={`Resume ${last.title}`} aria-label={`Resume ${last.title}`}>
            <IconArrowRight /><span>Resume {last.title}</span>
          </button>
        ) : null}
        {NAV.map((n) => { const on = navActive(n.view, s.view) && !(onLast && n.view === "library"); return (
          <button key={n.view} className={cx("sn-item", on && "on")} aria-current={on ? "page" : undefined} onClick={() => go(n.view)} title={n.name}>
            {n.icon}<span>{n.name}</span>{badge[n.view] ? <span className="sn-badge">{badge[n.view]! > 99 ? "99+" : badge[n.view]}</span> : null}
          </button>
        ); })}
      </nav>
      <div className="sn-sec">
        <div className="sn-h"><span>Courses</span><button className="iconbtn ink sm" aria-label="New course" title="New course" onClick={() => openDialog("course")}><IconPlus /></button></div>
        <div className="sn-courses">
          {courses.length ? courses.map((c) => (
            <button key={c.id} className={cx("sn-course", s.view === "course" && s.courseId === c.id && "on")} onClick={() => openCourse(c.id)} title={c.name}>
              <i style={{ background: colorVar(c.color) }} /><span>{c.code || c.name}</span>
            </button>
          )) : <p className="sn-empty">Group your paths by class or exam.</p>}
        </div>
      </div>
      <div className="sn-foot">
        <WeekGoal compact={col} />
        <div className="sn-prefs">
          <button className={cx("sn-item", s.view === "preferences" && "on")} onClick={() => go("preferences")} title="Preferences"><IconGear /><span>Preferences</span></button>
          <ModeSwitch />
        </div>
      </div>
    </aside>
  );
}

function SaveStatus() {
  useApp();
  if (Storage.mode === "memory") return <span className="savest warn" title="Nothing is being saved in this view.">Not saving</span>;
  if (Storage.mode === "local") return <span className="savest warn" title="Saved in this browser only. Open MyStudyPath from claude.ai to save to your account.">This device only</span>;
  return <span className={cx("savest", Storage.busy() && "busy")} title={Storage.busy() ? "Saving to your account" : "Everything is saved to your account"}><i />{Storage.busy() ? "Saving" : "Saved"}</span>;
}

function FocusTimer() {
  useTick(Focus.mode !== "idle");
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  useEffect(() => { tickFocus(); });
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key); };
  }, [open]);
  const left = focusLeft(), on = Focus.mode !== "idle";
  const set = (k: "focusLen" | "breakLen", v: number) => { Cfg.s[k] = v; saveSettings(); };
  return (
    <div className="focus" ref={wrap}>
      <button className={cx("btn sm ghost focus-btn", on && Focus.mode)} aria-expanded={open} onClick={() => setOpen(!open)} title="Focus timer">
        <IconTimer />{on ? <span className="tnum">{mmss(left)}</span> : <span className="hide-s">Focus</span>}
      </button>
      {open ? (
        <div className="pop focus-pop" role="dialog" aria-label="Focus timer">
          <div className="focus-big tnum">{on ? mmss(left) : mmss(Cfg.s.focusLen * MIN)}</div>
          <div className="meta center-t">{on ? (Focus.mode === "focus" ? (Focus.paused ? "Paused" : "Focus. One thing at a time.") : "Break. Step away from the screen.") : `${Focus.rounds} focus block${Focus.rounds === 1 ? "" : "s"} done`}</div>
          <div className="row center">
            {on ? <><button className="btn sm" onClick={() => { pauseFocus(); update(); }}>{Focus.paused ? <><IconPlay />Resume</> : <><IconPause />Pause</>}</button><button className="btn sm ghost" onClick={() => { stopFocus(); update(); }}>Stop</button></>
              : <><button className="btn sm primary" onClick={() => { startFocus("focus"); update(); }}><IconPlay />Focus {Cfg.s.focusLen} min</button><button className="btn sm ghost" onClick={() => { startFocus("break"); update(); }}>Break {Cfg.s.breakLen} min</button></>}
          </div>
          <div className="focus-set">
            <label>Focus <select value={Cfg.s.focusLen} onChange={(e: any) => set("focusLen", Number(e.target.value))}>{[15, 20, 25, 30, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
            <label>Break <select value={Cfg.s.breakLen} onChange={(e: any) => set("breakLen", Number(e.target.value))}>{[3, 5, 10, 15, 20].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* Voice, on every screen: Claude reads each step aloud (pick a voice, a speed; stop or replay),
   and a note on speaking answers. Where the platform doesn't offer Claude's voice, the menu says
   so instead of the control quietly vanishing. */
export const VOICE_MISSING = "Claude's voice isn't available where you're viewing MyStudyPath right now (it can be turned off for an account, and isn't offered in every app or browser), so steps stay as text.";
export const MIC_MISSING = "Speaking your answers works in Chrome or Edge, and in the Claude desktop app's main window.";
function VoiceMenu() {
  const s = useApp();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!Voice.ready) return null;
  const avail = !!Voice.t, on = voiceOn(), studying = s.view === "path" && s.pathTab === "study";
  return (
    <div className="voice" ref={wrap}>
      <button className={cx("btn sm ghost voice-btn", on && "on", Voice.speaking && "speaking", !avail && "off")} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}
        title={avail ? (on ? `Reading aloud: ${voiceName(Voice.voice)}` : "Read steps aloud") : "Read aloud isn't available here"}>
        <IconSpeaker /><span className="hide-s">{on ? voiceName(Voice.voice) : "Voice"}</span>
      </button>
      {on && Voice.speaking ? <button className="iconbtn ghost voice-stop" aria-label="Stop talking" title="Stop talking" onClick={() => stopVoice()}><IconStop /></button> : null}
      {open ? (
        <div className="pop voice-pop" role="dialog" aria-label="Voice">
          <div className="sub-h">Read steps aloud</div>
          {avail ? <>
            <div className="seg voice-seg" role="radiogroup" aria-label="Voice">
              {["off", ...Voice.voices].map((v) => <button key={v} type="button" role="radio" aria-checked={Voice.voice === v} className={Voice.voice === v ? "on" : ""} onClick={() => setVoice(v)}>{v === "off" ? "Off" : voiceName(v)}</button>)}
            </div>
            {on ? <>
              <div className="seg voice-seg" role="radiogroup" aria-label="Speed">
                {RATES.map((r) => <button key={r} type="button" role="radio" aria-checked={Voice.rate === r} className={Voice.rate === r ? "on" : ""} onClick={() => setRate(r)}>{r.toFixed(2)}×</button>)}
              </div>
              {studying ? <button className="btn sm" onClick={() => (Voice.speaking ? stopVoice() : narrate(true))}>{Voice.speaking ? <><IconStop />Stop talking</> : <><IconAgain />Say this step again</>}</button> : null}
            </> : null}
            <p className="meta m0">{on ? "Claude reads each step's question and choices, and tells you whether you got it right. Everything stays on screen too." : "Pick a voice and Claude reads each step to you as you study."}</p>
          </> : <p className="meta m0">{VOICE_MISSING}</p>}
          <div className="sub-h">Speak your answers</div>
          <p className="meta m0">{canDictate() ? "Press the mic beside a chat or answer box and talk; your words appear as you speak." : MIC_MISSING}</p>
        </div>
      ) : null}
    </div>
  );
}

function ModelTag() {
  const m = ModelSeen.now; if (!m) return null;
  const tip = m.exact ? `Your tutor is running on ${m.name}` : `Your tutor is running on the ${m.name} model your plan allows`;
  return <span className="model-tag" title={tip}><span className="model-dot" aria-hidden="true" />{m.name}</span>;
}

export function Topbar({ title, crumbs }: { title: string; crumbs?: any }) {
  return (
    <header className="topbar2">
      <button className="iconbtn ghost tb-menu" aria-label="Open menu" onClick={() => update((s) => { s.ui.nav = true; })}><IconMenu /></button>
      <div className="tb-title">{crumbs || <span className="tb-t">{title}</span>}</div>
      <button className="searchbtn" onClick={() => update((s) => { s.ui.palette = true; })} aria-label="Search and commands">
        <IconSearch /><span className="hide-s">Search paths, concepts, notes…</span><kbd className="hide-s">⌘K</kbd>
      </button>
      <span className="spacer" />
      <ModelTag />
      <SaveStatus />
      <VoiceMenu />
      <FocusTimer />
    </header>
  );
}

export function MobileTabs() {
  const s = useApp(), items = NAV.slice(0, 4);
  return (
    <nav className="mtabs" aria-label="Main">
      {items.map((n) => <button key={n.view} className={navActive(n.view, s.view) ? "on" : ""} onClick={() => go(n.view)}>{n.icon}<span>{n.name}</span>{n.view === "review" && reviewBadge() ? <i className="mt-dot" /> : null}</button>)}
      <button className={s.ui.nav ? "on" : ""} onClick={() => update((x) => { x.ui.nav = true; })}><IconMenu /><span>More</span></button>
    </nav>
  );
}

/* ⌘K: jump anywhere, or run an action. */
export function Palette() {
  const s = useApp();
  const [q, setQ] = useState(""), [i, setI] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const close = () => update((x) => { x.ui.palette = false; });
  const fixed: Searchable[] = [
    ...NAV.map((n) => ({ kind: "page" as const, id: n.view, title: n.name, sub: "Page" })),
    { kind: "page", id: "preferences", title: "Preferences", sub: "Page" },
    { kind: "action", id: "new", title: "New study path", sub: "Action", keys: "create build materials" },
    { kind: "action", id: "review", title: "Review due flashcards", sub: "Action", keys: "cards spaced repetition" },
    { kind: "action", id: "exam", title: "Add an exam", sub: "Action", keys: "calendar test date" },
    { kind: "action", id: "plan", title: "Plan my week", sub: "Action", keys: "schedule sessions" },
    { kind: "action", id: "note", title: "New note", sub: "Action", keys: "notebook write" },
    { kind: "action", id: "course", title: "New course", sub: "Action", keys: "class subject" },
    { kind: "action", id: "focus", title: "Start a focus block", sub: "Action", keys: "timer pomodoro" },
    ...(s.view === "path" && s.pathTab === "study" ? [{ kind: "action" as const, id: "hyper", title: s.ui.hyper ? "Exit Hyper Focus" : "Hyper Focus", sub: "Study layout", keys: "focus mode distraction hide minimal zen only this step" }] : []),
    // Appearance commands only show once you type, so they don't crowd the empty list.
    ...(q.trim() ? THEMES : []).map((t) => ({ kind: "action" as const, id: "theme:" + t.id, title: `Theme: ${t.name}`, sub: Cfg.s.theme === t.id ? "Current theme" : "Appearance", keys: "look colours colors style appearance" })),
    ...(q.trim() ? MODES : []).map((m) => ({ kind: "action" as const, id: "mode:" + m.id, title: m.id === "auto" ? "Auto light or dark (match device)" : `${m.name} mode`, sub: Cfg.s.mode === m.id ? "Current" : "Appearance", keys: "theme appearance night day dark light" })),
  ];
  const hits = search(q, fixed, s.paths);
  const run = (h: Hit) => {
    close();
    if (h.kind === "page") go(h.id as View);
    else if (h.kind === "path") openPath(h.id);
    else if (h.kind === "course") openCourse(h.id);
    else if (h.kind === "concept") { openPath(h.data.pathId, "concepts"); openConcept(h.data.pathId, h.id); }
    else if (h.kind === "note") { go("notebook"); update((x) => { x.ui.note = h.id; }); }
    else if (h.id === "new") goNew("");
    else if (h.id === "review") go("review");
    else if (h.id === "exam") { go("planner"); openDialog("event", undefined, { kind: "exam" }); }
    else if (h.id === "plan") { go("planner"); openDialog("planweek"); }
    else if (h.id === "note") { go("notebook"); update((x) => { x.ui.note = "new"; }); }
    else if (h.id === "course") openDialog("course");
    else if (h.id === "focus") { startFocus("focus"); update(); }
    else if (h.id === "hyper") setHyper(!s.ui.hyper);
    else if (h.id.startsWith("theme:")) setLook({ theme: h.id.slice(6) as Theme });
    else if (h.id.startsWith("mode:")) setLook({ mode: h.id.slice(5) as Mode });
  };
  const key = (e: any) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(0, i - 1)); }
    else if (e.key === "Enter" && hits[i]) { e.preventDefault(); run(hits[i]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  const KIND: Record<string, string> = { page: "Page", action: "Action", path: "Path", course: "Course", concept: "Concept", note: "Note" };
  return (
    <div className="overlay top" onMouseDown={(e: any) => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search and commands">
        <div className="pal-in"><IconSearch /><input ref={input} value={q} placeholder="Search or type a command" aria-label="Search" onKeyDown={key}
          onChange={(e: any) => { setQ(e.target.value); setI(0); }} role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={hits[i] ? `pal-${i}` : undefined} /><kbd>Esc</kbd></div>
        <ul className="pal-list" id="pal-list" role="listbox">
          {hits.length ? hits.map((h, k) => (
            <li key={h.kind + h.id + k} id={`pal-${k}`} role="option" aria-selected={k === i} className={k === i ? "on" : ""} onMouseEnter={() => setI(k)} onMouseDown={(e: any) => { e.preventDefault(); run(h); }}>
              <span className="pal-k">{KIND[h.kind]}</span><span className="pal-t">{h.title}</span>{h.sub && h.kind !== "page" && h.kind !== "action" ? <span className="pal-s">{h.sub}</span> : null}
            </li>
          )) : <li className="pal-none">Nothing matches “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}

export function Toast() {
  const s = useApp();
  return (
    <div id="toast" className={cx(s.toast && "show", s.toast && !s.toast.action && "info")} role="status" aria-live="polite">
      {s.toast ? <>{s.toast.text}{s.toast.action ? <button className="toast-a" onClick={() => { s.toast!.action!.run(); update((x) => { x.toast = null; }); }}>{s.toast.action.label}</button> : null}</> : null}
    </div>
  );
}
export const greeting = () => { const h = new Date().getHours(), n = displayName(); return `${h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}${n ? `, ${n}` : ""}`; };
