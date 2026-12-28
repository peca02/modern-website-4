"use client";

import { useState } from "react";
import { useFrame } from "@react-three/fiber";
import { store } from "@/lib/store";
import { rainLine } from "@/scene/direction";
import { createLantern } from "@/scene/lantern/lanternGeometry";
import { updateLanternLight } from "@/scene/lantern/lanternLight";
import { glassRenderOrder, topUniforms } from "@/scene/lantern/topMaterials";
import { insideOut } from "@/scene/stencilCount";

/**
 * The top of the tower (scene/lantern/lanternGeometry.ts) in Lantern and lens, but for the lens (scene/lantern/Lens.tsx):
 * the deck and the gallery's cornice in the stones' granite, cut by the section and capped with the courses (their
 * stencil count; scene/tower/Courses.tsx); the lantern's frame, the railing, the dome, the pedestal, the clockwork and
 * the lamp in their metals, whole, since the plane never cuts the lantern or the lens; and the glazing and the lamp's
 * chimney in glass. Each part arrives as the shaft's iron does, from the story position in the vertex shader
 * (scene/lantern/topMaterials.ts).
 */
export function Lantern() {
  const [geometry] = useState(createLantern);
  const [graniteInsideOut] = useState(() => insideOut(geometry.granite));

  useFrame(() => {
    const position = store.story.position;
    topUniforms.uStory.value = position;
    topUniforms.uTopWater.value.setY(rainLine(position));
    updateLanternLight(position);
  });

  return (
    <>
      <mesh geometry={geometry.granite} frustumCulled={false} castShadow receiveShadow>
        <topGraniteMaterial />
        <topGraniteDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh geometry={geometry.granite} frustumCulled={false} renderOrder={1}>
        <topGraniteBackStencilMaterial />
      </mesh>
      <mesh geometry={graniteInsideOut} frustumCulled={false} renderOrder={1}>
        <topGraniteFrontStencilMaterial />
      </mesh>
      <mesh geometry={geometry.metal} frustumCulled={false} castShadow receiveShadow>
        <topMetalMaterial />
        <topMetalDepthMaterial attach="customDepthMaterial" />
      </mesh>
      {/* Instanced like the lens's rings, one of each, so all the glass is one program. */}
      <instancedMesh args={[geometry.chimney, undefined, 1]} frustumCulled={false} renderOrder={glassRenderOrder.chimney}>
        <topGlassMaterial />
      </instancedMesh>
      <instancedMesh args={[geometry.glazing, undefined, 1]} frustumCulled={false} renderOrder={glassRenderOrder.glazing}>
        <topGlassMaterial />
      </instancedMesh>
    </>
  );
}
