/* The mind map dialog: tabs (when Opus split the path into unrelated maps), pan and zoom
   (drag, wheel, pinch, + / - / 0 keys), and an info panel for whatever is selected.
   Drawing: tapered branches in each section's colour, words on their branches, a picture at
   each tip, a mastery dot where a concept's branch arrives. Keyword words fade in as you zoom
   in (their twigs stay), so the overview stays readable. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Mind } from "../ai/mind";
import { level } from "../core/model";
import { bubbleOffsets, labelOffsets, mindKw, mindLayout, mindMaps, mindShows, mindVisible, type MindLayout, type MNode } from "../core/mind";
import { mindIcon } from "../core/mindicons";
import { Look } from "../core/look";
import { Cfg, MIND_SHOW, type MindShow } from "../core/settings";
import { cx } from "./dom";
import { saveSettings } from "../state/data";
import { conceptById } from "../core/path";
import type { Path } from "../core/types";
import { LEVEL_NAME } from "../core/types";
import { clamp } from "../core/util";
import { closeMind } from "../flow";
import { app, update } from "../state/store";
import { Lv, Spinner } from "./common";
import { IconMind, IconX } from "./icons";
import { Empty } from "./kit";

const col = (hue: number) => `var(--c${hue % 8})`;
const LV_COLOR = { solid: "var(--lv-solid)", learning: "var(--lv-learning)", shaky: "var(--lv-shaky)", new: "var(--line2)" };
const f1 = (n: number) => n.toFixed(1);

/* Text widths from the real font (falls back to an estimate before fonts load). */
const widths = new Map<string, number>();
let ctx2d: CanvasRenderingContext2D | null | undefined;
function measure(text: string, fs: number, wt: number): number {
  const fam = getComputedStyle(document.body).fontFamily, k = `${fam}|${wt}|${fs}|${text}`;
  let w = widths.get(k);
  if (w === undefined) {
    if (ctx2d === undefined) { try { ctx2d = document.createElement("canvas").getContext("2d"); } catch { ctx2d = null; } }
    if (ctx2d) { ctx2d.font = `${wt} ${fs}px ${fam}`; w = ctx2d.measureText(text).width; } else w = text.length * fs * 0.56;
    widths.set(k, w);
  }
  return w;
}

/* Show: Solid · Getting there · Shaky · All. Each choice includes the ones to its left, so the
   highlight fills from the left edge up to the choice. Remembered in settings. */
export function setMindShow(v: MindShow) {
  if (v === Cfg.s.mindShow) return;
  Cfg.s = { ...Cfg.s, mindShow: v };
  const ui = app().ui.mind; if (ui) { ui.sel = null; ui.view = null; ui.fitted = false; }
  saveSettings();
}
function ShowFilter() {
  const cur = Math.max(0, MIND_SHOW.findIndex((o) => o.id === Cfg.s.mindShow));
  return (
    <div className="mm-show">
      <span className="mm-show-l" id="mm-show-l">Show</span>
      <div className="mm-show-track" role="radiogroup" aria-labelledby="mm-show-l">
        {MIND_SHOW.map((o, i) => (
          <button key={o.id} type="button" role="radio" aria-checked={i === cur} title={o.title}
            className={cx(i <= cur && "in", i === cur && "end")} onClick={() => setMindShow(o.id)}>{o.name}</button>
        ))}
      </div>
    </div>
  );
}

function Hub({ L, n }: { L: MindLayout; n: MNode }) {
  const b = n.lab, icoH = b.ico ? b.ico + 4 : 0, H = icoH + b.lines.length * b.lh, top = -H / 2;
  return (
    <>
      <circle className="mm-hub-c" r={L.hubR} />
      {n.icon ? <text className="mm-ico" x="0" y={f1(top + b.ico * 0.86)} textAnchor="middle" style={{ fontSize: b.ico }}>{n.icon}</text> : null}
      <text className="mm-t" textAnchor="middle" style={{ fontSize: b.fs, fontWeight: b.wt }}>{b.lines.map((l, i) => <tspan key={i} x="0" y={f1(top + icoH + b.fs * 0.92 + i * b.lh)}>{l}</tspan>)}</text>
    </>
  );
}

