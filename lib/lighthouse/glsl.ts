/** Formats model constants as GLSL literals, so generated shader code carries the same numbers as the JavaScript. */

export function float(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`not a finite number: ${value}`);
  const text = value.toPrecision(9);
  return text.includes(".") || text.includes("e") ? text : `${text}.0`;
}

export function floatArray(name: string, values: readonly number[]): string {
  return `const float ${name}[${values.length}] = float[${values.length}](${values.map(float).join(", ")});`;
}

export function vec2Array(name: string, values: readonly (readonly [number, number])[]): string {
  const items = values.map(([x, y]) => `vec2(${float(x)}, ${float(y)})`);
  return `const vec2 ${name}[${values.length}] = vec2[${values.length}](${items.join(", ")});`;
}
