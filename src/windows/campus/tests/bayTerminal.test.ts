import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLEAR, ROOF, TERMINAL, UNDER, onRoof, under } from '../bayTerminal';
import { WORLDS, chunkFromRaw, resetOutskirts, setWorlds, worldFromManifest, type Chunk } from '../outskirts';
import { clearOfBuildings, floorAt, groundAt, isFree, roofAt, standAt } from '../world';

/* The Transit Center in San Francisco: held up over First and Fremont
   Streets, with the park on its roof (bayTerminal.ts). */

const fixtures = join(process.cwd(), 'src', 'windows', 'campus', 'tests', 'fixtures', 'worlds');
const DX = 32768;
const open = (backwards = false): Chunk[] => {
  const def = WORLDS.find((d) => d.id === 'sanfrancisco')!;
  const world = worldFromManifest(JSON.parse(readFileSync(join(fixtures, def.id, 'manifest.json'), 'utf8')), def);
  setWorlds([world]);
  const dir = join(fixtures, def.id, 'chunks');
  const files = readdirSync(dir).sort();
  return (backwards ? files.reverse() : files).map((f) => chunkFromRaw(`${def.id}/${f.replace('.json', '')}`, JSON.parse(readFileSync(join(dir, f), 'utf8')), world));
};
/** places along a line, a metre apart, in the game's own frame */
const along = ([ax, az]: number[], [bx, bz]: number[]): [number, number][] => {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az));
  return Array.from({ length: n + 1 }, (_, k) => [ax + ((bx - ax) * k) / n - DX, az + ((bz - az) * k) / n]);
};

afterEach(() => resetOutskirts());

