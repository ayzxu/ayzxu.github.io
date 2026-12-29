/* streetGrade — the ground under a city's streets, made for them.

   The ground beyond the campus is the land as it was measured, a height
   every 8 or 16 metres, and knows nothing of streets. A street laid on it
   took every fold of it: along the street, a crease wherever two of the
   ground's triangles met (a jolt every few metres, on a hill); across it,
   whatever way the hillside tilted, the uphill half of the road under the
   ground and the downhill half over it.

   So a street's own line up the hill is drawn first (the ground along its
   middle, with the folds taken out of it), and the ground is moved to it:
   level across the street and its pavements at the height of its middle,
   easing back to the hill beyond. The campus's own streets have had this
   from the start (world.ts, `grade`); this is the same for a chunk of a
   city, as a grid of how far the ground's moved (a finer grid than the
   ground's own, so a street 8 m wide can be level on ground 16 m coarse).

   A chunk knows only its own streets, and its ground has to meet the next
   chunk's along their edge: so on the edge nothing counts but the streets
   that are cut there (which the next chunk has the other half of, and makes
   the same of), and everything else fades out toward it.

   Nothing here knows of three.js or of the world: lines and a ground in,
   a grid out. */

type V2 = [number, number];

/** A street: its middle (metres), half its width, and how wide a pavement it has each side, if it has them */
export type Street = { line: V2[]; half: number; kerb?: number };

/** How far apart the grid's points are (m) */
export const GRADE_CELL = 4;
/** How far past a street's edge the ground is level (m), and how far beyond that it eases back to the hill */
const FLAT = 3.6;
const EASE = 9;
/** The most the ground's moved (m): more than that isn't a hillside's tilt, it's a bank or a cutting, and stays one */
const MOST = 2;
/** How far in from a chunk's edge its own streets count in full (m) */
const FADE = 8;
/** How far apart a street's line is looked at (m) */
const EVERY = 2;

/** How far round a deck the ground's left as it was (m) */
const KEPT = 3;

const smooth = (t: number) => t * t * (3 - 2 * t);
const toSegment = (x: number, z: number, [ax, az]: V2, [bx, bz]: V2): number => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
};

/** A street's line as points `EVERY` apart, and how far along each is */
function stations(line: V2[]): { x: number; z: number; d: number }[] {
  const out = [{ x: line[0][0], z: line[0][1], d: 0 }];
  let run = 0;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const n = Math.max(1, Math.round(len / EVERY));
    for (let s = 1; s <= n; s++) out.push({ x: a[0] + ((b[0] - a[0]) * s) / n, z: a[1] + ((b[1] - a[1]) * s) / n, d: run + (len * s) / n });
    run += len;
  }
  return out;
}

/** Heights along a line with the folds taken out: each the mean of those
    round it, nearer ones counting for more (a bell `sigma` metres wide). Past
    either end the line's taken to carry on as it was going (turned about
    its end), so an end stays at its own height, and two streets that meet
    end to end still meet. `d`: how far along each height is. */
export function eased(d: number[], h: number[], sigma: number): number[] {
  const n = h.length;
  const total = d[n - 1];
  if (n < 3 || sigma <= 0 || total < EVERY * 2) return [...h];
  // evenly along it
  const m = Math.max(2, Math.round(total / EVERY));
  const step = total / m;
  const even = new Array<number>(m + 1);
  for (let k = 0, i = 0; k <= m; k++) {
    const at = k * step;
    while (i + 2 < n && d[i + 1] < at) i++;
    const t = Math.max(0, Math.min(1, (at - d[i]) / (d[i + 1] - d[i] || 1)));
    even[k] = h[i] + (h[i + 1] - h[i]) * t;
  }
  /** (past an end: as far the other side of the end's own height as the line is this side of it) */
  const get = (k: number): number => (k < 0 ? 2 * even[0] - get(Math.min(m, -k)) : k > m ? 2 * even[m] - get(Math.max(0, 2 * m - k)) : even[k]);
  // (no further than the line is long: turned about an end once, not over and over)
  const reach = Math.min(m, Math.ceil((sigma * 3) / step));
  const bell = Array.from({ length: reach + 1 }, (_, k) => Math.exp(-((k * step) ** 2) / (2 * sigma * sigma)));
  const weight = bell.reduce((a, w, k) => a + (k ? 2 * w : w), 0);
  const done = even.map((_, k) => {
    let sum = even[k] * bell[0];
    for (let j = 1; j <= reach; j++) sum += (get(k - j) + get(k + j)) * bell[j];
    return sum / weight;
  });
  return d.map((at) => {
    const k = Math.min(m - 1, Math.floor(at / step));
    const t = at / step - k;
    return done[k] + (done[k + 1] - done[k]) * t;
  });
}

