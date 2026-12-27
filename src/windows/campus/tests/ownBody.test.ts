/* You, from your own eyes (ownBody.ts): your feet to be seen, nothing of you cut open by the view, and legs that stay under you. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GUARD, RigFight, SETTLED, during, type Blow } from '../brawlPose';
import { BLOWS } from '../brawl';
import { FITS } from '../closet';
import { bodyOf, Joint, readPeople, type HumanCrowd, type Skeleton } from '../humans';
import { DOWN, eyesFrom, hold, letGo, nearYou, newStance, standAstride, stepStance, WITH } from '../ownBody';
import { animateRunner, buildRunner, fitRig, poseFigure, type FigureRest, type Rig, type RunnerAnim } from '../runner';

const DT = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

type You = { name: string; sk: Skeleton; at: Float32Array; bone: Uint8Array; weight: Float32Array; part: ArrayLike<number>; seen: number[] };
let everyone: You[] = [];
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/people.bin.gz', import.meta.url))));
  const { header, levels } = await readPeople(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  everyone = Object.values(FITS).map((f) => {
    const mi = header.models.findIndex((m) => m.name === f.model && (m.sex === 'male') === (f.build === 'm'));
    const m = header.models[mi];
    const L = levels[mi][0];
    const at = Float32Array.from(L.position, (v) => (v / 32767) * header.scale.position);
    const weight = Float32Array.from(L.skinWeight, (v) => v / 255);
    for (let i = 0; i < weight.length; i += 4) {
      const sum = weight[i] + weight[i + 1] + weight[i + 2] + weight[i + 3] || 1;
      for (let k = 0; k < 4; k++) weight[i + k] /= sum;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('boneIndex', new THREE.BufferAttribute(L.skinIndex, 4));
    g.setAttribute('boneWeight', new THREE.BufferAttribute(weight, 4));
    g.setAttribute('partId', new THREE.BufferAttribute(L.part, 1));
    g.setIndex(new THREE.BufferAttribute(L.index, 1));
    g.addGroup(0, L.index.length, 0);
    const body = bodyOf(g, m.skeleton.neck[1]);
    return { name: `${f.build} ${f.model}`, sk: m.skeleton, at, bone: L.skinIndex as Uint8Array, weight, part: L.part, seen: [...new Set(body.index!.array)] };
  });
});

/** The figure's joints, as the page puts them on the GPU, and any corner of it, moved by them */
const bones = Array.from({ length: 16 }, () => new THREE.Matrix4());
const stub = {
  joint(_: number, k: number, m: THREE.Matrix4, x: number, y: number, z: number) {
    bones[k].copy(m).multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z));
  },
} as unknown as HumanCrowd;
const one = new THREE.Vector3();
function corner(p: You, i: number, out: THREE.Vector3) {
  out.set(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    const w = p.weight[4 * i + k];
    if (w) out.addScaledVector(one.fromArray(p.at, 3 * i).applyMatrix4(bones[p.bone[4 * i + k]]), w);
  }
  return out;
}

const eye = { ahead: 0, up: 0 };
const cam = new THREE.PerspectiveCamera();
const back = new THREE.Matrix4();
const v = new THREE.Vector3();
/** Look `pitch` up from your own eyes, stood at the origin, facing `yaw`: how near the nearest of you is that's in view; and how much of your shoes there is */
function look(p: You, rig: Rig, rest: FigureRest, yaw: number, pitch: number, fov: number) {
  const { ahead, up } = eyesFrom(pitch, eye);
  cam.position.set(-Math.sin(yaw) * ahead, up, -Math.cos(yaw) * ahead);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  back.copy(cam.matrixWorld).invert();
  hold(rig, cam.position, yaw, ahead);
  poseFigure(rig, rest, stub, 0);
  letGo(rig);
  const ty = Math.tan((fov * Math.PI) / 360);
  const tx = (ty * 16) / 9;
  let near = Infinity;
  let shoes = 0;
  for (const i of p.seen) {
    corner(p, i, v).applyMatrix4(back);
    if (v.z >= 0 || Math.abs(v.x) > -v.z * tx || Math.abs(v.y) > -v.z * ty) continue;
    near = Math.min(near, -v.z);
    if (p.part[i] === 4) shoes++;
  }
  return { near, shoes };
}

