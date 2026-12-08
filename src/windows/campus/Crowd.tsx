/* Crowd — draws the people (crowd.ts moves them): a simple figure in
   instanced parts (legs with shoes, body, arms, hands, head with eyes, four
   hairstyles, backpacks), each in its own colours, posed every frame for
   walking, running, standing about, sitting, looking at a phone, waving,
   ducking, shaking a fist or winding up a throw. Only those in view are
   drawn. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Act, palette, people, populate, stepCrowd, type Person } from './crowd';
import type { PlayerState } from './runner';

/** People further than this aren't drawn */
const DRAW = 230;

/** Give a geometry a flat vertex colour (a multiplier on its instance colour) */
function tint(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  parts.forEach((p) => p.dispose());
  return g;
}

/* joints, for a person 1.75 m tall; +x is their left, +z ahead */
const HIP = [0.085, 0.92];
const SHOULDER = [0.205, 1.42];
const NECK = 1.47;
const CHEST = 1.19;
const HAND = -0.585;

function parts() {
  const hairCap = () => new THREE.SphereGeometry(0.113, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.53).translate(0, 0.148, -0.008);
  return {
    leg: merge([
      tint(new THREE.CapsuleGeometry(0.068, 0.74, 4, 8).translate(0, -0.438, 0), 1),
      tint(new THREE.BoxGeometry(0.105, 0.075, 0.25).translate(0, -0.85, 0.05), 0.24),
    ]),
    body: tint(new THREE.CapsuleGeometry(0.155, 0.34, 4, 12).scale(1, 1, 0.64), 1),
    arm: tint(new THREE.CapsuleGeometry(0.046, 0.48, 3, 6).translate(0, -0.27, 0), 1),
    hand: tint(new THREE.SphereGeometry(0.048, 8, 6), 1),
    head: merge([
      tint(new THREE.SphereGeometry(0.105, 16, 12).scale(0.9, 1.04, 0.98).translate(0, 0.14, 0), 1),
      tint(new THREE.CylinderGeometry(0.042, 0.05, 0.12, 8).translate(0, 0.03, 0), 1),
      tint(new THREE.SphereGeometry(0.014, 6, 4).translate(0.036, 0.155, 0.09), 0.08),
      tint(new THREE.SphereGeometry(0.014, 6, 4).translate(-0.036, 0.155, 0.09), 0.08),
    ]),
    hair: [
      tint(hairCap(), 1),
      merge([tint(hairCap(), 1), tint(new THREE.CapsuleGeometry(0.085, 0.2, 3, 8).scale(1.15, 1, 0.5).translate(0, 0.06, -0.066), 1)]),
      merge([tint(hairCap(), 1), tint(new THREE.SphereGeometry(0.048, 8, 6).translate(0, 0.25, -0.07), 1)]),
      merge([
        tint(new THREE.SphereGeometry(0.118, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.12, 1).translate(0, 0.152, -0.004), 1),
        tint(new THREE.SphereGeometry(0.03, 6, 4).translate(0, 0.29, -0.004), 1.15),
      ]),
    ],
    pack: tint(new RoundedBoxGeometry(0.3, 0.36, 0.14, 1, 0.04), 1),
  };
}

type Pose = { legL: number; legR: number; armL: [number, number]; armR: [number, number]; head: number; lean: number; drop: number; bob: number };

