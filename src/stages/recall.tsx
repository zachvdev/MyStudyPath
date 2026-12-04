/* Blank page (free recall, typed or a photo of paper), Fix mistakes ("Answer is ___
   because ___"), and Break. */
import { cardFromMiss } from "../core/cardsync";
import { useEffect, useState } from "react";
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss, fixReady, openMisses } from "../core/path";
import { pretty } from "../core/answers";
import type { Miss, Path, Stage } from "../core/types";
import { MIN, arr, num, obj, str } from "../core/util";
import { normBlank, type BlankResult } from "../ai/normalize";
import { askJSON } from "../ai/opus";
import { blankPrompt, fixPrompt, focusPrompt, hintPrompt } from "../ai/prompts";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { Bar, Countdown, ErrorBanner, Note, RubricRow, Verdict, Working } from "../ui/common";
import { toTop } from "../ui/dom";
import { breakLine } from "../voice/voice";
import { listOr, sentence } from "../voice/speech";
import { MicButton } from "../ui/parts/Mic";
import { joinSpoken } from "../voice/dictate";
import { register } from "./registry";
import { Photos, type Photo } from "./draw";
import { canAsk, canSee, credit, useOpusCheck } from "./shared";

/* ---------------- blank page ---------------- */
interface Heading { name: string; points: string[]; concepts: string[] }
interface BlC { headings: Heading[] }
interface BlS { texts?: Record<number, string>; result?: BlankResult | null; acked?: boolean }

function BlankResultView({ st, p }: { st: Stage<BlC, BlS>; p: Path }) {
  const c = st.content, s = st.state, r = s.result as BlankResult;
  let got = 0, total = 0;
  for (const [i, h] of c.headings.entries()) { total += h.points.length; got += r.self ? 0 : (r.headings[i] || { got: [] }).got.length; }
  const done = () => {
    c.headings.forEach((h, i) => {
      if (r.self) return;
      const hr = r.headings[i] || { got: [] };
      addEvidence(p, credit(h.concepts, st), hr.got.length / h.points.length, WEIGHT.blank, "blank");
      h.points.forEach((pt, j) => { if (!hr.got.includes(j + 1)) addMiss(p, { q: `Your blank page, under "${h.name}"`, a: pt, concepts: h.concepts, kind: "point" }); });
    });
    if (!r.self) r.errors.forEach((e) => addMiss(p, { q: `On your blank page`, a: e.correct, yours: e.said, concepts: st.concepts }));
    completeStage(p, st, { summary: r.self ? "blank page, self-checked" : `blank page ${got}/${total} points`, score: r.self ? null : got / Math.max(1, total) });
  };
  return (
    <div className="stack">
      {r.self ? <Note>Compare each point with what you wrote. Add anything you missed to your page in red.</Note> : (
        <Verdict kind={got === total ? "pass" : got / Math.max(total, 1) >= 0.6 ? "almost" : "retry"} title={`${got} of ${total} points`}>
          {r.feedback ? <p className="m0">{r.feedback}</p> : null}
          {got < total ? <p className="m0"><b>Copy every red point onto your page in red.</b></p> : null}
        </Verdict>
      )}
      {c.headings.map((h, i) => {
        const hr = r.self ? { got: [] as number[] } : r.headings[i] || { got: [] };
        return (
          <div className="topicres" key={i}>
            <div className="row between"><h3 className="h3">{h.name}</h3>{r.self ? null : <span className="meta tnum">{hr.got.length} of {h.points.length}</span>}</div>
            <ul className="rubric">{h.points.map((k, j) => <RubricRow key={j} mark={hr.got.includes(j + 1) ? "got" : r.self ? "info" : "miss"}>{k}</RubricRow>)}</ul>
          </div>
        );
      })}
      {r.errors.length ? <div className="stack-s"><div className="tag">Corrections</div><ul className="rubric">{r.errors.map((e, i) => <RubricRow key={i} mark="wrong" sub={`Correct: ${e.correct}`}>You wrote: {e.said}</RubricRow>)}</ul></div> : null}
      <label className="ack"><input type="checkbox" checked={!!s.acked} onChange={(e: any) => { s.acked = e.target.checked; touch(p); }} /> I added the missing points to my page</label>
      <div className="row"><button className="btn primary big" disabled={!s.acked} onClick={done}>Continue</button><button className="linkbtn" onClick={() => { s.result = null; s.acked = false; touch(p); toTop(); }}>Write it again</button></div>
    </div>
  );
}

