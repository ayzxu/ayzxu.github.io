/* passages — a way through a building, where a road runs through one.

   The map draws a building as its outline and a road as its line, and says
   nothing of how they pass: a street that runs under a hall, a drive through
   a hotel's porch, the aisles of a car park, the forecourt under a filling
   station's roof. Stood on the ground from wall to wall, every one of those
   buildings was a wall across its road: 337 m of road on the campus's own
   map, and 15 km in the three cities (tools/world/audit-walls.mjs).

   So where a road runs through a building that stands on the ground, the
   building is opened along it: cut into what's left either side, which
   stands as it did, and what's over the road, which starts above it (a
   lintel: a raised part, as a skybridge is). A building with a good deal of
   road in it is a car park, or a roof over a yard: all of it starts above
   the ground, on nothing. A road that bends is followed bend by bend; a
   court is cut with the outline where a road runs into it, and kept where
   none does; under a roof too low for a lorry there's what room there is,
   or a gap and no roof.

   What it doesn't do: a road through a building that's in the next chunk
   (each chunk is opened by its own roads), or under an upper tier that
   comes down a hillside to below the road.

   Nothing here knows of three.js or of the world: outlines and lines in, in
   the map's decimetres, and outlines out. */

type V2 = [number, number];

/** A building as the map has it, as far as this needs: its outline (x, z
    pairs, dm), its height, the ground it stands on if it says, how far up it
    starts, and what else it may carry */
export type Opened = { p: number[]; h: number; y?: number; m?: number; n?: string; q?: number[][]; o?: number; l?: unknown; t?: unknown; k?: string };
/** A road: its line (x, z pairs, dm) and width (m) */
export type Way = { p: number[]; w: number };

/** Room over a road for whatever drives on it (m) */
export const HEADROOM = 4.6;
/** What a lintel must still be, top to bottom, to be worth building (m) */
const SLAB = 0.8;
/** How much road in a building makes it a car park, or a roof over a yard (m), and how many roads */
const YARD = 160;
const AISLES = 4;
/** How high a thing with roads all through it can be and still be taken for a roof over them, where nothing says what it is (m) */
const ROOFED = 6;
/** How far past its kerbs a road's way through is cut (m), and how far a way runs past its ends */
const MARGIN = 0.9;
const PAST = 1.5;
/** How far a road strays from a straight line before it's taken to have bent (m) */
const BEND = 0.8;
/** The least room under a roof too low for a lorry that's still a way under it (m) */
const LOW = 2.7;
/** The least of a building worth keeping, once it's cut (m²) */
const SCRAP = 1.5;
/** How far the ground under a canopy may rise and it still be one (m) */
const STEP = 1.5;
/** and the least across (m) */
const THIN = 0.5;

const ring = (flat: number[]): V2[] => {
  const out: V2[] = [];
  for (let k = 0; k + 1 < flat.length; k += 2) out.push([flat[k] / 10, flat[k + 1] / 10]);
  return out;
};
const flat = (r: V2[]): number[] => r.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]);
const inRing = (x: number, z: number, r: V2[]): boolean => {
  let c = false;
  for (let k = 0; k < r.length; k++) {
    const [ax, az] = r[k];
    const [bx, bz] = r[(k + 1) % r.length];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c;
  }
  return c;
};
export const areaOf = (r: V2[]): number => {
  let a = 0;
  for (let k = 0; k < r.length; k++) a += r[k][0] * r[(k + 1) % r.length][1] - r[(k + 1) % r.length][0] * r[k][1];
  return Math.abs(a) / 2;
};

const toSegment = (x: number, z: number, [ax, az]: V2, [bx, bz]: V2): number => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
};

/** What's left of an outline on one side of the line through a along
    (ux, uz): the side toward (−uz, ux), which with x east and z south is on
    your right as you go along it (Sutherland and Hodgman's way). Fewer than
    three corners if nothing is. */