/** How someone stands (or sits, or walks) this frame */
function poseOf(w: Person, t: number, out: Pose): Pose {
  out.legL = out.legR = out.head = out.lean = out.drop = out.bob = 0;
  out.armL[0] = 0;
  out.armL[1] = 0.07;
  out.armR[0] = 0;
  out.armR[1] = -0.07;
  const seed = w.seed * 50;
  if (w.kind === 'sit') {
    out.legL = -1.5;
    out.legR = -1.45;
    out.armL[0] = out.armR[0] = 0.6;
    out.armL[1] = 0.32;
    out.armR[1] = -0.32;
    out.drop = -0.78;
    out.lean = -0.12;
    out.head = -0.05 + 0.08 * Math.sin(t * 0.5 + seed);
  } else if (w.pace > 0.15) {
    const run = w.pace > 2.4;
    const a = Math.min(run ? 0.9 : 0.55, 0.28 * w.pace + 0.06);
    out.legL = Math.sin(w.phase) * a;
    out.legR = -out.legL;
    out.armL[0] = -out.legL * (run ? 1.1 : 0.8);
    out.armR[0] = -out.legR * (run ? 1.1 : 0.8);
    out.bob = Math.abs(Math.cos(w.phase)) * (run ? 0.07 : 0.03);
    out.lean = run ? 0.22 : 0.04 + w.pace * 0.02;
  } else {
    // standing about: a sway, and for those in a group, talking with a hand
    out.armL[0] = 0.05 * Math.sin(t * 1.3 + seed);
    out.armR[0] = 0.05 * Math.sin(t * 1.1 + seed * 1.7);
    if (w.kind === 'stand' && Math.sin(t * 0.55 + seed) > 0.55) {
      out.armR[0] = -0.55 - 0.25 * Math.sin(t * 4 + seed);
      out.armR[1] = 0.15;
    }
    out.head = 0.05 * Math.sin(t * 0.4 + seed);
    if (w.kind === 'walk' && w.pause > 0) {
      // on the phone
      out.armR[0] = -1.2;
      out.armR[1] = 0.38;
      out.armL[0] = -0.5;
      out.armL[1] = -0.2;
      out.head = 0.42;
    }
  }
  switch (w.react) {
    case Act.Dodge:
    case Act.Stagger:
      out.armL[1] = 2.0 + 0.3 * Math.sin(t * 17);
      out.armR[1] = -(2.0 + 0.3 * Math.sin(t * 15));
      out.armL[0] = out.armR[0] = -0.2;
      if (w.hop > 0.05) {
        out.legL = 0.4;
        out.legR = -0.3;
      }
      out.head = -0.15;
      break;
    case Act.Shake:
      out.armR[0] = -2.45 + 0.25 * Math.sin(t * 22);
      out.armR[1] = 0.12;
      break;
    case Act.Wave:
      out.armR[0] = -0.15;
      out.armR[1] = -(2.55 + 0.35 * Math.sin(w.reactT * 13));
      break;
    case Act.Throw:
      out.armR[0] = w.reactT < 0.55 ? 1.5 * (w.reactT / 0.55) : -1.9;
      out.armR[1] = -0.2;
      break;
  }
  return out;
}

type Props = { player: React.RefObject<PlayerState>; walkers: number; still: boolean };

