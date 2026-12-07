/* world — the Carnegie Mellon campus as Three.js geometry, decoded from
   src/data/campus.json (built from OpenStreetMap and AWS terrain tiles by
   tools/campus/build-campus.mjs).

   Units are metres in a frame centred on the Cut: x east, z south, y up
   (metres above the lowest ground in the area). Geometry is merged by
   material, so the whole campus draws in a handful of calls. */

import * as THREE from 'three';
import raw from '../../data/campus.json';

export type BuildingStyle = 'cmu' | 'stone' | 'house' | 'plain';
type AreaKind = 'grass' | 'wood' | 'field' | 'parking' | 'water' | 'plaza';

type RawWorld = {
  meta: { origin: [number, number]; generated: string; credit: string };
  terrain: {
    cols: number;
    rows: number;
    x0: number;
    z0: number;
    cell: number;
    base: number;
    dm: string;
    cls: string;
  };
  buildings: {
    h: number;
    y: number;
    s: BuildingStyle;
    p: number[];
    q?: number[][];
    m?: number;
    n?: string;
    t?: number;
  }[];
  paths: { k: 'road' | 'walk'; w: number; p: number[]; b?: 1; y?: number; n?: string }[];
  areas: { k: AreaKind; p: number[]; n?: string }[];
  trees: number[];
  woodTrees: number[];
  landmarks: { n: string; x: number; z: number }[];
  fence: number[] | null;
};

const data = raw as unknown as RawWorld;

export const CREDIT = data.meta.credit;

function decodeBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** decimetre pairs → metre [x, z] points */
function points(flat: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < flat.length; i += 2) out.push([flat[i] / 10, flat[i + 1] / 10]);
  return out;
}

/* --- Terrain ---------------------------------------------------------------- */

const T = data.terrain;
const heights = (() => {
  const dm = new Int16Array(decodeBase64(T.dm).buffer);
  const h = new Float32Array(dm.length);
  for (let i = 0; i < dm.length; i++) h[i] = dm[i] / 10;
  return h;
})();
const groundClass = decodeBase64(T.cls);

export const BOUNDS = {
  minX: T.x0,
  minZ: T.z0,
  maxX: T.x0 + (T.cols - 1) * T.cell,
  maxZ: T.z0 + (T.rows - 1) * T.cell,
};

/** Ground height (m) at a point, bilinear over the terrain grid */
export function groundAt(x: number, z: number): number {
  const gx = Math.min(T.cols - 1.001, Math.max(0, (x - T.x0) / T.cell));
  const gz = Math.min(T.rows - 1.001, Math.max(0, (z - T.z0) / T.cell));
  const c = Math.floor(gx);
  const r = Math.floor(gz);
  const fx = gx - c;
  const fz = gz - r;
  const i = r * T.cols + c;
  return (
    (heights[i] * (1 - fx) + heights[i + 1] * fx) * (1 - fz) +
    (heights[i + T.cols] * (1 - fx) + heights[i + T.cols + 1] * fx) * fz
  );
}

export type GroundPalette = {
  pavement: THREE.Color;
  lawn: THREE.Color;
  woods: THREE.Color;
  field: THREE.Color;
  water: THREE.Color;
};

