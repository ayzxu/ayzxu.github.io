/* A game from your own eyes (courtEyes.ts): that you can see what you need to, and that it doesn't throw you about. */
import { afterEach, describe, expect, it } from 'vitest';
import { arena, leaveArena, type Look } from '../arena';
import { TURN_MOST, TURN_PUSH, across, ballOut, byCourt, headBack, inside, makeCourtEyes, openEyes, SQUARE, squareTo, standEyes, turnEyes } from '../courtEyes';
import { endMatch, match, startMatch } from '../hoopsGame';
import { replays } from '../replay';
import { HOOPS } from '../venues';
import { endVolley, joinVolley, startVolley, volley, volleyInside } from '../volleyGame';
import { lawnCourts } from '../lawn';
import { GOOD, playHoops } from './hoopsPlayer';
import { playVolley } from './volleyPlayer';
import { average, mostly, share, watcher } from './watching';

const DT = 1 / 60;
const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const at = (x: number, y: number, z: number, more: Partial<Look> = {}): Look => ({ x, y, z, home: null, rest: 0, side: 0.05, up: 0.3, most: 1, quick: 5, ...more });
/** Eyes at the middle of nowhere, looking north */
const open = (l: Look = at(0, 1.6, -10)) => {
  const e = makeCourtEyes();
  openEyes(e, 0, 0, 0, l);
  return e;
};

afterEach(() => {
  replays.on = true;
  leaveArena();
});

describe('looking', () => {
  it('goes to what there is to look at, never quicker than a head turns, and stops there without going past', () => {
    for (const way of [0.4, 1.4, 2.6, -2.9]) {
      const e = open();
      const l = at(-Math.sin(way) * 8, 1.6, -Math.cos(way) * 8);
      let was = 0;
      let past = 0;
      for (let t = 0; t < 3; t += DT) {
        turnEyes(e, l, 0, 0, 9, DT);
        expect(Math.abs(e.yawV)).toBeLessThanOrEqual(TURN_MOST + 1e-9);
        expect(Math.abs(e.yawV - was) / DT).toBeLessThanOrEqual(TURN_PUSH + 1e-6);
        was = e.yawV;
        past = Math.max(past, wrap(e.yaw - way) * Math.sign(way));
      }
      // (as near as `side` asks for, and still)
      expect(Math.abs(wrap(e.yaw - way)) * DEG, `${way}`).toBeLessThan(4);
      expect(past * DEG).toBeLessThan(1.5);
      expect(Math.abs(e.yawV)).toBeLessThan(0.01);
    }
  });

  it('leaves be what’s in the picture already: up and down, and over to the side', () => {
    const e = open(at(0, 1.6, -9, { home: 0, side: 0.45, up: 0.6 }));
    for (let t = 0; t < 4; t += DT) {
      turnEyes(e, at(Math.sin(t * 2) * 2.4, 2.4 + Math.sin(t * 3) * 1.6, -9, { home: 0, side: 0.45, up: 0.6 }), 0, 0, 9, DT);
      expect(Math.abs(e.yaw)).toBeLessThan(1e-6);
      expect(Math.abs(e.pitch)).toBeLessThan(1e-6);
    }
  });

  it('goes along with what’s moving, and not after it', () => {
    const e = open();
    let worst = 0;
    for (let t = 0; t < 2.5; t += DT) {
      const way = t * 1.1;
      turnEyes(e, at(-Math.sin(way) * 8, 1.6, -Math.cos(way) * 8), 0, 0, 9, DT);
      if (t > 1.2) worst = Math.max(worst, Math.abs(wrap(e.yaw - way)));
    }
    expect(worst * DEG).toBeLessThan(5);
  });

  it('something going right over your head doesn’t spin you round, till it’s well behind you', () => {
    expect(across(Math.PI / 2, 1, 0.5)).toBe(Math.PI);
    expect(across(0, 0, 0.5)).toBeCloseTo(0.5, 6);
    const e = open(at(0, 1.6, -9, { home: 0, side: 0.3 }));
    let quick = 0;
    for (let t = 0; t < 1.6; t += DT) {
      // from in front of you to a step behind, 3 m up
      turnEyes(e, at(0.2, 4.7, -3 + t * 2.4, { home: 0, side: 0.3, most: 1.15 }), 0, 0, 9, DT);
      if (t < 1.4) quick = Math.max(quick, Math.abs(e.yawV));
    }
    expect(quick).toBeLessThan(0.3);
    expect(e.pitch).toBeGreaterThan(0.8);
  });

  it('is yours the moment you look for yourself, for as long as you do and a bit after; and then it finds the ball again', () => {
    const e = open();
    const l = at(0, 1.6, -10);
    for (let f = 0; f < 20; f++) turnEyes(e, l, -0.05, 0.01, 0, DT);
    // (all of it, as you moved it: nothing fighting you)
    expect(e.yaw).toBeCloseTo(-1, 2);
    expect(e.pitch).toBeCloseTo(0.2, 2);
    for (let t = 0; t < 0.5; t += DT) turnEyes(e, l, 0, 0, t, DT);
    expect(e.yaw).toBeCloseTo(-1, 1);
    for (let t = 0.5; t < 4; t += DT) turnEyes(e, l, 0, 0, t, DT);
    expect(Math.abs(e.yaw) * DEG).toBeLessThan(4);
  });

  it('starts from wherever you were looking, if it was your own eyes already', () => {
    const e = makeCourtEyes();
    openEyes(e, 0, 0, 0, at(0, 1.6, -10), [2, -0.3]);
    expect([e.yaw, e.pitch]).toEqual([2, -0.3]);
    turnEyes(e, at(0, 1.6, -10), 0, 0, 9, DT);
    expect(Math.abs(e.yaw - 2)).toBeLessThan(0.02);
  });
});

