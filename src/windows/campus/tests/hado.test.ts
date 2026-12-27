/* The hadouken: asked for the old way, gathered, thrown, and what it does when it gets there. */
import { afterEach, describe, expect, it } from 'vitest';
import { askBlow, brawl, hitYou } from '../brawl';
import { Act, type Person } from '../crowdSim';
import { endHado, hado, letGo, stepHado } from '../hado';
import type { PlayerState } from '../runner';
import { cars, newCar } from '../trafficSim';
import { groundAt, solidAt } from '../world';
import { DT, clearRing, frame, ring, stand } from './fightRing';

afterEach(() => {
  brawl.real = false;
  endHado();
  cars.length = 0;
  clearRing();
});
const on = (s: PlayerState, t: number, each?: () => void) => {
  for (let i = 0; i < Math.round(t / DT); i++) {
    frame(s);
    each?.();
  }
};
const tap = (s: PlayerState, key: string, t = 0.08) => {
  s.keys.add(key);
  on(s, t);
  s.keys.delete(key);
};
/** Back, forward, punch: held for `held` (s) */
function wave(s: PlayerState, held = 0.05, gap = 0.03) {
  tap(s, 'KeyS');
  on(s, gap);
  tap(s, 'KeyW');
  punch(s, held);
}
function punch(s: PlayerState, held = 0.05) {
  s.keys.add('Mouse0');
  askBlow();
  on(s, held);
  s.keys.delete('Mouse0');
}

describe('asking for it', () => {
  it('back, forward, punch; and with the stick as well', () => {
    const { s } = ring(1);
    wave(s);
    expect(brawl.blow).toBe('hado');
    clearRing();
    const other = ring(1).s;
    other.joy.y = 0.9;
    on(other, 0.1);
    other.joy.y = -0.9;
    on(other, 0.1);
    other.joy.y = 0;
    punch(other);
    expect(brawl.blow).toBe('hado');
  });
  it('not any other way: only forward, the wrong way round, too slowly, or once more for nothing', () => {
    for (const how of [
      (s: PlayerState) => tap(s, 'KeyW'),
      (s: PlayerState) => (tap(s, 'KeyW'), tap(s, 'KeyS')),
      (s: PlayerState) => (tap(s, 'KeyS'), on(s, 0.7), tap(s, 'KeyW')),
      (s: PlayerState) => (tap(s, 'KeyS'), tap(s, 'KeyW'), on(s, 0.6)),
      (s: PlayerState) => (wave(s), on(s, 1.4)),
    ]) {
      const { s } = ring(2);
      how(s);
      const n = hado.n;
      punch(s);
      expect(brawl.blow).toBe('jab');
      on(s, 1);
      expect(hado.n).toBe(n);
      clearRing();
    }
  });
  it('straight out of a jab, a cross or a kick that’s landed', () => {
    for (const before of [1, 2, 3]) {
      const { s, them } = ring(3);
      for (let i = 0; i < before; i++) {
        punch(s);
        if (i < before - 1) on(s, 0.16);
      }
      // (while that's still on its way)
      wave(s, 0.05, 0);
      expect(brawl.on, `after ${before}`).toBe(true);
      const n = hado.n;
      on(s, 0.9);
      expect(hado.n, `after ${before}`).toBe(n + 1);
      expect(brawl.called).toBe('Hadouken');
      on(s, 0.4);
      expect([Act.Knocked, Act.Down] as number[], `after ${before}`).toContain(them[0].react);
      expect(brawl.count).toBeGreaterThan(before);
      clearRing();
    }
  });
  it('hit while you’re gathering it, it’s gone', () => {
    const { s } = ring(4);
    wave(s, 0.25);
    expect(hado.charge).toBeGreaterThan(0);
    const n = hado.n;
    hitYou(s, 'cross', 0, 1);
    s.keys.clear();
    on(s, 1);
    expect(hado.charge).toBe(0);
    expect(hado.n).toBe(n);
  });
});

