/* The mind map grows as the student learns: a concept appears once they've met it,
   its keywords once it's "Getting there", and its mastery dot turns green when Solid.
   Layout (below): an organic, hand-drawn style map. The topic sits in the middle; each
   section is a coloured main branch leaving it in its own direction, all the way round;
   every word sits on its branch, with its picture at the tip; keywords are twigs. */
import { mindIcon } from "./mindicons";
import { Cfg, type MindShow } from "./settings";
import { level, meta, score } from "./model";
import type { Level, Path } from "./types";

export const mindMaps = (p: Path) => (p.mind ? p.mind.maps : [{ title: p.title, concepts: p.map.concepts.map((c) => c.id) }]);
export function mindKw(p: Path, cid: string): string[] {
  const l = level(p, cid);
  return p.mind && (l === "learning" || l === "solid") ? p.mind.keywords[cid] || [] : [];
}
/* Met: on the map at all (taught or practised). Growth badges and "new since you last looked"
   count every met concept; the Show filter only changes what's drawn. */
export const mindMet = (p: Path, cid: string) => score(p, cid).n > 0 || !!meta(p, cid).taught;
export function mindVisible(p: Path) {
  const concepts = p.map.concepts.filter((c) => mindMet(p, c.id)).map((c) => c.id);
  return { concepts, kw: concepts.filter((id) => mindKw(p, id).length) };
}
const RANK: Record<Level, number> = { new: 0, shaky: 1, learning: 2, solid: 3 };
const NEEDS: Record<MindShow, number> = { all: 0, shaky: 1, learning: 2, solid: 3 };
/* Drawn under the current Show filter. */
export function mindShows(p: Path, cid: string): boolean {
  const need = NEEDS[Cfg.s.mindShow];
  return mindMet(p, cid) && (need === 0 || RANK[level(p, cid)] >= need);
}
export function mindNew(p: Path): number {
  const v = mindVisible(p), seen = p.mindSeen;
  return v.concepts.filter((x) => !seen.c.includes(x)).length + v.kw.filter((x) => !seen.k.includes(x)).reduce((n, id) => n + mindKw(p, id).length, 0);
}
export function mindTotal(p: Path): number {
  const v = mindVisible(p);
  return v.concepts.length + v.kw.reduce((n, id) => n + mindKw(p, id).length, 0);
}
export function markMindSeen(p: Path) {
  const v = mindVisible(p);
  p.mindSeen = { c: v.concepts, k: v.kw }; p.mindLast = mindTotal(p);
}

/* ---- layout ----
   Pieces:
   - the hub: a circle with the map's picture and title;
   - sections: bubbles (picture + name) at the end of thick main branches, which arrive from
     whatever angle suits them;
   - concepts: words written on their branch (an underline from where the branch arrives), the
     picture at the tip. A concept carries its keyword twigs and sub-concepts (Prophase under
     Mitosis) in a bowed column beyond its tip: a "unit" that moves as one.
   Steps:
   1. Lay each unit out once, facing right; mirror it when it faces left.
   2. Round each section bubble, spread its units in every direction except back toward the hub,
      each getting the angle its size needs there, on a small ellipse that grows until they fit.
   3. Spread the sections round the hub the same way (wide ellipse on desktop, tall on phones).
   4. Push whole sections apart, then pull each in toward the middle until it nearly touches a
      neighbour, so the main branches stay short.
   5. Settle: anything sitting on someone else's branch is moved off it; overlaps pushed apart.
   6. Branches are tapered ribbons. Crossings and label-on-branch hits are counted (for tests). */
export type Measure = (text: string, fs: number, wt: number) => number;
const estimate: Measure = (t, fs, wt) => t.length * fs * (wt >= 600 ? 0.6 : wt >= 500 ? 0.57 : 0.54);

type Kind = "hub" | "sec" | "con" | "kw";
export type StyleKey = "hub" | "sec" | "con" | "sub" | "kw";
const ST: Record<StyleKey, { fs: number; wt: number; maxW: number; maxLines: number; ico: number; padA: number; ul: number }> = {
  hub: { fs: 21, wt: 600, maxW: 150, maxLines: 3, ico: 46, padA: 0, ul: 0 },
  sec: { fs: 17.5, wt: 600, maxW: 190, maxLines: 2, ico: 28, padA: 14, ul: 0 },
  con: { fs: 15.5, wt: 500, maxW: 175, maxLines: 2, ico: 25, padA: 14, ul: 3 },
  sub: { fs: 14, wt: 500, maxW: 160, maxLines: 2, ico: 21, padA: 13, ul: 2.4 },
  kw: { fs: 12.5, wt: 400, maxW: 130, maxLines: 2, ico: 0, padA: 6, ul: 1.4 },
};

