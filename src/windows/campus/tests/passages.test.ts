import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORLDS, chunkFromRaw, resetOutskirts, setWorlds, worldFromManifest } from '../outskirts';
import { BUILDINGS, floorAt, isFree } from '../world';
import { HEADROOM, areaOf, leftOf, missingWays, openWays, withCourts, type Opened } from '../passages';

/* A way through a building where a road runs through it (passages.ts). */

const flatGround = () => 10;
/** an outline from corners in metres, as the map has it (dm) */
const dm = (...corners: [number, number][]) => corners.flatMap(([x, z]) => [x * 10, z * 10]);
const corners = (p: number[]): [number, number][] => Array.from({ length: p.length / 2 }, (_, k) => [p[k * 2] / 10, p[k * 2 + 1] / 10]);
const inside = (x: number, z: number, p: number[]) => {
  const r = corners(p);
  let c = false;
  for (let k = 0; k < r.length; k++) {
    const [ax, az] = r[k];
    const [bx, bz] = r[(k + 1) % r.length];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c;
  }
  return c;
};
/** a hall 40 m by 20, its long side east to west */
const hall = (more: Partial<Opened> = {}): Opened => ({ p: dm([0, 0], [40, 0], [40, 20], [0, 20]), h: 12, y: 10, n: 'The Hall', ...more });
/** what's solid at a point at a height over the ground, among the pieces */
const solid = (list: Opened[], x: number, z: number, up: number) => list.some((b) => inside(x, z, b.p) && up >= (b.m ?? 0) && up <= b.h);

describe('cutting an outline along a line', () => {
  it('keeps what’s on its one side, and nothing of what isn’t', () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    // a line at x = 4 heading south (+z): what's west of it is kept
    const west = leftOf(square, [4, 0], 0, 1);
    expect(areaOf(west)).toBeCloseTo(40, 6);
    expect(Math.max(...west.map((p) => p[0]))).toBe(4);
    // and heading north, what's east
    expect(areaOf(leftOf(square, [4, 0], 0, -1))).toBeCloseTo(60, 6);
    expect(leftOf(square, [-5, 0], 0, 1).length).toBeLessThan(3);
    expect(areaOf(leftOf(square, [20, 0], 0, 1))).toBeCloseTo(100, 6);
  });
});

