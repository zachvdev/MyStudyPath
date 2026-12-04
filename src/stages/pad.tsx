/* The drawing pad: pen, arrows, text labels and an eraser; 6 colors, 3 sizes; undo; up to
   12 pages, with copy page for drawing the stages of a process.
   Strokes and arrows are drawn on the canvas. Labels are real objects laid over it: click to
   add one, type (the box grows as you type), drag it to move it, double-click to edit, × to
   remove. Labels are drawn into the picture only when it's sent to Opus. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clamp, rid } from "../core/util";
import { cx } from "../ui/dom";

export const W = 1200, H = 900, MAX_PAGES = 12;
const COLORS: [string, string][] = [["#111111", "Black"], ["#d0312d", "Red"], ["#2b41d4", "Blue"], ["#13804e", "Green"], ["#e07b00", "Orange"], ["#7a3fc4", "Purple"]];
const SIZES: [string, number, number][] = [["Thin", 3, 26], ["Medium", 7, 34], ["Thick", 14, 46]];   // name, line width, label size
const LABEL_MAX_W = 440;                                                                                // labels wrap past this width

type Stroke = { k: "s"; c: string; w: number; pts: [number, number][] };
type Arrow = { k: "a"; c: string; w: number; x1: number; y1: number; x2: number; y2: number };
type Label = { k: "t"; id: string; c: string; px: number; x: number; y: number; s: string };
type Op = Stroke | Arrow | Label;
export type Tool = "pen" | "arrow" | "text" | "eraser";
export interface PadData { pages: Op[][]; page: number; tool: Tool; color: string; size: number; sel: string | null; editing: string | null; hist: string[] }

/* Kept per step, so a drawing survives a trip to "All concepts" and back. */
const PADS = new Map<string, PadData>();
export function padFor(stageId: string, pages: number): PadData {
  let d = PADS.get(stageId);
  if (!d) { d = { pages: Array.from({ length: clamp(pages, 1, MAX_PAGES) }, () => []), page: 0, tool: "pen", color: COLORS[0][0], size: 1, sel: null, editing: null, hist: [] }; PADS.set(stageId, d); }
  return d;
}
export const padHas = (d: PadData) => d.pages.some((pg) => pg.some((o) => o.k !== "t" || o.s));
const labelsOf = (ops: Op[]) => ops.filter((o): o is Label => o.k === "t");

/* ---- drawing ---- */
function arrow(g: CanvasRenderingContext2D, a: Arrow) {
  const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), head = Math.max(22, a.w * 4);
  const bx = a.x2 - Math.cos(ang) * head * 0.8, by = a.y2 - Math.sin(ang) * head * 0.8;
  g.strokeStyle = a.c; g.fillStyle = a.c; g.lineWidth = a.w; g.lineCap = "round";
  g.beginPath(); g.moveTo(a.x1, a.y1); g.lineTo(bx, by); g.stroke();
  g.beginPath(); g.moveTo(a.x2, a.y2);
  g.lineTo(a.x2 - head * Math.cos(ang - 0.42), a.y2 - head * Math.sin(ang - 0.42));
  g.lineTo(a.x2 - head * Math.cos(ang + 0.42), a.y2 - head * Math.sin(ang + 0.42));
  g.closePath(); g.fill();
}
function wrapLines(g: CanvasRenderingContext2D, s: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let cur = "";
    for (const w of para.split(/\s+/)) {
      const next = cur ? cur + " " + w : w;
      if (cur && g.measureText(next).width > maxW) { out.push(cur); cur = w; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}
const FONT = (px: number) => `700 ${px}px "Atkinson Hyperlegible", system-ui, sans-serif`;
export function paint(g: CanvasRenderingContext2D, ops: Op[], withLabels: boolean) {
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, W, H); g.lineCap = "round"; g.lineJoin = "round";
  for (const o of ops) {
    if (o.k === "s") {
      g.strokeStyle = o.c; g.lineWidth = o.w; g.beginPath();
      o.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (o.pts.length === 1) g.lineTo(o.pts[0][0] + 0.1, o.pts[0][1]);
      g.stroke();
    } else if (o.k === "a") arrow(g, o);
    else if (withLabels && o.s) {
      g.fillStyle = o.c; g.font = FONT(o.px); g.textBaseline = "top";
      wrapLines(g, o.s, LABEL_MAX_W).forEach((line, i) => g.fillText(line, o.x + 4, o.y + 2 + i * o.px * 1.2));
    }
  }
}

/* The pages as pictures for Opus. Each page gets a "Page N" tag; when there are more pages than
   pictures allowed, pages are tiled into grids so every page is still seen. */
export async function padImages(d: PadData, maxImages: number): Promise<Blob[]> {
  const pages = d.pages.map((ops, i) => ({ ops, n: i + 1 })).filter((x) => x.ops.some((o) => o.k !== "t" || o.s));
  if (!pages.length) return [];
  const per = Math.ceil(pages.length / Math.max(1, maxImages));
  const cols = per <= 1 ? 1 : per <= 4 ? 2 : 3, rows = Math.ceil(per / cols), scale = per <= 4 ? 1 : 0.7, TAG = 54;
  const out: Blob[] = [];
  for (let i = 0; i < pages.length; i += per) {
    const group = pages.slice(i, i + per);
    const c = document.createElement("canvas"); c.width = Math.round(cols * W * scale); c.height = Math.round(rows * (H + TAG) * scale);
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, c.width, c.height);
    group.forEach((pg, j) => {
      const x = (j % cols) * W * scale, y = Math.floor(j / cols) * (H + TAG) * scale;
      const one = document.createElement("canvas"); one.width = W; one.height = H;
      paint(one.getContext("2d") as CanvasRenderingContext2D, pg.ops, true);
      g.save(); g.translate(x, y); g.scale(scale, scale);
      g.fillStyle = "#555555"; g.font = FONT(30); g.textBaseline = "middle"; g.fillText(`Page ${pg.n} of ${d.pages.length}`, 14, TAG / 2);
      g.drawImage(one, 0, TAG);
      g.strokeStyle = "#BBBBBB"; g.lineWidth = 3; g.strokeRect(1.5, TAG + 1.5, W - 3, H - 3);
      g.restore();
    });
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png")); if (b) out.push(b);
  }
  return out;
}

