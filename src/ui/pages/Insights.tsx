/* Insights: how the student studies and what's working. Time by course, accuracy, when they
   study best, which kinds of steps work best for them, mastery growth, concepts at risk,
   and an AI coaching report built from these numbers. */
import { useState } from "react";
import { Coach, runCoach } from "../../ai/coach";
import { dayAct, keyTime, lastDays, sumDays, streak } from "../../core/activity";
import { colorVar } from "../../core/courses";
import { accuracyByDay, conceptRisks, hourProfile, masteredByWeek, minutesByCourse, pctChange, riskScore, typeTable, weekdayProfile } from "../../core/insights";
import { Cfg } from "../../core/settings";
import { MIN, fmtDay, fmtMin, plural } from "../../core/util";
import { openConcept, openPath } from "../../flow";
import { runtime } from "../../runtime/claude";
import { useApp } from "../../state/store";
import { Columns, HBars, Heat, Lines } from "../charts";
import { cx } from "../dom";
import { IconChart, IconSpark, IconClock, IconAlert, IconTarget, IconLayers, IconFlame } from "../icons";
import { Card, ColorDot, Empty, LevelPill, Seg, Stat, Masonry } from "../kit";

export function Insights() {
  const s = useApp(), paths = s.paths.filter((p) => !p.archived);
  const [range, setRange] = useState<7 | 30 | 90>(30), [hp, setHp] = useState(paths[0]?.id || "");
  const keys = lastDays(range), t = sumDays(keys), prev = sumDays(lastDays(range, lastDays(range + 1)[0]));
  const acc = t.right + t.wrong ? Math.round((t.right / (t.right + t.wrong)) * 100) : null, accPrev = prev.right + prev.wrong ? Math.round((prev.right / (prev.right + prev.wrong)) * 100) : null;
  const fmtK = (k: string) => new Date(keyTime(k)).toLocaleDateString(undefined, range === 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  const series = minutesByCourse(keys, s.paths).map((x) => ({ name: x.name, color: colorVar(x.color), values: x.values }));
  const accs = accuracyByDay(keys).map((v) => (v == null ? null : Math.round(v * 100)));
  const hours = hourProfile(keys), days = weekdayProfile(keys), types = typeTable(keys);
  const weeks = masteredByWeek(paths, 8), risks = conceptRisks(paths).sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 10);
  const hpath = paths.find((p) => p.id === hp) || paths[0];
  const bestHour = hours.indexOf(Math.max(...hours)), bestType = types.filter((r) => r.avg != null && r.n >= 2).sort((a, b) => (b.avg || 0) - (a.avg || 0))[0];
  const every = range === 7 ? 1 : range === 30 ? 5 : 14;
  const empty = !t.ms && !t.steps && !t.cards;
  return (
    <div className="view">
      <header className="page-h"><div><h1 className="title">Insights</h1><p className="lead m0">{empty ? "Your numbers fill in as you study." : `${fmtMin(t.ms)} over ${plural(t.active, "active day")}${bestHour >= 0 && hours[bestHour] ? `, mostly around ${fmtHour(bestHour)}` : ""}${bestType ? `. ${bestType.name} steps go best for you (${Math.round((bestType.avg || 0) * 100)}% average)` : ""}.`}</p></div>
        <Seg label="Range" value={range} onChange={setRange} options={[{ id: 7, name: "7 days" }, { id: 30, name: "30 days" }, { id: 90, name: "90 days" }]} /></header>
      <div className="stats4">
        <Stat label="Study time" icon={<IconClock />} value={Math.round(t.ms / MIN)} unit="min" delta={pctChange(t.ms, prev.ms)} foot={`vs the ${range} days before`} />
        <Stat label="Active days" icon={<IconChart />} value={t.active} unit={`of ${range}`} foot={`Streak ${streak().current} · best ${streak().best}`} />
        <Stat label="Accuracy" icon={<IconTarget />} value={acc == null ? "–" : `${acc}%`} delta={acc != null && accPrev != null ? acc - accPrev : null} foot={`${t.right + t.wrong} answers`} />
        <Stat label="Steps and cards" icon={<IconLayers />} value={t.steps} unit="steps" foot={`${t.cards} cards · ${t.focus} focus min`} />
      </div>
      {empty ? <Empty title="No study logged in this range" text="Finish steps, review flashcards or run a focus block, and this page shows what's working." /> : null}
      <Masonry min={380} max={3} label="Insights">
        <Card span={2} title="Study time by course" sub="Minutes a day" icon={<IconClock />}>
          <Columns labels={keys.map(fmtK)} series={series} every={every} unit=" min" label={`Study minutes per day for the last ${range} days, by course`} height={230} />
          {series.length > 1 ? <div className="legend2">{series.map((x) => <span key={x.name}><ColorDot color={x.color} />{x.name}</span>)}</div> : null}
          <p className="meta m0">Your daily goal is {Cfg.s.dailyGoalMin} min. You hit it on {keys.filter((k) => series.reduce((n, x) => n + x.values[keys.indexOf(k)], 0) >= Cfg.s.dailyGoalMin).length} of {range} days.</p>
        </Card>
        <Card span="full" title="Consistency" icon={<IconFlame />} sub="Minutes studied each day, last 12 months">
          <Heat cells={lastDays(7 * 52).map((k) => ({ k, v: Math.round(dayAct(k).ms / MIN), title: fmtDay(keyTime(k)) }))} label="Study minutes per day for the last 12 months" fmt={(v) => `${v} min`} />
        </Card>
        <Card title="Coach" icon={<IconSpark />} sub="A read on your numbers" action={runtime.status === "ok" ? <button className="btn sm" disabled={Coach.busy} onClick={() => runCoach(paths)}>{Coach.report ? "Refresh" : "Get report"}</button> : null}>
          {Coach.busy ? <p className="meta m0">Reading your data…</p> : Coach.err ? <div className="banner">{Coach.err}</div> : Coach.report ? (
            <div className="coach">
              {Coach.report.headline ? <p className="m0 coach-h">{Coach.report.headline}</p> : null}
              <ul>{Coach.report.notes.map((n, i) => <li key={i} className={n.kind}><b>{n.title}</b><span>{n.detail}</span></li>)}</ul>
              {Coach.report.nextSteps.length ? <><div className="sub-h">This week</div><ol className="bullets">{Coach.report.nextSteps.map((x, i) => <li key={i}>{x}</li>)}</ol></> : null}
            </div>
          ) : <p className="meta m0">{runtime.status === "ok" ? "Your coach reads your time, accuracy, step types and concepts at risk, then gives you 3 to 5 specific points and a plan for the week." : "Open MyStudyPath from claude.ai to use the coach."}</p>}
        </Card>
        <Card title="Accuracy" sub="Share of answers right each day" icon={<IconTarget />}>
          <Lines labels={keys.map(fmtK)} series={[{ name: "Accuracy", color: "var(--accent)", values: accs }]} min={0} max={100} fmt={(v) => `${Math.round(v)}%`} every={every} label="Accuracy per day" height={200} />
        </Card>
        <Card title="Concepts made solid" sub="Passed on a test, per week" icon={<IconChart />}>
          <Columns labels={weeks.map((w) => new Date(keyTime(w.start)).toLocaleDateString(undefined, { month: "short", day: "numeric" }))} series={[{ name: "Concepts", color: "var(--lv-solid)", values: weeks.map((w) => w.n) }]} unit="" int label="Concepts made solid per week, last 8 weeks" height={200} />
        </Card>
        <Card title="When you study" sub="Minutes by hour of the day" icon={<IconClock />}>
          <Columns labels={hours.map((_, h) => fmtHour(h, true))} series={[{ name: "Minutes", color: colorVar(0), values: hours }]} every={3} unit=" min" label="Study minutes by hour of the day" height={180} />
          <HBars label="Minutes by weekday" rows={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => ({ name: d, v: days[i] }))} fmt={(v) => `${v} min`} />
        </Card>
        <Card title="What works for you" sub="By kind of step, in this range" icon={<IconLayers />}>
          {types.length ? <div className="scroll"><table className="tbl">
            <thead><tr><th>Kind of step</th><th className="num">Done</th><th>Average score</th><th className="num">Avg time</th></tr></thead>
            <tbody>{types.map((r) => <tr key={r.type}><td>{r.name}</td><td className="num tnum">{r.n}</td><td>{r.avg == null ? <span className="meta">Not scored</span> : <span className="scorecell"><span className="sbar"><i className={r.avg >= 0.8 ? "solid" : r.avg >= 0.5 ? "learning" : "shaky"} style={{ width: `${Math.round(r.avg * 100)}%` }} /></span><span className="tnum">{Math.round(r.avg * 100)}%</span></span>}</td><td className="num tnum">{Math.max(1, Math.round(r.min))} min</td></tr>)}</tbody>
          </table></div> : <p className="meta m0">Finish a few steps to see which kinds suit you.</p>}
          <p className="meta m0">Use this in each path's Customize tab: more of what works, less of what doesn't.</p>
        </Card>
        <Card title="Mastery over time" icon={<IconChart />} action={paths.length > 1 ? <label className="sel"><span className="sr">Path</span><select value={hpath?.id} onChange={(e: any) => setHp(e.target.value)}>{paths.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label> : null}>
          {hpath && (hpath.history || []).length > 1 ? (
            <Lines labels={hpath.history!.map((h) => new Date(keyTime(h.d)).toLocaleDateString(undefined, { month: "short", day: "numeric" }))} series={[{ name: "Progress", color: "var(--accent)", values: hpath.history!.map((h) => h.pct) }, { name: "Solid concepts %", color: "var(--lv-solid)", values: hpath.history!.map((h) => Math.round((h.s / Math.max(1, hpath.map.concepts.length)) * 100)) }]} min={0} max={100} fmt={(v) => `${Math.round(v)}%`} label={`Progress of ${hpath.title} over time`} height={200} area />
          ) : <p className="meta m0">Progress is recorded each day you study a path. Come back after a few days.</p>}
          {hpath && (hpath.history || []).length > 1 ? <div className="legend2"><span><ColorDot color="var(--accent)" />Progress</span><span><ColorDot color="var(--lv-solid)" />Solid concepts</span></div> : null}
        </Card>
        <Card title="Concepts at risk" sub="Weak, often missed, guessed or fading" icon={<IconAlert />}>
          {risks.length ? <div className="scroll"><table className="tbl tstack">
            <thead><tr><th>Concept</th><th>Level</th><th className="num">Missed</th><th>Why</th></tr></thead>
            <tbody>{risks.map((r) => <tr key={r.path.id + r.id}><td><button className="tlink" onClick={() => { openPath(r.path.id, "concepts"); openConcept(r.path.id, r.id); }}>{r.name}</button><span className="d">{r.path.title}</span></td><td><LevelPill level={r.level} /></td><td className="num tnum">{r.fails}</td><td className={cx("meta")}>{[r.strength < 0.45 ? "low strength" : "", r.faded > 0.08 ? "fading" : "", r.guessed ? "lucky guesses" : ""].filter(Boolean).join(", ") || "needs a test"}</td></tr>)}</tbody>
          </table></div> : <p className="meta m0">Nothing at risk yet.</p>}
        </Card>
      </Masonry>
    </div>
  );
}
const fmtHour = (h: number, short = false) => { const am = h < 12, x = h % 12 || 12; return short ? `${x}${am ? "a" : "p"}` : `${x} ${am ? "AM" : "PM"}`; };
