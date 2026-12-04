/* The review deck: spaced-repetition flashcards across every path.
   Cards come from finished flashcard steps, concepts once they're taught, mistakes once
   they're fixed, the AI (from notes) and the student's own. Each path's cards are one
   document ("deck-<pathId>"). Scheduling is SM-2 style: Again, Hard, Good, Easy. Reviewing a
   card is light evidence for its concepts, so the student model hears about it too. */
import { DAY, MIN, arr, num, obj, rid, str } from "./util";
import { normFill } from "./answers";

export type CardSrc = "steps" | "concept" | "mistake" | "ai" | "manual";
export interface Card {
  id: string; path: string; front: string; back: string; why: string; concepts: string[]; src: CardSrc;
  created: number; due: number; ivl: number; ease: number; reps: number; lapses: number; last?: number;
  fresh?: boolean;     // never reviewed
  suspended?: boolean;
}
export type Rating = 1 | 2 | 3 | 4;   // Again, Hard, Good, Easy
export const RATING_NAME: Record<Rating, string> = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };

export const Deck = { byPath: {} as Record<string, Card[]>, onChange: (_pathId: string) => {} };
const MAX_CARDS = 700;

export const cardsOf = (pathId: string) => (Deck.byPath[pathId] ||= []);
export const allCards = () => Object.values(Deck.byPath).flat();
const keyOf = (front: string) => normFill(front).join(" ");

export function addCards(pathId: string, raw: { front: string; back: string; why?: string; concepts?: string[] }[], src: CardSrc, dueNow = false): number {
  const list = cardsOf(pathId), have = new Set(list.map((c) => keyOf(c.front)));
  let n = 0;
  const now = Date.now();
  for (const r of raw) {
    const front = str(r.front).slice(0, 400), back = str(r.back).slice(0, 600);
    if (!front || !back || have.has(keyOf(front)) || list.length >= MAX_CARDS) continue;
    have.add(keyOf(front));
    // Cards from a step they just did wait a day: that gap is what makes the first review count.
    list.push({ id: rid("k"), path: pathId, front, back, why: str(r.why).slice(0, 400), concepts: arr(r.concepts).map(str).filter(Boolean), src, created: now,
      due: dueNow ? now : startTomorrow(now), ivl: 0, ease: 2.5, reps: 0, lapses: 0, fresh: true });
    n++;
  }
  if (n) Deck.onChange(pathId);
  return n;
}
const startTomorrow = (t: number) => { const d = new Date(t); d.setHours(4, 0, 0, 0); return d.getTime() + DAY; };
export function updateCard(c: Card, patch: Partial<Pick<Card, "front" | "back" | "why" | "suspended">>) { Object.assign(c, patch); Deck.onChange(c.path); }
export function deleteCard(c: Card) { Deck.byPath[c.path] = cardsOf(c.path).filter((x) => x !== c); Deck.onChange(c.path); }
export function dropDeck(pathId: string) { delete Deck.byPath[pathId]; }

