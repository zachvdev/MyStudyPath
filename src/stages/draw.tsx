/* Draw: from memory, on the on-screen pad (see pad.tsx) or on paper with photos. The student
   sees clear bullet points of what to include (never what it looks like); Opus grades against
   a separate checklist. Without image checking the student ticks the checklist themselves. */
import { useRef, useState } from "react";
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import type { Path, Stage } from "../core/types";
import { arr, num, plural, str } from "../core/util";
import { normDraw, type DrawResult } from "../ai/normalize";
import { askJSON } from "../ai/opus";
import { drawPrompt } from "../ai/prompts";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { toast, touch } from "../state/store";
import { ErrorBanner, RubricRow, Verdict, Working } from "../ui/common";
import { cx } from "../ui/dom";
import { sentence } from "../voice/speech";
import { register, type Line } from "./registry";
import { MAX_PAGES, Pad, padFor, padHas, padImages, pageHints } from "./pad";
import { canSee, useOpusCheck } from "./shared";

interface C { prompt: string; steps: string[]; pages: number; mustInclude: string[]; niceToHave: string[]; reference: string }
interface S { attempts?: number; last?: DrawResult; first?: DrawResult }

/* ---------------- photos (also used by the blank page) ---------------- */
export interface Photo { blob: Blob; url: string }
export function imageProblem(f: File): string {
  const im = runtime.images;
  if (!im.max) return "Image reading isn't available here.";
  if (im.types.length && f.type && !im.types.includes(f.type)) return "Use a JPG, PNG, WebP or GIF image.";
  if (im.bytes && f.size > im.bytes) return "This image is too large.";
  return "";
}
export function Photos({ photos, setPhotos, label, max }: { photos: Photo[]; setPhotos: (p: Photo[]) => void; label: string; max: number }) {
  const input = useRef<HTMLInputElement | null>(null), [over, setOver] = useState(false);
  const add = (files: File[]) => {
    const next = photos.slice();
    for (const f of files) {
      const bad = imageProblem(f); if (bad) { toast(bad); continue; }
      if (next.length >= max) { toast(`Up to ${plural(max, "photo")}.`); break; }
      next.push({ blob: f, url: URL.createObjectURL(f) });
    }
    setPhotos(next);
  };
  return (
    <div className="stack-s">
      <div className={cx("drop small", over && "over")} role="button" tabIndex={0} onClick={() => input.current?.click()}
        onKeyDown={(e: any) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e: any) => { e.preventDefault(); setOver(false); add([...(e.dataTransfer?.files || [])]); }}>
        <strong>{photos.length ? "Add another photo" : label}</strong><span className="meta">JPG or PNG, up to {max}</span>
      </div>
      {photos.length ? (
        <div className="thumbs">{photos.map((ph, k) => (
          <div className="thumb" key={ph.url}><img src={ph.url} alt={`Photo ${k + 1}`} />
            <button className="x" aria-label={`Remove photo ${k + 1}`} onClick={() => { URL.revokeObjectURL(ph.url); setPhotos(photos.filter((_, j) => j !== k)); }}>×</button></div>
        ))}</div>
      ) : null}
      <input ref={input} type="file" hidden multiple accept={(runtime.images.types.length ? runtime.images.types : ["image/*"]).join(",")}
        onChange={(e: any) => { add([...e.target.files]); e.target.value = ""; }} />
    </div>
  );
}

/* ---------------- the step ---------------- */
function Result({ r, c }: { r: DrawResult; c: C }) {
  const title = { pass: "Passed", almost: "Almost there", retry: "Not yet", unreadable: "Couldn't read it" }[r.verdict];
  return (
    <Verdict kind={r.verdict} title={title}>
      {r.feedback ? <p className="m0">{r.feedback}</p> : null}
      {r.nextStep && r.verdict !== "pass" ? <p className="m0"><b>Fix first:</b> {r.nextStep}</p> : null}
      {r.verdict !== "unreadable" ? (
        <ul className="rubric">{c.mustInclude.map((m, k) => {
          const n = k + 1, w = r.wrong.find((x) => x.item === n);
          return <RubricRow key={k} mark={w ? "wrong" : r.got.includes(n) ? "got" : "miss"} sub={w ? `You drew: ${w.what}. Should be: ${w.fix}` : undefined}>{m}</RubricRow>;
        })}</ul>
      ) : null}
    </Verdict>
  );
}

