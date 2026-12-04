/* Reading: short pages, one idea each, with an optional example, visual and quick check.
   "I already know this" lets the student prove it on the checks and skip ahead. */
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import { correctText, isCorrect, yourText } from "../core/answers";
import type { Answer, Item, Path, Stage } from "../core/types";
import { arr, mdLite, obj, str } from "../core/util";
import { normItem } from "../ai/normalize";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { toast, touch } from "../state/store";
import { Bar, ItemView, Verdict } from "../ui/common";
import { toTop } from "../ui/dom";
import { Visual } from "../ui/Visual";
import { feedbackLines, itemLines, sayText, sentence } from "../voice/speech";
import { addNote, Notes } from "../core/notes";
import { register } from "./registry";
import { CheckRow, Forward, checkItem } from "./shared";

export interface Page { heading: string; body: string; example: string; visual: string; check: Item | null }
interface C { pages: Page[] }
interface S { p?: number; checks?: Record<number, Answer>; know?: { i: number; a: Record<number, Answer> } | null; vis?: Record<number, unknown> }

const ok = (it: Item, a: Answer | undefined) => isCorrect(it, a, runtime.status === "ok");
const miss = (p: Path, it: Item, a?: Answer) => addMiss(p, { q: it.prompt, a: correctText(it), why: it.explain, concepts: it.concepts, yours: a ? yourText(it, a) : "" });

function finish(p: Path, st: Stage<C, S>) {
  const checks = st.state.checks || {}; let n = 0, right = 0;
  st.content.pages.forEach((pg, i) => {
    const a = checks[i]; if (!pg.check || !a || !a.checked) return;
    n++; const good = ok(pg.check, a); if (good) right++;
    addEvidence(p, pg.check.concepts, good ? 1 : 0, WEIGHT.reading, "reading");
    if (!good) miss(p, pg.check, a);
  });
  completeStage(p, st, { summary: n ? `read all pages; checks ${right}/${n}` : "read all pages", score: n ? right / n : null });
}

/* Prove it: answer every check; all right skips the reading, a miss jumps to that page. */
function Know({ st, p }: { st: Stage<C, S>; p: Path }) {
  const k = st.state.know!, pages = st.content.pages;
  const checks = pages.map((pg, i) => [pg.check, i] as const).filter((x): x is readonly [Item, number] => !!x[0]);
  if (k.i >= checks.length) {
    const wrong = checks.filter(([it], j) => !ok(it, k.a[j]));
    const done = () => {
      let firstMiss = -1;
      checks.forEach(([it, pi], j) => { const good = ok(it, k.a[j]); addEvidence(p, it.concepts, good ? 1 : 0, WEIGHT.reading, "reading"); if (!good && firstMiss < 0) firstMiss = pi; });
      if (firstMiss < 0) { completeStage(p, st, { summary: "skipped the reading by passing every check", score: 1 }); return; }
      st.state.know = null; st.state.p = firstMiss; touch(p); toTop();
    };
    return (
      <div className="stack">
        {wrong.length ? <Verdict kind="almost" title="Almost"><p className="m0">You missed {wrong.length} of {checks.length}. Let's read the part you missed.</p></Verdict>
          : <Verdict kind="pass" title="You know it"><p className="m0">All {checks.length} checks right. Skipping this reading.</p></Verdict>}
        <div className="row"><Forward st={st} onClick={done}>{wrong.length ? "Read it" : "Continue"}</Forward></div>
      </div>
    );
  }
  const [it] = checks[k.i], a = (k.a[k.i] ||= {});
  return (
    <div className="stack">
      <div className="row between"><span className="meta tnum">Prove it: {k.i + 1} of {checks.length}</span><button className="linkbtn" onClick={() => { st.state.know = null; touch(p); }}>Read it instead</button></div>
      <ItemView key={k.i} p={p} st={st} it={it} a={a} feedback={!!a.checked} onChange={() => touch(p)} onEnter={() => { if (!a.checked) checkItem(p, st, it, a); }} />
      {a.checked ? <div className="row"><Forward st={st} big={false} onClick={() => { k.i++; touch(p); }}>Next</Forward></div> : <CheckRow p={p} st={st} it={it} a={a} />}
    </div>
  );
}

