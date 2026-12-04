/* The kinds of steps and which categories each may serve. */
import type { Category, StageType } from "./types";

export const TYPE_NAME: Record<StageType, string> = {
  intro: "Your path", clarify: "Quick questions", quiz: "Quiz", reading: "Reading", explore: "Explore",
  flashcards: "Flashcards", order: "Put in order", match: "Match", sort: "Sort", explain: "Explain it",
  connect: "Connect the dots", draw: "Draw", blank: "Blank page", fixit: "Fix mistakes", break: "Break",
};

export const TYPE_CATS: Record<StageType, Category[]> = {
  intro: ["start"], clarify: ["start", "teach"], quiz: ["practice", "diagnose", "test", "review"],
  reading: ["teach", "review"], explore: ["teach", "connect", "apply", "review"], flashcards: ["practice", "review"],
  order: ["practice", "apply", "review"], match: ["practice", "review"], sort: ["practice", "apply", "review"],
  explain: ["apply", "diagnose", "practice", "review"], connect: ["connect", "apply", "review"],
  draw: ["apply", "review", "practice"], blank: ["practice", "review", "apply"], fixit: ["fix"], break: ["rest"],
};

export const WHO = "a student who learns best with clear, short, one-thing-at-a-time steps (the app is built for students with ADHD)";
