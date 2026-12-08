/* traffic — cars (and the odd van and bus) driving the roads around campus:
   keeping to the right, slowing for bends and for whoever's ahead, waiting
   for you (and anyone else) to get out of the road, choosing a way at each
   junction, turning round at dead ends. They're solid: run into one and you
   bounce off, and it puts its hazards on. Cars that end up far away are
   brought back somewhere out of sight nearer you, so the roads around you
   always have some. */

import { floorAt, groundAt } from './world';
import { network, pointOn, spotAround, waysOn, type Network, type Point } from './routes';

export type CarType = {
  len: number;
  wid: number;
  /** height of the body, and of its underside off the road */
  bodyH: number;
  clear: number;
  /** the glasshouse: length, height, how far back of the middle; boxy
      (vans, buses) or raked like a car's */
  cabinLen: number;
  cabinH: number;
  cabinBack: number;
  boxy: boolean;
  wheelR: number;
  wheelbase: number;
};

export const CAR_TYPES: CarType[] = [
  // sedan, hatchback, SUV, van, bus
  { len: 4.6, wid: 1.82, bodyH: 0.62, clear: 0.3, cabinLen: 2.45, cabinH: 0.56, cabinBack: 0.25, boxy: false, wheelR: 0.33, wheelbase: 2.7 },
  { len: 4.0, wid: 1.76, bodyH: 0.64, clear: 0.3, cabinLen: 2.25, cabinH: 0.6, cabinBack: 0.4, boxy: false, wheelR: 0.31, wheelbase: 2.5 },
  { len: 4.8, wid: 1.95, bodyH: 0.86, clear: 0.4, cabinLen: 2.9, cabinH: 0.7, cabinBack: 0.35, boxy: false, wheelR: 0.38, wheelbase: 2.85 },
  { len: 5.3, wid: 2.0, bodyH: 1.3, clear: 0.36, cabinLen: 3.9, cabinH: 0.62, cabinBack: 0.45, boxy: true, wheelR: 0.36, wheelbase: 3.3 },
  { len: 12, wid: 2.55, bodyH: 2.0, clear: 0.34, cabinLen: 11.3, cabinH: 0.95, cabinBack: 0.1, boxy: true, wheelR: 0.5, wheelbase: 7.2 },
];
export const BUS = 4;

export const PAINTS = ['#ecebe6', '#16181c', '#a3a8ad', '#5b6066', '#1f3a5f', '#8f1d1d', '#5a1a22', '#2f4a3a', '#c8b48c', '#2c5d8c', '#e4e2dc', '#31343a'];

export type Car = {
  type: number;
  paint: number;
  route: number;
  /** distance along the route, and which way along it (1 or −1) */
  d: number;
  dir: 1 | -1;
  /** the next point of the route it will reach */
  next: number;
  /** metres right of the route's middle */
  lane: number;
  speed: number;
  cruise: number;
  /** where it is (easing after the route, so lane changes and turns are smooth) */
  x: number;
  z: number;
  y: number;
  /** facing: 0 is +z (as the models are built), and nose up */
  yaw: number;
  pitch: number;
  braking: boolean;
  /** seconds of hazard lights left, after a knock */
  hazard: number;
  /** a shove from being run into, m/s, fading */
  kx: number;
  kz: number;
  /** metres from the player, last frame */
  far: number;
};

/** The cars on the roads now (Traffic.tsx fills and drives this) */
export const cars: Car[] = [];

const p = { x: 0, z: 0, ux: 1, uz: 0, seg: 0 } as Point;

/** Where on the road a car wants to be: on its line, in its lane */
function target(net: Network, c: Car, out: Point) {
  pointOn(net.routes[c.route], c.d, out);
  const fx = out.ux * c.dir;
  const fz = out.uz * c.dir;
  out.x += -fz * c.lane;
  out.z += fx * c.lane;
  return out;
}

function cruiseFor(half: number, type: number) {
  const base = half >= 5 ? 13.5 : half >= 3.5 ? 11 : 8;
  return base * (0.85 + Math.random() * 0.25) * (type === BUS ? 0.85 : 1);
}

function laneFor(half: number) {
  if (half >= 6) return Math.random() < 0.5 ? half * 0.25 : half * 0.7;
  if (half >= 3.5) return half * 0.5;
  return Math.min(1.2, half * 0.5);
}

