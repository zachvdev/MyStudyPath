/* Turning what's on screen into something nice to hear. Used by each step's narrate(). */
import { correctText, isCorrect } from "../core/answers";
import type { Answer, Item } from "../core/types";
import { str } from "../core/util";
import { judgeable } from "../ai/judge";
import { runtime } from "../runtime/claude";
import type { Line } from "../stages/registry";

export function sayText(t: unknown): string {
  return String(t ?? "").normalize("NFKC").replace(/_{3,}/g, " blank ").replace(/\.{3,}|…/g, "…").replace(/\*\*|__|`/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\n+/g, ". ")
    .replace(/→|->/g, " to ").replace(/&/g, " and ").replace(/\be\.g\./gi, "for example").replace(/\bi\.e\./gi, "that is").replace(/\bvs\.?\s/gi, "versus ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\.\s*\./g, ".").replace(/\s+/g, " ").replace(/\s+([.,?!])/g, "$1").trim();
}
export const sentence = (t: unknown) => { const s = sayText(t); return s && !/[.?!:…]$/.test(s) ? s + "." : s; };
/* Mid-sentence options read better without a capital ("Is it one gene, or a protein?"), but keep "DNA", "S phase", "G0". */
const softCap = (t: string) => (/^([A-Z][a-z]|A )/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
export function listOr(xs: string[]): string {
  const ys = xs.map((x) => softCap(sayText(x)));
  return ys.length <= 1 ? ys.join("") : `${ys.slice(0, -1).join(", ")}, or ${ys[ys.length - 1]}`;
}

/* A little variety, never the same opener twice in a row. */
const YES = ["Awesome.", "Yes!", "Correct.", "Good job.", "Nice.", "You've got it.", "Excellent.", "Perfect."];
const NO = ["Not quite.", "Not this time.", "That's not it."];
const picked: Record<string, string> = {};
function pick(list: string[], k: string) { const opts = list.filter((x) => x !== picked[k]); const w = opts[Math.floor(Math.random() * opts.length)]; picked[k] = w; return w; }

/* A question and its options. Short options are read as one "A, B, or C?" line; long ones one by one. */
export function itemLines(it: Item, lead = ""): Line[] {
  const asks = /\?\s*$/.test(it.prompt);
  let q = asks || /[:…]\s*$|_{3,}\s*\.?$/.test(it.prompt) ? sayText(it.prompt) : sentence(it.prompt);
  if (it.type === "tf") q += " True or false?";
  if (it.type === "fill" && /_{3,}/.test(it.prompt)) q += " Fill in the blank.";
  const lines: Line[] = [{ text: lead + q, say: "q" }];
  if (it.type === "mc") {
    if (it.choices.every((c) => c.length <= 60)) lines.push({ text: `${asks ? "Is it " : ""}${listOr(it.choices)}?`, say: "choice" });
    else it.choices.forEach((c, k) => lines.push({ text: `${"ABCDEFGH"[k]}. ${sentence(c)}`, say: "choice", i: k }));
  }
  return lines;
}
/* Right or wrong, and why. Null while Opus is still checking a typed answer. */
export function feedbackLines(it: Item, a: Answer): Line[] | null {
  if (judgeable(it, a)) return null;
  const ok = isCorrect(it, a, runtime.status === "ok");
  const ai = it.type === "fill" && a.ai && a.ai.for === str(a.v) ? a.ai : null;
  const why = ai && ai.why ? ai.why : it.explain;
  const whyNot = !ok && it.type === "mc" && typeof a.v === "number" && it.wrong[a.v] ? it.wrong[a.v] : "";
  const head = ok ? `${pick(YES, "yes")}${a.guessed ? " Good guess, and now you know why." : ""}`
    : a.idk ? `No problem. The answer is ${sayText(correctText(it))}.` : `${pick(NO, "no")} The answer is ${sayText(correctText(it))}.`;
  return [{ text: `${head} ${why ? sentence(why) : ""} ${whyNot ? sentence(whyNot) : ""}`.trim(), say: "fb" }];
}
