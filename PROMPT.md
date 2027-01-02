# Holdfast: build brief

This file is the complete brief for building the Holdfast website. Together with CLAUDE.md and docs/ART_DIRECTION.md it is self-contained: nothing outside the repository is needed. The session that first reads it (the planning session) reads all of it; later sessions read only the sections their phase lists in docs/SESSION_SUMMARY.md (see §6).

## 1 How to read this file

### 1.1 Language

- Everything Claude Code writes to the owner (plans, announcements, messages, questions, end-of-session reports) is in Serbian.
- Everything that goes into the repository (code, comments, documentation, docs/SESSION_SUMMARY.md, docs/ART_DIRECTION.md, commit messages) is in English.

### 1.2 What this file contains

The content is of three kinds, kept apart:

1. Fixed rules (§4 to §11): working conditions, how work is split, saving the limit and working in sessions, the pre-code phase, technologies, architecture, quality, and the rules for docs/ART_DIRECTION.md.
2. The recommended order of work (§12): it is about process only, not about look or technique.
3. Past-site examples (§13, inside the `<past_site_examples>` tag): examples only. None is a default; none is a recommendation or a prohibition.

§2 is the owner's request for this project. §3 records what was agreed with the owner before this file was written, apart from art direction: every decision about how the site looks, moves, sounds, speaks and behaves is in docs/ART_DIRECTION.md and is not repeated here.

### 1.3 Precedence and deviations

- The owner's request (§2) and everything agreed with the owner (§3, docs/ART_DIRECTION.md, and owner decisions recorded later in docs/SESSION_SUMMARY.md) take precedence over everything else in this file. When they conflict with a rule, the request and the agreement win.
- A fixed rule can also be changed by a deviation Claude Code proposes, in the plan or later, with its reasons. Such a deviation applies only once the owner confirms it.
- Skills rank below everything: below the request, the agreement, the rules in this file and CLAUDE.md. When a skill conflicts with a rule or with the agreement, the skill yields. If the skill's solution would be better, Claude Code proposes it as a deviation, which applies only once the owner confirms it.
- Order of precedence: the request and the agreement, then the rules (PROMPT.md and CLAUDE.md), then skills.

## 2 The owner's request

### 2.1 Theme

The owner asked for three or four themes in which a subject can naturally be built and transformed and the camera can change perspective (for example, the camera enters the subject). The chosen theme is a rock lighthouse built on an offshore reef, for the fictional brand Holdfast; everything about it is in docs/ART_DIRECTION.md.

### 2.2 Two ideas and one interaction

The whole site rests on two ideas: building the subject and changing the camera's perspective. One mandatory interaction goes with them. All three are mandatory; how they look and which techniques do them is chosen for the theme (and is now agreed in docs/ART_DIRECTION.md). The techniques listed with them are only examples.

1. Building and transforming the subject. The site tells its story through the changes of one subject: chapter by chapter it gains new parts on top of itself or reshapes into a new body. The new always grows out of the old or over it, by motion and without a cut, so the visitor sees how it comes to be. The building and transformation must be as detailed as possible: turning a plain ball into a cube is not enough. It should be as if we look at an object in cross-section and different elements are added to it (like a cross-section of a muscle fibre, or a house where first there is a foundation, then a wall, then furniture, then a roof). Example techniques: a build-up in which parts arrive one by one (a dissolve with a threshold per part, with a short glow on arrival), layers growing from the inside out, a cutaway that opens layers and shows the inside, labels that follow points in 3D, taking it apart the same way backwards, a morph in which each part starts moving at its own moment.
2. A camera that changes perspective. At least once the camera radically changes the visitor's relation to the subject. The owner's favourite example: the camera enters the object, the visitor experiences it from inside, in first person, then leaves and finds the subject in a new form. Another strong change the theme offers is also fine; the camera does not have to enter the subject. Example techniques: blending an orbit camera into a rail camera through the inside (camera blend, a rail camera looking slightly ahead), widening the field of view on entry, streaks and flow that give a sense of speed, text that comes from depth and passes the camera, a pull-back reveal that shows the build, a graphic match on the way out.
3. An interaction that brings the subject to a climax. With a real, accessible control (mouse, touch and keyboard) the visitor changes the subject's state until it reaches a climax with a clear effect (e.g. a flash, a sound, a change of title). The control (holding, a slider or something else) and the effect are chosen for the theme.

### 2.3 What makes it work

The scene is one and continuous. The camera moves for a reason: to reveal the build, to approach, to enter. Movements overlap, so no moment is empty. All changes are tied to scroll, so scrolling back reverses everything. Parts that are added are computed from the same model as the subject, so they belong to it.

### 2.4 A story in many sections

Three ideas do not mean three sections. The site has more sections, because the site is one page. Other sections may repeat these three ideas, or, following the theme, do something entirely different. As the visitor scrolls, it should feel like living through a story or a presentation, or playing a small game.

### 2.5 The goal of every site

A brutally modern, beautiful front-end site (no database, not a web application): scroll animation and 3D. The site must show how well the owner builds powerful sites that are not templated, at the level of Awwwards sites. It should look as if it cost tens of thousands of dollars, and it should be highly interactive.

## 3 Agreed decisions outside art direction

### 3.1 Where the agreement lives

- Theme, brand, story, palette, typography, signature, layout, motion, voice, chapters, signature moments, preloader, cursor, sound, smooth scroll, scene and rendering, variants and the quality bar: docs/ART_DIRECTION.md.
- Everything that the generic rules in this file leave to the site ("chosen for the site") has been decided, either in docs/ART_DIRECTION.md or in §3.2 to §3.4, except the open items in §3.6.

### 3.2 Renderer

WebGL 2 with GLSL. Reasons, verified by the trial install in the setup session:
- the stable React Three Fiber (9.8.2) supports WebGPU only through a hand-written asynchronous `gl` factory; first-class WebGPU support is in R3F 10, which is still alpha;
- Drei 10.7.9 and postprocessing 6.39.6 are WebGL-only;
- headless Chromium in the cloud exposes `navigator.gpu` but returns no adapter, so a WebGPU path could not be verified there.

WebGL-only and WebGPU-only solutions are never mixed.

### 3.3 Packages added for this site

Verified with the rest of the stack (exact versions in CLAUDE.md):
- `@react-three/postprocessing` with `postprocessing`: the selective post-processing in docs/ART_DIRECTION.md (Scene and rendering).
- `three-custom-shader-material`: extends three's physically based materials with procedural shader code (granite, bronze, wood, brass), so light, shadows and fog are not rewritten by hand.

