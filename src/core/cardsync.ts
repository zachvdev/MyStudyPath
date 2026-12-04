/* Filling the review deck from what happens on a path (when "auto cards" is on):
   a finished flashcard step adds its cards, a teaching step adds a card per concept it taught,
   and a fixed mistake comes back as a card. */
import { conceptById } from "./path";
import { Cfg } from "./settings";
import { addCards } from "./srs";
import type { Miss, Path, Stage } from "./types";
import { arr, obj, str } from "./util";

export function cardsFromStage(p: Path, st: Stage) {
  if (!Cfg.s.autoCards || st.status !== "done") return 0;
  if (st.type === "flashcards") {
    const cards = arr(obj(st.content).cards).map(obj).map((c) => ({ front: str(c.front), back: str(c.back), why: str(c.why), concepts: arr(c.concepts).map(str) }));
    return addCards(p.id, cards, "steps");
  }
  if (st.category === "teach") {
    const cards = st.concepts.map((id) => conceptById(p, id)).filter(Boolean).map((c) => ({
      front: c!.name, back: c!.explain, why: c!.facts.slice(0, 2).join(" · "), concepts: [c!.id],
    }));
    return addCards(p.id, cards, "concept");
  }
  return 0;
}
export function cardFromMiss(p: Path, m: Miss) {
  if (!Cfg.s.autoCards) return 0;
  return addCards(p.id, [{ front: m.q, back: m.a, why: m.why, concepts: m.concepts }], "mistake");
}
