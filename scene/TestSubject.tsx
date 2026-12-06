"use client";

import { palette } from "@/lib/palette";

/** Phase 0 stand-in for the tower: a granite cylinder; the reef replaces it in phase 1, step 5. */
export function TestSubject() {
  return (
    <mesh position={[0, 6.9, 0]}>
      <cylinderGeometry args={[1, 1.4, 7, 64, 1]} />
      <meshStandardMaterial color={palette.granite} roughness={0.85} metalness={0} />
    </mesh>
  );
}
