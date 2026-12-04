/* The study guide: everything a path knows, compiled into one document the student can
   read, print or take with them. Built from the knowledge map, the instructor's questions,
   the student's own mistakes, answers and notes, so it needs no AI call and is instant. */
import { correctText } from "./answers";
import { courseById, courseLabel, courseOf } from "./courses";
import { LEVEL_NAME } from "./types";
import { level } from "./model";
import { notesFor } from "./notes";
import type { Path } from "./types";
import { examFor } from "./planner";
import { esc, fmtDay } from "./util";
import { keyTime } from "./activity";

export interface GuideOpts { facts: boolean; links: boolean; confusions: boolean; questions: boolean; mistakes: boolean; notes: boolean; levels: boolean; onlyWeak: boolean }
export const GUIDE_DEFAULTS: GuideOpts = { facts: true, links: true, confusions: true, questions: true, mistakes: true, notes: true, levels: true, onlyWeak: false };

/* The guide as Markdown (for copying and the .md download). */
export function guideMarkdown(p: Path, o: GuideOpts = GUIDE_DEFAULTS): string {
  const m = p.map, L: string[] = [];
  const course = courseById(courseOf(p)), exam = examFor(p);
  L.push(`# ${p.title}`, "");
  const sub = [course ? courseLabel(course) : "", m.learner, exam ? `Exam: ${exam.title}, ${fmtDay(keyTime(exam.date))}` : ""].filter(Boolean);
  if (sub.length) L.push(`*${sub.join(" · ")}*`, "");
  if (m.summary) L.push(m.summary, "");
  if (m.teacherFocus.length) { L.push("## What matters most", ...m.teacherFocus.map((t) => `- ${t}`), ""); }
  const keep = (cid: string) => !o.onlyWeak || level(p, cid) !== "solid";
  for (const sec of m.sections) {
    const cs = m.concepts.filter((c) => c.section === sec.id && keep(c.id));
    if (!cs.length) continue;
    L.push(`## ${sec.name}`);
    if (sec.goal) L.push(`*Goal: ${sec.goal}*`);
    L.push("");
    for (const c of cs) {
      L.push(`### ${c.name}${o.levels ? ` (${LEVEL_NAME[level(p, c.id)]})` : ""}${c.importance === 3 ? " ★" : ""}`, c.explain, "");
      if (o.facts && c.facts.length) L.push(...c.facts.map((f) => `- ${f}`), "");
    }
  }
  const ids = new Set(m.concepts.filter((c) => keep(c.id)).map((c) => c.id)), name = (id: string) => m.concepts.find((c) => c.id === id)?.name || id;
  if (o.links) {
    const links = m.links.filter((l) => ids.has(l.from) || ids.has(l.to));
    if (links.length) L.push("## How it connects", ...links.map((l) => `- **${name(l.from)} → ${name(l.to)}**: ${l.text}`), "");
  }
  if (o.confusions && m.confusions.length) L.push("## Don't mix these up", ...m.confusions.map((c) => `- **${c.concepts.map(name).join(" vs ")}**: ${c.trap}`), "");
  if (p.rules.length) L.push("## Your answers to the setup questions", ...p.rules.map((r) => `- ${r.question} **${r.notSure ? "Not sure (taught the standard version: check with your instructor)" : r.answer}**`), "");
  if (o.questions && p.bank.length) {
    L.push("## Practice questions from your materials");
    p.bank.forEach((q, i) => {
      L.push(`${i + 1}. ${q.prompt}`);
      if (q.type === "mc") q.choices.forEach((ch, j) => L.push(`   ${String.fromCharCode(65 + j)}. ${ch}`));
      L.push(`   *Answer: ${correctText(q)}.* ${q.explain}`);
    });
    L.push("");
  }
  if (o.mistakes) {
    const ms = p.misses.slice(-40);
    if (ms.length) L.push("## Your mistakes to review", ...ms.map((x) => `- ${x.q} **${x.a}**${x.why ? `. ${x.why}` : ""}${x.fixed ? " (fixed)" : ""}`), "");
  }
  if (o.notes) {
    const ns = notesFor(p.id);
    if (ns.length) { L.push("## Your notes"); for (const n of ns) L.push(`### ${n.title || "Note"}`, n.body, ""); }
  }
  L.push("## Glossary", ...[...m.concepts].sort((a, b) => a.name.localeCompare(b.name)).map((c) => `- **${c.name}**: ${c.explain.split(/(?<=\.)\s/)[0]}`), "");
  L.push(`*Made with MyStudyPath from ${p.sources.map((s) => s.name).join(", ") || "what you described"}.*`);
  return L.join("\n");
}

/* Markdown (the subset guideMarkdown writes) to HTML. Everything is escaped first. */
export function mdToHtml(md: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null, li = false;
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>");
  const endLi = () => { if (li) { out.push("</li>"); li = false; } };
  const close = () => { endLi(); if (list) { out.push(`</${list}>`); list = null; } };
  const open = (k: "ul" | "ol") => { if (list !== k) { close(); out.push(`<${k}>`); list = k; } else endLi(); };
  for (const raw of md.split("\n")) {
    const l = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!l.trim()) { close(); continue; }
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { close(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = l.match(/^\s*-\s+(.*)$/))) { open("ul"); out.push(`<li>${inline(m[1])}`); li = true; continue; }
    if ((m = l.match(/^(\d+)\.\s+(.*)$/))) { open("ol"); out.push(`<li>${inline(m[2])}`); li = true; continue; }
    if (li && /^\s{2,}/.test(l)) { out.push(`<div class="sub">${inline(l.trim())}</div>`); continue; }
    close(); out.push(`<p>${inline(l)}</p>`);
  }
  close();
  return out.join("\n");
}
/* A standalone, printable page of the guide. */
export function guideHtmlPage(title: string, md: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px/1.6 Georgia,"Times New Roman",serif;color:#16181d;max-width:760px;margin:40px auto;padding:0 20px}h1{font:700 32px/1.15 system-ui,sans-serif;margin:0 0 8px}h2{font:700 21px/1.3 system-ui,sans-serif;margin:32px 0 8px;padding-top:12px;border-top:1px solid #ddd}h3{font:600 17px/1.35 system-ui,sans-serif;margin:18px 0 4px}li{margin:3px 0}.sub{margin-left:8px;color:#444}em{color:#555}@media print{body{margin:0}h2{break-after:avoid}}</style></head><body>${mdToHtml(md)}</body></html>`;
}