### 3.4 Small implementation choices

- Page grid: 12 columns from tablet width, 4 below.
- Custom Tailwind variants: `wide:` (landscape aspect), `fine:` (precise pointer), `scriptless:` (without JavaScript), `plain-list:` (without JavaScript, where the chapter scale does not stand at the margin), `scene-live:` (scene ready), `in-data-pinned:` (chapter pinned), `night:` (night page colours active), plus Tailwind's own `motion-safe:` and `motion-reduce:`.
- Typography classes: `type-display`, `type-title`, `type-body`, `type-log`, `type-reading`, `type-ui` (roles in docs/ART_DIRECTION.md, Typography).
- Quality tiers: four (what each loses: docs/ART_DIRECTION.md, Variants).
- Colours: lib/palette.ts is the single source of the hex values; app/globals.css (@theme) holds the same values, and scripts/check-palette.mjs, run together with lint, fails when they differ. The palette table in docs/ART_DIRECTION.md is the spec both follow.
- Screens shorter than 560 px (a phone on its side) get no pins, because a chapter's text does not fit one such screen: the text scrolls with the page and the live scene follows the scroll. The still frames are for reduced motion alone (the owner, phase 12's plan).
- Footer credit: "Designed by" with a placeholder for the owner's name, replaced by the owner at the end of the project.
- Fallback drawings: the tower's parts are drawn once in a shared SVG library (`<defs>`) in the HTML, and each chapter's drawing references them with `<use>`, so the HTML stays light without JavaScript.

### 3.5 Deviations from fixed rules

- §9.4: in First light the camera also follows the clockwork's winding, a zoom on the weight that widens back to the whole tower by full, as a pure function of the story position and the winding; with Landfall's turn (below) the only camera moves driven by input rather than by the scroll. Proposed by Claude Code and confirmed by the owner after phase 6a, step 5 (docs/ART_DIRECTION.md, Scene and rendering, Camera and First light).
- §9.4: in Landfall the camera stands on the ship, so it also follows her swell on the scene clock and the turn that the visitor's right answer gives her; without an answer the scroll turns her. After the right answer the ship also makes way and the page scrolls itself to the tower, until the visitor takes over (the owner after phase 7a, step 4). The rest agreed with the plan (docs/ART_DIRECTION.md, Signature moments 6), written here in phase 7a, step 4.
- §10: text over the scene stays readable at every scroll position but for the climax's first third of a second, when the flash fills the frame (on portrait about a second and a half for the wordmark and the Chapters button, which stand in its glare), for an instant the header and the light label on portrait in the storm, and the labels on pale parts of the scene, which are lamp-coloured without a scrim. The owner's choices in phase 9b (docs/ART_DIRECTION.md, Layout and framing and Page tone and palette).

### 3.6 Open for the planning session

- Particle technique for spray and rain (settled by the plan): stateless particles computed in the vertex shader from the story position, the clock and the wave model. The other option was GPGPU particles whose positions live in a texture (§13.17). Reasons: a stateless particle is a pure function of the story position and the clock, so scrolling back reverses it like everything else and screenshots are reproducible; no texture is updated between frames, so it runs on every tier, including Minimal, which keeps the storm's spray; spray (launched from the wave crests, falling under gravity) and rain (a falling field) are closed forms, so the state and flow fields of GPGPU particles bring nothing here.
- The tone mapping operator (AgX or ACES) is decided in phase 1, the phase that first lights the scene (named by the plan), by comparing the same frames (morning fog, sunset, and night with a test lamp) with both operators; the choice is written into docs/ART_DIRECTION.md (Scene and rendering).
- Every item marked "Open" in docs/ART_DIRECTION.md names who decides it.

## 4 Working conditions (fixed rules)

- The owner works on the Pro plan, on the Opus model. The 5-hour limit is small. Priorities of work: quality and verification, then saving tokens, then speed. Saving happens on idle work (re-reading unchanged files, unnecessary agents, an oversized context), never on verification, looking at screenshots or refining the look.
- The context is 1M tokens, but one session's budget is 400k. Claude does not wait for the budget to run out: it proposes the end of the session before that, at a step boundary (§6). Below 400k there is no risk of summarization, so there is no reason to rush or cut work short.
- The site is built in Claude Code in the cloud, on a GitHub repository. A session can stop at any moment; what is done about that is in §6.
- Ultracode is not used. Nothing may depend on it or ask the owner to turn it on.

## 5 How work is split (fixed rules)

- The main thread is the default way of working. Everything connected is done in it: the foundation, design tokens, the 3D scene, integration, fixes, polish.
- An agent is allowed only for a task that meets all three conditions:
  - it is big: several hours of work and many files;
  - it is isolated: it has its own files that nobody else touches;
  - it can be described in a short brief, without reading half the project.
- Agents run strictly one at a time: one is started, it is allowed to finish, its result is reviewed, a commit and push are made, and only then the next one starts. Never two at once and never in a group.
- True parallel agents are not used. They cost about as many tokens as agents one at a time, but they can use up the whole limit in a few minutes, and every agent interrupted halfway pays its whole context again when it resumes.
- Before starting an agent, Claude tells the owner in one sentence which task it gives the agent and why it is not done in the main thread, and starts the agent at once. It does not wait for the owner's confirmation, so work does not stop when the owner is away.
- If something should have been different in the previous agent's work, Claude writes it into the next agent's brief.
- If an agent is interrupted with little work left, the main thread finishes it. The agent is restarted only if much work is left.
- Reviews follow the same rule: the first pass is done by the main thread, and a reviewer agent is used only when "fresh eyes" are needed, one at a time. A fresh-eyes review is also a planned step, once or twice per project: when the site first looks like a real site, and in the final polish (the plan places them in phases). The reviewer agent does not see how the work came about: it takes screenshots and judges the site against docs/ART_DIRECTION.md, especially its Quality bar section, and the "Restraint and self-critique" part of the frontend-design skill; the main thread fixes what it finds. Reason: a model judging its own work tends to praise it.
- The decision at a glance (also in CLAUDE.md):
  1. Start in the main thread.
  2. A task has appeared? Check: big + isolated + briefly describable? No: it stays in the main thread. Yes: announce the agent in one sentence, start one, review it, commit and push.
  3. The phase is done or the session is too big? Commit and push, tell the owner it is time to end the session, and wait for the owner's end-of-session message.
  4. The limit ran out? After the reset, first finish the interrupted step, then continue in order; never several things at once.

## 6 Saving the limit and working in sessions (fixed rules)

