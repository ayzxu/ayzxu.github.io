/* How much somebody can take (health.ts): what hits them takes some of it, nobody goes in the
   middle of a combo, and once they do it's all the way to dust, and somebody else after a while. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askBlow, brawl } from '../brawl';
import { Act, depart, knockPerson, personAt, stepCrowd, type Person } from '../crowdSim';
import { ASH, along, flakeOff } from '../dust';
import { DUSTING, FULL, byCar, going, healthOf, hurt } from '../health';
import type { PlayerState } from '../runner';
import { scraps } from '../scrapList';
import { DT, clearRing, frame, ring, stand } from './fightRing';

vi.setConfig({ testTimeout: 20000 });
afterEach(clearRing);

const run = (s: PlayerState, secs: number, each?: () => void) => {
  for (let t = 0; t < secs; t += DT) {
    frame(s);
    each?.();
  }
};

describe('how much somebody can take', () => {
  it('everybody has all of it to begin with; a jab takes a little, and more of them more', () => {
    const { s, them } = ring(3);
    const w = them[0];
    expect(healthOf(w)).toBe(FULL);
    askBlow();
    run(s, 0.3);
    const one = healthOf(w);
    expect(one).toBeLessThan(FULL);
    expect(one).toBeGreaterThan(FULL * 0.9);
    askBlow();
    run(s, 0.4);
    expect(healthOf(w)).toBeLessThan(one);
  });

  it('a car at speed takes all of it, and one that’s crawling hardly any', () => {
    expect(byCar(30)).toBe(FULL);
    expect(byCar(5)).toBeLessThan(FULL * 0.3);
    const { s, them } = ring(3);
    knockPerson(them[0], 0, 28, true, false, 'car');
    expect(healthOf(them[0])).toBe(0);
    let dust = false;
    run(s, 5, () => (dust ||= them[0].dust !== undefined));
    expect(dust).toBe(true);
  });

  it('nobody goes while you’re still hitting them, however long that is; let go of, they do', () => {
    const { s, them } = ring(5);
    const w = them[0];
    hurt(w, FULL - 1);
    s.keys.add('KeyF');
    askBlow();
    let hits = 0;
    let v = brawl.version;
    run(s, 9, () => {
      if (brawl.version !== v) hits++;
      v = brawl.version;
      expect(going(w)).toBe(false);
    });
    expect(healthOf(w)).toBe(0);
    expect(hits).toBeGreaterThan(30);
    // (let go of without the last of it: they've only to be left alone)
    s.keys.delete('KeyF');
    Object.assign(brawl, { on: false, rush: 0, kept: false, ends: false });
    let when = 0;
    run(s, 4, () => {
      if (!going(w)) when += DT;
    });
    expect(when).toBeGreaterThan(0.4);
    expect(when).toBeLessThan(2.6);
  });

  it('going, there’s nothing there to hit; gone, they’re off the lawn, and then it’s somebody else, whole', () => {
    const { s, them } = ring(5);
    const w = them[0];
    const [hx, hz] = w.home;
    const was = w.look;
    hurt(w, 999, true);
    frame(s);
    frame(s);
    expect(w.dust).toBeGreaterThan(0);
    expect(personAt(w.x, w.y + 1, w.z, 0.1)).toBeNull();
    askBlow();
    const n = brawl.version;
    run(s, 0.4);
    expect(brawl.version).toBe(n);
    run(s, DUSTING);
    expect(w.away).toBeGreaterThan(0);
    expect(scraps).not.toContain(w);
    // (nobody comes while there's nowhere to come from that you can't see)
    run(s, 12);
    expect(w.away).toBeDefined();
    for (let t = 0; t < 40; t += DT) stepCrowd(DT, s, () => true);
    expect(going(w)).toBe(false);
    expect(healthOf(w)).toBe(FULL);
    expect(w.look).not.toBe(was);
    expect(w.react).toBe(Act.None);
    // (on foot, back to where that one had been)
    expect(Math.hypot(w.x - hx, w.z - hz)).toBeLessThan(0.7);
  });

  it('somebody walking by who goes is somebody else walking by, somewhere else', () => {
    const { s, them } = ring(5);
    const w = them[0];
    Object.assign(w, { kind: 'walk', route: 0, d: 5, next: 1 });
    depart(w);
    expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeGreaterThan(1000);
    for (let i = 0; i < 90; i++) stepCrowd(DT, s, () => true);
    expect(w.far).toBeLessThan(260);
    expect(healthOf(w)).toBe(FULL);
  });

  it('the dust comes off them from one side to the other, feet before head', () => {
    const { them } = ring(5);
    const w = them[0] as Person;
    stand({ x: 0, z: 0, yaw: 0 } as PlayerState, w, 3);
    expect(along(-0.3, 0.1, 1)).toBeLessThan(along(0.3, 1.7, 1));
    const mean = (dust: number) => {
      w.dust = dust;
      const at = { x: 0, y: 0, z: 0, up: 0 };
      let [n, sum, tries] = [0, 0, 0];
      for (; n < 400 && tries < 40000; tries++) {
        if (!flakeOff(w, [Math.random(), Math.random(), Math.random()], at)) continue;
        // (on them, or very near it)
        expect(Math.hypot(at.x - w.x, at.z - w.z)).toBeLessThan(0.6);
        expect(at.y).toBeGreaterThan(w.y - 0.05);
        expect(at.y).toBeLessThan(w.y + 2.1);
        sum += at.y - w.y;
        n++;
      }
      expect(n).toBe(400);
      return sum / n;
    };
    expect(mean(0.25)).toBeLessThan(mean(0.75));
    // (grey, whatever they had on)
    expect(Math.max(...ASH) - Math.min(...ASH)).toBeLessThan(0.05);
  });
});
