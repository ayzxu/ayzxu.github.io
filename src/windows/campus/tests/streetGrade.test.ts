import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WORLDS, chunkFromRaw, onChunk, resetOutskirts, setWorlds, worldFromManifest } from '../outskirts';
import { GRADE_CELL, eased, gradeAt, gradeStreets, gradedIn, type Street } from '../streetGrade';
import { STRIPS, floorAt, groundAt } from '../world';

/* The ground under a city's streets, made for them (streetGrade.ts); and the floor on a road, which is the road. */

const BOX = { x0: 0, z0: 0, size: 256 };
/** the ground with a grid of moves laid on it */
const moved = (base: (x: number, z: number) => number, grid: Float32Array | null, box = BOX) => (x: number, z: number) => base(x, z) + (grid ? gradeAt(grid, box.x0, box.z0, box.size, x, z) : 0);

describe('a street’s own line up a hill', () => {
  const d = Array.from({ length: 61 }, (_, k) => k * 2);
  it('has the folds taken out of it, and its ends where they were', () => {
    // level for 60 m, then up at 1 in 5: a fold of 20% in the middle
    const h = d.map((at) => Math.max(0, at - 60) * 0.2);
    const out = eased(d, h, 8);
    expect(out[0]).toBeCloseTo(h[0], 9);
    expect(out[60]).toBeCloseTo(h[60], 9);
    let sharpest = 0;
    for (let k = 1; k + 1 < out.length; k++) sharpest = Math.max(sharpest, Math.abs((out[k + 1] - out[k]) / 2 - (out[k] - out[k - 1]) / 2));
    // (0.2 at the fold as it was; now no more than a twentieth of it at a time)
    expect(sharpest).toBeLessThan(0.025);
    // and it's the same line, far from the fold
    expect(out[5]).toBeCloseTo(0, 3);
    expect(out[55]).toBeCloseTo(h[55], 2);
  });

  it('leaves a steady slope as it is, all the way to its ends', () => {
    const h = d.map((at) => 3 + at * 0.07);
    eased(d, h, 8).forEach((y, k) => expect(y).toBeCloseTo(h[k], 6));
  });

  it('keeps the ends of a street shorter than the folds are wide', () => {
    const out = eased([0, 2, 4, 5.2], [10, 10.6, 10.1, 11], 8);
    expect(out[0]).toBeCloseTo(10, 9);
    expect(out[3]).toBeCloseTo(11, 9);
  });
});

