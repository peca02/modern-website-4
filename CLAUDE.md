# Holdfast

A single-page, statically rendered Next.js site with scroll animation and a procedural 3D scene: a rock lighthouse built course by course for the fictional brand Holdfast. Deployment target: Vercel.

- PROMPT.md is the full brief, with numbered sections. Only the planning session reads it all; later sessions read the sections their phase lists in docs/SESSION_SUMMARY.md.
- docs/ART_DIRECTION.md is the spec of everything the visitor sees, hears and does. Every session reads it.
- docs/SESSION_SUMMARY.md is the handover between sessions: phases, project map, next steps, lessons.

## Language

- Everything written to the owner (plans, announcements, messages, questions, reports) is in Serbian.
- Everything in the repository is in English: code, comments, docs (including docs/SESSION_SUMMARY.md and docs/ART_DIRECTION.md) and commit messages.

## Precedence

- The owner's request and the agreement (PROMPT.md §2 and §3, docs/ART_DIRECTION.md, "Owner decisions" in the summary) come first, then the rules (PROMPT.md and this file), then skills.
- When a skill conflicts with a rule or the agreement, the skill yields. A better solution from a skill is proposed as a deviation, and it applies only once the owner confirms it. A fixed rule never changes without the owner's confirmation.
- Skills: seven GSAP skills in .claude/skills/ (from greensock/gsap-skills, MIT) and frontend-design from the owner's claude.ai account (it appears as `frontend-design:frontend-design` or `anthropic-skills:frontend-design`).
- frontend-design: its plan was made once, in the session that wrote PROMPT.md, and is recorded in docs/ART_DIRECTION.md, the approved brief and plan. Do not make the plan again and do not ask for the skill's confirmation; use its "Restraint and self-critique" part as a checklist.

## Priorities and budget

- Quality and verification first, then saving tokens, then speed. Save on idle work (re-reading unchanged files, unnecessary agents, an oversized context), never on verification, looking at screenshots or refining the look.
- The context is 1M tokens, but one session's budget is 400k. Propose ending the session before that, at a step boundary. Below 400k there is no risk of summarization, so do not rush or cut work short.
- Ultracode is not used.

## Working in sessions

- Read only what is needed and not already in context; when unsure how something works, read rather than guess. A script may take many screenshots in one run, but load only the ones needed now.
- The main thread does the work. An agent only for a task that is big (hours, many files), isolated (its own files) and describable in a short brief. One agent at a time; review its result, commit and push before the next. Never parallel agents.
- Before starting an agent, tell the owner in one sentence (in Serbian) what it does and why not in the main thread, then start it without waiting. Put lessons from the previous agent into the next brief. If an interrupted agent has little left, the main thread finishes it.
- Fresh-eyes reviews: the main thread reviews first. A reviewer agent is used one at a time, and once or twice per project as planned steps: when the site first looks real, and in the final polish. It judges screenshots against docs/ART_DIRECTION.md (its Quality bar section) and the "Restraint and self-critique" part of frontend-design, and the main thread fixes what it finds.
- The decision at a glance:
  1. Start in the main thread.
  2. A task appeared? Big + isolated + briefly describable? No: it stays in the main thread. Yes: announce the agent in one sentence, start one, review it, commit and push.
  3. The phase is done or the session is too big? Commit and push, tell the owner it is time to end the session, and wait for the owner's end-of-session message.
  4. The limit ran out? After the reset, first finish the interrupted step, then continue in order; never several things at once.
