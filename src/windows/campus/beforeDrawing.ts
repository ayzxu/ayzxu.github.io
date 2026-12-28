/* beforeDrawing — what there is to do just before a scene's drawn, once it's
   known what it's to be seen by: which trees there are to see, and how much of the
   grass. It's called for each drawing of it, before three.js has made up its mind what's visible. */

import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import type * as THREE from 'three';

type Before = (camera: THREE.Camera) => void;

/** Being drawn again, from just where it was: it's all been done (Effects.tsx's occlusion pass) */
export const drawing = { again: false };
const doing = new WeakMap<THREE.Scene, Set<Before>>();

/** Have it done, till what's returned is called (in any order: a scene has the one hook, and they're all on it) */
export function beforeDrawing(scene: THREE.Scene, f: Before): () => void {
  let all = doing.get(scene);
  if (!all) {
    const mine = new Set<Before>();
    doing.set(scene, (all = mine));
    const was = scene.onBeforeRender;
    scene.onBeforeRender = function (renderer, sc, camera, target, material, group) {
      was.call(this, renderer, sc, camera, target, material, group);
      if (!drawing.again) for (const g of mine) g(camera);
    };
  }
  const on = all;
  on.add(f);
  return () => {
    on.delete(f);
  };
}

/** The same, for as long as a component's there */
export function useBeforeDrawing(f: Before) {
  const scene = useThree((s) => s.scene);
  const now = useRef(f);
  useEffect(() => {
    now.current = f;
  });
  useEffect(() => beforeDrawing(scene, (camera) => now.current(camera)), [scene]);
}
