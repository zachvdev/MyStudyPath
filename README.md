# MyStudyPath

**An AI study companion that turns your class materials into a guided study path, teaches you one step at a time, and proves what you know before your exam.**

Built for students with ADHD, and for anyone who learns best one thing at a time. MyStudyPath runs as an app inside [Claude](https://claude.ai).

![The MyStudyPath dashboard: today's route, your paths and what's coming up](docs/images/01-dashboard.jpg)

## What it does

- **Turns your class materials into a customizable study path.** Slides, PDFs, Word files, photos, a whole folder, or just a topic you type in.
- **Adapts as you go.** Each next step is planned from how you're doing.
- **Proves what you know.** Concepts go from *Shaky* to *Getting there* to *Solid*, and only become Solid once you pass a test on them.
- **Plans around your exams.** Add exam dates to the built-in calendar and your paths pace themselves to them.
- **Keeps you organized.** Group paths into classes, and link an exam to every path it covers.
- **Builds a mind map as you learn**, with a picture for each concept and lines showing how ideas relate.
- **Keeps you focused.** Hyper Focus hides everything but the step in front of you.
- **Helps anytime.** A study assistant that can see what you're working on and your progress so far.
- **Makes it stick.** Flashcards come back minutes, days and weeks later, right before you'd forget.

## Get it running

### The easy way: ask Claude

1. Share this repository with Claude: add it from GitHub, or download it as a `.zip` and attach it to your chat.
2. Ask:

   > Turn this repository into an artifact for me. Follow BUILD.md.

Claude publishes the ready-made app (it's already built, in `dist/index.html`) and switches on what it needs: the AI tutor, saving your work, and voice. You get your own private copy in Claude.

You can ask Claude to change it the same way:

> Make Elegant light the default theme. Follow BUILD.md, run the tests, then update my artifact.

> Add a short sound when a focus block ends. Follow BUILD.md and update my artifact.

### Build it yourself

```
npm install
npm run build
```

Then publish `dist/index.html` as a Claude artifact and declare the capabilities listed in [BUILD.md](BUILD.md).

## Using it

1. Click **New study path** and add your material.
2. Review your blueprint, then press **Start learning**.
3. Come back each day: **Resume** in the sidebar picks up where you left off.

## A quick tour

**Bring your material.** Drop in files or a whole folder, or describe what you need to learn. Add your exam date and choose how you like to be taught.

![Starting a new study path](docs/images/02-new-path.jpg)

**Shape your path.** MyStudyPath maps every concept into a blueprint. Before you start, cut what isn't on your exam, mark what you already know, and flag what needs extra practice.

![Reviewing the blueprint](docs/images/03-blueprint.jpg)

**Learn one step at a time.** Quizzes, putting things in order, matching, explaining in your own words, drawing, recalling from memory and interactive diagrams, with your progress beside every step.

![A study step](docs/images/04-study-step.jpg)

**Stay focused.** Press **Hyper Focus** and everything else disappears: just your current step, centered, with your progress in the corner.

![Hyper Focus](docs/images/05-hyper-focus.jpg)

**See how it connects.** Your mind map grows as you learn.

![The mind map](docs/images/06-mind-map.jpg)

**Remember it.** Rate each flashcard and it comes back at the right time.

![Reviewing flashcards](docs/images/07-flashcards.jpg)

**Plan around your exams.** Exams, deadlines, classes and study sessions in one calendar. **Plan my week** schedules your sessions for you.

![The planner](docs/images/08-planner.jpg)

## Good to know

- **You need a Claude account.** The AI tutor runs on Claude Opus 5.5 through your own Claude plan.
- **Your work is private.** Paths, flashcards, notes and your calendar are saved to your account, visible only to you. Where that isn't available, they're saved in your browser instead (the top bar says "This device only").
- **Voice** (read-aloud and speaking your answers) works in Chrome or Edge and in the Claude desktop app's main window. It isn't available in the downloaded app version.
- **Works on desktop and phone**, in two themes (Electric and Elegant), light or dark.

## For developers and AI models

[BUILD.md](BUILD.md) covers how it's built, how to publish it as an artifact, the capabilities it uses, how the code is organized, and how to run the tests.

## License

Free for personal and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). Selling it, or using it in a paid product or service, needs written permission.

*The screenshots show a made-up demo student.*