const flat = () => 0;
function walking(p: You, speed: number, turn = 0, off = false, back = false, frames = 50) {
  const rig = buildRunner();
  const rest = fitRig(rig, p.sk);
  const anim: RunnerAnim = { phase: 0, time: 0, air: 0, bank: 0, loose: true, back };
  const st = { ...newStance(), turn };
  for (let f = 0; f < frames; f++) {
    rig.root.position.set(0, off ? 0.5 : 0, 0);
    rig.root.rotation.set(0, Math.PI + turn * WITH, 0);
    animateRunner(rig, anim, speed, off, 0, DT, flat);
    standAstride(rig, st);
  }
  if (off) rig.root.position.y = 0;
  return { rig, rest };
}

describe('your eyes', () => {
  it('are where they’d be: level, 1.66 m up and just in front of your neck; and forward and down over your chest as you bow', () => {
    const at = { ahead: 0, up: 0 };
    eyesFrom(0, at);
    expect(at.up).toBeCloseTo(1.66, 2);
    expect(at.ahead).toBeCloseTo(0.1, 2);
    let [ahead, up] = [at.ahead, at.up];
    for (let p = 0; p >= DOWN; p -= 0.05) {
      eyesFrom(p, at);
      expect(at.ahead).toBeGreaterThanOrEqual(ahead - 1e-9);
      expect(at.up).toBeLessThanOrEqual(up + 0.021);
      // (no quicker than a head goes)
      expect(at.ahead - ahead).toBeLessThan(0.03);
      [ahead, up] = [at.ahead, at.up];
    }
    expect(ahead).toBeLessThan(0.4);
    expect(up).toBeGreaterThan(1.45);
  });
});

