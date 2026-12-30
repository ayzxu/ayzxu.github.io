/* The setter out of the hitter's way, whoever they are; and hard mode (hardMode.ts): up higher, hit faster, and where you aren't, unless you're where you ought to be. */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { setHard } from '../hardMode';
import { spikeLift } from '../lawnBody';
import { volley, volleyInside } from '../volleyGame';
import * as THREE from 'three';
import { drawn, palmGap } from './drawn';
import { playVolley } from './volleyPlayer';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
afterAll(() => {
  setHard('volley', false);
  vi.unstubAllGlobals();
});

type Hit = { by: number; you: boolean; h: number; size: number; speed: number; kind: string; setter: number; there: number; off: number; up: number; dug: boolean; at: [number, number] };
/** Every ball hit over (by one of them, or by you) through a few matches: how far off the one who set it was, at the nearest, from the set to the hit; and what came of it */
function hits(hard: boolean, seeds: number[], reads = false): { all: Hit[]; share: number; digger: [number, number][] } {
  setHard('volley', hard);
  const all: Hit[] = [];
  const digger: [number, number][] = [];
  const pts = [0, 0];
  for (const seed of seeds) {
    let gen = -1;
    let near = Infinity;
    let set = -1;
    let last: Hit | null = null;
    const g = playVolley(seed, true, (you) => {
      const f = volleyInside.flight();
      if (!f || volley.phase !== 'rally') {
        last = null;
        set = -1;
        gen = f?.gen ?? -1;
        return;
      }
      const yi = volleyInside.you();
      const ps = volleyInside.players();
      const at = (i: number): [number, number] => (i === yi ? [you.x, you.z] : [ps[i]!.x, ps[i]!.z]);
      if (f.gen !== gen) {
        gen = f.gen;
        if (last) last.dug = last.by >= 2 !== f.by >= 2 && f.kind !== 'block';
        last = null;
        if (f.kind === 'spike' || f.kind === 'tip') {
          const w = ps[f.by];
          const [x0, z0] = volleyInside.world(f.u, f.v);
          const [x1, z1] = volleyInside.world(f.u + f.vu, f.v + f.vv);
          const off = w ? Math.atan2(x1 - x0, z1 - z0) - w.yaw : 0;
          last = { by: f.by, you: f.by === yi, h: f.h, size: w?.look.size ?? 1, speed: f.speed, kind: f.kind, setter: set >= 0 ? near : Infinity, there: set >= 0 && set !== f.by ? Math.hypot(at(set)[0] - at(f.by)[0], at(set)[1] - at(f.by)[1]) : Infinity, off: Math.abs(Math.atan2(Math.sin(off), Math.cos(off))), up: w ? spikeLift(w.play!.t) * (w.play!.spring ?? 1) : 0, dug: false, at: [f.u, f.v] };
          all.push(last);
          if (f.by === yi) {
            // (where the one of them who isn't at the net's waiting for it: how far back, and how far across from it)
            for (const i of [2, 3]) {
              const [u, v] = volleyInside.local(...at(i));
              if (u > 1.5) digger.push([u, -v * Math.sign(f.v)]);
            }
          }
        }
        set = f.kind === 'set' ? f.by : -1;
        near = Infinity;
      }
      const n = volleyInside.next();
      if (set >= 0 && n.who >= 0 && n.who !== set) {
        const [a, b] = [at(set), at(n.who)];
        near = Math.min(near, Math.hypot(a[0] - b[0], a[1] - b[1]));
      }
    }, reads);
    pts[0] += g.us;
    pts[1] += g.them;
  }
  return { all, share: pts[0] / (pts[0] + pts[1]), digger };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const theirs = (a: Hit[]) => a.filter((h) => h.by >= 2 && h.kind === 'spike');

/** (enough matches that what's being compared isn't the luck of a few of them) */
const SEEDS = Array.from({ length: 20 }, (_, k) => k + 1);
const usual = hits(false, SEEDS);
const hard = hits(true, SEEDS);

describe('setting it', () => {
  it('whoever set it’s out of the way of whoever’s hitting it, all the way up: theirs, and your partner out of yours', () => {
    for (const { all } of [usual, hard]) {
      const them = all.filter((h) => h.by >= 2 && h.setter < Infinity);
      const you = all.filter((h) => h.you && h.setter < Infinity);
      expect(them.length).toBeGreaterThan(30);
      expect(you.length).toBeGreaterThan(15);
      // (an arm's length and more, from middle to middle)
      expect(Math.min(...them.map((h) => h.setter))).toBeGreaterThan(1.3);
      // (yours may have it set with you stood beside them: they're off out of it by the time you're up)
      expect(Math.min(...you.map((h) => h.setter))).toBeGreaterThan(0.75);
      expect(Math.min(...you.map((h) => h.there))).toBeGreaterThan(1.4);
    }
  });
});

describe('hard mode', () => {
  it('they’re up a few inches higher to it, and hit it faster', () => {
    const [a, b] = [theirs(usual.all), theirs(hard.all)];
    // (for as tall as they are)
    const higher = mean(b.map((h) => h.h - 3 * h.size)) - mean(a.map((h) => h.h - 3 * h.size));
    expect(higher).toBeGreaterThan(0.1);
    expect(higher).toBeLessThan(0.2);
    // (and it's them that's higher, not only the ball)
    const jumped = mean(b.map((h) => h.up)) - mean(a.map((h) => h.up));
    expect(jumped).toBeGreaterThan(0.1);
    expect(jumped).toBeLessThan(0.2);
    expect(mean(b.map((h) => h.speed))).toBeGreaterThan(mean(a.map((h) => h.speed)) + 4);
    // (nobody hits it harder than you can)
    expect(Math.max(...b.map((h) => h.speed))).toBeLessThan(30);
  });
  it('and their hand’s on it, that much higher up', () => {
    setHard('volley', true);
    const gaps: number[] = [];
    for (const seed of [3, 4]) {
      let gen = -1;
      let t = 0;
      playVolley(seed, true, (_you, dt) => {
        t += dt;
        const f = volleyInside.flight()!;
        const by = f.gen !== gen && f.live && f.kind === 'spike' && f.t < 0.02 ? f.by : -1;
        gen = f.gen;
        const b = volley.ball!;
        for (const i of [2, 3]) {
          const d = drawn(volleyInside.players()[i]!, t, dt);
          if (i === by) gaps.push(palmGap(d, 1, new THREE.Vector3(b.x, b.y, b.z), b.r));
        }
      });
    }
    expect(gaps.length).toBeGreaterThan(12);
    gaps.sort((a, b) => a - b);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(0.12);
    expect(gaps[Math.floor(gaps.length * 0.9)]).toBeLessThan(0.25);
  });
  it('it goes where you aren’t: far fewer come back up', () => {
    const dug = (a: Hit[]) => theirs(a).filter((h) => h.dug).length / theirs(a).length;
    // (with a partner who's as good as they are, now, getting to more of them than the usual one would)
    console.log(`their spikes dug: ${(dug(usual.all) * 100).toFixed(0)}% as usual, ${(dug(hard.all) * 100).toFixed(0)}% in hard mode`);
    expect(dug(hard.all)).toBeLessThan(dug(usual.all) - 0.05);
  });
  it('but their shoulders say where, and be there and it’s yours', () => {
    const b = theirs(hard.all);
    expect(b.filter((h) => h.off < 0.2).length / b.length).toBeGreaterThan(0.9);
    const reads = hits(true, SEEDS, true);
    const dug = (a: Hit[]) => theirs(a).filter((h) => h.dug).length / theirs(a).length;
    console.log(`hard volley: ${(hard.share * 100).toFixed(0)}% of the points stood waiting (${(dug(hard.all) * 100).toFixed(0)}% dug), ${(reads.share * 100).toFixed(0)}% reading them (${(dug(reads.all) * 100).toFixed(0)}% dug)`);
    expect(dug(reads.all)).toBeGreaterThan(dug(hard.all) + 0.03);
    // (and it's no worse for it)
    expect(reads.share).toBeGreaterThan(hard.share - 0.02);
  });
  it('a match and not a wall: harder than it was, and there to be won', () => {
    expect(hard.share).toBeLessThan(0.46);
    expect(hard.share).toBeGreaterThan(0.25);
    expect(usual.share).toBeGreaterThan(hard.share + 0.15);
  });
});
