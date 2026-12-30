/* How a fight reads, held to numbers (the pictures are tests/octagonAudit.test.ts's): that one that misses goes on past where it was
   going and has to be got back from; that one that's stopped on the arms is felt by both of them; that the harder they're hit the
   more of them goes, and never the same way twice running; that they're over the foot that's down; that a hand's not through their
   own leg when it's up; and that, a whole fight long, they're not stood in each other or on each other's feet. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bodiesIn, type HumanModel } from '../humans';
import { Actor, drawPair } from '../octagonActor';
import { LEG_GIVES, twoBones } from '../octagonBody';
import { autopilot, endFight, RISE, startFight, stepFight } from '../octagonGame';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { fight, hands, say, since, type Landed } from '../octagonState';
import { buildRunner, fitRig } from '../runner';
import { between, inFloor, inOther, inSelf, isTrunk, rodsOf } from './octagonLook';

let bodies: Record<'m' | 'f', HumanModel>;
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/fighters.bin.gz', import.meta.url))));
  const all = await bodiesIn(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  bodies = { m: all.find((m) => m.sex === 'male')!, f: all.find((m) => m.sex === 'female')! };
});
const DT = 1 / 60;
const STEPPED = 0.175;
const LATE = 0.2;
const CHAINED = 0.15;
// (stepping in: how much further in they may be, as it lands, for a guard that came up five frames before than for one up all along,
// any one strike and over all of them (m): with nothing taken off for where it's still coming back from that's 17 cm and 8.6. A
// knee out to the side of a foot that's in the air, on average (m): 18.4 cm without its being turned the way they're going. And
// the two of them closing as they throw: how far into each other, and for what share of frames: 12.1 cm and 0.4% without the
// step in being kept short for it)
const STEPS_ON = 0.13;
const STEPS_ON_MEAN = 0.065;
const KNEE_OUT = 0.15;
const CLOSED = 0.09;
const CLOSED_SHARE = 0.001;
const CLOSED_SUM = 0.7;
// (put down with an arm or a leg out, throwing: the most any of it may jump as they go (m). From what they'd have been told to be
// next, stood still and with their joints put straight back to where a body's go, it's 32.6 cm)
const DOWNED = 0.2;
// (and all the way down after that, whatever they were throwing: how many times any of it jumps as far as that, in 480 of them, and the
// most. With a joint that's gone past the OTHER end of what it's allowed left be till it's no longer excused the end it began past, and
// put back all at once then, it's 11 times and 38.7 cm, a third of a second after they go; with an arm pushed out of a leg as fast as
// it will go, 3. It's a count of a few frames in fifty thousand, of a fist or a foot slapping the canvas as they land, and it's 0 to 4
// from one build to the next with nothing to do with falling changed: what it's there to catch is the 11)
const FELL = 5;
const FELL_MOST = 0.3;
// (a kick at the legs of somebody with a leg up, kicking: how high its foot may get (of a leg), and the most the leg may jump (m).
// Thrown at whichever leg's the nearer, up or not, the foot's gone up after their thigh to 126% of a leg: over their own hips)
const KICKED_UP = 0.75;
const KICKED_JUMP = 0.2;
// (and at a leg that's bent under them, how far off it as it lands (m): 3.5 cm, with the leg kicked from under them while this
// one's on its way, which is as it was before any of this and is what's left of it having to go after a leg that's gone)
const KICKED_OFF = 0.04;
// (a punch stepped in with a long way, on from another: how far down into their knees they may be for it (m), and the most a leg may
// jump. With the back foot left where it is till the front one's nearly down, they're 18.5 cm down between the two: and 33 cm, in a
// whole fight, with a knee 24 cm from where it was going as it's snatched up after them)
const SAT = 0.12;
const SAT_JUMP = 0.15;
// (hit again while hurt and loose: how many times an elbow or a fist of theirs goes over 15 cm in a frame, in 10,000 frames of it, and
// the most (m). With all of them going from one drawing to the next on a spring, which is at its hardest the frame it starts, it's 45
// times and 22.9 cm; with all of them eased into it, 6 and 16.2 cm, but then the head's a quarter slower off a punch for its first
// two frames, which is no way to be hit. So the head and the middle of them are sprung, hit, and the arms eased: 32 times, 20.2 cm)
const ARM_JUMPS = 38;
const HURT_JUMP = 0.215;
// (and hurt, and throwing: the most an elbow or a fist of theirs may jump as the arm's taken up from where it hangs (m). NOT put
// right: it's 26.2 cm as it stands, the arm folded up against its own shoulder on the way from hanging to held, and this only keeps it
// from getting worse. Swung round the shoulder from the one to the other, it's 22 cm here and 23 cm, 15 times, hit again while hurt)
const HURT_THROWS = 0.3;
// (hit clean: how far the bottom of their neck's gone two frames on, for a blow of 1 (m). 18.8 cm; eased into it, 13.6)
const SNAPS = 0.165;
const ARM_JUMP = 0.25;
// (on the canvas, and getting up off it: the share of frames any of them is more than this far (m) into the rest of them. Without an
// arm being kept out of a leg, or a leg out of the chest, as they lie there, it's 17.8% of the frames down and 5.6% getting up; and with a forearm kept
// out of their chest only from halfway along it, and not from the elbow, 19.5% down (27.1% with neither); and with
// only the ends of each bone kept out of the ends of the others, and not the whole length of a shin out of a shin, or of an arm
// out of one, 7.7%. Pushed out as fast as it will go, and not eased, a fist is
// flung half a metre in a frame as they land, one fight in a hundred: which nothing here has happen, and only whole fights show)
const IN_SELF = 0.03;
const LAIN = 0.06;
const RISEN = 0.03;
// (nor are they in the canvas: over 3 cm into it 0.3% of the frames down and 1.7% getting up, and never more than 4 cm. Without the
// point of a shoulder being something they lie on it's 5.7% down, on their side; and without a foot being put back out of the canvas
// as far as it's in, one that's been kicked from under them is 8.1 cm into it as they go)
const SUNK = 0.02;
/** and by over 2 cm, lying there or getting up */
const SUNK_BIT = 0.02;
const SUNK_UP = 0.04;
const SUNK_MOST = 0.06;
const PUNCHED = 0.2;
const TURNED = 0.15;
const ON_LEG = 0.06;
const ON_LEG_SHARE = 0.002;
// (an arm part theirs and part hanging: over 4 cm into their own chest or belly 1.7% of the frames, put straight from where it's held
// to where it hangs, which is through them; 2.9% with the forearm kept out of the ribs from halfway along it and not from the
// elbow as well. Taken round them by how far round them it is, and not put out from them, it's somewhere else altogether whenever
// that's reckoned across: twenty times the jumps, over whole fights. The deepest it's ever in is not put right: 15 cm, the once)
const ARM_IN = 0.18;
const ARM_IN_SHARE = 0.008;
const THROUGH = 0.1;
const actor = (b: 'm' | 'f', seed: number) => {
  const rig = buildRunner();
  return new Actor(rig, fitRig(rig, bodies[b].skeleton), seed);
};
/** Two of them squared up, this far apart: you (0) facing +x, them (1) facing you */
function pair(far: number, sex: 'm' | 'f' = 'm', lead: 1 | -1 = 1) {
  startFight(0);
  fight.phase = 'fight';
  const [p, q] = fight.fighters;
  Object.assign(p, { x: -far / 2, z: 0, yaw: Math.PI / 2, act: 'guard', lead });
  Object.assign(q, { x: far / 2, z: 0, yaw: -Math.PI / 2, act: 'guard' });
  const actors: [Actor, Actor] = [actor(sex, 0.37), actor(sex, 1.81)];
  let last = fight.said;
  const step = (dt = DT) => {
    fight.clock += dt;
    fight.t += dt;
    for (const f of fight.fighters) {
      f.t += dt;
      if (f.strike) f.strike.t += dt * f.strike.pace;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
    }
    for (const e of fight.events.slice(fight.events.length - (fight.said - last))) actors[e.on].feel(e, actors[e.by]);
    last = fight.said;
    drawPair(actors, dt);
  };
  for (let i = 0; i < 60; i++) step();
  return { actors, step, you: p, them: q };
}
type Bout = ReturnType<typeof pair>;
let nth = 0;
/** You throw one and it goes `how`; `each` frame of it (`t` from when it lands), and for `after` seconds once it's over */
function thrown(b: Bout, id: StrikeId, how: Landed, power: number, each: (t: number) => void, after = 0.5) {
  const { you, them, step } = b;
  const m = STRIKES[id];
  Object.assign(you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
  let done = false;
  for (let t = 0; t < m.end + after; t += DT) {
    if (you.strike && !done && you.strike.t + DT >= m.hit) {
      done = true;
      you.strike.landed = how;
      step();
      say({ kind: 'land', by: 0, on: 1, strike: id, zone: m.zone, landed: how, power });
      if (how === 'clean') Object.assign(them, { act: 'hit', t: 0 });
    } else step();
    if (them.act === 'hit' && them.t > 0.32) Object.assign(them, { act: 'guard', t: 0 });
    if (you.strike && you.strike.t >= m.end) Object.assign(you, { act: 'guard', t: 0, strike: null });
    each(t - m.hit);
  }
}
const near = (id: StrikeId) => Math.max(STRIKES[id].near + 0.1, STRIKES[id].reach * 0.82);
const SAY = !!process.env.OCTAGON_SAY;
const tell = (s: string) => SAY && process.stderr.write(`  ${s}\n`);

// (these throw every blow at everybody, a frame at a time: seconds each here, and several times that on a machine that's shared)
vi.setConfig({ testTimeout: 180_000 });

describe('one that misses', () => {
  /** How far past their own hips their neck gets (the way they face), at the most; whether a foot's moved; and how far off where
      they started they still are, half a second after it's over */
  const gone = (id: StrikeId, how: Landed) => {
    const b = pair(near(id));
    const { body } = b.actors[0];
    const lean0 = body.neck.x - body.hips.x;
    let [lean, stepped, turn] = [0, false, 0];
    // (how far round they are: by the shoulders, or the hips, for a kick)
    const across = STRIKES[id].limb === 'leg' ? body.hip : body.shoulder;
    const round = () => Math.atan2(across[1].x - across[0].x, across[1].z - across[0].z);
    const yaw0 = round();
    thrown(b, id, how, 0.6, (t) => {
      if (t < 0) return;
      lean = Math.max(lean, body.neck.x - body.hips.x - lean0);
      const yaw = round();
      turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(yaw - yaw0), Math.cos(yaw - yaw0))));
      if (body.feet.some((f) => f.k < 1)) stepped = true;
    });
    const left = Math.abs(body.neck.x - body.hips.x - lean0);
    endFight();
    return { lean, stepped, left, turn };
  };
  it('goes on past where it was going, and is got back from', () => {
    const bad: string[] = [];
    for (const id of ['cross', 'overhand', 'bodyCross', 'rearHook', 'leadHook', 'rearBodyKick', 'rearHeadKick', 'rearLegKick'] as StrikeId[]) {
      const [hit, miss] = [gone(id, 'clean'), gone(id, 'slipped')];
      tell(`${id}: lean ${(hit.lean * 100).toFixed(1)} -> ${(miss.lean * 100).toFixed(1)} cm, turn ${hit.turn.toFixed(2)} -> ${miss.turn.toFixed(2)}, stepped ${miss.stepped}, left ${(miss.left * 100).toFixed(1)} cm`);
      const straight = STRIKES[id].path !== 'round';
      if (straight ? !(miss.lean > hit.lean + 0.03 && miss.stepped) : !(miss.turn > hit.turn + 0.15)) bad.push(`${id} goes no further for missing`);
      if (!(miss.left < 0.04)) bad.push(`${id}: still ${(miss.left * 100).toFixed(1)} cm over, half a second after`);
    }
    expect(bad).toEqual([]);
  });
});

describe('one that is stopped on the arms', () => {
  it('puts them back, the more the heavier it was', () => {
    const backs: number[] = [];
    for (const id of ['jab', 'cross', 'rearBodyKick', 'rearHeadKick'] as StrikeId[]) {
      const b = pair(near(id));
      Object.assign(b.them, { block: 1, low: STRIKES[id].zone !== 'head' });
      for (let i = 0; i < 20; i++) b.step();
      const them = b.actors[1].body;
      const [x0, n0] = [them.hips.x, them.neck.x - them.hips.x];
      let [back, rock] = [0, 0];
      thrown(b, id, 'blocked', 0.6, (t) => {
        if (t < 0) return;
        back = Math.max(back, them.hips.x - x0);
        rock = Math.max(rock, them.neck.x - them.hips.x - n0);
      });
      tell(`blocked ${id}: back ${(back * 100).toFixed(1)} cm, rocked ${(rock * 100).toFixed(1)} cm`);
      endFight();
      expect(back, id).toBeGreaterThan(0.02);
      expect(rock, id).toBeGreaterThan(0.012);
      backs.push(back);
    }
    expect(backs[1]).toBeGreaterThan(backs[0] * 1.2);
  });
});

describe('one that lands', () => {
  /** Where their head goes from where it was, frame by frame, for 0.4 s from when it lands */
  const taken = (b: Bout, id: StrikeId, power: number) => {
    const { body } = b.actors[1];
    const path: THREE.Vector3[] = [];
    let from: THREE.Vector3 | null = null;
    thrown(b, id, 'clean', power, (t) => {
      if (t < -DT) return;
      from ??= body.neck.clone();
      if (t < 0.4) path.push(body.neck.clone().sub(from));
    }, 0.9);
    return path;
  };
  const most = (p: THREE.Vector3[]) => Math.max(...p.map((v) => v.length()));
  it('takes more of them the harder it was', () => {
    for (const id of ['jab', 'cross', 'leadHook', 'rearUpper', 'bodyCross', 'rearBodyKick'] as StrikeId[]) {
      const far = [0.2, 0.55, 0.95].map((p) => {
        const b = pair(near(id));
        const d = most(taken(b, id, p));
        endFight();
        return d;
      });
      tell(`taken ${id}: ${far.map((d) => (d * 100).toFixed(1)).join(' / ')} cm`);
      // (a light one's a flinch, and no more than that; a hard one's well past a fair one)
      expect(far[0], id).toBeGreaterThan(0.02);
      expect(far[0], id).toBeLessThan(far[1] * 0.5);
      expect(far[1], id).toBeLessThan(far[2] * 0.9);
    }
  });
  it('has their head gone with it at once: it is not eased into being hit', () => {
    const bad: string[] = [];
    let least = Infinity;
    for (const id of ['jab', 'cross', 'leadHook', 'rearHook', 'overhand'] as StrikeId[])
      for (const power of [0.55, 0.95]) {
        const b = pair(near(id));
        const o = b.actors[1].body;
        let was: THREE.Vector3 | null = null;
        let [n, gone] = [0, 0];
        thrown(b, id, 'clean', power, (t) => {
          if (t < 0) was = o.neck.clone();
          else if (++n === 2) gone = o.neck.distanceTo(was!);
        }, 0.1);
        endFight();
        least = Math.min(least, gone / power);
        if (gone < SNAPS * power) bad.push(`${id} at ${power}: ${(gone * 100).toFixed(1)} cm in two frames`);
      }
    tell(`hit: the bottom of their neck's gone at least ${(least * 100).toFixed(1)} cm, for a blow of 1, two frames on; ${bad.length} over\n    ${bad.join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('is never taken the same way twice running', () => {
    const b = pair(near('cross'));
    const paths = [0, 1, 2, 3, 4, 5].map(() => taken(b, 'cross', 0.55));
    const apart = paths.slice(1).map((p, i) => Math.max(...p.map((v, k) => (paths[i][k] ? v.distanceTo(paths[i][k]) : 0))));
    tell(`twice: ${apart.map((d) => (d * 100).toFixed(1)).join(' ')} cm apart; each ${paths.map((p) => (most(p) * 100).toFixed(1)).join(' ')}`);
    endFight();
    expect(Math.min(...apart)).toBeGreaterThan(0.03);
  });
});

describe('on their feet', () => {
  it('they are over the foot that is down, when the other is off the canvas', () => {
    for (const [vx, vz] of [[0, 1.6], [1.6, 0], [-1.2, 0]]) {
      const b = pair(1.4);
      const { body } = b.actors[1];
      let [sum, n, up] = [0, 0, 0];
      for (let t = 0; t < 1.4; t += DT) {
        const on = t > 0.1 && t < 1.2;
        b.them.vx += ((on ? vx : 0) - b.them.vx) * 0.25;
        b.them.vz += ((on ? vz : 0) - b.them.vz) * 0.25;
        b.step();
        const [l, r] = body.feet;
        if (l.k < 1 === r.k < 1) continue;
        const down = l.k < 1 ? 1 : 0;
        const mid = body.ankle[0].clone().add(body.ankle[1]).multiplyScalar(0.5);
        const to = body.ankle[down].clone().sub(mid).setY(0);
        const far = to.length();
        if (far < 0.05) continue;
        sum += body.hips.clone().sub(mid).setY(0).dot(to) / far;
        up = Math.max(up, body.ankle[down ? 0 : 1].y - body.ankle[down].y);
        n++;
      }
      tell(`walking ${vx},${vz}: over the planted foot by ${((sum / n) * 100).toFixed(1)} cm of ${n} frames; foot up ${(up * 100).toFixed(1)} cm`);
      endFight();
      expect(n).toBeGreaterThan(20);
      expect(sum / n).toBeGreaterThan(0.008);
      expect(up).toBeGreaterThan(0.04);
    }
  });
  it('a kick round the side is thrown with all of them: leant away from it, the hips round further than the shoulders', () => {
    for (const id of ['leadLegKick', 'rearLegKick', 'leadBodyKick', 'rearBodyKick', 'leadHeadKick', 'rearHeadKick'] as StrikeId[]) {
      const b = pair(near(id));
      const { body } = b.actors[0];
      const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
      const round = (across: readonly THREE.Vector3[]) => Math.atan2(across[1].x - across[0].x, across[1].z - across[0].z);
      const [hips0, chest0] = [round(body.hip), round(body.shoulder)];
      let [lean, away, hips, chest] = [0, 0, 0, 0];
      thrown(b, id, 'clean', 0.6, (t) => {
        if (Math.abs(t) > DT * 0.75) return;
        // (how far off straight up they are, from their hips to their neck; and how much of that's away from the foot that's out)
        const up = body.neck.clone().sub(body.hips);
        lean = Math.atan2(Math.hypot(up.x, up.z), up.y);
        const out = body.ankle[i].clone().sub(body.hips).setY(0).normalize();
        away = -up.setY(0).normalize().dot(out);
        const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
        [hips, chest] = [Math.abs(wrap(round(body.hip) - hips0)), Math.abs(wrap(round(body.shoulder) - chest0))];
      });
      endFight();
      tell(`${id}: leant ${lean.toFixed(2)} rad, ${away.toFixed(2)} of it away from the foot; hips round ${hips.toFixed(2)}, shoulders ${chest.toFixed(2)}`);
      const zone = STRIKES[id].zone;
      expect(lean, id).toBeGreaterThan(zone === 'head' ? 0.6 : zone === 'body' ? 0.45 : 0.2);
      // (one at their legs is leant over the foot they're stood on, more than back from it)
      if (zone !== 'leg') expect(away, id).toBeGreaterThan(0.4);
      expect(hips - chest, id).toBeGreaterThan(0.5);
    }
  });
  it('a punch that misses from a long way off does not fold them flat over their front knee', () => {
    const most: string[] = [];
    for (const id of Object.keys(STRIKES) as StrikeId[]) {
      if (STRIKES[id].limb !== 'hand' || STRIKES[id].path === 'spin') continue;
      const b = pair(STRIKES[id].reach * 1.22);
      const { body } = b.actors[0];
      let lean = 0;
      thrown(b, id, 'missed', 0.6, () => {
        const up = body.neck.clone().sub(body.hips);
        lean = Math.max(lean, Math.atan2(Math.hypot(up.x, up.z), up.y));
      });
      endFight();
      most.push(`${id} ${lean.toFixed(2)}`);
      expect(lean, id).toBeLessThan(STRIKES[id].zone === 'body' ? FOLDED_LOW : FOLDED);
    }
    tell(`missed, the most they're leant off straight up (rad): ${most.join(', ')}`);
  });
  it('a hand is not through their own leg when it is up, nor a leg through the other: whoever they are, either foot in front', () => {
    const bad_: string[] = [];
    let deepestOfAll = 0;
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg')) {
      for (const how of ['clean', 'blocked', 'missed'] as Landed[]) {
        for (const [sex, lead] of [['m', 1], ['m', -1], ['f', 1], ['f', -1]] as const) {
          const b = pair(how === 'missed' ? STRIKES[id].reach * 1.22 : near(id), sex, lead);
          if (how === 'blocked') Object.assign(b.them, { block: 1, low: STRIKES[id].zone !== 'head' });
          let [n, bad, worst, legs, deepest] = [0, 0, 0, 0, 0];
          let what = '';
          thrown(b, id, how, 0.6, (t) => {
            const rods = rodsOf(b.actors[0]);
            let [deep, leg] = [0, 0];
            for (const p of rods)
              for (const q of rods) {
                const d = p.r + q.r - between(p, q);
                if ((p.limb === 1 || p.limb === 2) && (q.limb === 3 || q.limb === 4) && !p.name.includes('upper') && d > deep) {
                  deep = d;
                  if (d > worst) what = `${p.name} in ${q.name} t ${t.toFixed(2)}`;
                }
                // (one leg in the other: but not a foot by a foot, they're stood together often enough, nor the tops of them, that are joined)
                // (nor their chest or their belly in the one that's up: it's tucked up under them, not through them)
                if (p.limb === 0 && (p.name === 'chest' || p.name === 'belly') && q.limb >= 3 && !q.name.endsWith('thigh') && d > leg) {
                  leg = d;
                  if (d > deepest) what = `${p.name} in ${q.name} t ${t.toFixed(2)}`;
                }
                if (p.limb === 3 && q.limb === 4 && !(p.name.endsWith('foot') && q.name.endsWith('foot')) && !(p.name.endsWith('thigh') && q.name.endsWith('thigh')) && d > leg) {
                  leg = d;
                  if (d > deepest) what = `${p.name} in ${q.name} t ${t.toFixed(2)}`;
                }
              }
            n++;
            if (deep > 0.02) bad++;
            if (leg > 0.03) legs++;
            worst = Math.max(worst, deep);
            deepest = Math.max(deepest, leg);
          }, 0.1);
          if (bad + legs > 0) tell(`${id} ${how} ${sex} ${lead}: arm in leg ${((100 * bad) / n).toFixed(0)}% of frames, worst ${(worst * 100).toFixed(1)} cm; leg in leg ${((100 * legs) / n).toFixed(0)}%, ${(deepest * 100).toFixed(1)} cm (${what})`);
          endFight();
          // (it can go by it; it can't be in it for long)
          if ((100 * bad) / n > 8) bad_.push(`${id} ${how} ${sex} ${lead}: an arm in a leg for ${((100 * bad) / n).toFixed(0)}% of it`);
          if ((100 * legs) / n > 8) bad_.push(`${id} ${how} ${sex} ${lead}: a leg in a leg for ${((100 * legs) / n).toFixed(0)}% of it`);
          // (nor far into it, going by: a kick that's missed is brought back down round the leg they're stood on, not through it)
          if (deepest > LEG_IN) bad_.push(`${id} ${how} ${sex} ${lead}: a leg ${(deepest * 100).toFixed(1)} cm into the other (${what})`);
          deepestOfAll = Math.max(deepestOfAll, deepest);
        }
      }
    }
    tell(`deepest a leg is in the other, any kick: ${(deepestOfAll * 100).toFixed(1)} cm`);
    expect(bad_).toEqual([]);
  });
});

