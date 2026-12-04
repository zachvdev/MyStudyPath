/* App state: one plain state tree plus a version number.
   Code changes the tree, then calls update() (or touch(path) for a saved path);
   every subscribed component re-renders and React patches only what changed,
   which keeps scroll positions, focus and embedded frames in place. */
import { useSyncExternalStore } from "react";
import type { Path, PathSettings } from "../core/types";
import { Storage } from "../runtime/storage";

export interface Source {
  id: string; name: string; kind: string; status: "reading" | "ready" | "error";
  chars: number; text: string; images: Blob[]; info: string;
}
export interface Ingest {
  step: 1 | 2 | 3;
  sources: Source[]; paste: string; title: string; hours: number; note?: string;
  course: string; exam: string; examTitle: string; settings: PathSettings | null;
}
export type PartStatus = "running" | "done" | "error" | "stopped" | "skipped";
export interface BuildPart { status: PartStatus; chars: number; error: string; t0: number; count: number; value?: unknown }
export interface BuildState {
  materials: string; images: Blob[]; title: string; hours: number; hasMaterials: boolean; course?: string;
  exam?: string; examTitle?: string; settings: PathSettings;
  truncated: boolean; dropped: number; sources: { name: string; kind: string; chars: number }[];
  ctl: AbortController; parts: { map: BuildPart; bank: BuildPart };
  names: string[];           // concept names spotted while the map streams in
}
export interface MindUI { tab: number; sel: string | null; view: { cx: number; cy: number; w: number } | null; fitted?: boolean }

export type View = "dashboard" | "library" | "course" | "new" | "build" | "path" | "review" | "planner" | "insights" | "notebook" | "assistant" | "preferences";
export type PathTab = "study" | "roadmap" | "concepts" | "cards" | "guide" | "mistakes" | "notes" | "settings";
/* One small dialog at a time, opened from anywhere. */
export interface Dialog { kind: string; id?: string; data?: any }

export interface AppState {
  boot: "loading" | "ready"; loadError: string;
  view: View; paths: Path[]; pathId: string | null; courseId: string | null; pathTab: PathTab;
  ingest: Ingest; build: BuildState | null;
  ui: {
    mind: MindUI | null; dialog: Dialog | null; palette: boolean; nav: boolean; collapsed: boolean;
    hyper: boolean;                                        // Hyper Focus: only the current step on screen
    concept: { pathId: string; id: string } | null;      // the concept drawer
    note: string | null;                                   // the note open in the notebook
  };
  toast: { text: string; id: number; action?: { label: string; run: () => void } } | null;
}

export const freshIngest = (): Ingest => ({ step: 1, sources: [], paste: "", title: "", hours: 0, course: "", exam: "", examTitle: "", settings: null });

const state: AppState = {
  boot: "loading", loadError: "", view: "dashboard", paths: [], pathId: null, courseId: null, pathTab: "study",
  ingest: freshIngest(), build: null,
  ui: { mind: null, dialog: null, palette: false, nav: false, collapsed: false, hyper: false, concept: null, note: null }, toast: null,
};
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

export const app = (): AppState => state;
/* Listeners are told right away, not later: React batches the re-renders itself, and a text box
   only keeps its cursor where you're typing if its new value renders before the keystroke ends. */
export function update(fn?: (s: AppState) => void) {
  fn?.(state);
  version++;
  listeners.forEach((l) => l());
}
export function useApp(): AppState { useSyncExternalStore(subscribe, () => version); return state; }

export const currentPath = (): Path | null => state.paths.find((p) => p.id === state.pathId) || null;
export const pathById = (id: string | null | undefined): Path | null => (id ? state.paths.find((p) => p.id === id) || null : null);

/* A saved path changed: save it (debounced) and re-render. */
export function touch(p: Path) { p.updatedAt = Date.now(); Storage.save(p); update(); }

let toastTimer = 0, toastId = 0;
export function toast(text: string, action?: { label: string; run: () => void }) {
  state.toast = { text, id: ++toastId, ...(action ? { action } : {}) };
  update();
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { state.toast = null; update(); }, action ? 6000 : 3400);
}
export const openDialog = (kind: string, id?: string, data?: any) => update((s) => { s.ui.dialog = { kind, id, data }; });
export const closeDialog = () => update((s) => { s.ui.dialog = null; });
