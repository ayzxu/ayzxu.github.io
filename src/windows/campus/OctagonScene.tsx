/* OctagonScene — the cage on the lawn in front of the College of Fine Arts (octagon.ts says where), what stands over it, and
   everybody round it when there's a fight. */

import type { Lighting } from './graphics';
import { CAGE } from './octagon';

export function Octagon(_: { light: React.RefObject<Lighting>; modern: boolean; /** 0 … 1: how much of a crowd there's room for */ full: number; still: boolean }) {
  return (
    <group position={[CAGE.x, CAGE.y, CAGE.z]} rotation-y={CAGE.yaw}>
      <mesh position-y={-0.6} rotation-y={Math.PI / 8} receiveShadow>
        <cylinderGeometry args={[6.2, 6.2, 1.2, 8]} />
        <meshStandardMaterial color="#c9ccd2" />
      </mesh>
    </group>
  );
}
