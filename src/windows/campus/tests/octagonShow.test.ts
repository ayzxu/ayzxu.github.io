/* The cameras at a fight: the two of them always in the picture and big enough to see, the keys never thrown round, no cuts
   while they're at it, the end shown again and done with, and everything it had hold of let go of after. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { arena, leaveArena } from '../arena';
import { CAGE, keepIn, toCage, unseen } from '../octagon';
import { endShow, farFor, inTheWay, PASSES, setFightStill, show, stepShow, swapFightView, tightest } from '../octagonShow';
import { facingCam, fight, say } from '../octagonState';
import { sim } from '../sim';
import { setUp } from './fightState';

const DT = 1 / 60;
type V = [number, number, number];
/** Where (x, y, z), in the cage, is in the picture: −1 … 1 across and up; and how far off it is */
function seen([x, y, z]: V): [number, number, number] {
  const c = arena.cam;
  const at = toCage(c.x, c.z);
  const to = toCage(c.lx, c.lz);
  const eye: V = [at[0], c.y - CAGE.y, at[1]];
  const f: V = [to[0] - eye[0], c.ly - CAGE.y - eye[1], to[1] - eye[2]];
  const l = Math.hypot(...f);
  f.forEach((_, i) => (f[i] /= l));
  const h = Math.hypot(f[0], f[2]);
  const r: V = [-f[2] / h, 0, f[0] / h];
  const u: V = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
  const d: V = [x - eye[0], y - eye[1], z - eye[2]];
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const far = dot(d, f);
  const t = Math.tan((c.fov * Math.PI) / 360);
  return [dot(d, r) / (far * t * arena.aspect), dot(d, u) / (far * t), far];
}
const turn = (a: [number, number], b: [number, number]) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
let seed = 1;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const go = (secs: number, each?: () => void) => {
  for (let t = 0; t < secs; t += DT) {
    each?.();
    fight.clock += DT * sim.rate;
    fight.t += DT * sim.rate;
    stepShow(DT);
  }
};

beforeEach(() => {
  seed = 7;
  arena.aspect = 1.6;
  if (show.shoulder) swapFightView();
  setFightStill(false);
  setUp();
});
afterEach(() => {
  endShow();
  leaveArena();
  fight.on = false;
  sim.rate = 1;
});