function Word({ n }: { n: MNode }) {
  const b = n.lab, { tx, ix } = labelOffsets(n), base = n.y - 7, first = base - (b.lines.length - 1) * b.lh, x0 = n.side > 0 ? n.x : n.x - b.w;
  return (
    <>
      <rect className="mm-hit" x={f1(x0 - 5)} y={f1(n.y - b.th - 5)} width={f1(b.w + 10)} height={f1(b.th + 12)} rx="9" />
      <line className="mm-ul" x1={f1(n.x)} y1={f1(n.y)} x2={f1(n.x + n.side * b.w)} y2={f1(n.y)} style={{ stroke: col(n.hue), strokeWidth: n.ul }} />
      <text className="mm-t" x={f1(n.x + tx)} y={f1(first)} style={{ fontSize: b.fs, fontWeight: b.wt, fill: n.kind === "sec" ? col(n.hue) : undefined }}>
        {b.lines.map((l, i) => <tspan key={i} x={f1(n.x + tx)} dy={i ? b.lh : 0}>{l}</tspan>)}
      </text>
      {n.icon ? <text className="mm-ico" x={f1(n.x + ix)} y={f1(base + 1)} textAnchor="middle" style={{ fontSize: b.ico }}>{n.icon}</text> : null}
      {n.kind === "con" ? <circle className={`mm-lv ${n.level || "new"}`} cx={f1(n.x)} cy={f1(n.y)} r="6.5" /> : null}
      {n.fresh ? <circle className="mm-fresh" cx={f1(n.x + n.side * (b.w - 1))} cy={f1(n.y - b.th + (n.kind === "kw" ? 6 : 3))} r={n.kind === "kw" ? 3.5 : 5} /> : null}
    </>
  );
}

/* A section: picture and name in a bubble at the end of its main branch. */
function Bubble({ n }: { n: MNode }) {
  const b = n.lab, { tx, ix } = bubbleOffsets(n), first = n.y - ((b.lines.length - 1) * b.lh) / 2;
  return (
    <>
      <rect className="mm-bub" x={f1(n.x - b.w / 2)} y={f1(n.y - b.th / 2)} width={f1(b.w)} height={f1(b.th)} rx={f1(Math.min(b.th / 2, 18))} style={{ stroke: col(n.hue), fill: `color-mix(in srgb, ${col(n.hue)} 16%, var(--bg))` }} />
      {n.icon ? <text className="mm-ico" x={f1(n.x + ix)} y={f1(n.y)} textAnchor="middle" dominantBaseline="central" style={{ fontSize: b.ico }}>{n.icon}</text> : null}
      <text className="mm-t mm-bt" x={f1(n.x + tx)} y={f1(first)} dominantBaseline="central" style={{ fontSize: b.fs, fontWeight: b.wt }}>
        {b.lines.map((l, i) => <tspan key={i} x={f1(n.x + tx)} dy={i ? b.lh : 0}>{l}</tspan>)}
      </text>
    </>
  );
}

