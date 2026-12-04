/* Typed answers that don't match the key word for word: Opus reads them for meaning.
   One call per answer; the verdict is stored on the answer itself, tied to the exact
   text it judged, so editing the answer asks again. */
import { needsJudge } from "../core/answers";
import type { Answer, Item, Path, Stage } from "../core/types";
import { str } from "../core/util";
import { runtime } from "../runtime/claude";
import { touch } from "../state/store";
import { askJSON } from "./opus";
import { judgePrompt } from "./prompts";

const JUDGING = new WeakSet<Answer>();
const BUSY = new Map<string, number>();   // stage id -> answers being checked

/* Needs Opus, and Opus is here to ask. */
export const judgeable = (it: Item | null | undefined, a: Answer | undefined): boolean => !!it && runtime.status === "ok" && needsJudge(it, a);
export const judgeBusy = (st: Stage | null | undefined) => !!st && (BUSY.get(st.id) || 0) > 0;
export const isJudging = (a: Answer | undefined) => !!a && JUDGING.has(a);

export async function judgeFill(p: Path, st: Stage, it: Item, a: Answer | undefined) {
  if (!a || it.type !== "fill" || !judgeable(it, a) || JUDGING.has(a)) return;
  const v = str(a.v);
  JUDGING.add(a); BUSY.set(st.id, (BUSY.get(st.id) || 0) + 1);
  touch(p);
  try {
    const res = await askJSON<{ correct?: unknown; why?: unknown }>("judge", judgePrompt(p, it, v), { path: p });
    a.ai = { ok: res.correct === true || res.correct === "true", why: str(res.why).slice(0, 300), for: v };
  } catch { a.ai = { ok: false, why: "", for: v, failed: true }; }
  JUDGING.delete(a); BUSY.set(st.id, Math.max(0, (BUSY.get(st.id) || 1) - 1));
  touch(p);
}
export function judgeAll(p: Path, st: Stage, pairs: [Item, Answer | undefined][]) {
  for (const [it, a] of pairs) if (judgeable(it, a)) judgeFill(p, st, it, a);
}
