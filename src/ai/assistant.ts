/* The study assistant: a chat about all of the student's studying (not one path), with tools
   that read their progress and act on their own data: put things on the calendar, add to-dos,
   plan the week, make flashcards, ask a path for a kind of step, save notes. Every action it
   takes is listed under its answer with an Undo. */
import { dayKey, lastDays, streak, sumDays, weekKeys } from "../core/activity";
import { courseById, courseLabel, courseOf, sortedCourses } from "../core/courses";
import { conceptRisks, needsAttention, riskScore, typeTable } from "../core/insights";
import { counts, level, progressPct, strength } from "../core/model";
import { addNote, deleteNote } from "../core/notes";
import { PHASE_NAME, currentStage, dueReview, openMisses } from "../core/path";
import { addEvent, addTask, daysUntil, evPaths, examFor, openTasks, planWeek, removeEvent, removeTask, upcoming, type EventKind } from "../core/planner";
import { REQUESTS, type RequestKind } from "../core/prefs";
import { Cfg, displayName, learnerPhrase, pathSettings, who } from "../core/settings";
import { addCards, cardsOf, deleteCard, dueCount } from "../core/srs";
import { LEVEL_NAME, type Path } from "../core/types";
import { arr, fmtMin, obj, str } from "../core/util";
import { app, update } from "../state/store";
import { askText, errMsg, isCancel, type Tool } from "./opus";
import { makeRequest } from "./planner";

export interface ActionLog { label: string; undo?: () => void; undone?: boolean }
export interface ATurn { role: "user" | "assistant"; content: string; actions?: ActionLog[] }
export const Assistant = { turns: [] as ATurn[], draft: "", busy: false, live: "", err: "", ctl: null as AbortController | null, pending: [] as ActionLog[], tool: "" };