describe('looking down', () => {
  it('there’s no head on you, and no hair; and there’s everything else', () => {
    for (const p of everyone) {
      const has = new Set<number>();
      let top = 0;
      for (const i of p.seen) {
        expect(p.part[i], p.name).not.toBe(1);
        let most = 4 * i;
        for (let k = 4 * i; k < 4 * i + 4; k++) if (p.weight[k] > p.weight[most]) most = k;
        has.add(p.bone[most]);
        top = Math.max(top, p.at[3 * i + 1]);
      }
      expect(has.has(Joint.Head), p.name).toBe(false);
      for (const j of [Joint.Body, Joint.ThighL, Joint.ShinR, Joint.FootL, Joint.UpperR, Joint.ForeL, Joint.HandR]) expect(has.has(j), `${p.name} ${j}`).toBe(true);
      expect(top).toBeLessThan(p.sk.neck[1] + 0.05);
    }
  });

  it('you see your shoes, whatever you’ve got on, standing and walking', () => {
    for (const p of everyone)
      for (const speed of [0, 1.6]) {
        const { rig, rest } = walking(p, speed);
        for (const fov of [60, 90]) expect(look(p, rig, rest, 0, -1.3, fov).shoes, `${p.name} at ${speed}`).toBeGreaterThan(20);
        rig.dispose();
      }
  });

  it('and none of you is ever so near that it’s cut open: any outfit, any way you’re going, any way you’re looking, as wide a view as there is', () => {
    const doing: [string, number, number, boolean, boolean][] = [
      ['stood', 0, 0, false, false],
      ['stood, turned', 0, 0.7, false, false],
      ['walking', 1.6, 0, false, false],
      ['running', 6.4, 0, false, false],
      ['flat out', 12.5, 0, false, false],
      ['sideways', 6.4, 1.2, false, false],
      ['the other way', 6.4, -1.2, false, false],
      ['backwards', 6.4, 0, false, true],
      ['off the ground', 4, 0, true, false],
    ];
    let least = Infinity;
    let which = '';
    for (const p of everyone)
      for (const [what, speed, turn, off, back] of doing)
        for (const frames of speed ? [44, 49, 54, 59] : [30]) {
          const { rig, rest } = walking(p, speed, turn, off, back, frames);
          for (const pitch of [0.6, 0, -0.3, -0.6, -0.9, -1.2, DOWN]) {
            const spare = look(p, rig, rest, 0, pitch, 110).near - nearYou(pitch, false);
            if (spare < least) [least, which] = [spare, `${p.name}, ${what}, looking ${pitch}`];
          }
          rig.dispose();
        }
    console.log(`the nearest you get to being cut: ${(least * 100).toFixed(1)} cm to spare (${which})`);
    expect(least, which).toBeGreaterThan(0.01);
  });

  it('nor throwing anything, of all there is to throw', () => {
    const p = everyone[0];
    for (const blow of ['jab', 'cross', 'kick', 'whirl', 'sweep', 'rise', 'nair', 'fair', 'bair', 'uair', 'dair'] as Blow[]) {
      for (const pitch of [0, -0.2, -0.8, -1.3]) {
        const { rig, rest } = walking(p, 0);
        const fight = new RigFight();
        let least = Infinity;
        let when = 0;
        for (let t = 0; t < BLOWS[blow].len + 0.3; t += DT) {
          rig.root.position.set(0, 0, 0);
          rig.root.rotation.set(0, Math.PI, 0);
          const r = fight.step(rig, t < BLOWS[blow].len ? during(blow, t, true) : { as: GUARD, quick: SETTLED }, 0, 0, 0, Math.PI, 0, 0, !!BLOWS[blow].air, DT, pitch);
          if (r) rig.root.rotation.set(r.tip, Math.PI + r.turn, r.roll, 'YXZ');
          rig.root.updateMatrixWorld(true);
          const { near } = look(p, rig, rest, 0, pitch, 70);
          const spare = near - nearYou(pitch, true, blow === 'rise' && t < BLOWS[blow].len + 0.5);
          if (spare < least) [least, when] = [spare, t];
        }
        rig.dispose();
        expect(least, `${blow} at ${when.toFixed(2)}, looking ${pitch}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('your legs', () => {
  it('stay where they are, turning on the spot, till you’re well round; then they step after you, and are never left behind', () => {
    for (const rate of [0.8, 3, 9]) {
      const st = newStance();
      let facing = 0;
      let stood = 0;
      let steps = 0;
      let was = 0;
      let worst = 0;
      for (let f = 0; f < 240; f++) {
        if (f < 150) facing = wrap(facing + rate * DT);
        const before = st.step;
        stepStance(st, facing, 0, 0, false, DT);
        const legs = wrap(facing + st.turn);
        if (before < 0 && st.step >= 0) steps++;
        if (f && st.step < 0 && before < 0 && Math.abs(st.turn) < 1.1) stood = Math.max(stood, Math.abs(wrap(legs - was)));
        worst = Math.max(worst, Math.abs(st.turn));
        was = legs;
      }
      expect(stood, `at ${rate}`).toBeLessThan(1e-6);
      expect(steps).toBeGreaterThan(rate < 1 ? 1 : 3);
      expect(worst).toBeLessThan(1.16);
      expect(Math.abs(st.turn)).toBeLessThan(0.71);
    }
  });

  it('go the way you’re going, however you’re facing: sideways across, and backwards back', () => {
    const go = (way: number) => {
      const st = newStance();
      let last = 0;
      let jump = 0;
      for (let f = 0; f < 60; f++) {
        stepStance(st, 0.4, -Math.sin(0.4 + way) * 5, -Math.cos(0.4 + way) * 5, false, DT);
        jump = Math.max(jump, Math.abs(st.turn - last));
        last = st.turn;
      }
      expect(jump, `going ${way}`).toBeLessThan(0.2);
      return st;
    };
    expect(go(0).turn).toBeCloseTo(0, 2);
    expect(go(0.8).turn).toBeCloseTo(0.8, 2);
    expect(go(Math.PI / 2).turn).toBeCloseTo(1.2, 2);
    expect(go(-Math.PI / 2).turn).toBeCloseTo(-1.2, 2);
    const b = go(Math.PI);
    expect(b.back).toBe(true);
    expect(Math.abs(b.turn)).toBeLessThan(0.02);
    expect(go(Math.PI - 0.7).turn).toBeCloseTo(-0.7, 2);
  });

  it('and going backwards a foot that’s down stays where it’s put, the same as going forwards', () => {
    const p = everyone[0];
    for (const back of [false, true]) {
      const rig = buildRunner();
      fitRig(rig, p.sk);
      const anim: RunnerAnim = { phase: 0, time: 0, air: 0, bank: 0, loose: true, back };
      let z = 0;
      let slid = 0;
      let down = 0;
      const was = [new THREE.Vector3(), new THREE.Vector3()];
      const now = new THREE.Vector3();
      for (let f = 0; f < 200; f++) {
        z += (back ? 1.6 : -1.6) * DT;
        rig.root.position.set(0, 0, z);
        rig.root.rotation.set(0, Math.PI, 0);
        animateRunner(rig, anim, 1.6, false, 0, DT, flat);
        rig.root.updateMatrixWorld(true);
        for (const i of [0, 1] as const) {
          rig.ankle[i].getWorldPosition(now);
          if (f > 60 && now.y < 0.095 && was[i].y < 0.095) {
            down++;
            slid += Math.abs(now.z - was[i].z);
          }
          was[i].copy(now);
        }
      }
      rig.dispose();
      expect(down).toBeGreaterThan(40);
      // (a third of how fast you're going, at the very most, heel to toe and all)
      expect(slid / down / DT, back ? 'back' : 'on').toBeLessThan(0.55);
    }
  });
});