describe('an arm that is hanging loose', () => {
  it('has its elbow swung round the shoulder no faster than an arm goes, with the hand brought by close to the shoulder', () => {
    const b = pair(2);
    for (let i = 0; i < 6; i++) b.step();
    const { body } = b.actors[0];
    let most = 0;
    for (const [side, by] of [[0, 0.03], [1, 0.03], [0, 0.07], [1, -0.05]] as const) {
      const S = (body as unknown as { shoulder: THREE.Vector3[] }).shoulder[side].clone();
      const elbow = S.clone().add(new THREE.Vector3(0.05, -0.24, 0.1));
      let was: THREE.Vector3 | null = null;
      // (the hand across in front of it, 8 cm a frame: a few centimetres off the shoulder as it goes by)
      for (let i = 0; i <= 8; i++) {
        const fist = S.clone().add(new THREE.Vector3(by, -0.32 + 0.08 * i, by));
        body.armAt(side, elbow, fist, i === 0);
        if (was) most = Math.max(most, body.elbow[side].distanceTo(was));
        was = body.elbow[side].clone();
      }
    }
    endFight();
    tell(`a loose arm, its hand by its shoulder: the most the elbow goes in a frame ${(most * 100).toFixed(1)} cm`);
    expect(most).toBeLessThan(ELBOW_SWUNG);
  });
});

describe('caught with a hand up by their own head', () => {
  it('has the glove on the outside of it: the head is not knocked through it, on guard or in the middle of one of their own', () => {
    let [n, bad, most, what] = [0, 0, 0, ''];
    for (const id of ['jab', 'cross', 'rearHook', 'leadUpper', 'overhand'] as StrikeId[])
      for (const theirs of [null, 'jab', 'cross', 'leadHook'] as (StrikeId | null)[])
        for (const early of [2, 6, 10])
          for (const power of [0.6, 0.95]) {
            if (!theirs && early > 2) continue;
            const back = 0.04 + 0.01 * early;
            const b = pair(near(id));
            if (theirs) Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: 9000 + n, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
            for (let k = 0; k < Math.max(0, Math.round(STRIKES[id].hit / DT) - early); k++) if (!theirs) b.step();
            thrown(b, id, 'clean', power, (t) => {
              // (and throwing one of their own straight after, with their head still where it was knocked to)
              if (b.them.act === 'hit' && t < back) b.them.strike = null;
              else if (theirs && t >= back && b.them.act !== 'strike') Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: 9500 + n, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              if (t < 0 || t > 0.5) return;
              const rods = rodsOf(b.actors[1]);
              const head = rods.find((r) => r.name === 'head')!;
              n++;
              let deep = 0;
              for (const g of rods) if (g.name.endsWith('glove')) deep = Math.max(deep, head.r + g.r - between(head, g));
              if (deep > 0.03) bad++;
              if (deep > most) [most, what] = [deep, `${id} at ${power} on ${theirs ?? 'guard'} ${early}, ${t.toFixed(2)}s after`];
            });
            endFight();
          }
    tell(`a glove in their own head, caught: over 3 cm ${((100 * bad) / n).toFixed(1)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what})`);
    expect(bad / n).toBeLessThan(GLOVE_IN_HEAD);
    expect(most).toBeLessThan(GLOVE_IN_HEAD_MOST);
  });
});

