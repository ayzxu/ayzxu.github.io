/* routes — the walks and the roads as networks to follow, for the people
   and the traffic: each line with the distance along it at every point, the
   other lines that meet it at each point, and spots every few metres to
   put someone down near the player. */

import { ROUTE_LINES } from './world';
import { onMidway } from './carnival';

export type Join = { route: number; vertex: number };

export type Route = {
  pts: [number, number][];
  /** distance along the line at each point */
  cum: number[];
  len: number;
  half: number;
  bridge: boolean;
  /** at each point, where other lines meet it */
  joins: Join[][];
};

export type Spot = { route: number; d: number; x: number; z: number };

export type Network = {
  routes: Route[];
  /** spots every SPACING metres, filed by SPOT_CELL-metre square */
  spots: Map<string, Spot[]>;
};

const SPACING = 12;
const SPOT_CELL = 60;

const built = new Map<boolean, Network>();

/** The roads (true) or the walks (false) as a network */
export function network(roads: boolean): Network {
  const ready = built.get(roads);
  if (ready) return ready;
  // (the aisle through the CFA lot is Spring Carnival's Midway: no cars)
  const lines = ROUTE_LINES.filter((l) => l.road === roads && l.pts.length > 1 && !(l.road && l.pts.every(([x, z]) => onMidway(x, z, 1))));
  const routes: Route[] = lines.map((l) => {
    const cum = [0];
    for (let i = 1; i < l.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]));
    return { pts: l.pts, cum, len: cum[cum.length - 1], half: l.half, bridge: l.bridge, joins: l.pts.map(() => []) };
  });
  // lines meet where they share a point
  const at = new Map<string, Join[]>();
  lines.forEach((l, route) =>
    l.keys.forEach((k, vertex) => {
      const list = at.get(k);
      if (list) list.push({ route, vertex });
      else at.set(k, [{ route, vertex }]);
    }),
  );
  for (const list of at.values()) {
    if (list.length < 2) continue;
    for (const a of list) for (const b of list) if (b.route !== a.route) routes[a.route].joins[a.vertex].push(b);
  }
  const spots = new Map<string, Spot[]>();
  routes.forEach((r, route) => {
    if (r.len < 4) return;
    for (let d = Math.min(SPACING / 2, r.len / 2); d < r.len; d += SPACING) {
      const p = pointOn(r, d);
      const k = `${Math.floor(p.x / SPOT_CELL)},${Math.floor(p.z / SPOT_CELL)}`;
      const spot = { route, d, x: p.x, z: p.z };
      const list = spots.get(k);
      if (list) list.push(spot);
      else spots.set(k, [spot]);
    }
  });
  const net = { routes, spots };
  built.set(roads, net);
  return net;
}

export type Point = { x: number; z: number; ux: number; uz: number; seg: number };

/** The point a distance along a line, the way the line runs there, and the
    segment it's on */
export function pointOn(r: Route, d: number, out: Point = { x: 0, z: 0, ux: 1, uz: 0, seg: 0 }): Point {
  const dd = Math.min(r.len, Math.max(0, d));
  let lo = 0;
  let hi = r.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (r.cum[mid] <= dd) lo = mid;
    else hi = mid;
  }
  const [ax, az] = r.pts[lo];
  const [bx, bz] = r.pts[hi];
  const seg = r.cum[hi] - r.cum[lo] || 1;
  const t = (dd - r.cum[lo]) / seg;
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  out.ux = (bx - ax) / seg;
  out.uz = (bz - az) / seg;
  out.seg = lo;
  return out;
}

/** A random spot on the network between `near` and `far` metres from a
    point, passing `ok` if given, or null */
export function spotAround(net: Network, x: number, z: number, near: number, far: number, ok?: (s: Spot) => boolean): Spot | null {
  const found: Spot[] = [];
  for (let gx = Math.floor((x - far) / SPOT_CELL); gx <= Math.floor((x + far) / SPOT_CELL); gx++) {
    for (let gz = Math.floor((z - far) / SPOT_CELL); gz <= Math.floor((z + far) / SPOT_CELL); gz++) {
      for (const s of net.spots.get(`${gx},${gz}`) ?? []) {
        const d = Math.hypot(s.x - x, s.z - z);
        if (d >= near && d <= far) found.push(s);
      }
    }
  }
  for (let tries = 0; tries < 12 && found.length; tries++) {
    const s = found[Math.floor(Math.random() * found.length)];
    if (!ok || ok(s)) return s;
  }
  return null;
}

/** Which way to carry on at a point where lines meet: the same line, or one
    of the others, each with the way along it (1 forward, −1 back) and its
    heading there. Not back the way you came. */
export type Way = { route: number; vertex: number; dir: 1 | -1; ux: number; uz: number };

export function waysOn(net: Network, route: number, vertex: number, dir: 1 | -1): Way[] {
  const out: Way[] = [];
  const add = (ri: number, v: number, dd: 1 | -1) => {
    const r = net.routes[ri];
    const w = v + dd;
    if (w < 0 || w >= r.pts.length) return;
    const dx = r.pts[w][0] - r.pts[v][0];
    const dz = r.pts[w][1] - r.pts[v][1];
    const len = Math.hypot(dx, dz) || 1;
    out.push({ route: ri, vertex: v, dir: dd, ux: dx / len, uz: dz / len });
  };
  add(route, vertex, dir);
  for (const j of net.routes[route].joins[vertex]) {
    add(j.route, j.vertex, 1);
    add(j.route, j.vertex, -1);
  }
  return out;
}
