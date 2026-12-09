/* track — a racing circuit as lines to follow: the main loop, and the
   routes that leave it and rejoin it further on (a straighter way, a
   shortcut through the trees), each smoothed and sampled every couple of
   metres with the way it runs, how hard it bends and how wide it is.
   Along them sit the features: ramps to jump off and boost pads to drive
   over.

   Every point on every route also has a distance along the MAIN loop (its
   `s`), so the race can count laps and order racers the same way
   whichever way they went: a route maps its own length onto the stretch of
   loop it replaces.

   Pure geometry: no Three.js and no campus imports, so the race rules can
   be tested on any loop. The circuits themselves live in tracks/. */

/** A route off the main loop: it leaves the loop where its line starts and
    rejoins it where its line ends (both should lie on the loop) */
export type BranchDef = {
  name: string;
  line: number[];
  half?: number;
  pinch?: [number, number, number][];
};

/** A ramp to jump off, or a pad that boosts whoever drives over it; placed
    at a point on whichever route is nearest it */
export type FeatureDef =
  | { kind: 'ramp'; x: number; z: number; width?: number; length?: number; height?: number }
  | { kind: 'boost'; x: number; z: number; width?: number; length?: number };

/** A circuit as authored: what its line is and how it's raced */
export type TrackDef = {
  id: string;
  name: string;
  /** a word or two on where it goes, for the title card */
  blurb: string;
  /** the main loop's corners, x,z pairs in metres, in the order driven;
      the last joins back to the first */
  line: number[];
  /** half the width of the racing surface, metres */
  half: number;
  /** where it narrows: [x, z, half-width there], easing back out over 30 m */
  pinch?: [number, number, number][];
  laps: number;
  /** the start/finish line, metres along the smoothed loop from its first point */
  start: number;
  /** what's drawn around it (the scene picks the scenery by this) */
  scenery: 'campus';
  /** the time of day it's raced at (afternoon if not said) */
  time?: 'morning' | 'afternoon' | 'golden' | 'night';
  /** how many times its corners are rounded off (Chaikin); default 3 */
  smooth?: number;
  branches?: BranchDef[];
  features?: FeatureDef[];
};

export type TrackPoint = {
  x: number;
  z: number;
  /** metres along its own route from where the route starts */
  d: number;
  /** the main loop's distance this point counts as */
  s: number;
  /** the way it runs: 0 north (−z), positive turning west, as a ride's heading */
  heading: number;
  /** how fast the heading changes, radians a metre (positive: turning left) */
  curve: number;
  /** the height of the floor under it */
  y: number;
  /** half the width of the racing surface here */
  half: number;
};

export type Lane = {
  /** 0 is the main loop; 1… the branches in order */
  id: number;
  name: string;
  closed: boolean;
  pts: TrackPoint[];
  length: number;
  /** for a branch: the main loop's distance where it leaves and where it rejoins */
  from: number;
  to: number;
};

/** Where something is on the circuit: which route, how far along it, and
    the main loop's distance that counts as */
export type Place = { lane: number; u: number };

export type Feature = { kind: 'ramp' | 'boost'; lane: number; u: number; heading: number; x: number; z: number; y: number; width: number; length: number; height: number };

/** Metres between samples */
export const STEP = 2;
/** How far beyond the racing surface's edge the barriers stand */
export const WALL_OUT = 1.3;

const TAU = Math.PI * 2;
/** An angle brought into −π…π */
export const wrapAngle = (a: number) => a - Math.round(a / TAU) * TAU;

/** The unit vector to the left of a heading (as drive.ts's `along`, turned a quarter) */
export const leftOf = (h: number) => ({ x: -Math.cos(h), z: Math.sin(h) });

