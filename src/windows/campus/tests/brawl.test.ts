/* A click's a punch, three quick ones a kick, and on round again (brawl.ts): the timing of it, who it gets, and what becomes of them. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ARM, BLOWS, LINK, armsLength, askBlow, brawl, brawlPush, endBrawl, pull, stepBrawl } from '../brawl';
import { letGoOf, strike } from '../strike';
import { GUARD, RigFight, SETTLED, during, type Blow } from '../brawlPose';
import { J } from '../fightBody';
import { endScraps } from '../scrap';
import { Act, people, populate, stepCrowd, type Person } from '../crowdSim';
import { clearFalls, stepFalls } from '../falls';
import { SNOW } from '../materials';
import { animateRunner, buildRunner, initialPlayer, type PlayerState, type RunnerAnim } from '../runner';
import { sfxQueue } from '../sfx';
import { shake } from '../blasts';
import { snowOut } from '../snowy';
import { didIt, stepAt, STEPS, watchFrom } from '../guide';
import { groundAt } from '../world';
import { mulberry } from './seeded';

const DT = 1 / 60;
let s: PlayerState;
let w: Person;
/** Open lawn, nobody else about */
const [X, Z] = [-140, 128];

const lookOf = () => ({ sk: null, size: 1 });
let clock = 0;
/** On by `t` seconds, as the scene does it: you, the crowd, the ragdolls; `each` frame first */
function on(t: number, each?: (f: number) => void) {
  for (let f = 0; f < Math.round(t / DT); f++) {
    each?.(f);
    clock += DT;
    stepBrawl(s, DT, true);
    const into = brawlPush();
    if (into) {
      s.x += into.vx * DT;
      s.z += into.vz * DT;
    }
    stepCrowd(DT, s, () => false);
    stepFalls(DT, clock, s, lookOf);
  }
}
/** Someone stood `d` m off, `side` m to your right, facing you */
function stood(d: number, side = 0): Person {
  for (const q of people) Object.assign(q, { home: [X + 90, Z, 0], rx: X + 90, x: X + 90, ox: 0, oz: 0, far: 90 });
  const p = people.find((q) => q !== w)!;
  const x = s.x - Math.sin(s.yaw) * d + Math.cos(s.yaw) * side;
  const z = s.z - Math.cos(s.yaw) * d - Math.sin(s.yaw) * side;
  Object.assign(p, { home: [x, z, 0], rx: x, rz: z, ox: 0, oz: 0, x, z, y: groundAt(x, z), hop: 0, vx: 0, vz: 0, vy: 0, react: Act.None, reactT: 0, fall: 0, limp: null, struck: null, rocked: null, scrap: null, hp: undefined, dust: undefined, away: undefined, seed: 0.5, far: d, yaw: Math.atan2(s.x - x, s.z - z) });
  return p;
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(mulberry(5));
  populate(30, X, Z);
  s = initialPlayer();
  Object.assign(s, { x: X, z: Z, y: groundAt(X, Z), yaw: 0.3, facing: 0.3 });
  stepCrowd(DT, s, () => true);
  // (a few to stand where they're put, and nobody else to walk into it)
  const some = people.filter((p) => p.kind === 'stand' && !p.play && !p.busk && !p.aloft).slice(0, 4);
  people.splice(0, people.length, ...some);
  for (const p of people) Object.assign(p, { home: [X + 90, Z, 0], rx: X + 90, x: X + 90, far: 90 });
  endBrawl();
  endScraps();
  brawl.hits.length = brawl.flying.length = 0;
  sfxQueue.length = 0;
  w = stood(1.3);
});
afterEach(() => {
  endBrawl();
  clearFalls();
  SNOW.amount.value = 0;
  shake.k = 0;
  vi.restoreAllMocks();
});

