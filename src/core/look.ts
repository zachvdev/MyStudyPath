/* Appearance: a theme (Elegant or Electric) and a mode (light, dark, or follow the system).
   Applied as data-theme and data-mode on <html>; the stylesheet does the rest. The settings
   document is the source of truth; a copy in localStorage lets the next visit paint in the
   right colours before settings load (index.html reads it before first paint). */
export type Theme = "elegant" | "electric";
export type Mode = "auto" | "light" | "dark";

export const THEMES: { id: Theme; name: string; desc: string }[] = [
  { id: "electric", name: "Electric", desc: "Near-black, mint green and a crisp geometric sans" },
  { id: "elegant", name: "Elegant", desc: "Warm grays, a soft clay accent and a light serif" },
];
export const MODES: { id: Mode; name: string }[] = [
  { id: "light", name: "Light" }, { id: "dark", name: "Dark" }, { id: "auto", name: "Auto" },
];
export const isTheme = (v: unknown): v is Theme => v === "elegant" || v === "electric";
export const isMode = (v: unknown): v is Mode => v === "auto" || v === "light" || v === "dark";

const KEY = "msp-look";
// Browser bar colour (the page background) and favicon colour per theme and mode.
const BAR: Record<string, string> = { "elegant-light": "#f6f5f1", "elegant-dark": "#1f1e1d", "electric-light": "#f3f6f5", "electric-dark": "#0b0d0d" };
const MARK: Record<Theme, string> = { elegant: "C4643F", electric: "2FCF94" };

export const DEFAULT_LOOK: { theme: Theme; mode: Mode } = { theme: "electric", mode: "dark" };
export const Look = { theme: DEFAULT_LOOK.theme, mode: DEFAULT_LOOK.mode, chosen: false, onChange: () => {} };
let watching = false;

const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
export const resolvedMode = (): "light" | "dark" => (Look.mode === "auto" ? (systemDark() ? "dark" : "light") : Look.mode);

function paint() {
  const root = document.documentElement, m = resolvedMode();
  if (root.dataset.theme !== Look.theme) root.dataset.theme = Look.theme;
  if (root.dataset.mode !== m) root.dataset.mode = m;
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (bar) bar.content = BAR[`${Look.theme}-${m}`];
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) icon.href = icon.href.replace(/%23(C4643F|2FCF94)/gi, "%23" + MARK[Look.theme]);
}

/* chosen: the student picked this look (rather than getting the default). Only a chosen look
   is replayed from the cache at the next start, so changing the default reaches everyone else. */
export function applyLook(theme: Theme, mode: Mode, chosen: boolean) {
  const changed = theme !== Look.theme || mode !== Look.mode || chosen !== Look.chosen;
  Look.theme = theme; Look.mode = mode; Look.chosen = chosen;
  paint();
  if (changed) { try { localStorage.setItem(KEY, JSON.stringify({ theme, mode, chosen })); } catch { /* storage may be blocked */ } }
  if (!watching && typeof matchMedia === "function") {
    watching = true;
    // In Auto, follow the system as it switches (sunset schedules, OS toggles).
    matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (Look.mode === "auto") { paint(); Look.onChange(); } });
  }
}

/* What index.html already painted (a chosen look from the cache, else the default); used until settings load. */
export function readCachedLook(): { theme: Theme; mode: Mode; chosen: boolean } {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (o.chosen === true && isTheme(o.theme) && isMode(o.mode)) return { theme: o.theme, mode: o.mode, chosen: true };
  } catch { /* fall through to the default */ }
  return { ...DEFAULT_LOOK, chosen: false };
}