/** Corners cut off a polygon `passes` times; an open line keeps its ends */
function chaikin(pts: [number, number][], passes: number, closed: boolean): [number, number][] {
  let out = pts;
  for (let k = 0; k < passes; k++) {
    const next: [number, number][] = closed ? [] : [out[0]];
    const n = closed ? out.length : out.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, az] = out[i];
      const [bx, bz] = out[(i + 1) % out.length];
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    if (!closed) next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

const pairs = (flat: number[]) => {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
};

/** A line sampled every STEP (or a little under, so the samples come out even) */
function sample(corners: [number, number][], passes: number, closed: boolean, heightAt: (x: number, z: number) => number, half: number, pinch: [number, number, number][]): { pts: TrackPoint[]; length: number } {
  const pts = chaikin(corners, passes, closed);
  const seg: number[] = [];
  let total = 0;
  const segs = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % pts.length];
    seg.push(Math.hypot(bx - ax, bz - az));
    total += seg[i];
  }
  const n = Math.max(closed ? 8 : 2, Math.round(total / STEP));
  const step = total / n;
  const out: TrackPoint[] = [];
  let at = 0;
  let d0 = 0;
  for (let k = 0; k < (closed ? n : n + 1); k++) {
    const want = k * step;
    while (at < segs - 1 && d0 + seg[at] < want) d0 += seg[at++];
    const [ax, az] = pts[at];
    const [bx, bz] = pts[(at + 1) % pts.length];
    const f = seg[at] ? Math.min(1, (want - d0) / seg[at]) : 0;
    const x = ax + (bx - ax) * f;
    const z = az + (bz - az) * f;
    let h = half;
    for (const [px, pz, ph] of pinch) {
      const k2 = Math.min(1, Math.hypot(px - x, pz - z) / 30);
      h = Math.min(h, ph + (half - ph) * k2 * k2);
    }
    out.push({ x, z, d: want, s: want, heading: 0, curve: 0, y: heightAt(x, z), half: h });
  }
  const m = out.length;
  const get = (k: number) => out[closed ? (k + m) % m : Math.max(0, Math.min(m - 1, k))];
  for (let k = 0; k < m; k++) {
    const a = get(k - 1);
    const b = get(k + 1);
    out[k].heading = Math.atan2(-(b.x - a.x), -(b.z - a.z));
  }
  for (let k = 0; k < m; k++) {
    const a = get(k - 1);
    const b = get(k + 1);
    const span = (b.d - a.d + (closed && b.d < a.d ? total : 0)) || step;
    out[k].curve = wrapAngle(b.heading - a.heading) / span;
  }
  return { pts: out, length: total };
}

export class Track {
  readonly def: TrackDef;
  readonly lanes: Lane[];
  /** the main loop's samples */
  readonly pts: TrackPoint[];
  /** the main loop's length, metres round */
  readonly length: number;
  readonly features: Feature[];
  /** where there's a barrier along each route: [lane][sample] for the left and the right side */
  readonly walls: { left: boolean[]; right: boolean[] }[];

  /** `heightAt` gives the floor's height at a point (flat if left out) */
  constructor(def: TrackDef, heightAt: (x: number, z: number) => number = () => 0) {
    this.def = def;
    const passes = def.smooth ?? 3;
    const main = sample(pairs(def.line), passes, true, heightAt, def.half, def.pinch ?? []);
    this.pts = main.pts;
    this.length = main.length;
    this.lanes = [{ id: 0, name: 'main', closed: true, pts: main.pts, length: main.length, from: 0, to: 0 }];
    (def.branches ?? []).forEach((b, k) => {
      const corners = pairs(b.line);
      const lane = sample(corners, passes, false, heightAt, b.half ?? def.half, b.pinch ?? def.pinch ?? []);
      const from = this.pts[this.nearestOn(0, corners[0][0], corners[0][1])].s;
      const last = corners[corners.length - 1];
      const to = this.pts[this.nearestOn(0, last[0], last[1])].s;
      const span = this.wrap(to - from) || this.length;
      for (const p of lane.pts) p.s = this.wrap(from + (p.d / lane.length) * span);
      this.lanes.push({ id: k + 1, name: b.name, closed: false, pts: lane.pts, length: lane.length, from, to });
    });
    this.walls = this.lanes.map((L) => {
      const side = (sign: number) =>
        L.pts.map((p) => {
          const l = leftOf(p.heading);
          const qx = p.x + l.x * sign * (p.half + WALL_OUT + 0.5);
          const qz = p.z + l.z * sign * (p.half + WALL_OUT + 0.5);
          // open where another route runs alongside (at the forks)
          return !this.lanes.some((M) => M !== L && M.pts.some((m) => (m.x - qx) ** 2 + (m.z - qz) ** 2 < (m.half + 2.5) ** 2));
        });
      return { left: side(1), right: side(-1) };
    });
    this.features = (def.features ?? []).map((f) => {
      const at = this.locate(f.x, f.z);
      const p = this.lanePoint(at.lane, at.u);
      return {
        kind: f.kind,
        lane: at.lane,
        u: at.u,
        heading: p.heading,
        x: f.x,
        z: f.z,
        y: p.y,
        width: f.width ?? (f.kind === 'ramp' ? 6 : 3.4),
        length: f.length ?? (f.kind === 'ramp' ? 5 : 3),
        height: f.kind === 'ramp' ? (f.height ?? 1.4) : 0,
      };
    });
  }

