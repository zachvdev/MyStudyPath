/* The student's global settings: who they are, how they like to learn, their goals.
   Saved in the "settings" document with the step mix (prefs) and their courses.
   A path's own settings (PathSettings) start from these defaults and can differ. */
import type { Difficulty, Path, PathSettings, Style } from "./types";
import { Learn, cleanPrefs } from "./prefs";
import { arr, num, obj, str } from "./util";
import { isMode, isTheme, type Mode, type Theme } from "./look";

export type LevelOfStudy = "middle" | "high" | "college" | "graduate" | "professional" | "self";
export const LEVELS_OF_STUDY: { id: LevelOfStudy; name: string; learner: string }[] = [
  { id: "middle", name: "Middle school", learner: "a middle school student" },
  { id: "high", name: "High school", learner: "a high school student" },
  { id: "college", name: "College / university", learner: "a college student" },
  { id: "graduate", name: "Graduate school", learner: "a graduate student" },
  { id: "professional", name: "Professional / licensing exam", learner: "an adult preparing for a professional or licensing exam" },
  { id: "self", name: "Learning on my own", learner: "an adult learning on their own" },
];

export interface Settings {
  name: string;               // what to call them ("" = their account name)
  level: LevelOfStudy;
  focusMode: boolean;         // short, one-thing-at-a-time steps (built with ADHD in mind)
  difficulty: Difficulty;     // defaults for new paths
  style: Style;
  sessionMin: number;
  language: string;
  dailyGoalMin: number;       // minutes a day
  week: number[];             // minutes available per weekday, Sunday first (the planner uses it)
  planTime: string;           // when auto-planned sessions start, "HH:MM"
  reviewDays: number[];       // spaced reviews after finishing a path (days)
  autoCards: boolean;         // add flashcards to the review deck from finished steps
  newCardsPerDay: number;
  focusLen: number;           // focus timer: work minutes
  breakLen: number;           // focus timer: break minutes
  theme: Theme;               // Elegant or Electric
  mode: Mode;                 // light, dark, or follow the system
  lookSet: boolean;           // the student picked theme/mode themselves (else defaults apply)
  mindShow: MindShow;         // the mind map's Show filter (remembered between visits)
  onboarded: boolean;
}

export const DEFAULTS: Settings = {
  name: "", level: "college", focusMode: true, difficulty: "standard", style: "balanced", sessionMin: 35, language: "",
  dailyGoalMin: 45, week: [30, 60, 60, 60, 60, 45, 45], planTime: "18:00", reviewDays: [1, 3, 7, 14, 30],
  autoCards: true, newCardsPerDay: 30, focusLen: 25, breakLen: 5, theme: "electric", mode: "dark", lookSet: false, mindShow: "all", onboarded: false,
};

export const Cfg = { s: { ...DEFAULTS } as Settings, accountName: "" };
export const settings = () => Cfg.s;

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
export const DIFFICULTIES: { id: Difficulty; name: string; desc: string }[] = [
  { id: "gentle", name: "Gentle", desc: "Smaller steps, more hints, easier questions first" },
  { id: "standard", name: "Standard", desc: "Paced to your results" },
  { id: "challenging", name: "Challenging", desc: "Harder questions sooner, more application" },
];
export const STYLES: { id: Style; name: string; desc: string }[] = [
  { id: "concise", name: "Concise", desc: "Short and to the point" },
  { id: "balanced", name: "Balanced", desc: "Clear explanations, a few examples" },
  { id: "detailed", name: "Detailed", desc: "Fuller explanations and the why behind things" },
  { id: "examples", name: "Example-first", desc: "Starts from worked examples and analogies" },
];
export const SESSION_LENGTHS = [20, 25, 35, 45, 60];
/* The mind map's Show filter. Each choice includes the ones before it: Getting there also shows
   Solid; Shaky also shows Getting there and Solid; All shows every concept met so far. */
