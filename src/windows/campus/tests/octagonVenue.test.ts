/* The octagon on the lawn (octagon.ts): solid where it looks it, a way up and in where there is one, nothing else in the way of
   it or it in the way of anything, and nobody's picnic under it. */
import { describe, expect, it } from 'vitest';
import { lifeSpots } from '../campusLife';
import { inPatch, lawnCourts } from '../lawn';
import { CAGE, CORNER, HALF_SIDE, keepIn, outside, toCage, toWorld } from '../octagon';
import { claw, clawAt, SCREENS } from '../octagonClaw';
import { fenceWire, stageBody } from '../octagonStage';
import { BACK, floorAndDesk, floorOf, HALF, LEAVES, seats, SIDES, standOn } from '../octagonStands';
import { CLAWS, EDGE, facing, FOOT, lawnAt, STEPS, stepsAt } from '../octagonVenue';
import { rng } from '../bowl';
import { initialPlayer } from '../runner';
import { floorAt, groundAt, isFree, LAMPS, onGrass, roofAt, standAt, TREES } from '../world';

/** Walked from one place in the cage's frame to another, a body's width across, a stride's length up at the most: how far it got (0 … 1) */
function walk(from: [number, number], to: [number, number], r = 0.38): number {
  let y = standAt(...toWorld(...from), Infinity).y;
  if (from[0] === to[0] && from[1] === to[1]) return 1;
  y = groundAt(...toWorld(...from));
  y = standAt(...toWorld(...from), y).y;
  const n = 200;
  for (let i = 1; i <= n; i++) {
    const at = toWorld(from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n);
    const up = standAt(...at, y).y;
    if (!isFree(...at, r, up)) return (i - 1) / n;
    y = up;
  }
  return 1;
}

describe('the frame it is all in', () => {
  it('goes out to the world and back, and the main camera has the College behind it', () => {
    for (const [x, z] of [[0, 0], [3, -2], [-7, 11]]) {
      const [a, b] = toCage(...toWorld(x, z));
      expect(a).toBeCloseTo(x, 9);
      expect(b).toBeCloseTo(z, 9);
    }
    expect(roofAt(...toWorld(0, -45))).toBeGreaterThan(CAGE.y + 8);
  });

  it('keeps a body in off the fence, corners and all', () => {
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const [x, z] = keepIn(Math.sin(a) * 9, Math.cos(a) * 9, 0.4);
      expect(outside(x, z).by).toBeLessThan(-0.399);
    }
  });
});

describe('the stage', () => {
  it('is a floor at the canvas all over, and the lawn goes on as it was past the edge of it', () => {
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const s = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((p) => Math.sin(a) * facing(p)[0] + Math.cos(a) * facing(p)[1]));
      for (const d of [0.5, 3, EDGE - 0.05]) expect(standAt(...toWorld((Math.sin(a) * d) / s, (Math.cos(a) * d) / s)).y).toBeCloseTo(CAGE.y, 6);
      const steps = CAGE.gates.some((g) => Math.sin(a) * facing(g)[0] + Math.cos(a) * facing(g)[1] > 0.97);
      const [x, z] = toWorld((Math.sin(a) * (EDGE + 0.1)) / s, (Math.cos(a) * (EDGE + 0.1)) / s);
      if (!steps) expect(floorAt(x, z).y).toBeCloseTo(groundAt(x, z), 6);
    }
  });

  it('can be walked up onto by the steps at either gate, and in; and not in anywhere else, nor up the side', () => {
    for (const g of CAGE.gates) {
      const [nx, nz] = facing(g);
      expect(walk([nx * 10, nz * 10], [0, 0]), `gate ${g}`).toBe(1);
      const { base, rise } = stepsAt(g);
      expect(rise).toBeLessThan(0.35);
      expect(base).toBeCloseTo(-rise * STEPS.n, 6);
    }
    for (const k of [0, 1, 3, 4, 5, 7]) {
      const [nx, nz] = facing(k);
      // (stopped at the stage from the lawn; and from the walkway, at the fence)
      expect(walk([nx * 10, nz * 10], [0, 0]), `side ${k}`).toBeLessThan(0.5);
      const [x, z] = toWorld(nx * (CAGE.apothem + 0.6), nz * (CAGE.apothem + 0.6));
      expect(isFree(x, z, 0.38, CAGE.y)).toBe(true);
      const [fx, fz] = toWorld(nx * CAGE.apothem, nz * CAGE.apothem);
      expect(isFree(fx, fz, 0.38, CAGE.y)).toBe(false);
    }
    // round the walkway, all the way
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const s = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((p) => Math.sin(a) * facing(p)[0] + Math.cos(a) * facing(p)[1]));
      const at = toWorld((Math.sin(a) * 5.2) / s, (Math.cos(a) * 5.2) / s);
      expect(isFree(...at, 0.3, CAGE.y), `round at ${i * 4}`).toBe(true);
    }
  });
});