export function terrainGeometry(palette: GroundPalette): THREE.BufferGeometry {
  const n = T.cols * T.rows;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const byClass = [palette.pavement, palette.lawn, palette.woods, palette.field, palette.water];
  const tmp = new THREE.Color();
  for (let r = 0; r < T.rows; r++) {
    for (let c = 0; c < T.cols; c++) {
      const i = r * T.cols + c;
      pos[i * 3] = T.x0 + c * T.cell;
      pos[i * 3 + 1] = heights[i];
      pos[i * 3 + 2] = T.z0 + r * T.cell;
      // a little variation so lawns and woods aren't flat colour
      const jitter = 0.94 + (((c * 73856093) ^ (r * 19349663)) & 255) / 255 / 8;
      tmp.copy(byClass[groundClass[i]] ?? palette.pavement).multiplyScalar(jitter);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
  }
  const index: number[] = [];
  for (let r = 0; r < T.rows - 1; r++) {
    for (let c = 0; c < T.cols - 1; c++) {
      const i = r * T.cols + c;
      index.push(i, i + T.cols, i + 1, i + 1, i + T.cols, i + T.cols + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/* --- Buildings -------------------------------------------------------------- */

/** One window bay is BAY metres wide; one floor FLOOR metres tall. Facade
    textures hold 4 × 4 of them. */
export const BAY = 3.3;
export const FLOOR = 3.8;
const SINK = 2.5; // walls start below the ground, so a slope never shows a gap

export type Building = {
  ring: [number, number][];
  holes: [number, number][][];
  base: number;
  top: number;
  style: BuildingStyle;
  name?: string;
  spire?: number;
  /** axis-aligned bounds, for the collision grid */
  box: [number, number, number, number];
  centre: [number, number];
};

export const BUILDINGS: Building[] = data.buildings.map((b) => {
  const ring = points(b.p);
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  return {
    ring,
    holes: (b.q ?? []).map(points),
    base: b.y,
    top: b.y + b.h,
    style: b.s,
    name: b.n,
    spire: b.t,
    box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    centre: [xs.reduce((a, v) => a + v, 0) / xs.length, zs.reduce((a, v) => a + v, 0) / zs.length],
  };
});

type GeometryParts = { pos: number[]; nor: number[]; uv: number[] };

const parts = (): GeometryParts => ({ pos: [], nor: [], uv: [] });

function toGeometry(p: GeometryParts): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  return g;
}

/** Walls around one ring. Rings come counter-clockwise (outer) or clockwise
    (holes) in x/z, so (dz, −dx) always faces away from the solid. */
function addWalls(out: GeometryParts, ring: [number, number][], y0: number, y1: number, floorBase: number) {
  let run = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const nx = dz / len;
    const nz = -dx / len;
    const u0 = run / (BAY * 4);
    const u1 = (run + len) / (BAY * 4);
    const v0 = (y0 - floorBase) / (FLOOR * 4);
    const v1 = (y1 - floorBase) / (FLOOR * 4);
    // a0 b1 b0, a0 a1 b1: wound to face (nx, nz)
    out.pos.push(ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz);
    for (let k = 0; k < 6; k++) out.nor.push(nx, 0, nz);
    out.uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1);
    run += len;
  }
}

function addRoof(out: GeometryParts, b: Building) {
  const contour = b.ring.map(([x, z]) => new THREE.Vector2(x, z));
  const holes = b.holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
  const all = [...contour, ...holes.flat()];
  for (const [a, c, d] of tris) {
    const p = [all[a], all[c], all[d]];
    // face up: in x/z with y up, that is (c−a)×(d−a) having a positive y
    const cross = (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x);
    const order = cross < 0 ? [0, 1, 2] : [0, 2, 1];
    for (const k of order) {
      out.pos.push(p[k].x, b.top, p[k].y);
      out.nor.push(0, 1, 0);
      out.uv.push(p[k].x / 12, p[k].y / 12);
    }
  }
}

/** Walls and roofs per style, merged */
export function buildingGeometry(): Record<BuildingStyle, { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry }> {
  const styles: BuildingStyle[] = ['cmu', 'stone', 'house', 'plain'];
  const acc = Object.fromEntries(styles.map((s) => [s, { walls: parts(), roofs: parts() }])) as Record<
    BuildingStyle,
    { walls: GeometryParts; roofs: GeometryParts }
  >;
  for (const b of BUILDINGS) {
    const a = acc[b.style];
    addWalls(a.walls, b.ring, b.base - SINK, b.top, b.base);
    for (const h of b.holes) addWalls(a.walls, h, b.base - SINK, b.top, b.base);
    addRoof(a.roofs, b);
  }
  return Object.fromEntries(
    styles.map((s) => [s, { walls: toGeometry(acc[s].walls), roofs: toGeometry(acc[s].roofs) }]),
  ) as Record<BuildingStyle, { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry }>;
}

/* --- Roads and paths: ribbons laid on the ground ------------------------------- */

export type PathPalette = { road: THREE.Color; walk: THREE.Color; deck: THREE.Color };

export function pathGeometry(palette: PathPalette): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const push = (x: number, y: number, z: number, c: THREE.Color) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
  };
  // roads first, then walks on top of them where they cross
  const ordered = [...data.paths].sort((a, b) => (a.k === b.k ? 0 : a.k === 'road' ? -1 : 1));
  for (const p of ordered) {
    const pts = points(p.p);
    const c = p.b ? palette.deck : p.k === 'road' ? palette.road : palette.walk;
    const lift = p.k === 'road' ? 0.12 : 0.2;
    const half = p.w / 2;
    // subdivide so a ribbon follows the hill instead of cutting through it
    const dense: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
      for (let s = 1; s <= steps; s++) dense.push([ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps]);
    }
    const yAt = (x: number, z: number) => (p.b ? Math.max(p.y ?? 0, groundAt(x, z)) + 0.4 : groundAt(x, z) + lift);
    for (let i = 1; i < dense.length; i++) {
      const [ax, az] = dense[i - 1];
      const [bx, bz] = dense[i];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const ox = (-(bz - az) / len) * half;
      const oz = ((bx - ax) / len) * half;
      const ya = yAt(ax, az);
      const yb = yAt(bx, bz);
      // a quad facing up
      push(ax + ox, ya, az + oz, c);
      push(bx - ox, yb, bz - oz, c);
      push(ax - ox, ya, az - oz, c);
      push(ax + ox, ya, az + oz, c);
      push(bx + ox, yb, bz + oz, c);
      push(bx - ox, yb, bz - oz, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/* --- Car parks and plazas: crisp shapes on the ground ---------------------------- */

export function flatAreaGeometry(kinds: AreaKind[], palette: Partial<Record<AreaKind, THREE.Color>>): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  for (const a of data.areas) {
    if (!kinds.includes(a.k)) continue;
    const c = palette[a.k];
    if (!c) continue;
    const ring = points(a.p);
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const p = tri.map((k) => contour[k]);
      const cross = (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x);
      const order = cross < 0 ? [0, 1, 2] : [0, 2, 1];
      for (const k of order) {
        pos.push(p[k].x, groundAt(p[k].x, p[k].y) + 0.08, p[k].y);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/* --- Trees --------------------------------------------------------------------- */

/** [x, z, scale] for every tree, mapped ones and the woods' */
export const TREES: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  const add = (flat: number[], big: boolean) => {
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i] / 10;
      const z = flat[i + 1] / 10;
      const s = (big ? 1.05 : 0.85) + (((i * 2654435761) >>> 0) % 1000) / 1000 * 0.55;
      out.push([x, z, s]);
    }
  };
  add(data.trees, false);
  add(data.woodTrees, true);
  return out;
})();

/* --- Landmarks and the Fence ---------------------------------------------------- */

export const LANDMARKS = data.landmarks;
export const FENCE = data.fence ? points(data.fence) : null;

/* --- Raw shapes, for painting the ground mask (grass.ts) ------------------------- */

export const AREAS = data.areas.map((a) => ({ k: a.k, ring: points(a.p) }));
export const PATHS = data.paths.map((p) => ({ k: p.k, w: p.w, bridge: !!p.b, line: points(p.p) }));

/** The terrain grid itself, for shaders that need the ground's height */
export function terrainGrid() {
  return { heights, cols: T.cols, rows: T.rows, x0: T.x0, z0: T.z0, cell: T.cell };
}

/* --- Collision: buildings by grid cell ------------------------------------------- */

const GRID = 40;
const grid = new Map<string, Building[]>();
for (const b of BUILDINGS) {
  for (let gx = Math.floor(b.box[0] / GRID); gx <= Math.floor(b.box[2] / GRID); gx++) {
    for (let gz = Math.floor(b.box[1] / GRID); gz <= Math.floor(b.box[3] / GRID); gz++) {
      const k = `${gx},${gz}`;
      const list = grid.get(k);
      if (list) list.push(b);
      else grid.set(k, [b]);
    }
  }
}

function inRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** The building a point stands in, if any (a courtyard doesn't count) */
export function buildingAt(x: number, z: number): Building | null {
  const list = grid.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`);
  if (!list) return null;
  for (const b of list) {
    if (x < b.box[0] || x > b.box[2] || z < b.box[1] || z > b.box[3]) continue;
    if (inRing(x, z, b.ring) && !b.holes.some((h) => inRing(x, z, h))) return b;
  }
  return null;
}

/** Whether a walker of radius r can stand here */
export function isFree(x: number, z: number, r = 0.45): boolean {
  if (x < BOUNDS.minX + 5 || x > BOUNDS.maxX - 5 || z < BOUNDS.minZ + 5 || z > BOUNDS.maxZ - 5) return false;
  if (buildingAt(x, z)) return false;
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2;
    if (buildingAt(x + Math.cos(t) * r, z + Math.sin(t) * r)) return false;
  }
  return true;
}

/** The named building or landmark nearest a point, within reach */
export function placeNear(x: number, z: number): string | null {
  let best: string | null = null;
  let bestD = 28;
  for (const l of LANDMARKS) {
    const d = Math.hypot(l.x - x, l.z - z);
    if (d < bestD) {
      bestD = d;
      best = l.n;
    }
  }
  const inside = buildingAt(x, z);
  if (inside?.name) return inside.name;
  let bestB: string | null = null;
  let bestBD = 22;
  const list = grid.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) ?? [];
  for (const b of list) {
    if (!b.name) continue;
    // distance to the nearest wall
    for (let i = 0; i < b.ring.length; i++) {
      const [ax, az] = b.ring[i];
      const [bx, bz] = b.ring[(i + 1) % b.ring.length];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < bestBD) {
        bestBD = d;
        bestB = b.name;
      }
    }
  }
  return best && bestD < bestBD ? best : bestB ?? best;
}

/* --- Street lamps along the footpaths ---------------------------------------------- */

/** [x, z] for a lamp post every 30 m or so along the walks, set at the path's
    edge, never in a building and never crowding another lamp */
export const LAMPS: [number, number][] = (() => {
  const out: [number, number][] = [];
  const taken = new Set<string>();
  const SPACING = 30;
  const near = (x: number, z: number) => {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (taken.has(`${cx + i},${cz + j}`)) return true;
    return false;
  };
  for (const p of data.paths) {
    if (p.k !== 'walk' || p.b) continue;
    const pts = points(p.p);
    let carry = 6;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      let d = carry;
      for (; d < len; d += SPACING) {
        const off = p.w / 2 + 0.75;
        const x = ax + ux * d - uz * off;
        const z = az + uz * d + ux * off;
        if (near(x, z) || !isFree(x, z, 0.6)) continue;
        taken.add(`${Math.floor(x / 16)},${Math.floor(z / 16)}`);
        out.push([x, z]);
      }
      carry = d - len;
    }
  }
  return out;
})();
