import { AlwaysStencilFunc, BackSide, BufferGeometry, DecrementWrapStencilOp, IncrementWrapStencilOp } from "three";

/**
 * Counting faces into the stencil buffer where the section has cut the masonry, for its caps: back faces up, front faces
 * down. Which side a material draws is part of its program, so both draw back faces, as the shadow map does, and share its
 * program: the front faces are the back faces of the geometry turned inside out (insideOut).
 */
const count = {
  side: BackSide,
  colorWrite: false,
  depthWrite: false,
  depthTest: false,
  stencilWrite: true,
  stencilFunc: AlwaysStencilFunc,
} as const;

export const countBack = { ...count, stencilZPass: IncrementWrapStencilOp } as const;
export const countFront = { ...count, stencilZPass: DecrementWrapStencilOp } as const;

export type StencilCount = typeof countBack | typeof countFront;

/** The same geometry with every triangle turning the other way; the vertices are shared. */
export function insideOut(geometry: BufferGeometry): BufferGeometry {
  const turned = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) turned.setAttribute(name, attribute);
  const index = geometry.getIndex();
  const length = index?.count ?? geometry.getAttribute("position").count;
  const at = (i: number) => index?.getX(i) ?? i;
  turned.setIndex(Array.from({ length }, (_, i) => at(i - (i % 3) + 2 - (i % 3))));
  return turned;
}