describe('what it stands among', () => {
  it('is all on the grass, clear of the paths, trees, lamps and buildings', () => {
    const on: [number, number][] = [];
    for (const [nx, nz] of CLAWS)
      for (const s of [-1, 1]) for (const o of [-1, 1]) on.push([nx * (FOOT.out + (o * FOOT.deep) / 2) + (nz * s * FOOT.wide) / 2, nz * (FOOT.out + (o * FOOT.deep) / 2) - (nx * s * FOOT.wide) / 2]);
    for (const k of SIDES) for (const l of [0, HALF, HALF * 2]) on.push(standOn(k).round.along(l, BACK - 8.7).slice(0, 2) as [number, number]);
    for (const [x, z] of on) {
      const at = toWorld(x, z);
      expect(onGrass(...at), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
      expect(roofAt(...at)).toBe(-Infinity);
      for (const [tx, tz, s] of TREES) expect(Math.hypot(tx - at[0], tz - at[1]), 'a tree').toBeGreaterThan(0.6 + 0.4 * s);
      for (const [lx, lz] of LAMPS) expect(Math.hypot(lx - at[0], lz - at[1]), 'a lamp').toBeGreaterThan(2);
    }
    // the claws overhead, against the trees' crowns and the College's walls
    for (const [nx, nz] of CLAWS)
      for (let t = 0; t <= 1; t += 0.05) {
        const [r, y] = clawAt(t);
        const at = toWorld(nx * r, nz * r);
        expect(roofAt(...at)).toBe(-Infinity);
        if (y < 7) for (const [tx, tz, s] of TREES) expect(Math.hypot(tx - at[0], tz - at[1])).toBeGreaterThan(1.8 + 2.4 * s);
      }
  });

  it('leaves you free where you arrive', () => {
    const s = initialPlayer();
    const [x, z] = toCage(s.x, s.z);
    expect(isFree(s.x, s.z)).toBe(true);
    expect(standAt(s.x, s.z).y).toBeCloseTo(groundAt(s.x, s.z), 1);
    expect(Math.hypot(x, z)).toBeGreaterThan(BACK + 1);
  });

  it('has nobody sat or throwing a ball about under it, and the games on the Cut are where they were', () => {
    const { volley, spike } = lawnCourts();
    expect([volley!.x, volley!.z].map((v) => +v.toFixed(3))).toEqual([-24.944, -20.595]);
    expect([spike!.x, spike!.z].map((v) => +v.toFixed(3))).toEqual([-24.849, -46.594]);
    for (const p of lifeSpots()) {
      const d = Math.hypot(p.x - CAGE.x, p.z - CAGE.z);
      expect(d, `${p.kind} by ${p.near}`).toBeGreaterThan(BACK + Math.hypot(p.hu, p.hv));
      expect(inPatch(p, CAGE.x, CAGE.z, 6)).toBe(false);
    }
  });
});

describe('on the night', () => {
  it('the floor laid round it clears the lawn, grass and all, and stays under the canvas', () => {
    for (let x = -16; x <= 16; x += 0.5)
      for (let z = -16; z <= 16; z += 0.5) {
        const r = Math.hypot(x, z);
        if (r < EDGE || (Math.abs(x) > HALF + 0.3 && Math.abs(z) > HALF + 0.3)) continue;
        expect(floorOf(x, z)).toBeGreaterThan(lawnAt(x, z) + 0.08);
        expect(floorOf(x, z)).toBeLessThan(-0.25);
      }
  });

  it('everybody has a seat, facing the cage, and none of them in a claw or in the way in', () => {
    let n = 0;
    for (const k of SIDES) {
      const s = standOn(k);
      for (const p of seats(s, 0.56, rng(5))) {
        n++;
        const d = Math.hypot(p.x, p.z);
        expect((Math.sin(p.yaw) * -p.x + Math.cos(p.yaw) * -p.z) / d).toBeGreaterThan(0.95);
        for (const [tx, tz, r] of LEAVES) expect(Math.hypot(p.x - tx, p.z - tz)).toBeGreaterThanOrEqual(r);
        for (const [nx, nz] of CLAWS) expect(Math.hypot(p.x - nx * FOOT.out, p.z - nz * FOOT.out)).toBeGreaterThan(2.3);
        if (s.parted) expect(Math.abs(p.z)).toBeGreaterThan(1.5);
      }
    }
    expect(n).toBeGreaterThan(600);
    expect(n).toBeLessThan(1600);
  });

  it('nothing of it is in the main camera’s way, and it is no great weight to draw', () => {
    // (the camera's a little over head height, never further out than the back of a stand: the screens are well over it)
    expect(SCREENS.y - SCREENS.high).toBeGreaterThan(CAGE.fence * 4);
    const [body, wire, arms] = [stageBody(), fenceWire(), claw()];
    expect(body.triangles).toBeLessThan(8000);
    expect(wire.getAttribute('position').count / 3).toBeLessThan(40);
    expect(arms.triangles).toBeLessThan(24000);
    for (const g of [body.geometry(), wire, arms.geometry(), floorAndDesk()]) for (const v of g.getAttribute('position').array) expect(Number.isFinite(v)).toBe(true);
    expect(CORNER).toBeCloseTo(Math.hypot(CAGE.apothem, HALF_SIDE), 9);
  });
});
