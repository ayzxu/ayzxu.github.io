/* In your own eyes (brawl.real): a fist gets to a face, and people fall over rather than off across the lawn. */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { BLOWS, askBlow, brawl, faceOf } from '../brawl';
import { during, RigFight, GUARD, SETTLED } from '../brawlPose';
import { Act, type Person } from '../crowdSim';
import { buildRunner, type PlayerState } from '../runner';
import { aimed, strike } from '../strike';
import { groundAt } from '../world';
import { DT, clearRing, frame, ring, stand } from './fightRing';

afterEach(() => {
  brawl.real = false;
  clearRing();
});
const on = (s: PlayerState, t: number, each?: () => void) => {
  for (let i = 0; i < Math.round(t / DT); i++) {
    frame(s);
    each?.();
  }
};
/** Punch, punch, and the third, over and over till they've had enough: how many of the third that took, and how far they go from the last of them, and how high */
function combo(real: boolean, key?: string) {
  const { s, them } = ring(7);
  brawl.real = real;
  if (key) s.keys.add(key);
  let thirds = 0;
  let n = brawl.n;
  for (let i = 0; i < 60 * 8 && them[0].react !== Act.Knocked; i++) {
    if (i % 11 === 0) askBlow();
    frame(s);
    if (brawl.n !== n && brawl.blow !== 'jab' && brawl.blow !== 'cross') thirds++;
    n = brawl.n;
  }
  const [x, z] = [them[0].x, them[0].z];
  let high = 0;
  on(s, 1.6, () => (high = Math.max(high, them[0].hop)));
  const far = Math.hypot(them[0].x - x, them[0].z - z);
  const { react } = them[0];
  clearRing();
  brawl.real = false;
  return { far, high, react, thirds };
}

describe('hit, for real', () => {
  it('the second kick puts them on their back a few steps off, not across the lawn; from outside it’s the third, and right across it', () => {
    for (const key of [undefined, 'KeyW', 'KeyS']) {
      const real = combo(true, key);
      expect([Act.Knocked, Act.Down, Act.GetUp] as number[], key).toContain(real.react);
      expect(real.far, key).toBeLessThan(4);
      expect(real.high, key).toBeLessThan(0.9);
      expect(real.thirds, key).toBe(2);
      expect(combo(false, key).thirds, key).toBe(3);
    }
    expect(combo(true).far).toBeGreaterThan(0.6);
    expect(combo(false).far).toBeGreaterThan(5);
  });

  it('punch, punch, kick, and they’re still up, and still in it: it’s the ones after that put them down', () => {
    const { s, them } = ring(7);
    brawl.real = true;
    const w = them[0];
    const thrown: string[] = [];
    let downAt = 0;
    let n = 0;
    for (let f = 0; f < 60 * 5 && !downAt; f++) {
      if (f % 9 === 0) askBlow();
      frame(s);
      if (brawl.on && brawl.n !== n) {
        n = brawl.n;
        thrown.push(brawl.blow);
      }
      if (w.react === Act.Knocked) downAt = brawl.count;
    }
    expect(thrown.slice(0, 4)).toEqual(['jab', 'cross', 'kick', 'jab']);
    expect(downAt).toBe(6);
  });

  it('nobody’s juggled: an uppercut lifts them off their feet, and that’s all', () => {
    const { s, them } = ring(7);
    brawl.real = true;
    askBlow();
    on(s, 0.2);
    s.jump = true;
    let high = 0;
    let you = 0;
    on(s, 1.5, () => {
      high = Math.max(high, them[0].hop);
      you = Math.max(you, s.y - groundAt(s.x, s.z));
    });
    expect(them[0].react).not.toBe(Act.None);
    expect(high).toBeLessThan(1);
    expect(you).toBeLessThan(0.7);
  });

  it('enough on the chin, and they go down from punches alone; not from one or two', () => {
    const { s, them } = ring(7);
    brawl.real = true;
    const w = them[0];
    let landed = 0;
    for (let n = 0; n < 8 && !w.limp; n++) {
      // (a jab or a cross, never the kick)
      stand(s, w, 0.85);
      brawl.step = n % 2;
      brawl.since = 0;
      askBlow();
      on(s, 0.5, () => brawl.landed && (landed = Math.max(landed, brawl.count)));
      if (n < 2) expect(w.limp, `after ${n + 1}`).toBeNull();
      if (w.limp || w.react === Act.Knocked) {
        expect(n).toBeGreaterThanOrEqual(2);
        expect(n).toBeLessThanOrEqual(5);
        return;
      }
    }
    expect.unreachable('still standing');
  });

  it('it isn’t slowed down for you to look at', () => {
    for (const real of [true, false]) {
      const { s } = ring(7);
      brawl.real = real;
      let slowest = 1;
      askBlow();
      on(s, 0.2, () => (slowest = Math.min(slowest, brawl.rate)));
      askBlow();
      on(s, 0.35, () => (slowest = Math.min(slowest, brawl.rate)));
      askBlow();
      on(s, 0.7, () => (slowest = Math.min(slowest, brawl.rate)));
      if (real) expect(slowest).toBeGreaterThan(0.6);
      else expect(slowest).toBeLessThan(0.5);
      clearRing();
    }
  });
});

describe('a fist', () => {
  it('is on their face as it lands: tall or short, straight ahead or off to the side; and off it again after', () => {
    const face = { x: 0, y: 0, z: 0 };
    const hand = new THREE.Vector3();
    for (const blow of ['jab', 'cross'] as const)
      for (const size of [0.92, 1, 1.07])
        for (const off of [-0.25, 0, 0.25]) {
          const rig = buildRunner();
          const fight = new RigFight();
          const m = BLOWS[blow];
          const w = { x: Math.sin(off) * 0.72, z: Math.cos(off) * 0.72, y: 0, hop: 0, kind: 'stand', limp: null, look: { size } } as unknown as Person;
          let gap = Infinity;
          for (let t = 0; t < m.len; t += DT) {
            rig.root.position.set(0, 0, 0);
            rig.root.rotation.set(0, 0, 0);
            const r = fight.step(rig, t < m.len ? during(blow, t) : { as: GUARD, quick: SETTLED }, 0, 0, 0, 0, 0, 0, false, DT);
            if (r) rig.root.rotation.set(r.tip, r.turn, r.roll, 'YXZ');
            Object.assign(brawl, { on: true, blow, t, at: w });
            strike(rig, 0, 0);
            rig.root.updateMatrixWorld(true);
            if (t >= m.hit[0] && t <= m.hit[1]) {
              faceOf(w, 0, 0, false, face);
              rig.hands[blow === 'jab' ? 0 : 1].getWorldPosition(hand);
              gap = Math.min(gap, hand.distanceTo(new THREE.Vector3(face.x, face.y, face.z)));
            }
          }
          rig.dispose();
          expect(gap, `${blow}, ${size}, ${off}`).toBeLessThan(0.1);
        }
    expect(aimed(0, 0.1)).toBe(0);
    expect(aimed(0.1, 0.1)).toBe(1);
    expect(aimed(0.4, 0.1)).toBe(0);
  });
});
