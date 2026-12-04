/* One place for every AI call: which model, options, JSON checking, error messages,
   and a per-path tally of calls and characters (shown as "N AI calls so far"). */
import type { Path } from "../core/types";
import { parseLooseJSON } from "../core/util";
import { runtime } from "../runtime/claude";
import { update } from "../state/store";

/* The model, set here only. It's asked for by name with its tier: where a plan can't use that model
   (a free account, say), the platform answers with the best model in the same tier. If a platform
   ever refuses the name instead, every later call asks by tier alone. */
const MODEL = { model: "claude-opus-5-5", modelTier: "complex" } as const;
const Model = { byName: true };
const KNOWN = new Set(["unavailable_here", "not_granted", "sampling_disabled", "not_declared", "capability_disabled", "rate_limited", "session_expired",
  "prompt_too_large", "refused", "image_rejected", "images_unavailable", "invalid_json", "too_long", "incomplete", "empty_completion", "cancelled", "capability_removed"]);
const modelRefused = (e: any) => Model.byName && !!e && typeof e === "object" && !KNOWN.has(e.code) && /model/i.test(`${e.code || ""} ${e.message || ""}`);
async function withModel<T>(run: (opts: Record<string, unknown>) => Promise<T>, role: Role, o: AskOpts, extra: Record<string, unknown> = {}): Promise<T> {
  try { return await run({ ...options(role, o), ...extra }); }
  catch (e) {
    if (!modelRefused(e)) throw e;
    Model.byName = false;
    return await run({ ...options(role, o), ...extra });
  }
}

/* Each kind of call, and how long its answers may be replayed from the platform's cache. */
export type Role = "map" | "bank" | "mind" | "director" | "grade" | "draw" | "blank" | "fix" | "hint" | "judge" | "visual" | "chat" | "assistant" | "coach" | "cards";
const CACHE: Record<Role, boolean | { gcTime: number }> = {
  map: true, bank: true, mind: true, director: false, grade: true, draw: true, blank: true, fix: true, hint: true, judge: true,
  visual: { gcTime: 24 * 3600_000 },   // the same description draws the same model for a day
  chat: false, assistant: false, coach: false, cards: false,
};

export interface Tool { name: string; description: string; inputSchema?: Record<string, unknown>; execute: (input: any) => unknown }
export interface AskOpts { images?: Blob[]; signal?: AbortSignal; onText?: (text: string) => void; path?: Path; tools?: Tool[]; role?: Role }
export interface OpusError { code: string; text?: string }

const tally = (p: Path | undefined, input: unknown, out: string) => {
  if (!p) return;
  p.usage ||= { calls: 0, inChars: 0, outChars: 0 };
  p.usage.calls++; p.usage.inChars += JSON.stringify(input).length; p.usage.outChars += out.length;
};

function options(role: Role, o: AskOpts) {
  // Calls with tools can't be cached (the tools act on the page), so they carry no cache option.
  const opts: Record<string, unknown> = { ...(Model.byName ? MODEL : { modelTier: MODEL.modelTier }), ...(o.tools && o.tools.length ? {} : { cache: CACHE[role] }) };
  if (o.signal) opts.signal = o.signal;
  if (o.images && o.images.length) opts.images = o.images;
  if (o.tools && o.tools.length) opts.tools = o.tools;
  return opts;
}

/* Ask for JSON. Uses sample.json when the viewer app has it (a garbled reply is then never cached). */
export async function askJSON<T = Record<string, unknown>>(role: Role, prompt: string, o: AskOpts = {}): Promise<T> {
  const sample = runtime.sample;
  if (!sample) throw { code: "unavailable_here" } as OpusError;
  let raw = "";
  const extra = { onText: ({ text }: { text: string }) => { raw = text; o.onText?.(text); } };
  const value: unknown = await withModel(async (opts) => {
    // sample.json doesn't say which model answered; uncached calls (the planner, after every step)
    // use sample() instead, which does, and lose nothing: they're never replayed anyway.
    if (typeof sample.json === "function" && CACHE[role] !== false) {
      try { return await sample.json(prompt, opts); }
      catch (e: any) {
        if (e && e.code === "capability_removed") return parseLooseJSON((await sample(prompt, opts)).text);
        throw e;
      }
    }
    const res = await sample(prompt, opts); noteModel(res);
    raw = res.text; const v = parseLooseJSON(res.text);
    if (v === undefined) throw { code: res.truncated ? "too_long" : "invalid_json" } as OpusError;
    return v;
  }, role, o, extra);
  tally(o.path, prompt, raw);
  if (!value || typeof value !== "object") throw { code: "invalid_json" } as OpusError;
  return value as T;
}