describe('a road through a building', () => {
  it('leaves a building no road touches exactly as it was', () => {
    const list = [hall()];
    expect(openWays(list, [{ p: dm([-30, 50], [80, 50]), w: 8 }], flatGround)).toEqual(list);
    expect(openWays(list, [], flatGround)).toBe(list);
  });

  it('opens a way under it: the building either side, and a lintel over the road', () => {
    // a road 8 m wide, north to south through the middle of the hall
    const out = openWays([hall()], [{ p: dm([20, -30], [20, 50]), w: 8 }], flatGround);
    expect(out.length).toBe(3);
    // the road can be driven: nothing solid over it up to the headroom, the lintel above that
    for (let z = -5; z <= 25; z += 1) {
      for (const x of [16.5, 20, 23.5]) {
        expect(solid(out, x, z, 0.5), `in the way at ${x}, ${z}`).toBe(false);
        expect(solid(out, x, z, HEADROOM - 0.2)).toBe(false);
      }
    }
    expect(solid(out, 20, 10, HEADROOM + 1)).toBe(true);
    // and the hall still stands either side, from the ground up
    expect(solid(out, 5, 10, 0.5)).toBe(true);
    expect(solid(out, 35, 10, 0.5)).toBe(true);
    // all of it is still there: nothing lost, nothing doubled
    expect(out.reduce((n, b) => n + areaOf(corners(b.p)), 0)).toBeCloseTo(800, 0);
    // one of the pieces that stand keeps its place and its name; the lintel is a raised part
    expect(out[0].n).toBe('The Hall');
    expect(out[0].m).toBeUndefined();
    expect(out.filter((b) => b.n).length).toBe(1);
    expect(out.filter((b) => b.m).length).toBe(1);
    expect(out.find((b) => b.m)!.m).toBeCloseTo(HEADROOM, 6);
    for (const b of out) expect(b.y).toBe(10);
  });

  it('opens it only as far as the road goes, when it stops inside', () => {
    // a drive in from the north that ends in the middle of the hall
    const out = openWays([hall()], [{ p: dm([20, -30], [20, 10]), w: 6 }], flatGround);
    expect(solid(out, 20, 2, 0.5)).toBe(false);
    expect(solid(out, 20, 9, 0.5)).toBe(false);
    // past its end, the hall as it was
    expect(solid(out, 20, 16, 0.5)).toBe(true);
    expect(out.reduce((n, b) => n + areaOf(corners(b.p)), 0)).toBeCloseTo(800, 0);
  });

  it('leaves a wing the same line would cross further on standing', () => {
    // a U, open to the north: the road crosses its west arm only
    const u: Opened = { p: dm([0, 0], [10, 0], [10, 30], [30, 30], [30, 0], [40, 0], [40, 40], [0, 40]), h: 12, y: 10 };
    const out = openWays([u], [{ p: dm([-20, 15], [14, 15]), w: 6 }], flatGround);
    expect(solid(out, 5, 15, 0.5)).toBe(false);
    expect(solid(out, 35, 15, 0.5)).toBe(true);
    expect(solid(out, 35, 15, 6)).toBe(true);
  });

  it('starts the lintel clear of the highest ground along the road', () => {
    // the ground climbs 3 m from one side of the hall to the other
    const slope = (_x: number, z: number) => 10 + Math.max(0, Math.min(20, z)) * 0.15;
    const out = openWays([hall({ y: undefined })], [{ p: dm([20, -30], [20, 50]), w: 8 }], slope);
    const lintel = out.find((b) => b.m)!;
    // (its base is the lowest ground under the hall; the road's highest is 3 m over that)
    expect(out[0].y).toBeCloseTo(10, 6);
    expect(lintel.m).toBeCloseTo(3 + HEADROOM, 1);
  });

  it('gives a low roof what room there is under it, and one with no room a gap and no lintel', () => {
    const road = [{ p: dm([20, -30], [20, 50]), w: 8 }];
    // a canopy 4.5 m high: no room for a lorry and a slab over it, room to walk and drive a buggy
    const low = openWays([hall({ h: 4.5 })], road, flatGround);
    expect(low.find((b) => b.m)?.m).toBeCloseTo(3.7, 6);
    expect(solid(low, 20, 10, 3)).toBe(false);
    expect(solid(low, 20, 10, 4)).toBe(true);
    const out = openWays([hall({ h: 3 })], road, flatGround);
    expect(out.every((b) => !b.m)).toBe(true);
    expect(solid(out, 20, 10, 0.5)).toBe(false);
    expect(solid(out, 20, 10, 2.5)).toBe(false);
    expect(solid(out, 5, 10, 0.5)).toBe(true);
  });

  it('cuts along a road that bends, bend by bend', () => {
    // in at the west wall, round a corner in the middle, out at the south wall
    const big: Opened = { p: dm([0, 0], [60, 0], [60, 60], [0, 60]), h: 14, y: 10 };
    const road = { p: dm([-20, 20], [30, 20], [30, 80]), w: 6 };
    const out = openWays([big], [road], flatGround);
    for (let x = -2; x <= 30; x += 1) expect(solid(out, x, 20, 0.5), `in the way at ${x}, 20`).toBe(false);
    for (let z = 20; z <= 62; z += 1) expect(solid(out, 30, z, 0.5), `in the way at 30, ${z}`).toBe(false);
    for (const [x, z] of [[10, 22.5], [27.5, 40], [32.5, 22], [32.5, 50]]) expect(solid(out, x, z, 0.5)).toBe(false);
    // the building's still there, inside the bend and out of it
    expect(solid(out, 10, 40, 0.5)).toBe(true);
    expect(solid(out, 45, 10, 0.5)).toBe(true);
    expect(solid(out, 45, 45, 0.5)).toBe(true);
    expect(solid(out, 30, 30, HEADROOM + 1)).toBe(true);
  });

  it('takes a building full of roads for a car park: all of it over the ground', () => {
    const park: Opened = { p: dm([0, 0], [120, 0], [120, 60], [0, 60]), h: 15, y: 10, n: 'Garage', k: 'parking' };
    const aisles = [10, 25, 40, 50].map((z) => ({ p: dm([-10, z], [130, z]), w: 6 }));
    const out = openWays([park], aisles, flatGround);
    expect(out.length).toBe(1);
    expect(out[0].n).toBe('Garage');
    expect(out[0].m).toBeCloseTo(HEADROOM, 6);
    expect(solid(out, 60, 30, 0.5)).toBe(false);
    expect(solid(out, 60, 30, HEADROOM + 1)).toBe(true);
  });

  it('takes a low roof with roads all through it for a canopy: a roof over them, high enough to go under', () => {
    // a filling station's, 2.9 m high as it was measured, with a lane either side of the pumps
    const canopy: Opened = { p: dm([0, 0], [14, 0], [14, 20], [0, 20]), h: 2.9, y: 10, n: 'Fuel' };
    const lanes = [3.5, 10.5].map((x) => ({ p: dm([x, -20], [x, 40]), w: 5 }));
    const out = openWays([canopy], lanes, flatGround);
    expect(out.length).toBe(1);
    expect(out[0].n).toBe('Fuel');
    expect(out[0].m).toBeCloseTo(2.7, 6);
    expect(out[0].h).toBeGreaterThan(out[0].m!);
    for (let z = -2; z <= 22; z += 1) expect(solid(out, 3.5, z, 0.5)).toBe(false);
  });

  it('cuts a hall with drives all through it along them: only a car park or a low roof is raised whole', () => {
    const aisles = [10, 25, 40, 50].map((z) => ({ p: dm([-10, z], [130, z]), w: 6 }));
    const out = openWays([{ p: dm([0, 0], [120, 0], [120, 60], [0, 60]), h: 15, y: 10, n: 'Hall', k: 'works' }], aisles, flatGround);
    expect(out.length).toBeGreaterThan(5);
    expect(solid(out, 60, 25, 0.5)).toBe(false);
    expect(solid(out, 60, 32.5, 0.5)).toBe(true);
    expect(solid(out, 60, 25, HEADROOM + 1)).toBe(true);
  });

  it('keeps every building’s place in the list, and puts what it’s cut into on the end', () => {
    const shed: Opened = { p: dm([100, 100], [110, 100], [110, 110], [100, 110]), h: 5, y: 10, n: 'Shed' };
    const tier: Opened = { p: dm([0, 0], [10, 0], [10, 10], [0, 10]), h: 20, y: 10, m: 12, o: 2 };
    const out = openWays([hall(), shed, tier], [{ p: dm([20, -30], [20, 50]), w: 8 }], flatGround);
    expect(out[1]).toBe(shed);
    expect(out[2]).toBe(tier);
    expect(out[0].n).toBe('The Hall');
    expect(out.length).toBe(5);
  });

  it('leaves alone what already starts above the ground, and what has a porch or a spire of its own', () => {
    const road = [{ p: dm([20, -30], [20, 50]), w: 8 }];
    for (const more of [{ m: 5 }, { o: 1 }, { l: [1] }, { t: 30 }]) {
      const list = [hall(more)];
      expect(openWays(list, road, flatGround)).toEqual(list);
    }
  });

  it('takes no notice of a road that only clips a corner', () => {
    const list = [hall()];
    // 3 m of it inside, across the north-west corner
    expect(openWays(list, [{ p: dm([-10, 2], [2, -10]), w: 5 }], flatGround)).toEqual(list);
  });
});

