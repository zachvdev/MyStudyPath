/* The notebook: the student's own notes, plus things they saved while studying (a reading
   page, a tutor answer). Each note is its own document ("n-<id>"), so a long notebook never
   hits the size limit of one document. */
import { arr, num, obj, rid, str } from "./util";

export type NoteKind = "note" | "saved";
export interface Note {
  id: string; title: string; body: string; kind: NoteKind;
  path?: string; course?: string; concepts?: string[];
  pinned?: boolean; created: number; updated: number;
}
export const Notes = { list: [] as Note[], onChange: (_id: string, _deleted?: boolean) => {} };
export const NOTE_MAX = 60_000;

export function loadNote(id: string, raw: unknown): Note | null {
  const o = obj(raw);
  if (!str(o.title) && !str(o.body)) return null;
  return {
    id, title: str(o.title).slice(0, 160), body: String(o.body ?? "").slice(0, NOTE_MAX), kind: o.kind === "saved" ? "saved" : "note",
    ...(str(o.path) ? { path: str(o.path) } : {}), ...(str(o.course) ? { course: str(o.course) } : {}),
    ...(arr(o.concepts).length ? { concepts: arr(o.concepts).map(str).filter(Boolean) } : {}),
    ...(o.pinned ? { pinned: true } : {}), created: num(o.created, 0, 1e15, Date.now()), updated: num(o.updated, 0, 1e15, Date.now()),
  };
}
export const noteBody = (n: Note) => { const { id: _id, ...rest } = n; return rest; };

export function addNote(n: Partial<Note> & { title: string; body: string }): Note {
  const now = Date.now();
  const note: Note = { kind: "note", ...n, id: "n-" + rid(), title: n.title.slice(0, 160), body: n.body.slice(0, NOTE_MAX), created: now, updated: now };
  Notes.list.unshift(note); Notes.onChange(note.id);
  return note;
}
export function updateNote(n: Note, patch: Partial<Note>) { Object.assign(n, patch, { updated: Date.now() }); Notes.onChange(n.id); }
export function deleteNote(id: string) { Notes.list = Notes.list.filter((n) => n.id !== id); Notes.onChange(id, true); }
export const notesFor = (pathId: string) => Notes.list.filter((n) => n.path === pathId);
export const sortedNotes = (list = Notes.list) => [...list].sort((a, b) => (+!!b.pinned - +!!a.pinned) || b.updated - a.updated);
/* A note's first line of text, for lists. */
export const noteSnippet = (n: Note, max = 140) => n.body.replace(/\*\*/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/[#`>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
