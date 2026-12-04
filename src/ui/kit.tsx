/* The app's building blocks: cards, stat tiles, empty states, segmented controls, tabs,
   dialogs, menus, rings and mastery bars. Every page is made from these. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { counts } from "../core/model";
import type { Level, Path } from "../core/types";
import { LEVEL_NAME } from "../core/types";
import { cx } from "./dom";
import { IconDots, IconX } from "./icons";

export function Card({ title, icon, action, children, className, sub, id, span }: { title?: any; icon?: any; action?: any; children?: any; className?: string; sub?: any; id?: string; span?: 2 | "full" }) {
  return (
    <section className={cx("card2", className)} id={id} data-span={span} aria-label={typeof title === "string" ? title : undefined}>
      {title ? <header className="card2-h"><div className="card2-t">{icon ? <span className="card2-ic">{icon}</span> : null}<div><h2>{title}</h2>{sub ? <p className="card2-sub">{sub}</p> : null}</div></div>{action ? <div className="card2-a">{action}</div> : null}</header> : null}
      {children}
    </section>
  );
}
/* Masonry: the layout for pages made of independent cards (dashboard, insights, settings).
   Cards keep their order (left to right, top to bottom) but each drops into the highest free
   spot, so a short card never leaves a hole under it. The column count follows the width:
   columns at least `min` wide, at most `max` of them. A card can span two columns
   (data-span="2") or the whole width (data-span="full"); put those first, or where a break
   belongs, since a wide card waits for every column it covers.
   How: a CSS grid with 4px rows. Each card's height is measured (ResizeObserver) and becomes its
   row span, and the browser's own grid placement does the packing. Nothing moves in the DOM, so
   nothing inside a card is re-created when the layout changes (a half-typed question survives). */
const M_ROW = 4;
export function Masonry({ min = 320, max = 3, gap = 18, className, label, children }: { min?: number; max?: number; gap?: number; className?: string; label?: string; children?: any }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver !== "function") return;
    let raf = 0;
    const layout = () => {
      raf = 0;
      const W = el.clientWidth; if (!W) return;
      const cols = Math.max(1, Math.min(max, Math.floor((W + gap) / (min + gap))));
      el.style.setProperty("--m-cols", String(cols));
      const items = Array.from(el.children) as HTMLElement[];
      for (const c of items) { const sp = c.dataset.span; c.style.gridColumn = `span ${sp === "full" ? cols : Math.min(cols, Number(sp) || 1)}`; }
      const hs = items.map((c) => c.getBoundingClientRect().height);   // one layout pass, after the widths settle
      items.forEach((c, i) => { c.style.gridRowEnd = `span ${Math.max(1, Math.ceil((hs[i] + gap) / M_ROW))}`; });
      el.classList.add("on");
    };
    // Re-measure on the next frame when anything resizes (charts drawing, text wrapping, the
    // sidebar folding); a frame later rather than inside the observer avoids resize loops.
    const later = () => { if (!raf) raf = requestAnimationFrame(layout); };
    const ro = new ResizeObserver(later);
    const watch = () => { ro.disconnect(); ro.observe(el); for (const c of Array.from(el.children)) ro.observe(c); };
    const mo = new MutationObserver(() => { watch(); later(); });
    mo.observe(el, { childList: true });
    watch(); layout();
    return () => { ro.disconnect(); mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [min, max, gap]);
  return <div ref={ref} className={cx("masonry", className)} style={{ ["--m-gap" as any]: `${gap}px` }} role={label ? "region" : undefined} aria-label={label}>{children}</div>;
}

