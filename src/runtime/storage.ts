/* Saving: the student's Claude account (db, private per user), else this browser
   (localStorage), else memory only. Every piece is its own document:
     p-<id>        a study path                 settings     preferences, courses, step mix
     deck-p-<id>   a path's flashcards          planner      calendar and to-dos
     n-<id>        a notebook note              act-<year>   the study log
   Each document is written at most once per 0.7 s, always one write at a time. */
import { compactLog } from "../core/model";
import { legacyShown } from "../core/seen";
import type { Path } from "../core/types";
import { arr, clone, withTimeout } from "../core/util";
import { useCapability } from "./claude";

const LS_PATHS = "mystudypath.v3", LS_SETTINGS = "mystudypath.prefs", LS_DOCS = "mystudypath.docs";
const MAX_DOC = 230_000; // characters; the db limit per document is 256 KiB

export function migrate(raw: unknown): Path | null {
  const p = raw as Path;
  if (!p || typeof p !== "object" || p.v !== 3 || !p.map) return null;
  p.stages = arr(p.stages); p.log = arr(p.log); p.meta = p.meta || {}; p.bank = arr(p.bank);
  p.rules = arr(p.rules); p.pending = arr(p.pending); p.misses = arr(p.misses); p.reviews = arr(p.reviews);
  p.asked = arr(p.asked); p.askedNew = arr(p.askedNew); p.sources = arr(p.sources); p.history = arr(p.history);
  p.time = p.time || { totalMs: 0, sinceBreakMs: 0, lastActiveAt: 0 };
  p.mindSeen = p.mindSeen || { c: [], k: [] };
  p.usage = p.usage || { calls: 0, inChars: 0, outChars: 0 };
  p.hours = p.hours == null ? 0 : p.hours;
  p.phase = p.phase || "learning"; p.reviewN = p.reviewN || 0;
  if (p.folder && !p.course) p.course = p.folder;   // folders became courses (same ids)
  delete p.folder;
  if (p.request && !["quiz", "flashcards", "reteach", "visual", "harder", "exam", "fix"].includes(p.request.kind)) p.request = undefined;
  // Older paths: mistakes made during a pre-quiz were never marked as such.
  const pre = p.stages.filter((s) => s.category === "diagnose" && s.startedAt);
  for (const m of p.misses) if (m.pre === undefined) m.pre = pre.some((s) => m.at >= s.startedAt! && m.at <= (s.doneAt || Infinity));
  if (!Array.isArray(p.bankShown)) p.bankShown = legacyShown(p);
  // A step that was mid-flight when the page closed is simply resumed.
  return p;
}

/* What gets written: finished steps keep only their summary; the log is folded when long. */
export function forSave(p: Path): Path {
  compactLog(p);
  const body = clone(p);
  for (const s of body.stages) if (s.status === "done" || s.status === "skipped") { s.content = null; s.state = null; }
  if (body.history && body.history.length > 400) body.history = body.history.slice(-400);
  let txt = JSON.stringify(body);
  while (txt.length > MAX_DOC && body.stages.length > 12) {
    const i = body.stages.findIndex((s) => s.status === "done" || s.status === "skipped");
    if (i < 0) break;
    body.stages.splice(i, 1); body.misses = body.misses.slice(-40);
    txt = JSON.stringify(body);
  }
  return body;
}