All rules about sessions and the session summary are in this section. CLAUDE.md carries a short version of it.

### 6.1 Context

- The context must stay small: what is already in context and has not changed is not read again, and only the part that is needed is read. When Claude is not sure how something works, it reads: guessing costs more than reading. A script may take several screenshots in one run, but Claude loads into context only the screenshots it needs at that moment, not all at once.
- The files every session and every agent read (CLAUDE.md, docs/ART_DIRECTION.md, docs/SESSION_SUMMARY.md) have different measures:
  - CLAUDE.md stays short: a line enters only if it applies in every session and Claude would get something wrong without it. When something must go in, it goes in.
  - docs/ART_DIRECTION.md is complete: later sessions do not read all of PROMPT.md, so the look of the site depends on it. The wording is concise, but no agreed decision about look, motion, voice and behavior is left out.
  - docs/SESSION_SUMMARY.md contains everything the next session needs and nothing of the history (§6.4).

### 6.2 Sessions

- The project is always done in several sessions. The session in which PROMPT.md is read for the first time makes the plan (§7 and §6.3), and every later session normally does one phase.
- All work goes to the main branch: every session, including the planning session, works on main, and every push goes to main (`git push origin HEAD:main`). If Claude Code creates its own branch along the way (e.g. `claude/...`), the work is still pushed to main. Two sessions never run at the same time. The owner works alone and sessions follow one another, so a separate branch brings nothing; history and checkpoints are in the commits.
- Every session after the planning session starts with the owner's message. Claude gives it to the owner at the end of every session; here it is verbatim, in Serbian:

  ```text
  Sav rad je na grani main i svaki push ide na main. Prvo uradi git fetch origin main i git merge --ff-only origin/main, pa proveri da je poslednji commit `<hash>`. Ako merge ne prođe ili commit nije taj, stani i javi mi. Tek onda pročitaj CLAUDE.md, docs/SESSION_SUMMARY.md i docs/ART_DIRECTION.md i nastavi sa sledećim korakom iz docs/SESSION_SUMMARY.md. PROMPT.md ne čitaj ceo, osim ako nije neophodno. Ako se u docs/SESSION_SUMMARY.md napominju odeljci iz PROMPT.md koji treba da se pročitaju, to treba da pročitaš.
  ```

  The hash is the short id of the last commit that is actually on GitHub; by it the new session checks that it works on the latest state. If the previous session was interrupted before its report, so the owner has no hash, the owner leaves out the part about checking the hash.
  The whole code base is not read: the project map is in the summary.
- A session can stop at any moment. So a commit and push follow every step that works, and the commit message carries the phase and step number from "Next" (e.g. "phase 3, step 2: ..."). If the previous session was interrupted before the end of its phase, the new session finds the first step that is not done in the git log and continues from it.
- When a phase is done, or when the session grows too big before the end of a phase, Claude commits and pushes, tells the owner it is time to end the session, and waits for the owner's end-of-session message. It does not continue working and does not update the summary on its own: the summary is updated by that message, which carries the whole handover procedure. The exception is the first summary, written by the planning session.
- The end-of-session report always ends with the hash of the last commit that is actually on GitHub (checked after the push) and the ready start message for the next session, in a code block, with the hash filled in.
- After a limit reset or a longer pause, first the interrupted step is finished, then work continues in order; never several things at once.
- PROMPT.md has numbered sections (e.g. "## 9 Architecture", "### 9.4 3D scene"), and the phase table in the summary refers to them by number (e.g. "§9.4"). The numbers never change: a change goes into the existing section, and a new section gets the next free number. Every transferred past-site block is its own subsection. Sections refer to each other by number, so each can be read on its own.
- When the owner confirms a change to something agreed (e.g. a deviation from a fixed rule), Claude corrects, in the same commit, the PROMPT.md section where it is written and the file where that decision now lives (CLAUDE.md or docs/ART_DIRECTION.md), and the owner's confirmation goes into "Owner decisions" in the summary. A fixed rule does not change without the owner's confirmation, neither in PROMPT.md nor in CLAUDE.md. PROMPT.md is not shortened and not cleaned of repetition; it is only corrected when the agreement changes.

### 6.3 The planning session

- By default it writes no code. The exception is when Claude judges that it is cheaper for the planning session to also do the first phase, e.g. when the first phase is small (project initialization) and a new session would spend more just on loading context than on the phase itself. Then Claude proposes it in the plan, in one sentence with a reason, and it applies when the owner confirms the plan.
- After the owner confirms the plan, in order:
  1. it writes into PROMPT.md the choices the plan settled, in the places where they were left open, and the changes to the agreement the owner confirmed together with the plan, except those about look, motion, voice or behavior (see step 2);
  2. it writes into docs/ART_DIRECTION.md, which was written by the session that wrote PROMPT.md, the choices about look, motion, voice and behavior that the plan settled and the changes the owner confirmed together with the plan, following §11. It changes nothing else in that file;
  3. it does the first phase, only if that was confirmed together with the plan;
  4. it writes the first docs/SESSION_SUMMARY.md (§6.4);
  5. it commits and pushes, tells the owner it is time to end the session, and waits for the owner's end-of-session message.

### 6.4 Session summary and phase plan

- Claude remembers nothing between sessions, so every new session knows only what it reads at the start (see the start message in §6.2). The session summary is the handover: it holds everything the next session needs to continue the work, and nothing more.
- When it is written: first in the planning session, when the owner confirms the plan. After that it is updated at the end of every session, by the owner's end-of-session message.
- Size and language: about 100 lines as a guide, not a limit; in English, like everything in the repository. Shortening never drops lessons, open questions, decisions or the steps of the next phase. Left out: history (it is in git), repetition of CLAUDE.md and docs/ART_DIRECTION.md, and details of finished phases.
- The plan in the planning session: that session reads all of PROMPT.md and makes a plan of the whole project, on two levels:
  1. A short plan of all phases. Each phase gets one row in the phase table:
     - what is done in it, in one or two sentences;
     - a "done when" condition: a checkable result, e.g. "all tests pass" or "the site works without JavaScript", not a description of work;
     - which PROMPT.md sections belong to it: not only those whose title matches the phase's work, but all whose rules apply to that work (e.g. the section on quality and verification with every phase that changes the look). They are written as section numbers (e.g. "§9.6, §10"), not line numbers: lines move when the file changes, section numbers stay. This is done in the planning session, while all of PROMPT.md is in context. Later sessions do not read all of PROMPT.md, only the sections listed with their phase.
  2. A detailed plan only for the next phase: the steps in order, what exactly has to be done and how each step is checked. Other phases stay short.
  At the end of every later session, the detailed plan is written for the phase that comes after it, when what actually happened in the meantime is known. So every session has the whole plan in short and only its own work in detail.