export function Crowd({ player, walkers, still }: Props) {
  const { camera } = useThree();
  const kit = useMemo(() => {
    const geos = parts();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.5 });
    const max = walkers + 110;
    const make = (geo: THREE.BufferGeometry, n: number, shadow = true) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.count = 0;
      const white = new THREE.Color(1, 1, 1);
      for (let i = 0; i < n; i++) m.setColorAt(i, white);
      return m;
    };
    return {
      geos,
      mat,
      legs: make(geos.leg, max * 2),
      body: make(geos.body, max),
      arms: make(geos.arm, max * 2),
      hands: make(geos.hand, max * 2, false),
      head: make(geos.head, max),
      hair: geos.hair.map((g) => make(g, max, false)),
      pack: make(geos.pack, max),
      max,
    };
  }, [walkers]);
  useEffect(
    () => () => {
      for (const g of [kit.geos.leg, kit.geos.body, kit.geos.arm, kit.geos.hand, kit.geos.head, kit.geos.pack, ...kit.geos.hair]) g.dispose();
      kit.mat.dispose();
    },
    [kit],
  );

  const ready = useRef(false);
  useEffect(() => {
    const s = player.current;
    if (!s) return;
    populate(walkers, s.x, s.z);
    ready.current = true;
    return () => {
      people.length = 0;
    };
  }, [walkers, player]);

  const tmp = useMemo(
    () => ({
      base: new THREE.Matrix4(),
      local: new THREE.Matrix4(),
      limb: new THREE.Matrix4(),
      hand: new THREE.Matrix4().makeTranslation(0, HAND, 0),
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(),
      v: new THREE.Vector3(),
      sc: new THREE.Vector3(),
      frustum: new THREE.Frustum(),
      pv: new THREE.Matrix4(),
      sphere: new THREE.Sphere(new THREE.Vector3(), 1.3),
      fwd: new THREE.Vector3(),
      pose: { legL: 0, legR: 0, armL: [0, 0], armR: [0, 0], head: 0, lean: 0, drop: 0, bob: 0 } as Pose,
      hairN: [0, 0, 0, 0],
    }),
    [],
  );

  useFrame(({ clock }, delta) => {
    const s = player.current;
    if (!s || !ready.current) return;
    const dt = Math.min(delta, 0.05);
    const t = still ? 0 : clock.elapsedTime;

    camera.getWorldDirection(tmp.fwd);
    const unseen = (x: number, z: number) => {
      const dx = x - camera.position.x;
      const dz = z - camera.position.z;
      return dx * tmp.fwd.x + dz * tmp.fwd.z < -8 || Math.hypot(dx, dz) > 240;
    };
    stepCrowd(dt, s, unseen);

    tmp.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    tmp.frustum.setFromProjectionMatrix(tmp.pv);
    const camX = camera.position.x;
    const camZ = camera.position.z;
    let n = 0;
    let packs = 0;
    const hairN = tmp.hairN;
    hairN.fill(0);
    const pose = tmp.pose;
    const put = (mesh: THREE.InstancedMesh, i: number, local: THREE.Matrix4, colour: THREE.Color) => {
      mesh.setMatrixAt(i, tmp.m.multiplyMatrices(tmp.base, local));
      mesh.setColorAt(i, colour);
    };
    const joint = (x: number, y: number, rx: number, rz: number) => {
      tmp.e.set(rx, 0, rz, 'XYZ');
      return tmp.limb.makeRotationFromEuler(tmp.e).setPosition(x, y, 0);
    };

    for (const w of people) {
      if (n >= kit.max) break;
      if (Math.hypot(w.x - camX, w.z - camZ) > DRAW) continue;
      tmp.sphere.center.set(w.x, w.y + 1, w.z);
      if (!tmp.frustum.intersectsSphere(tmp.sphere)) continue;
      const L = w.look;
      poseOf(w, t, pose);
      tmp.e.set(pose.lean, w.yaw + w.spin, 0, 'YXZ');
      tmp.q.setFromEuler(tmp.e);
      tmp.base.compose(tmp.v.set(w.x, w.y + w.hop + (pose.bob + pose.drop) * L.size, w.z), tmp.q, tmp.sc.setScalar(L.size));

      const pants = palette.pants[L.pants];
      const shirt = palette.shirts[L.shirt];
      const skin = palette.skins[L.skin];
      put(kit.legs, n * 2, joint(HIP[0], HIP[1], pose.legL, 0.03), pants);
      put(kit.legs, n * 2 + 1, joint(-HIP[0], HIP[1], pose.legR, -0.03), pants);
      tmp.local.makeScale(L.girth, 1, L.girth).setPosition(0, CHEST, 0);
      put(kit.body, n, tmp.local, shirt);
      const sx = SHOULDER[0] * (0.85 + 0.15 * L.girth);
      joint(sx, SHOULDER[1], pose.armL[0], pose.armL[1]);
      put(kit.arms, n * 2, tmp.limb, shirt);
      put(kit.hands, n * 2, tmp.local.multiplyMatrices(tmp.limb, tmp.hand), skin);
      joint(-sx, SHOULDER[1], pose.armR[0], pose.armR[1]);
      put(kit.arms, n * 2 + 1, tmp.limb, shirt);
      put(kit.hands, n * 2 + 1, tmp.local.multiplyMatrices(tmp.limb, tmp.hand), skin);
      joint(0, NECK, pose.head, 0);
      put(kit.head, n, tmp.limb, skin);
      const style = L.style;
      put(kit.hair[style], hairN[style]++, tmp.limb, style === 3 ? palette.shirts[L.hat] : palette.hairs[L.hair]);
      if (L.pack >= 0) {
        tmp.local.makeTranslation(0, CHEST - 0.02, -0.1 - 0.07 * L.girth);
        put(kit.pack, packs++, tmp.local, palette.packs[L.pack]);
      }
      n++;
    }
    const set = (m: THREE.InstancedMesh, count: number) => {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    };
    set(kit.legs, n * 2);
    set(kit.body, n);
    set(kit.arms, n * 2);
    set(kit.hands, n * 2);
    set(kit.head, n);
    kit.hair.forEach((m, k) => set(m, hairN[k]));
    set(kit.pack, packs);
  });

  return (
    <>
      <primitive object={kit.legs} />
      <primitive object={kit.body} />
      <primitive object={kit.arms} />
      <primitive object={kit.hands} />
      <primitive object={kit.head} />
      {kit.hair.map((m, k) => (
        <primitive key={k} object={m} />
      ))}
      <primitive object={kit.pack} />
    </>
  );
}
