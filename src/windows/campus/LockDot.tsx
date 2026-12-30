/* LockDot — the dot on whoever the view's locked on to (lockOn.ts): on their
   chest, the same size however far off they are, and through whatever's in the
   way. White with a dark ring, so it's there on a white shirt and in the 1984
   look alike. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { aimAt, lock } from './lockOn';

/** How big it is, as a share of the view's height */
const SIZE = 0.034;

function dot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0, 0, 0, 0.75)';
  g.fill();
  g.beginPath();
  g.arc(32, 32, 17, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function LockDot() {
  const sprite = useMemo(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
    s.scale.setScalar(SIZE);
    s.renderOrder = 50;
    s.visible = false;
    s.userData.noAO = true;
    return s;
  }, []);
  useEffect(
    () => () => {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    },
    [sprite],
  );
  useFrame(() => {
    const w = lock.on;
    sprite.visible = !!w;
    if (w) sprite.position.set(w.x, aimAt(w), w.z);
  });
  return <primitive object={sprite} />;
}
