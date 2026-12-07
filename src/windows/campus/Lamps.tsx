/* Lamps — lamp posts along the footpaths: black posts with lantern heads by
   day; after dark the lanterns glow (bloom does the rest) and each throws a
   warm pool of light on the path. The pools are painted on, not lit, so a
   thousand of them cost next to nothing. */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAMPS, groundAt } from './world';
import type { Lighting } from './sky';
import type { PlayerState } from './player';

type Props = { light: React.RefObject<Lighting>; modern: boolean; player: React.RefObject<PlayerState> };

/** Real lights in the lamps nearest the runner, so after dark they light
    the runner and the path around them; the rest are painted pools */
const LIT = 4;

function poolTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function Lamps({ light, modern, player }: Props) {
  const posts = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const pools = useRef<THREE.InstancedMesh>(null);
  const bulbs = useRef<(THREE.PointLight | null)[]>([]);
  const since = useRef(1);

  const parts = useMemo(() => {
    const pole = new THREE.CylinderGeometry(0.05, 0.075, 4, 8);
    pole.translate(0, 2, 0);
    const base = new THREE.CylinderGeometry(0.12, 0.14, 0.5, 8);
    base.translate(0, 0.25, 0);
    const cap = new THREE.ConeGeometry(0.24, 0.2, 8);
    cap.translate(0, 4.5, 0);
    const collar = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8);
    collar.translate(0, 4.02, 0);
    const metal = mergeGeometries([pole, base, cap, collar].map((g) => g.toNonIndexed()));
    [pole, base, cap, collar].forEach((g) => g.dispose());
    const lantern = new THREE.CylinderGeometry(0.17, 0.11, 0.38, 8);
    lantern.translate(0, 4.27, 0);
    const pool = new THREE.PlaneGeometry(11, 11);
    pool.rotateX(-Math.PI / 2);
    const map = poolTexture();
    return {
      metal,
      lantern,
      pool,
      map,
      metalMat: new THREE.MeshStandardMaterial({ color: '#1d1f22', roughness: 0.45, metalness: 0.6 }),
      glassMat: new THREE.MeshStandardMaterial({ color: '#efe4cf', roughness: 0.2, emissive: '#ffc27a', emissiveIntensity: 0 }),
      poolMat: new THREE.MeshBasicMaterial({
        map,
        color: '#ffb766',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        fog: true,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      parts.metal.dispose();
      parts.lantern.dispose();
      parts.pool.dispose();
      parts.map.dispose();
      parts.metalMat.dispose();
      parts.glassMat.dispose();
      parts.poolMat.dispose();
    },
    [parts],
  );

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    LAMPS.forEach(([x, z], i) => {
      const g = groundAt(x, z);
      m.makeTranslation(x, g, z);
      posts.current!.setMatrixAt(i, m);
      glass.current!.setMatrixAt(i, m);
      m.makeTranslation(x, g + 0.32, z);
      pools.current!.setMatrixAt(i, m);
    });
    for (const r of [posts, glass, pools]) {
      r.current!.instanceMatrix.needsUpdate = true;
      r.current!.computeBoundingSphere();
    }
  }, []);

  useFrame((_, delta) => {
    const night = modern ? (light.current?.night ?? 0) : 0;
    parts.glassMat.emissiveIntensity = night * 9;
    parts.poolMat.opacity = night * 0.6;
    pools.current!.visible = night > 0.03;

    // twice a second, move the real lights to the lamps nearest the runner
    since.current += delta;
    const s = player.current;
    if (since.current > 0.5 && s) {
      since.current = 0;
      const near = LAMPS.map(([x, z], i) => [(x - s.x) ** 2 + (z - s.z) ** 2, i]).sort((a, b) => a[0] - b[0]);
      bulbs.current.forEach((b, k) => {
        if (!b) return;
        const [x, z] = LAMPS[near[k]?.[1] ?? 0] ?? [0, 0];
        b.position.set(x, groundAt(x, z) + 4.1, z);
      });
    }
    // (always present, dark by day: adding lights later would recompile every material)
    bulbs.current.forEach((b) => {
      if (b) b.intensity = night * 60;
    });
  });

  return (
    <>
      {Array.from({ length: LIT }, (_, k) => (
        <pointLight
          key={k}
          ref={(el) => {
            bulbs.current[k] = el;
          }}
          color="#ffb873"
          distance={22}
          decay={2}
          intensity={0}
        />
      ))}
      <instancedMesh ref={posts} args={[parts.metal, parts.metalMat, LAMPS.length]} castShadow />
      <instancedMesh ref={glass} args={[parts.lantern, parts.glassMat, LAMPS.length]} />
      <instancedMesh
        ref={pools}
        args={[parts.pool, parts.poolMat, LAMPS.length]}
        renderOrder={2}
        userData={{ noAO: true }}
      />
    </>
  );
}
