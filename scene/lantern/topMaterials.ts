import { extend, type ThreeElement } from "@react-three/fiber";
import {
  AlwaysStencilFunc,
  BackSide,
  DecrementWrapStencilOp,
  FrontSide,
  IncrementWrapStencilOp,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
  Vector3,
  type IUniform,
  type Side,
} from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { joint } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { chainExpandGlsl } from "@/scene/chain";
import { ironArrival } from "@/scene/direction";
import { beamsUniforms } from "@/scene/lantern/beams";
import { jointBits } from "@/scene/lantern/lanternGeometry";
import { glassGlsl, glassUniforms } from "@/scene/lantern/glass";
import { flameGlsl, lampUniforms } from "@/scene/lantern/lampLight";
import { lanternLightGlsl, lanternLightUniforms, lanternPassGlsl } from "@/scene/lantern/lanternLight";
import { metalGlsl } from "@/scene/lantern/metal";
import { graniteGlsl, rainUniforms, wetGlintGlsl } from "@/scene/reef/rock";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { ironGlsl } from "@/scene/tower/iron";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";

/**
 * The materials of the top of the tower (scene/lantern/Lantern.tsx and Lens.tsx): the granite of the deck and the
 * gallery's cornice, cut by the section and counted into the courses' stencil; the metals, whole; and the glass. Every
 * part arrives as the shaft's iron does (scene/direction.ts ironArrival: the screen-door, a short drop on the set curve,
 * a glint), from the story position in topUniforms.uStory, which scene/lantern/Lantern.tsx sets every frame.
 */

/**
 * The glass draws after everything else, in this order, because transparent objects round one centre do not sort by
 * depth: from the lantern shot the back's rings stand behind the lamp's chimney, the panels in front of it and the
 * glazing round them all. The rings write depth (they cover what lies behind them), so a ring in front of another
 * hides it whichever draws first. Between the chimney and the panels the scene drawn so far is copied for the panels'
 * refraction on High (scene/lantern/sceneCopy.ts), so they show the lamp, the chimney and the back's rings. The flame
 * (scene/lantern/Lamp.tsx) draws after the copy: the rings meet it by their own trace (scene/lantern/glass.ts), and in
 * the copy it would show where a ring's exit ray passes beside it.
 */
export const glassRenderOrder = { back: 5, chimney: 6, copy: 7, flame: 8, panel: 9, glazing: 10 } as const;

export const topUniforms = {
  uStory: { value: 0 },
  /** The water graniteSurface reads: far above the sea, the top is dry until the storm's rain wets it (direction.ts rainLine). */
  uTopWater: { value: new Vector3(-10, -10, 1) },
} satisfies Record<string, IUniform>;

/** aPart: start, set, seed, and the metal's index or the granite's joint bits. */
const arrivalVertex = /* glsl */ `
  attribute vec4 aPart;
  uniform float uStory;
  varying vec3 vTopWorld;
  varying vec3 vTopGrain;
  varying vec4 vTopLook;
  vec3 topArrive(vec3 position) {
    float t = clamp((uStory - aPart.x) / max(aPart.y - aPart.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
    // Before its window a part is gathered into a point under the reef, where it draws nothing.
    if (uStory < aPart.x) world = vec3(0.0, -50.0, 0.0);
    float glint = uStory >= aPart.y ? exp(-(uStory - aPart.y) / ${float(ironArrival.glintDecay)}) : 0.0;
    vTopLook = vec4(smoothstep(0.0, ${float(ironArrival.showShare)}, t), glint, aPart.z, aPart.w);
    vTopWorld = (modelMatrix * vec4(world, 1.0)).xyz;
    // The part's own point, for a pattern that turns with it (the lens's frame turns; the rest of the top stands
    // untransformed, where it is the world point).
    vTopGrain = world;
    return world;
  }
`;

const plainVertex = /* glsl */ `
  ${arrivalVertex}
  void main() {
    csm_Position = topArrive(position);
  }
`;

const graniteVertex = /* glsl */ `
  ${arrivalVertex}
  attribute vec4 aShareAngles;
  attribute vec4 aShareSpan;
  varying vec4 vShareAngles;
  varying vec4 vShareSpan;
  void main() {
    csm_Position = topArrive(position);
    vShareAngles = aShareAngles;
    vShareSpan = aShareSpan;
  }
`;