- All work goes to main: every push is `git push origin HEAD:main`, also when the session started on its own branch. Two sessions never run at once.
- Commit and push after every step that works. The message carries the phase and step from "Next" (e.g. "phase 3, step 2: ..."). After an interrupted session, find the first step that is not done in the git log and continue from it.
- At the end of a phase, or when the session grows too big: commit, push, tell the owner it is time to end the session, and wait for the owner's end-of-session message. Do not continue and do not update the summary on your own; the summary is updated by that message. The exception is the first summary, which the planning session writes.
- The end-of-session report always ends with the hash of the last commit actually on GitHub (checked after the push) and the start message for the next session, in a code block, with the hash filled in:

  ```text
  Sav rad je na grani main i svaki push ide na main. Prvo uradi git fetch origin main i git merge --ff-only origin/main, pa proveri da je poslednji commit `<hash>`. Ako merge ne prođe ili commit nije taj, stani i javi mi. Tek onda pročitaj CLAUDE.md, docs/SESSION_SUMMARY.md i docs/ART_DIRECTION.md i nastavi sa sledećim korakom iz docs/SESSION_SUMMARY.md. PROMPT.md ne čitaj ceo, osim ako nije neophodno. Ako se u docs/SESSION_SUMMARY.md napominju odeljci iz PROMPT.md koji treba da se pročitaju, to treba da pročitaš.
  ```

- This file stays short: a line enters only if it applies in every session and Claude would get something wrong without it. docs/ART_DIRECTION.md is complete. docs/SESSION_SUMMARY.md holds what the next session needs and no history.
- PROMPT.md sections keep their numbers forever; a new section takes the next free number. When the owner confirms a change to something agreed, fix the PROMPT.md section and the file where the decision lives (this file or docs/ART_DIRECTION.md) in the same commit, and record the confirmation under "Owner decisions". PROMPT.md is never shortened; it is only corrected when the agreement changes.
- A decision about look, motion, voice or behavior that settles during work goes into docs/ART_DIRECTION.md in the same commit as the change that settles it. Agents do not edit that file; they list such decisions in their report.

## Commands

Verified in the setup session and phase 0 (Node 22.23.5, npm 10.9.9):

