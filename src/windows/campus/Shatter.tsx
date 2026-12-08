/* Shatter — what's left when you plough into a tree, a lamp post or the
   Fence: it bursts into flat-shaded shards (bark and leaves, metal and
   glass, paint) that fly off the way you were going, tumble, bounce and
   settle on the ground, then shrink away. Also keeps the clock that puts
   things back after a while (world.ts tickDamage). */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FENCE_PIECES, LAMPS, TREES, damage, groundAt, tickDamage, trunkRadius, type Smash } from './world';
import { leafColour } from './materials';
import type { PlayerState } from './runner';

const SHARDS = 1100;
const GRAVITY = 15;

/** A chunky irregular triangle, a little thick, for every shard */
function shardGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape([new THREE.Vector2(0, 0.62), new THREE.Vector2(-0.56, -0.34), new THREE.Vector2(0.6, -0.28)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

type Props = { player: React.RefObject<PlayerState>; modern: boolean; fenceColour: string };

export function Shatter({ player, modern, fenceColour }: Props) {
  const kit = useMemo(() => {
    const geo = shardGeometry();
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.75, metalness: 0.05 });
    const mesh = new THREE.InstancedMesh(geo, mat, SHARDS);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < SHARDS; i++) {
      mesh.setMatrixAt(i, zero);
      mesh.setColorAt(i, white);
    }
    return {
      geo,
      mat,
      mesh,
      pos: new Float32Array(SHARDS * 3),
      vel: new Float32Array(SHARDS * 3),
      rot: new Float32Array(SHARDS * 3),
      spin: new Float32Array(SHARDS * 3),
      size: new Float32Array(SHARDS * 3),
      life: new Float32Array(SHARDS),
      rest: new Uint8Array(SHARDS),
      next: 0,
      live: 0,
    };
  }, []);
  useEffect(
    () => () => {
      kit.geo.dispose();
      kit.mat.dispose();
    },
    [kit],
  );

  const tmp = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(),
      v: new THREE.Vector3(),
      s: new THREE.Vector3(),
      c: new THREE.Color(),
      bark: new THREE.Color('#4b3d31'),
      metal: new THREE.Color('#25282c'),
      glass: new THREE.Color('#efe4cf'),
    }),
    [],
  );

  useFrame(({ clock }, delta) => {
    const s = player.current;
    const dt = Math.min(delta, 0.05);
    tickDamage(clock.elapsedTime, s ? (s.mode === 'ride' ? s.ride.x : s.x) : 0, s ? (s.mode === 'ride' ? s.ride.z : s.z) : 0);

    /* new smashes */
    const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, colour: THREE.Color, life: number) => {
      const i = kit.next;
      kit.next = (kit.next + 1) % SHARDS;
      kit.pos.set([x, y, z], i * 3);
      kit.vel.set([vx, vy, vz], i * 3);
      kit.rot.set([Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3], i * 3);
      kit.spin.set([(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16], i * 3);
      // irregular: stretched one way or another, thicker or thinner
      kit.size.set([size * (0.6 + Math.random() * 0.8), size * (0.6 + Math.random() * 0.8), size * (0.5 + Math.random() * 0.7)], i * 3);
      kit.life[i] = life;
      kit.rest[i] = 0;
      kit.mesh.setColorAt(i, colour);
      kit.live = SHARDS;
    };
    const burst = (e: Smash, cx: number, cy: number, cz: number, n: number, spread: [number, number, number], size: [number, number], colour: (k: number) => THREE.Color, out = 4) => {
      const speed = Math.hypot(e.vx, e.vz) || 1;
      const ux = e.vx / speed;
      const uz = e.vz / speed;
      for (let k = 0; k < n; k++) {
        const x = cx + (Math.random() * 2 - 1) * spread[0];
        const y = cy + (Math.random() * 2 - 1) * spread[1];
        const z = cz + (Math.random() * 2 - 1) * spread[2];
        const ox = x - cx;
        const oz = z - cz;
        const ol = Math.hypot(ox, oz) || 1;
        const push = speed * (0.25 + Math.random() * 0.45);
        const fling = 1 + Math.random() * out;
        emit(
          x,
          y,
          z,
          ux * push + (ox / ol) * fling + (Math.random() - 0.5) * 2,
          1.5 + Math.random() * 5.5,
          uz * push + (oz / ol) * fling + (Math.random() - 0.5) * 2,
          size[0] + Math.random() * (size[1] - size[0]),
          colour(k),
          5 + Math.random() * 3,
        );
      }
    };
    for (const e of damage.events) {
      if (e.kind === 'tree') {
        const [x, z, sc] = TREES[e.id];
        const g = groundAt(x, z);
        const leaf = tmp.c.set(leafColour(e.id, modern)).clone();
        const r = trunkRadius(sc);
        burst(e, x, g + 1.75 * sc, z, 26, [r, 1.7 * sc, r], [0.14 * sc, 0.34 * sc], () => tmp.bark, 2.5);
        burst(e, x, g + 5.4 * sc, z, 70, [2.1 * sc, 1.6 * sc, 2.1 * sc], [0.3 * sc, 0.72 * sc], (k) => (k % 5 ? leaf : leaf.clone().multiplyScalar(0.8)), 4.5);
      } else if (e.kind === 'lamp') {
        const [x, z] = LAMPS[e.id];
        const g = groundAt(x, z);
        burst(e, x, g + 2.3, z, 20, [0.08, 2.2, 0.08], [0.1, 0.22], () => tmp.metal, 2);
        burst(e, x, g + 4.3, z, 12, [0.18, 0.2, 0.18], [0.07, 0.16], () => tmp.glass, 3.5);
      } else {
        const [ax, az, bx, bz] = FENCE_PIECES[e.id];
        const paint = new THREE.Color(fenceColour);
        // the many coats of paint underneath show at the broken edges
        const coats = ['#f2c14e', '#3f8efc', '#e94f37', '#7bc96f', '#ffffff', '#a05cd6'].map((c) => new THREE.Color(c));
        const cx = (ax + bx) / 2;
        const cz = (az + bz) / 2;
        const half = Math.hypot(bx - ax, bz - az) / 2;
        burst(e, cx, groundAt(cx, cz) + 0.8, cz, 48, [half * 0.7 + 0.2, 0.75, half * 0.7 + 0.2], [0.16, 0.42], (k) => (k % 4 ? paint : coats[k % coats.length]), 3);
      }
    }
    if (damage.events.length) {
      damage.events.length = 0;
      kit.mesh.instanceColor!.needsUpdate = true;
    }

    /* the shards in flight, and settling */
    if (!kit.live) return;
    let live = 0;
    for (let i = 0; i < SHARDS; i++) {
      if (kit.life[i] <= 0) continue;
      kit.life[i] -= dt;
      const k = i * 3;
      if (kit.life[i] <= 0) {
        kit.mesh.setMatrixAt(i, tmp.m.makeScale(0, 0, 0));
        continue;
      }
      live++;
      if (!kit.rest[i]) {
        kit.vel[k + 1] -= GRAVITY * dt;
        kit.pos[k] += kit.vel[k] * dt;
        kit.pos[k + 1] += kit.vel[k + 1] * dt;
        kit.pos[k + 2] += kit.vel[k + 2] * dt;
        kit.rot[k] += kit.spin[k] * dt;
        kit.rot[k + 1] += kit.spin[k + 1] * dt;
        kit.rot[k + 2] += kit.spin[k + 2] * dt;
        const floor = groundAt(kit.pos[k], kit.pos[k + 2]) + 0.05 + kit.size[k + 2] * 0.06;
        if (kit.pos[k + 1] < floor) {
          kit.pos[k + 1] = floor;
          kit.vel[k + 1] = Math.abs(kit.vel[k + 1]) * 0.32;
          kit.vel[k] *= 0.55;
          kit.vel[k + 2] *= 0.55;
          kit.spin[k] *= 0.5;
          kit.spin[k + 1] *= 0.5;
          kit.spin[k + 2] *= 0.5;
          if (kit.vel[k + 1] < 0.7 && Math.hypot(kit.vel[k], kit.vel[k + 2]) < 0.4) {
            // lying flat on the ground now
            kit.rest[i] = 1;
            kit.rot[k] = Math.PI / 2 + (Math.random() - 0.5) * 0.3;
            kit.rot[k + 2] = (Math.random() - 0.5) * 0.3;
          }
        }
      }
      const fade = Math.min(1, kit.life[i] / 0.9);
      tmp.e.set(kit.rot[k], kit.rot[k + 1], kit.rot[k + 2]);
      tmp.q.setFromEuler(tmp.e);
      tmp.m.compose(
        tmp.v.set(kit.pos[k], kit.pos[k + 1], kit.pos[k + 2]),
        tmp.q,
        tmp.s.set(kit.size[k] * fade, kit.size[k + 1] * fade, kit.size[k + 2] * fade),
      );
      kit.mesh.setMatrixAt(i, tmp.m);
    }
    kit.live = live;
    kit.mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={kit.mesh} />;
}