describe('a punch', () => {
  it('is thrown on the click, lands, and rocks them back: still on their feet', () => {
    askBlow();
    on(DT);
    expect(brawl.on && brawl.blow).toBe('jab');
    const d0 = Math.hypot(w.x - s.x, w.z - s.z);
    on(0.2);
    expect(brawl.hits.length).toBe(1);
    expect(w.react).toBe(Act.Stagger);
    expect(w.rocked).toBeTruthy();
    expect(sfxQueue.some((e) => e.kind === 'punch')).toBe(true);
    on(0.3);
    expect(brawl.on).toBe(false);
    expect(w.fall).toBe(0);
    // (you've stepped in to them, and they've gone back a little)
    expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeLessThan(d0 + 0.3);
  });

  it('three clicks run on into a jab, a cross and a kick, however early they’re pressed; and the kick rocks them back a step, still on their feet and in reach', () => {
    for (const gap of [5, 9, 16]) {
      endBrawl();
      w = stood(1.3);
      const thrown: string[] = [];
      const n0 = brawl.n;
      let top = 0;
      let n = n0;
      on(3, (f) => {
        if (f === 0 || f === gap || f === gap * 2) askBlow();
        if (brawl.n !== n) thrown.push(brawl.blow);
        n = brawl.n;
        top = Math.max(top, w.hop);
      });
      // (two in a moment are one kept for later, not two)
      expect(thrown.slice(0, 2)).toEqual(['jab', 'cross']);
      if (gap > 8) {
        expect(thrown).toEqual(['jab', 'cross', 'kick']);
        expect(top).toBeLessThan(0.1);
        expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeLessThan(2.1);
        expect(w.fall).toBe(0);
      }
    }
  });

  /** Clicking away, every `gap` frames, holding `key`, till they're off their feet: what was thrown, what landed, how far off they ever were */
  function clicking(gap: number, key: string | null, real: boolean) {
    endBrawl();
    brawl.real = real;
    Object.assign(s, { x: X, z: Z, y: groundAt(X, Z), vx: 0, vz: 0, vy: 0, airborne: false });
    s.keys.clear();
    if (key) s.keys.add(key);
    w = stood(1.3);
    const out = { thrown: [] as string[], missed: 0, far: 0, flew: 0 };
    let [n, v] = [brawl.n, brawl.version];
    let hit = true;
    for (let f = 0; f < 60 * 8 && !w.limp && !w.fall; f++) {
      if (f % gap === 0) askBlow();
      on(DT);
      // (the leap in the one that goes round and round: the scene's)
      if (s.airborne) {
        armsLength(s);
        s.vy -= 20 * pull() * DT;
        Object.assign(s, { x: s.x + s.vx * DT, y: s.y + s.vy * DT, z: s.z + s.vz * DT });
        if (s.y <= groundAt(s.x, s.z)) Object.assign(s, { y: groundAt(s.x, s.z), vy: 0, vx: 0, vz: 0, airborne: false });
      }
      if (brawl.n !== n) {
        if (!hit) out.missed++;
        out.thrown.push(brawl.blow);
        hit = false;
      }
      if (brawl.version !== v) hit = true;
      [n, v] = [brawl.n, brawl.version];
      out.far = Math.max(out.far, Math.hypot(w.x - s.x, w.z - s.z));
    }
    on(0.5, () => (out.flew = Math.max(out.flew, w.hop)));
    brawl.real = false;
    s.keys.clear();
    clearFalls();
    return out;
  }

  it('click on, and it’s round again: every one of them lands, whichever the third is, till the third time round sends them off', () => {
    for (const [key, third] of [[null, 'kick'], ['KeyW', 'whirl'], ['KeyS', 'sweep']] as const) {
      for (const gap of [6, 11, 20]) {
        const go = clicking(gap, key, false);
        expect(go.thrown, `${third}, clicked every ${gap} frames`).toEqual(['jab', 'cross', third, 'jab', 'cross', third, 'jab', 'cross', third]);
        expect(go.missed).toBe(0);
        expect(go.far).toBeLessThan(2.1);
        expect(go.flew).toBeGreaterThan(1.5);
      }
      // (in your own eyes, the second: and nobody's sent flying)
      const eyes = clicking(11, key, true);
      expect(eyes.thrown).toEqual(['jab', 'cross', third, 'jab', 'cross', third]);
      expect(eyes.missed).toBe(0);
      expect(eyes.flew).toBeLessThan(1);
    }
  });

  it('keeps you at arm’s length, however hard you’re pushing toward them', () => {
    w = stood(0.75);
    askBlow();
    on(DT);
    const [ux, uz] = [(w.x - s.x) / Math.hypot(w.x - s.x, w.z - s.z), (w.z - s.z) / Math.hypot(w.x - s.x, w.z - s.z)];
    const going = (along: number, aside: number) => {
      Object.assign(s, { vx: ux * along + uz * aside, vz: uz * along - ux * aside });
      armsLength(s);
      return [s.vx * ux + s.vz * uz, s.vx * uz - s.vz * ux];
    };
    // (not into them; but round them, and away)
    expect(going(4, 1.5)[0]).toBeCloseTo(0, 6);
    expect(going(4, 1.5)[1]).toBeCloseTo(1.5, 6);
    expect(going(-3, 0)[0]).toBeCloseTo(-3, 6);
    w = stood(1.3);
    brawl.at = w;
    expect(going(4, 0)[0]).toBeCloseTo(4, 6);
    // (and no hold on you once it's over)
    w = stood(0.75);
    Object.assign(brawl, { at: w, on: false, since: 1 });
    expect(going(4, 0)[0]).toBeCloseTo(4, 6);
  });

  it('takes them up with you after the third, too', () => {
    on(1.8, (f) => {
      if (f < 30 && f % 9 === 0) askBlow();
      if (f === 50) s.jump = true;
    });
    expect(brawl.blow).toBe('rise');
    expect(w.limp || w.react === Act.Knocked).toBeTruthy();
  });

  it('has them over it if you leave them be: it’s only one after another that adds up', () => {
    // (somebody who'd sooner not hit back)
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const kick = () => {
      w.ox += s.x - Math.sin(s.yaw) * 1.1 - w.x;
      w.oz += s.z - Math.cos(s.yaw) * 1.1 - w.z;
      on(DT);
      Object.assign(brawl, { step: 2, since: 0 });
      askBlow();
      on(1.2);
      expect(brawl.blow).toBe('kick');
    };
    for (let k = 0; k < 9; k++) {
      // (how much of them there is left's another matter: health.test.ts)
      w.hp = undefined;
      kick();
      expect(w.fall).toBe(0);
      on(5);
    }
  });

  it('goes on landing on somebody who’s a ragdoll on the ground: a fist jolts them where they lie, the foot at the end of it has them up off the grass again, and they’re not up while you’re at it', () => {
    // (put down)
    on(4, (f) => {
      if (!w.limp && f % 9 === 0) askBlow();
    });
    expect(w.limp).toBeTruthy();
    for (let f = 0; f < 600 && w.react !== Act.Down; f++) on(DT);
    expect(w.react).toBe(Act.Down);
    endBrawl();
    brawl.hits.length = 0;
    /** stood over them, facing them */
    const over = () => {
      const yaw = Math.atan2(-(w.x - (w.x - 0.9)), 0);
      Object.assign(s, { x: w.x - 0.9, z: w.z, y: groundAt(w.x - 0.9, w.z), vx: 0, vz: 0, vy: 0, airborne: false, yaw, facing: yaw });
      // (and it's not the end of them, for this)
      Object.assign(w, { far: 0.9, hp: undefined });
    };
    // a jab: it lands, down where they are, and they're not sent anywhere
    over();
    const [x0, z0] = [w.x, w.z];
    askBlow();
    let high = 0;
    on(0.6, () => (high = Math.max(high, w.hop)));
    expect(brawl.blow).toBe('jab');
    // (thrown down at them)
    expect(brawl.ground).toBe(true);
    expect(brawl.hits.length).toBe(1);
    expect(brawl.hits[0].y - w.y).toBeLessThan(0.6);
    expect(high).toBeLessThan(0.35);
    expect(Math.hypot(w.x - x0, w.z - z0)).toBeLessThan(1);
    expect(w.limp).toBeTruthy();
    // and on, and on: every one of them lands, and they stay down for it
    let ups = 0;
    const count = () => (ups += w.react === Act.GetUp || !w.limp ? 1 : 0);
    for (let k = 0; k < 6; k++) {
      // (once they've come to rest from the last)
      for (let f = 0; f < 600 && w.react !== Act.Down; f++) on(DT, count);
      over();
      const n = brawl.hits.length;
      askBlow();
      on(0.1, count);
      for (let f = 0; f < 90 && brawl.on; f++) on(DT, count);
      expect(brawl.hits.length, `${k}`).toBeGreaterThan(n);
    }
    expect(ups).toBe(0);
    // three, quickly: the kick at the end of it has them off across the grass again
    for (let f = 0; f < 600 && w.react !== Act.Down; f++) on(DT);
    endBrawl();
    over();
    high = 0;
    // (whatever you're holding, it's a foot down on them, and never the one that goes round and round)
    s.keys.add('KeyW');
    const thrown = new Set<string>();
    let far = 0;
    on(6, (f) => {
      if (high < 0.5 && f % 9 === 0) askBlow();
      if (brawl.on && high < 0.5) thrown.add(`${brawl.blow}${brawl.ground ? ' down' : ''}`);
      w.hp = undefined;
      high = Math.max(high, w.hop);
      far = Math.max(far, Math.hypot(w.x - s.x, w.z - s.z));
    });
    s.keys.clear();
    expect([...thrown].sort()).toEqual(['cross down', 'jab down', 'kick down']);
    // (up off the grass with it, and not off across the lawn)
    expect(high).toBeGreaterThan(0.5);
    expect(far).toBeLessThan(4);
  });

  it('is only ever a jab if you leave it too long', () => {
    const thrown: string[] = [];
    let n = brawl.n;
    on(4, (f) => {
      if (f % 60 === 0) askBlow();
      if (brawl.n !== n) thrown.push(brawl.blow);
      n = brawl.n;
    });
    expect(1).toBeGreaterThan(BLOWS.jab.len + LINK);
    expect(new Set(thrown)).toEqual(new Set(['jab']));
  });

  it('everything about it slows as it lands, most for the kick, and never to a stop; and then goes on', () => {
    const slowest: Record<string, number> = {};
    let jump = 0;
    let was = 1;
    on(2, (f) => {
      if (f === 0 || f === 12 || f === 28) askBlow();
      slowest[brawl.blow] = Math.min(slowest[brawl.blow] ?? 1, brawl.rate);
      jump = Math.max(jump, brawl.rate - was);
      was = brawl.rate;
    });
    expect(slowest.jab).toBeLessThan(0.6);
    expect(slowest.cross).toBeLessThan(slowest.jab);
    expect(slowest.kick).toBeLessThan(slowest.cross);
    expect(slowest.kick).toBeGreaterThan(0.05);
    // (and comes out of it over a few frames)
    expect(jump).toBeLessThan(0.35);
    expect(brawl.on).toBe(false);
    expect(brawl.rate).toBeGreaterThan(0.98);
  });

  it('steps in to somebody a stride away, turns to somebody off to the side, and leaves alone who’s behind you', () => {
    w = stood(2.2);
    askBlow();
    on(0.4, (f) => f === 10 && askBlow());
    expect(brawl.hits.length).toBeGreaterThan(0);
    endBrawl();
    brawl.hits.length = 0;
    w = stood(1, 0.8);
    askBlow();
    on(0.3);
    expect(brawl.hits.length).toBe(1);
    endBrawl();
    brawl.hits.length = 0;
    w = stood(-1);
    askBlow();
    on(0.3);
    expect(brawl.hits.length).toBe(0);
    expect(w.react).toBe(Act.None);
  });

  it('gets nobody who isn’t there, nor anyone twice', () => {
    w = stood(6);
    on(1.8, (f) => (f === 0 || f === 10 || f === 22) && askBlow());
    expect(brawl.hits.length).toBe(0);
    endBrawl();
    w = stood(1.2);
    on(1.8, (f) => (f === 0 || f === 10 || f === 22) && askBlow());
    expect(brawl.hits.length).toBe(3);
  });

  it('stops the moment you’re doing something else, and nobody’s left hanging', () => {
    on(0.6, (f) => (f === 0 || f === 10 || f === 22) && askBlow());
    stepBrawl(s, DT, false);
    expect(brawl.on).toBe(false);
    expect(brawl.rate).toBe(1);
    for (const v of [w.x, w.y, w.z, w.ox, w.oz]) expect(Number.isFinite(v)).toBe(true);
  });

  it('nobody has a snowball to throw back without snow; with it, some do', () => {
    const back = (snow: number) => {
      SNOW.amount.value = snow;
      expect(snowOut()).toBe(snow > 0.5);
      let n = 0;
      for (let k = 0; k < 30; k++) {
        const p = stood(4);
        Object.assign(p, { react: Act.Stagger, reactT: 0.59, thrown: false });
        stepCrowd(DT, s, () => false);
        stepCrowd(DT, s, () => false);
        if (p.react === Act.Throw) n++;
      }
      return n;
    };
    expect(back(0)).toBe(0);
    expect(back(1)).toBeGreaterThan(3);
  });
});

