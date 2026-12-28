/* octagonStrip — a body stripped to fight, out of one that's dressed. There aren't any baked that way, so it's made from somebody in a T-shirt
   and jeans (or, for a woman, a sports top and leggings): the cloth's drawn in to where they are under it, the waist in and the arms filled
   out, the legs bare from the middle of the thigh down, and what was a shoe is a foot. humans.ts paints what's skin and what's trunks
   (kits.ts's fight kit), by the same heights as here. */

import * as THREE from 'three';
import { around, carried, Joint, type HumanModel } from './humans';
import { inVest } from './vest';

/** Where the trunks stop, over the sole (m): halfway down the thigh, for each build (humans.ts has them in its shader) */
export const HEM = { m: 0.685, f: 0.6 };

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Along a line of [at, value] */
function along(line: [number, number][], x: number): number {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    if (x > line[i][0]) continue;
    const [a, b] = [line[i - 1], line[i]];
    const k = (x - a[0]) / (b[0] - a[0]);
    return lerp(a[1], b[1], k * k * (3 - 2 * k));
  }
  return line[line.length - 1][1];
}

/** A bare leg: how far down it (1 the hip … 0 the ankle), how thick it is across, front to back, and where the middle of that is (m) */
const LEG_X: [number, number][] = [[0, 0.036], [0.08, 0.035], [0.24, 0.043], [0.4, 0.057], [0.5, 0.059], [0.56, 0.057], [0.63, 0.064], [0.72, 0.077], [0.84, 0.09], [1, 0.098]];
const LEG_Z: [number, number][] = [[0, 0.042], [0.08, 0.041], [0.24, 0.049], [0.4, 0.062], [0.5, 0.062], [0.56, 0.063], [0.63, 0.07], [0.72, 0.082], [0.84, 0.094], [1, 0.1]];
const LEG_C: [number, number][] = [[0, -0.008], [0.24, -0.014], [0.42, -0.017], [0.55, 0.002], [0.7, 0.012], [1, 0.012]];
/** An arm, filled out: how far down from the shoulder (m), and how much */
const ARM: [number, number][] = [[0, 1.02], [0.06, 1.08], [0.14, 1.2], [0.22, 1.1], [0.27, 1.08], [0.34, 1.22], [0.42, 1.08], [0.52, 1]];

/** A man's trunk, front and back and side to side: heights as parts of the way from the hips to the shoulders */
const WAIST: [number, number][] = [[-0.1, 0.98], [0.1, 0.94], [0.3, 0.9], [0.5, 0.97], [0.75, 1.05], [0.95, 1.03], [1.1, 1]];
const FRONT: [number, number][] = [[-0.05, 0.82], [0.12, 0.7], [0.32, 0.66], [0.5, 0.74], [0.66, 0.88], [0.8, 0.97], [0.95, 1], [1.1, 1]];
const REAR: [number, number][] = [[-0.05, 0.95], [0.2, 0.9], [0.5, 0.98], [0.75, 1.06], [1, 1]];

/** Where cloth ended on bare skin there's an edge: round the neck of the shirt, and at the end of each sleeve. The last of it's taken in under
    the skin there, for the one to run into the other */
