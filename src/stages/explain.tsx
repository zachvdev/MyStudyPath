/* Explain it, and Connect the dots: the student writes in their own words and Opus
   grades against key points. Connect first asks how pairs of ideas link up. */
import { correctText, isCorrect, yourText } from "../core/answers";
import { WEIGHT, addEvidence } from "../core/model";
import { addMiss } from "../core/path";
import type { Answer, McItem, Path } from "../core/types";
import { arr, obj, str } from "../core/util";
import { normItem, type Grade } from "../ai/normalize";
import { completeStage } from "../flow";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { ErrorBanner, ItemView, Working } from "../ui/common";
import { toTop } from "../ui/dom";
import { feedbackLines, itemLines, sentence } from "../voice/speech";
import { MicButton } from "../ui/parts/Mic";
import { joinSpoken } from "../voice/dictate";
import { register } from "./registry";
import { CheckRow, Forward, GradeView, canAsk, credit, grade, selfGrade, useOpusCheck } from "./shared";

/* A text answer graded against points: the box, the button, the result, "Improve my answer". */
function Written({ p, prompt, points, hint, min, text, result, onText, onGrade, onSelf, onAgain, onDone, placeholder, rows }: {
  p: Path; prompt: string; points: string[]; hint?: string; min: number; text: string; result: Grade | null | undefined;
  onText: (t: string) => void; onGrade: (r: Grade) => void; onSelf: () => void; onAgain: () => void; onDone: () => void; placeholder: string; rows: number;
}) {
  const ck = useOpusCheck();
  if (ck.busy) return <div className="stack"><div className="prompt" data-say="q">{prompt}</div><Working title="Reading your answer" detail="Usually under a minute." t0={ck.busy.t0} onStop={ck.stop} /></div>;
  const enough = str(text).length >= min;
  return (
    <div className="stack">
      <div className="prompt" data-say="q">{prompt}</div>
      {result ? <GradeView r={result} points={points} /> : (
        <>
          <p className="m0 muted">Write a few sentences in your own words. Bullets are fine.</p>
          <div><label className="sr" htmlFor="written">Your answer</label>
            <textarea id="written" rows={rows} placeholder={placeholder} value={text} onChange={(e: any) => onText(e.target.value)} />
            <MicButton id="written" className="mic-under" label="Say your answer instead of typing" onText={(t) => onText(joinSpoken(text, t))} /></div>
          {hint ? <details><summary className="linkbtn">Need a hint?</summary><p className="m0">{hint}</p></details> : null}
        </>
      )}
      <ErrorBanner text={ck.err}><button className="linkbtn" onClick={() => { ck.clear(); onSelf(); }}>Check it myself instead</button></ErrorBanner>
      <div className="row">
        {result ? <><button className="btn ghost" onClick={onAgain}>Improve my answer</button><button className="btn primary big" onClick={onDone}>Continue</button></>
          : canAsk() ? <button className="btn primary big" disabled={!enough} onClick={() => ck.run(async (signal) => onGrade(await grade(p, prompt, points, text, signal)))}>Check my answer</button>
          : <button className="btn primary big" disabled={!enough} onClick={onSelf}>Show the key points</button>}
      </div>
    </div>
  );
}

/* ---------------- explain ---------------- */
interface ExC { prompt: string; points: string[]; hint: string }
interface ExS { text?: string; result?: Grade | null; first?: Grade }
register<ExC, ExS>("explain", {
  norm(c) {
    const points = arr(c.points).map(str).filter(Boolean);
    return str(c.prompt) && points.length ? { prompt: str(c.prompt), points: points.slice(0, 6), hint: str(c.hint) } : null;
  },
  narrate(st) {
    const r = st.state.result;
    return r ? { key: `${st.id}:graded:${r.at}`, lines: [{ text: r.feedback ? sentence(r.feedback) : "Here's your feedback.", say: "verdict" }] }
      : { key: st.id, lines: [{ text: sentence(st.content.prompt) + " Explain it in your own words.", say: "q" }] };
  },
  View({ st, p }) {
    const c = st.content, s = st.state;
    const set = (r: Grade) => { s.result = r; if (!s.first) s.first = r; touch(p); };
    const done = () => {
      const o = s.first ? s.first.score : 0.5;
      addEvidence(p, st.concepts, o, WEIGHT.explain, "explain");
      if (s.first && !s.first.self && s.first.score < 0.7) c.points.forEach((pt, i) => { if (!s.first!.got.includes(i + 1)) addMiss(p, { q: c.prompt, a: pt, concepts: st.concepts, kind: "point", pre: st.category === "diagnose" }); });
      completeStage(p, st, { summary: `explained; score ${Math.round(o * 100)}%`, score: o });
    };
    return <Written p={p} prompt={c.prompt} points={c.points} hint={c.hint} min={15} rows={6} placeholder={st.category === "diagnose" ? "Your best guess is great. Write what you think happens." : "Explain it like you're teaching a friend"} text={s.text || ""} result={s.result}
      onText={(t) => { s.text = t; touch(p); }} onGrade={set} onSelf={() => set(selfGrade())} onAgain={() => { s.result = null; touch(p); }} onDone={done} />;
  },
});

