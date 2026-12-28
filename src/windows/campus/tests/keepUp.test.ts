/* As sharp as it can be and still keep up: drawn on machines of every sort. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { keeper, type Keeper } from '../keepUp';
import { skipDark } from '../lightsOut';

/** A machine: `pixels` ms a frame at full size, `rest` ms whatever size it is, on a screen that shows `hz` a second
    (0: whenever it's done). Run for `secs`: what it's come to, how it did at the end, and how often it changed */
function machine(k: Keeper, pixels: number | ((t: number) => number), rest: number, secs: number, hz = 60) {
  let t = 0;
  let changes = 0;
  let last: number[] = [];
  let least = 1;
  let n = 0;
  while (t < secs) {
    const full = typeof pixels === 'number' ? pixels : pixels(t);
    let ms = full * k.scale * k.scale + rest + (n++ % 7 === 0 ? 0.6 : 0);
    if (hz) ms = Math.ceil(ms / (1000 / hz) - 1e-6) * (1000 / hz);
    if (k.frame(ms / 1000)) changes++;
    t += ms / 1000;
    least = Math.min(least, k.scale);
    last.push(ms);
    if (last.length > 300) last = last.slice(-300);
  }
  return { scale: k.scale, least, changes, fps: 1000 / (last.reduce((a, b) => a + b) / last.length) };
}

describe('keeping up', () => {
  it('a machine that manages is left alone', () => {
    for (const hz of [60, 120, 0]) expect(machine(keeper(), 9, 3, 120, hz)).toMatchObject({ scale: 1, changes: 0 });
  });
  it('one that doesn’t is drawing smaller inside a few seconds, and keeps up', () => {
    // (what it'd have been without: 40, 34 and 45 frames a second)
    for (const [pixels, rest] of [[21, 4], [26, 3], [17, 5]]) {
      const quick = machine(keeper(), pixels, rest, 9, 0);
      expect(quick.fps, `${pixels}+${rest}`).toBeGreaterThan(55);
      const k = keeper();
      const long = machine(k, pixels, rest, 240, 0);
      expect(long.fps, `${pixels}+${rest}`).toBeGreaterThan(55);
      expect(long.scale).toBeGreaterThan(0.6);
      // (and doesn't keep going back and forth)
      expect(long.changes).toBeLessThan(18);
    }
  });
  it('and on a screen that shows sixty, where slow comes out as thirty', () => {
    const o = machine(keeper(), 19, 3, 60);
    expect(o.fps).toBeGreaterThan(57);
    expect(o.scale).toBeGreaterThan(0.7);
  });
  it('up again when it’s got easier', () => {
    const k = keeper();
    expect(machine(k, (t) => (t < 20 ? 26 : 8), 3, 20, 0).scale).toBeLessThan(0.85);
    expect(machine(k, 8, 3, 30, 0).scale).toBe(1);
  });
  it('smaller’s no use to a screen that only shows thirty, or a page that’s busy: back to how it was, and left there', () => {
    for (const [pixels, rest, hz] of [[5, 3, 30], [2, 26, 0]] as const) {
      const k = keeper();
      const o = machine(k, pixels, rest, 60, hz);
      expect(o.scale).toBe(1);
      expect(k.spent).toBe(true);
      expect(o.changes).toBeLessThan(5);
    }
  });
  it('never smaller than it’s let be, and says when that’s as far as it goes', () => {
    const k = keeper(1, 0.6);
    const o = machine(k, 90, 5, 30, 0);
    expect(o.least).toBeGreaterThanOrEqual(0.6);
    expect(k.scale).toBe(0.6);
    expect(k.spent).toBe(true);
  });
  it('and it’s smaller on a machine so slow that every frame’s as long as a stop: that’s who needs it most', () => {
    const k = keeper();
    // (three a second)
    machine(k, 280, 60, 25, 0);
    expect(k.scale).toBe(0.6);
  });
  it('a hitch, or a tab come back to, isn’t slowness', () => {
    const k = keeper();
    for (let i = 0; i < 6000; i++) k.frame(i % 45 === 0 ? 0.05 : i % 400 === 0 ? 3 : 1 / 60);
    expect(k.scale).toBe(1);
  });
  it('held to thirty, thirty’s what it keeps', () => {
    expect(machine(keeper(1, 0.6, 30), 24, 5, 60, 0)).toMatchObject({ scale: 1, changes: 0 });
  });
});

describe('a lamp that’s out', () => {
  it('has its sums left undone in three.js’s own shader (as it is in this version of it)', () => {
    const chunk = THREE.ShaderChunk.lights_fragment_begin;
    // (done already, by importing it: and not twice)
    expect(chunk.match(/if \( directLight\.visible \) \{ RE_Direct\(/g)?.length).toBe(2);
    // (every light but the lamps and the spotlights as it was)
    const sun = chunk.slice(chunk.indexOf('getDirectionalLightInfo('));
    expect(sun).toContain('RE_Direct( directLight,');
    expect(sun).not.toContain('if ( directLight.visible ) { RE_Direct(');
    expect(skipDark('nothing of the kind')).toBe('nothing of the kind');
  });
});
