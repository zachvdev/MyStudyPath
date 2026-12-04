/* A new study path, in three steps: what to learn (files, a folder, pasted text or a
   description), the goal (course, time, exam date), and how to be taught (difficulty, style,
   session length, language, step mix, notes for the tutor). Then the map is built. */
import { useEffect, useRef, useState } from "react";
import { addFiles, buildHint, canBuild, hoursHint, leaveBuild, removeSource, runPart, skipBank, startBuild, stopBuild } from "../../build/build";
import { dropEntries, filesFromDrop } from "../../build/files";
import { courseLabel, sortedCourses } from "../../core/courses";
import { dayKey, addDays } from "../../core/activity";
import { LEVELS, PREF_GROUPS, type Level } from "../../core/prefs";
import { DIFFICULTIES, LANGUAGES, SESSION_LENGTHS, STYLES, newPathSettings } from "../../core/settings";
import type { KnowledgeMap, PathSettings } from "../../core/types";
import { arr, obj, plural } from "../../core/util";
import { runtime } from "../../runtime/claude";
import { createCourse, go } from "../../flow";
import { setView } from "../../router";
import { app, update, useApp, type BuildState } from "../../state/store";
import { Clock, Spinner } from "../common";
import { cx } from "../dom";
import { Check, IconCheck, IconLeft, IconRight, IconUpload } from "../icons";
import { Field, Seg } from "../kit";

const HOURS: [number, string][] = [[0, "Until mastered"], [1, "1 hour"], [2, "2 hours"], [3.5, "3 to 4 hours"], [5, "5+ hours"]];
const STARTERS = [
  "Prepare me for my final exam on the attached chapters. I struggle most with ",
  "Teach me this from scratch. I'm completely new to it.",
  "A crash course on ",
  "Help me master the vocabulary and key processes in ",
];
const STEPS = ["What to learn", "Your goal", "How you learn"];

async function dropped(d: ReturnType<typeof dropEntries>) {
  const { files, note } = await filesFromDrop(d);
  update((s) => { s.ingest.note = note; });
  addFiles(files);
}
const settingsOf = (): PathSettings => (app().ingest.settings ||= newPathSettings());

function Materials() {
  const s = app(), ing = s.ingest, input = useRef<HTMLInputElement | null>(null), [over, setOver] = useState(false);
  const accept = `.pdf,.docx,.pptx,.txt,.md,.csv,.html,.htm${runtime.images.max ? ",image/*" : ""}`;
  return (
    <div className="stack">
      <div className={cx("drop", over && "over")} role="button" tabIndex={0} aria-label="Add files"
        onClick={() => input.current?.click()} onKeyDown={(e: any) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e: any) => { e.preventDefault(); setOver(false); dropped(dropEntries(e.dataTransfer)); }}>
        <span className="drop-ic"><IconUpload /></span>
        <strong>Drop files or a whole folder, or click to choose</strong>
        <span className="meta">PDF, Word, PowerPoint, text{runtime.images.max ? ", photos and screenshots. You can also paste a screenshot." : "."}</span>
      </div>
      {ing.note ? <p className="meta m0 dropnote" role="status">{ing.note}</p> : null}
      <input ref={input} type="file" multiple hidden accept={accept} onChange={(e: any) => { update(() => { ing.note = ""; }); addFiles([...e.target.files]); e.target.value = ""; }} />
      {ing.sources.length ? (
        <div className="srclist">{ing.sources.map((src) => {
          const ext = src.kind === "image" ? "img" : src.kind === "text" ? (src.name.split(".").pop() || "txt").slice(0, 4) : src.kind === "old" || src.kind === "other" ? "?" : src.kind;
          const info = src.status === "reading" ? "Reading…" : src.status === "error" ? src.info : [src.chars ? `${src.chars.toLocaleString()} characters` : "", src.images.length ? plural(src.images.length, "image") : "", src.info].filter(Boolean).join(" · ");
          return (
            <div className={cx("src", src.status === "error" && "err")} key={src.id}>
              <span className="ext">{ext}</span><span><span className="nm">{src.name}</span><span className="info">{info}</span></span>
              <button className="btn sm ghost" aria-label={`Remove ${src.name}`} onClick={() => removeSource(src.id)}>Remove</button>
            </div>
          );
        })}</div>
      ) : null}
      <Field label="Paste notes, or describe what you want to learn" id="paste">
        <textarea id="paste" rows={6} value={ing.paste} onChange={(e: any) => update(() => { ing.paste = e.target.value; })}
          placeholder={'For example: "Prepare me for the NCLEX-RN", "Organic chemistry reactions for my midterm", or paste a study guide, homework or your notes.'} />
      </Field>
      <div className="chips">{STARTERS.map((t) => <button key={t} className="chip sm" onClick={() => update(() => { ing.paste = ing.paste ? `${ing.paste.trim()}\n${t}` : t; })}>{t.replace(/\s$/, "…").replace(/^(.{44}).+$/, "$1…")}</button>)}</div>
    </div>
  );
}

