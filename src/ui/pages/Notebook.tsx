/* The notebook (all notes, and all mistakes across paths) and the study assistant page. */
import { useEffect, useRef, useState } from "react";
import { Assistant, TOOL_LABEL, assistantClear, assistantSend, assistantStop, undoAction } from "../../ai/assistant";
import { Notes } from "../../core/notes";
import { mdLite, str } from "../../core/util";
import { addNote } from "../../core/notes";
import { runtime } from "../../runtime/claude";
import { toast, update, useApp } from "../../state/store";
import { cx } from "../dom";
import { MicButton } from "../parts/Mic";
import { joinSpoken } from "../../voice/dictate";
import { IconNote, IconSend, IconUndo, IconAlert, Logo } from "../icons";
import { Tabs } from "../kit";
import { MistakeList } from "../parts/Mistakes";
import { NotesPane } from "../parts/Notes";
import { Spinner } from "../common";

export function Notebook() {
  const s = useApp(), [tab, setTab] = useState<"notes" | "mistakes">("notes");
  const open = s.paths.reduce((n, p) => n + p.misses.filter((m) => !m.fixed).length, 0);
  return (
    <div className="view">
      <header className="page-h"><div><h1 className="title">Notebook</h1><p className="lead m0">Your notes, saved pages and tutor answers, and every mistake worth fixing.</p></div></header>
      <Tabs label="Notebook" value={tab} onChange={setTab} tabs={[{ id: "notes", name: "Notes", icon: <IconNote />, badge: Notes.list.length }, { id: "mistakes", name: "Mistakes", icon: <IconAlert />, badge: open }]} />
      {tab === "notes" ? <NotesPane /> : <MistakeList paths={s.paths} />}
    </div>
  );
}

const STARTERS = ["What should I study today?", "Quiz me on my weakest concepts", "Plan my week around my exams", "Explain the hardest idea in my newest path", "How am I doing this month?", "Make flashcards for what I keep missing"];

export function AssistantPage() {
  useApp();
  const A = Assistant, end = useRef<HTMLDivElement | null>(null), box = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [A.turns.length, A.live, A.busy]);
  const send = (t?: string) => { assistantSend(t); };
  if (runtime.status !== "ok") return <div className="view"><header className="page-h"><h1 className="title">Assistant</h1></header><div className="banner">The assistant needs MyStudyPath to be open from its claude.ai page.</div></div>;
  return (
    <div className="view assist">
      <header className="page-h"><div><h1 className="title">Study assistant</h1><p className="lead m0">It can see your paths, progress and calendar, and act on them when you ask: plan your week, add an exam, make flashcards, line up a quiz.</p></div>
        {A.turns.length ? <button className="btn ghost" onClick={assistantClear}>New conversation</button> : null}</header>
      <div className="card2 achat">
        <div className="achat-log" aria-live="polite">
          {!A.turns.length ? (
            <div className="achat-empty"><span className="greet-mark lg" aria-hidden="true"><Logo size={44} /></span><h2>What would you like to work on?</h2>
              <div className="chips center">{STARTERS.map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}</div></div>
          ) : A.turns.map((t, i) => (
            <div key={i} className={cx("amsg", t.role)}>
              {t.content ? <div className="abody" dangerouslySetInnerHTML={{ __html: mdLite(t.content, { breaks: true }) }} /> : null}
              {t.actions && t.actions.length ? <ul className="aacts">{t.actions.map((a, k) => <li key={k} className={a.undone ? "undone" : ""}><span>{a.undone ? "Undone: " : ""}{a.label}</span>{a.undo && !a.undone ? <button className="btn sm ghost" onClick={() => undoAction(a)}><IconUndo />Undo</button> : null}</li>)}</ul> : null}
              {t.role === "assistant" && t.content ? <button className="linkbtn sm" onClick={() => { addNote({ title: str(A.turns[i - 1]?.content).slice(0, 80) || "From the assistant", body: t.content, kind: "saved" }); toast("Saved to your notebook"); }}>Save to notebook</button> : null}
            </div>
          ))}
          {A.busy ? <div className="amsg assistant">{A.live ? <div className="abody" dangerouslySetInnerHTML={{ __html: mdLite(A.live, { breaks: true }) }} /> : null}
            <div className="row gap-s meta"><Spinner small />{A.tool ? TOOL_LABEL[A.tool] || "Working" : A.live ? "Writing…" : "Thinking…"}</div>
            {A.pending.length ? <ul className="aacts">{A.pending.map((a, k) => <li key={k}>{a.label}</li>)}</ul> : null}</div> : null}
          {A.err ? <div className="banner" role="alert">{A.err}</div> : null}
          <div ref={end} />
        </div>
        <form className="achat-in" onSubmit={(e: any) => { e.preventDefault(); send(); }}>
          <textarea ref={box} rows={2} value={A.draft} placeholder="Ask about your studies, or tell it what to do" aria-label="Message the assistant"
            onChange={(e: any) => { A.draft = e.target.value; update(); }} onKeyDown={(e: any) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <div className="row gap-s">
            <MicButton id="assistant" onText={(t) => { A.draft = joinSpoken(A.draft, t); update(); }} />
            {A.busy ? <button type="button" className="btn ghost" onClick={assistantStop}>Stop</button> : <button className="btn primary" disabled={!A.draft.trim()}><IconSend />Send</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