- Commands to run and check the project go into CLAUDE.md, not into the summary. As soon as it is established how the project is run, built and checked (lint, type check, build, starting the server, check scripts and tests, and when each is run), it is written once into a dedicated section of CLAUDE.md. Those commands almost never change, while the summary is updated every session. Into the summary (section Lessons) go only traps found along the way, e.g. "stop the old server before a new build", if they are not already in that CLAUDE.md section.
- The structure, in this order (headings in English). This is the content of docs/SESSION_SUMMARY.md:

```markdown
# Session summary

Updated to the current state every session; history lives in git.

## Phases
| Phase | Work | Done when | Prompt sections | State |
| --- | --- | --- | --- | --- |
| 0 | ... | ... | §8, §9.2 | done |
| 1 | ... | ... | §9.3, §10 | next |
| 2 | ... | ... | §9.4, §10 | later |

## What exists
A short project map: where everything is, in a few lines.

## Next: phase <N>
Steps in order: what exactly to do, how to check it, which PROMPT.md sections to read.

## Verified
## Not verified
## Lessons
Mistakes and traps that were found and how to avoid them.

## Owner decisions
The owner's decisions and approvals: exceptions to rules, things not to touch, accepted weaknesses.

## Decisions made without asking
What Claude chose on its own without asking the owner (e.g. copy, the look of an element, a technical solution), so the owner can review and change it.

## Open questions
"None." if there are none.
```

- Rules for the content:
  - Finished phases stay in the phase table with the state "done"; they are not deleted.
  - Only the next phase is detailed.
  - "Verified" holds only the current state, without history (only the latest test result).
  - Nothing repeats what is already in CLAUDE.md or docs/ART_DIRECTION.md; every fact stands in one place.
  - A lesson that no longer applies is deleted.
  - Nothing is claimed to work if it could not be verified; it goes into "Not verified".
  - When everything is done, "Next" says "Nothing is planned." If work is left, it is a list by priority, with the files to touch.

## 7 Pre-code phase (the session in which PROMPT.md is read for the first time; fixed rules)

- A short environment check: install the packages from package.json and the lock file (`npm ci`), Chromium, Playwright, the skills in .claude/skills/ and frontend-design from claude.ai. The versions were verified in the setup session and are not researched again. If something does not work or needs a manual step by the owner, Claude tells the owner with exact instructions before starting.
- An execution plan in Serbian. The plan does not decide again what is agreed in PROMPT.md and docs/ART_DIRECTION.md; it says how that will be carried out. The plan contains:
  - the site retold in short, so the owner sees that PROMPT.md was understood correctly;
  - phases, the order of work and the split into sessions: the table of all phases, the detailed plan of the first phase and, if it is cheaper, the proposal that the planning session also does the first phase (§6.3);
  - the split of work (main thread or agent, with reasons);
  - the choices PROMPT.md and docs/ART_DIRECTION.md left open (in docs/ART_DIRECTION.md these are the "Open" items; here §3.6), with reasons;
  - what in PROMPT.md or docs/ART_DIRECTION.md is unclear, contradictory or technically doubtful;
  - proposed changes to what was agreed and deviations from fixed rules, with reasons. Claude proposes them; it does not change them itself.
- What the planning session does after the owner confirms the plan, and how it ends, is in §6.3.
- After the owner's confirmation Claude works to the end of the project without asking. Ending a session and waiting for the owner's end-of-session message is not a question but a handover. The exceptions are a manual step Claude cannot do itself, and a deviation from a fixed rule that turns out to be necessary only during the work: then Claude reports it and waits for the owner's decision, and meanwhile works on the parts that do not depend on it.

## 8 Technologies (fixed rules)

- Next.js (App Router), React (with the React Compiler enabled), TypeScript strict, Tailwind CSS 4.
- ESLint with the React Compiler rules, no `any` and no disabled rules.
- Three.js with React Three Fiber (R3F) and Drei. Drei is used where a ready tool gives the required look and enough control; own components and shaders where a unique look, more control or better performance is needed.
- All 3D is procedural: own geometry and shaders (GLSL). The drawing techniques are agreed in docs/ART_DIRECTION.md (Scene and rendering). No GLTF/GLB models and no downloaded images, sounds or other files. Textures that are needed are drawn in code on a canvas. The OG image and the icons are generated in code too (app/opengraph-image.tsx, app/icon.tsx).
- Renderer: WebGL with GLSL (decided, §3.2). WebGL-only and WebGPU-only solutions are not mixed.
- Post-processing is not mandatory. Where it is used, it is used selectively, only where it really improves the frame, and it is reduced or switched off at lower quality tiers. Which effects: docs/ART_DIRECTION.md (Scene and rendering).
- GSAP with ScrollTrigger, ScrollSmoother and SplitText for all animation, with @gsap/react. No Lenis and no Motion.
- Sound is synthesized with the Web Audio API and is off until the user clicks.
- Icons only from react-icons. Fonts only through next/font, no external stylesheets; variable fonts are allowed.
- Playwright only for development (checking look and flow).
- Before writing complex functionality from scratch, check whether an existing library already solves it.
- package.json and the lock file exist from the start, with verified versions. create-next-app does not work in the repository root, because it refuses a folder that already has files, so the project skeleton is made by hand, or with create-next-app in a temporary folder from which only the missing files are copied. The versions in package.json and the lock file stay the verified ones.
- Skills: the GSAP skills in .claude/skills/ (gsap-core, gsap-timeline, gsap-scrolltrigger, gsap-plugins, gsap-utils, gsap-react, gsap-performance; copied from greensock/gsap-skills with its MIT license) and frontend-design from the owner's claude.ai account (in a session it appears as `frontend-design:frontend-design` or `anthropic-skills:frontend-design`). On conflict a skill yields to the rules and the agreement (§1.3). frontend-design: the skill's plan was made only once, in the session that wrote PROMPT.md, and it is recorded in docs/ART_DIRECTION.md, which is the approved brief and plan. Later sessions do not make it again and do not ask for the confirmation the skill asks for, so they do not muddy the agreement; they use its "Restraint and self-critique" part as a checklist.

### 8.1 Verified setup notes

Verified in the setup session by a trial install and a throwaway smoke-test app that was not kept (Node 22.23.5, npm 10.9.9). Exact versions and the reasons for the pinned ones are in CLAUDE.md.