/* Plain text, for the tutor chat (turns start and end on a user turn). */
export async function askText(turns: { role: "user" | "assistant"; content: string }[], o: AskOpts = {}): Promise<string> {
  const sample = runtime.sample;
  if (!sample) throw { code: "unavailable_here" } as OpusError;
  const res: any = await withModel((opts) => sample(turns, opts), o.role || "chat", o, { onText: ({ text }: { text: string }) => o.onText?.(text) });
  noteModel(res);
  tally(o.path, turns, res.text);
  return res.text;
}

/* Generated HTML for a visual (not JSON). */
export async function askHTML(prompt: string, o: AskOpts = {}): Promise<string> {
  const sample = runtime.sample;
  if (!sample) throw { code: "unavailable_here" } as OpusError;
  const res: any = await withModel((opts) => sample(prompt, opts), "visual", o);
  noteModel(res);
  tally(o.path, prompt, res.text);
  return res.text;
}

export function errMsg(e: unknown): string {
  const c = e && typeof e === "object" ? (e as OpusError).code : "";
  return ({
    unavailable_here: "Open MyStudyPath from its claude.ai page to use the tutor.",
    not_granted: "Access to the tutor was declined. Reload the page and choose Allow.",
    sampling_disabled: "The tutor isn't available for this account.",
    not_declared: "This page isn't set up to use the tutor yet.",
    capability_disabled: "The tutor isn't available in this view. Open the page on claude.ai.",
    rate_limited: "You've hit your usage limit. Wait a while, then try again.",
    session_expired: "Your sign-in expired. Sign in again, then try again.",
    prompt_too_large: "Your materials are too long for one path. Remove a file or split the chapter, then try again.",
    refused: "The tutor couldn't work with this material. Try removing a file.",
    image_rejected: "That image couldn't be used. Try a different photo (JPG or PNG).",
    images_unavailable: "Image checking isn't available here.",
    invalid_json: "The answer came back garbled. Try again.",
    too_long: "The answer was cut off. Try again, or use fewer materials.",
    incomplete: "The answer was missing parts. Try again.",
    empty_completion: "No answer came back. Try again.",
    cancelled: "Stopped.",
  } as Record<string, string>)[c] || "Something went wrong reaching the tutor. Try again.";
}
export const modelByName = () => Model.byName;   // for tests

/* Which model is answering, as the platform reports it, for the small label beside the logo.
   When the named model answers, the reply names it exactly ("claude-opus-5-5" → "Opus 5.5").
   When a plan can't use it, the reply only gives the tier that answered, so the label gives
   that tier's family without a version. Remembered between visits; updated by every reply. */
export interface Seen { name: string; exact: boolean; tier: string }
const SEEN_KEY = "mystudypath.model";
const FAMILY: Record<string, string> = { complex: "Opus", default: "Sonnet", quick: "Haiku" };
export const ModelSeen = { now: ((): Seen | null => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || "null"); return v && typeof v.name === "string" ? v : null; } catch { return null; } })() };
export function modelLabel(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/i.exec(id);
  return m ? `${m[1].charAt(0).toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? "." + m[3] : ""}` : id;
}
function noteModel(res: any) {
  if (!res || typeof res !== "object") return;
  const next: Seen | null = res.modelApplied ? { name: modelLabel(String(res.modelApplied)), exact: true, tier: String(res.modelTierApplied || "") }
    : res.modelTierApplied ? { name: FAMILY[res.modelTierApplied] || String(res.modelTierApplied), exact: false, tier: String(res.modelTierApplied) } : null;
  if (!next) return;
  const cur = ModelSeen.now;
  if (cur && cur.name === next.name && cur.exact === next.exact) return;
  ModelSeen.now = next;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* memory only */ }
  update();
}
export const isCancel = (e: unknown) => !!e && typeof e === "object" && (e as OpusError).code === "cancelled";