register<BlC, BlS>("blank", {
  norm(c, { ids }) {
    const headings = arr(c.headings).map((x) => { const h = obj(x); return { name: str(h.name), points: arr(h.points).map(str).filter(Boolean).slice(0, 10), concepts: arr(h.concepts).map(str).filter((id) => ids.has(id)) }; }).filter((h) => h.name && h.points.length);
    return headings.length ? { headings: headings.slice(0, 6), _c: headings.flatMap((h) => h.concepts) } : null;
  },
  narrate(st) {
    const r = st.state.result;
    if (r) return { key: st.id + ":graded:" + r.at, lines: [{ text: r.feedback ? sentence(r.feedback) : "Here's how you did.", say: "verdict" }] };
    return { key: st.id, lines: [{ text: `Close your notes. Write everything you remember about ${listOr(st.content.headings.map((h) => h.name))}.`, say: "prompt" }] };
  },
  View({ st, p }) {
    const c = st.content, s = st.state, texts = (s.texts ||= {}), ck = useOpusCheck();
    const [mode, setMode] = useState<"type" | "photo">("type"), [photos, setPhotos] = useState<Photo[]>([]);
    if (ck.busy) return <Working title="Checking your page" detail="Usually under a minute." t0={ck.busy.t0} onStop={ck.stop} />;
    if (s.result) return <BlankResultView st={st} p={p} />;
    const photo = mode === "photo" && canSee();
    const ready = photo ? photos.length > 0 : Object.values(texts).join(" ").trim().length >= 15;
    const self = () => { s.result = { self: true, headings: {}, errors: [], feedback: "", at: Date.now() }; s.acked = false; ck.clear(); touch(p); };
    const check = () => ck.run(async (signal) => {
      const images = photo ? photos.map((x) => x.blob).slice(0, runtime.images.max) : [];
      s.result = normBlank(await askJSON("blank", blankPrompt(c.headings, c.headings.map((_, i) => texts[i] || ""), images.length), { images, signal, path: p }), c.headings);
      s.acked = false; touch(p);
    });
    return (
      <div className="stack">
        <p className="lead m0" data-say="prompt">Close every tab and notebook first. Then write.</p>
        {canSee() ? (
          <div className="tabs" role="tablist">
            <button role="tab" className={mode === "type" ? "on" : ""} aria-selected={mode === "type"} onClick={() => setMode("type")}>Type it</button>
            <button role="tab" className={mode === "photo" ? "on" : ""} aria-selected={mode === "photo"} onClick={() => setMode("photo")}>Upload a photo</button>
          </div>
        ) : null}
        {photo ? (
          <>
            <p className="m0">On paper, write these headings and everything you remember under each: <b>{c.headings.map((h) => h.name).join(", ")}</b>.</p>
            <Photos photos={photos} setPhotos={setPhotos} label="Upload a photo of your page" max={Math.min(runtime.images.max || 0, 5)} />
          </>
        ) : c.headings.map((h, i) => (
          <div key={i}><label className="lbl" htmlFor={`bl-${i}`}>{h.name}</label>
            <textarea id={`bl-${i}`} rows={4} placeholder="Everything you remember. Short bullets are fine." value={texts[i] || ""} onChange={(e: any) => { texts[i] = e.target.value; touch(p); }} />
            <MicButton id={`bl-${i}`} className="mic-under" label={`Say what you remember about ${h.name}`} onText={(t) => { texts[i] = joinSpoken(texts[i] || "", t); touch(p); }} /></div>
        ))}
        <ErrorBanner text={ck.err}><button className="linkbtn" onClick={self}>Show me the answer key instead</button></ErrorBanner>
        <div className="row">{canAsk() ? <button className="btn primary big" disabled={!ready} onClick={check}>Check my page</button> : <button className="btn primary big" onClick={self}>Show me the answer key</button>}</div>
      </div>
    );
  },
});