describe('where your eyes are', () => {
  /** Through this, a frame at a time: how far off you they get, and how hard they’re thrown about beside how hard you are */
  const go = (of: (t: number) => [number, number, number], secs = 2) => {
    const e = open();
    const [x, y, z] = of(0);
    openEyes(e, x, y, z, at(0, 1.6, -10));
    let [off, jolt, yours, end] = [0, 0, 0, 0];
    let p = [x, y, z];
    let q = [x, y, z];
    let v = [0, 0, 0];
    let u = [0, 0, 0];
    for (let t = DT; t < secs; t += DT) {
      const s = of(t);
      standEyes(e, ...s, DT);
      end = Math.hypot(e.p[0] - s[0], e.p[1] - s[1], e.p[2] - s[2]);
      off = Math.max(off, end);
      const v1 = e.p.map((w, i) => (w - p[i]) / DT);
      const u1 = s.map((w, i) => (w - q[i]) / DT);
      jolt = Math.max(jolt, Math.hypot(...v1.map((w, i) => w - v[i])) / DT);
      yours = Math.max(yours, Math.hypot(...u1.map((w, i) => w - u[i])) / DT);
      [p, q, v, u] = [[...e.p], [...s], v1, u1];
    }
    return { off, jolt, yours, end };
  };

  it('is with you, running flat out; and takes the edge off a jump and a landing', () => {
    const run = go((t) => [9 * t, 0, 0]);
    expect(run.end).toBeLessThan(0.03);
    const jump = go((t) => [0, Math.max(0, 8.4 * t - 10 * t * t), 0]);
    expect(jump.yours).toBeGreaterThan(400);
    expect(jump.jolt).toBeLessThan(jump.yours * 0.5);
    expect(jump.off).toBeLessThan(0.3);
  });

  it('doesn’t shake when you’re jostled', () => {
    const bumped = go((t) => [Math.floor(t * 30) % 2 ? 0.05 : 0, 0, 0]);
    expect(bumped.jolt).toBeLessThan(bumped.yours * 0.5);
  });

  it('goes down with you onto the grass, and not with every nod; and is put where you’re put', () => {
    const e = open();
    e.neck = [0.08, -0.06, 0];
    for (let t = 0; t < 1; t += DT) standEyes(e, 0, 0, 0, DT);
    expect(Math.hypot(...e.lean)).toBeLessThan(1e-6);
    e.neck = [0.6, -1.1, 0];
    standEyes(e, 0, 0, 0, DT);
    // (not there in a frame)
    expect(e.lean[1]).toBeGreaterThan(-0.05);
    for (let t = 0; t < 1; t += DT) standEyes(e, 0, 0, 0, DT);
    expect(e.lean[1]).toBeLessThan(-0.9);
    expect(standEyes(e, 30, 0, 0, DT)).toBe(true);
    expect(e.p[0]).toBe(30);
  });

  it('has your head back out of somebody’s face, gently, and only if they’re in front of you', () => {
    const e = open();
    const them = (x: number, z: number) => {
      let most = 0;
      let was = e.back;
      for (let t = 0; t < 1.5; t += DT) {
        headBack(e, [[x, z]], DT);
        most = Math.max(most, Math.abs(e.back - was) / DT);
        was = e.back;
      }
      return most;
    };
    expect(them(0, -0.55)).toBeLessThan(1.2);
    expect(e.back).toBeGreaterThan(0.3);
    them(0, 0.55);
    expect(e.back).toBeLessThan(0.01);
    them(0, -3);
    expect(e.back).toBeLessThan(0.01);
  });

  it('knows when it’s in somebody, up at the rim with them', () => {
    const e = open();
    e.at = [0, 3, 0];
    expect(inside(e, 0.2, 1.4, 0.2, 1.76)).toBe(false);
    e.on = true;
    expect(inside(e, 0.2, 1.4, 0.2, 1.76)).toBe(true);
    // (not over their head, nor stood beside them, nor with them up above you)
    expect(inside(e, 0.2, 0, 0.2, 1.76)).toBe(false);
    expect(inside(e, 0.7, 1.4, 0, 1.76)).toBe(false);
    expect(inside(e, 0, 3.2, 0, 1.76)).toBe(false);
  });

  it('keeps a ball in your hands far enough out to see round', () => {
    expect(ballOut(0.15, 0.05)).toBeGreaterThan(0.18);
    expect(ballOut(0.5, 0)).toBe(0);
    expect(ballOut(0.1, -0.7)).toBe(0);
  });
});

