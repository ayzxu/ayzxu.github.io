#!/usr/bin/env node
/* yards — the lawns and trees the map doesn't have, from the air.

   The campus is mapped lawn by lawn and tree by tree. The streets round it
   mostly aren't: north of Forbes and east of Margaret Morrison the map has
   houses and roads and nothing between them, where the photograph has
   gardens under an unbroken canopy. Set against the photograph on a 4 m
   grid, a quarter of the open ground was green in the picture and bare in
   the map, and whole blocks hadn't a tree.

   This reads the campus's own aerial photograph (public/campus-aerial.jpg,
   from fetch-aerial.mjs) at 4 m a pixel and writes src/data/campusYards.json:

     lawn    the cells that are green in the photograph (or, in a street of
             gardens off the campus, in shadow), where the map has
             nothing at all: no building, road, path, car park, plaza,
             water, nor any lawn or wood of its own (a bit a cell, row by
             row from the north-west, base64)
     trees   a tree where the photograph shows a crown (dark and green, as
             the world builder has it: tools/world/build-world.mjs), no
             nearer than 7 m to another or to one the map has; x, z in
             decimetres, as campus.json's are

   The heart of the campus (the Cut, the Mall, the lawns from Hamerschlag to
   the Fine Arts) is left exactly as mapped. In the rest of the campus's own
   rectangle only what's green counts, not what's in shadow: its buildings
   are big, and the courts in their shadow are paved. campus.json isn't
   touched.

     node tools/campus/yards.mjs [photo.png]

   The photograph has to be a PNG the size of the grid (it says what size if
   it isn't). From the JPEG, on a Mac:

     sips -s format png -z 328 432 public/campus-aerial.jpg --out tools/campus/cache/aerial-4m.png

   or with ImageMagick: magick public/campus-aerial.jpg -resize '432x328!' …
   Each scales a little differently, so a cell here and there differs
   between them. For the same PNG the result is always the same. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../world/geo.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const data = JSON.parse(readFileSync(join(repo, 'src', 'data', 'campus.json'), 'utf8'));
const photoFile = resolve(process.argv[2] ?? join(here, 'cache', 'aerial-4m.png'));

const CELL = 4;
/** No two trees nearer than this (m) */
const APART = 7;
const t = data.terrain;
const [x0, z0] = [t.x0, t.z0];
const cols = Math.round(((t.cols - 1) * t.cell) / CELL);
const rows = Math.round(((t.rows - 1) * t.cell) / CELL);
/** The heart of the campus, drawn by hand lawn by lawn and tree by tree: the
    Cut, the Mall, the lawns from Hamerschlag to the Fine Arts. Left exactly
    as mapped. */
const heart = (x, z) => x > -340 && x < 120 && z > -110 && z < 260;
/** The campus's wider rectangle (world.ts groundMask keeps its gardens out of
    the same): its own buildings, and big ones, with paved courts in their shadow */
const quads = (x, z) => z > -165 && z < 340 && Math.abs(x) < 470;

if (!existsSync(photoFile)) {
  console.error(`no photograph at ${photoFile}\nmake it ${cols} × ${rows} from public/campus-aerial.jpg: see the top of this file`);
  process.exit(1);
}
const img = decodePng(readFileSync(photoFile));
if (img.width !== cols || img.height !== rows) {
  console.error(`the photograph is ${img.width} × ${img.height}: it has to be ${cols} × ${rows} (${CELL} m a pixel)`);
  process.exit(1);
}

/* --- What the map has, on the grid ------------------------------------------------ */