describe('a building with a court in it', () => {
  /** a block 60 m square with a court 20 m square in the middle of it */
  const block = (more: Partial<Opened> = {}): Opened => ({ p: dm([0, 0], [60, 0], [60, 60], [0, 60]), q: [dm([20, 20], [40, 20], [40, 40], [20, 40])], h: 14, y: 10, n: 'The Block', ...more });
  /** what's solid, courts and all */
  const stands = (list: Opened[], x: number, z: number, up: number) => list.some((b) => inside(x, z, b.p) && !(b.q ?? []).some((c) => inside(x, z, c)) && up >= (b.m ?? 0) && up <= b.h);

  it('joins a court to the wall round it as one line, of the same ground', () => {
    const joined = withCourts(corners(block().p), [corners(block().q![0])]);
    expect(areaOf(joined)).toBeCloseTo(3600 - 400, 6);
    expect(inside(30, 30, joined.flat().map((v) => v * 10))).toBe(false);
    expect(inside(10, 30, joined.flat().map((v) => v * 10))).toBe(true);
    // (whichever way round the court was drawn)
    expect(areaOf(withCourts(corners(block().p), [corners(block().q![0]).reverse()]))).toBeCloseTo(3200, 6);
  });

  it('keeps the court where a road runs through a wing clear of it', () => {
    const out = openWays([block()], [{ p: dm([8, -20], [8, 80]), w: 6 }], flatGround);
    for (let z = -2; z <= 62; z += 1) expect(stands(out, 8, z, 0.5)).toBe(false);
    const withCourt = out.filter((b) => b.q);
    expect(withCourt.length).toBe(1);
    expect(withCourt[0].n).toBe('The Block');
    expect(stands(out, 30, 30, 0.5)).toBe(false);
    expect(stands(out, 50, 30, 0.5)).toBe(true);
    expect(stands(out, 2, 30, 0.5)).toBe(true);
    expect(stands(out, 8, 30, HEADROOM + 1)).toBe(true);
  });

  it('opens a drive into the court: through the wing, and the court still open', () => {
    // in through the west wing, stopping in the court
    const out = openWays([block()], [{ p: dm([-20, 30], [30, 30]), w: 6 }], flatGround);
    for (let x = -2; x <= 38; x += 1) expect(stands(out, x, 30, 0.5), `in the way at ${x}, 30`).toBe(false);
    for (const [x, z] of [[25, 25], [35, 35], [25, 35], [38, 22]]) expect(stands(out, x, z, 0.5)).toBe(false);
    expect(stands(out, 10, 30, HEADROOM + 1)).toBe(true);
    // no roof over the court, and the far wing as it was
    expect(stands(out, 30, 30, HEADROOM + 1)).toBe(false);
    for (const [x, z] of [[50, 30], [30, 10], [30, 50], [10, 10], [10, 50]]) expect(stands(out, x, z, 0.5)).toBe(true);
    // all of the block's ground is still built on but the drive's way in
    const built = out.filter((b) => !b.m).reduce((a, b) => a + areaOf(corners(b.p)) - (b.q ?? []).reduce((n, c) => n + areaOf(corners(c)), 0), 0);
    expect(built).toBeGreaterThan(3200 - 20 * 8 - 20);
    expect(built).toBeLessThan(3200 - 20 * 7.8 + 1);
  });

  it('raises a car park with a court in it whole, court and all', () => {
    const aisles = [5, 12, 48, 52, 56].map((z) => ({ p: dm([-10, z], [70, z]), w: 5 }));
    const out = openWays([block({ k: 'parking' })], aisles, flatGround);
    expect(out.length).toBe(1);
    expect(out[0].q).toEqual(block().q);
    expect(out[0].m).toBeCloseTo(HEADROOM, 6);
  });
});