function finish(p: Path, st: Stage<C, S>) {
  const s = st.state, c = st.content, first = s.first || s.last;
  const o = first ? first.got.length / c.mustInclude.length : 0.5;
  addEvidence(p, st.concepts, o, WEIGHT.draw, "draw");
  if (s.last && s.last.verdict !== "pass") c.mustInclude.forEach((m, i) => { if (!s.last!.got.includes(i + 1)) addMiss(p, { q: `Your drawing: ${c.prompt}`, a: m, concepts: st.concepts, kind: "point" }); });
  completeStage(p, st, { summary: `drawing ${s.last ? s.last.verdict : "done"} after ${plural(s.attempts || 1, "attempt")}; first try ${Math.round(o * 100)}%`, score: o });
}

/* Drawing steps saved before "steps" and "pages" existed. */
function upgrade(c: C): C {
  if (!Array.isArray(c.steps)) c.steps = [];
  if (!Number.isFinite(c.pages) || c.pages < 1) {
    // "one panel for each of the five stages" -> 5 pages
    const m = (c.prompt || "").match(/\b(two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:stages|panels|phases|pages|steps)\b/i);
    const n = m ? Number(m[1]) || ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(m[1].toLowerCase()) + 2 : 1;
    c.pages = Math.max(1, Math.min(MAX_PAGES, n || 1));
  }
  return c;
}

