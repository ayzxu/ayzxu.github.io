import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HEAR, SIMPLE_ARMS, buskGain, buskSpots, djTable, fitArms, handAt, handTargets, heldBy, joinBuskers, performer, playing, songAt, type Arms } from '../busking';
import { Act, people } from '../crowdSim';
import { CHESS_TABLE, LANDMARKS, PITCHES, floorAt, groundAt, isFree, postAt } from '../world';
import { onMidway } from '../carnival';
import { pitchLocal } from '../pitches';

/** The figures' skeletons, from the file the site loads (humans.ts) */
function figures(): (Arms & { name: string; sex: string })[] {
  let buf = readFileSync(fileURLToPath(new URL('../../../../public/campus/people.bin.gz', import.meta.url)));
  try {
    buf = gunzipSync(buf);
  } catch {
    /* stored unzipped */
  }
  const n = buf.readUInt32LE(0);
  const head = JSON.parse(buf.subarray(4, 4 + n).toString()) as { models: { name: string; sex: string; skeleton: Arms }[] };
  return head.models.map((m) => ({ ...m.skeleton, name: m.name, sex: m.sex }));
}

describe('busking spots', () => {
  const spots = buskSpots();

  it('finds all four: two guitarists, a DJ and a boombox', () => {
    expect(spots.map((s) => s.kind).sort()).toEqual(['boombox', 'dj', 'guitar', 'guitar']);
  });

  it('puts each on level open lawn near its landmark, clear of games, the chess table and each other', () => {
    for (const s of spots) {
      expect(isFree(s.x, s.z, 1.5, s.y, -1)).toBe(true);
      expect(floorAt(s.x, s.z).y - groundAt(s.x, s.z)).toBeLessThan(0.02);
      expect(onMidway(s.x, s.z, 4)).toBe(false);
      for (const p of PITCHES) {
        const [u, v] = pitchLocal(p, s.x, s.z);
        expect(Math.abs(u) < p.len / 2 + p.run[0] && Math.abs(v) < p.wid / 2 + p.run[1]).toBe(false);
      }
      if (CHESS_TABLE) expect(Math.hypot(CHESS_TABLE.x - s.x, CHESS_TABLE.z - s.z)).toBeGreaterThan(9);
      const nearest = Math.min(...LANDMARKS.map((l) => Math.hypot(l.x - s.x, l.z - s.z)));
      expect(nearest).toBeLessThan(60);
      for (const o of spots) if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThan(29);
    }
  });

  it('faces each toward a path a few steps away', () => {
    for (const s of spots) {
      let path = false;
      for (let d = 1; d <= 9 && !path; d += 0.5) {
        const x = s.x + Math.sin(s.yaw) * d;
        const z = s.z + Math.cos(s.yaw) * d;
        path = floorAt(x, z).y - groundAt(x, z) > 0.02;
      }
      expect(path).toBe(true);
    }
  });

  it("keeps spots out of each other's earshot", () => {
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        // at most one spot loud enough to make out where another is quiet
        expect(Math.min(buskGain(d / 2, a.kind), buskGain(d / 2, b.kind))).toBeLessThan(0.15);
      }
  });

  it("makes the DJ's table and speakers solid", () => {
    const dj = spots.find((s) => s.kind === 'dj')!;
    const t = djTable(dj);
    expect(postAt(t.x, t.z, 0.3, dj.y)).not.toBeNull();
    for (const [x, z] of t.speakers) expect(postAt(x, z, 0.2, dj.y)).not.toBeNull();
    // and the DJ still has room to stand behind it
    expect(postAt(dj.x, dj.z, 0.25, dj.y)).toBeNull();
  });
});

