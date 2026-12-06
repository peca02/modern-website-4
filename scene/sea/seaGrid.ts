import { BufferAttribute, BufferGeometry } from "three";

/**
 * A polar grid in the xz plane for the sea: rings whose spacing grows with the radius as fast as the arc between
 * spokes, so cells stay square, dense under the camera and coarse at the horizon. The sea moves it with the camera.
 */
export const gridSegments = 256;
/** Growth of the ring radius from one ring to the next. */
export const gridGrowth = 1 + (2 * Math.PI) / gridSegments;
const innerRadius = 0.8;
export const gridRadius = 20000;

export function createSeaGrid(): BufferGeometry {
  const radii = [0];
  for (let r = innerRadius; r < gridRadius; r *= gridGrowth) radii.push(r);
  radii.push(gridRadius);

  const ringCount = radii.length - 1;
  const positions = new Float32Array((1 + ringCount * gridSegments) * 3);
  radii.slice(1).forEach((radius, ring) => {
    for (let j = 0; j < gridSegments; j += 1) {
      const angle = (j / gridSegments) * Math.PI * 2;
      const i = (1 + ring * gridSegments + j) * 3;
      positions[i] = Math.cos(angle) * radius;
      positions[i + 2] = Math.sin(angle) * radius;
    }
  });

  const indices: number[] = [];
  for (let j = 0; j < gridSegments; j += 1) indices.push(0, 1 + ((j + 1) % gridSegments), 1 + j);
  for (let ring = 0; ring < ringCount - 1; ring += 1) {
    for (let j = 0; j < gridSegments; j += 1) {
      const a = 1 + ring * gridSegments + j;
      const b = 1 + ring * gridSegments + ((j + 1) % gridSegments);
      const c = a + gridSegments;
      const d = b + gridSegments;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}
