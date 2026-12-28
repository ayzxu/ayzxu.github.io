/* vest — a basketball vest to put on somebody (kits.ts paints it). There are no
   bodies baked in one, so it's made out of the T-shirt: where the armholes are
   is drawn on it (`cut`: how far out past the edge of one each corner is, m),
   and what's past them is their shoulders, and the arms out of it. The sleeves
   are taken in from standing out round the arm to being it, and go wherever it
   goes.

   (It used to be only painted, by how far out from the middle of them
   somewhere was. With an arm down at their side that's near enough. As it went
   up, all of the sleeve's underneath was still the vest's: a torn ring of
   it, with a white edge, hung round the arm.) */

import * as THREE from 'three';
import { around, carried, Joint, onArm, type HumanModel } from './humans';

/** The armpit's this far under the joint of the shoulder (m) */
const PIT = 0.064;
/** Past half of it going with the arm, it's the arm (the underneath of it, up into the armpit): and that far out, by how much of it does (m) */
const GOES = 0.05;
/** The hem's lower on the inside than the outside: it's looked for in this many parts of the way round */
const ROUND = 16;
/** An arm, where there's no telling how thick (m); how far off it what was a sleeve is, coming down it; and how far under its skin the
    very end of it goes, for there to be no seeing in */
const ARM = 0.038;
const FLUSH = 0.001;
const UNDER = 0.003;

const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/** How far across the edge of an armhole is, `u` of the way up it (0 the armpit … 1 over the shoulder): from the joint (m, + further out) */
export const armhole = (u: number) => 0.004 * (1 - u) - 0.016 * u - 0.07 * u * (1 - u);

function cutOut(g: THREE.BufferGeometry, [sx, sy]: readonly [number, number, number]): THREE.BufferGeometry {
  const out = g.clone();
  const pos = out.getAttribute('position').array;
  const part = out.getAttribute('partId').array;
  const bones = out.getAttribute('boneIndex').array;
  const weights = out.getAttribute('boneWeight').array;
  const cut = new Float32Array(part.length).fill(-1);
  const pit = sy - PIT;
  let top = -Infinity;
  for (let i = 0; i < part.length; i++) if (part[i] === 2 && Math.abs(Math.abs(pos[3 * i]) - sx) < 0.03) top = Math.max(top, pos[3 * i + 1]);
  for (const side of [1, -1]) {
    const upper = side > 0 ? Joint.UpperL : Joint.UpperR;
    const goes = (i: number) => carried(out, i, (b) => b >= Joint.UpperL);
    let hem = Infinity;
    for (let i = 0; i < part.length; i++) {
      if (part[i] !== 2 || pos[3 * i] * side <= 0) continue;
      const [x, y] = [pos[3 * i] * side, pos[3 * i + 1]];
      const arm = goes(i) - 0.5;
      const past = y > pit ? x - sx - armhole(Math.min(1, (y - pit) / (top - pit))) : -Infinity;
      cut[i] = Math.max(past, arm * GOES);
      if (arm > 0) hem = Math.min(hem, y);
    }
    if (!(hem < pit)) continue;
    // (the arm itself, where it comes out from under the hem)
    const { mx, mz, far } = around(out, (i) => part[i] === 0 && pos[3 * i] * side > 0 && onArm(out, i), false, hem - 0.05, hem - 0.05, hem + 0.09);
    const way = (i: number) => Math.floor((Math.atan2(pos[3 * i + 2] - mz, pos[3 * i] - mx) / (Math.PI * 2) + 1) * ROUND) % ROUND;
    const hems = new Float32Array(ROUND).fill(Infinity);
    for (let i = 0; i < part.length; i++) if (part[i] === 2 && pos[3 * i] * side > 0 && goes(i) > 0.5) hems[way(i)] = Math.min(hems[way(i)], pos[3 * i + 1]);
    const ends = Array.from(hems, (h, k) => Math.min(h, (hems[(k + 1) % ROUND] + hems[(k + ROUND - 1) % ROUND]) / 2, sy - 0.05));
    for (let i = 0; i < part.length; i++) {
      if (cut[i] <= 0 || part[i] !== 2 || pos[3 * i] * side <= 0) continue;
      const [x, y, z] = [pos[3 * i] - mx, pos[3 * i + 1], pos[3 * i + 2] - mz];
      const r = Math.hypot(x, z);
      if (r > 1e-3 && y < sy) {
        const end = ends[way(i)];
        const arm = far(x / r, z / r, end - 0.01);
        const to = (arm > 0 ? arm : ARM) + FLUSH - UNDER * smooth((end + 0.014 - y) / 0.01);
        const k = (Math.max(0, r - to) / r) * smooth((sy - y) / (sy - end - 0.012));
        pos[3 * i] -= x * k;
        pos[3 * i + 2] -= z * k;
      }
      // (and all of it with the arm, but for how it runs into the shoulder)
      const had = goes(i);
      const to = had + (1 - had) * Math.max(smooth((sy - y) / PIT) * smooth(cut[i] / 0.03), smooth((ends[way(i)] + 0.05 - y) / 0.035));
      let at = 0;
      for (let k = 0; k < 4; k++) if (weights[4 * i + k] < weights[4 * i + at]) at = k;
      for (let k = 0; k < 4; k++) if (bones[4 * i + k] === upper && weights[4 * i + k] > 0) at = k;
      const was = bones[4 * i + at] === upper ? weights[4 * i + at] : 0;
      const rest = 1 - was;
      const mine = Math.min(1, was + Math.max(0, to - had));
      for (let k = 0; k < 4; k++) weights[4 * i + k] = k === at ? mine : rest > 1e-6 ? (weights[4 * i + k] / rest) * (1 - mine) : 0;
      bones[4 * i + at] = upper;
      const sum = weights[4 * i] + weights[4 * i + 1] + weights[4 * i + 2] + weights[4 * i + 3];
      for (let k = 0; k < 4; k++) weights[4 * i + k] /= sum;
    }
  }
  out.setAttribute('cut', new THREE.BufferAttribute(cut, 1));
  out.boundingSphere = g.boundingSphere;
  return out;
}

const made = new WeakMap<HumanModel, HumanModel>();
/** Somebody who's in a T-shirt, in a vest */
export function inVest(m: HumanModel): HumanModel {
  let v = made.get(m);
  if (!v) made.set(m, (v = { ...m, lods: m.lods.map((g) => cutOut(g, m.skeleton.shoulder)) }));
  return v;
}
