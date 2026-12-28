/* The paths lie on the ground (world.ts pathGeometry): the lawn doesn't come up through them. (On a bank it once did, in ragged
   bites out of the edge, in over a thousand places.) */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PATH_KIND, groundAt, pathGeometry } from '../world';

/** A face that's a side of something, and not the top of it */
function upright(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, a: number, b: number, d: number): boolean {
  const [A, B, D] = [a, b, d].map((k) => new THREE.Vector3().fromBufferAttribute(p, k));
  const up = B.sub(A).cross(D.sub(A));
  return Math.abs(up.y) < 0.05 * up.length();
}

describe('the paths and streets', () => {
  it('have hardly any of the ground up through them, and none of it much', () => {
    const c = new THREE.Color();
    const g = pathGeometry({ road: c, walk: c, deck: c } as unknown as Parameters<typeof pathGeometry>[0]);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const kind = g.getAttribute('aPath');
    const at = g.index!;
    let through = 0;
    let deep = 0;
    let all = 0;
    for (let i = 0; i < at.count; i += 3) {
      const [a, b, d] = [at.getX(i), at.getX(i + 1), at.getX(i + 2)];
      // (the faces of the kerbs, and what's up on a bridge, aren't what's meant)
      if (n.getY(a) < 0.5 || kind.getW(a) === PATH_KIND.deck || upright(p, a, b, d)) continue;
      all++;
      let most = 0;
      for (let u = 0; u <= 6; u++)
        for (let v = 0; v <= 6 - u; v++) {
          const w = 6 - u - v;
          const mix = (get: (k: number) => number) => (get(a) * u + get(b) * v + get(d) * w) / 6;
          most = Math.max(most, groundAt(mix((k) => p.getX(k)), mix((k) => p.getZ(k))) - mix((k) => p.getY(k)));
        }
      if (most > 0.02) through++;
      if (most > 0.12) deep++;
    }
    expect(all).toBeGreaterThan(40000);
    expect(through).toBeLessThan(120);
    expect(deep).toBeLessThan(12);
  });

  it('have no kerb where one runs onto another, a finger or two lower; and all of theirs down to a street or the grass', () => {
    const c = new THREE.Color();
    const g = pathGeometry({ road: c, walk: c, deck: c } as unknown as Parameters<typeof pathGeometry>[0]);
    const [p, n, kind] = ['position', 'normal', 'aPath'].map((k) => g.getAttribute(k));
    const at = g.index!;
    /** every footpath's top, filed by where it is */
    const tops = new Map<string, number[]>();
    const sides: number[] = [];
    for (let i = 0; i < at.count; i += 3) {
      const v = [at.getX(i), at.getX(i + 1), at.getX(i + 2)];
      const k = Math.floor(kind.getW(v[0]));
      if (k !== PATH_KIND.walk) continue;
      if (kind.getZ(v[0]) < 0) sides.push(i);
      else if (n.getY(v[0]) > 0.5 && !upright(p, v[0], v[1], v[2])) {
        const [x0, x1] = [Math.min(...v.map((q) => p.getX(q))), Math.max(...v.map((q) => p.getX(q)))];
        const [z0, z1] = [Math.min(...v.map((q) => p.getZ(q))), Math.max(...v.map((q) => p.getZ(q)))];
        for (let a = Math.floor(x0 / 8); a <= x1 / 8; a++)
          for (let b = Math.floor(z0 / 8); b <= z1 / 8; b++) {
            const key = `${a},${b}`;
            const list = tops.get(key);
            if (list) list.push(i);
            else tops.set(key, [i]);
          }
      }
    }
    /** how high a footpath is there (m), if there's one */
    const topAt = (x: number, z: number, y: number) => {
      let best = -Infinity;
      for (const i of tops.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []) {
        const [a, b, d] = [at.getX(i), at.getX(i + 1), at.getX(i + 2)];
        const [ax, az, bx, bz, dx, dz] = [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b), p.getX(d), p.getZ(d)];
        const all = (bx - ax) * (dz - az) - (dx - ax) * (bz - az);
        const u = ((bx - x) * (dz - z) - (dx - x) * (bz - z)) / all;
        const w = ((dx - x) * (az - z) - (ax - x) * (dz - z)) / all;
        if (!(u >= 0 && w >= 0 && u + w <= 1)) continue;
        const h = u * p.getY(a) + w * p.getY(b) + (1 - u - w) * p.getY(d);
        if (h < y + 0.03) best = Math.max(best, h);
      }
      return best;
    };
    let [seams, kerbs] = [0, 0];
    for (const i of sides) {
      // (each is two triangles: the one with the whole of the top edge in it)
      const v = [at.getX(i), at.getX(i + 1), at.getX(i + 2)].filter((q) => kind.getW(q) % 1 < 0.5);
      if (v.length < 2) continue;
      const len = Math.hypot(p.getX(v[0]) - p.getX(v[1]), p.getZ(v[0]) - p.getZ(v[1]));
      for (let d = 0.3; d < len - 0.3; d += 0.3) {
        const t = d / len;
        const mix = (get: (k: number) => number) => get(v[0]) * (1 - t) + get(v[1]) * t;
        const [x, y, z] = [mix((k) => p.getX(k)) + n.getX(v[0]) * 0.1, mix((k) => p.getY(k)), mix((k) => p.getZ(k)) + n.getZ(v[0]) * 0.1];
        const down = y - topAt(x, z, y);
        if (down > 0.015 && down < 0.12) seams += 0.3;
        else kerbs += 0.3;
      }
    }
    // (there were two kilometres of it)
    expect(seams).toBeLessThan(kerbs * 0.01);
    expect(kerbs).toBeGreaterThan(10000);
  });
});
