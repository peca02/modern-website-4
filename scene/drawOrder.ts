/**
 * The render order of what stands behind the tower in most frames: after the tower's parts (0), its stencil passes (1)
 * and its caps (2), the reef with its bed and cut face, then the sea, the sky last. So what the tower and the rock hide
 * fails the depth test before it is shaded; at one order three sorts opaque meshes by their materials, and these large
 * ones, made first, would be shaded whole under the tower. The stencil passes run without a depth test, so their counts
 * do not depend on it. Everything transparent draws after all of these (scene/lantern/topMaterials.ts glassRenderOrder).
 */
export const drawOrder = { reef: 3, sea: 4, sky: 5 } as const;