function Goal() {
  const ing = app().ingest, [newC, setNewC] = useState("");
  const courses = sortedCourses();
  return (
    <div className="stack">
      <Field label="Name (optional)" id="ptitle" hint="Leave it empty and it's named from your material."><input type="text" id="ptitle" placeholder="Bio 112, Chapter 6" value={ing.title} onChange={(e: any) => update(() => { ing.title = e.target.value; })} /></Field>
      <div className="field"><span className="field-l">Course</span>
        <div className="row gap-s">
          <select className="grow" value={ing.course} aria-label="Course" onChange={(e: any) => update(() => { ing.course = e.target.value; })}>
            <option value="">No course</option>{courses.map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}
          </select>
          <input type="text" className="grow" placeholder="Or a new course name" aria-label="New course name" value={newC} onChange={(e: any) => setNewC(e.target.value)} />
          <button className="btn sm" disabled={!newC.trim()} onClick={() => { const id = createCourse(newC); if (id) { ing.course = id; setNewC(""); update(); } }}>Add</button>
        </div>
      </div>
      <div className="field"><span className="field-l" id="hours-lbl">How much time do you have?</span>
        <div className="row gap-s" role="group" aria-labelledby="hours-lbl">{HOURS.map(([h, l]) => <button key={h} className={cx("chip", ing.hours === h && "on")} aria-pressed={ing.hours === h} onClick={() => update(() => { ing.hours = h; })}>{l}</button>)}</div>
        <span className="field-h">{hoursHint(ing.hours)}</span>
      </div>
      <div className="grid2">
        <Field label="Exam date (optional)" id="pexam" hint="Your path, dashboard and planner pace themselves to it."><input type="date" id="pexam" min={dayKey()} value={ing.exam} onChange={(e: any) => update(() => { ing.exam = e.target.value; })} /></Field>
        <Field label="Exam name" id="pexamt"><input type="text" id="pexamt" placeholder="Midterm 2" disabled={!ing.exam} value={ing.examTitle} onChange={(e: any) => update(() => { ing.examTitle = e.target.value; })} /></Field>
      </div>
      <div className="chips">{[7, 14, 30].map((d) => <button key={d} className="chip sm" onClick={() => update(() => { ing.exam = addDays(dayKey(), d); })}>In {d} days</button>)}{ing.exam ? <button className="chip sm" onClick={() => update(() => { ing.exam = ""; ing.examTitle = ""; })}>No exam</button> : null}</div>
    </div>
  );
}

