/* Every kind of step is one module (stages/*.tsx) that registers itself here with:
     norm     turns Opus's raw "content" into a safe, typed shape (or null to drop the step)
     View     the React component for the step
     narrate  what the voice says for what's on screen right now
   The registry has no imports of its own modules, so the planner can use it freely. */
import type { Category, Path, Stage, StageType } from "../core/types";
import { TYPE_CATS, TYPE_NAME } from "../core/catalog";
import { arr, num, obj, rid, str, uniq } from "../core/util";

export interface NormCtx { p: Path; ids: Set<string>; cat: Category }
/* One line of narration. `say` names the element(s) to highlight: [data-say="..."], `i` picks one of several. */
export interface Line { text: string; say?: string; i?: number }
export interface Script { key: string; lines: Line[] }
export interface StageProps<C = any, S = any> { st: Stage<C, S>; p: Path }

export interface StageDef<C = any, S = any> {
  norm(c: Record<string, unknown>, ctx: NormCtx): (C & { _c?: string[] }) | null;
  View: (props: StageProps<C, S>) => any;
  narrate(st: Stage<C, S>, p: Path): Script | null;
  noSkip?: boolean;
}

const DEFS = {} as Record<StageType, StageDef>;
export function register<C, S>(type: StageType, def: StageDef<C, S>) { DEFS[type] = def as StageDef; }
export const stageDef = (type: StageType): StageDef => DEFS[type];

/* A stage Opus planned, cleaned up. */
export function normStage(p: Path, raw: unknown): Stage | null {
  const x = obj(raw);
  const type = str(x.type).toLowerCase() as StageType;
  if (!DEFS[type] || type === "intro") return null;
  let cat = str(x.category).toLowerCase() as Category;
  if (!TYPE_CATS[type].includes(cat)) cat = TYPE_CATS[type][0];
  const ids = new Set(p.map.concepts.map((c) => c.id));
  const content = DEFS[type].norm(obj(x.content), { p, ids, cat });
  if (!content) return null;
  let concepts = arr(x.concepts).map(str).filter((id) => ids.has(id));
  if (!concepts.length && content._c) concepts = uniq(content._c);
  delete content._c;
  const scope = (content as { scope?: unknown }).scope;
  return {
    ...(scope === "checkpoint" || scope === "final" ? { scope } : {}),
    id: rid("st"), type, category: cat, title: str(x.title) || TYPE_NAME[type], why: str(x.why), say: str(x.say).slice(0, 320),
    concepts, minutes: num(x.minutes, 2, 30, 6), content, state: {}, status: "planned", origin: "director", createdAt: Date.now(),
  };
}
