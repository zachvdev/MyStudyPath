/* Which of the instructor's vocabulary questions has the student actually been shown the answer to?
   A checkpoint asking "the F in F1 stands for ____" when no step ever said "filial" tests a word
   they were never taught. After each finished step the app looks for each answer word in what that
   step showed (its text and its diagrams' words), and the planner keeps the rest off tests until
   a step has taught them. */
import type { Item, Path, Stage } from "./types";

const norm = (t: string) => " " + String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* A fill-in question that asks for a word: its main answer has no numbers and is a real word (not a
   genotype like "tt"), and no accepted answer is already written in the question. Returns the
   accepted words to look for; [] for anything else. */
export function vocabWords(it: Item): string[] {
  if (it.type !== "fill") return [];
  const main = norm(it.accept[0] || "").trim();
  if (main.length < 4 || /\d/.test(main)) return [];
  const q = norm(it.prompt);
  if (it.accept.some((a) => { const n = norm(a); return n.trim().length >= 3 && q.includes(n); })) return [];
  return it.accept.map((a) => norm(a).trim()).filter((a) => a.length >= 4 && !/\d/.test(a));
}

/* Parts of a step the student never sees (grading rubrics, the description a diagram was built
   from, ids). Hints only show if asked for. */
const HIDDEN = new Set(["points", "mustInclude", "niceToHave", "reference", "visual", "concepts", "bank", "hint", "flag", "source", "id"]);
function collect(x: unknown, out: string[]) {
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) for (const v of x) collect(v, out);
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (!HIDDEN.has(k)) collect(v, out);
}

/* Pre-quizzes and tests show answers but don't teach them, so only other steps count. */
export function teaches(st: Stage): boolean {
  if (st.category === "diagnose" || st.category === "test") return false;
  if (st.type === "quiz") return !!st.content && st.content.mode === "practice";
  return true;
}

export function markShown(p: Path, st: Stage, extra: string[] = []) {
  if (!teaches(st) || !p.bank.length) return;
  const out: string[] = []; collect(st.content, out); out.push(...extra);
  const text = norm(out.join(" "));
  const have = new Set(p.bankShown || []);
  for (const it of p.bank) {
    if (!it.id || have.has(it.id)) continue;
    const w = vocabWords(it);
    if (w.some((a) => new RegExp(` ${esc(a)}(s|es)? `).test(text))) have.add(it.id);
  }
  p.bankShown = [...have];
}

/* True when the question asks for a word no finished step has shown yet. */
export const notShown = (p: Path, it: Item) => !!it.id && vocabWords(it).length > 0 && !(p.bankShown || []).includes(it.id);

/* Paths from before this existed: assume anything on a concept already taught was shown, as before. */
export const legacyShown = (p: Path) => p.bank.filter((it) => it.id && vocabWords(it).length && it.concepts.some((id) => p.meta[id] && p.meta[id].taught)).map((it) => it.id as string);
