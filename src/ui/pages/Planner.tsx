/* The planner: a month calendar of exams, deadlines, classes and study sessions; the day's
   agenda; to-dos; and "Plan my week", which fills the calendar with study sessions. */
import { useState } from "react";
import { addDays, dayAct, dayKey, keyTime } from "../../core/activity";
import { colorVar, courseById, courseLabel, courseOf, sortedCourses } from "../../core/courses";
import type { Path } from "../../core/types";
import { EVENT_KINDS, Planner, addTask, daysUntil, eventsOn, evPaths, inDays, planWeek, removeEvent, removeTask, toggleTask, updateEvent, upcoming, type PlanEvent } from "../../core/planner";
import { Cfg } from "../../core/settings";
import { dueCount } from "../../core/srs";
import { MIN, fmtDay, plural } from "../../core/util";
import { openPath } from "../../flow";
import { saveSettings } from "../../state/data";
import { app, closeDialog, openDialog, pathById, toast, useApp } from "../../state/store";
import { cx } from "../dom";
import { Check, IconCal, IconCheck, IconLeft, IconPencil, IconPlus, IconRight, IconTrash, IconSpark } from "../icons";
import { Card, Empty, Modal } from "../kit";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const evColor = (e: PlanEvent) => { const c = courseById(e.course) || evPaths(e).map((id) => courseById(pathById(id)?.course)).find(Boolean) || null; return c ? colorVar(c.color) : e.kind === "exam" ? "var(--bad)" : "var(--c-none)"; };

