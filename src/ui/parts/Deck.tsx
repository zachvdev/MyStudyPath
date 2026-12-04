/* Flashcards: the review session (flip, then Again / Hard / Good / Easy, with keys 1 to 4 and
   Space) and the deck browser (search, filter, add, edit, suspend, delete). */
import { useEffect, useMemo, useState } from "react";
import { logCards, logTime } from "../../core/activity";
import { pathColor } from "../../core/courses";
import { addEvidence } from "../../core/model";
import { Cfg } from "../../core/settings";
import { RATING_NAME, allCards, cardsOf, deckStats, deleteCard, dueCards, fmtIvl, preview, rate, updateCard, type Card, type Rating } from "../../core/srs";
import { plural } from "../../core/util";
import { app, openDialog, pathById, touch, update, useApp } from "../../state/store";
import { cx } from "../dom";
import { IconCards, IconPencil, IconPlus, IconSearch, IconTrash, IconEye } from "../icons";
import { Empty, Seg } from "../kit";

/* ---- the session ---- */
interface Sess { queue: Card[]; i: number; flipped: boolean; t0: number; shown: number; done: Record<Rating, number>; scope: string }
export const ReviewState = { sess: null as Sess | null };

export function startSession(pathId?: string, cards?: Card[]) {
  const queue = cards || dueCards(pathId, Date.now(), Cfg.s.newCardsPerDay);
  ReviewState.sess = queue.length ? { queue: [...queue], i: 0, flipped: false, t0: Date.now(), shown: Date.now(), done: { 1: 0, 2: 0, 3: 0, 4: 0 }, scope: pathId || "" } : null;
  update();
}
export function endSession() { ReviewState.sess = null; update(); }

function grade(r: Rating) {
  const S = ReviewState.sess; if (!S) return;
  const c = S.queue[S.i]; if (!c) return;
  rate(c, r);
  S.done[r]++;
  const spent = Math.min(Date.now() - S.shown, 60_000);
  logCards(1); logTime(c.path, spent);
  // A self-graded card is light evidence: it tells the student model, without proving anything.
  const p = pathById(c.path);
  if (p && c.concepts.length) { addEvidence(p, c.concepts, r === 1 ? 0 : r === 2 ? 0.6 : 1, 0.3, "card"); touch(p); }
  if (r === 1) S.queue.push(c);   // Again: once more before the session ends
  S.i++; S.flipped = false; S.shown = Date.now();
  update();
}

export function Session() {
  useApp();
  const S = ReviewState.sess!;
  const c = S.queue[S.i];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (!ReviewState.sess || !ReviewState.sess.queue[ReviewState.sess.i]) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!ReviewState.sess.flipped) { ReviewState.sess.flipped = true; update(); } else grade(3); }
      else if (ReviewState.sess.flipped && ["1", "2", "3", "4"].includes(e.key)) { e.preventDefault(); grade(Number(e.key) as Rating); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!c) {
    const n = S.done[1] + S.done[2] + S.done[3] + S.done[4], mins = Math.max(1, Math.round((Date.now() - S.t0) / 60000));
    return (
      <div className="card2 sess-done">
        <span className="big-ic"><IconCards /></span>
        <h2 className="title">Review done</h2>
        <p className="lead m0">{plural(n, "card")} in about {plural(mins, "minute")}. {S.done[1] ? `${S.done[1]} came back for another look.` : "Nothing slipped."}</p>
        <div className="ratingsum">{([1, 2, 3, 4] as Rating[]).map((r) => <span key={r} className={`rs r${r}`}><b className="tnum">{S.done[r]}</b>{RATING_NAME[r]}</span>)}</div>
        <div className="row center"><button className="btn primary" onClick={endSession}>Done</button></div>
      </div>
    );
  }
  const p = pathById(c.path), left = S.queue.length - S.i;
  return (
    <div className="sess">
      <div className="row between"><span className="meta tnum">{plural(left, "card")} left</span><button className="linkbtn" onClick={endSession}>End session</button></div>
      <div className="progress"><i style={{ width: `${(S.i / S.queue.length) * 100}%` }} /></div>
      <div className={cx("fcard", S.flipped && "flipped")} style={{ ["--pc" as any]: p ? pathColor(p) : "var(--accent)" }}>
        <span className="fc-src">{p ? p.title : "Card"}{c.fresh ? " · new" : ""}</span>
        <div className="fc-front read">{c.front}</div>
        {S.flipped ? <><hr /><div className="fc-back read">{c.back}</div>{c.why ? <p className="fc-why meta m0">{c.why}</p> : null}</> : null}
      </div>
      {!S.flipped ? (
        <div className="row center"><button className="btn primary big" onClick={() => { S.flipped = true; update(); }}><IconEye />Show answer <kbd>Space</kbd></button></div>
      ) : (
        <div className="rate4" role="group" aria-label="How well did you know it?">
          {([1, 2, 3, 4] as Rating[]).map((r) => <button key={r} className={`rbtn r${r}`} onClick={() => grade(r)}><b>{RATING_NAME[r]}</b><span className="meta">{fmtIvl(preview(c, r).dueIn)}</span><kbd>{r}</kbd></button>)}
        </div>
      )}
      <p className="meta m0 center-t">Be honest: “Again” brings it back soon, “Easy” pushes it far out. Your ratings feed your mastery levels too.</p>
    </div>
  );
}