const FREE = 0;
const GREEN = 1;
const HARD = 2;
const BUILT = 3;
const WAY = 4;
const map = new Uint8Array(cols * rows);
const pts = (flat) => {
  const out = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i] / 10, flat[i + 1] / 10]);
  return out;
};
const cx = (i) => x0 + (i + 0.5) * CELL;
const cz = (j) => z0 + (j + 0.5) * CELL;
/** Every cell whose middle is inside a ring */
function fill(ring, value) {
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const j0 = Math.max(0, Math.floor((minZ - z0) / CELL));
  const j1 = Math.min(rows - 1, Math.floor((maxZ - z0) / CELL));
  for (let j = j0; j <= j1; j++) {
    const z = cz(j);
    const cuts = [];
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k];
      const [bx, bz] = ring[(k + 1) % ring.length];
      if (az > z !== bz > z) cuts.push(ax + ((z - az) / (bz - az)) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const a = Math.max(0, Math.ceil((cuts[k] - x0) / CELL - 0.5));
      const b = Math.min(cols - 1, Math.floor((cuts[k + 1] - x0) / CELL - 0.5));
      for (let i = a; i <= b; i++) map[j * cols + i] = value;
    }
  }
}
for (const a of data.areas) fill(pts(a.p), a.k === 'grass' || a.k === 'field' || a.k === 'wood' ? GREEN : HARD);
for (const b of data.buildings) fill(pts(b.p), BUILT);
// the roads and paths, with a metre to spare either side
for (const p of data.paths) {
  const q = pts(p.p);
  const reach = p.w / 2 + 1;
  const r = Math.ceil(reach / CELL);
  for (let k = 0; k + 1 < q.length; k++) {
    const [ax, az] = q[k];
    const [bx, bz] = q[k + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
    for (let s = 0; s <= n; s++) {
      const [x, z] = [ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n];
      const [ci, cj] = [Math.floor((x - x0) / CELL), Math.floor((z - z0) / CELL)];
      for (let j = Math.max(0, cj - r); j <= Math.min(rows - 1, cj + r); j++) {
        for (let i = Math.max(0, ci - r); i <= Math.min(cols - 1, ci + r); i++) {
          if (map[j * cols + i] !== BUILT && Math.hypot(cx(i) - x, cz(j) - z) <= reach + CELL / 2) map[j * cols + i] = WAY;
        }
      }
    }
  }
}

/* --- What the photograph has ------------------------------------------------------- */

const rgb = (i, j) => {
  const o = (j * cols + i) * img.bpp;
  return [img.px[o], img.px[o + 1], img.px[o + 2]];
};
/** Something growing: greener than it's red or blue */
const growing = ([r, g, b]) => g > r * 1.04 && g > b * 1.12 && g > 40;
/** A tree's crown: dark and green, which lawns and roofs aren't (build-world.mjs has the same) */
const crown = ([r, g, b]) => {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return g > r + 5 && g > b + 8 && lum < 112 && lum > 22;
};

/** In shadow: under the trees and behind the houses the photograph is dark
    and no colour at all. Off the roads and the car parks, which the map has,
    what's in shadow in a street of gardens is a garden far more often than a
    drive (`leafy`, below, says which streets those are) */
const shaded = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b < 62;

const open = (i, j) => map[j * cols + i] === FREE && !heart(cx(i), cz(j));
const green = new Uint8Array(cols * rows);
for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (open(i, j) && (growing(rgb(i, j)) || crown(rgb(i, j)))) green[j * cols + i] = 1;
/** How much of the open ground within three cells of one is green (0…1): a
    street of gardens, or one of courts and alleys between blocks of flats */
const leafy = (i, j) => {
  let [of, on] = [0, 0];
  for (let b = Math.max(0, j - 3); b <= Math.min(rows - 1, j + 3); b++) {
    for (let a = Math.max(0, i - 3); a <= Math.min(cols - 1, i + 3); a++) {
      if (map[b * cols + a] !== FREE) continue;
      of++;
      on += green[b * cols + a];
    }
  }
  return of ? on / of : 0;
};
let lawn = new Uint8Array(green);
for (let j = 0; j < rows; j++) {
  for (let i = 0; i < cols; i++) {
    // a shadow is a garden's only where the gardens are: not among the
    // campus's own big buildings, whose courts are paved, nor between the
    // blocks of flats in Oakland, where it lies on alleys and yards of tarmac
    if (!green[j * cols + i] && open(i, j) && shaded(rgb(i, j)) && !quads(cx(i), cz(j)) && leafy(i, j) >= 0.35) lawn[j * cols + i] = 1;
  }
}
// tidied: a bare cell with green nearly all round it is a shadow on a lawn,
// and a green one with next to none is a car or an awning
const round = (of, i, j) => {
  let n = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && i + a >= 0 && i + a < cols && j + b >= 0 && j + b < rows) n += of[(j + b) * cols + i + a];
  return n;
};
const tidy = new Uint8Array(lawn);
for (let j = 0; j < rows; j++) {
  for (let i = 0; i < cols; i++) {
    const n = round(lawn, i, j);
    if (!lawn[j * cols + i] && n >= 6 && open(i, j)) tidy[j * cols + i] = 1;
    if (lawn[j * cols + i] && n <= 1) tidy[j * cols + i] = 0;
  }
}
lawn = tidy;

