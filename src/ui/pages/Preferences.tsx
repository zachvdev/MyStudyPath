/* Preferences: how it looks (theme, light or dark), who you are, how you like to be taught by default, your goals and week,
   reviews and flashcards, the focus timer, read-aloud, and your data (backup, restore, reset). */
import { useRef, useState } from "react";
import { Activity } from "../../core/activity";
import { backup, restore } from "../../core/backup";
import { Courses } from "../../core/courses";
import { Notes } from "../../core/notes";
import { Planner } from "../../core/planner";
import { LEVELS, Learn, PREF_GROUPS, prefsChanged, type Level } from "../../core/prefs";
import { Cfg, DEFAULTS, LEVELS_OF_STUDY, displayName, type Settings } from "../../core/settings";
import { Deck } from "../../core/srs";
import type { PathSettings } from "../../core/types";
import { plural } from "../../core/util";
import { ModelSeen } from "../../ai/opus";
import { extras } from "../../runtime/claude";
import { Storage, migrate } from "../../runtime/storage";
import { app, toast, update, useApp } from "../../state/store";
import { saveSettings, settingsBody } from "../../state/data";
import { RATES, Voice, setRate, setVoice, voiceName } from "../../voice/voice";
import { canDictate } from "../../voice/dictate";
import { MIC_MISSING, VOICE_MISSING } from "../shell";
import { IconDownload, IconUpload, IconTrash } from "../icons";
import { Card, Confirm, Field, Seg, Masonry } from "../kit";
import { StyleFields } from "./NewPath";
import { offerFile } from "../path/Guide";
import { cx } from "../dom";
import { applyLook } from "../../core/look";
import { ModeSeg, ThemePicker, modeHint } from "../parts/Appearance";

