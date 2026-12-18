import { DataTexture, FloatType, NearestFilter, RGBAFormat, UnsignedByteType, type IUniform, type Texture } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { lantern, lens, lensRings } from "@/lib/lighthouse/lantern";
import { outlineNormals, simplified } from "@/scene/tower/shapeGeometry";

/**
 * The glass of the top (docs/ART_DIRECTION.md, Glass): the lens's rings, the glazing's panes and the lamp's chimney,
 * all crown glass (lib/lighthouse/lantern.ts lens.index, lens.abbe). Each face reflects by Fresnel's share at the glass's
 * index: the sky and the sea outside, and inside the lantern only what passes its glazing (lanternPassGlsl), the rest
 * its dim inside. A ring of the lens bends the view: the ray is refracted at the face it enters, followed through the
 * ring's profile (the same simplified polygon its geometry is turned from, scene/lantern/lensGeometry.ts), reflected
 * wholly where it meets a face beyond the critical angle (the catadioptric and back prisms), and refracted out; where
 * it leaves it meets the computed environment, through the glazing, and is tinted by its path in the glass. Each
 * channel takes its own index, so the edges of the prisms fringe. On High (uRefraction above 0) a ring of the panels meets
 * what lies behind instead, the scene drawn so far (scene/lantern/sceneCopy.ts), where its exit ray leads, in the share
 * uRefraction gives (below 1 only while the lamp's flame catches or dies away; the rest meets the environment). Once the
 * lamp is lit, an exit ray that passes within its flame meets the flame's light first (scene/lantern/lampLight.ts), on
 * every tier, so a panel seen from within its beam lights up. A pane or the chimney is a thin slab: it hardly bends
 * the view, so what lies behind shows through, less what its two faces reflect.
 */

/** The spread of the index between the F and C lines, from the Abbe number: n_F − n_C = (n_d − 1) / V. */
const spread = (lens.index - 1) / lens.abbe;

/** The index for red, green and blue: crown glass's C, d and F lines, its d line 0.3 of the spread above C. */
export const glassIndices = [lens.index - 0.3 * spread, lens.index, lens.index + 0.7 * spread] as const;

/** Light lost per metre of path in the glass, red, green and blue: old crown glass's faint green. */
const absorption = [1.6, 0.5, 1.1] as const;

/** The radiance of the lantern's inside (the dome's underside, the deck, the base plates), as a share of the sky's irradiance on a level face. */
const insideShare = 0.02;

/** The angle of one of the lantern's sixteen sides. */
const sideAngle = (2 * Math.PI) / lantern.sides;

const maxEdges = Math.max(...lensRings.map((ring) => simplified(ring.profile).length));

/**
 * The rings' profiles as the shader reads them, a row per ring id: first (edge count, 1 for a prism of the back), then
 * per edge its outward normal in the profile's coordinates, its offset (inside where normal · point ≤ offset) and 1
 * where the edge is the axis (the bullseye's, which a ray passes through to the other side).
 */
