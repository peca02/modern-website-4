import { BufferAttribute, BufferGeometry, FramebufferTexture, Frustum, LinearFilter, Matrix4, Sphere, Vector2, Vector3, type Camera, type WebGLRenderer } from "three";
import { lensRingArrival } from "@/lib/build";
import { lantern, lens, lensFrame } from "@/lib/lighthouse/lantern";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { lensCopyRest } from "@/scene/direction";
import { behindRadius, glassUniforms } from "@/scene/lantern/glass";
import { lampCopyShare } from "@/scene/lantern/lampLight";

/**
 * What lies behind the lens, for its refraction on High (docs/ART_DIRECTION.md, Glass; lib/quality.ts refraction
 * "scene"): once a frame, after the opaque scene, the dust, the back's rings and the chimney are drawn and before the
 * panels, the drawing buffer is copied into a texture the panels' rings sample along their exit rays. The copy is
 * started by an object that draws nothing, placed in the transparent queue by glassRenderOrder.copy
 * (scene/lantern/Lens.tsx), so it is mounted and compiled with the rest. It holds display values (tone-mapped sRGB).
 * The lower tiers, a story before the lens's first ring, a view without the lens, an eye inside the lens and the story
 * from the rail's stop at the bullseye's side on (scene/direction.ts lensCopyRest: the way out through the bullseye,
 * where the section opens again, and Night) until the lamp lights in First light, whose light changes the lens's image
 * anyway (scene/lantern/lampLight.ts), skip it and leave uRefraction 0. While the lamp's flame catches or dies away the
 * copy takes the share lampCopyShare gives, so the lens's image moves evenly between the two.
 */

const lensStart = Math.min(...lensRingArrival.map(([start]) => start));

const bottom = lensFrame.base.heights[0];
const top = lensFrame.crown.heights[1];
/** The lens and more: the glazing's cylinder over the lens's height. */
const lensBounds = new Sphere(new Vector3(0, (bottom + top) / 2, 0), Math.hypot(lantern.glazing, (top - bottom) / 2));

const frustum = new Frustum();
const viewProjection = new Matrix4();
const size = new Vector2();

let copy: FramebufferTexture | null = null;
let copyWidth = 0;
let copyHeight = 0;

/**
 * Inside the shell the back's prisms make round the focus (the climb, round the lamp) a panel's exit ray leads out past
 * the lamp, which stands in front of the panel there, so the copy would show the lamp in what the panel refracts: from
 * there the panels meet the environment through the glazing and its frame, and nothing is copied.
 */
function insideLens(camera: Camera): boolean {
  const { x, y, z } = camera.position;
  return x * x + (y - lens.focus) * (y - lens.focus) + z * z < behindRadius * behindRadius;
}

function lensInView(camera: Camera): boolean {
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(viewProjection);
  return frustum.intersectsSphere(lensBounds);
}

/** An object's onBeforeRender: copies the drawing buffer for the lens's panels where the tier refracts the scene. */
export function copyBehindGlass(renderer: WebGLRenderer, _scene: unknown, camera: Camera): void {
  const { position } = store.story;
  const share = position < lensCopyRest ? 1 : lampCopyShare(store.lamp.level);
  const on = tiers[store.tier].refraction === "scene" && position >= lensStart && share > 0 && !insideLens(camera) && lensInView(camera);
  glassUniforms.uRefraction.value = on ? share : 0;
  if (!on) return;
  renderer.getDrawingBufferSize(size);
  if (!copy || copyWidth !== size.x || copyHeight !== size.y) {
    copy?.dispose();
    copy = new FramebufferTexture(size.x, size.y);
    copy.minFilter = LinearFilter;
    copy.magFilter = LinearFilter;
    copyWidth = size.x;
    copyHeight = size.y;
  }
  renderer.copyFramebufferToTexture(copy);
  glassUniforms.uSceneColour.value = copy;
}

/** One degenerate triangle: the trigger draws nothing. */
export function createCopyTrigger(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  return geometry;
}
