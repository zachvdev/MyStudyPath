/* A study path's workspace: its header (progress, exam, controls) and its tabs: Study (the
   steps), Roadmap (sections, checkpoints, what's planned, history), Concepts, Cards, Guide,
   Mistakes, Notes and Customize. A freshly mapped path opens on its blueprint instead. */
import { useState } from "react";
import { Plan, planning, requestPlan } from "../../ai/planner";
import { addConcept, confirmBlueprint, moveConcept, removeConcept } from "../../build/build";
import { keyTime } from "../../core/activity";
import { TYPE_NAME } from "../../core/catalog";
import { courseById, courseLabel, courseOf, pathColor, sortedCourses } from "../../core/courses";
import { mindMaps, mindNew } from "../../core/mind";
import { progressPct } from "../../core/model";
import { PHASE_NAME, catLabel, currentStage, isCheckpoint, isFinalTest, nextReview, openMisses, reviewName, sectionStatus } from "../../core/path";
import { examFor, inDays } from "../../core/planner";
import { notesFor } from "../../core/notes";
import { pathSettings } from "../../core/settings";
import { dueCount } from "../../core/srs";
import { CAT_NAME, type Path, type Stage } from "../../core/types";
import { MIN, fmtDay, fmtMin, plural } from "../../core/util";
import { archivePath, movePath, openMind, renamePath, setPathTab } from "../../flow";
import { openDialog, touch, update, useApp, type PathTab } from "../../state/store";
import { Badge } from "../Progress";
import { RequestMenu } from "../Controls";
import { StudyView } from "../PathView";
import { cx } from "../dom";
import { IconAgain, IconArchive, IconDown, IconFlag, IconLayers, IconMind, IconPlus, IconRoute, IconSliders, IconStar, IconTrash, IconBook, IconCheck, Check } from "../icons";
import { Card, LevelBar, LevelKey, Menu, Ring, Stat, Tabs } from "../kit";
import { pathMenu } from "../pathcard";
import { StyleFields } from "../pages/NewPath";
import { ConceptsTab } from "./Concepts";
import { GuideTab } from "./Guide";
import { DeckBrowser } from "../parts/Deck";
import { MistakeList } from "../parts/Mistakes";
import { NotesPane } from "../parts/Notes";

function Header({ p }: { p: Path }) {
  const s = useApp(), pct = progressPct(p), c = courseById(courseOf(p)), ex = examFor(p);
  const tabs: { id: PathTab; name: string; badge?: number }[] = [
    { id: "study", name: "Study" }, { id: "roadmap", name: "Roadmap" }, { id: "concepts", name: "Concepts" },
    { id: "cards", name: "Cards", badge: dueCount(p.id) }, { id: "guide", name: "Study guide" }, { id: "mistakes", name: "Mistakes", badge: openMisses(p).length },
    { id: "notes", name: "Notes", badge: notesFor(p.id).length || undefined }, { id: "settings", name: "Customize" },
  ];
  return (
    <header className="ws-h" style={{ ["--pc" as any]: pathColor(p) }}>
      <div className="ws-top">
        <Ring value={pct / 100} size={52} stroke={5} label={`${pct}% progress`}><span className="tnum">{pct}%</span></Ring>
        <div className="ws-t">
          <div className="ws-crumbs">{c ? <button className="cchip" onClick={() => { update((x) => { x.view = "course"; x.courseId = c.id; }); }}><i />{courseLabel(c)}</button> : null}<span className={cx("pill", p.phase === "complete" ? "good" : "acc")}>{PHASE_NAME(p)}</span>
            {ex ? <span className={cx("pill", inDays(ex.date).match(/Today|Tomorrow|In [1-3] days/) ? "bad" : "")}>{ex.title}: {inDays(ex.date).toLowerCase()}</span> : null}</div>
          <h1 className="ws-title">{p.title}</h1>
        </div>
        <div className="ws-act">

          <button className="btn sm ghost" onClick={openMind} title={mindMaps(p).length > 1 ? "Mind maps" : "Mind map"}><IconMind /><span className="hide-s">Mind map</span><Badge n={mindNew(p)} /></button>
          <span className="hide-s"><RequestMenu p={p} /></span>
          <Menu label="Path options" items={pathMenu(p)} />
        </div>
      </div>
      <Tabs label="Path sections" value={s.pathTab} tabs={tabs} onChange={setPathTab} />
    </header>
  );
}