describe('kicking straight after being hit', () => {
  it('has the leg that goes up round the one they are stood on, not through it: off their feet as they are', () => {
    let [n, bad, most, what] = [0, 0, 0, ''];
    const per: Record<string, number> = {};
    const perWhat: Record<string, string> = {};
    for (const id of ['jab', 'cross', 'leadHook', 'rearLegKick', 'leadBodyHook'] as StrikeId[])
      for (const theirs of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg'))
        for (const power of [0.6, 0.95])
          for (const back of [0.1, 0.2, 0.3]) for (const ends of ['missed', 'clean', 'blocked'] as const) {
            const b = pair(near(id));
            thrown(b, id, 'clean', power, (t) => {
              if (t >= back && b.them.act !== 'strike' && t < back + DT * 1.5) Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: 9700 + n, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              if (b.them.strike && b.them.strike.t >= STRIKES[theirs].hit && !b.them.strike.landed) b.them.strike.landed = ends;
              if (b.them.strike && b.them.strike.t >= STRIKES[theirs].end) Object.assign(b.them, { act: 'guard', t: 0, strike: null });
              if (t < back) return;
              const rods = rodsOf(b.actors[1]);
              let deep = 0;
              let which = '';
              for (const p of rods)
                for (const q of rods) {
                  if (p.limb !== 3 || q.limb !== 4 || (p.name.endsWith('foot') && q.name.endsWith('foot')) || (p.name.endsWith('thigh') && q.name.endsWith('thigh'))) continue;
                  const d = p.r + q.r - between(p, q);
                  if (d > deep) [deep, which] = [d, `${p.name} in ${q.name}`];
                }
              n++;
              if (deep > 0.03) bad++;
              if (deep > most) [most, what] = [deep, `${theirs} ${ends} ${back}s after a ${id} at ${power}: ${which}, ${t.toFixed(2)}`];
              if (deep > (per[theirs] ?? 0)) { per[theirs] = deep; perWhat[theirs] = `${ends} ${back}s after ${id} ${power}: ${which} ${t.toFixed(2)}`; }
            }, 1.2);
            endFight();
          }
    for (const k in per) tell(`  ${k}: ${(per[k] * 100).toFixed(1)} cm (${perWhat[k]})`);
    tell(`kicking straight after being hit, a leg in the other: over 3 cm ${((100 * bad) / n).toFixed(1)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what})`);
    expect(bad / n).toBeLessThan(KICK_HIT_LEGS);
    expect(most).toBeLessThan(KICK_HIT_LEGS_MOST);
  });
});

describe('a hook that catches them slipping it', () => {
  it('has gone after their head as it went: the arm is not on it all at once as it lands', () => {
    let [most, what] = [0, ''];
    for (const id of ['leadHook', 'rearHook'] as StrikeId[])
      for (const early of [0.06, 0.1, 0.14, 0.2])
        for (const to of [1, -1] as const) {
          const b = pair(near(id));
          const { body } = b.actors[0];
          const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
          const trail: THREE.Vector3[] = [];
          let slipped = false;
          thrown(b, id, 'clean', 0.6, (t) => {
            // (off the line of it, and caught all the same: a hook comes round to wherever they've gone)
            if (t > -early && t < 0 && !slipped) {
              slipped = true;
              Object.assign(b.them, { act: 'slip', t: 0, slipTo: to });
            }
            // (and going that way as well, as they would be)
            if (slipped && t < 0) b.them.z += to * 1.5 * DT;
            trail.push(body.elbow[i].clone());
            if (trail.length > 3) trail.shift();
            if (trail.length < 3 || t < -DT * 1.5 || t > DT * 3.5) return;
            const by = trail[2].clone().sub(trail[1]).sub(trail[1].clone().sub(trail[0])).length();
            if (by > most) [most, what] = [by, `${id}, slipped ${to > 0 ? 'left' : 'right'} ${early}s before it: ${t.toFixed(2)}s`];
          }, 0.1);
          endFight();
        }
    tell(`a hook that catches them slipping it: the most the elbow behind it jumps as it lands ${(most * 100).toFixed(1)} cm (${what})`);
    expect(most).toBeLessThan(CAUGHT_SLIPPING);
  });
});

describe('a punch thrown with a leg on its way up to check a kick', () => {
  it('has that leg put back down under it, and not snatched down: neither knee nor ankle is going one way and then, a frame on, the other', () => {
    let [most, what] = [0, ''];
    for (const kick of ['leadLegKick', 'rearLegKick'] as StrikeId[])
      for (const id of ['jab', 'cross', 'leadHook'] as StrikeId[])
        for (const when of [0.27, 0.33, 0.45, 0.6, 0.75, 0.9]) {
          const b = pair(near(kick));
          const { body } = b.actors[0];
          Object.assign(b.you, { block: 1, low: true });
          for (let i = 0; i < 20; i++) b.step();
          Object.assign(b.them, { act: 'strike', t: 0, strike: { id: kick, n: 9900 + ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
          while (b.them.strike!.t < STRIKES[kick].hit * when) b.step();
          // (and they throw something themselves)
          Object.assign(b.you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
          const trail: THREE.Vector3[][] = [];
          for (let t = 0; t < 0.25; t += DT) {
            if (b.them.strike && b.them.strike.t >= STRIKES[kick].hit && !b.them.strike.landed) b.them.strike.landed = 'missed';
            // (the guard comes down as it's thrown: not all at once)
            b.you.block *= Math.exp(-DT * 14);
            b.step();
            trail.push([body.knee[0], body.knee[1], body.ankle[0], body.ankle[1]].map((p) => p.clone()));
            if (trail.length > 3) trail.shift();
            if (trail.length < 3) continue;
            trail[2].forEach((p, k) => {
              const by = p.clone().sub(trail[1][k]).sub(trail[1][k].clone().sub(trail[0][k])).length();
              if (by > most) [most, what] = [by, `${id}, ${when} of the way through a ${kick}: ${['left knee', 'right knee', 'left ankle', 'right ankle'][k]} ${t.toFixed(2)}s in`];
            });
          }
          endFight();
        }
    tell(`a punch thrown with a leg coming up to check: the most a knee or an ankle jumps ${(most * 100).toFixed(1)} cm (${what})`);
    expect(most).toBeLessThan(CHECK_DROPPED);
  });
});

describe('hit half way round a spin', () => {
  it('is not whipped back round to face them in a few frames: their head goes no further in one than it does caught square', () => {
    let [most, what, square] = [0, '', 0];
    for (const id of ['spinBackKick', 'spinBackfist', 'jab'] as StrikeId[])
      for (const when of id === 'jab' ? [0.1] : [0.3, 0.4, 0.5, 0.6])
        for (const [theirs, zone] of [['teep', 'body'], ['cross', 'head']] as const) {
          const b = pair(near(theirs));
          const { body } = b.actors[0];
          Object.assign(b.you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
          while (b.you.strike!.t < when) b.step();
          Object.assign(b.you, { act: 'hit', t: 0, strike: null });
          say({ kind: 'land', by: 1, on: 0, strike: theirs, zone, landed: 'clean', power: 0.6 });
          const was = body.neck.clone();
          for (let i = 0; i < 18; i++) {
            b.step();
            const by = body.neck.distanceTo(was);
            was.copy(body.neck);
            if (id === 'jab') square = Math.max(square, by);
            else if (by > most) [most, what] = [by, `${when}s into a ${id}, by a ${theirs}: ${i} frames on`];
          }
          endFight();
        }
    tell(`hit half way round a spin: the most their neck goes in a frame ${(most * 100).toFixed(1)} cm (${what}); caught square, throwing a jab, ${(square * 100).toFixed(1)} cm`);
    expect(most).toBeLessThan(SPUN_BACK);
  });
});

describe('lame in one leg, and then in the other', () => {
  it('comes over from the one to the other: nothing of them is somewhere else a frame on', () => {
    let [most, what] = [0, ''];
    for (const sex of ['m', 'f'] as const)
      for (const lead of [1, -1] as const) {
        const b = pair(1.6, sex, lead);
        const { body } = b.actors[0];
        Object.assign(b.you, { buckled: 3.4, lame: 1 });
        b.you.health.left = b.you.health.right = 20;
        for (let i = 0; i < 40; i++) b.step();
        // (a kick with the other one's checked, twice: it's that one now)
        b.you.lame = -1;
        const was = [body.neck, body.hips, body.fist[0], body.fist[1], body.knee[0], body.knee[1]].map((p) => p.clone());
        for (let i = 0; i < 30; i++) {
          b.step();
          [body.neck, body.hips, body.fist[0], body.fist[1], body.knee[0], body.knee[1]].forEach((p, k) => {
            const by = p.distanceTo(was[k]);
            if (by > most) [most, what] = [by, `${sex} ${lead}: ${['neck', 'hips', 'left fist', 'right fist', 'left knee', 'right knee'][k]}, ${i} frames on`];
            was[k].copy(p);
          });
        }
        endFight();
      }
    tell(`lame in the other leg all at once: the most anything goes in a frame ${(most * 100).toFixed(1)} cm (${what})`);
    expect(most).toBeLessThan(LAME_SWAPS);
  });
});

describe('a leg that has been at full stretch', () => {
  it('does not have its knee out all at once as the foot comes back under them: the last of its length is eased up to', () => {
    const [U, F] = [0.45, 0.43];
    const from = new THREE.Vector3(0, 0.9, 0);
    const out = new THREE.Vector3(0, 0, 1);
    const far = (soft: number) => {
      const [mid, end, q, was] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
      let most = 0;
      // (the foot from well out of reach to well inside it, a centimetre a frame)
      for (let d = U + F + 0.1; d > U + F - 0.12; d -= 0.01) {
        twoBones(from, new THREE.Vector3(0, 0.9 - d, 0), out, U, F, mid, end, q, 1, undefined, Infinity, undefined, soft);
        if (d < U + F + 0.095) most = Math.max(most, mid.distanceTo(was));
        was.copy(mid);
      }
      return most;
    };
    const [hard, eased] = [far(0), far(LEG_GIVES)];
    tell(`a knee, for a foot coming back a centimetre a frame from past as far as the leg goes: ${(hard * 100).toFixed(1)} cm in a frame stopped dead at its length, ${(eased * 100).toFixed(1)} cm eased`);
    expect(eased).toBeLessThan(KNEE_POPS);
    expect(eased).toBeLessThan(hard * 0.75);
  });
});

describe('a kick that hits nothing', () => {
  it('comes down with the leg it was thrown with clear of the one they stood on: walking or not, either sex, either stance', () => {
    let [n, bad, most, what] = [0, 0, 0, ''];
    const per: Record<string, number> = {};
    const perWhat: Record<string, string> = {};
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg'))
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const [vx, vz] of [[0, 0], [0.3, 0], [-0.25, 0], [0, 0.27], [0, -0.27], [0.2, 0.2], [0.2, -0.2], [-0.18, 0.18], [-0.18, -0.18]]) {
            const b = pair(STRIKES[id].reach + 0.5, sex, lead);
            Object.assign(b.you, { vx, vz });
            thrown(b, id, 'missed', 0.6, (t) => {
              const rods = rodsOf(b.actors[0]);
              let deep = 0;
              let which = '';
              for (const p of rods)
                for (const q of rods) {
                  if (p.limb !== 3 || q.limb !== 4 || (p.name.endsWith('foot') && q.name.endsWith('foot')) || (p.name.endsWith('thigh') && q.name.endsWith('thigh'))) continue;
                  const d = p.r + q.r - between(p, q);
                  if (d > deep) [deep, which] = [d, `${p.name} in ${q.name}`];
                }
              n++;
              if (deep > 0.03) bad++;
              if (deep > most) [most, what] = [deep, `${id} ${sex} lead ${lead} going ${vx},${vz}: ${which}, ${(t + STRIKES[id].hit).toFixed(2)}s in`];
              if (deep > (per[id] ?? 0)) { per[id] = deep; perWhat[id] = `${sex} lead ${lead} going ${vx},${vz}: ${which} ${(t + STRIKES[id].hit).toFixed(2)}`; }
            }, 0.4);
            Object.assign(b.you, { vx: 0, vz: 0 });
            endFight();
          }
    for (const k in per) tell(`  ${k}: ${(per[k] * 100).toFixed(1)} cm (${perWhat[k]})`);
    tell(`a kick that hits nothing, a leg in the other: over 3 cm ${((100 * bad) / n).toFixed(2)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what})`);
    expect(bad / n).toBeLessThan(MISSED_LEGS);
    expect(most).toBeLessThan(MISSED_LEGS_MOST);
  });
});

describe('a spinning back kick, once it has landed', () => {
  it('comes round the rest of the way on the foot they stood on, and is put down behind them: not down early, across the leg they are stood on', () => {
    let [n, bad, most, what, under, low, narrow] = [0, 0, 0, '', 0, '', 9];
    const m = STRIKES.spinBackKick;
    for (const how of ['clean', 'blocked', 'missed'] as const)
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const [vx, vz] of [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) {
            const b = pair(how === 'missed' ? m.reach + 0.5 : near('spinBackKick'), sex, lead);
            const { body } = b.actors[0];
            Object.assign(b.you, { vx, vz });
            thrown(b, 'spinBackKick', how, 0.6, (t) => {
              if (how === 'blocked') Object.assign(b.them, { block: 1, low: true });
              if (t < 0) return;
              const rods = rodsOf(b.actors[0]);
              let deep = 0;
              let which = '';
              for (const p of rods)
                for (const q of rods) {
                  if (p.limb !== 3 || q.limb !== 4 || (p.name.endsWith('foot') && q.name.endsWith('foot')) || (p.name.endsWith('thigh') && q.name.endsWith('thigh'))) continue;
                  const d = p.r + q.r - between(p, q);
                  if (d > deep) [deep, which] = [d, `${p.name} in ${q.name}`];
                }
              n++;
              if (deep > 0.03) bad++;
              if (deep > most) [most, what] = [deep, `${how} ${sex} lead ${lead} going ${vx},${vz}: ${which}, ${(t + m.hit).toFixed(2)}s in`];
              const fl = inFloor(rods);
              if (fl.by > under) [under, low] = [fl.by, `${fl.what}, ${how} ${sex} lead ${lead} going ${vx},${vz}, ${(t + m.hit).toFixed(2)}s in`];
              // (and as it's over, their feet are a stance apart: not side by side under them)
              if (Math.abs(t + m.hit - m.end) < DT / 2) narrow = Math.min(narrow, Math.hypot(body.ankle[0].x - body.ankle[1].x, body.ankle[0].z - body.ankle[1].z) / body.leg);
            }, 0.3);
            Object.assign(b.you, { vx: 0, vz: 0 });
            endFight();
          }
    tell(`a spinning back kick, after it lands: a leg over 3 cm in the other ${((100 * bad) / n).toFixed(2)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what}); ${(under * 100).toFixed(1)} cm into the canvas at the most (${low}); feet ${narrow.toFixed(2)} of a leg apart as it ends, at the least`);
    expect(bad / n).toBeLessThan(SPUN_LEGS);
    expect(most).toBeLessThan(SPUN_LEGS_MOST);
    expect(under).toBeLessThan(SPUN_UNDER);
    expect(narrow).toBeGreaterThan(SPUN_STANCE);
  });
});

describe('a kick knocked out of them', () => {
  it('is put down on the canvas, not through it: toes that were pointed are level by the time they are that low', () => {
    const said: string[] = [];
    let [n, bad, most] = [0, 0, 0];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg')) {
      let worst = 0;
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const when of [0.5, 0.8, 1.05, 1.3])
            for (const theirs of ['cross', 'rearLegKick'] as StrikeId[]) {
              const b = pair(near(id), sex, lead);
              let since = -1;
              thrown(b, id, 'clean', 0.6, (t) => {
                // (hit on its way out, as it lands, or as it's brought back)
                if (since < 0 && t + STRIKES[id].hit >= (when <= 1 ? when * STRIKES[id].hit : STRIKES[id].hit + (when - 1) * (STRIKES[id].end - STRIKES[id].hit))) {
                  since = 0;
                  Object.assign(b.you, { act: 'hit', t: 0, strike: null });
                  say({ kind: 'land', by: 1, on: 0, strike: theirs, zone: STRIKES[theirs].zone, landed: 'clean', power: 0.7 });
                }
                if (since < 0 || since++ > 30) return;
                const by = inFloor(rodsOf(b.actors[0])).by;
                n++;
                if (by > 0.02) bad++;
                worst = Math.max(worst, by);
              }, 0.5);
              endFight();
            }
      said.push(`${id} ${(worst * 100).toFixed(1)}`);
      most = Math.max(most, worst);
    }
    tell(`a kick knocked out of them, how far under the canvas any of them gets (cm): ${said.join(', ')}; over 2 cm for ${((100 * bad) / n).toFixed(2)}% of ${n} frames`);
    expect(most).toBeLessThan(KICK_DROPPED_UNDER);
    expect(bad / n).toBeLessThan(KICK_DROPPED_OFTEN);
  });
});

describe('a punch thrown from right on top of them', () => {
  it('has nobody\'s forearm folded back through their own chest: not the one throwing it, bringing it back, nor the one with a guard up', () => {
    const said: string[] = [];
    let [n, bad, most, what] = [0, 0, 0, ''];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand'))
      for (const how of ['blocked', 'clean', 'missed'] as const)
        for (const far of [0.55, 0.7, 0.9])
          for (const sex of ['m', 'f'] as const) {
            const b = pair(far, sex);
            let deepest = 0;
            thrown(b, id, how, 0.6, (t) => {
              if (how === 'blocked') Object.assign(b.them, { block: 1, low: STRIKES[id].zone !== 'head' });
              for (const w of [0, 1] as const) {
                const rods = rodsOf(b.actors[w]);
                let deep = 0;
                let which = '';
                for (const p of rods)
                  for (const q of rods) {
                    if (p.limb !== 0 || p.name === 'neck' || p.name === 'head' || (q.limb !== 1 && q.limb !== 2) || q.name.endsWith('upper arm')) continue;
                    const d = p.r + q.r - between(p, q);
                    if (d > deep) [deep, which] = [d, `${w ? 'their' : 'the thrower\'s'} ${q.name} in ${p.name}`];
                  }
                n++;
                if (deep > 0.04) bad++;
                deepest = Math.max(deepest, deep);
                if (deep > most) [most, what] = [deep, `${id} ${how} from ${far} m, ${sex}: ${which}, ${(t + STRIKES[id].hit).toFixed(2)}s in`];
              }
            }, 0.3);
            endFight();
            if (deepest > 0.06) said.push(`${id} ${how} ${far} ${sex} ${(deepest * 100).toFixed(1)}`);
          }
    tell(`a punch from close in, a forearm or glove over 4 cm into their own chest or belly: ${((100 * bad) / n).toFixed(2)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what}); over 6 cm: ${said.join(', ')}`);
    expect(bad / n).toBeLessThan(ARM_IN_CHEST);
    expect(most).toBeLessThan(ARM_IN_CHEST_MOST);
  });
});

describe('thrown off the back of a walk', () => {
  it('has neither foot flicked aside as it starts: a short step up by the other foot is a short step', () => {
    let [most, what] = [0, ''];
    for (const id of ['jab', 'cross', 'leadHook', 'leadHeadKick', 'teep', 'rearLegKick'] as StrikeId[])
      for (const lead of [1, -1] as const)
        for (const [vx, vz] of [[1.6, 0], [-1.4, 0], [0, 1.5], [0, -1.5], [1.1, 1.1], [1.1, -1.1], [-1, 1], [-1, -1]])
          for (const walked of [0.25, 0.4, 0.55]) {
            const b = pair(STRIKES[id].reach + 0.6, 'm', lead);
            const { body } = b.actors[0];
            Object.assign(b.you, { vx, vz });
            for (let t = 0; t < walked; t += DT) b.step();
            // (they all but stop to throw it)
            Object.assign(b.you, { vx: vx * 0.14, vz: vz * 0.14 });
            const was = [body.ankle[0].clone(), body.ankle[1].clone()];
            const went = [0, 0];
            thrown(b, id, 'missed', 0.6, (t) => {
              for (const i of [0, 1] as const) {
                const by = body.ankle[i].distanceTo(was[i]);
                was[i].copy(body.ankle[i]);
                const jump = Math.abs(by - went[i]);
                went[i] = by;
                if (t > -STRIKES[id].hit + 2.5 * DT && jump > most) [most, what] = [jump, `${id} lead ${lead} after ${walked}s going ${vx},${vz}: ${(t + STRIKES[id].hit).toFixed(2)}s in`];
              }
            }, 0.3);
            Object.assign(b.you, { vx: 0, vz: 0 });
            endFight();
          }
    tell(`thrown off a walk, the most an ankle goes further in a frame than the frame before: ${(most * 100).toFixed(1)} cm (${what})`);
    expect(most).toBeLessThan(STEP_FLICKED);
  });
});

describe('hit as their own lands, and still a little loose from the last one', () => {
  it('does not have the hand that landed dropped off it in a frame: it comes away loose over a few', () => {
    const said: string[] = [];
    let most = 0;
    for (const id of ['jab', 'cross', 'leadHook'] as StrikeId[])
      for (const theirs of ['spinBackKick', 'rearBodyKick', 'cross'] as StrikeId[])
        for (const loose of [8, 16, 28, 45, 70]) {
          const b = pair(near(id));
          const { body } = b.actors[0];
          // (jarred a while back, and nearly over it)
          say({ kind: 'land', by: 1, on: 0, strike: 'jab', zone: 'head', landed: 'clean', power: 0.7 });
          for (let i = 0; i < loose; i++) b.step();
          const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
          const was = body.fist[i].clone();
          let [went, jump, since] = [0, 0, -1];
          thrown(b, id, 'clean', 0.6, (t) => {
            if (since < 0 && t >= DT) {
              since = 0;
              Object.assign(b.you, { act: 'hit', t: 0, strike: null });
              say({ kind: 'land', by: 1, on: 0, strike: theirs, zone: STRIKES[theirs].zone, landed: 'clean', power: 0.9 });
            }
            const by = body.fist[i].distanceTo(was);
            was.copy(body.fist[i]);
            if (since >= 0 && since++ < 12) jump = Math.max(jump, Math.abs(by - went));
            went = by;
          }, 0.2);
          endFight();
          said.push(`${id}/${theirs}/${loose} ${(jump * 100).toFixed(1)}`);
          most = Math.max(most, jump);
        }
    tell(`hit as their own lands, the most the hand that landed goes further in a frame than the frame before (cm): ${said.join(', ')}`);
    expect(most).toBeLessThan(LANDED_DROPPED);
  });
});

describe('hit as their own punch lands, or goes by', () => {
  it('has the arm brought home round their ribs, and not through them', () => {
    const said: string[] = [];
    let [most, light, frames, deep] = [0, 0, 0, 0];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand')) {
      let [worst, lightly] = [0, 0];
      for (const far of [0.9, 1.1, 1.3])
        for (const how of ['clean', 'missed'] as const)
          for (const [theirs, power] of [['jab', 0.35], ['cross', 0.9], ['rearBodyKick', 0.8]] as const)
            for (const [late, closing] of [[1, 0], [4, 0], [-2, 0], [-2, 1.2], [1, 1.2]]) {
              // (and the two of them coming together as it's thrown, or not)
              const b = pair(far + closing * 2 * STRIKES[id].hit);
              Object.assign(b.you, { vx: closing });
              Object.assign(b.them, { vx: -closing });
              const { body } = b.actors[0];
              const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
              let since = -1;
              thrown(b, id, how, 0.6, (t) => {
                if (since < 0 && t >= late * DT) {
                  since = 0;
                  Object.assign(b.you, { act: 'hit', t: 0, strike: null, vx: -closing / 2 });
                  Object.assign(b.them, { vx: 0 });
                  say({ kind: 'land', by: 1, on: 0, strike: theirs, zone: STRIKES[theirs].zone, landed: 'clean', power });
                }
                if (since < 0 || since++ > 24) return;
                const by = body.inChest(i);
                frames++;
                if (by > HOME_THROUGH) deep++;
                worst = Math.max(worst, by);
                if (theirs === 'jab') lightly = Math.max(lightly, by);
              }, 0.3);
              Object.assign(b.you, { vx: 0 });
              endFight();
            }
      said.push(`${id} ${lightly.toFixed(2)}/${worst.toFixed(2)}`);
      most = Math.max(most, worst);
      light = Math.max(light, lightly);
    }
    tell(`hit as their own punch lands, how far into their own chest the forearm gets (of the way to the middle), by a jab/by anything: ${said.join(', ')}; over ${HOME_THROUGH} for ${((100 * deep) / frames).toFixed(2)}% of frames`);
    expect(light).toBeLessThan(HOME_THROUGH_LIGHT);
    expect(most).toBeLessThan(HOME_THROUGH_MOST);
    expect(deep / frames).toBeLessThan(HOME_THROUGH_OFTEN);
  });
});

describe('a punch on its way to somebody close', () => {
  it('is bent to them as it goes, not all at once as it gets there: a hook least of all', () => {
    const said: string[] = [];
    let most = 0;
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand')) {
      let worst = 0;
      for (const far of [0.6, 0.8, 1, 1.15])
        for (const how of ['clean', 'blocked'] as const)
          for (const [vx, vz] of [[0, 0], [0.3, 0.2], [-0.3, -0.2]]) {
            const b = pair(far);
            const { body } = b.actors[0];
            const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
            const was = body.fist[i].clone();
            let [went, n] = [0, 0];
            // (and they're coming in, or going away, as it's thrown)
            Object.assign(b.them, { vx, vz });
            thrown(b, id, how, 0.6, (t) => {
              if (how === 'blocked') Object.assign(b.them, { block: 1, low: STRIKES[id].zone !== 'head' });
              const by = body.fist[i].distanceTo(was);
              was.copy(body.fist[i]);
              if (n++ > 1 && t < -DT) worst = Math.max(worst, Math.abs(by - went));
              went = by;
            }, 0.1);
            Object.assign(b.them, { vx: 0, vz: 0 });
            endFight();
          }
      said.push(`${id} ${(worst * 100).toFixed(1)}`);
      most = Math.max(most, worst);
    }
    tell(`a punch on its way to somebody close, the most the fist goes further in a frame than the frame before (cm): ${said.join(', ')}`);
    expect(most).toBeLessThan(PUNCH_BENT);
  });
});

describe('a punch thrown while they are still loose from one', () => {
  it('goes out as a punch: the arm is not half hung and half thrown, and whipped between the two', () => {
    const said: string[] = [];
    let [most, home, which] = [0, 0, ''];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand')) {
      let worst = 0;
      for (const rocked of [0.5, 0.9, 1.3, 2.2])
        for (const after of [6, 14, 26])
          for (const [far, caught] of [[0.9, 0], [1.3, 0], [0.9, 0.5], [0.9, 0.85]]) {
            const b = pair(far);
            const { body } = b.actors[0];
            const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
            let hit = caught <= 0;
            Object.assign(b.you, { rocked });
            say({ kind: 'land', by: 1, on: 0, strike: 'leadHook', zone: 'head', landed: 'clean', power: 0.8 });
            for (let n = 0; n < after; n++) b.step();
            const was = body.fist[i].clone();
            // (and the other hand, that's still hanging: jumps as octagonGame's whole fights are told of, how far it is from where
            // going on as it was would have had it)
            const o = i ? 0 : 1;
            const [p1, p2] = [body.fist[o].clone(), body.fist[o].clone()];
            let [went, n] = [0, 0];
            thrown(b, id, far > 1 ? 'missed' : 'clean', 0.6, (t) => {
              const off = p1.clone().multiplyScalar(-2).add(p2).add(body.fist[o]).length();
              p2.copy(p1);
              p1.copy(body.fist[o]);
              if (n > 1 && off > home) [home, which] = [off, `${id}, rocked ${rocked}, ${after} frames after, ${(t + STRIKES[id].hit).toFixed(2)}s in`];
              // (and caught by one of theirs on the way, that doesn't stop it)
              if (!hit && t + STRIKES[id].hit >= caught * STRIKES[id].hit) {
                hit = true;
                say({ kind: 'land', by: 1, on: 0, strike: 'leadHook', zone: 'head', landed: 'clean', power: 0.7 });
              }
              const by = body.fist[i].distanceTo(was);
              was.copy(body.fist[i]);
              if (n++ > 1 && rocked < 2 && (t < -DT || t > 0.05)) worst = Math.max(worst, Math.abs(by - went));
              went = by;
            }, 0.2);
            Object.assign(b.you, { rocked: 0 });
            endFight();
          }
      said.push(`${id} ${(worst * 100).toFixed(1)}`);
      most = Math.max(most, worst);
    }
    tell(`a punch thrown still loose, the most the fist goes further in a frame than the frame before (cm): ${said.join(', ')}`);
    tell(`and the hand that's not thrown, the most it's off where it was going: ${(home * 100).toFixed(1)} cm (${which})`);
    expect(most).toBeLessThan(LOOSE_PUNCH);
    expect(home).toBeLessThan(LOOSE_OTHER);
  });
});

describe('a punch that gets through', () => {
  it('has got past their hands, and not through one: a glove that is where it is going gives way to it', () => {
    const arm = (r: { name: string }) => /glove|forearm/.test(r.name);
    let [n, bad, most, what] = [0, 0, 0, ''];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand' && STRIKES[k].zone === 'head'))
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const far of [near(id), near(id) - 0.15, STRIKES[id].reach * 0.95])
            for (const power of [0.3, 0.8]) {
              const b = pair(far, sex, lead);
              thrown(b, id, 'clean', power, (t) => {
                if (t < -0.1 || t > 0.2) return;
                const d = inOther(rodsOf(b.actors[0]), rodsOf(b.actors[1]), arm);
                n++;
                if (d.by > 0.04) bad++;
                if (d.by > most) [most, what] = [d.by, `${id} ${sex} lead ${lead} from ${far.toFixed(2)} m, ${power}: ${d.what}, ${t.toFixed(2)}s after`];
              }, 0.25);
              endFight();
            }
    tell(`a punch to the head that lands clean, their arms in each other's: over 4 cm ${((100 * bad) / n).toFixed(1)}% of ${n} frames about when it lands, ${(most * 100).toFixed(1)} cm the most (${what})`);
    expect(bad / n).toBeLessThan(THROUGH_GLOVES);
    expect(most).toBeLessThan(THROUGH_GLOVES_MOST);
  });
});

