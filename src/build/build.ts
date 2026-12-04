/* Building a path: Opus maps the concepts and, when there are class materials, collects
   the instructor's own questions. Both run at once; the path opens when both are done. */
import { normBank, normMap } from "../ai/normalize";
import { askJSON, errMsg, isCancel } from "../ai/opus";
import { requestMind } from "../ai/mind";
import { Plan, requestPlan } from "../ai/planner";
import { Chat } from "../ai/chat";
import { bankPrompt, mapPrompt } from "../ai/prompts";
import { appStage } from "../core/path";
import type { KnowledgeMap, Path } from "../core/types";
import { plural, rid } from "../core/util";
import { runtime } from "../runtime/claude";
import { Storage } from "../runtime/storage";
import { app, freshIngest, toast, touch, update, type BuildPart, type Source } from "../state/store";
import { openPath, snapshot } from "../flow";
import { setView } from "../router";
import { addEvent, daysUntil, linksPath, Planner } from "../core/planner";
import { newPathSettings } from "../core/settings";
import { dropDeck } from "../core/srs";
import { newSource, readSource } from "./files";

/* ---- materials ---- */
export const readySources = () => app().ingest.sources.filter((s) => s.status === "ready");
export const ingestImages = () => readySources().reduce((n, s) => n + s.images.length, 0);
export const hasMaterials = () => readySources().length > 0 || app().ingest.paste.trim().length >= 600;
export function canBuild(): boolean {
  const s = app(), ing = s.ingest;
  if (runtime.status !== "ok" || s.build) return false;
  if (ing.sources.some((x) => x.status === "reading")) return false;
  return readySources().length > 0 || ing.paste.trim().length >= 8;
}
/* About how much text one path can be built from (it has to fit in one request with the instructions). */
const MATERIALS_MAX = 230_000;
export function buildHint(): string {
  const s = app(), ing = s.ingest;
  if (s.build) return "A path is already being built.";
  if (runtime.status === "pending") return "Connecting…";
  if (runtime.status !== "ok") return "Open MyStudyPath from its claude.ai page to build a path.";
  if (ing.sources.some((x) => x.status === "reading")) return "Reading your files…";
  const chars = readySources().reduce((n, x) => n + x.chars, 0) + ing.paste.length, imgs = ingestImages();
  if (!chars && !imgs) return "Describe what you want to learn, or add your materials.";
  if (ing.paste.trim().length < 8 && !readySources().length) return "Tell us a little more about what you want to learn.";
  if (!hasMaterials()) return "This path will be built from what the tutor knows about your topic, pitched at the level you describe. Mapping takes about 2 to 4 minutes. The first time, you'll be asked to allow access.";
  const extra = (runtime.images.max && imgs > runtime.images.max ? ` Only the first ${runtime.images.max} images will be sent.` : "")
    + (chars > MATERIALS_MAX ? " That's more than one path can hold, so the end will be cut off. Remove what you don't need, or split it into two paths." : "");
  return `${chars.toLocaleString()} characters${imgs ? ` and ${plural(imgs, "image")}` : ""} ready. Mapping takes about 2 to 4 minutes. The first time, you'll be asked to allow access.${extra}`;
}
export const hoursHint = (h: number) => (!h
  ? "No time limit. It keeps going until every concept is solid. Stop whenever you like and pick up where you left off."
  : "The path is paced to fit. Either way, it isn't done until every concept is solid.");

export async function addFiles(files: File[]) {
  for (const f of files) {
    const src: Source = newSource(f);
    update((s) => { s.ingest.sources.push(src); });
    try { await readSource(f, src, ingestImages()); src.status = "ready"; }
    catch (e: any) { src.status = "error"; src.info = (e && e.message) || "Couldn't read this file."; }
    update();
  }
}
export function removeSource(id: string) { update((s) => { s.ingest.sources = s.ingest.sources.filter((x) => x.id !== id); }); }

/* ---- the build ---- */
const part = (status: BuildPart["status"]): BuildPart => ({ status, chars: 0, error: "", t0: Date.now(), count: 0 });