/* ---------------- Blueprint ---------------- */
function Blueprint({ p }: { p: Path }) {
  const [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState<string | null>(null), [nm, setNm] = useState(""), [ex, setEx] = useState("");
  const m = p.map, known = m.concepts.filter((c) => p.meta[c.id]?.known).length, focus = m.concepts.filter((c) => p.meta[c.id]?.focus).length;
  const toggle = (id: string, k: "known" | "focus") => { const x = (p.meta[id] ||= {}); if (x[k]) delete x[k]; else { x[k] = true; if (k === "known") delete x.focus; if (k === "focus") delete x.known; } touch(p); };
  return (
    <div className="view bp">
      <header className="page-h"><div><div className="eyebrow2">Blueprint · {plural(m.concepts.length, "concept")} in {plural(m.sections.length, "section")}</div><h1 className="title">{p.title}</h1>
        <p className="lead m0">{m.summary}</p></div>
        <div className="row gap-s"><button className="btn" onClick={() => setPathTab("settings")}><IconSliders />Customize</button><button className="btn primary big" onClick={() => confirmBlueprint(p)}>Start learning</button></div>
      </header>
      <div className="bp-help card2">
        <p className="m0"><b>Shape it before you start.</b> Remove what isn't on your exam, mark what you already know (you'll get a quick check instead of a lesson), and flag what you want extra practice on. Nothing is planned until you press Start learning.</p>
        <div className="row gap-s meta">{m.learner ? <span>For: {m.learner}</span> : null}<span>Built from {m.basis === "knowledge" ? "the tutor's knowledge of the topic" : m.basis === "both" ? "your materials plus the tutor's knowledge" : "your materials"}</span>{p.bank.length ? <span>{plural(p.bank.length, "question")} from your materials</span> : null}{m.conflicts.length ? <span>{plural(m.conflicts.length, "quick question")} to answer first</span> : null}</div>
      </div>
      {m.teacherFocus.length ? <Card title="What matters most" icon={<IconStar />}><ul className="bullets">{m.teacherFocus.map((t, i) => <li key={i}>{t}</li>)}</ul></Card> : null}
      {m.sections.map((sec, si) => {
        const cs = m.concepts.filter((c) => c.section === sec.id);
        return (
          <section key={sec.id} className="bp-sec card2">
            <header className="bp-sh"><span className="bp-n">{si + 1}</span><div><h2>{sec.name}</h2>{sec.goal ? <p className="meta m0">{sec.goal}</p> : null}</div><span className="meta">{plural(cs.length, "concept")}</span></header>
            <ul className="bp-list">
              {cs.map((c, i) => {
                const mt = p.meta[c.id] || {};
                return (
                  <li key={c.id} className={cx(mt.known && "known", mt.focus && "focus")}>
                    <div className="bp-row">
                      <button className="bp-name" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                        <span className="imp" title={c.importance === 3 ? "Central or tested" : c.importance === 2 ? "Supporting" : "Detail"}>{"●".repeat(c.importance)}<span className="faint">{"●".repeat(3 - c.importance)}</span></span>
                        <span>{c.name}</span>{c.tested ? <span className="pill sm">On tests</span> : null}<IconDown />
                      </button>
                      <div className="bp-tools">
                        <button className={cx("tbtn", mt.known && "on")} aria-pressed={!!mt.known} onClick={() => toggle(c.id, "known")} title="I already know this"><IconCheck /><span>Know it</span></button>
                        <button className={cx("tbtn", mt.focus && "on warnon")} aria-pressed={!!mt.focus} onClick={() => toggle(c.id, "focus")} title="Give me extra practice"><IconFlag /><span>Focus</span></button>
                        <button className="iconbtn ghost sm" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => moveConcept(p, c.id, -1)}>↑</button>
                        <button className="iconbtn ghost sm" aria-label={`Move ${c.name} down`} disabled={i === cs.length - 1} onClick={() => moveConcept(p, c.id, 1)}>↓</button>
                        <button className="iconbtn ghost sm" aria-label={`Remove ${c.name}`} title="Remove from this path" disabled={m.concepts.length <= 3} onClick={() => removeConcept(p, c.id)}><IconTrash /></button>
                      </div>
                    </div>
                    {open === c.id ? <div className="bp-body"><p className="m0">{c.explain}</p>{c.facts.length ? <ul className="bullets">{c.facts.map((f, k) => <li key={k}>{f}</li>)}</ul> : null}</div> : null}
                  </li>
                );
              })}
            </ul>
            {adding === sec.id ? (
              <form className="bp-add" onSubmit={(e: any) => { e.preventDefault(); addConcept(p, sec.id, nm, ex); setNm(""); setEx(""); setAdding(null); }}>
                <input type="text" placeholder="Concept name" aria-label="Concept name" value={nm} onChange={(e: any) => setNm(e.target.value)} autoFocus />
                <input type="text" placeholder="What it is, in a sentence (optional)" aria-label="Short description" value={ex} onChange={(e: any) => setEx(e.target.value)} />
                <button className="btn primary sm" disabled={!nm.trim()}>Add</button><button type="button" className="btn ghost sm" onClick={() => setAdding(null)}>Cancel</button>
              </form>
            ) : <button className="linkbtn" onClick={() => { setAdding(sec.id); setNm(""); setEx(""); }}><IconPlus /> Add a concept</button>}
          </section>
        );
      })}
      <div className="bp-foot card2">
        <span><b>{plural(m.concepts.length, "concept")}</b><span className="meta"> · {known} you know · {focus} flagged</span></span>
        <button className="btn primary big" onClick={() => confirmBlueprint(p)}>Start learning</button>
      </div>
    </div>
  );
}

