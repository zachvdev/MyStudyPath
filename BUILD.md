# BUILD.md

Instructions for an AI model (or a developer) asked to publish, build, change or test MyStudyPath.

**Asked to "turn this repository into an artifact"?** Do section 1 and stop. No build is needed: `dist/index.html` is a complete, ready-to-publish build.

---

## 1. Publish as a Claude artifact

1. **Use `dist/index.html` as is.** It's one self-contained page (about 885 KB) with all JavaScript and CSS inlined. Rebuild (section 2) only if you changed `src/` or `dist/` is missing.
2. **Create the artifact** with that file as its `index.html`. Title: `MyStudyPath`. Icon: a graduation cap.
3. **Declare its capabilities.** For a new page, publish first, then declare. The declaration is the whole set:

   ```json
   {
     "sample": { "images": true },
     "db": {},
     "user": { "scopes": ["profile"] },
     "tts": {},
     "downloads": {},
     "dictation": {}
   }
   ```

4. **Check it:** open the artifact and the dashboard loads. Try **New study path** with a sentence of notes: once Claude answers, the top bar shows the model it used ("Opus 5.5").

**Updating an artifact you already published:** rebuild, then republish `index.html` over the live version (pass its current version as the base). Capabilities carry over. If a change needs a *new* capability, declare first, then publish the code that uses it. If it drops one, publish first, then declare.

### What each capability does

Every capability is optional at runtime: `window.claude.use(name)` may return `null`, and the app branches on that (`src/runtime/claude.ts`).

| Capability | Used for | Without it |
|---|---|---|
| `sample` (with images) | Every AI call: mapping material (including images and PDF pages), planning each step, grading, diagrams, the study chat, the assistant, the coach | The tutor is off; saved work still opens |
| `db` | Private, per-student documents (see section 7) | Everything saves in the browser's localStorage ("This device only") |
| `user` (`profile`) | The student's first name in greetings | A generic greeting |
| `tts` | Read-aloud in a Claude voice | The Voice menu says it isn't available |
| `dictation` | Speaking instead of typing in answer and chat boxes | The mic hides. Only offered in Chromium tabs and the Claude desktop app's main window |
| `downloads` | Backup export, study-guide and other file downloads | Download buttons hide |

AI calls go to `claude-opus-5-5` (`MODEL` in `src/ai/opus.ts`).

---

## 2. Build from source

Requires Node 18 or newer.

```
npm install
npm run typecheck     # TypeScript, strict, no emit
npm run build         # writes dist/index.html (minified)
npm run build:dev     # same, readable, for debugging
```

`build.mjs` bundles `src/main.tsx` with esbuild (IIFE, ES2020), concatenates `src/styles/*.css` **in file-name order**, and inlines both into `src/index.html`, giving `dist/index.html`. Commit the new `dist/index.html` with any source change: the repository ships a publishable build.