export function leftOf(r: V2[], [ax, az]: V2, ux: number, uz: number): V2[] {
  const side = ([x, z]: V2) => ux * (z - az) - uz * (x - ax);
  const out: V2[] = [];
  for (let k = 0; k < r.length; k++) {
    const [p, q] = [r[k], r[(k + 1) % r.length]];
    const [sp, sq] = [side(p), side(q)];
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  // (corners that fell on top of each other)
  return out.filter(([x, z], k) => {
    const [px, pz] = out[(k + out.length - 1) % out.length];
    return Math.hypot(x - px, z - pz) > 0.02;
  });
}

/** An outline and its courts as one line round: each court joined to the
    wall nearest it by a slit of no width, there and back, so that what cuts
    an outline cuts the courts with it. */
export function withCourts(outer: V2[], courts: V2[][]): V2[] {
  const signed = (r: V2[]) => r.reduce((a, [x, z], k) => a + x * r[(k + 1) % r.length][1] - r[(k + 1) % r.length][0] * z, 0);
  let out = outer;
  const way = Math.sign(signed(outer)) || 1;
  for (const court of courts) {
    if (court.length < 3) continue;
    // (a court goes round the other way from the wall it's in)
    const c = Math.sign(signed(court)) === way ? [...court].reverse() : court;
    let [bi, bj, best] = [0, 0, Infinity];
    out.forEach(([x, z], i) =>
      c.forEach(([cx, cz], j) => {
        const d = (x - cx) ** 2 + (z - cz) ** 2;
        if (d < best) [bi, bj, best] = [i, j, d];
      }),
    );
    out = [...out.slice(0, bi + 1), ...c.slice(bj), ...c.slice(0, bj + 1), ...out.slice(bi)];
  }
  return out;
}

/** Whether a piece of a building is worth keeping: some ground to it, and not a sliver */
const worth = (p: V2[]): boolean => {
  if (p.length < 3) return false;
  const area = areaOf(p);
  const round = p.reduce((n, [x, z], k) => n + Math.hypot(p[(k + 1) % p.length][0] - x, p[(k + 1) % p.length][1] - z), 0);
  return area > SCRAP && (2 * area) / round > THIN;
};

/** One straight stretch of a road's way through a building */
type Run = { from: V2; to: V2 };
/** A road's way through a building: its straight stretches, and how much of it there is */
type Through = { runs: Run[]; length: number };

/** The corners of a line of points, near enough: those it strays from by more than `by` if they're left out */
function corners(pts: V2[], by: number): V2[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let [far, at] = [0, 0];
  for (let k = 1; k + 1 < pts.length; k++) {
    const d = toSegment(pts[k][0], pts[k][1], a, b);
    if (d > far) [far, at] = [d, k];
  }
  if (far <= by) return [a, b];
  return [...corners(pts.slice(0, at + 1), by).slice(0, -1), ...corners(pts.slice(at), by)];
}

/** Where a road is inside a building (`within`), a metre at a time: each
    time it is, from where to where, bend by bend */
function runsThrough(line: V2[], within: (x: number, z: number) => boolean): Through[] {
  const out: Through[] = [];
  let pts: V2[] = [];
  const done = () => {
    let length = 0;
    for (let k = 1; k < pts.length; k++) length += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    if (length >= 4) {
      const bends = corners(pts, BEND);
      out.push({ length, runs: bends.slice(1).map((to, k) => ({ from: bends[k], to })) });
    }
    pts = [];
  };
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let s = k === 1 ? 0 : 1; s <= n; s++) {
      const at: V2 = [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n];
      if (within(at[0], at[1])) pts.push(at);
      else if (pts.length) done();
    }
  }
  done();
  return out;
}

/** One outline cut along a straight stretch of road through it: what stands
    either side and past its ends, and what's over the road */
function cut(r: V2[], run: Run, wide: number): { stands: V2[][]; over: V2[] | null } {
  const len = Math.hypot(run.to[0] - run.from[0], run.to[1] - run.from[1]);
  if (len < 0.5) return { stands: [r], over: null };
  const [ux, uz] = [(run.to[0] - run.from[0]) / len, (run.to[1] - run.from[1]) / len];
  const half = wide / 2 + MARGIN;
  // (across it, the way `leftOf` doesn't keep)
  const [nx, nz] = [uz, -ux];
  const side = (k: 1 | -1): V2 => [run.from[0] + nx * half * k, run.from[1] + nz * half * k];
  const stands = [leftOf(r, side(1), -ux, -uz), leftOf(r, side(-1), ux, uz)];
  let over = leftOf(leftOf(r, side(1), ux, uz), side(-1), -ux, -uz);
  // past each end of it, whatever more of the building the same line would cross stands as it did
  const ends: [V2, number, number][] = [
    [[run.from[0] - ux * PAST, run.from[1] - uz * PAST], -nx, -nz],
    [[run.to[0] + ux * PAST, run.to[1] + uz * PAST], nx, nz],
  ];
  for (const [at, ex, ez] of ends) {
    stands.push(leftOf(over, at, ex, ez));
    over = leftOf(over, at, -ex, -ez);
  }
  return { stands: stands.filter(worth), over: worth(over) ? over : null };
}