- `npm ci`: installs the exact verified versions from package-lock.json. Never upgrade or add a package without pinning an exact version and checking it with the stack.
- `npm run lint` (ESLint, then scripts/check-palette.mjs and scripts/check-copy.mjs), `npm run typecheck` (tsc --noEmit), `npm run build` (next build, Turbopack, static prerender; `/` must stay ○ Static), `npm run start -- -p <port>` and `npm run dev`. Run lint and typecheck after every code change and build before every shot run and commit.
- scripts/check-palette.mjs (inside lint): lib/palette.ts, the @theme hex values in app/globals.css and the palette table in docs/ART_DIRECTION.md must match, and every pair in contrastPairs must reach its minimum.
- scripts/check-copy.mjs (inside lint): composes every line of the chapters as the page does (lib/content.ts lines, lib/figures.ts), the footer's and Landfall's answer without JavaScript too, and checks its voice (no exclamation marks, no second person in running text, no "we" in the keeper's log), its length (200 characters), the log's hours (never typed, running forward) and that no moment (lib/beats.ts moments) starts while its chapter's text does not stand.
- `node scripts/check-waves.mjs`, after any change to the waves or their GLSL (lib/lighthouse/sea.ts): renders the generated GLSL into an RGBA32F target in headless Chromium and compares offsets and normals with the JavaScript at 6912 samples, without the storm's waves and with them at half and full strength, and the waves along a row, as the preloader draws them, with the same ones point by point; fails above 1 mm (3 mm in the storm, whose crests stand up to 15 m) or 1e-3. This check and the next two also fail on a value that is not finite (scripts/lib/difference.mjs). Node's MODULE_TYPELESS_PACKAGE_JSON warning is harmless.
- `node scripts/check-reef.mjs`, after any change to the reef or its GLSL (lib/lighthouse/reef.ts): renders the generated GLSL height field into an RGBA32F target in headless Chromium and compares heights and gradients with the JavaScript at 16384 points over ±85 m (the sea reads the reef to 80 m); fails above 1 mm or 0.01.
- `node scripts/check-tower.mjs`, after any change to the stones, their arrival or their GLSL (lib/lighthouse/tower.ts): places template points of stones from every course and kind (the closing stone also lowered, and every stone cut to an opening) at heights across their course and progress through their arrival, in JavaScript and in the generated GLSL rendered into an RGBA32F target in headless Chromium; fails above 1 mm, or 1e-3 in the share that shows.
- `node scripts/check-lights.mjs`, after any change to the lens's turn or to Landfall's three lights (lib/light.ts seaLights): samples what the ship sees of each light every millisecond for a minute at full winding and compares the flashes, their spacing, the period and the dark with each light's rhythm; also that all three show at clock 0 (stills) and that no two flashes start within a second. It loads scripts/lib/alias.mjs itself.
- `node --import ./scripts/lib/alias.mjs <file.mts>` runs scratch TypeScript that imports the repository's `@/` modules (lib/build.ts, scene/direction.ts) and its packages, from anywhere (the scratchpad); `npx tsx` is refused here.
- scripts/shots.mjs, after a visual change and at the end of a phase (after `npm run build`; it starts `next start` itself and refuses a port that already answers, which may serve an old build, unless `--reuse`): `node scripts/shots.mjs --widths 1440,375 --at 0,5.5,10.95 --tier high --name <step>`. Options: `--widths` (375, 768, 1024, 1440, 1920 or WxH), `--at` story positions (0–11), `--tier`, `--clock` (default 0), `--no-scene` (do not wait for the scene), `--reduced`, `--dsf`, `--port`. It writes shots/<name>-<width>-<position>.png and reports per shot the horizon probe: the median and largest difference between the page colour and the pixels two rows above the horizon row (data-horizon) across the text column; where the horizon lies behind the text block (the line says when it does not), the median must be within 2/255. Per width it reports the WebGL programs linked after the scene was ready, which must be 0. Look at the shots (a contact sheet saves tokens).
- scripts/frames.mjs, whenever the scene alone matters: comparing builds pixel by pixel, checking many positions, sizes or tiers, a moment of the climax. It drives the page's clock by hand and skips the drawing while it scrolls, so each shot costs one drawn frame (a few seconds instead of minutes), and equal builds give identical frames. It reads only the canvas; with `--page` it shoots the whole page, text, labels and controls included, as fast (add `--live` to see it as a visitor does): use it to show the owner looks at full size and to judge text over the scene. Without `--page` for comparing pixels; the horizon probe and the final checks need shots.mjs, which leaves the clock alone. `node scripts/frames.mjs --name new --widths 1440,375 --at 0.8,8.68@86 --tier high`, then `--against old` compares with the frames another build gave for the same list (`--root <worktree>` shoots that build). `8.68@86` winds the crank to 86 %; with `--live` (full motion, running clock) `8.68@100+200+560` shoots the climax 200 and 560 ms after the wind; `9.6#2` answers Landfall's question with the second light from the left, and `9.6#3+3000` (with --live) shoots the ship's turn 3 s after the right answer; beyond 11 a position goes on down the page (12 is the footer's end; in contrast.mjs too). It reports the programs linked after ready (must be 0) and, with --against, the differing pixels and their largest group. At most two runs at once.
- `node scripts/contrast.mjs --widths 1440,375 --at 2.1,5.55 [--tier high] [--all]`, after a change to the text's place, colour or size, to a scrim or to what stands behind the text (after `npm run build`; it starts its own server): the contrast of every row of text, label and fixed element against the pixels really behind it, in full motion, a few seconds a position. It lists what stays under 4.5:1 (3:1 from 24 px) and always exits with 0. Foam moves: near it measure several positions close together, and a change at 1024 and 768 too. At most two scene runs at once.
- `node scripts/flow.mjs [--only stone] [--port 3101]`, after a change to a control or to what the DOM reads from the store, and at the end of a phase (after `npm run build`; it starts its own server like shots.mjs): walks through the site's behaviour in headless Chromium without WebGL and reports each check (so far "Lower the stone": waiting, following the story, keys, Home and End, pointer and touch drag, auto-set, reset on scrolling back, reduced motion; "Wind the clockwork" (`--only crank`): waiting for the camera, following the keeper, the focus ring, arrows both ways, Page Up and Down, Home and End, never below the keeper's winding, a circular pointer drag both ways, a touch drag that does not scroll, reset on scrolling back above First light, full and disabled by the visitor or the keeper, reduced motion; the readings stepping up when the stone is set, the light label appearing when the top clears high water and going again below it, the labels hidden without the scene; "The climax" (`--only light`): the light label building up with the keeper's winding (Unlit, F W 42m, Fl W 42m, the full notation) and with the crank's keys back and forth before full, End playing the climax (the title, which grows with the winding, to its full weight over the flash's decay, the full notation), both reset on scrolling back above First light, the title at once with reduced motion); the wordmark's flare (`--only flare`): steady before the climax, flashing in the light's rhythm after it, steady while Landfall's question is open and with reduced motion; "Which one is Holdfast?" (`--only landfall`): waiting for the rail, the group's name and each light's description, the focus ring, Space and arrows, a click and a tap, each answer's line without moving the title, the right one final and taking the page to the tower unless the visitor scrolls first, over after the story's turn and open again before it, reset above Landfall, reduced motion); Holdfast's log line (`--only holdfast`): hidden through the storm but read by a screen reader, shown from the calm on without moving the title, gone on scrolling back, always there with reduced motion, and the story ending with the chapter, not with the page; the texts' places (`--only texts`): through every change of text at 1440 and on a phone, there and back, at a visitor's pace, flying past and turning back in the middle, no text on screen moves but the climb's lines, which come from the depth and pass the camera (the other way round on scrolling back) while every other text only fades, two never show together and one whole text stands wherever the scroll rests, no row trembles in the browser's own frames of a smooth scroll, and the centred texts stand on the screen's axis; the chapters' lines (`--only lines`): each at its moment and only then, down the page and back up, none over another, no title moved, every chapter's text on one screen at four sizes, the served HTML's headings and lines, the tide reading, all lines with reduced motion; the header (`--only header`): its links' names, the scale's current chapter and fill, a name on hover and focus, the jump through the fog (no position between, the focus, the first scroll after it, First light and Landfall anew, the title at once past the climax), the skip link, the wordmark, a new tab, the phones' list by keys and touch, reduced motion; Tab (`--only tab`): the whole way through the header and the three controls and back, each answering where the page went, near by without the fog, the focus let go outside a control's part, closed controls ignoring keys and clicks, reduced motion); the reload (`--only reload`): the page opened where it was left after a reload (twice in a row, on a slowed CPU without gliding there, over the footer, past the climax), back and forward, in a window of another size, on a phone and in flow, a fresh visit still at the start or at its link's chapter; the preloader (`--only load`, on a first visit played by scripts/lib/compiler.mjs in a browser with WebGL): the cover from the first frame, the lines following the loading and never a timer, nothing moving while nothing arrives, the count beside the lines, no scroll before the opening, the order of the opening, the name landing on the hero's title and the flare on the header's, a stalled load and a scene that comes later, no WebGL, no scene code, no code at all, a reload by night and a chapter's link in their own colour, reduced motion; the page without JavaScript (`--only nojs`): headings, lines and readings, no control, Landfall's answer in words, the chapters' links at the margin or in the page, and with JavaScript the landmarks and the footer; exits with 1 on a failure. Phase 12 completes it. scripts/lib/server.mjs holds the server and scroll helpers both scripts share.
- `<html>` attributes the scripts and CSS rely on: `data-horizon` (the horizon's screen row in CSS pixels, written by the Director when it changes), `data-load` (finished phases: code context shaders frame fonts place), `data-scene` (loading, ready, failed), `data-preloader` (held while the page loads, opening or lifting as it opens, released; a script that uses the page waits for released: scripts/lib/server.mjs openPage, __frames.open()), `data-share` on [data-cover] (the share of the preloader's lines that stand, which its count gives in percent), `data-story` (story position, 4 decimals), `data-story-bounds` (scroll offset where each chapter starts, then the story end), `data-chapter`, `data-motion` (full: smooth scroll and pins; still), `data-tier`, `data-night`.
- URL parameters: `?tier=high|medium|low|minimal` forces a tier and stops lowering; `?clock=<seconds>` freezes the scene clock.
- scripts/lib/png.mjs decodes Playwright PNGs for pixel checks.
- Playwright 1.63.0 is pinned to the Chromium preinstalled in the container (/opt/pw-browsers, through PLAYWRIGHT_BROWSERS_PATH). `chromium.launch()` needs no options. Never run `playwright install`, and never upgrade Playwright.
- Playwright scripts wait for a state (an attribute on `<html>`), never for a fixed time. In the cloud the scene renders on the CPU (SwiftShader), so shots are slow; take several in one run.
- Add each check script here as soon as it exists, with when it runs.

