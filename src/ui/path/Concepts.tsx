/* Every concept on a path, as a sortable, filterable table, and a drawer with everything about
   one concept: its strength over time and where it's heading, facts, connections, traps,
   the instructor's questions on it, the student's mistakes, and what to do about it. */
import { useState } from "react";
import { canAsk } from "../../stages/shared";
import { makeRequest } from "../../ai/planner";
import { correctText } from "../../core/answers";
import { predicted, strengthTrail } from "../../core/insights";
import { level, score, strength } from "../../core/model";
import { conceptById } from "../../core/path";
import { addCards } from "../../core/srs";
import { LEVEL_NAME, type Level, type Path } from "../../core/types";
import { fmtGap, plural } from "../../core/util";
import { openConcept, setPathTab } from "../../flow";
import { toast, touch, update, useApp } from "../../state/store";
import { Lines } from "../charts";
import { cx } from "../dom";
import { IconCards, IconFlag, IconSearch, IconX } from "../icons";
import { LevelPill, Seg } from "../kit";
import { canRequest } from "../Controls";

type Sort = "map" | "weak" | "missed" | "imp";
export function ConceptsTab({ p }: { p: Path }) {
  const s = useApp();
  const [q, setQ] = useState(""), [lv, setLv] = useState<Level | "all">("all"), [sec, setSec] = useState("all"), [sort, setSort] = useState<Sort>("map");
  const ql = q.trim().toLowerCase();
  const rows = p.map.concepts.map((c, i) => {
    const sc = score(p, c.id), fails = Object.entries(sc.fails).filter(([k]) => k !== "asked").reduce((n, [, v]) => n + v, 0);
    return { c, i, lv: level(p, c.id), st: strength(p, c.id), sc, fails };
  }).filter((r) => (lv === "all" || r.lv === lv) && (sec === "all" || r.c.section === sec) && (!ql || r.c.name.toLowerCase().includes(ql) || r.c.explain.toLowerCase().includes(ql)));
  rows.sort(sort === "weak" ? (a, b) => a.st - b.st : sort === "missed" ? (a, b) => b.fails - a.fails : sort === "imp" ? (a, b) => b.c.importance - a.c.importance || a.i - b.i : (a, b) => a.i - b.i);
  const cnt = (l: Level) => p.map.concepts.filter((c) => level(p, c.id) === l).length;
  const sel = s.ui.concept && s.ui.concept.pathId === p.id ? s.ui.concept.id : null;
  return (
    <div className="stack">
      <div className="toolbar">
        <label className="search-in"><IconSearch /><input type="text" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Search concepts" aria-label="Search concepts" /></label>
        <Seg small label="Level" value={lv} onChange={setLv} options={[{ id: "all", name: `All ${p.map.concepts.length}` }, ...(["new", "shaky", "learning", "solid"] as Level[]).map((l) => ({ id: l, name: `${LEVEL_NAME[l]} ${cnt(l)}` }))]} />
        <label className="sel"><span className="sr">Section</span><select value={sec} onChange={(e: any) => setSec(e.target.value)}><option value="all">Every section</option>{p.map.sections.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="sel"><span className="sr">Sort</span><select value={sort} onChange={(e: any) => setSort(e.target.value)}><option value="map">Teaching order</option><option value="weak">Weakest first</option><option value="missed">Most missed</option><option value="imp">Most important</option></select></label>
      </div>
      <div className="card2 flush scroll">
        <table className="tbl tstack ctable">
          <thead><tr><th>Concept</th><th>Level</th><th>Strength</th><th className="num">Right / wrong</th><th>Last practiced</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.c.id} className={cx(sel === r.c.id && "sel")} onClick={() => openConcept(p.id, r.c.id)}>
              <td><button className="tlink" onClick={(e: any) => { e.stopPropagation(); openConcept(p.id, r.c.id); }}>{r.c.name}</button>
                <span className="d">{p.map.sections.find((x) => x.id === r.c.section)?.name}{r.c.importance === 3 ? " · key" : ""}{p.meta[r.c.id]?.focus ? " · flagged" : ""}{p.meta[r.c.id]?.known ? " · you knew it" : ""}</span></td>
              <td><LevelPill level={r.lv} /></td>
              <td><span className="sbar"><i className={r.lv} style={{ width: `${Math.round(r.st * 100)}%` }} /></span><span className="meta tnum"> {r.sc.n ? Math.round(r.st * 100) + "%" : "–"}</span></td>
              <td className="num tnum">{r.sc.n ? `${r.sc.right} / ${r.sc.wrong}` : "–"}</td>
              <td>{r.sc.n ? `${fmtGap(Date.now() - r.sc.lastAt)} ago` : "Not yet"}</td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length ? <p className="meta pad">No concepts match.</p> : null}
      </div>
      {sel ? <ConceptDrawer p={p} id={sel} /> : null}
    </div>
  );
}

