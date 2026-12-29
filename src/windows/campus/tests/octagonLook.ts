/* What the fighters look like, measured and drawn, for the tests (and for whoever's working on them, to see it without a browser):
   every bone of each of them as a rod with some thickness to it, read off the rig as it's drawn; how far any of that is into the canvas,
   into the rest of them, or into the other one; and a strip of pictures of it, from the side and from above. */

import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import type { Actor } from '../octagonActor';

/** A bone: from, to, and how thick (m) */
export type Rod = { name: string; a: THREE.Vector3; b: THREE.Vector3; r: number; /** which bit of them: the trunk 0, an arm 1/2 (left, right), a leg 3/4 */ limb: number };

const at = (o: THREE.Object3D, x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld);

/** Everybody's bones, as they're drawn this frame */
export function rodsOf(a: Actor): Rod[] {
  const { rig, fore } = a.body;
  rig.root.updateMatrixWorld(true);
  const k = a.body.leg;
  const neck = at(rig.neck);
  const head = at(rig.neck, 0, 0.13 * k, 0.025 * k);
  const waist = at(rig.spine);
  const hipsMid = at(rig.hip[0]).add(at(rig.hip[1])).multiplyScalar(0.5);
  const chest = at(rig.shoulder[0]).add(at(rig.shoulder[1])).multiplyScalar(0.5).lerp(waist, 0.3);
  const out: Rod[] = [
    { name: 'head', a: head, b: head.clone(), r: 0.095 * k, limb: 0 },
    { name: 'chest', a: chest, b: waist.clone().lerp(chest, 0.35), r: 0.125 * k, limb: 0 },
    { name: 'belly', a: waist, b: hipsMid, r: 0.115 * k, limb: 0 },
    { name: 'neck', a: neck, b: chest, r: 0.05 * k, limb: 0 },
  ];
  for (const i of [0, 1]) {
    const s = i ? 'right' : 'left';
    const [sh, el, fi] = [at(rig.shoulder[i]), at(rig.elbow[i]), at(rig.elbow[i], 0, -fore, 0)];
    const wrist = el.clone().lerp(fi, 0.72);
    out.push({ name: `${s} upper arm`, a: sh, b: el, r: 0.042 * k, limb: 1 + i });
    out.push({ name: `${s} forearm`, a: el, b: wrist, r: 0.036 * k, limb: 1 + i });
    out.push({ name: `${s} glove`, a: fi, b: fi.clone(), r: 0.058 * k, limb: 1 + i });
    const [hp, kn, an] = [at(rig.hip[i]), at(rig.knee[i]), at(rig.ankle[i])];
    const toe = at(rig.ankle[i], 0, -0.045 * k, 0.14 * k);
    const heel = at(rig.ankle[i], 0, -0.045 * k, -0.04 * k);
    out.push({ name: `${s} thigh`, a: hp, b: kn, r: 0.068 * k, limb: 3 + i });
    out.push({ name: `${s} shin`, a: kn, b: an, r: 0.045 * k, limb: 3 + i });
    out.push({ name: `${s} foot`, a: heel, b: toe, r: 0.032 * k, limb: 3 + i });
  }
  return out;
}

const d1 = new THREE.Vector3();
const d2 = new THREE.Vector3();
const rr = new THREE.Vector3();
/** How near two rods' middles get (m) */
export function between(p: Rod, q: Rod): number {
  d1.subVectors(p.b, p.a);
  d2.subVectors(q.b, q.a);
  rr.subVectors(p.a, q.a);
  const [a, e, f] = [d1.dot(d1), d2.dot(d2), d2.dot(rr)];
  let [s, t] = [0, 0];
  if (a <= 1e-9 && e <= 1e-9) return rr.length();
  if (a <= 1e-9) t = Math.min(1, Math.max(0, f / e));
  else {
    const c = d1.dot(rr);
    if (e <= 1e-9) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = d1.dot(d2);
      const den = a * e - b * b;
      if (den > 1e-12) s = Math.min(1, Math.max(0, (b * f - c * e) / den));
      t = (b * s + f) / e;
      if (t < 0) [t, s] = [0, Math.min(1, Math.max(0, -c / a))];
      else if (t > 1) [t, s] = [1, Math.min(1, Math.max(0, (b - c) / a))];
    }
  }
  return rr.addScaledVector(d1, s).addScaledVector(d2, -t).length();
}