/* ---- the component ---- */
/* "Page 2: S phase. Show..." in the instructions becomes the reminder shown above page 2. */
export function pageHints(steps: string[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const x of steps) { const m = x.match(/^page\s*(\d+)\s*[:.\-–]\s*(.+)$/i); if (m) out[Number(m[1]) - 1] = m[2]; }
  return out;
}

export function Pad({ d, onChange, hints = {} }: { d: PadData; onChange?: () => void; hints?: Record<number, string> }) {
  const [, bump] = useState(0), redraw = () => { bump((n) => n + 1); onChange?.(); };
  const wrap = useRef<HTMLDivElement | null>(null), cv = useRef<HTMLCanvasElement | null>(null);
  const cur = useRef<Stroke | Arrow | null>(null), drag = useRef<{ id: string; dx: number; dy: number; moved: boolean; wasSel: boolean } | null>(null);
  const [k, setK] = useState(1);   // screen pixels per canvas unit
  const ops = d.pages[d.page];

  useLayoutEffect(() => { const c = cv.current; if (c) paint(c.getContext("2d") as CanvasRenderingContext2D, ops, false); });
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const fit = () => setK(el.clientWidth / W || 1);
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  // Delete or Backspace removes the selected label (when not typing in it).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!d.sel || d.editing || (e.key !== "Delete" && e.key !== "Backspace")) return;
      const t = e.target as HTMLElement; if (/INPUT|TEXTAREA/.test(t.tagName) || t.isContentEditable) return;
      e.preventDefault(); remove(d.sel);
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });

  const snapshot = () => { d.hist.push(JSON.stringify({ pages: d.pages, page: d.page })); if (d.hist.length > 60) d.hist.shift(); };
  const undo = () => { const h = d.hist.pop(); if (!h) return; const v = JSON.parse(h); d.pages = v.pages; d.page = Math.min(v.page, v.pages.length - 1); d.sel = d.editing = null; redraw(); };
  const pt = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = (cv.current as HTMLCanvasElement).getBoundingClientRect();
    return [clamp(((e.clientX - r.left) * W) / r.width, 0, W), clamp(((e.clientY - r.top) * H) / r.height, 0, H)];
  };
  const find = (id: string | null) => labelsOf(ops).find((l) => l.id === id) || null;
  function remove(id: string) { snapshot(); const i = ops.findIndex((o) => o.k === "t" && o.id === id); if (i >= 0) ops.splice(i, 1); d.sel = d.editing = null; redraw(); }
  const tool = (t: Tool) => { d.tool = t; d.sel = null; d.editing = null; redraw(); };

  /* canvas: pen, eraser, arrow, or a new label */
  const down = (e: any) => {
    if (e.button > 0) return;
    e.preventDefault();
    if (d.editing) { (document.activeElement as HTMLElement | null)?.blur(); return; }   // a click away just finishes the label
    const [x, y] = pt(e);
    if (d.tool === "text") {
      snapshot();
      const lb: Label = { k: "t", id: rid("lb"), c: d.color, px: SIZES[d.size][2], x: Math.min(x, W - 120), y: clamp(y - SIZES[d.size][2] * 0.6, 0, H - 40), s: "" };
      ops.push(lb); d.sel = d.editing = lb.id; redraw(); return;
    }
    d.sel = null;
    try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    snapshot();
    const w = SIZES[d.size][1];
    cur.current = d.tool === "arrow" ? { k: "a", c: d.color, w, x1: x, y1: y, x2: x, y2: y } : { k: "s", c: d.tool === "eraser" ? "#FFFFFF" : d.color, w: w * (d.tool === "eraser" ? 3.5 : 1), pts: [[x, y]] };
    if (cur.current.k === "s") ops.push(cur.current);
  };
  const move = (e: any) => {
    const op = cur.current; if (!op) return;
    const [x, y] = pt(e), g = (cv.current as HTMLCanvasElement).getContext("2d") as CanvasRenderingContext2D;
    if (op.k === "s") {
      const last = op.pts[op.pts.length - 1]; op.pts.push([x, y]);
      g.strokeStyle = op.c; g.lineWidth = op.w; g.lineCap = "round"; g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(x, y); g.stroke();
    } else { op.x2 = x; op.y2 = y; paint(g, ops, false); arrow(g, op); }
  };
  const up = () => {
    const op = cur.current; cur.current = null; if (!op) return;
    if (op.k === "a") { if (Math.hypot(op.x2 - op.x1, op.y2 - op.y1) > 12) ops.push(op); else d.hist.pop(); }
    redraw();
  };

  /* labels: drag to move, click a selected one (or double-click) to edit */
  const lDown = (e: any, lb: Label) => {
    if (d.tool !== "text" || d.editing === lb.id || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    if (d.editing) (document.activeElement as HTMLElement | null)?.blur();
    const [x, y] = pt(e);
    drag.current = { id: lb.id, dx: x - lb.x, dy: y - lb.y, moved: false, wasSel: d.sel === lb.id };
    d.sel = lb.id; redraw();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const lMove = (e: any) => {
    const dg = drag.current; if (!dg) return;
    const lb = find(dg.id); if (!lb) return;
    const [x, y] = pt(e);
    if (!dg.moved) { if (Math.hypot(x - dg.dx - lb.x, y - dg.dy - lb.y) < 4) return; dg.moved = true; snapshot(); }
    lb.x = clamp(x - dg.dx, 0, W - 40); lb.y = clamp(y - dg.dy, 0, H - 30); redraw();
  };
  const lUp = () => { const dg = drag.current; drag.current = null; if (dg && !dg.moved && dg.wasSel) { d.editing = dg.id; redraw(); } };

  const page = (i: number) => { d.page = i; d.sel = d.editing = null; redraw(); };
  const tools: [Tool, string, string][] = [["pen", "Pen", "Draw freely"], ["arrow", "Arrow", "Drag to draw an arrow"], ["text", "Text", "Click to add a label; drag a label to move it"], ["eraser", "Eraser", "Erase pen strokes and arrows"]];
  return (
    <div className="stack-s">
      <div className="padbar" role="toolbar" aria-label="Drawing tools">
        <div className="padgroup">{tools.map(([t, n, tip]) => <button key={t} className={cx("tool", d.tool === t && "on")} title={tip} aria-pressed={d.tool === t} onClick={() => tool(t)}>{n}</button>)}</div>
        <div className="padgroup">{COLORS.map(([c, n]) => (
          <button key={c} className={cx("swatch", d.color === c && "on")} style={{ background: c }} aria-label={n} aria-pressed={d.color === c}
            onClick={() => { d.color = c; if (d.tool === "eraser") d.tool = "pen"; const lb = find(d.sel); if (lb) { snapshot(); lb.c = c; } redraw(); }} />
        ))}</div>
        <div className="padgroup">{SIZES.map(([n, w], i) => (
          <button key={n} className={cx("tool", d.size === i && "on")} aria-pressed={d.size === i}
            onClick={() => { d.size = i; const lb = find(d.sel); if (lb) { snapshot(); lb.px = SIZES[i][2]; } redraw(); }}><span className="sz" style={{ height: Math.max(2, w / 2) }} />{n}</button>
        ))}</div>
        <div className="padgroup">
          <button className="tool" disabled={!d.hist.length} onClick={undo}>Undo</button>
          <button className="tool" disabled={!ops.length} onClick={() => { snapshot(); ops.length = 0; d.sel = d.editing = null; redraw(); }}>Clear page</button>
        </div>
      </div>
      <p className="m0 meta padhint">{d.tool === "text" ? "Click anywhere to add a label, type, then press Enter. Drag a label to move it. Click a label once to select it (× removes it), and again to edit it." : d.tool === "arrow" ? "Drag from where the arrow starts to where it points." : d.tool === "eraser" ? "Erases pen strokes and arrows. To remove a label, pick Text, click the label and press ×." : "Draw with your mouse, finger or pen."}</p>
      <div className="pagehead-pad"><b>Page {d.page + 1} of {d.pages.length}</b>{hints[d.page] ? <span>{hints[d.page]}</span> : null}</div>
      <div className={cx("padwrap", "tool-" + d.tool)} ref={wrap}>
        <canvas ref={cv} id="pad" width={W} height={H} aria-label={`Drawing, page ${d.page + 1} of ${d.pages.length}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {labelsOf(ops).map((lb) => (
          <LabelBox key={lb.id} lb={lb} k={k} selected={d.sel === lb.id} editing={d.editing === lb.id}
            onDown={(e) => lDown(e, lb)} onMove={lMove} onUp={lUp} onEdit={() => { d.sel = lb.id; d.editing = lb.id; redraw(); }}
            onDone={(text) => {
              const fresh = !lb.s;
              if (text !== lb.s) { if (!fresh) snapshot(); lb.s = text; }
              if (!text) { const i = ops.indexOf(lb); if (i >= 0) ops.splice(i, 1); if (fresh) d.hist.pop(); }
              d.editing = null; d.sel = null; redraw();
            }}
            onRemove={() => remove(lb.id)} />
        ))}
      </div>
      <div className="pages" role="group" aria-label="Pages">
        <span className="meta">Pages</span>
        {d.pages.map((pg, i) => (
          <button key={i} className={cx("chip pagechip", d.page === i && "on", !pg.length && "empty")} aria-pressed={d.page === i}
            aria-label={`Page ${i + 1}${pg.length ? "" : ", empty"}`} title={hints[i] || undefined} onClick={() => page(i)}>{i + 1}</button>
        ))}
        {d.pages.length < MAX_PAGES ? <button className="chip" aria-label="Add a page" onClick={() => { snapshot(); d.pages.push([]); page(d.pages.length - 1); }}>+ Add page</button> : null}
        {d.pages.length < MAX_PAGES ? (
          <button className="chip" disabled={!ops.length} title="Start the next page from a copy of this one" onClick={() => {
            snapshot();
            const copy = JSON.parse(JSON.stringify(ops)) as Op[]; for (const o of copy) if (o.k === "t") o.id = rid("lb");
            d.pages.splice(d.page + 1, 0, copy); page(d.page + 1);
          }}>Copy this page</button>
        ) : <span className="meta">{MAX_PAGES} pages is the most.</span>}
        {d.pages.length > 1 ? <button className="linkbtn" onClick={() => { snapshot(); d.pages.splice(d.page, 1); page(Math.max(0, d.page - 1)); }}>Delete this page</button> : null}
      </div>
    </div>
  );
}

function LabelBox({ lb, k, selected, editing, onDown, onMove, onUp, onEdit, onDone, onRemove }: {
  lb: Label; k: number; selected: boolean; editing: boolean;
  onDown: (e: any) => void; onMove: (e: any) => void; onUp: () => void; onEdit: () => void; onDone: (text: string) => void; onRemove: () => void;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  // Typing happens in the element itself (it grows as you type); the text is read back once, when you finish.
  useEffect(() => {
    const el = box.current; if (!el || !editing) return;
    el.textContent = lb.s; el.focus({ preventScroll: true });
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
  }, [editing]);
  const finish = () => { if (editing && box.current) onDone((box.current.innerText || "").replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").trim()); };
  const style = { left: lb.x * k, top: lb.y * k, color: lb.c, fontSize: lb.px * k, padding: `${2 * k}px ${4 * k}px`, maxWidth: (LABEL_MAX_W + 8) * k, minWidth: editing ? Math.max(60, 160 * k) : undefined };
  return (
    <div className={cx("padlabel", selected && "sel", editing && "editing")} style={style}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onEdit}>
      <div ref={box} className="padlabel-text" contentEditable={editing} suppressContentEditableWarning role={editing ? "textbox" : undefined}
        aria-label={editing ? "Label text. Enter when you're done." : `Label: ${lb.s}`} data-placeholder="Type a label"
        onBlur={finish}
        onPaste={(e: any) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }}
        onKeyDown={(e: any) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); box.current?.blur(); }
          else if (e.key === "Escape") { e.preventDefault(); if (box.current) box.current.textContent = lb.s; box.current?.blur(); }
        }}>{editing ? null : lb.s}</div>
      {selected && !editing ? <button className="padlabel-x" aria-label="Remove label" onPointerDown={(e: any) => e.stopPropagation()} onClick={onRemove}>×</button> : null}
    </div>
  );
}
