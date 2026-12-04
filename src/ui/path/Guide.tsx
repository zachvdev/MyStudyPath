/* The study guide tab: the whole path compiled into one document, with what to include,
   a live preview, and Copy / download as Markdown or a printable page. */
import { useState } from "react";
import { GUIDE_DEFAULTS, guideHtmlPage, guideMarkdown, mdToHtml, type GuideOpts } from "../../core/guide";
import type { Path } from "../../core/types";
import { extras, saveFile } from "../../runtime/claude";
import { toast } from "../../state/store";
import { IconCopy, IconDownload } from "../icons";

const OPTS: [keyof GuideOpts, string][] = [
  ["facts", "Key facts"], ["links", "Connections"], ["confusions", "Common mix-ups"], ["questions", "Practice questions"],
  ["mistakes", "My mistakes"], ["notes", "My notes"], ["levels", "My level on each concept"], ["onlyWeak", "Only what isn't solid yet"],
];
const fileName = (t: string, ext: string) => `${t.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "study-guide"} study guide.${ext}`;

export async function offerFile(name: string, data: string, copyText?: string) {
  const r = await saveFile(name, data);
  if (r === "saved") toast("Saved");
  else if (r === "declined") toast("Not saved");
  else if (copyText != null) { try { await navigator.clipboard.writeText(copyText); toast("Downloads aren't available here, so it was copied instead"); } catch { toast("Couldn't save or copy it here"); } }
  else toast("Couldn't save it here");
}

export function GuideTab({ p }: { p: Path }) {
  const [o, setO] = useState<GuideOpts>({ ...GUIDE_DEFAULTS });
  const md = guideMarkdown(p, o);
  const copy = async () => { try { await navigator.clipboard.writeText(md); toast("Study guide copied as Markdown"); } catch { toast("Couldn't copy here. Select the text and copy it instead."); } };
  return (
    <div className="guide-grid">
      <aside className="card2 guide-opts" aria-label="What to include">
        <h2 className="h3">Include</h2>
        {OPTS.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={o[k]} onChange={(e: any) => setO({ ...o, [k]: e.target.checked })} />{l}</label>)}
        <div className="stack-s">
          <button className="btn sm primary" onClick={copy}><IconCopy />Copy Markdown</button>
          {extras.downloads ? <>
            <button className="btn sm" onClick={() => offerFile(fileName(p.title, "html"), guideHtmlPage(p.title, md))}><IconDownload />Printable page (.html)</button>
            <button className="btn sm" onClick={() => offerFile(fileName(p.title, "md"), md, md)}><IconDownload />Markdown (.md)</button>
          </> : null}
        </div>
        <p className="meta m0">Built from your blueprint, your answers, mistakes and notes. It updates as you learn.</p>
      </aside>
      <article className="card2 guide-doc read" dangerouslySetInnerHTML={{ __html: mdToHtml(md) }} />
    </div>
  );
}