const ROUND = 24;
function sink(pos: ArrayLike<number> & { [i: number]: number }, nor: Float32Array, part: ArrayLike<number>, cut: ArrayLike<number> | undefined, g: THREE.BufferGeometry, m: HumanModel) {
  if (!cut) return;
  const n = part.length;
  const { shoulder, neck } = m.skeleton;
  const way = (x: number, z: number) => Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * ROUND) % ROUND;
  const smooth = (x: number) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  };
  for (const s of [1, -1]) {
    const mine = (i: number) => part[i] === 2 && pos[3 * i] * s > 0 && carried(g, i, (b) => b >= Joint.UpperL) > 0.5;
    const low = shoulder[1] - 0.13;
    const { mx, mz } = around(g, (i) => part[i] === 0 && pos[3 * i] * s > 0 && carried(g, i, (b) => b >= Joint.UpperL) > 0.5, false, low - 0.05, low - 0.05, low + 0.06);
    const ends = new Float32Array(ROUND).fill(Infinity);
    for (let i = 0; i < n; i++) if (mine(i)) ends[way(pos[3 * i] - mx, pos[3 * i + 2] - mz)] = Math.min(ends[way(pos[3 * i] - mx, pos[3 * i + 2] - mz)], pos[3 * i + 1]);
    const fair = Array.from(ends, (_, k) => Math.min(ends[k], ends[(k + 1) % ROUND], ends[(k + ROUND - 1) % ROUND]));
    for (let i = 0; i < n; i++) {
      if (!mine(i)) continue;
      const [x, y, z] = [pos[3 * i] - mx, pos[3 * i + 1], pos[3 * i + 2] - mz];
      const r = Math.hypot(x, z) || 1e-6;
      const end = fair[way(x, z)];
      const take = Math.min(0.012 * smooth((end + 0.045 - y) / 0.045), r * 0.6);
      pos[3 * i] -= (x / r) * take;
      pos[3 * i + 2] -= (z / r) * take;
      // (and lit as an arm is, the further down it is, whatever way the cloth was folded)
      const k = smooth((shoulder[1] - 0.02 - y) / 0.05);
      nor[3 * i] += (x / r - nor[3 * i]) * k;
      nor[3 * i + 1] *= 1 - k;
      nor[3 * i + 2] += (z / r - nor[3 * i + 2]) * k;
    }
  }
  const rim = new Float32Array(ROUND).fill(-Infinity);
  const at = (i: number): [number, number] => [pos[3 * i], pos[3 * i + 2] - neck[2]];
  const near = (i: number) => part[i] === 2 && pos[3 * i + 1] > neck[1] - 0.12 && Math.hypot(...at(i)) < 0.15;
  for (let i = 0; i < n; i++) if (near(i)) rim[way(...at(i))] = Math.max(rim[way(...at(i))], pos[3 * i + 1]);
  const top = Array.from(rim, (_, k) => (rim[k] + rim[(k + 1) % ROUND] + rim[(k + ROUND - 1) % ROUND]) / 3);
  for (let i = 0; i < n; i++) {
    if (!near(i)) continue;
    const [x, z] = at(i);
    const r = Math.hypot(x, z) || 1e-6;
    const k = smooth((pos[3 * i + 1] - top[way(x, z)] + 0.05) / 0.05);
    pos[3 * i] -= (x / r) * 0.016 * k;
    pos[3 * i + 1] -= 0.008 * k;
    pos[3 * i + 2] -= (z / r) * 0.016 * k;
  }
}

