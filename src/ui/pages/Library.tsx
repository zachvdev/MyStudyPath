/* The library (every path, grouped by course, with search, filters and sorting) and a
   course's own page (its paths, exams, mastery and notes). */
import { useState } from "react";
import { keyTime } from "../../core/activity";
import { colorVar, courseById, courseLabel, courseOf, sortedCourses, type Course } from "../../core/courses";
import { counts, progressPct } from "../../core/model";
import { noteSnippet, Notes } from "../../core/notes";
import { daysUntil, examFor, inDays, linksPath, Planner, sortEvents } from "../../core/planner";
import type { Path } from "../../core/types";
import { fmtDay, fmtMin, plural } from "../../core/util";
import { go, goNew, openCourse, updateCourse } from "../../flow";
import { openDialog, update, useApp } from "../../state/store";
import { HBars } from "../charts";
import { cx } from "../dom";
import { IconArchive, IconBook, IconCal, IconNote, IconPencil, IconPlus, IconSearch, IconTrash, IconRight } from "../icons";
import { Card, ColorDot, Empty, Menu, Seg, Stat } from "../kit";
import { PathCard } from "../pathcard";

type Filter = "active" | "done" | "archived" | "all";
type Sort = "recent" | "name" | "progress" | "exam";
const sorters: Record<Sort, (a: Path, b: Path) => number> = {
  recent: (a, b) => b.updatedAt - a.updatedAt,
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
  progress: (a, b) => progressPct(a) - progressPct(b),
  exam: (a, b) => { const ea = examFor(a), eb = examFor(b); return (ea ? daysUntil(ea.date) : 9999) - (eb ? daysUntil(eb.date) : 9999); },
};
const keep = (p: Path, f: Filter) => f === "all" ? true : f === "archived" ? !!p.archived : !p.archived && (f === "done" ? p.phase === "complete" || p.phase === "review" : p.phase !== "complete" && p.phase !== "review");

export function Library() {
  const s = useApp();
  const [q, setQ] = useState(""), [f, setF] = useState<Filter>("active"), [sort, setSort] = useState<Sort>("recent");
  const ql = q.trim().toLowerCase();
  const list = s.paths.filter((p) => keep(p, f) && (!ql || p.title.toLowerCase().includes(ql) || p.map.concepts.some((c) => c.name.toLowerCase().includes(ql)))).sort(sorters[sort]);
  const groups = [...sortedCourses(true).map((c) => ({ c, ps: list.filter((p) => courseOf(p) === c.id) })), { c: null as Course | null, ps: list.filter((p) => !courseOf(p)) }].filter((g) => g.ps.length);
  const counts4: Record<Filter, number> = { active: s.paths.filter((p) => keep(p, "active")).length, done: s.paths.filter((p) => keep(p, "done")).length, archived: s.paths.filter((p) => p.archived).length, all: s.paths.length };
  return (
    <div className="view">
      <header className="page-h">
        <div><h1 className="title">Library</h1><p className="lead m0">{plural(s.paths.length, "study path")} in {plural(sortedCourses().length, "course")}.</p></div>
        <div className="row gap-s"><button className="btn" onClick={() => openDialog("course")}><IconPlus />New course</button><button className="btn primary" onClick={() => goNew("")}><IconPlus />New path</button></div>
      </header>
      <div className="toolbar">
        <label className="search-in"><IconSearch /><input type="text" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Search paths and concepts" aria-label="Search paths and concepts" /></label>
        <Seg label="Show" value={f} onChange={setF} options={[{ id: "active", name: `Active ${counts4.active}` }, { id: "done", name: `Completed ${counts4.done}` }, { id: "archived", name: `Archived ${counts4.archived}` }, { id: "all", name: "All" }]} small />
        <label className="sel"><span className="sr">Sort by</span><select value={sort} onChange={(e: any) => setSort(e.target.value)}><option value="recent">Recently studied</option><option value="exam">Exam date</option><option value="progress">Least progress</option><option value="name">Name</option></select></label>
      </div>
      {!s.paths.length ? <Empty icon={<IconBook />} title="Your library is empty" text="Build a study path from your class materials or any topic." action={<button className="btn primary" onClick={() => goNew("")}>New study path</button>} />
        : !groups.length ? <Empty title="Nothing matches" text={q ? `No paths or concepts match “${q}”.` : "No paths in this view."} action={<button className="btn sm" onClick={() => { setQ(""); setF("all"); }}>Show everything</button>} />
        : groups.map((g) => (
          <section key={g.c ? g.c.id : "none"} className="lib-group">
            <div className="sec-h">
              {g.c ? <button className="lib-course" onClick={() => openCourse(g.c!.id)}><ColorDot color={colorVar(g.c.color)} size={12} /><h2>{courseLabel(g.c)}</h2>{g.c.archived ? <span className="pill">Archived</span> : null}<IconRight /></button> : <h2>Not in a course</h2>}
              <span className="meta">{plural(g.ps.length, "path")}</span>
            </div>
            <div className="pgrid">{g.ps.map((p) => <PathCard key={p.id} p={p} />)}</div>
          </section>
        ))}
    </div>
  );
}

