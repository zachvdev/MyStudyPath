/* Opus groups the concepts into mind maps and writes keywords, link labels, a picture (one
   emoji) per map, section and concept, how concepts nest (Prophase under Mitosis), and the links
   the knowledge map was missing, once per path. Those links join p.map.links, so the tutor and
   the Concepts tab see them too. Maps made before nesting existed get a one-time upgrade. */
import type { Path } from "../core/types";
import { runtime } from "../runtime/claude";
import { touch, update } from "../state/store";
import { normIcons, normMind, normMoreLinks, normParents } from "./normalize";
import { askJSON } from "./opus";
import { mindPrompt, mindUpgradePrompt } from "./prompts";
import { obj } from "../core/util";

export const MIND_V = 3;
export const Mind = { inflight: null as string | null };

export async function requestMind(p: Path | null) {
  if (!p || (p.mind && (p.mind.v || 1) >= MIND_V) || Mind.inflight || runtime.status !== "ok") return;
  Mind.inflight = p.id; update();
  try {
    if (!p.mind) {
      const raw = obj(await askJSON("mind", mindPrompt(p), { path: p }));
      const mind = normMind(raw, p), more = normMoreLinks(raw.moreLinks, p, mind.parents || {});
      p.map.links.push(...more.links); mind.linkLabels.push(...more.labels);
      p.mind = mind;
    } else {
      const raw = obj(await askJSON("mind", mindUpgradePrompt(p), { path: p }));
      const m = p.mind, parents = normParents(raw.parents, p, m.maps), more = normMoreLinks(raw.moreLinks, p, parents);
      const labels = p.map.links.map((_, i) => m.linkLabels[i] || "");   // keep labels aligned with links
      p.map.links.push(...more.links);
      const icons = m.icons && Object.keys(m.icons).length ? m.icons : normIcons(raw.icons, p, m.maps.length);
      p.mind = { ...m, icons, parents, linkLabels: [...labels, ...more.labels], v: MIND_V };
    }
    touch(p);
  }
  catch { /* the map still works without these; it's asked again next time the path opens */ }
  Mind.inflight = null; update();
}
