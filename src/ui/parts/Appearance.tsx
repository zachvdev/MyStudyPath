/* Appearance controls: theme tiles with a small live preview, the Light / Dark / Auto switch,
   and the compact mode switch at the foot of the sidebar. All of them write Settings.theme and
   Settings.mode; saveSettings() applies the look (core/look.ts). */
import { MODES, THEMES, resolvedMode, type Mode, type Theme } from "../../core/look";
import { Cfg } from "../../core/settings";
import { saveSettings } from "../../state/data";
import { cx } from "../dom";
import { IconAuto, IconMoon, IconSun } from "../icons";

export function setLook(patch: { theme?: Theme; mode?: Mode }) {
  Cfg.s = { ...Cfg.s, ...patch, lookSet: true };
  saveSettings();
}

// The preview tiles can't borrow the page's tokens (only one theme is live at a time),
// so each tile carries its theme's own colours for the mode now showing.
const PV: Record<Theme, Record<"light" | "dark", Record<string, string>>> = {
  elegant: {
    light: { bg: "#f6f5f1", card: "#fdfcfa", side: "#efeee9", ink: "#2d2c29", line: "#e7e4dc", acc: "#c4643f", onacc: "#ffffff", mute: "#b5b1a8" },
    dark: { bg: "#1f1e1d", card: "#262624", side: "#1a1918", ink: "#ebe9e4", line: "#33322f", acc: "#d97757", onacc: "#ffffff", mute: "#5b5954" },
  },
  electric: {
    light: { bg: "#f3f6f5", card: "#ffffff", side: "#fbfcfc", ink: "#0d1311", line: "#e1e7e4", acc: "#10a573", onacc: "#04140d", mute: "#b9c2be" },
    dark: { bg: "#0b0d0d", card: "#111413", side: "#080a0a", ink: "#eef3f1", line: "#1e2423", acc: "#34d399", onacc: "#04140d", mute: "#39423f" },
  },
};
const FONT: Record<Theme, string> = { elegant: '"Newsreader",Georgia,serif', electric: '"Outfit",system-ui,sans-serif' };

function Preview({ theme }: { theme: Theme }) {
  const c = PV[theme][resolvedMode()];
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(c)) vars["--pv-" + k] = v;
  return (
    <span className={cx("pv", theme)} style={vars} aria-hidden="true">
      <span className="pv-side"><i className="on" /><i /><i /><i /></span>
      <span className="pv-main">
        <span className="pv-t" style={{ fontFamily: FONT[theme] }}>{theme === "electric" ? "Study path" : "Good evening"}</span>
        <span className="pv-card"><span className="pv-l" /><span className="pv-l s" /><span className="pv-row"><span className="pv-btn" /><span className="pv-chip" /></span></span>
      </span>
    </span>
  );
}

export function ThemePicker() {
  const now = Cfg.s.theme;
  return (
    <div className="looks" role="radiogroup" aria-label="Theme">
      {THEMES.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={now === t.id} className={cx("look", now === t.id && "on")} onClick={() => setLook({ theme: t.id })}>
          <Preview theme={t.id} />
          <span className="look-n"><b>{t.name}</b><span className="meta">{t.desc}</span></span>
        </button>
      ))}
    </div>
  );
}

const MODE_ICON: Record<Mode, () => any> = { light: IconSun, dark: IconMoon, auto: IconAuto };

export function ModeSeg() {
  const m = Cfg.s.mode;
  return (
    <div className="seg mode-seg" role="radiogroup" aria-label="Light or dark">
      {MODES.map((o) => { const Ic = MODE_ICON[o.id]; return (
        <button key={o.id} type="button" role="radio" aria-checked={m === o.id} className={m === o.id ? "on" : ""} onClick={() => setLook({ mode: o.id })}><Ic />{o.name}</button>
      ); })}
    </div>
  );
}

/* Sidebar foot: three small icon buttons. */
export function ModeSwitch() {
  const m = Cfg.s.mode;
  return (
    <div className="sn-mode" role="radiogroup" aria-label="Light or dark">
      {MODES.map((o) => { const Ic = MODE_ICON[o.id]; const label = o.id === "auto" ? "Auto: match my device" : `${o.name} mode`; return (
        <button key={o.id} type="button" role="radio" aria-checked={m === o.id} className={m === o.id ? "on" : ""} title={label} aria-label={label} onClick={() => setLook({ mode: o.id })}><Ic /></button>
      ); })}
    </div>
  );
}

export function modeHint(): string {
  return Cfg.s.mode === "auto" ? `Auto follows your device, which is in ${resolvedMode()} mode right now.` : "Auto follows your device's setting, including any sunset schedule.";
}
