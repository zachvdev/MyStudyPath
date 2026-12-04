/* Ask Opus: a tutor chat that floats over the path.
   - Paused during tests, check-ins (diagnose) and breaks.
   - Off-topic questions get a friendly nudge back to the subject (see chatIntro).
   - About 15 minutes of chatting per step: near the end Opus starts steering back, and at
     the limit it wraps up and the chat rests until the student finishes the step.
   Chat time counts the gaps between messages (up to 3 minutes each), so reading an answer
   counts but walking away doesn't. */
import { markAsked } from "../core/model";
import { currentStage, fixReady } from "../core/path";
import type { Path, Stage } from "../core/types";
import { MIN, str } from "../core/util";
import { touch, update } from "../state/store";
import { askText, errMsg, isCancel } from "./opus";
import { chatIntro } from "./prompts";
import { diagramForChat } from "./vistext";

export interface Turn { role: "user" | "assistant"; content: string; stageId: string; stageTitle: string }
export const CHAT_LIMIT = 15 * MIN, CHAT_SOON = 12 * MIN;

export const Chat = {
  pathId: null as string | null, open: false, turns: [] as Turn[], draft: "", busy: false, live: "", err: "",
  ctl: null as AbortController | null, unread: false, chatMs: 0, lastAt: 0, rested: null as string | null,
};
export function chatFor(p: Path) {
  if (Chat.pathId !== p.id) {
    Chat.ctl?.abort();
    Object.assign(Chat, { pathId: p.id, open: false, turns: [], draft: "", busy: false, live: "", err: "", ctl: null, unread: false, chatMs: 0, lastAt: 0, rested: null });
  }
  return Chat;
}
/* Finishing or skipping a step starts the chat clock over. */
export function chatStepDone(p: Path) { if (Chat.pathId === p.id) { Chat.chatMs = 0; Chat.lastAt = 0; Chat.rested = null; } }
export const chatResting = (p: Path) => Chat.pathId === p.id && Chat.rested != null && Chat.rested === (currentStage(p)?.id || "none");

/* Why asking is paused right now, if it is. */
export function chatLock(st: Stage | null): string {
  if (!st) return "";
  if (st.type === "break") return "Break time. Your tutor will be here when you're back.";
  if (st.type === "quiz" && st.content && (st.content.mode === "test" || st.content.mode === "diagnose") && !(st.state && st.state.finished))
    return st.content.mode === "test"
      ? "Ask Tutor is paused during tests, so your score shows what you really know. It's back as soon as you finish."
      : "Ask Tutor is paused during this check-in, so your answers show what you already know. It's back as soon as you finish.";
  return "";
}
export function chatChips(st: Stage | null): string[] {
  if (!st) return [];
  if (st.type === "reading" || st.type === "explore" || st.type === "intro") return ["Explain this more simply", "Give me a real-life example", "Why does this matter?"];
  if (st.type === "flashcards") return ["Give me a trick to remember these", "Explain this card more simply", "Give me an example"];
  return ["Give me a hint, not the answer", "Explain the idea behind this", "Give me an example"];
}

