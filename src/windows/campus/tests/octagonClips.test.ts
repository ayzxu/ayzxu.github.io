/* Blows taken off somebody really throwing them (tests/octagonClips.ts): that a capture's read right, and that what's baked from one
   draws what was captured, landing when the drawn blow lands.

   There's no capture in the repo (they're not ours to give away), so what's put through here is our own drawn blows, handed in as if
   they'd been captured: of somebody bigger, facing another way, stood somewhere else, with the other foot in front. What comes back
   has to draw what went in.

   To bake real ones: put the .bvh files in tools/octagon/clips, with a manifest.json beside them,

     { "up": "y", "metres": 0.01, "bones": { "shL": "LeftArm" },
       "clips": { "jab": { "file": "jab_01.bvh", "start": 12, "hit": 31, "end": 58 } } }

   (`bones` only for the joints that aren't found by name; `start`, `hit` and `end` are frames of a .bvh, or seconds into an .fbx;
   `mirror` if it guesses the stance wrong), and run  OCTAGON_BAKE=1 npx vitest run octagonClips . It writes src/windows/campus/octagonClips.json: then run everything. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bodiesIn } from '../humans';
import { Body } from '../octagonBody';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { GUARD, strikeAt, setClips, type Clips } from '../octagonPose';
import { buildRunner, fitRig } from '../runner';
import { bake, drawn, fbxOf, frameOf, framesFor, jointsAt, MARKS, movesOf, movesOfFbx, PARTS, readBvh, type Bones, type Moves } from './octagonClips';

let body: Body;
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/fighters.bin.gz', import.meta.url))));
  const all = await bodiesIn(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  const rig = buildRunner();
  body = new Body(rig, fitRig(rig, all.find((m) => m.sex === 'male')!.skeleton));
});
afterAll(() => setClips());

const partTime = (id: StrikeId, p: number) => (p <= 1 ? p * STRIKES[id].hit : STRIKES[id].hit + (p - 1) * (STRIKES[id].end - STRIKES[id].hit));
const poseAt = (id: StrikeId, t: number) => {
  const p = Float64Array.from(GUARD);
  strikeAt(id, t, p);
  return p;
};

describe('a capture, read', () => {
  it('puts every joint where its parents turn it to', () => {
    const b = readBvh(`HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0 10 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    End Site
    {
      OFFSET 0 5 0
    }
  }
}
MOTION
Frames: 2
Frame Time: 0.0333333
1 2 3 0 0 0 0 0 0
0 0 0 90 0 0 0 90 0
`);
    expect(b.joints.map((j) => j.name)).toEqual(['Hips', 'Spine', 'Spine.end']);
    const a = jointsAt(b, 0);
    expect(a.at[2].toArray()).toEqual([1, 17, 3]);
    // (the hips turned a quarter over to their left, and the spine a quarter forward of that)
    const c = jointsAt(b, 1);
    expect(c.at[1].x).toBeCloseTo(-10);
    expect(c.at[1].y).toBeCloseTo(0);
    expect(c.at[2].x).toBeCloseTo(-10);
    expect(c.at[2].z).toBeCloseTo(5);
    // (and half way between the two)
    expect(jointsAt(b, 0.5).at[0].toArray()).toEqual([0.5, 1, 1.5]);
  });
  it('says so, when it is not one', () => {
    expect(() => readBvh('HIERARCHY ROOT a { OFFSET 0 0 nope }')).toThrow();
    expect(() => readBvh('<html>')).toThrow();
  });
});

/** A drawn blow as a .bvh of somebody else: bigger, turned, somewhere else, and (if so) the other foot in front */
function captured(id: StrikeId, o: { size: number; yaw: number; flipped: boolean }): { text: string; start: number; hit: number; end: number } {
  const FPS = 60;
  const { hit, end } = STRIKES[id];
  const LEAD = 9;
  const n = LEAD + Math.ceil(end * FPS) + 4;
  const names = [...MARKS, 'head'];
  const rows: string[] = [];
  const e = new THREE.Euler();
  for (let f = 0; f < n; f++) {
    const fr = frameOf(body, poseAt(id, Math.min(end, Math.max(0, (f - LEAD) / FPS))));
    const out: number[] = [0, 0, 0];
    const at = (v: THREE.Vector3) => {
      const p = v.clone();
      if (o.flipped) p.x *= -1;
      p.applyAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw).multiplyScalar(o.size * 100);
      return [p.x + 300, p.y, p.z - 200];
    };
    for (const m of MARKS) {
      // (their left is our right, the other way about)
      const from = o.flipped ? ((m.endsWith('L') ? m.slice(0, -1) + 'R' : m.endsWith('R') ? m.slice(0, -1) + 'L' : m) as typeof m) : m;
      out.push(...at(fr.at[from]));
    }
    const q = fr.head.clone();
    if (o.flipped) q.set(q.x, -q.y, -q.z, q.w);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw));
    e.setFromQuaternion(q, 'ZXY');
    out.push(...at(fr.at.neck), (e.z * 180) / Math.PI, (e.x * 180) / Math.PI, (e.y * 180) / Math.PI);
    rows.push(out.map((x) => x.toFixed(5)).join(' '));
  }
  const joints = names.map((m) => `  JOINT ${m}\n  {\n    OFFSET 0 0 0\n    CHANNELS ${m === 'head' ? '6 Xposition Yposition Zposition Zrotation Xrotation Yrotation' : '3 Xposition Yposition Zposition'}\n    End Site\n    {\n      OFFSET 0 0 0\n    }\n  }`);
  const text = `HIERARCHY\nROOT root\n{\n  OFFSET 0 0 0\n  CHANNELS 3 Xposition Yposition Zposition\n${joints.join('\n')}\n}\nMOTION\nFrames: ${n}\nFrame Time: ${1 / FPS}\n${rows.join('\n')}\n`;
  return { text, start: LEAD, hit: LEAD + hit * FPS, end: LEAD + end * FPS };
}
const OWN: Bones = Object.fromEntries([...MARKS, 'head'].map((m) => [m, m]));