describe('the buskers', () => {
  it('stand at the guitar and DJ spots, with three friends sat round the boombox', () => {
    people.length = 0;
    joinBuskers();
    const spots = buskSpots();
    const players = people.filter((w) => w.busk?.role === 'play');
    const listeners = people.filter((w) => w.busk?.role === 'listen');
    expect(players.length).toBe(3);
    expect(listeners.length).toBe(3);
    expect(listeners.every((w) => w.kind === 'sit')).toBe(true);
    for (const w of listeners) {
      const s = spots[w.busk!.spot];
      expect(s.kind).toBe('boombox');
      expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeLessThan(1.5);
      // sitting with knees up (Crowd.tsx picks the sit by seed)
      expect(Math.floor(w.seed * 13) % 2).toBe(0);
    }
    spots.forEach((s, i) => {
      if (s.kind === 'boombox') expect(performer(i)).toBeNull();
      else expect(performer(i)).not.toBeNull();
    });
  });

  it('stops playing while knocked down, and the boombox plays on', () => {
    people.length = 0;
    joinBuskers();
    const spots = buskSpots();
    const g = spots.findIndex((s) => s.kind === 'guitar');
    const box = spots.findIndex((s) => s.kind === 'boombox');
    expect(playing(g)).toBe(true);
    const w = performer(g)!;
    w.react = Act.Down;
    w.fall = 1;
    expect(playing(g)).toBe(false);
    w.react = Act.None;
    w.fall = 0;
    expect(playing(g)).toBe(true);
    for (const l of people.filter((p) => p.busk?.spot === box)) l.fall = 1;
    expect(playing(box)).toBe(true);
  });
});

describe('playing the guitar', () => {
  const all: (Arms & { name: string })[] = [{ ...SIMPLE_ARMS, name: 'simple' }, ...figures()];
  const v = new THREE.Vector3();

  it('puts the fretting hand round the neck and the strumming hand over the strings, on every figure', () => {
    for (const sk of all) {
      const fit = fitArms(sk);
      const t = handTargets(sk);
      expect(handAt(sk, 0, fit.fret, v).distanceTo(t.fret), `${sk.name} fret`).toBeLessThan(0.03);
      expect(handAt(sk, 1, fit.strum, v).distanceTo(t.strum), `${sk.name} strum`).toBeLessThan(0.03);
      expect(handAt(sk, 0, fit.deckL, v).distanceTo(t.deckL), `${sk.name} deck L`).toBeLessThan(0.03);
      expect(handAt(sk, 1, fit.deckR, v).distanceTo(t.deckR), `${sk.name} deck R`).toBeLessThan(0.03);
    }
  });

  it('keeps the elbows down by the sides', () => {
    for (const sk of all) {
      const fit = fitArms(sk);
      for (const [side, a] of [
        [0, fit.fret],
        [1, fit.strum],
      ] as const) {
        const elbow = handAt({ ...sk, fore: -0.06 }, side, a, v);
        expect(elbow.y, sk.name).toBeLessThan(sk.shoulder[1] - 0.15);
        // out from the body a little, not flung wide
        expect(Math.abs(elbow.x), sk.name).toBeLessThan(sk.shoulder[0] + 0.2);
      }
    }
  });

  it('holds the guitar in front of the body, below the chest, the neck up to the left', () => {
    for (const sk of all) {
      const g = heldBy(sk, new THREE.Matrix4());
      const back = new THREE.Vector3(0, 0, -0.05).applyMatrix4(g);
      const nut = new THREE.Vector3(0.72, 0, 0).applyMatrix4(g);
      expect(back.z, sk.name).toBeGreaterThan(0.09);
      expect(back.y, sk.name).toBeLessThan(sk.shoulder[1] - 0.3);
      expect(nut.x, sk.name).toBeGreaterThan(0.4);
      expect(nut.y, sk.name).toBeGreaterThan(back.y + 0.2);
    }
  });
});

describe('the playlist and the sound', () => {
  it('works through every song, each spot from its own place', () => {
    const spots = buskSpots();
    spots.forEach((_, i) => {
      const heard = new Set(Array.from({ length: 10 }, (_, k) => songAt(i, k, 10)));
      expect(heard.size).toBe(10);
    });
    const firsts = new Set(spots.map((_, i) => songAt(i, 0, 10)));
    expect(firsts.size).toBe(spots.length);
    expect(songAt(0, 3, 0)).toBe(0);
    expect(songAt(0, 25, 7)).toBeGreaterThanOrEqual(0);
  });

  it('is full close by, falls off with distance and is gone before it stops being fetched', () => {
    for (const kind of ['guitar', 'dj', 'boombox'] as const) {
      let last = Infinity;
      for (let d = 0; d <= HEAR + 10; d += 0.5) {
        const g = buskGain(d, kind);
        expect(g).toBeLessThanOrEqual(last + 1e-9);
        expect(g).toBeGreaterThanOrEqual(0);
        last = g;
      }
      expect(buskGain(1, kind)).toBeGreaterThan(0.75);
      expect(buskGain(15, kind)).toBeGreaterThan(0.1);
      expect(buskGain(HEAR - 1, kind)).toBe(0);
    }
  });
});
