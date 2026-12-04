/* Quiz: diagnose (what do you already know), practice (feedback after each item),
   test (the final test and retests; answers at the end). Mixes in the instructor's
   own questions from the bank. */
import { useEffect } from "react";
import { answered, correctText, isCorrect, verdictFor, yourText } from "../core/answers";
import { WEIGHT, addEvidence, level, setTested } from "../core/model";
import { addMiss } from "../core/path";
import type { Answer, Item, Path, Stage } from "../core/types";
import { arr, clone, mmss, num, plural, str, uniq } from "../core/util";
import { judgeAll, judgeBusy, judgeable } from "../ai/judge";
import { normItem } from "../ai/normalize";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { Bar, ItemView, Note, Working, useTick } from "../ui/common";
import { toTop } from "../ui/dom";
import { feedbackLines, itemLines } from "../voice/speech";
import { register } from "./registry";
import { Forward, checkItem, idk } from "./shared";

type Mode = "diagnose" | "practice" | "test";
interface C { mode: Mode; items: Item[]; scope?: "checkpoint" | "final" | "exam"; section?: string; timeLimit?: number }
interface S { i?: number; answers?: Record<number, Answer>; finished?: boolean; applied?: boolean; score?: number; summary?: string }

const ok = (it: Item, a: Answer | undefined) => isCorrect(it, a, runtime.status === "ok");

function apply(p: Path, st: Stage<C, S>) {
  const c = st.content, s = st.state, answers = s.answers || {};
  let right = 0; const missed = new Set<string>(), guessed = new Set<string>(), per: Record<string, boolean> = {};
  c.items.forEach((it, i) => {
    const a = answers[i], good = ok(it, a), g = !!(a && a.guessed);
    if (good) right++;
    addEvidence(p, it.concepts, good ? 1 : 0, WEIGHT[it.type] * (c.mode === "test" ? WEIGHT.testBoost : 1), "quiz", { guessed: g });
    for (const cid of it.concepts) per[cid] = (per[cid] ?? true) && good && !g;
    if (!good || g) {
      it.concepts.forEach((x) => (good ? guessed : missed).add(x));
      addMiss(p, { q: it.prompt, a: correctText(it), why: it.explain, concepts: it.concepts, yours: good ? "" : yourText(it, a), pre: c.mode === "diagnose" || st.category === "diagnose" });
    }
  });
  if (c.mode === "test") for (const [cid, passed] of Object.entries(per)) setTested(p, cid, passed);
  s.score = right / c.items.length;
  s.summary = `${right}/${c.items.length} correct${missed.size ? `; missed ${[...missed].join(",")}` : ""}${guessed.size ? `; guessed right ${[...guessed].join(",")}` : ""}`;
  s.applied = true;
  touch(p);
}
const pendingJudges = (st: Stage<C, S>) => st.content.items.filter((it, i) => judgeable(it, (st.state.answers || {})[i])).length;

