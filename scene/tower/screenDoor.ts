/**
 * The screen-door by which parts appear (docs/ART_DIRECTION.md, Scene and rendering): a part that is only partly
 * shown keeps this share of its pixels. The threshold comes from gl_FragCoord, so a part's front and back faces drop
 * the same pixels (the stones' stencil count stays paired) and its shadow fades in by the same share. A shader may
 * include it more than once (the section's dissolve brings its own copy, scene/section.ts).
 */
export const screenDoorGlsl = /* glsl */ `
  #ifndef SCREEN_DOOR_GLSL
  #define SCREEN_DOOR_GLSL
  bool screenDoorHidden(float shown) {
    if (shown >= 1.0) return false;
    float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return threshold >= shown;
  }
  #endif
`;
