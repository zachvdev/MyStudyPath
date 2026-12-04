/* Every small dialog, opened from anywhere with openDialog(kind, id, data). */
import { useState } from "react";
import { cardsFromText } from "../ai/coach";
import { errMsg } from "../ai/opus";
import { restartPath } from "../build/build";
import { COLOR_SLOTS, colorVar, courseById, courseLabel, courseOf, sortedCourses } from "../core/courses";
import { addCards, cardsOf, updateCard } from "../core/srs";
import { plural } from "../core/util";
import { createCourse, deleteCourse, deletePath, movePath, renamePath, updateCourse } from "../flow";
import { runtime } from "../runtime/claude";
import { app, closeDialog, pathById, toast, useApp } from "../state/store";
import { cx } from "./dom";
import { Confirm, Field, Modal } from "./kit";
import { EventDialog, PlanWeekDialog } from "./pages/Planner";

function RenamePath({ id }: { id: string }) {
  const p = pathById(id), [v, setV] = useState(p ? p.title : "");
  if (!p) return null;
  return (
    <Modal title="Rename path" onClose={closeDialog} foot={<><button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={!v.trim()} onClick={() => renamePath(id, v)}>Save</button></>}>
      <form onSubmit={(e: any) => { e.preventDefault(); if (v.trim()) renamePath(id, v); }}><input type="text" aria-label="Path name" value={v} onChange={(e: any) => setV(e.target.value)} data-autofocus /></form>
    </Modal>
  );
}
function MovePath({ id }: { id: string }) {
  const p = pathById(id), [v, setV] = useState(p ? courseOf(p) || "" : ""), [nw, setNw] = useState("");
  if (!p) return null;
  const go = () => { let target = v; if (v === "__new") { const c = createCourse(nw); if (!c) return; target = c; } movePath(id, target || null); toast("Moved"); };
  return (
    <Modal title={`Move “${p.title}”`} onClose={closeDialog} foot={<><button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={v === "__new" && !nw.trim()} onClick={go}>Move</button></>}>
      <div className="radiolist">
        <label className="check"><input type="radio" name="mv" checked={v === ""} onChange={() => setV("")} />No course</label>
        {sortedCourses(true).map((c) => <label key={c.id} className="check"><input type="radio" name="mv" checked={v === c.id} onChange={() => setV(c.id)} /><i className="cdot" style={{ background: colorVar(c.color) }} />{courseLabel(c)}</label>)}
        <label className="check"><input type="radio" name="mv" checked={v === "__new"} onChange={() => setV("__new")} />A new course</label>
        {v === "__new" ? <input type="text" aria-label="New course name" placeholder="Course name" value={nw} onChange={(e: any) => setNw(e.target.value)} autoFocus /> : null}
      </div>
    </Modal>
  );
}
function CourseDialog({ id }: { id?: string }) {
  const c0 = courseById(id);
  const [f, setF] = useState({ name: c0?.name || "", code: c0?.code || "", instructor: c0?.instructor || "", term: c0?.term || "", color: c0 ? c0.color : -1 });
  const save = () => {
    if (!f.name.trim()) return;
    const patch = { name: f.name.trim(), code: f.code.trim(), instructor: f.instructor.trim(), term: f.term.trim(), ...(f.color >= 0 ? { color: f.color } : {}) };
    if (c0) updateCourse(c0.id, patch); else createCourse(f.name, patch);
    closeDialog(); toast(c0 ? "Course saved" : "Course added");
  };
  return (
    <Modal title={c0 ? "Edit course" : "New course"} onClose={closeDialog} foot={<><button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={!f.name.trim()} onClick={save}>{c0 ? "Save" : "Add course"}</button></>}>
      <form className="stack-s" onSubmit={(e: any) => { e.preventDefault(); save(); }}>
        <div className="grid2">
          <Field label="Name" id="cn"><input id="cn" type="text" data-autofocus placeholder="Cell Biology" value={f.name} onChange={(e: any) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Code (optional)" id="cc"><input id="cc" type="text" placeholder="BIO 112" value={f.code} onChange={(e: any) => setF({ ...f, code: e.target.value })} /></Field>
          <Field label="Instructor (optional)" id="ci"><input id="ci" type="text" value={f.instructor} onChange={(e: any) => setF({ ...f, instructor: e.target.value })} /></Field>
          <Field label="Term (optional)" id="ct"><input id="ct" type="text" placeholder="Spring 2027" value={f.term} onChange={(e: any) => setF({ ...f, term: e.target.value })} /></Field>
        </div>
        <div className="field"><span className="field-l">Colour</span><div className="swatches" role="radiogroup" aria-label="Colour">
          {Array.from({ length: COLOR_SLOTS }, (_, i) => <button type="button" key={i} role="radio" aria-checked={f.color === i} aria-label={`Colour ${i + 1}`} className={cx("swatch", f.color === i && "on")} style={{ background: colorVar(i) }} onClick={() => setF({ ...f, color: i })} />)}
        </div><span className="field-h">{f.color < 0 ? "Leave it and one is picked that no other course uses." : ""}</span></div>
        <button hidden />
      </form>
    </Modal>
  );
}

/* Add cards by hand (one or many), or have the AI write them from pasted text. Edit one card. */
function CardDialog({ id, pathId }: { id?: string; pathId: string }) {
  const paths = app().paths.filter((p) => !p.archived);
  const card = id ? cardsOf(pathId).find((c) => c.id === id) : null;
  const [target, setTarget] = useState(pathId || paths[0]?.id || "");
  const [front, setFront] = useState(card?.front || ""), [back, setBack] = useState(card?.back || ""), [why, setWhy] = useState(card?.why || "");
  const [mode, setMode] = useState<"one" | "text">("one"), [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [added, setAdded] = useState(0);
  if (card) {
    return (
      <Modal title="Edit card" onClose={closeDialog} foot={<><button className="btn ghost" onClick={closeDialog}>Cancel</button><button className="btn primary" disabled={!front.trim() || !back.trim()} onClick={() => { updateCard(card, { front: front.trim(), back: back.trim(), why: why.trim() }); closeDialog(); }}>Save</button></>}>
        <div className="stack-s"><Field label="Front" id="cf"><textarea id="cf" rows={2} value={front} onChange={(e: any) => setFront(e.target.value)} /></Field>
          <Field label="Back" id="cb"><textarea id="cb" rows={2} value={back} onChange={(e: any) => setBack(e.target.value)} /></Field>
          <Field label="Why / memory hook (optional)" id="cw"><input id="cw" type="text" value={why} onChange={(e: any) => setWhy(e.target.value)} /></Field></div>
      </Modal>
    );
  }
  if (!paths.length) return <Modal title="Add cards" onClose={closeDialog}><p className="m0">Cards belong to a study path. Build a path first.</p></Modal>;
  const addOne = () => { const n = addCards(target, [{ front, back, why }], "manual", true); setAdded(added + n); setFront(""); setBack(""); setWhy(""); if (!n) toast("That card is already in the deck"); };
  const fromText = async () => {
    setBusy(true); setErr("");
    try { const list = await cardsFromText(text, pathById(target)?.title || "", 20); const n = addCards(target, list, "ai", true); setAdded(added + n); setText(""); toast(`${plural(n, "card")} added`); }
    catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Modal title="Add cards" wide onClose={closeDialog} foot={<><span className="meta">{added ? `${plural(added, "card")} added` : ""}</span><span className="spacer" /><button className="btn ghost" onClick={closeDialog}>Done</button>
      {mode === "one" ? <button className="btn primary" disabled={!front.trim() || !back.trim() || !target} onClick={addOne}>Add card</button> : <button className="btn primary" disabled={busy || text.trim().length < 40 || !target} onClick={fromText}>{busy ? "Writing cards…" : "Make cards"}</button>}</>}>
      <div className="stack-s">
        <div className="row gap-s"><label className="sel grow"><span className="sr">Path</span><select value={target} onChange={(e: any) => setTarget(e.target.value)}>{paths.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          <div className="seg sm" role="radiogroup" aria-label="How"><button role="radio" aria-checked={mode === "one"} className={mode === "one" ? "on" : ""} onClick={() => setMode("one")}>Write a card</button>{runtime.status === "ok" ? <button role="radio" aria-checked={mode === "text"} className={mode === "text" ? "on" : ""} onClick={() => setMode("text")}>From text (AI)</button> : null}</div></div>
        {mode === "one" ? <>
          <Field label="Front" id="nf"><textarea id="nf" rows={2} data-autofocus value={front} placeholder="A term or a question" onChange={(e: any) => setFront(e.target.value)} /></Field>
          <Field label="Back" id="nb"><textarea id="nb" rows={2} value={back} placeholder="The answer" onChange={(e: any) => setBack(e.target.value)} /></Field>
          <Field label="Why / memory hook (optional)" id="nw"><input id="nw" type="text" value={why} onChange={(e: any) => setWhy(e.target.value)} /></Field>
        </> : <>
          <Field label="Paste notes, a textbook passage or a study guide" id="nt"><textarea id="nt" rows={8} value={text} onChange={(e: any) => setText(e.target.value)} /></Field>
          {err ? <div className="banner">{err}</div> : <p className="meta m0">Up to 20 cards, one fact each, only from what you paste.</p>}
        </>}
      </div>
    </Modal>
  );
}

export function DialogHost() {
  const s = useApp(), d = s.ui.dialog;
  if (!d) return null;
  const p = pathById(d.id);
  switch (d.kind) {
    case "rename-path": return <RenamePath id={d.id!} />;
    case "move-path": return <MovePath id={d.id!} />;
    case "delete-path": return p ? <Confirm title="Delete this path?" text={`“${p.title}” and all its progress, cards and history will be deleted for good. Notes you wrote stay in your notebook.`} yes="Delete path" danger onYes={() => deletePath(p.id)} onClose={closeDialog} /> : null;
    case "restart-path": return p ? <Confirm title="Restart progress?" text={`“${p.title}” goes back to how it was right after it was mapped: no progress, answers, mistakes or cards. Its name, course and notes stay.`} yes="Restart" danger onYes={() => restartPath(p.id)} onClose={closeDialog} /> : null;
    case "course": return <CourseDialog id={d.id} />;
    case "delete-course": { const c = courseById(d.id); return c ? <Confirm title={`Delete ${c.name}?`} text="The course is removed. Its paths stay in your library, with all their progress." yes="Delete course" danger onYes={() => deleteCourse(c.id)} onClose={closeDialog} /> : null; }
    case "event": return <EventDialog id={d.id} data={d.data} />;
    case "planweek": return <PlanWeekDialog />;
    case "card": return <CardDialog id={d.id} pathId={(d.data && d.data.pathId) || ""} />;
    default: return null;
  }
}