export interface MLabel { lines: string[]; fs: number; lh: number; wt: number; tw: number; ico: number; w: number; th: number }
export interface MNode {
  key: string; kind: Kind; st: StyleKey; text: string; icon: string; lab: MLabel; ul: number;
  x: number; y: number; side: 1 | -1; hue: number; parent: MNode | null; kids: MNode[];
  cid?: string; sid?: string; level?: Level; fresh?: boolean;
}
export interface MEdge { lvl: 1 | 2 | 3; hue: number; a: MNode; b: MNode; d: string }
export interface MLink { i: number; a: MNode; b: MNode; label: string; text: string; d: string; lx: number; ly: number }
export interface MindLayout {
  title: string; icon: string; concepts: string[]; nodes: MNode[]; edges: MEdge[]; links: MLink[];
  bounds: { minx: number; maxx: number; miny: number; maxy: number }; hubR: number; count: number; total: number;
  stats: { crossings: number; hits: number };
}

function wrapPx(text: string, maxW: number, fs: number, wt: number, m: Measure, maxLines: number): string[] {
  const lines: string[] = []; let cur = "";
  for (const w of String(text).trim().split(/\s+/)) {
    if (!cur) cur = w;
    else if (m(cur + " " + w, fs, wt) <= maxW) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const keep = lines.slice(0, maxLines); keep[maxLines - 1] = keep[maxLines - 1].replace(/[\s,;:.]*$/, "") + "…"; return keep; }
  return lines;
}
function label(text: string, sk: StyleKey, icon: string, m: Measure): MLabel {
  const st = ST[sk], lines = wrapPx(text, st.maxW, st.fs, st.wt, m, st.maxLines), lh = st.fs * 1.2;
  const tw = Math.max(...lines.map((l) => m(l, st.fs, st.wt))), ico = icon ? st.ico : 0;
  if (sk === "sec") return { lines, fs: st.fs, lh, wt: st.wt, tw, ico, w: st.padA * 2 + tw + (ico ? ico + 8 : 0), th: Math.max(lines.length * lh, ico) + 18 };
  return { lines, fs: st.fs, lh, wt: st.wt, tw, ico, w: st.padA + tw + (ico ? ico + 10 : 0) + 6, th: Math.max(lines.length * lh, ico * 1.05) + 5 };
}
/* Where a word's text starts and its picture's centre sit, relative to the anchor. The picture is
   always at the tip (outer end), so on the left side it comes first. */
export function labelOffsets(n: MNode): { tx: number; ix: number } {
  const L = n.lab, st = ST[n.st];
  if (n.side > 0) return { tx: st.padA, ix: st.padA + L.tw + 8 + L.ico / 2 };
  return { tx: -L.w + 6 + (L.ico ? L.ico + 8 : 0), ix: -L.w + 4 + L.ico / 2 };
}
/* A bubble's picture and text, relative to its centre. */
export function bubbleOffsets(n: MNode): { tx: number; ix: number } {
  const L = n.lab, cw = (L.ico ? L.ico + 8 : 0) + L.tw;
  return { ix: -cw / 2 + L.ico / 2, tx: -cw / 2 + (L.ico ? L.ico + 8 : 0) };
}
export const outer = (n: MNode) => (n.kind === "hub" || n.kind === "sec" ? { x: n.x, y: n.y } : { x: n.x + n.side * n.lab.w, y: n.y });
type Box = { x0: number; y0: number; x1: number; y1: number };
type Pt = { x: number; y: number };
let HUB_R = 80;
function nodeBox(n: MNode): Box {
  if (n.kind === "hub") return { x0: -HUB_R, y0: -HUB_R, x1: HUB_R, y1: HUB_R };
  if (n.kind === "sec") return { x0: n.x - n.lab.w / 2, x1: n.x + n.lab.w / 2, y0: n.y - n.lab.th / 2, y1: n.y + n.lab.th / 2 };
  const xa = n.x, xb = n.x + n.side * n.lab.w;
  return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: n.y - n.lab.th - 2, y1: n.y + 5 };
}
const union = (bs: Box[]): Box => ({ x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) });
const flat = (n: MNode): MNode[] => [n, ...n.kids.flatMap(flat)];
const treeBox = (n: MNode): Box => union(flat(n).map(nodeBox));
function moveTree(n: MNode, dx: number, dy: number) { n.x += dx; n.y += dy; for (const k of n.kids) moveTree(k, dx, dy); }
const hit = (a: Box, b: Box, pad: number) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + pad > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + pad > 0;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
const unit = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

