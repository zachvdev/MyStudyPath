/* Explore: a hands-on interactive model Opus builds, what to notice, then a quick check. */
import { correctText, isCorrect, yourText } from "../core/answers";
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import type { Answer, Item } from "../core/types";
import { arr, str } from "../core/util";
import { normItem } from "../ai/normalize";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { ItemView } from "../ui/common";
import { Visual } from "../ui/Visual";
import { feedbackLines, itemLines, sentence } from "../voice/speech";
import { register, type Line } from "./registry";
import { CheckRow, Forward, checkItem, credit } from "./shared";

interface C { prompt: string; visual: string; notice: string[]; check: Item | null }
interface S { ca?: Answer; vis?: Record<number, unknown> }

register<C, S>("explore", {
  norm(c, { ids, p }) {
    const visual = str(c.visual); if (!visual) return null;
    const check = c.check ? normItem(c.check, ids, p.map.concepts) : null;
    return { prompt: str(c.prompt) || "Play with the model below.", visual, notice: arr(c.notice).map(str).filter(Boolean).slice(0, 5), check, _c: check ? check.concepts : [] };
  },
  narrate(st) {
    const c = st.content, a = st.state.ca || {};
    if (c.check && a.checked) { const fb = feedbackLines(c.check, a); return fb ? { key: st.id + ":fb", lines: fb } : { key: st.id + ":judging", lines: [] }; }
    const lines: Line[] = [{ text: sentence(c.prompt), say: "prompt" }];
    if (c.check) lines.push(...itemLines(c.check, "When you're ready, answer this. "));
    return { key: st.id, lines };
  },
  View({ st, p }) {
    const c = st.content, a = (st.state.ca ||= {});
    const done = () => {
      let score: number | null = null;
      if (c.check && a.checked) {
        const good = isCorrect(c.check, a, runtime.status === "ok"); score = good ? 1 : 0;
        addEvidence(p, credit(c.check.concepts, st), score, WEIGHT.explore, "explore");
        if (!good) addMiss(p, { q: c.check.prompt, a: correctText(c.check), why: c.check.explain, concepts: c.check.concepts, yours: yourText(c.check, a) });
      }
      completeStage(p, st, { summary: c.check ? `explored the model; check ${score ? "right" : "wrong"}` : "explored the model", score });
    };
    return (
      <div className="stack">
        <div className="prompt" data-say="prompt">{c.prompt}</div>
        <Visual p={p} st={st} i={0} request={c.visual} />
        {c.notice.length ? (
          <div className="card stack-s"><div className="tag">What to notice</div>
            <ul className="rubric">{c.notice.map((n, k) => <li key={k}><span className="ic info">•</span><span>{n}</span></li>)}</ul></div>
        ) : null}
        {c.check ? (
          <div className="card stack-s"><span className="tag">Quick check</span>
            <ItemView p={p} st={st} it={c.check} a={a} feedback={!!a.checked} onChange={() => touch(p)} onEnter={() => { if (!a.checked) checkItem(p, st, c.check!, a); }} /></div>
        ) : null}
        {c.check && !a.checked ? <CheckRow p={p} st={st} it={c.check} a={a} /> : <div className="row"><Forward st={st} onClick={done}>Continue</Forward></div>}
      </div>
    );
  },
});
