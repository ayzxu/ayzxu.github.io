/* One blow into the next, and back to your guard: nothing in it starts, stops or turns round all in a frame. */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { ARM, BLOWS, RUSH, brawl, endBrawl, faceOf } from '../brawl';
import { RigFight, during, opens, ready, type Blow } from '../brawlPose';
import type { Person } from '../crowdSim';
import { buildRunner } from '../runner';
import { letGoOf, strike } from '../strike';

const DT = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
afterEach(() => {
  endBrawl();
  letGoOf();
});

/** Those blows, each from the frame it's given, at somebody stood there, drawn as the scene draws them: the most any
    joint's speed changes by in a frame (rad), and any foot's or hand's (m), and how much it's all jerked about */
function play(seq: [number, Blow][], quick = 1) {
  const rig = buildRunner();
  const fight = new RigFight();
  letGoOf();
  const w = { x: 0, z: 0.85, y: 0, hop: 0, kind: 'stand', limp: null, look: { size: 1 } } as unknown as Person;
  const turns: number[][] = [];
  const places: THREE.Vector3[][] = [];
  const hands = [0, 1].map(() => new THREE.Vector3());
  const out = { joint: 0, end: 0, jerk: 0, still: 0, /** how far short each one's fist is as it lands (m) */ short: [] as { blow: Blow; by: number }[] };
  const face = new THREE.Vector3();
  let blow: Blow | null = null;
  let t = 0;
  let n = 0;
  for (let f = 0; f < seq[seq.length - 1][0] + 75; f++) {
    const now = seq.find(([a]) => a === f);
    if (now) [blow, t] = [now[1], 0];
    const next = seq.find(([a]) => a > f && a - f < 14);
    const on = !!blow && t < BLOWS[blow].len;
    // (it's only the flurry that's hurried)
    const pace = blow && (RUSH as readonly Blow[]).includes(blow) ? quick : 1;
    let to = blow ? ready(f * DT) : null;
    if (on) {
      const d = during(blow!, t);
      const rush = next && (RUSH as readonly Blow[]).includes(next[1]);
      to = next && t > (rush ? BLOWS[blow!].hit[0] + 0.02 : BLOWS[blow!].hit[1] + 0.03) ? { as: opens(next[1]), quick: rush ? 24 : 19 } : { as: d.as, quick: d.quick * pace };
    }
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    for (const o of [rig.spine, rig.neck, ...rig.hip, ...rig.knee, ...rig.ankle, ...rig.shoulder, ...rig.elbow]) o.rotation.set(0, 0, 0);
    const r = fight.step(rig, to, 0, 0, 0, 0, 0, 0, false, DT);
    if (r) rig.root.rotation.set(r.tip, r.turn, r.roll, 'YXZ');
    Object.assign(brawl, { on, blow: blow ?? 'jab', t, at: w, face: Math.PI, rush: +(RUSH as readonly Blow[]).includes(blow ?? 'jab') });
    strike(rig, 0, 0, DT);
    rig.root.updateMatrixWorld(true);
    // (as it lands: the first frame it could)
    const arm = blow && ARM[blow];
    if (on && arm !== undefined && arm !== null && t >= BLOWS[blow!].hit[0] && t - DT * pace < BLOWS[blow!].hit[0]) {
      faceOf(w, 0, 0, blow === 'rise' || blow === 'chinL', face);
      if (blow === 'ribL' || blow === 'ribR') face.y -= 0.42;
      out.short.push({ blow: blow!, by: rig.hands[arm].getWorldPosition(new THREE.Vector3()).distanceTo(face) });
    }
    t += DT * pace;
    if (f < 8) continue;
    turns.push([rig.spine, rig.neck, ...rig.shoulder, ...rig.elbow, ...rig.knee].flatMap((o) => [o.rotation.x, o.rotation.z]));
    // (against the hips: a leg going all the way round has no one way to put its angles)
    const hips = rig.pelvis.matrixWorld.clone().invert();
    places.push([...rig.hands, ...rig.ankle, ...rig.knee].map((o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(hips)));
    const moved = rig.hands.map((h, i) => h.getWorldPosition(new THREE.Vector3()).distanceTo(hands[i]));
    rig.hands.forEach((h, i) => h.getWorldPosition(hands[i]));
    if (turns.length > 4) {
      turns.shift();
      places.shift();
    }
    if (turns.length < 4) continue;
    turns[0].forEach((_, i) => {
      const [a, b, c] = [1, 2, 3].map((k) => wrap(turns[k][i] - turns[k - 1][i]));
      out.joint = Math.max(out.joint, Math.abs(wrap(c - b)));
      out.jerk += wrap(c - 2 * b + a) ** 2;
      n++;
    });
    places[0].forEach((_, i) => {
      const v = (k: number) => places[k][i].clone().sub(places[k - 1][i]);
      out.end = Math.max(out.end, v(3).sub(v(2)).length());
    });
    if (Math.max(...moved) < 0.0004) out.still++;
  }
  rig.dispose();
  out.jerk = Math.sqrt(out.jerk / n);
  return out;
}

/** Those, each as soon as the one before it's done with */
function after(blows: readonly Blow[], pace = 1): [number, Blow][] {
  let f = 2;
  return blows.map((b, i) => {
    const at = f;
    if (i < blows.length - 1) f += Math.ceil(BLOWS[b].next / pace / DT);
    return [at, b];
  });
}
const COMBOS: Record<string, [[number, Blow][], number?]> = {
  'a jab': [[[2, 'jab']]],
  'jab, cross, kick, twice': [after(['jab', 'cross', 'kick', 'jab', 'cross', 'kick'])],
  'jab, cross, sweep': [after(['jab', 'cross', 'sweep'])],
  'up through them, and again, and down': [after(['rise', 'twist', 'burner', 'twist', 'burner', 'meteor'])],
  'the flurry': [after(['jab', ...RUSH, 'flickL', 'finish'])],
  'the flurry, as quick as it gets': [after([...RUSH, ...RUSH, 'finish'], 1.35), 1.35],
};
describe('it flows', () => {
  for (const [name, [seq, pace]] of Object.entries(COMBOS)) {
    it(name, () => {
      const o = play(seq, pace);
      const quick = pace ?? 1;
      console.log(`FLOW ${name}: joint ${o.joint.toFixed(3)} end ${o.end.toFixed(3)} jerk ${o.jerk.toFixed(4)} still ${o.still} short ${o.short.map((h) => `${h.blow} ${h.by.toFixed(2)}`).join(' ')}`);
      // (an arm let go of all at once, or a leg swung the long way round, is one and a half radians, and half a metre)
      expect(o.joint).toBeLessThan(0.4 * quick);
      expect(o.end).toBeLessThan(0.2 * quick);
      expect(o.jerk).toBeLessThan(0.036 * quick ** 2);
      expect(o.still).toBe(0);
      // (and for all that, they get there)
      // (but for the uppercut: that's thrown going up with it, and here you're not going anywhere)
      for (const { blow, by } of o.short) if (blow !== 'rise') expect(by, blow).toBeLessThan(0.16);
    });
  }
});

describe('hands up', () => {
  it('you’re on your toes, and only just', () => {
    const first = [...ready(0).as.j];
    let moved = 0;
    for (let t = 0; t < 4; t += DT) ready(t).as.j.forEach((v, i) => (moved = Math.max(moved, Math.abs(v - first[i]))));
    expect(moved).toBeGreaterThan(0.01);
    expect(moved).toBeLessThan(0.25);
  });
});
