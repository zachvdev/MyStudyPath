/* Review: everything that keeps learning from fading. Flashcards due today (spaced repetition),
   spaced path reviews that are due, the forecast for the next two weeks, and the whole deck. */
import { colorVar, pathColor } from "../../core/courses";
import { dueReview, nextReview, reviewName } from "../../core/path";
import { Cfg } from "../../core/settings";
import { cardsOf, dueCards, forecast } from "../../core/srs";
import { fmtDay, plural } from "../../core/util";
import { startReview } from "../../flow";
import { useApp } from "../../state/store";
import { Columns } from "../charts";
import { IconCards, IconCal, IconAgain } from "../icons";
import { Card, ColorDot, Empty } from "../kit";
import { DeckBrowser, ReviewState, Session, startSession } from "../parts/Deck";

export function Review() {
  const s = useApp();
  if (ReviewState.sess) return <div className="view narrowpage"><Session /></div>;
  const paths = s.paths.filter((p) => !p.archived);
  const due = dueCards(undefined, Date.now(), Cfg.s.newCardsPerDay);
  const byPath = paths.map((p) => ({ p, n: due.filter((c) => c.path === p.id).length })).filter((x) => x.n);
  const reviews = paths.map((p) => ({ p, r: dueReview(p) })).filter((x) => x.r);
  const later = paths.filter((p) => p.phase === "complete" && !dueReview(p) && nextReview(p));
  const fc = forecast(14);
  return (
    <div className="view">
      <header className="page-h"><div><h1 className="title">Review</h1><p className="lead m0">{due.length ? `${plural(due.length, "card")} due today, about ${Math.max(1, Math.round(due.length * 0.25))} minutes.` : "No cards due. Come back tomorrow, or add some."}{reviews.length ? ` ${plural(reviews.length, "path review")} due.` : ""}</p></div>
        <button className="btn primary big" disabled={!due.length} onClick={() => startSession()}><IconCards />Review all {due.length || ""}</button></header>
      <div className="pair">
        <Card title="Due today" icon={<IconCards />}>
          {byPath.length ? <ul className="duelist">{byPath.map(({ p, n }) => (
            <li key={p.id} style={{ ["--pc" as any]: pathColor(p) }}><ColorDot color={pathColor(p)} /><b>{p.title}</b><span className="meta">{plural(n, "card")}</span><button className="btn sm" onClick={() => startSession(p.id)}>Review</button></li>
          ))}</ul> : <Empty title="All caught up" text="Cards come back right before you'd forget them. That's what makes them stick." />}
          {reviews.length ? <><div className="sub-h">Path reviews</div><ul className="duelist">{reviews.map(({ p, r }) => (
            <li key={p.id}><IconAgain /><b>{reviewName(r!.n)}: {p.title}</b><span className="meta">15 to 20 min</span><button className="btn sm primary" onClick={() => startReview(p, r!.n)}>Start</button></li>
          ))}</ul></> : null}
          {later.length ? <p className="meta m0">Next path reviews: {later.map((p) => `${p.title} on ${fmtDay(nextReview(p)!.due)}`).join("; ")}.</p> : null}
        </Card>
        <Card title="Next 14 days" icon={<IconCal />} sub="Cards coming due each day">
          <Columns label="Cards due per day for the next 14 days" height={190} unit=" cards" int labels={fc.map((_, i) => (i === 0 ? "Today" : new Date(Date.now() + i * 864e5).toLocaleDateString(undefined, { weekday: "narrow" })))}
            series={[{ name: "Cards", color: colorVar(0), values: fc }]} />
          <p className="meta m0">New cards per day: up to {Cfg.s.newCardsPerDay} (change it in Preferences). {paths.reduce((n, p) => n + cardsOf(p.id).length, 0)} cards in your deck.</p>
        </Card>
      </div>
      <section className="stack-s"><div className="sec-h"><h2>Your deck</h2></div><DeckBrowser /></section>
    </div>
  );
}