function MapSvg({ L, sel, onSel }: { L: MindLayout; sel: string | null; onSel: (k: string) => void }) {
  const selC = sel && /^[ck]:/.test(sel) ? sel.split(":")[1] : null;
  // When a concept is picked, everything unrelated fades so its connections stand out.
  let lit: Set<string> | null = null;
  if (selC) {
    const rel = new Set([selC]);
    L.links.forEach((l) => { if (l.a.cid === selC) rel.add(l.b.cid as string); if (l.b.cid === selC) rel.add(l.a.cid as string); });
    lit = new Set(["hub"]);
    for (const n of L.nodes) if ((n.kind === "con" && rel.has(n.cid as string)) || (n.kind === "kw" && n.cid === selC)) lit.add(n.key);
    for (const e of L.edges) if (e.b.kind === "con" && lit.has(e.b.key)) lit.add(e.a.key);
  }
  const dim = (k: string) => (lit && !lit.has(k) ? " dim" : "");
  const b = L.bounds;
  return (
    <svg id="mm-svg" className="mm-svg" viewBox={`${b.minx} ${b.miny} ${b.maxx - b.minx} ${b.maxy - b.miny}`} role="group" aria-label={`Mind map: ${L.title}`} data-crossings={L.stats.crossings} data-hits={L.stats.hits}>
      <g className="mm-branches">{L.edges.map((e, i) => <path key={i} className={`mm-br l${e.lvl}${dim(e.b.key)}`} d={e.d} style={{ fill: col(e.hue) }} />)}</g>
      <g className="mm-links">{L.links.map((l) => {
        const on = selC && (l.a.cid === selC || l.b.cid === selC);
        return <path key={l.i} className={`mm-link${on ? " on" : selC ? " dim" : ""}`} d={l.d} />;
      })}</g>
      <g>{L.nodes.map((n) => {
        const picked = sel === n.key || (selC && n.cid === selC && n.kind === "con");
        const label = n.kind === "hub" ? `Mind map: ${n.text}` : n.kind === "sec" ? `Section: ${n.text}` : n.kind === "con" ? `${n.text}, ${LEVEL_NAME[n.level || "new"]}` : `Keyword: ${n.text}`;
        return (
          <g key={n.key} className={`mm-node mm-${n.kind}${dim(n.key)}${picked ? " picked" : ""}`} role="button" tabIndex={0} aria-label={label} data-k={n.key}
            onClick={() => onSel(n.key)} onKeyDown={(e: any) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSel(n.key); } }}>
            {n.kind === "hub" ? <Hub L={L} n={n} /> : n.kind === "sec" ? <Bubble n={n} /> : <Word n={n} />}
          </g>
        );
      })}</g>
      <g>{selC ? L.links.filter((l) => l.a.cid === selC || l.b.cid === selC).map((l) => {
        const w = Math.max(56, measure(l.label, 13.5, 600) + 24);
        return <g key={l.i} className="mm-linklab" transform={`translate(${f1(l.lx)} ${f1(l.ly)})`}><rect x={-w / 2} y="-15" width={w} height="30" rx="15" /><text textAnchor="middle" dominantBaseline="central">{l.label}</text></g>;
      }) : null}</g>
    </svg>
  );
}

