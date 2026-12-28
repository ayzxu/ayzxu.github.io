/* specks — the fine speckle that's laid over a wall, a roof or a mown field, so
   that nothing's a flat colour close to.

   Each of them used to be a dot of its own, painted one at a time: a couple of
   hundred thousand of them, all told, while you waited to be let in. Now
   a square of them is painted once, for each size there is, and laid over whatever it's for, starting from
   somewhere else each time. */

/** the square's side (px) */
const TILE = 256;
const tiles = new Map<string, HTMLCanvasElement>();

/** `dot`: how big one is (px: from, to); `each`: one to so many pixels; `paint`: what colour, for each (rnd: 0 … 1) */
function tile(key: string, dot: [number, number], each: number, paint: (rnd: () => number) => string): HTMLCanvasElement {
  const had = tiles.get(key);
  if (had) return had;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const c = canvas.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (TILE * TILE) / each; i++) {
    c.fillStyle = paint(rnd);
    const [x, y, w, h] = [rnd() * TILE, rnd() * TILE, dot[0] + rnd() * (dot[1] - dot[0]), dot[0] + rnd() * (dot[1] - dot[0])];
    // (over the edge, and on from the other side: it's to meet itself)
    for (const ox of x + w > TILE ? [0, -TILE] : [0]) for (const oy of y + h > TILE ? [0, -TILE] : [0]) c.fillRect(x + ox, y + oy, w, h);
  }
  tiles.set(key, canvas);
  return canvas;
}

/** Laid over the whole of a canvas (as much of it as isn't clipped), `alpha` strong, from somewhere that goes by `seed` */
function lay(c: CanvasRenderingContext2D, t: HTMLCanvasElement, alpha: number, seed: number) {
  const { width, height } = c.canvas;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = alpha;
  const from = [(seed * 97) % TILE, (seed * 57) % TILE];
  c.fillStyle = c.createPattern(t, 'repeat')!;
  c.translate(-from[0], -from[1]);
  c.fillRect(from[0], from[1], width, height);
  c.restore();
}

/** Light and dark, `amount` at the most, up to 1 + `grain` pixels across */
export function speckle(c: CanvasRenderingContext2D, seed: number, amount: number, grain = 2) {
  const t = tile(`both ${grain}`, [1, 1 + grain], 14, (r) => (r() < 0.5 ? `rgba(0,0,0,${r()})` : `rgba(255,255,255,${r()})`));
  lay(c, t, amount, seed);
}

/** All the one colour, `alpha` strong and `size` pixels across: one to every so many (`each`) of the canvas's */
export function flecks(c: CanvasRenderingContext2D, colour: string, alpha: number, size: number, each: number) {
  lay(c, tile(`${colour} ${size.toFixed(1)} ${Math.round(each)}`, [size, size], each, () => colour), alpha, 1);
}
