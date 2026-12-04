/* Two smaller AI helpers:
   - the coach: reads the student's study data and writes a short, specific report;
   - flashcards from text: turns a note (or any text) into review cards. */
import { lastDays, streak, sumDays } from "../core/activity";
import { conceptRisks, hourProfile, masteredByWeek, riskScore, typeTable, weekdayProfile } from "../core/insights";
import { LEVEL_NAME, type Path } from "../core/types";
import { progressPct } from "../core/model";
import { examFor, daysUntil } from "../core/planner";
import { Cfg, learnerPhrase, who } from "../core/settings";
import { arr, obj, str } from "../core/util";
import { update } from "../state/store";
import { askJSON, errMsg, isCancel } from "./opus";
import { langNote } from "./prompts";

export interface CoachNote { kind: "strength" | "risk" | "tip"; title: string; detail: string }
export interface CoachReport { headline: string; notes: CoachNote[]; nextSteps: string[]; at: number }
export const Coach = { report: null as CoachReport | null, busy: false, err: "", ctl: null as AbortController | null };

function coachPrompt(paths: Path[]): string {
  const keys = lastDays(30), t = sumDays(keys), prev = sumDays(lastDays(30, keys[0]));
  const hours = hourProfile(keys), days = weekdayProfile(keys), DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const data = {
    last30Days: { minutes: Math.round(t.ms / 60000), activeDays: t.active, accuracy: t.right + t.wrong ? Math.round((t.right / (t.right + t.wrong)) * 100) : null, cardsReviewed: t.cards, stepsDone: t.steps },
    previous30Days: { minutes: Math.round(prev.ms / 60000), activeDays: prev.active },
    streak: streak(), dailyGoalMinutes: Cfg.s.dailyGoalMin,
    minutesByHourOfDay: hours.map((m, h) => (m ? `${h}:00 ${m}m` : "")).filter(Boolean).join(", "),
    minutesByWeekday: days.map((m, i) => `${DAYS[i]} ${m}m`).join(", "),
    stepTypes: typeTable(keys).map((r) => ({ type: r.name, count: r.n, avgScore: r.avg == null ? null : Math.round(r.avg * 100), avgMinutes: Math.round(r.min) })),
    conceptsMasteredPerWeek: masteredByWeek(paths, 6).map((w) => w.n),
    paths: paths.map((p) => { const ex = examFor(p); return { title: p.title, progress: progressPct(p), phase: p.phase, exam: ex ? `${ex.title} in ${daysUntil(ex.date)} days` : null }; }),
    riskiestConcepts: conceptRisks(paths).sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 8).map((r) => ({ concept: r.name, path: r.path.title, level: LEVEL_NAME[r.level], misses: r.fails, faded: r.faded > 0.08 })),
  };
  return `You are the study coach inside MyStudyPath, a study app for ${who()}. The student is ${learnerPhrase()}. Never name the AI model or company behind the app. Read their real study data below and write a short, specific, honest coaching report. Base every point on the numbers; never invent data. Encouraging, plain words, no emoji, no hype.

DATA
${JSON.stringify(data, null, 1)}

WRITE
- "headline": one sentence summing up how their studying is going.
- "notes": 3 to 5 notes. Each has "kind" ("strength", "risk" or "tip"), a "title" of at most 8 words and a "detail" of 1 or 2 sentences naming the specific numbers, concepts or paths behind it. Useful angles: consistency and streaks, time of day they do best, which kinds of steps work best for them (avgScore), exams coming up versus progress, concepts at risk, accuracy trends.
- "nextSteps": 2 to 4 concrete actions for this week, each at most 16 words.
If there's very little data, say so kindly and focus on how to get started.

Reply with only JSON: {"headline":"...","notes":[{"kind":"tip","title":"...","detail":"..."}],"nextSteps":["..."]}${langNote(null)}`;
}

export async function runCoach(paths: Path[]) {
  if (Coach.busy) return;
  Coach.busy = true; Coach.err = ""; const ctl = (Coach.ctl = new AbortController()); update();
  try {
    const v = obj(await askJSON("coach", coachPrompt(paths), { signal: ctl.signal }));
    const notes = arr(v.notes).map(obj).map((n) => ({ kind: (["strength", "risk", "tip"].includes(str(n.kind)) ? str(n.kind) : "tip") as CoachNote["kind"], title: str(n.title), detail: str(n.detail) })).filter((n) => n.title).slice(0, 6);
    Coach.report = { headline: str(v.headline), notes, nextSteps: arr(v.nextSteps).map(str).filter(Boolean).slice(0, 5), at: Date.now() };
  } catch (e) { if (!isCancel(e)) Coach.err = errMsg(e); }
  Coach.busy = false; Coach.ctl = null; update();
}

/* ---- flashcards from text ---- */
export async function cardsFromText(text: string, about: string, n: number, signal?: AbortSignal): Promise<{ front: string; back: string; why: string }[]> {
  const prompt = `You make flashcards inside MyStudyPath, a study app for ${who()}. Never name the AI model or company behind the app. Turn the text below into up to ${n} high-quality flashcards for spaced repetition${about ? ` (topic: ${about})` : ""}.
- One fact or idea per card. Front: a term or a short, specific question (at most 18 words). Back: the answer, at most 20 words. "why": a memory hook or the reason, at most 20 words (may be empty).
- Only facts the text states. Skip trivia. No duplicates. No emoji.

TEXT
${text.slice(0, 40_000)}

Reply with only JSON: {"cards":[{"front":"...","back":"...","why":"..."}]}${langNote(null)}`;
  const v = obj(await askJSON("cards", prompt, { signal }));
  return arr(v.cards).map(obj).map((c) => ({ front: str(c.front), back: str(c.back), why: str(c.why) })).filter((c) => c.front && c.back).slice(0, n);
}