export function StyleFields({ st, onChange, showMix = true }: { st: PathSettings; onChange: () => void; showMix?: boolean }) {
  const mix = st.prefs;
  const setMix = (id: string, v: Level) => { const next = { ...(st.prefs || {}) }; if (v === "default") delete next[id]; else next[id] = v; st.prefs = next; onChange(); };
  return (
    <div className="stack">
      <div className="field"><span className="field-l">Difficulty</span><Seg label="Difficulty" value={st.difficulty} onChange={(v) => { st.difficulty = v; onChange(); }} options={DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, title: d.desc }))} />
        <span className="field-h">{DIFFICULTIES.find((d) => d.id === st.difficulty)!.desc}</span></div>
      <div className="field"><span className="field-l">Explanation style</span><Seg label="Explanation style" value={st.style} onChange={(v) => { st.style = v; onChange(); }} options={STYLES.map((d) => ({ id: d.id, name: d.name, title: d.desc }))} />
        <span className="field-h">{STYLES.find((d) => d.id === st.style)!.desc}</span></div>
      <div className="grid2">
        <Field label="Break after" id="sess"><select id="sess" value={st.sessionMin} onChange={(e: any) => { st.sessionMin = Number(e.target.value); onChange(); }}>{SESSION_LENGTHS.map((m) => <option key={m} value={m}>{m} minutes of work</option>)}</select></Field>
        <Field label="Tutor language" id="lang"><select id="lang" value={st.language} onChange={(e: any) => { st.language = e.target.value; onChange(); }}>{LANGUAGES.map((l) => <option key={l} value={l}>{l || "English"}</option>)}</select></Field>
      </div>
      {showMix ? (
        <div className="field"><span className="field-l">Step mix</span>
          <label className="check"><input type="checkbox" checked={!mix} onChange={(e: any) => { st.prefs = e.target.checked ? undefined : {}; onChange(); }} />Use my default mix (from Preferences)</label>
          {mix ? <div className="mixlist">{PREF_GROUPS.map((g) => (
            <div key={g.id} className="mixrow"><span><b>{g.name}</b><span className="meta">{g.desc}</span></span>
              <Seg small label={g.name} value={(mix[g.id] as Level) || "default"} onChange={(v) => setMix(g.id, v)} options={LEVELS.map((l) => ({ id: l.id, name: l.name }))} /></div>
          ))}</div> : null}
        </div>
      ) : null}
      <Field label="Notes for your tutor (optional)" id="instr" hint="Anything that helps: how your exam works, what confuses you, how you like to learn.">
        <textarea id="instr" rows={3} value={st.instructions} maxLength={600} onChange={(e: any) => { st.instructions = e.target.value; onChange(); }} placeholder="My exam is all multiple choice. I'm a visual learner. Use metric units." />
      </Field>
    </div>
  );
}