const live = () => app().paths.filter((p) => !p.archived);
function findPath(ref: unknown): Path | null {
  const q = str(ref).toLowerCase(); if (!q) return null;
  const ps = live();
  return ps.find((p) => p.id.toLowerCase() === q) || ps.find((p) => p.title.toLowerCase() === q) || ps.find((p) => p.title.toLowerCase().includes(q) || q.includes(p.title.toLowerCase())) || null;
}
const need = (p: Path | null, ref: unknown): Path => { if (!p) throw new Error(`No path called "${str(ref)}". Call get_overview for the list.`); return p; };
const pathLine = (p: Path) => {
  const c = counts(p), ex = examFor(p), st = currentStage(p);
  return { id: p.id, title: p.title, course: courseById(courseOf(p))?.name || null, phase: PHASE_NAME(p), progress: `${progressPct(p)}%`, solid: `${c.solid}/${p.map.concepts.length}`,
    time: fmtMin(p.time.totalMs), exam: ex ? { title: ex.title, date: ex.date, daysLeft: daysUntil(ex.date) } : null, next: st ? st.title : null,
    reviewDue: !!dueReview(p), cardsDue: dueCount(p.id), openMistakes: openMisses(p).length };
};
const log = (a: ActionLog) => { Assistant.pending.push(a); update(); };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function tools(): Tool[] {
  return [
    { name: "get_overview", description: "The student's whole picture: today's date, streak, study time, goals, courses, every study path with progress, exams, next step, reviews and flashcards due, upcoming exams and deadlines, open to-dos.", inputSchema: { type: "object", properties: {} },
      execute: () => {
        const wk = sumDays(weekKeys(0)), st = streak();
        return { today: dayKey(), weekday: new Date().toLocaleDateString("en-US", { weekday: "long" }), streakDays: st.current, studiedThisWeek: fmtMin(wk.ms), dailyGoal: `${Cfg.s.dailyGoalMin} min`,
          courses: sortedCourses().map((c) => courseLabel(c)), paths: live().map(pathLine), cardsDueToday: dueCount(undefined, Cfg.s.newCardsPerDay),
          upcoming: upcoming(30).map((e) => ({ kind: e.kind, title: e.title, date: e.date, daysLeft: daysUntil(e.date), ...(evPaths(e).length ? { forPaths: evPaths(e).map((id) => app().paths.find((p) => p.id === id)?.title).filter(Boolean) } : {}) })), todos: openTasks().slice(0, 12).map((t) => ({ title: t.title, due: t.due || null })) };
      } },
    { name: "get_path_details", description: "One study path in depth: sections with every concept's level and strength, the weakest concepts, open mistakes, recent steps and the student's settings for it.", inputSchema: { type: "object", properties: { path: { type: "string", description: "Path id or title" } }, required: ["path"] },
      execute: (i) => {
        const p = need(findPath(i?.path), i?.path), ps = pathSettings(p);
        return { ...pathLine(p), learner: p.map.learner, summary: p.map.summary, settings: { difficulty: ps.difficulty, style: ps.style, language: ps.language || "English" },
          sections: p.map.sections.map((s) => ({ name: s.name, concepts: p.map.concepts.filter((c) => c.section === s.id).map((c) => `${c.name}: ${LEVEL_NAME[level(p, c.id)]} (${Math.round(strength(p, c.id) * 100)}%)`) })),
          weakest: needsAttention([p], 8).map((r) => r.name), mistakes: openMisses(p).slice(-8).map((m) => ({ q: m.q, answer: m.a })),
          recentSteps: p.stages.filter((s) => s.status === "done").slice(-8).map((s) => `${s.title}: ${s.summary || "done"}`) };
      } },
    { name: "find_concepts", description: "Search every path's concepts by words; returns matching concepts with their explanation, facts and the student's level.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      execute: (i) => {
        const words = str(i?.query).toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        const out: unknown[] = [];
        for (const p of live()) for (const c of p.map.concepts) {
          const hay = `${c.name} ${c.explain} ${c.facts.join(" ")}`.toLowerCase();
          const hits = words.filter((w) => hay.includes(w)).length;
          if (hits) out.push({ hits, path: p.title, name: c.name, level: LEVEL_NAME[level(p, c.id)], explain: c.explain, facts: c.facts.slice(0, 6) });
        }
        return (out as { hits: number }[]).sort((a, b) => b.hits - a.hits).slice(0, 8);
      } },
    { name: "get_insights", description: "Study analytics for the last 30 days: time, accuracy, active days, which kinds of steps go best, the riskiest concepts.", inputSchema: { type: "object", properties: {} },
      execute: () => {
        const keys = lastDays(30), t = sumDays(keys);
        return { minutes: Math.round(t.ms / 60000), activeDays: t.active, accuracy: t.right + t.wrong ? `${Math.round((t.right / (t.right + t.wrong)) * 100)}%` : null, cardsReviewed: t.cards,
          stepTypes: typeTable(keys).map((r) => ({ type: r.name, count: r.n, avgScore: r.avg == null ? null : `${Math.round(r.avg * 100)}%`, avgMinutes: Math.round(r.min) })),
          riskiest: conceptRisks(live()).sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 8).map((r) => ({ concept: r.name, path: r.path.title, level: LEVEL_NAME[r.level], misses: r.fails })) };
      } },
    { name: "add_calendar_event", description: "Put an exam, deadline, class or study session on the student's calendar.", inputSchema: { type: "object", properties: {
        title: { type: "string" }, kind: { type: "string", enum: ["exam", "deadline", "session", "class", "other"] }, date: { type: "string", description: "YYYY-MM-DD" },
        time: { type: "string", description: "HH:MM, 24-hour (optional)" }, minutes: { type: "number" }, path: { type: "string", description: "Path id or title (optional)" }, paths: { type: "array", items: { type: "string" }, description: "Several path ids or titles, for an exam or deadline that covers more than one (optional)" } }, required: ["title", "kind", "date"] },
      execute: (i) => {
        const date = str(i?.date); if (!DAY_RE.test(date)) throw new Error("date must be YYYY-MM-DD");
        const ps = [...new Set([...(Array.isArray(i?.paths) ? i.paths : []), ...(i?.path ? [i.path] : [])].map((x: unknown) => findPath(x)).filter(Boolean))] as Path[], p = ps[0] || null;
        const kind = (["exam", "deadline", "session", "class", "other"].includes(str(i?.kind)) ? str(i?.kind) : "other") as EventKind;
        const e = addEvent({ kind, title: str(i?.title).slice(0, 120) || "Event", date, ...(/^\d{2}:\d{2}$/.test(str(i?.time)) ? { time: str(i.time) } : {}), ...(i?.minutes ? { dur: Math.max(5, Math.min(600, Number(i.minutes) || 60)) } : {}), ...(p ? { paths: ps.map((x) => x.id), ...(courseOf(p) ? { course: courseOf(p)! } : {}) } : {}) });
        log({ label: `Added "${e.title}" on ${e.date}`, undo: () => removeEvent(e.id) });
        return { ok: true, id: e.id };
      } },
    { name: "add_todo", description: "Add a to-do to the student's list.", inputSchema: { type: "object", properties: { title: { type: "string" }, due: { type: "string", description: "YYYY-MM-DD (optional)" }, path: { type: "string" } }, required: ["title"] },
      execute: (i) => {
        const p = i?.path ? findPath(i.path) : null;
        const t = addTask({ title: str(i?.title).slice(0, 160), ...(DAY_RE.test(str(i?.due)) ? { due: str(i.due) } : {}), ...(p ? { path: p.id } : {}), pri: 1 });
        log({ label: `Added to-do "${t.title}"`, undo: () => removeTask(t.id) });
        return { ok: true };
      } },
    { name: "plan_my_week", description: "Fill the next 7 days of the calendar with study sessions, spread across paths by exam dates and work left, within the student's weekly availability. Replaces sessions it planned before.", inputSchema: { type: "object", properties: {} },
      execute: () => {
        const made = planWeek({ paths: live(), week: Cfg.s.week, sessionMin: Cfg.s.sessionMin, time: Cfg.s.planTime, reviewMin: dueCount() ? 15 : 0 });
        log({ label: `Planned ${made.length} study sessions for the week` });
        return { sessions: made.map((e) => ({ date: e.date, time: e.time, minutes: e.dur, title: e.title })) };
      } },
    { name: "add_flashcards", description: "Add flashcards to a path's review deck (due today).", inputSchema: { type: "object", properties: { path: { type: "string" }, cards: { type: "array", items: { type: "object", properties: { front: { type: "string" }, back: { type: "string" } }, required: ["front", "back"] } } }, required: ["path", "cards"] },
      execute: (i) => {
        const p = need(findPath(i?.path), i?.path), before = new Set(cardsOf(p.id).map((c) => c.id));
        const n = addCards(p.id, arr(i?.cards).map(obj).map((c) => ({ front: str(c.front), back: str(c.back) })).slice(0, 30), "ai", true);
        const added = cardsOf(p.id).filter((c) => !before.has(c.id));
        log({ label: `Added ${n} flashcard${n === 1 ? "" : "s"} to ${p.title}`, undo: () => added.forEach(deleteCard) });
        return { added: n };
      } },
    { name: "request_next_step", description: `Ask a path to make its very next step a certain kind: ${REQUESTS.map((r) => `${r.kind} (${r.name})`).join(", ")}.`, inputSchema: { type: "object", properties: { path: { type: "string" }, kind: { type: "string", enum: REQUESTS.map((r) => r.kind) }, concepts: { type: "array", items: { type: "string" }, description: "Concept names to focus on (optional)" } }, required: ["path", "kind"] },
      execute: (i) => {
        const p = need(findPath(i?.path), i?.path), kind = str(i?.kind) as RequestKind;
        if (!REQUESTS.some((r) => r.kind === kind)) throw new Error("Unknown kind");
        if (p.phase !== "learning" && p.phase !== "bonus") throw new Error("That path isn't in a learning phase right now.");
        const names = arr(i?.concepts).map((x) => str(x).toLowerCase());
        const ids = p.map.concepts.filter((c) => names.some((n) => c.name.toLowerCase().includes(n))).map((c) => c.id);
        makeRequest(p, kind, ids);
        log({ label: `${p.title}: next step will be "${REQUESTS.find((r) => r.kind === kind)!.name}"` });
        return { ok: true };
      } },
    { name: "save_note", description: "Save a note to the student's notebook (Markdown-light: **bold**, - bullets).", inputSchema: { type: "object", properties: { title: { type: "string" }, body: { type: "string" }, path: { type: "string" } }, required: ["title", "body"] },
      execute: (i) => {
        const p = i?.path ? findPath(i.path) : null;
        const n = addNote({ title: str(i?.title), body: String(i?.body ?? ""), kind: "saved", ...(p ? { path: p.id } : {}) });
        log({ label: `Saved note "${n.title}"`, undo: () => deleteNote(n.id) });
        return { ok: true };
      } },
  ];
}