- **No `@types` packages.** React's types are local shims in `src/shims/react.d.ts`. When you use a React or ReactDOM API that isn't declared there yet, add its declaration (that's how `createPortal` was added).
- **The only network request is Google Fonts** (Outfit, Figtree, Newsreader, Geist). If it's blocked, system fonts take over.

---

## 3. Test

- `test/mock.js` is a fake Claude runtime (`window.claude.use`) with canned AI answers. `test/driver.js` answers whatever step is on screen.
- Setting `window.__mspTest = 1` before the page loads exposes `window.__msp`: `app()`, `update(fn)`, `currentStage(path)`, `Voice`, `Planner`, `Courses`, `loadPlanner`, `examFor`, `forgetPath`, and more (see the end of `src/main.tsx`).
- **End-to-end suites** live in `test/e2e/` (Python with Playwright):

  ```
  pip install playwright && python -m playwright install chromium
  npm run build
  python3 test/e2e/run_all.py              # every suite
  python3 test/e2e/run_all.py hyper menus  # some of them
  ```

  Set `CHROME_PATH` to use an installed Chrome instead of Playwright's Chromium. Screenshots go to `test/shots/` (git-ignored).

| Suite | Covers |
|---|---|
| `tour` | Every page and dialog opens without errors |
| `features` | Editing the blueprint, teaching settings reaching the prompts, timed practice exams, finishing steps, flashcard scheduling, notes, calendar items |
| `looks` | Both themes in light, dark and Auto; the default; saving and switching |
| `layout` | Card pages pack without holes at many widths, and when the sidebar folds |
| `mind`, `mindsel` | Opening and closing the mind map; selecting and clearing |
| `mindup` | Older maps gaining nesting and missing links once, without duplicates |
| `mindbig` | A 42-concept map with no overlapping labels, on desktop and phone |
| `voice` | Read-aloud, speeds, the default speed, dictation, and what shows when they're unavailable |
| `hyper` | Hyper Focus on desktop, small laptop and phone |
| `resume` | The sidebar's Resume item |
| `menus` | "⋯" menus are never clipped, open upward near the bottom, follow scrolling |
| `events` | Calendar items linked to any number of paths |

Before publishing a change, run `npm run typecheck`, `npm run build`, and the suites. All should pass with 0 failures.

---

## 4. What's where

```
src/
  main.tsx              boot: connect, load every document, open the view in the URL hash
  router.ts             #dashboard, #library, #course-<id>, #path-<id>, #review, #planner, ...
  flow.ts               finishing steps (logs time, cards, mastery history), breaks, navigation,
                        library, Hyper Focus, the Resume path (lastPath)
  core/                 pure logic, no UI
    types.ts            Path, Stage, Item, Evidence, PathSettings, ...
    model.ts            the student model (evidence log, fading strength, levels)
    settings.ts         global preferences and per-path teaching settings
    look.ts             appearance: theme (Elegant / Electric) and mode (light, dark, auto)
    mind.ts             the mind map: what's visible, and the organic layout
    mindicons.ts        pictures on the map: Claude's emoji, or a small offline dictionary
    courses.ts          courses and their colour slots
    activity.ts         the study log: one record per day (time, steps, accuracy, hours, step types)
    srs.ts              the flashcard deck and its SM-2 style scheduler
    cardsync.ts         cards from finished steps, taught concepts and fixed mistakes
    planner.ts          exams, deadlines, sessions, to-dos, and "Plan my week"
    notes.ts            the notebook
    insights.ts         analytics computed from the log and the student models
    guide.ts            the compiled study guide (Markdown and printable HTML)
    focus.ts            the focus timer
    search.ts           the command palette's search
    backup.ts           full JSON backup and restore
  ai/
    prompts.ts          every prompt (map, Director, grading, visuals, tutor chat), with the
                        student's settings, language, exam date and blueprint marks
    planner.ts          the Director loop, and "Ask for a step" requests
    assistant.ts        the study assistant and its tools (overview, insights, calendar, to-dos,
                        plan my week, flashcards, next-step requests, notes)
    coach.ts            the coaching report, and flashcards from any text
    opus.ts             model calls (askJSON, askText, askHTML), errors, cancelling
    chat.ts, judge.ts, mind.ts, visuals.ts, vistext.ts
    normalize.ts        every AI answer is checked and cleaned here before the app uses it
  stages/               one module per kind of step (registry.ts lists them)
  build/                reading files (PDF, Word, PowerPoint, text, images), building, the blueprint
  runtime/              the artifact runtime (claude.ts) and storage (one document per path, deck,
                        note, year)
  state/                the app state store, and wiring data modules to storage
  voice/                voice.ts (read-aloud), dictate.ts (the one shared microphone)
  ui/
    App.tsx, shell.tsx  the frame: sidebar, top bar, phone tabs, palette, voice menu, focus timer, toast
    kit.tsx, charts.tsx building blocks (Card, Masonry, Menu, Modal, Ring, ...) and SVG charts
    Hyper.tsx           the Hyper Focus button and bar
    pages/              Dashboard, Library + Course, NewPath + Build, Review, Planner, Insights,
                        Notebook + Assistant, Preferences
    path/               the path workspace (tabs, blueprint, roadmap, customize), concepts, guide
    parts/              flashcards (session + deck), mistakes, notes, mic, appearance controls
    PathView, Rail, Progress, Chat, MindMap, Visual, Controls   the Study tab
  styles/               00-tokens, 10-base, 20-shell, 25-kit, 30-steps, 35-study, 37-hyper, 40-chat,
                        50-mind, 60-pages, 90-responsive, 95-electric (the Electric theme's
                        shape and type differences)
  shims/react.d.ts      local React types
test/
  mock.js, driver.js    fake runtime and step driver
  e2e/                  end-to-end suites (section 3)
docs/images/            screenshots used by README.md
dist/index.html         the built app, ready to publish
```

---

## 5. Rules to keep

- **Every capability can be `null`.** Branch on it and keep the page usable without it.
- **AI output is data, never markup.** It's normalized in `ai/normalize.ts` and rendered as text. The only exception is the diagrams Claude writes for a step: they run in a sandboxed iframe (`ui/Visual.tsx`, `allow-scripts` only) with the theme's colour tokens passed in.
- **Dictation must start straight from the click.** Call `start()` in the click handler with nothing awaited before it (`voice/dictate.ts`).
- **TypeScript is strict** (`noUnusedLocals`). Don't add `any`-typed escape hatches where a type fits.
- **CSS:** one file per area, and the number prefix sets the order. Use the tokens (`--ink`, `--muted`, `--line`, `--surface`, `--accent`, `--accent-soft`, `--good`, `--warn`, `--bad`, ...) rather than literal colours, so both themes and both modes work. Electric-only shape and type changes go in `95-electric.css`.
- **Saved data has migrations.** Each `load…` function normalizes what it reads. When a stored shape changes, read the old shape too (for example, calendar items used to have `path` and now have `paths`).
- **Accessibility:** real buttons, `aria-pressed` and `aria-expanded` where they apply, visible focus, and focus moved deliberately when a layout changes (Hyper Focus, menus, dialogs).
- **Add or update an e2e suite** for any user-visible change.

---

## 6. Feature notes

### Page layout

Pages made of independent cards (dashboard, insights, preferences) use `Masonry` (`ui/kit.tsx`). Cards keep their order, left to right and top to bottom, but each drops into the highest free spot, so a short card never leaves a hole. The column count follows the width (`min` column width, `max` columns). It's a CSS grid with 4px rows: each card's measured height becomes its row span (ResizeObserver), and the browser's grid placement packs them. No DOM moves, so nothing in a card re-mounts. A card can span 2 columns or the full width (`<Card span>`); only use those at the start of a board, since a wide card waits for every column it covers. Cards on a board are size containers, so their insides adapt to the card's width (`@container`), not the window's. Two cards that belong together sit in a `.pair` row and share a height. Pages with one main area and a side column (planner, a course, a path's settings) use two independent stacks.

