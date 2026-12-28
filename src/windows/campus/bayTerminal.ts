/* bayTerminal — the Transit Center south of Mission Street, and the park on
   its roof.

   The map has it as one building, four blocks long, and the city's builder
   leaves out the streets that run under it (it leaves out every tunnel). So
   it stood as a wall from the ground to its roof, 440 m of it: First Street
   and Fremont Street each stopped dead against it on one side and started
   again on the other, and the park's paths, which the map draws where they
   are and not how high, lay buried on the ground inside.

   It's held up off the street instead, as it is: the two streets run on
   under it, there's room to walk beneath it from end to end, and the park is
   on its roof, lawn and trees and the paths the map has, to be landed on.

   Two halves. What's solid (`raised`, `under`, `onRoof`) is settled as a
   chunk arrives (outskirts.ts); what's seen (`terminal`) is drawn in place of
   the building the city would have made of it (bayIcons.ts). */

import { block, oblong, round, turned, walls } from './bayForms';
import { dim, lid, paint, type Sheets, type V2 } from './bayMesh';
import type { Building } from './world';
import { groundAt } from './world';

/** The building, as the map names it */
export const TERMINAL = 'Salesforce Transit Center';

/** How far over the lowest ground under it it starts (m): its bus deck's
    underside. The ground rises 2.4 m from one end of it to the other, so
    that's 7.6 m over First Street, at the least */
export const CLEAR = 10;

/** The park, over the sea (m): the building's roof, as it was measured */
export const ROOF = 26.6;

/** The streets that run under it, from where the builder stops each on one
    side to where it starts it again on the other, in the city's own metres
    (First Street, then Fremont), and how wide each is where it stops */
export const UNDER: { a: V2; b: V2; w: number }[] = [
  { a: [1997, -1073], b: [1958, -1111], w: 18.8 },
  { a: [2074, -1149], b: [2037, -1186], w: 15.4 },
];

/** Its outline, roughly, in the city's metres: which of the map's paths are
    the park's, whichever chunk they're filed in */
const OUTLINE: V2[] = [
  [2104, -1252], [2116, -1249], [2128, -1233], [2141, -1224], [2137, -1214], [2103, -1176], [2084, -1158], [2070, -1147], [2056, -1134], [2047, -1120], [2032, -1109], [2015, -1092],
  [1998, -1074], [1990, -1062], [1976, -1052], [1962, -1038], [1953, -1025], [1939, -1015], [1923, -999], [1913, -986], [1898, -971], [1886, -963], [1876, -950], [1845, -924],
  [1834, -918], [1828, -926], [1816, -939], [1805, -948], [1808, -958], [1838, -988], [1851, -998], [1860, -1011], [1876, -1027], [1890, -1037], [1904, -1050], [1912, -1062],
  [1922, -1069], [1932, -1082], [1945, -1091], [1959, -1105], [1978, -1122], [1989, -1138], [2008, -1158], [2023, -1168], [2038, -1184], [2058, -1204], [2099, -1245],
];

const inside = (x: number, z: number, ring: V2[]): boolean => {
  let in_ = false;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k];
    const [bx, bz] = ring[(k + 1) % ring.length];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) in_ = !in_;
  }
  return in_;
};
/** How far a point is from a line between two others */
const off = (x: number, z: number, [ax, az]: V2, [bx, bz]: V2): number => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
};
/** How far inside the outline a point is (less than 0: outside it) */
const within = (x: number, z: number): number => {
  let d = Infinity;
  for (let k = 0; k < OUTLINE.length; k++) d = Math.min(d, off(x, z, OUTLINE[k], OUTLINE[(k + 1) % OUTLINE.length]));
  return inside(x, z, OUTLINE) ? d : -d;
};

/** Whether a way (x, z pairs in decimetres, in the city's own frame) is one
    of the park's paths: every point of it over the building, give or take
    the outline's roughness */
export function onRoof(p: number[]): boolean {
  if (p.length < 4) return false;
  for (let k = 0; k + 1 < p.length; k += 2) if (within(p[k] / 10, p[k + 1] / 10) < -2.5) return false;
  return true;
}

/** The streets under it that belong to a chunk (the one each one's middle is
    in), as ways the chunk might have had: x, z pairs in decimetres, in the
    city's own frame */
export function under(i: number, j: number, size: number): { k: 'road'; w: number; p: number[] }[] {
  return UNDER.filter(({ a, b }) => Math.floor((a[0] + b[0]) / 2 / size) === i && Math.floor((a[1] + b[1]) / 2 / size) === j).map(({ a, b, w }) => ({
    k: 'road' as const,
    w,
    p: [a[0], a[1], b[0], b[1]].map((v) => Math.round(v * 10)),
  }));
}

/* --- As it's seen --------------------------------------------------------------------- */