/** How far the ground's to be moved for a chunk's streets: a grid of
    `size / GRADE_CELL + 1` points a side, row by row from (x0, z0), or null
    where there's nothing to move. `base`: the ground as it is; `sigma`: how wide
    the folds taken out of a street's line are (about half the ground's own
    spacing); `keep`: the decks, whose ground stays as it is. */
export function gradeStreets(streets: Street[], base: (x: number, z: number) => number, box: { x0: number; z0: number; size: number }, sigma = 8, keep: Street[] = []): Float32Array | null {
  const { x0, z0, size } = box;
  const n = Math.round(size / GRADE_CELL);
  const side = n + 1;
  // For each point, of every street in reach of it: how much the street has
  // to say there (all of it on the street and its pavements, less and less
  // beyond), and its middle's height where it's nearest. Where two streets
  // meet, each says less the further off its middle is, and the ground's
  // between the two: a crossing on a hill is warped, not stepped. The same
  // again, apart, for the ends of the streets that are cut at the chunk's edge.
  const sets = [0, 1].map(() => ({ most: new Float32Array(side * side), sum: new Float32Array(side * side), by: new Float32Array(side * side) }));
  // (one street at a time: where each point is nearest it)
  const near = new Float32Array(side * side);
  const high = new Float32Array(side * side);
  const mine = new Int32Array(side * side).fill(-1);
  /** which edges of the chunk a point's on: 1 west, 2 east, 4 north, 8 south. (Right on it: a street's cut on the
      edge to the decimetre, and one that only ends near it isn't cut at all, and the chunk across knows nothing of it.) */
  const edgeOf = (x: number, z: number) => (x <= x0 + 0.051 ? 1 : 0) | (x >= x0 + size - 0.051 ? 2 : 0) | (z <= z0 + 0.051 ? 4 : 0) | (z >= z0 + size - 0.051 ? 8 : 0);
  const fall = (d: number, level0: number) => (d <= level0 ? 1 : d >= level0 + EASE ? 0 : smooth(1 - (d - level0) / EASE));
  let any = false;
  let turn = 0;
  for (const s of streets) {
    if (s.line.length < 2) continue;
    const st = stations(s.line);
    if (st.length < 2) continue;
    const level = eased(
      st.map((p) => p.d),
      st.map((p) => base(p.x, p.z)),
      sigma,
    );
    const level0 = FLAT + (s.kerb ?? 0);
    const reach = s.half + level0 + EASE;
    /** the edges of the chunk it's cut on */
    const crossed = edgeOf(st[0].x, st[0].z) | edgeOf(st[st.length - 1].x, st[st.length - 1].z);
    /** the points in reach of some of the street (all of it, or the ends of it that are cut), each with the height where it's nearest */
    const spread = (which: 0 | 1, only = -1) => {
      const id = turn++;
      const touched: number[] = [];
      st.forEach((p, k) => {
        if (only >= 0 && k !== only) return;
        /** which edge of the chunk it's cut on (in a corner, which is four chunks', neither) */
        const ends = which ? edgeOf(p.x, p.z) : 0;
        if (which && (!ends || (ends & 3 && ends & 12))) return;
        const c0 = Math.max(0, Math.ceil((p.x - reach - x0) / GRADE_CELL));
        const c1 = Math.min(n, Math.floor((p.x + reach - x0) / GRADE_CELL));
        const r0 = Math.max(0, Math.ceil((p.z - reach - z0) / GRADE_CELL));
        const r1 = Math.min(n, Math.floor((p.z + reach - z0) / GRADE_CELL));
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) {
            const d = Math.hypot(x0 + c * GRADE_CELL - p.x, z0 + r * GRADE_CELL - p.z);
            if (d >= reach) continue;
            // (on an edge of the chunk, only what's cut on that edge: the chunk across it knows no other)
            if (which) {
              const on = edgeOf(x0 + c * GRADE_CELL, z0 + r * GRADE_CELL);
              if (on && !(on & ends)) continue;
            }
            const i = r * side + c;
            if (mine[i] !== id) {
              mine[i] = id;
              near[i] = Infinity;
              touched.push(i);
            }
            if (d < near[i]) [near[i], high[i]] = [d, level[k]];
          }
      });
      const set = sets[which];
      for (const i of touched) {
        // (a street fades out toward an edge of the chunk it doesn't cross: the chunk across it knows nothing of it.
        // One that's cut there is known to both, and counts right up to it)
        let fade = 1;
        if (!which) {
          const [c, r] = [i % side, Math.floor(i / side)];
          const to = [c, n - c, r, n - r];
          for (let e = 0; e < 4; e++) if (!(crossed & (1 << e))) fade = Math.min(fade, (to[e] * GRADE_CELL) / FADE);
          if (fade <= 0) continue;
        }
        const say = (1 - near[i] / reach) ** 2 * fade;
        set.most[i] = Math.max(set.most[i], fall(near[i] - s.half, level0) * fade);
        set.sum[i] += say;
        set.by[i] += say * high[i];
        any = true;
      }
    };
    spread(0);
    // (each cut end by itself: the chunk across the edge may have the two ends of one street here as the ends of two)
    spread(1, 0);
    spread(1, st.length - 1);
  }
  if (!any) return null;
  const out = new Float32Array(side * side);
  let moved = false;
  const [own, ends] = sets;
  for (let r = 0; r <= n; r++)
    for (let c = 0; c <= n; c++) {
      const i = r * side + c;
      // (a corner is four chunks': left as it is)
      if ((r === 0 || r === n) && (c === 0 || c === n)) continue;
      // (on the chunk's edge itself, only the ends that are cut there: the same from either side)
      const edge = r === 0 || r === n || c === 0 || c === n;
      const w = edge ? ends.most[i] : Math.max(own.most[i], ends.most[i]);
      const said = edge ? ends.sum[i] : own.sum[i] + ends.sum[i];
      if (w <= 0 || said <= 0) continue;
      const to = (edge ? ends.by[i] : own.by[i] + ends.by[i]) / said;
      const [x, z] = [x0 + c * GRADE_CELL, z0 + r * GRADE_CELL];
      // (what was measured where it stands, a deck's ends on the ground, keeps the ground it was measured on)
      let held = 1;
      if (!edge)
        for (const k of keep)
          for (let j = 1; j < k.line.length && held > 0; j++) {
            const d = toSegment(x, z, k.line[j - 1], k.line[j]) - k.half;
            if (d < KEPT + EASE) held = Math.min(held, d <= KEPT ? 0 : smooth((d - KEPT) / EASE));
          }
      if (held <= 0) continue;
      const here = base(x, z);
      const by = Math.max(-MOST, Math.min(MOST, to - here)) * w * held;
      // (less than a kerb's worth of a kerb: not worth drawing the ground fine for)
      if (Math.abs(by) < 0.02) continue;
      out[i] = by;
      moved = true;
    }
  return moved ? out : null;
}

