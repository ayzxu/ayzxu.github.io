/* terrain — turning the terrain tiles' coarse, noisy height grid into the
   smooth ground the campus stands on.

   The tiles' heights are 8 m apart and rounded to a decimetre, and they're
   noisy: from one post to the next the slope wobbles by a few tenths of a
   metre (half of all neighbouring curvatures flip sign, as pure noise does),
   and drawn as 8 m triangles the ground folds by 8° or more at every other
   edge, 20°+ in places. Walking it, you bob over every fold; the camera
   sees through the sharpest.

   So: the heights are eased once with their neighbours (1-2-1 each way),
   then a uniform cubic B-spline through them is sampled `k` times per cell.
   (A Catmull-Rom spline, which keeps every post's height, keeps the noise
   too: still 13° folds at the 99th percentile, against under 5° this way.)
   The B-spline is smooth (no folds of its own), never overshoots, and
   leaves a straight slope exactly as it was, so the hills keep their shape
   and only the noise goes. */

/** How hard the heights are eased with their neighbours before the spline
    (1: a full 1-2-1) */
export const EASE = 1;

/** A height grid: `cols` × `rows` posts, row by row */
export type HeightGrid = { heights: Float32Array; cols: number; rows: number };

/** One past each end, carrying the slope on (so a straight slope stays straight) */
const before = (a: number, b: number) => 2 * a - b;

/** Ease each post toward its neighbours along one axis, by `w`: (1, 2, 1) / 4 at 1 */
function ease(src: Float32Array, cols: number, rows: number, alongRows: boolean, w: number): Float32Array {
  const out = new Float32Array(src.length);
  const n = alongRows ? cols : rows;
  const lines = alongRows ? rows : cols;
  const step = alongRows ? 1 : cols;
  for (let l = 0; l < lines; l++) {
    const o = alongRows ? l * cols : l;
    for (let i = 0; i < n; i++) {
      const h = src[o + i * step];
      if (n < 2) {
        out[o + i * step] = h;
        continue;
      }
      const prev = i > 0 ? src[o + (i - 1) * step] : before(h, src[o + step]);
      const next = i < n - 1 ? src[o + (i + 1) * step] : before(h, src[o + (n - 2) * step]);
      out[o + i * step] = h + (w * (prev - 2 * h + next)) / 4;
    }
  }
  return out;
}

/** Sample a cubic B-spline through `n` control values (spaced 1 apart)
    at k points per span, n·k − k + 1 in all, from the first to the last */
function spline(get: (i: number) => number, n: number, k: number, put: (j: number, v: number) => void) {
  const at = (i: number) => (i < 0 ? before(get(0), get(1)) : i >= n ? before(get(n - 1), get(n - 2)) : get(i));
  const m = (n - 1) * k + 1;
  for (let j = 0; j < m; j++) {
    const c = Math.min(Math.floor(j / k), n - 2);
    const t = j / k - c;
    const t2 = t * t;
    const t3 = t2 * t;
    const w0 = (1 - t) ** 3 / 6;
    const w1 = (3 * t3 - 6 * t2 + 4) / 6;
    const w2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
    const w3 = t3 / 6;
    put(j, w0 * at(c - 1) + w1 * at(c) + w2 * at(c + 1) + w3 * at(c + 2));
  }
}

/** The smooth ground through a height grid: eased, then sampled k times
    finer along each axis (the corners stay where they were) */
export function smoothTerrain(raw: Float32Array, cols: number, rows: number, k: number, w = EASE): HeightGrid {
  if (cols < 2 || rows < 2 || k < 1) return { heights: Float32Array.from(raw), cols, rows };
  const eased = w > 0 ? ease(ease(raw, cols, rows, true, w), cols, rows, false, w) : raw;
  const fc = (cols - 1) * k + 1;
  const fr = (rows - 1) * k + 1;
  // along each row, then down each column
  const wide = new Float32Array(fc * rows);
  for (let r = 0; r < rows; r++)
    spline(
      (i) => eased[r * cols + i],
      cols,
      k,
      (j, v) => (wide[r * fc + j] = v),
    );
  const heights = new Float32Array(fc * fr);
  for (let c = 0; c < fc; c++)
    spline(
      (i) => wide[i * fc + c],
      rows,
      k,
      (j, v) => (heights[j * fc + c] = v),
    );
  return { heights, cols: fc, rows: fr };
}

/** The steepest fold (degrees) between neighbouring stretches of a height
    grid `cell` apart, along its rows and columns, at the given percentile */
export function foldAngle(g: HeightGrid, cell: number, percentile = 1): number {
  const folds: number[] = [];
  const slope = (a: number, b: number) => Math.atan((b - a) / cell);
  for (let r = 0; r < g.rows; r++)
    for (let c = 1; c < g.cols - 1; c++) {
      const i = r * g.cols + c;
      folds.push(Math.abs(slope(g.heights[i], g.heights[i + 1]) - slope(g.heights[i - 1], g.heights[i])));
    }
  for (let r = 1; r < g.rows - 1; r++)
    for (let c = 0; c < g.cols; c++) {
      const i = r * g.cols + c;
      folds.push(Math.abs(slope(g.heights[i], g.heights[i + g.cols]) - slope(g.heights[i - g.cols], g.heights[i])));
    }
  if (!folds.length) return 0;
  folds.sort((a, b) => a - b);
  return (folds[Math.min(folds.length - 1, Math.floor(percentile * (folds.length - 1)))] * 180) / Math.PI;
}

/** Feet on the floor, one frame on: up a slope or onto a kerb at once (eased
    up, they ran a hand's width into the hill all the way up it), down a
    slope with it, and only a step down eased in (the camera smooths the
    rest). `y` is where they were, `floor` where the floor is now. */
export function feetOn(y: number, floor: number, dt: number): number {
  return floor > y - 0.25 ? floor : y + (floor - y) * Math.min(1, dt * 20);
}
