/* Cleaning what Opus returns. Anything malformed is dropped or repaired here,
   so the rest of the app can trust the shapes in core/types.ts. */
import { correctText } from "../core/answers";
import type { Concept, Item, KnowledgeMap, MindData, Path } from "../core/types";
import { arr, num, obj, str, uniq } from "../core/util";

/* `infer`: when Opus didn't say which concepts an item tests, work it out from the words,
   so an answer only ever counts toward what it actually tests. */
export function normItem(raw: unknown, ids: Set<string> | null, infer?: Concept[]): Item | null {
  const it = obj(raw);
  const type = str(it.type).toLowerCase(), prompt = str(it.prompt);
  if (!prompt) return null;
  const base = { prompt, explain: str(it.explain || it.explanation), concepts: arr(it.concepts).map(str).filter((id) => !ids || ids.has(id)), flag: str(it.flag) };
  if (!base.concepts.length && infer) base.concepts = matchConcepts(`${prompt} ${arr(it.choices).map(str).join(" ")} ${arr(it.accept).map(str).join(" ")} ${str(it.answer)} ${base.explain}`, infer);
  if (type === "mc") {
    const choices = arr(it.choices).map(str).filter(Boolean);
    let a = -1;
    if (typeof it.answer === "number") a = it.answer;
    else if (/^\d+$/.test(str(it.answer))) a = Number(str(it.answer));
    else a = choices.findIndex((c) => c.toLowerCase() === str(it.answer).toLowerCase());
    if (choices.length < 2 || !Number.isInteger(a) || a < 0 || a >= choices.length) return null;
    const wrong = arr(it.wrong).map(str);
    return { type: "mc", choices, answer: a, wrong: choices.map((_, k) => (k === a ? "" : wrong[k] || "")), ...base };
  }
  if (type === "tf") {
    let a: unknown = it.answer; if (typeof a === "string") a = /^t/i.test(a.trim());
    if (typeof a !== "boolean") return null;
    return { type: "tf", answer: a, ...base };
  }
  if (type === "fill") {
    const raw = [...arr(it.accept), it.answer].map((x) => str(x)).filter(Boolean);
    const acc = uniq(raw.map((x) => x.toLowerCase()));
    if (!acc.length) return null;
    return { type: "fill", accept: acc, show: raw[0], ...base };
  }
  return null;
}

export function normMap(raw: unknown): KnowledgeMap {
  const v = obj(raw);
  const sections = arr(v.sections).map((x, i) => { const s = obj(x); return { id: str(s.id) || "s" + (i + 1), name: str(s.name) || `Part ${i + 1}`, goal: str(s.goal) }; });
  if (!sections.length) sections.push({ id: "s1", name: "This topic", goal: "" });
  const sids = new Set(sections.map((s) => s.id)), seen = new Set<string>();
  const concepts: Concept[] = arr(v.concepts).map((x, i) => {
    const c = obj(x);
    let id = str(c.id) || "c" + (i + 1); if (seen.has(id)) id = `${id}_${i}`; seen.add(id);
    return {
      id, name: str(c.name), section: sids.has(str(c.section)) ? str(c.section) : sections[0].id,
      explain: str(c.explain), facts: arr(c.facts).map(str).filter(Boolean).slice(0, 12),
      importance: num(c.importance, 1, 3, 2), tested: !!c.tested, prereqs: arr(c.prereqs).map(str),
    };
  }).filter((c) => c.name).slice(0, 70);
  const ids = new Set(concepts.map((c) => c.id));
  for (const c of concepts) c.prereqs = c.prereqs.filter((x) => ids.has(x) && x !== c.id);
  const links = arr(v.links).map((x) => { const l = obj(x); return { from: str(l.from), to: str(l.to), type: str(l.type) || "relates", text: str(l.text) }; })
    .filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to && l.text).slice(0, 160);
  const confusions = arr(v.confusions).map((x) => { const c = obj(x); return { concepts: arr(c.concepts).map(str).filter((id) => ids.has(id)), trap: str(c.trap) }; })
    .filter((c) => c.concepts.length >= 2 && c.trap);
  const conflicts = arr(v.conflicts).map((x, i) => { const k = obj(x); return { id: str(k.id) || "k" + (i + 1), question: str(k.question), options: arr(k.options).map(str).filter(Boolean).slice(0, 4), context: str(k.context) }; })
    .filter((k) => k.question && k.options.length >= 2).slice(0, 6);
  const basis = str(v.basis);
  return {
    title: str(v.title), summary: str(v.summary), learner: str(v.learner),
    basis: basis === "knowledge" || basis === "both" ? basis : "materials",
    sections: sections.filter((s) => concepts.some((c) => c.section === s.id)), concepts, links, confusions, conflicts,
    teacherFocus: arr(v.teacherFocus).map(str).filter(Boolean).slice(0, 6),
  };
}