/** Only the screen-door: for the stencil count and the shadow map. */
const hiddenFragment = /* glsl */ `
  ${screenDoorGlsl}
  varying vec4 vTopLook;
  void main() {
    if (screenDoorHidden(vTopLook.x)) discard;
  }
`;

const graniteFragment = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${graniteGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${lanternLightGlsl}
  ${screenDoorGlsl}
  ${wetGlintGlsl}
  uniform vec3 uTopWater;
  varying vec3 vTopWorld;
  varying vec4 vTopLook;
  varying vec4 vShareAngles;
  varying vec4 vShareSpan;
  float topSunlitShare;
  float topOpen;
  vec3 topFill;

  // Distance from a point of the stone to its nearest joint (from the stone's face, which stands half the open joint
  // inside its share's line); the lines that face the air are no joints.
  float shareJointDistance(vec3 p, int bits) {
    float inset = ${float(joint / 2)};
    float r = length(p.xz);
    float d = 1e3;
    if ((bits & ${jointBits.inner}) != 0) d = min(d, r - vShareSpan.x - inset);
    if ((bits & ${jointBits.outer}) != 0) d = min(d, vShareSpan.y - r - inset);
    if ((bits & ${jointBits.sides}) != 0) {
      d = min(d, dot(p.xz, vec2(-vShareAngles.y, vShareAngles.x)) - inset);
      d = min(d, dot(p.xz, vec2(vShareAngles.w, -vShareAngles.z)) - inset);
    }
    if ((bits & ${jointBits.bottom}) != 0) d = min(d, p.y - vShareSpan.z - inset);
    if ((bits & ${jointBits.top}) != 0) d = min(d, vShareSpan.w - p.y - inset);
    return d;
  }

  void main() {
    {
      if (screenDoorHidden(vTopLook.x)) discard;
      vec3 p = vTopWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      graniteSurface(p, n, footprint, uTopWater, diffuse, vTopLook.z, 1.0, albedo, surfaceRoughness, bumped);
      topOpen = topSkyOpen(p, n);
      topFill = topBounce(p, n, topOpen);
      topSunlitShare = topSunlit(p, n);
      float width = max(0.012, 1.2 * footprint);
      float line = 1.0 - smoothstep(0.3 * width, width, shareJointDistance(p, int(vTopLook.w + 0.5)));
      albedo *= 1.0 - 0.6 * line;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = mix(surfaceRoughness, 0.9, line);
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
      csm_Emissive = uSunLight * (0.08 * vTopLook.y) * albedo;
      csm_Emissive += uSunLight * wetGlint(p, n, footprint, vShareSpan.w - p.y, vTopLook.z);
    }
  }
`;

const metalFragment = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${lanternLightGlsl}
  ${screenDoorGlsl}
  ${ironGlsl}
  ${metalGlsl}
  varying vec3 vTopWorld;
  varying vec3 vTopGrain;
  varying vec4 vTopLook;
  float topSunlitShare;
  float topOpen;
  vec3 topFill;
  void main() {
    {
      if (screenDoorHidden(vTopLook.x)) discard;
      vec3 p = vTopWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      vec3 albedo;
      float metalness;
      float roughness;
      metalSurface(vTopLook.w, vTopGrain, vTopLook.z, albedo, metalness, roughness);
      topOpen = topSkyOpen(p, n);
      topFill = topBounce(p, n, topOpen);
      topSunlitShare = topSunlit(p, n);
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Metalness = metalness;
      csm_Roughness = roughness;
      // A part glints once as it is set: on at once, dying away.
      csm_Emissive = uSunLight * vTopLook.y * 0.03 * albedo;
    }
  }
`;

const litUniforms = { ...atmosphere, ...rainUniforms, ...handLampUniforms, ...lampUniforms, ...topUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms, ...lanternLightUniforms };

/** The deck and the cornice: granite, cut by the section. */
class TopGraniteMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: graniteVertex,
      fragmentShader: graniteFragment,
      uniforms: litUniforms,
      patchMap: sectionPatchMap(skyPatchMap("vTopWorld", "topSunlitShare", "topOpen", "topFill")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      color: palette.granite,
      roughness: 0.7,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The granite in the sun's shadow map: three copies the section's planes and the side from its material. */
class TopGraniteDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader: plainVertex,
      fragmentShader: hiddenFragment,
      uniforms: { ...topUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
    });
  }
}

