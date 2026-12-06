import { Plane, Vector3, type IUniform } from "three";
import { sectionNormal } from "@/lib/lighthouse/tower";
import { sectionOffset } from "@/scene/direction";

/**
 * The section (docs/ART_DIRECTION.md, Section): one plane that cuts the reef and the masonry. Materials it cuts take
 * sectionPlanes as their clippingPlanes. three keeps the side its normal points to, so the normal points away from
 * the cut-away side, and the constant is the plane's offset from the axis toward that side (scene/direction.ts).
 */
const [normalX, normalZ] = sectionNormal;
const sectionPlane = new Plane(new Vector3(-normalX, 0, -normalZ), 0);
export const sectionPlanes = [sectionPlane];

/** The cut for shaders that test it themselves: the normal toward the cut-away side (x, z) and the plane's offset. */
export const sectionUniforms = {
  uSection: { value: new Vector3(normalX, normalZ, 0) },
} satisfies Record<string, IUniform>;

/** Moves the plane to this story position; the Director calls it every frame before anything is drawn. */
export function updateSection(position: number): void {
  const offset = sectionOffset(position);
  sectionPlane.constant = offset;
  sectionUniforms.uSection.value.z = offset;
}
