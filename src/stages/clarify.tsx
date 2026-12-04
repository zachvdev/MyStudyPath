/* Clarifying questions: where the materials disagree, or the goal is unclear.
   The answers become rules that override the materials for everything after. */
import { completeStage } from "../flow";
import type { Conflict } from "../core/types";
import { arr, obj, rid, str } from "../core/util";
import { touch } from "../state/store";
import { cx } from "../ui/dom";
import { listOr, sentence } from "../voice/speech";
import { register } from "./registry";

interface C { questions: Conflict[] }
interface S { ans?: Record<number, number> }

register<C, S>("clarify", {
  noSkip: true,
  norm(c) {
    const questions = arr(c.questions).map((x) => { const q = obj(x); return { id: str(q.id) || rid("k"), question: str(q.question), options: arr(q.options).map(str).filter(Boolean).slice(0, 4), context: str(q.context) }; })
      .filter((q) => q.question && q.options.length >= 2);
    return questions.length ? { questions } : null;
  },
  narrate(st) {
    const qs = st.content.questions;
    return { key: st.id, lines: qs.map((q, k) => ({ text: `${qs.length > 1 ? `Question ${k + 1}. ` : ""}${sentence(q.question)} ${listOr([...q.options, "not sure"])}?`, say: "clarify", i: k })) };
  },
  View({ st, p }) {
    const s = st.state, ans = (s.ans ||= {}), qs = st.content.questions;
    const all = qs.every((_, i) => ans[i] !== undefined);
    const save = () => {
      qs.forEach((q, i) => {
        const k = ans[i], notSure = k === q.options.length;
        p.rules = p.rules.filter((r) => r.question !== q.question);
        p.rules.push({ id: q.id, question: q.question, answer: notSure ? "" : q.options[k], notSure });
        p.pending = p.pending.filter((id) => id !== q.id);
      });
      completeStage(p, st, { summary: `answered ${qs.length} clarifying question${qs.length > 1 ? "s" : ""}` });
    };
    return (
      <div className="stack">
        {qs.map((q, i) => (
          <div className="card stack-s" key={q.id} data-say="clarify">
            <p className="qtext">{q.question}</p>
            {q.context ? <p className="m0 meta">{q.context}</p> : null}
            <div className="row" role="group" aria-label={q.question}>
              {[...q.options, "Not sure"].map((o, k) => (
                <button key={k} className={cx("chip", ans[i] === k && "on")} aria-pressed={ans[i] === k} onClick={() => { ans[i] = k; touch(p); }}>{o}</button>
              ))}
            </div>
          </div>
        ))}
        <p className="meta m0">Not sure? Pick that. You'll be taught the standard version, with the other one mentioned.</p>
        <div className="row"><button className="btn primary big" disabled={!all} onClick={save}>Save my answers</button></div>
      </div>
    );
  },
});
