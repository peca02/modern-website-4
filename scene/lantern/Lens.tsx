"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Matrix4, type Group, type InstancedMesh } from "three";
import { lensSections } from "@/lib/lighthouse/lantern";
import { store } from "@/lib/store";
import { createLensFrame } from "@/scene/lantern/lanternGeometry";
import { createLensGlass, type LensKind } from "@/scene/lantern/lensGeometry";
import { copyBehindGlass, createCopyTrigger } from "@/scene/lantern/sceneCopy";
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
 * sixths each an instance of one geometry (scene/lantern/lensGeometry.ts), arriving ring by ring. It turns on the scene
 * clock from First light (lib/light.ts, store.lens); the glass takes each panel's axis from the group's turn, and the
 * flame and the chimney, round on the axis, stay (scene/lantern/Lamp.tsx, Lantern.tsx). The section never
 * cuts it, and its glass casts no shadow; the glass is drawn in glassRenderOrder, the rings writing depth, and before
 * the panels an object that draws nothing copies the scene behind them on High (scene/lantern/sceneCopy.ts).
 */
export function Lens() {
  const [frame] = useState(createLensFrame);
  const [glass] = useState(createLensGlass);
  const [trigger] = useState(createCopyTrigger);
  const panels = useRef<InstancedMesh>(null);
  const back = useRef<InstancedMesh>(null);
  const lens = useRef<Group>(null);

  useLayoutEffect(() => {
    placeSections(panels.current, "panel");
    placeSections(back.current, "back");
  }, []);

  useFrame(() => {
    // three's turn about y by θ carries plan angle a to a − θ; the lens turns clockwise seen from above.
    if (lens.current) lens.current.rotation.y = -store.lens.angle;
  });

  return (
    <group ref={lens}>
      <mesh geometry={frame} frustumCulled={false} castShadow receiveShadow>
        <topMetalMaterial />
        <topMetalDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh geometry={trigger} frustumCulled={false} renderOrder={glassRenderOrder.copy} onBeforeRender={copyBehindGlass}>
        <meshBasicMaterial transparent colorWrite={false} depthWrite={false} depthTest={false} />
      </mesh>
      <instancedMesh ref={back} args={[glass.back, undefined, sectionsOf("back").length]} frustumCulled={false} renderOrder={glassRenderOrder.back}>
        <topGlassMaterial depthWrite />
      </instancedMesh>
      <instancedMesh ref={panels} args={[glass.panel, undefined, sectionsOf("panel").length]} frustumCulled={false} renderOrder={glassRenderOrder.panel}>
        <topGlassMaterial depthWrite />
      </instancedMesh>
    </group>
  );
}
