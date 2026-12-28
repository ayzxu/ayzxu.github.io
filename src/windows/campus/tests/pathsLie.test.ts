/* The paths lie on the ground (world.ts pathGeometry): the lawn doesn't come up through them. (On a bank it once did, in ragged
   bites out of the edge, in over a thousand places.) */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PATH_KIND, groundAt, pathGeometry } from '../world';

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
      if (n.getY(a) < 0.5 || kind.getW(a) === PATH_KIND.deck) continue;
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
});
