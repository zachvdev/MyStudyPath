/* Shared building blocks: notes, timers, verdicts, rubric rows, and the item view
   (multiple choice, true/false, fill in the blank) every quiz-like step uses. */
import { useEffect, useRef, useState } from "react";
import { correctText, isCorrect, verdictFor } from "../core/answers";
import { LEVEL_NAME, type Answer, type Item, type Level, type Path, type Stage } from "../core/types";
import { mmss, str } from "../core/util";
import { isJudging, judgeFill, judgeable } from "../ai/judge";
import { runtime } from "../runtime/claude";
import { cx, finePointer } from "./dom";
import { Check } from "./icons";

export const Spinner = ({ small }: { small?: boolean }) => <span className={cx("spin", small && "sm")} aria-hidden="true" />;

export function Note({ type = "tip", children }: { type?: "tip" | "warning"; children: any }) {
  return <div className={cx("note", type)}><span className="ic">{type === "warning" ? "!" : "i"}</span><span>{children}</span></div>;
}
export const Lv = ({ level }: { level: Level }) => <span className={cx("lv", level)}>{LEVEL_NAME[level]}</span>;
export const Bar = ({ value }: { value: number }) => <div className="progress" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div>;

/* Re-renders itself every second (timers only; the rest of the app stays still). */
export function useTick(on = true) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(t); }, [on]);
}
export function Clock({ t0 }: { t0: number }) { useTick(); return <span className="meta tnum">{mmss(Date.now() - t0)}</span>; }
export function Countdown({ until }: { until: number }) {
  useTick();
  const left = until - Date.now();
  return <>{left > 0 ? mmss(left) : "Time's up"}</>;
}

/* A long-running Opus call with a clock and a Stop button. */
export function Working({ title, detail, t0, onStop }: { title: string; detail?: any; t0?: number; onStop?: () => void }) {
  return (
    <div className="task" role="status">
      <Spinner />
      <div><b>{title}</b>{detail ? <div className="meta">{detail}</div> : null}</div>
      <div className="row">{t0 ? <Clock t0={t0} /> : null}{onStop ? <button className="btn sm ghost" onClick={onStop}>Stop</button> : null}</div>
    </div>
  );
}

export type Mark = "got" | "miss" | "wrong" | "info";
export function RubricRow({ mark, children, sub }: { mark: Mark; children: any; sub?: any }) {
  return (
    <li>
      <span className={cx("ic", mark)}>{mark === "got" ? <Check /> : mark === "miss" ? "×" : mark === "wrong" ? "!" : "•"}</span>
      <span className={mark === "miss" ? "redtext" : ""}>{children}{sub ? <span className="d">{sub}</span> : null}</span>
    </li>
  );
}
export function Verdict({ kind, title, children }: { kind: "pass" | "almost" | "retry" | "unreadable"; title: string; children?: any }) {
  return <div className={cx("verdict", kind)} data-say="verdict"><h2>{title}</h2>{children}</div>;
}
export function ErrorBanner({ text, children }: { text: string; children?: any }) {
  return text ? <div className="banner" role="alert">{text} {children}</div> : null;
}

/* ---- one question ---- */
export interface ItemProps {
  p: Path; st: Stage; it: Item; a: Answer;
  feedback: boolean;           // show right/wrong and the why
  guess?: boolean;             // offer "I'm guessing"
  onChange: () => void;        // the answer object was changed in place
  onEnter?: () => void;        // Enter in the text box
}
export function ItemView({ p, st, it, a, feedback, guess, onChange, onEnter }: ItemProps) {
  const input = useRef<HTMLInputElement | null>(null);
  const waiting = feedback && judgeable(it, a);
  // A typed answer that needs Opus: ask (again, after a reload) whenever its feedback is on screen.
  useEffect(() => { if (waiting && !isJudging(a)) judgeFill(p, st, it, a); });
  useEffect(() => { if (!feedback && it.type === "fill" && input.current && finePointer()) input.current.focus({ preventScroll: true }); }, [it, feedback]);

  const pick = (v: number | boolean) => { if (feedback) return; a.v = v; a.idk = false; onChange(); };
  let field: any;
  if (it.type === "fill") {
    field = (
      <div>
        <label className="sr" htmlFor={`fill-${st.id}`}>Your answer</label>
        <input ref={input} id={`fill-${st.id}`} type="text" autoComplete="off" placeholder="Type your answer" value={typeof a.v === "string" ? a.v : ""} disabled={feedback}
          onChange={(e: any) => { a.v = e.target.value; a.idk = false; onChange(); }}
          onKeyDown={(e: any) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); onEnter?.(); } }} />
      </div>
    );
  } else {
    const opts: [number | boolean, string, string][] = it.type === "mc" ? it.choices.map((c, k) => [k, c, "ABCDEFGH"[k]]) : [[true, "True", "T"], [false, "False", "F"]];
    field = (
      <div className={cx("choices", it.type === "tf" && "two")}>
        {opts.map(([v, label, key]) => {
          let cls = a.v === v ? "sel" : "";
          if (feedback) cls = v === it.answer ? "rc" : a.v === v ? "wc" : "";
          return (
            <button key={String(v)} className={cx("choice", cls)} data-say="choice" disabled={feedback} aria-pressed={a.v === v} onClick={() => pick(v)}>
              <span className="k">{key}</span><span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  let fb: any = null;
  if (waiting) fb = <div className="fbox wait" role="status"><Spinner small /><b>Checking your answer…</b></div>;
  else if (feedback) {
    const ok = isCorrect(it, a, runtime.status === "ok"), ai = it.type === "fill" ? verdictFor(a) : null;
    const failed = it.type === "fill" && a.ai && a.ai.for === str(a.v) && a.ai.failed;
    const whyNot = !ok && it.type === "mc" && typeof a.v === "number" && it.wrong[a.v] ? it.wrong[a.v] : "";
    fb = (
      <div className={cx("fbox", ok ? "ok" : "no")} role="status" data-say="fb">
        <b>{ok ? (a.guessed ? "Right. Now you know why." : "Right.") : a.idk ? `The answer is ${correctText(it)}.` : `Not quite. The answer is ${correctText(it)}.`}</b>
        {ai && ai.why ? <span>{ai.why}</span> : null}
        {it.explain && !(ok && ai && ai.why) ? <span>{it.explain}</span> : null}
        {failed ? <span className="d">This one couldn't be double-checked, so it was matched against the key.</span> : null}
        {whyNot && it.type === "mc" ? <span className="d">Why not "{it.choices[a.v as number]}": {whyNot}</span> : null}
        {it.flag ? <span className="d">{it.flag}</span> : null}
      </div>
    );
  }
  return (
    <>
      <p className="qtext" data-say="q">{it.prompt}</p>
      {field}
      {guess && !feedback ? (
        <div className="row"><button className={cx("chip warn", a.guessed && "on")} aria-pressed={!!a.guessed} onClick={() => { a.guessed = !a.guessed; onChange(); }}>{a.guessed ? "Marked as a guess" : "I'm guessing"}</button></div>
      ) : null}
      {fb}
    </>
  );
}
