/* track — a closed racing circuit as a line to follow: the centreline,
   smoothed and sampled every couple of metres, with the distance along it,
   the way it runs and how hard it turns at each sample. Everything that
   needs to know where a kart is on the circuit (lap counting, placings,
   the CPU drivers, the mini-map, respawning) asks here.

   Pure geometry: no Three.js and no campus imports, so the race rules can
   be tested on any loop. The circuits themselves live in tracks/. */

/** A circuit as authored: what its line is and how it's raced */
export type TrackDef = {
  id: string;
  name: string;
  /** a word or two on where it goes, for the title card */
  blurb: string;
  /** the centreline's corners, x,z pairs in metres, in the order driven;
      the last joins back to the first */
  line: number[];
  /** half the width of the racing surface, metres */
  half: number;
  /** where it narrows: [x, z, half-width there], easing back out over 30 m */
  pinch?: [number, number, number][];
  laps: number;
  /** the start/finish line, metres along the smoothed line from its first point */
  start: number;
  /** what's drawn around it (the scene picks the scenery by this) */
  scenery: 'campus';
  /** how many times its corners are rounded off (Chaikin); default 3 */
  smooth?: number;
};

export type TrackPoint = {
  x: number;
  z: number;
  /** metres along the line from its first point */
  d: number;
  /** the way it runs: 0 north (−z), positive turning west, as a ride's heading */
  heading: number;
  /** how fast the heading changes, radians a metre (positive: turning left) */
  curve: number;
  /** the height of the floor under it */
  y: number;
  /** half the width of the racing surface here */
  half: number;
};

/** Metres between samples */
export const STEP = 2;

const TAU = Math.PI * 2;
/** An angle brought into −π…π */
export const wrapAngle = (a: number) => a - Math.round(a / TAU) * TAU;

/** The unit vector to the left of a heading (as drive.ts's `along`, turned a quarter) */
export const leftOf = (h: number) => ({ x: -Math.cos(h), z: Math.sin(h) });

/** Corners cut off a closed polygon, `passes` times */
function chaikinLoop(pts: [number, number][], passes: number): [number, number][] {
  let out = pts;
  for (let k = 0; k < passes; k++) {
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const [ax, az] = out[i];
      const [bx, bz] = out[(i + 1) % out.length];
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out = next;
  }
  return out;
}

export class Track {
  readonly def: TrackDef;
  readonly pts: TrackPoint[];
  /** metres round */
  readonly length: number;

  /** `heightAt` gives the floor's height at a point (flat if left out) */
  constructor(def: TrackDef, heightAt: (x: number, z: number) => number = () => 0) {
    this.def = def;
    const corners: [number, number][] = [];
    for (let i = 0; i + 1 < def.line.length; i += 2) corners.push([def.line[i], def.line[i + 1]]);
    const pts = chaikinLoop(corners, def.smooth ?? 3);
    // the loop's whole length, then samples every STEP evenly round it
    const seg: number[] = [];
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[(i + 1) % pts.length];
      seg.push(Math.hypot(bx - ax, bz - az));
      total += seg[i];
    }
    const n = Math.max(8, Math.round(total / STEP));
    const step = total / n;
    const out: TrackPoint[] = [];
    let at = 0;
    let d0 = 0;
    for (let k = 0; k < n; k++) {
      const want = k * step;
      while (d0 + seg[at] < want && at < pts.length - 1) d0 += seg[at++];
      const [ax, az] = pts[at];
      const [bx, bz] = pts[(at + 1) % pts.length];
      const f = seg[at] ? (want - d0) / seg[at] : 0;
      const x = ax + (bx - ax) * f;
      const z = az + (bz - az) * f;
      let half = def.half;
      for (const [px, pz, h] of def.pinch ?? []) {
        const k = Math.min(1, Math.hypot(px - x, pz - z) / 30);
        half = Math.min(half, h + (def.half - h) * k * k);
      }
      out.push({ x, z, d: want, heading: 0, curve: 0, y: heightAt(x, z), half });
    }
    for (let k = 0; k < n; k++) {
      const a = out[(k - 1 + n) % n];
      const b = out[(k + 1) % n];
      out[k].heading = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    }
    for (let k = 0; k < n; k++) {
      out[k].curve = wrapAngle(out[(k + 1) % n].heading - out[(k - 1 + n) % n].heading) / (2 * step);
    }
    this.pts = out;
    this.length = total;
  }

  /** A distance along the line brought into 0…length */
  wrap(d: number): number {
    const L = this.length;
    return ((d % L) + L) % L;
  }

  /** The sample at or before a distance along the line */
  index(d: number): number {
    return Math.floor((this.wrap(d) / this.length) * this.pts.length) % this.pts.length;
  }

  /** Where the line is a distance along it, the way it runs there, and the floor's height */
  pointAt(d: number): { x: number; z: number; heading: number; y: number } {
    const n = this.pts.length;
    const u = (this.wrap(d) / this.length) * n;
    const i = Math.floor(u) % n;
    const a = this.pts[i];
    const b = this.pts[(i + 1) % n];
    const k = u - Math.floor(u);
    return {
      x: a.x + (b.x - a.x) * k,
      z: a.z + (b.z - a.z) * k,
      heading: a.heading + wrapAngle(b.heading - a.heading) * k,
      y: a.y + (b.y - a.y) * k,
    };
  }

  /** The sample nearest (x, z): looking `reach` samples either side of
      `hint`, or round the whole loop if there's no hint */
  nearest(x: number, z: number, hint = -1, reach = 40): number {
    const n = this.pts.length;
    let best = Infinity;
    let at = 0;
    const from = hint < 0 ? 0 : hint - reach;
    const to = hint < 0 ? n - 1 : hint + reach;
    for (let j = from; j <= to; j++) {
      const i = ((j % n) + n) % n;
      const p = this.pts[i];
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < best) {
        best = d2;
        at = i;
      }
    }
    return at;
  }

  /** Where (x, z) is on the circuit: the nearest sample, the distance along
      the line (between samples, not snapped to them) and how far to the
      left of the line it is (negative: right) */
  project(x: number, z: number, hint = -1): { i: number; s: number; lateral: number } {
    const n = this.pts.length;
    const i = this.nearest(x, z, hint);
    const p = this.pts[i];
    // along the line from the sample, either way
    const ux = -Math.sin(p.heading);
    const uz = -Math.cos(p.heading);
    const dx = x - p.x;
    const dz = z - p.z;
    const ahead = Math.max(-this.length / n, Math.min(this.length / n, dx * ux + dz * uz));
    const left = leftOf(p.heading);
    return { i, s: this.wrap(p.d + ahead), lateral: dx * left.x + dz * left.z };
  }

  /** How far the line turns (radians, positive left) between two distances along it */
  turnBetween(d0: number, d1: number): number {
    const a = this.pointAt(d0).heading;
    const b = this.pointAt(d1).heading;
    return wrapAngle(b - a);
  }

  /** The sharpest bend (radians a metre, unsigned) between two distances along it */
  sharpest(d0: number, d1: number): number {
    let most = 0;
    for (let d = d0; d <= d1; d += STEP) most = Math.max(most, Math.abs(this.pts[this.index(d)].curve));
    return most;
  }
}
