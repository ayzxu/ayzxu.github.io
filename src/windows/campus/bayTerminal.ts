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

/** The streets that run under it, each from where the builder stops it on
    one side to where it starts it again on the other, the way its traffic
    runs (both are one-way), in the city's own metres: First Street, then
    Fremont. Each is as wide as the mean of the street either side of it. */
export const UNDER: { a: V2; b: V2; w: number }[] = [
  { a: [1958.3, -1111.2], b: [1996.6, -1072.7], w: 19.3 },
  { a: [2073.6, -1149.1], b: [2036.9, -1186.3], w: 15.4 },
];

/** Its outline, as the map has it, in the city's metres: which of the map's
    paths are the park's, whichever chunk they're filed in (the building
    itself is in one) */
const OUTLINE: V2[] = [
  [2103.8, -1251.5], [2107.2, -1252.9], [2110.5, -1252.8], [2113.5, -1251.4], [2115.8, -1249.3], [2119.7, -1241.6], [2121.8, -1238.7], [2124.8, -1235.4], [2127.8, -1232.6], [2132.1, -1229.7], [2136.2, -1227.4], [2139.5, -1226.0],
  [2141.2, -1224.1], [2142.1, -1221.0], [2141.7, -1218.2], [2140.2, -1215.7], [2137.0, -1213.6], [2129.2, -1207.1], [2106.5, -1183.3], [2104.3, -1178.6], [2102.7, -1176.0], [2092.2, -1168.7], [2089.7, -1166.5], [2087.8, -1164.3],
  [2083.5, -1157.9], [2080.7, -1155.6], [2073.6, -1151.0], [2071.4, -1149.2], [2069.9, -1147.2], [2066.8, -1141.2], [2064.9, -1138.4], [2062.1, -1136.3], [2056.4, -1134.1], [2053.6, -1132.1], [2051.3, -1128.9], [2049.0, -1123.2],
  [2047.0, -1120.1], [2043.9, -1117.8], [2037.7, -1114.1], [2034.6, -1111.7], [2032.1, -1108.8], [2027.0, -1100.1], [2022.9, -1097.3], [2017.6, -1094.0], [2015.1, -1091.7], [2012.6, -1088.8], [2007.4, -1080.0], [2004.0, -1077.2],
  [1998.3, -1074.0], [1995.8, -1072.0], [1994.4, -1070.0], [1991.2, -1063.6], [1989.5, -1061.6], [1987.5, -1059.9], [1980.1, -1055.9], [1978.0, -1054.1], [1976.0, -1051.8], [1972.7, -1045.7], [1970.6, -1043.2], [1968.2, -1041.5],
  [1961.9, -1037.7], [1959.8, -1036.0], [1958.0, -1033.8], [1954.6, -1027.8], [1952.6, -1025.2], [1949.8, -1023.2], [1944.0, -1020.0], [1941.3, -1017.7], [1938.8, -1014.9], [1933.9, -1006.7], [1930.0, -1004.2], [1925.7, -1001.8],
  [1922.9, -999.4], [1920.4, -996.6], [1918.1, -991.9], [1915.9, -988.8], [1912.6, -986.4], [1905.9, -982.7], [1903.4, -980.5], [1901.5, -978.2], [1897.5, -971.4], [1895.9, -969.4], [1894.0, -968.2], [1888.3, -965.4],
  [1885.5, -963.1], [1883.4, -960.2], [1881.0, -955.4], [1879.0, -952.5], [1876.3, -950.5], [1869.3, -947.5], [1864.7, -943.5], [1848.7, -927.8], [1844.8, -923.5], [1841.9, -919.0], [1839.3, -917.4], [1837.1, -917.4],
  [1834.0, -917.6], [1831.7, -919.5], [1830.3, -921.8], [1829.2, -924.6], [1828.4, -926.2], [1826.3, -928.1], [1823.4, -925.2], [1812.5, -935.8], [1815.6, -938.9], [1814.4, -940.3], [1807.8, -943.8], [1806.4, -945.0],
  [1805.1, -947.5], [1804.7, -949.1], [1804.9, -951.8], [1806.3, -955.5], [1808.2, -957.6], [1812.7, -960.8], [1817.4, -965.0], [1835.9, -983.7], [1838.2, -988.2], [1839.8, -990.3], [1841.8, -991.8], [1849.3, -996.4],
  [1850.9, -997.8], [1852.4, -999.7], [1856.7, -1007.1], [1858.2, -1009.0], [1860.5, -1010.9], [1867.3, -1015.1], [1870.5, -1018.3], [1875.0, -1025.8], [1876.2, -1027.4], [1878.1, -1029.0], [1885.5, -1032.8], [1887.7, -1034.6],
  [1889.6, -1036.9], [1893.5, -1043.9], [1895.1, -1045.8], [1898.0, -1047.8], [1903.6, -1050.1], [1905.6, -1051.6], [1907.4, -1053.7], [1909.8, -1057.5], [1911.9, -1061.5], [1913.3, -1063.5], [1915.2, -1065.0], [1918.9, -1066.8],
  [1922.4, -1069.0], [1924.5, -1070.6], [1928.2, -1075.5], [1930.2, -1079.2], [1932.0, -1081.7], [1934.4, -1083.5], [1940.9, -1087.3], [1943.5, -1089.3], [1945.1, -1091.4], [1948.8, -1097.7], [1950.5, -1099.6], [1952.5, -1101.1],
  [1959.3, -1104.8], [1961.5, -1106.4], [1968.9, -1118.1], [1970.8, -1119.6], [1977.7, -1122.5], [1981.1, -1124.7], [1983.5, -1127.9], [1986.6, -1135.0], [1989.3, -1138.3], [2000.7, -1145.7], [2002.4, -1147.4], [2006.8, -1155.4],
  [2008.5, -1157.8], [2010.8, -1159.7], [2018.3, -1163.6], [2021.2, -1165.6], [2023.2, -1168.3], [2024.6, -1173.0], [2026.5, -1175.9], [2035.4, -1181.6], [2037.8, -1183.6], [2040.8, -1187.0], [2046.1, -1194.0], [2054.0, -1199.7],
  [2057.9, -1203.7], [2062.6, -1210.4], [2064.8, -1213.1], [2075.2, -1220.1], [2099.4, -1245.4], [2101.6, -1248.7],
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

/** A way (x, z pairs in decimetres, in the city's own frame) as one of the
    park's paths, or null if it isn't one: every point of it over the
    building, or within 4 m of its edge. What's left of it is
    the part that's on the roof: a path that runs on past the edge (to a stair
    down, which isn't built) stops at it. */
export function onRoof(p: number[]): number[] | null {
  const how: number[] = [];
  for (let k = 0; k + 1 < p.length; k += 2) how.push(within(p[k] / 10, p[k + 1] / 10));
  if (how.length < 2 || how.some((d) => d < -4)) return null;
  let [from, to] = [0, how.length - 1];
  while (from < to && how[from] < -0.5) from++;
  while (to > from && how[to] < -0.5) to--;
  return to > from ? p.slice(from * 2, to * 2 + 2) : null;
}

/** The streets under it, as much of each as lies in a chunk (the builder
    cuts every road at a chunk's edge, so that each lies on its own chunk's
    ground): ways the chunk might have had, x, z pairs in decimetres in the
    city's own frame, one-way as the streets are */
export function under(i: number, j: number, size: number): { k: 'road'; w: number; p: number[]; o: 1; exact: true }[] {
  const [x0, z0, x1, z1] = [i * size, j * size, (i + 1) * size, (j + 1) * size];
  const out: { k: 'road'; w: number; p: number[]; o: 1; exact: true }[] = [];
  for (const { a, b, w } of UNDER) {
    // the part of the line from a to b that's inside the square (Liang and Barsky's way)
    let [t0, t1] = [0, 1];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    for (const [d, lo, hi] of [
      [dx, x0 - a[0], x1 - a[0]],
      [dz, z0 - a[1], z1 - a[1]],
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (lo > 0 || hi < 0) t1 = -1;
        continue;
      }
      const [u, v] = [lo / d, hi / d];
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t1 - t0 <= 0 || Math.hypot(dx, dz) * (t1 - t0) < 0.2) continue;
    // (exact: as wide as it's given, whatever stands either side of it)
    out.push({ k: 'road', w, o: 1, exact: true, p: [a[0] + dx * t0, a[1] + dz * t0, a[0] + dx * t1, a[1] + dz * t1].map((v) => Math.round(v * 10)) });
  }
  return out;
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