describe('the keys, and the way you’re turned', () => {
  it('go by where you’re looking', () => {
    const near = (a: [number, number], b: [number, number]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
    near(byCourt(0.3, 1, 1.1, 1.1), [0.3, 1]);
    // (looking to the left of the net, on is left; and right round, everything's the other way)
    near(byCourt(0, 1, Math.PI / 2, 0), [-1, 0]);
    near(byCourt(1, 0, Math.PI / 2, 0), [0, 1]);
    near(byCourt(0.4, 1, Math.PI, 0), [-0.4, -1]);
  });

  it('never so far round from the way you’re looking that your own arms are across it', () => {
    expect(squareTo(0.2, 0)).toBeCloseTo(0.2, 9);
    expect(squareTo(2, 0)).toBeCloseTo(SQUARE, 9);
    expect(squareTo(-3, 3)).toBeCloseTo(3 + 2 * Math.PI - 6, 6);
  });
});

describe('a whole game of it', () => {
  // (a screen on a desk, and a phone held up)
  const SCREENS = [[1.6, 70], [0.46, 90]] as const;

  it('volleyball: the ball’s there to be seen whenever it’s yours to play, and most of the rest of the time; and it’s no ride', () => {
    replays.on = false;
    for (const [aspect, fov] of SCREENS) {
      const w = watcher(aspect, fov);
      for (const seed of [1, 2]) {
        playVolley(seed, true, (me, dt) =>
          w.frame(
            me,
            dt,
            (function* () {
              if (volley.phase !== 'rally' || !volleyInside.flight()?.live) return;
              const c = volley.cue;
              const left = c && c.who === 'you' ? c.T - c.t : -1;
              yield ['rally', volley.ball!] as const;
              if (left > 0.1 && left < 0.6) yield [volleyInside.next().n === 3 ? 'hit' : 'pass', volley.ball!] as const;
            })(),
          ),
        );
      }
      const { out } = w;
      console.log(`volleyball at ${aspect}: seen ${Object.keys(out.seen).map((k) => `${k} ${Math.round(share(out, k) * 100)}%`)}; turning ${(average(out.turning) * DEG).toFixed(0)}°/s, thrown about ${mostly(out.jolts, 0.95).toFixed(0)} m/s²`);
      expect(out.seen.pass[0]).toBeGreaterThan(300);
      expect(share(out, 'pass')).toBeGreaterThan(0.93);
      expect(share(out, 'hit')).toBeGreaterThan(0.88);
      expect(share(out, 'rally')).toBeGreaterThan(0.8);
      expect(average(out.turning) * DEG).toBeLessThan(45);
      expect(mostly(out.turning, 1)).toBeLessThan(TURN_MOST * 1.5);
      expect(mostly(out.gathering, 1)).toBeLessThan(TURN_PUSH * 1.5);
      expect(mostly(out.jolts, 0.95)).toBeLessThan(35);
    }
  }, 60000);

  it('the 2-on-2: the rim, with the ball in your hands a moment; whoever has it, otherwise', () => {
    replays.on = false;
    for (const [aspect, fov] of SCREENS) {
      const w = watcher(aspect, fov);
      let had = 0;
      let who: unknown = null;
      for (const seed of [1, 2, 3])
        playHoops(seed, GOOD, 150, (s, dt) => {
          had = match.holder === who ? had + dt : 0;
          who = match.holder;
          w.frame(
            s,
            dt,
            (function* () {
              if (match.phase !== 'live' || had < 0.8 || !match.holder) return;
              const o = match.holder;
              if (o === 'you') yield ['rim', match.hoop!] as const;
              // (more than an arm's length off: shoulder to shoulder with you, they're out of the corner of your eye)
              else if (Math.hypot(o.x - s.x, o.z - s.z) > 1) yield [o === match.mate ? 'mate' : 'them', { x: o.x, y: o.y + o.hop + 1.2, z: o.z }] as const;
            })(),
          );
        });
      const { out } = w;
      console.log(`2-on-2 at ${aspect}: seen ${Object.keys(out.seen).map((k) => `${k} ${Math.round(share(out, k) * 100)}%`)}; turning ${(average(out.turning) * DEG).toFixed(0)}°/s, thrown about ${mostly(out.jolts, 0.95).toFixed(0)} m/s²`);
      expect(out.seen.rim[0]).toBeGreaterThan(300);
      expect(share(out, 'rim')).toBeGreaterThan(0.88);
      expect(share(out, 'mate')).toBeGreaterThan(0.75);
      expect(share(out, 'them')).toBeGreaterThan(aspect > 1 ? 0.8 : 0.6);
      expect(average(out.turning) * DEG).toBeLessThan(70);
      expect(mostly(out.turning, 1)).toBeLessThan(TURN_MOST * 1.5);
      expect(mostly(out.gathering, 1)).toBeLessThan(TURN_PUSH * 1.5);
    }
  }, 60000);

  it('has something to look at from the off, and lets go of it once it’s over', () => {
    startMatch(HOOPS[0]);
    expect(arena.look).toBeTruthy();
    expect(arena.shown).toBe(false);
    endMatch();
    expect(arena.look).toBe(null);
    joinVolley();
    const c = lawnCourts().volley!;
    startVolley(c.x - c.ux * 6, c.z - c.uz * 6);
    expect(arena.look).toBeTruthy();
    expect(arena.look!.home).toBe(arena.yaw);
    endVolley();
    expect(arena.look).toBe(null);
  });
});
