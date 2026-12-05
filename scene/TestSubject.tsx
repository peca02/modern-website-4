"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { SRGBColorSpace, type MeshBasicMaterial } from "three";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";

/** Phase 0 stand-in for the tower: a granite cylinder on a plane in the horizon colour. */
export function TestSubject() {
  const ground = useRef<MeshBasicMaterial>(null);

  useFrame(() => {
    const [r, g, b] = store.page.colour;
    ground.current?.color.setRGB(r, g, b, SRGBColorSpace);
  });

  return (
    <group>
      <mesh position={[0, 3.5, 0]}>
        <cylinderGeometry args={[1, 1.4, 7, 64, 1]} />
        <meshStandardMaterial color={palette.granite} roughness={0.85} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4000, 4000]} />
        <meshBasicMaterial ref={ground} color={palette.seaFog} toneMapped={false} />
      </mesh>
    </group>
  );
}