export function PlannerPage() {
  useApp();
  const today = dayKey();
  const [month, setMonth] = useState(() => today.slice(0, 7)), [sel, setSel] = useState(today), [task, setTask] = useState(""), [due, setDue] = useState("");
  const first = month + "-01", start = addDays(first, -((new Date(keyTime(first)).getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const shift = (n: number) => { const d = new Date(keyTime(first)); d.setMonth(d.getMonth() + n); setMonth(dayKey(d.getTime()).slice(0, 7)); };
  const dayEvents = eventsOn(sel), act = dayAct(sel);
  const tasks = Planner.tasks.slice().sort((a, b) => +a.done - +b.done || (a.due || "9999").localeCompare(b.due || "9999"));
  return (
    <div className="view">
      <header className="page-h"><div><h1 className="title">Planner</h1><p className="lead m0">{(() => { const u = upcoming(60, ["exam"]); return u.length ? `${plural(u.length, "exam")} coming up. Next: ${u[0].title}, ${inDays(u[0].date).toLowerCase()}.` : "Add your exams and deadlines; your paths and dashboard pace themselves to them."; })()}</p></div>
        <div className="row gap-s"><button className="btn" onClick={() => openDialog("event", undefined, { date: sel })}><IconPlus />Add to calendar</button><button className="btn primary" onClick={() => openDialog("planweek")}><IconSpark />Plan my week</button></div></header>
      <div className="grid12">
        <section className="card2 span8 cal" aria-label="Calendar">
          <div className="cal-h"><button className="iconbtn ghost" aria-label="Previous month" onClick={() => shift(-1)}><IconLeft /></button>
            <h2>{new Date(keyTime(first)).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
            <button className="iconbtn ghost" aria-label="Next month" onClick={() => shift(1)}><IconRight /></button>
            <button className="btn sm ghost" onClick={() => { setMonth(today.slice(0, 7)); setSel(today); }}>Today</button></div>
          <div className="cal-grid" role="grid">
            {DOW.map((d) => <div key={d} className="cal-dow" role="columnheader">{d}</div>)}
            {cells.map((k) => {
              const evs = eventsOn(k), out = k.slice(0, 7) !== month, studied = Math.round(dayAct(k).ms / MIN);
              return (
                <button key={k} role="gridcell" className={cx("cal-d", out && "out", k === today && "today", k === sel && "sel")} onClick={() => setSel(k)} aria-label={`${fmtDay(keyTime(k))}: ${plural(evs.length, "item")}`}>
                  <span className="cal-n">{Number(k.slice(8))}</span>
                  {studied ? <span className="cal-st" title={`${studied} min studied`} style={{ opacity: Math.min(1, 0.3 + studied / 90) }} /> : null}
                  <span className="cal-evs">{evs.slice(0, 3).map((e) => <span key={e.id} className={cx("cal-ev", e.kind, e.done && "done")} style={{ ["--ec" as any]: evColor(e) }}>{e.time && e.kind !== "exam" ? e.time + " " : ""}{e.title}</span>)}{evs.length > 3 ? <span className="meta sm">+{evs.length - 3} more</span> : null}</span>
                </button>
              );
            })}
          </div>
          <div className="lvkey cal-key">{EVENT_KINDS.slice(0, 4).map((k) => <span key={k.id}><i className={`ek ${k.id}`} />{k.name}</span>)}<span><i className="ek studied" />Studied</span></div>
        </section>
        <div className="span4 stack">
          <Card title={sel === today ? "Today" : fmtDay(keyTime(sel))} icon={<IconCal />} sub={act.ms ? `${Math.round(act.ms / MIN)} min studied${act.cards ? ` · ${act.cards} cards` : ""}` : inDays(sel)}
            action={<button className="btn sm" onClick={() => openDialog("event", undefined, { date: sel })}><IconPlus />Add</button>}>
            {dayEvents.length ? <ul className="agenda">{dayEvents.map((e) => {
              const linked = evPaths(e).map(pathById).filter(Boolean) as Path[], p = linked[0] || null;
              return (
                <li key={e.id} className={cx(e.done && "done")} style={{ ["--ec" as any]: evColor(e) }}>
                  <span className="ag-time tnum">{e.time || "All day"}</span>
                  <span className="ag-t"><b>{e.title}</b><span className="meta">{EVENT_KINDS.find((k) => k.id === e.kind)?.name}{e.dur ? ` · ${e.dur} min` : ""}{e.auto ? " · planned for you" : ""}{e.kind !== "session" && linked.length ? ` · ${linked.length === 1 ? linked[0].title : `${linked.length} paths`}` : ""}</span></span>
                  <span className="row gap-xs">
                    {p && e.kind === "session" && !e.done ? <button className="btn sm" onClick={() => openPath(p.id, "study")}>Study</button> : null}
                    <button className="iconbtn ghost sm" aria-label={e.done ? "Mark not done" : "Mark done"} title={e.done ? "Mark not done" : "Mark done"} onClick={() => updateEvent(e.id, { done: !e.done })}><IconCheck /></button>
                    <button className="iconbtn ghost sm" aria-label={`Edit ${e.title}`} onClick={() => openDialog("event", e.id)}><IconPencil /></button>
                  </span>
                </li>
              );
            })}</ul> : <p className="meta m0">Nothing planned{sel === today && dueCount() ? `. ${plural(dueCount(), "flashcard")} due.` : "."}</p>}
          </Card>
          <Card title="To-do" icon={<IconCheck />}>
            <form className="row gap-s" onSubmit={(e: any) => { e.preventDefault(); if (!task.trim()) return; addTask({ title: task.trim(), ...(due ? { due } : {}), pri: 1 }); setTask(""); setDue(""); }}>
              <input type="text" className="grow" placeholder="Add a to-do" aria-label="New to-do" value={task} onChange={(e: any) => setTask(e.target.value)} />
              <input type="date" aria-label="Due date" value={due} onChange={(e: any) => setDue(e.target.value)} className="datein" />
              <button className="btn sm primary" disabled={!task.trim()}>Add</button>
            </form>
            {tasks.length ? <ul className="todo">{tasks.map((t) => (
              <li key={t.id} className={t.done ? "done" : ""}><label><input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id)} /><span>{t.title}</span></label>
                {t.due ? <span className={cx("meta", !t.done && t.due < today && "redtext")}>{inDays(t.due)}</span> : null}
                <button className="iconbtn ghost sm" aria-label={`Delete ${t.title}`} onClick={() => removeTask(t.id)}><IconTrash /></button></li>
            ))}</ul> : <p className="meta m0">Homework, readings, anything with a due date.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* Add or edit a calendar item. */
export function EventDialog({ id, data }: { id?: string; data?: any }) {
  const e0 = id ? Planner.events.find((x) => x.id === id) : null;
  const [f, setF] = useState<PlanEvent>(() => e0 ? { ...e0 } : { id: "", kind: data?.kind || "exam", title: data?.title || "", date: data?.date || addDays(dayKey(), 7), ...(data?.course ? { course: data.course } : {}), ...(data?.paths?.length ? { paths: data.paths.slice() } : {}) });
  const set = (patch: Partial<PlanEvent>) => setF({ ...f, ...patch });
  // Every path you could link (archived ones only if already linked), the chosen course's first.
  const picked = evPaths(f), inCourse = (p: Path) => !!f.course && courseOf(p) === f.course;
  const choices = app().paths.filter((p) => !p.archived || picked.includes(p.id)).sort((a, b) => +inCourse(b) - +inCourse(a));
  const toggle = (id: string) => { const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]; set({ paths: next.length ? next : undefined }); };
  const courseName = courseById(f.course) ? courseLabel(courseById(f.course)!) : "";
  const save = () => {
    if (!f.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return;
    const clean: Partial<PlanEvent> = { kind: f.kind, title: f.title.trim(), date: f.date, time: f.time || undefined, dur: f.dur || undefined, course: f.course || undefined, paths: picked.length ? picked : undefined, note: f.note || undefined };
    if (e0) updateEvent(e0.id, { ...clean, auto: false });
    else { Planner.events.push({ ...(clean as PlanEvent), id: "e" + Date.now().toString(36) }); Planner.onChange(); }
    closeDialog(); toast(e0 ? "Saved" : `${EVENT_KINDS.find((k) => k.id === f.kind)!.name} added for ${fmtDay(keyTime(f.date))}`);
  };
  return (
    <Modal title={e0 ? "Edit" : "Add to calendar"} onClose={closeDialog} foot={<>
      {e0 ? <button className="btn danger-o" onClick={() => { removeEvent(e0.id); closeDialog(); }}><IconTrash />Delete</button> : null}<span className="spacer" />
      <button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={!f.title.trim()} onClick={save}>Save</button></>}>
      <form className="stack-s" onSubmit={(e: any) => { e.preventDefault(); save(); }}>
        <div className="seg" role="radiogroup" aria-label="Kind">{EVENT_KINDS.map((k) => <button type="button" key={k.id} role="radio" aria-checked={f.kind === k.id} className={f.kind === k.id ? "on" : ""} onClick={() => set({ kind: k.id })}>{k.name}</button>)}</div>
        <label className="field"><span className="field-l">Title</span><input type="text" data-autofocus value={f.title} placeholder={f.kind === "exam" ? "Midterm 2" : f.kind === "deadline" ? "Lab report due" : "Title"} onChange={(e: any) => set({ title: e.target.value })} /></label>
        <div className="grid3">
          <label className="field"><span className="field-l">Date</span><input type="date" value={f.date} onChange={(e: any) => set({ date: e.target.value })} /></label>
          <label className="field"><span className="field-l">Time</span><input type="time" value={f.time || ""} onChange={(e: any) => set({ time: e.target.value })} /></label>
          <label className="field"><span className="field-l">Minutes</span><input type="number" min={5} max={600} step={5} value={f.dur || ""} placeholder="–" onChange={(e: any) => set({ dur: Number(e.target.value) || undefined })} /></label>
        </div>
        <label className="field"><span className="field-l">Course</span><select value={f.course || ""} onChange={(e: any) => set({ course: e.target.value || undefined })}><option value="">None</option>{sortedCourses().map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}</select></label>
        {choices.length ? (
          <div className="field" role="group" aria-labelledby="ev-paths-l">
            <span className="field-l" id="ev-paths-l">Study paths <span className="meta">· pick any that apply</span></span>
            <div className="chips ev-paths">{choices.map((p) => {
              const on = picked.includes(p.id), c = courseById(courseOf(p));
              return <button type="button" key={p.id} className={cx("chip sm", on && "on")} aria-pressed={on} onClick={() => toggle(p.id)} title={p.title}>
                {on ? <Check /> : <i className="ev-dot" style={{ background: c ? colorVar(c.color) : "var(--faint)" }} />}<span>{p.title}</span></button>;
            })}</div>
          </div>
        ) : null}
        {f.kind === "exam" ? <p className="meta m0">{picked.length ? `${picked.length === 1 ? "This path paces itself" : `These ${picked.length} paths pace themselves`} to this exam: high-yield concepts first, more test-style practice as it gets close.`
          : f.course ? `Every path in ${courseName} paces itself to this exam. Pick paths above to link only those.`
          : "Link it to a course or to paths so they pace themselves to it."}</p> : null}
        <label className="field"><span className="field-l">Note</span><input type="text" value={f.note || ""} placeholder="Room 204, chapters 4 to 7" onChange={(e: any) => set({ note: e.target.value })} /></label>
        <button hidden />
      </form>
    </Modal>
  );
}

/* Plan my week: availability per weekday, then sessions spread across paths. */
export function PlanWeekDialog() {
  const [week, setWeek] = useState(Cfg.s.week.slice()), [time, setTime] = useState(Cfg.s.planTime), [len, setLen] = useState(Cfg.s.sessionMin);
  const [made, setMade] = useState<PlanEvent[] | null>(null);
  const live = app().paths.filter((p) => !p.archived && p.phase !== "complete");
  const order = [1, 2, 3, 4, 5, 6, 0];
  const run = () => {
    Cfg.s.week = week; Cfg.s.planTime = time; Cfg.s.sessionMin = len; saveSettings();
    setMade(planWeek({ paths: app().paths.filter((p) => !p.archived), week, sessionMin: len, time, reviewMin: dueCount() ? 15 : 0 }));
  };
  return (
    <Modal title="Plan my week" wide onClose={closeDialog} foot={made ? <><button className="btn ghost" onClick={() => setMade(null)}>Change</button><button className="btn primary" onClick={closeDialog}>Done</button></> : <><button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={!live.length} onClick={run}>Plan the next 7 days</button></>}>
      {made ? (
        made.length ? <ul className="agenda wide">{made.map((e) => <li key={e.id} style={{ ["--ec" as any]: evColor(e) }}><span className="ag-time tnum">{new Date(keyTime(e.date)).toLocaleDateString(undefined, { weekday: "short" })} {e.time}</span><span className="ag-t"><b>{e.title}</b><span className="meta">{e.dur} min</span></span></li>)}</ul>
          : <Empty title="Nothing to plan" text="Either every path is finished or there's no time free this week." />
      ) : (
        <div className="stack">
          {!live.length ? <div className="banner">You don't have any paths in progress to plan for yet.</div> : <p className="m0">Sessions go to your {plural(live.length, "path")} in progress, weighted toward exams that are close and paths with the most left to learn. Your own calendar items stay as they are; sessions planned here before are replaced.</p>}
          <div className="avail">{order.map((d, i) => (
            <label key={d} className="field"><span className="field-l">{DOW[i]}</span>
              <select value={week[d]} onChange={(e: any) => { const w = week.slice(); w[d] = Number(e.target.value); setWeek(w); }}>{[0, 15, 30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m ? `${m} min` : "Off"}</option>)}</select></label>
          ))}</div>
          <div className="grid2">
            <label className="field"><span className="field-l">Start at</span><input type="time" value={time} onChange={(e: any) => setTime(e.target.value || "18:00")} /></label>
            <label className="field"><span className="field-l">Session length</span><select value={len} onChange={(e: any) => setLen(Number(e.target.value))}>{[20, 25, 30, 35, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
          </div>
          <p className="meta m0">That's {Math.round(week.reduce((a, b) => a + b, 0) / 60 * 10) / 10} hours a week. Exams in the next 30 days: {upcoming(30, ["exam"]).map((e) => `${e.title} (${daysUntil(e.date)} d)`).join(", ") || "none"}.</p>
        </div>
      )}
    </Modal>
  );
}