  /** A distance along the main loop brought into 0…length */
  wrap(d: number): number {
    const L = this.length;
    return ((d % L) + L) % L;
  }

  /** The main loop's sample at or before a distance along it */
  index(d: number): number {
    return Math.floor((this.wrap(d) / this.length) * this.pts.length) % this.pts.length;
  }

  /** Where the main loop is a distance along it, the way it runs there, and the floor's height */
  pointAt(d: number): { x: number; z: number; heading: number; y: number } {
    return this.lanePoint(0, d);
  }

  /** A point on a route, `u` metres along it (clamped to a branch's ends) */
  lanePoint(lane: number, u: number): { x: number; z: number; heading: number; y: number; half: number; s: number; curve: number } {
    const L = this.lanes[lane];
    const n = L.pts.length;
    const step = L.length / (L.closed ? n : n - 1);
    let f = (L.closed ? ((u % L.length) + L.length) % L.length : Math.max(0, Math.min(L.length, u))) / step;
    if (!L.closed) f = Math.min(f, n - 1.0001);
    const i = Math.floor(f) % n;
    const a = L.pts[i];
    const b = L.pts[L.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const k = f - Math.floor(f);
    let ds = b.s - a.s;
    if (ds < -this.length / 2) ds += this.length;
    return {
      x: a.x + (b.x - a.x) * k,
      z: a.z + (b.z - a.z) * k,
      heading: a.heading + wrapAngle(b.heading - a.heading) * k,
      y: a.y + (b.y - a.y) * k,
      half: a.half + (b.half - a.half) * k,
      s: this.wrap(a.s + ds * k),
      curve: a.curve,
    };
  }

  /** The sample of a route nearest (x, z), over the whole route */
  nearestOn(lane: number, x: number, z: number): number {
    const pts = this.lanes[lane].pts;
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < pts.length; i++) {
      const d2 = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
      if (d2 < best) {
        best = d2;
        at = i;
      }
    }
    return at;
  }

  /** Main-loop distance from a to b, the short way round (signed) */
  gap(a: number, b: number): number {
    let d = b - a;
    if (d > this.length / 2) d -= this.length;
    if (d < -this.length / 2) d += this.length;
    return d;
  }

