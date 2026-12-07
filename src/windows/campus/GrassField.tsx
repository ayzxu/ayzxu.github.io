/* GrassField — the blades of grass (grass.ts), centred a little ahead of
   the camera so the lawn you're looking at is the one that's full. The wind
   stops when reduced motion is asked for. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createGrass } from './grass';

type Props = { count: number; still: boolean };

const forward = new THREE.Vector3();

export default function GrassField({ count, still }: Props) {
  const grass = useMemo(
    () => createGrass(count, { base: new THREE.Color('#4d7a30'), tip: new THREE.Color('#8aab4f') }),
    [count],
  );
  useEffect(() => () => grass.dispose(), [grass]);

  useFrame(({ camera, clock }) => {
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    grass.update(still ? 0 : clock.elapsedTime, camera.position.x + forward.x * 9, camera.position.z + forward.z * 9);
  });

  return <primitive object={grass.mesh} />;
}
