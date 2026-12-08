import { describe, expect, it } from 'vitest';
import { pitchLocal, pitchPosts, pitchWorld, type Pitch } from '../pitches';
import { PITCHES, TRACK, postAt, floorAt } from '../world';

const count = (kind: Pitch['kind']) => PITCHES.filter((p) => p.kind === kind).length;

describe('the pitch layout, from the map', () => {
  it('finds every pitch', () => {
    expect(count('football')).toBe(2);
    expect(count('soccer')).toBe(1);
    expect(count('tennis')).toBe(6);
    expect(count('basketball')).toBe(3);
    expect(count('volleyball')).toBe(1);
    expect(count('baseball')).toBe(1);
  });

  it("lays out Gesling Stadium's gridiron to size", () => {
    const g = PITCHES.find((p) => p.kind === 'football' && Math.hypot(p.x - 213.8, p.z - 1.4) < 2);
    expect(g).toBeDefined();
    expect(g!.len).toBeCloseTo(109.7, 1);
    expect(g!.wid).toBeCloseTo(48.6, 0);
  });

  it("finds Central Catholic's gridiron too, away from Gesling's", () => {
    const others = PITCHES.filter((p) => p.kind === 'football' && Math.hypot(p.x - 213.8, p.z - 1.4) > 50);
    expect(others).toHaveLength(1);
    expect(others[0].len).toBeGreaterThan(90);
  });

  it('puts the track round Gesling', () => {
    expect(TRACK).not.toBeNull();
    expect(Math.hypot(TRACK!.x - 213.8, TRACK!.z - 1.4)).toBeLessThan(2);
    expect(TRACK!.lanes).toBe(8);
  });

  it('puts home plate of Mazeroski Field near (−804, 219)', () => {
    const d = PITCHES.find((p) => p.kind === 'baseball')!;
    // home plate is 6 m in from the back of the painted square
    const [hx, hz] = pitchWorld(d, -d.len / 2 + 6, 0);
    expect(Math.hypot(hx + 804, hz - 219)).toBeLessThan(5);
  });

  it('maps between a pitch and the world both ways', () => {
    const p = PITCHES[0];
    const [x, z] = pitchWorld(p, 12.5, -3.25);
    const [u, v] = pitchLocal(p, x, z);
    expect(u).toBeCloseTo(12.5, 9);
    expect(v).toBeCloseTo(-3.25, 9);
  });
});

describe('posts on the pitches', () => {
  it('stands goalposts, hoops and net posts where they belong', () => {
    const g = PITCHES.find((p) => p.kind === 'football')!;
    expect(pitchPosts(g).map((q) => Math.abs(q.u))).toEqual([g.len / 2 + 1.8, g.len / 2 + 1.8]);
    const s = PITCHES.find((p) => p.kind === 'soccer')!;
    expect(pitchPosts(s)).toHaveLength(4);
    for (const q of pitchPosts(s)) expect([Math.abs(q.u), Math.abs(q.v)]).toEqual([s.len / 2, 3.66]);
    const t = PITCHES.find((p) => p.kind === 'tennis')!;
    for (const q of pitchPosts(t)) expect(Math.abs(q.v)).toBeCloseTo(10.97 / 2 + 0.914, 9);
  });

  it('makes every one of them solid in the world', () => {
    for (const p of PITCHES) {
      for (const q of pitchPosts(p)) {
        const [x, z] = pitchWorld(p, q.u, q.v);
        const hit = postAt(x, z, 0.3, floorAt(x, z).y);
        expect(hit?.kind).toBe('pier');
      }
    }
  });
});
