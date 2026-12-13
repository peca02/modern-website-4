"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Matrix4, type InstancedMesh } from "three";
import { lensSections } from "@/lib/lighthouse/lantern";
import { createLensFrame } from "@/scene/lantern/lanternGeometry";
import { createLensGlass, type LensKind } from "@/scene/lantern/lensGeometry";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";

const sectionsOf = (kind: LensKind) => lensSections.filter((section) => section.kind === kind);

/** Turns each instance from the frame its geometry is built in (the section's centre at plan angle 0) to its own section. */
function placeSections(mesh: InstancedMesh | null, kind: LensKind): void {
  if (!mesh) return;
  const turn = new Matrix4();
  sectionsOf(kind).forEach((section, k) => {
    // three's turn about y by θ carries plan angle a = atan2(z, x) to a − θ.
    mesh.setMatrixAt(k, turn.makeRotationY(-section.centre));
  });
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * The lens (lib/lighthouse/lantern.ts) in one group on the tower's axis, so that it turns as one (phase 6): its bronze
 * frame (the base ring, the astragals and the crown ring) and its glass, the three bullseye panels and the back's three
 * sixths each an instance of one geometry (scene/lantern/lensGeometry.ts), arriving ring by ring. The section never
 * cuts it, and its glass casts no shadow; the glass is drawn in glassRenderOrder.
 */
export function Lens() {
  const [frame] = useState(createLensFrame);
  const [glass] = useState(createLensGlass);
  const panels = useRef<InstancedMesh>(null);
  const back = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    placeSections(panels.current, "panel");
    placeSections(back.current, "back");
  }, []);

  return (
    <group>
      <mesh geometry={frame} frustumCulled={false} castShadow receiveShadow>
        <topMetalMaterial />
        <topMetalDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <instancedMesh ref={back} args={[glass.back, undefined, sectionsOf("back").length]} frustumCulled={false} renderOrder={glassRenderOrder.back}>
        <topGlassMaterial />
      </instancedMesh>
      <instancedMesh ref={panels} args={[glass.panel, undefined, sectionsOf("panel").length]} frustumCulled={false} renderOrder={glassRenderOrder.panel}>
        <topGlassMaterial />
      </instancedMesh>
    </group>
  );
}