export interface Loaded { paths: Path[]; settings: Record<string, unknown>; docs: Record<string, unknown> }
const readLS = (k: string): Record<string, unknown> => { try { const v = JSON.parse(localStorage.getItem(k) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };

export const Storage = {
  mode: "memory" as "db" | "local" | "memory",
  db: null as any, uid: "", timers: {} as Record<string, number>, chain: Promise.resolve() as Promise<unknown>,
  bodies: {} as Record<string, () => unknown>,           // documents waiting to be written
  pending: 0, lastSaved: 0,
  onError: (_msg: string) => {},
  onStatus: () => {},
  live: (_id: string): Path | undefined => undefined,   // set by the app: finds the in-memory path

  async init() {
    const [db, user] = await Promise.all([useCapability("db"), useCapability("user")]);
    if (db && user && typeof user.id === "function") {
      try { const id = await user.id(); if (id) { this.db = db; this.uid = String(id); this.mode = "db"; return; } } catch { /* fall back */ }
    }
    try { localStorage.setItem("msp-test", "1"); localStorage.removeItem("msp-test"); this.mode = "local"; } catch { this.mode = "memory"; }
  },
  col() { return this.db.collection("data/users/" + this.uid); },

  /* Everything, in one read. */
  async loadAll(): Promise<Loaded> {
    const out: Loaded = { paths: [], settings: {}, docs: {} };
    if (this.mode === "db") {
      const snap: any = await withTimeout(this.col().get(), 15_000);
      for (const d of snap.docs) {
        if (!d.exists) continue;
        const id = String(d.id), data = clone(d.data());
        if (id.startsWith("p-")) { const p = migrate(data); if (p) out.paths.push(p); }
        else if (id === "settings") out.settings = data || {};
        else out.docs[id] = data;
      }
    } else if (this.mode === "local") {
      out.paths = Object.values(readLS(LS_PATHS)).map(migrate).filter(Boolean) as Path[];
      out.settings = readLS(LS_SETTINGS);
      out.docs = readLS(LS_DOCS);
    }
    return out;
  },

  /* ---- paths ---- */
  save(p: Path) { this.saveDoc(p.id, () => { const live = this.live(p.id); return live ? forSave(live) : undefined; }); },
  async remove(id: string) {
    await this.removeDoc(id);
    await this.removeDoc("deck-" + id);
  },

  /* ---- any document ---- */
  saveDoc(id: string, body: () => unknown, delay = 700) {
    this.bodies[id] = body;
    clearTimeout(this.timers[id]);
    this.timers[id] = window.setTimeout(() => this.flush(id), delay);
    this.onStatus();
  },
  flushAll() { for (const id of Object.keys(this.timers)) { clearTimeout(this.timers[id]); this.flush(id); } },
  flush(id: string) {
    delete this.timers[id];
    const make = this.bodies[id]; delete this.bodies[id];
    if (!make) return;
    const body = make(); if (body === undefined) return;
    if (this.mode === "db") {
      this.pending++; this.onStatus();
      this.chain = this.chain.then(() => this.write(id, body)).finally(() => { this.pending--; this.lastSaved = Date.now(); this.onStatus(); });
    } else if (this.mode === "local") {
      const key = id.startsWith("p-") ? LS_PATHS : id === "settings" ? null : LS_DOCS;
      try {
        if (!key) localStorage.setItem(LS_SETTINGS, JSON.stringify(body));
        else { const m = readLS(key); m[id] = body; localStorage.setItem(key, JSON.stringify(m)); }
        this.lastSaved = Date.now(); this.onStatus();
      } catch { this.onError("Couldn't save on this device. Storage may be full."); }
    }
  },
  async write(id: string, body: unknown, retry = true): Promise<void> {
    try { await this.col().doc(id).set(body); }
    catch (e: any) {
      if (e && e.code === "unavailable" && retry) { await new Promise((r) => setTimeout(r, 800 + Math.random() * 1200)); return this.write(id, body, false); }
      this.onError(e && e.code === "quota_exceeded" ? "Your storage is full. Delete an old path or some notes." : e && e.code === "invalid_argument" ? "Something is too big to save. Try trimming it." : "Couldn't save your progress. Check your connection.");
    }
  },
  async removeDoc(id: string) {
    clearTimeout(this.timers[id]); delete this.timers[id]; delete this.bodies[id];
    if (this.mode === "db") { this.chain = this.chain.then(() => this.col().doc(id).delete().catch(() => this.onError("Couldn't delete it. Try again."))); return this.chain; }
    if (this.mode === "local") {
      const key = id.startsWith("p-") ? LS_PATHS : LS_DOCS;
      try { const m = readLS(key); delete m[id]; localStorage.setItem(key, JSON.stringify(m)); } catch { /* ignore */ }
    }
  },
  busy() { return this.pending > 0 || Object.keys(this.timers).length > 0; },
};
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") Storage.flushAll(); });
if (typeof window !== "undefined") window.addEventListener("pagehide", () => Storage.flushAll());