/* ---- scheduling ---- */
/* What each rating would do to a card: the new interval in days (0 = again in a few minutes). */
export function preview(c: Card, r: Rating): { ivl: number; ease: number; dueIn: number } {
  let ease = c.ease, ivl: number;
  const young = c.reps === 0 || c.ivl < 1;
  if (r === 1) { ease = Math.max(1.3, ease - 0.2); ivl = 0; }
  else if (r === 2) { ease = Math.max(1.3, ease - 0.15); ivl = young ? 0.5 : Math.max(1, c.ivl * 1.2); }
  else if (r === 3) { ivl = young ? (c.reps === 0 ? 1 : 3) : Math.max(c.ivl + 1, c.ivl * ease); }
  else { ease = ease + 0.15; ivl = young ? 4 : Math.max(c.ivl + 2, c.ivl * ease * 1.3); }
  ivl = Math.min(365, ivl);
  const dueIn = ivl === 0 ? (r === 1 ? 1 : 10) * MIN : ivl < 1 ? 10 * MIN : Math.round(ivl) * DAY;
  return { ivl, ease, dueIn };
}
export function rate(c: Card, r: Rating, now = Date.now()) {
  const x = preview(c, r);
  if (r === 1 && c.reps > 0 && c.ivl >= 1) c.lapses++;
  c.ease = x.ease; c.ivl = x.ivl; c.due = x.dueIn >= DAY ? startOfDayPlus(now, Math.round(x.ivl)) : now + x.dueIn;
  c.reps = r === 1 ? 0 : c.reps + 1; c.last = now; c.fresh = false;
  Deck.onChange(c.path);
}
const startOfDayPlus = (t: number, days: number) => { const d = new Date(t); d.setHours(4, 0, 0, 0); return d.getTime() + days * DAY; };
export const fmtIvl = (ms: number) => ms < 60 * MIN ? `${Math.max(1, Math.round(ms / MIN))}m` : ms < DAY ? `${Math.round(ms / (60 * MIN))}h` : ms < 30 * DAY ? `${Math.round(ms / DAY)}d` : ms < 365 * DAY ? `${Math.round(ms / (30 * DAY))}mo` : `${(ms / (365 * DAY)).toFixed(1)}y`;

/* ---- what's due ---- */
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
export function dueCards(pathId?: string, now = Date.now(), newLimit = Infinity): Card[] {
  const pool = (pathId ? cardsOf(pathId) : allCards()).filter((c) => !c.suspended && c.due <= Math.max(now, endOfToday()));
  const seen = pool.filter((c) => !c.fresh).sort((a, b) => a.due - b.due);
  const fresh = pool.filter((c) => c.fresh).sort((a, b) => a.created - b.created).slice(0, newLimit === Infinity ? undefined : Math.max(0, newLimit));
  return [...seen, ...fresh];
}
export const dueCount = (pathId?: string, newLimit = Infinity) => dueCards(pathId, Date.now(), newLimit).length;
/* How many cards fall due on each of the next n days (today first; overdue counts as today). */
export function forecast(n = 14): number[] {
  const out = new Array(n).fill(0), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  for (const c of allCards()) {
    if (c.suspended) continue;
    const i = Math.max(0, Math.floor((c.due - t0.getTime()) / DAY));
    if (i < n) out[i]++;
  }
  return out;
}
export function deckStats(cards: Card[]) {
  const live = cards.filter((c) => !c.suspended);
  return {
    total: cards.length, fresh: live.filter((c) => c.fresh).length, young: live.filter((c) => !c.fresh && c.ivl < 21).length,
    mature: live.filter((c) => c.ivl >= 21).length, suspended: cards.length - live.length,
  };
}

/* ---- saving ---- */
export function loadDeck(pathId: string, raw: unknown) {
  Deck.byPath[pathId] = arr(obj(raw).cards).map(obj).filter((c) => str(c.front) && str(c.back)).map((c) => ({
    id: str(c.id) || rid("k"), path: pathId, front: str(c.front), back: str(c.back), why: str(c.why), concepts: arr(c.concepts).map(str).filter(Boolean),
    src: (["steps", "concept", "mistake", "ai", "manual"].includes(str(c.src)) ? str(c.src) : "manual") as CardSrc,
    created: num(c.created, 0, 1e15, Date.now()), due: num(c.due, 0, 1e15, Date.now()), ivl: num(c.ivl, 0, 365, 0), ease: num(c.ease, 1.3, 4, 2.5),
    reps: num(c.reps, 0, 1e4, 0), lapses: num(c.lapses, 0, 1e4, 0), ...(c.last ? { last: num(c.last, 0, 1e15, 0) } : {}),
    ...(c.fresh ? { fresh: true } : {}), ...(c.suspended ? { suspended: true } : {}),
  }));
}
export const deckBody = (pathId: string) => ({ cards: cardsOf(pathId).map(({ path: _p, ...c }) => c), updatedAt: Date.now() });
