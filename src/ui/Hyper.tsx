/* Hyper Focus: a layout for the Study tab that keeps only the current step, centred. The
   sidebar, top bar, path header, the route on the left, progress on the right, the chat button
   and the little (i) notes all step away (CSS on body.hyper). What stays: the step, a small
   progress ring in one corner and the way back out in the other. */
import { progressPct } from "../core/model";
import type { Path } from "../core/types";
import { setHyper } from "../flow";
import { IconFocus } from "./icons";
import { Ring } from "./kit";

/* The switch in the step's header. */
export function HyperButton() {
  return (
    <button className="btn ghost sm hyper-btn" aria-pressed="false" onClick={() => setHyper(true)}
      title="Hide everything but this step">
      <IconFocus /><span>Hyper Focus</span>
    </button>
  );
}

/* While it's on: progress alone in the top-left corner, Exit in the top-right. */
export function HyperBar({ p }: { p: Path }) {
  const pct = progressPct(p);
  return (
    <div className="hyperbar" role="region" aria-label="Hyper Focus">
      <Ring value={pct / 100} size={52} stroke={5} label={`${pct}% progress on ${p.title}`}><span className="tnum">{pct}%</span></Ring>
      <button className="btn sm hyper-exit" aria-pressed="true" onClick={() => setHyper(false)} title="Bring back the menus, the route and your progress">
        <IconFocus /><span>Exit Hyper Focus</span>
      </button>
    </div>
  );
}
