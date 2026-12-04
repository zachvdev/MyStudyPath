/* The student's say in what comes next: "Ask for a step" (a quiz, flashcards, a fresh
   explanation, a diagram, harder questions, a timed practice exam, or working on mistakes)
   as the very next step, once; and Customize, the path's settings tab. */
import { useEffect, useRef, useState } from "react";
import { Plan, cancelRequest, makeRequest, planning } from "../ai/planner";
import { currentStage, decidesPath } from "../core/path";
import { REQUESTS, type RequestKind } from "../core/prefs";
import type { Path } from "../core/types";
import { setPathTab } from "../flow";
import { cx } from "./dom";
import { IconDown, IconSliders } from "./icons";

export const canRequest = (p: Path) => (p.phase === "learning" || p.phase === "bonus") && !p.blueprint && !decidesPath(p, currentStage(p));
export const requestReady = (p: Path) => p.stages.some((s) => s.status === "planned" && s.requested);
export const requestAsked = (p: Path) => !!p.request || requestReady(p);
const reqName = (k: RequestKind) => REQUESTS.find((r) => r.kind === k)?.name || "Your step";

export function RequestMenu({ p, block }: { p: Path; block?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    wrap.current?.querySelector<HTMLElement>(".req-pop button")?.focus();
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!canRequest(p)) return null;
  if (requestAsked(p)) {
    const kind = p.request ? p.request.kind : (p.stages.find((s) => s.status === "planned" && s.requested) ? "quiz" : "quiz");
    return <button className={cx("btn ghost sm", block && "wide")} onClick={() => cancelRequest(p)} title="Cancel the step you asked for">Cancel “{reqName(kind)}”</button>;
  }
  return (
    <div className={cx("req", block && "wide")} ref={wrap}>
      <button className={cx("btn sm", block && "wide")} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Ask for a step<IconDown /></button>
      {open ? (
        <div className="req-pop" role="menu">
          <div className="meta req-h">Your very next step, once. Then your plan carries on.</div>
          {REQUESTS.map((r) => (
            <button key={r.kind} role="menuitem" onClick={() => { setOpen(false); makeRequest(p, r.kind); }}><b>{r.name}</b><span className="meta">{r.desc}</span></button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
export function CustomizeButton() {
  return <button className="btn ghost sm wide" onClick={() => setPathTab("settings")} title="Difficulty, style, step mix and more"><IconSliders /><span>Customize</span></button>;
}
/* What the next-step row says. */
export function nextLine(p: Path): { cat: string; title: string; busy: boolean } {
  if (p.request) return { cat: "Up next", title: !planning(p) && Plan.error ? "Couldn't prepare your step yet. It'll try again after this one." : `Preparing: ${reqName(p.request.kind)}…`, busy: planning(p) };
  if (requestReady(p)) return { cat: "Up next", title: "The step you asked for", busy: false };
  return { cat: "Up next", title: "Planning next step…", busy: planning(p) };
}
/* Narrow screens: the rail is hidden, so the controls sit at the top of the page. */
export function NarrowControls({ p }: { p: Path }) {
  const n = nextLine(p);
  return (
    <div className="narrow-ctl">
      {decidesPath(p, currentStage(p)) ? <span className="meta">Awaiting test result. If you score 100% on this test, you're finished.</span>
        : canRequest(p) ? <div className="row between"><span className="meta">{n.title}</span><RequestMenu p={p} /></div> : null}
    </div>
  );
}