"⋯" menus (`Menu` in `ui/kit.tsx`) float over the page in `<body>`, so a card's clipped corners can't cut them off. They open upward, or scroll, when there's no room below; follow their button as the page scrolls; and focus their first item without scrolling anything.

### Voice

The top bar's Voice menu (on every screen) turns on read-aloud: pick a Claude voice (`tts`) and a speed (0.85, 1.00, 1.15 or 1.30×; 1.15× unless the student picks another). Claude reads each step's question and choices and says whether an answer was right; on the study screen you can stop or replay. A mic beside chat and answer boxes (the assistant, the study chat, written answers, recall pages, notes) lets the student speak instead of typing (`dictation`). Where the platform doesn't offer either, the menu and Preferences say so rather than the controls vanishing.

### Resume

The sidebar's first item, under **New study path** and above Dashboard: **Resume** and the title of the path the student was last in, cut short with "…" if it's long (full title on hover). It opens that path on its Study tab. "Last in" is the later of when the path was last opened on this device (`mystudypath.opened` in localStorage, set by `openPath`) and its last saved change; archived paths are skipped (`lastPath` in `flow.ts`).

### Hyper Focus

A layout for the Study tab that keeps only the current step on screen. The button sits on the step's header line and in the command palette. While it's on (`ui.hyper`, `body.hyper`, styles in `37-hyper.css`), the sidebar, top bar, phone tabs, path header and tabs, the route, the progress panel, the chat button and window, the step's (i) notes, "See all concepts" and news toasts are hidden (a toast with an action, like Undo, still shows). The step is centred in a 760px column, with a progress ring in the top-left corner and **Exit Hyper Focus** in the top-right (`ui/Hyper.tsx`). It stays on from step to step; leaving the Study tab by any route turns it off.

### Themes

Two themes, each with light and dark tokens, chosen in Preferences, the sidebar's sun/moon/auto switch, or the command palette:

- **Electric** (the default, in dark): near-black or cool white, a mint accent with dark ink on it, Outfit for titles, Figtree for everything else, tracked capitals for labels.
- **Elegant**: warm paper and charcoal grays, one soft clay accent, Newsreader for titles and reading, Geist for the interface.

Both draw a faint drafting grid behind the page. `<html data-theme data-mode>` carries the choice. Settings remember whether the student picked a look (`lookSet`); until they do, the default applies. `core/look.ts` applies it and follows the device in Auto; a copy in localStorage lets `index.html` paint the right look before settings load. Course colours keep one hue order across themes.

### The mind map

Drawn like a hand-made study map: the topic in a circle in the middle; each section a coloured, tapered main branch ending in a bubble (picture and name); every concept on its own branch with a picture at the tip; sub-concepts hanging from their parent concept; keywords as twigs; a mastery dot on each concept; dashed lines for other connections.

**Connections:** the knowledge map is asked for thorough links (parts to wholes, steps in sequence, causes, regulators, look-alikes). The mind map request then adds each concept's parent within its section (`mind.parents`) and any links still missing; those join `p.map.links`, so the tutor and the Concepts tab use them too. Maps made earlier get this once (`mind.v` < 3).

**Layout** (`core/mind.ts`): each concept unit (concept, keywords and sub-concepts) is laid out once and mirrored when it faces left. Units spread around their section's bubble, except back toward the hub, then are pulled in until they nearly touch. Sections spread around an ellipse shaped like the screen, are pushed apart, then pulled toward the middle until they nearly touch a neighbour. A settling pass moves any word off branches that aren't its own. The SVG reports branch crossings and words on branches (`data-crossings`, `data-hits`) so tests can check them.

A **Show** filter (Solid · Getting there · Shaky · All, each including those to its left; saved as `Settings.mindShow`) narrows what's drawn. Tapping an empty spot, or pressing Escape, clears a selection.

### Calendar items and paths

A calendar item (`PlanEvent` in `core/planner.ts`) links any number of paths (`paths: string[]`), picked as bubbles in its dialog. With no paths but a course, it applies to every path in that course. `examFor(path)` finds the next exam a path paces itself to. Deleting a path unlinks it and drops sessions that were only for it.

---

## 7. Saved documents (per student, private)

| id | what |
|---|---|
| `p-<id>` | a study path (map, steps, evidence log, mistakes, settings, mastery history) |
| `deck-p-<id>` | that path's flashcards |
| `n-<id>` | one note |
| `settings` | preferences, step mix, courses |
| `planner` | calendar items and to-dos |
| `act-<year>` | the study log for that year |