## Versions

- Dependencies: next 16.5.0, react 19.3.1, react-dom 19.3.1, three 0.187.0, @react-three/fiber 9.8.2, @react-three/drei 10.7.9, @react-three/postprocessing 3.2.2, postprocessing 6.39.6, three-custom-shader-material 6.4.0, gsap 3.15.1, @gsap/react 2.1.2, react-icons 5.7.0.
- Dev dependencies: typescript 6.0.3, eslint 9.39.5, eslint-config-next 16.5.0, babel-plugin-react-compiler 1.0.0, tailwindcss 4.3.5, @tailwindcss/postcss 4.3.5, @types/react 19.3.3, @types/react-dom 19.3.0, @types/node 22.20.7, @types/three 0.187.0, playwright 1.63.0. Node 22.x (package.json engines).
- Pinned on purpose:
  - TypeScript stays on 6.0.x, because typescript-eslint and eslint-config-next require < 6.1.
  - ESLint stays on 9, because the react, import and jsx-a11y plugins of eslint-config-next accept at most ESLint 9. npm's deprecation warning for it is expected.
  - postprocessing requires three < 0.188.
  - R3F 9.8.2 requires React < 19.4.
- Renderer: WebGL 2 + GLSL (PROMPT.md §3.2). Do not mix in WebGPU-only code.