function ringTexture(): DataTexture {
  const width = 1 + maxEdges;
  const data = new Float32Array(width * lensRings.length * 4);
  for (const ring of lensRings) {
    const profile = simplified(ring.profile);
    const normals = outlineNormals(profile);
    const row = ring.id * width * 4;
    data.set([profile.length, ring.zone === "back" ? 1 : 0, 0, 0], row);
    profile.forEach((a, i) => {
      const b = profile[(i + 1) % profile.length] ?? a;
      const n = normals[i]?.edge;
      if (!n) return;
      const axis = ring.zone !== "back" && a[1] <= 0 && b[1] <= 0;
      data.set([n.x, n.y, n.x * a[0] + n.y * a[1], axis ? 1 : 0], row + (1 + i) * 4);
    });
  }
  const texture = new DataTexture(data, width, lensRings.length, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Until the first copy: one black texel, never sampled while uRefraction is 0. */
function blankTexture(): DataTexture {
  const texture = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  texture.needsUpdate = true;
  return texture;
}

const sceneColour: IUniform<Texture> = { value: blankTexture() };

export const glassUniforms = {
  uLensRings: { value: ringTexture() },
  /** 1 where the panels refract the scene copied behind them (High), 0 where only the environment. */
  uRefraction: { value: 0 },
  uSceneColour: sceneColour,
} satisfies Record<string, IUniform>;

/**
 * Where a panel's exit ray meets what lies behind it: the far side of the shell the back's prisms make round the focus
 * (their nearest point to it). A panel's rings send the view toward the focus, past the lamp, to the back's rings, and
 * through those to the far glazing; the copy holds all of it as the eye sees it there, so the view through a panel
 * crosses over and stands inverted, as through a real lens.
 */
export const behindRadius = Math.min(...lensRings.filter((ring) => ring.zone === "back").flatMap((ring) => ring.profile.map(([r, y]) => Math.hypot(r, y))));

const f0 = ((lens.index - 1) / (lens.index + 1)) ** 2;

/** The share of light a pane or the chimney's wall passes straight through: what its two faces do not reflect, less what the glass takes. */
export const slabPass = (1 - (2 * f0) / (1 + f0)) * Math.exp(-((absorption[0] + absorption[1] + absorption[2]) / 3) * lantern.pane);

/** The share of light a bullseye passes along its axis, red, green and blue: what its two faces do not reflect, less what its thickness takes. */
const bullseyeChannel = (loss: number) => (1 - f0) * (1 - f0) * Math.exp(-loss * lens.bullseye.thickness);
export const bullseyePass = [bullseyeChannel(absorption[0]), bullseyeChannel(absorption[1]), bullseyeChannel(absorption[2])] as const;

/** Needs skyGlsl, lanternPassGlsl, flameGlsl (scene/lantern/lampLight.ts) and chainExpandGlsl (scene/chain.ts) before it. */
export const glassGlsl = /* glsl */ `
uniform highp sampler2D uLensRings;
uniform float uRefraction;
uniform sampler2D uSceneColour;
uniform mat4 projectionMatrix;

#define LENS_EDGES ${maxEdges}
vec4 glassEdge[LENS_EDGES];
int glassEdges;

const vec3 glassIndex = vec3(${float(glassIndices[0])}, ${float(glassIndices[1])}, ${float(glassIndices[2])});
const vec3 glassAbsorption = vec3(${float(absorption[0])}, ${float(absorption[1])}, ${float(absorption[2])});

// Schlick's approximation of Fresnel's reflectance at the glass's index.
float glassFresnel(float cosine) {
  return ${float(f0)} + ${float(1 - f0)} * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}

vec3 glassInside() {
  return ${float(insideShare)} * skyIrradiance(vec3(0.0, 1.0, 0.0));
}

// The share of a ray from p (inside the lantern) along d that passes the glazing's frame where it crosses the glazing:
// the mullions at the corners and the glazing bar.
float glassFrame(vec3 p, vec3 d) {
  float level = length(d.xz);
  if (level < 1e-4) return 1.0;
  vec2 heading = d.xz / level;
  float along = dot(p.xz, heading);
  float toGlass = -along + sqrt(max(along * along - dot(p.xz, p.xz) + ${float(lantern.glazing * lantern.glazing)}, 0.0));
  vec3 c = p + toGlass / level * d;
  float corner = atan(c.z, c.x) - ${float(lantern.turn + sideAngle / 2)};
  float fromCorner = abs(corner - ${float(sideAngle)} * floor(corner / ${float(sideAngle)} + 0.5)) * ${float(lantern.glazing)};
  float soft = 0.004 + 0.01 * toGlass;
  float mullion = smoothstep(${float(lantern.mullion.cap / 2)} - soft, ${float(lantern.mullion.cap / 2)} + soft, fromCorner);
  float bar = smoothstep(${float(lantern.glazingBar.cap / 2)} - soft, ${float(lantern.glazingBar.cap / 2)} + soft, abs(c.y - ${float(lantern.bar)}));
  return mullion * bar;
}

// What a ray from p along d meets: the sky, the sea and the sun's disc, and from inside the lantern only what passes
// its glazing and the glazing's frame, the rest its dim inside.
vec3 glassBeyond(vec3 p, vec3 d, bool inside) {
  vec3 open = skyEnvironment(d) + uSunDisc * skyDisc(d);
  return inside ? mix(glassInside(), open, lanternPass(p, d) * glassFrame(p, d)) : open;
}

// Follows a ray through a ring from uv, its point in the profile's coordinates, along d, in the plane the profile
// spans with u and v (over the few centimetres it crosses the ring is taken as straight along its turn): out through
// the first face it meets, or wholly reflected where that face lies beyond the critical angle. Returns the direction it
// leaves in, its path in the glass, the share the face it leaves by lets through and where it leaves, relative to the
// focus (as uv is).
vec3 glassTrace(vec2 uv, vec3 u, vec3 v, vec3 d, float index, out float path, out float through, out vec3 leftAt) {
  path = 0.0;
  through = 1.0;
  for (int bounce = 0; bounce < 6; bounce++) {
    vec2 heading = vec2(dot(d, u), dot(d, v));
    float nearest = 1e3;
    vec4 face = vec4(0.0);
    for (int e = 0; e < LENS_EDGES; e++) {
      if (e >= glassEdges) break;
      vec4 edge = glassEdge[e];
      float towards = dot(edge.xy, heading);
      if (towards <= 1e-5) continue;
      float s = max((edge.z - dot(edge.xy, uv)) / towards, 0.0);
      if (s < nearest) {
        nearest = s;
        face = edge;
      }
    }
    if (nearest > 1e2) break;
    uv += nearest * heading;
    path += nearest;
    // The bullseye's axis: on into its other half.
    if (face.w > 0.5) {
      v = -v;
      uv.y = -uv.y;
      continue;
    }
    vec3 normal = face.x * u + face.y * v;
    vec3 leaving = refract(d, -normal, index);
    if (dot(leaving, leaving) < 1e-8) {
      d = reflect(d, normal);
      continue;
    }
    through = 1.0 - glassFresnel(dot(leaving, normal));
    leftAt = uv.x * u + uv.y * v;
    return leaving;
  }
  leftAt = uv.x * u + uv.y * v;
  return d;
}

// What a ring takes from the scene copied behind it (High, from the HDR chain's buffer): its radiance per channel,
// weighted by the share that channel's light passes, and the mean of those shares.
vec3 lensBehind;
float lensBehindShare;

// The light a ring of the lens sends toward the eye through its face at p (rest: the same point without the arrival's
// drop), its normal n toward the eye; axis is its panel's axis (unused behind). Each channel is traced with its own
// index. Where the lamp is lit and the channel's exit ray passes through the flame, it meets the flame's light, so a
// panel seen from within its beam lights up whole. Where a panel's ring refracts the scene (uRefraction 1) and the
// channel's exit ray leads on away from the eye to the far side of the back's shell, it samples the copy where that
// ray meets it, into lensBehind, in uRefraction's share (below 1 only while the lamp catches or dies, the rest meeting
// the environment, so the image moves evenly between the two); otherwise it meets the environment.
vec3 lensTransmitted(int ring, vec3 p, vec3 rest, vec3 axis, vec3 n, vec3 view) {
  vec4 head = texelFetch(uLensRings, ivec2(0, ring), 0);
  glassEdges = int(head.x + 0.5);
  for (int e = 0; e < LENS_EDGES; e++) glassEdge[e] = texelFetch(uLensRings, ivec2(e + 1, ring), 0);
  vec3 q = rest - vec3(0.0, ${float(lens.focus)}, 0.0);
  vec3 u;
  vec3 v;
  vec2 uv;
  if (head.y > 0.5) {
    // A prism of the back: (r, y) round the vertical axis.
    float r = max(length(q.xz), 1e-5);
    u = vec3(q.x / r, 0.0, q.z / r);
    v = vec3(0.0, 1.0, 0.0);
    uv = vec2(r, q.y);
  } else {
    // A ring of a panel: (along its axis, ρ from it).
    float along = dot(q, axis);
    vec3 radial = q - along * axis;
    float rho = length(radial);
    u = axis;
    v = rho > 1e-5 ? radial / rho : vec3(0.0, 1.0, 0.0);
    uv = vec2(along, rho);
  }
  bool scene = uRefraction > 0.0 && head.y < 0.5;
  lensBehind = vec3(0.0);
  lensBehindShare = 0.0;
  vec3 light = vec3(0.0);
  for (int c = 0; c < 3; c++) {
    float index = glassIndex[c];
    float path;
    float through;
    vec3 leftAt;
    vec3 leaving = glassTrace(uv, u, v, refract(view, n, 1.0 / index), index, path, through, leftAt);
    float passed = through * exp(-glassAbsorption[c] * path);
    // The share of the ray the flame covers, and what passes it on to what lies beyond.
    float onward = passed;
    if (uLampFlame.x > 0.0) {
      vec3 flame;
      float cover = flameAlong(leftAt, leaving, flame);
      light[c] += flame[c] * passed * cover;
      onward = passed * (1.0 - cover);
    }
    float far = -1.0;
    if (scene && dot(leaving, view) > 0.0) {
      vec3 o = p - vec3(0.0, ${float(lens.focus)}, 0.0);
      float b = dot(o, leaving);
      float reach = b * b - dot(o, o) + ${float(behindRadius * behindRadius)};
      if (reach > 0.0) far = sqrt(reach) - b;
    }
    if (far > 0.0) {
      vec4 clip = projectionMatrix * viewMatrix * vec4(p + far * leaving, 1.0);
      if (clip.w > 1e-3) {
        vec2 screen = clamp(0.5 + 0.5 * clip.xy / clip.w, 0.0, 1.0);
        vec3 sampled = chainExpand(textureLod(uSceneColour, screen, 0.0).rgb);
        lensBehind[c] = onward * uRefraction * sampled[c];
        lensBehindShare += onward * uRefraction / 3.0;
        if (uRefraction >= 1.0) continue;
        onward *= 1.0 - uRefraction;
      }
    }
    vec3 beyond = glassBeyond(p, leaving, true);
    light[c] += beyond[c] * onward;
  }
  return light;
}

// A pane or the chimney's wall, seen at cosine: the share its two faces reflect, and the share of what lies behind
// that passes (the slab hardly bends the view).
vec2 glassSlab(float cosine) {
  float reflected = glassFresnel(cosine);
  reflected = 2.0 * reflected / (1.0 + reflected);
  float bent = sqrt(1.0 - (1.0 - cosine * cosine) / ${float(lens.index * lens.index)});
  float passed = (1.0 - reflected) * exp(-${float((absorption[0] + absorption[1] + absorption[2]) / 3)} * ${float(lantern.pane)} / bent);
  return vec2(reflected, passed);
}
`;