describe('a street the builder left out', () => {
  const never = () => false;
  // the same street either side of the hall: it stops at the north wall and starts again at the south one
  const north = { p: dm([20, -40], [20, -1]), w: 8 };
  const south = { p: dm([20, 21], [20, 60]), w: 10 };

  it('is put back, from where it stops to where it starts again, as wide as the two of them', () => {
    expect(missingWays([hall()], [north, south], never)).toEqual([{ p: dm([20, -1], [20, 21]), w: 9 }]);
    // and then there's a way under the hall for it
    const all = [north, south, ...missingWays([hall()], [north, south], never)];
    const out = openWays([hall()], all, flatGround);
    for (let z = -5; z <= 25; z++) expect(solid(out, 20, z, 0.5)).toBe(false);
  });

  it('isn’t, where the street only stops there', () => {
    expect(missingWays([hall()], [north], never)).toEqual([]);
    // or where what's opposite isn't in line with it, or heads the wrong way
    expect(missingWays([hall()], [north, { p: dm([34, 21], [34, 60]), w: 8 }], never)).toEqual([]);
    expect(missingWays([hall()], [north, { p: dm([20, 21], [60, 21]), w: 8 }], never)).toEqual([]);
  });

  it('isn’t, where the end is only where the chunk was cut, or the road carries on into another', () => {
    expect(missingWays([hall()], [north, south], (_x, z) => Math.abs(z + 1) < 0.2)).toEqual([]);
    const along = { p: dm([-30, -1], [70, -1]), w: 6 };
    expect(missingWays([hall()], [north, south, along], never)).toEqual([]);
  });

  it('isn’t, across a building that already starts above the ground', () => {
    expect(missingWays([hall({ m: 6 })], [north, south], never)).toEqual([]);
  });
});