/* ---- the deck browser ---- */
type F = "due" | "all" | "new" | "suspended";
export function DeckBrowser({ pathId }: { pathId?: string }) {
  const s = useApp();
  const [q, setQ] = useState(""), [f, setF] = useState<F>("all"), [lim, setLim] = useState(60);
  const pool = pathId ? cardsOf(pathId) : allCards();
  const now = Date.now();
  const list = useMemo(() => pool.filter((c) => (f === "all" ? true : f === "due" ? !c.suspended && c.due <= now : f === "new" ? !!c.fresh : !!c.suspended))
    .filter((c) => !q || (c.front + " " + c.back).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.due - b.due), [pool.length, f, q, s]);
  const st = deckStats(pool), due = dueCards(pathId, now, Cfg.s.newCardsPerDay);
  if (ReviewState.sess && (pathId ? ReviewState.sess.scope === pathId : true) && app().view !== "review") return <Session />;
  return (
    <div className="stack">
      <div className="deckbar card2">
        <div className="deckstats">
          <span><b className="tnum">{due.length}</b> due today</span><span><b className="tnum">{st.fresh}</b> new</span><span><b className="tnum">{st.young}</b> learning</span><span><b className="tnum">{st.mature}</b> mature</span>{st.suspended ? <span><b className="tnum">{st.suspended}</b> paused</span> : null}
        </div>
        <div className="row gap-s">
          <button className="btn" onClick={() => openDialog("card", undefined, { pathId: pathId || "" })}><IconPlus />Add cards</button>
          <button className="btn primary" disabled={!due.length} onClick={() => startSession(pathId)}>Review {due.length || ""}</button>
        </div>
      </div>
      <div className="toolbar">
        <label className="search-in"><IconSearch /><input type="text" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Search cards" aria-label="Search cards" /></label>
        <Seg small label="Show" value={f} onChange={setF} options={[{ id: "all", name: "All" }, { id: "due", name: "Due" }, { id: "new", name: "New" }, { id: "suspended", name: "Paused" }]} />
      </div>
      {!pool.length ? <Empty icon={<IconCards />} title="No cards yet" text="Cards are added as you finish flashcard steps, learn concepts and fix mistakes. You can add your own or make them from notes." action={<button className="btn" onClick={() => openDialog("card", undefined, { pathId: pathId || "" })}><IconPlus />Add cards</button>} />
        : !list.length ? <p className="meta">No cards match.</p> : (
          <div className="card2 flush scroll">
            <table className="tbl tstack cardtable">
              <thead><tr><th>Front</th><th>Back</th>{pathId ? null : <th>Path</th>}<th>Next review</th><th className="num">Interval</th><th><span className="sr">Actions</span></th></tr></thead>
              <tbody>{list.slice(0, lim).map((c) => (
                <tr key={c.id} className={c.suspended ? "muted" : ""}>
                  <td>{c.front}</td><td>{c.back}</td>{pathId ? null : <td>{pathById(c.path)?.title || ""}</td>}
                  <td>{c.suspended ? "Paused" : c.due <= now ? "Due" : new Date(c.due).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td>
                  <td className="num tnum">{c.fresh ? "New" : c.ivl < 1 ? "<1d" : `${Math.round(c.ivl)}d`}</td>
                  <td className="acts">
                    <button className="iconbtn ghost sm" aria-label="Edit card" onClick={() => openDialog("card", c.id, { pathId: c.path })}><IconPencil /></button>
                    <button className="btn sm ghost" onClick={() => updateCard(c, { suspended: !c.suspended })}>{c.suspended ? "Resume" : "Pause"}</button>
                    <button className="iconbtn ghost sm" aria-label="Delete card" onClick={() => deleteCard(c)}><IconTrash /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
            {list.length > lim ? <div className="row center pad"><button className="btn sm" onClick={() => setLim(lim + 100)}>Show more ({list.length - lim} left)</button></div> : null}
          </div>
        )}
    </div>
  );
}
