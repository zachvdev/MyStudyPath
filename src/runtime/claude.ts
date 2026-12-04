/* The Claude runtime the artifact runs inside: window.claude.use(name).
   Every capability may be missing (null); the app works without each one. */

type Use = (name: string) => Promise<any>;
const use: Use | null = typeof window !== "undefined" && (window as any).claude && typeof (window as any).claude.use === "function"
  ? (name) => (window as any).claude.use(name)
  : null;

export const runtime = {
  status: "pending" as "pending" | "ok" | "absent",
  sample: null as any,
  tts: null as any,
  images: { max: 0, types: [] as string[], bytes: 0 },
};

export async function initSample(): Promise<void> {
  if (!use) { runtime.status = "absent"; return; }
  try { runtime.sample = await use("sample"); } catch { runtime.sample = null; }
  if (!runtime.sample) { runtime.status = "absent"; return; }
  runtime.status = "ok";
  try {
    const lim = await runtime.sample.limits();
    if (lim && lim.images) runtime.images = { max: lim.images.maxCount || 0, types: lim.images.mediaTypes || [], bytes: lim.images.maxInputBytes || 0 };
  } catch { /* no images here */ }
}

export async function useCapability(name: "db" | "user" | "tts" | "downloads" | "dictation"): Promise<any> {
  if (!use) return null;
  try { return await use(name); } catch { return null; }
}

/* Hot reload support: the platform keeps a little state across republishes. */
export const hot: { snapshot?: (fn: () => unknown) => void; ready?: (fn: (data: any) => void) => void; data?: any } =
  (typeof window !== "undefined" && (window as any).claude && (window as any).claude.hot) || {};

/* Optional extras: saving files, dictation, and the viewer's name for the greeting. */
export const extras = { downloads: null as any, dictation: null as any, name: "" };
export async function initExtras() {
  const [d, dict, user] = await Promise.all([useCapability("downloads"), useCapability("dictation"), useCapability("user")]);
  extras.downloads = d; extras.dictation = dict;
  if (user && typeof user.me === "function") { try { const me = await user.me(); extras.name = (me && typeof me.name === "string" && me.name) || ""; } catch { /* no name */ } }
}
/* Offer a file to the viewer. Returns what happened, so the caller can say it (or offer Copy instead). */
export async function saveFile(filename: string, data: string | Blob): Promise<"saved" | "declined" | "unavailable" | "error"> {
  if (!extras.downloads) return "unavailable";
  try { await extras.downloads.save({ filename, data }); return "saved"; }
  catch (e: any) { const c = e && e.code; return c === "declined" ? "declined" : c === "unavailable" || c === "not_granted" || c === "capability_disabled" || c === "host_unavailable" ? "unavailable" : "error"; }
}