/* Keeps a copy of a reading page in the notebook, linked to its path and concepts. */
function savePage(p: Path, st: Stage<any, any>, pg: { heading?: string; body: string; example?: string }) {
  const body = `${pg.body}${pg.example ? `\n\n**Example:** ${pg.example}` : ""}`;
  if (Notes.list.some((n) => n.path === p.id && n.body === body)) { toast("Already in your notes"); return; }
  addNote({ title: pg.heading || st.title, body, kind: "saved", path: p.id, concepts: st.concepts });
  toast("Saved to your notes for this path");
}

register<C, S>("reading", {
  norm(c, { ids, p }) {
    const pages: Page[] = arr(c.pages).map((x) => { const pg = obj(x); return { heading: str(pg.heading), body: str(pg.body), example: str(pg.example), visual: str(pg.visual), check: pg.check ? normItem(pg.check, ids, p.map.concepts) : null }; }).filter((pg) => pg.body);
    return pages.length ? { pages: pages.slice(0, 8), _c: pages.flatMap((pg) => (pg.check ? pg.check.concepts : [])) } : null;
  },
  narrate(st) {
    const c = st.content, s = st.state;
    if (s.know) return { key: st.id + ":know", lines: [{ text: "Prove it. Answer the quick checks, and if you get them, we'll skip ahead." }] };
    const i = Math.min(s.p || 0, c.pages.length - 1), pg = c.pages[i], a = (s.checks || {})[i] || {};
    if (pg.check && a.checked) { const fb = feedbackLines(pg.check, a); return fb ? { key: `${st.id}:p${i}:fb`, lines: fb } : { key: `${st.id}:p${i}:judging`, lines: [] }; }
    const lines = [];
    if (pg.heading) lines.push({ text: sentence(pg.heading), say: "page-h" });
    lines.push({ text: sayText(pg.body), say: "page-body" });
    if (pg.example) lines.push({ text: `For example: ${sentence(pg.example)}`, say: "example" });
    if (pg.check) lines.push(...itemLines(pg.check, "Quick check. "));
    return { key: `${st.id}:p${i}`, lines };
  },
  View({ st, p }) {
    const s = st.state, pages = st.content.pages, checks = (s.checks ||= {});
    if (s.know) return <Know st={st} p={p} />;
    const i = Math.min(s.p || 0, pages.length - 1), pg = pages[i], a = (checks[i] ||= {}), last = i === pages.length - 1;
    const go = (to: number) => { s.p = to; touch(p); toTop(); };
    return (
      <div className="stack">
        <div className="row between">
          <span className="meta tnum">Page {i + 1} of {pages.length}</span>
          <span className="row gap-s">
            <button className="linkbtn" onClick={() => savePage(p, st, pg)}>Save page to notes</button>
            {i === 0 && pages.some((x) => x.check) ? <button className="linkbtn" onClick={() => { s.know = { i: 0, a: {} }; touch(p); }}>I already know this</button> : null}
          </span>
        </div>
        <Bar value={i / pages.length} />
        <article className="page">
          {pg.heading ? <h2 data-say="page-h">{pg.heading}</h2> : null}
          <div className="rbody" data-say="page-body" dangerouslySetInnerHTML={{ __html: mdLite(pg.body) }} />
          {pg.example ? <div className="example" data-say="example"><span className="tag">Example</span><div>{pg.example}</div></div> : null}
          {pg.visual ? <Visual key={i} p={p} st={st} i={i} request={pg.visual} /> : null}
        </article>
        {pg.check ? (
          <div className="card stack-s"><span className="tag">Quick check</span>
            <ItemView key={i} p={p} st={st} it={pg.check} a={a} feedback={!!a.checked} onChange={() => touch(p)} onEnter={() => { if (!a.checked) checkItem(p, st, pg.check!, a); }} />
          </div>
        ) : null}
        <div className="row between">
          {i > 0 ? <button className="linkbtn" onClick={() => go(i - 1)}>Previous page</button> : <span />}
          {pg.check && !a.checked ? <CheckRow p={p} st={st} it={pg.check} a={a} />
            : <Forward st={st} onClick={() => (last ? finish(p, st) : go(i + 1))}>{last ? "Done reading" : "Next page"}</Forward>}
        </div>
      </div>
    );
  },
});