describe('a round', () => {
  it('begins with you on the left and them on the right, the College behind them, and right on the keys right in it', () => {
    stepShow(DT);
    const [you] = seen([fight.fighters[0].x, 1, 0]);
    const [them] = seen([fight.fighters[1].x, 1, 0]);
    expect(you).toBeLessThan(-0.15);
    expect(them).toBeGreaterThan(0.15);
    expect(facingCam.rx).toBeCloseTo(1, 5);
    expect(facingCam.uz).toBeCloseTo(-1, 5);
    // (looking toward −z)
    expect(toCage(arena.cam.x, arena.cam.z)[1]).toBeGreaterThan(2);
  });

  it('has the both of them in it, head to foot, wherever they go, in any window', () => {
    for (const aspect of [1.25, 1.6, 2.2]) {
      setUp();
      endShow();
      arena.aspect = aspect;
      const way = [0, 0].map(() => ({ a: rnd() * 6.28, for: 0, v: 0 }));
      let worst = 0;
      let small = 9;
      go(50, () => {
        fight.fighters.forEach((f, i) => {
          const w = way[i];
          w.for -= DT;
          if (w.for <= 0) Object.assign(w, { a: rnd() * 6.28, for: 0.3 + rnd() * 1.2, v: rnd() * 2.4 });
          [f.x, f.z] = keepIn(f.x + Math.sin(w.a) * w.v * DT, f.z + Math.cos(w.a) * w.v * DT, 0.45);
        });
        const [p, q] = fight.fighters;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < 0.62 && d > 1e-3) [q.x, q.z] = keepIn(p.x + ((q.x - p.x) / d) * 0.62, p.z + ((q.z - p.z) / d) * 0.62, 0.45);
        if (fight.clock < 0.1) return;
        for (const f of fight.fighters) {
          const [x, top, far] = seen([f.x, 1.78, f.z]);
          const [, foot] = seen([f.x, 0, f.z]);
          expect(far).toBeGreaterThan(1);
          worst = Math.max(worst, Math.abs(x), top, -foot);
          small = Math.min(small, (top - foot) / 2);
        }
      });
      // (heads and feet in it, always; and even the further off of them, with the whole cage between them, no speck)
      expect(worst, `aspect ${aspect}`).toBeLessThan(aspect < 1.4 ? 1 : 0.98);
      expect(small, `aspect ${aspect}`).toBeGreaterThan(aspect < 1.4 ? 0.14 : 0.18);
    }
  });

  it('is close when they are: most of its height is them', () => {
    setUp('fight', 1);
    go(1);
    const [, top] = seen([0.5, 1.78, 0]);
    const [, foot] = seen([0.5, 0, 0]);
    expect((top - foot) / 2).toBeGreaterThan(0.65);
    expect((top - foot) / 2).toBeLessThan(0.78);
    // (and there's some room under their feet, for the names)
    expect(foot).toBeGreaterThan(-0.84);
  });

  it('keeps their shins above what is written along the foot of it, and their heads under the top, in a little window too', () => {
    for (const [foot, top] of [[0.12, 0.05], [0.2, 0.1], [0.28, 0.12]]) {
      Object.assign(show, { foot, top });
      for (const [apart, z] of [[1, 0], [2.4, 0.6], [5, -1]]) {
        setUp('fight', apart);
        fight.fighters[0].z = z;
        endShow();
        go(4);
        for (const f of fight.fighters) {
          expect(seen([f.x, 0.42, f.z])[1], `${foot} ${apart}`).toBeGreaterThan(-1 + 2 * foot - 0.02);
          expect(seen([f.x, 0, f.z])[1], `${foot} ${apart}`).toBeGreaterThan(-1 + foot);
          expect(seen([f.x, 1.78, f.z])[1], `${foot} ${apart}`).toBeLessThan(1 - 2 * top + 0.03);
        }
      }
    }
    Object.assign(show, { foot: 0.2, top: 0.12 });
  });

  it('never cuts, never jumps, and never turns the keys round quicker than you can keep up, even as they change sides', () => {
    stepShow(DT);
    let [px, pz] = [arena.cam.x, arena.cam.z];
    let was: [number, number] = [facingCam.rx, facingCam.rz];
    arena.cut = false;
    let moved = 0;
    let turned = 0;
    const each = () => {
      moved = Math.max(moved, Math.hypot(arena.cam.x - px, arena.cam.z - pz) / DT);
      turned = Math.max(turned, turn(was, [facingCam.rx, facingCam.rz]) / DT);
      [px, pz] = [arena.cam.x, arena.cam.z];
      was = [facingCam.rx, facingCam.rz];
    };
    const [you, them] = fight.fighters;
    // straight past one another
    go(1.2, () => {
      each();
      you.x += 1.9 * DT;
      you.z = 0.35;
      them.x -= 1.9 * DT;
      them.z = -0.35;
    });
    go(6, each);
    expect(arena.cut).toBe(false);
    expect(turned).toBeLessThan(1.4);
    expect(moved).toBeLessThan(9);
    // …and in the end you're on the left again, and right's right
    const [x] = seen([you.x, 1, you.z]);
    const [y] = seen([them.x, 1, them.z]);
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
    const to = Math.hypot(them.x - you.x, them.z - you.z);
    expect(((them.x - you.x) / to) * facingCam.rx + ((them.z - you.z) / to) * facingCam.rz).toBeGreaterThan(0.9);
  });

  it('stays in over the walkway, clear of the steps, wherever they are', () => {
    const [you, them] = fight.fighters;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      [you.x, you.z] = keepIn(Math.sin(a) * 9 - Math.cos(a) * 0.6, Math.cos(a) * 9 + Math.sin(a) * 0.6, 0.42);
      [them.x, them.z] = keepIn(Math.sin(a) * 9 + Math.cos(a) * 0.6, Math.cos(a) * 9 - Math.sin(a) * 0.6, 0.42);
      endShow();
      go(1.5);
      const [x, z] = toCage(arena.cam.x, arena.cam.z);
      let by = -9;
      for (let p = 0; p < 8; p++) by = Math.max(by, x * Math.sin((p * Math.PI) / 4) + z * Math.cos((p * Math.PI) / 4) - CAGE.apothem - CAGE.walk);
      expect(by, `${k}`).toBeLessThan(0.6);
      expect(arena.cam.fov).toBeLessThan(62);
    }
  });

  it('goes back round to have the College behind them, when it can', () => {
    const [you, them] = fight.fighters;
    const turnTo = (a: number) => {
      Object.assign(you, { x: -Math.cos(a) * 0.7, z: Math.sin(a) * 0.7 });
      Object.assign(them, { x: Math.cos(a) * 0.7, z: -Math.sin(a) * 0.7 });
    };
    turnTo(1);
    go(6);
    expect(Math.atan2(-facingCam.rz, facingCam.rx)).toBeCloseTo(0.62, 1);
    turnTo(0.3);
    go(10);
    expect(Math.abs(Math.atan2(-facingCam.rz, facingCam.rx))).toBeLessThan(0.05);
  });

  it('stays put while they shift about a bit', () => {
    go(1);
    const a: [number, number] = [facingCam.rx, facingCam.rz];
    const [you] = fight.fighters;
    go(4, () => (you.z = 0.18 * Math.sin(fight.clock * 5)));
    expect(turn(a, [facingCam.rx, facingCam.rz])).toBeLessThan(0.12);
  });

  it('from behind your shoulder: them ahead of you, and up on the keys toward them', () => {
    go(1);
    const was = [facingCam.rx, facingCam.rz] as [number, number];
    let last = was;
    let most = 0;
    swapFightView();
    go(2, () => {
      const at: [number, number] = [facingCam.rx, facingCam.rz];
      most = Math.max(most, turn(last, at));
      last = at;
    });
    expect(most).toBeLessThan(0.2);
    const [you, them] = fight.fighters;
    const d = Math.hypot(them.x - you.x, them.z - you.z);
    expect(((them.x - you.x) * facingCam.ux + (them.z - you.z) * facingCam.uz) / d).toBeGreaterThan(0.95);
    const [x, y] = seen([them.x, 1.5, them.z]);
    expect(Math.abs(x)).toBeLessThan(0.6);
    expect(Math.abs(y)).toBeLessThan(0.8);
  });
});