/* Which concepts a piece of text is about: the 1 or 2 whose names (and facts) share the most words with it. */
const STOP = new Set("the and for are was were with that this from into what which when where how why does did its their your you has have had not but can will each than then them they there these those also only about after before during between through such other more most some any all one two three four five six cell cells phase stage true false".split(" "));
const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => (w.length > 2 || /\d/.test(w)) && !STOP.has(w)));
const TOK = new WeakMap<Concept, { name: Set<string>; all: Set<string> }>();
export function matchConcepts(text: string, concepts: Concept[], max = 2): string[] {
  const qt = tokens(text);
  return concepts.map((c) => {
    let t = TOK.get(c); if (!t) { t = { name: tokens(c.name), all: tokens(c.name + " " + c.facts.join(" ")) }; TOK.set(c, t); }
    let sc = 0; for (const w of qt) { if (t.name.has(w)) sc += 3; else if (t.all.has(w)) sc += 0.5; }
    return [c.id, sc] as const;
  }).sort((a, b) => b[1] - a[1]).filter(([, sc]) => sc >= 2).slice(0, max).map(([id]) => id);
}

/* The instructor's own questions, each tied to the concepts it tests. */
export function normBank(raw: unknown, concepts: Concept[]): Item[] {
  const v = obj(raw);
  const out: Item[] = [];
  for (const q of arr(v.questions ?? raw)) {
    const it = normItem(q, null); if (!it) continue;
    it.concepts = matchConcepts(`${it.prompt} ${arr(obj(q).topics).map(str).join(" ")} ${correctText(it)}`, concepts);
    it.id = "b" + (out.length + 1); it.source = str(obj(q).source) || "Your materials";
    out.push(it);
    if (out.length >= 60) break;
  }
  return out;
}

export function normMind(raw: unknown, p: Path): MindData {
  const v = obj(raw), ids = p.map.concepts.map((c) => c.id), idset = new Set(ids), used = new Set<string>();
  let maps = arr(v.maps).map((x) => { const m = obj(x); return { title: str(m.title).slice(0, 40) || p.title, concepts: arr(m.concepts).map(str).filter((id) => idset.has(id) && !used.has(id) && !!used.add(id)) }; })
    .filter((m) => m.concepts.length).slice(0, 4);
  if (!maps.length) maps = [{ title: p.title, concepts: [] }];
  for (const id of ids) if (!used.has(id)) maps[0].concepts.push(id);
  const kv = obj(v.keywords), keywords: Record<string, string[]> = {};
  for (const id of ids) keywords[id] = arr(kv[id]).map(str).filter(Boolean).map((k) => k.slice(0, 34)).slice(0, 4);
  const labels = arr(v.linkLabels);
  return { maps, keywords, linkLabels: p.map.links.map((_, i) => str(labels[i]).slice(0, 28)), icons: normIcons(v.icons, p, maps.length), parents: normParents(v.parents, p, maps), v: 3, at: Date.now() };
}

/* parents: {"c6":"c5"}. Kept only within one section and one map, without loops, and at most two
   levels of concepts under a section (deeper ones re-hang from their grandparent). */
export function normParents(raw: unknown, p: Path, maps: { concepts: string[] }[]): Record<string, string> {
  const v = obj(raw), out: Record<string, string> = {}, byId = new Map(p.map.concepts.map((c) => [c.id, c])), mapOf = new Map<string, number>();
  maps.forEach((m, i) => m.concepts.forEach((id) => mapOf.set(id, i)));
  for (const c of p.map.concepts) {
    const par = byId.get(str(v[c.id]));
    if (par && par.id !== c.id && par.section === c.section && mapOf.get(par.id) === mapOf.get(c.id)) out[c.id] = par.id;
  }
  const depth = (id: string) => { const seen = new Set<string>(); let d = 0, cur = id; while (out[cur]) { if (seen.has(cur)) return Infinity; seen.add(cur); cur = out[cur]; d++; } return d; };
  for (const id of Object.keys(out)) if (depth(id) === Infinity) delete out[id];
  for (const id of Object.keys(out)) while (out[id] && depth(id) > 2) { const g = out[out[id]]; if (g) out[id] = g; else break; }
  return out;
}

/* Extra links the mind map asked for: valid ids, not a repeat of a link (either direction) or of
   a parent relation, a known type. At most three per concept. */