/* ---------------- fix mistakes ----------------
   One mistake at a time: the question, what they answered, and the right answer (never the
   explanation). They explain WHY it's right in their own words; a hint is there if they're stuck.
   Opus checks it and only then shows its own explanation to compare. Misses they can't explain
   yet stay on the list and come back later. Pre-quiz misses wait until they've been taught (fixReady).
   If they say they never learned it, the check teaches it instead of marking it wrong ("unseen"). */
interface FixFb { ok: boolean; feedback: string; self?: boolean; unseen?: boolean }
interface FxS { ids?: string[]; i?: number; texts?: Record<string, string>; fb?: Record<string, FixFb>; hints?: Record<string, string>; finished?: boolean }
const FIX_MAX = 6;
/* Mistakes saved before "kind" existed: tell a left-out point from a wrong answer. */
const kindOf = (m: Miss): "answer" | "point" => m.kind || (/^Your drawing:|what did you leave out\?$/.test(m.q) || (!m.why && /\b(in your own words|explain|describe)\b/i.test(m.q)) ? "point" : "answer");
const fixItems = (p: Path, st: Stage<{}, FxS>): Miss[] => {
  const s = st.state;
  if (!s.ids) s.ids = openMisses(p).slice(-FIX_MAX).reverse().map((m) => m.id);
  // A list made before pre-quiz misses waited drops the ones not taught yet (unless already answered here).
  const fb = s.fb || {};
  return s.ids.map((id) => p.misses.find((m) => m.id === id)).filter((m): m is Miss => !!m && (!!fb[m.id] || fixReady(p, m)));
};
const ask = (m: Miss) => ({ q: m.q, a: pretty(m.a), why: m.why, yours: m.yours, kind: kindOf(m) });
/* Left-out points (and corrections from a blank page) don't fit a question. Opus turns each into one
   short question with its answer before it's shown; if that fails, it's shown as a left-out point. */
const needsFocus = (m: Miss) => !m.focused && (kindOf(m) === "point" || m.q === "On your blank page");
const FOCUSING = new Map<string, "busy" | "failed">();
async function focusMiss(p: Path, m: Miss) {
  if (!needsFocus(m) || FOCUSING.has(m.id) || !canAsk()) return;
  FOCUSING.set(m.id, "busy"); touch(p);
  try {
    const r = await askJSON<{ question?: unknown; answer?: unknown; why?: unknown }>("fix", focusPrompt(p, { ...ask(m), concepts: m.concepts }), { path: p });
    if (!str(r.question) || !str(r.answer)) throw new Error("empty");
    Object.assign(m, { q: str(r.question), a: str(r.answer), why: str(r.why) || m.a, kind: "answer", focused: true });
    FOCUSING.delete(m.id);
  } catch { FOCUSING.set(m.id, "failed"); }
  touch(p);
}

const fbTitle = (f: FixFb) => f.self ? (f.ok ? "Marked as explained." : "Okay, it'll come back later.") : f.ok ? "Yes, that's it." : f.unseen ? "That's okay. Here's what it means." : "Not quite yet.";