const REVIEW_CHOICES = [1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function Preferences() {
  useApp();
  const c = Cfg.s, set = <K extends keyof Settings>(k: K, v: Settings[K]) => { Cfg.s = { ...Cfg.s, [k]: v }; saveSettings(); };
  // Default teaching settings, edited through the same fields a path uses.
  const teach: PathSettings = { difficulty: c.difficulty, style: c.style, sessionMin: c.sessionMin, language: c.language, instructions: "" };
  const onTeach = () => { Cfg.s = { ...Cfg.s, difficulty: teach.difficulty, style: teach.style, sessionMin: teach.sessionMin, language: teach.language }; saveSettings(); };
  const setMix = (id: string, v: Level) => { const next = { ...Learn.prefs }; if (v === "default") delete next[id]; else next[id] = v; Learn.prefs = next; saveSettings(); };
  const [confirm, setConfirm] = useState(false);
  const file = useRef<HTMLInputElement | null>(null);
  const s = app();
  const calls = s.paths.reduce((n, p) => n + (p.usage?.calls || 0), 0);
  const exportAll = async () => {
    const json = JSON.stringify(backup(s.paths));
    await offerFile(`MyStudyPath backup ${new Date().toISOString().slice(0, 10)}.json`, json, json);
  };
  const importAll = async (f: File) => {
    try {
      const r = restore(JSON.parse(await f.text()), migrate);
      for (const p of r.paths) { const i = s.paths.findIndex((x) => x.id === p.id); if (i >= 0) s.paths[i] = p; else s.paths.push(p); Storage.save(p); }
      Storage.saveDoc("settings", settingsBody); applyLook(Cfg.s.theme, Cfg.s.mode, Cfg.s.lookSet); Planner.onChange();
      for (const n of Notes.list) Notes.onChange(n.id);
      for (const id of Object.keys(Deck.byPath)) Deck.onChange(id);
      for (const y of new Set(Object.keys(Activity.days).map((k) => k.slice(0, 4)))) Activity.onChange(y);
      toast(`Restored ${plural(r.paths.length, "path")}, ${plural(r.notes, "note")} and ${plural(r.cards, "card")}`);
    } catch (e: any) { toast((e && e.message) || "That file couldn't be read."); }
  };
  const wipe = async () => {
    for (const p of [...s.paths]) await Storage.remove(p.id);
    for (const n of Notes.list) await Storage.removeDoc(n.id);
    for (const y of new Set(Object.keys(Activity.days).map((k) => k.slice(0, 4)))) await Storage.removeDoc("act-" + y);
    await Storage.removeDoc("planner");
    s.paths = []; Notes.list = []; Planner.events = []; Planner.tasks = []; Deck.byPath = {}; Activity.days = {}; Courses.list = []; Learn.prefs = {};
    Cfg.s = { ...DEFAULTS, theme: c.theme, mode: c.mode, lookSet: c.lookSet, onboarded: true }; Storage.saveDoc("settings", settingsBody);
    update(); toast("Everything was deleted");
  };
  return (
    <div className="view prefs">
      <header className="page-h"><div><h1 className="title">Preferences</h1><p className="lead m0">Defaults for every path. Each path can still be customized on its own.</p></div></header>
      <Masonry min={400} max={2} label="Preferences">
        <Card span="full" title="Appearance" sub="Saved to your account, so every device opens in the same look.">
          <div className="look-wrap">
            <ThemePicker />
            <div className="field look-mode"><span className="field-l">Light or dark</span><ModeSeg /><span className="field-h">{modeHint()}</span></div>
          </div>
        </Card>
        <Card title="You">
          <Field label="What should we call you?" id="nm" hint={extras.name ? `Leave empty to use “${extras.name.split(/\s+/)[0]}”.` : ""}><input id="nm" type="text" value={c.name} placeholder={displayName() || "Your first name"} onChange={(e: any) => set("name", e.target.value)} /></Field>
          <Field label="Where you're studying" id="lvl" hint="New paths are pitched at this level unless your material or note says otherwise."><select id="lvl" value={c.level} onChange={(e: any) => set("level", e.target.value)}>{LEVELS_OF_STUDY.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
          <div className="field"><span className="field-l">Step size</span>
            <Seg label="Step size" value={c.focusMode ? "short" : "full"} onChange={(v) => set("focusMode", v === "short")} options={[{ id: "short", name: "Short steps, one thing at a time" }, { id: "full", name: "Fuller, more thorough steps" }]} />
            <span className="field-h">Short steps are designed with ADHD in mind: less on screen, clear next actions, frequent wins.</span></div>
        </Card>
        <Card title="Default teaching" sub="New paths start with these.">
          <StyleFields st={teach} onChange={onTeach} showMix={false} />
        </Card>
        <Card title="Step mix" sub="How much of each kind of step, unless a path has its own mix." action={prefsChanged(Learn.prefs) ? <button className="btn sm ghost" onClick={() => { Learn.prefs = {}; saveSettings(); }}>Reset</button> : null}>
          <div className="mixlist">{PREF_GROUPS.map((g) => (
            <div key={g.id} className="mixrow"><span><b>{g.name}</b><span className="meta">{g.desc}</span></span>
              <Seg small label={g.name} value={(Learn.prefs[g.id] as Level) || "default"} onChange={(v) => setMix(g.id, v)} options={LEVELS.map((l) => ({ id: l.id, name: l.name }))} /></div>
          ))}</div>
          <p className="meta m0">Less means rarely, not never. Tests, checkpoints, fixing mistakes and breaks always stay.</p>
        </Card>
        <Card title="Goals and your week">
          <Field label="Daily goal" id="goal"><select id="goal" value={c.dailyGoalMin} onChange={(e: any) => set("dailyGoalMin", Number(e.target.value))}>{[15, 20, 30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m} minutes a day</option>)}</select></Field>
          <div className="field"><span className="field-l">Time you can study (for Plan my week)</span>
            <div className="avail">{[1, 2, 3, 4, 5, 6, 0].map((d) => <label key={d} className="field"><span className="field-l">{DOW[d]}</span><select value={c.week[d]} onChange={(e: any) => { const w = c.week.slice(); w[d] = Number(e.target.value); set("week", w); }}>{[0, 15, 30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m ? `${m} min` : "Off"}</option>)}</select></label>)}</div></div>
          <Field label="Planned sessions start at" id="pt"><input id="pt" type="time" value={c.planTime} onChange={(e: any) => set("planTime", e.target.value || "18:00")} /></Field>
        </Card>
        <Card title="Reviews and flashcards">
          <div className="field"><span className="field-l">Spaced reviews after finishing a path</span>
            <div className="chips">{REVIEW_CHOICES.map((d) => { const on = c.reviewDays.includes(d); return <button key={d} className={cx("chip sm", on && "on")} aria-pressed={on} onClick={() => { const next = on ? c.reviewDays.filter((x) => x !== d) : [...c.reviewDays, d].sort((a, b) => a - b); if (next.length) set("reviewDays", next); }}>Day {d}</button>; })}</div>
            <span className="field-h">Applies to paths you finish from now on.</span></div>
          <Field label="New flashcards per day" id="ncd"><select id="ncd" value={c.newCardsPerDay} onChange={(e: any) => set("newCardsPerDay", Number(e.target.value))}>{[5, 10, 20, 30, 50, 100, 500].map((m) => <option key={m} value={m}>{m === 500 ? "No limit" : m}</option>)}</select></Field>
          <label className="check"><input type="checkbox" checked={c.autoCards} onChange={(e: any) => set("autoCards", e.target.checked)} />Add flashcards automatically from flashcard steps, concepts I learn and mistakes I fix</label>
        </Card>
        <Card title="Focus timer and voice">
          <div className="grid2">
            <Field label="Focus block" id="fl"><select id="fl" value={c.focusLen} onChange={(e: any) => set("focusLen", Number(e.target.value))}>{[15, 20, 25, 30, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
            <Field label="Break" id="bl"><select id="bl" value={c.breakLen} onChange={(e: any) => set("breakLen", Number(e.target.value))}>{[3, 5, 10, 15, 20].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
          </div>
          {Voice.ready && Voice.t ? <div className="grid2">
            <Field label="Read steps aloud" id="vc"><select id="vc" value={Voice.voice} onChange={(e: any) => setVoice(e.target.value)}><option value="off">Off</option>{Voice.voices.map((v) => <option key={v} value={v}>{voiceName(v)}</option>)}</select></Field>
            <Field label="Speed" id="vr"><select id="vr" value={String(Voice.rate)} onChange={(e: any) => setRate(Number(e.target.value) || 1)}>{RATES.map((r) => <option key={r} value={String(r)}>{r.toFixed(2)}×</option>)}</select></Field>
          </div> : <p className="meta m0">{VOICE_MISSING}</p>}
          <p className="meta m0">{canDictate() ? "Speak your answers: press the mic beside a chat or answer box." : MIC_MISSING} Voice is also in the top bar on every screen.</p>
        </Card>
        <Card title="Your data">
          <p className="m0">{Storage.mode === "db" ? "Everything is saved privately to your Claude account, so it follows you to any device." : Storage.mode === "local" ? "Everything is saved in this browser only. Open MyStudyPath from its claude.ai page to save to your account." : "Nothing is being saved in this view."} {plural(s.paths.length, "path")}, {plural(Notes.list.length, "note")}, {plural(Object.values(Deck.byPath).reduce((n, d) => n + d.length, 0), "card")}, {plural(calls, "AI call")}{ModelSeen.now ? ` (tutor: ${ModelSeen.now.name})` : ""}.</p>
          <div className="row gap-s">
            <button className="btn" onClick={exportAll}><IconDownload />{extras.downloads ? "Download a backup" : "Copy a backup"}</button>
            <button className="btn" onClick={() => file.current?.click()}><IconUpload />Restore from a backup</button>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e: any) => { const f = e.target.files[0]; if (f) importAll(f); e.target.value = ""; }} />
            <span className="spacer" />
            <button className="btn danger-o" onClick={() => setConfirm(true)}><IconTrash />Delete everything</button>
          </div>
        </Card>
      </Masonry>
      {confirm ? <Confirm title="Delete everything?" text="Every path, note, flashcard, calendar item and your study history will be deleted for good. Download a backup first if you might want it back." yes="Delete everything" danger onYes={wipe} onClose={() => setConfirm(false)} /> : null}
    </div>
  );
}