/* --- Trees --------------------------------------------------------------------------- */

/** A cell's own number, the same every run: the order they're tried in, and where in the cell the tree stands */
const hash = (i, j, salt) => {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(j + 1, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/** Clear of every wall and road: nothing built or paved in the cells round it */
const clear = (i, j) => {
  for (let b = -1; b <= 1; b++) {
    for (let a = -1; a <= 1; a++) {
      const v = map[Math.min(rows - 1, Math.max(0, j + b)) * cols + Math.min(cols - 1, Math.max(0, i + a))];
      if (v === BUILT || v === WAY) return false;
    }
  }
  return true;
};
const BUCKET = 8;
const near = new Map();
const key = (x, z) => `${Math.floor(x / BUCKET)},${Math.floor(z / BUCKET)}`;
const put = (x, z) => {
  const k = key(x, z);
  if (!near.has(k)) near.set(k, []);
  near.get(k).push([x, z]);
};
const crowded = (x, z) => {
  for (let b = -1; b <= 1; b++) {
    for (let a = -1; a <= 1; a++) {
      for (const [tx, tz] of near.get(key(x + a * BUCKET, z + b * BUCKET)) ?? []) if (Math.hypot(tx - x, tz - z) < APART) return true;
    }
  }
  return false;
};
for (const [x, z] of [...pts(data.trees), ...pts(data.woodTrees)]) put(x, z);
/** Whether a spot is on a pitch, or within 12 m of one: the engine lays its
    pitches out a little bigger than the map draws them, with room to run off */
const fields = data.areas.filter((a) => a.k === 'field').map((a) => pts(a.p));
const byPitch = (x, z) =>
  fields.some((ring) => {
    let inside = false;
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k];
      const [bx, bz] = ring[(k + 1) % ring.length];
      if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < 12) return true;
    }
    return inside;
  });
const spots = [];
for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (open(i, j) && crown(rgb(i, j)) && clear(i, j)) spots.push([hash(i, j, 0), i, j]);
spots.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
const trees = [];
for (const [, i, j] of spots) {
  const x = Math.round((cx(i) + (hash(i, j, 1) - 0.5) * 2.4) * 10) / 10;
  const z = Math.round((cz(j) + (hash(i, j, 2) - 0.5) * 2.4) * 10) / 10;
  // (none on the very edge of the map: the city beyond has trees of its own)
  if (crowded(x, z) || heart(x, z) || byPitch(x, z) || x < x0 + 6 || z < z0 + 6 || x > x0 + cols * CELL - 6 || z > z0 + rows * CELL - 6) continue;
  put(x, z);
  trees.push(Math.round(x * 10), Math.round(z * 10));
}

/* --- Written out -------------------------------------------------------------------- */

const bits = new Uint8Array(Math.ceil((cols * rows) / 8));
let cells = 0;
for (let k = 0; k < cols * rows; k++) {
  if (!lawn[k]) continue;
  bits[k >> 3] |= 1 << (k & 7);
  cells++;
}
const out = { cell: CELL, x0, z0, cols, rows, lawn: Buffer.from(bits).toString('base64'), trees };
const json = JSON.stringify(out);
writeFileSync(join(repo, 'src', 'data', 'campusYards.json'), json);
console.log(`campusYards.json: ${(json.length / 1024).toFixed(0)} KB: ${cells} cells of lawn (${((cells * CELL * CELL) / 1e4).toFixed(1)} ha), ${trees.length / 2} trees`);
