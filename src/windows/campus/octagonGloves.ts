/* octagonGloves — what they fight in: a small glove with the fingers out of it. A fist in the same frame as fists.ts's (the wrist
   at 0, the knuckles down −y, the thumb's side to the front), with a pad over the back of the hand and the knuckles, and a cuff strapped round
   the wrist; the thumb and the ends of the fingers are skin. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rig } from './runner';
import { sendOnly } from './sendOnly';

const APART = 0.0215;
const THICK = 0.0128;
const KNUCKLES = 0.082;

type P = [number, number, number];
function bones(into: THREE.BufferGeometry[]) {
  return (r: number, from: P, to: P, flat = 1) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    const g = new THREE.CapsuleGeometry(r, d.length(), 5, 12);
    g.scale(1, 1, flat);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    into.push(g);
  };
}
const shade = (g: THREE.BufferGeometry, k: number) => {
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3));
  return g;
};
const merged = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map((p) => p.toNonIndexed());
  const g = mergeGeometries(flat)!;
  [...parts, ...flat].forEach((p) => p.dispose());
  return g;
};

/** What of a hand shows: the ends of the fingers, folded in under, and the thumb over them */
function skinOf(palm: 1 | -1) {
  const parts: THREE.BufferGeometry[] = [];
  const bone = bones(parts);
  const front = palm * 0.023;
  for (let i = 0; i < 4; i++) {
    const z = (1.5 - i) * APART;
    const y = -KNUCKLES + [0.004, 0, 0.004, 0.011][i];
    const r = THICK * [1, 1.04, 1, 0.9][i];
    bone(r, [front * 0.35, y - 0.001, z], [front, y - 0.002, z]);
    bone(r * 0.96, [front, y, z], [front + palm * 0.003, y + 0.035, z]);
  }
  bone(0.0138, [palm * 0.006, -0.03, 0.04], [palm * 0.028, -0.054, 0.043]);
  bone(0.0126, [palm * 0.029, -0.055, 0.042], [palm * 0.038, -0.064, 0.009]);
  return merged(parts);
}

/** The glove */
function gloveOf(palm: 1 | -1) {
  const parts: THREE.BufferGeometry[] = [];
  const bone = bones(parts);
  const back = -palm * 0.016;
  // the hand of it
  const hand = new THREE.SphereGeometry(1, 20, 14);
  hand.scale(0.031, 0.052, 0.05);
  hand.translate(0, -0.044, 0);
  parts.push(hand);
  // the pad: thick over the knuckles, thinner up the back of the hand
  bone(0.024, [back * 1.05, -KNUCKLES + 0.013, -0.028], [back * 1.05, -KNUCKLES + 0.008, 0.028], 1);
  bone(0.0205, [back * 1.1, -0.045, -0.024], [back * 1.1, -0.043, 0.026], 1);
  for (let i = 0; i < 4; i++) {
    const z = (1.5 - i) * APART;
    const y = -KNUCKLES + [0.004, 0, 0.004, 0.011][i];
    bone(THICK * 1.28, [back * 0.9, y + 0.008, z], [palm * 0.006, y - 0.0015, z]);
  }
  parts.forEach((p) => shade(p, 1));
  // the cuff, and its strap
  const cuff = new THREE.CylinderGeometry(0.0355, 0.0335, 0.062, 20, 1, false);
  cuff.scale(0.92, 1, 1.08);
  cuff.translate(0, 0.012, 0);
  parts.push(shade(cuff, 0.86));
  const strap = new THREE.CylinderGeometry(0.0372, 0.0362, 0.026, 20, 1, false);
  strap.scale(0.92, 1, 1.08);
  strap.translate(0, 0.014, 0);
  parts.push(shade(strap, 0.22));
  return merged(parts);
}

/** Two for each of as many as `most` */
export class Gloves {
  readonly root = new THREE.Group();
  private readonly skin = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  private readonly hide = new THREE.MeshStandardMaterial({ roughness: 0.42, vertexColors: true });
  private readonly sets: THREE.InstancedMesh[][];
  /** where each is (the left, then the right, of each of them), for whoever's keeping it */
  readonly at: Float32Array;
  private readonly m = new THREE.Matrix4();
  private readonly w = new THREE.Matrix4();

  constructor(readonly most: number) {
    this.at = new Float32Array(most * 2 * 16);
    this.sets = ([-1, 1] as const).map((palm) =>
      [new THREE.InstancedMesh(skinOf(palm), this.skin, most), new THREE.InstancedMesh(gloveOf(palm), this.hide, most)].map((m) => {
        m.frustumCulled = false;
        m.castShadow = m.receiveShadow = true;
        m.setColorAt(0, new THREE.Color());
        this.root.add(m);
        return m;
      }),
    );
  }

  colour(who: number, skin: THREE.Color, glove: THREE.Color) {
    for (const [s, g] of this.sets) {
      s.setColorAt(who, skin);
      g.setColorAt(who, glove);
      s.instanceColor!.needsUpdate = g.instanceColor!.needsUpdate = true;
    }
  }

  /** On the ends of somebody's arms (their rig's matrices up to date) */
  put(who: number, rig: Rig, fore: number, big: number) {
    for (const i of [0, 1]) {
      this.m.makeRotationX(-rig.wrist[i]).scale(this.v.setScalar(big)).setPosition(0, -fore, 0);
      this.m.premultiply(rig.elbow[i].matrixWorld).toArray(this.at, (who * 2 + i) * 16);
    }
  }
  private readonly v = new THREE.Vector3();

  /** As they're kept in `at` */
  show(at: Float32Array = this.at) {
    this.sets.forEach((set, i) => {
      for (const m of set) {
        for (let who = 0; who < this.most; who++) m.setMatrixAt(who, this.w.fromArray(at, (who * 2 + i) * 16));
        m.count = this.most;
        sendOnly(m, this.most);
        m.visible = true;
      }
    });
  }

  dispose() {
    for (const m of this.sets.flat()) {
      m.geometry.dispose();
      m.dispose();
    }
    this.skin.dispose();
    this.hide.dispose();
  }
}
