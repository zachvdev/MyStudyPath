/* Flashcards: say it out loud, flip, mark it. Misses come back a few cards later. */
import { useEffect } from "react";
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import { arr, obj, shuffle, str } from "../core/util";
import { completeStage } from "../flow";
import { touch } from "../state/store";
import { Bar, Verdict } from "../ui/common";
import { cx } from "../ui/dom";
import { sentence } from "../voice/speech";
import { register } from "./registry";
import { credit } from "./shared";
import { matchConcepts } from "../ai/normalize";

interface Card { front: string; back: string; why: string; concepts: string[] }
interface C { cards: Card[] }
interface S { queue?: number[]; first?: Record<number, boolean>; flipped?: boolean; told?: boolean }

register<C, S>("flashcards", {
  norm(c, { ids, p }) {
    const cards = arr(c.cards).map((x) => {
      const k = obj(x), front = str(k.front), back = str(k.back);
      let concepts = arr(k.concepts).map(str).filter((id) => ids.has(id));
      if (!concepts.length) concepts = matchConcepts(`${front} ${back}`, p.map.concepts);
      return { front, back, why: str(k.why), concepts };
    }).filter((k) => k.front && k.back);
    return cards.length >= 2 ? { cards: cards.slice(0, 20), _c: cards.flatMap((k) => k.concepts) } : null;
  },
  narrate(st) {
    const s = st.state, c = st.content;
    if (!s.queue) return null;
    if (!s.queue.length) return { key: st.id + ":done", lines: [{ text: "Deck cleared. Nice work.", say: "verdict" }] };
    const k = c.cards[s.queue[0]], key = `${st.id}:c${s.queue.length}:${s.queue[0]}:${s.flipped ? 1 : 0}`;
    if (s.flipped) return { key, lines: [{ text: `${sentence(k.back)} ${k.why ? sentence(k.why) : ""}`.trim(), say: "card-back" }] };
    const first = !s.told; s.told = true;
    return { key, lines: [{ text: `${sentence(k.front)}${first ? " Say the answer out loud, then flip." : ""}`, say: "card-front" }] };
  },
  View({ st, p }) {
    const c = st.content, s = st.state;
    if (!s.queue) { s.queue = shuffle(c.cards.map((_, i) => i)); s.first = {}; }
    const queue = s.queue, first = (s.first ||= {});
    const flip = () => { s.flipped = !s.flipped; touch(p); };
    const answer = (got: boolean) => {
      if (!queue.length) return;
      const i = queue.shift() as number;
      if (first[i] === undefined) first[i] = got;
      if (!got) queue.splice(Math.min(3, queue.length), 0, i);
      s.flipped = false; touch(p);
    };
    useEffect(() => {
      const key = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement;
        if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.closest(".chatwin") || !queue.length || e.metaKey || e.ctrlKey) return;
        if (e.key === " " && !s.flipped) { e.preventDefault(); flip(); }
        else if (s.flipped && (e.key === "1" || e.key === "ArrowLeft")) { e.preventDefault(); answer(false); }
        else if (s.flipped && (e.key === "2" || e.key === "ArrowRight")) { e.preventDefault(); answer(true); }
      };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    });
    if (!queue.length) {
      const right = Object.values(first).filter(Boolean).length;
      const done = () => {
        c.cards.forEach((k, i) => {
          const good = !!first[i];
          addEvidence(p, credit(k.concepts, st), good ? 1 : 0, WEIGHT.flashcards, "flashcards");
          if (!good) addMiss(p, { q: k.front, a: k.back, why: k.why, concepts: k.concepts });
        });
        completeStage(p, st, { summary: `${right}/${c.cards.length} right first try`, score: right / c.cards.length });
      };
      return (
        <div className="stack">
          <Verdict kind="pass" title="Deck cleared"><p className="m0">{right} of {c.cards.length} right on the first try. Every miss came back until you got it.</p></Verdict>
          <div className="row"><button className="btn primary big" onClick={done}>Continue</button></div>
        </div>
      );
    }
    const k = c.cards[queue[0]], flipped = !!s.flipped;
    return (
      <div className="stack">
        <div className="row between"><span className="meta tnum">{queue.length} left</span><span className="meta">Say it out loud, then flip. Misses come back later.</span></div>
        <Bar value={1 - queue.length / Math.max(queue.length, c.cards.length)} />
        <div className={cx("flash", flipped && "is-flipped")} role="button" tabIndex={0} aria-label={flipped ? "Showing the answer. Press to flip back." : "Showing the front. Press to flip."}
          onClick={flip} onKeyDown={(e: any) => { if (e.key === "Enter") { e.preventDefault(); flip(); } }}>
          <div className="inner">
            <div className="face front" aria-hidden={flipped} data-say="card-front"><span className="tag">Say the answer out loud</span><p>{k.front}</p></div>
            <div className="face back" aria-hidden={!flipped} data-say="card-back"><span className="tag">Answer</span><p>{k.back}</p>{k.why ? <div className="whyline"><b>Why:</b> {k.why}</div> : null}</div>
          </div>
        </div>
        <div className="row center">
          {flipped ? <><button className="btn big danger-o" onClick={() => answer(false)}>Missed <kbd>1</kbd></button><button className="btn big good" onClick={() => answer(true)}>Got it <kbd>2</kbd></button></>
            : <button className="btn primary big" onClick={flip}>Flip <kbd>Space</kbd></button>}
        </div>
      </div>
    );
  },
});