const SKIN = paint('#e9e8e2');
const SOFFIT = paint('#8d8f8c');
const GLAZING = paint('#c9cfd2');
const PIER = paint('#c9c7bf');
const LAWN = paint('#5d8c46');
const BARK = paint('#5a4a3c');
const CROWNS = [paint('#3f7036'), paint('#4d8040'), paint('#35622f'), paint('#5a8a48')];

/** A number from 0 to 1 that's the same every time for the same place */
const some = (a: number, b: number): number => {
  let h = (Math.imul(Math.round(a * 7) + 11, 0x9e3779b1) ^ Math.imul(Math.round(b * 7) + 5, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** The Transit Center, in place of the building the city would have made of
    its outline: its white skin from the bus deck up, held on rows of piers
    with the streets clear between them, and the park on top. `dx`: how far
    the city is set down from its own frame. */
export function terminal(S: Sheets, b: Building, dx: number, near: boolean) {
  const ring = b.ring as V2[];
  const [y0, y1] = [b.bottom, b.top];
  // the skin, and what's seen from under it
  // (a lip, the long window of the bus deck, and the white of it above)
  const [sill, head] = [y0 + 1.2, y0 + 5];
  walls(S.walls, ring, ring, y0, sill, { layer: 'smooth', c: SKIN, glow: 0 });
  walls(S.walls, ring, ring, sill, head, { layer: 'ribbon', c: GLAZING, floors: 1 });
  walls(S.walls, ring, ring, head, y1, { layer: 'smooth', c: SKIN, glow: 0 });
  lid(S, ring, [], y0, false, 'smooth', SOFFIT);
  // the park: lawn from edge to edge, a parapet round it (seen from the park too)
  lid(S, ring, [], y1, true, 'smooth', LAWN);
  const back = [...ring].reverse();
  walls(S.walls, ring, ring, y1, y1 + 1.1, { layer: 'smooth', c: SKIN, glow: 0 });
  walls(S.walls, back, back, y1, y1 + 1.1, { layer: 'smooth', c: dim(SKIN, 0.9), glow: 0 });

  // along it: its two ends are the furthest of its corners from each other
  let ends: [V2, V2] = [ring[0], ring[1]];
  let far = 0;
  for (const p of ring)
    for (const q of ring) {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d > far) [far, ends] = [d, [p, q]];
    }
  const [ux, uz] = [(ends[1][0] - ends[0][0]) / far, (ends[1][1] - ends[0][1]) / far];
  const at = (u: number, v: number): V2 => [ends[0][0] + ux * u - uz * v, ends[0][1] + uz * u + ux * v];
  /** clear of the streets that run under it, by this much past their kerbs */
  const offStreet = (x: number, z: number, room: number) => UNDER.every(({ a, b: c, w }) => off(x - dx, z, a, c) > w / 2 + room);

  // the piers: two rows down its length, wherever there's building over them and no street
  for (let u = 9; u < far; u += 21) {
    for (const v of [-9, 9]) {
      const [x, z] = at(u, v);
      if (within(x - dx, z) < 2.5 || !offStreet(x, z, 4.5)) continue;
      const foot = groundAt(x, z) - 0.3;
      turned(S.walls, x, z, [[0.95, foot], [0.8, foot + (y0 - foot) * 0.5], [0.8, y0 - 1.6], [1.5, y0]], near ? 12 : 7, { layer: 'concrete', c: PIER, glow: 0 });
    }
  }

  // the trees: down either side of the park, a little out of line with each other
  for (let u = 7; u < far; u += 11.5) {
    for (const side of [-1, 1]) {
      const [x, z] = at(u + (some(u, side) - 0.5) * 5, side * (5 + some(side, u) * 7));
      if (within(x - dx, z) < 4) continue;
      const k = 0.8 + some(x, z) * 0.55;
      const crown = CROWNS[Math.floor(some(z, x) * CROWNS.length)];
      block(S.walls, oblong(x, z, 1, 0, 0.34 * k, 0.34 * k), y1, y1 + 2.6 * k, { layer: 'smooth', c: BARK, glow: 0 });
      turned(S.walls, x, z, [[0.5 * k, y1 + 2.3 * k], [2.5 * k, y1 + 3.4 * k], [2.9 * k, y1 + 4.6 * k], [2.2 * k, y1 + 5.9 * k], [0.3 * k, y1 + 6.8 * k]], near ? 9 : 6, { layer: 'leaves', c: crown, glow: 0 });
    }
  }
  // (and a ring of low planting in the middle of each block of it, between the paths)
  for (let u = 28; u < far; u += 46) {
    const [x, z] = at(u, 0);
    if (within(x - dx, z) < 6) continue;
    block(S.walls, round(x, z, 3.2, near ? 14 : 8), y1, y1 + 0.5, { layer: 'concrete', c: PIER, glow: 0 }, { layer: 'leaves', c: CROWNS[1] }, false);
  }
}
