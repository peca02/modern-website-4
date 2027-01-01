# Phase 11, step 1: the trial drawings

Scratch code behind the pictures the plan of phase 11 was chosen from. Never merged into main; the files end in .txt so nothing builds them.

- geometry: the section from lib/lighthouse in a straight-on orthographic view (sectionAlong, sectionNormal), paths in short relative commands, a course from above, the way up.
- looks: the section and the top in three looks (line, solid, shade), colours from --p (page), --i (ink), --g (granite), --lamp.
- chapters: sea, stars, beams, the horizon from the ship, the tower from outside. build: each chapter's layers and frames, written to sheets.json.
- mock: the built page without WebGL with a drawing in a chapter's stage. og: the shared-link image. weigh: the page's weight.

To run: copy them to a scratch folder without .txt, serve the build on port 3211, then
`node --import ./scripts/lib/alias.mjs <folder>/build.mts` and `node <folder>/mock.mjs 1440x900 1 line:rooms:4.06`.