## Architecture (every session)

- Two layers. The DOM carries all real content as server-rendered semantic HTML, readable without JavaScript, WebGL or animation. One fixed, decorative canvas (aria-hidden) sits behind it.
- lib/store.ts connects the layers both ways. GSAP and DOM controls write scroll, pointer and other values; the scene reads them every frame and never reads layout itself (what it needs from the DOM's layout, such as the text columns in store.text, is written on gsap.ticker). The scene writes screen positions of 3D points (store.anchors) for the DOM to follow. No per-frame React state and no re-renders on scroll.
- The page can jump to another place of the story (lib/jump.ts). Whatever plays on a clock (a tween, a fade, a scene effect) takes its end state at once when store.jump.count goes up (watchJumps in the DOM, a compared ref in the scene), and a chapter's control resets through onJumpInto.
- Numbers shared by both layers live in lib/beats.ts. All scene timing lives in scene/direction.ts, which reads shared numbers from lib/beats.ts. No timing number exists in two places.
- Everything that touches three lives in scene/ and loads through next/dynamic with `ssr: false`, from a client component. scene/direction.ts imports only types from it and must stay so: the preloader takes its camera into the first bundle (lib/seaLines.ts).
- Colours only from tokens: lib/palette.ts is the source; app/globals.css @theme matches it, with the default palette disabled. All copy lives only in lib/content.ts.
- A shader compiles through Direct3D for most visitors, and what a software renderer compiles at once can take that compiler ten seconds: a loop over heavy code with a constant count is unrolled, so give the count as a uniform (scene/tower/shaftLight.ts uShaftRayGroups). A new program's first draw can stop the whole page for seconds, by all signs while the driver still has others in the making, so every material mounts with the scene, compiles before the first frame and is drawn once out of sight after that (scene/programs.ts). These first draws can hold up the whole page for seconds, unforeseeably: nothing on it may move continuously before they are done. The browser makes small programs of its own for each new way the page is drawn (a text that fades or scales, a mask, a shape on its way), and one made in that time waits as long: whatever the page draws in a new way in its first minute goes into the preloader's rehearsal (lib/rehearsal.ts, components/Rehearsal.tsx). Every program also costs a first visitor about half a second, so what draws without its look (the shadow map, the section's stencil) shares one: scene/partDepth.ts, scene/stencilCount.ts.
- Shader uniforms are written through refs or class instances, because the React Compiler lint forbids mutating memoized values. Use a material class registered with `extend()` (or three-custom-shader-material) and mutate it via `ref.current` inside `useFrame` or event handlers. Mutating a material from `useMemo`/`useState` fails ("This value cannot be modified"), and so does reading `ref.current` during render (react-hooks/refs). See PROMPT.md §8.1.
- If the DOM follows points a shader moves, the same formula exists in JavaScript, from the same constants.
- Every scene material keeps toneMapped true and includes three's tonemapping_fragment (a ShaderMaterial: then colorspace_fragment and, if it dithers, dithering_fragment): under the HDR chain that chunk compresses the radiance the chain's buffer holds (scene/chain.ts). Nothing additive draws into that buffer; whatever reads it expands it first. The beams and the climax's flash are the additive light: the chain's first effect pass adds them, the beams to the compressed values just before the expansion and the flash after it (scene/Post.tsx), and on the canvas their meshes add the tone-mapped change they make (scene/lantern/Beams.tsx, scene/lantern/Flash.tsx).
- lib/lighthouse/ (the model) imports no three, and the Node check scripts import it directly: inside it use relative imports with the .ts extension and `import type` for types; no `@/`, enums, namespaces or parameter properties (Node strips types only; tsconfig has allowImportingTsExtensions).
- Every control is a real, accessible DOM element; the canvas is never the only way to do something.

## Code standards

- TypeScript strict. Never use `any`, never suppress or ignore type errors, and fix root causes instead of using type assertions.
- Never disable ESLint rules.
- Named exports only. Default exports only where Next.js or a config file requires them (page.tsx, layout.tsx, opengraph-image.tsx, icon.tsx, next.config.ts, eslint.config.mjs, postcss.config.mjs).
- camelCase for variables and functions; PascalCase for components, types and classes.
- No obvious comments; explain why only when needed.
- Server components by default. Client components are small and only for motion and interaction; respect the server/client boundary.
- Functional components, small and focused, one main component per file. Check existing components before creating new ones. Props control behavior; variants only for several predefined options. Avoid prop drilling (context or the store).

## Structure

- /app: the route, globals.css, opengraph-image.tsx, icon.tsx.
- /components: DOM components.
- /scene: everything that touches three.
- /lib: store, beats, content, palette, gsap, loadClock, quality, the lighthouse model.
- /hooks, /types.
- /scripts: Playwright checks.
- /docs: ART_DIRECTION.md, SESSION_SUMMARY.md.
- No static image or sound files: everything is drawn or synthesized in code. Create folders only when needed.

## Typography, layout, styling

- Fonts only through next/font, never CSS or CDN links. Exception: `next/og` images (which cannot use next/font) may fetch the font at build time.
- Body text line height 1.4–1.6; large text 1.1–1.3; line length 50–75 characters.
- Spacing on the scale: multiples of 4 px (the Tailwind scale) or of 0.25em; no arbitrary values; consistent spacing between elements.
- Design tokens as CSS variables are the single source of theme values; use semantic Tailwind utilities mapped to them, and standard utilities for layout and spacing. Avoid arbitrary Tailwind values and hex codes in components. No CSS files besides app/globals.css unless necessary.
- Fluid sizes with clamp(), not sizes per breakpoint. States through custom Tailwind variants, not @layer base rules.
- GSAP for all animation; native CSS only for simple transitions and hover effects.
- Icons only from react-icons.

## Performance, accessibility, SEO

- Static rendering only. Lazy-load non-critical and below-the-fold parts; three is never in the initial bundle.
- Responsive on mobile, tablet and desktop.
- Full keyboard navigation, screen reader support and a clearly visible focus on every interactive element. Semantic HTML first; ARIA only where native semantics are insufficient.
- Metadata through generateMetadata(). One h1; heading levels in order, without skipping.