export function startBuild() {
  if (!canBuild()) return;
  const s = app(), ing = s.ingest, parts: string[] = [], images: Blob[] = [];
  for (const src of readySources()) { if (src.text) parts.push(`===== FILE: ${src.name} =====\n${src.text}`); images.push(...src.images); }
  if (ing.paste.trim()) parts.push(`===== WRITTEN BY THE STUDENT (study material, a description of what they want to learn, or both) =====\n${ing.paste.trim()}`);
  const mat = hasMaterials();
  let materials = parts.join("\n\n") || "(No text. Everything is in the attached images.)", truncated = false;
  const bytes = (t: string) => new TextEncoder().encode(t).length;
  while (bytes(materials) > MATERIALS_MAX) { materials = materials.slice(0, Math.floor(materials.length * 0.93)); truncated = true; }
  const imgs = images.slice(0, runtime.images.max || 0);
  s.build = {
    materials, images: imgs, title: ing.title.trim(), hours: ing.hours, hasMaterials: mat, truncated, dropped: images.length - imgs.length,
    course: ing.course || undefined, exam: ing.exam || undefined, examTitle: ing.examTitle.trim() || undefined, settings: ing.settings || newPathSettings(),
    sources: readySources().map((x) => ({ name: x.name, kind: x.kind, chars: x.chars })),
    ctl: new AbortController(), parts: { map: part("running"), bank: part(mat ? "running" : "skipped") }, names: [],
  };
  setView("build");
  runPart("map"); if (mat) runPart("bank");
}

export async function runPart(name: "map" | "bank") {
  const b = app().build; if (!b) return;
  if (b.ctl.signal.aborted) b.ctl = new AbortController();
  const pt = (b.parts[name] = part("running"));
  update();
  const prompt = name === "map"
    ? mapPrompt(b.materials, b.images.length, b.title, b.hours, b.hasMaterials, { language: b.settings.language, instructions: b.settings.instructions, examDays: b.exam ? Math.max(0, daysUntil(b.exam)) : null })
    : bankPrompt(b.materials, b.images.length);
  try {
    const value = await askJSON(name, prompt, {
      images: b.images, signal: b.ctl.signal,
      onText: (text) => {
        pt.chars = text.length;
        if (name === "map") { const at = text.indexOf('"concepts"'); if (at > 0) b.names = [...text.slice(at).matchAll(/"name"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]); }
        else pt.count = (text.match(/"prompt"\s*:/g) || []).length;
        update();
      },
    });
    if (name === "map") { const m = normMap(value); if (m.concepts.length < 3) throw { code: "incomplete" }; pt.value = m; }
    else pt.value = value;
    pt.status = "done";
  } catch (e) { pt.status = isCancel(e) ? "stopped" : "error"; pt.error = errMsg(e); }
  if (app().build !== b) return;
  update();
  finishBuild();
}
export function stopBuild() { app().build?.ctl.abort(); }
export function skipBank() { const b = app().build; if (!b) return; b.parts.bank.status = "skipped"; update(); finishBuild(); }
export function leaveBuild() { app().build = null; setView("new"); }

/* A path as it is right after mapping: nothing learned yet, the clarifying questions still to ask. */
function freshPath(o: Pick<Path, "title" | "hours" | "map" | "bank" | "sources" | "mind" | "course" | "settings">): Path {
  const m = o.map, now = Date.now();
  const p: Path = {
    v: 3, id: "p-" + rid(), title: o.title, createdAt: now, updatedAt: now, hours: o.hours,
    map: m, bank: o.bank, sources: o.sources, ...(o.mind ? { mind: o.mind } : {}), ...(o.course ? { course: o.course } : {}),
    settings: o.settings || newPathSettings(), history: [],
    stages: [], log: [], meta: {}, rules: [], pending: m.conflicts.map((k) => k.id), misses: [], bankShown: [],
    phase: "learning", reviewN: 0, reviews: [], time: { totalMs: 0, sinceBreakMs: 0, lastActiveAt: now },
    mindSeen: { c: [], k: [] }, asked: [], askedNew: [], usage: { calls: 0, inChars: 0, outChars: 0 },
  };
  p.stages.push(appStage("intro", "start", "Here's your path", "A quick look at what you'll learn, and how it works.", {}));
  if (m.conflicts.length) p.stages.push(appStage("clarify", "start", "Quick questions first", m.basis === "knowledge" ? "A few quick questions so you're taught the right version at the right level." : "Your materials disagree in a few places. Your answers decide what you're taught.", { questions: m.conflicts }));
  return p;
}

/* "Start Duplicate Path": a fresh copy of a path, made from the same mapped materials, so there's
   no mapping to wait for. Progress, answers and mistakes don't come along; it opens right away. */
export function duplicatePath(id: string) {
  const s = app(), o = s.paths.find((x) => x.id === id); if (!o) return;
  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
  const base = o.title.replace(/ \(copy(?: \d+)?\)$/, ""), taken = new Set(s.paths.map((x) => x.title));
  let title = `${base} (copy)`;
  for (let n = 2; taken.has(title); n++) title = `${base} (copy ${n})`;
  const p = freshPath({ title, hours: o.hours, map: copy(o.map), bank: copy(o.bank), sources: copy(o.sources), mind: o.mind ? copy(o.mind) : undefined, course: o.course, settings: o.settings ? copy(o.settings) : undefined });
  s.paths.push(p); Storage.save(p);
  requestPlan(p, "start"); requestMind(p);
  openPath(p.id); toast("Started a fresh copy");
}

