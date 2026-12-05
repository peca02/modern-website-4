// Checks that lib/palette.ts (the source), app/globals.css (@theme) and the palette table in
// docs/ART_DIRECTION.md (the spec) hold the same hex values, and that every pair in
// contrastPairs reaches its minimum contrast. Reads the files as text; runs inside npm run lint.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(root + path, "utf8");
const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const paletteSource = read("lib/palette.ts");
const paletteBlock = paletteSource.match(/export const palette = \{([\s\S]*?)\} as const;/);
if (!paletteBlock) throw new Error("lib/palette.ts: the palette object was not found");
const source = new Map(
  [...paletteBlock[1].matchAll(/(\w+):\s*"(#[0-9A-Fa-f]{6})"/g)].map(([, name, hex]) => [kebab(name), hex.toUpperCase()]),
);

const css = new Map(
  [...read("app/globals.css").matchAll(/--color-([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)].map(([, name, hex]) => [
    name,
    hex.toUpperCase(),
  ]),
);

const spec = new Map(
  [...read("docs/ART_DIRECTION.md").matchAll(/^\|\s*([a-z-]+)\s*\|\s*(#[0-9A-Fa-f]{6})\s*\|/gm)].map(([, name, hex]) => [
    name,
    hex.toUpperCase(),
  ]),
);

const failures = [];
const names = new Set([...source.keys(), ...css.keys(), ...spec.keys()]);
for (const name of names) {
  const values = { "lib/palette.ts": source.get(name), "app/globals.css": css.get(name), "docs/ART_DIRECTION.md": spec.get(name) };
  if (new Set(Object.values(values)).size !== 1) {
    failures.push(`${name}: ${Object.entries(values).map(([file, hex]) => `${file} ${hex ?? "missing"}`).join(", ")}`);
  }
}

const channel = (hex, i) => {
  const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const pairsBlock = paletteSource.match(/export const contrastPairs[^=]*=\s*\[([\s\S]*?)\];/);
if (!pairsBlock) throw new Error("lib/palette.ts: contrastPairs was not found");
const pairs = [...pairsBlock[1].matchAll(/\["(\w+)",\s*"(\w+)",\s*([\d.]+)\]/g)];
if (pairs.length === 0) failures.push("contrastPairs holds no pairs");
for (const [, fg, bg, min] of pairs) {
  const a = source.get(kebab(fg));
  const b = source.get(kebab(bg));
  if (!a || !b) {
    failures.push(`pair ${fg}/${bg}: unknown colour`);
    continue;
  }
  const ratio = contrast(a, b);
  const line = `${kebab(fg)} on ${kebab(bg)}: ${ratio.toFixed(2)}:1 (minimum ${min}:1)`;
  if (ratio < Number(min)) failures.push(line);
  else console.log(`palette: ${line}`);
}

if (failures.length > 0) {
  console.error(`palette check failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`palette: ${source.size} colours match in lib/palette.ts, app/globals.css and docs/ART_DIRECTION.md`);
