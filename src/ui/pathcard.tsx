/* A study path as a card (dashboard, library, course pages), and its ⋯ menu. */
import { planning } from "../ai/planner";
import { courseById, courseLabel, courseOf, pathColor } from "../core/courses";
import { progressPct } from "../core/model";
import { PHASE_NAME, currentStage, dueReview, openMisses, reviewName } from "../core/path";
import { examFor, inDays } from "../core/planner";
import { dueCount } from "../core/srs";
import type { Path } from "../core/types";
import { fmtMin, plural } from "../core/util";
import { archivePath, openPath, startReview } from "../flow";
import { duplicatePath } from "../build/build";
import { openDialog } from "../state/store";
import { cx } from "./dom";
import { IconArchive, IconCopy, IconDownload, IconFolder, IconPencil, IconTrash, IconAgain } from "./icons";
import { LevelBar, Menu, Ring, type MenuItem } from "./kit";

export function pathMenu(p: Path): MenuItem[] {
  return [
    { label: "Rename", icon: <IconPencil />, run: () => openDialog("rename-path", p.id) },
    { label: "Move to course", icon: <IconFolder />, run: () => openDialog("move-path", p.id) },
    { label: "Study guide", icon: <IconDownload />, run: () => openPath(p.id, "guide") },
    { label: "Start a fresh copy", icon: <IconCopy />, run: () => duplicatePath(p.id) },
    { label: "", run: null },
    { label: "Restart progress", icon: <IconAgain />, run: () => openDialog("restart-path", p.id) },
    { label: p.archived ? "Unarchive" : "Archive", icon: <IconArchive />, run: () => archivePath(p.id, !p.archived) },
    { label: "Delete", icon: <IconTrash />, danger: true, run: () => openDialog("delete-path", p.id) },
  ];
}
/* The one thing to do next on a path, as a button label and action. */
export function pathAction(p: Path): { label: string; run: () => void } {
  if (p.blueprint) return { label: "Review blueprint", run: () => openPath(p.id) };
  const due = dueReview(p);
  if (due) return { label: `Start ${reviewName(due.n).toLowerCase()}`, run: () => startReview(p, due.n) };
  if (p.phase === "complete") return { label: "Open", run: () => openPath(p.id) };
  return { label: p.stages.some((s) => s.status === "done") ? "Continue" : "Start", run: () => openPath(p.id, "study") };
}
export function nextLine(p: Path): string {
  if (p.blueprint) return "Blueprint ready to review";
  if (p.phase === "complete") { const due = dueReview(p); return due ? `${reviewName(due.n)} is due` : "Complete: every concept solid"; }
  const st = currentStage(p);
  return st ? `Next: ${st.title}` : planning(p) ? "Planning your next step…" : "Next step on open";
}

export function PathCard({ p, compact }: { p: Path; compact?: boolean }) {
  const pct = progressPct(p), ex = examFor(p), c = courseById(courseOf(p)), act = pathAction(p);
  const cards = dueCount(p.id), mistakes = openMisses(p).length;
  return (
    <article className={cx("pcard", compact && "compact", p.archived && "arch")} style={{ ["--pc" as any]: pathColor(p) }}>
      <div className="pcard-top">
        <Ring value={pct / 100} size={compact ? 46 : 54} stroke={5} label={`${pct}% progress`}><span className="tnum">{pct}%</span></Ring>
        <div className="pcard-t">
          <button className="pcard-name" onClick={() => openPath(p.id)}>{p.title}</button>
          <div className="pcard-sub">{c ? <span className="cchip"><i />{courseLabel(c)}</span> : null}<span className={cx("pill", p.phase === "complete" ? "good" : p.blueprint ? "warn" : "acc")}>{PHASE_NAME(p)}</span></div>
        </div>
        <Menu label={`More for ${p.title}`} items={pathMenu(p)} />
      </div>
      <LevelBar p={p} thin />
      <div className="pcard-meta">
        <span>{nextLine(p)}</span>
        <span className="row gap-s">
          {ex ? <span className={cx("chip-s", ex && inDays(ex.date).match(/Today|Tomorrow|In [1-3] days/) && "hot")}>{ex.title}: {inDays(ex.date).toLowerCase()}</span> : null}
          {cards ? <span className="chip-s">{plural(cards, "card")} due</span> : null}
          {mistakes && !compact ? <span className="chip-s">{plural(mistakes, "mistake")} to fix</span> : null}
          {!compact ? <span className="meta">{fmtMin(p.time.totalMs)} studied</span> : null}
        </span>
      </div>
      <div className="pcard-go"><button className="btn primary sm" onClick={act.run}>{act.label}</button></div>
    </article>
  );
}
