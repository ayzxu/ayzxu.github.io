/* Where everything is, worked out only for what's moved (settled.ts): the same as three.js has it, whatever's done to it. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { settle } from '../settled';
import { mulberry } from './seeded';

const same = (a: THREE.Object3D, b: THREE.Object3D) => {
  const [x, y] = [a.matrixWorld.elements, b.matrixWorld.elements];
  return x.every((v, i) => Math.abs(v - y[i]) < 1e-9);
};

describe('a scene that’s settled', () => {
  it('has everything that’s to be seen just where three.js would, moved, turned, sized, hidden, shown, and passed from one to another', () => {
    const r = mulberry(4);
    const make = () => {
      const scene = new THREE.Scene();
      const all: THREE.Object3D[] = [scene];
      return { scene, all };
    };
    const ours = make();
    const theirs = make();
    settle(ours.scene);
    const both = (f: (w: typeof ours) => void) => {
      f(ours);
      f(theirs);
    };
    for (let i = 0; i < 60; i++) {
      const [at, x, y, z] = [Math.floor(r() * ours.all.length), r(), r(), r()];
      both(({ all }) => {
        const o = i % 9 === 4 ? new THREE.PerspectiveCamera() : new THREE.Group();
        o.position.set(x, y, z);
        all[at].add(o);
        all.push(o);
      });
    }
    let looked = 0;
    for (let frame = 0; frame < 300; frame++) {
      const n = Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const [i, j, what, x, y] = [1 + Math.floor(r() * 60), 1 + Math.floor(r() * 60), r(), r() * 4 - 2, r() * 6];
        both(({ all }) => {
          const o = all[i];
          if (what < 0.3) o.position.x = x;
          else if (what < 0.5) o.rotation.y = y;
          else if (what < 0.6) o.scale.setScalar(1 + x / 4);
          else if (what < 0.8) o.visible = !o.visible;
          else if (what < 0.9) {
            // (and somebody works out a bit of it for themselves, part way through a frame)
            o.rotation.x = y;
            o.updateWorldMatrix(true, false);
          } else {
            let up: THREE.Object3D | null = all[j];
            while (up && up !== o) up = up.parent;
            if (!up) all[j].add(o);
          }
        });
      }
      both(({ scene }) => scene.updateMatrixWorld());
      ours.all.forEach((o, i) => {
        let seen: THREE.Object3D | null = o;
        while (seen && seen.visible) seen = seen.parent;
        if (seen) return;
        looked++;
        expect(same(o, theirs.all[i]), `frame ${frame}, ${i}`).toBe(true);
      });
    }
    expect(looked).toBeGreaterThan(2000);
  });

  it('is as it was, once it’s let go of', () => {
    const scene = new THREE.Scene();
    const undo = settle(scene);
    expect(scene.updateMatrixWorld).not.toBe(THREE.Object3D.prototype.updateMatrixWorld);
    undo();
    expect(scene.updateMatrixWorld).toBe(THREE.Object3D.prototype.updateMatrixWorld);
  });
});