describe('the ground made level across a street', () => {
  /** a hillside falling to the east at 1 in 5 */
  const hill = (x: number) => 50 - x * 0.2;
  /** a street 8 m wide running north along it, in the middle of the chunk */
  const along: Street = { line: [[128, 20], [128, 236]], half: 4 };

  it('is the height of the street’s middle from pavement to pavement, and the hill again beyond', () => {
    const grid = gradeStreets([along], hill, BOX)!;
    const ground = moved(hill, grid);
    for (let z = 40; z <= 216; z += 7) {
      for (let x = 121; x <= 135; x += 1) expect(ground(x, z), `at ${x}, ${z}`).toBeCloseTo(hill(128), 1);
      // (the hill as it was, well away from it)
      expect(ground(128 + 30, z)).toBeCloseTo(hill(158), 6);
      expect(ground(128 - 30, z)).toBeCloseTo(hill(98), 6);
      // and between, somewhere between the two
      expect(ground(140, z)).toBeGreaterThan(hill(140));
      expect(ground(140, z)).toBeLessThan(hill(128));
    }
    expect(gradedIn(grid, 0, 0, 256, 120, 100, 136, 116)).toBe(true);
    expect(gradedIn(grid, 0, 0, 256, 200, 100, 216, 116)).toBe(false);
  });

  it('moves nothing where there are no streets, or where the ground’s level already', () => {
    expect(gradeStreets([], hill, BOX)).toBeNull();
    expect(gradeStreets([along], () => 12, BOX)).toBeNull();
  });

  it('leaves a bank or a cutting one: no more than 2 m either way', () => {
    // a street along the foot of a bank 1 in 1
    const bank = (x: number) => Math.max(0, x - 128) * 1;
    const grid = gradeStreets([along], bank, BOX)!;
    for (const v of grid) expect(Math.abs(v)).toBeLessThanOrEqual(2 + 1e-6);
  });

  it('warps the ground where two streets cross on a hill, with no step in it', () => {
    // one street level along the hill, one straight up it
    const up: Street = { line: [[20, 128], [236, 128]], half: 4 };
    const ground = moved(hill, gradeStreets([along, up], hill, BOX));
    let step = 0;
    // (on the two streets where they meet: beyond them it's the bank down from the level one)
    for (let z = 121; z <= 135; z += 1) for (let x = 121; x < 135; x += 1) step = Math.max(step, Math.abs(ground(x + 1, z) - ground(x, z)), Math.abs(ground(x, z + 1) - ground(x, z)));
    // (the hill itself is 0.2 a metre: nowhere much steeper than that)
    expect(step).toBeLessThan(0.3);
    // the street up the hill still climbs it, away from the crossing
    expect(ground(60, 128)).toBeCloseTo(hill(60), 1);
    expect(ground(200, 128)).toBeCloseTo(hill(200), 1);
  });

  it('leaves the ground round a deck as it was measured', () => {
    const deck: Street = { line: [[128, 100], [160, 100]], half: 2 };
    const ground = moved(hill, gradeStreets([along], hill, BOX, 8, [deck]));
    for (const x of [126, 130, 134, 150]) expect(ground(x, 100)).toBeCloseTo(hill(x), 6);
    expect(ground(124, 180)).toBeCloseTo(hill(128), 1);
  });
});

describe('the ground against a building', () => {
  const hill = (x: number) => 50 - x * 0.2;
  const along: Street = { line: [[128, 20], [128, 236]], half: 4 };
  /** a house 3 m back from the street's edge, on its downhill side */
  const house: [number, number][] = [[135, 100], [147, 100], [147, 112], [135, 112]];

  it('is as it was measured at its walls, where its doors are, and the street’s own in the street', () => {
    const ground = moved(hill, gradeStreets([along], hill, BOX, 8, [], [house]));
    for (const [x, z] of [[135, 100], [135, 106], [135, 112], [147, 104], [141, 100]]) expect(Math.abs(ground(x, z) - hill(x)), `at ${x}, ${z}`).toBeLessThan(0.2);
    // the street itself is still level beside it, near enough, and wholly so where there's no house
    expect(Math.abs(ground(125, 106) - ground(131, 106))).toBeLessThan(0.35);
    expect(Math.abs(hill(125) - hill(131))).toBeGreaterThan(1);
    expect(Math.abs(ground(125, 180) - ground(131, 180))).toBeLessThan(0.05);
  });
});