describe('a front kick', () => {
  it('has the glove on that side clear of the knee that comes up under it: fresh or spent, going any way, however it lands', () => {
    let [most, what, n, bad] = [0, '', 0, 0];
    for (const how of ['clean', 'blocked', 'missed'] as Landed[])
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const spent of [false, true])
            for (const [vx, vz] of [[0, 0], [0.3, 0], [-0.25, 0], [0, 0.27], [0, -0.27]]) {
              const b = pair(how === 'missed' ? STRIKES.teep.reach * 1.22 : near('teep'), sex, lead);
              const { body } = b.actors[0];
              const i = body.isLead(0) ? 0 : 1;
              if (spent) {
                b.you.wind = 5;
                for (let k = 0; k < 240; k++) b.step();
              }
              if (how === 'blocked') Object.assign(b.them, { block: 1, low: true });
              Object.assign(b.you, { vx, vz });
              thrown(b, 'teep', how, 0.6, (t) => {
                const deep = Math.max(body.inLegs(0), body.inLegs(1));
                n++;
                if (deep > 0.02) bad++;
                if (deep > most) [most, what] = [deep, `${how} ${sex} lead ${lead}${spent ? ' spent' : ''} going ${vx},${vz}, ${(t + STRIKES.teep.hit).toFixed(2)}s in, ${body.inLegs(i) >= deep ? 'that side' : 'the other'}`];
              }, 0.2);
              Object.assign(b.you, { vx: 0, vz: 0 });
              endFight();
            }
    tell(`a front kick, a glove or a forearm in their own leg: over 2 cm ${((100 * bad) / n).toFixed(2)}% of ${n} frames, ${(most * 100).toFixed(1)} cm the most (${what})`);
    expect(bad / n).toBeLessThan(TEEP_GLOVE_OFTEN);
    expect(most).toBeLessThan(TEEP_GLOVE);
  });
});