/* ---- units: a concept with its keyword twigs and sub-concepts, laid out facing right ---- */
const REL = new Map<MNode, { n: MNode; dx: number; dy: number }[]>();
const UB = new Map<MNode, Box>();
function layUnit(u: MNode) {
  const subs = u.kids.filter((k) => k.kind === "con"), kws = u.kids.filter((k) => k.kind === "kw");
  subs.forEach(layUnit);
  u.x = 0; u.y = 0; u.side = 1;
  const o = outer(u);
  const items = [
    ...kws.map((k) => ({ n: k, up: k.lab.th + 2, dn: 5, gap: 22, bow: 10, after: 6 })),
    ...subs.map((sn) => { const b = UB.get(sn)!; return { n: sn, up: -b.y0, dn: b.y1, gap: 30, bow: 16, after: 12 }; }),
  ];
  const H = items.reduce((n, it) => n + it.up + it.dn + it.after, 0) - (items.length ? items[items.length - 1].after : 0);
  let y = -H / 2 + (items.length === 1 && kws.length === 1 ? 6 : 0);
  for (const it of items) {
    const line = y + it.up, rel = H > 1 ? line / (H / 2) : 0, x = o.x + it.gap + it.bow * (1 - Math.min(1, rel * rel));
    if (it.n.kind === "kw") { it.n.x = x; it.n.y = line; it.n.side = 1; } else placeUnit(it.n, x, line, 1);
    y += it.up + it.dn + it.after;
  }
  const all = flat(u);
  REL.set(u, all.map((n) => ({ n, dx: n.x, dy: n.y })));
  UB.set(u, union(all.map(nodeBox)));
}
function placeUnit(u: MNode, X: number, Y: number, side: 1 | -1) {
  for (const r of REL.get(u)!) { r.n.x = X + side * r.dx; r.n.y = Y + r.dy; r.n.side = side; }
}
const unitBox = (u: MNode, side: number): Box => { const b = UB.get(u)!; return side > 0 ? b : { x0: -b.x1, x1: -b.x0, y0: b.y0, y1: b.y1 }; };

/* ---- spreading units round a centre (a section bubble, or the hub) ----
   Units take angles from `outward - span/2` to `outward + span/2` (span < 2π leaves a gap facing
   the hub, where the main branch comes in). Each needs, at its angle, its size across the
   direction of travel; the ellipse grows until they all fit. Units left of the centre face left. */
