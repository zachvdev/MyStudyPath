/* Progress: the donut (percent in the middle), the legend, the numbers, and what needs work.
   Partial credit per concept: Not started 0, Shaky a third, Getting there two thirds, Solid all. */
import { answerTotals, counts, level, progressPct, strength } from "../core/model";
import { mindMaps, mindNew } from "../core/mind";
import { PHASE_NAME, currentStage, decidesPath, nextCheckpoint, noLimit, tested } from "../core/path";
import type { Path } from "../core/types";
import { MIN, fmtMin, plural } from "../core/util";
import { score } from "../core/model";
import { openMind, showConcepts } from "../flow";
import { IconMind } from "./icons";

export function Badge({ n }: { n: number }) {
  return n ? <span className="badge" aria-label={`${n} new`}>{n > 99 ? "99+" : n}</span> : null;
}
const ORDER = ["solid", "learning", "shaky", "new"] as const;

export function Donut({ p }: { p: Path }) {
  const c = counts(p), n = p.map.concepts.length || 1, R = 70, C = 2 * Math.PI * R, pct = progressPct(p);
  const gap = c.solid && c.solid < n ? 2 : 0;
  let off = 0;
  const segs = ORDER.filter((k) => c[k]).map((k) => {
    const len = (c[k] / n) * C;
    const el = <circle key={k} className={k} cx="90" cy="90" r={R} strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 90 90)" />;
    off += len; return el;
  });
  return (
    <button className="donutbtn" onClick={() => showConcepts(true)} aria-label={`${pct}% progress: ${c.solid} of ${n} concepts solid, ${c.learning} getting there, ${c.shaky} shaky, ${c.new} not started. Open all concepts.`}>
      <svg className="donut" viewBox="0 0 180 180" aria-hidden="true">
        {segs}
        <text className="big" x="90" y="90" textAnchor="middle" dominantBaseline="central">{pct}<tspan className="pc">%</tspan></text>
        <text className="small" x="90" y="124" textAnchor="middle">progress</text>
      </svg>
    </button>
  );
}

/* A compact bar version for path cards and narrow screens. */
export function Cover({ p, compact }: { p: Path; compact?: boolean }) {
  const c = counts(p), n = p.map.concepts.length || 1, pct = progressPct(p);
  const time = noLimit(p) ? `${fmtMin(p.time.totalMs)} · goal: mastery` : `${fmtMin(p.time.totalMs)} of ${p.hours >= 5 ? "5+ h" : fmtMin(p.hours * 60 * MIN)}`;
  return (
    <button className="cover" onClick={() => showConcepts(true)} aria-label={`${pct}% progress, ${c.solid} of ${n} concepts solid. Open all concepts.`}>
      <div className="row between"><span><b className="tnum">{pct}% progress</b> <span className="meta tnum">· {c.solid} of {n} solid</span></span><span className="meta">{PHASE_NAME(p)}{compact ? "" : ` · ${time}`}</span></div>
      <div className="coverbar">{ORDER.filter((k) => c[k]).map((k) => <i key={k} className={k} style={{ width: `${(c[k] / n) * 100}%` }} />)}</div>
      {compact ? null : <div className="legend"><span className="solid">Solid {c.solid}</span><span className="learning">Getting there {c.learning}</span><span className="shaky">Shaky {c.shaky}</span><span>Not started {c.new}</span></div>}
    </button>
  );
}

export function Side({ p }: { p: Path }) {
  const c = counts(p), budget = p.hours * 60 * MIN, { right, wrong } = answerTotals(p);
  const steps = p.stages.filter((s) => s.status === "done").length;
  const weak = p.map.concepts.filter((x) => score(p, x.id).n && level(p, x.id) !== "solid").sort((a, b) => strength(p, a.id) - strength(p, b.id)).slice(0, 4);
  const many = mindMaps(p).length > 1;
  return (
    <aside className="side" aria-label="Your progress">
      <div className="sidecard">
        <div className="row between"><span className="tag">Your progress</span><span className="pill acc">{PHASE_NAME(p)}</span></div>
        <Donut p={p} />
        <ul className="lgd">
          <li><i className="solid" /><span>Solid</span><b className="tnum">{c.solid}</b></li>
          <li><i className="learning" /><span>Getting there</span><b className="tnum">{c.learning}</b></li>
          <li><i className="shaky" /><span>Shaky</span><b className="tnum">{c.shaky}</b></li>
          <li><i /><span>Not started</span><b className="tnum">{c.new}</b></li>
        </ul>
        <button className="btn sm wide" onClick={openMind}><IconMind />{many ? "My mind maps" : "My mind map"}<Badge n={mindNew(p)} /></button>
      </div>
      <div className="sidecard kv">
        {noLimit(p) ? (
          <><div className="k"><span>Time so far</span><b className="tnum">{fmtMin(p.time.totalMs)}</b></div><div className="k"><span>Goal</span><b>Mastery</b></div></>
        ) : (
          <><div className="k"><span>Time</span><b className="tnum">{fmtMin(p.time.totalMs)} of {p.hours >= 5 ? "5+ h" : fmtMin(budget)}</b></div>
            <div className="mini" aria-hidden="true"><i style={{ width: `${Math.min(100, (p.time.totalMs / budget) * 100)}%` }} /></div></>
        )}
        <div className="k"><span>Since your last break</span><b className="tnum">{fmtMin(p.time.sinceBreakMs)}</b></div>
        <div className="k"><span>Steps done</span><b className="tnum">{steps}</b></div>
        <div className="k"><span>Answers right</span><b className="tnum">{right + wrong ? Math.round((right / (right + wrong)) * 100) + "%" : "–"}</b></div>
        <div className="k"><span>Next milestone</span><b className="ralign">{p.phase === "complete" ? "Reviews" : decidesPath(p, currentStage(p)) ? "Finishing: this test" : tested(p) ? "Every concept solid" : nextCheckpoint(p) ? `Checkpoint: ${nextCheckpoint(p)!.name}` : "Final test"}</b></div>
      </div>
      {weak.length ? (
        <div className="sidecard"><span className="tag">Needs work</span>
          <div className="weak">{weak.map((x) => <button key={x.id} onClick={() => showConcepts(true)}>{x.name}</button>)}</div>
        </div>
      ) : null}
      {p.usage.calls ? <p className="meta m0 usage">{plural(p.usage.calls, "AI call")} so far</p> : null}
    </aside>
  );
}
