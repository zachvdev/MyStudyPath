/* A path on screen. Desktop: three panes that each scroll on their own (the path on the
   left, the step in the middle, progress on the right). Smaller screens stack them. */
import { useEffect } from "react";
import { Plan, noteToShow, planning, requestPlan } from "../ai/planner";
import { prefetchVisuals } from "../ai/visuals";
import { level } from "../core/model";
import { PRE_LEAD, activate, catLabel, currentStage, dueReview, nextReview, preNote, reviewName } from "../core/path";
import type { Path, Stage } from "../core/types";
import { TYPE_NAME } from "../core/catalog";
import { DAY, fmtDay, fmtGap, plural } from "../core/util";
import { showConcepts, skipBack, skipStage, startReview } from "../flow";
import { stageDef } from "../stages/registry";
import { touch, update } from "../state/store";
import { Note, Verdict, Working } from "./common";
import { Cover, Side } from "./Progress";
import { Rail } from "./Rail";
import { NarrowControls } from "./Controls";
import { Guard } from "./Guard";
import { HyperButton } from "./Hyper";

function StageView({ p, st }: { p: Path; st: Stage }) {
  const def = stageDef(st.type), note = noteToShow(p, st), View = def.View;
  return (
    <div className="stack gap-l">
      <header className="stagehead">
        <div className="stagetop"><div className="eyebrow">{catLabel(st)} · {TYPE_NAME[st.type]}</div><HyperButton /></div>
        <h1 className="stagename" data-say="title">{st.title}</h1>
        {note ? <p className="m0 opusnote">{note}</p> : null}
        {st.why && !preNote(st) ? <p className="why"><span className="ic info">i</span><span>{st.why}</span></p> : null}
        {preNote(st) ? <p className="prenote" data-say="prenote"><span className="ic">i</span><span><b>{PRE_LEAD}</b> {preNote(st).slice(PRE_LEAD.length + 1)}</span></p> : null}
      </header>
      <Guard resetKey={st.id} title="This step hit a problem." detail="Your progress is saved. Skip it, and your next step will be planned."
        actions={[{ label: "Skip this step", run: () => skipStage(p, st), primary: true }]}>
        <View key={st.id} st={st} p={p} />
      </Guard>
      <div className="footlinks">
        {def.noSkip ? null : <button className="linkbtn" onClick={() => skipStage(p, st)}>Skip this step</button>}
        <button className="linkbtn fl-concepts" onClick={() => showConcepts(true)}>See all concepts</button>
      </div>
    </div>
  );
}

function Waiting({ p }: { p: Path }) {
  const busy = planning(p);
  useEffect(() => { if (!busy && !Plan.error) requestPlan(p, p.phase === "review" ? "review" : "after"); }, [busy, Plan.error]);
  if (Plan.error && !busy) {
    return <div className="stack"><div className="banner" role="alert">{Plan.error}</div>
      <div className="row"><button className="btn primary big" onClick={() => { Plan.error = ""; requestPlan(p, p.phase === "review" ? "review" : "after"); }}>Try again</button></div></div>;
  }
  return (
    <div className="stack">
      <Working title="Planning next step…" t0={Plan.inflight?.t0 || Date.now()}
        detail={Plan.chars ? `Writing your next steps… ${Plan.chars.toLocaleString()} characters` : "It's looking at how you've done so far."} />
      <p className="m0 meta">This usually takes under a minute. While you wait: say out loud one thing you learned in the last step.</p>
    </div>
  );
}