function Info({ p, L, sel, onSel }: { p: Path; L: MindLayout | null; sel: string | null; onSel: (k: string) => void }) {
  const shown = new Set(mindVisible(p).concepts);
  if (sel && /^[ck]:/.test(sel)) {
    const c = conceptById(p, sel.split(":")[1]); if (!c) return null;
    const sec = p.map.sections.find((s) => s.id === c.section), kws = mindKw(p, c.id);
    const conns = p.map.links.map((l, i) => ({ l, i })).filter(({ l }) => l.from === c.id || l.to === c.id);
    const nm = (id: string) => { const x = conceptById(p, id); return !x ? "" : x.id === c.id || shown.has(x.id) ? x.name : "a concept you haven't met yet"; };
    return (
      <div className="stack-s">
        <div className="tag">{sec ? sec.name : "Concept"}</div><h3 className="h3 mm-ih">{mindIcon(p, "c:" + c.id, c.name) ? <span className="mm-iico" aria-hidden="true">{mindIcon(p, "c:" + c.id, c.name)}</span> : null}{c.name}</h3><div><Lv level={level(p, c.id)} /></div>
        <p className="m0">{c.explain}</p>
        {kws.length ? <div className="mm-kws">{kws.map((k) => <span key={k}>{k}</span>)}</div> : <p className="m0 meta">Keywords appear here once this concept is "Getting there".</p>}
        {c.facts.length ? <details><summary className="linkbtn">All facts ({c.facts.length})</summary><ul className="mm-list">{c.facts.map((f, i) => <li key={i}>{f}</li>)}</ul></details> : null}
        {conns.length ? <><div className="tag">Connected to</div><ul className="mm-list">{conns.map(({ l, i }) => (
          <li key={i}><b>{nm(l.from)} <span className="mm-lab">{(p.mind && p.mind.linkLabels[i]) || l.type.replace(/-/g, " ")}</span> → {nm(l.to)}</b><span className="d">{l.text}</span></li>
        ))}</ul></> : null}
      </div>
    );
  }
  if (sel && sel.startsWith("s:")) {
    const sec = p.map.sections.find((s) => s.id === sel.slice(2)); if (!sec) return null;
    return (
      <div className="stack-s"><div className="tag">Section</div><h3 className="h3 mm-ih">{mindIcon(p, "s:" + sec.id, sec.name) ? <span className="mm-iico" aria-hidden="true">{mindIcon(p, "s:" + sec.id, sec.name)}</span> : null}{sec.name}</h3>{sec.goal ? <p className="m0">{sec.goal}</p> : null}
        <ul className="mm-list">{p.map.concepts.filter((c) => c.section === sec.id).map((c) => <li key={c.id} className="row between"><span>{shown.has(c.id) ? c.name : "Not met yet"}</span>{shown.has(c.id) ? <Lv level={level(p, c.id)} /> : null}</li>)}</ul></div>
    );
  }
  const v = mindVisible(p), seen = p.mindSeen, here = (id: string) => (!L || L.concepts.includes(id)) && mindShows(p, id);
  const fresh = v.concepts.filter((id) => here(id) && !seen.c.includes(id)), freshKw = v.kw.filter((id) => here(id) && !seen.k.includes(id) && seen.c.includes(id));
  return (
    <div className="stack-s">
      <div className="tag">How your map grows</div>
      <p className="m0">Each section is a coloured branch. A concept appears on it once you've met it, with a picture to remember it by. Its keywords sprout as twigs once it's <b>Getting there</b>, and its dot turns green when it's <b>Solid</b>. Use <b>Show</b> to narrow the map to what's Solid, Getting there or Shaky. Zoom in to read the twigs; tap a concept to light up how it connects, and tap an empty spot to clear it.</p>
      <p className="m0 meta">{L ? (Cfg.s.mindShow === "all" ? `${L.count} of ${L.total} concepts on this map so far.` : `Showing ${L.count} of the ${L.concepts.filter((id) => v.concepts.includes(id)).length} concepts you've met on this map.`) : ""}<span className="mm-touchhint"> Drag to look around, pinch to zoom.</span></p>
      {fresh.length || freshKw.length ? (
        <><div className="tag">New since you last looked</div><ul className="mm-list">
          {fresh.map((id) => <li key={id}><button className="linkbtn" onClick={() => onSel("c:" + id)}>{conceptById(p, id)?.name}</button></li>)}
          {freshKw.map((id) => <li key={"k" + id}><button className="linkbtn" onClick={() => onSel("c:" + id)}>Keywords for {conceptById(p, id)?.name}</button></li>)}
        </ul></>
      ) : null}
      {Mind.inflight === p.id ? <p className="m0 meta"><Spinner small /> Writing keywords and link labels…</p> : null}
    </div>
  );
}

