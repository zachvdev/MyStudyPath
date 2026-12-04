/* Small, dependency-free helpers used everywhere. */

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const rid = (prefix = "x") => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* Coercion for anything Opus (or old saved data) hands us. */
export const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
export const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
export const num = (v: unknown, lo: number, hi: number, dflt: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : dflt;
};
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const plural = (n: number, word: string, many = word + "s") => `${n} ${n === 1 ? word : many}`;
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function fmtMin(ms: number): string {
  const m = Math.round(ms / MIN);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
export function mmss(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function fmtGap(ms: number): string {
  const h = ms / HOUR;
  if (h < 23.5) return plural(Math.max(1, Math.round(h)), "hour");
  const d = Math.floor(h / 24 + 0.02);
  return d >= 14 ? plural(Math.round(d / 7), "week") : plural(Math.max(1, d), "day");
}
export function fmtDay(t: number): string {
  return new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function shuffle<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
export const uniq = <T,>(a: T[]) => [...new Set(a)];

/* Word-overlap similarity, used to avoid repeating a note the student already saw. */
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));
export function similar(a: string, b: string): boolean {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both) >= 0.5;
}

export function lev(a: string, b: string): number {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/* Tolerant JSON: the whole text, else a fenced block, else first { to last }. */
export function parseLooseJSON(t: string): unknown {
  t = String(t || "").trim();
  try { return JSON.parse(t); } catch { /* next */ }
  const f = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (f) { try { return JSON.parse(f[1]); } catch { /* next */ } }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* next */ } }
  return undefined;
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej({ code: "timeout" }), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* Minimal markdown for Opus-written text: **bold**, "- " bullets, paragraphs, and ``` blocks kept exactly
   as written (text diagrams). With breaks, a single line break stays a line break (chat). Returns HTML (escaped). */
export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
export function mdLite(t: string, opt: { breaks?: boolean } = {}): string {
  const lines = String(t || "").split(/\n/);
  let html = "", list: string[] = [], para: string[] = [], pre: string[] | null = null;
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  const flushP = () => { if (para.length) { html += `<p>${para.map(inline).join(opt.breaks ? "<br>" : " ")}</p>`; para = []; } };
  const flushL = () => { if (list.length) { html += `<ul>${list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`; list = []; } };
  for (const raw of lines) {
    if (/^\s*```/.test(raw)) {
      if (pre) { html += `<pre>${esc(pre.join("\n"))}</pre>`; pre = null; } else { flushP(); flushL(); pre = []; }
      continue;
    }
    if (pre) { pre.push(raw.replace(/\s+$/, "")); continue; }
    const l = raw.trim();
    if (!l) { flushP(); flushL(); continue; }
    const b = l.match(/^[-•*]\s+(.*)$/);
    if (b) { flushP(); list.push(b[1]); } else { flushL(); para.push(l); }
  }
  if (pre) html += `<pre>${esc(pre.join("\n"))}</pre>`;   // still streaming, or never closed
  flushP(); flushL();
  return html;
}
