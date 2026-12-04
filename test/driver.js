// One step of a simulated student who answers correctly. Returns what it did.
(() => {
  const M = window.__msp, s = M.app(), p = s.paths.find((x) => x.id === s.pathId);
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const panel = $(".layout > .panel") || document;
  const btn = (re) => $$("button", panel).find((b) => re.test(b.textContent.trim()) && !b.disabled && b.offsetParent !== null);
  const click = (re) => { const b = btn(re); if (b) { b.click(); return true; } return false; };
  const setVal = (el, v) => { const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  if (!p) return "none:nopath";
  if (p.back && p.back.pending) return "back:waiting";
  const st = M.currentStage(p);
  if (!st) return p.phase === "complete" ? "none:complete" : "none:planning";
  if (st.status !== "active") return "wait:activate";
  const c = st.content, S = st.state || {}, t = st.type + "/" + st.category;
  const answer = (it) => {
    if (!it) return false;
    if (it.type === "fill") { const i = $("input[type=text]", panel); if (i && !i.disabled && !i.value) { setVal(i, it.accept[0]); return true; } return false; }
    const choices = $$(".choice", panel); if (!choices.length || choices[0].disabled) return false;
    const k = it.type === "mc" ? it.answer : it.answer ? 0 : 1;
    if (!choices[k].classList.contains("sel")) { choices[k].click(); return true; }
    return false;
  };
  if ($(".task", panel) && !btn(/^(Continue|Next|Check|Done)/)) return t + ":working";
  switch (st.type) {
    case "intro": return click(/^Let's go/) ? t : t + ":?";
    case "clarify": { const groups = $$(".card .row", panel); groups.forEach((g) => { const b = g.querySelector("button"); if (b && !b.classList.contains("on")) b.click(); }); return click(/^Save my answers/) ? t : t + ":picked"; }
    case "quiz": {
      if (S.finished) return click(/^Continue/) ? t + ":done" : t + ":results";
      const it = c.items[Math.min(S.i || 0, c.items.length - 1)];
      if (answer(it)) return t + ":answer";
      return click(/^Check/) || click(/^(Next|Finish)/) ? t + ":next" : t + ":stuck";
    }
    case "reading": {
      const i = Math.min(S.p || 0, c.pages.length - 1), pg = c.pages[i];
      if (pg.check && !(S.checks && S.checks[i] && S.checks[i].checked)) { if (answer(pg.check)) return t + ":answer"; return click(/^Check/) ? t + ":check" : t + ":stuck"; }
      return click(/^(Next page|Done reading)/) ? t + ":page" : t + ":held";
    }
    case "explore": {
      if (c.check && !(S.ca && S.ca.checked)) { if (answer(c.check)) return t + ":answer"; return click(/^Check/) ? t + ":check" : t + ":stuck"; }
      return click(/^Continue/) ? t : t + ":held";
    }
    case "flashcards": return click(/^Flip/) || click(/^Got it/) || click(/^Continue/) ? t : t + ":stuck";
    case "order": { if (click(/^Continue/)) return t + ":done"; const next = c.items[S.placed.length].label; const b = $$(".pool .tok", panel).find((x) => x.textContent === next); if (b) { b.click(); return t + ":tap"; } return t + ":stuck"; }
    case "match": {
      if (click(/^Continue/)) return t + ":done";
      const i = c.pairs.findIndex((_, k) => S.matched[k] === undefined);
      $$(".mcol", panel)[0].querySelectorAll(".tok")[i].click();
      setTimeout(() => { const r = [...document.querySelectorAll(".mcol")][1]; [...r.querySelectorAll(".tok")].find((x) => x.textContent.endsWith(c.pairs[i].right)).click(); }, 0);
      return t + ":pair";
    }
    case "sort": {
      if (click(/^Continue/) || click(/^Next/)) return t + ":next";
      const it = c.items[S.order[S.i]]; $$(".bucket", panel)[it.bucket].click(); return t + ":pick";
    }
    case "explain": case "connect": {
      if (st.type === "connect" && (S.i || 0) < c.links.length) {
        const it = c.links[S.i || 0];
        if (!(S.answers && S.answers[S.i || 0] && S.answers[S.i || 0].checked)) { if (answer(it)) return t + ":answer"; return click(/^Check/) ? t + ":check" : t + ":stuck"; }
        return click(/^Next/) ? t + ":next" : t + ":held";
      }
      const ta = $("textarea", panel);
      if (ta && !ta.value) { setVal(ta, "Checkpoints stop damaged cells from dividing, and anaphase can't be undone."); return t + ":write"; }
      return click(/^Check my answer/) || click(/^Continue/) ? t + ":go" : t + ":stuck";
    }
    case "draw": {
      if (click(/^Continue/)) return t + ":done";
      const cv = $("#pad", panel);
      if (cv && !btn(/^Check my drawing/)) {
        const r = cv.getBoundingClientRect(), ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, pointerId: 1, button: 0, isPrimary: true }));
        ev("pointerdown", 40, 40); ev("pointermove", 120, 90); ev("pointermove", 200, 60); ev("pointerup", 200, 60);
        return t + ":label";
      }
      return click(/^Check my drawing/) ? t + ":check" : t + ":stuck";
    }
    case "blank": {
      if (S.result) { const a = $(".ack input", panel); if (a && !a.checked) { a.click(); return t + ":ack"; } return click(/^Continue/) ? t + ":done" : t + ":stuck"; }
      const tas = $$("textarea", panel).filter((x) => !x.value); if (tas.length) { tas.forEach((x) => setVal(x, "G1 S G2 then M, checkpoints check damage")); return t + ":write"; }
      return click(/^Check my page/) ? t + ":check" : t + ":stuck";
    }
    case "fixit": {
      if (click(/^Continue/)) return t + ":done";
      if (click(/^Next mistake/) || click(/^Finish/)) return t + ":next";
      const ta = $("textarea", panel);
      if (ta && !ta.value) { setVal(ta, "It is right because that is what the term means here"); return t + ":write"; }
      if (click(/^Check$/) || click(/^I explained it/)) return t + ":check";
      return $(".task", panel) ? t + ":wait" : t + ":stuck";
    }
    case "break": return click(/^Skip the break/) || click(/^I'm back/) ? t : t + ":stuck";
  }
  return t + ":unknown";
})()