/* A headline number: label, value, optional change versus a named period, optional footnote. */
export function Stat({ label, value, unit, delta, good = true, foot, icon }: { label: string; value: any; unit?: string; delta?: number | null; good?: boolean; foot?: any; icon?: any }) {
  const up = delta != null && delta > 0, down = delta != null && delta < 0;
  const tone = delta == null || delta === 0 ? "" : (up === good) ? "pos" : "neg";
  return (
    <div className="stat">
      <div className="stat-l">{icon ? <span className="stat-ic">{icon}</span> : null}{label}</div>
      <div className="stat-v">{value}{unit ? <span className="stat-u">{unit}</span> : null}</div>
      <div className="stat-f">
        {delta != null ? <span className={cx("delta", tone)}>{up ? "▲" : down ? "▼" : "•"} {Math.abs(delta)}%</span> : null}
        {foot ? <span className="meta">{foot}</span> : null}
      </div>
    </div>
  );
}
export function Empty({ icon, title, text, action }: { icon?: any; title: string; text?: any; action?: any }) {
  return <div className="empty">{icon ? <span className="empty-ic">{icon}</span> : null}<b>{title}</b>{text ? <p className="m0 meta">{text}</p> : null}{action ? <div className="row center">{action}</div> : null}</div>;
}
export function Seg<T extends string | number>({ value, options, onChange, label, small }: { value: T; options: { id: T; name: string; title?: string }[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div className={cx("seg", small && "sm")} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={value === o.id} title={o.title} className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>{o.name}</button>
      ))}
    </div>
  );
}
export function Tabs<T extends string>({ value, tabs, onChange, label }: { value: T; tabs: { id: T; name: string; icon?: any; badge?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tabs2" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? "on" : ""} onClick={() => onChange(t.id)}>
          {t.icon}{t.name}{t.badge ? <span className="badge">{t.badge > 99 ? "99+" : t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}
export function Field({ label, hint, children, id }: { label: string; hint?: any; children: any; id?: string }) {
  return <label className="field" htmlFor={id}><span className="field-l">{label}</span>{children}{hint ? <span className="field-h">{hint}</span> : null}</label>;
}

/* A dialog: focus moves in, Escape and the backdrop close it, focus goes back after. */
export function Modal({ title, onClose, children, foot, wide, label }: { title: string; onClose: () => void; children: any; foot?: any; wide?: boolean; label?: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=hidden]), textarea, select, button.primary, button");
    first?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); back?.focus?.(); };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e: any) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx("modal", wide && "wide")} role="dialog" aria-modal="true" aria-label={label || title} ref={box}>
        <header className="modal-h"><h2>{title}</h2><button className="iconbtn ghost" aria-label="Close" onClick={onClose}><IconX /></button></header>
        <div className="modal-b">{children}</div>
        {foot ? <footer className="modal-f">{foot}</footer> : null}
      </div>
    </div>
  );
}
export function Confirm({ title, text, yes, danger, onYes, onClose }: { title: string; text: any; yes: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} foot={<><button className="btn ghost" data-autofocus onClick={onClose}>Cancel</button><button className={danger ? "btn danger" : "btn primary"} onClick={() => { onYes(); onClose(); }}>{yes}</button></>}>
      <p className="m0">{text}</p>
    </Modal>
  );
}

/* A ⋯ menu. Items with run: null are separators. */
export interface MenuItem { label: string; run: (() => void) | null; icon?: any; danger?: boolean; disabled?: boolean }
/* A "⋯" menu. The list floats over the page (in <body>, fixed to the window), so no card's
   rounded, clipped edges can cut it off, and focusing its first item can't scroll the card it
   came from. It lines up with the button's right edge, opens upward when there's no room below,
   and follows its button when the page scrolls (closing once the button is out of sight). */