export function NewPath() {
  const s = useApp(), ing = s.ingest, step = ing.step;
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (ing.step !== 1) return;
      const files = [...((e.clipboardData && e.clipboardData.files) || [])];
      if (!files.length) return;
      e.preventDefault();
      addFiles(files.map((f, i) => (f.name && f.name !== "image.png" ? f : new File([f], `Pasted screenshot ${ing.sources.length + i + 1}.png`, { type: f.type || "image/png" }))));
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);
  const setStep = (n: 1 | 2 | 3) => { update(() => { ing.step = n; }); window.scrollTo(0, 0); };
  const ready = canBuild(), st = settingsOf();
  const srcCount = ing.sources.filter((x) => x.status === "ready").length;
  return (
    <div className="view newpath">
      <header className="page-h"><div><h1 className="title">New study path</h1><p className="lead m0">Bring anything you need to learn. It's mapped into concepts, then taught one step at a time.</p></div></header>
      {s.build ? <div className="banner row between"><span>A path is being mapped right now.</span><button className="btn sm" onClick={() => setView("build")}>See progress</button></div> : null}
      <ol className="stepper" aria-label="Steps">{STEPS.map((t, i) => (
        <li key={t} className={cx(step === i + 1 && "on", step > i + 1 && "done")}><button onClick={() => setStep((i + 1) as 1 | 2 | 3)} aria-current={step === i + 1 ? "step" : undefined}><span className="sdot">{step > i + 1 ? <IconCheck /> : i + 1}</span>{t}</button></li>
      ))}</ol>
      <div className="np-grid">
        <section className="card2 np-main">
          {step === 1 ? <Materials /> : step === 2 ? <Goal /> : <StyleFields st={st} onChange={() => update()} />}
          <div className="row between np-nav">
            {step > 1 ? <button className="btn ghost" onClick={() => setStep((step - 1) as 1 | 2)}><IconLeft />Back</button> : <button className="btn ghost" onClick={() => go("library")}>Cancel</button>}
            {step < 3 ? <button className="btn primary" onClick={() => setStep((step + 1) as 2 | 3)}>Next<IconRight /></button>
              : <button className="btn primary big" disabled={!ready} onClick={startBuild}>Build my study path</button>}
          </div>
        </section>
        <aside className="card2 np-sum" aria-label="Summary">
          <h2 className="h3">Your path</h2>
          <dl className="kv2">
            <dt>Material</dt><dd>{srcCount ? plural(srcCount, "file") : ""}{srcCount && ing.paste.trim() ? " + " : ""}{ing.paste.trim() ? `${ing.paste.trim().length.toLocaleString()} characters typed` : srcCount ? "" : "Nothing yet"}</dd>
            <dt>Course</dt><dd>{sortedCourses().find((c) => c.id === ing.course)?.name || "None"}</dd>
            <dt>Time</dt><dd>{HOURS.find(([h]) => h === ing.hours)?.[1]}</dd>
            <dt>Exam</dt><dd>{ing.exam ? `${ing.examTitle || "Exam"}, ${new Date(ing.exam + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "None"}</dd>
            <dt>Teaching</dt><dd>{DIFFICULTIES.find((d) => d.id === st.difficulty)!.name}, {STYLES.find((d) => d.id === st.style)!.name.toLowerCase()}{st.language ? `, in ${st.language}` : ""}</dd>
          </dl>
          <button className="btn primary wide" disabled={!ready} onClick={startBuild}>Build now</button>
          <p className="meta m0" role="status">{buildHint()}</p>
          <ol className="howmini">
            <li><b>Map</b> every concept and how they connect.</li>
            <li><b>Review</b> the blueprint: cut, flag, reorder.</li>
            <li><b>Learn</b> step by step, planned from your results.</li>
            <li><b>Prove</b> it on checkpoints, then keep it with reviews.</li>
          </ol>
        </aside>
      </div>
    </div>
  );
}

/* The map being built, live: concept names appear as they stream in. */
function Part({ b, name, label }: { b: BuildState; name: "map" | "bank"; label: string }) {
  const pt = b.parts[name];
  let ic: any, detail: string, side: any = null;
  if (pt.status === "running") {
    ic = <Spinner />;
    detail = name === "map" ? (b.names.length ? `Found ${plural(b.names.length, "concept")} so far` : pt.chars ? `Writing… ${pt.chars.toLocaleString()} characters` : "Reading everything…")
      : pt.count ? `Found ${plural(pt.count, "question")} so far` : "Looking for homework and practice questions…";
    side = <Clock t0={pt.t0} />;
  } else if (pt.status === "done") {
    ic = <span className="ic got lg"><Check /></span>;
    if (name === "map") { const m = pt.value as KnowledgeMap; detail = `${plural(m.concepts.length, "concept")} in ${plural(m.sections.length, "section")}${m.conflicts.length ? `, ${plural(m.conflicts.length, "question")} to ask you` : ""}`; }
    else detail = `${plural(arr(obj(pt.value).questions).length, "question")} found`;
  } else if (pt.status === "skipped") { ic = <span className="ic info lg">–</span>; detail = b.hasMaterials ? "Skipped" : "Not needed: no class materials to pull questions from"; }
  else {
    ic = <span className="ic miss lg">!</span>; detail = pt.error;
    side = <div className="row"><button className="btn sm" onClick={() => runPart(name)}>Try again</button>{name === "bank" ? <button className="linkbtn" onClick={skipBank}>Skip</button> : null}</div>;
  }
  return <div className="task"><div>{ic}</div><div><b>{label}</b><div className="meta">{detail}</div></div><div>{side}</div></div>;
}
export function BuildView() {
  const s = useApp(), b = s.build;
  if (!b) return <NewPath />;
  const running = b.parts.map.status === "running" || b.parts.bank.status === "running";
  return (
    <div className="view narrowpage">
      <header className="page-h"><div><h1 className="title">Mapping what you'll learn</h1>
        <p className="lead m0">Every concept you need, how they connect, and where students get confused. Usually 2 to 4 minutes. You can leave this page; it keeps going.</p></div></header>
      {b.truncated ? <div className="banner">Your materials were very long, so the end was cut off. If something's missing, build a second path from the rest.</div> : null}
      {b.dropped ? <div className="banner">Only {b.images.length} images can be sent at once, so {b.dropped} were left out.</div> : null}
      <div className="card2 stack-s">
        <Part b={b} name="map" label={b.hasMaterials ? "Mapping every concept" : "Building the curriculum"} />
        {b.hasMaterials ? <Part b={b} name="bank" label="Collecting your instructor's questions" /> : null}
      </div>
      <div className="livechips" aria-live="off">{b.names.slice(-40).map((n, i) => <span key={i}>{n}</span>)}</div>
      <div className="row">{running ? <button className="btn ghost" onClick={stopBuild}>Stop</button> : <button className="btn ghost" onClick={leaveBuild}>Back to my materials</button>}<button className="btn ghost" onClick={() => go("dashboard")}>Go to the dashboard</button></div>
    </div>
  );
}
