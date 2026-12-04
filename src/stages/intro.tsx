/* The first step: what the path covers and how it works. Added by the app, not Opus. */
import { completeStage } from "../flow";
import { noLimit } from "../core/path";
import { plural } from "../core/util";
import { Note } from "../ui/common";
import { register } from "./registry";

register("intro", {
  norm: () => null,
  noSkip: true,
  narrate: (st) => ({ key: st.id, lines: [] }),
  View({ st, p }) {
    const m = p.map;
    return (
      <div className="stack">
        {m.summary ? <p className="lead">{m.summary}</p> : null}
        <div className="card stack-s">
          <div className="tag">What you'll learn</div>
          <ol className="howlist">
            {m.sections.map((s, i) => (
              <li key={s.id}><span className="hn tnum">{String(i + 1).padStart(2, "0")}</span>
                <span><b>{s.name}</b><span className="meta">{s.goal}{s.goal ? " · " : ""}{plural(m.concepts.filter((c) => c.section === s.id).length, "concept")}</span></span></li>
            ))}
          </ol>
        </div>
        <div className="card stack-s">
          <div className="tag">How this works</div>
          <ul className="rubric">
            <li><span className="ic info">1</span><span>First, a quick check of what you already know, so you don't waste time on it.</span></li>
            <li><span className="ic info">2</span><span>Then it teaches, quizzes and checks your work one small step at a time, and changes the plan based on how you do.</span></li>
            <li><span className="ic info">3</span><span>After each section, a short checkpoint test. Every concept you get fully right turns Solid.</span></li>
            <li><span className="ic info">4</span><span>A final test covers everything. You're done when all {m.concepts.length} concepts are solid; the chart on the right tracks it.</span></li>
            <li><span className="ic info">?</span><span>Stuck or confused? Tap the chat bubble in the corner to ask your tutor. Stuck for 2+ minutes? Skip the step and keep moving.</span></li>
          </ul>
        </div>
        {m.teacherFocus.length ? (
          <div className="stack-s"><div className="tag">{m.basis === "knowledge" ? "What matters most" : "What your instructor stresses"}</div>
            {m.teacherFocus.map((t, i) => <Note key={i}>{t}</Note>)}</div>
        ) : null}
        <p className="meta m0">{noLimit(p) ? "Goal: mastery. No time limit, and it isn't done until every concept is solid." : `Time planned: about ${p.hours >= 5 ? "5+ hours" : plural(p.hours, "hour")}.`}</p>
        <div className="row"><button className="btn primary big" onClick={() => completeStage(p, st, { summary: "saw the overview" })}>Let's go</button></div>
      </div>
    );
  },
});
