/* What the chat knows about a diagram. It can't see the picture, so it gets the diagram's words:
   - all of them, from every slide, tab and step (read from the diagram's own source, since the
     slides it isn't showing exist only in its script), and
   - what it's showing right now (the frame reports its visible text and selected buttons after
     every click; see VIEW_SCRIPT). */
import type { Stage } from "../core/types";
import { visOf } from "./visuals";

const MAX_SRC = 6000;

/* The diagram's source with the styling and drawing coordinates taken out: what's left is its
   words, labels and the script that holds every slide's text. */
export function diagramSource(html: string): string {
  let s = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<defs[\s\S]*?<\/defs>/gi, "");
  // Keep only the attributes that can carry words.
  s = s.replace(/<([a-zA-Z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g, (_m, tag: string, attrs: string, close: string) => {
    const keep = (attrs.match(/\s(?:aria-label|title|alt|id|data-[\w-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g) || []).join("");
    return `<${tag}${keep}${close ? "/" : ""}>`;
  });
  s = s.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  if (s.length <= MAX_SRC) return s;
  return wordsOnly(html).slice(0, MAX_SRC);
}
/* Too long to send as source: just the text in the markup and the quoted strings in the script. */
function wordsOnly(html: string): string {
  const noStyle = String(html || "").replace(/<style[\s\S]*?<\/style>/gi, "");
  const scripts = [...noStyle.matchAll(/<script[\s\S]*?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n");
  const markup = noStyle.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const strings = [...scripts.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`$]*)`/g)]
    .map((m) => (m[1] ?? m[2] ?? m[3] ?? "").replace(/\\u([0-9a-fA-F]{4})/g, (_x, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, "$1").trim())
    // Anything with letters, minus code: URLs, selectors, markup, and bare lowercase words like "click".
    .filter((t) => /[A-Za-z]/.test(t) && !/^(https?:|#|\.|[\w-]+\(|M\s?\d)/.test(t) && !/[{};<>=]/.test(t) && !/^[a-z][\w-]*$/.test(t));
  return `Labels: ${markup}\nText in its slides/steps: ${[...new Set(strings)].join(" | ")}`;
}

/* ---- what's showing now ---- */
export interface View { text: string; sel: string[]; at: number }
const VIEWS = new Map<string, View>();
export const viewKey = (stId: string, i: number) => `${stId}:${i}`;
export function setView(key: string, d: unknown) {
  const o = d as { text?: unknown; sel?: unknown };
  if (!o || typeof o.text !== "string") return;
  VIEWS.set(key, { text: o.text.slice(0, 1500), sel: Array.isArray(o.sel) ? o.sel.map(String).slice(0, 6) : [], at: Date.now() });
}

/* Runs inside the frame: after load and after every click, key or slider change, report the
   text that's visible and which buttons look selected. */
export const VIEW_SCRIPT = `(function(){function clean(t){return String(t||"").replace(/\\s+/g," ").trim();}
var acc=null;function accent(){if(acc)return acc;var d=document.createElement("i");d.style.color="var(--accent)";document.body.appendChild(d);acc=getComputedStyle(d).color;d.remove();return acc;}
function shown(el){for(var e=el;e&&e.nodeType===1;e=e.parentElement){var cs=getComputedStyle(e);if(cs.display==="none"||cs.visibility==="hidden"||cs.opacity==="0")return false;}return el.getClientRects().length>0;}
function view(){if(!document.body)return;var out=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n;
while((n=w.nextNode())){var el=n.parentElement,t=clean(n.nodeValue);if(!t||!el||/^(SCRIPT|STYLE)$/.test(el.tagName))continue;if(shown(el))out.push(t);}
var sel=[];document.querySelectorAll("button,[role=tab],[role=button],[aria-pressed],[aria-selected]").forEach(function(b){var on=b.getAttribute("aria-pressed")==="true"||b.getAttribute("aria-selected")==="true"||(b.hasAttribute("aria-current")&&b.getAttribute("aria-current")!=="false")||/(^|\\s)(on|active|sel|selected|current)(\\s|$)/.test(b.getAttribute("class")||"")||getComputedStyle(b).backgroundColor===accent();var t=clean(b.textContent);if(on&&t&&!/^(next|back|prev|previous|reset|restart|play|pause|start|stop)\\b/i.test(t)&&sel.indexOf(t)<0)sel.push(t);});
parent.postMessage({mspView:{text:out.join(" \\u00b7 ").slice(0,1500),sel:sel.slice(0,6)}},"*");}
var tm=0;function soon(){clearTimeout(tm);tm=setTimeout(view,120);}
["click","keyup","input","change"].forEach(function(ev){addEventListener(ev,soon,true);});
addEventListener("load",function(){setTimeout(view,300);});})();`;

/* Everything the chat should know about one diagram, as plain text. */
export function diagramForChat(st: Stage, i: number, request: string, extra = ""): string {
  const v = visOf(st, i);
  if (!request && !(v && v.html)) return "";
  const now = VIEWS.get(viewKey(st.id, i));
  const parts = [`DIAGRAM ON THIS PAGE (an interactive diagram the student can click through. You get its words, not a picture: use them and don't say you can't see it.)`];
  if (request) parts.push(`What it was made to show: ${request}`);
  if (extra) parts.push(extra);
  if (now) parts.push(`Showing right now: ${now.sel.length ? `selected: ${now.sel.join(", ")}. ` : ""}${now.text}`);
  if (v && v.html) parts.push(`All of its text, every slide, tab and step (its source, with styling removed):\n${diagramSource(v.html)}`);
  else parts.push("(It's still being drawn.)");
  return parts.join("\n");
}