/* What's on the page right now, so Opus knows what "this" means. */
function pageText(p: Path, st: Stage | null): string {
  if (!st || !st.content) return "";
  const s = st.state || {};
  if (st.type === "reading") {
    const k = Math.min(s.p || 0, st.content.pages.length - 1), pg = st.content.pages[k];
    return pg ? `${pg.heading}: ${pg.body}${pg.visual ? "\n\n" + diagramForChat(st, k, pg.visual) : ""}` : "";
  }
  if (st.type === "explore") {
    const c = st.content, notice = (c.notice || []).length ? `What the student is asked to notice: ${c.notice.join(" / ")}` : "";
    return `${c.prompt}${c.check ? `\nQuestion under the diagram (help them think; don't give the answer): ${c.check.prompt}` : ""}\n\n${diagramForChat(st, 0, c.visual, notice)}`;
  }
  if (st.type === "quiz" && !s.finished) { const it = st.content.items[Math.min(s.i || 0, st.content.items.length - 1)]; return it ? `Question: ${it.prompt}` : ""; }
  if (st.type === "flashcards" && s.queue && s.queue.length) { const k = st.content.cards[s.queue[0]]; return k ? `Card: ${k.front}${s.flipped ? ` = ${k.back}` : ""}` : ""; }
  if (st.type === "fixit" && s.ids && s.ids.length) {
    // The tutor can help them think it through: hints, not the full reason, unless it's new to them.
    const fb = s.fb || {}, ids = (s.ids as string[]).filter((id) => { const m = p.misses.find((x) => x.id === id); return !!m && (!!fb[id] || fixReady(p, m)); });
    if (!ids.length) return "";
    const i = Math.min(s.i || 0, ids.length - 1), m = p.misses.find((x) => x.id === ids[i]);
    return `Fixing a mistake. They must explain in their own words why the answer is right; give hints, not the full reason. If they say they were never taught it, don't hint: explain it plainly, then let them put it in their own words. Mistake ${i + 1} of ${ids.length}${m ? `: "${m.q}" Right answer: ${m.a}` : ""}.`;
  }
  if (st.type === "explain" || st.type === "draw" || st.type === "order" || st.type === "sort" || st.type === "match") return str(st.content.prompt);
  return "";
}

export async function askSend(p: Path, text?: string) {
  const ch = chatFor(p), st = currentStage(p), q = str(text != null ? text : ch.draft);
  if (!q || ch.busy || chatResting(p) || chatLock(st)) return;
  const now = Date.now();
  ch.chatMs += ch.lastAt ? Math.min(now - ch.lastAt, 3 * MIN) : 0; ch.lastAt = now;
  const last = ch.chatMs >= CHAT_LIMIT;
  const clock = last
    ? `You two have been chatting for about ${Math.round(ch.chatMs / MIN)} minutes, which is the limit. Answer this question briefly if it's on topic. Then, warmly and in your own words, tell them you've been chatting for a while and it's time to get back into their study path so they can keep learning${st ? `, starting with "${st.title}"` : ""}. The chat pauses after this message until they finish that step, so don't ask them a question back.`
    : ch.chatMs >= CHAT_SOON ? `You two have been chatting for about ${Math.round(ch.chatMs / MIN)} minutes; chat time ends at about 15. Keep this answer short and start nudging them back toward their current step.` : "";
  const tag = { stageId: st ? st.id : "", stageTitle: st ? st.title : "" };
  ch.turns.push({ role: "user", content: q, ...tag });
  ch.busy = true; ch.live = ""; ch.err = "";
  if (text == null) ch.draft = "";
  const ctl = (ch.ctl = new AbortController());

  // What they ask about tells the Director what's shaky.
  const ql = q.toLowerCase();
  const about = p.map.concepts.filter((c) => ql.includes(c.name.toLowerCase()) || (st && st.concepts.includes(c.id) && st.concepts.length <= 2)).map((c) => c.id);
  if (about.length) markAsked(p, about);
  p.asked = [...p.asked, q.slice(0, 160)].slice(-20);
  p.askedNew = [...p.askedNew, q.slice(0, 160)].slice(-6);
  touch(p);

  try {
    let hist = ch.turns.slice(-9).map(({ role, content }) => ({ role, content }));
    while (hist.length && hist[0].role !== "user") hist = hist.slice(1);
    const answer = await askText([{ role: "user", content: chatIntro(p, st, pageText(p, st), clock) }, ...hist], {
      signal: ctl.signal, path: p, onText: (t) => { if (Chat.ctl === ctl) { ch.live = t; update(); } },
    });
    if (Chat.ctl !== ctl) return;
    ch.turns.push({ role: "assistant", content: answer, ...tag });
  } catch (e) {
    if (Chat.ctl !== ctl) return;
    if (isCancel(e)) { if (ch.live) ch.turns.push({ role: "assistant", content: ch.live + " …", ...tag }); }
    else ch.err = errMsg(e);
  }
  ch.busy = false; ch.live = ""; ch.ctl = null;
  if (last && Chat.pathId === p.id) ch.rested = st ? st.id : "none";
  if (!ch.open) ch.unread = true;
  update();
}
export function chatClear() {
  Chat.ctl?.abort();
  Object.assign(Chat, { turns: [], busy: false, live: "", err: "", ctl: null });
  update();
}