export function CoursePage() {
  const s = useApp(), c = courseById(s.courseId);
  if (!c) return <div className="view"><Empty title="This course isn't here anymore" action={<button className="btn" onClick={() => go("library")}>Back to the library</button>} /></div>;
  const ps = s.paths.filter((p) => courseOf(p) === c.id && !p.archived);
  const solid = ps.reduce((n, p) => n + counts(p).solid, 0), total = ps.reduce((n, p) => n + p.map.concepts.length, 0);
  const time = ps.reduce((n, p) => n + p.time.totalMs, 0);
  const evs = Planner.events.filter((e) => e.course === c.id || ps.some((p) => linksPath(e, p.id))).filter((e) => e.kind !== "session").sort(sortEvents);
  const next = evs.find((e) => !e.done && daysUntil(e.date) >= 0);
  const notes = Notes.list.filter((n) => n.course === c.id || ps.some((p) => p.id === n.path)).slice(0, 6);
  return (
    <div className="view" style={{ ["--pc" as any]: colorVar(c.color) }}>
      <header className="page-h course-h">
        <div className="course-band" aria-hidden="true" />
        <div><div className="eyebrow2"><ColorDot color={colorVar(c.color)} />Course{c.term ? ` · ${c.term}` : ""}</div><h1 className="title">{c.code ? `${c.code} · ` : ""}{c.name}</h1>{c.instructor ? <p className="lead m0">{c.instructor}</p> : null}</div>
        <div className="row gap-s">
          <button className="btn" onClick={() => openDialog("event", undefined, { kind: "exam", course: c.id })}><IconCal />Add exam</button>
          <button className="btn primary" onClick={() => goNew(c.id)}><IconPlus />New path</button>
          <Menu label="Course options" items={[
            { label: "Edit course", icon: <IconPencil />, run: () => openDialog("course", c.id) },
            { label: c.archived ? "Unarchive" : "Archive course", icon: <IconArchive />, run: () => updateCourse(c.id, { archived: !c.archived }) },
            { label: "Delete course", icon: <IconTrash />, danger: true, run: () => openDialog("delete-course", c.id) },
          ]} />
        </div>
      </header>
      <div className="stats4">
        <Stat label="Paths" value={ps.length} foot={ps.filter((p) => p.phase === "complete").length ? `${ps.filter((p) => p.phase === "complete").length} complete` : "In progress"} />
        <Stat label="Concepts solid" value={solid} unit={`of ${total}`} foot={total ? `${Math.round((solid / total) * 100)}% of the course` : ""} />
        <Stat label="Time studied" value={fmtMin(time)} foot="Across these paths" />
        <Stat label="Next exam" value={next ? (daysUntil(next.date) <= 0 ? "Today" : daysUntil(next.date)) : "–"} unit={next && daysUntil(next.date) > 0 ? "days" : ""} foot={next ? `${next.title}, ${fmtDay(keyTime(next.date))}` : "None scheduled"} />
      </div>
      <div className="grid12">
        <section className="span8 stack-s" aria-label="Paths">
          <div className="sec-h"><h2>Paths</h2></div>
          {ps.length ? <div className="pgrid">{ps.sort(sorters.recent).map((p) => <PathCard key={p.id} p={p} />)}</div>
            : <Empty title="No paths in this course yet" text="Build one from this course's materials." action={<button className="btn primary" onClick={() => goNew(c.id)}>New path</button>} />}
        </section>
        <div className="span4 stack">
          <Card title="Exams and deadlines" icon={<IconCal />}>
            {evs.length ? <ul className="uplist">{evs.slice(-8).map((e) => (
              <li key={e.id} className={cx(e.done && "done")} style={{ ["--sc" as any]: colorVar(c.color) }}>
                <span className={cx("upday", daysUntil(e.date) <= 3 && daysUntil(e.date) >= 0 && "hot")}><b className="tnum">{daysUntil(e.date) < 0 ? "–" : daysUntil(e.date) === 0 ? "Today" : daysUntil(e.date)}</b>{daysUntil(e.date) > 0 ? <span>days</span> : null}</span>
                <span className="up-t"><b>{e.title}</b><span className="meta">{fmtDay(keyTime(e.date))} · {inDays(e.date)}</span></span>
                <button className="iconbtn ghost sm" aria-label={`Edit ${e.title}`} onClick={() => openDialog("event", e.id)}><IconPencil /></button>
              </li>))}</ul> : <p className="meta m0">No exams yet. Adding one lets your paths pace themselves to it.</p>}
          </Card>
          {ps.length ? <Card title="Mastery by path">
            <HBars label="Progress per path" rows={ps.map((p) => ({ name: p.title, v: progressPct(p), color: colorVar(c.color) }))} fmt={(v) => `${Math.round(v)}%`} />
          </Card> : null}
          <Card title="Notes" icon={<IconNote />} action={<button className="btn sm ghost" onClick={() => go("notebook")}>Notebook</button>}>
            {notes.length ? <ul className="notelist mini">{notes.map((n) => <li key={n.id}><button onClick={() => { go("notebook"); update((x) => { x.ui.note = n.id; }); }}><b>{n.title || "Untitled"}</b><span className="meta">{noteSnippet(n, 80)}</span></button></li>)}</ul> : <p className="meta m0">Notes you take on these paths appear here.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
