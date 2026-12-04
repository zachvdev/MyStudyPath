/* The focus timer (Pomodoro style): a work block, then a short break. Finished work blocks
   are logged as focus minutes for the day. It survives a reload on this device. */
import { logFocus } from "./activity";
import { Cfg } from "./settings";
import { MIN } from "./util";

export type FocusMode = "idle" | "focus" | "break";
export interface FocusState { mode: FocusMode; endsAt: number; left: number; paused: boolean; rounds: number; total: number }
const KEY = "mystudypath.focus";
export const Focus: FocusState & { onDone: (m: FocusMode) => void } = {
  mode: "idle", endsAt: 0, left: 0, paused: false, rounds: 0, total: 0, onDone: () => {},
};
(() => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && v.mode) Object.assign(Focus, v); } catch { /* fresh */ } })();
const save = () => { try { const { onDone: _x, ...rest } = Focus; localStorage.setItem(KEY, JSON.stringify(rest)); } catch { /* memory only */ } };

export const focusLeft = (now = Date.now()) => (Focus.mode === "idle" ? 0 : Focus.paused ? Focus.left : Math.max(0, Focus.endsAt - now));
export function startFocus(mode: "focus" | "break" = "focus") {
  const len = (mode === "focus" ? Cfg.s.focusLen : Cfg.s.breakLen) * MIN;
  Object.assign(Focus, { mode, endsAt: Date.now() + len, left: len, paused: false, total: len });
  save();
}
export function pauseFocus() { if (Focus.mode === "idle") return; if (Focus.paused) { Focus.endsAt = Date.now() + Focus.left; Focus.paused = false; } else { Focus.left = focusLeft(); Focus.paused = true; } save(); }
export function stopFocus() {
  // A work block stopped early still counts for the minutes actually spent.
  if (Focus.mode === "focus") { const done = Math.round((Focus.total - focusLeft()) / MIN); if (done >= 1) logFocus(done); }
  Object.assign(Focus, { mode: "idle", endsAt: 0, left: 0, paused: false, total: 0 }); save();
}
/* Called every second by the timer widget. */
export function tickFocus() {
  if (Focus.mode === "idle" || Focus.paused || focusLeft() > 0) return;
  const was = Focus.mode;
  if (was === "focus") { logFocus(Math.round(Focus.total / MIN)); Focus.rounds++; }
  Object.assign(Focus, { mode: "idle", endsAt: 0, left: 0, paused: false, total: 0 }); save();
  Focus.onDone(was);
}
