import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WingTrail } from '../wingTrail';

const eye = new THREE.Vector3(0, 30, 40);

/** fly straight along -z at `speed` m/s for `seconds`, at `fps`, laying vapour `bright` */
function fly(trail: WingTrail, seconds: number, opts: { speed?: number; fps?: number; bright?: number; from?: number; clock?: number } = {}) {
  const { speed = 25, fps = 60, bright = 1 } = opts;
  let z = opts.from ?? 0;
  let now = opts.clock ?? 0;
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) {
    now += dt;
    z -= speed * dt;
    trail.push(0, 20, z, bright, now);
    trail.update(eye, 0.2, now);
  }
  return { z, now };
}

/** the centre line's points, newest first: where along z, and how bright */
function centre(trail: WingTrail) {
  const g = trail.mesh.geometry;
  const pos = g.attributes.position.array as Float32Array;
  const col = g.attributes.color.array as Float32Array;
  const points = g.drawRange.count / 12 + 1;
  const out: { z: number; b: number; edge: number }[] = [];
  for (let k = 0; k < points; k++) {
    const o = k * 9;
    out.push({ z: pos[o + 5], b: (col[o + 3] + col[o + 4] + col[o + 5]) / 3, edge: Math.max(col[o], col[o + 1], col[o + 2], col[o + 6], col[o + 7], col[o + 8]) });
  }
  return out;
}

/** how far back from the tip the trail still shows */
function seenLength(trail: WingTrail, tipZ: number) {
  let far = 0;
  for (const p of centre(trail)) if (p.b > 0.01) far = Math.max(far, p.z - tipZ);
  return far;
}

describe('the wingtip vapour trail', () => {
  it('runs long behind a glider and fades out along its length', () => {
    const trail = new WingTrail();
    const { z } = fly(trail, 10);
    expect(trail.mesh.visible).toBe(true);
    const length = seenLength(trail, z);
    expect(length).toBeGreaterThan(150);
    expect(length).toBeLessThan(215);
    // brightest near the front, nothing at the tail
    const pts = centre(trail);
    const near = pts.slice(2, 12).reduce((a, p) => a + p.b, 0) / 10;
    const far = pts.slice(-12, -2).reduce((a, p) => a + p.b, 0) / 10;
    expect(near).toBeGreaterThan(0.25);
    expect(far).toBeLessThan(near * 0.1);
    expect(pts[pts.length - 1].b).toBe(0);
  });

  it('is as long at 30 fps as at 144', () => {
    const slow = new WingTrail();
    const fast = new WingTrail();
    const a = fly(slow, 9, { fps: 30 });
    const b = fly(fast, 9, { fps: 144 });
    expect(Math.abs(seenLength(slow, a.z) - seenLength(fast, b.z))).toBeLessThan(8);
  });

  it('is soft across: light on the centre line, dark at the edges', () => {
    const trail = new WingTrail();
    fly(trail, 3);
    for (const p of centre(trail)) expect(p.edge).toBe(0);
  });

  it('dissolves once the wings fold', () => {
    const trail = new WingTrail();
    const end = fly(trail, 4);
    fly(trail, 3, { bright: 0, from: end.z, clock: end.now });
    expect(trail.mesh.visible).toBe(true);
    fly(trail, 8, { bright: 0, from: end.z - 75, clock: end.now + 3 });
    expect(trail.mesh.visible).toBe(false);
  });

  it('fades out in place when you stop dead', () => {
    const trail = new WingTrail();
    const end = fly(trail, 3);
    fly(trail, 11, { speed: 0, bright: 0, from: end.z, clock: end.now });
    expect(trail.mesh.visible).toBe(false);
    for (const p of centre(trail)) {
      expect(Number.isFinite(p.z)).toBe(true);
      expect(Number.isFinite(p.b)).toBe(true);
    }
  });

  it("doesn't draw a streak across a jump", () => {
    const trail = new WingTrail();
    const end = fly(trail, 2);
    trail.push(500, 20, 500, 1, end.now + 0.016);
    trail.update(eye, 0.2, end.now + 0.016);
    expect(trail.mesh.geometry.drawRange.count).toBe(0);
    expect(trail.mesh.visible).toBe(false);
  });

  it('starts empty and invisible', () => {
    const trail = new WingTrail();
    trail.update(eye, 0.2, 0);
    expect(trail.mesh.visible).toBe(false);
  });
});
