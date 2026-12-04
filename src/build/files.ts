/* Reading study materials in the browser: PDF (text, or page pictures for scans),
   Word (.docx: headings, lists, bold terms, figure descriptions), PowerPoint (.pptx:
   titles, bullets, tables, figure descriptions, speaker notes), text, and images. */
import JSZip from "jszip";
import { rid, str } from "../core/util";
import { runtime } from "../runtime/claude";
import type { Source } from "../state/store";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
function loadScript(src: string) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Couldn't load the PDF reader. Reload and try again.")); document.head.appendChild(s); });
}
/* pdf.js runs its worker code on the page (a "fake worker"), which the artifact sandbox allows. */
async function loadPdfJs() {
  const w = window as any;
  if (!w.pdfjsLib) await loadScript(PDFJS);
  if (!w.pdfjsWorker) await loadScript(PDFJS_WORKER);
  w.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  return w.pdfjsLib;
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const tags = (el: Document | Element, t: string) => [...el.getElementsByTagName(t)];
const goodDescr = (d: string) => d.length > 3 && !/^https?:\/\//i.test(d) && !/\.(jpe?g|png|gif|bmp|emf|wmf|svg)$/i.test(d) && !/^(picture|image|graphic|content placeholder)\s*\d*$/i.test(d);

export type Kind = "pdf" | "docx" | "pptx" | "text" | "image" | "old" | "other";
export function kindOf(f: File): Kind {
  const n = f.name.toLowerCase(), ext = n.includes(".") ? (n.split(".").pop() as string) : "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  if (["txt", "md", "csv", "html", "htm", "rtf"].includes(ext)) return "text";
  if (["doc", "ppt", "key", "pages"].includes(ext)) return "old";
  if ((f.type || "").startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  return "other";
}

async function readDocx(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const file = zip.file("word/document.xml"); if (!file) throw new Error("This doesn't look like a Word file.");
  const doc = xml(await file.async("string"));
  const fmts: Record<string, Record<string, string>> = {}, nf = zip.file("word/numbering.xml");
  if (nf) {
    const nd = xml(await nf.async("string")), abs: Record<string, Record<string, string>> = {};
    for (const a of tags(nd, "w:abstractNum")) { const lv: Record<string, string> = {}; for (const l of tags(a, "w:lvl")) { const f = tags(l, "w:numFmt")[0]; lv[l.getAttribute("w:ilvl") || "0"] = f ? f.getAttribute("w:val") || "bullet" : "bullet"; } abs[a.getAttribute("w:abstractNumId") || ""] = lv; }
    for (const n of tags(nd, "w:num")) { const a = tags(n, "w:abstractNumId")[0]; if (a) fmts[n.getAttribute("w:numId") || ""] = abs[a.getAttribute("w:val") || ""] || {}; }
  }
  const counters: Record<string, number[]> = {};
  const roman = (n: number) => { let s = ""; for (const [v, r] of [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as [number, string][]) while (n >= v) { s += r; n -= v; } return s; };
  const attr = (el: Element, tag: string, a: string, d: string) => { const x = tags(el, tag)[0]; return x ? x.getAttribute(a) || d : d; };
  const listPrefix = (p: Element) => {
    const np = tags(p, "w:numPr")[0]; if (!np) return "";
    const numId = attr(np, "w:numId", "w:val", ""), lvl = Number(attr(np, "w:ilvl", "w:val", "0"));
    if (!numId || numId === "0") return "";
    const fmt = (fmts[numId] || {})[lvl] || "bullet", indent = "  ".repeat(lvl);
    if (fmt === "bullet" || fmt === "none") return indent + "• ";
    const c = (counters[numId] ||= []); c[lvl] = (c[lvl] || 0) + 1; c.length = lvl + 1; const n = c[lvl];
    const label = fmt === "lowerLetter" ? String.fromCharCode(97 + ((n - 1) % 26)) + ")" : fmt === "upperLetter" ? String.fromCharCode(65 + ((n - 1) % 26)) + "." : fmt === "lowerRoman" ? roman(n) + "." : fmt === "upperRoman" ? roman(n).toUpperCase() + "." : n + ".";
    return indent + label + " ";
  };
  const seen = new Set<string>(), out: string[] = [];
  const ownerP = (n: Node) => { let x = n.parentNode; while (x && x.nodeName !== "w:p") x = x.parentNode; return x; };
  for (const p of tags(doc, "w:p")) {
    const style = attr(p, "w:pStyle", "w:val", ""), prefix = listPrefix(p);
    let line = "", bold = "";
    const flush = () => { if (bold.trim()) line += (bold.startsWith(" ") ? " " : "") + `**${bold.trim()}**` + (bold.endsWith(" ") ? " " : ""); else line += bold; bold = ""; };
    for (const r of tags(p, "w:r")) {
      if (ownerP(r) !== p) continue;
      const b = tags(r, "w:b")[0], isBold = !!b && !["0", "false"].includes(b.getAttribute("w:val") || "");
      let t = "";
      for (const n of r.childNodes) { if (n.nodeName === "w:t") t += n.textContent; else if (n.nodeName === "w:tab") t += " "; else if (n.nodeName === "w:br") t += "\n"; }
      if (isBold) bold += t; else { flush(); line += t; }
    }
    flush();
    line = line.replace(/\*\*\s*\*\*/g, "").trim();
    if (line) out.push((/^(heading|title)/i.test(style) ? "## " : prefix) + line);
    for (const d of tags(p, "wp:docPr")) { const ds = str(d.getAttribute("descr")); if (goodDescr(ds) && !seen.has(ds)) { seen.add(ds); out.push(`[Figure: ${ds}]`); } }
  }
  return out.join("\n");
}

function pptPara(p: Element): string {
  let line = "", bold = "";
  const flush = () => { if (bold.trim()) line += `**${bold.trim()}** `; else line += bold; bold = ""; };
  for (const r of p.childNodes as unknown as Element[]) {
    if (r.nodeName === "a:r" || r.nodeName === "a:fld") {
      const rp = tags(r, "a:rPr")[0], t = (tags(r, "a:t")[0] || { textContent: "" }).textContent || "";
      if (rp && rp.getAttribute("b") === "1") bold += t; else { flush(); line += t; }
    } else if (r.nodeName === "a:br") { flush(); line += " "; }
  }
  flush();
  return line.replace(/\s+/g, " ").trim();
}
async function readPptx(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const nm = (n: string) => Number((n.match(/(\d+)\.xml$/) || [0, 0])[1]);
  const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => nm(a) - nm(b));
  if (!slides.length) throw new Error("No slides found in this file.");
  const seen = new Set<string>(), out: string[] = [];
  for (const [i, name] of slides.entries()) {
    const doc = xml(await (zip.file(name) as JSZip.JSZipObject).async("string"));
    let title = ""; const body: string[] = [];
    for (const sp of tags(doc, "p:sp")) {
      const ph = tags(sp, "p:ph")[0], type = ph ? ph.getAttribute("type") || "" : "";
      if (["sldNum", "dt", "ftr"].includes(type)) continue;
      const paras = tags(sp, "a:p").map(pptPara).filter(Boolean); if (!paras.length) continue;
      if ((type === "title" || type === "ctrTitle") && !title) title = paras.join(" "); else body.push(...paras);
    }
    for (const gf of tags(doc, "p:graphicFrame")) for (const tr of tags(gf, "a:tr")) {
      const row = tags(tr, "a:tc").map((tc) => tags(tc, "a:p").map(pptPara).join(" ")).join(" | ");
      if (row.replace(/[|\s]/g, "")) body.push(row);
    }
    const figs: string[] = [];
    for (const n of tags(doc, "p:cNvPr")) { const ds = str(n.getAttribute("descr")); if (goodDescr(ds) && !seen.has(ds)) { seen.add(ds); figs.push(ds); } }
    let notes = "";
    const rels = zip.file(name.replace("ppt/slides/", "ppt/slides/_rels/") + ".rels");
    if (rels) {
      const m = (await rels.async("string")).match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/);
      const nf = m && zip.file("ppt/notesSlides/" + m[1]);
      if (nf) {
        const nd = xml(await nf.async("string")), ps: string[] = [];
        for (const sp of tags(nd, "p:sp")) { const ph = tags(sp, "p:ph")[0]; if (ph && ph.getAttribute("type") === "body") ps.push(...tags(sp, "a:p").map(pptPara).filter(Boolean)); }
        notes = ps.join(" ");
      }
    }
    let s = `--- Slide ${i + 1}${title ? ": " + title : ""} ---`;
    if (body.length) s += "\n" + body.map((b) => "• " + b).join("\n");
    for (const f of figs) s += `\n[Figure: ${f}]`;
    if (notes) s += `\nSpeaker notes: ${notes}`;
    out.push(s);
  }
  return out.join("\n\n");
}

/* Text PDFs give text; scanned ones are sent as page pictures (as many as there's room for). */
async function readPdf(buf: ArrayBuffer, src: Source, imagesUsed: number): Promise<string> {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: buf, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent(); let s = "";
    for (const it of tc.items) { s += it.str || ""; s += it.hasEOL ? "\n" : " "; }
    pages.push(s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim());
  }
  const text = pages.map((p, i) => (p ? `--- Page ${i + 1} ---\n${p}` : "")).filter(Boolean).join("\n\n");
  if (text.length / pdf.numPages >= 40) return text;
  const max = Math.min(pdf.numPages, Math.max(0, runtime.images.max - imagesUsed));
  if (!runtime.images.max) throw new Error("This PDF is a scan with no text, and image reading isn't available here.");
  if (!max) throw new Error("This PDF is a scan, and there's no room for more page pictures. Remove an image first.");
  for (let n = 1; n <= max; n++) {
    const pg = await pdf.getPage(n), vp = pg.getViewport({ scale: 1.6 }), c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85)); if (b) src.images.push(b);
  }
  src.info = `Scanned PDF: sending ${max} of ${pdf.numPages} pages as pictures.`;
  return "";
}

