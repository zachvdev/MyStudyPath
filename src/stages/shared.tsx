/* Pieces several step types share. */
import { useState } from "react";
import { answered } from "../core/answers";
import type { Answer, Item, Path, Stage } from "../core/types";
import { judgeBusy, judgeFill } from "../ai/judge";
import { normGrade, type Grade } from "../ai/normalize";
import { askJSON, errMsg, isCancel } from "../ai/opus";
import { gradePrompt } from "../ai/prompts";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { RubricRow, Verdict } from "../ui/common";

/* Mark an item checked (feedback appears) and, for a typed answer, ask Opus if needed. */
export function checkItem(p: Path, st: Stage, it: Item, a: Answer) {
  if (!answered(it, a)) return;
  a.checked = true; touch(p);
  judgeFill(p, st, it, a);
}
export function idk(p: Path, a: Answer, feedback: boolean) {
  a.v = undefined; a.idk = true; a.guessed = false;
  if (feedback) a.checked = true;
  touch(p);
}

/* "I don't know" + "Check", for one item with feedback right after. */
export function CheckRow({ p, st, it, a, extra }: { p: Path; st: Stage; it: Item; a: Answer; extra?: any }) {
  return (
    <div className="row">
      {extra}
      <button className="btn ghost" onClick={() => idk(p, a, true)}>I don't know</button>
      <button className="btn primary" disabled={!answered(it, a)} onClick={() => checkItem(p, st, it, a)}>Check</button>
    </div>
  );
}

/* Moving on waits for a verdict the student is looking at. */
export function Forward({ st, onClick, children, big = true, disabled }: { st: Stage; onClick: () => void; children: any; big?: boolean; disabled?: boolean }) {
  const held = judgeBusy(st);
  return (
    <button className={big ? "btn primary big" : "btn primary"} disabled={disabled || held} title={held ? "Still checking your answer" : undefined} onClick={onClick}>
      {children}
    </button>
  );
}

/* A check that asks Opus (grading, drawing, blank page, fixes): a clock, Stop, and an error to show. */
export function useOpusCheck() {
  const [busy, setBusy] = useState<{ t0: number; ctl: AbortController } | null>(null);
  const [err, setErr] = useState("");
  const run = async (fn: (signal: AbortSignal) => Promise<void>) => {
    const ctl = new AbortController();
    setBusy({ t0: Date.now(), ctl }); setErr("");
    try { await fn(ctl.signal); } catch (e) { if (!isCancel(e)) setErr(errMsg(e)); }
    setBusy(null);
  };
  return { busy, err, run, stop: () => busy?.ctl.abort(), clear: () => setErr("") };
}

/* The rubric view for a graded answer, or the key points when the student checks it themselves. */
export function GradeView({ r, points }: { r: Grade; points: string[] }) {
  if (r.self) {
    return (
      <div className="stack-s" data-say="verdict"><div className="tag">Key points a good answer has</div>
        <ul className="rubric">{points.map((x, i) => <RubricRow key={i} mark="info">{x}</RubricRow>)}</ul>
        <p className="m0 meta">Compare with what you wrote. Add anything you missed.</p></div>
    );
  }
  const v = r.score >= 0.8 ? "pass" : r.score >= 0.5 ? "almost" : "retry";
  return (
    <Verdict kind={v} title={v === "pass" ? "Nailed it" : v === "almost" ? "Almost there" : "Not yet"}>
      {r.feedback ? <p className="m0">{r.feedback}</p> : null}
      <ul className="rubric">
        {points.map((x, i) => <RubricRow key={i} mark={r.got.includes(i + 1) ? "got" : "miss"}>{x}</RubricRow>)}
        {r.errors.map((e, i) => <RubricRow key={"e" + i} mark="wrong" sub={`Correct: ${e.correct}`}>You wrote: {e.said}</RubricRow>)}
      </ul>
    </Verdict>
  );
}
export async function grade(p: Path, task: string, points: string[], text: string, signal: AbortSignal): Promise<Grade> {
  return normGrade(await askJSON("grade", gradePrompt(task, points, text, 0), { signal, path: p }), points.length);
}
export const selfGrade = (): Grade => ({ score: 0.5, got: [], errors: [], feedback: "", at: Date.now(), self: true });
export const canAsk = () => runtime.status === "ok";
/* Which concepts an answer counts toward: the ones it tests. If that's unknown, the step's own
   concepts, but only when the step is about one or two things; otherwise it counts toward none,
   rather than crediting a whole list for one answer. */
export const credit = (cids: string[], st: Stage) => (cids.length ? cids : st.concepts.length <= 2 ? st.concepts : []);
export const canSee = () => runtime.status === "ok" && runtime.images.max > 0;
