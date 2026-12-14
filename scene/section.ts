import { Plane, Vector3, type IUniform } from "three";
import type { CSMPatchMap } from "three-custom-shader-material/vanilla";
import { sectionNormal } from "@/lib/lighthouse/tower";
import { sectionClosed, sectionOffset } from "@/scene/direction";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";

/**
 * The section (docs/ART_DIRECTION.md, Section): one plane that cuts the reef and the masonry. Materials it cuts take
 * sectionPlanes as their clippingPlanes and sectionPatchMap as their patch map. three keeps the side its normal points
 * to, so the normal points away from the cut-away side, and the constant is the plane's offset from the axis toward
 * that side (scene/direction.ts).
 */
const [normalX, normalZ] = sectionNormal;
const sectionPlane = new Plane(new Vector3(-normalX, 0, -normalZ), 0);
export const sectionPlanes = [sectionPlane];

/**
 * The cut for shaders: uSection, the normal toward the cut-away side (x, z) and the plane's offset, for shaders that
 * test the cut themselves; uSectionClosed, the share of the cut-away half shown while the tower closes
 * (scene/direction.ts sectionClosed), for every material the plane cuts and every shader that reads the cut.
 */
export const sectionUniforms = {
  uSection: { value: new Vector3(normalX, normalZ, 0) },
  uSectionClosed: { value: 0 },
} satisfies Record<string, IUniform>;

/** Declares uSectionClosed; a shader may include it more than once. */
export const sectionClosedGlsl = /* glsl */ `
  #ifndef SECTION_CLOSED_GLSL
  #define SECTION_CLOSED_GLSL
  uniform float uSectionClosed;
  #endif
`;

/**
 * The closing's dissolve in every material the plane cuts, its main, depth and stencil passes alike: three's clipping
 * test (three 0.187's clipping_planes_fragment without alpha to coverage; the section is one plane, a union of one)
 * discards a fragment beyond the plane only where the screen-door hides the cut-away half's share. Its threshold
 * comes from gl_FragCoord, so every pass drops the same pixels: the caps' stencil count stays paired, the cut faces
 * vanish behind the half where it shows, and its shadow fades in by the same share. At 0 it is three's own test.
 */
export function sectionPatchMap(patchMap: CSMPatchMap = {}): CSMPatchMap {
  return {
    ...patchMap,
    "*": {
      ...patchMap["*"],
      "#include <clipping_planes_pars_fragment>": {
        type: "fs",
        value: /* glsl */ `
          #include <clipping_planes_pars_fragment>
          ${sectionClosedGlsl}
          ${screenDoorGlsl}
        `,
      },
      "#include <clipping_planes_fragment>": {
        type: "fs",
        value: /* glsl */ `
          #if NUM_CLIPPING_PLANES > 0
            if (screenDoorHidden(uSectionClosed)) {
              vec4 plane;
              #pragma unroll_loop_start
              for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
                plane = clippingPlanes[ i ];
                if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
              }
              #pragma unroll_loop_end
            }
          #endif
        `,
      },
    },
  };
}

/** Moves the plane to this story position and sets the closing's share; the Director calls it every frame first. */
export function updateSection(position: number): void {
  const offset = sectionOffset(position);
  sectionPlane.constant = offset;
  sectionUniforms.uSection.value.z = offset;
  sectionUniforms.uSectionClosed.value = sectionClosed(position);
}