  /**
   * Where (x, z) is on the circuit: on which route, how far along it, the
   * main loop's distance that counts as, and how far left of the line it
   * is (negative: right). With a hint (where it was last), only samples
   * within `reach` metres of the loop's distance there are considered, so
   * a racer can't jump across the circuit.
   */
  locate(x: number, z: number, hint?: { lane: number; s: number }, reach = 40): { lane: number; i: number; u: number; s: number; lateral: number } {
    let best = Infinity;
    let lane = 0;
    let at = 0;
    for (const L of this.lanes) {
      for (let i = 0; i < L.pts.length; i++) {
        const p = L.pts[i];
        if (hint && Math.abs(this.gap(hint.s, p.s)) > reach) continue;
        let d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        // staying on the route you're on wins a tie (where routes meet)
        if (hint && L.id !== hint.lane) d2 += 0.5;
        if (d2 < best) {
          best = d2;
          lane = L.id;
          at = i;
        }
      }
    }
    const L = this.lanes[lane];
    const p = L.pts[at];
    const ux = -Math.sin(p.heading);
    const uz = -Math.cos(p.heading);
    const dx = x - p.x;
    const dz = z - p.z;
    const step = L.length / (L.closed ? L.pts.length : L.pts.length - 1);
    const ahead = Math.max(-step, Math.min(step, dx * ux + dz * uz));
    const left = leftOf(p.heading);
    const u = L.closed ? (((p.d + ahead) % L.length) + L.length) % L.length : Math.max(0, Math.min(L.length, p.d + ahead));
    return { lane, i: at, u, s: this.lanePoint(lane, u).s, lateral: dx * left.x + dz * left.z };
  }

  /** Main-loop compatible: where (x, z) is (see locate) */
  project(x: number, z: number, hint = -1): { i: number; s: number; lateral: number } {
    const at = this.locate(x, z, hint < 0 ? undefined : { lane: 0, s: this.pts[hint].s });
    return { i: at.i, s: at.s, lateral: at.lateral };
  }

  /**
   * On from a place by `dist` metres, following the routes: at a fork,
   * `take(branch)` says whether to go that way. Returns the place reached.
   */
  walk(from: Place, dist: number, take: (lane: number) => boolean): Place {
    let { lane, u } = from;
    let left = dist;
    for (let guard = 0; guard < 8 && left > 1e-6; guard++) {
      const L = this.lanes[lane];
      if (lane === 0) {
        // the next fork we'd take, if it comes before we've gone far enough
        let next: Lane | null = null;
        let nextGap = Infinity;
        for (const b of this.lanes) {
          if (b.id === 0 || !take(b.id)) continue;
          const g = this.wrap(b.from - u);
          if (g < left && g < nextGap && g > 1e-6) {
            next = b;
            nextGap = g;
          }
        }
        if (!next) return { lane: 0, u: this.wrap(u + left) };
        left -= nextGap;
        lane = next.id;
        u = 0;
      } else {
        if (u + left <= L.length) return { lane, u: u + left };
        left -= L.length - u;
        lane = 0;
        u = L.to;
      }
    }
    return { lane, u };
  }

  /** How far the line turns (radians, positive left) between two places a walk apart */
  turnAlong(from: Place, dist: number, take: (lane: number) => boolean): number {
    const a = this.lanePoint(from.lane, from.u).heading;
    const to = this.walk(from, dist, take);
    return wrapAngle(this.lanePoint(to.lane, to.u).heading - a);
  }

  /** The sharpest bend (radians a metre, unsigned) and the narrowest half-width over a walk */
  ahead(from: Place, dist: number, take: (lane: number) => boolean): { sharpest: number; narrowest: number } {
    let sharpest = 0;
    let narrowest = Infinity;
    for (let k = 0; k <= dist; k += STEP * 2) {
      const at = this.walk(from, k, take);
      const p = this.lanePoint(at.lane, at.u);
      sharpest = Math.max(sharpest, Math.abs(p.curve));
      narrowest = Math.min(narrowest, p.half);
    }
    return { sharpest, narrowest };
  }

  /** How far the main loop turns between two distances along it */
  turnBetween(d0: number, d1: number): number {
    return wrapAngle(this.pointAt(d1).heading - this.pointAt(d0).heading);
  }

  /** The sharpest bend on the main loop between two distances along it */
  sharpest(d0: number, d1: number): number {
    let most = 0;
    for (let d = d0; d <= d1; d += STEP) most = Math.max(most, Math.abs(this.pts[this.index(d)].curve));
    return most;
  }
}
