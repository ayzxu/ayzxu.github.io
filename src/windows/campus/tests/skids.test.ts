import { describe, expect, it } from 'vitest';
import { SkidMarks } from '../skids';

/** The position buffer: 1600 quads of 6 vertices of 3 floats */
const positions = (s: SkidMarks) => s.mesh.geometry.getAttribute('position').array as Float32Array;
const QUAD = 18;
const COUNT = 1600;

/** Which quads have been laid (an unused one sits far below the world) */
const laid = (s: SkidMarks) => {
  const p = positions(s);
  let n = 0;
  for (let i = 0; i < COUNT; i++) if (p[i * QUAD] > -1e4) n++;
  return n;
};

/** Roll tyre 0 east along z = 0 from x0, a quad every 0.5 m */
function roll(s: SkidMarks, x0: number, quads: number) {
  for (let i = 0; i <= quads; i++) s.tyre(0, x0 + i * 0.5, 0, 0, 1, 0, 0.2, 1);
}

describe('skid marks', () => {
  it('lays a quad for each step of a strip', () => {
    const s = new SkidMarks();
    roll(s, 0, 10);
    expect(laid(s)).toBe(10);
  });

  it('wraps round after 1600 quads, overwriting the oldest', () => {
    const s = new SkidMarks();
    roll(s, 0, COUNT);
    expect(laid(s)).toBe(COUNT);
    // the first quad started at x = 0 (less half the 0.2 m width, on the side)
    expect(positions(s)[0]).toBeCloseTo(0, 5);
    s.tyre(0, COUNT * 0.5 + 0.5, 0, 0, 1, 0, 0.2, 1);
    // the 1601st went into the first slot, starting where the last one ended
    expect(laid(s)).toBe(COUNT);
    expect(positions(s)[0]).toBeCloseTo(COUNT * 0.5, 3);
  });

  it('starts a new strip after a jump of more than 3 m', () => {
    const s = new SkidMarks();
    roll(s, 0, 4);
    expect(laid(s)).toBe(4);
    // 2 m → 10 m: no quad bridges the gap
    s.tyre(0, 10, 0, 0, 1, 0, 0.2, 1);
    expect(laid(s)).toBe(4);
    s.tyre(0, 10.5, 0, 0, 1, 0, 0.2, 1);
    expect(laid(s)).toBe(5);
    // and the new quad starts at 10, not at 2
    expect(positions(s)[4 * QUAD]).toBeCloseTo(10, 5);
  });

  it('lifts the tyre when it stops skidding', () => {
    const s = new SkidMarks();
    roll(s, 0, 3);
    s.tyre(0, 2, 0, 0, 1, 0, 0.2, 0);
    s.tyre(0, 2.5, 0, 0, 1, 0, 0.2, 1);
    expect(laid(s)).toBe(3);
  });
});
