/* Dictation: one microphone for the whole app (the platform's `dictation`, speech to text).
   A mic button starts it for one text box; finished phrases go to that box, the live guess shows
   beside the button. Its listeners are attached once, so a phrase is never added twice however
   often the mic is used. Only one box listens at a time; pressing another box's mic stops the
   first. Absent (null) outside Chromium browsers and the Claude desktop app's main window. */
import { extras } from "../runtime/claude";
import { toast, update } from "../state/store";

export const Dict = {
  state: "idle" as "idle" | "listening",
  owner: "",                                  // which box is listening
  target: null as null | ((text: string) => void),
  partial: "",                                // live guess, replaced as they speak
  refused: false,                             // the viewer said no: don't offer it again
};
let wired = false;

export const canDictate = () => !!extras.dictation && !Dict.refused;
/* Append a spoken phrase to what's typed, with one space between. */
export const joinSpoken = (typed: string, said: string) => (typed && !/\s$/.test(typed) ? typed + " " : typed || "") + said.trim();

function wire(d: any) {
  if (wired) return;
  wired = true;
  try { d.onFinal(({ text }: { text: string }) => { Dict.partial = ""; if (text && Dict.target) Dict.target(text); update(); }); } catch { /* ignore */ }
  try { d.onPartial?.(({ text }: { text: string }) => { Dict.partial = text || ""; update(); }); } catch { /* ignore */ }
  try {
    d.onState(({ state }: { state: string }) => {
      Dict.state = state === "listening" ? "listening" : "idle";
      if (Dict.state === "idle") { Dict.owner = ""; Dict.target = null; Dict.partial = ""; }
      update();
    });
  } catch { /* ignore */ }
}

/* Call straight from the click: start() must not wait on anything first. */
export function toggleDictation(owner: string, onText: (text: string) => void) {
  const d = extras.dictation; if (!d || Dict.refused) return;
  wire(d);
  if (Dict.state === "listening") {
    const same = Dict.owner === owner;
    d.stop().catch(() => {});
    if (same) return;                         // a different box: stop the first, press again to start
  }
  Dict.owner = owner; Dict.target = onText; Dict.state = "listening"; update();
  d.start().catch((e: any) => {
    Dict.state = "idle"; Dict.owner = ""; Dict.target = null;
    if (e && e.code === "not_granted") { Dict.refused = true; toast("Speaking is turned off for this page. You can still type."); }
    update();
  });
}
/* A box that's listening keeps getting phrases in its latest state (what's been typed since). */
export function keepTarget(owner: string, onText: (text: string) => void) { if (Dict.owner === owner) Dict.target = onText; }
export function stopDictation() { if (Dict.state === "listening") extras.dictation?.stop?.().catch?.(() => {}); }
