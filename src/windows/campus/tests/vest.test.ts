/* A basketball vest (vest.ts), on the bodies as the site has them: what's an arm goes where the arm goes, all of it,
   with nothing of the vest left on it; and (humans.ts) no scraps of skin under anybody's top to come through it. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { carried, dress, Joint, readPeople, withHair, type HumanModel } from '../humans';
import { inVest } from '../vest';

let models: HumanModel[] = [];
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/people.bin.gz', import.meta.url))));
  const { header, levels } = await readPeople(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  models = dress(header, levels);
});
const tee = (sex: string) => models.find((m) => m.name === 'tee-jeans' && m.sex === sex)!;
const withArm = (g: THREE.BufferGeometry, i: number) => carried(g, i, (b) => b >= Joint.UpperL);
/** corners of the triangles that are drawn */
const drawn = (g: THREE.BufferGeometry) => [...new Set(g.index!.array as unknown as number[])];

describe('a vest', () => {
  it('is the vest’s all down the body and the arm’s all down the arm, whichever side of it', () => {
    for (const sex of ['male', 'female']) {
      const m = inVest(tee(sex));
      const g = m.lods[0];
      const [pos, part, cut] = ['position', 'partId', 'cut'].map((k) => g.getAttribute(k).array);
      const [sx, sy] = m.skeleton.shoulder;
      let [arm, body] = [0, 0];
      for (const i of drawn(g)) {
        if (part[i] !== 2) continue;
        const goes = withArm(g, i);
        // (nothing that goes up with an arm is left in the vest's colours: the ring there was round one)
        if (goes > 0.95) expect(cut[i]).toBeGreaterThan(0.008);
        if (goes > 0.95) arm++;
        if (goes < 0.05) body++;
        // (nor is there any arm painted on the middle of them)
        if (Math.abs(pos[3 * i]) < sx * 0.6) expect(cut[i]).toBeLessThan(0);
        if (goes < 0.1 && pos[3 * i + 1] < sy - 0.1) expect(cut[i]).toBeLessThan(0);
      }
      expect(arm).toBeGreaterThan(60);
      expect(body).toBeGreaterThan(300);
    }
  });

  it('has no sleeve standing out round the arm: what was one lies on it, and its end’s under the skin', () => {
    for (const sex of ['male', 'female']) {
      const m = inVest(tee(sex));
      const [g, was] = [m.lods[0], tee(sex).lods[0]];
      const at = (h: THREE.BufferGeometry, i: number) => new THREE.Vector3().fromBufferAttribute(h.getAttribute('position'), i);
      const part = g.getAttribute('partId').array;
      const on = drawn(g).filter((i) => at(g, i).x > 0 && withArm(g, i) > 0.95 && at(g, i).y < m.skeleton.shoulder[1] - 0.08);
      const skin = on.filter((i) => part[i] === 0 && at(g, i).y > m.skeleton.shoulder[1] - 0.22);
      const mid = skin.reduce((v, i) => v.add(at(g, i)), new THREE.Vector3()).divideScalar(skin.length);
      const out = (h: THREE.BufferGeometry, i: number) => Math.hypot(at(h, i).x - mid.x, at(h, i).z - mid.z);
      const sleeve = on.filter((i) => part[i] === 2);
      const wide = (h: THREE.BufferGeometry) => sleeve.reduce((s, i) => s + out(h, i), 0) / sleeve.length;
      const arm = Math.max(...skin.map((i) => out(g, i)));
      expect(sleeve.length).toBeGreaterThan(20);
      expect(wide(g)).toBeLessThan(wide(was) - 0.008);
      for (const i of sleeve) expect(out(g, i)).toBeLessThan(arm + 0.012);
    }
  });

  it('leaves whoever’s in a T-shirt in their T-shirt, and everybody’s joints adding up', () => {
    for (const sex of ['male', 'female']) {
      const before = Array.from(tee(sex).lods[0].getAttribute('position').array);
      const m = inVest(tee(sex));
      expect(Array.from(tee(sex).lods[0].getAttribute('position').array)).toEqual(before);
      expect(tee(sex).lods[0].getAttribute('cut')).toBeUndefined();
      expect(inVest(tee(sex))).toBe(m);
      for (const g of m.lods) {
        const w = g.getAttribute('boneWeight').array;
        for (let i = 0; i < w.length; i += 4) expect(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1)).toBeLessThan(1e-5);
      }
    }
  });

  it('goes under anybody’s hair', () => {
    for (const donor of models) {
      const g = withHair(inVest(tee('male')), donor);
      expect(g.getAttribute('cut').count).toBe(g.getAttribute('position').count);
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('under a top', () => {
  it('there are no scraps of skin that go half with an arm, to come through it as they reach up', () => {
    for (const m of models.filter((q) => q.name === 'tee-jeans')) {
      const g = m.lods[0];
      const [pos, part, index] = [g.getAttribute('position').array, g.getAttribute('partId').array, g.index!.array];
      let n = 0;
      for (let t = 0; t < index.length; t += 3) {
        const v = [index[t], index[t + 1], index[t + 2]];
        if (v.every((i) => part[i] === 0 && withArm(g, i) > 0.2 && withArm(g, i) < 0.9 && pos[3 * i + 1] < m.skeleton.shoulder[1] + 0.05)) n++;
      }
      expect(n).toBe(0);
      // (and what's drawn is still the whole of it, in its two groups)
      expect(g.groups.reduce((a, q) => a + q.count, 0)).toBe(index.length);
    }
  });
});