- Config that worked with these versions:

  ```ts
  // next.config.ts
  import type { NextConfig } from "next";

  const nextConfig: NextConfig = {
    reactCompiler: true,
  };

  export default nextConfig;
  ```

  ```js
  // eslint.config.mjs: core-web-vitals already enables the React Compiler rules of eslint-plugin-react-hooks as errors
  import { defineConfig, globalIgnores } from "eslint/config";
  import nextVitals from "eslint-config-next/core-web-vitals";
  import nextTs from "eslint-config-next/typescript";

  export default defineConfig([
    ...nextVitals,
    ...nextTs,
    globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  ]);
  ```

  ```js
  // postcss.config.mjs
  const config = { plugins: { "@tailwindcss/postcss": {} } };
  export default config;
  ```

  - tsconfig.json: `strict: true`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, the `next` plugin and the `@/*` path alias.
  - app/globals.css: `@import "tailwindcss";`, then `@theme { --color-*: initial; ... }` disables the default palette; custom variants are written as `@custom-variant name (&:where(...));`.
- next/font/google works at build time through the cloud proxy; `Newsreader({ subsets: ["latin"], axes: ["opsz"], style: ["normal", "italic"], variable: "--font-..." })` built with the optical-size axis and the italic.
- The three code loads only on the client: in a client component, `dynamic(() => import("@/scene/Scene").then((m) => m.Scene), { ssr: false })`; the page still prerenders as static HTML with the text in it.
- GSAP plugins come from the public package: `import { ScrollSmoother } from "gsap/ScrollSmoother"`, `import { SplitText } from "gsap/SplitText"`, registered once with `gsap.registerPlugin(ScrollTrigger, ScrollSmoother, SplitText, useGSAP)`.
- Shader uniforms and the React Compiler lint (each case checked against the lint):
  - fails: a material created with `useMemo` or `useState` and its `uniforms` mutated in `useFrame` ("This value cannot be modified", react-hooks/immutability);
  - fails: reading `ref.current` during render, e.g. `material={ref.current}` (react-hooks/refs);
  - passes: a material class registered with `extend()`, typed for JSX and mutated through a ref inside `useFrame`:

  ```tsx
  class GlassMaterial extends ShaderMaterial { /* uniforms, GLSL */ }
  extend({ GlassMaterial });
  declare module "@react-three/fiber" {
    interface ThreeElements { glassMaterial: ThreeElement<typeof GlassMaterial> }
  }
  function Lens() {
    const material = useRef<GlassMaterial>(null);
    useFrame((_, delta) => {
      if (material.current) material.current.uniforms.uTime.value += delta;
    });
    return <mesh><glassMaterial ref={material} /></mesh>;
  }
  ```

  - passes: three-custom-shader-material with a ref; the uniforms object can come from `useState` as long as it is mutated through the ref (`material.current.uniforms.uWet.value = ...`), not through the state value.
- EffectComposer with Bloom, Noise and Vignette from @react-three/postprocessing rendered over an HDR emissive material (`toneMapped={false}`) in headless Chromium.
- Headless Chromium renders WebGL 2 through SwiftShader (on the CPU); WebGPU has no adapter there.
- Drei's StatsGl carries its own nested copy of three (0.170), so it is not used.

## 9 Architecture (fixed rules)

The foundation that worked on past sites and applies to this one. It does not prescribe the look: how the site looks and what happens in the scene is in docs/ART_DIRECTION.md.

### 9.1 Two layers that do not mix

- The DOM layer carries all real content (headings, text, navigation, controls). The server renders it as plain semantic HTML, so it is readable without JavaScript, WebGL and animation.
- The WebGL layer is one fixed canvas behind the DOM, purely decorative (aria-hidden). Its scene changes as the user scrolls; on this site the story is one continuous scene without cuts (docs/ART_DIRECTION.md, Chapters).
- One shared object (lib/store.ts) connects the layers. GSAP and DOM controls write the scroll position, the pointer and other values into it, and the scene reads it every frame. The connection also runs the other way when needed: the scene writes the screen coordinates of 3D points into the store (e.g. store.anchors), so DOM elements can follow them. There is no per-frame React state and no re-render on scroll. This is the most important pattern.
- The numbers both layers share (thresholds, pin lengths, key moments of the story) live in one file (lib/beats.ts).

### 9.2 Next.js and React

- One route, everything statically prerendered. Chapters are server components; client components are small and only add motion and interaction.
- Everything that touches three lives in scene/ and is loaded through next/dynamic with ssr: false, so 3D code is not in the initial bundle, and the text arrives in the HTML without waiting for the scene.

### 9.3 Tailwind and design tokens

- All colours, font sizes, letter spacings and animation curves are CSS variables in app/globals.css (@theme). The default Tailwind palette is switched off, so a component cannot use a colour outside the palette.
- Composite typography classes set font, size, line height and letter spacing at once; this site's classes are in §3.4.
- Fluid sizes with clamp(), with no separate sizes per breakpoint.
- One page grid for the whole site (§3.4).
- States are expressed with custom Tailwind variants, not with rules in @layer base (e.g. aspect ratio, precise pointer, loading or motion state); this site's variants are in §3.4.

### 9.4 3D scene

