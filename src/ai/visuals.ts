/* Visuals: Opus writes a small HTML/SVG/JS model for a reading page or an explore step.
   They're drawn one at a time, ahead of time where possible (the current step and the
   next one), and kept on the step until it's done. The platform caches the same request
   for a day, so a reload doesn't pay twice. */
import type { Path, Stage } from "../core/types";
import { clamp } from "../core/util";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { askHTML } from "./opus";
import { visualPrompt } from "./prompts";

export interface Vis { html?: string; height?: number; err?: boolean }
type Job = { p: Path; st: Stage; i: number; request: string; key: string };
const pending = new Set<string>(), queue: Job[] = [];
let busy = false;
const key = (st: Stage, i: number) => `${st.id}:${i}`;

/* The visuals a step asks for, as [slot, description]. */
export function visualRequests(st: Stage | null | undefined): [number, string][] {
  if (!st || !st.content) return [];
  if (st.type === "reading") return (st.content.pages as { visual: string }[]).map((pg, i) => [i, pg.visual] as [number, string]).filter(([, v]) => !!v);
  if (st.type === "explore") return [[0, st.content.visual as string]];
  return [];
}
export const visOf = (st: Stage, i: number): Vis | undefined => (st.state && st.state.vis ? st.state.vis[i] : undefined);

export function queueVisual(p: Path, st: Stage, i: number, request: string) {
  if (runtime.status !== "ok" || !request) return;
  const k = key(st, i);
  if (pending.has(k) || visOf(st, i)) return;
  pending.add(k); queue.push({ p, st, i, request, key: k }); pump();
}
export function prefetchVisuals(p: Path, st: Stage | null | undefined) {
  if (!st) return;
  for (const [i, r] of visualRequests(st)) queueVisual(p, st, i, r);
}
export function retryVisual(p: Path, st: Stage, i: number) {
  if (st.state && st.state.vis) delete st.state.vis[i];
  pending.delete(key(st, i));
  const r = visualRequests(st).find(([k]) => k === i);
  if (r) queueVisual(p, st, i, r[1]);
  touch(p);
}

async function pump() {
  if (busy) return;
  const job = queue.shift(); if (!job) return;
  busy = true;
  const { p, st, i, request } = job;
  const page = st.type === "reading" ? st.content.pages[i] : null;
  let v: Vis;
  try {
    let t = await askHTML(visualPrompt(p, st, page, request), { path: p });
    const f = t.match(/```(?:html)?\s*([\s\S]*?)```/i); if (f) t = f[1];
    const hm = t.match(/<!--\s*height\s*:\s*(\d+)\s*-->/i);
    const a = t.indexOf("<"), b = t.lastIndexOf(">");
    if (a < 0 || b < a || t.length > 60_000) throw new Error("not html");
    v = { html: t.slice(a, b + 1), height: clamp(hm ? Number(hm[1]) : 440, 220, 680) };
  } catch { v = { err: true }; }
  st.state ||= {}; st.state.vis ||= {}; st.state.vis[i] = v;
  pending.delete(job.key);
  busy = false;
  touch(p);
  pump();
}
