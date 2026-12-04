/* An Opus-made visual in a sandboxed frame (scripts only: no access to the app, the
   student's data or the network). It sits in the page like any other element, sized
   to the height Opus chose and scaled to the pane's width; React keeps it mounted, so
   re-renders never reset a model the student is playing with. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Path, Stage } from "../core/types";
import { queueVisual, retryVisual, visOf } from "../ai/visuals";
import { runtime } from "../runtime/claude";
import { Spinner } from "./common";
import { VIEW_SCRIPT, setView, viewKey } from "../ai/vistext";

const TOKENS = ["ink", "muted", "surface", "bg", "line", "accent", "accent-soft", "on-accent", "good", "good-soft", "warn", "warn-soft", "bad", "bad-soft"];
function themeCss(): string {
  const cs = getComputedStyle(document.documentElement);
  return TOKENS.map((n) => `--${n}:${cs.getPropertyValue("--" + n).trim()};`).join("") + `color-scheme:${cs.colorScheme || "light"};`;
}
/* The frame also reports how tall its content is, so a model that runs a little past the height
   Opus picked grows to fit instead of scrolling inside the page.
   A wheel scroll the frame can't use itself goes to the step pane, exactly once: the frame
   cancels the browser's own hand-off (which is unreliable from a frame) and asks the page to
   scroll instead. Touch scrolling is left to the browser, which hands it to the page natively. */
const PASS_SCROLL = `(function(){function room(el,dy){return el.scrollHeight>el.clientHeight+1&&(dy<0?el.scrollTop>0:el.scrollTop+el.clientHeight<el.scrollHeight-1);}function can(t,dy){for(var el=t;el&&el.nodeType===1&&el!==document.body&&el!==document.documentElement;el=el.parentElement){if(/(auto|scroll)/.test(getComputedStyle(el).overflowY)&&room(el,dy))return true;}var se=document.scrollingElement;return !!se&&room(se,dy);}addEventListener("wheel",function(e){if(e.ctrlKey||!e.deltaY||can(e.target,e.deltaY))return;e.preventDefault();parent.postMessage({mspScroll:[e.deltaY,e.deltaMode]},"*");},{passive:false});function size(){parent.postMessage({mspHeight:Math.ceil(document.body.scrollHeight)},"*");}addEventListener("DOMContentLoaded",function(){size();if(window.ResizeObserver)new ResizeObserver(size).observe(document.body);});addEventListener("load",size);})();`;
function visDoc(html: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap"><style>:root{${themeCss()}}*{box-sizing:border-box}html{overflow:auto;background:var(--surface)}body{margin:0;background:var(--surface);color:var(--ink);font-family:"Atkinson Hyperlegible",system-ui,sans-serif;font-size:16px;line-height:1.4}button{font:inherit;font-weight:700;min-height:40px;padding:6px 14px;border-radius:10px;border:2px solid var(--ink);background:var(--surface);color:var(--ink);cursor:pointer}button:hover{background:var(--accent-soft)}svg{display:block;max-width:100%}input[type=range]{accent-color:var(--accent)}</style><script>${PASS_SCROLL}<\/script><script>${VIEW_SCRIPT}<\/script></head><body>${html}</body></html>`;
}

/* One listener for every frame: scroll the pane the frame sits in. */
let listening = false;
function listen() {
  if (listening) return; listening = true;
  window.addEventListener("message", (e) => {
    const d = e.data; if (!d || !Array.isArray(d.mspScroll)) return;
    const frame = [...document.querySelectorAll<HTMLIFrameElement>("iframe.vis")].find((f) => f.contentWindow === e.source);
    if (!frame) return;
    const dy = Number(d.mspScroll[0]), mode = Number(d.mspScroll[1]);
    let el: HTMLElement | null = frame.parentElement;
    while (el && !(el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    const target: HTMLElement = el || (document.scrollingElement as HTMLElement);
    if (Number.isFinite(dy)) target.scrollTop += dy * (mode === 1 ? 40 : mode === 2 ? target.clientHeight : 1);
  });
}

export function Visual({ p, st, i, request }: { p: Path; st: Stage; i: number; request: string }) {
  const v = visOf(st, i);
  useEffect(() => { if (!v) queueVisual(p, st, i, request); }, [v, st.id, i]);
  useEffect(listen, []);
  const doc = useMemo(() => (v && v.html ? visDoc(v.html) : ""), [v && v.html]);
  // Drawn at 800 px wide, then scaled to the box, so a model looks the same on every screen.
  const box = useRef<HTMLDivElement | null>(null), frame = useRef<HTMLIFrameElement | null>(null);
  const [scale, setScale] = useState(1), [fit, setFit] = useState(0);
  // Grow to fit the content (never shrink, and at most 1.6 times the planned height).
  useEffect(() => {
    const got = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow || !e.data) return;
      if (e.data.mspView) { setView(viewKey(st.id, i), e.data.mspView); return; }   // for the chat
      if (typeof e.data.mspHeight !== "number") return;
      const want = v && v.height ? Math.min(e.data.mspHeight, Math.round(v.height * 1.6), 1100) : 0;
      setFit((f) => (want > f ? want : f));
    };
    window.addEventListener("message", got);
    return () => window.removeEventListener("message", got);
  }, [doc]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setScale(el.clientWidth / 800 || 1);
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [!!doc]);
  if (!request) return null;
  if (v && v.html) {
    const h = Math.max(v.height || 440, fit);
    return (
      <div className="vis-box" ref={box} style={{ aspectRatio: `800 / ${h}` }}>
        <iframe ref={frame} className="vis" sandbox="allow-scripts" title={`Interactive visual: ${request}`} srcDoc={doc} style={{ height: h, transform: `scale(${scale})` }} />
      </div>
    );
  }
  if (v && v.err) return <div className="vis-wait"><span className="meta">Couldn't draw this visual.</span><button className="linkbtn" onClick={() => retryVisual(p, st, i)}>Try again</button></div>;
  if (runtime.status !== "ok") return null;
  return <div className="vis-wait" role="status"><Spinner small /><span className="meta">Drawing a visual for this. Keep reading; it appears here when it's ready.</span></div>;
}