/** Put a car down at a spot on the road network */
export function placeCar(c: Car, net: Network, route: number, d: number) {
  const r = net.routes[route];
  c.route = route;
  c.d = d;
  c.dir = Math.random() < 0.5 ? 1 : -1;
  pointOn(r, d, p);
  c.next = c.dir > 0 ? p.seg + 1 : p.seg;
  const wide = r.half >= 4;
  const roll = Math.random();
  c.type = wide && roll < 0.08 ? BUS : roll < 0.2 ? 3 : roll < 0.48 ? 2 : roll < 0.68 ? 1 : 0;
  c.paint = c.type === BUS ? 0 : Math.floor(Math.random() * PAINTS.length);
  c.lane = laneFor(r.half);
  c.cruise = cruiseFor(r.half, c.type);
  c.speed = c.cruise * 0.6;
  target(net, c, p);
  c.x = p.x;
  c.z = p.z;
  c.y = r.bridge ? floorAt(p.x, p.z).y : floorAt(p.x, p.z, groundAt(p.x, p.z) + 0.5).y;
  c.yaw = Math.atan2(p.ux * c.dir, p.uz * c.dir);
  c.pitch = 0;
  c.hazard = 0;
  c.kx = c.kz = 0;
  c.braking = false;
}

export function newCar(): Car {
  return {
    type: 0,
    paint: 0,
    route: 0,
    d: 0,
    dir: 1,
    next: 1,
    lane: 1,
    speed: 0,
    cruise: 10,
    x: 0,
    z: 0,
    y: 0,
    yaw: 0,
    pitch: 0,
    braking: false,
    hazard: 0,
    kx: 0,
    kz: 0,
    far: 0,
  };
}

/** Carry a car along its route by `dist` metres, choosing at junctions */
function advance(net: Network, c: Car, dist: number) {
  for (let guard = 0; dist > 0 && guard < 8; guard++) {
    const r = net.routes[c.route];
    const at = r.cum[c.next];
    const gap = (at - c.d) * c.dir;
    if (gap > dist) {
      c.d += c.dir * dist;
      return;
    }
    c.d = at;
    dist -= Math.max(0, gap);
    // the way it was going, into this point
    const prev = c.next - c.dir;
    const inX = prev >= 0 && prev < r.pts.length ? r.pts[c.next][0] - r.pts[prev][0] : 0;
    const inZ = prev >= 0 && prev < r.pts.length ? r.pts[c.next][1] - r.pts[prev][1] : 0;
    const inLen = Math.hypot(inX, inZ) || 1;
    const ways = waysOn(net, c.route, c.next, c.dir).filter((w) => (w.ux * inX + w.uz * inZ) / inLen > -0.35);
    if (!ways.length) {
      // a dead end: turn round
      c.dir = c.dir > 0 ? -1 : 1;
      c.next = c.next + c.dir;
      c.speed = Math.min(c.speed, 3);
      return;
    }
    // mostly straight on, sometimes a turn
    let pick = ways[Math.floor(Math.random() * ways.length)];
    if (Math.random() < 0.6) {
      let best = -2;
      for (const w of ways) {
        const dot = (w.ux * inX + w.uz * inZ) / inLen;
        if (dot > best) {
          best = dot;
          pick = w;
        }
      }
    }
    if (pick.route !== c.route) {
      const nr = net.routes[pick.route];
      c.route = pick.route;
      c.lane = laneFor(nr.half);
      c.cruise = cruiseFor(nr.half, c.type);
    }
    c.dir = pick.dir;
    c.d = net.routes[c.route].cum[pick.vertex];
    c.next = pick.vertex + pick.dir;
  }
}

const tp = { x: 0, z: 0, ux: 1, uz: 0, seg: 0 } as Point;

/** Others in the road ahead of a car that it should stop for (the player,
    people) as [x, z] points */
export type Hazard = { x: number; z: number };