describe('a blow baked from a capture', () => {
  /** Baked from a capture of our own drawing of it: how far off that drawing what comes back is (m), all through and as it lands */
  const there = (id: StrikeId, o: { size: number; yaw: number; flipped: boolean }) => {
    setClips();
    const cap = captured(id, o);
    const moves = movesOf(readBvh(cap.text), OWN, framesFor(cap.start, cap.hit, cap.end), 'y', 0.01);
    const truth = PARTS.map((p) => drawn(body, poseAt(id, partTime(id, p))).slice());
    const hitTruth = drawn(body, poseAt(id, STRIKES[id].hit)).slice();
    const b = bake(body, moves, { spins: id.startsWith('spin') });
    setClips({ [id]: b.clip } as Clips);
    let [sum, worst, n] = [0, 0, 0];
    const far = (a: Float64Array, c: Float64Array, i: number) => Math.hypot(a[i * 3] - c[i * 3], a[i * 3 + 1] - c[i * 3 + 1], a[i * 3 + 2] - c[i * 3 + 2]);
    PARTS.forEach((p, k) => {
      const d = drawn(body, poseAt(id, partTime(id, p)));
      for (let i = 0; i < MARKS.length; i++) {
        const x = far(d, truth[k], i);
        sum += x;
        n++;
        worst = Math.max(worst, x);
      }
    });
    const d = drawn(body, poseAt(id, STRIKES[id].hit));
    // (the fists and the ankles: one of them's what lands)
    const lands = Math.max(...[7, 8, 11, 12].map((i) => far(d, hitTruth, i)));
    setClips();
    return { mean: sum / n, worst, lands, fit: b.off };
  };

  it('draws what was captured, and lands where it landed: whoever it was, facing wherever, either foot in front', () => {
    const bad: string[] = [];
    const ids = (process.env.OCTAGON_ALL ? Object.keys(STRIKES) : ['jab', 'cross', 'leadHook', 'rearUpper', 'bodyCross', 'rearBodyKick', 'leadHeadKick', 'teep']) as StrikeId[];
    ids.forEach((id, k) => {
      const r = there(id, { size: 1.12, yaw: 0.9 + k, flipped: k % 2 === 1 });
      if (process.env.OCTAGON_ALL) process.stderr.write(`  baked ${id}: mean ${(r.mean * 100).toFixed(2)} cm, worst ${(r.worst * 100).toFixed(1)} cm, as it lands ${(r.lands * 100).toFixed(2)} cm\n`);
      if (!(r.mean < 0.005 && r.worst < 0.09 && r.lands < 0.015)) bad.push(`${id}: mean ${(r.mean * 100).toFixed(2)} cm, worst ${(r.worst * 100).toFixed(1)} cm, lands ${(r.lands * 100).toFixed(2)} cm off`);
    });
    expect(bad).toEqual([]);
  }, 240000);

  it('is the drawn one, where nothing is baked: and a baked one that is not sound is not gone by', () => {
    const was = poseAt('jab', 0.1);
    setClips({ jab: { p: [0, 1, 2], c: { 13: [0.1, Number.NaN, 0.1] } } } as Clips);
    expect([...poseAt('jab', 0.1)]).toEqual([...was]);
    setClips({ jab: { p: [0, 1, 2], c: { 99: [0, 1, 0] } } } as Clips);
    expect([...poseAt('jab', 0.1)]).toEqual([...was]);
    setClips({ jab: { p: [0, 1, 2], c: { 13: [0.1, 0.3, 0.1] } } } as Clips);
    expect(poseAt('jab', STRIKES.jab.hit)[13]).toBeCloseTo(0.3);
    expect(poseAt('jab', 0)[13]).toBeCloseTo(0.1);
    setClips();
  });
});