register<C, S>("draw", {
  norm(c) {
    const mi = arr(c.mustInclude).map(str).filter(Boolean);
    if (!str(c.prompt) || mi.length < 2) return null;
    const steps = arr(c.steps).map(str).filter(Boolean).slice(0, 12);
    // Pages: what Opus asked for, or as many as the steps name ("Page 5: ..."), at least 1.
    const named = Math.max(0, ...steps.map((x) => Number((x.match(/^page\s*(\d+)/i) || [])[1] || 0)));
    return { prompt: str(c.prompt), steps, pages: num(c.pages, 1, MAX_PAGES, Math.max(1, Math.min(named, MAX_PAGES))), mustInclude: mi.slice(0, 14), niceToHave: arr(c.niceToHave).map(str).filter(Boolean).slice(0, 5), reference: str(c.reference) };
  },
  narrate(st) {
    upgrade(st.content);
    const r = st.state.last;
    if (r) return { key: `${st.id}:graded:${r.at}`, lines: [{ text: r.verdict === "pass" ? "Your drawing passed. Great job." : r.verdict === "almost" ? "Almost there. Check the notes and fix the missing parts." : "Not quite yet. Look at the notes, then try again.", say: "verdict" }] };
    const c = st.content, lines: Line[] = [{ text: sentence(c.prompt), say: "prompt" }];
    if (c.steps.length) { lines.push({ text: "Here's what to include." }); c.steps.forEach((x, i) => lines.push({ text: sentence(x), say: "step", i })); }
    lines.push({ text: c.pages > 1 ? `You have ${c.pages} pages to work with. Draw on the pad, or on paper and upload photos.` : "Draw it on the pad, or on paper and upload a photo." });
    return { key: st.id, lines };
  },
  View({ st, p }) {
    const c = upgrade(st.content), s = st.state, ck = useOpusCheck();
    const pad = padFor(st.id, c.pages), [, setDrawn] = useState(0);
    const [tab, setTab] = useState<"draw" | "photo">("draw"), [photos, setPhotos] = useState<Photo[]>([]);
    const [selfMode, setSelfMode] = useState(false), [ticks, setTicks] = useState<Record<number, boolean>>({});
    const maxPhotos = Math.min(runtime.images.max || 0, 5);
    const r = s.last;
    const head = (
      <>
        <div className="prompt" data-say="prompt">{c.prompt}</div>
        {c.steps.length ? (
          <div className="card stack-s drawsteps"><div className="tag">What to include</div>
            <ul className="steplist">{c.steps.map((x, i) => <li key={i} data-say="step">{x}</li>)}</ul></div>
        ) : null}
        <p className="m0 muted">From memory, no notes. Draw here{c.pages > 1 ? `: you start with ${c.pages} pages` : ""}, with labels and arrows, or draw on paper and upload photos.</p>
      </>
    );
    if (r && r.verdict === "pass") return <div className="stack">{head}<Result r={r} c={c} /><div className="row"><button className="btn primary big" onClick={() => finish(p, st)}>Continue</button></div></div>;
    const record = (res: DrawResult) => { s.attempts = (s.attempts || 0) + 1; s.last = res; if (!s.first) s.first = res; touch(p); };
    const check = () => ck.run(async (signal) => {
      const imgs = (tab === "photo" ? photos.map((x) => x.blob) : await padImages(pad, runtime.images.max || 1)).slice(0, runtime.images.max || 1);
      if (!imgs.length) return;
      record(normDraw(await askJSON("draw", drawPrompt(c, imgs.length), { images: imgs, signal, path: p }), c.mustInclude.length));
      if (tab === "photo" && s.last && s.last.verdict !== "pass") { photos.forEach((x) => URL.revokeObjectURL(x.url)); setPhotos([]); }
    });
    const selfDone = () => {
      const got = c.mustInclude.map((_, k) => k + 1).filter((n) => ticks[n - 1]), miss = c.mustInclude.length - got.length;
      record({ verdict: miss === 0 ? "pass" : miss <= 2 ? "almost" : "retry", got, wrong: [], feedback: miss ? "Add the red items to your drawing, then check again." : "You checked off everything.", nextStep: "", at: Date.now(), self: true });
    };
    let area: any;
    if (ck.busy) area = <Working title="Checking your drawing" detail="Usually under a minute." t0={ck.busy.t0} onStop={ck.stop} />;
    else if (!canSee() || selfMode) {
      area = (
        <div className="stack-s">
          <p className="m0"><b>Check it yourself.</b> Tick everything your drawing gets right.</p>
          <ul className="checklist">{c.mustInclude.map((m, k) => (
            <li key={k}><label><input type="checkbox" checked={!!ticks[k]} onChange={(e: any) => setTicks({ ...ticks, [k]: e.target.checked })} /><span>{m}</span></label></li>
          ))}</ul>
          <div className="row"><button className="btn primary" onClick={selfDone}>Done checking</button></div>
        </div>
      );
    } else {
      const ready = tab === "photo" ? photos.length > 0 : padHas(pad);
      area = (
        <div className="stack">
          <div className="tabs" role="tablist">
            <button role="tab" className={tab === "draw" ? "on" : ""} aria-selected={tab === "draw"} onClick={() => setTab("draw")}>Draw here</button>
            <button role="tab" className={tab === "photo" ? "on" : ""} aria-selected={tab === "photo"} onClick={() => setTab("photo")}>Upload photos</button>
          </div>
          {tab === "draw" ? <Pad d={pad} hints={pageHints(c.steps)} onChange={() => setDrawn((n) => n + 1)} />
            : <Photos photos={photos} setPhotos={setPhotos} label="Upload photos of your drawing" max={maxPhotos} />}
          <div className="row"><button className="btn primary big" disabled={!ready} onClick={check}>Check my drawing</button></div>
        </div>
      );
    }
    return (
      <div className="stack">
        {head}
        {r ? <><Result r={r} c={c} />{r.verdict !== "unreadable" ? <p className="m0"><b>Fix it in red</b>, then check again.</p> : null}</> : null}
        <ErrorBanner text={ck.err}><button className="linkbtn" onClick={() => { ck.clear(); setSelfMode(true); }}>Check it myself with a list instead</button></ErrorBanner>
        {area}
        {r && (s.attempts || 0) >= 2 && !ck.busy ? <button className="linkbtn" onClick={() => finish(p, st)}>Move on anyway. The missing parts go to your mistakes list.</button> : null}
      </div>
    );
  },
});