const LINK_TYPES = ["causes", "leads-to", "part-of", "contrasts", "requires", "regulates", "example-of", "same-as", "sequence"];
export function normMoreLinks(raw: unknown, p: Path, parents: Record<string, string>): { links: KnowledgeMap["links"]; labels: string[] } {
  const ids = new Set(p.map.concepts.map((c) => c.id)), key = (a: string, b: string) => (a < b ? a + "|" + b : b + "|" + a);
  const have = new Set(p.map.links.map((l) => key(l.from, l.to)));
  for (const [c, par] of Object.entries(parents)) have.add(key(c, par));
  const links: KnowledgeMap["links"] = [], labels: string[] = [];
  for (const x of arr(raw)) {
    const l = obj(x), from = str(l.from), to = str(l.to), k = key(from, to);
    if (!ids.has(from) || !ids.has(to) || from === to || have.has(k)) continue;
    const label = str(l.label).slice(0, 28), text = str(l.text) || label;
    if (!text) continue;
    have.add(k); links.push({ from, to, type: LINK_TYPES.includes(str(l.type)) ? str(l.type) : "leads-to", text }); labels.push(label);
    if (links.length >= ids.size * 3) break;
  }
  return { links, labels };
}

/* One emoji, or "" if the value isn't one (a word, a sentence, several emoji). */
export function oneEmoji(v: unknown): string {
  const t = str(v).trim(); if (!t || t.length > 16) return "";
  let first = t;
  try { const seg = new (Intl as any).Segmenter(undefined, { granularity: "grapheme" }); first = [...seg.segment(t)][0]?.segment || ""; } catch { first = [...t].slice(0, 2).join(""); }
  return /\p{Extended_Pictographic}/u.test(first) ? first : "";
}
/* {"maps":["🌍"],"sections":{"s1":"🔬"},"concepts":{"c1":"🧬"}} -> { "m:0": "🌍", "s:s1": "🔬", "c:c1": "🧬" } */
export function normIcons(raw: unknown, p: Path, nMaps: number): Record<string, string> {
  const v = obj(raw), out: Record<string, string> = {};
  arr(v.maps).slice(0, nMaps).forEach((x, i) => { const e = oneEmoji(x); if (e) out["m:" + i] = e; });
  const sv = obj(v.sections), cv = obj(v.concepts);
  for (const s of p.map.sections) { const e = oneEmoji(sv[s.id]); if (e) out["s:" + s.id] = e; }
  for (const c of p.map.concepts) { const e = oneEmoji(cv[c.id]); if (e) out["c:" + c.id] = e; }
  return out;
}

/* Graded answers (explain, connect synthesis). */
export interface Grade { score: number; got: number[]; errors: { said: string; correct: string }[]; feedback: string; at: number; self?: boolean }
const ints = (a: unknown, n: number) => uniq(arr(a).map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= n));
const errs = (a: unknown) => arr(a).map((x) => { const e = obj(x); return { said: str(e.said), correct: str(e.correct) }; }).filter((e) => e.said && e.correct);
export function normGrade(raw: unknown, n: number): Grade {
  const v = obj(raw), got = ints(v.got, n);
  return { score: num(v.score, 0, 1, n ? got.length / n : 0), got, errors: errs(v.errors), feedback: str(v.feedback), at: Date.now() };
}

export type DrawVerdict = "pass" | "almost" | "retry" | "unreadable";
export interface DrawResult { verdict: DrawVerdict; got: number[]; wrong: { item: number; what: string; fix: string }[]; feedback: string; nextStep: string; at: number; self?: boolean }
export function normDraw(raw: unknown, n: number): DrawResult {
  const v = obj(raw);
  let verdict = str(v.verdict).toLowerCase() as DrawVerdict;
  if (!["pass", "almost", "retry", "unreadable"].includes(verdict)) verdict = "retry";
  const wrong = arr(v.wrong).map((x) => { const w = obj(x), item = Number(w.item); return { item: Number.isInteger(item) ? item : 0, what: str(w.what), fix: str(w.fix) }; }).filter((w) => w.what || w.fix);
  const wi = new Set(wrong.map((w) => w.item));
  return { verdict, got: ints(v.got, n).filter((x) => !wi.has(x)), wrong, feedback: str(v.feedback), nextStep: str(v.nextStep), at: Date.now() };
}

export interface BlankResult { headings: Record<number, { got: number[] }>; errors: { said: string; correct: string }[]; feedback: string; self?: boolean; at: number }
export function normBlank(raw: unknown, headings: { points: string[] }[]): BlankResult {
  const v = obj(raw), hs: Record<number, { got: number[] }> = {};
  for (const x of arr(v.headings)) { const h = obj(x), n = Number(h.n) - 1; if (headings[n]) hs[n] = { got: ints(h.got, headings[n].points.length) }; }
  return { headings: hs, errors: errs(v.errors), feedback: str(v.feedback), at: Date.now() };
}
