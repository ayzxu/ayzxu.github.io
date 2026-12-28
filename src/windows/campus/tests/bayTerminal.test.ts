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
const open = (): Chunk[] => {
  const def = WORLDS.find((d) => d.id === 'sanfrancisco')!;
  const world = worldFromManifest(JSON.parse(readFileSync(join(fixtures, def.id, 'manifest.json'), 'utf8')), def);
  setWorlds([world]);
  const dir = join(fixtures, def.id, 'chunks');
  return readdirSync(dir).map((f) => chunkFromRaw(`${def.id}/${f.replace('.json', '')}`, JSON.parse(readFileSync(join(dir, f), 'utf8')), world));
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

  it('lets First Street and Fremont Street run on under it', () => {
    const chunks = open();
    for (const { a, b, w } of UNDER) {
      // a road from where each stopped to where it started again, in one of the chunks
      const mid = [(a[0] + b[0]) / 2 - DX, (a[1] + b[1]) / 2];
      const road = chunks.flatMap((c) => c.strips).filter((s) => s.road && !s.bridge && Math.abs(s.half * 2 - w) < 0.01 && Math.hypot((s.ax + s.bx) / 2 - mid[0], (s.az + s.bz) / 2 - mid[1]) < 40);
      expect(road.length).toBeGreaterThan(0);
      for (const [x, z] of along(a, b)) {
        // (from the street: a path of the park may cross over it, 20 m up)
        const y = floorAt(x, z, groundAt(x, z) + 1).y;
        // on the street, not the roof; nothing in the way of a walker or of a bus's roof
        expect(y - groundAt(x, z), `the floor at ${x}, ${z}`).toBeLessThan(0.6);
        expect(isFree(x, z, 0.45, y), `free at ${x}, ${z}`).toBe(true);
        expect(clearOfBuildings(x, z, 1.2, y + 4.5), `clear overhead at ${x}, ${z}`).toBe(true);
      }
    }
  });

  it('gives each street to one chunk, whichever its middle is in', () => {
    expect(under(7, -5, 256).length + under(8, -5, 256).length).toBe(UNDER.length);
    expect(under(0, 0, 256)).toEqual([]);
  });

  it('has the park on its roof: its paths up there, and nothing the laser took for building in the way', () => {
    const chunks = open();
    const decks = chunks.flatMap((c) => c.strips).filter((s) => s.bridge && !s.road && Math.abs(s.ya - ROOF) < 0.3);
    // (the long loop of the park, and what crosses it: hundreds of metres in these two chunks)
    expect(decks.reduce((n, s) => n + Math.hypot(s.bx - s.ax, s.bz - s.az), 0)).toBeGreaterThan(300);
    let walked = 0;
    for (const s of decks) {
      const [x, z] = [(s.ax + s.bx) / 2, (s.az + s.bz) / 2];
      // (the outline that picks them is rough: one or two run a step off the roof's edge)
      if (roofAt(x, z) < ROOF - 0.5 || roofAt(x, z) > ROOF + 0.5) continue;
      walked++;
      expect(standAt(x, z).y).toBeGreaterThan(ROOF - 0.1);
      expect(standAt(x, z).y).toBeLessThan(ROOF + 0.3);
      expect(isFree(x, z, 0.45, ROOF + 0.1), `free on the roof at ${x}, ${z}`).toBe(true);
    }
    expect(walked).toBeGreaterThan(decks.length * 0.97);
    // and the same spot is the street, from the street
    const [x, z] = [(UNDER[0].a[0] + UNDER[0].b[0]) / 2 - DX, (UNDER[0].a[1] + UNDER[0].b[1]) / 2];
    expect(standAt(x, z).y).toBeGreaterThan(ROOF - 0.1);
    expect(floorAt(x, z, groundAt(x, z) + 1).y).toBeLessThan(groundAt(x, z) + 0.6);
  });

  it('knows the park’s paths from the streets’', () => {
    // down the middle of the roof, and along Mission Street a block away
    expect(onRoof([19700, -10800, 19900, -11000])).toBe(true);
    expect(onRoof([19700, -10800, 20500, -10400])).toBe(false);
    expect(onRoof([19000, -9000, 19400, -8600])).toBe(false);
    expect(onRoof([19700, -10800])).toBe(false);
  });
});
