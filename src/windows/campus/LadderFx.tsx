/* LadderFx — going up through somebody (ladder.ts), as it's seen: a puff of air,
   pushed out flat from under your feet where each one was kicked off from, and gone again.
   (The streak behind the foot, and the star where it lands, are BrawlFx.tsx's, as they are for anything else.) */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MARKED, MARKS, ladder } from './ladder';

/** One soft ring */
function puffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const soft = g.createRadialGradient(size / 2, size / 2, size * 0.24, size / 2, size / 2, size / 2);
  soft.addColorStop(0, 'rgba(255,255,255,0)');
  soft.addColorStop(0.7, 'rgba(255,255,255,0.7)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function LadderFx() {
  const fx = useMemo(() => {
    const root = new THREE.Group();
    const map = puffTexture();
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const puffs = Array.from({ length: MARKS }, () => {
      const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false;
      m.renderOrder = 3;
      m.userData.noAO = true;
      root.add(m);
      return m;
    });
    return { root, map, flat, puffs };
  }, []);
  useEffect(
    () => () => {
      fx.map.dispose();
      fx.flat.dispose();
      for (const p of fx.puffs) (p.material as THREE.Material).dispose();
    },
    [fx],
  );

  useFrame(() => {
    fx.puffs.forEach((p, i) => {
      const m = ladder.marks[i];
      p.visible = !!m;
      if (!m) return;
      const k = m.t / MARKED;
      p.position.set(m.x, m.y, m.z);
      p.scale.setScalar(0.5 + 1.3 * (1 - (1 - k) ** 3));
      (p.material as THREE.MeshBasicMaterial).opacity = 0.5 * Math.max(0, 1 - k) ** 1.3;
    });
  });
  return <primitive object={fx.root} />;
}