/** The ones that are joined, or as good as: never counted as one being in the other */
const JOINED = new Set(
  [
    ['head', 'neck'], ['head', 'chest'], ['neck', 'chest'], ['chest', 'belly'], ['neck', 'belly'],
    ...['left', 'right'].flatMap((s) => [
      [`${s} upper arm`, 'chest'], [`${s} upper arm`, 'neck'], [`${s} upper arm`, `${s} forearm`], [`${s} forearm`, `${s} glove`], [`${s} upper arm`, `${s} glove`],
      [`${s} thigh`, 'belly'], [`${s} thigh`, `${s} shin`], [`${s} shin`, `${s} foot`], [`${s} thigh`, `${s} foot`],
    ]),
    ['left thigh', 'right thigh'],
  ].map(([p, q]) => [p, q].sort().join('|')),
);

export type Deep = { by: number; what: string };
/** How far into themselves they are: the worst of it (m; 0, they aren't) */
export function inSelf(rods: Rod[]): Deep {
  let worst: Deep = { by: 0, what: '' };
  for (let i = 0; i < rods.length; i++)
    for (let j = i + 1; j < rods.length; j++) {
      const [p, q] = [rods[i], rods[j]];
      if (JOINED.has([p.name, q.name].sort().join('|'))) continue;
      const by = p.r + q.r - between(p, q);
      if (by > worst.by) worst = { by, what: `${p.name} in ${q.name}` };
    }
  return worst;
}
/** And into somebody else */
export function inOther(mine: Rod[], theirs: Rod[], only: (r: Rod) => boolean = () => true): Deep {
  let worst: Deep = { by: 0, what: '' };
  for (const p of mine)
    for (const q of theirs) {
      if (!only(p) || !only(q)) continue;
      const by = p.r + q.r - between(p, q);
      if (by > worst.by) worst = { by, what: `${p.name} in their ${q.name}` };
    }
  return worst;
}
/** And into the canvas */
export function inFloor(rods: Rod[]): Deep {
  let worst: Deep = { by: 0, what: '' };
  for (const p of rods) {
    const by = p.r - Math.min(p.a.y, p.b.y);
    if (by > worst.by) worst = { by, what: p.name };
  }
  return worst;
}
/** The lowest any of them is over the canvas (m): they're in the air by that much, if they're meant to be on it */
export const overFloor = (rods: Rod[]) => Math.min(...rods.map((p) => Math.min(p.a.y, p.b.y) - p.r));

/* --- Pictures -------------------------------------------------------------------------------------------- */

const FONT: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111',
  '.': '000000000000010', '-': '000000111000000', ' ': '000000000000000',
  a: '010101111101101', b: '110101110101110', c: '011100100100011', d: '110101101101110', e: '111100110100111', f: '111100110100100', g: '011100101101011', h: '101101111101101', i: '111010010010111', k: '101101110101101', l: '100100100100111',
  m: '101111111101101', n: '110101101101101', o: '010101101101010', p: '110101110100100', r: '110101110101101', s: '011100010001110', t: '111010010010010', u: '101101101101111', w: '101101111111101', y: '101101010010010',
};