describe('in the world as it’s made', () => {
  it('Hamerschlag Drive runs under the Collaborative Innovation Center, which is still over it', () => {
    // along the drive where it's under the hall (campus.json: the building at −300, −90)
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const [x, z] = [-339.6 + (-322.1 + 339.6) * t, -56.8 + (-123 + 56.8) * t];
      const y = floorAt(x, z).y;
      expect(isFree(x, z, 0.35, y), `in the way at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(true);
      const over = BUILDINGS.filter((b) => b.bottom > y + 2.5 && x >= b.box[0] && x <= b.box[2] && z >= b.box[1] && z <= b.box[3] && inside(x, z, b.ring.flat().map((v) => v * 10)));
      expect(over.length).toBeGreaterThan(0);
      expect(Math.min(...over.map((b) => b.bottom)) - y).toBeGreaterThan(HEADROOM - 0.6);
    }
    expect(BUILDINGS.filter((b) => b.name === 'Collaborative Innovation Center').length).toBe(3);
  });

  it('a San Francisco lane the builder stopped at a building’s walls goes on under it', () => {
    const def = WORLDS.find((d) => d.id === 'sanfrancisco')!;
    const dir = join(process.cwd(), 'src', 'windows', 'campus', 'tests', 'fixtures', 'worlds', 'sanfrancisco');
    const world = worldFromManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), def);
    setWorlds([world]);
    try {
      const chunk = chunkFromRaw(`${def.id}/-6_7`, JSON.parse(readFileSync(join(dir, 'chunks', '-6_7.json'), 'utf8')), world);
      // (the lane's two ends, in the chunk's own decimetres: 1804, 475 and 1881, 469)
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const [x, z] = [chunk.x0 + (180.4 + 7.7 * t), chunk.z0 + (47.5 - 0.6 * t)];
        const on = chunk.strips.some((s) => s.road && !s.bridge && Math.hypot((s.ax + s.bx) / 2 - x, (s.az + s.bz) / 2 - z) < Math.hypot(s.bx - s.ax, s.bz - s.az) / 2 + 1);
        expect(on, `no road at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(true);
        expect(isFree(x, z, 0.35, floorAt(x, z).y)).toBe(true);
      }
    } finally {
      resetOutskirts();
    }
  });
});