function intro(): string {
  const name = displayName();
  return `You are the study assistant inside MyStudyPath, a study app for ${who()}. You help with all of their studying: planning, explaining, quizzing, motivation, and making sense of their progress. ${name ? `Their name is ${name}. ` : ""}They are ${learnerPhrase()}. Today is ${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })} (${dayKey()}).
In anything they see, never name the AI model or company behind the app; if you need to, say "your assistant".

HOW TO WORK
- Use the tools to look at their real data before you answer anything about their progress, schedule or paths. Don't guess numbers.
- You may act with the tools when they ask for it or clearly want it (planning their week, adding an exam they mention, making flashcards, asking a path for a kind of step, saving a note). Say plainly what you did. Don't take actions they didn't ask for.
- Dates: work out exact dates from today. Use YYYY-MM-DD for tools.
- "Quiz me": ask ONE question at a time from their weakest concepts (find them with the tools), wait for their answer, then say if it's right and why, then the next.
- "Explain a topic": a clear, short explanation pitched at them, with one example, then one quick check question.
- Keep answers short and scannable: short paragraphs or a few bullets, no headings, no emoji. Under 180 words unless they ask for more.
- For a text diagram, use \`\`\` fences.
- Their study paths are where the real teaching happens; point them to the right path and step when that's better than a chat answer.
- If they seem stressed or overwhelmed, respond with warmth first; suggest a break or a smaller plan. If something sounds serious, gently encourage them to talk with someone they trust or a professional.
- Off-topic requests (not about learning, studying, school or their goals): one friendly sentence, then steer back.`;
}