export function ConceptDrawer({ p, id }: { p: Path; id: string }) {
  const c = conceptById(p, id);
  const close = () => update((s) => { s.ui.concept = null; });
  if (!c) return null;
  const lv = level(p, id), st = strength(p, id), sc = score(p, id), trail = strengthTrail(p, id), mt = (p.meta[id] ||= {});
  const name = (x: string) => conceptById(p, x)?.name || x;
  const links = p.map.links.filter((l) => l.from === id || l.to === id);
  const traps = p.map.confusions.filter((x) => x.concepts.includes(id));
  const bank = p.bank.filter((q) => q.concepts.includes(id)).slice(0, 5);
  const misses = p.misses.filter((m) => m.concepts.includes(id)).slice(-5);
  const in7 = predicted(p, id, 7);
  const can = canRequest(p) && canAsk();
  const practice = (kind: "quiz" | "reteach") => { makeRequest(p, kind, [id]); toast(kind === "quiz" ? "A practice quiz on this is coming up next" : "A fresh explanation of this is coming up next"); close(); setPathTab("study"); };
  return (
    <div className="drawer-wrap" onMouseDown={(e: any) => { if (e.target === e.currentTarget) close(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={c.name}>
        <header className="drawer-h"><div><span className="meta">{p.map.sections.find((x) => x.id === c.section)?.name}</span><h2>{c.name}</h2></div><button className="iconbtn ghost" aria-label="Close" onClick={close}><IconX /></button></header>
        <div className="drawer-b">
          <div className="row gap-s"><LevelPill level={lv} /><span className="meta">{sc.n ? `Strength ${Math.round(st * 100)}% · ${plural(sc.n, "answer")} · ${sc.right} right, ${sc.wrong} wrong${sc.guessed ? `, ${sc.guessed} guessed` : ""}` : "Not practiced yet"}</span></div>
          {trail.length > 1 ? <>
            <Lines label={`Strength of ${c.name} over time`} height={150} min={0} max={100} fmt={(v) => `${Math.round(v)}%`} area
              labels={trail.map((t) => new Date(t.t).toLocaleDateString(undefined, { month: "short", day: "numeric" }))} series={[{ name: "Strength", color: "var(--accent)", values: trail.map((t) => Math.round(t.m * 100)) }]} />
            <p className="meta m0">If you don't practice it, it's about {Math.round(in7 * 100)}% in a week. Memory lasts about {Math.round(sc.stability)} day{Math.round(sc.stability) === 1 ? "" : "s"} now; each well-spaced success makes it last longer.</p>
          </> : null}
          <div className="row gap-s wrap">
            <button className="btn sm primary" disabled={!can} onClick={() => practice("quiz")}>Practice this next</button>
            <button className="btn sm" disabled={!can} onClick={() => practice("reteach")}>Explain it another way</button>
            <button className="btn sm ghost" onClick={() => { const n = addCards(p.id, [{ front: c.name, back: c.explain, why: c.facts.slice(0, 2).join(" · "), concepts: [c.id] }], "manual", true); toast(n ? "Added to your review deck" : "It's already in your deck"); }}><IconCards />Add card</button>
            <button className={cx("btn sm ghost", mt.focus && "on")} aria-pressed={!!mt.focus} onClick={() => { if (mt.focus) delete mt.focus; else mt.focus = true; touch(p); }}><IconFlag />{mt.focus ? "Flagged" : "Flag for focus"}</button>
          </div>
          <section><h3>What it is</h3><p className="m0 read">{c.explain}</p></section>
          {c.facts.length ? <section><h3>Key facts</h3><ul className="bullets read">{c.facts.map((f, i) => <li key={i}>{f}</li>)}</ul></section> : null}
          {links.length ? <section><h3>Connections</h3><ul className="links">{links.map((l, i) => { const other = l.from === id ? l.to : l.from; return <li key={i}><button className="tlink" onClick={() => openConcept(p.id, other)}>{name(other)}</button><span className="meta">{l.text}</span></li>; })}</ul></section> : null}
          {traps.length ? <section><h3>Don't mix up</h3>{traps.map((t, i) => <p key={i} className="m0 trap"><b>{t.concepts.map(name).join(" vs ")}</b>: {t.trap}</p>)}</section> : null}
          {bank.length ? <section><h3>Questions from your materials</h3><ul className="bullets">{bank.map((q, i) => <li key={i}>{q.prompt} <b>{correctText(q)}</b></li>)}</ul></section> : null}
          {misses.length ? <section><h3>Your mistakes</h3><ul className="bullets">{misses.map((m) => <li key={m.id}>{m.q} <b>{m.a}</b>{m.fixed ? <span className="pill good sm">Fixed</span> : null}</li>)}</ul></section> : null}
          {c.prereqs.length ? <p className="meta m0">Builds on: {c.prereqs.map(name).join(", ")}</p> : null}
          {sc.n && sc.lastAt ? <p className="meta m0">Last practiced {fmtGap(Date.now() - sc.lastAt)} ago.</p> : null}
        </div>
      </aside>
    </div>
  );
}
