/* The dashboard: the week in numbers, then one masonry board in order of priority: today's
   route, paths to continue, the assistant, what's coming up, what needs attention, study time,
   mastery by course, and consistency over the last few months. No card spans the board, so
   nothing waits for the tallest column and nothing leaves a hole. */
import { assistantSend } from "../../ai/assistant";
import { planning } from "../../ai/planner";
import { dayAct, dayKey, keyTime, lastDays, streak, sumDays, weekKeys } from "../../core/activity";
import { colorVar, courseById, courseOf, pathColor, sortedCourses } from "../../core/courses";
import { masteredByWeek, minutesByCourse, needsAttention, pctChange } from "../../core/insights";
import { counts, progressPct } from "../../core/model";
import { currentStage, dueReview, reviewName } from "../../core/path";
import { Planner, daysUntil, eventsOn, evPaths, examFor, inDays, linksPath, openTasks, toggleTask, updateEvent, upcoming, type PlanEvent } from "../../core/planner";
import { Cfg } from "../../core/settings";
import { dueCount } from "../../core/srs";
import { LEVEL_NAME, type Path } from "../../core/types";
import { MIN, fmtDay, plural } from "../../core/util";
import { go, goNew, openConcept, openCourse, openPath, startReview } from "../../flow";
import { openDialog, useApp } from "../../state/store";
import { Columns, Heat, Spark } from "../charts";
import { cx } from "../dom";
import { IconCal, IconCards, IconChart, IconCheck, IconFlame, IconPlus, IconRoute, IconSend, IconTarget, IconClock, IconAlert, IconBook, IconPlay, Logo } from "../icons";
import { Card, ColorDot, Empty, LevelBar, LevelPill, Masonry, Ring, Stat } from "../kit";
import { nextLine, pathAction, pathMenu } from "../pathcard";
import { Menu } from "../kit";
import { greeting } from "../shell";
import { MicButton } from "../parts/Mic";
import { joinSpoken } from "../../voice/dictate";

interface Stop { id: string; title: string; sub: string; time?: string; done?: boolean; color: string; label: string; run: () => void; urgent?: boolean }

/* Today's route: everything worth doing today, in a sensible order. */
function todayStops(paths: Path[]): Stop[] {
  const today = dayKey(), out: Stop[] = [], act = dayAct(today);
  const live = paths.filter((p) => !p.archived);
  for (const e of upcoming(3, ["exam", "deadline"])) {
    // "Prepare" opens the linked path with the most left to do.
    const p = live.filter((x) => linksPath(e, x.id)).sort((a, b) => progressPct(a) - progressPct(b))[0];
    out.push({ id: e.id, title: e.title, sub: `${e.kind === "exam" ? "Exam" : "Deadline"} · ${inDays(e.date)}${e.time ? ` at ${e.time}` : ""}`, color: e.course ? colorVar(courseById(e.course)?.color) : "var(--bad)", urgent: true,
      label: p ? "Prepare" : "Open", run: () => (p ? openPath(p.id) : go("planner")) });
  }
  const cards = dueCount(undefined, Cfg.s.newCardsPerDay);
  if (cards || act.cards) out.push({ id: "cards", title: cards ? `Review ${plural(cards, "flashcard")}` : "Flashcards reviewed", sub: cards ? `About ${Math.max(1, Math.round(cards * 0.25))} min · spaced repetition` : `${act.cards} today`, done: !cards && act.cards > 0, color: "var(--accent)", label: "Review", run: () => go("review") });
  for (const p of live) { const r = dueReview(p); if (r) out.push({ id: "rv" + p.id, title: `${reviewName(r.n)}: ${p.title}`, sub: "About 15 to 20 min · keeps it solid", color: pathColor(p), label: "Start", run: () => startReview(p, r.n) }); }
  const sessions = eventsOn(today).filter((e) => e.kind === "session");
  for (const e of sessions) {
    const p = paths.find((x) => linksPath(e, x.id));
    const studied = p ? Math.round((act.paths[p.id] || 0) / MIN) : 0, done = e.done || (!!e.dur && studied >= e.dur * 0.7);
    out.push({ id: e.id, title: e.title, sub: `${e.time || "Any time"} · ${e.dur || 30} min${p && studied ? ` · ${studied} min done` : ""}`, time: e.time, done, color: p ? pathColor(p) : "var(--muted)",
      label: p ? pathAction(p).label : e.title === "Flashcard review" ? "Review" : "Open", run: () => (p ? pathAction(p).run() : e.title === "Flashcard review" ? go("review") : go("planner")) });
  }
  const planned = new Set(sessions.flatMap(evPaths));
  const active = live.filter((p) => !planned.has(p.id) && (p.blueprint || (p.phase !== "complete" && p.phase !== "review")))
    .sort((a, b) => { const ea = examFor(a), eb = examFor(b); return (ea ? daysUntil(ea.date) : 999) - (eb ? daysUntil(eb.date) : 999) || b.updatedAt - a.updatedAt; }).slice(0, sessions.length ? 1 : 3);
  for (const p of active) {
    const st = currentStage(p), studied = Math.round((act.paths[p.id] || 0) / MIN);
    out.push({ id: "p" + p.id, title: p.title, sub: p.blueprint ? "Blueprint ready to review" : `${st ? st.title : planning(p) ? "Planning next step" : "Next step"}${studied ? ` · ${studied} min today` : ""}`, color: pathColor(p), label: pathAction(p).label, run: pathAction(p).run });
  }
  for (const t of openTasks().filter((t) => t.due && t.due <= today).slice(0, 4)) out.push({ id: t.id, title: t.title, sub: t.due! < today ? `Overdue · was due ${fmtDay(keyTime(t.due!))}` : "To-do · due today", color: "var(--warn)", urgent: t.due! < today, label: "Done", run: () => toggleTask(t.id) });
  return out;
}