export async function assistantSend(text?: string) {
  const A = Assistant, q = str(text != null ? text : A.draft);
  if (!q || A.busy) return;
  A.turns.push({ role: "user", content: q });
  A.busy = true; A.live = ""; A.err = ""; A.pending = []; A.tool = "";
  if (text == null) A.draft = "";
  const ctl = (A.ctl = new AbortController());
  update();
  try {
    let hist = A.turns.slice(-12).map(({ role, content }) => ({ role, content }));
    while (hist.length && hist[0].role !== "user") hist = hist.slice(1);
    const wrapped = tools().map((t) => ({ ...t, execute: (i: unknown) => { A.tool = t.name; update(); try { return t.execute(i); } finally { A.tool = ""; } } }));
    const answer = await askText([{ role: "user", content: intro() }, ...hist], {
      signal: ctl.signal, role: "assistant", tools: wrapped, onText: (t) => { if (A.ctl === ctl) { A.live = t; update(); } },
    });
    if (A.ctl !== ctl) return;
    A.turns.push({ role: "assistant", content: answer, actions: A.pending });
  } catch (e) {
    if (A.ctl !== ctl) return;
    if (isCancel(e)) { if (A.live) A.turns.push({ role: "assistant", content: A.live + " …", actions: A.pending }); }
    else { A.err = errMsg(e); if (A.pending.length) A.turns.push({ role: "assistant", content: "", actions: A.pending }); }
  }
  A.busy = false; A.live = ""; A.ctl = null; A.pending = []; A.tool = "";
  update();
}
export function assistantStop() { Assistant.ctl?.abort(); }
export function assistantClear() { Assistant.ctl?.abort(); Object.assign(Assistant, { turns: [], busy: false, live: "", err: "", ctl: null, pending: [], tool: "" }); update(); }
export function undoAction(a: ActionLog) { if (a.undo && !a.undone) { a.undo(); a.undone = true; update(); } }
export const TOOL_LABEL: Record<string, string> = {
  get_overview: "Looking at your overview", get_path_details: "Reading your path", find_concepts: "Searching your concepts", get_insights: "Checking your stats",
  add_calendar_event: "Adding to your calendar", add_todo: "Adding a to-do", plan_my_week: "Planning your week", add_flashcards: "Making flashcards",
  request_next_step: "Setting your next step", save_note: "Saving a note",
};
