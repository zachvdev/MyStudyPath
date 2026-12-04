/* The domain model. A Path is one study path: its knowledge map, every step,
   and the log of evidence the student model is computed from. */
import type { Request } from "./prefs";

export type Level = "new" | "shaky" | "learning" | "solid";
export type Category = "start" | "diagnose" | "teach" | "practice" | "apply" | "connect" | "fix" | "rest" | "test" | "review";
export type StageType =
  | "intro" | "clarify" | "quiz" | "reading" | "explore" | "flashcards" | "order" | "match"
  | "sort" | "explain" | "connect" | "draw" | "blank" | "fixit" | "break";
export type Phase = "learning" | "bonus" | "complete" | "review";

export interface Section { id: string; name: string; goal: string }
export interface Concept {
  id: string; name: string; section: string; explain: string; facts: string[];
  importance: number; tested: boolean; prereqs: string[];
}
export interface Link { from: string; to: string; type: string; text: string }
export interface Confusion { concepts: string[]; trap: string }
export interface Conflict { id: string; question: string; options: string[]; context: string }
export interface KnowledgeMap {
  title: string; summary: string; learner: string; basis: "materials" | "knowledge" | "both";
  sections: Section[]; concepts: Concept[]; links: Link[]; confusions: Confusion[];
  conflicts: Conflict[]; teacherFocus: string[];
}

interface ItemBase { prompt: string; explain: string; concepts: string[]; flag?: string; id?: string; source?: string }
export interface McItem extends ItemBase { type: "mc"; choices: string[]; answer: number; wrong: string[] }
export interface TfItem extends ItemBase { type: "tf"; answer: boolean }
export interface FillItem extends ItemBase { type: "fill"; accept: string[]; show?: string }   // show: the answer as written, for display
export type Item = McItem | TfItem | FillItem;

/* What the student did with one item. `ai` is Opus's verdict on a typed answer. */
export interface Answer {
  v?: number | boolean | string; idk?: boolean; guessed?: boolean; checked?: boolean;
  ai?: { ok: boolean; why: string; for: string; failed?: boolean };
}

export type StageStatus = "planned" | "active" | "done" | "skipped";
export interface Stage<C = any, S = any> {
  id: string; type: StageType; category: Category; title: string; why: string; say: string;
  concepts: string[]; minutes: number; content: C; state: S; status: StageStatus;
  origin: "director" | "app"; createdAt: number; startedAt?: number; doneAt?: number;
  summary?: string; score?: number; note?: string;
  back?: boolean;      // part of a welcome-back review
  requested?: boolean; // planned to answer the student's own request
  reviewN?: number;    // part of a spaced review (day 1, 3 or 7)
  scope?: "checkpoint" | "final";   // for tests; kept when the step's content is dropped after it's done
}

/* One piece of evidence about some concepts: outcome o (0..1) with weight w. */
export interface Evidence { t: number; c: string[]; o: number; w: number; k: string; g?: 1 }
export interface ConceptMeta {
  taught?: boolean; asked?: number; tested?: { ok: boolean; at: number };
  known?: boolean;     // the student said they already know it (blueprint): a quick check instead of teaching
  focus?: boolean;     // the student flagged it for extra practice
}

export interface Rule { id: string; question: string; answer: string; notSure?: boolean }
/* A mistake to fix later. kind "answer": a question they got wrong (a is the right answer, yours what they said).
   kind "point": a key point their written answer or drawing left out (a is that point). */
export interface Miss { id: string; q: string; a: string; why: string; concepts: string[]; at: number; fixed: boolean; yours?: string; kind?: "answer" | "point"; focused?: boolean;
  pre?: boolean;       // from the pre-quiz or pre-essay: about something not taught yet
}
export interface Review { n: number; due: number; doneAt?: number }
/* icons: one emoji "doodle" each, keyed "m:<map index>", "s:<section id>", "c:<concept id>".
   parents: concept -> the concept (same section) it branches from on the map (Prophase -> Mitosis).
   linkLabels: one per p.map.links entry, by index. v: 3 once icons, parents and the extra links
   exist; older maps get them from an upgrade request (ai/mind.ts). */
export interface MindData { maps: { title: string; concepts: string[] }[]; keywords: Record<string, string[]>; linkLabels: string[]; icons?: Record<string, string>; parents?: Record<string, string>; v?: number; at: number }
export interface BackReview { kind: "quick" | "long"; gapMs: number; from: number; at: number; pending: boolean }

/* How the student wants this one path taught. Every field has a default (see core/settings.ts). */
export type Difficulty = "gentle" | "standard" | "challenging";
export type Style = "concise" | "balanced" | "detailed" | "examples";
export interface PathSettings {
  difficulty: Difficulty;
  style: Style;
  sessionMin: number;                 // minutes of work before a break is suggested
  language: string;                   // "" = English; otherwise what the tutor writes in
  instructions: string;               // the student's own notes to the tutor
  prefs?: Record<string, "less" | "more">;   // step mix for this path only (undefined: the global mix)
}
/* One day's snapshot of a path's mastery, for the growth chart. */
export interface Snap { d: string; pct: number; s: number; l: number; sh: number }

export interface Path {
  v: 3; id: string; title: string; createdAt: number; updatedAt: number;
  hours: number;                      // 0 = "Ensure mastery" (no time limit)
  course?: string;                    // id of the course it belongs to, if any
  folder?: string;                    // legacy: library folder id (migrated to a course)
  settings?: PathSettings;
  history?: Snap[];
  archived?: boolean;
  blueprint?: boolean;               // just mapped: waiting for the student to review the blueprint
  map: KnowledgeMap; bank: Item[];
  sources: { name: string; kind: string; chars: number }[];
  stages: Stage[];
  log: Evidence[];                    // the student model is computed from this
  base?: { at: number; scores: Record<string, { m: number; n: number; right: number; wrong: number; guessed: number; lastAt: number; stability: number; fails: Record<string, number> }> };
  meta: Record<string, ConceptMeta>;
  rules: Rule[]; pending: string[];   // answered and unanswered clarifying questions
  misses: Miss[];
  bankShown?: string[];   // instructor questions whose answer word a finished step has shown the student
  phase: Phase; reviewN: number; reviews: Review[];
  time: { totalMs: number; sinceBreakMs: number; lastActiveAt: number };
  back?: BackReview;
  mind?: MindData; mindSeen: { c: string[]; k: string[] }; mindLast?: number;
  asked: string[]; askedNew: string[];
  request?: Request;                  // the student's request for their very next step, until it's planned
  usage: { calls: number; inChars: number; outChars: number };
}

export const LEVEL_NAME: Record<Level, string> = { solid: "Solid", learning: "Getting there", shaky: "Shaky", new: "Not started" };
export const CAT_NAME: Record<Category, string> = {
  start: "Start", diagnose: "Diagnose", teach: "Teach", practice: "Practice", apply: "Apply",
  connect: "Connect", fix: "Fix", rest: "Rest", test: "Test", review: "Review",
};