export type MindShow = "solid" | "learning" | "shaky" | "all";
export const MIND_SHOW: { id: MindShow; name: string; title: string }[] = [
  { id: "solid", name: "Solid", title: "Only concepts that are Solid" },
  { id: "learning", name: "Getting there", title: "Solid and Getting there" },
  { id: "shaky", name: "Shaky", title: "Solid, Getting there and Shaky" },
  { id: "all", name: "All", title: "Every concept you've met" },
];
export const LANGUAGES = ["", "Spanish", "French", "German", "Portuguese", "Italian", "Dutch", "Polish", "Turkish", "Arabic", "Hindi", "Chinese (Simplified)", "Japanese", "Korean", "Vietnamese", "Indonesian"];

export function cleanSettings(raw: unknown): Settings {
  const o = obj(raw), d = DEFAULTS;
  const week = arr(o.week).map((x) => num(x, 0, 600, 0));
  const reviewDays = arr(o.reviewDays).map((x) => Math.round(num(x, 1, 365, 0))).filter((x) => x > 0);
  return {
    name: str(o.name).slice(0, 60),
    level: pick(o.level, LEVELS_OF_STUDY.map((l) => l.id), d.level),
    focusMode: typeof o.focusMode === "boolean" ? o.focusMode : d.focusMode,
    difficulty: pick(o.difficulty, ["gentle", "standard", "challenging"] as const, d.difficulty),
    style: pick(o.style, ["concise", "balanced", "detailed", "examples"] as const, d.style),
    sessionMin: num(o.sessionMin, 15, 90, d.sessionMin),
    language: str(o.language).slice(0, 40),
    dailyGoalMin: num(o.dailyGoalMin, 5, 600, d.dailyGoalMin),
    week: week.length === 7 ? week : d.week.slice(),
    planTime: /^\d{2}:\d{2}$/.test(str(o.planTime)) ? str(o.planTime) : d.planTime,
    reviewDays: reviewDays.length ? [...new Set(reviewDays)].sort((a, b) => a - b).slice(0, 8) : d.reviewDays.slice(),
    autoCards: typeof o.autoCards === "boolean" ? o.autoCards : d.autoCards,
    newCardsPerDay: num(o.newCardsPerDay, 0, 500, d.newCardsPerDay),
    focusLen: num(o.focusLen, 5, 120, d.focusLen),
    breakLen: num(o.breakLen, 1, 60, d.breakLen),
    theme: isTheme(o.theme) ? o.theme : d.theme,
    mode: isMode(o.mode) ? o.mode : d.mode,
    lookSet: o.lookSet === true,
    mindShow: pick(o.mindShow, MIND_SHOW.map((m) => m.id), ({ introduced: "all", shaky: "shaky", learning: "learning", solid: "solid" } as Record<string, MindShow>)[String(o.mindWhen)] || d.mindShow),
    onboarded: !!o.onboarded,
  };
}

/* What to call the student: their own choice, else the first word of their account name. */
export const displayName = () => (Cfg.s.name || Cfg.accountName.split(/\s+/)[0] || "").trim();
export const learnerPhrase = () => (LEVELS_OF_STUDY.find((l) => l.id === Cfg.s.level) || LEVELS_OF_STUDY[2]).learner;

/* Who every prompt says it's for. */
export function who(): string {
  return Cfg.s.focusMode
    ? "a student who learns best with clear, short, one-thing-at-a-time steps (the app is built with ADHD-friendly design)"
    : "a serious student who wants thorough, well-structured study steps";
}

/* A path's settings, filled in from the defaults. */
export function pathSettings(p: Path): PathSettings {
  const s = p.settings, d = Cfg.s;
  return {
    difficulty: s?.difficulty || d.difficulty, style: s?.style || d.style,
    sessionMin: s?.sessionMin || d.sessionMin, language: s ? s.language : d.language,
    instructions: s?.instructions || "", prefs: s?.prefs,
  };
}
export function newPathSettings(over: Partial<PathSettings> = {}): PathSettings {
  const d = Cfg.s;
  return { difficulty: d.difficulty, style: d.style, sessionMin: d.sessionMin, language: d.language, instructions: "", ...over };
}
/* The step mix that applies on a path: its own if it has one, else the global one. */
export const prefsFor = (p: Path | null | undefined) => (p && p.settings && p.settings.prefs ? cleanPrefs(p.settings.prefs) : Learn.prefs);
