/* Checking answers to items (multiple choice, true/false, fill-in).
   Typed answers: an exact or near-exact match counts at once; anything else
   goes to Opus (see ai/judge.ts), which judges meaning, not spelling. */
import type { Answer, FillItem, Item } from "./types";
import { lev, str } from "./util";

export function normFill(t: unknown): string[] {
  return (String(t ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[−‒-―]/g, "-")
    .match(/-?\d+(?:\.\d+)?|[a-z0-9]+/g) || []).filter((w) => !["the", "a", "an"].includes(w));
}

/* `loose` also forgives small spelling slips; only used when Opus can't be asked. */
export function fillMatch(v: unknown, accept: string[], prompt: string, loose = false): boolean {
  const x = normFill(v); if (!x.length) return false;
  const inQ = new Set(normFill(prompt));
  return accept.some((acc) => {
    const y = normFill(acc); if (!y.length) return false;
    const same = (a: string[], b: string[]) => a.join(" ") === b.join(" ");
    if (same(x, y)) return true;
    // "haploid n" for "n" when the question already says "haploid": words that only repeat the question don't count against you
    const yset = new Set(y), xr = x.filter((w) => yset.has(w) || !inQ.has(w));
    if (xr.length && same(xr, y)) return true;
    const strip = (a: string[]) => (a.length > 1 && ["phase", "stage", "checkpoint", "cell", "cells"].includes(a[a.length - 1]) ? a.slice(0, -1) : a);
    const xs = strip(xr.length ? xr : x).join(" "), ys = strip(y).join(" ");
    if (xs === ys) return true;
    if (!loose || /\d/.test(xs) || /\d/.test(ys)) return false; // numbers must match exactly
    const L = Math.max(xs.length, ys.length), tol = L >= 10 ? 2 : L >= 5 ? 1 : 0;
    return tol > 0 && lev(xs, ys) <= tol;
  });
}

/* Opus's verdict counts when it was given for exactly this text. */
export const verdictFor = (a: Answer | undefined) => (a && a.ai && a.ai.for === str(a.v) && !a.ai.failed ? a.ai : null);

export function isCorrect(it: Item, a: Answer | undefined, opusAvailable = true): boolean {
  if (!a || a.idk) return false;
  if (it.type === "fill") {
    const ai = verdictFor(a); if (ai) return ai.ok;
    const failed = !!(a.ai && a.ai.for === str(a.v));
    return fillMatch(a.v, it.accept, it.prompt, !opusAvailable || failed);
  }
  return a.v === it.answer;
}

/* A typed answer that didn't match word for word, and that Opus hasn't judged yet. */
export function needsJudge(it: Item, a: Answer | undefined): it is FillItem {
  if (it.type !== "fill" || !a || a.idk) return false;
  const v = str(a.v); if (!v) return false;
  if (a.ai && a.ai.for === v) return false;
  return !fillMatch(v, it.accept, it.prompt);
}

export const answered = (it: Item, a: Answer | undefined) => !!a && (a.idk || (it.type === "fill" ? !!str(a.v) : a.v !== undefined));
export function correctText(it: Item): string {
  return it.type === "mc" ? it.choices[it.answer] : it.type === "tf" ? (it.answer ? "True" : "False") : it.show || pretty(it.accept[0]);
}
/* Answers saved in lowercase read better with a capital: "m" -> "M", "s phase" -> "S phase".
   Genotypes stay as written: "tt" or "ttrr" means recessive, so capitals would change the answer. */
const genotype = (t: string) => /^(?:([a-z])\1){1,3}$/.test(t);
export const pretty = (t: string) => (genotype(t) ? t : /^[a-z0-9]{1,3}$/.test(t) ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1));
export function yourText(it: Item, a: Answer | undefined): string {
  if (!a || a.idk) return "I don't know";
  if (it.type === "mc") return it.choices[a.v as number] ?? "No answer";
  if (it.type === "tf") return a.v ? "True" : "False";
  return str(a.v) || "No answer";
}
