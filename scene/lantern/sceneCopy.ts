import {
  BufferAttribute,
  BufferGeometry,
  Frustum,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Sphere,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from "three";
import { lensRingArrival } from "@/lib/build";
import { lantern, lens, lensFrame } from "@/lib/lighthouse/lantern";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { lensCopyRest } from "@/scene/direction";
import { behindRadius, glassUniforms } from "@/scene/lantern/glass";
import { lampCopyShare } from "@/scene/lantern/lampLight";

/**
 * What lies behind the lens, for its refraction on High (docs/ART_DIRECTION.md, Glass; lib/quality.ts refraction
 * "scene"): once a frame, after the opaque scene, the dust, the back's rings and the chimney are drawn and before the
 * panels, the scene drawn so far is copied into a texture the panels' rings sample along their exit rays. The copy is
 * started by an object that draws nothing, placed in the transparent queue by glassRenderOrder.copy
 * (scene/lantern/Lens.tsx), so it is mounted and compiled with the rest. High always runs the HDR chain
 * (lib/quality.ts runsChain), so the copy is taken from the chain's buffer and holds its compressed radiance, which the
 * panels expand (scene/chain.ts) and add to their own light before the tone mapping (scene/lantern/topMaterials.ts).
 * The lower tiers, a story before the lens's first ring, a view without the lens, an eye inside the lens and the story
 * from the rail's stop at the bullseye's side on (scene/direction.ts lensCopyRest: the way out through the bullseye,
 * where the section opens again, and Night) until the lamp lights in First light, whose light changes the lens's image
 * anyway (scene/lantern/lampLight.ts), skip it and leave uRefraction 0, and so does an eye far from the tower in
 * Landfall. While the lamp's flame catches or dies away the copy takes the share lampCopyShare gives, and as the eye goes
 * away or comes back copyNear's, so the lens's image moves evenly between the two.
 */

const lensStart = Math.min(...lensRingArrival.map(([start]) => start));

const bottom = lensFrame.base.heights[0];
const top = lensFrame.crown.heights[1];
/** The lens and more: the glazing's cylinder over the lens's height. */
const lensBounds = new Sphere(new Vector3(0, (bottom + top) / 2, 0), Math.hypot(lantern.glazing, (top - bottom) / 2));

const frustum = new Frustum();
const viewProjection = new Matrix4();

/**
 * Metres from the lens over which its image leaves the copy for the environment as the camera backs away from the tower
 * after First light, and comes back to it on the way in: by then a panel is a few pixels wide. First light's camera
 * stands nearer than the first.
 */
const copyFades = [150, 300] as const;

function copyNear(camera: Camera): number {
  const { x, z } = camera.position;
  return 1 - smoothstep(copyFades[0], copyFades[1], Math.hypot(x, z));
}

let copy: WebGLRenderTarget | null = null;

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

/**
 * Copies the chain's buffer as drawn so far into the copy, resolving its multisampling: copyTexSubImage2D reads neither
 * a multisampled framebuffer nor a half-float one into an 8-bit texture, so the copy is a half-float target of the
 * buffer's size and format, filled by a blit. The framebuffers are found by binding: the one being drawn into, and the
 * copy's as three binds it; three's own binding is restored after.
 */
function copyBuffer(renderer: WebGLRenderer, buffer: WebGLRenderTarget): WebGLRenderTarget | null {
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) return null;
  const { width, height } = buffer;
  if (!copy || copy.width !== width || copy.height !== height) {
    copy?.dispose();
    copy = new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    });
  }
  const drawn: unknown = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  renderer.setRenderTarget(copy);
  const into: unknown = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  renderer.setRenderTarget(buffer);
  if (!(drawn instanceof WebGLFramebuffer) || !(into instanceof WebGLFramebuffer)) return null;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawn);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into);
  gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, drawn);
  return copy;
}

/** An object's onBeforeRender: copies the chain's buffer for the lens's panels where the tier refracts the scene. */
export function copyBehindGlass(renderer: WebGLRenderer, _scene: unknown, camera: Camera): void {
  const { position } = store.story;
  const share = position < lensCopyRest ? 1 : lampCopyShare(store.lamp.level) * copyNear(camera);
  const buffer = renderer.getRenderTarget();
  const on =
    buffer !== null &&
    tiers[store.tier].refraction === "scene" &&
    position >= lensStart &&
    share > 0 &&
    !insideLens(camera) &&
    lensInView(camera);
  const copied = on ? copyBuffer(renderer, buffer) : null;
  glassUniforms.uRefraction.value = copied ? share : 0;
  if (copied) glassUniforms.uSceneColour.value = copied.texture;
}

/** One degenerate triangle: the trigger draws nothing. */
export function createCopyTrigger(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  return geometry;
}
