/* Charts, drawn as SVG at their real pixel size (a ResizeObserver redraws them).
   Thin marks, rounded data ends on a square baseline, hairline grids, a 2px surface gap
   between stacked segments, and a hover/focus tooltip on every chart. Colours come from
   CSS variables, so both themes work. Values are always numbers we computed. */
import { useLayoutEffect, useRef, useState } from "react";
import { useSize } from "./kit";
import { cx } from "./dom";

export interface Ser { name: string; color: string; values: (number | null)[] }
const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
};
const ticks = (max: number, n = 4) => Array.from({ length: n + 1 }, (_, i) => (max / n) * i);
const roundTop = (x: number, y: number, w: number, h: number, r: number) => {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: any }) {
  const left = Math.max(4, Math.min(x + 12, w - 196));
  return <div className="ctip" style={{ left, top: Math.max(0, y - 10) }} role="status">{children}</div>;
}

/* Stacked columns over categories (days, hours, weeks). */
export function Columns({ labels, series, height = 220, fmt = (v) => String(Math.round(v)), every = 1, unit = "", label, total = true, int }:
  { labels: string[]; series: Ser[]; height?: number; fmt?: (v: number) => string; every?: number; unit?: string; label: string; total?: boolean; int?: boolean }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const n = labels.length, padL = 36, padB = 24, padT = 8, H = height, iw = Math.max(0, w - padL - 4), ih = H - padB - padT;
  const sums = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0));
  // Counts get whole-number ticks: at least 0 to 4, in steps that divide evenly.
  const raw = Math.max(...sums, 0), max = int ? Math.max(4, Math.ceil(raw / 4) * 4) : niceMax(raw), band = n ? iw / n : 0, bw = Math.max(2, Math.min(24, band * 0.62));
  const skip = w < 520 ? Math.max(every, Math.ceil(n / 7)) : every;
  return (
    <div className="fig" ref={ref} style={{ height: H }} onMouseLeave={() => setHi(null)}>
      {w > 0 ? (
        <svg width={w} height={H} role="img" aria-label={label}>
          {ticks(max).map((t, i) => { const y = padT + ih - (t / max) * ih; return <g key={i}><line x1={padL} x2={w - 4} y1={y} y2={y} className={i ? "grid" : "axis"} />{w >= 360 || i % 2 === 0 ? <text x={padL - 6} y={y + 4} textAnchor="end" className="tick">{fmt(t)}</text> : null}</g>; })}
          {labels.map((l, i) => {
            const x = padL + band * i + (band - bw) / 2;
            let acc = 0;
            const segs = series.map((s, k) => {
              const v = s.values[i] || 0; if (v <= 0) return null;
              const h = (v / max) * ih, y = padT + ih - ((acc + v) / max) * ih; acc += v;
              const top = series.slice(k + 1).every((z) => !(z.values[i] || 0));
              const gap = acc - v > 0 ? 2 : 0;   // a surface gap between stacked segments
              return <path key={k} d={top ? roundTop(x, y, bw, Math.max(0, h - gap), 3) : `M${x},${y}h${bw}v${Math.max(0, h - gap)}h${-bw}Z`} style={{ fill: s.color }} />;
            });
            return (
              <g key={i} className={cx("colg", hi === i && "hi", hi != null && hi !== i && "dim")}>
                {segs}
                <rect x={padL + band * i} y={padT} width={band} height={ih} className="hit" tabIndex={0} aria-label={`${l}: ${fmt(sums[i])}${unit}`}
                  onMouseEnter={() => setHi(i)} onFocus={() => setHi(i)} onBlur={() => setHi(null)} />
                {i % skip === 0 ? <text x={padL + band * i + band / 2} y={H - 6} textAnchor="middle" className="tick">{l}</text> : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      {hi != null && w > 0 ? (
        <Tip x={padL + band * hi + band / 2} y={padT + ih - (sums[hi] / max) * ih} w={w}>
          <b>{labels[hi]}</b>
          {series.filter((s) => (s.values[hi] || 0) > 0).map((s) => <div key={s.name} className="ctip-r"><i style={{ background: s.color }} />{s.name}<span>{fmt(s.values[hi] || 0)}{unit}</span></div>)}
          {total && series.length > 1 ? <div className="ctip-r tot">Total<span>{fmt(sums[hi])}{unit}</span></div> : null}
          {!sums[hi] ? <div className="meta">Nothing logged</div> : null}
        </Tip>
      ) : null}
    </div>
  );
}

/* Lines over categories. Null values leave a gap. */
export function Lines({ labels, series, height = 220, min = 0, max: fixedMax, fmt = (v) => String(Math.round(v)), every = 1, label, area }:
  { labels: string[]; series: Ser[]; height?: number; min?: number; max?: number; fmt?: (v: number) => string; every?: number; label: string; area?: boolean }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const n = labels.length, padL = 40, padB = 24, padT = 10, H = height, iw = Math.max(0, w - padL - 10), ih = H - padB - padT;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const max = fixedMax != null ? fixedMax : niceMax(Math.max(...all, min + 1));
  const X = (i: number) => padL + (n <= 1 ? iw / 2 : (iw * i) / (n - 1)), Y = (v: number) => padT + ih - ((v - min) / (max - min)) * ih;
  const skip = w < 520 ? Math.max(every, Math.ceil(n / 6)) : every;
  const move = (e: any) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect(), x = e.clientX - r.left;
    const i = Math.round(((x - padL) / Math.max(1, iw)) * (n - 1));
    setHi(Math.max(0, Math.min(n - 1, i)));
  };
  return (
    <div className="fig" ref={ref} style={{ height: H }} onMouseLeave={() => setHi(null)}>
      {w > 0 ? (
        <svg width={w} height={H} role="img" aria-label={label} onMouseMove={move} tabIndex={0}
          onKeyDown={(e: any) => { if (e.key === "ArrowRight") setHi((h) => Math.min(n - 1, (h ?? -1) + 1)); if (e.key === "ArrowLeft") setHi((h) => Math.max(0, (h ?? n) - 1)); }} onBlur={() => setHi(null)}>
          {ticks(max - min).map((t, i) => { const y = Y(min + t); return <g key={i}><line x1={padL} x2={w - 10} y1={y} y2={y} className={i ? "grid" : "axis"} /><text x={padL - 6} y={y + 4} textAnchor="end" className="tick">{fmt(min + t)}</text></g>; })}
          {labels.map((l, i) => (i % skip === 0 ? <text key={i} x={X(i)} y={H - 6} textAnchor="middle" className="tick">{l}</text> : null))}
          {series.map((s, k) => {
            const segs: string[] = []; let cur = "";
            s.values.forEach((v, i) => { if (v == null) { if (cur) segs.push(cur); cur = ""; return; } cur += `${cur ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; });
            if (cur) segs.push(cur);
            const pts = s.values.map((v, i) => (v == null ? null : [X(i), Y(v)] as const)).filter(Boolean) as (readonly [number, number])[];
            const lastPt = pts[pts.length - 1];
            return (
              <g key={k}>
                {area && segs.map((d, j) => { const xs = d.match(/[ML]([\d.]+),/g)!.map((m) => Number(m.slice(1, -1))); return <path key={"a" + j} d={`${d}L${xs[xs.length - 1]},${Y(min)}L${xs[0]},${Y(min)}Z`} className="area" style={{ fill: s.color }} />; })}
                {segs.map((d, j) => <path key={j} d={d} className="line" style={{ stroke: s.color }} />)}
                {pts.length === 1 || (pts.length && segs.length > 1) ? pts.map((pt, j) => <circle key={"p" + j} cx={pt[0]} cy={pt[1]} r={3.5} className="dot" style={{ fill: s.color }} />) : null}
                {lastPt ? <circle cx={lastPt[0]} cy={lastPt[1]} r={4.5} className="dot" style={{ fill: s.color }} /> : null}
              </g>
            );
          })}
          {hi != null ? <line x1={X(hi)} x2={X(hi)} y1={padT} y2={padT + ih} className="cross" /> : null}
          {hi != null ? series.map((s, k) => (s.values[hi] == null ? null : <circle key={k} cx={X(hi)} cy={Y(s.values[hi] as number)} r={5} className="dot" style={{ fill: s.color }} />)) : null}
        </svg>
      ) : null}
      {hi != null && w > 0 ? (
        <Tip x={X(hi)} y={padT + 10} w={w}>
          <b>{labels[hi]}</b>
          {series.map((s) => <div key={s.name} className="ctip-r"><i style={{ background: s.color }} />{s.name}<span>{s.values[hi] == null ? "–" : fmt(s.values[hi] as number)}</span></div>)}
        </Tip>
      ) : null}
    </div>
  );
}

/* A year-style calendar heatmap: weeks as columns, Monday to Sunday as rows. */
export function Heat({ cells, label, fmt }: { cells: { k: string; v: number; title: string }[]; label: string; fmt: (v: number) => string }) {
  const [hi, setHi] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  // On narrow screens the grid scrolls: start at the most recent weeks.
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const end = () => { el.scrollLeft = el.scrollWidth; };
    end();
    const ro = new ResizeObserver(end); ro.observe(el);
    return () => ro.disconnect();
  }, [cells.length]);
  const max = Math.max(1, ...cells.map((c) => c.v));
  const lvl = (v: number) => (v <= 0 ? 0 : v < max * 0.25 ? 1 : v < max * 0.5 ? 2 : v < max * 0.75 ? 3 : 4);
  const first = cells.length ? (new Date(cells[0].k + "T00:00").getDay() + 6) % 7 : 0;
  return (
    <div className="heat-wrap" ref={wrap}>
      <div className="heat" role="img" aria-label={label} onMouseLeave={() => setHi(null)}>
        {Array.from({ length: first }, (_, i) => <span key={"pad" + i} className="hc pad" />)}
        {cells.map((c, i) => <span key={c.k} className={cx("hc", `l${lvl(c.v)}`, hi === i && "hi")} title={`${c.title}: ${fmt(c.v)}`} onMouseEnter={() => setHi(i)} />)}
      </div>
      <div className="heat-foot"><span className="meta">{hi != null ? `${cells[hi].title}: ${fmt(cells[hi].v)}` : "Less"}</span>{hi == null ? <span className="heat-key">{[0, 1, 2, 3, 4].map((l) => <span key={l} className={`hc l${l}`} />)}<span className="meta">More</span></span> : null}</div>
    </div>
  );
}

/* Ranked horizontal bars in HTML (labels never collide). */
export function HBars({ rows, fmt, label }: { rows: { name: string; v: number; color?: string; sub?: string }[]; fmt: (v: number) => string; label: string }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.v));
  return (
    <ul className="hbars" aria-label={label}>
      {rows.map((r, i) => (
        <li key={i}><span className="hb-n">{r.name}{r.sub ? <span className="meta"> · {r.sub}</span> : null}</span><span className="hb-t"><i style={{ width: `${(r.v / max) * 100}%`, ...(r.color ? { background: r.color } : {}) }} /></span><b className="tnum">{fmt(r.v)}</b></li>
      ))}
    </ul>
  );
}

/* A tiny trend line (no axes) for stat tiles. */
export function Spark({ values, label }: { values: number[]; label: string }) {
  const W = 96, H = 28, max = Math.max(1e-9, ...values), n = values.length;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((W - 4) * i) / Math.max(1, n - 1) + 2},${H - 3 - (v / max) * (H - 6)}`).join("");
  return <svg className="spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}><path d={d} /></svg>;
}