describe('how it looks', () => {
  /** You, through these blows at these times, drawn as the scene does it: each frame's joints and feet */
  function film(at: Record<number, Blow>, frames: number, each: (f: number, rig: ReturnType<typeof buildRunner>, fight: RigFight, face: number) => void, ground: (f: number) => boolean = () => false) {
    const rig = buildRunner();
    const anim: RunnerAnim = { phase: 0, time: 0, air: 0, bank: 0 };
    const fight = new RigFight();
    let blow: Blow | null = null;
    let t = 0;
    for (let f = 0; f < frames; f++) {
      if (at[f]) [blow, t] = [at[f], 0];
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.set(0, 0, 0);
      animateRunner(rig, anim, 0, false, 0, DT, () => 0);
      const move = blow ? (t < BLOWS[blow].len ? during(blow, t, false, ground(f)) : t < BLOWS[blow].len + 0.2 ? { as: GUARD, quick: SETTLED } : null) : null;
      const r = fight.step(rig, move, 0, 0, 0, 0, 0, 0, false, DT);
      if (r) rig.root.rotation.set(r.tip, r.turn, r.roll, 'YXZ');
      rig.root.updateMatrixWorld(true);
      each(f, rig, fight, t);
      t += DT;
    }
    rig.dispose();
  }
  // (and straight out of the kick into the next)
  const COMBO = { 2: 'jab', 16: 'cross', 36: 'kick', 76: 'jab', 90: 'cross', 110: 'kick' } as const;
  const v = new THREE.Vector3();

  it('goes straight out in front of you, at a face or a chest; and the other hand stays at your chin', () => {
    for (const blow of ['jab', 'cross', 'kick'] as const) {
      let best = -Infinity;
      const at = new THREE.Vector3();
      const chin = new THREE.Vector3();
      film({ 0: blow }, 40, (_f, rig, _fight, t) => {
        if (t < BLOWS[blow].hit[0] || t > BLOWS[blow].hit[1] + 0.03) return;
        (blow === 'jab' ? rig.hands[0] : blow === 'cross' ? rig.hands[1] : rig.soles[3]).getWorldPosition(v);
        if (v.z < best) return;
        best = v.z;
        at.copy(v);
        rig.hands[blow === 'jab' ? 1 : 0].getWorldPosition(chin);
      });
      const fist = blow !== 'kick';
      expect(at.z, blow).toBeGreaterThan(fist ? 0.5 : 0.7);
      expect(Math.abs(at.x), blow).toBeLessThan(0.3);
      expect(at.y, blow).toBeGreaterThan(fist ? 1.2 : 0.85);
      expect(at.y, blow).toBeLessThan(1.7);
      if (fist) expect(chin.y, blow).toBeGreaterThan(1.15);
    }
  });

  it('is smooth: through all three and out again no joint jolts, and it never stops dead in the middle', () => {
    const last: number[][] = [];
    let worst = 0;
    let where = '';
    let still = 0;
    let dead = 0;
    film(COMBO, 205, (f, rig, _fight, t) => {
      const now = [rig.spine, rig.neck, ...rig.hip, ...rig.knee, ...rig.ankle, ...rig.shoulder, ...rig.elbow].flatMap((o) => [o.rotation.x, o.rotation.z]);
      last.push(now);
      if (last.length > 3) last.shift();
      if (last.length < 3) return;
      let going = 0;
      now.forEach((q, i) => {
        const jolt = Math.abs(q - 2 * last[1][i] + last[0][i]);
        going = Math.max(going, Math.abs(q - last[1][i]));
        if (jolt > worst) [worst, where] = [jolt, `joint ${i} at frame ${f}, ${t.toFixed(2)} s in`];
      });
      // (between the first and the end of the last kick's follow-through)
      still = f > 3 && f < 154 && going < 0.0005 ? still + 1 : 0;
      dead = Math.max(dead, still);
    });
    expect(worst, where).toBeLessThan(0.45);
    expect(dead).toBeLessThan(2);
  });

  it('is thrown down at somebody lying on the ground: bent over them, a fist driven down, and for the kick a knee up and the foot down on them', () => {
    for (const blow of ['jab', 'cross', 'kick', 'finish', 'flickL', 'hookR', 'spun'] as const) {
      const m = BLOWS[blow];
      const foot = !!m.send;
      const right = foot || ARM[blow] === 1;
      let [low, lifted, other, hips, under, turned] = [Infinity, 0, 0, 0, Infinity, 0];
      const at = new THREE.Vector3();
      film(
        { 0: blow },
        Math.round(m.len / DT),
        (_f, rig, _fight, t) => {
          for (const o of [...rig.hands, ...rig.ankle, ...rig.knee, rig.neck]) under = Math.min(under, o.getWorldPosition(v).y);
          turned = Math.max(turned, Math.abs(rig.root.rotation.y));
          (foot ? rig.ankle[1] : rig.hands[right ? 1 : 0]).getWorldPosition(v);
          if (t < m.hit[0]) lifted = Math.max(lifted, v.y);
          if (t < m.hit[0] || t > m.hit[1] || v.y > low) return;
          low = v.y;
          at.copy(v);
          other = rig.hands[right ? 0 : 1].getWorldPosition(v).y;
          hips = rig.body.getWorldPosition(v).y;
        },
        () => true,
      );
      // down where they are, out in front of you; and nothing of you through the grass, nor any going round
      expect(low, blow).toBeLessThan(foot ? 0.3 : 0.42);
      expect(at.z, blow).toBeGreaterThan(0.3);
      expect(Math.abs(at.x), blow).toBeLessThan(0.3);
      expect(under, blow).toBeGreaterThan(-0.02);
      expect(turned, blow).toBeLessThan(0.6);
      if (foot) {
        // (the knee up first, and you still stood up)
        expect(lifted, blow).toBeGreaterThan(0.45);
        expect(hips, blow).toBeGreaterThan(0.65);
      } else {
        // (bent right over them, the other hand still up)
        expect(hips, blow).toBeLessThan(0.7);
        expect(other, blow).toBeGreaterThan(0.55);
      }
    }
  });

  it('and the fist, or the foot, is on them as it lands, wherever about you they’re lying', () => {
    for (const blow of ['jab', 'cross', 'kick', 'flickR'] as const) {
      for (const [dx, dz] of [[0, 0.62], [0.25, 0.5], [-0.3, 0.75], [0, 1.1]]) {
        const m = BLOWS[blow];
        const lying = { x: dx, y: 0, z: dz, hop: 0.03, limp: {}, look: w.look } as unknown as Person;
        let best = Infinity;
        letGoOf();
        film(
          { 0: blow },
          Math.round(m.len / DT),
          (_f, rig, _fight, t) => {
            Object.assign(brawl, { on: true, blow, t, at: lying, ground: true, rush: 0 });
            strike(rig, 0, 0, DT);
            rig.root.updateMatrixWorld(true);
            if (t < m.hit[0] - 0.01 || t > m.hit[1]) return;
            (m.send ? rig.ankle[1] : rig.hands[ARM[blow]!]).getWorldPosition(v);
            // (as near them as it gets: they're only so far out in front of you)
            const d = Math.hypot(dx, dz);
            const out = Math.min(d, m.send ? 0.55 : 0.8) / d;
            best = Math.min(best, Math.hypot(v.x - dx * out, v.y - 0.23, v.z - dz * out));
          },
          () => true,
        );
        endBrawl();
        letGoOf();
        expect(best, `${blow} at ${dx}, ${dz}`).toBeLessThan(0.2);
      }
    }
  });

  it('is as smooth as the rest: from one of those into the next, and back up out of it', () => {
    const last: number[][] = [];
    let worst = 0;
    let where = '';
    // (down at them for the first three, and stood up again for the next)
    film(
      COMBO,
      205,
      (f, rig, _fight, t) => {
        const now = [rig.spine, rig.neck, ...rig.hip, ...rig.knee, ...rig.ankle, ...rig.shoulder, ...rig.elbow].flatMap((o) => [o.rotation.x, o.rotation.z]);
        last.push(now);
        if (last.length > 3) last.shift();
        if (last.length < 3) return;
        now.forEach((q, i) => {
          const jolt = Math.abs(q - 2 * last[1][i] + last[0][i]);
          if (jolt > worst) [worst, where] = [jolt, `joint ${i} at frame ${f}, ${t.toFixed(2)} s in`];
        });
      },
      (f) => f < 76,
    );
    expect(worst, where).toBeLessThan(0.45);
  });

  it('and so are the spinning ones, and the ones in the air: round, or over, at a pace, and never a jerk', () => {
    for (const blow of ['whirl', 'sweep', 'rise', 'nair', 'fair', 'bair', 'uair', 'dair'] as const) {
      const rig = buildRunner();
      const fight = new RigFight();
      const last: number[][] = [];
      let worst = 0;
      let where = '';
      let quickest = 0;
      let turned = 0;
      let was: number[] | null = null;
      const off = blow !== 'sweep';
      for (let f = 0; f < 75; f++) {
        const t = f * DT;
        rig.root.rotation.set(0, 0, 0);
        const r = fight.step(rig, t < BLOWS[blow].len ? during(blow, t) : t < BLOWS[blow].len + 0.25 ? { as: GUARD, quick: SETTLED } : null, 0, 0, 0, 0, 0, 0, off, DT);
        const now = [rig.spine, rig.neck, ...rig.hip, ...rig.knee, ...rig.shoulder, ...rig.elbow].flatMap((o) => [o.rotation.x, o.rotation.z]);
        last.push(now);
        if (last.length > 3) last.shift();
        if (last.length === 3 && f > 3) {
          now.forEach((q, i) => {
            const jolt = Math.abs(q - 2 * last[1][i] + last[0][i]);
            if (jolt > worst) [worst, where] = [jolt, `${blow}: joint ${i} at ${t.toFixed(2)}`];
          });
        }
        const at = r ? [r.turn, r.tip] : [0, 0];
        if (was) {
          const d = at.map((v, i) => Math.atan2(Math.sin(v - was![i]), Math.cos(v - was![i])));
          quickest = Math.max(quickest, Math.abs(d[0]), Math.abs(d[1]));
          turned += d[0] + d[1];
        }
        was = at;
      }
      rig.dispose();
      expect(worst, where).toBeLessThan(0.45);
      expect(quickest, blow).toBeLessThan(0.6);
      // (whole turns, and back facing the way you were)
      expect(Math.abs(turned / (Math.PI * 2)), blow).toBeCloseTo(blow === 'whirl' ? 2 : ['sweep', 'rise', 'nair', 'uair'].includes(blow) ? 1 : 0, 0);
    }
  });

  it('is stood on its feet: one that’s down stays exactly where it was put', () => {
    const was: (THREE.Vector3 | null)[] = [null, null];
    let slid = 0;
    let steps = 0;
    film(COMBO, 120, (_f, rig, fight) => {
      const { feet, hold, at } = fight.body;
      feet.forEach((foot, i) => {
        const down = fight.showing && hold > 0.999 && foot.k >= 1 && (i === 0 || at[J.Kick] < 0.001);
        if (foot.k > 0 && foot.k < 0.2) steps++;
        if (!down) {
          was[i] = null;
          return;
        }
        const now = rig.ankle[i].getWorldPosition(new THREE.Vector3());
        if (was[i]) slid = Math.max(slid, Math.hypot(now.x - was[i]!.x, now.z - was[i]!.z));
        was[i] = now;
      });
    });
    expect(steps).toBeGreaterThan(1);
    expect(slid).toBeLessThan(0.03);
  });

  it('goes all the way round with the kick, and never back the way it came', () => {
    let round = 0;
    let back = 0;
    let last = 0;
    film({ 0: 'kick' }, 110, (f, rig) => {
      const y = new THREE.Euler().setFromQuaternion(rig.root.quaternion, 'YXZ').y;
      const d = Math.atan2(Math.sin(y - last), Math.cos(y - last));
      last = y;
      if (f > 12) {
        round += d;
        back = Math.min(back, d);
      }
    });
    expect(round).toBeGreaterThan(5.5);
    expect(back).toBeGreaterThan(-0.12);
  });

  it('leaves nothing behind in the run once it’s over', () => {
    const joints = (r: ReturnType<typeof buildRunner>) => [r.pelvis, r.spine, r.neck, ...r.hip, ...r.knee, ...r.ankle, ...r.shoulder, ...r.elbow].map((o) => [o.rotation.x, o.rotation.y, o.rotation.z]);
    const [a, b] = [buildRunner(), buildRunner()];
    const [p, q]: RunnerAnim[] = [0, 1].map(() => ({ phase: 0, time: 0, air: 0, bank: 0 }));
    const fight = new RigFight();
    for (let k = 0; k < 90; k++) {
      animateRunner(a, p, 3, false, 0, DT, () => 0);
      animateRunner(b, q, 3, false, 0, DT, () => 0);
      fight.step(a, k < 20 ? during('kick', k * DT) : null, 0, 0, 0, 0, 0, 0, false, DT);
    }
    expect(fight.showing).toBe(false);
    joints(a).forEach((j, i) => j.forEach((w, k) => expect(w, `joint ${i} ${'xyz'[k]}`).toBeCloseTo(joints(b)[i][k], 6)));
    expect(a.body.position.y).toBeCloseTo(b.body.position.y, 6);
    a.dispose();
    b.dispose();
  });
});

describe('the guide', () => {
  it('teaches what a click does just now: a punch, or with snow about, a snowball', () => {
    const i = STEPS.findIndex((q) => q.id === 'throw');
    expect(stepAt(i).say).toMatch(/punch/i);
    expect(stepAt(i).touch).toEqual(['Punch']);
    const watch = watchFrom(s);
    expect(didIt('throw', s, 0, watch)).toBe(false);
    askBlow();
    on(DT);
    expect(didIt('throw', s, 0, watch)).toBe(true);
    SNOW.amount.value = 1;
    expect(stepAt(i).say).toMatch(/snowball/i);
  });
});