/** One frame of driving for every car. `blockers` are people and the player. */
export function driveCars(dt: number, blockers: Hazard[]) {
  if (dt <= 0) return;
  const net = network(true);
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const type = CAR_TYPES[c.type];
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);

    /* how fast it would like to go: its cruise, less for a bend coming up */
    const r = net.routes[c.route];
    pointOn(r, c.d, p);
    pointOn(r, c.d + c.dir * 14, tp);
    const bend = Math.acos(Math.max(-1, Math.min(1, p.ux * tp.ux + p.uz * tp.uz)));
    let want = c.cruise * Math.max(0.35, 1 - bend * 0.9);

    if (c.far < 400) {
      /* the car ahead, and anyone crossing in front */
      for (let j = 0; j < cars.length; j++) {
        if (j === i) continue;
        const o = cars[j];
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 26) continue;
        const side = Math.abs(dx * fz - dz * fx);
        const same = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz;
        const gap = ahead - (type.len + CAR_TYPES[o.type].len) / 2;
        if (side < 1.9 && same > 0.3) want = Math.min(want, Math.max(0, o.speed + (gap - 3.5) * 0.8));
        else if (side < 3 && same <= 0.3 && j < i && gap < 9) want = Math.min(want, Math.max(0, (gap - 2) * 0.7));
      }
      /* people (and the player) in the road */
      for (const b of blockers) {
        const dx = b.x - c.x;
        const dz = b.z - c.z;
        if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 18) continue;
        const side = Math.abs(dx * fz - dz * fx);
        if (side < type.wid / 2 + 0.9) want = Math.min(want, Math.max(0, (ahead - type.len / 2 - 2.2) * 0.9));
      }
    }

    /* speed up gently, brake harder */
    c.braking = want < c.speed - 0.3;
    c.speed += Math.max(-7 * dt, Math.min(2.6 * dt, want - c.speed));
    c.speed = Math.max(0, c.speed);
    advance(net, c, c.speed * dt);

    /* follow the road, easing into the lane (and back from a knock) */
    target(net, c, p);
    const px = c.x;
    const pz = c.z;
    c.x += (p.x - c.x) * Math.min(1, dt * 4) + c.kx * dt;
    c.z += (p.z - c.z) * Math.min(1, dt * 4) + c.kz * dt;
    c.kx *= Math.exp(-dt * 3);
    c.kz *= Math.exp(-dt * 3);
    const mx = c.x - px;
    const mz = c.z - pz;
    if (mx * mx + mz * mz > 1e-5 && Math.hypot(c.kx, c.kz) < 1) {
      const yaw = Math.atan2(mx, mz);
      c.yaw += Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * Math.min(1, dt * 7);
    }
    c.hazard = Math.max(0, c.hazard - dt);

    /* on the road surface, nose up or down with the hill (close by only) */
    if (c.far < 450) {
      const f = floorAt(c.x, c.z, c.y + 0.9).y;
      c.y += (f - c.y) * Math.min(1, dt * 10);
      const half = type.wheelbase / 2;
      const fy = floorAt(c.x + fx * half, c.z + fz * half, c.y + 0.9).y;
      const by = floorAt(c.x - fx * half, c.z - fz * half, c.y + 0.9).y;
      c.y = Math.max(c.y, (fy + by) / 2 - 0.02);
      c.pitch += (Math.atan2(fy - by, 2 * half) - c.pitch) * Math.min(1, dt * 8);
    }
  }
}

/** Bring a car that's wandered far off back to the roads near (x, z), out of
    sight; false if no room was found this time */
export function recycleCar(c: Car, x: number, z: number, unseen: (x: number, z: number) => boolean): boolean {
  const net = network(true);
  const spot = spotAround(net, x, z, 220, 560, (s) => unseen(s.x, s.z) && !cars.some((o) => o !== c && Math.hypot(o.x - s.x, o.z - s.z) < 14));
  if (!spot) return false;
  placeCar(c, net, spot.route, spot.d);
  return true;
}

/** The car a body of radius r at (x, z), feet at y, would be inside, if any */
export function carAt(x: number, z: number, r: number, y: number): Car | null {
  for (const c of cars) {
    const dx = x - c.x;
    const dz = z - c.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const t = CAR_TYPES[c.type];
    if (y > c.y + t.clear + t.bodyH + t.cabinH || y < c.y - 1.5) continue;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const ahead = dx * fx + dz * fz;
    const side = dx * fz - dz * fx;
    if (Math.abs(ahead) < t.len / 2 + r && Math.abs(side) < t.wid / 2 + r) return c;
  }
  return null;
}

/** Run into a car at (vx, vz) m/s: it's shoved, stops, and puts its hazards on */
export function bumpCar(c: Car, vx: number, vz: number) {
  if (c.hazard > 3.6) return; // one knock at a time
  const k = c.type === BUS ? 0.05 : 0.22;
  c.kx += vx * k;
  c.kz += vz * k;
  c.speed *= 0.3;
  c.hazard = 4;
}