function FixOne({ p, st, m, n, total, onNext }: { p: Path; st: Stage<{}, FxS>; m: Miss; n: number; total: number; onNext: () => void }) {
  const s = st.state, texts = (s.texts ||= {}), fb = (s.fb ||= {}), hints = (s.hints ||= {});
  const ck = useOpusCheck(), hk = useOpusCheck();
  if (needsFocus(m) && FOCUSING.get(m.id) !== "failed" && canAsk()) {
    return (
      <div className="stack">
        <div className="row between"><span className="meta tnum">Mistake {n + 1} of {total}</span></div>
        <Bar value={n / total} />
        <Working title="Turning this into one short question" detail="It's something your answer left out." />
      </div>
    );
  }
  const text = texts[m.id] || "", f = fb[m.id], point = kindOf(m) === "point", last = n === total - 1;
  const check = () => ck.run(async (signal) => {
    const r = await askJSON<{ ok?: unknown; unseen?: unknown; feedback?: unknown }>("fix", fixPrompt(ask(m), str(text)), { signal, path: p });
    const ok = r.ok === true || r.ok === "true";
    fb[m.id] = { ok, feedback: str(r.feedback), ...(!ok && (r.unseen === true || r.unseen === "true") ? { unseen: true } : {}) };
    addEvidence(p, m.concepts, fb[m.id].ok ? 0.75 : 0.3, fb[m.id].ok ? WEIGHT.fixitOk : WEIGHT.fixitNo, "fixit");
    if (fb[m.id].ok) { m.fixed = true; cardFromMiss(p, m); }
    touch(p);
  });
  const hint = () => hk.run(async (signal) => {
    const r = await askJSON<{ hint?: unknown }>("hint", hintPrompt(ask(m), str(text)), { signal, path: p });
    hints[m.id] = str(r.hint) || "Think about what the answer means, then why it fits this question.";
    touch(p);
  });
  const selfCheck = (ok: boolean) => { fb[m.id] = { ok, feedback: "", self: true }; if (ok) { m.fixed = true; cardFromMiss(p, m); } touch(p); };
  return (
    <div className="stack">
      <div className="row between"><span className="meta tnum">Mistake {n + 1} of {total}</span></div>
      <Bar value={n / total} />
      <div className="card stack-s fixcard">
        <p className="qtext m0" data-say="q">{m.q}</p>
        {m.yours && !point ? <p className="m0"><span className="tag">You said</span> <span className="yours">{m.yours}</span></p> : null}
        <p className="m0" data-say="answer"><span className="tag">{point ? "You left out" : "Right answer"}</span> <span className="right">{pretty(m.a)}</span></p>
      </div>
      {f ? (
        <div className="stack-s">
          <div className={f.self || f.unseen ? "fbox" : f.ok ? "fbox ok" : "fbox no"} role="status" data-say="fb">
            <b>{fbTitle(f)}</b>
            {f.feedback ? <span>{f.feedback}</span> : null}
          </div>
          {m.why ? <div className="example"><span className="tag">Explanation</span><div>{m.why}</div></div> : null}
          <p className="m0 meta">{f.ok ? "" : f.unseen ? "Read it, then try putting it in your own words. It also comes back later." : "This one stays on your list and comes back later."}</p>
          <div className="row">
            {!f.ok && !f.self ? <button className="btn ghost" onClick={() => { delete fb[m.id]; touch(p); }}>Try again</button> : null}
            <button className="btn primary big" onClick={onNext}>{last ? "Finish" : "Next mistake"}</button>
          </div>
        </div>
      ) : (
        <div className="stack-s">
          <label className="lbl" htmlFor={`fx-${m.id}`} data-say="ask">{point ? "Why does this point belong in the answer? Explain it in your own words." : "Why is that the right answer? Explain it in your own words."}</label>
          <textarea id={`fx-${m.id}`} rows={3} placeholder={point ? "This matters because…" : "It's right because…"} value={text} onChange={(e: any) => { texts[m.id] = e.target.value; touch(p); }} />
          <MicButton id={`fx-${m.id}`} className="mic-under" label="Say your explanation instead of typing" onText={(t) => { texts[m.id] = joinSpoken(texts[m.id] || "", t); touch(p); }} />
          {hints[m.id] ? <Note>{hints[m.id]}</Note> : null}
          <ErrorBanner text={ck.err || hk.err} />
          {ck.busy ? <Working title="Reading your explanation" t0={ck.busy.t0} onStop={ck.stop} /> : canAsk() ? (
            <div className="row">
              {!hints[m.id] ? <button className="btn ghost" disabled={!!hk.busy} onClick={hint}>{hk.busy ? "Getting a hint…" : "Need a hint?"}</button> : null}
              <button className="btn primary" disabled={str(text).length < 8} onClick={check}>Check</button>
              <button className="linkbtn" onClick={onNext}>Skip for now</button>
            </div>
          ) : (
            <div className="row">
              <button className="btn primary" disabled={str(text).length < 8} onClick={() => selfCheck(true)}>I explained it</button>
              <button className="btn ghost" onClick={() => selfCheck(false)}>Show me the explanation</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

register<{}, FxS>("fixit", {
  norm: () => ({}),
  narrate(st, p) {
    const s = st.state, items = fixItems(p, st);
    if (!items.length || s.finished || (s.i || 0) >= items.length) return { key: st.id + ":done", lines: [{ text: "Nice work on your mistakes.", say: "verdict" }] };
    const i = Math.min(s.i || 0, items.length - 1), m = items[i], f = (s.fb || {})[m.id];
    if (needsFocus(m) && FOCUSING.get(m.id) !== "failed" && canAsk()) return { key: `${st.id}:${m.id}:focus`, lines: [] };
    if (f) return { key: `${st.id}:${m.id}:fb`, lines: [{ text: f.self ? "" : `${fbTitle(f)} ${f.feedback ? sentence(f.feedback) : ""}`.trim(), say: "fb" }] };
    const point = kindOf(m) === "point";
    return { key: `${st.id}:${m.id}`, lines: [
      { text: sentence(m.q), say: "q" },
      { text: point ? `You left out: ${sentence(m.a)}` : `The right answer is ${sentence(pretty(m.a))}`, say: "answer" },
      { text: point ? "Why does that point belong in the answer? Explain it in your own words." : "Why is that the right answer? Explain it in your own words.", say: "ask" },
    ] };
  },
  View({ st, p }) {
    const s = st.state, items = fixItems(p, st), fb = (s.fb ||= {});
    // Get every left-out point ready as a focused question, all at once, as soon as the step opens.
    useEffect(() => { for (const m of items) focusMiss(p, m); }, [st.id]);
    const done = () => {
      const good = items.filter((m) => fb[m.id] && fb[m.id].ok).length;
      completeStage(p, st, { summary: items.length ? `explained ${good} of ${items.length} mistakes` : "no mistakes to fix", score: items.length ? good / items.length : null });
    };
    if (!items.length) return <div className="stack"><Verdict kind="pass" title="Nothing to fix"><p className="m0">No open mistakes right now. Nice work.</p></Verdict><div className="row"><button className="btn primary big" onClick={done}>Continue</button></div></div>;
    if (s.finished || (s.i || 0) >= items.length) {
      const good = items.filter((m) => fb[m.id] && fb[m.id].ok).length;
      return (
        <div className="stack">
          <Verdict kind={good === items.length ? "pass" : "almost"} title={`${good} of ${items.length} explained`}>
            <p className="m0">{good === items.length ? "Every one of them. Those are fixed." : "The ones you got are fixed. The rest stay on your list and come back later."}</p>
          </Verdict>
          <div className="row"><button className="btn primary big" onClick={done}>Continue</button></div>
        </div>
      );
    }
    const i = Math.min(s.i || 0, items.length - 1);
    const next = () => { if (i >= items.length - 1) s.finished = true; else s.i = i + 1; touch(p); toTop(); };
    return <FixOne key={items[i].id} p={p} st={st} m={items[i]} n={i} total={items.length} onNext={next} />;
  },
});

/* ---------------- break ---------------- */
interface BrC { minutes: number; suggestion: string }
interface BrS { end?: number | null }
register<BrC, BrS>("break", {
  norm: (c) => ({ minutes: num(c.minutes, 3, 30, 10), suggestion: str(c.suggestion) }),
  narrate: (st) => ({ key: st.id, lines: [breakLine(st.content.minutes, st.content.suggestion)] }),
  View({ st, p }) {
    const c = st.content, s = st.state;
    const back = () => completeStage(p, st, { summary: "took a break" });
    if (s.end) {
      return (
        <div className="stack">
          <div className="bigclock tnum" role="timer"><Countdown until={s.end} /></div>
          <p className="lead m0">{c.suggestion || "Leave the desk. Water, a walk, a snack. Skip the phone if you can."}</p>
          <div className="row"><button className="btn primary big" onClick={back}>I'm back</button><button className="linkbtn" onClick={() => { s.end = null; touch(p); }}>Change the timer</button></div>
        </div>
      );
    }
    return (
      <div className="stack">
        <p className="lead m0">{c.suggestion || "Your brain locks in what you just learned while you rest."}</p>
        <div className="row">{[5, 10, 15, 20].map((m) => <button key={m} className={m === c.minutes ? "btn primary" : "btn"} onClick={() => { s.end = Date.now() + m * MIN; touch(p); }}>{m} minutes</button>)}</div>
        <div className="row"><button className="btn ghost" onClick={back}>Skip the break</button></div>
      </div>
    );
  },
});
