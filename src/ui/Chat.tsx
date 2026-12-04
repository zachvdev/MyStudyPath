/* Ask Opus: a floating bubble in the corner that opens a chat popover over the page.
   It never changes the layout. Desktop: a window above the bubble; tablet: a bottom
   sheet; phone: full screen. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MicButton } from "./parts/Mic";
import { joinSpoken } from "../voice/dictate";
import { addNote } from "../core/notes";
import { Chat, askSend, chatChips, chatClear, chatFor, chatLock, chatResting } from "../ai/chat";
import { currentStage } from "../core/path";
import type { Path } from "../core/types";
import { mdLite, str } from "../core/util";
import { runtime } from "../runtime/claude";
import { toast, update } from "../state/store";
import { cx } from "./dom";
import { IconChat, IconDown, IconLock } from "./icons";

/* A tutor answer worth keeping goes to the notebook, with the question as its title. */
function saveAnswer(p: Path, q: string, a: string) {
  addNote({ title: q.slice(0, 120) || "Tutor answer", body: a, kind: "saved", path: p.id });
  toast("Saved to your notes for this path");
}

function Popover({ p }: { p: Path }) {
  const ch = Chat, st = currentStage(p), turns = ch.turns;
  const log = useRef<HTMLDivElement | null>(null), ta = useRef<HTMLTextAreaElement | null>(null);
  const [pinned, setPinned] = useState(true);
  const close = () => { ch.open = false; update(); requestAnimationFrame(() => document.getElementById("chatbubble")?.focus({ preventScroll: true })); };
  // Stay at the bottom while Opus writes, unless the student scrolled up to read.
  useLayoutEffect(() => { if (pinned && log.current) log.current.scrollTop = log.current.scrollHeight; });
  useEffect(() => { ta.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { const el = ta.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight + 4, 150) + "px"; } });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && document.activeElement && document.activeElement.closest(".chatwin")) { e.preventDefault(); close(); } };
    window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc);
  }, []);
  const resting = !ch.busy && chatResting(p);
  const fresh = !ch.busy && !resting && (!turns.length || turns[turns.length - 1].stageId !== (st && st.id));
  const chips = fresh ? chatChips(st) : [];
  const mixed = turns.some((t) => t.stageId !== turns[0].stageId);
  let prev: string | null = null;
  const send = (q?: string) => { setPinned(true); askSend(p, q); };
  return (
    <section className="chatwin" id="chatwin" role="dialog" aria-modal="false" aria-labelledby="chat-title">
      <header className="chat-head">
        <div className="chat-title"><b id="chat-title">Ask Tutor</b><span className="meta">{st ? `About: ${st.title}` : "About this path"}</span></div>
        <span className="spacer" />
        {turns.length ? <button className="linkbtn" onClick={chatClear}>New chat</button> : null}
        <button className="iconbtn" aria-label="Close chat" onClick={close}>×</button>
      </header>
      <div className="chat-log" ref={log} role="log" aria-live="polite" onScroll={(e: any) => { const el = e.currentTarget; setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 40); }}>
        {turns.length ? turns.map((t, i) => {
          const div = t.role === "user" && mixed && t.stageId !== prev ? <div className="chat-div" key={"d" + i}><span>{t.stageTitle || "Earlier"}</span></div> : null;
          if (t.role === "user") prev = t.stageId;
          return [div, t.role === "user" ? <div className="msg me" key={i}>{t.content}</div> : <div className="msg-wrap" key={i}><div className="msg op" dangerouslySetInnerHTML={{ __html: mdLite(t.content, { breaks: true }) }} /><button className="linkbtn sm" onClick={() => saveAnswer(p, turns[i - 1]?.content || "", t.content)}>Save to notes</button></div>];
        }) : <p className="m0 meta">Ask anything about this step or the topic.{p.map.basis === "knowledge" ? "" : " Answers come from your materials."} Your chat stays here as you move through the steps.</p>}
        {ch.busy ? (ch.live ? <div className="msg op" dangerouslySetInnerHTML={{ __html: mdLite(ch.live, { breaks: true }) }} /> : <div className="msg op"><span className="dots" aria-label="Your tutor is writing"><i /><i /><i /></span></div>) : null}
        {ch.err ? <div className="banner" role="alert">{ch.err}</div> : null}
        {!pinned ? <button className="chat-jump" onClick={() => { setPinned(true); if (log.current) log.current.scrollTop = log.current.scrollHeight; }}>Jump to latest ↓</button> : null}
      </div>
      {chips.length ? <div className="chat-chips">{chips.map((c) => <button key={c} onClick={() => send(c)}>{c}</button>)}</div> : null}
      {resting ? (
        <div className="chat-rest"><div><b>Chat is taking a break.</b><span className="meta">It opens again when you finish {st ? "this step" : "your next step"}.</span></div><button className="btn primary" onClick={close}>Back to my step</button></div>
      ) : (
        <div className="chat-compose">
          <label className="sr" htmlFor="ask-q">Your question</label>
          <textarea ref={ta} id="ask-q" rows={1} placeholder="Ask about this step…" value={ch.draft}
            onChange={(e: any) => { ch.draft = e.target.value; update(); }}
            onKeyDown={(e: any) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (str(ch.draft) && !ch.busy) send(); } }} />
          <MicButton id="chat" onText={(t) => { ch.draft = joinSpoken(ch.draft || "", t); update(); }} />
          {ch.busy ? <button className="btn ghost" onClick={() => ch.ctl?.abort()}>Stop</button> : <button className="btn primary" disabled={!str(ch.draft)} onClick={() => send()}>Send</button>}
        </div>
      )}
    </section>
  );
}

export function ChatBubble({ p }: { p: Path }) {
  const ch = chatFor(p), lock = chatLock(currentStage(p)), open = ch.open && !lock && runtime.status === "ok";
  useEffect(() => { document.body.classList.toggle("chat-open", open); return () => document.body.classList.remove("chat-open"); }, [open]);
  if (runtime.status !== "ok") return null;
  const toggle = () => {
    if (lock) { ch.open = false; toast(lock); return; }
    ch.open = !open; if (ch.open) ch.unread = false; update();
  };
  return (
    <>
      {open ? <Popover p={p} /> : null}
      <button id="chatbubble" className={cx("chatbubble", open && "open", lock && "locked")} aria-expanded={open} aria-controls="chatwin" onClick={toggle}
        aria-label={lock ? `Ask Tutor is paused. ${lock}` : open ? "Close Ask Tutor" : ch.unread ? "Ask Tutor, new reply" : "Ask Tutor"}>
        {open ? <IconDown /> : <IconChat />}
        {lock ? <span className="lockdot"><IconLock /></span> : !open && ch.unread ? <span className="unread" /> : null}
        <span className="tip" aria-hidden="true">{lock ? "Paused for now" : ch.unread ? "New reply from your tutor" : "Ask Tutor"}</span>
      </button>
    </>
  );
}
