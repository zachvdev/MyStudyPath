/* Three tap-to-arrange steps: put in order, match pairs, sort into groups. */
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import type { Stage } from "../core/types";
import { arr, obj, plural, shuffle, str } from "../core/util";
import { completeStage } from "../flow";
import { toast, touch } from "../state/store";
import { Verdict } from "../ui/common";
import { cx } from "../ui/dom";
import { listOr, sentence } from "../voice/speech";
import { register, type Script } from "./registry";

const intro = (st: Stage, done: boolean, fallback: string): Script =>
  ({ key: st.id + (done ? ":done" : ""), lines: [done ? { text: "All done. Nice work.", say: "verdict" } : { text: sentence(st.content.prompt || fallback), say: "prompt" }] });

/* ---------------- order ---------------- */
interface OrderC { prompt: string; items: { label: string; detail: string }[] }
interface OrderS { pool?: number[]; placed?: number[]; mistakes?: number; wrong?: number | null }
register<OrderC, OrderS>("order", {
  norm(c) {
    const items = arr(c.items).map((x) => (typeof x === "string" ? { label: str(x), detail: "" } : { label: str(obj(x).label), detail: str(obj(x).detail) })).filter((it) => it.label);
    return items.length >= 3 ? { prompt: str(c.prompt) || "Put these in order.", items: items.slice(0, 12) } : null;
  },
  narrate: (st) => intro(st, !!st.state.placed && st.state.placed.length >= st.content.items.length, "Put these in order"),
  View({ st, p }) {
    const c = st.content, s = st.state;
    if (!s.pool) { s.pool = shuffle(c.items.map((_, k) => k)); s.placed = []; s.mistakes = 0; }
    const placed = s.placed as number[], mistakes = s.mistakes || 0, done = placed.length === c.items.length;
    const tap = (k: number) => {
      // Labels can repeat; any item with the right label counts.
      if (c.items[k].label === c.items[placed.length].label) { placed.push(k); s.wrong = null; } else { s.mistakes = mistakes + 1; s.wrong = k; }
      touch(p);
    };
    const finish = () => { const o = Math.max(0, 1 - mistakes / c.items.length); addEvidence(p, st.concepts, o, WEIGHT.order, "order"); completeStage(p, st, { summary: `ordered ${c.items.length} items with ${mistakes} wrong taps`, score: o }); };
    return (
      <div className="stack">
        <p className="lead m0" data-say="prompt">{c.prompt}</p>
        <div className="row between"><span /><span className="meta tnum">{plural(mistakes, "wrong tap")}</span></div>
        <div className="seqgrid">
          <ol className="placed" aria-label="Your order">
            {c.items.map((_, k) => {
              if (k >= placed.length) return <li key={k} className="slot"><span className="n tnum">{k + 1}</span><span /></li>;
              const it = c.items[placed[k]];
              return <li key={k}><span className="n tnum">{k + 1}</span><span><b>{it.label}</b>{it.detail ? <span className="d">{it.detail}</span> : null}</span></li>;
            })}
          </ol>
          {done ? (
            <div className="stack">
              <Verdict kind={mistakes ? "almost" : "pass"} title={mistakes ? "All in order" : "Perfect order"}><p className="m0">{mistakes ? `${plural(mistakes, "wrong tap")}. Read the order once out loud.` : "No wrong taps."}</p></Verdict>
              <div className="row"><button className="btn primary big" onClick={finish}>Continue</button></div>
            </div>
          ) : (
            <div className="stack-s"><span className="tag">Tap what comes next</span>
              <div className="pool">{(s.pool as number[]).filter((k) => !placed.includes(k)).map((k) => <button key={`${k}-${mistakes}`} className={cx("tok", s.wrong === k && "bad")} onClick={() => tap(k)}>{c.items[k].label}</button>)}</div>
            </div>
          )}
        </div>
      </div>
    );
  },
});