describe('a kick that comes round', () => {
  // (not one at their leg: on the inside of it the foot's still through the thigh behind, 8 to 10 cm for a few frames)
  const ROUND = (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg' && STRIKES[k].path === 'round' && STRIKES[k].zone !== 'leg');
  it('is on them, landed, and comes back off them the way it went: the foot is not through them at the end of it, nor on its way back', () => {
    const said: string[] = [];
    let most = 0;
    for (const id of ROUND)
      for (const far of [0.75, (near(id) + STRIKES[id].near) / 2, near(id), STRIKES[id].reach * 0.95]) {
        const b = pair(far);
        let [deep, what] = [0, ''];
        thrown(b, id, 'clean', 0.6, (t) => {
          if (t < 0) return;
          const [mine, theirs] = b.actors.map(rodsOf);
          for (const p of mine) {
            if ((p.limb !== 3 && p.limb !== 4) || !p.name.endsWith('foot')) continue;
            for (const q of theirs) {
              // (the middle of them, for one that's at it; and their legs, for one that's at those)
              if (STRIKES[id].zone === 'leg' ? !/thigh|shin/.test(q.name) : q.limb !== 0) continue;
              const by = p.r + q.r - between(p, q);
              if (by > deep) [deep, what] = [by, `${q.name}, ${t.toFixed(2)}s after`];
            }
          }
        }, 0.25);
        endFight();
        most = Math.max(most, deep);
        if (deep > 0.02) said.push(`${id} ${far.toFixed(2)} m ${(deep * 100).toFixed(1)} cm (${what})`);
      }
    tell(`a kick that's come round and landed, the foot on the end of it into them: ${(most * 100).toFixed(1)} cm at the most${said.length ? `; over 2 cm: ${said.join(', ')}` : ''}`);
    expect(most).toBeLessThan(FOOT_IN_THEM);
  });
});

describe('a kick thrown from close in', () => {
  it('is not brought back down onto the foot they stood on, or across it: round out of a spin least of all', () => {
    const said: string[] = [];
    let [worst, most] = [0, 0];
    for (const [far, how] of [[0.6, 'blocked'], [0.6, 'missed'], [0.7, 'blocked'], [0.7, 'missed'], [0.9, 'blocked'], [0.9, 'missed']] as const) {
      let [n, bad, deepest, what] = [0, 0, 0, ''];
      for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg'))
        for (const sex of ['m', 'f'] as const)
          for (const lead of [1, -1] as const)
            for (const [vx, vz] of [[0, 0], [0.3, 0], [-0.25, 0], [0, 0.27], [0, -0.27], [0.2, 0.2], [0.2, -0.2], [-0.18, 0.18], [-0.18, -0.18]]) {
              const b = pair(far, sex, lead);
              Object.assign(b.you, { vx, vz });
              thrown(b, id, how, 0.6, (t) => {
                const rods = rodsOf(b.actors[0]);
                let deep = 0;
                for (const p of rods)
                  for (const q of rods) {
                    if (p.limb !== 3 || q.limb !== 4 || (p.name.endsWith('foot') && q.name.endsWith('foot')) || (p.name.endsWith('thigh') && q.name.endsWith('thigh'))) continue;
                    deep = Math.max(deep, p.r + q.r - between(p, q));
                  }
                n++;
                if (deep > 0.03) bad++;
                if (deep > deepest) [deepest, what] = [deep, `${id} ${sex} lead ${lead} going ${vx},${vz}, ${(t + STRIKES[id].hit).toFixed(2)}s in`];
              }, 0.4);
              Object.assign(b.you, { vx: 0, vz: 0 });
              endFight();
            }
      said.push(`${far} m ${how}: ${((100 * bad) / n).toFixed(2)}% of ${n} frames, ${(deepest * 100).toFixed(1)} cm (${what})`);
      worst = Math.max(worst, bad / n);
      most = Math.max(most, deepest);
    }
    tell(`a kick from close in, a leg over 3 cm in the other: ${said.join('; ')}`);
    expect(worst).toBeLessThan(CLOSE_LEGS);
    expect(most).toBeLessThan(CLOSE_LEGS_MOST);
  });
});

describe('a kick stopped on a guard that has only just come up', () => {
  it('is not flicked up onto it in a frame: the foot goes after it', () => {
    const said: string[] = [];
    let most = 0;
    for (const id of ['teep', 'leadBodyKick', 'rearBodyKick', 'leadHeadKick', 'rearHeadKick', 'spinBackKick'] as StrikeId[])
      for (const late of [1, 3, 6]) {
        const b = pair(near(id));
        const { body } = b.actors[0];
        const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
        const was = body.ankle[i].clone();
        const speed = { v: 0 };
        let [jump, n] = [0, 0];
        thrown(b, id, 'blocked', 0.6, (t) => {
          // (their hands are down till it's nearly there)
          if (t >= -late * DT - 1e-6) Object.assign(b.them, { block: 1, low: STRIKES[id].zone !== 'head' });
          const went = body.ankle[i].distanceTo(was);
          was.copy(body.ankle[i]);
          // (how much further than the frame before, or the one after: a foot that's quick is quick for more than a frame)
          if (n++ > 2 && t > -0.06 && t < 0.12) jump = Math.max(jump, went - speed.v);
          speed.v = went;
        });
        endFight();
        said.push(`${id} ${late}: ${(jump * 100).toFixed(1)}`);
        most = Math.max(most, jump);
      }
    tell(`a kick blocked late, the most its ankle goes further in a frame than the frame before (cm): ${said.join(', ')}`);
    expect(most).toBeLessThan(BLOCKED_LATE);
  });
});

describe('kicked in the leg', () => {
  it('gives at the knee over a few frames: their hips are not dropped a hand in one', () => {
    const said: string[] = [];
    let most = 0;
    for (const id of ['leadLegKick', 'rearLegKick'] as StrikeId[])
      for (const power of [0.55, 0.95]) {
        const b = pair(near(id));
        const { body } = b.actors[1];
        let [was, drop, sunk] = [body.hips.y, 0, 0];
        const stood = body.hips.y;
        thrown(b, id, 'clean', power, (t) => {
          if (t >= 0) drop = Math.max(drop, was - body.hips.y);
          sunk = Math.max(sunk, stood - body.hips.y);
          was = body.hips.y;
        });
        endFight();
        said.push(`${id} ${power}: ${(drop * 100).toFixed(1)} a frame, ${(sunk * 100).toFixed(1)} in all`);
        most = Math.max(most, drop);
      }
    tell(`kicked in the leg, the most their hips drop (cm): ${said.join('; ')}`);
    expect(most).toBeLessThan(BUCKLES);
  });
});

describe('a blow that meets nothing', () => {
  it('takes them on after it, and a foot is put down under them: further than one that lands does', () => {
    const bad: string[] = [];
    const said: string[] = [];
    for (const id of Object.keys(STRIKES) as StrikeId[]) {
      const got = (['missed', 'clean'] as Landed[]).map((how) => {
        const b = pair(near(id));
        const body = b.actors[0].body;
        let [off, stepped] = [0, 0];
        const was = [1, 1];
        thrown(b, id, how, 0.6, (t) => {
          if (t < 0) return;
          off = Math.max(off, Math.hypot(body.reelX, body.reelZ));
          // (a foot that's set off since it missed, and how far it's going)
          body.feet.forEach((f, i) => {
            if (f.k < was[i]) stepped = Math.max(stepped, Math.hypot(f.tx - f.fx, f.tz - f.fz));
            was[i] = f.k;
          });
        }, 0.35);
        endFight();
        return [off, stepped];
      });
      said.push(`${id} ${(got[0][0] * 100).toFixed(0)}/${(got[0][1] * 100).toFixed(0)} (${(got[1][0] * 100).toFixed(0)}/${(got[1][1] * 100).toFixed(0)})`);
      if (got[0][0] < CARRIED) bad.push(`${id}: taken ${(got[0][0] * 100).toFixed(1)} cm on by it`);
      if (got[0][1] < RECOVERS) bad.push(`${id}: the furthest a foot is put, ${(got[0][1] * 100).toFixed(1)} cm`);
    }
    tell(`missed: cm taken on after it / cm the furthest a foot's put (and landed clean): ${said.join(', ')}`);
    expect(bad).toEqual([]);
  });
});

describe('every blow, however it goes', () => {
  it('has nothing of whoever throws it jump: but for what they hit with, stopping on what it hits', () => {
    const NAMES = ['left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle', 'hips', 'neck'];
    const bad: string[] = [];
    let most = 0;
    for (const id of Object.keys(STRIKES) as StrikeId[]) {
      const m = STRIKES[id];
      for (const [how, spent] of (['clean', 'blocked', 'missed'] as Landed[]).flatMap((h) => [[h, false], [h, true]] as const)) {
        const b = pair(how === 'missed' ? m.reach * 1.22 : near(id));
        // (and with nothing left: their hands are lower, and they're looser)
        if (spent) {
          b.you.wind = 5;
          for (let i = 0; i < 240; i++) b.step();
        }
        if (how === 'blocked') Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
        const { body } = b.actors[0];
        const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
        // (what it's thrown with: the hand and the elbow behind it, or the foot and the knee)
        const with_ = m.limb === 'hand' ? [side, 2 + side] : [4 + side, 6 + side];
        const trail: THREE.Vector3[][] = [];
        let [worst, what] = [0, ''];
        thrown(b, id, how, 0.6, (t) => {
          const now = [body.fist[0], body.fist[1], body.elbow[0], body.elbow[1], body.knee[0], body.knee[1], body.ankle[0], body.ankle[1], body.hips, body.neck].map((p) => p.clone());
          trail.push(now);
          if (trail.length > 3) trail.shift();
          if (trail.length < 3) return;
          now.forEach((p, i) => {
            // (landing, it stops dead, and is meant to: and a frame either side of that)
            if (how !== 'missed' && with_.includes(i) && Math.abs(t) < 0.05) return;
            const by = p.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
            if (by > worst) [worst, what] = [by, `${NAMES[i]} ${(t + m.hit).toFixed(2)}s in`];
          });
        }, 0.3);
        endFight();
        most = Math.max(most, worst);
        if (worst > 0.15) tell(`${id} ${how}${spent ? ', spent' : ''}: ${(worst * 100).toFixed(1)} cm, ${what}`);
        // (a knee: 19.1 cm, a spinning back kick that's blocked brought back, with it let turn about and go round the other way in a frame)
        if (worst > (spent ? JUMPS + SPENT : JUMPS) || (!spent && /knee/.test(what) && worst > KNEE_JUMPS)) bad.push(`${id} ${how}${spent ? ', spent' : ''}: ${(worst * 100).toFixed(1)} cm, ${what}`);
      }
    }
    tell(`the most anything jumps: ${(most * 100).toFixed(1)} cm`);
    expect(bad).toEqual([]);
  });
  it('a hand that lands right up by its own shoulder, with the two of them on top of each other, stays where it landed: it is not taken after them', () => {
    const bad: string[] = [];
    const most: Record<string, number> = {};
    const nearest: Record<string, number> = {};
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand' && STRIKES[k].path !== 'spin')) {
      const m = STRIKES[id];
      for (const far of [0.5, 0.62]) {
        const b = pair(far);
        const { body } = b.actors[0];
        const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
        const trail: THREE.Vector3[][] = [];
        let [worst, when] = [0, 0];
        thrown(b, id, 'clean', 0.6, (t) => {
          trail.push([body.fist[side].clone(), body.elbow[side].clone()]);
          if (trail.length > 3) trail.shift();
          if (trail.length < 3 || t < 0) return;
          trail[2].forEach((p, i) => {
            // (the fist stops on them, and is meant to: the elbow behind it is looked at from the moment it lands)
            if (i === 0 && t < 0.05) return;
            const by = p.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
            if (by > worst) [worst, when] = [by, t + m.hit];
          });
        }, 0.3);
        endFight();
        most[id] = Math.max(most[id] ?? 0, worst);
        if (far === 0.5) nearest[id] = worst;
        if (worst > 0.16) bad.push(`${id} at ${far}: ${(worst * 100).toFixed(1)} cm, ${when.toFixed(2)}s in`);
      }
    }
    tell(`landed on top of each other: the most a hand or its elbow jumps after: ${Object.entries(most).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}`).join(', ')} cm`);
    expect(bad).toEqual([]);
    // (the one that's nearest its own shoulder when it lands: left to go after them, its elbow's thrown about twice as far)
    expect(nearest.rearHook).toBeLessThan(0.1);
  });
  it('a duck the fight has further on all at once, for what it was going under having gone over, is not there all at once', () => {
    const b = pair(1.1);
    const { body } = b.actors[0];
    Object.assign(b.you, { act: 'duck', t: 0 });
    const trail: THREE.Vector3[][] = [];
    let worst = 0;
    for (let n = 0; n < 30; n++) {
      // (as octagonGame.ts has it, when whatever they ducked is slipped)
      if (n === 4) b.you.t = Math.max(b.you.t, 0.2);
      b.step();
      trail.push([body.neck.clone(), body.hips.clone()]);
      if (trail.length > 3) trail.shift();
      if (trail.length < 3) continue;
      for (const i of [0, 1]) worst = Math.max(worst, trail[2][i].clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length());
    }
    endFight();
    tell(`a duck, put further on: the most their neck or their hips jump: ${(worst * 100).toFixed(1)} cm`);
    expect(worst).toBeLessThan(0.14);
  });
  it('a kick that lands on somebody who is going somewhere has its leg where it was, a frame on: but for the foot, as it lands', () => {
    const bad: string[] = [];
    let [most, turned] = [0, 0];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'leg'))
      for (const how of ['clean', 'checked', 'blocked'] as Landed[])
        for (const [vx, vz, turn] of [[0, 0, 0], [1.5, 0, 0], [-1.5, 0, 0], [0, 1.5, 0], [0, -1.5, 0], [2.5, 0, 0], [-2.5, 0, 0], [0, 0, 5], [0, 0, -5], [0, 1.5, 5], [0, -1.5, -5]]) {
          const m = STRIKES[id];
          const b = pair(near(id));
          // (side on to it, to begin with, where they're turning: the one leg's as near as the other, about as it lands)
          if (turn) {
            b.them.yaw -= Math.sign(turn) * (Math.PI / 2 + 0.25);
            for (let i = 0; i < 30; i++) b.step();
          }
          if (how !== 'clean') Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
          const { body } = b.actors[0];
          const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
          const trail: THREE.Vector3[][] = [];
          let [worst, what] = [0, ''];
          thrown(b, id, how, 0.6, (t) => {
            // (off back, or in, or round the side, from just before it lands)
            if (t > -0.05 && t < 0.3) {
              b.them.x += vx * DT;
              b.them.z += vz * DT;
              // (or turning, so it's their other leg that's the nearer)
              b.them.yaw += turn * DT;
            }
            trail.push([body.ankle[side].clone(), body.knee[side].clone(), body.hips.clone()]);
            if (trail.length > 3) trail.shift();
            if (trail.length < 3) return;
            trail[2].forEach((p, i) => {
              if (i === 0 && t > -DT && t < 0.05) return;
              const by = p.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
              if (by > worst) [worst, what] = [by, `${['ankle', 'knee', 'hips'][i]} ${(t + m.hit).toFixed(2)}s in`];
            });
          }, 0.2);
          endFight();
          most = Math.max(most, worst);
          if (m.zone === 'leg' && turn) turned = Math.max(turned, worst);
          if (m.zone === 'leg' && turn && worst > TURNED) bad.push(`${id} ${how}, them going ${vx},${vz}, turning ${turn}: ${(worst * 100).toFixed(1)} cm, ${what}: on one leg and then the other`);
          if (worst > JUMPS + 0.03) bad.push(`${id} ${how}, them going ${vx},${vz}, turning ${turn}: ${(worst * 100).toFixed(1)} cm, ${what}`);
        }
    tell(`kicked while going somewhere: the most the leg jumps: ${(most * 100).toFixed(1)} cm; and at their legs, with them turning, ${(turned * 100).toFixed(1)} cm`);
    expect(bad).toEqual([]);
  });
  it('a punch stepped in with from a walk, whichever foot was off the canvas as it was thrown, has neither leg jump under them', () => {
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const id of ['jab', 'cross', 'leadHook', 'rearUpper'] as StrikeId[])
      for (const [wx, wz, burst] of [[3.4, 0, 0], [2.3, 0, 0], [1.2, 0, 0], [0, 1.6, 0], [0, -1.6, 0], [-1.6, 0, 0], [2.1, -0.3, 2.3], [0, 0, 4.4]])
        for (let phase = 0; phase < 8; phase++) {
          const m = STRIKES[id];
          const walked = 20 + phase * 3;
          const b = pair(m.reach * 0.97 + wx * walked * DT, phase % 2 ? 'f' : 'm');
          const { body } = b.actors[0];
          Object.assign(b.you, { vx: wx, vz: wz });
          for (let i = 0; i < walked; i++) b.step();
          const far = Math.hypot(b.them.x - b.you.x, b.them.z - b.you.z);
          // (the step in the fight has them take with it: all of it done as it lands)
          const step = Math.min(m.step, Math.max(0, far - Math.max(m.near + 0.2, m.reach * 0.78)));
          const trail: THREE.Vector3[][] = [];
          let [worst, what] = [0, ''];
          const on = (t: number) => {
            const v = t < 0 ? ((step * Math.PI) / (2 * m.hit)) * Math.sin((Math.PI * (t + m.hit)) / m.hit) : 0;
            // (and still going the way they were, as it's thrown: with whoever it's at going off from it, not as quick)
            // (or dashed in with, which is twice as quick again and is let off as it lands)
            const still = t < 0 ? 1 : 0;
            Object.assign(b.you, { vx: v + (wx + burst * Math.min(1, -t / (m.hit * 0.5))) * still, vz: wz * still });
            b.them.x += Math.max(0, wx) * 0.4 * still * DT;
            trail.push([body.ankle[0].clone(), body.ankle[1].clone(), body.knee[0].clone(), body.knee[1].clone(), body.hips.clone()]);
            if (trail.length > 3) trail.shift();
            if (trail.length < 3) return;
            trail[2].forEach((q, i) => {
              const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
              if (by > worst) [worst, what] = [by, `${['ankle', 'ankle', 'knee', 'knee', 'hips'][i]} ${(t + m.hit).toFixed(2)}s in`];
            });
          };
          on(-m.hit);
          thrown(b, id, 'clean', 0.5, on, 0.3);
          endFight();
          most = Math.max(most, worst);
          sum += worst;
          n++;
          if (worst > STEPPED) bad.push(`${id}, going ${wx},${wz} and ${burst} more, ${walked} frames into it: ${(worst * 100).toFixed(1)} cm, ${what}`);
        }
    tell(`stepped in with from a walk: the most a leg jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} of ${n} over\n    ${bad.slice(0, 12).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('one thrown straight on from another, as soon as the fight lets it be, picks the hand up from where it was and as it was going: nothing stops dead, or starts', () => {
    const NAMES = ['left fist', 'right fist', 'left elbow', 'right elbow', 'hips', 'neck'];
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const [first, second] of [['jab', 'cross'], ['jab', 'jab'], ['cross', 'leadHook'], ['leadHook', 'cross'], ['jab', 'rearUpper'], ['bodyJab', 'cross'], ['cross', 'leadBodyHook'], ['jab', 'rearLegKick'], ['leadUpper', 'rearHook']] as [StrikeId, StrikeId][])
      for (const how of ['clean', 'blocked'] as Landed[])
        for (const far of [near(first), 0.62, -1])
          for (const when of [0, 0.04, 0.09]) {
            const [m, o] = [STRIKES[first], STRIKES[second]];
            // (and at somebody who's been hurt, and is hunched over with their hands down: what it lands on's a long way from where it was thrown at)
            const b = pair(far < 0 ? near(first) : far);
            if (far < 0) {
              Object.assign(b.them, { rocked: 4, bodied: 4, block: 0.85, low: true });
              for (let i = 0; i < 90; i++) b.step();
            } else if (how === 'blocked') Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
            const { body } = b.actors[0];
            const trail: THREE.Vector3[][] = [];
            let [worst, what] = [0, ''];
            let chained = -1;
            const each = (t: number, id: string) => {
              const now = [body.fist[0], body.fist[1], body.elbow[0], body.elbow[1], body.hips, body.neck].map((q) => q.clone());
              trail.push(now);
              if (trail.length > 3) trail.shift();
              // (only what the going from the one to the other does: the tenth of a second about it)
              if (trail.length < 3 || chained < 0 || t - chained > 0.1) return;
              now.forEach((q, i) => {
                const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (by > worst) [worst, what] = [by, `${NAMES[i]} ${(t - chained).toFixed(2)}s into the ${id}`];
              });
            };
            let t = 0;
            for (const id of [first, second]) {
              const k = STRIKES[id];
              Object.assign(b.you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              if (id === second) chained = t;
              const until = id === first ? m.chain + when : Math.min(o.end, 0.2);
              while (b.you.strike!.t < until) {
                if (!b.you.strike!.landed && b.you.strike!.t + DT >= k.hit) {
                  b.you.strike!.landed = how;
                  b.step();
                  say({ kind: 'land', by: 0, on: 1, strike: id, zone: k.zone, landed: how, power: 0.4 });
                } else b.step();
                t += DT;
                each(t, id);
              }
            }
            endFight();
            most = Math.max(most, worst);
            sum += worst;
            n++;
            if (worst > CHAINED) bad.push(`${first} ${how} then ${second}, ${far < 0 ? 'at somebody hurt' : `from ${far.toFixed(2)}`}, ${when}s after it could be: ${(worst * 100).toFixed(1)} cm, ${what}`);
          }
    tell(`one on from another: the most anything jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('one thrown on from another at somebody who has gone back off the first, a long way to step in after them, has them up on their legs as they go: not sat down between their feet for the back one having been left there', () => {
    const bad: string[] = [];
    let [deepest, most, n] = [0, 0, 0];
    for (const [first, second] of [['cross', 'leadHook'], ['jab', 'cross'], ['cross', 'leadBodyHook'], ['jab', 'leadHook'], ['rearHook', 'leadHook'], ['jab', 'jab']] as [StrikeId, StrikeId][])
      for (const sex of ['m', 'f'] as const)
        for (const back of [0, 0.8, 1.6, 2.4])
          for (const when of [0, 0.06]) {
            const [m, o] = [STRIKES[first], STRIKES[second]];
            const b = pair(near(first) + m.step * 0.8, sex);
            const { body } = b.actors[0];
            const trail: THREE.Vector3[][] = [];
            let [sat, worst, what] = [0, 0, ''];
            for (const id of [first, second]) {
              const k = STRIKES[id];
              Object.assign(b.you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              const until = id === first ? m.chain + when : o.end;
              while (b.you.strike!.t < until) {
                if (!b.you.strike!.landed && b.you.strike!.t + DT >= k.hit) {
                  b.you.strike!.landed = 'clean';
                  b.step();
                  say({ kind: 'land', by: 0, on: 1, strike: id, zone: k.zone, landed: 'clean', power: 0.5 });
                  if (id === first) Object.assign(b.them, { act: 'hit', t: 0, vx: back });
                } else b.step();
                // (each with the step the fight has them take as well, all of it done as it lands)
                b.you.vx = b.you.strike!.t < k.hit ? ((k.step * Math.PI) / (2 * k.hit)) * Math.sin((Math.PI * b.you.strike!.t) / k.hit) : 0;
                if (b.them.act === 'hit' && b.them.t > 0.32) Object.assign(b.them, { act: 'guard', t: 0, vx: 0 });
                trail.push([body.knee[0].clone(), body.knee[1].clone(), body.ankle[0].clone(), body.ankle[1].clone()]);
                if (trail.length > 3) trail.shift();
                if (id !== second || trail.length < 3) continue;
                sat = Math.max(sat, body.sunk);
                trail[2].forEach((q, i) => {
                  const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                  if (by > worst) [worst, what] = [by, `${i < 2 ? 'knee' : 'ankle'} ${b.you.strike!.t.toFixed(2)}s in`];
                });
              }
            }
            endFight();
            deepest = Math.max(deepest, sat);
            most = Math.max(most, worst);
            n++;
            if (sat > SAT || worst > SAT_JUMP) bad.push(`${first} then ${second}, ${sex}, them off at ${back} m/s, ${when}s after it could be: down ${(sat * 100).toFixed(1)} cm, a leg jumps ${(worst * 100).toFixed(1)} cm (${what})`);
          }
    tell(`stepped in a long way, on from another: the furthest they sit down ${(deepest * 100).toFixed(1)} cm, the most a leg jumps ${(most * 100).toFixed(1)} cm; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('a kick at the legs of somebody who has a leg up, kicking, is at the one they are stood on: it does not go up after the other, and come down off it as that does', () => {
    const bad: string[] = [];
    let [highest, most, n] = [0, 0, 0];
    for (const id of ['leadLegKick', 'rearLegKick'] as StrikeId[])
      for (const theirs of ['rearHeadKick', 'leadHeadKick', 'rearBodyKick', 'leadBodyKick', 'teep'] as StrikeId[])
        for (const sex of ['m', 'f'] as const)
          for (const late of [-0.12, -0.04, 0.04, 0.12]) {
            const [m, o] = [STRIKES[id], STRIKES[theirs]];
            const b = pair(near(id), sex);
            const { body } = b.actors[0];
            const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
            // (theirs lands, or would, that much after this one does)
            const ahead = o.hit - m.hit - late;
            for (let i = 0; i < Math.round(Math.max(0, -ahead) / DT); i++) b.step();
            Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: ++nth, t: Math.max(0, ahead), pace: 1, landed: null, feint: false, load: 0, loading: false } });
            for (let i = 0; i < Math.round(Math.max(0, ahead) / DT); i++) b.step();
            const trail: THREE.Vector3[][] = [];
            let [high, worst, what] = [0, 0, ''];
            thrown(b, id, 'clean', 0.5, (t) => {
              if (b.them.strike && !b.them.strike.landed && b.them.strike.t >= o.hit) b.them.strike.landed = 'missed';
              high = Math.max(high, body.ankle[side].y / body.leg);
              trail.push([body.ankle[side].clone(), body.knee[side].clone()]);
              if (trail.length > 3) trail.shift();
              // (landing, it stops dead, and is meant to: and a frame either side of that)
              if (trail.length < 3 || Math.abs(t) < 0.05) return;
              trail[2].forEach((q, i) => {
                const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (by > worst) [worst, what] = [by, `${i ? 'knee' : 'ankle'} ${(t + m.hit).toFixed(2)}s in`];
              });
            }, 0.2);
            endFight();
            highest = Math.max(highest, high);
            most = Math.max(most, worst);
            n++;
            if (high > KICKED_UP || worst > KICKED_JUMP) bad.push(`${id} at somebody throwing a ${theirs}, ${sex}, ${late}s before theirs: the foot ${(high * 100).toFixed(0)}% of a leg up, the leg jumps ${(worst * 100).toFixed(1)} cm (${what})`);
          }
    tell(`a kick at the legs of somebody kicking: the foot's as high as ${(highest * 100).toFixed(0)}% of a leg off the canvas, and the most the leg jumps ${(most * 100).toFixed(1)} cm; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('nor is one at the legs of somebody whose leg has buckled under them, or who has ducked, anywhere but on the leg: a bent leg is not one that is up', () => {
    const bad: string[] = [];
    let [most, jumps] = [0, 0];
    for (const id of ['leadLegKick', 'rearLegKick'] as StrikeId[])
      for (const sex of ['m', 'f'] as const)
        for (const how of ['buckled', 'ducked', 'buckling'] as const) {
          const m = STRIKES[id];
          const b = pair(near(id), sex);
          const { body } = b.actors[0];
          const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
          // (kicked there already, hard, and still down on it; or under something; or kicked there just as this one's on its way)
          if (how === 'buckled') thrown(b, id, 'clean', 0.95, () => {}, 0);
          if (how === 'ducked') {
            Object.assign(b.them, { act: 'duck', t: 0 });
            for (let i = 0; i < 12; i++) b.step();
          }
          const trail: THREE.Vector3[][] = [];
          let [gap, worst, what] = [Infinity, 0, ''];
          thrown(b, id, 'clean', 0.6, (t) => {
            if (how === 'ducked' && t < 0.1) Object.assign(b.them, { act: 'duck', t: Math.min(b.them.t, 0.2) });
            if (how === 'buckling' && t > -m.hit * 0.6 && t < -m.hit * 0.6 + DT) say({ kind: 'land', by: 0, on: 1, strike: id, zone: 'leg', landed: 'clean', power: 0.95 });
            const on = b.actors[0].touch(b.actors[1]);
            if (on && Math.abs(t) < 0.03) gap = Math.min(gap, on.with.distanceTo(on.on));
            trail.push([body.ankle[side].clone(), body.knee[side].clone()]);
            if (trail.length > 3) trail.shift();
            if (trail.length < 3 || Math.abs(t) < 0.05) return;
            trail[2].forEach((q, i) => {
              const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
              if (by > worst) [worst, what] = [by, `${i ? 'knee' : 'ankle'} ${(t + m.hit).toFixed(2)}s in`];
            });
          }, 0.2);
          endFight();
          most = Math.max(most, gap);
          jumps = Math.max(jumps, worst);
          if (!(gap < KICKED_OFF) || worst > KICKED_JUMP) bad.push(`${id}, ${sex}, ${how}: ${(gap * 100).toFixed(1)} cm off the leg as it lands, the leg jumps ${(worst * 100).toFixed(1)} cm (${what})`);
        }
    tell(`a kick at a leg that's bent under them: ${(most * 100).toFixed(1)} cm off it at the most as it lands, and the most the leg jumps ${(jumps * 100).toFixed(1)} cm; ${bad.length} over\n    ${bad.join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('somebody hurt who throws one has the arm taken up from where it was hanging, and not snatched: its elbow is not somewhere else the frame it starts', () => {
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const id of ['jab', 'cross', 'leadHook', 'rearHook', 'rearUpper', 'leadBodyHook'] as StrikeId[])
      for (const by of ['cross', 'leadHook', 'rearLegKick', 'rearBodyKick'] as StrikeId[])
        for (const sex of ['m', 'f'] as const)
          for (const after of [0.2, 0.34, 0.5]) {
            const b = pair(near(by), sex);
            // (it's them that's hurt, and hit again; and then throws)
            Object.assign(b.them, { rocked: 4 });
            for (let i = 0; i < 70; i++) b.step();
            let until = -1;
            thrown(b, by, 'clean', 0.8, (t) => {
              if (until < 0 && t >= after) until = t;
            }, 0);
            const { body } = b.actors[1];
            const trail: THREE.Vector3[][] = [];
            let [worst, what] = [0, ''];
            Object.assign(b.you, { act: 'guard', t: 0, strike: null });
            Object.assign(b.them, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
            for (let t = 0; t < STRIKES[id].hit; t += DT) {
              b.step();
              trail.push([body.elbow[0].clone(), body.elbow[1].clone(), body.fist[0].clone(), body.fist[1].clone()]);
              if (trail.length > 3) trail.shift();
              if (trail.length < 3) continue;
              trail[2].forEach((q, i) => {
                const d = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (d > worst) [worst, what] = [d, `${['left elbow', 'right elbow', 'left fist', 'right fist'][i]} ${t.toFixed(2)}s in`];
              });
            }
            endFight();
            most = Math.max(most, worst);
            sum += worst;
            n++;
            if (worst > HURT_THROWS) bad.push(`${id}, ${sex}, after a ${by}: ${(worst * 100).toFixed(1)} cm, ${what}`);
          }
    tell(`hurt, and throwing: the most an elbow or a fist jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('somebody hurt, and loose with it, has not an arm through their own chest for being hit again', () => {
    const bad: string[] = [];
    let [all, into, deepest, where] = [0, 0, 0, ''];
    // (nor has it jump: an elbow from one side of the arm to the other, with the arm part theirs and part hanging)
    let [jumped, far, whose] = [0, 0, ''];
    for (const id of ['jab', 'cross', 'leadHook', 'rearHook', 'rearUpper', 'bodyCross', 'leadBodyHook', 'rearBodyKick', 'rearHeadKick', 'overhand'] as StrikeId[])
      for (const [rocked, bodied, power] of [[4, 0, 0.5], [4, 0, 0.95], [2, 4, 0.7], [0, 0, 0.95]])
        for (const sex of ['m', 'f'] as const) {
          const b = pair(near(id), sex);
          Object.assign(b.them, { rocked, bodied });
          for (let i = 0; i < 70; i++) b.step();
          let [n, deep, worst, what] = [0, 0, 0, ''];
          const trail: THREE.Vector3[][] = [];
          const theirs = b.actors[1].body;
          // (twice, one on top of the other: caught again while they're still going from the first)
          for (let again = 0; again < 2; again++)
            thrown(b, id, 'clean', power, () => {
              let by = 0;
              let on = '';
              const rods = rodsOf(b.actors[1]);
              for (const p of rods) for (const q of rods) if ((p.name === 'chest' || p.name === 'belly') && (q.name.endsWith('forearm') || q.name.endsWith('glove'))) if (p.r + q.r - between(p, q) > by) [by, on] = [p.r + q.r - between(p, q), `${p.name} in ${q.name}`];
              trail.push([theirs.elbow[0].clone(), theirs.elbow[1].clone(), theirs.fist[0].clone(), theirs.fist[1].clone()]);
              if (trail.length > 3) trail.shift();
              if (trail.length === 3)
                trail[2].forEach((q, i) => {
                  const d = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                  if (d > 0.15) jumped++;
                  if (d > far) [far, whose] = [d, `${id} at ${power}, rocked ${rocked}, bodied ${bodied}, ${sex}: ${['left elbow', 'right elbow', 'left fist', 'right fist'][i]}`];
                });
              n++;
              if (by > 0.04) deep++;
              if (by > worst) [worst, what] = [by, on];
            }, again ? 0.6 : 0.05);
          endFight();
          all += n;
          into += deep;
          if (worst > deepest) [deepest, where] = [worst, `${id} at ${power}, rocked ${rocked}, bodied ${bodied}, ${sex}: ${what}`];
          if (worst > ARM_IN || deep / n > 0.22) bad.push(`${id} at ${power}, rocked ${rocked}, bodied ${bodied}, ${sex}: ${(worst * 100).toFixed(1)} cm (${what}), over 4 cm for ${deep} of ${n} frames`);
        }
    tell(`hit while hurt: an arm over 4 cm into their own chest ${((100 * into) / all).toFixed(2)}% of ${all} frames; the deepest ${(deepest * 100).toFixed(1)} cm (${where}); an elbow or a fist of theirs over 15 cm in a frame ${jumped} times, ${(far * 100).toFixed(1)} cm the most (${whose}); ${bad.length} over\n    ${bad.slice(0, 12).join('\n    ')}`);
    expect(bad).toEqual([]);
    expect(into / all).toBeLessThan(ARM_IN_SHARE);
    expect(jumped).toBeLessThanOrEqual(ARM_JUMPS);
    expect(far).toBeLessThan(HURT_JUMP);
  });
  it('a guard that comes up only as it lands has it come back off that, not be on it all at once: the knee, or the elbow, behind it does not jump', () => {
    const bad: string[] = [];
    let [most, deepest, long] = [0, 0, 0];
    for (const id of Object.keys(STRIKES) as StrikeId[])
      for (const late of [1, 2, 3, 5]) {
        const m = STRIKES[id];
        const b = pair(near(id));
        const { body } = b.actors[0];
        const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
        const trail: THREE.Vector3[] = [];
        let [worst, what] = [0, ''];
        let [deep, frames] = [0, 0];
        thrown(b, id, m.zone === 'leg' ? 'checked' : 'blocked', 0.6, (t) => {
          if (t > -(late + 1.5) * DT) Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
          // (and what it lands with isn't left through them, or through what they've put up, while it comes back)
          if (t >= 0 && t < 0.2) {
            const mine = rodsOf(b.actors[0]).filter((r) => r.limb === (m.limb === 'leg' ? 3 : 1) + side && !r.name.endsWith('upper arm') && !r.name.endsWith('thigh'));
            const by = inOther(mine, rodsOf(b.actors[1])).by;
            deep = Math.max(deep, by);
            if (by > 0.04) frames++;
          }
          trail.push((m.limb === 'leg' ? body.knee : body.elbow)[side].clone());
          if (trail.length > 3) trail.shift();
          if (trail.length < 3) return;
          const by = trail[2].clone().sub(trail[1]).sub(trail[1].clone().sub(trail[0])).length();
          if (by > worst) [worst, what] = [by, `${(t + m.hit).toFixed(2)}s in`];
        }, 0.2);
        endFight();
        most = Math.max(most, worst);
        if (deep > deepest) [deepest, long] = [deep, frames];
        if (deep > THROUGH || frames > 9) bad.push(`${id}, up ${late} frames before: ${(deep * 100).toFixed(1)} cm into them, over 4 cm for ${frames} frames`);
        if (worst > LATE) bad.push(`${id}, up ${late} frames before: ${(worst * 100).toFixed(1)} cm, ${what}`);
      }
    tell(`blocked late: the most the knee or elbow behind it jumps ${(most * 100).toFixed(1)} cm; the furthest into them after ${(deepest * 100).toFixed(1)} cm (over 4 cm for ${long} frames); ${bad.length} over\n    ${bad.join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('a punch that lands on somebody who is going somewhere has the elbow behind it where it was, a frame on: only the fist stops', () => {
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const id of (Object.keys(STRIKES) as StrikeId[]).filter((k) => STRIKES[k].limb === 'hand'))
      for (const how of ['clean', 'blocked'] as Landed[])
        for (const [vx, vz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [3, 0], [-3, 0], [2, 2], [-2, -2]])
          for (const from of [-0.12, -0.04]) {
            const m = STRIKES[id];
            const b = pair(near(id));
            if (how !== 'clean') Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
            const { body } = b.actors[0];
            const side = body.isLead(0) === (m.side === 'lead') ? 0 : 1;
            const trail: THREE.Vector3[][] = [];
            let [worst, what] = [0, ''];
            thrown(b, id, how, 0.6, (t) => {
              // (off back, or in, or round the side, from before it lands)
              if (t > from && t < 0.3) {
                b.them.x += vx * DT;
                b.them.z += vz * DT;
              }
              trail.push([body.elbow[side].clone(), body.shoulder[side].clone(), body.hips.clone()]);
              if (trail.length > 3) trail.shift();
              if (trail.length < 3) return;
              trail[2].forEach((p, i) => {
                const by = p.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (by > worst) [worst, what] = [by, `${['elbow', 'shoulder', 'hips'][i]} ${(t + m.hit).toFixed(2)}s in`];
              });
            }, 0.2);
            endFight();
            most = Math.max(most, worst);
            sum += worst;
            n++;
            if (worst > PUNCHED) bad.push(`${id} ${how}, them going ${vx},${vz} from ${from}: ${(worst * 100).toFixed(1)} cm, ${what}`);
          }
    tell(`punched while going somewhere: the most the arm behind it jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('a kick to the legs or the body has the arm on that side thrown out and back against it, and clear of the leg', () => {
    for (const id of ['leadLegKick', 'rearLegKick', 'leadBodyKick', 'rearBodyKick'] as StrikeId[]) {
      const b = pair(near(id));
      const { body } = b.actors[0];
      const i = body.isLead(0) === (STRIKES[id].side === 'lead') ? 0 : 1;
      // (from the middle of them out to the hand, across the way they face: and how far that is in front of them)
      const where = () => {
        const d = body.fist[i].clone().sub(body.neck);
        return { out: Math.abs(d.z), ahead: d.x };
      };
      const was = where();
      let [out, ahead, deep] = [0, 0, 0];
      thrown(b, id, 'clean', 0.6, (t) => {
        deep = Math.max(deep, body.inLegs(i));
        if (Math.abs(t) > DT * 0.75) return;
        ({ out, ahead } = where());
      });
      endFight();
      tell(`${id}: the hand on that side ${(was.out * 100).toFixed(0)} -> ${(out * 100).toFixed(0)} cm out, ${(was.ahead * 100).toFixed(0)} -> ${(ahead * 100).toFixed(0)} cm in front; ${(deep * 100).toFixed(1)} cm into the leg at the most`);
      expect(out - was.out, id).toBeGreaterThan(0.12);
      expect(was.ahead - ahead, id).toBeGreaterThan(0.08);
      expect(deep, id).toBeLessThan(0.03);
      // (nor is an arm in anything else of them for it, however it goes, and with nothing left: their hands lower, and looser)
      for (const how of ['clean', 'blocked', 'missed'] as Landed[])
        for (const spent of [false, true]) {
          const c = pair(how === 'missed' ? STRIKES[id].reach * 1.22 : near(id));
          if (spent) {
            c.you.wind = 5;
            for (let n = 0; n < 240; n++) c.step();
          }
          if (how === 'blocked') Object.assign(c.them, { block: 1, low: STRIKES[id].zone !== 'head' });
          let [n, bad, worst, what] = [0, 0, 0, ''];
          thrown(c, id, how, 0.6, (t) => {
            const d = inSelf(rodsOf(c.actors[0]));
            n++;
            if (!/arm|glove/.test(d.what)) return;
            if (d.by > 0.03) bad++;
            if (d.by > worst) [worst, what] = [d.by, `${d.what} ${t.toFixed(2)}`];
          }, 0);
          endFight();
          expect(bad / n, `${id} ${how}${spent ? ', spent' : ''}: ${what}`).toBeLessThan(0.04);
          expect(worst, `${id} ${how}${spent ? ', spent' : ''}: ${what}`).toBeLessThan(0.06);
        }
    }
  });
});
/** How far off where it was going anything of them's let be, a frame on (m): 20 m/s gone in a sixtieth of a second's 33 cm */
const JUMPS = 0.2;
/** and a knee of whoever's throwing, not spent (m) */
const KNEE_JUMPS = 0.175;
/** How much of being caught a glove may be in their own head (a share of the frames), and how far (m): it was 11.8% of them, and
    12.2 cm, throwing one straight after a hard one had knocked their head round */
const GLOVE_IN_HEAD = 0.02;
const GLOVE_IN_HEAD_MOST = 0.05;
/** How far the elbow of a loose arm goes in a frame, at the most (m): 5 cm, and 22.5 cm with nothing holding it to that */
const ELBOW_SWUNG = 0.07;
/** How much of being down they may be in the shins or the feet of whoever's stood over them (a share of the frames): it was 3%,
    an arm lain through a foot, before they were put round them; what's left is the kick that put them there, still on their leg */
const AT_FEET = 0.02;
/** How far a miss takes them on after it, and how far a foot's put down under them for it, at the least (m) */
const CARRIED = 0.07;
const RECOVERS = 0.06;
/** How far into the leg they're stood on the other may be, kicking (m): it was 7.5 cm, brought back through it from a miss */
const LEG_IN = 0.035;
// (and with nothing left, their hands low: that much more (m). A hand put out of the way of their own leg at so much a second, and
// not brought up to that and let off it again, is 23.7 cm in a frame as a head kick that's missed comes round)
const SPENT = 0.02;

describe('stepping in to hit', () => {
  it('a guard that comes up as it is thrown has them no further in, as it lands, than that guard is: not as far as the jaw behind it was', () => {
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const id of Object.keys(STRIKES) as StrikeId[]) {
      const m = STRIKES[id];
      for (const far of [m.reach * 0.97, near(id) + 0.1]) {
        // how far in they are the frame before it lands: with the guard up all along, and with it up five frames before
        const [held, late] = [99, 5].map((frames) => {
          const b = pair(far);
          const { body } = b.actors[0];
          let at = 0;
          thrown(b, id, m.zone === 'leg' ? 'checked' : 'blocked', 0.6, (t) => {
            if (t > -(frames + 1.5) * DT) Object.assign(b.them, { block: 1, low: m.zone !== 'head' });
            if (t < 0) at = body.carryX;
          }, 0.1);
          endFight();
          return at;
        });
        const more = late - held;
        most = Math.max(most, more);
        sum += Math.max(0, more);
        n++;
        if (more > STEPS_ON) bad.push(`${id} from ${far.toFixed(2)}: ${(more * 100).toFixed(1)} cm further in than with it up all along`);
      }
    }
    tell(`stepped in at a guard up late: ${(most * 100).toFixed(1)} cm further in at the most, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} over\n    ${bad.join('\n    ')}`);
    expect(bad).toEqual([]);
    expect(sum / n).toBeLessThan(STEPS_ON_MEAN);
  });
  it('a foot brought through under them has its knee go the way they are going: not swung out round the side', () => {
    let [most, sum, n] = [0, 0, 0];
    let what = '';
    for (const id of ['jab', 'cross', 'leadHook', 'rearUpper'] as StrikeId[])
      for (const [wx, wz, burst] of [[3.4, 0, 0], [2.3, 0, 0], [1.2, 0, 0], [0, 1.6, 0], [0, -1.6, 0], [-1.6, 0, 0], [2.1, -0.3, 2.3], [0, 0, 4.4]])
        for (let phase = 0; phase < 8; phase++) {
          const m = STRIKES[id];
          const walked = 20 + phase * 3;
          const b = pair(m.reach * 0.97 + wx * walked * DT, phase % 2 ? 'f' : 'm');
          const { body } = b.actors[0];
          Object.assign(b.you, { vx: wx, vz: wz });
          for (let i = 0; i < walked; i++) b.step();
          const far = Math.hypot(b.them.x - b.you.x, b.them.z - b.you.z);
          const step = Math.min(m.step, Math.max(0, far - Math.max(m.near + 0.2, m.reach * 0.78)));
          const stood = Math.min(body.ankle[0].y, body.ankle[1].y);
          let worst = 0;
          const on = (t: number) => {
            const v = t < 0 ? ((step * Math.PI) / (2 * m.hit)) * Math.sin((Math.PI * (t + m.hit)) / m.hit) : 0;
            const still = t < 0 ? 1 : 0;
            Object.assign(b.you, { vx: v + (wx + burst * Math.min(1, -t / (m.hit * 0.5))) * still, vz: wz * still });
            b.them.x += Math.max(0, wx) * 0.4 * still * DT;
            for (const i of [0, 1] as const) {
              const [h, k, a] = [body.hip[i], body.knee[i], body.ankle[i]];
              // (a foot that's off the canvas: and its knee, out to the side of the line from its ankle up to its hip, away from the other leg)
              if (a.y < stood + 0.04) continue;
              const u = (k.y - a.y) / Math.max(0.01, h.y - a.y);
              worst = Math.max(worst, (k.z - (a.z + (h.z - a.z) * u)) * Math.sign(h.z - body.hips.z || 1));
            }
          };
          on(-m.hit);
          thrown(b, id, 'clean', 0.5, on, 0.3);
          endFight();
          if (worst > most) [most, what] = [worst, `${id}, going ${wx},${wz} and ${burst} more, ${walked} frames in`];
          sum += worst;
          n++;
        }
    tell(`a knee out to the side of a foot in the air: ${(most * 100).toFixed(1)} cm the most (${what}), ${((sum / n) * 100).toFixed(1)} cm on average`);
    expect(sum / n).toBeLessThan(KNEE_OUT);
  });
  it('the two of them coming at each other as they throw, each stepping in as well, stop short of each other: neither is stood in the other when they get there', () => {
    const bad: string[] = [];
    let [all, into, deepest, gaps] = [0, 0, 0, 0];
    for (const [mine, theirs] of [['leadHook', 'leadHook'], ['jab', 'jab'], ['cross', 'cross'], ['cross', 'leadHook'], ['rearUpper', 'leadUpper'], ['leadBodyHook', 'rearBodyHook'], ['overhand', 'jab'], ['rearHook', 'rearHook']] as [StrikeId, StrikeId][])
      for (const lead of [1, -1] as const)
        // (walking in, or dashing, on top of the step the fight has them take with it)
        for (const more of [0, 1.2, 2.4])
          for (const far of [1.2, 1.4, 1.6, 1.8])
            for (const late of [0, 0.06]) {
              const b = pair(far, 'm', lead);
              const [m, o] = [STRIKES[mine], STRIKES[theirs]];
              const start = (f: typeof b.you, id: StrikeId) => Object.assign(f, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              start(b.you, mine);
              let [n, deep, worst] = [0, 0, 0];
              let what = '';
              for (let t = 0; t < Math.max(m.end, o.end + late) + 0.2; t += DT) {
                if (b.them.act !== 'strike' && t >= late && t < late + DT) start(b.them, theirs);
                for (const [f, k, who] of [[b.you, m, 0], [b.them, o, 1]] as const) {
                  if (f.strike && !f.strike.landed && f.strike.t + DT >= k.hit) {
                    f.strike.landed = 'clean';
                    say({ kind: 'land', by: who, on: who ? 0 : 1, strike: k.id, zone: k.zone, landed: 'clean', power: 0.4 });
                  }
                  if (f.strike && f.strike.t >= k.end) Object.assign(f, { act: 'guard', t: 0, strike: null });
                  // (in till it lands, or till they're as near as the fight lets them be for it)
                  const gap = Math.abs(b.them.x - b.you.x);
                  f.vx = !f.strike || f.strike.t >= k.hit || gap <= Math.max(k.near + 0.2, k.reach * 0.78) ? 0 : (who ? -1 : 1) * (((k.step * Math.PI) / (2 * k.hit)) * Math.sin((Math.PI * f.strike.t) / k.hit) + more);
                }
                b.step();
                const d = inOther(rodsOf(b.actors[0]), rodsOf(b.actors[1]), isTrunk);
                n++;
                if (d.by > 0.04) deep++;
                if (d.by > worst) [worst, what] = [d.by, d.what];
              }
              endFight();
              all += n;
              into += deep;
              deepest = Math.max(deepest, worst);
              gaps += worst;
              if (worst > CLOSED) bad.push(`${mine} and ${theirs}, ${lead === 1 ? 'the same foot' : 'the other foot'} in front, ${more} m/s more, from ${far}, ${late}s apart: ${(worst * 100).toFixed(1)} cm (${what}), over 4 cm for ${deep} frames`);
            }
    tell(`coming at each other: in each other ${((100 * into) / all).toFixed(3)}% of ${all} frames (${into}); deepest ${(deepest * 100).toFixed(1)} cm, ${(gaps * 100).toFixed(1)} cm over all of them; ${bad.length} over\n    ${bad.slice(0, 12).join('\n    ')}`);
    expect(bad).toEqual([]);
    expect(into / all).toBeLessThan(CLOSED_SHARE);
    // (and, the deepest of each added up: what there is between two thighs being shared, with both of them stepping in, is 30 cm of it)
    expect(gaps).toBeLessThan(CLOSED_SUM);
  });
});
describe('put down in the middle of something', () => {
  it('goes down from how they were: an arm that was out, throwing, is not somewhere else the frame they go', () => {
    const bad: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const theirs of ['jab', 'cross', 'leadHook', 'rearUpper', 'overhand', 'bodyCross', 'rearBodyKick', 'teep', 'rearHeadKick'] as StrikeId[])
      for (const when of [0.4, 0.7, 0.95, 1.15])
        for (const rocked of [0, 3])
          for (const mine of ['cross', 'leadHook', 'rearBodyKick'] as StrikeId[]) {
            const o = STRIKES[theirs];
            const b = pair(near(mine), n % 2 ? 'f' : 'm');
            Object.assign(b.them, { rocked });
            for (let i = 0; i < 40; i++) b.step();
            const { body } = b.actors[1];
            Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
            const trail: THREE.Vector3[][] = [];
            let [worst, what] = [0, ''];
            let down = -1;
            for (let t = 0; t < o.hit * when + 0.35; t += DT) {
              if (down < 0 && t >= o.hit * when) {
                down = t;
                say({ kind: 'land', by: 0, on: 1, strike: mine, zone: STRIKES[mine].zone, landed: 'clean', power: 0.8 });
                Object.assign(b.them, { act: 'down', t: 0, rising: 0, lay: null, strike: null, vx: 0, vz: 0 });
                fight.phase = 'count';
              }
              b.step();
              trail.push([body.fist[0].clone(), body.fist[1].clone(), body.elbow[0].clone(), body.elbow[1].clone(), body.knee[0].clone(), body.knee[1].clone(), body.ankle[0].clone(), body.ankle[1].clone()]);
              if (trail.length > 3) trail.shift();
              if (trail.length < 3 || down < 0) continue;
              trail[2].forEach((q, i) => {
                // (but for what's hit the canvas, falling: that does stop there)
                if (q.y < 0.1) return;
                const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (by > worst) [worst, what] = [by, `${['left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle'][i]}, ${(t - down).toFixed(2)}s after`];
              });
            }
            endFight();
            most = Math.max(most, worst);
            sum += worst;
            n++;
            if (worst > DOWNED) bad.push(`${theirs} ${when} of the way to landing, rocked ${rocked}, put down by ${mine}: ${(worst * 100).toFixed(1)} cm, ${what}`);
          }
    tell(`put down throwing: the most anything jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${bad.length} of ${n} over\n    ${bad.slice(0, 14).join('\n    ')}`);
    expect(bad).toEqual([]);
  });
  it('and falls the rest of the way without any of them being somewhere else: whatever they were throwing, and wherever in it', () => {
    let [times, most, what] = [0, 0, ''];
    let n = 0;
    for (const theirs of Object.keys(STRIKES) as StrikeId[])
      for (const when of [0.4, 0.7, 0.95, 1.15])
        for (const rocked of [0, 3])
          for (const mine of ['cross', 'leadHook', 'rearBodyKick'] as StrikeId[]) {
            const o = STRIKES[theirs];
            const b = pair(near(mine), n++ % 2 ? 'f' : 'm');
            Object.assign(b.them, { rocked });
            for (let i = 0; i < 40; i++) b.step();
            const { body } = b.actors[1];
            Object.assign(b.them, { act: 'strike', t: 0, strike: { id: theirs, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
            const trail: THREE.Vector3[][] = [];
            let down = -1;
            for (let t = 0; t < o.hit * when + 1.6; t += DT) {
              if (down < 0 && t >= o.hit * when) {
                down = t;
                say({ kind: 'land', by: 0, on: 1, strike: mine, zone: STRIKES[mine].zone, landed: 'clean', power: 0.8 });
                Object.assign(b.them, { act: 'down', t: 0, rising: 0, lay: null, strike: null, vx: 0, vz: 0 });
                fight.phase = 'count';
              }
              b.step();
              trail.push([body.fist[0].clone(), body.fist[1].clone(), body.elbow[0].clone(), body.elbow[1].clone(), body.knee[0].clone(), body.knee[1].clone(), body.ankle[0].clone(), body.ankle[1].clone()]);
              if (trail.length > 3) trail.shift();
              // (the frame they go, and the next few, are the test before this one's)
              if (trail.length < 3 || down < 0 || t - down <= 0.1) continue;
              trail[2].forEach((q, i) => {
                const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                if (by > DOWNED) times++;
                if (by > most) [most, what] = [by, `${theirs} ${when} of the way to landing, rocked ${rocked}, put down by ${mine}: ${['left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle'][i]}, ${(t - down).toFixed(2)}s after`];
              });
            }
            endFight();
          }
    tell(`falling: over ${DOWNED * 100} cm in a frame ${times} times in ${n} of them; the most ${(most * 100).toFixed(1)} cm (${what})`);
    expect(times).toBeLessThanOrEqual(FELL);
    expect(most).toBeLessThan(FELL_MOST);
  });
  it('nor is an arm that was hanging across them, hurt, thrown out of them the frame they go: it comes out of them as they fall', () => {
    const rows: string[] = [];
    let [most, sum, n] = [0, 0, 0];
    for (const id of ['jab', 'cross', 'leadHook', 'rearHook', 'rearUpper', 'bodyCross', 'leadBodyHook', 'rearBodyKick', 'rearHeadKick', 'overhand'] as StrikeId[])
      for (const [rocked, bodied, power] of [[4, 0, 0.5], [4, 0, 0.95], [2, 4, 0.7]])
        for (const wait of [0.1, 0.2, 0.3, 0.45])
          for (const sex of ['m', 'f'] as const) {
            const b = pair(near(id), sex);
            Object.assign(b.them, { rocked, bodied });
            for (let i = 0; i < 70; i++) b.step();
            const { body } = b.actors[1];
            const trail: THREE.Vector3[][] = [];
            let [worst, what] = [0, ''];
            let down = -1;
            let deep = 0;
            for (let again = 0; again < 2; again++)
              thrown(b, id, 'clean', power, (t) => {
                if (again && down < 0 && t >= wait) {
                  down = t;
                  const rods = rodsOf(b.actors[1]);
                  for (const p of rods) for (const q of rods) if ((p.name === 'chest' || p.name === 'belly') && (q.name.endsWith('forearm') || q.name.endsWith('glove'))) deep = Math.max(deep, p.r + q.r - between(p, q));
                  say({ kind: 'land', by: 0, on: 1, strike: id, zone: STRIKES[id].zone, landed: 'clean', power: 0.8 });
                  Object.assign(b.them, { act: 'down', t: 0, rising: 0, lay: null, strike: null, vx: 0, vz: 0 });
                  fight.phase = 'count';
                }
                trail.push([body.fist[0].clone(), body.fist[1].clone(), body.elbow[0].clone(), body.elbow[1].clone(), body.knee[0].clone(), body.knee[1].clone(), body.ankle[0].clone(), body.ankle[1].clone()]);
                if (trail.length > 3) trail.shift();
                if (trail.length < 3 || down < 0 || t > down + 0.3) return;
                trail[2].forEach((q, i) => {
                  if (q.y < 0.1) return;
                  const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                  if (by > worst) [worst, what] = [by, `${['left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle'][i]}, ${(t - down).toFixed(2)}s after`];
                });
              }, again ? 0.8 : 0.05);
            endFight();
            most = Math.max(most, worst);
            sum += worst;
            n++;
            if (worst > DOWNED) rows.push(`${id} at ${power}, rocked ${rocked}, bodied ${bodied}, ${wait}s after, ${sex}: ${(worst * 100).toFixed(1)} ${what}; arm ${(deep * 100).toFixed(0)} cm in chest`);
          }
    tell(`put down hurt: the most anything jumps ${(most * 100).toFixed(1)} cm, ${((sum / n) * 100).toFixed(1)} cm on average; ${rows.length} of ${n} over\n    ${rows.slice(0, 14).join('\n    ')}`);
    expect(rows).toEqual([]);
  });
  it('lies there, and gets up, with their arms and legs out of each other and out of the middle of them', () => {
    const [down, rise] = [[0, 0], [0, 0]];
    const rows: string[] = [];
    let [far, what] = [0, ''];
    const sunk = [0, 0, 0, 0];
    const under_ = [0, 0];
    let deepest = 0;
    for (const id of ['cross', 'leadHook', 'rearUpper', 'rearHeadKick', 'rearBodyHook', 'rearLegKick'] as StrikeId[])
      for (const sex of ['m', 'f'] as const)
        for (const lead of [1, -1] as const)
          for (const waits of [0, 9]) {
            const b = pair(STRIKES[id].reach * 0.85, sex, lead);
            for (let i = 0; i < waits; i++) b.step();
            const f = b.them;
            const [d, r] = [[0, 0], [0, 0]];
            let at = -1;
            const trail: THREE.Vector3[][] = [];
            thrown(b, id, 'clean', 0.9, (t) => {
              if (at < 0 && t >= 0) {
                at = t;
                Object.assign(f, { act: 'down', t: 0, rising: 0, lay: null, strike: null, vx: 0, vz: 0 });
                if (STRIKES[id].zone === 'leg') f.lame = 1;
                fight.phase = 'count';
                return;
              }
              if (at < 0) return;
              if (f.act === 'down') {
                f.rising = Math.min(1, Math.max(0, (t - at - 0.9) / 1.3));
                if (t - at >= 2.2) {
                  if (f.lay) Object.assign(f, { x: f.lay.x, z: f.lay.z, yaw: f.lay.yaw });
                  Object.assign(f, { act: 'rise', t: 0 });
                }
              } else if (f.act === 'rise' && f.t >= RISE) return;
              const to = f.act === 'down' ? d : f.act === 'rise' ? r : null;
              if (!to) return;
              const { body } = b.actors[1];
              trail.push([body.fist[0].clone(), body.fist[1].clone(), body.elbow[0].clone(), body.elbow[1].clone(), body.knee[0].clone(), body.knee[1].clone(), body.ankle[0].clone(), body.ankle[1].clone()]);
              if (trail.length > 3) trail.shift();
              if (trail.length === 3 && t - at > 0.3)
                trail[2].forEach((q, i) => {
                  const by = q.clone().sub(trail[1][i]).sub(trail[1][i].clone().sub(trail[0][i])).length();
                  if (by > far) [far, what] = [by, `${id} ${sex} ${lead} ${waits}: ${['left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle'][i]}, ${f.act} ${(t - at).toFixed(2)}`];
                });
              to[1]++;
              const rods = rodsOf(b.actors[1]);
              if (inSelf(rods).by > IN_SELF) to[0]++;
              const under = inFloor(rods).by;
              if (under > 0.02) sunk[f.act === 'down' ? 0 : 1]++;
              if (under > 0.03) sunk[f.act === 'down' ? 2 : 3]++;
              deepest = Math.max(deepest, under);
              // (and in the shins of whoever put them there, stood over them)
              if (f.act === 'down') {
                let by = 0;
                for (const p of rods) for (const q of rodsOf(b.actors[0])) if (/shin|foot/.test(q.name)) by = Math.max(by, p.r + q.r - between(p, q));
                if (by > 0.03) under_[0]++;
                under_[1] = Math.max(under_[1], by);
              }
            }, 4.3);
            endFight();
            fight.phase = 'fight';
            [down[0], down[1], rise[0], rise[1]] = [down[0] + d[0], down[1] + d[1], rise[0] + r[0], rise[1] + r[1]];
            rows.push(`${id} ${sex} ${lead} ${waits}: down ${((100 * d[0]) / d[1]).toFixed(0)}% of ${d[1]}, up ${((100 * r[0]) / Math.max(1, r[1])).toFixed(0)}% of ${r[1]}`);
          }
    tell(`in the canvas over 2 cm: ${((100 * sunk[0]) / down[1]).toFixed(1)}% down, ${((100 * sunk[1]) / rise[1]).toFixed(1)}% getting up; over 3 cm ${((100 * sunk[2]) / down[1]).toFixed(1)}% and ${((100 * sunk[3]) / rise[1]).toFixed(1)}%; the deepest ${(deepest * 100).toFixed(1)} cm`);
    tell(`on the canvas: in themselves ${((100 * down[0]) / down[1]).toFixed(1)}% of ${down[1]} frames down, ${((100 * rise[0]) / rise[1]).toFixed(1)}% of ${rise[1]} getting up; the most anything jumps, once they're down, ${(far * 100).toFixed(1)} cm (${what})\n    ${rows.join('\n    ')}`);
    expect(down[1]).toBeGreaterThan(5000);
    expect(rise[1]).toBeGreaterThan(4000);
    expect(down[0] / down[1]).toBeLessThan(LAIN);
    expect(rise[0] / rise[1]).toBeLessThan(RISEN);
    expect(far).toBeLessThan(ARM_JUMP);
    // (a glove, mostly, before it was let lie on the outside of itself: 12.3% and 10.0% of them)
    expect(sunk[0] / down[1]).toBeLessThan(SUNK_BIT);
    expect(sunk[1] / rise[1]).toBeLessThan(SUNK_BIT);
    expect(sunk[2] / down[1]).toBeLessThan(SUNK);
    expect(sunk[3] / rise[1]).toBeLessThan(SUNK_UP);
    expect(deepest).toBeLessThan(SUNK_MOST);
    tell(`down at their feet: over 3 cm into the shins of whoever's stood there ${((100 * under_[0]) / down[1]).toFixed(1)}% of it, ${(under_[1] * 100).toFixed(1)} cm the most`);
    expect(under_[0] / down[1]).toBeLessThan(AT_FEET);
  });
});
describe('a whole fight', () => {
  it('a leg is not stood through a leg, stepping in; and a kick that lands stays on them, and does not go on through', () => {
    const bad: string[] = [];
    for (const id of ['leadHook', 'leadBodyHook', 'rearUpper', 'cross', 'rearBodyKick', 'leadBodyKick', 'teep'] as StrikeId[]) {
      const kick = STRIKES[id].limb === 'leg';
      // (from as far as it reaches, to half way in; and a punch from as near as they get, too)
      for (const far of [near(id), (near(id) + STRIKES[id].near) / 2, ...(kick ? [] : [STRIKES[id].near + 0.02])]) {
        const b = pair(far);
        let [limb, n, legs] = [0, 0, 0];
        thrown(b, id, 'clean', 0.6, (t) => {
          const [mine, theirs] = b.actors.map(rodsOf);
          n++;
          if (inOther(mine, theirs, (r) => r.name.endsWith('thigh') || r.name.endsWith('shin')).by > 0.04) legs++;
          if (t < 0 || !kick) return;
          for (const p of mine) for (const q of theirs) if ((p.limb === 3 || p.limb === 4) && q.limb === 0) limb = Math.max(limb, p.r + q.r - between(p, q));
        }, 0.2);
        tell(`${id} at ${far.toFixed(2)}: legs in legs ${((100 * legs) / n).toFixed(0)}% of frames; kicking leg in trunk ${(limb * 100).toFixed(1)} cm`);
        if (legs / n > 0.06) bad.push(`${id} at ${far.toFixed(2)}: a leg in a leg for ${((100 * legs) / n).toFixed(0)}% of it`);
        // (it's on them, and into them as far as they give: it was 13 to 17 cm, going on through)
        // (and 5.2 to 6.6 cm with its sole to them, and its shin laid along the way their chest was turned: 0 to 5.2)
        if (limb > 0.07) bad.push(`${id} at ${far.toFixed(2)}: ${(limb * 100).toFixed(1)} cm into them`);
        endFight();
      }
    }
    expect(bad).toEqual([]);
  });
  it('the two of them throwing at once, each stepped in on the other, are not stood in each other', () => {
    const bad: string[] = [];
    let [all, into, deepest, gaps] = [0, 0, 0, 0];
    // (and a punch stepped in with onto a leg that's up at them, kicking: the last five)
    for (const [mine, theirs] of [['leadHook', 'leadHook'], ['leadHook', 'jab'], ['jab', 'jab'], ['leadBodyHook', 'leadHook'], ['cross', 'leadHook'], ['leadHook', 'rearLegKick'], ['rearUpper', 'leadUpper'], ['teep', 'cross'], ['teep', 'jab'], ['rearBodyKick', 'cross'], ['leadBodyKick', 'overhand'], ['rearHeadKick', 'cross']] as [StrikeId, StrikeId][]) {
      const kick = STRIKES[mine].limb === 'leg';
      for (const far of kick ? [1.1, 1.25, 1.4, 1.55] : [0.95, 1.1, 1.25]) {
        for (const late of kick ? [0.05, 0.1, 0.2] : [0, 0.1]) {
          const b = pair(far);
          const [m, o] = [STRIKES[mine], STRIKES[theirs]];
          const start = (f: typeof b.you, id: StrikeId) => Object.assign(f, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
          start(b.you, mine);
          let [n, legs, worst] = [0, 0, 0];
          let what = '';
          for (let t = 0; t < Math.max(m.end, o.end + late) + 0.2; t += DT) {
            if (b.them.act !== 'strike' && t >= late && t < late + DT) start(b.them, theirs);
            for (const [f, k, who] of [[b.you, m, 0], [b.them, o, 1]] as const) {
              if (f.strike && !f.strike.landed && f.strike.t + DT >= k.hit) {
                f.strike.landed = 'clean';
                say({ kind: 'land', by: who, on: who ? 0 : 1, strike: k.id, zone: k.zone, landed: 'clean', power: 0.4 });
              }
              if (f.strike && f.strike.t >= k.end) Object.assign(f, { act: 'guard', t: 0, strike: null });
            }
            b.step();
            const d = inOther(rodsOf(b.actors[0]), rodsOf(b.actors[1]), isTrunk);
            n++;
            if (d.by > 0.04) legs++;
            if (d.by > worst) [worst, what] = [d.by, d.what];
          }
          endFight();
          all += n;
          into += legs;
          if (legs) tell(`${mine} and ${theirs} at ${far}, ${late}s apart: in each other ${((100 * legs) / n).toFixed(0)}% of frames, ${(worst * 100).toFixed(1)} cm (${what})`);
          deepest = Math.max(deepest, worst);
          gaps += worst;
          if (legs / n > 0.12 || worst > 0.11) bad.push(`${mine} and ${theirs} at ${far}, ${late}s apart: ${((100 * legs) / n).toFixed(0)}% of it, ${(worst * 100).toFixed(1)} cm (${what})`);
        }
      }
    }
    tell(`both at once: in each other ${((100 * into) / all).toFixed(2)}% of ${all} frames; deepest ${(deepest * 100).toFixed(1)} cm, ${(gaps * 100).toFixed(1)} cm over all of them`);
    expect(bad).toEqual([]);
    expect(into / all).toBeLessThan(0.03);
  });
  it('a punch stepped in with, on from another, at somebody with a leg up at them kicking, stops short of that leg: the middle of them is not on it', () => {
    const bad: string[] = [];
    let [deepest, where, frames, n] = [0, '', 0, 0];
    for (const [first, second] of [['jab', 'cross'], ['jab', 'overhand'], ['cross', 'leadHook'], ['jab', 'jab']] as [StrikeId, StrikeId][])
      for (const kick of ['teep', 'rearBodyKick', 'leadBodyKick', 'rearHeadKick'] as StrikeId[])
        for (const far of [1.15, 1.35, 1.55])
          for (const off of [-0.25, 0, 0.25])
            for (const late of [0.05, 0.15, 0.25]) {
              const b = pair(far);
              b.them.z = off;
              for (let i = 0; i < 20; i++) b.step();
              const start = (f: typeof b.you, id: StrikeId) => Object.assign(f, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
              start(b.you, first);
              let [worst, deep] = [0, 0];
              for (let t = 0; t < STRIKES[first].chain + STRIKES[second].end; t += DT) {
                if (b.you.strike?.id === first && b.you.strike.t >= STRIKES[first].chain) start(b.you, second);
                if (b.them.act !== 'strike' && t >= late && t < late + DT) start(b.them, kick);
                for (const [f, who] of [[b.you, 0], [b.them, 1]] as const) {
                  const k = f.strike && STRIKES[f.strike.id];
                  if (f.strike && k && !f.strike.landed && f.strike.t + DT >= k.hit) {
                    f.strike.landed = 'clean';
                    say({ kind: 'land', by: who, on: who ? 0 : 1, strike: k.id, zone: k.zone, landed: 'clean', power: 0.3 });
                  }
                  if (f.strike && k && f.strike.t >= k.end) Object.assign(f, { act: 'guard', t: 0, strike: null });
                }
                b.step();
                if (b.them.act !== 'strike') continue;
                const [mine, theirs] = [rodsOf(b.actors[0]), rodsOf(b.actors[1])];
                let by = 0;
                for (const p of mine) for (const q of theirs) if ((p.name === 'chest' || p.name === 'belly') && q.name.endsWith('thigh')) by = Math.max(by, p.r + q.r - between(p, q));
                n++;
                if (by > 0.04) deep++;
                worst = Math.max(worst, by);
              }
              endFight();
              frames += deep;
              if (worst > deepest) [deepest, where] = [worst, `${first}, ${second} into a ${kick} from ${far}, ${off} to the side, ${late}s in`];
              if (worst > ON_LEG) bad.push(`${first}, ${second} into a ${kick} from ${far}, ${off} to the side, ${late}s in: ${(worst * 100).toFixed(1)} cm, ${deep} frames`);
            }
    tell(`stepped in onto a leg that is up: the middle of them over 4 cm into it ${frames} of ${n} frames; the deepest ${(deepest * 100).toFixed(1)} cm (${where}); ${bad.length} over`);
    expect(bad).toEqual([]);
    expect(frames / n).toBeLessThan(ON_LEG_SHARE);
  });
  it('nothing jumps: over more of them, and other ones, than octagonPose.test.ts has', () => {
    const random = Math.random;
    // (OCTAGON_SEED=n: other fights than the ones it's held to)
    let seed = Number(process.env.OCTAGON_SEED) || 11;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const worst: { by: number; what: string }[] = [];
    let [seen, over15, nthFight, frames, trunks] = [0, 0, 0, 0, 0];
    // (and the middle of one of them on a leg the other's got up, kicking)
    let [kicked, onLeg, deepest] = [0, 0, 0];
    try {
      // (OCTAGON_FIGHTS=n: that many times over, each time other fights, for telling one way of doing it from another)
      for (const [foe, sex] of Array.from({ length: Number(process.env.OCTAGON_FIGHTS) || 1 }).flatMap(() => [[3, 'm'], [0, 'f'], [2, 'm'], [4, 'f'], [1, 'm'], [3, 'f'], [0, 'm'], [2, 'f']] as const)) {
        nthFight++;
        autopilot(0.8);
        startFight(foe);
        const actors: [Actor, Actor] = [actor(sex, 0.37), actor(sex, 1.81)];
        const trail: THREE.Vector3[][][] = [[], []];
        let last = 0;
        let was = '';
        for (let t = 0; t < 45 && !(fight.phase === 'result' && fight.t > 3); t += DT) {
          hands.skip = fight.phase === 'walkout' || fight.phase === 'faceoff' || fight.phase === 'corner';
          stepFight(DT);
          for (const e of since(last).fresh) actors[e.on].feel(e, actors[e.by]);
          last = fight.said;
          drawPair(actors, DT);
          if (fight.phase === 'fight') {
            frames++;
            const rods = actors.map(rodsOf);
            if (inOther(rods[0], rods[1], isTrunk).by > 0.04) trunks++;
            for (const w of [0, 1]) {
              const k = fight.fighters[w];
              if (k.act !== 'strike' || !k.strike || STRIKES[k.strike.id].limb !== 'leg' || actors.some((a) => a.doll)) continue;
              kicked++;
              let deep = 0;
              for (const a of rods[1 - w]) for (const b of rods[w]) if ((a.name === 'chest' || a.name === 'belly') && b.name.endsWith('thigh')) deep = Math.max(deep, a.r + b.r - between(a, b));
              if (deep > 0.04) onLeg++;
              deepest = Math.max(deepest, deep);
            }
          }
          // (put on their marks for a round, and stood up for the cards: the picture's cut to it)
          const cut = was !== fight.phase;
          was = fight.phase;
          actors.forEach((a, w) => {
            const { body } = a;
            const now = [body.fist[0], body.fist[1], body.elbow[0], body.elbow[1], body.knee[0], body.knee[1], body.ankle[0], body.ankle[1], body.hips, body.neck].map((p) => p.clone());
            const h = trail[w];
            if (cut) h.length = 0;
            h.push(now);
            if (h.length > 3) h.shift();
            if (h.length < 3 || fight.phase !== 'fight') return;
            const f = fight.fighters[w];
            // (what's landing stops on what it lands on: that's the blow, and it's left out, as it is for each of them on its own above)
            const m = f.act === 'strike' && f.strike ? STRIKES[f.strike.id] : null;
            // (only the fist or the foot itself, and only from when it lands: the elbow behind it's still looked at, and all of it before)
            const past = m ? f.strike!.t - m.hit : 0;
            const on = m && f.strike!.landed !== 'missed' && f.strike!.landed !== 'slipped' && past > -DT && past < 0.05;
            const side = m && (body.isLead(0) === (m.side === 'lead') ? 0 : 1);
            now.forEach((p, i) => {
              if (on && i === (m.limb === 'hand' ? 0 : 6) + side!) return;
              const by = p.clone().sub(h[1][i]).sub(h[1][i].clone().sub(h[0][i])).length();
              seen++;
              if (by > 0.15) over15++;
              if (by > 0.2) worst.push({ by, what: `fight ${nthFight} foe ${foe} ${sex} t ${t.toFixed(2)} point ${i} ${f.act} ${f.strike?.id ?? ''} ${f.strike?.t.toFixed(2) ?? ''} ${f.strike?.landed ?? ''} went ${(h[1][i].distanceTo(h[0][i]) * 100).toFixed(0)} then ${(p.distanceTo(h[1][i]) * 100).toFixed(0)} cm` });
            });
          });
        }
      }
    } finally {
      Math.random = random;
      autopilot(null);
      endFight();
    }
    worst.sort((a, b) => b.by - a.by);
    tell(`jumps: ${((1e4 * over15) / seen).toFixed(2)} in 10,000 points over 15 cm, ${((1e4 * worst.length) / seen).toFixed(2)} over 20 cm (${worst.length} of them, in ${Math.round(seen / 20)} frames of two fighters); trunks in each other ${trunks} frames of ${frames}; on a kicking leg ${onLeg} of ${kicked}, ${(deepest * 100).toFixed(1)} cm`);
    for (const w of worst.slice(0, process.env.OCTAGON_FIGHTS ? 60 : 8)) tell(`jump ${(w.by * 100).toFixed(1)} cm: ${w.what}`);
    // (how far off where it'd have got to by going on as it was, a frame later: the same as is asked there)
    // (held to it for the fights it's always been: with more of them, or others, it's only for the telling)
    if (process.env.OCTAGON_FIGHTS || process.env.OCTAGON_SEED) return;
    // (over 1,024 other fights there's one over 20 cm in forty to eighty of them, as the run goes (13 to 28 of them), and one
    // point in 58,000 to 63,000 over 15 cm; 27 to 31 cm the most, a fist as they're hit or as a hook's thrown with the arm still
    // loose. It was one in thirty, and one in 51,000: a spinning back kick's knee changing sides as it was pulled back was a
    // quarter of them; and a hand that what was left of the last blow had sent to its own shoulder, where there's no saying which
    // way an elbow goes, or that was put back where it was to be in one frame, most of the rest of what's gone. The count's not
    // steady: a fight's not the same fight once anything about how they're drawn has changed, and these eight have had 0.12 to
    // 0.39 in 10,000 over 15 cm, and none or one over 20, for changes that had nothing to do with it. They're held to a bit more)
    expect(worst[0]?.by ?? 0, worst[0]?.what).toBeLessThan(0.34);
    expect(worst.length).toBeLessThanOrEqual(2);
    expect((1e4 * over15) / seen).toBeLessThan(0.5);
  }, 240000);
  it('is not had stood in each other, or on each other', () => {
    const random = Math.random;
    let seed = 7;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let [n, trunks, toes, worst] = [0, 0, 0, 0];
    let [kicks, armed] = [0, 0];
    try {
      for (const [foe, sex] of [[0, 'm'], [2, 'f'], [3, 'm']] as const) {
        autopilot(0.8);
        startFight(foe);
        const actors: [Actor, Actor] = [actor(sex, 0.37), actor(sex, 1.81)];
        let last = 0;
        for (let t = 0; t < 45 && !(fight.phase === 'result' && fight.t > 3); t += DT) {
          hands.skip = fight.phase === 'walkout' || fight.phase === 'faceoff' || fight.phase === 'corner';
          stepFight(DT);
          for (const e of since(last).fresh) actors[e.on].feel(e, actors[e.by]);
          last = fight.said;
          drawPair(actors, DT);
          if (fight.phase !== 'fight' || actors.some((a) => a.doll)) continue;
          n++;
          const rods = actors.map(rodsOf);
          const d = inOther(rods[0], rods[1], isTrunk).by;
          worst = Math.max(worst, d);
          if (d > 0.04) trunks++;
          const [p, q] = [actors[0].body, actors[1].body];
          let on = false;
          for (const i of [0, 1]) for (const j of [0, 1]) if (p.feet[i].k === 1 && q.feet[j].k === 1 && p.ball[i].y < 0.1 && q.ball[j].y < 0.1 && Math.hypot(p.ball[i].x - q.ball[j].x, p.ball[i].z - q.ball[j].z) < 0.09) on = true;
          if (on) toes++;
          // (and, kicking, their own hands aren't in their own legs: however loose they are from what they've just been caught with)
          actors.forEach((_, w) => {
            const st = fight.fighters[w].strike;
            if (fight.fighters[w].act !== 'strike' || !st || STRIKES[st.id].limb !== 'leg') return;
            kicks++;
            let deep = 0;
            for (const a of rods[w]) for (const b of rods[w]) if ((a.limb === 1 || a.limb === 2) && (b.limb === 3 || b.limb === 4) && !a.name.includes('upper')) deep = Math.max(deep, a.r + b.r - between(a, b));
            if (deep > 0.03) armed++;
          });
        }
      }
    } finally {
      Math.random = random;
      autopilot(null);
      endFight();
    }
    tell(`fights: ${n} frames; trunks in each other ${((100 * trunks) / n).toFixed(2)}% (worst ${(worst * 100).toFixed(1)} cm); a foot on a foot ${((100 * toes) / n).toFixed(2)}%`);
    expect(n).toBeGreaterThan(3000);
    // (it was 1.6% of them, and 14.7 cm)
    expect(trunks / n).toBeLessThan(0.004);
    expect(worst).toBeLessThan(0.1);
    expect(toes / n).toBeLessThan(0.01);
    tell(`kicks: ${kicks} frames; a hand in their own leg ${((100 * armed) / kicks).toFixed(2)}%`);
    expect(kicks).toBeGreaterThan(300);
    expect(armed / kicks).toBeLessThan(0.03);
  }, 120000);
});
// (a punch that's missed from out of reach: how far off straight up, hips to neck, the most (rad). The overhand was 0.75 before a miss
// stopped folding it further than it's drawn; one at the body's thrown from down there)
const FOLDED = 0.68;
const FOLDED_LOW = 0.68;
// (a kick thrown straight after being hit: a leg over 3 cm into the other, the share of frames, and the most (m). 0.3% and 10.0 cm it
// was: all of it the spin back kick, its knee through the knee it turns on for a couple of frames. The knee's turned out of the way of
// the leg they're stood on now, and one that misses is not in at all; one that lands, clean or on a guard, is 3.1 cm in at the most:
// the spin back kick again, its thigh by the shin as it's put down)
// (a hook that lands on somebody slipping it and going that way: the most the elbow behind it jumps, as it lands (m). 15.0 cm, kept
// on where their head had been till it landed; 11.5 cm gone after it. In a whole fight it was 26 cm)
const CAUGHT_SLIPPING = 0.13;
// (a punch thrown as a leg's coming up to check a kick: the most a knee or an ankle of theirs jumps (m). 20.7 cm, the leg on up at
// full pace for as long as the guard was still up and then straight back down; 11.0 cm brought up and let down on a spring)
const CHECK_DROPPED = 0.13;
// (hit half way round a spinning kick or backfist: the most their neck goes in a frame (m). It was 24.7 cm, whipped back round and
// stood up out of the kick at once; it's 10.5, and caught square it's 9.8)
const SPUN_BACK = 0.14;
// (lame in one leg and then, all at once, in the other: the most anything of them goes in a frame (m). 26.4 cm it was, a hand, with
// their hips and chest rolled over the one leg and then over the other; 4.6 cm come over to it)
const LAME_SWAPS = 0.06;
// (how far a knee goes in a frame, the foot under it coming back a centimetre a frame from out of the leg's reach (m): 2.8 cm stopped
// dead at its length, 1.8 cm eased up to it. In whole fights it was a knee 20 cm in a frame, from still, three times in 1,024 of them)
const KNEE_POPS = 0.022;
// (every punch thrown from 0.55 to 0.9 m, clean, blocked and missed: a forearm or a glove over 4 cm into their own chest or belly, the
// share of frames, and the most (m). It was 0.07% and 15.7 cm: what it's to land on is a hand's breadth from their own chin, and the
// hand was pulled back to it, behind their neck, before the arm had gone out. It's 0.03% and 8.4 cm, a spinning backfist's forearm
// the frame it's stopped)
const ARM_IN_CHEST = 0.0005;
const ARM_IN_CHEST_MOST = 0.1;
// (hit as their own lands, with a little looseness left in them from a blow before: the most the hand that landed goes further in one
// frame than in the one before (m). It was 17.1 cm: they were a third looser in the one frame, and the arm that's hanging is nowhere
// near the one that's held by then. It's 9.8)
const LANDED_DROPPED = 0.13;
// (hit two frames before their own punch lands, or a frame or four after it lands or misses, by a jab, a cross or a kick to the body,
// stood or the two of them coming together: how far into their own chest the forearm of it gets on its way home, as a part of the way
// from the skin to the middle. Hit lightly, it was up to 0.45, and hit hard 0.79, over a third for 0.14% of frames: what's left of
// what the punch was bent by, to land, had the hand sent to its own shoulder, to the centimetre, and there's no arm that goes there;
// and the elbow's swung round out of their ribs at a rate, the arm's put somewhere twice a frame, and one of those sent it round and
// the other back. It's 0.26 lightly and 0.60 hard (a lead uppercut, hit by a cross), and over a third for 0.08%)
const HOME_THROUGH = 0.33;
const HOME_THROUGH_LIGHT = 0.3;
const HOME_THROUGH_MOST = 0.7;
const HOME_THROUGH_OFTEN = 0.001;
// (a punch thrown at somebody from 0.6 to 1.15 m, who's still, coming in or going away: the most the fist goes further in one frame than
// in the one before, up to when it lands (m). 5.7 cm, a hook to the body)
const PUNCH_BENT = 0.1;
// (a punch thrown rocked, a tenth to half a second after the blow that did it: the most the fist goes further in one frame than in the
// one before (m), caught by another on the way or not. A spinning backfist bent to what it's for only as its arm went out was 22.1 cm.
// A jab was 10.9: a loose arm's hand is let off where it's to go while its elbow's brought round at a rate, and was back on it in the
// one frame the elbow caught up (28.9 cm, in a whole fight, a jab thrown rocked with that arm flung up). It comes back over a few: 9.5)
// (the foot on the end of a kick that's come round and landed, into the middle of them (m), from 0.75 m to all of its reach, till a
// quarter of a second after. It was 5 to 7.8 cm, every one of these sixteen but three: at their body, into their chest as it landed,
// with the shin on the side they've turned away as far in again; at their head from close in, down through their neck and chest on
// its way back. It still lands sole first: turning the knee over to land on the instep has twice as many knees jumping in a whole
// fight, hit in the middle of one, and isn't done)
const FOOT_IN_THEM = 0.03;
// (a front kick, clean, blocked and missed, fresh and with nothing left, stood or going any way: how far a glove or a forearm gets into
// their own leg (m), and the share of frames it's over 2 cm. The hand on that side was swung straight down to beside their hip, and
// the knee came up through where it went: 7.0 cm, hands low, and 0.95% of frames. It goes out first: 2.0 cm, 0.01%)
const TEEP_GLOVE = 0.035;
const TEEP_GLOVE_OFTEN = 0.002;
// (every punch to the head, landed clean from in close, from where it's thrown and from as far as it goes, light and hard: a glove or
// a forearm of one of them over 4 cm into one of the other's, the share of frames from a tenth of a second before it lands to a
// fifth after, and the most (m). It was 13.5% and 8.1 cm: one that lands clean has got past their hands, and it went through
// whichever was by where it was going to do it. That glove gives way, out to its own side: 7.4% and 7.6 cm, most of what's left
// a hook's glove on the far one as it comes round. (Given way to faster it's 5.2%: and in whole fights that was a hand thrown
// aside as they were hit, fourteen more jumps over 20 cm in 1,024 of them.) Over a whole fight, the frames anything of one of
// them is over 4 cm into anything of the other went from 6.9% to 5.4%: octagonAudit's `into` rows have what's left)
const THROUGH_GLOVES = 0.1;
const THROUGH_GLOVES_MOST = 0.095;
const LOOSE_PUNCH = 0.12;
// (and the hand that's not thrown, still hanging as the other goes out: how far it is, a frame on, from where going on as it was
// would have had it (m). 14.6 cm, a jab's. In a whole fight it's 31 cm for a hook's, and that's not mended: half way from where
// it's held to where it hangs is through the middle of them, and it's put out of there one side and then the other. This doesn't
// get to that, and the 1,024 fights of `nothing jumps` do. Taken round them by the angle instead, the same side as the frame
// before, that one went and there were twenty more: 33 over 20 cm for 13)
const LOOSE_OTHER = 0.18;
// (a blow thrown straight off a walk, any way: the most an ankle goes further in one frame than in the one before (m). 9.1 cm: a
// front kick's foot leaving the canvas)
const STEP_FLICKED = 0.12;
// (a kick thrown from 0.6, 0.7 and 0.9 m, blocked and missed: a leg over 3 cm into their own other, the share of frames, and the most
// (m). It was 0.11 to 0.17% and up to 9.4 cm: a spinning back kick's foot was pulled back to what it was for through the thigh they
// stood on, still chambered; and round out of it the foot was put down on the one they'd stood on, or the next step taken straight
// through it. That left 0.04 to 0.11% and up to 8.0 cm: a foot carried back down across the ankle they were stood on, their hips side
// on out of a spin, where there's no saying which side of them a leg's to go by. It's kept off that ankle on the level, to the side
// its own hip's on: 0.00 to 0.04% and up to 5.5 cm (a kick to the head, the foot they stood on hopped under it as it came down; and
// a spinning back kick from 0.6 m, drawn up against the thigh they're stood on))
const CLOSE_LEGS = 0.0006;
const CLOSE_LEGS_MOST = 0.07;
// (a kick that hits nothing, thrown stood still or going any way at the pace they can while kicking: a leg over 3 cm into the other, the
// share of frames, and the most (m). It was 0.05% and 6.6 cm: a rear body or head kick, going toward their front foot's side, had the
// foot brought back down past the shin they're stood on, and through the edge of it for a frame, round it a frame late. None are over
// 3 cm now: 2.9 at the most)
// (a spinning back kick, clean, blocked and missed, stood or going any way, from when it lands: a leg over 3 cm into their own other, the
// share of frames, and the most (m); how far a foot's under the canvas (m); and how far apart their feet are as it's over (of a leg).
// The foot that kicked was put down a quarter of a turn early, out to its own side: which was the far side of the leg they stood on
// from the hip it hung off, as their hips were then, so the two crossed (5.2% of that kick's frames in a whole fight, 6.7 cm; 0.17%
// and 5.8 cm here), and it finished stood with their feet 0.21 of a leg apart, the toes of the one that kicked 6.3 cm under the canvas
// on the way. It's carried round under its own hip now, and put down behind them as their hips come square: none over 3 cm (0.2 at
// the most), 0.3 cm under, 0.39 of a leg apart)
// (hit half way out with a kick, as it lands, and as it's brought back, by a cross or a kick to the leg: how far under the canvas any
// of whoever threw it gets (m), and the share of frames it's over 2 cm. A foot off the canvas goes with its shin, toes pointed as the
// kick has them: and put down early it was through the canvas to the toes, up to 7.6 cm (a spinning back kick; 5.9 and 6.3 a kick to
// the leg) and 2.3% of frames. It's as level as it has to be to be over it, as low as that: 0.3 cm at the most)
const KICK_DROPPED_UNDER = 0.015;
const KICK_DROPPED_OFTEN = 0.002;
const SPUN_LEGS = 0.0005;
const SPUN_LEGS_MOST = 0.03;
const SPUN_UNDER = 0.02;
const SPUN_STANCE = 0.3;
const MISSED_LEGS = 0.001;
const MISSED_LEGS_MOST = 0.04;
const KICK_HIT_LEGS = 0.002;
const KICK_HIT_LEGS_MOST = 0.04;
// (a kick that's blocked by a guard that came up in its last frames: how much further its ankle goes in one frame than in the one before (m))
// (10.8 with a leg let re-aim as fast as a hand does, 7.0 as it is)
const BLOCKED_LATE = 0.09;
// (kicked in the leg: the most their hips drop in a frame (m). 5 to 6 cm with the leg snapped to where it gives; 3.4 eased)
const BUCKLES = 0.045;