export function Menu({ items, label, icon, className }: { items: MenuItem[]; label: string; icon?: any; className?: string }) {
  const [open, setOpen] = useState(false), [pos, setPos] = useState<{ top: number; left: number; maxH?: number } | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null), pop = useRef<HTMLDivElement | null>(null), id = useId();
  const trigger = () => wrap.current?.querySelector<HTMLElement>("button");
  // Below the button if it fits, else above if it fits, else on the roomier side, scrolling within it.
  const place = () => {
    const b = trigger()?.getBoundingClientRect(), m = pop.current;
    if (!b || !m) return;
    if (b.bottom < 0 || b.top > innerHeight) { setOpen(false); return; }   // its button scrolled away
    const w = m.offsetWidth, h = m.scrollHeight, pad = 8, gap = 4;
    const below = innerHeight - pad - (b.bottom + gap), above = b.top - gap - pad;
    const left = Math.max(pad, Math.min(b.right - w, innerWidth - pad - w));
    if (h <= below) setPos({ top: b.bottom + gap, left });
    else if (h <= above) setPos({ top: b.top - gap - h, left });
    else if (below >= above) setPos({ top: b.bottom + gap, left, maxH: below });
    else setPos({ top: pad, left, maxH: above });
  };
  useLayoutEffect(() => { if (open) place(); else setPos(null); }, [open]);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { const t = e.target as Node; if (!wrap.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger()?.focus(); } };
    // The page moving (scroll, resize) carries the menu along with its button.
    let raf = 0;
    const follow = (e: Event) => { const t = e.target; if (t instanceof Node && pop.current?.contains(t)) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    window.addEventListener("scroll", follow, true); window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow);
    };
  }, [open]);
  // Once it's placed (and visible), the first item takes focus, without scrolling anything.
  useEffect(() => { if (open && pos) pop.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); }, [open, !!pos]);
  const move = (e: any) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const bs = [...(pop.current?.querySelectorAll<HTMLElement>("button") || [])], i = bs.indexOf(document.activeElement as HTMLElement);
    bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length]?.focus({ preventScroll: true });
  };
  return (
    <div className={cx("menu", className)} ref={wrap}>
      <button className="iconbtn ghost" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={(e: any) => { e.stopPropagation(); setOpen(!open); }}>{icon || <IconDots />}</button>
      {open ? createPortal(
        <div ref={pop} id={id} className="menu-pop floating" role="menu" aria-label={label} onKeyDown={move} onClick={(e: any) => e.stopPropagation()}
          style={{ top: pos ? pos.top : 0, left: pos ? pos.left : 0, visibility: pos ? "visible" : "hidden", ...(pos && pos.maxH ? { maxHeight: pos.maxH, overflowY: "auto" } : {}) }}>
          {items.map((it, i) => it.run ? (
            <button key={i} role="menuitem" className={it.danger ? "danger" : ""} disabled={it.disabled} onClick={(e: any) => { e.stopPropagation(); setOpen(false); trigger()?.focus({ preventScroll: true }); it.run!(); }}>{it.icon}{it.label}</button>
          ) : <hr key={i} />)}
        </div>, document.body) : null}
    </div>
  );
}

/* A progress ring with the number in the middle. */
export function Ring({ value, size = 64, stroke = 7, label, children, tone }: { value: number; size?: number; stroke?: number; label: string; children?: any; tone?: string }) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value || 0));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} />
        {v > 0 ? <circle cx={size / 2} cy={size / 2} r={r} className={cx("ring-fill", tone)} strokeWidth={stroke} strokeDasharray={`${C * v} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /> : null}
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}
/* The four mastery levels as one thin segmented bar. */
const ORDER: Level[] = ["solid", "learning", "shaky", "new"];
export function LevelBar({ p, thin }: { p: Path; thin?: boolean }) {
  const c = counts(p), n = p.map.concepts.length || 1;
  const label = ORDER.map((k) => `${LEVEL_NAME[k]} ${c[k]}`).join(", ");
  return <div className={cx("lvbar", thin && "thin")} role="img" aria-label={label} title={label}>{ORDER.filter((k) => c[k]).map((k) => <i key={k} className={k} style={{ width: `${(c[k] / n) * 100}%` }} />)}</div>;
}
export function LevelKey() {
  return <div className="lvkey">{ORDER.map((k) => <span key={k}><i className={k} />{LEVEL_NAME[k]}</span>)}</div>;
}
export const LevelPill = ({ level }: { level: Level }) => <span className={cx("lv", level)}>{LEVEL_NAME[level]}</span>;

/* Watches an element's size (charts draw at real pixel size). */
export function useSize<T extends HTMLElement>(): [{ current: T | null }, { w: number; h: number }] {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); setSize((s) => (Math.abs(s.w - r.width) > 0.5 || Math.abs(s.h - r.height) > 0.5 ? { w: r.width, h: r.height } : s)); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}
export const ColorDot = ({ color, size = 10 }: { color: string; size?: number }) => <i className="cdot" style={{ background: color, width: size, height: size }} aria-hidden="true" />;