function arrange(c: MNode, units: MNode[], outward: number, span: number, ratio: number) {
  if (!units.length) return;
  const hw = c.kind === "hub" ? HUB_R : c.lab.w / 2, hh = c.kind === "hub" ? HUB_R : c.lab.th / 2;
  let rx = hw + (c.kind === "hub" ? 80 : 46), ry = hh + (c.kind === "hub" ? 60 : 32) * ratio;
  const pref = Math.cos(outward) >= 0 ? 1 : -1;
  const sideAt = (t: number): 1 | -1 => { const co = Math.cos(t); return co > 0.22 ? 1 : co < -0.22 ? -1 : (pref as 1 | -1); };
  const needAt = (u: MNode, t: number) => {
    const b = unitBox(u, sideAt(t)), a = Math.hypot(rx * Math.sin(t), ry * Math.cos(t)) || 1;
    return ((Math.abs(rx * Math.sin(t)) / a) * (b.x1 - b.x0) + (Math.abs(ry * Math.cos(t)) / a) * (b.y1 - b.y0) + 12) / a;
  };
  const ang = units.map((_, i) => outward - span / 2 + (span * (i + 0.5)) / units.length);
  for (let pass = 0; pass < 6; pass++) {
    let needs = units.map((u, i) => needAt(u, ang[i]));
    const sum = needs.reduce((a, b) => a + b, 0), cap = span * 0.96;
    if (sum > cap) { const f = sum / cap; rx = hw + (rx - hw) * f; ry = hh + (ry - hh) * f; needs = needs.map((n) => n / f); }
    const tot = needs.reduce((a, b) => a + b, 0), spread = Math.min(span, tot * 1.3);
    let a0 = outward - spread / 2;
    units.forEach((_, i) => { const w = (needs[i] / tot) * spread; ang[i] = a0 + w / 2; a0 += w; });
  }
  units.forEach((u, i) => {
    const t = ang[i], side = sideAt(t), b = unitBox(u, side), sn = Math.sin(t);
    const px = c.x + rx * Math.cos(t), py = c.y + ry * sn;
    // above the centre the unit hangs up from the point, below it down, so it clears the centre
    const y = sn < 0 ? py - Math.max(0, b.y1) * -sn : py - Math.min(0, b.y0) * sn;
    placeUnit(u, px, y, side);
  });
  // Pull each unit in toward the centre until it nearly touches it or a sibling, so a cluster is
  // a dense knot rather than a ring with a hollow middle.
  const cb0 = nodeBox(c), order = [...units].sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
  for (const u of order) {
    const ax = u.x - c.x, ay = u.y - c.y;
    const others = units.filter((o) => o !== u).map(treeBox);
    const fits = () => { const b = treeBox(u); return !hit(b, cb0, 24) && others.every((o) => !hit(b, o, 10)); };
    let lo = 0.25, hi = 1, best = 1;
    for (let k = 0; k < 10; k++) { const mid = (lo + hi) / 2; moveTree(u, c.x + ax * mid - u.x, c.y + ay * mid - u.y); if (fits()) { best = mid; hi = mid; } else lo = mid; }
    moveTree(u, c.x + ax * best - u.x, c.y + ay * best - u.y);
  }
  // local tidy-up: units off each other and off the centre
  for (let it = 0; it < 120; it++) {
    let moved = false;
    const cb = nodeBox(c);
    for (let i = 0; i < units.length; i++) {
      const A = treeBox(units[i]);
      const push = (B: Box, share: number, other?: MNode) => {
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 8, oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) + 8;
        if (ox <= 0 || oy <= 0) return;
        moved = true;
        const ax = (A.x0 + A.x1) / 2, ay = (A.y0 + A.y1) / 2, bx = (B.x0 + B.x1) / 2, by = (B.y0 + B.y1) / 2;
        const dx = ox < oy ? (ax >= bx ? 1 : -1) * ox : 0, dy = ox < oy ? 0 : (ay >= by ? 1 : -1) * oy;
        moveTree(units[i], dx * share, dy * share); if (other) moveTree(other, -dx * (1 - share), -dy * (1 - share));
      };
      push(cb, 1);
      for (let j = i + 1; j < units.length; j++) push(treeBox(units[j]), 0.5, units[j]);
    }
    if (!moved) break;
  }
}

/* ---- branch geometry ---- */
type Curve = { p0: Pt; c1: Pt; c2: Pt; p3: Pt; w0: number; w1: number };
function bubbleEdge(n: MNode, d: Pt): Pt {
  const hw = n.kind === "hub" ? HUB_R : n.lab.w / 2, hh = n.kind === "hub" ? HUB_R : n.lab.th / 2;
  if (n.kind === "hub") return { x: n.x + d.x * hw * 0.86, y: n.y + d.y * hh * 0.86 };
  const t = Math.min(hw / (Math.abs(d.x) || 1e-6), hh / (Math.abs(d.y) || 1e-6));
  return { x: n.x + d.x * t * 0.97, y: n.y + d.y * t * 0.97 };
}
function curve(a: MNode, b: MNode, useSec: boolean): Curve {
  if (b.kind === "sec") {            // hub to section bubble: free angle, a gentle bend
    const u = unit(b.x, b.y), p0 = bubbleEdge(a, u), p3 = bubbleEdge(b, { x: -u.x, y: -u.y });
    const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y), k = dist * 0.36, bend = (hash(b.key) - 0.5) * 0.36 * dist, nx = -u.y, ny = u.x;
    return { p0, c1: { x: p0.x + u.x * k + nx * bend, y: p0.y + u.y * k + ny * bend }, c2: { x: p3.x - u.x * k + nx * bend * 0.6, y: p3.y - u.y * k + ny * bend * 0.6 }, p3, w0: 18, w1: 7 };
  }
  const p3 = { x: b.x, y: b.y };
  let p0: Pt, d0: Pt;
  if (a.kind === "hub" || a.kind === "sec") { d0 = unit(b.x - a.x, b.y - a.y); p0 = bubbleEdge(a, d0); }
  else {
    const o = outer(a);
    if (a.side * (b.x - o.x) >= -6) { p0 = o; d0 = { x: a.side, y: 0 }; }
    else { const lo = Math.min(a.x, o.x), hi = Math.max(a.x, o.x); p0 = { x: Math.max(lo + 8, Math.min(hi - 8, b.x - a.side * 24)), y: a.y }; d0 = { x: 0, y: b.y >= a.y ? 1 : -1 }; }
  }
  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const k0 = a.kind === "hub" || a.kind === "sec" ? Math.max(14, Math.min(110, dist * 0.35)) : Math.max(10, Math.min(70, dist * 0.26)), k1 = Math.max(16, Math.min(150, dist * 0.5));
  const w0 = a.kind === "hub" ? (useSec ? 14 : 12) : a.kind === "sec" ? 5.5 : b.kind === "kw" ? 2.2 : 3.2;
  return { p0, c1: { x: p0.x + d0.x * k0, y: p0.y + d0.y * k0 }, c2: { x: p3.x - b.side * k1, y: p3.y }, p3, w0, w1: b.ul };
}
const bez = (c: Curve, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * u * c.p0.x + 3 * u * u * t * c.c1.x + 3 * u * t * t * c.c2.x + t * t * t * c.p3.x, y: u * u * u * c.p0.y + 3 * u * u * t * c.c1.y + 3 * u * t * t * c.c2.y + t * t * t * c.p3.y };
};
const samples = (c: Curve, n: number, lo = 0, hi = 1) => Array.from({ length: n + 1 }, (_, i) => bez(c, lo + ((hi - lo) * i) / n));