/** An outline cut along every stretch of road through it */
function cutAll(r: V2[], ways: { run: Run; w: number }[]): { stands: V2[][]; overs: { p: V2[]; run: Run }[] } {
  let stands: V2[][] = [r];
  const overs: { p: V2[]; run: Run }[] = [];
  for (const { run, w } of ways) {
    const next: V2[][] = [];
    for (const piece of stands) {
      const made = cut(piece, run, w);
      next.push(...made.stands);
      if (made.over) overs.push({ p: made.over, run });
    }
    stands = next;
  }
  return { stands, overs };
}

/** The buildings with ways opened through them where the roads run. Each
    keeps its place in the list (what else it's cut into goes on the end, so
    whatever counts back to a building still finds it); `ground`: how high
    the ground is at a place (x, z in metres). */
export function openWays<T extends Opened>(buildings: T[], roads: Way[], ground: (x: number, z: number) => number): T[] {
  if (!roads.length) return buildings;
  const lines = roads.map((w) => ({ line: ring(w.p), w: w.w })).filter((w) => w.line.length >= 2);
  const boxes = lines.map(({ line }) => {
    let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of line) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return [minX, minZ, maxX, maxZ];
  });
  const out = [...buildings];
  const more: T[] = [];
  buildings.forEach((b, at) => {
    // (what already starts above the ground, an upper tier, or what has a porch or a spire of its own, is left)
    if (b.m || b.o || b.l || b.t || b.h < 2.2 || b.p.length < 6) return;
    const r = ring(b.p);
    let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of r) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const courts = (b.q ?? []).map(ring).filter((c) => c.length >= 3);
    const within = (x: number, z: number) => inRing(x, z, r) && !courts.some((c) => inRing(x, z, c));
    const through: Through[] = [];
    const ways: { run: Run; w: number }[] = [];
    lines.forEach(({ line, w }, k) => {
      const box = boxes[k];
      if (box[0] > maxX || box[2] < minX || box[1] > maxZ || box[3] < minZ) return;
      for (const t of runsThrough(line, within)) {
        through.push(t);
        for (const run of t.runs) ways.push({ run, w });
      }
    });
    if (!ways.length) return;
    const base = b.y ?? Math.min(...r.map(([x, z]) => ground(x, z)));
    /** how far up from its base a part over a stretch of road starts, clear
        of the highest ground along it: room for a lorry, or under a low roof
        what room there is; nothing, if that's no room at all */
    const high = ({ from, to }: Run) => {
      const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      let top = -Infinity;
      for (let d = -PAST; d < len + PAST + 2; d += 2) {
        const t = Math.min(d, len + PAST) / len;
        top = Math.max(top, ground(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
      }
      return top - base;
    };
    const lift = (over: number): number | null => {
      if (b.h - (over + HEADROOM) >= SLAB) return Math.round((over + HEADROOM) * 10) / 10;
      return b.h - SLAB - over >= LOW ? Math.round((b.h - SLAB) * 10) / 10 : null;
    };
    const plain = (p: V2[], m?: number | null, q?: V2[][]): T => {
      const { q: _q, l: _l, t: _t, ...rest } = b;
      // (its walls are new ones: what was said of each wall of the old outline, and of the roof over it, doesn't hold)
      for (const key of ['f', 'j', 'z', 'g', 'r', 'e'] as const) delete (rest as Record<string, unknown>)[key];
      return { ...(rest as unknown as T), p: flat(p), y: base, ...(m ? { m } : {}), ...(q?.length ? { q: q.map(flat) } : {}) };
    };
    // A car park, or a roof over a yard: all of it over the ground, on
    // nothing. One too low for that is a canopy, a filling station's: a roof
    // and no more, as high as it must be to be gone under.
    const roof = (): T | null => {
      const over = Math.max(...ways.map(({ run }) => high(run)));
      const m = lift(over);
      if (m) return { ...b, y: base, m };
      // (on a hillside the road's over its roof, or near enough, and it was never in the way)
      if (over > STEP || b.h > HEADROOM + SLAB) return null;
      const { ...rest } = b;
      for (const key of ['r', 'e'] as const) delete (rest as Record<string, unknown>)[key];
      const up = Math.round((over + LOW) * 10) / 10;
      return { ...rest, y: base, m: up, h: Math.max(b.h, up + SLAB) };
    };
    // (only what's known for a car park or a shed, or is low enough to be a roof: a hall with drives through it is cut along them)
    if ((b.k === undefined ? b.h <= ROOFED : b.k === 'parking' || b.k === 'minor' || b.h <= ROOFED) && (through.reduce((n, t) => n + t.length, 0) > YARD || through.length > AISLES)) {
      const made = roof();
      if (made) {
        out[at] = made;
        return;
      }
    }
    // Cut along the roads. A court no cut comes to stays the court of what
    // it's in; one a cut runs into is cut with the outline
    const first = cutAll(r, ways);
    const home = (c: V2[], stands: V2[][]) => stands.findIndex((p) => c.every(([x, z], k) => inRing(x, z, p) && inRing((x + c[(k + 1) % c.length][0]) / 2, (z + c[(k + 1) % c.length][1]) / 2, p)));
    const whole = courts.filter((c) => home(c, first.stands) >= 0);
    const { stands, overs } = whole.length === courts.length ? first : cutAll(withCourts(r, courts.filter((c) => !whole.includes(c))), ways);
    if (!overs.length) return;
    const kept = stands.map((): V2[][] => []);
    for (const c of whole) kept[home(c, stands)]?.push(c);
    // the biggest of what stands keeps the building's place, and its name
    const order = stands.map((_, k) => k).sort((p, q) => areaOf(stands[q]) - areaOf(stands[p]));
    const lintels = overs.map((o) => ({ p: o.p, m: lift(high(o.run)) })).filter((o) => o.m);
    if (order.length) {
      out[at] = plain(stands[order[0]], null, kept[order[0]]);
      for (const k of order.slice(1)) more.push({ ...plain(stands[k], null, kept[k]), n: undefined });
      for (const o of lintels) more.push({ ...plain(o.p, o.m), n: undefined });
    } else {
      // (nothing of it stands clear of the roads: a roof over them, all of it)
      out[at] = roof() ?? b;
    }
  });
  return more.length ? [...out, ...more] : out;
}

