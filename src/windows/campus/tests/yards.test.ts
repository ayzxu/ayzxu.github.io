import { describe, expect, it } from 'vitest';
import raw from '../../../data/campus.json';
import yards from '../../../data/campusYards.json';
import { CORE, LAMPS, PITCHES, buildingAt, clearOfBuildings, groundAt } from '../world';
import { pitchLocal } from '../pitches';
import { inPark } from '../skatepark';

/* The gardens and trees the photograph gave the streets round the campus
   (tools/campus/yards.mjs): that they're where the tool means them to be. */

const campus = raw as unknown as { trees: number[]; woodTrees: number[]; paths: { w: number; p: number[] }[] };
const pairs = (flat: number[]) => {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i] / 10, flat[i + 1] / 10]);
  return out;
};
const trees = pairs(yards.trees);
const mapped = [...pairs(campus.trees), ...pairs(campus.woodTrees)];
/** the heart of the campus, which is left as it was mapped */
const heart = (x: number, z: number) => x > -340 && x < 120 && z > -110 && z < 260;
const lawn = Uint8Array.from(atob(yards.lawn), (c) => c.charCodeAt(0));
const cells: [number, number][] = [];
for (let k = 0; k < yards.cols * yards.rows; k++) {
  if (lawn[k >> 3] & (1 << (k & 7))) cells.push([yards.x0 + ((k % yards.cols) + 0.5) * yards.cell, yards.z0 + (Math.floor(k / yards.cols) + 0.5) * yards.cell]);
}

describe('the gardens and trees from the air', () => {
  it('covers the campus map, cell for cell', () => {
    expect(yards.x0).toBeCloseTo(CORE.minX, 3);
    expect(yards.z0).toBeCloseTo(CORE.minZ, 3);
    expect(yards.cols * yards.cell).toBeCloseTo(CORE.maxX - CORE.minX, 3);
    expect(yards.rows * yards.cell).toBeCloseTo(CORE.maxZ - CORE.minZ, 3);
    expect(lawn.length).toBe(Math.ceil((yards.cols * yards.rows) / 8));
  });

  it('adds a good many of both', () => {
    expect(trees.length).toBeGreaterThan(1000);
    expect(cells.length * yards.cell * yards.cell).toBeGreaterThan(200_000);
  });

  it('leaves the heart of the campus as it was mapped', () => {
    expect(trees.filter(([x, z]) => heart(x, z))).toEqual([]);
    expect(cells.filter(([x, z]) => heart(x, z))).toEqual([]);
  });

  it('stands no tree in a building, nor a lawn', () => {
    expect(trees.filter(([x, z]) => buildingAt(x, z))).toEqual([]);
    expect(cells.filter(([x, z]) => buildingAt(x, z))).toEqual([]);
  });

  it('stands no tree in a road or on a path', () => {
    const inWay = ([x, z]: [number, number]) =>
      campus.paths.some((p) => {
        const q = pairs(p.p);
        for (let k = 0; k + 1 < q.length; k++) {
          const [ax, az] = q[k];
          const [dx, dz] = [q[k + 1][0] - ax, q[k + 1][1] - az];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(ax + dx * t - x, az + dz * t - z) < p.w / 2) return true;
        }
        return false;
      });
    expect(trees.filter(inWay)).toEqual([]);
  });

  it('keeps its trees off what the map file doesn’t have: the skate park, the pitches, the lamps, and close up to a wall', () => {
    expect(trees.filter(([x, z]) => inPark(x, z, 2))).toEqual([]);
    expect(trees.filter(([x, z]) => !clearOfBuildings(x, z, 0.7, groundAt(x, z)))).toEqual([]);
    expect(trees.filter(([x, z]) => LAMPS.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 1.5))).toEqual([]);
    const onPitch = ([x, z]: [number, number]) =>
      PITCHES.some((p) => {
        const [u, v] = pitchLocal(p, x, z);
        return Math.abs(u) < p.len / 2 + 2 && Math.abs(v) < p.wid / 2 + 2;
      });
    expect(trees.filter(onPitch)).toEqual([]);
  });

  it('keeps every tree clear of the next, and of the ones the map has', () => {
    const all = [...mapped, ...trees];
    const side = 8;
    const grid = new Map<string, [number, number][]>();
    for (const t of all) {
      const key = `${Math.floor(t[0] / side)},${Math.floor(t[1] / side)}`;
      grid.set(key, [...(grid.get(key) ?? []), t]);
    }
    const crowded = trees.filter(([x, z]) => {
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          for (const [tx, tz] of grid.get(`${Math.floor(x / side) + a},${Math.floor(z / side) + b}`) ?? []) {
            const d = Math.hypot(tx - x, tz - z);
            if (d > 0 && d < 6.9) return true;
          }
        }
      }
      return false;
    });
    expect(crowded).toEqual([]);
  });
});