export function MindMap({ p }: { p: Path }) {
  const ui = app().ui.mind!;
  const root = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLDivElement | null>(null), closeBtn = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ d: number; w: number } | null>(null), moved = useRef(false);
  const maps = mindMaps(p), vis = new Set(mindVisible(p).concepts);
  // Tabs follow what you've met; their numbers and the drawing follow the Show filter.
  const tabs = maps.map((m, i) => ({ i, m, met: m.concepts.filter((id) => vis.has(id)).length, n: m.concepts.filter((id) => mindShows(p, id)).length })).filter((t) => t.met > 0);
  const tab = tabs.some((t) => t.i === ui.tab) ? ui.tab : tabs.length ? tabs[0].i : 0;
  const [fontsTick, setFontsTick] = useState(0);
  useEffect(() => { let live = true; (document as any).fonts?.ready?.then(() => { if (live) { widths.clear(); setFontsTick((n) => n + 1); } }); return () => { live = false; }; }, []);
  // Portrait canvas (phones): lay the map out tall. Re-fit when that flips.
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const el = canvas.current; if (!el || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => { const t = el.clientHeight > el.clientWidth * 1.15; setTall((x) => { if (x !== t) { ui.view = null; ui.fitted = false; } return t; }); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const cur = tabs.find((t) => t.i === tab);
  const L = useMemo(() => (cur && cur.n ? mindLayout(p, tab, measure, tall) : null), [p, tab, p.log.length, p.mind, fontsTick, Look.theme, tall, Cfg.s.mindShow, !!(cur && cur.n)]);

  /* pan and zoom move the SVG's viewBox */
  const apply = () => {
    const wrap = canvas.current, svg = wrap?.querySelector("svg"), v = ui.view; if (!wrap || !svg || !v) return;
    const W = wrap.clientWidth || 1, H = wrap.clientHeight || 1, vh = (v.w * H) / W;
    svg.setAttribute("viewBox", `${v.cx - v.w / 2} ${v.cy - vh / 2} ${v.w} ${vh}`);
    // Semantic zoom: keyword words need about 0.55x to be readable, concept words about 0.27x.
    const k = W / v.w, z = k < 0.27 ? "tiny" : k < 0.55 ? "far" : "near";
    if (svg.getAttribute("data-z") !== z) svg.setAttribute("data-z", z);
  };
  const fit = () => {
    const wrap = canvas.current; if (!wrap || !L) return;
    const b = L.bounds, W = wrap.clientWidth || 1, H = wrap.clientHeight || 1, bw = b.maxx - b.minx + 80, bh = b.maxy - b.miny + 80;
    ui.view = { cx: (b.minx + b.maxx) / 2, cy: (b.miny + b.maxy) / 2, w: Math.max(bw, (bh * W) / H, W / 1.1) };
    ui.fitted = true;
    apply();
  };
  const zoomAt = (k: number, clientX: number, clientY: number) => {
    const wrap = canvas.current, v = ui.view; if (!wrap || !v) return;
    const r = wrap.getBoundingClientRect(), fx = (clientX - r.left) / r.width, fy = (clientY - r.top) / r.height, vh = (v.w * r.height) / r.width;
    const px = v.cx - v.w / 2 + fx * v.w, py = v.cy - vh / 2 + fy * vh, nw = clamp(v.w * k, 240, 30000);
    v.cx = px - (fx - 0.5) * nw; v.cy = py - (fy - 0.5) * ((nw * r.height) / r.width); v.w = nw;
    apply();
  };
  const zoomMid = (k: number) => { const r = canvas.current?.getBoundingClientRect(); if (r) zoomAt(k, r.left + r.width / 2, r.top + r.height / 2); };
  useLayoutEffect(() => { if (!ui.view) fit(); else apply(); });
  useEffect(() => {
    document.body.style.overflow = "hidden";
    // Make everything outside the dialog inert: the siblings of the overlay and of each of its
    // ancestors, up to #app. Never an ancestor itself, or the dialog would go inert too.
    const others: HTMLElement[] = [];
    for (let el: HTMLElement | null = root.current; el && el.id !== "app" && el.parentElement; el = el.parentElement) {
      for (const sib of Array.from(el.parentElement.children)) {
        if (sib !== el && sib instanceof HTMLElement && !sib.inert) { sib.inert = true; others.push(sib); }
      }
    }
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "Escape") { e.preventDefault(); if (ui.sel) { ui.sel = null; update(); } else closeMind(); return; }
      if (/INPUT|TEXTAREA/.test(t.tagName)) return;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomMid(0.8); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomMid(1.25); }
      else if (e.key === "0") { e.preventDefault(); ui.fitted = true; fit(); }
    };
    const resize = () => apply();
    window.addEventListener("keydown", key); window.addEventListener("resize", resize);
    return () => { document.body.style.overflow = ""; others.forEach((el) => (el.inert = false)); window.removeEventListener("keydown", key); window.removeEventListener("resize", resize); };
  }, []);
  useEffect(() => {
    const wrap = canvas.current; if (!wrap) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); };
    wrap.addEventListener("wheel", wheel, { passive: false });
    return () => wrap.removeEventListener("wheel", wheel);
  }, [!!L]);

  const down = (e: any) => {
    if (!ui.view || e.target.closest(".mm-tools, .mm-show")) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 1) { drag.current = { x: e.clientX, y: e.clientY, cx: ui.view.cx, cy: ui.view.cy, moved: false }; moved.current = false; }
    else if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), w: ui.view.w }; drag.current = null; }
  };
  const move = (e: any) => {
    if (!pts.current.has(e.pointerId) || !ui.view) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const wrap = canvas.current as HTMLDivElement, v = ui.view;
    if (pinch.current && pts.current.size === 2) { const [a, b] = [...pts.current.values()]; v.w = clamp((pinch.current.w * pinch.current.d) / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 240, 30000); moved.current = true; apply(); }
    else if (drag.current) {
      const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
      if (Math.abs(dx) + Math.abs(dy) > 4 && !drag.current.moved) { drag.current.moved = true; moved.current = true; try { wrap.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
      if (drag.current.moved) { const k = v.w / (wrap.clientWidth || 1); v.cx = drag.current.cx - dx * k; v.cy = drag.current.cy - dy * k; wrap.classList.add("grabbing"); apply(); }
    }
  };
  const up = (e: any) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null;
    if (!pts.current.size) { drag.current = null; canvas.current?.classList.remove("grabbing"); }
  };
  const sel = (k: string) => { if (moved.current) { moved.current = false; return; } ui.sel = ui.sel === k ? null : k; update(); };
  const clear = (e: any) => {
    if (moved.current) { moved.current = false; return; }
    if (e.target.closest(".mm-node, .mm-tools, .mm-show") || !ui.sel) return;
    ui.sel = null; update();
  };
  const many = maps.length > 1;
  return (
    <div className="mm-overlay" ref={root} onClick={(e: any) => { if (e.target === e.currentTarget) closeMind(); }}>
      <div className="mm-dialog" role="dialog" aria-modal="true" aria-labelledby="mm-title">
        <div className="mm-head">
          <div className="mm-title"><div className="eyebrow">{many ? "My mind maps" : "My mind map"}</div><h2 className="h2" id="mm-title">{L ? L.title : p.title}</h2></div>
          <span className="meta tnum mm-count">{vis.size} of {p.map.concepts.length} concepts so far</span>
          <button ref={closeBtn} className="btn sm mm-close" onClick={closeMind}><IconX />Close</button>
        </div>
        {tabs.length > 1 ? (
          <div className="mm-tabs" role="tablist">{tabs.map((t) => (
            <button key={t.i} role="tab" className={t.i === tab ? "mm-tab on" : "mm-tab"} aria-selected={t.i === tab} onClick={() => { ui.tab = t.i; ui.view = null; ui.sel = null; ui.fitted = false; update(); }}>{t.m.title} <span className="meta tnum">{t.n}</span></button>
          ))}</div>
        ) : null}
        <div className="mm-body">
          <div className="mm-canvas" ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={clear}>
            {L ? <MapSvg L={L} sel={ui.sel} onSel={sel} /> : cur ? (
              <div className="mm-empty">
                <Empty icon={<IconMind />} title={`Nothing ${Cfg.s.mindShow === "solid" ? "Solid" : Cfg.s.mindShow === "learning" ? "Getting there" : "here"} yet`}
                  text={`You've met ${cur.met} ${cur.met === 1 ? "concept" : "concepts"} on this map; ${Cfg.s.mindShow === "solid" ? "none is Solid yet" : "none has got that far yet"}.`}
                  action={<button className="btn sm" onClick={() => setMindShow("all")}>Show all</button>} />
              </div>
            ) : (
              <div className="mm-empty">
                <Empty icon={<IconMind />} title="Your mind map starts here" text={`Each concept you meet in your study steps appears here, linked to the ideas around it. ${p.map.concepts.length} concepts are waiting.`} />
              </div>
            )}
            {cur ? <ShowFilter /> : null}
            {L ? (
              <div className="mm-tools">
                <button className="tool" aria-label="Zoom in" onClick={() => zoomMid(0.8)}>+</button>
                <button className="tool" aria-label="Zoom out" onClick={() => zoomMid(1.25)}>−</button>
                <button className="tool" onClick={() => { ui.fitted = true; fit(); }}>Fit</button>
              </div>
            ) : null}
          </div>
          <aside className="mm-info"><Info p={p} L={L} sel={ui.sel} onSel={sel} /></aside>
        </div>
        <div className="mm-foot">
          <span><i className="mm-sw dot" style={{ background: LV_COLOR.solid }} />Solid</span><span><i className="mm-sw dot" style={{ background: LV_COLOR.learning }} />Getting there</span>
          <span><i className="mm-sw dot" style={{ background: LV_COLOR.shaky }} />Shaky</span><span><i className="mm-sw fresh" />New since you last looked</span>
          <span><i className="mm-sw link" />How concepts connect</span>{L ? <><span className="spacer" /><span>Drag to move · scroll or pinch to zoom</span></> : null}
        </div>
      </div>
    </div>
  );
}
