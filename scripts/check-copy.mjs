// The site's copy keeps its voice (docs/ART_DIRECTION.md, Voice) and shows where it can be read; runs inside npm run
// lint. It composes every line as the page does (lib/content.ts lines with lib/figures.ts) and checks: no exclamation
// mark anywhere in lib/content.ts; no second person outside the controls and Landfall's question; no line over 200
// characters; "we" is the engineer's word and never the keeper's; no typed hour in a log line, and the hours the story
// gives them run forward down the page; no moment (lib/beats.ts moments) that starts while its chapter's text does not stand.
//
//   node scripts/check-copy.mjs
import { readFileSync } from "node:fs";
import "./lib/alias.mjs";

const { chapterIds, isMomentId, moments, textSpan, timeOfDay } = await import("../lib/beats.ts");
const { chapterTitles, hero, landfallControl, lightLabel, lineIds, lines, linkPicture, roomTitles, site } = await import("../lib/content.ts");
const { figures } = await import("../lib/figures.ts");
const { notation } = await import("../lib/light.ts");
const { clockTime } = await import("../lib/hours.ts");

const longest = 200;
const failures = [];

const source = readFileSync(new URL("../lib/content.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
for (const [text] of source.matchAll(/"[^"\n]*"|`[^`]*`/g)) {
  // Code inside a template's ${} is not copy.
  if (text.replace(/\$\{[^}]*\}/g, "").includes("!")) failures.push(`an exclamation mark in ${text}`);
}

const running = [
  ...Object.values(site).map((text) => ["site", text]),
  ["the link's picture", linkPicture.alt(lightLabel.full(notation))],
  ["hero", hero.tide(1, false)],
  ["hero", hero.tide(1, true)],
  ...Object.values(chapterTitles).map((text) => ["title", text]),
  ...Object.values(roomTitles).map((text) => ["room", text]),
  ["landfall without JavaScript", landfallControl.answer(landfallControl.options.at(-1), notation)],
  ...lineIds.map((id) => [id, lines[id].text(figures)]),
];
for (const [id, text] of running) {
  if (/\b(you|your|yours|yourself)\b/i.test(text)) failures.push(`${id}: second person in "${text}"`);
  if (text.length > longest) failures.push(`${id}: ${text.length} characters, over ${longest}`);
  if (/NaN|undefined|Infinity/.test(text)) failures.push(`${id}: a missing figure in "${text}"`);
}

let last = Number.NEGATIVE_INFINITY;
for (const id of lineIds) {
  const { kind, text } = lines[id];
  if (kind !== "log") continue;
  const words = text(figures);
  if (/\b(we|our|us)\b/i.test(words)) failures.push(`${id}: the keeper speaks as the engineer in "${words}"`);
  if (/\d\d:\d\d/.test(words)) failures.push(`${id}: a typed hour in "${words}"`);
  const start = isMomentId(id) ? moments[id][0] : Number.NaN;
  if (!Number.isFinite(start)) {
    failures.push(`${id}: a log line needs a moment with a start, which gives its hour`);
    continue;
  }
  const hour = timeOfDay(start);
  if (hour <= last) failures.push(`${id}: its hour, ${clockTime(hour)}, does not follow ${clockTime(last)}`);
  last = hour;
}

for (const [id, [from, to]] of Object.entries(moments)) {
  if (!(from < to)) failures.push(`${id}: its moment ends before it starts`);
  if (!Number.isFinite(from)) continue;
  const [comes, leaves] = textSpan(chapterIds[Math.floor(from)]);
  if (from < comes || from >= leaves) failures.push(`${id}: starts at ${from.toFixed(3)}, while its chapter's text does not stand (${comes.toFixed(3)} to ${leaves.toFixed(3)})`);
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`copy: ${failure}`);
  process.exit(1);
}
console.log(`copy: ${lineIds.length} lines keep their voice, their length and their moments`);