/** How far the ground's moved at a place, from the grid: on the same two
    triangles a cell as the ground itself (so it's still flat triangles,
    and what's stood on is what's drawn) */
export function gradeAt(grid: Float32Array, x0: number, z0: number, size: number, x: number, z: number): number {
  if (x < x0 || x > x0 + size || z < z0 || z > z0 + size) return 0;
  const n = Math.round(size / GRADE_CELL);
  const side = n + 1;
  const gx = Math.min(n - 1e-6, (x - x0) / GRADE_CELL);
  const gz = Math.min(n - 1e-6, (z - z0) / GRADE_CELL);
  const c = Math.floor(gx);
  const r = Math.floor(gz);
  const fx = gx - c;
  const fz = gz - r;
  const i = r * side + c;
  const a = grid[i];
  const b = grid[i + 1];
  const d = grid[i + side];
  if (fx + fz <= 1) return a + (b - a) * fx + (d - a) * fz;
  const e = grid[i + side + 1];
  return e + (d - e) * (1 - fx) + (b - e) * (1 - fz);
}

/** Whether the ground's moved anywhere in a box of it, its edges included */
export function gradedIn(grid: Float32Array, x0: number, z0: number, size: number, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.round(size / GRADE_CELL);
  const side = n + 1;
  const c0 = Math.max(0, Math.round((ax - x0) / GRADE_CELL));
  const c1 = Math.min(n, Math.round((bx - x0) / GRADE_CELL));
  const r0 = Math.max(0, Math.round((az - z0) / GRADE_CELL));
  const r1 = Math.min(n, Math.round((bz - z0) / GRADE_CELL));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (grid[r * side + c] !== 0) return true;
  return false;
}
