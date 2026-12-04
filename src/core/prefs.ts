/* The student's own controls over what Opus plans:
   - Preferences: how much of each kind of step they want, for every course, until they change it.
   - Request Quiz: a quiz as their very next step, once.
   Neither comes from the chat: the chat only tells the planner what's shaky. */

export type Level = "less" | "default" | "more";
export interface PrefGroup { id: string; name: string; desc: string; plan: string }

/* "plan" is how the planner is told which stages the group means. */
export const PREF_GROUPS: PrefGroup[] = [
  { id: "diagrams", name: "Diagrams", desc: "Interactive models, and pictures on reading pages", plan: "diagrams: explore stages, and the \"visual\" field on reading pages" },
  { id: "reading", name: "Reading", desc: "Short pages with a question after each", plan: "reading stages" },
  { id: "flashcards", name: "Flashcards", desc: "Flip a card, then say if you knew it", plan: "flashcards stages" },
  { id: "quizzes", name: "Practice quizzes", desc: "Questions with feedback after each one", plan: "quiz stages in practice mode (never checkpoints or the final test)" },
  { id: "dragdrop", name: "Drag and drop", desc: "Matching, putting in order, sorting", plan: "match, order and sort stages" },
  { id: "writing", name: "Writing", desc: "Explaining in your own words, blank-page recall", plan: "explain and blank stages" },
  { id: "drawing", name: "Drawing", desc: "Sketching a process or structure from memory", plan: "draw stages" },
  { id: "connect", name: "Connecting ideas", desc: "Linking how one idea leads to another", plan: "connect stages" },
];
export const LEVELS: { id: Level; name: string }[] = [{ id: "less", name: "Less" }, { id: "default", name: "Default" }, { id: "more", name: "More" }];

export type Prefs = Record<string, Level>;
/* The loaded preferences (set at boot and whenever the student changes them). */
export const Learn = { prefs: {} as Prefs };

export function cleanPrefs(raw: unknown): Prefs {
  const out: Prefs = {}, o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const g of PREF_GROUPS) if (o[g.id] === "less" || o[g.id] === "more") out[g.id] = o[g.id] as Level;
  return out;
}
export const prefsChanged = (p: Prefs) => Object.keys(p).length;

/* For the planner. Empty when everything is Default. */
export function prefsForPlanner(p: Prefs = Learn.prefs): string {
  const more = PREF_GROUPS.filter((g) => p[g.id] === "more"), less = PREF_GROUPS.filter((g) => p[g.id] === "less");
  if (!more.length && !less.length) return "";
  const lines = [
    `HOW MUCH OF EACH KIND OF STEP THE STUDENT WANTS (their own Preferences, for all their courses. Follow them in every plan):`,
    ...more.map((g) => `- MORE ${g.plan}: use noticeably more often than you normally would, while keeping some variety.`),
    ...less.map((g) => `- LESS ${g.plan}: use rarely, only when it's clearly the best way to learn something.`),
    `Every other kind of stage: your normal judgment. Preferences never change the diagnose stages, checkpoints, the final test, fix stages or breaks.`,
  ];
  if (p.diagrams === "more") lines.push(`With diagrams on More, give most reading pages a "visual".`);
  if (p.diagrams === "less") lines.push(`With diagrams on Less, give a reading page a "visual" only when a picture is essential.`);
  return lines.join("\n");
}

/* ---- Requests: a one-time ask for what the very next step should be ---- */
export type RequestKind = "quiz" | "flashcards" | "reteach" | "visual" | "harder" | "exam" | "fix";
export interface Request { kind: RequestKind; at: number; concepts?: string[]; minutes?: number }
export const REQUESTS: { kind: RequestKind; name: string; desc: string }[] = [
  { kind: "quiz", name: "Quick quiz", desc: "5 to 8 questions on what you're learning now" },
  { kind: "flashcards", name: "Flashcards", desc: "A deck on what you've met so far" },
  { kind: "reteach", name: "Explain it another way", desc: "A fresh reading with new examples" },
  { kind: "visual", name: "Show me a diagram", desc: "An interactive model to play with" },
  { kind: "harder", name: "Challenge me", desc: "Harder, application-style questions" },
  { kind: "exam", name: "Timed practice exam", desc: "Exam conditions, answers at the end" },
  { kind: "fix", name: "Work on my mistakes", desc: "Go through what you got wrong" },
];