/** Counts the granite's faces into the stencil buffer where the section cuts it, with the stones' (scene/tower/Courses.tsx). */
class TopGraniteStencilMaterial extends CustomShaderMaterial<typeof MeshBasicMaterial> {
  constructor(side: Side) {
    super({
      baseMaterial: MeshBasicMaterial,
      vertexShader: plainVertex,
      fragmentShader: hiddenFragment,
      uniforms: { ...topUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      side,
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilFunc: AlwaysStencilFunc,
      stencilZPass: side === BackSide ? IncrementWrapStencilOp : DecrementWrapStencilOp,
    });
  }
}

class TopGraniteBackStencilMaterial extends TopGraniteStencilMaterial {
  constructor() {
    super(BackSide);
  }
}

class TopGraniteFrontStencilMaterial extends TopGraniteStencilMaterial {
  constructor() {
    super(FrontSide);
  }
}

/** The bronze, copper, brass and iron of the top, whole. */
class TopMetalMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: plainVertex,
      fragmentShader: metalFragment,
      uniforms: litUniforms,
      patchMap: skyPatchMap("vTopWorld", "topSunlitShare", "topOpen", "topFill"),
      roughness: 0.4,
      metalness: 1,
      dithering: true,
    });
  }
}

class TopMetalDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({ baseMaterial: MeshDepthMaterial, vertexShader: plainVertex, fragmentShader: hiddenFragment, uniforms: topUniforms });
  }
}

/**
 * The glass (scene/lantern/glass.ts): the glazing and the chimney, and the lens's rings, instanced by section
 * (scene/lantern/Lens.tsx). A ring (aPart.w its id) shows what it refracts and covers what lies behind it: the computed
 * environment, or on High for the panels the scene copied behind them from the HDR chain's buffer, which adds to the
 * ring's own light as radiance before the chain's tone mapping (glass / α · α plus what passes of the copy). A pane or
 * the chimney (aPart.w noRing) lets what lies behind show through, less what it reflects: straight alpha over the
 * scene, which blends over display values on the canvas and over the chain buffer's compressed values much as over
 * those (scene/chain.ts). Front faces only, so each face shows once; no depth written but by the rings (Lens.tsx); it
 * casts no shadow.
 */
class TopGlassMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...topUniforms, ...lanternLightUniforms, ...glassUniforms, ...lampUniforms, uBeamBelow: beamsUniforms.uBeamBelow },
      vertexShader: /* glsl */ `
        attribute vec4 aPart;
        uniform float uStory;
        varying vec3 vGlassWorld;
        varying vec3 vGlassRest;
        varying vec3 vGlassNormal;
        varying vec3 vGlassAxis;
        varying vec2 vGlassLook;
        void main() {
          float t = clamp((uStory - aPart.x) / max(aPart.y - aPart.x, 1e-5), 0.0, 1.0);
          float rest = 1.0 - t;
          vec3 drop = vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
          vec3 world = position + drop;
          if (uStory < aPart.x) world = vec3(0.0, -50.0, 0.0);
          vGlassLook = vec2(smoothstep(0.0, ${float(ironArrival.showShare)}, t), aPart.w);
          vec4 local = vec4(world, 1.0);
          vec3 turned = normal;
          vec3 axis = vec3(1.0, 0.0, 0.0);
          #ifdef USE_INSTANCING
            local = instanceMatrix * local;
            turned = mat3(instanceMatrix) * turned;
            axis = mat3(instanceMatrix) * axis;
          #endif
          vGlassWorld = (modelMatrix * local).xyz;
          vGlassRest = vGlassWorld - drop;
          vGlassNormal = normalize(mat3(modelMatrix) * turned);
          vGlassAxis = normalize(mat3(modelMatrix) * axis);
          gl_Position = projectionMatrix * viewMatrix * vec4(vGlassWorld, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        ${lanternPassGlsl}
        ${flameGlsl}
        ${chainExpandGlsl}
        ${glassGlsl}
        ${screenDoorGlsl}
        varying vec3 vGlassWorld;
        varying vec3 vGlassRest;
        varying vec3 vGlassNormal;
        varying vec3 vGlassAxis;
        varying vec2 vGlassLook;
        uniform vec3 uBeamBelow;
        void main() {
          if (screenDoorHidden(vGlassLook.x)) discard;
          vec3 p = vGlassWorld;
          vec3 toEye = normalize(cameraPosition - p);
          vec3 n = normalize(vGlassNormal);
          // Front faces only: a normal interpolated past the silhouette is turned back toward the eye.
          float facing = dot(n, toEye);
          if (facing < 0.02) n = normalize(n + (0.02 - facing) * toEye);
          float cosine = dot(n, toEye);
          bool inside = facesInLantern(p, n);
          vec3 mirrored = reflect(-toEye, n);
          vec3 reflected = glassBeyond(p, mirrored, inside);
          vec3 h = normalize(uSunDirection + toEye);
          vec3 sun = uSunLight * glassFresnel(dot(h, toEye)) * pow(max(dot(n, h), 0.0), 1500.0) * 60.0 * max(dot(n, uSunDirection), 0.0);
          if (inside) sun *= lanternPass(p, uSunDirection);
          int ring = int(floor(vGlassLook.y + 0.5));
          // What the ring passes of the scene copied behind it (radiance, from the chain's buffer: only where the chain
          // runs, which tone-maps after the scene), and the share of the ring's own light; they add as radiance.
          vec3 behind = vec3(0.0);
          float own = 1.0;
          if (ring >= 0) {
            float fresnel = glassFresnel(cosine);
            vec3 light = fresnel * reflected + sun + (1.0 - fresnel) * lensTransmitted(ring, p, vGlassRest, vGlassAxis, n, -toEye);
            // From Holdfast's camera the lens's own glass shows the light it spills to every side (scene/lantern/beams.ts).
            if (uBeamBelow.z > 0.0) light += uLampFlame * (uBeamBelow.z / lampFlameFull.y * (0.3 + 0.7 * (1.0 - cosine)));
            own = 1.0 - (1.0 - fresnel) * lensBehindShare;
            behind = (1.0 - fresnel) * lensBehind;
            // The fog in front of the glass veils its own light, in the share it covers; the copy carries its own.
            gl_FragColor = vec4(applyFog(light / own, p) * own + behind, 1.0);
          } else {
            vec2 slab = glassSlab(cosine);
            vec3 light = applyFog(slab.x * reflected + sun, p);
            float alpha = 1.0 - slab.y;
            if (uLampFlame.x > 0.0) {
              // The chimney's glow round the lit flame: light of its own, so it covers what lies behind as it shows.
              vec3 glow = flameGlow(p);
              light += glow;
              alpha = 1.0 - (1.0 - alpha) * (1.0 - min(0.9, 4.0 * glow.y / lampFlameFull.y));
            }
            gl_FragColor = vec4(light / alpha, alpha);
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
    });
  }
}

extend({
  TopGraniteMaterial,
  TopGraniteDepthMaterial,
  TopGraniteBackStencilMaterial,
  TopGraniteFrontStencilMaterial,
  TopMetalMaterial,
  TopMetalDepthMaterial,
  TopGlassMaterial,
});

declare module "@react-three/fiber" {
  interface ThreeElements {
    topGraniteMaterial: ThreeElement<typeof TopGraniteMaterial>;
    topGraniteDepthMaterial: ThreeElement<typeof TopGraniteDepthMaterial>;
    topGraniteBackStencilMaterial: ThreeElement<typeof TopGraniteBackStencilMaterial>;
    topGraniteFrontStencilMaterial: ThreeElement<typeof TopGraniteFrontStencilMaterial>;
    topMetalMaterial: ThreeElement<typeof TopMetalMaterial>;
    topMetalDepthMaterial: ThreeElement<typeof TopMetalDepthMaterial>;
    topGlassMaterial: ThreeElement<typeof TopGlassMaterial>;
  }
}