describe('the Transit Center and its park', () => {
  it('stands over the street, to its measured roof', () => {
    const b = open().flatMap((c) => c.buildings).find((b) => b.name === TERMINAL)!;
    expect(b.bottom - b.base).toBeCloseTo(CLEAR, 6);
    expect(b.top).toBeCloseTo(ROOF, 1);
  });

  for (const backwards of [false, true]) {
    it(`lets First Street and Fremont Street run on under it${backwards ? ', whichever chunk arrives first' : ''}`, () => {
      const chunks = open(backwards);
      for (const { a, b, w } of UNDER) {
        // a road down the whole of what was missing, in the chunks it crosses
        const mid = [(a[0] + b[0]) / 2 - DX, (a[1] + b[1]) / 2];
        const road = chunks.flatMap((c) => c.strips).filter((s) => s.road && !s.bridge && Math.abs(s.half * 2 - w) < 0.01 && Math.hypot((s.ax + s.bx) / 2 - mid[0], (s.az + s.bz) / 2 - mid[1]) < 40);
        expect(road.reduce((n, s) => n + Math.hypot(s.bx - s.ax, s.bz - s.az), 0)).toBeCloseTo(Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
        // walked from 15 m up the street before it to 15 m down the street after: no step, nothing in the way
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [ux, uz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const from = [a[0] - ux * 15, a[1] - uz * 15];
        const to = [b[0] + ux * 15, b[1] + uz * 15];
        let last: number | null = null;
        for (const [x, z] of along(from, to)) {
          // (from the street: a path of the park may cross over it, 20 m up)
          const y = floorAt(x, z, groundAt(x, z) + 1).y;
          expect(y - groundAt(x, z), `the floor at ${x}, ${z}`).toBeLessThan(0.6);
          if (last !== null) expect(Math.abs(y - last), `a step at ${x}, ${z}`).toBeLessThan(0.4);
          last = y;
          expect(isFree(x, z, 0.45, y), `free at ${x}, ${z}`).toBe(true);
          expect(clearOfBuildings(x, z, 1.2, y + 4.5), `clear overhead at ${x}, ${z}`).toBe(true);
        }
      }
    });
  }

  it('cuts each street at the chunks’ edge, as the builder cuts every road', () => {
    // First Street is all in one chunk; Fremont crosses from one into the next at x = 2048
    expect(under(7, -5, 256).length).toBe(2);
    expect(under(8, -5, 256).length).toBe(1);
    expect(under(0, 0, 256)).toEqual([]);
    const [east] = under(8, -5, 256);
    const west = under(7, -5, 256).find((p) => p.w === east.w)!;
    expect(east.p.slice(2)).toEqual(west.p.slice(0, 2));
    expect(east.p[2]).toBe(20480);
  });

  it('has the park on its roof: its paths up there, and nothing the laser took for building in the way', () => {
    const chunks = open();
    const terminal = chunks.flatMap((c) => c.buildings).find((b) => b.name === TERMINAL)!;
    const others = chunks.flatMap((c) => c.buildings).filter((b) => b !== terminal && b.under !== terminal);
    const decks = chunks.flatMap((c) => c.strips).filter((s) => s.bridge && !s.road && Math.abs(s.ya - ROOF) < 0.3 && Math.abs(s.yb - ROOF) < 0.3);
    // (the long loop of the park, and what crosses it: hundreds of metres in these two chunks)
    expect(decks.reduce((n, s) => n + Math.hypot(s.bx - s.ax, s.bz - s.az), 0)).toBeGreaterThan(300);
    let neighbours = 0;
    for (const s of decks) {
      const [x, z] = [(s.ax + s.bx) / 2, (s.az + s.bz) / 2];
      // (a tower at its east end stands a corner over the park's edge, and a path runs through that corner)
      if (others.some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && b.top > ROOF + 1 && roofAt(x, z) > ROOF + 1)) {
        neighbours++;
        continue;
      }
      // over the building, every one of them: none hangs off its edge
      expect(roofAt(x, z), `a path off the roof at ${x}, ${z}`).toBeGreaterThan(ROOF - 0.1);
      expect(standAt(x, z).y).toBeGreaterThan(ROOF - 0.1);
      expect(standAt(x, z).y).toBeLessThan(ROOF + 0.3);
      expect(isFree(x, z, 0.45, ROOF + 0.1), `free on the roof at ${x}, ${z}`).toBe(true);
    }
    expect(neighbours).toBeLessThan(3);
    // and the same spot is the park from above, and the street from the street
    const [x, z] = [(UNDER[0].a[0] + UNDER[0].b[0]) / 2 - DX, (UNDER[0].a[1] + UNDER[0].b[1]) / 2];
    expect(standAt(x, z).y).toBeGreaterThan(ROOF - 0.1);
    expect(floorAt(x, z, groundAt(x, z) + 1).y).toBeLessThan(groundAt(x, z) + 0.6);
  });

  it('brings the park’s path up to the footbridge that was measured, where they meet', () => {
    const strips = open().flatMap((c) => c.strips).filter((s) => s.bridge && !s.road);
    // the bridge from the tower at the east end, 2.3 m over the lawn where it lands
    const bridge = strips.filter((s) => Math.hypot(s.ax + DX - 2096, s.az + 1168) < 2 || Math.hypot(s.bx + DX - 2094, s.bz + 1170) < 2).find((s) => s.ya > ROOF + 1.5 && s.yb > ROOF + 1.5)!;
    expect(bridge).toBeDefined();
    const [ex, ez, ey] = Math.hypot(bridge.bx + DX - 2094, bridge.bz + 1170) < 2 ? [bridge.bx, bridge.bz, bridge.yb] : [bridge.ax, bridge.az, bridge.ya];
    const onto = strips.filter((s) => s !== bridge && (Math.hypot(s.ax - ex, s.az - ez) < 0.6 || Math.hypot(s.bx - ex, s.bz - ez) < 0.6));
    expect(onto.length).toBeGreaterThan(0);
    for (const s of onto) expect(Math.abs((Math.hypot(s.ax - ex, s.az - ez) < 0.6 ? s.ya : s.yb) - ey), 'a step off the bridge').toBeLessThan(0.3);
  });

  it('knows the park’s paths from the streets’, and stops one at the roof’s edge', () => {
    // down the middle of the roof, and along Mission Street a block away
    expect(onRoof([19700, -10800, 19900, -11000])).toEqual([19700, -10800, 19900, -11000]);
    expect(onRoof([19700, -10800, 20500, -10400])).toBeNull();
    expect(onRoof([19000, -9000, 19400, -8600])).toBeNull();
    expect(onRoof([19700, -10800])).toBeNull();
    // one of the map's own, that runs 2 m on past the edge towards a stair that isn't built: as far as the edge
    expect(onRoof([19958, -11301, 19884, -11366, 19986, -11469, 19980, -11475])).toEqual([19958, -11301, 19884, -11366]);
  });
});