/* ---------------- connect ---------------- */
type LinkQ = McItem & { from: string; to: string };
interface CnC { links: LinkQ[]; synthesis: { prompt: string; points: string[] } | null }
interface CnS { i?: number; answers?: Record<number, Answer>; text?: string; syn?: Grade | null; synFirst?: Grade; synDone?: boolean }
register<CnC, CnS>("connect", {
  norm(c, { ids, p }) {
    const links = arr(c.links).map((x) => {
      const l = obj(x);
      const it = normItem({ type: "mc", prompt: `${str(l.question)} (${str(l.from)} / ${str(l.to)})`, choices: l.choices, answer: l.answer, explain: l.explain, wrong: l.wrong, concepts: l.concepts }, ids, p.map.concepts);
      if (it) it.prompt = str(l.question);
      return it && it.type === "mc" ? { ...it, from: str(l.from), to: str(l.to) } : null;
    }).filter((x): x is LinkQ => !!x);
    const sy = obj(c.synthesis), points = arr(sy.points).map(str).filter(Boolean);
    const synthesis = str(sy.prompt) && points.length ? { prompt: str(sy.prompt), points } : null;
    return links.length || synthesis ? { links: links.slice(0, 6), synthesis, _c: links.flatMap((l) => l.concepts) } : null;
  },
  narrate(st) {
    const c = st.content, s = st.state, i = s.i || 0;
    if (i < c.links.length) {
      const it = c.links[i], a = (s.answers || {})[i] || {};
      if (a.checked) { const fb = feedbackLines(it, a); return { key: `${st.id}:l${i}:fb`, lines: fb || [] }; }
      return { key: `${st.id}:l${i}`, lines: itemLines(it) };
    }
    if (s.syn) return { key: `${st.id}:syn:${s.syn.at}`, lines: [{ text: s.syn.feedback ? sentence(s.syn.feedback) : "Here's your feedback.", say: "verdict" }] };
    return { key: st.id + ":syn", lines: c.synthesis ? [{ text: sentence(c.synthesis.prompt), say: "q" }] : [] };
  },
  View({ st, p }) {
    const c = st.content, s = st.state, answers = (s.answers ||= {}), i = s.i || 0;
    const done = () => {
      let right = 0;
      c.links.forEach((l, k) => {
        const good = isCorrect(l, answers[k], runtime.status === "ok"); if (good) right++;
        addEvidence(p, credit(l.concepts, st), good ? 1 : 0, WEIGHT.connect, "connect");
        if (!good) addMiss(p, { q: l.prompt, a: correctText(l), why: l.explain, concepts: l.concepts, yours: yourText(l, answers[k]) });
      });
      if (s.synFirst && !s.synFirst.self) addEvidence(p, st.concepts, s.synFirst.score, WEIGHT.synthesis, "connect");
      const score = c.links.length ? right / c.links.length : s.synFirst ? s.synFirst.score : 1;
      completeStage(p, st, { summary: `${right}/${c.links.length} links right${s.synFirst ? `; synthesis ${Math.round(s.synFirst.score * 100)}%` : ""}`, score });
    };
    if (i < c.links.length) {
      const l = c.links[i], a = (answers[i] ||= {});
      return (
        <div className="stack">
          <div className="row between"><span className="meta tnum">Link {i + 1} of {c.links.length}{c.synthesis ? " + 1 to write" : ""}</span></div>
          <div className="linkviz">{l.from ? <span className="node">{l.from}</span> : null}<span className="q">→ ? →</span>{l.to ? <span className="node">{l.to}</span> : null}</div>
          <ItemView key={i} p={p} st={st} it={l} a={a} feedback={!!a.checked} onChange={() => touch(p)} />
          {a.checked ? <div className="row"><Forward st={st} big={false} onClick={() => { s.i = i + 1; touch(p); toTop(); }}>Next</Forward></div> : <CheckRow p={p} st={st} it={l} a={a} />}
        </div>
      );
    }
    if (c.synthesis) {
      const set = (r: Grade) => { s.syn = r; if (!s.synFirst) s.synFirst = r; touch(p); };
      return (
        <div className="stack">
          <span className="tag">Put it together</span>
          <Written p={p} prompt={c.synthesis.prompt} points={c.synthesis.points} min={10} rows={4} placeholder="A leads to B because…" text={s.text || ""} result={s.syn}
            onText={(t) => { s.text = t; touch(p); }} onGrade={set} onSelf={() => set(selfGrade())} onAgain={() => { s.syn = null; touch(p); }} onDone={done} />
        </div>
      );
    }
    return <div className="stack"><div className="verdict pass" data-say="verdict"><h2>Connected</h2></div><div className="row"><button className="btn primary big" onClick={done}>Continue</button></div></div>;
  },
});