export function imageOk(f: File): string {
  const im = runtime.images;
  if (!im.max) return "Image reading isn't available here.";
  if (im.types.length && f.type && !im.types.includes(f.type)) return "Use a JPG, PNG, WebP or GIF image.";
  if (im.bytes && f.size > im.bytes) return "This image is too large.";
  return "";
}

export function newSource(f: File): Source {
  return { id: rid("f"), name: f.name, kind: kindOf(f), status: "reading", chars: 0, text: "", images: [], info: "" };
}
/* Fills in the source (text, images, info) or throws an Error with a message for the student. */
export async function readSource(f: File, src: Source, imagesUsed: number): Promise<void> {
  const k = src.kind;
  if (k === "old") throw new Error("Old Office format. Save it as .docx or .pptx (or PDF) and add it again.");
  if (k === "other") throw new Error("Can't read this file type. Use PDF, Word, PowerPoint, text or an image.");
  if (k === "image") { const bad = imageOk(f); if (bad) throw new Error(bad); src.images.push(f); return; }
  let text = "";
  if (k === "text") { text = await f.text(); if (/\.html?$/i.test(f.name)) text = new DOMParser().parseFromString(text, "text/html").body.textContent || ""; }
  else if (k === "docx") text = await readDocx(await f.arrayBuffer());
  else if (k === "pptx") text = await readPptx(await f.arrayBuffer());
  else if (k === "pdf") text = await readPdf(await f.arrayBuffer(), src, imagesUsed);
  src.text = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim(); src.chars = src.text.length;
  if (src.chars < 20 && !src.images.length) throw new Error("No readable text found in this file.");
}

