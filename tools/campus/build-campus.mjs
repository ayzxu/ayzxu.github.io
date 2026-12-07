/* build-campus — turns tools/campus/cache (see fetch-campus.mjs) into
   src/data/campus.json, the world the Campus app draws.

   Everything is projected into metres around the Cut (campus-area.mjs) and
   stored compactly: coordinates in decimetres, the terrain as base64 Int16.
   Buildings sit on the real ground under them; CMU's buildings get heights
   set by hand, since OpenStreetMap has few.

     node tools/campus/build-campus.mjs */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  BBOX,
  ORIGIN,
  TERRAIN_ZOOM,
  latToTileY,
  lonToTileX,
  project,
  unproject,
} from './campus-area.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, 'cache');
const outFile = join(here, '..', '..', 'src', 'data', 'campus.json');

/* --- Terrain: decode the Terrarium PNG tiles ---------------------------------- */

function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit, non-interlaced PNGs');
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) throw new Error(`unsupported PNG colour type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[y * stride + i - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + i] : 0;
      const c = y > 0 && i >= bpp ? px[(y - 1) * stride + i - bpp] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + i] = v & 0xff;
    }
  }
  return { width, height, bpp, px };
}

const tiles = new Map();
for (const f of readdirSync(join(cache, 'terrain'))) {
  const [, x, y] = f.replace('.png', '').split('-').map(Number);
  tiles.set(`${x},${y}`, decodePng(readFileSync(join(cache, 'terrain', f))));
}

/** Elevation in metres at a point, bilinear over the tile pixels */
function elevationAt(lat, lon) {
  const gx = lonToTileX(lon, TERRAIN_ZOOM) * 256 - 0.5;
  const gy = latToTileY(lat, TERRAIN_ZOOM) * 256 - 0.5;
  const sample = (px, py) => {
    const t = tiles.get(`${Math.floor(px / 256)},${Math.floor(py / 256)}`);
    if (!t) return NaN;
    const ix = ((px % 256) + 256) % 256;
    const iy = ((py % 256) + 256) % 256;
    const o = (iy * t.width + ix) * t.bpp;
    return t.px[o] * 256 + t.px[o + 1] + t.px[o + 2] / 256 - 32768;
  };
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const h00 = sample(x0, y0);
  const h10 = sample(x0 + 1, y0);
  const h01 = sample(x0, y0 + 1);
  const h11 = sample(x0 + 1, y0 + 1);
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

/* --- The frame ----------------------------------------------------------------- */

const [minX, maxZ] = project(BBOX.south, BBOX.west);
const [maxX, minZ] = project(BBOX.north, BBOX.east);
const CELL = 8; // terrain grid spacing, metres
const cols = Math.floor((maxX - minX) / CELL) + 1;
const rows = Math.floor((maxZ - minZ) / CELL) + 1;
const heights = new Float64Array(cols * rows);
let lowest = Infinity;
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    const [lat, lon] = unproject(minX + c * CELL, minZ + r * CELL);
    const h = elevationAt(lat, lon);
    heights[r * cols + c] = h;
    if (h < lowest) lowest = h;
  }
}
const base = Math.floor(lowest);
const terrainDm = new Int16Array(heights.length);
for (let i = 0; i < heights.length; i++) terrainDm[i] = Math.round((heights[i] - base) * 10);

/** Ground height (metres above `base`) at a local point, from the grid */
function groundAt(x, z) {
  const gx = Math.min(cols - 1.001, Math.max(0, (x - minX) / CELL));
  const gz = Math.min(rows - 1.001, Math.max(0, (z - minZ) / CELL));
  const c = Math.floor(gx);
  const r = Math.floor(gz);
  const fx = gx - c;
  const fz = gz - r;
  const h = (cc, rr) => terrainDm[rr * cols + cc] / 10;
  return (h(c, r) * (1 - fx) + h(c + 1, r) * fx) * (1 - fz) + (h(c, r + 1) * (1 - fx) + h(c + 1, r + 1) * fx) * fz;
}

/* --- OpenStreetMap -------------------------------------------------------------- */

const osm = JSON.parse(readFileSync(join(cache, 'osm.json'), 'utf8'));
const nodes = new Map();
const ways = new Map();
const relations = new Map();
// Overpass repeats an element when it is both matched and recursed into;
// the repeat carries no tags, so it must never replace the tagged one
for (const e of osm.elements) {
  const into = { node: nodes, way: ways, relation: relations }[e.type];
  if (into && !(into.get(e.id)?.tags && !e.tags)) into.set(e.id, e);
}

const toLocal = (ids) => {
  const pts = [];
  for (const id of ids) {
    const n = nodes.get(id);
    if (n) pts.push(project(n.lat, n.lon));
  }
  return pts;
};

const dm = (v) => Math.round(v * 10);
const flat = (pts) => pts.flatMap(([x, z]) => [dm(x), dm(z)]);
const inBounds = ([x, z]) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;

/** Drop repeated and nearly-collinear points; close rings are opened */
function cleanRing(pts) {
  let out = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.3) out.push(p);
  }
  if (out.length > 1) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3) out.pop();
  }
  // remove points that sit on a straight line between their neighbours
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const p = out[(i + out.length - 1) % out.length];
      const q = out[i];
      const r = out[(i + 1) % out.length];
      const cross = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const len = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1;
      if (Math.abs(cross) / len < 0.15) {
        out.splice(i, 1);
        changed = true;
        i--;
      }
    }
  }
  return out;
}

const signedArea = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
};

/** Counter-clockwise when seen from above (+y), i.e. clockwise in x/z */
const orient = (pts, ccw) => (signedArea(pts) > 0 === ccw ? pts : pts.slice().reverse());

/** Stitch a multipolygon's member ways into closed rings */
function assembleRings(memberWays) {
  const segs = memberWays.map((w) => w.nodes.slice()).filter((s) => s.length > 1);
  const rings = [];
  while (segs.length) {
    let ring = segs.shift();
    let grew = true;
    while (ring[0] !== ring[ring.length - 1] && grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const end = ring[ring.length - 1];
        if (s[0] === end) ring = ring.concat(s.slice(1));
        else if (s[s.length - 1] === end) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

/* --- Buildings ------------------------------------------------------------------- */

/** Total heights (metres) for buildings OSM leaves short or blank, from
    their storeys and the hill each stands on */
const CMU_HEIGHTS = {
  'Hamerschlag Hall': 24,
  'Wean Hall': 31,
  'Doherty Hall': 22,
  'Gates Center for Computer Science': 38,
  'Gates and Hillman Centers': 38,
  'Hillman Center for Future Generation Technologies': 26,
  'Scott Hall': 22,
  'Newell-Simon Hall': 24,
  'Hunt Library': 22,
  'Baker Hall': 20,
  'Porter Hall': 20,
  'College of Fine Arts': 21,
  'Purnell Center for the Arts': 17,
  'Cohon University Center': 16,
  'Tepper School of Business': 26,
  'Scaife Hall': 20,
  'Margaret Morrison Carnegie Hall': 18,
  'Posner Hall': 16,
  'Mellon Institute': 30,
  'Roberts Engineering Hall': 18,
  'Collaborative Innovation Center': 22,
  'Smith Hall': 14,
  'Hamburg Hall': 18,
  'Warner Hall': 22,
  'Cyert Hall': 10,
  'Software Engineering Institute': 26,
  'TCS Hall': 24,
  'ANSYS Hall': 16,
  'Highmark Center': 14,
  'Cathedral of Learning': 163,
  'Heinz Memorial Chapel': 34,
  'Carnegie Music Hall': 24,
  // topped out in July 2026, opening in 2027; OSM still maps it as a site
  'Richard King Mellon Hall of Sciences': 26,
};

/** Oakland's big neighbours, where OSM's storey counts are plainly short */
const OAKLAND_HEIGHTS = {
  'Hillman Library': 22,
  'William Pitt Union': 22,
  'Carnegie Museum of Art': 24,
  'Carnegie Museum of Natural History': 24,
  'Carnegie Library of Pittsburgh - Main (Oakland)': 24,
};

/** Stone, not CMU's buff brick; and CMU's glass-and-metal newer buildings */
const STONE = new Set(['Mellon Institute', ...Object.keys(OAKLAND_HEIGHTS)]);
const MODERN = new Set([
  'Gates Center for Computer Science',
  'Gates and Hillman Centers',
  'Hillman Center for Future Generation Technologies',
  'Scott Hall',
  'Richard King Mellon Hall of Sciences',
]);

/** Buildings OSM has under another name or none */
const NAME_BY_ID = { 1511149577: 'Richard King Mellon Hall of Sciences' };

/** Spires and towers that stand above the main block */
const SPIRES = { 'Heinz Memorial Chapel': 77 };

const KIND_HEIGHT = {
  house: 9, detached: 9, residential: 11, apartments: 15, dormitory: 16, garage: 8,
  garages: 4, shed: 3, roof: 5, church: 18, cathedral: 22, commercial: 12, retail: 8,
  university: 15, college: 15, school: 12, hospital: 20, office: 16, parking: 12, yes: 10,
};

function heightOf(tags, part = false) {
  if (!part && CMU_HEIGHTS[tags.name]) return CMU_HEIGHTS[tags.name];
  if (!part && OAKLAND_HEIGHTS[tags.name]) return OAKLAND_HEIGHTS[tags.name];
  const h = parseFloat(tags.height);
  if (h > 0) return h;
  const lv = parseFloat(tags['building:levels']);
  if (lv > 0) return lv * 3.5 + (parseFloat(tags['roof:levels']) || 0) * 2.5 + 1;
  return KIND_HEIGHT[tags.building] ?? 10;
}

/** Material family: CMU's buff brick, Pitt and Oakland's grey stone, houses'
    red brick, everything else a neutral render */
function styleOf(tags, cx) {
  const kind = tags.building;
  if (STONE.has(tags.name)) return 'stone';
  if (MODERN.has(tags.name)) return 'plain';
  if (['house', 'detached', 'residential', 'apartments', 'terrace', 'semidetached_house', 'garage', 'garages', 'shed'].includes(kind))
    return 'house';
  if (kind === 'university' || kind === 'college' || CMU_HEIGHTS[tags.name]) {
    return cx > -760 ? 'cmu' : 'stone';
  }
  if (['church', 'cathedral', 'chapel', 'civic', 'museum'].includes(kind) || tags.amenity === 'place_of_worship')
    return 'stone';
  return 'plain';
}

function ringHas(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/* Where OSM splits a building into parts of their own heights (the Cathedral
   of Learning's setbacks, the Litchfield Towers), the parts are drawn
   instead of its outline */
const parts = [];
for (const w of ways.values()) {
  const t = w.tags;
  if (!t?.['building:part'] || t['building:part'] === 'no' || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
  const ring = cleanRing(toLocal(w.nodes));
  if (ring.length < 3) continue;
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
  const cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  parts.push({ tags: t, ring, cx, cz, used: false });
}
const isPart = new WeakSet();

const buildings = [];
const footprints = new Map(); // the same outline mapped twice (a way and its relation)
function addBuilding(tags, outer, holes = [], part = false) {
  let ring = cleanRing(outer);
  if (ring.length < 3) return;
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
  const cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  if (!inBounds([cx, cz])) return;
  if (Math.abs(signedArea(ring)) < 12) return; // sheds and slivers
  if (!part) {
    const inside = parts.filter((p) => !p.used && ringHas(p.cx, p.cz, ring));
    if (inside.length) {
      for (const p of inside) {
        p.used = true;
        const own = parseFloat(p.tags.height) > 0 || parseFloat(p.tags['building:levels']) > 0;
        const height = own ? {} : { height: String(heightOf(tags)) };
        addBuilding({ ...p.tags, ...height, name: tags.name, building: tags.building }, p.ring, [], true);
      }
      return;
    }
  }
  ring = orient(ring, true);
  const inner = holes.map(cleanRing).filter((h) => h.length >= 3).map((h) => orient(h, false));
  // stand it on the lowest ground under its walls, so no wall floats
  let ground = Infinity;
  for (const [x, z] of ring) ground = Math.min(ground, groundAt(x, z));
  const h = heightOf(tags, part);
  // raised parts (skybridges, upper storeys over a passage) start above the ground
  const min = parseFloat(tags.min_height) || (parseFloat(tags['building:min_level']) || 0) * 3.5;
  const b = { h: Math.round(h * 10) / 10, y: Math.round(ground * 10) / 10, s: styleOf(tags, cx), p: flat(ring) };
  if (inner.length) b.q = inner.map(flat);
  if (min > 0 && min < h) b.m = Math.round(min * 10) / 10;
  if (tags.name) b.n = tags.name;
  if (SPIRES[tags.name]) b.t = SPIRES[tags.name];
  const key = [...b.p].sort((a, c) => a - c).join(',');
  const twin = footprints.get(key);
  if (twin !== undefined) {
    if (b.n && !buildings[twin].n) buildings[twin] = b;
    return;
  }
  footprints.set(key, buildings.length);
  if (part) isPart.add(b);
  buildings.push(b);
}

/** A covered footbridge between two buildings: a box held up off the ground,
    level with the higher end, and at least a storey over the lowest ground */
function addSkybridge(outer) {
  const ring = cleanRing(outer);
  if (ring.length < 3) return;
  let low = Infinity;
  let high = -Infinity;
  for (const [x, z] of ring) {
    low = Math.min(low, groundAt(x, z));
    high = Math.max(high, groundAt(x, z));
  }
  const floor = Math.max(high + 0.5, low + 4.5);
  buildings.push({
    h: Math.round((floor + 4 - low) * 10) / 10,
    y: Math.round(low * 10) / 10,
    m: Math.round((floor - low) * 10) / 10,
    s: 'plain',
    p: flat(orient(ring, true)),
  });
}

for (const w of ways.values()) {
  const t = w.tags;
  if (!t || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
  if (t.man_made === 'bridge' && t.bridge === 'covered') addSkybridge(toLocal(w.nodes));
  if (!t.building || t.building === 'no') continue;
  addBuilding(NAME_BY_ID[w.id] ? { ...t, name: NAME_BY_ID[w.id], building: 'university' } : t, toLocal(w.nodes));
}
/** A relation's member ways by role, following relations nested inside it
    (Gates is a relation within a relation); bridges are never walls */
function memberWays(r, inner, seen = new Set()) {
  if (seen.has(r.id)) return [];
  seen.add(r.id);
  return r.members.flatMap((m) => {
    if (m.type === 'relation') return relations.has(m.ref) ? memberWays(relations.get(m.ref), inner, seen) : [];
    const w = m.type === 'way' && (m.role === 'inner') === inner ? ways.get(m.ref) : null;
    return w && w.tags?.man_made !== 'bridge' ? [w] : [];
  });
}

for (const r of relations.values()) {
  if (!r.tags?.building) continue;
  const outers = assembleRings(memberWays(r, false));
  const inners = assembleRings(memberWays(r, true));
  for (const o of outers) addBuilding(r.tags, toLocal(o), inners.map(toLocal));
}

// parts mapped without an outline around them stand on their own
for (const p of parts) if (!p.used) addBuilding({ ...p.tags, building: 'yes' }, p.ring, [], true);

/* Every piece of a named building shares the roof of its largest piece, so
   a porch on higher ground doesn't rise above the rest */
const largest = new Map();
const area = (b) => {
  let a = 0;
  for (let i = 0; i < b.p.length; i += 2) {
    const j = (i + 2) % b.p.length;
    a += b.p[i] * b.p[j + 1] - b.p[j] * b.p[i + 1];
  }
  return Math.abs(a);
};
for (const b of buildings) {
  if (b.n && !b.m && !isPart.has(b) && (!largest.has(b.n) || area(b) > area(largest.get(b.n)))) largest.set(b.n, b);
}
for (const b of buildings) {
  const main = largest.get(b.n);
  if (!main || main === b || b.m || isPart.has(b)) continue;
  b.h = Math.round(Math.max(4, main.y + main.h - b.y) * 10) / 10;
}

/* --- Roads and paths ------------------------------------------------------------- */

const ROAD_WIDTH = {
  primary: 14, secondary: 12, tertiary: 10, residential: 8, unclassified: 7,
  service: 5, living_street: 6, pedestrian: 7,
  footway: 2.6, path: 2.2, cycleway: 2.6, steps: 2.4, track: 3,
};

const paths = [];
for (const w of ways.values()) {
  const t = w.tags;
  if (!t?.highway || t.area === 'yes') continue;
  const width = ROAD_WIDTH[t.highway] ?? (t.highway.endsWith('_link') ? 8 : null);
  if (!width) continue;
  const pts = toLocal(w.nodes).filter(inBounds);
  if (pts.length < 2) continue;
  const kind = ['footway', 'path', 'cycleway', 'steps', 'track', 'pedestrian'].includes(t.highway) ? 'walk' : 'road';
  const p = { k: kind, w: width, p: flat(pts) };
  if (t.bridge === 'yes') {
    // The deck runs straight between the ground at its two ends, where that
    // is a real grade. Steeper means the 30 m terrain has sagged into the
    // gap the bridge spans (or the bridge enters a building on an upper
    // floor), so the deck stays level with the higher end.
    p.b = 1;
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const ends = [groundAt(...pts[0]), groundAt(...pts[pts.length - 1])];
    const level = Math.abs(ends[0] - ends[1]) > 0.06 * Math.max(length, 1);
    p.y = (level ? [Math.max(...ends), Math.max(...ends)] : ends).map((v) => Math.round(v * 10) / 10);
  }
  if (t.name) p.n = t.name;
  paths.push(p);
}

/* --- Areas: lawns, woods, fields, car parks, water ------------------------------ */

function areaKind(t) {
  if (!t) return null;
  if (t.natural === 'water' || t.water) return 'water';
  if (t.leisure === 'pitch' || t.leisure === 'track' || t.leisure === 'stadium') return 'field';
  if (t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub') return 'wood';
  if (t.amenity === 'parking' || t.landuse === 'garages') return 'parking';
  if (['grass', 'meadow', 'recreation_ground', 'village_green', 'cemetery'].includes(t.landuse) ||
      ['park', 'garden', 'common'].includes(t.leisure) || t.natural === 'grassland')
    return 'grass';
  if (t.highway === 'pedestrian' && t.area === 'yes') return 'plaza';
  return null;
}

const areas = [];
for (const w of ways.values()) {
  const k = areaKind(w.tags);
  if (!k || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
  const ring = cleanRing(toLocal(w.nodes));
  if (ring.length < 3 || Math.abs(signedArea(ring)) < 30) continue;
  const a = { k, p: flat(orient(ring, true)) };
  if (w.tags.name) a.n = w.tags.name;
  areas.push(a);
}

/* --- Trees ----------------------------------------------------------------------- */

const trees = [];
for (const n of nodes.values()) {
  if (n.tags?.natural !== 'tree') continue;
  const p = project(n.lat, n.lon);
  if (inBounds(p)) trees.push(dm(p[0]), dm(p[1]));
}
// tree rows: one every 8 m along the line
for (const w of ways.values()) {
  if (w.tags?.natural !== 'tree_row') continue;
  const pts = toLocal(w.nodes);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const len = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d < len; d += 8) {
      const p = [ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len];
      if (inBounds(p)) trees.push(dm(p[0]), dm(p[1]));
    }
  }
}
// woods (Schenley Park's slopes): a jittered grid, the same every build
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const insideRing = (x, z, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const woodTrees = [];
for (const a of areas.filter((a) => a.k === 'wood')) {
  const ring = [];
  for (let i = 0; i < a.p.length; i += 2) ring.push([a.p[i] / 10, a.p[i + 1] / 10]);
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 11) {
    for (let z = Math.min(...zs); z < Math.max(...zs); z += 11) {
      const px = x + (rand() - 0.5) * 9;
      const pz = z + (rand() - 0.5) * 9;
      if (insideRing(px, pz, ring) && inBounds([px, pz])) woodTrees.push(dm(px), dm(pz));
    }
  }
}

/* --- Landmarks ------------------------------------------------------------------- */

const named = (name) => osm.elements.find((e) => e.tags?.name === name);
const centreOf = (e) => {
  if (!e) return null;
  if (e.type === 'node') return project(e.lat, e.lon);
  const pts = e.type === 'way' ? toLocal(e.nodes) : e.members.filter((m) => m.type === 'way').flatMap((m) => toLocal(ways.get(m.ref)?.nodes ?? []));
  if (!pts.length) return null;
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
};

const LANDMARKS = [
  ['The Cut', 'The Cut'],
  ['The Fence', 'The Fence'],
  ['Hamerschlag Hall', 'Hamerschlag Hall'],
  ['Gates Center for Computer Science', 'Gates Center'],
  ['Hunt Library', 'Hunt Library'],
  ['College of Fine Arts', 'College of Fine Arts'],
  ['Walking to the Sky', 'Walking to the Sky'],
  ['Scotty Statue', 'Scotty'],
  ['Randy Pausch Memorial Bridge', 'Randy Pausch Bridge'],
  ['Tepper School of Business', 'Tepper Quad'],
  ['Cathedral of Learning', 'Cathedral of Learning'],
];
const landmarks = [];
for (const [osmName, label] of LANDMARKS) {
  const c = centreOf(named(osmName));
  if (!c) {
    console.warn(`landmark not found: ${osmName}`);
    continue;
  }
  landmarks.push({ n: label, x: Math.round(c[0] * 10) / 10, z: Math.round(c[1] * 10) / 10 });
}
// the Fence's line, for drawing it
const fenceWay = named('The Fence');
const fence = fenceWay ? flat(toLocal(fenceWay.nodes)) : null;

/* --- Write ----------------------------------------------------------------------- */

const world = {
  meta: {
    origin: [ORIGIN.lat, ORIGIN.lon],
    generated: new Date().toISOString().slice(0, 10),
    credit: '© OpenStreetMap contributors · Terrain: AWS Terrain Tiles (USGS 3DEP)',
  },
  terrain: {
    cols,
    rows,
    x0: Math.round(minX * 10) / 10,
    z0: Math.round(minZ * 10) / 10,
    cell: CELL,
    base,
    dm: Buffer.from(terrainDm.buffer).toString('base64'),
  },
  buildings,
  paths,
  areas,
  trees,
  woodTrees,
  landmarks,
  fence,
};
const json = JSON.stringify(world);
writeFileSync(outFile, json);
console.log(
  `campus.json: ${(json.length / 1024).toFixed(0)} KB — ${buildings.length} buildings, ${paths.length} paths, ` +
    `${areas.length} areas, ${trees.length / 2 + woodTrees.length / 2} trees, ${landmarks.length} landmarks; ` +
    `terrain ${cols}×${rows} @${CELL} m, ${base}–${base + Math.max(...terrainDm) / 10} m`,
);
