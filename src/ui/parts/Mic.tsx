/* The mic button beside a text box: speak instead of typing. Hidden where dictation isn't offered. */
import { Dict, canDictate, keepTarget, toggleDictation } from "../../voice/dictate";
import { cx } from "../dom";
import { IconMic } from "../icons";

export function MicButton({ id, onText, className, label = "Speak instead of typing" }: { id: string; onText: (text: string) => void; className?: string; label?: string }) {
  if (!canDictate()) return null;
  keepTarget(id, onText);
  const on = Dict.state === "listening" && Dict.owner === id;
  return (
    <span className={cx("mic", className)}>
      <button type="button" className={cx("iconbtn ghost mic-btn", on && "rec")} aria-pressed={on} aria-label={on ? "Stop listening" : label} title={on ? "Stop listening" : label}
        onClick={() => toggleDictation(id, onText)}><IconMic /></button>
      {on ? <span className="mic-live" aria-live="polite">{Dict.partial || "Listening…"}</span> : null}
    </span>
  );
}