/* Welcome back after 6+ hours: a review goes first, then they pick up where they left off. */
function Back({ p }: { p: Path }) {
  const b = p.back!, quick = b.kind === "quick", busy = planning(p);
  const resume = p.stages.find((s) => !s.back && (s.status === "planned" || s.status === "active"));
  useEffect(() => { if (!busy && !Plan.error && p.back && p.back.pending) requestPlan(p, "back"); }, [busy, Plan.error]);
  return (
    <div className="stack gap-l">
      <header className="stagehead">
        <div className="stagetop"><div className="eyebrow">Welcome back</div><HyperButton /></div>
        <h1 className="stagename" data-say="title">It's been {fmtGap(b.gapMs)}</h1>
        <p className="why"><span className="ic info">i</span><span>
          {quick ? "A quick review first, about 3 to 5 minutes, so last session's ideas come back before you build on them."
            : `An extended review first, about ${b.gapMs >= 7 * DAY ? "15 to 20" : "10 to 15"} minutes: everything you've learned so far, weakest first, so you can see what stuck and what faded.`}
          {resume ? <> Then you pick up right where you left off: <b>{resume.title}</b>.</> : null}
        </span></p>
      </header>
      {Plan.error && !busy ? (
        <><div className="banner" role="alert">{Plan.error}</div><div className="row"><button className="btn primary big" onClick={() => { Plan.error = ""; requestPlan(p, "back"); }}>Try again</button></div></>
      ) : (
        <><Working title="Putting together your review" t0={Plan.inflight?.t0 || b.at} detail="Based on what you did last time." />
          <p className="m0 meta">While you wait: try to say out loud one thing you remember from last time.</p></>
      )}
      <div className="footlinks"><button className="linkbtn" onClick={() => skipBack(p)}>Skip the review and continue</button></div>
    </div>
  );
}

function Complete({ p }: { p: Path }) {
  const due = dueReview(p), next = nextReview(p), now = Date.now();
  const slipped = p.map.concepts.filter((c) => level(p, c.id) !== "solid"), unsure = p.rules.filter((r) => r.notSure);
  return (
    <div className="stack gap-l">
      <Verdict kind="pass" title={slipped.length ? "Path done" : "Every concept is solid"}>
        <p className="m0">{slipped.length ? `${plural(slipped.length, "concept")} slipped since the test. The next review focuses on ${slipped.length === 1 ? "it" : "them"}.` : "You proved every concept on a test. Short reviews keep it that way."}</p>
      </Verdict>
      {due ? (
        <div className="card stack-s"><div className="eyebrow">{reviewName(due.n)} is due</div><p className="m0">About 15 to 20 minutes, built from whatever is weakest.</p>
          <div className="row"><button className="btn primary big" onClick={() => startReview(p, due.n)}>Start {reviewName(due.n).toLowerCase()}</button></div></div>
      ) : null}
      <div className="stack-s"><div className="tag">Review schedule</div>
        <ul className="sched">{p.reviews.map((r) => (
          <li key={r.n} className={!r.doneAt && now >= r.due ? "due" : ""}><b>{reviewName(r.n)}</b><span>{plural(r.n, "day")} after finishing</span>
            <span className="meta">{r.doneAt ? `Done ${fmtDay(r.doneAt)}` : now >= r.due ? "Due now" : `Opens ${fmtDay(r.due)}`}</span></li>
        ))}</ul></div>
      {!due && next ? <p className="m0 meta">Come back on {fmtDay(next.due)}. Waiting before you review is what makes it stick.</p> : null}
      {unsure.length ? <div className="stack-s"><div className="tag">Double-check these</div>{unsure.map((r) => <Note key={r.id} type="warning">{r.question}</Note>)}</div> : null}
    </div>
  );
}

export function StudyView({ p }: { p: Path }) {
  let st = currentStage(p), main: any;
  if (p.back && p.back.pending) { st = null; main = <Back p={p} />; }
  else if (st) main = <StageView p={p} st={st} />;
  else if (p.phase === "complete") main = <><div className="stagetop end"><HyperButton /></div><Complete p={p} /></>;
  else main = <><div className="stagetop end"><HyperButton /></div><Waiting p={p} /></>;
  // Starting a step is a change to the path: done after render, then saved.
  useEffect(() => { if (st && activate(p, st)) touch(p); }, [st && st.id]);
  // Draw visuals ahead: this step's, and the next one's.
  useEffect(() => { if (!st) return; prefetchVisuals(p, st); prefetchVisuals(p, p.stages.find((x) => x.status === "planned" && x !== st)); });
  return (
    <div className="layout">
      <Rail p={p} cur={st} />
      <section className="panel stack gap-l"><div className="cover-narrow"><Cover p={p} /><NarrowControls p={p} /></div>{main}</section>
      <Side p={p} />
    </div>
  );
}
export const refresh = () => update();