function strip(src: THREE.BufferGeometry, m: HumanModel, build: 'm' | 'f'): THREE.BufferGeometry {
  const g = src.clone();
  const pos = g.getAttribute('position').array as Float32Array;
  const nor = Float32Array.from(g.getAttribute('normal').array as ArrayLike<number>);
  const was = g.getAttribute('normal') as THREE.BufferAttribute;
  // (as they're kept, they may be packed: read as what they stand for)
  for (let i = 0; i < was.count; i++) [nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]] = [was.getX(i), was.getY(i), was.getZ(i)];
  const part = g.getAttribute('partId').array;
  const bone = g.getAttribute('boneIndex').array;
  const weight = g.getAttribute('boneWeight').array;
  const cut = g.getAttribute('cut')?.array;
  const sk = m.skeleton;
  const hem = HEM[build];
  const ankle = sk.hip[1] - sk.thigh - sk.shin;
  const long = sk.thigh + sk.shin;
  const k = sk.hip[1] / 0.941;
  const armOf = (i: number) => {
    let w = 0;
    for (let j = 0; j < 4; j++) if (bone[4 * i + j] >= Joint.UpperL) w += weight[4 * i + j];
    return w;
  };
  sink(pos, nor, part, cut, g, m);
  /** onto a leg as it is under there */
  const bare = (i: number, y: number, tight = 1) => {
    const s = pos[3 * i] > 0 ? 1 : -1;
    const at = Math.max(0, Math.min(1, (y - ankle) / long));
    // (the very end of it's inside the foot)
    const in_ = tight * (1 - 0.55 * Math.max(0, Math.min(1, (ankle + 0.012 - y) / 0.035)));
    const [rx, rz, cz] = [along(LEG_X, at) * k * in_, along(LEG_Z, at) * k * in_, along(LEG_C, at) * k];
    // (round from the middle of what it was in)
    const a = Math.atan2(pos[3 * i + 2] - 0.004, pos[3 * i] - s * sk.hip[0]);
    const [c, z] = [Math.cos(a), Math.sin(a)];
    // the two heads of the calf, a little proud of it
    const calf = z < 0 ? 1 + 0.07 * Math.exp(-(((at - 0.4) / 0.12) ** 2)) * Math.sin(a * 2) ** 2 : 1;
    pos[3 * i] = s * sk.hip[0] + c * rx * calf;
    pos[3 * i + 2] = cz + z * rz * calf;
    const n = Math.hypot(c / rx, z / rz);
    [nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]] = [c / rx / n, 0, z / rz / n];
  };
  for (let i = 0; i < part.length; i++) {
    const [x, y, z] = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
    if (part[i] === 3) {
      if (y < hem - 0.012) bare(i, y);
      else if (y < hem + 0.16) {
        // (loose round the thigh, and looser at the hem)
        const s = x > 0 ? 1 : -1;
        const out = 1 + 0.13 * (1 - (y - hem) / 0.16);
        pos[3 * i] = s * sk.hip[0] + (x - s * sk.hip[0]) * out;
        pos[3 * i + 2] = 0.01 + (z - 0.01) * out;
      }
    } else if (part[i] === 4 && y < 0.4) {
      if (y > ankle + 0.03) {
        // (what stood up round the ankle: in under the skin)
        bare(i, y, 0.9);
        continue;
      }
      // a foot: narrow at the heel, wide across the ball of it, and flat to the toes
      const s = x > 0 ? 1 : -1;
      const heel = -0.052 * k;
      const toe = 0.176 * k;
      const u = Math.max(0, Math.min(1, (z / k + 0.07) / 0.27));
      const wide = along([[0, 0.016], [0.08, 0.029], [0.3, 0.033], [0.6, 0.042], [0.78, 0.0475], [0.9, 0.043], [0.97, 0.03], [1, 0.012]], u) * k;
      const high = along([[0, 0.05], [0.1, 0.085], [0.26, 0.112], [0.42, 0.088], [0.6, 0.056], [0.78, 0.036], [0.92, 0.027], [1, 0.012]], u) * k;
      const cx = s * (sk.hip[0] + 0.004 + 0.006 * u);
      const a = Math.atan2((y - 0.04) / 0.05, (x - s * sk.hip[0]) / 0.045);
      const [c, h] = [Math.cos(a), Math.sin(a)];
      pos[3 * i] = cx + c * wide;
      pos[3 * i + 1] = high * 0.5 + h * high * 0.5;
      pos[3 * i + 2] = lerp(heel, toe, u);
      const n = Math.hypot(c / wide, h / (high * 0.5));
      const ahead = u > 0.8 ? 0.35 : u < 0.1 ? -0.5 : 0.12;
      [nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]] = [c / wide / n, h / (high * 0.5) / n, ahead];
    } else if (part[i] === 0 || part[i] === 2) {
      const arm = armOf(i);
      if (arm > 0.5 && y < sk.shoulder[1] + 0.02) {
        const s = x > 0 ? 1 : -1;
        const much = build === 'm' ? 1 : 0.45;
        const f = 1 + (along(ARM, (sk.shoulder[1] - y) / k) - 1) * much * Math.min(1, (arm - 0.5) * 4);
        pos[3 * i] = s * sk.shoulder[0] + (x - s * sk.shoulder[0]) * f;
        pos[3 * i + 2] = sk.shoulder[2] + (z - sk.shoulder[2]) * f;
      } else if (part[i] === 2 && build === 'm' && !(cut && cut[i] > 0.02)) {
        const u = (y - sk.hip[1]) / (sk.shoulder[1] - sk.hip[1]);
        const [w, d] = [along(WAIST, u), z > 0.02 ? along(FRONT, u) : along(REAR, u)];
        const keep = cut && cut[i] > -0.01 ? 1 - (cut[i] + 0.01) / 0.03 : 1;
        pos[3 * i] = x * (1 + (w - 1) * keep);
        pos[3 * i + 2] = 0.02 + (z - 0.02) * (1 + (d - 1) * keep);
        nor[3 * i] /= w;
        nor[3 * i + 2] /= d;
      }
    }
  }
  for (let i = 0; i < part.length; i++) {
    const n = Math.hypot(nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]) || 1;
    for (let j = 0; j < 3; j++) nor[3 * i + j] /= n;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.boundingSphere = src.boundingSphere;
  return g;
}

const made = new WeakMap<HumanModel, HumanModel>();
/** Somebody, ready to fight: `tee-jeans` for a man, `sport` for a woman */
export function stripped(m: HumanModel): HumanModel {
  let s = made.get(m);
  if (!s) {
    const build = m.sex === 'male' ? 'm' : 'f';
    const from = build === 'm' ? inVest(m) : m;
    made.set(m, (s = { ...from, lods: from.lods.slice(0, 1).map((g) => strip(g, m, build)) }));
  }
  return s;
}