- One `<Canvas>`.
- Direction: one component (Director) computes the camera and all scene parameters from the scroll position (in First light the camera also from the clockwork's winding, in Landfall from the ship's swell and the visitor's answer: the deviations in §3.5). All scene timing is in one direction file (scene/direction.ts); the numbers it shares with the DOM it reads from the shared file, so no timing number exists in two places.
- Every shot is framed for both wide and portrait screens, so the text always has its space. This site frames by lens shift (docs/ART_DIRECTION.md, Layout and framing; how it was done before: §13.5).
- If the DOM follows points that a shader moves, the same formula also exists in JavaScript, from the same constants, so the DOM and the scene do not drift apart.
- Shader uniforms are written through refs or class instances (e.g. an own material class), because the React Compiler lint forbids mutating memoized values (verified patterns in §8.1).

### 9.5 GSAP

- lib/gsap.ts registers the plugins once and defines the motion language: named curves and durations, the same everywhere.
- The repeating parts of the motion language (e.g. text entrances) are made once, as shared components, and reused everywhere. Where they are is written in the project map in the summary.
- Smooth scroll (ScrollSmoother) is on, except in the reduced-motion variant. Fixed elements (the canvas, the cursor, the fixed header) stand outside its wrapper.
- ScrollTrigger writes the scroll progress into the store.
- SplitText splits text only after the fonts have loaded and the preloader has released.
- gsap.matchMedia() gives a separate variant for prefers-reduced-motion: no pins and no smooth scroll, while the content and the scene still make sense.
- A chapter is ordinary vertical flow in the HTML; the motion over it is added by a client component only when motion is allowed.
- After a reload in the middle of the page the site restores the scroll position itself, only once the pins are set.

### 9.6 Preloader and loading

- lib/loadClock.ts tracks the real loading phases (e.g. scene code, context, shaders, first frame, fonts) and writes the states as attributes on `<html>` (e.g. preloader released, scene ready), so the DOM, animations and Playwright can wait for a state.
- The preloader follows loadClock; the scene draws its first frame as part of the same progress. How the preloader looks and how it turns into the site: docs/ART_DIRECTION.md (Site-wide elements, Signature moments).
- Without JavaScript the preloader is not shown and the content is visible at once.

### 9.7 Sound and cursor

- Sound is off until the user clicks. The audio context is created only on the first click, and it is suspended when the sound is off or the tab is hidden. What is heard: docs/ART_DIRECTION.md (Site-wide elements).
- The custom cursor exists only on devices with a precise pointer. Its effect lives on a small fixed layer, so it does not cost the whole screen. Its look: docs/ART_DIRECTION.md (Site-wide elements).

### 9.8 Quality and resilience

- Adaptive quality: the tiers in lib/quality.ts (e.g. DPR, number of waves, refraction, shadow map, number of particles, post-processing) are chosen per device and lowered if the frame rate drops. This site has four tiers; what each lower tier loses visually is in docs/ART_DIRECTION.md (Variants).
- A fallback when there is no WebGL or JavaScript or the context is lost, drawn in code; its form is in docs/ART_DIRECTION.md (Variants).
- A timeout after which the preloader releases itself.

### 9.9 Interaction and content

- Every control is a real, accessible DOM element; the canvas is never the only way to do something.
- Content in one place: all text in lib/content.ts, colours in one palette file (lib/palette.ts) and in app/globals.css, the rules of the look in docs/ART_DIRECTION.md. In code every colour is written once: lib/palette.ts is the source and scripts/check-palette.mjs checks that app/globals.css matches it (§3.4). The palette table in docs/ART_DIRECTION.md is the spec: the code matches it, and when a colour changes, the table and the code change in the same commit.

### 9.10 Verification scripts

- scripts/shots.mjs takes screenshots of given chapters and widths; it may take several shots in one run.
- scripts/flow.mjs walks through the preloader, the keyboard, the controls, sound, the cursor, a reload in the middle of the page, the site without WebGL, a lost context, stuck loading, reduced motion and the site without JavaScript.
- Both scripts wait for a state (an attribute on `<html>`), not for a fixed time.

## 10 Quality (fixed rules)

- Priority goes to visual quality, originality, performance and fitness for phones, not to technology for its own sake.
- Text over the 3D scene must stay readable at every scroll position. Scene framing and text layout are aligned from the start, not afterwards. How readability is achieved is agreed in docs/ART_DIRECTION.md (Layout and framing).
- The phone gets the same site at a lower quality tier, with separate framing for portrait.
- Verification is part of the work: a headless browser, screenshots at 375, 768, 1024, 1440 and 1920, a keyboard test, reduced motion, a reload in the middle of the page, the site without WebGL, a lost WebGL context, the site without JavaScript.
- Screenshots during work: after a visual change, the changed part is shot at widths 1440 and 375, at 2 or 3 scroll positions (start, middle and end of the chapter or pin), all in one script run. A visual step is not done until Claude has looked at those shots. At the end of a phase, all five widths are shot for the parts the phase changed.
- Experience from the cloud: there the scene runs on the CPU, at about one frame per second, and one shot takes a minute or two. That is why Playwright scripts wait for a state (an attribute on `<html>`), not for a fixed time. Only what is needed is shot, and several shots may go into one run, so the wait for loading is paid once.
- What cannot be verified in the cloud (the real frame rate, real phones, sound, Safari) Claude must not claim to work; it lists it as not verified.
- At the end: a report in Serbian on what was done, what was verified, what was not, and what is weaker than intended.

## 11 Art direction: docs/ART_DIRECTION.md (fixed rules)

This section prescribes how the art direction is recorded, not what it is: which decisions the file must contain and how they are written. Nothing in it chooses a look, composition, effect or technique.

### 11.1 Purpose

- docs/ART_DIRECTION.md is the spec of the site's look, motion, voice and behavior: everything the visitor sees, hears and does. It is read by every session at the start, by any agent working on something visible, and by the fresh-eyes reviewer. Later sessions do not read all of PROMPT.md, so the look of the site depends on this file.
- It records the plan from the frontend-design skill, which is made only once (§8). So it contains at least everything that plan has: a palette of 4 to 6 named hex colours, the fonts and their roles, a layout concept with alignment, and principles.

### 11.2 Who writes it and when

- The split of work: the session that wrote PROMPT.md decided what is made, and the planning session decides how it is carried out. "What" is everything the visitor sees, hears and does, including the pace of the chapters described in words: flow or pin, short or long, where the text is and where the subject is. The exact numbers are in code.
- The file was written by the session that wrote PROMPT.md, after the owner confirmed the decision overview. The art direction lives only there; PROMPT.md does not repeat it.
- The planning session reads it in full and lists in the plan what in it is unclear or contradictory. After the owner confirms the plan, it writes in the choices the plan settled (only what depends on execution) and the changes the owner confirmed together with the plan. It changes or deletes agreed items only with the owner's confirmation.
- Other sessions change it following §11.5.

### 11.3 How it is written

- The file records what was decided, not a work plan: how the site is built and in what order is in the plan and in the summary.
- Every claim can be checked: on a screenshot, in code, or with a check script. An adjective stands only next to a consequence that can be seen.
- First what it is, then what it is not. A "Not:" line at the end of a section lists only what would break that section's decisions, and every item follows from one of them. A "Not:" line stands only if something really follows from the section's decisions; otherwise it is left out. A prohibition is never justified by past sites or by the need to be different. The frontend-design skill's list of templated AI looks is not copied; only an item from that list that really threatens this site goes into "Not:".
- A choice that matches a trait on that list but was chosen on purpose gets its reason in half a sentence, so the reviewer does not flag it as a template and a later session does not "fix" it.
- A reason stands only where it prevents a wrong "improvement". An option that was tried and rejected gets one clause, so it is not tried again.
- Every fact stands in one place:
  - copy is in lib/content.ts; the file holds only the rules of the voice and at most three sample lines;
  - tunable values (sizes, durations, curves, scene timing) are in code, and the file holds their names, roles and character;
  - the exception is the palette: the table with hex values is the spec, and the code follows it (§9.9);
  - the store's API, component props and code rules do not go into the file, because their place is in code and in CLAUDE.md.
- No gaps: every section of the structure exists. What is not decided is written as "Open: <what>; decided in <the planning session / phase N>". A section that has no content on this site says so in one line, with the reason.
- The file does not mention past sites, the conversation in which it was made, or files that are not in the repository. A decision taken from an example in the past-site experience is written as a decision of this site.
- The file is concise: one rule per line, tables for the palette and the chapters. About 150 lines is a guide, not a limit; the wording is shortened, never a decision.
- The file is in English, with the headings and the order from the structure below. A section that exists only for this site (e.g. the model the subject's shape is computed from) goes right after Scene and rendering; on this site that is "The lighthouse model".

### 11.4 Structure

This is the content of docs/ART_DIRECTION.md. The headings and the header are exact, and the parts in <> are filled in; the text under each heading says what the section must contain.

```markdown
# <Brand>: art direction

The spec of how <Brand> looks, moves, speaks and behaves. Every session reads it at the start, and every visible change follows it.
Copy lives in <copy file>; tunable values (sizes, durations, curves) live in <token and motion files>; scene timing lives in <direction file>. This file holds the decisions. The palette table is the exception: it is the spec, and the code matches it.
Agreed items change only with the owner's confirmation. Items marked (locked) are not reopened unless the owner asks. Open items name who decides them.
A decision about look, motion, voice or behavior is written here in the same commit as the change that settles it. Agents do not edit this file; they list such decisions in their report.

## Brand and story
The name and what it means; what the brand is (fictional or real, and if real, what is fact); the story in one or two sentences; how the name is written. References from the request, with what is taken from each.

## Page tone and palette
The page tone. A table: token | hex | role | in words (two or three words). The accent: an exhaustive list of the places where it appears. Text and background pairs, with the minimum contrast for each. How the scene uses the palette.
Not: …

## Typography
The families (through next/font) and the role of each. The axes of variable fonts that are used and, if an axis is live, what drives it. Typography classes: name and purpose. Upper and lower case, emphasis, figures, the heading hierarchy, line length.
Not: …

## Visual signature
The motif and how it appears in the scene, and how in the DOM. Where boldness is spent (one memorable thing) and what is quiet around it. The shapes of DOM elements: fills, lines, corners, ornament.
Not: …

## Layout and framing
The layout concept, the grid, alignment, the rhythm of empty space. How text and subject share the frame on wide and on portrait screens, and by which technique. Readability of text over the scene: the main way and the fallback.
Not: …

## Motion language
The character of motion in one sentence, with the reason. Curves and durations: names, roles and character. Entrances: which kinds exist and which element or chapter uses which. State changes, hover and press, scroll-linked sequences. Rhythm: how much moves at once.
Not: …

## Voice
The rule of the voice: person, sentence length, vocabulary and where it comes from, figures. At most three sample lines. How the chapters are named. How controls, states and errors speak. If the site touches the real world: the facts the copy may state, and that nothing invented is presented as real.
Not: …

## Chapters
The total scroll length. A table: # | Name | Scene | DOM | Scroll (flow or pin, short or long) | Framing wide / portrait, with one more column if something else changes per chapter. How one chapter passes into the next.

## Signature moments
Numbered. For each: what is seen and what the visitor does; in which layer; the real DOM element, if it is interactive; what happens on touch and with reduced motion; the sound, if there is one.

## Site-wide elements
The preloader (look, how it shows progress, the transition into the site). The cursor (look and states). Sound (character, what triggers it, how it is turned on). Smooth scroll (feel). Navigation and header. Links, buttons and form fields, with all states (hover, press, focus, error). Text selection. The OG image and the icon.

## Scene and rendering
What is in the scene and by which technique it is drawn, with the reason. Material, light and environment. Secondary elements. The camera: how the story moves it and how framing is solved. WebGL or WebGPU. Post-processing (which, or none) and the canvas's relation to the page.

## Variants
Phone: what changes besides the quality tier. Quality tiers: what each lower tier loses visually and what is never lost. Reduced motion: what each chapter shows. Fallback: without WebGL, without JavaScript and after a lost context.

## Quality bar
The site's goal in one line (§2.5). Then 3 to 6 checkable claims for this site only: what the first screen must achieve and how fast, how the subject answers the visitor, what every frame must withstand as a still image at 1440 and at 375. The fresh-eyes reviewer judges the screenshots against this section, the rest of the file and the "Restraint and self-critique" part of the frontend-design skill.
```

### 11.5 How it changes

- An agreed item changes only with the owner's confirmation (§6.2), and the confirmation goes into "Owner decisions" in the summary.
- An item the owner decided after trying options gets the mark "(locked)" and is not reopened until the owner asks for it. The record of the owner's decision stays in "Owner decisions".
- A decision about look, motion, voice or behavior that settles during the work (a choice that was open, the outcome of a trial, a rule that proved necessary) is written into the file in the same commit as the change that brought it, not at the end of the session; the end-of-session message only checks it. In the summary such a decision is only listed under "Decisions made without asking", with the name of the section where it stands.
- An "Open" item is replaced by the decision as soon as it is settled.
- An agent does not change this file: it lists the decisions about the look it made in its report. The main thread decides on them when it reviews the agent's work and writes them in the commit that takes that work over.
- The file's header carries a summary of these rules (§11.4), because it is read also by those who do not read this section.

## 12 Recommended order of work (process only; the basis for phases and sessions; prescribes neither look nor technique)

1. Lay the foundation: tokens, store, scroll, canvas, quality tiers, loadClock.
2. Make the scene and the direction with a temporary DOM; first one shot or state all the way, then the others. Framing for wide and portrait screens is done from the first shot.
3. Add the chapters as semantic HTML, then the motion over them.
4. Only then the preloader, cursor, sound and fallback.
5. At the end a last pass for phones and reduced motion, then a check of everything.

## 13 Past-site examples (examples only)

<past_site_examples>

These are solutions from three past sites, so Claude Code can see what worked and how far it was worked out. None is a default: none is a recommendation or a prohibition. This site's decisions are in §3 and in docs/ART_DIRECTION.md and come first; an example is used only where it fits them. It may be changed or combined with another, and something entirely different, which none of these sites had, is equally allowed. The blocks below are the ones that help carry out this site's decisions, plus the options for the open choices in §3.6.

### 13.1 The sites the examples refer to

- SKEIN: a dark page; a fictional fusion company (stellarator); the central object was a twisted ring of plasma with a pattern along the field lines, surrounded by thin cages of the machine.
- TARN: a light page; a fictional studio making a magnetic liquid (ferrofluid); the central object was a glossy black drop mirroring the studio and the brand lettering, surrounded by dark grains drawing the field lines.
- Mountain & Valley (M&V): a coloured page, in a different colour for each chapter; a fictional studio ("a folding office") designing fold patterns for structures that are shipped flat and open into shape; the central object was one sheet of paper folding and unfolding through the chapters.

### 13.2 Geometry from closed formulas

- On M&V the fold models were closed formulas with no three import: a Miura-ori and a Yoshimura vault, each with one driver, and a series of simple folds (in half, a paper plane).
- The vertices were computed on the CPU and sent every frame, and the DOM read the same vertices. No GPGPU, raymarching or particles.
- There was no general solver and no collision check; folds stopped a few degrees short of closing, and layers were slightly spaced apart so they would not flicker.

### 13.3 States and transitions

- The states (poses) of the central object were flat arrays of numbers; a transition between states was the interpolation of two arrays, so the shape blended without a cut.
- Blending was not the only choice: a cut, a jump or something else were equally allowed when the art direction asked for them.
- On M&V the poses were arrays of fold drivers, never vertex positions; the crease pattern changed only while the sheet was flat or edge-on, so the swap could not be seen.

### 13.4 Direction through keyframe tracks

- The direction computed the camera and all scene parameters from the scroll position through keyframe tracks, like a list of shots in a film (scene/direction.ts).
- Camera moves for the story (turning and moving, to show the object from another angle) were the direction's job, independent of the layout per screen shape (see §13.5).
- On M&V the scroll-bound folds were pure functions of the position in the story, on stepped tracks (a steep part, then a plateau), with no tweens that depend on history. Even the trace a fold left after unfolding was computed from the direction file, not from history.

### 13.5 Subject and text layout

- Composition: on a wide screen the subject on one side and the text in a side column; on a portrait screen the subject above or below the text. That is one of the possible compositions.
- The layout per screen shape, so that the text had its space, was solved by shifting the lens (lens shift / view offset, e.g. camera.setViewOffset): the camera looks at the same thing and the image moves, so the object looks the same on every screen and only stands in another place.
- On a wide screen the subject was shifted to the side, on a portrait screen up or down, and every shot had its own values for both screen shapes.
- This was kept separate from the camera moves for the story (see §13.4). When the layout is solved by turning the camera, the object is seen from a different angle on different screens.
- M&V, with the same lens shift: on a wide screen the text was on the left and the sheet on the right in chapters 1, 3 and 5, and the other way round in 2 and 4; the sheet changed sides while the chapter was leaving.

### 13.6 Text readability over the scene

- A contrast halo or a soft shadow behind the text: on a dark page a dark shadow, on a light page a light halo.
- M&V: a halo in the page colour only behind body text, as insurance; headings had no halo (on the white sheet it smeared), so they could cross over the sheet.

### 13.7 Pinned chapters

- A chapter was ordinary vertical flow; a client component set data-pinned when motion was allowed, and the in-data-pinned: variant then turned the flow into a stage that ScrollTrigger pinned.

### 13.8 Text reveals

- SplitText revealed text line by line.
- TARN: text rose out of a mask like a liquid level.
- M&V: each line unfolded from its top edge, as on a hinge, when the story passed its threshold, and folded back when the chapter began to leave.

### 13.9 Reduced motion

- In the reduced-motion variant every chapter showed its scene state as a still frame.
- M&V: the same still variant was also given to screens lower than 600 px (small phones and phones on their side), because a chapter's text did not fit on one screen; the header then stood on a band in the page colour.

### 13.10 Preloader that becomes the first frame

- The preloader turned into the subject of the first chapter without a cut (TARN: a drop that grows).
- M&V: the preloader was a sheet filling the screen, with the real loading phases as steps; on the first frame it was replaced by a 3D sheet of the same colour, which withdrew into the first chapter without a cut.
- Other options, e.g. a preloader that clearly steps aside before the story starts, were equally allowed.

### 13.11 A real DOM element drives the scene

- An accessible `<input type="range">` whose value at the same time changed the scene, a variable-font axis in the heading and the sound (TARN: a field slider that raised spikes and thickened the letters).
- M&V: the packing slider at the same time drove the Miura fold, the width axis in the heading, the fold sound and a readout of the dimensions computed from the model.

### 13.12 Variable-font axes tied to the scene

- Variable-font axes were tied to the state of the scene (TARN: the letters thickened with the field slider, see §13.11).
- M&V: the chapter headings narrowed along the width axis while the sheet folded, from the same fold value the scene showed.

### 13.13 DOM follows 3D

- Labels, list rows or markers stood next to points of the scene, through the anchors in the store (TARN: a list whose rows stood next to droplets).
- The same model on the CPU and the GPU: one file without three imports that JavaScript uses and that generates GLSL constants from the same numbers, so DOM labels could follow 3D points.
- M&V: three paper tags stood next to the crown, the foot and the opening of the vault and read the same vertices the CPU computed (see §13.2).

### 13.14 Ambient sound

- An ambient layer that followed the chapter, the scroll speed and the state of the scene, plus short UI sounds.
- M&V: paper as filtered noise: a short band-pass burst for a fold, a quiet rustle following the scroll speed, and a quiet room tone for each chapter.

### 13.15 Quality tiers

- Four quality tiers; drops in frame rate were watched by Drei's PerformanceMonitor. The phone got fewer particles and no expensive effect.
- From Drei, all three sites used only PerformanceMonitor; the rest was written by hand, because the look of those sites needed their own shaders. That was a consequence of those sites, not a rule.
- M&V: also four tiers; one shadow map only on the two highest, and on the lower ones shading by fold angle and an alpha contact shadow. The phone got the tier without a shadow map.

### 13.16 Fallback

- The fallback was an SVG drawing of the subject.
- M&V: every chapter showed its still pose as flat SVG facets, projected from the same fold models and lit by the same key light, with a full shadow in the ink colour. The OG image and the icon were drawn the same way.

### 13.17 GPGPU particles (one option for the open particle choice, §3.6)

- The particles' positions lived in a texture that a shader updated every frame; each particle followed a target shape computed by a formula, with curl-noise turbulence.
- They were used for backgrounds, interactive effects and changes of shape (morphing).

</past_site_examples>
