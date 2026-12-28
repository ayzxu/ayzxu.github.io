/* How much somebody can take (health.ts): what hits them takes some of it, and with the last of it
   they go, there and then, wherever it's sending them: all the way to dust, and somebody else after
   a while. A flurry's never the last of it. */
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
    expect(going(them[0])).toBe(true);
    void s;
  });

  it('they go with the blow that does it, and not when they’ve landed: sent flying all the same, and falling to bits on the way', () => {
    const { s, them } = ring(5);
    const w = them[0];
    const z = w.z;
    knockPerson(w, 0, 28, true, false, 'car');
    let [dust, high, limp] = [0, 0, false];
    const track: { dust: number; hop: number; z: number }[] = [];
    run(s, 1.2, () => {
      expect(w.dust).toBeGreaterThan(dust);
      dust = w.dust!;
      limp ||= !!w.limp;
      high = Math.max(high, w.hop);
      track.push({ dust, hop: w.hop, z: w.z });
    });
    expect(limp).toBe(true);
    expect(high).toBeGreaterThan(0.5);
    expect(w.z - z).toBeGreaterThan(5);
    // (well on with it while they're still up in the air)
    expect(Math.max(...track.filter((f) => f.hop > 0.3).map((f) => f.dust))).toBeGreaterThan(0.2);
    // (and nowhere all at once)
    for (let i = 1; i < track.length; i++) expect(Math.abs(track[i].z - track[i - 1].z)).toBeLessThan(0.6);
  });

  it('with no room for another ragdoll, they go over in one piece, and it’s the same', () => {
    const { s, them } = ring(5);
    const w = them[0];
    // (as falls.ts has it when there are too many of them)
    knockPerson(w, 0, 28, true, false);
    hurt(w, FULL);
    const z = w.z;
    let high = 0;
    run(s, 1.2, () => {
      expect(w.limp).toBeFalsy();
      high = Math.max(high, w.hop);
    });
    expect(high).toBeGreaterThan(0.3);
    expect(w.z - z).toBeGreaterThan(3);
    expect(w.fall).toBe(1);
    expect(w.dust).toBeGreaterThan(0.5);
  });

  it('kicked with the last of it, they’re sent off by it, going already', () => {
    const { s, them } = ring(5);
    const w = them[0];
    hurt(w, FULL - 5);
    Object.assign(brawl, { step: 2, since: 0 });
    askBlow();
    let from = -1;
    let n = 0;
    run(s, 1, () => {
      n++;
      if (from < 0 && healthOf(w) === 0) {
        from = n;
        expect(going(w)).toBe(true);
      }
    });
    expect(from).toBeGreaterThan(0);
    expect(w.limp).toBeTruthy();
    expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeGreaterThan(2.5);
  });

  it('a flurry goes on for as long as you like, and it’s the last one, as you let go, that’s the end of them', () => {
    const { s, them } = ring(5);
    const w = them[0];
    s.keys.add('KeyF');
    askBlow();
    run(s, 1);
    hurt(w, healthOf(w) - 4);
    let hits = 0;
    let v = brawl.version;
    run(s, 9, () => {
      if (brawl.version !== v) hits++;
      v = brawl.version;
      expect(going(w)).toBe(false);
    });
    expect(healthOf(w)).toBeGreaterThan(0);
    expect(healthOf(w)).toBeLessThan(2);
    expect(hits).toBeGreaterThan(30);
    s.keys.delete('KeyF');
    let landed = false;
    v = brawl.version;
    run(s, 1.5, () => {
      const last = brawl.blow === 'finish' && brawl.version !== v;
      // (the very frame it lands, and not one before)
      if (!landed) expect(going(w)).toBe(last);
      landed ||= last;
      v = brawl.version;
    });
    expect(landed).toBe(true);
  });

  it('going, there’s nothing there to hit; gone, they’re off the lawn, and then it’s somebody else, whole', () => {
    const { s, them } = ring(5);
    const w = them[0];
    const [hx, hz] = w.home;
    const was = w.look;
    hurt(w, 999);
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
