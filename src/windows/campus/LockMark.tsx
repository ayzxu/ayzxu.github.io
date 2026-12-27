/* LockMark — a small mark over the head of whoever you're after (lock.ts),
   seen from behind you: it drops onto them as you pick them, goes with them
   wherever they're knocked, and fades once you've left them alone. (In your own
   eyes there's none: they're who you're looking at.) */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getCampusGraphics } from './graphics';
import { lock } from './lock';
import { sim } from './sim';

function markTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(24, 34);
  g.lineTo(64, 56);
  g.lineTo(104, 34);
  g.lineTo(64, 102);
  g.closePath();
  g.lineWidth = 16;
  g.strokeStyle = 'rgba(20,16,10,0.75)';
  g.stroke();
  g.fillStyle = '#ffcf3a';
  g.fill();
  return new THREE.CanvasTexture(canvas);
}

const at = new THREE.Vector3();

export function LockMark() {
  const { camera } = useThree();
  const mark = useMemo(() => {
    const map = markTexture();
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    sprite.renderOrder = 5;
    sprite.visible = false;
    sprite.userData.noAO = true;
    return sprite;
  }, []);
  useEffect(
    () => () => {
      mark.material.map!.dispose();
      mark.material.dispose();
    },
    [mark],
  );
  // (after everyone's been moved)
  useFrame(() => {
    const w = lock.on;
    const there = w && getCampusGraphics().view !== 'eyes' ? Math.min(1, lock.fresh / 0.12) * Math.min(1, Math.max(0, (1.9 - lock.since) / 0.5)) : 0;
    mark.visible = there > 0.01;
    if (!w || !mark.visible) return;
    const landing = 1 - Math.min(1, lock.fresh / 0.22);
    const high = w.limp ? w.y + w.hop + 0.95 : w.y + w.hop + (w.kind === 'sit' ? 1.45 * w.look.size : (w.neck ?? 1.47 * w.look.size) + 0.5 * w.look.size);
    at.set(w.x, high + 0.5 * landing * landing + 0.03 * Math.sin(sim.time * 5), w.z);
    mark.position.copy(at);
    // (no smaller than you can see, far off)
    mark.scale.setScalar(0.36 * Math.max(1, camera.position.distanceTo(at) / 6) * (1 + 0.8 * landing));
    mark.material.opacity = there;
  });
  return <primitive object={mark} />;
}
