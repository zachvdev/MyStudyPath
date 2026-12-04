/* Notes: a list and an editor that saves as you type. A note can belong to a path or a course,
   be pinned, read back as formatted text, dictated, and turned into flashcards by the AI. */
import { useEffect, useRef, useState } from "react";
import { cardsFromText } from "../../ai/coach";
import { errMsg, isCancel } from "../../ai/opus";
import { courseLabel, sortedCourses } from "../../core/courses";
import { addNote, deleteNote, noteSnippet, Notes, sortedNotes, updateNote, type Note } from "../../core/notes";
import { addCards } from "../../core/srs";
import { mdLite, plural } from "../../core/util";
import { runtime } from "../../runtime/claude";
import { app, pathById, toast, update, useApp } from "../../state/store";
import { cx } from "../dom";
import { MicButton } from "./Mic";
import { joinSpoken } from "../../voice/dictate";
import { IconCards, IconNote, IconPlus, IconSearch, IconStar, IconTrash } from "../icons";
import { Empty, Modal } from "../kit";

export function NotesPane({ pathId }: { pathId?: string }) {
  const s = useApp();
  const [q, setQ] = useState("");
  const pool = sortedNotes(pathId ? Notes.list.filter((n) => n.path === pathId) : Notes.list);
  const list = pool.filter((n) => !q || `${n.title} ${n.body}`.toLowerCase().includes(q.toLowerCase()));
  let sel = s.ui.note === "new" ? null : pool.find((n) => n.id === s.ui.note) || null;
  useEffect(() => {
    if (s.ui.note === "new") { const n = addNote({ title: "", body: "", ...(pathId ? { path: pathId } : {}) }); update((x) => { x.ui.note = n.id; }); }
  }, [s.ui.note]);
  if (!sel && pool.length && s.ui.note !== "new" && typeof window !== "undefined" && window.innerWidth > 860) sel = pool[0];
  const pick = (id: string) => update((x) => { x.ui.note = id; });
  return (
    <div className={cx("notes", sel && "has-sel")}>
      <aside className="notes-list card2 flush">
        <div className="notes-tools">
          <label className="search-in"><IconSearch /><input type="text" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
          <button className="btn primary sm" onClick={() => update((x) => { x.ui.note = "new"; })}><IconPlus />New</button>
        </div>
        {list.length ? <ul className="notelist">{list.map((n) => (
          <li key={n.id}><button className={cx(sel && sel.id === n.id && "on")} onClick={() => pick(n.id)}>
            <b>{n.pinned ? <span className="pin" aria-label="Pinned"><IconStar /></span> : null}{n.title || "Untitled note"}</b>
            <span className="meta">{noteSnippet(n, 90) || "Empty"}</span>
            <span className="meta sm">{new Date(n.updated).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{!pathId && n.path ? ` · ${pathById(n.path)?.title || ""}` : ""}{n.kind === "saved" ? " · saved" : ""}</span>
          </button></li>
        ))}</ul> : <Empty icon={<IconNote />} title={q ? "No notes match" : "No notes yet"} text={q ? "" : "Write your own notes, or save reading pages and tutor answers while you study."} />}
      </aside>
      {sel ? <Editor key={sel.id} n={sel} lockPath={!!pathId} /> : <div className="notes-ed card2 hide-m"><Empty icon={<IconNote />} title="Pick a note or start a new one" /></div>}
    </div>
  );
}

function Editor({ n, lockPath }: { n: Note; lockPath: boolean }) {
  const [view, setView] = useState(!!n.body && n.kind === "saved");
  const [cards, setCards] = useState<null | { busy: boolean; err: string; list: { front: string; back: string; why: string; on: boolean }[]; target: string }>(null);
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const set = (patch: Partial<Note>) => updateNote(n, patch);
  const paths = app().paths.filter((p) => !p.archived);
  const makeCards = async () => {
    const target = n.path || paths[0]?.id || "";
    setCards({ busy: true, err: "", list: [], target });
    try {
      const list = await cardsFromText(`${n.title}\n${n.body}`, n.title, 15);
      setCards({ busy: false, err: list.length ? "" : "No facts to make cards from.", list: list.map((c) => ({ ...c, on: true })), target });
    } catch (e) { if (!isCancel(e)) setCards({ busy: false, err: errMsg(e), list: [], target }); }
  };
  return (
    <section className="notes-ed card2">
      <div className="ed-top">
        <button className="linkbtn show-m" onClick={() => update((x) => { x.ui.note = null; })}>← All notes</button>
        <input className="ed-title" type="text" value={n.title} placeholder="Title" aria-label="Note title" onChange={(e: any) => set({ title: e.target.value })} />
        <div className="row gap-s">
          <button className={cx("iconbtn ghost", n.pinned && "on")} aria-pressed={!!n.pinned} aria-label={n.pinned ? "Unpin" : "Pin"} title={n.pinned ? "Unpin" : "Pin to top"} onClick={() => set({ pinned: !n.pinned })}><IconStar /></button>
          <button className="iconbtn ghost" aria-label="Delete note" title="Delete" onClick={() => { deleteNote(n.id); update((x) => { x.ui.note = null; }); toast("Note deleted"); }}><IconTrash /></button>
        </div>
      </div>
      <div className="row gap-s ed-meta">
        {lockPath ? null : <select aria-label="Path" value={n.path || ""} onChange={(e: any) => set({ path: e.target.value || undefined })}><option value="">No path</option>{paths.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>}
        <select aria-label="Course" value={n.course || ""} onChange={(e: any) => set({ course: e.target.value || undefined })}><option value="">No course</option>{sortedCourses().map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}</select>
        <span className="spacer" />
        <div className="seg sm" role="radiogroup" aria-label="Mode"><button role="radio" aria-checked={!view} className={!view ? "on" : ""} onClick={() => setView(false)}>Write</button><button role="radio" aria-checked={view} className={view ? "on" : ""} onClick={() => setView(true)}>Read</button></div>
      </div>
      {view ? <div className="ed-read read" dangerouslySetInnerHTML={{ __html: mdLite(n.body) || "<p class='meta'>Nothing here yet.</p>" }} />
        : <textarea ref={ta} className="ed-body" value={n.body} placeholder={"Write anything. **Bold** for key terms, a line starting with - for a bullet."} aria-label="Note" onChange={(e: any) => set({ body: e.target.value })} />}
      <div className="row between ed-foot">
        <span className="meta">{n.body.trim() ? plural(n.body.trim().split(/\s+/).length, "word") : "Empty"} · saved {new Date(n.updated).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
        <span className="row gap-s">
          {!view ? <MicButton id={`note-${n.id}`} label="Dictate into this note" onText={(t) => { const cur = Notes.list.find((x) => x.id === n.id); if (cur) updateNote(cur, { body: joinSpoken(cur.body, t) }); }} /> : null}
          {runtime.status === "ok" && paths.length ? <button className="btn sm" disabled={n.body.trim().length < 40} title={n.body.trim().length < 40 ? "Write a bit more first" : ""} onClick={makeCards}><IconCards />Make flashcards</button> : null}
        </span>
      </div>
      {cards ? (
        <Modal title="Flashcards from this note" onClose={() => setCards(null)} wide foot={cards.list.length ? <>
          <select aria-label="Add to path" value={cards.target} onChange={(e: any) => setCards({ ...cards, target: e.target.value })}>{paths.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
          <button className="btn primary" disabled={!cards.target || !cards.list.some((c) => c.on)} onClick={() => { const k = addCards(cards.target, cards.list.filter((c) => c.on), "ai", true); toast(k ? `${plural(k, "card")} added to your review deck` : "Those cards are already in your deck"); setCards(null); }}>Add {cards.list.filter((c) => c.on).length} cards</button>
        </> : null}>
          {cards.busy ? <p className="meta">Writing cards…</p> : cards.err ? <div className="banner">{cards.err}</div> : (
            <ul className="cardpick">{cards.list.map((c, i) => <li key={i}><label className="check"><input type="checkbox" checked={c.on} onChange={() => { c.on = !c.on; setCards({ ...cards }); }} /><span><b>{c.front}</b><span className="meta">{c.back}</span></span></label></li>)}</ul>
          )}
        </Modal>
      ) : null}
    </section>
  );
}