describe('two chunks side by side', () => {
  const hill = (x: number, z: number) => 50 - x * 0.12 + z * 0.05 + Math.sin(x / 9) * 0.6;
  const east = { x0: 256, z0: 0, size: 256 };
  /** a street across the edge between them, cut on it; one along the edge just inside the west chunk; one that weaves over the edge and back */
  const west: Street[] = [
    { line: [[100, 90], [256, 100]], half: 5 },
    { line: [[250, 10], [250, 60]], half: 4 },
    { line: [[200, 180], [256, 190]], half: 4 },
    { line: [[256, 214], [200, 230]], half: 4 },
    // (a street that ends a hand's breadth short of the edge isn't cut on it)
    { line: [[230, 140], [255.9, 140]], half: 3 },
  ];
  const eastern: Street[] = [
    { line: [[256, 100], [400, 110]], half: 5 },
    { line: [[256, 190], [262, 202], [256, 214]], half: 4 },
  ];

  it('have the same ground along the edge between them: the ground as it was', () => {
    const [a, b] = [gradeStreets(west, hill, BOX)!, gradeStreets(eastern, hill, east)!];
    for (let z = 0; z <= 256; z += GRADE_CELL) {
      expect(gradeAt(a, 0, 0, 256, 256, z), `at z = ${z}`).toBeCloseTo(0, 5);
      expect(gradeAt(b, 256, 0, 256, 256, z), `at z = ${z}`).toBeCloseTo(0, 5);
    }
    for (const grid of [a, b]) for (let k = 0; k <= 64; k++) for (const i of [k, 64 * 65 + k, k * 65, k * 65 + 64]) expect(grid[i]).toBe(0);
    // the street that crosses is level right up to it, on both sides: a few metres off, from kerb to kerb
    const [wa, eb] = [moved(hill, a), moved(hill, b, east)];
    expect(Math.abs(wa(250, 95) - wa(250, 104))).toBeLessThan(0.15);
    expect(Math.abs(eb(262, 96) - eb(262, 105))).toBeLessThan(0.15);
    // (which the hill isn't)
    expect(Math.abs(hill(250, 95) - hill(250, 104))).toBeGreaterThan(0.3);
    // and one that runs along the edge inside it has faded out by there
    expect(Math.abs(gradeAt(a, 0, 0, 256, 252, 30))).toBeLessThan(Math.abs(gradeAt(a, 0, 0, 256, 240, 30)) + 0.2);
  });
});

describe('in the world as it’s made', () => {
  afterEach(() => resetOutskirts());
  const open = () => {
    const def = WORLDS.find((d) => d.id === 'sanfrancisco')!;
    const dir = join(process.cwd(), 'src', 'windows', 'campus', 'tests', 'fixtures', 'worlds', 'sanfrancisco');
    const world = worldFromManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), def);
    setWorlds([world]);
    return ['7_-5', '8_-5'].map((k) => chunkFromRaw(`${def.id}/${k}`, JSON.parse(readFileSync(join(dir, 'chunks', `${k}.json`), 'utf8')), world));
  };

  it('two San Francisco chunks agree on the ground along their edge, streets and all', () => {
    const [a, b] = open();
    expect(a.level ?? b.level).toBeTruthy();
    for (let z = a.z0; z <= a.z0 + a.size; z += 1) {
      const x = b.x0;
      expect(
        onChunk(a, () => groundAt(x, z)),
        `at ${x}, ${z}`,
      ).toBeCloseTo(
        onChunk(b, () => groundAt(x, z)),
        4,
      );
    }
  });

  it('a street there is level from kerb to kerb, and the ground isn’t over it', () => {
    const [a] = open();
    let [looked, over] = [0, 0];
    for (const s of a.strips) {
      if (!s.road || s.bridge) continue;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
      const [nx, nz] = [-(s.bz - s.az) / len, (s.bx - s.ax) / len];
      for (const t of [0.25, 0.75]) {
        const [x, z, top] = [s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, s.ya + (s.yb - s.ya) * t];
        for (const side of [-0.85, 0.85]) {
          looked++;
          if (onChunk(a, () => groundAt(x + nx * s.half * side, z + nz * s.half * side)) > top + 0.15) over++;
        }
      }
    }
    expect(looked).toBeGreaterThan(400);
    // (a crossing on a hill is warped, and a street's flat across: there, and nowhere much else)
    expect(over / looked).toBeLessThan(0.06);
  });

  it('on the campus, the floor on a road is the road that’s drawn: no step up every strip of a hill', () => {
    let [looked, off] = [0, 0];
    for (const s of STRIPS) {
      if (!s.road || s.bridge) continue;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      for (let d = 0.25; d < len; d += 0.5) {
        const t = d / len;
        const top = s.ya + (s.yb - s.ya) * t;
        looked++;
        if (Math.abs(floorAt(s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, top + 0.6).y - top) > 0.15) off++;
      }
    }
    // (37 km of road. It was the next strip's end, up to 0.45 m over the road, wherever one climbed; what's left is where roads of two heights meet)
    expect(looked / 2).toBeGreaterThan(30000);
    expect(off / 2).toBeLessThan(250);
  });
});
