/* The path: every step so far, the one you're on, and what's next, like stations on a line.
   The list stays parked on the current step and glides back to it 1.5 s after the
   pointer (or keyboard focus) leaves. */
import { useEffect, useLayoutEffect, useRef } from "react";
import { catLabel, decidesPath, nextReview, reviewName } from "../core/path";
import type { Path, Stage } from "../core/types";
import { fmtDay } from "../core/util";
import { cx, reducedMotion } from "./dom";
import { Check } from "./icons";
import { CustomizeButton, RequestMenu, canRequest, nextLine } from "./Controls";

function Row({ cls, cat, title, dot, tip, children }: { cls: string; cat: string; title: string; dot?: any; tip?: string; children?: any }) {
  return <li className={cls} title={tip || undefined}><span className="dot">{dot}</span><div className="rtxt"><span className="cat">{cat}</span><span className="tt">{title}</span>{children}</div></li>;
}

function NextRow({ p }: { p: Path }) {
  const n = nextLine(p);
  return <Row cls={cx("future", n.busy && "busy")} cat={n.cat} title={n.title} />;
}

export function Rail({ p, cur }: { p: Path; cur: Stage | null }) {
  const list = useRef<HTMLOListElement | null>(null), hover = useRef(false), timer = useRef(0);
  const park = (smooth: boolean) => {
    const el = list.current; if (!el) return;
    const at = el.querySelector<HTMLElement>("li.cur, li.plan, li.future") || (el.lastElementChild as HTMLElement | null);
    if (!at) return;
    const top = Math.max(0, at.offsetTop - el.clientHeight * 0.4);
    if (smooth && !reducedMotion()) el.scrollTo({ top, behavior: "smooth" }); else el.scrollTop = top;
  };
  useLayoutEffect(() => { if (!hover.current) park(false); });
  useEffect(() => () => clearTimeout(timer.current), []);
  const here = () => { hover.current = true; clearTimeout(timer.current); };
  const away = () => { hover.current = false; clearTimeout(timer.current); timer.current = window.setTimeout(() => { if (!hover.current) park(true); }, 1500); };

  // After the step you're on there is exactly one row: what decides the next step.
  // Opus picks each step from your latest results, so steps planned ahead aren't shown as promises.
  const done = p.stages.filter((s) => s.status === "done" || s.status === "skipped");
  const r = p.phase === "complete" ? nextReview(p) : null;
  return (
    <nav className="rail" aria-label="Your path">
      <div className="rail-top"><CustomizeButton /></div>
      <ol ref={list} tabIndex={0} aria-label="Steps so far and next steps" onMouseEnter={here} onMouseLeave={away} onFocus={here} onBlur={away}>
        {done.map((s, i) => (
          <Row key={s.id} cls={cx("done", s.status === "skipped" && "skip")} cat={`${i + 1} · ${catLabel(s)}`} title={s.title + (s.status === "skipped" ? " (skipped)" : "")} dot={s.status === "done" ? <Check /> : null} tip={s.summary} />
        ))}
        {cur ? <Row cls="cur" cat={`Now · ${catLabel(cur)}${cur.requested ? " · you asked" : ""}`} title={cur.title} /> : null}
        {p.phase === "complete" ? <Row cls="mile" cat="Next" title={r ? `${reviewName(r.n)} · ${fmtDay(r.due)}` : "All reviews done"} />
          : p.phase === "review" && !p.stages.some((s) => s !== cur && s.reviewN === p.reviewN && s.status === "planned") ? <Row cls="mile" cat="After this" title={`${reviewName(p.reviewN)} is done`} />
          : decidesPath(p, cur) ? <Row cls="future" cat="Awaiting test result" title="If you score 100% on this test, you're finished. If not, you'll get a short bonus round on what you missed." />
          : <NextRow p={p} />}
      </ol>
      {canRequest(p) ? <div className="rail-bottom"><RequestMenu p={p} block /></div> : null}
    </nav>
  );
}