/* ---- the real ones, on a desk ---- */
const DIR = fileURLToPath(new URL('../../../../tools/octagon/clips', import.meta.url));
type Manifest = { up?: 'y' | 'z'; metres?: number; bones?: Bones; clips: Partial<Record<StrikeId, { file: string; start: number; hit: number; end: number; mirror?: boolean }>> };

describe.skipIf(!process.env.OCTAGON_BAKE)('baking', () => {
  it('bakes what is in tools/octagon/clips', () => {
    const at = join(DIR, 'manifest.json');
    if (!existsSync(at)) throw new Error(`there's no ${at}`);
    const man = JSON.parse(readFileSync(at, 'utf8')) as Manifest;
    const out = process.env.OCTAGON_BAKE_OUT ?? fileURLToPath(new URL('../octagonClips.json', import.meta.url));
    const all = (existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {}) as Clips;
    for (const [id, c] of Object.entries(man.clips)) {
      if (!(id in STRIKES)) throw new Error(`there's no blow called ${id.slice(0, 40)}`);
      if (![c.start, c.hit, c.end].every(Number.isFinite) || !(c.start < c.hit && c.hit < c.end)) throw new Error(`${id}: start, hit and end, in that order`);
      // (only ever a file of that folder, or of one folder in it)
      const parts = String(c.file).split('/');
      if (parts.length > 2 || parts.some((p) => !p || p.startsWith('.'))) throw new Error(`${id}: a file of ${DIR}, or of a folder in it`);
      const file = join(DIR, ...parts.map((p) => basename(p)));
      let moves: Moves;
      if (file.toLowerCase().endsWith('.fbx')) {
        // (an .fbx goes by the clock: start, hit and end are seconds into it)
        const raw = readFileSync(file);
        moves = movesOfFbx(fbxOf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), man.bones ?? {}, framesFor(c.start, c.hit, c.end));
      } else moves = movesOf(readBvh(readFileSync(file, 'utf8')), man.bones ?? {}, framesFor(c.start, c.hit, c.end), man.up === 'z' ? 'z' : 'y', Number.isFinite(man.metres) ? man.metres! : 1);
      const b = bake(body, moves, { mirror: c.mirror, spins: id.startsWith('spin') });
      all[id as StrikeId] = b.clip;
      process.stderr.write(`  ${id}: ${Object.keys(b.clip.c).length} numbers, ${(b.off * 100).toFixed(1)} cm off the capture a joint (${(b.worst * 100).toFixed(1)} cm at worst)\n`);
    }
    writeFileSync(out, JSON.stringify(all) + '\n');
  }, 600000);
});
