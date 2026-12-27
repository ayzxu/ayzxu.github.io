/* RushFx — the flurry (brawl.ts RUSH), seen from outside: your arm left there in
   the air for a moment after each one, and a couple more that were never
   there, all going to the same place. The longer it's been going, the more of them
   there are and the hotter they get. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ARM, BLOWS, brawl } from './brawl';
import { sim } from './sim';
import { yourself } from './yourself';

const GHOSTS = 22;
/** How long one's there (s) */
const STAYS = 0.17;
const HEAT = ['#ffffff', '#ffe9a8', '#ffc23d', '#ff7a2b', '#ff3f6e'].map((c) => new THREE.Color(c));
const Y = new THREE.Vector3(0, 1, 0);

export function RushFx() {
  const fx = useMemo(() => {
    const root = new THREE.Group();
    // (a bit of an arm, from the origin along +y, a metre of it; and a fist)
    const bone = new THREE.CapsuleGeometry(0.05, 0.9, 3, 10).translate(0, 0.5, 0);
    const knot = new THREE.IcosahedronGeometry(0.075, 2);
    const ghosts = Array.from({ length: GHOSTS }, () => {
      const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      const [upper, fore, fist] = [new THREE.Mesh(bone, m), new THREE.Mesh(bone, m), new THREE.Mesh(knot, m)];
      const g = new THREE.Group();
      g.add(upper, fore, fist);
      g.visible = false;
      g.traverse((o) => {
        o.frustumCulled = false;
        o.renderOrder = 4;
        o.userData.noAO = true;
      });
      root.add(g);
      return { g, m, upper, fore, fist, age: 9, much: 0 };
    });
    return { root, bone, knot, ghosts, next: 0, n: -1, colour: new THREE.Color() };
  }, []);
  useEffect(
    () => () => {
      fx.bone.dispose();
      fx.knot.dispose();
      for (const g of fx.ghosts) g.m.dispose();
    },
    [fx],
  );
  const tmp = useMemo(() => [0, 1, 2, 3].map(() => new THREE.Vector3()), []);

  useFrame((_, delta) => {
    if (sim.paused) return;
    const dt = Math.min(delta, 0.05) * sim.rate;
    const { on, blow, t, n, rush, real } = brawl;
    const rig = yourself.rig;
    const i = ARM[blow];
    // as each one's all the way out
    if (on && rush > 2 && !real && rig && i !== undefined && n !== fx.n && t >= BLOWS[blow].hit[0]) {
      fx.n = n;
      const hot = Math.min(1, rush / 60);
      const at = hot * (HEAT.length - 1);
      fx.colour.copy(HEAT[Math.floor(at)]).lerp(HEAT[Math.min(HEAT.length - 1, Math.floor(at) + 1)], at % 1);
      const [a, b, c, d] = tmp;
      rig.root.updateMatrixWorld(true);
      rig.shoulder[i].getWorldPosition(a);
      rig.elbow[i].getWorldPosition(b);
      rig.hands[i].getWorldPosition(c);
      const lay = (m: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) => {
        d.copy(to).sub(from);
        const l = d.length() || 1e-3;
        m.position.copy(from);
        m.quaternion.setFromUnitVectors(Y, d.divideScalar(l));
        m.scale.set(1, l, 1);
      };
      const more = rush < 6 ? 0 : rush < 24 ? 1 : 2;
      const far = c.distanceTo(a);
      for (let k = 0; k <= more; k++) {
        const g = fx.ghosts[fx.next];
        fx.next = (fx.next + 1) % GHOSTS;
        // (the ones that never were: from the same shoulder, to a bit off to the side)
        const [ox, oy, oz] = k ? [0, 0, 0].map(() => (Math.random() - 0.5) * 0.42) : [0, 0, 0];
        const to = c.clone().add(d.set(ox, oy * 1.2, oz));
        const elbow = k ? a.clone().lerp(to, 0.5).add(d.set(0, -0.03 - 0.05 * Math.random(), 0)) : b;
        lay(g.upper, a, elbow);
        lay(g.fore, elbow, to);
        g.fist.position.copy(to);
        g.age = k * 0.02;
        g.much = (k ? 0.5 : 0.62) * Math.min(1, 0.4 + rush / 20) * Math.min(1, far / 0.45);
        g.m.color.copy(fx.colour);
      }
    }
    for (const g of fx.ghosts) {
      g.age += dt;
      const k = g.age / STAYS;
      g.g.visible = k < 1;
      if (g.g.visible) g.m.opacity = g.much * (1 - k) ** 1.3;
    }
  });
  return <primitive object={fx.root} />;
}