function Results({ st, p }: { st: Stage<C, S>; p: Path }) {
  const c = st.content, s = st.state, answers = s.answers || {};
  const waiting = !s.applied && (pendingJudges(st) > 0 || judgeBusy(st));
  useEffect(() => {
    if (s.applied) return;
    if (pendingJudges(st)) judgeAll(p, st, c.items.map((it, i) => [it, answers[i]]));
    else if (!judgeBusy(st)) apply(p, st);
  });
  if (waiting) {
    const n = pendingJudges(st);
    return <Working title="Checking your typed answers" detail={`${plural(n, "answer")} didn't match the key word for word, so ${n === 1 ? "it's" : "they're"} being read for meaning.`} />;
  }
  const n = c.items.length, right = c.items.filter((it, i) => ok(it, answers[i])).length;
  const review = c.items.map((it, i) => [it, answers[i]] as const).filter(([it, a]) => !ok(it, a) || (a && a.guessed));
  const ids = uniq(c.items.flatMap((it) => it.concepts));
  const head = c.mode === "diagnose" ? (right / n < 0.5 ? "A low score here is normal. Now your path knows where to start." : "Nice. Your path will skip ahead where you're already strong.")
    : c.mode === "test" ? `${ids.filter((id) => level(p, id) === "solid").length} of the ${ids.length} concepts in this ${c.scope === "checkpoint" ? "checkpoint" : "test"} are now solid.${c.scope === "checkpoint" && ids.some((id) => level(p, id) !== "solid") ? " The rest get more practice and another test." : ""}`
    : right === n ? "Perfect." : "Your misses go to your Fix mistakes list.";
  return (
    <div className="stack">
      <div className="scorebox" data-say="score">
        <div className="score tnum">{right}<span>/{n}</span></div>
        <div><b>{right === n ? "All correct." : c.mode === "practice" ? "Done." : "Here's how it went."}</b><p className="m0 muted">{head}</p></div>
      </div>
      <div className="row"><button className="btn primary big" onClick={() => completeStage(p, st, { summary: s.summary, score: s.score })}>Continue</button></div>
      {review.length && c.mode !== "practice" ? (
        <div className="stack-s"><div className="tag">Answers to review</div>
          <div className="reslist">
            {review.map(([it, a], k) => {
              const good = ok(it, a), ai = it.type === "fill" ? verdictFor(a) : null;
              return (
                <div className="res" key={k}>
                  <p className="m0"><b>{it.prompt}</b></p>
                  {good ? <p className="m0 meta">You guessed and got it right: <span className="right">{correctText(it)}</span></p> : (
                    <><p className="m0"><span className="tag">You</span> <span className="yours">{yourText(it, a)}</span></p>
                      <p className="m0"><span className="tag">Answer</span> <span className="right">{correctText(it)}</span></p></>
                  )}
                  {ai && ai.why ? <p className="m0"><b>Tutor:</b> {ai.why}</p> : null}
                  {it.explain ? <p className="m0 muted">{it.explain}</p> : null}
                  {it.flag ? <Note type="warning">{it.flag}</Note> : null}
                </div>
              );
            })}
          </div></div>
      ) : null}
    </div>
  );
}

/* The clock on a timed practice exam. At zero the exam ends: whatever is unanswered counts as missed. */
function ExamClock({ st, p, deadline }: { st: Stage<C, S>; p: Path; deadline: number }) {
  useTick();
  const left = deadline - Date.now();
  useEffect(() => {
    if (left > 0 || st.state.finished) return;
    const answers = (st.state.answers ||= {});
    st.content.items.forEach((_, k) => { const a = (answers[k] ||= {}); if (a.v === undefined && !a.idk) a.idk = true; });
    st.state.finished = true; touch(p); toTop();
  });
  return <span className={left < 120_000 ? "pill bad tnum" : "pill acc tnum"} role="timer" aria-label="Time left">{left > 0 ? mmss(left) : "Time's up"}</span>;
}

