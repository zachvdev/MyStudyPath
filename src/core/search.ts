/* Search for the command palette: pages, actions, paths, courses, concepts and notes.
   A result scores higher when the query starts a word in it, and higher still at the start. */
import { Courses, courseLabel } from "./courses";
import { Notes, noteSnippet } from "./notes";
import type { Path } from "./types";

export type HitKind = "page" | "action" | "path" | "course" | "concept" | "note";
export interface Hit { kind: HitKind; id: string; title: string; sub?: string; score: number; data?: any }
export interface Searchable { kind: HitKind; id: string; title: string; sub?: string; keys?: string; data?: any }

export function scoreText(q: string, text: string): number {
  const t = text.toLowerCase();
  if (!q) return 1;
  const i = t.indexOf(q);
  if (i < 0) {
    // every word of the query somewhere in the text
    const ws = q.split(/\s+/).filter(Boolean);
    return ws.length > 1 && ws.every((w) => t.includes(w)) ? 2 : 0;
  }
  return i === 0 ? 10 : /[\s\-(/:]/.test(t[i - 1]) ? 6 : 3;
}
export function search(query: string, fixed: Searchable[], paths: Path[], limit = 30): Hit[] {
  const q = query.trim().toLowerCase();
  const pool: Searchable[] = [...fixed];
  for (const p of paths) {
    pool.push({ kind: "path", id: p.id, title: p.title, sub: p.archived ? "Archived path" : "Study path" });
    if (q.length >= 2) for (const c of p.map.concepts) pool.push({ kind: "concept", id: c.id, title: c.name, sub: p.title, keys: c.explain, data: { pathId: p.id } });
  }
  for (const c of Courses.list) pool.push({ kind: "course", id: c.id, title: courseLabel(c), sub: c.instructor || "Course" });
  for (const n of Notes.list) pool.push({ kind: "note", id: n.id, title: n.title || "Untitled note", sub: noteSnippet(n, 60), keys: n.body.slice(0, 2000) });
  const hits: Hit[] = [];
  for (const it of pool) {
    let sc = scoreText(q, it.title) * 2;
    if (!sc && it.keys) sc = scoreText(q, it.keys) * 0.5;
    if (!sc && it.sub) sc = scoreText(q, it.sub) * 0.4;
    if (sc > 0) hits.push({ kind: it.kind, id: it.id, title: it.title, sub: it.sub, score: sc + (it.kind === "page" || it.kind === "action" ? 0.5 : 0), data: it.data });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