/* "Restart Progress": the same path, back to how it was right after mapping. It keeps its id, name and
   place in the list (and its mind maps, which come from the materials), and anything the app was still
   doing for it is stopped first, so nothing from before lands on the fresh start. */
export function restartPath(id: string) {
  const s = app(), p = s.paths.find((x) => x.id === id); if (!p) return;
  if (Plan.inflight && Plan.inflight.pathId === p.id) { Plan.inflight.ctl.abort(); Plan.inflight = null; Plan.error = ""; }
  if (Chat.pathId === p.id) { Chat.ctl?.abort(); Chat.pathId = null; }
  const fresh = freshPath({ title: p.title, hours: p.hours, map: p.map, bank: p.bank, sources: p.sources, mind: p.mind, course: p.course, settings: p.settings });
  for (const k of Object.keys(p)) if (!(k in fresh)) delete (p as any)[k];
  Object.assign(p, fresh, { id: p.id, createdAt: p.createdAt });
  s.ui.dialog = null; dropDeck(p.id);
  Storage.saveDoc("deck-" + p.id, () => ({ cards: [], updatedAt: Date.now() }));
  touch(p); requestPlan(p, "start");
  toast("Progress restarted");
}

function finishBuild() {
  const s = app(), b = s.build; if (!b) return;
  const { map, bank } = b.parts;
  if (map.status !== "done" || (bank.status !== "done" && bank.status !== "skipped")) return;
  const m = map.value as KnowledgeMap;
  const p = freshPath({ title: b.title || m.title || "My study path", hours: b.hours, map: m, bank: bank.status === "done" ? normBank(bank.value, m.concepts) : [], sources: b.sources, course: b.course, settings: b.settings });
  // The student looks over the blueprint before the first step is planned.
  p.blueprint = true;
  if (b.exam && !Planner.events.some((e) => e.kind === "exam" && linksPath(e, p.id))) addEvent({ kind: "exam", title: b.examTitle || `${p.title} exam`, date: b.exam, paths: [p.id], ...(b.course ? { course: b.course } : {}) });
  s.paths.push(p); Storage.save(p);
  s.ingest = freshIngest();
  const here = s.view === "build"; s.build = null;
  if (here) openPath(p.id); else { toast("Your blueprint is ready to review", { label: "Open", run: () => openPath(p.id) }); update(); }
}

/* "Start learning" on the blueprint: the edits are in, so the first steps can be planned. */
export function confirmBlueprint(p: Path) {
  delete p.blueprint;
  snapshot(p);
  touch(p);
  requestPlan(p, "start"); requestMind(p);
  openPath(p.id, "study");
}
/* Blueprint edits. Removing a concept takes it out of the map for good, with every link to it. */
export function removeConcept(p: Path, id: string) {
  const m = p.map;
  m.concepts = m.concepts.filter((c) => c.id !== id);
  for (const c of m.concepts) c.prereqs = c.prereqs.filter((x) => x !== id);
  m.links = m.links.filter((l) => l.from !== id && l.to !== id);
  m.confusions = m.confusions.filter((c) => !c.concepts.includes(id));
  p.bank = p.bank.map((q) => ({ ...q, concepts: q.concepts.filter((x) => x !== id) })).filter((q) => q.concepts.length);
  m.sections = m.sections.filter((sec) => m.concepts.some((c) => c.section === sec.id));
  delete p.meta[id];
  touch(p);
}
export function addConcept(p: Path, section: string, name: string, explain: string) {
  const n = name.trim(); if (!n) return;
  let k = p.map.concepts.length + 1; while (p.map.concepts.some((c) => c.id === `c${k}`)) k++;
  p.map.concepts.push({ id: `c${k}`, name: n.slice(0, 80), section, explain: explain.trim().slice(0, 400) || n, facts: explain.trim() ? [explain.trim().slice(0, 200)] : [], importance: 2, tested: false, prereqs: [] });
  touch(p);
}
export function moveConcept(p: Path, id: string, dir: -1 | 1) {
  const cs = p.map.concepts, i = cs.findIndex((c) => c.id === id), sec = cs[i]?.section;
  if (i < 0) return;
  let j = i + dir; while (j >= 0 && j < cs.length && cs[j].section !== sec) j += dir;
  if (j < 0 || j >= cs.length) return;
  [cs[i], cs[j]] = [cs[j], cs[i]]; touch(p);
}