describe('the fence', () => {
  it('goes from in front of the lens, and only from there', () => {
    const [you, them] = fight.fighters;
    Object.assign(you, { x: -2.6, z: 3.4 });
    Object.assign(them, { x: 1.4, z: 3.6 });
    go(3);
    // (right up against it, seen from outside: the panel it's looking in by)
    expect(unseen[0]).toBeGreaterThan(0.95);
    expect(unseen[4]).toBe(0);
    expect(unseen[3]).toBe(0);
    expect(unseen[5]).toBe(0);
  });
  it('is between a lens outside it and somebody inside, not behind them', () => {
    expect(inTheWay(0, [0, 1.4, 7], [[0, 0]])).toBe(true);
    expect(inTheWay(4, [0, 1.4, 7], [[0, 0]])).toBe(false);
    expect(inTheWay(0, [0, 1.4, 3], [[0, 0]])).toBe(false);
    expect(inTheWay(2, [0, 1.4, 7], [[4.4, 0]])).toBe(false);
  });
});

describe('the rest of it', () => {
  it('every part of it is a picture of something, in numbers, over the canvas', () => {
    for (const phase of ['walkout', 'faceoff', 'fight', 'count', 'corner', 'stopped', 'replay', 'result'] as const) {
      setUp(phase, phase === 'faceoff' ? 0.8 : 1.6);
      endShow();
      fight.winner = phase === 'stopped' || phase === 'replay' || phase === 'result' ? 0 : null;
      if (phase === 'count') fight.fighters[1].act = 'down';
      fight.replay.of = 0;
      go(7, () => {
        const c = arena.cam;
        for (const v of [c.x, c.y, c.z, c.lx, c.ly, c.lz, c.fov]) expect(Number.isFinite(v)).toBe(true);
        if (fight.clock > 0.1) expect(c.y).toBeGreaterThan(CAGE.y + 0.3);
      });
    }
  });

  it('shows the end again, slowest as it lands, and is done with it inside eight seconds', () => {
    go(3);
    fight.phase = 'stopped';
    fight.winner = 0;
    fight.replay.of = fight.clock;
    go(3);
    fight.phase = 'replay';
    let took = 0;
    let quickest = 0;
    let slowest = 9;
    let was = NaN;
    const first: number[] = [];
    while (!fight.replay.done && took < 20) {
      stepShow(DT);
      took += DT;
      const { at, of, on } = fight.replay;
      if (on) first.push(at - of);
      const rate = (at - was) / DT;
      was = at;
      if (rate > 0 && rate < 2) {
        quickest = Math.max(quickest, rate);
        if (Math.abs(at - of) < 0.04) slowest = Math.min(slowest, rate);
      }
    }
    expect(took).toBeLessThan(8);
    expect(took).toBeGreaterThan(4);
    expect(first[0]).toBeCloseTo(PASSES[0].from, 1);
    expect(Math.max(...first)).toBeGreaterThan(0.9);
    expect(slowest).toBeLessThan(0.25);
    expect(quickest).toBeGreaterThan(0.8);
    expect(fight.replay.on).toBe(false);
    // (and skipped, it lets go of it)
    fight.replay.done = false;
    fight.phase = 'fight';
    stepShow(DT);
    fight.phase = 'replay';
    go(0.3);
    fight.replay.done = true;
    stepShow(DT);
    expect(fight.replay.on).toBe(false);
  });

  it('somebody counted out: it is the one that put them down that is seen again, not the ten', () => {
    go(3);
    const put = fight.clock;
    say({ kind: 'down', by: 0, on: 1, strike: 'rearHook' });
    Object.assign(fight.fighters[1], { act: 'down' });
    fight.phase = 'count';
    go(12);
    const end = () => {
      Object.assign(fight, { phase: 'stopped', winner: 0 });
      fight.replay.of = fight.clock;
    };
    end();
    say({ kind: 'over', by: 0, on: 1, how: 'ko' });
    stepShow(DT);
    expect(fight.replay.of).toBeCloseTo(put, 1);
    // (a leg that has gone is what ended it, whatever happened before that)
    end();
    say({ kind: 'over', by: 0, on: 1, how: 'legs' });
    stepShow(DT);
    expect(fight.replay.of).toBeCloseTo(fight.clock, 5);
  });

  it('slows the world for a knockdown, puts it back, and leaves nothing behind', () => {
    go(1);
    say({ kind: 'down', by: 0, on: 1 });
    stepShow(DT);
    expect(sim.rate).toBeLessThan(0.5);
    go(2);
    expect(sim.rate).toBe(1);
    say({ kind: 'over', by: 0, on: 1, how: 'ko' });
    stepShow(DT);
    expect(sim.rate).toBeLessThan(0.5);
    endShow();
    expect(sim.rate).toBe(1);
    expect([...unseen].every((v) => v === 0)).toBe(true);
    expect(facingCam).toEqual({ rx: 1, rz: 0, ux: 0, uz: -1 });
  });

  it('with reduced motion nothing shakes, lurches or slows', () => {
    setFightStill(true);
    arena.shake = 0;
    go(1);
    say({ kind: 'land', by: 0, on: 1, strike: 'rearHeadKick', landed: 'clean', power: 1 });
    say({ kind: 'down', by: 0, on: 1 });
    stepShow(DT);
    expect(arena.shake).toBe(0);
    expect(arena.punch).toBe(0);
    expect(sim.rate).toBe(1);
  });

  it('is far enough off for the both of them', () => {
    expect(farFor([-0.5, 0], [0.5, 0], 0, 1.6)).toBeCloseTo(tightest() / Math.tan((36 * Math.PI) / 360), 1);
    expect(farFor([-4, 0], [4, 0], 0, 1.6)).toBeGreaterThan(9);
  });
});
