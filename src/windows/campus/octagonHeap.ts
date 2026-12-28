/* octagonHeap — bits of the octagon put together into one thing to draw: boxes, rods and flat pieces, each with its colour,
   and a word (four numbers) on what's special about it for whatever draws it. */

import * as THREE from 'three';

export type P3 = [number, number, number];
export type Tag = [number, number, number, number];
export const PLAIN: Tag = [0, 0, 0, 0];

export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const colours = new Map<string, P3>();
const colourOf = (hex: string): P3 => {
  let c = colours.get(hex);
  if (!c) {
    const k = new THREE.Color(hex);
    colours.set(hex, (c = [k.r, k.g, k.b]));
  }
  return c;
};

export class Heap {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly tag: number[] = [];
  private readonly door: number[] = [];
  /** what everything put on it from here on is: its word; and the gate it swings with (0 none, 1 yours, 2 theirs) and that gate's hinge */
  word: Tag = PLAIN;
  hinge: P3 = [0, 0, 0];

  /** A flat piece, corners in order round it, seen from the side `out` is on */
  quad(a: P3, b: P3, c: P3, d: P3, hex: string, out: P3, uv: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]], normals?: [P3, P3, P3, P3]) {
    const n = unit(cross(sub(c, a), sub(d, b)));
    const front = dot(n, out) >= 0;
    const flat: P3 = front ? n : [-n[0], -n[1], -n[2]];
    const all = [a, b, c, d];
    const k = colourOf(hex);
    for (const i of front ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...all[i]);
      this.nor.push(...(normals ? normals[i] : flat));
      this.col.push(...k);
      this.uv.push(...uv[i]);
      this.tag.push(...this.word);
      this.door.push(...this.hinge);
    }
  }

  /** A box about `m`, `u`, `v`, `w` its half sides as ways; `skip`: sides nobody sees (0 … 5: +u −u +v −v +w −w) */
  box(m: P3, u: P3, v: P3, w: P3, hex: string, skip: number[] = [], top = hex) {
    const at = (i: number, j: number, k: number): P3 => add(add(add(m, u, i), v, j), w, k);
    const sides: [P3, P3, P3, P3, P3][] = [
      [at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), at(1, -1, 1), u],
      [at(-1, -1, -1), at(-1, 1, -1), at(-1, 1, 1), at(-1, -1, 1), add([0, 0, 0], u, -1)],
      [at(-1, 1, -1), at(1, 1, -1), at(1, 1, 1), at(-1, 1, 1), v],
      [at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1), add([0, 0, 0], v, -1)],
      [at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), w],
      [at(-1, -1, -1), at(1, -1, -1), at(1, 1, -1), at(-1, 1, -1), add([0, 0, 0], w, -1)],
    ];
    sides.forEach(([a, b, c, d, n], i) => {
      if (!skip.includes(i)) this.quad(a, b, c, d, i === 2 ? top : hex, n);
    });
  }

  /** A rod from a to b, `r` thick (`r1` at the far end), its ends open unless they're to be `shut` */
  rod(a: P3, b: P3, r: number, hex: string, sides = 6, shut = false, r1 = r) {
    const t = unit(sub(b, a));
    const p = unit(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const q = cross(t, p);
    const ring = Array.from({ length: sides + 1 }, (_, i) => {
      const k = (i / sides) * Math.PI * 2;
      const c = Math.cos(k);
      const s = Math.sin(k);
      return [p[0] * c + q[0] * s, p[1] * c + q[1] * s, p[2] * c + q[2] * s] as P3;
    });
    for (let i = 0; i < sides; i++) {
      const [m, n] = [ring[i], ring[i + 1]];
      this.quad(add(a, m, r), add(a, n, r), add(b, n, r1), add(b, m, r1), hex, m, undefined, [m, n, n, m]);
      if (!shut) continue;
      this.quad(a, add(a, m, r), add(a, n, r), a, hex, add([0, 0, 0], t, -1));
      this.quad(b, add(b, m, r1), add(b, n, r1), b, hex, t);
    }
  }

  get triangles() {
    return this.pos.length / 9;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tag', new THREE.Float32BufferAttribute(this.tag, 4));
    g.setAttribute('door', new THREE.Float32BufferAttribute(this.door, 3));
    g.computeBoundingSphere();
    return g;
  }
}