describe('thrown', () => {
  /** Thrown at somebody `d` m off: how long it took to get there, how far and how high they went */
  function at(d: number, held = 0.05, real = false) {
    const { s, them } = ring(5);
    const [w] = them;
    stand(s, w, d);
    brawl.real = real;
    const n = hado.n;
    wave(s, held);
    let took = 0;
    for (; hado.n === n && took < 4; took += DT) frame(s);
    const { power } = hado.balls[0] ?? hado.bursts[0];
    took = 0;
    for (; w.react !== Act.Knocked && took < 3; took += DT) frame(s);
    const [x, z] = [w.x, w.z];
    // (how fast they leave, before the ground's had a say in it)
    on(s, 0.25);
    const off = Math.hypot(w.x - x, w.z - z) / 0.25;
    let high = 0;
    on(s, 1.25, () => (high = Math.max(high, w.hop)));
    const out = { took, far: Math.hypot(w.x - x, w.z - z), high, power, off, react: w.react };
    clearRing();
    endHado();
    brawl.real = false;
    return out;
  }
  it('it goes to them, right across the lawn, and sends them off', () => {
    const near = at(3);
    const far = at(14);
    expect(near.took).toBeLessThan(0.25);
    expect(far.took).toBeGreaterThan(0.5);
    expect(far.took).toBeLessThan(1.2);
    for (const o of [near, far]) {
      expect(o.far).toBeGreaterThan(3);
      expect(o.high).toBeGreaterThan(0.6);
    }
  });
  it('right up against them, too', () => {
    expect(at(0.9).took).toBeLessThan(0.1);
  });
  it('held on to, it’s a bigger one, and only so big', () => {
    const [a, b, c] = [at(5), at(5, 0.9), at(5, 3.5)];
    expect(a.power).toBeLessThan(0.05);
    expect(b.power).toBeGreaterThan(0.4);
    expect(c.power).toBeCloseTo(1, 1);
    expect(b.off).toBeGreaterThan(a.off);
    expect(c.off).toBeGreaterThan(b.off);
  });
  it('in your own eyes it only knocks them down', () => {
    const real = at(4, 0.05, true);
    expect([Act.Knocked, Act.Down, Act.GetUp] as number[]).toContain(real.react);
    expect(real.far).toBeLessThan(5);
    expect(real.high).toBeLessThan(0.9);
  });
  it('whoever’s near where it goes off goes with them, and whoever isn’t doesn’t', () => {
    const { s, them } = ring(6, 3);
    stand(s, them[0], 5);
    stand(s, them[1], 5.6, 1.1);
    stand(s, them[2], 6, -4.5);
    wave(s);
    on(s, 1);
    expect(them.map((w: Person) => w.react === Act.Knocked || w.react === Act.Down)).toEqual([true, true, false]);
  });
  it('it’s gone if there’s nobody there, and never more than a few of them at once', () => {
    const { s, them } = ring(7);
    Object.assign(them[0], { ox: 90, x: them[0].x + 90 });
    for (let i = 0; i < 12; i++) letGo(s.x, s.y + 1.2, s.z, 0.3, 0, 0);
    expect(hado.balls.length).toBeLessThan(8);
    for (let i = 0; i < 60 * 3; i++) stepHado(DT, () => {});
    expect(hado.balls.length + hado.bursts.length).toBe(0);
  });
  it('it keeps off the ground, and over it, as the ground goes up and down', () => {
    letGo(-140, groundAt(-140, 128) + 1.2, 128, 0.3, 0, 0);
    while (hado.balls.length) {
      const [b] = hado.balls;
      const off = b.y - groundAt(b.x, b.z);
      expect(off).toBeGreaterThan(0.7);
      expect(off).toBeLessThan(1.7);
      stepHado(DT, () => {});
    }
  });
  it('it stops at a wall', () => {
    // (whichever way there's one from here, inside what it could go)
    let walls = 0;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      for (const [x, z] of [[-140, 128], [-100, 128], [-140, 90]]) {
        if (solidAt(x, groundAt(x, z) + 1.2, z)) continue;
        endHado();
        letGo(x, groundAt(x, z) + 1.2, z, a, 0, 0);
        let last = { ...hado.balls[0] };
        while (hado.balls.length) {
          last = { ...hado.balls[0] };
          stepHado(DT, () => {});
          for (const b of hado.balls) expect(solidAt(b.x, b.y, b.z)).toBe(false);
        }
        if (last.t < 1.9) walls++;
      }
    }
    expect(walls).toBeGreaterThan(3);
  });
  it('a car’s hurt by it, and shoved', () => {
    const { s, them } = ring(8);
    Object.assign(them[0], { ox: 90, x: them[0].x + 90 });
    const c = newCar();
    const [x, z] = [s.x - Math.sin(s.yaw) * 6, s.z - Math.cos(s.yaw) * 6];
    Object.assign(c, { x, z, y: groundAt(x, z), type: 0 });
    cars.push(c);
    expect(c.harm).toBeNull();
    letGo(s.x, s.y + 1, s.z, s.yaw, 0, 0.5);
    for (let i = 0; i < 60; i++) stepHado(DT, () => {});
    expect(hado.balls.length).toBe(0);
    expect(c.harm).not.toBeNull();
    expect(Math.hypot(c.kx, c.kz)).toBeGreaterThan(0.5);
  });
});