register<C, S>("quiz", {
  norm(c, { p, ids, cat }) {
    let items = arr(c.items).map((x) => normItem(x, ids, p.map.concepts)).filter((x): x is Item => !!x);
    const bank = arr(c.bank).map((id) => p.bank.find((q) => q.id === str(id))).filter((q): q is Item => !!q).map((q) => clone(q));
    if (bank.length) {
      // spread the instructor's questions evenly through the quiz
      const all: Item[] = [], total = items.length + bank.length; let bi = 0, ii = 0;
      for (let k = 0; k < total; k++) {
        const takeBank = bi < bank.length && (ii >= items.length || bi / bank.length <= ii / Math.max(1, items.length));
        all.push(takeBank ? bank[bi++] : items[ii++]);
      }
      items = all;
    }
    items = items.slice(0, 30);
    if (!items.length) return null;
    let mode = str(c.mode).toLowerCase() as Mode;
    if (!["diagnose", "practice", "test"].includes(mode)) mode = "practice";
    // A timed practice exam is a test-mode quiz outside the "test" category: it can't finish the path.
    const timeLimit = c.timeLimit != null ? num(c.timeLimit, 3, 180, 0) : 0;
    const exam = timeLimit > 0 && mode === "test" && cat !== "test";
    if (cat === "test") mode = "test"; else if (cat === "diagnose") mode = "diagnose"; else if (cat === "practice" && !exam) mode = "practice";
    const scope = exam ? "exam" : mode === "test" ? (str(c.scope).toLowerCase() === "checkpoint" ? "checkpoint" : "final") : undefined;
    return { mode, items, scope, section: str(c.section) || undefined, ...(exam ? { timeLimit } : {}), _c: items.flatMap((i) => i.concepts) };
  },
  narrate(st) {
    const c = st.content, s = st.state;
    if (s.finished) {
      if (!s.applied) return { key: st.id + ":wait", lines: [] };
      const n = c.items.length, right = c.items.filter((it, i) => ok(it, (s.answers || {})[i])).length;
      return { key: st.id + ":res", lines: [{ text: `You got ${right} out of ${n}. ${right === n ? "Perfect." : right >= n * 0.7 ? "Nice work." : "Let's keep working on the ones you missed."}`, say: "score" }] };
    }
    const i = Math.min(s.i || 0, c.items.length - 1), it = c.items[i], a = (s.answers || {})[i] || {};
    if (c.mode === "practice" && a.checked) {
      const fb = feedbackLines(it, a);
      return fb ? { key: `${st.id}:q${i}:fb`, lines: fb } : { key: `${st.id}:q${i}:judging`, lines: [] };
    }
    return { key: `${st.id}:q${i}`, lines: itemLines(it) };
  },
  View({ st, p }) {
    const c = st.content, s = st.state, answers = (s.answers ||= {});
    if (s.finished) return <Results st={st} p={p} />;
    const n = c.items.length, i = Math.min(s.i || 0, n - 1), it = c.items[i], a = (answers[i] ||= {});
    const practice = c.mode === "practice", checked = practice && !!a.checked, last = i === n - 1;
    const next = () => {
      if (!practice) judgeAll(p, st, [[it, a]]);   // a quiz with answers at the end keeps going while Opus reads
      if (i >= n - 1) s.finished = true; else s.i = i + 1;
      touch(p); toTop();
    };
    const deadline = c.timeLimit && st.startedAt ? st.startedAt + c.timeLimit * 60_000 : 0;
    const note = c.scope === "exam" ? `Exam conditions: ${c.timeLimit} minutes, no hints, answers at the end. When time runs out, the exam finishes and unanswered questions count as missed.` : c.mode === "diagnose" ? "Answers come at the end. When you guess, tap I'm guessing so your tutor knows."
      : c.mode === "test" ? (c.scope === "checkpoint" ? "Checkpoint: a short test on what you just learned. Every concept you get fully right turns Solid. No hints; answers come at the end." : "Test mode: no hints. Answers come at the end.") : "";
    let buttons: any;
    if (practice && !checked) buttons = <><button className="btn ghost" onClick={() => idk(p, a, true)}>I don't know</button><button className="btn primary" disabled={!answered(it, a)} onClick={() => checkItem(p, st, it, a)}>Check</button></>;
    else if (practice) buttons = <><span /><Forward st={st} big={false} onClick={next}>{last ? "Finish" : "Next"}</Forward></>;
    else buttons = <><button className="btn ghost" onClick={() => { idk(p, a, false); next(); }}>I don't know</button><button className="btn primary" disabled={!answered(it, a)} onClick={next}>{last ? "Finish" : "Next"}</button></>;
    const enter = () => { if (!answered(it, a)) return; if (practice && !checked) checkItem(p, st, it, a); else if (!practice) next(); };
    return (
      <div className="stack">
        {note && i === 0 ? <p className="m0 meta">{note}</p> : null}
        <div className="row between"><span className="meta tnum">Question {i + 1} of {n}</span>{deadline ? <ExamClock st={st} p={p} deadline={deadline} /> : it.source ? <span className="tag">From your {it.source}</span> : null}</div>
        <Bar value={i / n} />
        <ItemView key={i} p={p} st={st} it={it} a={a} feedback={checked} guess={!practice || !checked} onChange={() => touch(p)} onEnter={enter} />
        <div className="row between">{buttons}</div>
      </div>
    );
  },
});
