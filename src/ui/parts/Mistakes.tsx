/* The mistakes notebook: every question the student got wrong (or a key point they left out),
   across one path or all of them, with the right answer and why, and what to do next. */
import { useState } from "react";
import { canAsk } from "../../stages/shared";
import { makeRequest } from "../../ai/planner";
import { fixReady } from "../../core/path";
import { addCards } from "../../core/srs";
import type { Miss, Path } from "../../core/types";
import { fmtDay, plural } from "../../core/util";
import { openPath } from "../../flow";
import { toast, touch, useApp } from "../../state/store";
import { canRequest } from "../Controls";
import { IconCards, IconCheck, IconSearch, IconAlert } from "../icons";
import { Empty, Seg } from "../kit";

type F = "open" | "fixed" | "all";
export function MistakeList({ paths }: { paths: Path[] }) {
  useApp();
  const [f, setF] = useState<F>("open"), [q, setQ] = useState(""), [pid, setPid] = useState("all");
  const all: { p: Path; m: Miss }[] = paths.flatMap((p) => p.misses.map((m) => ({ p, m })));
  const list = all.filter(({ p, m }) => (f === "all" || (f === "open" ? !m.fixed : m.fixed)) && (pid === "all" || p.id === pid) && (!q || `${m.q} ${m.a} ${m.why}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.m.at - a.m.at);
  const one = paths.length === 1 ? paths[0] : null;
  const open = all.filter((x) => !x.m.fixed).length;
  return (
    <div className="stack">
      <div className="toolbar">
        <label className="search-in"><IconSearch /><input type="text" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Search mistakes" aria-label="Search mistakes" /></label>
        <Seg small label="Show" value={f} onChange={setF} options={[{ id: "open", name: `To fix ${open}` }, { id: "fixed", name: `Fixed ${all.length - open}` }, { id: "all", name: "All" }]} />
        {one ? null : <label className="sel"><span className="sr">Path</span><select value={pid} onChange={(e: any) => setPid(e.target.value)}><option value="all">Every path</option>{paths.filter((p) => p.misses.length).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
        {one && canRequest(one) && canAsk() && open ? <button className="btn primary sm" onClick={() => { makeRequest(one, "fix"); toast("Working on your mistakes is coming up next"); openPath(one.id, "study"); }}>Work on these next</button> : null}
      </div>
      {!list.length ? <Empty icon={<IconAlert />} title={f === "open" ? "Nothing to fix" : "No mistakes here"} text="Questions you miss and points you leave out land here, with the right answer and why. Fixing them is one of the fastest ways to learn." />
        : <ul className="misslist">{list.slice(0, 120).map(({ p, m }) => (
          <li key={m.id} className={m.fixed ? "fixed" : ""}>
            <div className="miss-q">{m.kind === "point" ? <span className="pill sm">Left out</span> : null}<b>{m.q}</b></div>
            <div className="miss-a"><span className="right">Answer: {m.a}</span>{m.yours ? <span className="meta">You said: {m.yours}</span> : null}</div>
            {m.why ? <p className="m0 meta">{m.why}</p> : null}
            <div className="row between">
              <span className="meta">{one ? "" : `${p.title} · `}{fmtDay(m.at)}{m.pre ? " · from the pre-quiz" : ""}{!m.fixed && !fixReady(p, m) ? " · waits until it's taught" : ""}</span>
              <span className="row gap-s">
                <button className="btn sm ghost" onClick={() => { const n = addCards(p.id, [{ front: m.q, back: m.a, why: m.why, concepts: m.concepts }], "mistake", true); toast(n ? "Added to your review deck" : "Already in your deck"); }}><IconCards />Card</button>
                <button className="btn sm ghost" onClick={() => { m.fixed = !m.fixed; touch(p); }}><IconCheck />{m.fixed ? "Reopen" : "Mark fixed"}</button>
              </span>
            </div>
          </li>
        ))}</ul>}
      {list.length > 120 ? <p className="meta">Showing the latest 120 of {plural(list.length, "mistake")}.</p> : null}
    </div>
  );
}