/* ---- dropped folders ----
   The drop's item list is emptied once the drop event ends, so the entries are taken right away
   (dropEntries) and walked afterwards (filesFromDrop). Files inside a folder keep their path as their
   name ("Week 3/Notes.pdf"), so the list and the map both see how the folder was organized. Hidden
   files, file types that can't be read, and images this account can't send are left out; old Office
   files are kept, because their row says how to fix them. */
export const FOLDER_MAX = 100;
export interface Dropped { entries: any[]; files: File[] }
export function dropEntries(dt: DataTransfer | null): Dropped {
  const files = [...((dt && dt.files) || [])];
  const items = [...((dt && dt.items) || [])].filter((i) => i.kind === "file");
  const entries = items.map((i: any) => (typeof i.webkitGetAsEntry === "function" ? i.webkitGetAsEntry() : null));
  return { entries: entries.every(Boolean) ? entries : [], files };
}
const fileOf = (e: any) => new Promise<File>((ok, no) => e.file(ok, no));
const readAll = async (dir: any) => {
  const r = dir.createReader(), out: any[] = [];
  for (;;) { const batch: any[] = await new Promise((ok, no) => r.readEntries(ok, no)); if (!batch.length) return out; out.push(...batch); }
};
const hidden = (name: string) => name.startsWith(".") || name.startsWith("~$") || name === "Thumbs.db" || name === "desktop.ini";
export async function filesFromDrop(d: Dropped): Promise<{ files: File[]; note: string }> {
  if (!d.entries.length || !d.entries.some((e) => e.isDirectory)) return { files: d.files, note: "" };
  const files: File[] = [], skipped = new Set<string>();
  let left = 0, total = 0, folders = 0;
  const walk = async (e: any) => {
    if (e.isDirectory) { folders++; const kids = await readAll(e); kids.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); for (const k of kids) await walk(k); return; }
    if (hidden(e.name)) return;
    const path = String(e.fullPath || e.name).replace(/^\//, "");
    const f = await fileOf(e), named = path === f.name ? f : new File([f], path, { type: f.type, lastModified: f.lastModified });
    const k = kindOf(named);
    if (k === "other" || (k === "image" && imageOk(named))) { skipped.add(named.name.includes(".") ? "." + named.name.split(".").pop()!.toLowerCase() : named.name); left++; return; }
    total++;
    if (files.length < FOLDER_MAX) files.push(named);
  };
  for (const e of d.entries) await walk(e);
  const kinds = [...skipped].slice(0, 4).join(", ") + (skipped.size > 4 ? ", …" : ""), use = `Use PDF, Word, PowerPoint, text${runtime.images.max ? " or images" : ""}.`;
  if (!files.length) return { files, note: `${folders > 1 ? "Those folders have" : "That folder has"} no files MyStudyPath can read${left ? ` (only ${kinds})` : ""}. ${use}` };
  const notes: string[] = [];
  if (total > files.length) notes.push(`Added the first ${FOLDER_MAX} files.`);
  if (left) notes.push(`Left out ${left === 1 ? "1 file" : `${left} files`} it can't read (${kinds}). ${use}`);
  return { files, note: notes.join(" ") };
}
