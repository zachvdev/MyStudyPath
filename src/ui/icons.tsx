/* Inline SVG icons (no icon font, no network). */
const s = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const Check = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.3l2.5 2.4L10 3.2" {...s} strokeWidth="2.3" /></svg>
);
/* The mark: a bold S-shaped path with three stops: where you start (the ring), a step
   along the way, and the goal. Gaps are cut with a mask, so it sits on any background. */
export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <mask id="msp-logo-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <rect width="48" height="48" fill="#fff" />
        <circle cx="24" cy="24" r="5.6" fill="#000" />
        <circle cx="12" cy="40" r="7" fill="#000" />
      </mask>
    </defs>
    <path className="lg-path" d="M33 8 H24 A8 8 0 0 0 24 24 A8 8 0 0 1 24 40 H15" fill="none" strokeWidth="6.5" strokeLinecap="round" mask="url(#msp-logo-cut)" />
    <circle className="lg-dot" cx="35" cy="8" r="6" />
    <circle className="lg-dot" cx="24" cy="24" r="4.4" />
    <circle className="lg-ring" cx="12" cy="40" r="5.2" fill="none" strokeWidth="3.6" />
  </svg>
);
export const IconChat = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M20 12.5a7.5 7.5 0 0 1-11.2 6.5L4 20l1.1-4.3A7.5 7.5 0 1 1 20 12.5z" /><path d="M9 12h.01M12.5 12h.01M16 12h.01" strokeWidth="3" /></svg>
);
export const IconDown = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2.5"><path d="M6 9l6 6 6-6" /></svg>);
export const IconLock = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2.5"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>);
export const IconSpeaker = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>);
export const IconStop = () => (<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>);
export const IconAgain = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2.2"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>);
export const IconMind = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><circle cx="12" cy="12" r="3" /><circle cx="4" cy="6" r="2" /><circle cx="20" cy="6" r="2" /><circle cx="4" cy="18" r="2" /><circle cx="20" cy="18" r="2" /><path d="M9.5 10.5L5.7 7.2M14.5 10.5l3.8-3.3M9.5 13.5l-3.8 3.3M14.5 13.5l3.8 3.3" /></svg>
);
export const IconList = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1.2" /><circle cx="4.5" cy="12" r="1.2" /><circle cx="4.5" cy="18" r="1.2" /></svg>);
export const IconHome = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" /></svg>);
export const IconDots = () => (<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>);
export const IconPencil = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>);
export const IconFolder = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>);
export const IconCopy = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>);
export const IconTrash = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>);
export const IconSliders = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></svg>);

/* ---- app icons: one stroke style, 24 px grid ---- */
const I = ({ d, w = 2, children }: { d?: string; w?: number; children?: any }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth={w}>{d ? <path d={d} /> : null}{children}</svg>
);
export const IconDash = () => <I><rect x="3.5" y="3.5" width="7" height="8" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="5" rx="1.5" /><rect x="13.5" y="11.5" width="7" height="9" rx="1.5" /><rect x="3.5" y="14.5" width="7" height="6" rx="1.5" /></I>;
export const IconBook = () => <I d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8" />;
export const IconCards = () => <I><rect x="7" y="3" width="13" height="16" rx="2" /><path d="M4 7v12a2 2 0 0 0 2 2h9" /></I>;
export const IconCal = () => <I><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></I>;
export const IconChart = () => <I d="M4 20V10M10 20V4M16 20v-7M22 20H2" />;
export const IconNote = () => <I><path d="M5 3.5h10l4 4V20a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 20z" /><path d="M14.5 3.5V8h4.5M8.5 12h7M8.5 16h5" /></I>;
export const IconSpark = () => <I d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />;
export const IconGear = () => <I><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></I>;
export const IconSearch = () => <I><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5L16 16" /></I>;
export const IconPlus = () => <I d="M12 5v14M5 12h14" w={2.2} />;
export const IconTimer = () => <I><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5" /></I>;
export const IconRight = () => <I d="M9 6l6 6-6 6" w={2.2} />;
export const IconArrowRight = () => <I d="M4.5 12h14.5M13 6l6 6-6 6" />;
export const IconLeft = () => <I d="M15 6l-6 6 6 6" w={2.2} />;
export const IconFlame = () => <I d="M12 22c4 0 7-2.8 7-6.8 0-3-1.7-5.2-3.4-7.2-.6 1.8-1.6 2.9-2.9 3.3.5-3.5-1-6.5-4.2-8.8.3 3.5-1.7 5.8-3.3 8-1 1.4-1.7 3-1.7 4.8C3.5 19.2 7 22 12 22z" />;
export const IconClock = () => <I><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></I>;
export const IconTarget = () => <I><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r=".8" /></I>;
export const IconPlay = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5z" /></svg>;
export const IconPause = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>;
export const IconDownload = () => <I d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15" />;
export const IconUpload = () => <I d="M12 20V9M7 13.5l5-5 5 5M4.5 4h15" />;
export const IconStar = () => <I d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" />;
export const IconFlag = () => <I d="M5 21V4M5 4h11l-2 4 2 4H5" />;
export const IconArchive = () => <I><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></I>;
export const IconMenu = () => <I d="M4 7h16M4 12h16M4 17h16" />;
export const IconBell = () => <I d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />;
export const IconRoute = () => <I><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" /></I>;
export const IconLayers = () => <I d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />;
export const IconX = () => <I d="M6 6l12 12M18 6L6 18" w={2.2} />;
export const IconCheck = () => <I d="M5 12.5l4.5 4.5L19 7.5" w={2.4} />;
export const IconAlert = () => <I><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4.5M12 17.5v.01" /></I>;
export const IconEye = () => <I><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></I>;
export const IconUser = () => <I><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></I>;
export const IconMic = () => <I><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></I>;
export const IconSend = () => <I d="M4 12l16-8-6 16-2.5-6.5z" />;
export const IconUndo = () => <I d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />;
export const IconFilter = () => <I d="M4 5h16l-6 7.5V19l-4 1.5v-8z" />;
/* Hyper Focus: a viewfinder closing in on one thing. */
export const IconFocus = () => <I><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" /><circle cx="12" cy="12" r="2.6" /></I>;
export const IconCollapse = () => <I><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M9.5 4v16" /></I>;
export const IconGrad = () => <I d="M2 9l10-5 10 5-10 5zM6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v6" />;
export const IconSun = () => <I><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" /></I>;
export const IconMoon = () => <I d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />;
export const IconAuto = () => <I><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor" /></I>;