/* ---------------- match ---------------- */
interface MatchC { prompt: string; pairs: { left: string; right: string }[] }
interface MatchS { rorder?: number[]; matched?: Record<number, number>; mistakes?: number; sel?: number | null; wrong?: number | null }
register<MatchC, MatchS>("match", {
  norm(c) {
    const seen = new Set<string>();
    const pairs = arr(c.pairs).map((x) => ({ left: str(obj(x).left), right: str(obj(x).right) }))
      .filter((x) => x.left && x.right && !seen.has(x.right.toLowerCase()) && !!seen.add(x.right.toLowerCase()));
    return pairs.length >= 3 ? { prompt: str(c.prompt) || "Match each item on the left with its partner.", pairs: pairs.slice(0, 8) } : null;
  },
  narrate: (st) => intro(st, !!st.state.matched && Object.keys(st.state.matched).length >= st.content.pairs.length, "Match each item to its partner"),
  View({ st, p }) {
    const c = st.content, s = st.state;
    if (!s.rorder) { s.rorder = shuffle(c.pairs.map((_, k) => k)); s.matched = {}; s.mistakes = 0; s.sel = null; }
    const matched = s.matched as Record<number, number>, mistakes = s.mistakes || 0;
    const order = Object.keys(matched).map(Number), done = order.length === c.pairs.length;
    const right = (r: number) => {
      if (s.sel == null) { toast("Tap an item on the left first."); return; }
      if (r === s.sel) { matched[s.sel] = r; s.sel = null; s.wrong = null; } else { s.mistakes = mistakes + 1; s.wrong = r; }
      touch(p);
    };
    const finish = () => { const o = Math.max(0, 1 - mistakes / c.pairs.length); addEvidence(p, st.concepts, o, WEIGHT.match, "match"); completeStage(p, st, { summary: `matched ${c.pairs.length} pairs with ${mistakes} misses`, score: o }); };
    return (
      <div className="stack">
        <p className="lead m0" data-say="prompt">{c.prompt}</p>
        <div className="row between"><span className="meta">{done ? "All matched." : s.sel == null ? "Tap an item on the left." : "Now tap its partner on the right."}</span><span className="meta tnum">{order.length} of {c.pairs.length} · {plural(mistakes, "miss", "misses")}</span></div>
        <div className="mgrid">
          <div className="mcol">{c.pairs.map((pr, i) => { const m = matched[i] !== undefined; return <button key={i} className={cx("tok", m ? "ok" : s.sel === i && "sel")} disabled={m} aria-pressed={s.sel === i} onClick={() => { s.sel = i; s.wrong = null; touch(p); }}>{m ? <span className="num">{order.indexOf(i) + 1}</span> : null}{pr.left}</button>; })}</div>
          <div className="mcol">{(s.rorder as number[]).map((ri) => { const li = order.find((k) => matched[k] === ri); const m = li !== undefined; return <button key={`${ri}-${mistakes}`} className={cx("tok", m ? "ok" : s.wrong === ri && "bad")} disabled={m} onClick={() => right(ri)}>{m ? <span className="num">{order.indexOf(li as number) + 1}</span> : null}{c.pairs[ri].right}</button>; })}</div>
        </div>
        {done ? <div className="row"><button className="btn primary big" onClick={finish}>Continue</button></div> : null}
      </div>
    );
  },
});

/* ---------------- sort ---------------- */
interface SortC { prompt: string; buckets: string[]; items: { text: string; bucket: number; why: string }[] }
interface SortS { order?: number[]; i?: number; first?: Record<number, boolean>; fb?: { ok: boolean; b?: number } | null }
register<SortC, SortS>("sort", {
  norm(c) {
    const buckets = arr(c.buckets).map(str).filter(Boolean).slice(0, 4);
    const items = arr(c.items).map((x) => { const it = obj(x); return { text: str(it.text), bucket: Number(it.bucket), why: str(it.why) }; })
      .filter((x) => x.text && Number.isInteger(x.bucket) && x.bucket >= 0 && x.bucket < buckets.length);
    return buckets.length >= 2 && items.length >= 3 ? { prompt: str(c.prompt) || "Sort each item into the right group.", buckets, items: items.slice(0, 14) } : null;
  },
  narrate: (st) => intro(st, !!st.state.order && (st.state.i || 0) >= st.state.order.length, `Sort each item into ${listOr(st.content.buckets)}`),
  View({ st, p }) {
    const c = st.content, s = st.state;
    if (!s.order) { s.order = shuffle(c.items.map((_, k) => k)); s.i = 0; s.first = {}; s.fb = null; }
    const order = s.order as number[], i = s.i || 0, first = s.first as Record<number, boolean>, done = i >= order.length;
    const cur = done ? null : c.items[order[i]];
    const shown = order.slice(0, i).concat(!done && s.fb && s.fb.ok ? [order[i]] : []);
    const pickB = (b: number) => {
      const k = order[i];
      if (c.items[k].bucket === b) { if (first[k] === undefined) first[k] = true; s.fb = { ok: true }; }
      else { first[k] = false; s.fb = { ok: false, b }; }
      touch(p);
    };
    const finish = () => {
      let right = 0;
      c.items.forEach((it, k) => { if (first[k]) right++; else addMiss(p, { q: `Which group does "${it.text}" belong to?`, a: c.buckets[it.bucket], why: it.why, concepts: st.concepts }); });
      const o = right / c.items.length;
      addEvidence(p, st.concepts, o, WEIGHT.sort, "sort");
      completeStage(p, st, { summary: `sorted ${c.items.length}; ${right} right first try`, score: o });
    };
    return (
      <div className="stack">
        <p className="lead m0" data-say="prompt">{c.prompt}</p>
        <div className="row between"><span className="meta tnum">{Math.min(i + 1, order.length)} of {order.length}</span></div>
        {done ? <Verdict kind="pass" title="All sorted"><p className="m0">{Object.values(first).filter(Boolean).length} of {c.items.length} right on the first try.</p></Verdict>
          : <div className="sortcard">{cur!.text}</div>}
        {s.fb && cur ? (s.fb.ok ? <div className="fbox ok" role="status"><b>Yes, {c.buckets[cur.bucket]}.</b>{cur.why ? <span>{cur.why}</span> : null}</div>
          : <div className="fbox no" role="status"><b>Not that one. Try another group.</b></div>) : null}
        <div className="buckets">
          {c.buckets.map((b, bi) => (
            <button key={bi} className={cx("bucket", s.fb && !s.fb.ok && s.fb.b === bi && "bad")} disabled={done || !!(s.fb && s.fb.ok)} onClick={() => pickB(bi)}>
              <b>{b}</b>{shown.filter((k) => c.items[k].bucket === bi).map((k) => <span className="in" key={k}>{c.items[k].text}</span>)}
            </button>
          ))}
        </div>
        <div className="row">
          {done ? <button className="btn primary big" onClick={finish}>Continue</button>
            : s.fb && s.fb.ok ? <button className="btn primary big" onClick={() => { s.i = i + 1; s.fb = null; touch(p); }}>Next</button> : null}
        </div>
      </div>
    );
  },
});