/* --- Streets the builder left out ----------------------------------------------------- */

/** The stretches of street the builder left out because they run under a
    building (it leaves out every tunnel): where one road stops dead at a
    building's wall, heading into it, and another starts again at the wall
    opposite, heading away down the same line, the stretch between them. As
    roads the builder might have given: as wide as the two either side of it,
    on average. `cut`: whether a road's end is only where its chunk was cut
    (then the rest of it's in the next chunk, and it isn't an end at all). */
export function missingWays(buildings: Opened[], roads: Way[], cut: (x: number, z: number) => boolean): Way[] {
  const lines = roads.map((w) => ({ line: ring(w.p), w: w.w })).filter((w) => w.line.length >= 2);
  const walls = buildings.map((b) => (b.m || b.o || b.h < 2.2 || b.p.length < 6 ? null : ring(b.p)));
  type End = { x: number; z: number; ux: number; uz: number; w: number; b: number; used: boolean };
  const ends: End[] = [];
  lines.forEach(({ line, w }, at) => {
    for (const first of [true, false]) {
      const [x, z] = first ? line[0] : line[line.length - 1];
      const [px, pz] = first ? line[1] : line[line.length - 2];
      const l = Math.hypot(x - px, z - pz);
      if (l < 0.05 || cut(x, z)) continue;
      // (carries on into another road, at its end or its side: no dead end)
      if (lines.some((o, k) => k !== at && o.line.some((p, i) => i > 0 && toSegment(x, z, o.line[i - 1], p) < Math.max(1.2, o.w / 2 + 0.6)))) continue;
      const [ux, uz] = [(x - px) / l, (z - pz) / l];
      // against a wall, heading into the building behind it
      const b = walls.findIndex((r) => {
        if (!r) return false;
        if (inRing(x, z, r)) return true;
        let d = Infinity;
        for (let k = 0; k < r.length; k++) d = Math.min(d, toSegment(x, z, r[k], r[(k + 1) % r.length]));
        return d <= 7 && inRing(x + ux * (d + 2), z + uz * (d + 2), r);
      });
      if (b >= 0) ends.push({ x, z, ux, uz, w, b, used: false });
    }
  });
  const out: Way[] = [];
  for (const a of ends) {
    if (a.used) continue;
    let best: { c: End; gap: number } | null = null;
    for (const c of ends) {
      if (c === a || c.used || c.b !== a.b) continue;
      const [dx, dz] = [c.x - a.x, c.z - a.z];
      const gap = Math.hypot(dx, dz);
      if (gap < 4 || gap > 220) continue;
      // facing each other down one line, and neither far off it
      const along = (dx * a.ux + dz * a.uz) / gap;
      const back = -(dx * c.ux + dz * c.uz) / gap;
      const side = Math.abs(dx * -a.uz + dz * a.ux);
      if (along < 0.94 || back < 0.94 || side > Math.max(4, gap * 0.12)) continue;
      if (!best || gap < best.gap) best = { c, gap };
    }
    if (!best) continue;
    a.used = best.c.used = true;
    out.push({ p: [a.x, a.z, best.c.x, best.c.z].map((v) => Math.round(v * 10)), w: Math.round(((a.w + best.c.w) / 2) * 10) / 10 });
  }
  return out;
}