/* ---------------- Roadmap ---------------- */
function Roadmap({ p }: { p: Path }) {
  const secs = sectionStatus(p), stages = p.stages, done = stages.filter((s) => s.status === "done" || s.status === "skipped");
  const planned = stages.filter((s) => s.status === "planned"), cur = currentStage(p);
  const finalDone = stages.some((s) => isFinalTest(s) && s.status === "done"), next = nextReview(p);
  const [typeF, setTypeF] = useState("all");
  const shown = done.filter((s) => typeF === "all" || s.type === typeF).slice().reverse();
  const scored = done.filter((s) => s.score != null);
  const dur = (s: Stage) => (s.doneAt && s.startedAt ? Math.min(s.doneAt - s.startedAt, 40 * MIN) : 0);
  const stations = [
    ...secs.map((x, i) => ({ k: x.id, n: String(i + 1), name: x.name, sub: `${x.solid}/${x.concepts.length} solid${x.checked ? " · checkpoint passed" : x.taught ? " · checkpoint next" : ""}`, state: x.checked && x.solid === x.concepts.length ? "done" : x.checked || x.taught ? "on" : "" })),
    { k: "final", n: "★", name: "Final test", sub: finalDone ? (p.phase === "bonus" ? "Bonus rounds on what's left" : "Passed") : "After every checkpoint", state: finalDone ? (p.phase === "bonus" ? "on" : "done") : "" },
    ...(p.reviews.length ? p.reviews.map((r) => ({ k: "r" + r.n, n: "↻", name: reviewName(r.n), sub: r.doneAt ? `Done ${fmdShort(r.doneAt)}` : `Opens ${fmdShort(r.due)}`, state: r.doneAt ? "done" : "" })) : [{ k: "rv", n: "↻", name: "Spaced reviews", sub: "Scheduled when you finish", state: "" }]),
  ];
  return (
    <div className="stack">
      <Card title="The route" icon={<IconRoute />} sub="Each section ends in a checkpoint. The final test, then spaced reviews, close it out.">
        <ol className="metro">{stations.map((st) => <li key={st.k} className={st.state}><span className="m-dot">{st.state === "done" ? <Check /> : st.n}</span><b>{st.name}</b><span className="meta">{st.sub}</span></li>)}</ol>
        <div className="row between"><LevelKey /><span className="meta">{next && p.phase === "complete" ? `${reviewName(next.n)} opens ${fmtDay(next.due)}` : ""}</span></div>
      </Card>
      <div className="pair even">
        <Card title="Coming up" icon={<IconLayers />} sub="Your next steps are planned from your latest results, so this list changes as you go." action={<button className="btn sm ghost" disabled={planning(p) || p.phase === "complete"} onClick={() => { p.stages = p.stages.filter((s) => !(s.status === "planned" && s.origin === "director")); touch(p); requestPlan(p, "after"); }}>Re-plan</button>}>
          {cur ? <div className="upnext cur"><span className="pill acc">Now</span><b>{cur.title}</b><span className="meta">{catLabel(cur)} · {TYPE_NAME[cur.type]}</span></div> : null}
          {planned.filter((s) => s !== cur).map((s) => (
            <div key={s.id} className="upnext"><span className="pill">Next</span><b>{s.title}</b><span className="meta">{catLabel(s)} · {TYPE_NAME[s.type]}{s.requested ? " · you asked" : ""}</span>
              <button className="iconbtn ghost sm" aria-label={`Drop ${s.title}`} title="Drop this step" onClick={() => { p.stages = p.stages.filter((x) => x !== s); touch(p); if (!p.stages.some((x) => x.status === "planned")) requestPlan(p, "after"); }}><IconTrash /></button></div>
          ))}
          {planning(p) ? <p className="meta m0">Planning…</p> : Plan.error && Plan.inflight == null ? <p className="meta m0">{Plan.error}</p> : null}
          <div className="row gap-s"><RequestMenu p={p} /></div>
        </Card>
        <Card title="By the numbers" icon={<IconCheck />}>
          <div className="stats2">
            <Stat label="Steps done" value={done.filter((s) => s.status === "done").length} foot={`${done.filter((s) => s.status === "skipped").length} skipped`} />
            <Stat label="Time" value={fmtMin(p.time.totalMs)} foot={p.hours ? `of ${p.hours >= 5 ? "5+ h" : fmtMin(p.hours * 60 * MIN)} planned` : "No time limit"} />
            <Stat label="Average score" value={scored.length ? `${Math.round((scored.reduce((n, s) => n + (s.score || 0), 0) / scored.length) * 100)}%` : "–"} foot={`${scored.length} scored steps`} />
            <Stat label="Mistakes to fix" value={openMisses(p).length} foot={`${p.misses.filter((m) => m.fixed).length} fixed`} />
          </div>
          <LevelBar p={p} />
        </Card>
      </div>
      <Card title="History" icon={<IconBook />} action={<label className="sel"><span className="sr">Kind of step</span><select value={typeF} onChange={(e: any) => setTypeF(e.target.value)}><option value="all">Every kind</option>{[...new Set(done.map((s) => s.type))].map((t) => <option key={t} value={t}>{TYPE_NAME[t]}</option>)}</select></label>}>
        {shown.length ? (
          <div className="scroll"><table className="tbl tstack">
            <thead><tr><th>Step</th><th>Kind</th><th>When</th><th className="num">Time</th><th className="num">Score</th></tr></thead>
            <tbody>{shown.map((s) => (
              <tr key={s.id} className={s.status === "skipped" ? "muted" : ""}>
                <td><b>{s.title}</b>{s.summary && s.status !== "skipped" ? <span className="d">{s.summary.replace(/; (missed|guessed right) c[\d,c]+/g, "")}</span> : null}</td>
                <td>{isCheckpoint(s) ? "Checkpoint" : CAT_NAME[s.category]} · {TYPE_NAME[s.type]}</td>
                <td>{s.doneAt ? fmdShort(s.doneAt) : ""}</td>
                <td className="num">{dur(s) ? `${Math.max(1, Math.round(dur(s) / MIN))} min` : ""}</td>
                <td className="num">{s.status === "skipped" ? "Skipped" : s.score != null ? `${Math.round(s.score * 100)}%` : ""}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="meta m0">Steps you finish are listed here with their time and score.</p>}
      </Card>
    </div>
  );
}
const fmdShort = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/* ---------------- Customize ---------------- */
const HOURS: [number, string][] = [[0, "Until mastered"], [1, "1 hour"], [2, "2 hours"], [3.5, "3 to 4 hours"], [5, "5+ hours"]];
function SettingsTab({ p }: { p: Path }) {
  const [name, setName] = useState(p.title);
  const st = (p.settings ||= pathSettings(p)), ex = examFor(p);
  return (
    <div className="grid12">
      <Card className="span7" title="How you're taught" icon={<IconSliders />} sub="Changes apply from the next steps planned.">
        <StyleFields st={st} onChange={() => touch(p)} />
      </Card>
      <div className="span5 stack">
        <Card title="Goal">
          <div className="field"><span className="field-l">Time</span><div className="row gap-s">{HOURS.map(([h, l]) => <button key={h} className={cx("chip sm", p.hours === h && "on")} aria-pressed={p.hours === h} onClick={() => { p.hours = h; touch(p); }}>{l}</button>)}</div></div>
          <div className="field"><span className="field-l">Exam</span>
            {ex ? <div className="row between"><span><b>{ex.title}</b> <span className="meta">{fmtDay(keyTime(ex.date))} · {inDays(ex.date)}</span></span><button className="btn sm" onClick={() => openDialog("event", ex.id)}>Edit</button></div>
              : <button className="btn sm" onClick={() => openDialog("event", undefined, { kind: "exam", paths: [p.id], course: courseOf(p) || undefined, title: `${p.title} exam` })}><IconPlus />Add exam date</button>}
          </div>
          <div className="field"><span className="field-l">Course</span>
            <select value={courseOf(p) || ""} aria-label="Course" onChange={(e: any) => movePath(p.id, e.target.value || null)}><option value="">No course</option>{sortedCourses().map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}</select></div>
        </Card>
        <Card title="Path">
          <form className="row gap-s" onSubmit={(e: any) => { e.preventDefault(); renamePath(p.id, name); }}><input type="text" aria-label="Path name" className="grow" value={name} onChange={(e: any) => setName(e.target.value)} /><button className="btn sm" disabled={!name.trim() || name === p.title}>Rename</button></form>
          <p className="meta m0">Built from {p.sources.map((x) => x.name).join(", ") || "what you described"} · {plural(p.usage.calls, "AI call")} so far</p>
          <div className="row gap-s">
            <button className="btn sm ghost" onClick={() => openDialog("restart-path", p.id)}><IconAgain />Restart progress</button>
            <button className="btn sm ghost" onClick={() => archivePath(p.id, !p.archived)}><IconArchive />{p.archived ? "Unarchive" : "Archive"}</button>
            <button className="btn sm danger-o" onClick={() => openDialog("delete-path", p.id)}><IconTrash />Delete</button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function PathWorkspace({ p }: { p: Path }) {
  const s = useApp();
  if (p.blueprint && s.pathTab !== "settings") return <Blueprint p={p} />;
  const tab = s.pathTab;
  return (
    <div className={cx("ws", tab === "study" && "ws-study")}>
      {p.blueprint ? <div className="banner row between"><span>Your blueprint is waiting.</span><button className="btn sm primary" onClick={() => setPathTab("study")}>Back to the blueprint</button></div> : null}
      <Header p={p} />
      <div className="ws-body">
        {tab === "study" ? <StudyView p={p} />
          : tab === "roadmap" ? <Roadmap p={p} />
          : tab === "concepts" ? <ConceptsTab p={p} />
          : tab === "cards" ? <DeckBrowser pathId={p.id} />
          : tab === "guide" ? <GuideTab p={p} />
          : tab === "mistakes" ? <MistakeList paths={[p]} />
          : tab === "notes" ? <NotesPane pathId={p.id} />
          : <SettingsTab p={p} />}
      </div>
    </div>
  );
}