export class Sheet {
  readonly px: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.px = new Uint8Array(w * h * 3).fill(250);
  }
  /** nothing's drawn outside this */
  clip = [0, 0, Infinity, Infinity];
  dot(x: number, y: number, r: number, c: [number, number, number]) {
    const [cx, cy, cw, ch] = this.clip;
    for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (i < Math.max(0, cx) || j < Math.max(0, cy) || i >= Math.min(this.w, cx + cw) || j >= Math.min(this.h, cy + ch) || (i - x) ** 2 + (j - y) ** 2 > r * r) continue;
        this.px.set(c, (j * this.w + i) * 3);
      }
  }
  line(x0: number, y0: number, x1: number, y1: number, r: number, c: [number, number, number]) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let k = 0; k <= n; k++) this.dot(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, r, c);
  }
  text(x: number, y: number, s: string, c: [number, number, number] = [60, 60, 60], size = 2) {
    [...s.toLowerCase()].forEach((ch, n) => {
      const g = FONT[ch] ?? FONT[' '];
      for (let q = 0; q < 15; q++) if (g[q] === '1') for (let u = 0; u < size; u++) for (let v = 0; v < size; v++) this.dot(x + (n * 4 + (q % 3)) * size + u, y + Math.floor(q / 3) * size + v, 0.5, c);
    });
  }
  png(): Buffer {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let j = 0; j < this.h; j++) Buffer.from(this.px.buffer, j * this.w * 3, this.w * 3).copy(raw, j * (this.w * 3 + 1) + 1);
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const body = Buffer.concat([Buffer.from(type), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body) >>> 0);
      return Buffer.concat([len, body, crc]);
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(this.w, 0);
    head.writeUInt32BE(this.h, 4);
    head.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  }
}
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Buffer) {
  let c = 0xffffffff;
  for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8);
  return c ^ 0xffffffff;
}

/** One moment of it: everybody's bones, and what to write under it */
export type Still = { rods: Rod[][]; label: string; /** what the picture's middle is on (m) */ x: number; z: number };

const COLOURS: [number, number, number][][] = [
  [[40, 40, 48], [30, 110, 220], [220, 60, 50], [20, 150, 190], [230, 120, 30]],
  [[150, 150, 158], [150, 190, 235], [240, 170, 165], [150, 210, 225], [245, 200, 150]],
];

/** A strip of them: each from the side (looking along z, or along x with `end`), and from above underneath it */
export function strip(stills: Still[], per = 8, scale = 105, end = false): Buffer {
  const [pw, ph, th] = [Math.round(2.3 * scale), Math.round(2.05 * scale), Math.round(1.9 * scale)];
  const rows = Math.ceil(stills.length / per);
  const sheet = new Sheet(pw * Math.min(per, stills.length), rows * (ph + th + 14));
  stills.forEach((s, n) => {
    const [ox, oy] = [(n % per) * pw, Math.floor(n / per) * (ph + th + 14)];
    const floor = oy + ph - 12;
    sheet.clip = [ox, oy, pw, ph + th + 14];
    sheet.line(ox, floor, ox + pw - 2, floor, 0.6, [170, 170, 170]);
    sheet.line(ox + pw - 1, oy, ox + pw - 1, oy + ph + th, 0.5, [215, 215, 215]);
    sheet.line(ox, oy + ph, ox + pw - 2, oy + ph, 0.5, [215, 215, 215]);
    sheet.text(ox + 4, oy + 3, s.label);
    // (whoever's furthest from whoever's looking is drawn first)
    const order = s.rods.map((_, w) => w).sort((p, q) => depth(s.rods[p], end) - depth(s.rods[q], end));
    for (const view of [0, 1])
      for (const w of order) {
        const rods = [...s.rods[w]].sort((p, q) => (view ? p.a.y - q.a.y : (end ? q.a.x - p.a.x : p.a.z - q.a.z)));
        for (const r of rods) {
          const c = COLOURS[w ? 1 : 0][r.limb];
          const h = (v: THREE.Vector3) => ox + pw / 2 + ((end ? v.z - s.z : v.x - s.x)) * scale;
          const v = (p: THREE.Vector3) => (view ? oy + ph + th / 2 - (end ? p.x - s.x : p.z - s.z) * scale * (end ? -1 : 1) : floor - p.y * scale);
          sheet.line(h(r.a), v(r.a), h(r.b), v(r.b), Math.max(1.5, r.r * scale * 0.8), c);
        }
      }
  });
  return sheet.png();
}
const depth = (rods: Rod[], end: boolean) => rods.reduce((s, r) => s + (end ? -r.a.x : r.a.z), 0);

/** What of them's never meant to be in the other one, whatever's being thrown: their head, their trunk and their thighs */
export const isTrunk = (r: Rod) => r.limb === 0 || r.name.endsWith('thigh');