function Route({ stops }: { stops: Stop[] }) {
  if (!stops.length) return <Empty icon={<IconRoute />} title="Nothing on your route yet" text="Start a path, add an exam, or plan your week, and today's steps show up here." action={<><button className="btn primary sm" onClick={() => goNew("")}>New study path</button><button className="btn sm" onClick={() => { go("planner"); openDialog("planweek"); }}>Plan my week</button></>} />;
  const done = stops.filter((s) => s.done).length;
  return (
    <div className="route">
      <div className="route-meter" aria-label={`${done} of ${stops.length} done`}><span><b className="tnum">{done}</b> of {stops.length} done</span><div className="mini"><i style={{ width: `${(done / stops.length) * 100}%` }} /></div></div>
      <ol className="route-line">
        {stops.map((s, i) => (
          <li key={s.id} className={cx("stop", s.done && "done", s.urgent && "urgent")} style={{ ["--sc" as any]: s.color }}>
            <span className="stop-dot" aria-hidden="true">{s.done ? <IconCheck /> : i + 1}</span>
            <div className="stop-t"><b>{s.title}</b><span className="meta">{s.sub}</span></div>
            {!s.done ? <button className="btn sm stop-go" onClick={s.run}>{s.label}</button> : <span className="pill good">Done</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Upcoming() {
  const evs = upcoming(21, ["exam", "deadline", "class"]).slice(0, 5), tasks = openTasks().slice(0, 4);
  return (
    <Card title="Coming up" icon={<IconCal />} action={<button className="btn sm ghost" onClick={() => go("planner")}>Planner</button>}>
      {evs.length ? (
        <ul className="uplist">{evs.map((e: PlanEvent) => {
          const d = daysUntil(e.date);
          return (
            <li key={e.id} style={{ ["--sc" as any]: e.course ? colorVar(courseById(e.course)?.color) : "var(--muted)" }}>
              <span className={cx("upday", d <= 3 && "hot")}><b className="tnum">{d <= 0 ? "Today" : d}</b>{d > 0 ? <span>{d === 1 ? "day" : "days"}</span> : null}</span>
              <span className="up-t"><b>{e.title}</b><span className="meta">{e.kind === "exam" ? "Exam" : e.kind === "deadline" ? "Deadline" : "Class"} · {fmtDay(keyTime(e.date))}{e.time ? ` · ${e.time}` : ""}</span></span>
              {e.kind !== "class" ? <button className="iconbtn ghost sm" aria-label={`Mark ${e.title} done`} title="Mark done" onClick={() => updateEvent(e.id, { done: true })}><IconCheck /></button> : null}
            </li>
          );
        })}</ul>
      ) : <p className="meta m0">No exams or deadlines in the next 3 weeks.</p>}
      <div className="row gap-s"><button className="btn sm" onClick={() => openDialog("event", undefined, { kind: "exam" })}><IconPlus />Add exam</button><button className="btn sm ghost" onClick={() => openDialog("event", undefined, { kind: "deadline" })}>Add deadline</button></div>
      {tasks.length ? <><div className="sub-h">To-do</div><ul className="todo">{tasks.map((t) => <li key={t.id}><label><input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id)} /><span>{t.title}</span></label>{t.due ? <span className={cx("meta", t.due < dayKey() && "redtext")}>{inDays(t.due)}</span> : null}</li>)}</ul></> : null}
    </Card>
  );
}

function Assist() {
  const ask = (q: string) => { go("assistant"); assistantSend(q); };
  return (
    <section className="card2 assist-card" aria-label="Study assistant">
      <p className="assist-q"><span className="greet-mark sm" aria-hidden="true"><Logo size={22} /></span>What would you like to work on?</p>
      <form className="composer" onSubmit={(e: any) => { e.preventDefault(); const v = e.target.q.value.trim(); if (v) ask(v); }}>
        <textarea name="q" rows={2} placeholder="Ask your study assistant anything" aria-label="Ask your study assistant"
          onKeyDown={(e: any) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const v = e.target.value.trim(); if (v) ask(v); } }} />
        <div className="composer-bar"><span className="meta">Sees your paths, progress and calendar</span><span className="row gap-xs"><MicButton id="dash-ask" onText={(t) => { const el = document.querySelector<HTMLTextAreaElement>(".assist-card textarea"); if (el) el.value = joinSpoken(el.value, t); }} /><button className="btn primary sm" type="submit" aria-label="Ask"><IconSend /></button></span></div>
      </form>
      <div className="chips">{[["Quiz me", "Quiz me on my weakest concepts"], ["Plan my week", "Plan my week around my exams"], ["How am I doing?", "How am I doing this month?"]].map(([l, q]) => <button key={l} className="chip sm" onClick={() => ask(q)}>{l}</button>)}<button className="chip sm" onClick={() => go("assistant")}>Explain a topic</button></div>
    </section>
  );
}

/* Paths to continue: the most recent few, one compact row each (progress ring, name, what's
   next, mastery bar, the one button that matters). */
function PathRow({ p, first }: { p: Path; first: boolean }) {
  const pct = progressPct(p), act = pathAction(p), ex = examFor(p);
  return (
    <li className="prow" style={{ ["--pc" as any]: pathColor(p) }}>
      <Ring value={pct / 100} size={42} stroke={4} label={`${pct}% progress`}><span className="tnum">{pct}%</span></Ring>
      <button className="prow-name" onClick={() => openPath(p.id)}>{p.title}</button>
      <Menu className="prow-menu" label={`More for ${p.title}`} items={pathMenu(p)} />
      <span className="meta prow-next">{nextLine(p)}{ex && daysUntil(ex.date) <= 14 ? ` · ${ex.title} ${inDays(ex.date).toLowerCase()}` : ""}</span>
      <div className="prow-bar"><LevelBar p={p} thin /></div>
      <button className={cx("btn sm prow-go", first && "primary")} onClick={act.run}>{act.label}</button>
    </li>
  );
}

export function Dashboard() {
  const s = useApp(), paths = s.paths.filter((p) => !p.archived);
  // This week so far against the same days of last week, so Tuesday isn't compared with a whole week.
  const elapsed = weekKeys(0).filter((k) => k <= dayKey()).length;
  const wk = sumDays(weekKeys(0)), lastWk = sumDays(weekKeys(-1).slice(0, elapsed)), st = streak();
  const d7 = sumDays(lastDays(7)), p7 = sumDays(lastDays(7, lastDays(8)[0]));
  const acc = d7.right + d7.wrong ? Math.round((d7.right / (d7.right + d7.wrong)) * 100) : null;
  const accPrev = p7.right + p7.wrong ? Math.round((p7.right / (p7.right + p7.wrong)) * 100) : null;
  const solid = paths.reduce((n, p) => n + counts(p).solid, 0), total = paths.reduce((n, p) => n + p.map.concepts.length, 0);
  const mastered = masteredByWeek(paths, 1)[0].n;
  const k14 = lastDays(14), series = minutesByCourse(k14, s.paths).map((x) => ({ name: x.name, color: colorVar(x.color), values: x.values }));
  const stops = todayStops(s.paths), attention = needsAttention(paths, 5);
  const recent = [...paths].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);
  const next = upcoming(30, ["exam"])[0];
  const status = [stops.filter((x) => !x.done).length ? plural(stops.filter((x) => !x.done).length, "stop") + " on today's route" : "", next ? `${next.title} ${inDays(next.date).toLowerCase()}` : "", st.current ? `${st.current}-day streak` : ""].filter(Boolean).join(" · ");
  const heatKeys = lastDays(7 * 17);

  if (!s.paths.length) return <Welcome />;
  return (
    <div className="view dash">
      <header className="page-h">
        <div><h1 className="title greet"><span className="greet-mark" aria-hidden="true"><Logo size={34} /></span>{greeting()}</h1><p className="lead m0">{status || "A fresh start. Pick something small to do first."}</p></div>
        <div className="row gap-s"><button className="btn" onClick={() => go("review")}><IconCards />Review{dueCount(undefined, Cfg.s.newCardsPerDay) ? <span className="badge">{dueCount(undefined, Cfg.s.newCardsPerDay)}</span> : null}</button><button className="btn primary" onClick={() => goNew("")}><IconPlus />New path</button></div>
      </header>

      <div className="stats4">
        <Stat label="Studied this week" icon={<IconClock />} value={Math.round(wk.ms / MIN)} unit="min" delta={pctChange(wk.ms, lastWk.ms)} foot={<Spark values={weekKeys(0).map((k) => dayAct(k).ms)} label="Minutes per day this week" />} />
        <Stat label="Day streak" icon={<IconFlame />} value={st.current} unit={st.current === 1 ? "day" : "days"} foot={`Best: ${st.best}`} />
        <Stat label="Concepts solid" icon={<IconTarget />} value={solid} unit={`of ${total}`} foot={mastered ? `+${mastered} this week` : "Proven on a test"} />
        <Stat label="Accuracy, 7 days" icon={<IconCheck />} value={acc == null ? "–" : `${acc}%`} delta={acc != null && accPrev != null ? acc - accPrev : null} foot={d7.right + d7.wrong ? `${d7.right + d7.wrong} answers` : "No answers yet"} />
      </div>

      <Masonry min={330} max={3} label="Your dashboard">
        <Card title="Today's route" icon={<IconRoute />} sub={new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          action={<button className="btn sm ghost" onClick={() => { go("planner"); openDialog("planweek"); }}>Plan my week</button>}>
          <Route stops={stops} />
        </Card>
        <Card title="Continue learning" icon={<IconPlay />} sub={recent.length < paths.length ? `Your ${recent.length} most recent of ${paths.length} paths` : undefined}>
          {recent.length ? <ul className="prows">{recent.map((p, i) => <PathRow key={p.id} p={p} first={i === 0} />)}</ul> : <p className="meta m0">Every path is archived. Unarchive one from the Library, or start a new one.</p>}
        </Card>
        <Assist />
        <Upcoming />
        <Card title="Needs attention" icon={<IconAlert />} sub="Weak, missed or fading">
          {attention.length ? <ul className="attn">{attention.map((r) => (
            <li key={r.path.id + r.id}><button onClick={() => { openPath(r.path.id, "concepts"); openConcept(r.path.id, r.id); }}>
              <span className="attn-t"><b>{r.name}</b><span className="meta">{paths.length > 1 ? r.path.title : ""}{r.fails ? `${paths.length > 1 ? " · " : ""}missed ${r.fails}×` : ""}{r.faded > 0.08 ? `${paths.length > 1 || r.fails ? " · " : ""}fading` : ""}</span></span>
              <LevelPill level={r.level} /></button></li>
          ))}</ul> : <p className="meta m0">Nothing yet. Concepts you miss or that start to fade show up here.</p>}
        </Card>
        <Card title="Study time" icon={<IconChart />} sub="Minutes a day, last 14 days" action={<button className="btn sm ghost" onClick={() => go("insights")}>Insights</button>}>
          {series.some((x) => x.values.some(Boolean)) ? <>
            <Columns labels={k14.map((k) => new Date(keyTime(k)).toLocaleDateString(undefined, { weekday: "narrow" }))} series={series} unit=" min" label="Study minutes per day for the last 14 days, by course" height={180} />
            {series.length > 1 ? <div className="legend2">{series.map((x) => <span key={x.name}><ColorDot color={x.color} />{x.name}</span>)}</div> : null}
            <p className="meta m0">Daily goal: {Cfg.s.dailyGoalMin} min · {sumDays(k14).active} active days</p>
          </> : <Empty title="No study time yet" text="Finish a step or review some cards and your time shows up here." />}
        </Card>
        <Card title="Mastery by course" icon={<IconBook />}>
          <CourseMastery paths={paths} />
        </Card>
        <Card title="Consistency" icon={<IconFlame />} sub="Minutes studied each day, last 4 months" action={<button className="btn sm ghost" onClick={() => go("insights")}>Full year</button>}>
          <Heat cells={heatKeys.map((k) => ({ k, v: Math.round(dayAct(k).ms / MIN), title: fmtDay(keyTime(k)) }))} label="Study minutes per day for the last 4 months" fmt={(v) => `${v} min`} />
        </Card>
      </Masonry>
    </div>
  );
}

function CourseMastery({ paths }: { paths: Path[] }) {
  const rows = [...sortedCourses().map((c) => ({ id: c.id, name: c.name, color: colorVar(c.color), ps: paths.filter((p) => courseOf(p) === c.id) })), { id: "", name: "No course", color: "var(--c-none)", ps: paths.filter((p) => !courseOf(p)) }].filter((r) => r.ps.length);
  if (!rows.length) return <p className="meta m0">No paths yet.</p>;
  return (
    <ul className="cmast">
      {rows.map((r) => {
        const total = r.ps.reduce((n, p) => n + p.map.concepts.length, 0), pct = total ? Math.round(r.ps.reduce((n, p) => n + progressPct(p) * p.map.concepts.length, 0) / total) : 0;
        const c = r.ps.reduce((acc, p) => { const x = counts(p); acc.solid += x.solid; acc.learning += x.learning; acc.shaky += x.shaky; acc.new += x.new; return acc; }, { solid: 0, learning: 0, shaky: 0, new: 0 });
        return (
          <li key={r.id || "none"}>
            <button onClick={() => (r.id ? openCourse(r.id) : go("library"))}>
              <span className="cm-n"><ColorDot color={r.color} />{r.name}<span className="meta">{plural(r.ps.length, "path")}</span></span><b className="tnum">{pct}%</b>
            </button>
            <div className="lvbar thin" role="img" aria-label={(["solid", "learning", "shaky", "new"] as const).map((k) => `${LEVEL_NAME[k]} ${c[k]}`).join(", ")}>{(["solid", "learning", "shaky", "new"] as const).filter((k) => c[k]).map((k) => <i key={k} className={k} style={{ width: `${(c[k] / Math.max(1, total)) * 100}%` }} />)}</div>
          </li>
        );
      })}
    </ul>
  );
}

/* First visit: what MyStudyPath does, and three ways in. */
function Welcome() {
  const steps = [
    { t: "Bring your material", d: "Drop in slides, notes, a syllabus or a textbook chapter, or just describe what you want to learn." },
    { t: "Shape the blueprint", d: "Every concept is mapped. Remove what you don't need, flag what you already know, set your exam date." },
    { t: "Learn one step at a time", d: "Readings, diagrams, quizzes, drawing, writing. Each next step is planned from how you're doing." },
    { t: "Prove it, then keep it", d: "Checkpoints and a final test turn concepts Solid; flashcards and spaced reviews keep them that way." },
  ];
  return (
    <div className="view welcome">
      <header className="welcome-h">
        <span className="greet-mark lg" aria-hidden="true"><Logo size={44} /></span>
        <h1 className="title xl">{greeting()}. Let's build your first study path.</h1>
        <p className="lead">MyStudyPath turns your class materials into a guided path, tracks every concept until it's solid, and plans your days around your exams.</p>
        <div className="row"><button className="btn primary big" onClick={() => goNew("")}><IconPlus />New study path</button><button className="btn big" onClick={() => openDialog("course")}>Add a course</button><button className="btn big ghost" onClick={() => { go("planner"); openDialog("event", undefined, { kind: "exam" }); }}>Add an exam date</button></div>
      </header>
      <ol className="welcome-route">{steps.map((x, i) => <li key={i}><span className="stop-dot">{i + 1}</span><b>{x.t}</b><p className="m0 meta">{x.d}</p></li>)}</ol>
      {Planner.events.length ? <Upcoming /> : null}
    </div>
  );
}