export function mindLayout(p: Path, mi: number, measure: Measure = estimate, tall = false): MindLayout {
  const m = measure, maps = mindMaps(p), mm = maps[mi] || maps[0];
  const seen = p.mindSeen;
  const cs = p.map.concepts.filter((c) => mm.concepts.includes(c.id) && mindShows(p, c.id));
  const shownIds = new Set(cs.map((c) => c.id));
  const secIdx = (sid: string) => Math.max(0, p.map.sections.findIndex((s) => s.id === sid));
  const sids = [...new Set(cs.map((c) => c.section))].sort((a, b) => secIdx(a) - secIdx(b));
  const useSec = sids.length > 1;
  REL.clear(); UB.clear();

  // ---- the tree ----
  const mk = (key: string, kind: Kind, st: StyleKey, text: string, icon: string, hue: number, parent: MNode | null, extra: Partial<MNode> = {}): MNode => {
    const n: MNode = { key, kind, st, text, icon, lab: label(text, st, icon, m), ul: ST[st].ul, x: 0, y: 0, side: 1, hue, parent, kids: [], ...extra };
    if (parent) parent.kids.push(n);
    return n;
  };
  const hubIcon = mindIcon(p, "m:" + (maps[mi] ? mi : 0), mm.title);
  const hub = mk("hub", "hub", "hub", mm.title, hubIcon, 0, null);
  const hl = hub.lab;
  HUB_R = Math.max(78, Math.hypot(hl.tw / 2 + 16, (hl.lines.length * hl.lh + (hl.ico ? hl.ico + 4 : 0)) / 2 + 12));
  const hubR = HUB_R;
  // Concepts hang from their parent concept when it's shown (Prophase under Mitosis); otherwise
  // from the nearest shown ancestor, or straight from the section.
  const parents = (p.mind && p.mind.parents) || {};
  const hangFrom = (id: string) => { let q = parents[id]; const seenUp = new Set<string>(); while (q && !shownIds.has(q) && !seenUp.has(q)) { seenUp.add(q); q = parents[q]; } return q && shownIds.has(q) ? q : null; };
  const secs: MNode[] = [], top: MNode[] = [];
  const conNode = new Map<string, MNode>();
  const secNode = new Map<string, MNode>();
  if (useSec) sids.forEach((sid) => {
    const si = secIdx(sid), sec = p.map.sections[si];
    const sn = mk("s:" + sid, "sec", "sec", sec.name, mindIcon(p, "s:" + sid, sec.name), si, hub, { sid });
    secs.push(sn); secNode.set(sid, sn);
  });
  // build concepts top-down so parents exist before children
  const depthOf = (id: string) => { let d = 0, q = hangFrom(id); while (q && d < 4) { d++; q = hangFrom(q); } return d; };
  const ordered = [...cs].sort((a, b) => depthOf(a.id) - depthOf(b.id));
  ordered.forEach((c) => {
    const up = hangFrom(c.id), pnode = up ? conNode.get(up)! : useSec ? secNode.get(c.section)! : hub;
    const hue = up ? pnode.hue : useSec ? secIdx(c.section) : cs.indexOf(c);
    const cn = mk("c:" + c.id, "con", up ? "sub" : "con", c.name, mindIcon(p, "c:" + c.id, c.name), hue, pnode, { cid: c.id, level: level(p, c.id), fresh: !seen.c.includes(c.id) });
    conNode.set(c.id, cn);
    if (!up) top.push(cn);
  });
  // keep each parent's children in teaching order, keywords first
  const order = new Map(p.map.concepts.map((c, i) => [c.id, i]));
  for (const n of conNode.values()) {
    mindKw(p, n.cid!).forEach((k, j) => mk(`k:${n.cid}:${j}`, "kw", "kw", k, "", n.hue, n, { cid: n.cid, fresh: !seen.k.includes(n.cid!) }));
    n.kids.sort((a, b) => (a.kind === "kw" ? -1 : 0) - (b.kind === "kw" ? -1 : 0) || (order.get(a.cid!) ?? 0) - (order.get(b.cid!) ?? 0));
  }
  for (const s of [hub, ...secs]) s.kids.sort((a, b) => (order.get(a.cid || "") ?? 0) - (order.get(b.cid || "") ?? 0));
  for (const u of top) layUnit(u);

  // ---- placement ----
  const RATIO = tall ? 1.45 : 0.72;
  const CONE = 1.25;                         // half-angle kept clear round the main branch
  if (!useSec) arrange(hub, top, tall ? 0 : -Math.PI / 2, Math.PI * 2, RATIO);
  else {
    const ry = (r: number) => hubR + (r - hubR) * RATIO;
    const arc = (rx: number, rY: number, t: number) => Math.hypot(rx * Math.sin(t), rY * Math.cos(t));
    const relBox = (sn: MNode, t: number) => { sn.x = 0; sn.y = 0; arrange(sn, sn.kids, t, Math.PI * 2 - CONE * 2, 0.8); return treeBox(sn); };
    const START = (tall ? -Math.PI : -Math.PI / 2) + 0.06, CAP = Math.PI * 2 * 0.95;
    const ang = secs.map((_, i) => START + (Math.PI * 2 * (i + 0.5)) / secs.length);
    let r = hubR + 130;
    for (let pass = 0; pass < 6; pass++) {
      const ext = secs.map((sn, i) => {
        const t = ang[i], b = relBox(sn, t), a = arc(r, ry(r), t), tx = Math.abs(r * Math.sin(t)) / a, ty = Math.abs(ry(r) * Math.cos(t)) / a;
        return tx * (b.x1 - b.x0) + ty * (b.y1 - b.y0) + 30;
      });
      let needs = secs.map((_, i) => ext[i] / arc(r, ry(r), ang[i]));
      const sum = needs.reduce((x, y) => x + y, 0);
      if (sum > CAP) { const f = sum / CAP; r = hubR + (r - hubR) * f; needs = needs.map((n) => n / f); }
      const tot = needs.reduce((x, y) => x + y, 0) || 1;
      let a0 = START;
      secs.forEach((_, i) => { const w = (needs[i] / tot) * Math.PI * 2; ang[i] = a0 + w / 2; a0 += w; });
    }
    secs.forEach((sn, i) => {
      const t = ang[i] + (hash(sn.key) - 0.5) * 0.04, b = relBox(sn, t), sinT = Math.sin(t);
      const cx = r * Math.cos(t), cy = ry(r) * sinT + (sinT > 0 ? Math.max(0, -b.y0) * sinT * 0.5 : -Math.max(0, b.y1) * -sinT * 0.5);
      moveTree(sn, cx, cy);
    });
    // whole sections apart, then each pulled in toward the middle until it nearly touches
    for (let it = 0; it < 300; it++) {
      let moved = false;
      for (let i = 0; i < secs.length; i++) for (let j = i + 1; j < secs.length; j++) {
        const a = treeBox(secs[i]), b = treeBox(secs[j]);
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 30, oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 30;
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const alongX = ox < oy, sg = alongX ? (b.x0 + b.x1 >= a.x0 + a.x1 ? 1 : -1) : (b.y0 + b.y1 >= a.y0 + a.y1 ? 1 : -1), d = (alongX ? ox : oy) / 2;
        moveTree(secs[i], alongX ? -sg * d : 0, alongX ? 0 : -sg * d); moveTree(secs[j], alongX ? sg * d : 0, alongX ? 0 : sg * d);
      }
      const hb = nodeBox(hub);
      for (const sn of secs) { const b = treeBox(sn); if (hit(b, hb, 40)) { const u = unit(sn.x, sn.y); moveTree(sn, u.x * 12, u.y * 12); moved = true; } }
      if (!moved) break;
    }
    for (let round = 0; round < 3; round++) secs.forEach((sn, i) => {
      const ax = sn.x, ay = sn.y, d = Math.hypot(ax, ay); if (d < 1) return;
      const mine = flat(sn), otherSecs = secs.filter((_, j) => j !== i), others = otherSecs.flatMap((o) => flat(o).map(nodeBox)), hb = nodeBox(hub);
      const otherMains = otherSecs.flatMap((o) => samples(curve(hub, o, true), 14, 0.05, 1));
      const fits = () => {
        const boxes = mine.map(nodeBox);
        if (boxes.some((b) => hit(b, hb, 40) || others.some((o) => hit(b, o, 16)))) return false;
        // not on another section's main branch, and its own main branch not through other sections
        if (boxes.some((b) => otherMains.some((q) => q.x > b.x0 - 10 && q.x < b.x1 + 10 && q.y > b.y0 - 10 && q.y < b.y1 + 10))) return false;
        const own = samples(curve(hub, sn, true), 14, 0.05, 0.95);
        return !others.some((o) => own.some((q) => q.x > o.x0 - 10 && q.x < o.x1 + 10 && q.y > o.y0 - 10 && q.y < o.y1 + 10));
      };
      // a main branch stays long enough to read as a branch
      const minD = Math.hypot((hubR + sn.lab.w / 2 + 95) * Math.cos(Math.atan2(ay, ax)), (hubR + sn.lab.th / 2 + 80) * Math.sin(Math.atan2(ay, ax)));
      let lo = Math.min(1, minD / d), hi = 1, best = 1;
      for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; moveTree(sn, ax * mid - sn.x, ay * mid - sn.y); if (fits()) { best = mid; hi = mid; } else lo = mid; }
      moveTree(sn, ax * best - sn.x, ay * best - sn.y);
    });
  }

  // A main branch always stays long enough to read as one: at least ~90 between hub and bubble.
  for (const sn of secs) {
    const u = unit(sn.x, sn.y), e = bubbleEdge(sn, { x: -u.x, y: -u.y }), gap = Math.hypot(e.x, e.y) - hubR;
    if (gap < 90) moveTree(sn, u.x * (90 - gap), u.y * (90 - gap));
  }

  // ---- settle: off other branches, off each other ----
  const nodes = flat(hub);
  const edgesOf = () => nodes.filter((n) => n.parent).map((n) => ({ a: n.parent!, b: n, c: curve(n.parent!, n, useSec) }));
  const inside = (q: Pt, b: Box, pad: number) => q.x > b.x0 - pad && q.x < b.x1 + pad && q.y > b.y0 - pad && q.y < b.y1 + pad;
  const movers = top;                        // whole units move; sections stay put now
  const memberOf = new Map<MNode, MNode>(); for (const u of movers) for (const n of flat(u)) memberOf.set(n, u);
  for (let it = 0; it < 160; it++) {
    let moved = false;
    const es = edgesOf().map((e) => ({ ...e, pts: samples(e.c, 12, 0.06, 0.94) }));
    for (const u of movers) {
      const words = flat(u);
      for (const e of es) {
        if (memberOf.get(e.b) === u) continue;                  // its own branches
        for (const w of words) {
          const b = nodeBox(w), q = e.pts.find((pt) => inside(pt, b, 5));
          if (!q) continue;
          // step off the branch: the shorter way out of the box
          const left = q.x - b.x0 + 7, right = b.x1 - q.x + 7, upw = q.y - b.y0 + 7, down = b.y1 - q.y + 7, mn = Math.min(left, right, upw, down);
          const dx = mn === left ? left : mn === right ? -right : 0, dy = mn === upw ? upw : mn === down ? -down : 0;
          moveTree(u, dx * 0.6, dy * 0.6); moved = true; break;
        }
      }
    }
    // overlaps between units (and with bubbles / the hub)
    const fixed = [nodeBox(hub), ...secs.map(nodeBox)];
    for (let i = 0; i < movers.length; i++) {
      const A = treeBox(movers[i]);
      for (const F of fixed) {
        const ox = Math.min(A.x1, F.x1) - Math.max(A.x0, F.x0) + 8, oy = Math.min(A.y1, F.y1) - Math.max(A.y0, F.y0) + 8;
        if (ox > 0 && oy > 0) { moved = true; const ax = (A.x0 + A.x1) / 2, ay = (A.y0 + A.y1) / 2, fx = (F.x0 + F.x1) / 2, fy = (F.y0 + F.y1) / 2; if (ox < oy) moveTree(movers[i], (ax >= fx ? 1 : -1) * ox, 0); else moveTree(movers[i], 0, (ay >= fy ? 1 : -1) * oy); }
      }
      for (let j = i + 1; j < movers.length; j++) {
        const a = treeBox(movers[i]), b = treeBox(movers[j]);
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 8, oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 8;
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const alongX = ox < oy, sg = alongX ? (b.x0 + b.x1 >= a.x0 + a.x1 ? 1 : -1) : (b.y0 + b.y1 >= a.y0 + a.y1 ? 1 : -1), d = (alongX ? ox : oy) / 2;
        moveTree(movers[i], alongX ? -sg * d : 0, alongX ? 0 : -sg * d); moveTree(movers[j], alongX ? sg * d : 0, alongX ? 0 : sg * d);
      }
    }
    if (!moved) break;
  }

  // ---- branches, and how tidy the result is ----
  const es = edgesOf();
  const edges: MEdge[] = es.map(({ a, b, c }) => ({ lvl: b.kind === "sec" ? 1 : b.kind === "kw" ? 3 : 2, hue: b.hue, a, b, d: ribbon(c) }));
  const polys = es.map((e) => samples(e.c, 10));
  const segX = (p1: Pt, p2: Pt, p3: Pt, p4: Pt) => { const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x); if (Math.abs(d) < 1e-9) return false; const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d, u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d; return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999; };
  let crossings = 0, hits = 0;
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const A = es[i], B = es[j];
    if (A.a === B.a || A.b === B.a || A.a === B.b) continue;
    const P = polys[i], Q = polys[j];
    let x = false;
    for (let s = 0; s < P.length - 1 && !x; s++) for (let t = 0; t < Q.length - 1 && !x; t++) x = segX(P[s], P[s + 1], Q[t], Q[t + 1]);
    if (x) crossings++;
  }
  const words = nodes.filter((n) => n.kind !== "hub");
  for (let i = 0; i < es.length; i++) {
    const pts = samples(es[i].c, 12, 0.06, 0.94);
    for (const w of words) { if (w === es[i].a || w === es[i].b) continue; const b = nodeBox(w); if (pts.some((q) => inside(q, b, -2))) hits++; }
  }

  // ---- cross links between concepts (not ones already drawn as a branch) ----
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const links: MLink[] = [];
  const mid = (n: MNode) => ({ x: n.x + (n.side * n.lab.w) / 2, y: n.y + 3 });
  p.map.links.forEach((l, i) => {
    const a = byKey.get("c:" + l.from), b = byKey.get("c:" + l.to);
    if (!a || !b || a.parent === b || b.parent === a) return;
    const A = mid(a), B = mid(b), M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, C = { x: M.x * 0.8, y: M.y * 0.8 };
    links.push({ i, a, b, label: (p.mind && p.mind.linkLabels[i]) || l.type.replace(/-/g, " "), text: l.text,
      d: `M${f(A.x)} ${f(A.y)} Q${f(C.x)} ${f(C.y)} ${f(B.x)} ${f(B.y)}`, lx: 0.25 * A.x + 0.5 * C.x + 0.25 * B.x, ly: 0.25 * A.y + 0.5 * C.y + 0.25 * B.y });
  });

  const bb = union(nodes.map(nodeBox));
  return { title: mm.title, icon: hubIcon, concepts: mm.concepts, nodes, edges, links, bounds: { minx: bb.x0, maxx: bb.x1, miny: bb.y0, maxy: bb.y1 }, hubR, count: cs.length, total: mm.concepts.length, stats: { crossings, hits } };
}

const f = (n: number) => n.toFixed(1);
/* A filled ribbon along the curve, w0 wide at the start, w1 at the end. */
function ribbon(c: Curve): string {
  const N = 24, L: string[] = [], R: string[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t, q = bez(c, t);
    const dx = 3 * u * u * (c.c1.x - c.p0.x) + 6 * u * t * (c.c2.x - c.c1.x) + 3 * t * t * (c.p3.x - c.c2.x);
    const dy = 3 * u * u * (c.c1.y - c.p0.y) + 6 * u * t * (c.c2.y - c.c1.y) + 3 * t * t * (c.p3.y - c.c2.y);
    const len = Math.hypot(dx, dy) || 1, hw = (c.w0 + (c.w1 - c.w0) * Math.pow(t, 0.7)) / 2, nx = (-dy / len) * hw, ny = (dx / len) * hw;
    L.push(`${f(q.x + nx)} ${f(q.y + ny)}`); R.push(`${f(q.x - nx)} ${f(q.y - ny)}`);
  }
  return `M${L.join("L")}L${R.reverse().join("L")}Z`;
}
