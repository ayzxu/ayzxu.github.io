// Walls where there shouldn't be: over the built chunk files of a world, and the campus's own map,
//   1. every stretch of road that runs through a building standing on the ground
//   2. every street that stops dead at a building's wall and starts again on its far side
//      (a passage under the building that the builder left out, as it leaves out every tunnel)
//   3. every bridge deck buried in a building
// Counts for each, and the worst places, in each world's own metres.
//
//   node tools/world/audit-walls.mjs ../world-data [pittsburgh sanjose sanfrancisco] [--campus] [--json out.json]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, n === '--campus' ? 1 : 2); return n === '--campus' ? true : v; };
const jsonOut = flag('--json');
const campus = flag('--campus');
const [root = '../world-data', ...worlds] = args;
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const pairs = (flat, x0 = 0, z0 = 0) => { const o = []; for (let k = 0; k + 1 < flat.length; k += 2) o.push([x0 + flat[k] / 10, z0 + flat[k + 1] / 10]); return o; };
const inRing = (x, z, r) => { let c = false; for (let k = 0; k < r.length; k++) { const [ax, az] = r[k]; const [bx, bz] = r[(k + 1) % r.length]; if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c; } return c; };
const toSeg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
const toRing = (x, z, r) => { let d = Infinity; for (let k = 0; k < r.length; k++) d = Math.min(d, toSeg(x, z, r[k][0], r[k][1], r[(k + 1) % r.length][0], r[(k + 1) % r.length][1])); return d; };
const lengthOf = (q) => { let n = 0; for (let k = 1; k < q.length; k++) n += Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1]); return n; };

/** Everything of one world: its buildings and ways in its own metres */
function load(id) {
  const buildings = [];
  const ways = [];
  if (id === 'campus') {
    const d = JSON.parse(readFileSync(join(repo, 'src', 'data', 'campus.json'), 'utf8'));
    for (const b of d.buildings) buildings.push({ ring: pairs(b.p), name: b.n, base: b.y, bottom: b.y + (b.m ?? 0), top: b.y + b.h, chunk: 'campus' });
    for (const p of d.paths) ways.push({ k: p.k, w: p.w, pts: pairs(p.p), deck: !!p.b, y: p.y, cut: () => false, chunk: 'campus' });
    return { buildings, ways, size: 0 };
  }
  const dir = join(root, id, 'chunks');
  const size = JSON.parse(readFileSync(join(root, id, 'manifest.json'), 'utf8')).chunk;
  for (const f of readdirSync(dir)) {
    const [i, j] = f.replace('.json', '').split('_').map(Number);
    const [x0, z0] = [i * size, j * size];
    const c = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const list = c.b ?? [];
    list.forEach((b, at) => {
      // (an upper tier of another: its walls start where that one's roof is)
      const tier = b.o && list[at - b.o];
      buildings.push({ ring: pairs(b.p, x0, z0), name: b.n ?? (tier ? tier.n : undefined), base: b.y ?? 0, bottom: (b.y ?? 0) + (b.m ?? 0), top: (b.y ?? 0) + b.h, kind: b.k, chunk: f.replace('.json', '') });
    });
    // (a road that ends on the chunk's edge was cut there: the next chunk has the rest of it)
    const cut = (x, z) => x <= x0 + 0.15 || x >= x0 + size - 0.15 || z <= z0 + 0.15 || z >= z0 + size - 0.15;
    for (const p of c.p ?? []) ways.push({ k: p.k, w: p.w, pts: pairs(p.p, x0, z0), deck: !!(p.b || p.v), y: p.y, cut, chunk: f.replace('.json', '') });
  }
  return { buildings, ways, size };
}

function audit(id) {
  const { buildings, ways } = load(id);
  const CELL = 48;
  const grid = new Map();
  const cells = (minX, minZ, maxX, maxZ) => { const o = []; for (let a = Math.floor(minX / CELL); a <= Math.floor(maxX / CELL); a++) for (let b = Math.floor(minZ / CELL); b <= Math.floor(maxZ / CELL); b++) o.push(a + ',' + b); return o; };
  for (const b of buildings) {
    let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of b.ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    b.box = [minX, minZ, maxX, maxZ];
    for (const k of cells(minX, minZ, maxX, maxZ)) { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); }
  }
  const near = (x, z, r = 0) => { const o = new Set(); for (const k of cells(x - r, z - r, x + r, z + r)) for (const b of grid.get(k) ?? []) if (x >= b.box[0] - r && x <= b.box[2] + r && z >= b.box[1] - r && z <= b.box[3] + r) o.add(b); return o; };
  /** standing on the ground: not a raised part, and with walls worth the name */
  const grounded = (b) => b.bottom - b.base < 2.5 && b.top - b.base > 2.2 && b.ring.length >= 3;

  // 1 and 3: what runs through a building
  const through = new Map();
  let [roadIn, walkIn, deckIn] = [0, 0, 0];
  for (const w of ways) {
    for (let k = 1; k < w.pts.length; k++) {
      const [ax, az] = w.pts[k - 1]; const [bx, bz] = w.pts[k];
      const len = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.round(len));
      for (let s = 0; s < n; s++) {
        const t = (s + 0.5) / n; const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        for (const b of near(x, z)) {
          if (!inRing(x, z, b.ring)) continue;
          if (w.deck) {
            const y = w.y ? w.y[0] + (w.y[1] - w.y[0]) * ((k - 1 + t) / (w.pts.length - 1)) : null;
            if (y === null || y + 0.5 < b.bottom || y + 0.5 > b.top) continue;
            deckIn += len / n;
          } else {
            if (!grounded(b)) continue;
            if (w.k === 'road') roadIn += len / n; else walkIn += len / n;
          }
          const key = `${w.deck ? 'deck' : w.k}|${buildings.indexOf(b)}`;
          const e = through.get(key) ?? { kind: w.deck ? 'deck' : w.k, name: b.name ?? '', at: [Math.round(x), Math.round(z)], m: 0, chunk: b.chunk };
          e.m += len / n; through.set(key, e);
          break;
        }
      }
    }
  }

  // 2: streets that stop at a wall and start again on the far side
  const roads = ways.filter((w) => w.k === 'road' && !w.deck && w.pts.length >= 2);
  const rgrid = new Map();
  roads.forEach((w, wi) => { for (let k = 1; k < w.pts.length; k++) { const [ax, az] = w.pts[k - 1]; const [bx, bz] = w.pts[k]; for (const c of cells(Math.min(ax, bx) - 2, Math.min(az, bz) - 2, Math.max(ax, bx) + 2, Math.max(az, bz) + 2)) { if (!rgrid.has(c)) rgrid.set(c, []); rgrid.get(c).push([wi, ax, az, bx, bz]); } } });
  const ends = [];
  roads.forEach((w, wi) => {
    for (const first of [true, false]) {
      const [x, z] = first ? w.pts[0] : w.pts[w.pts.length - 1];
      const [px, pz] = first ? w.pts[1] : w.pts[w.pts.length - 2];
      const l = Math.hypot(x - px, z - pz);
      if (l < 0.05 || w.cut(x, z)) continue;
      // carries on into another road (its end, or its side)?
      let joined = false;
      for (const [o, ax, az, bx, bz] of rgrid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) ?? []) if (o !== wi && toSeg(x, z, ax, az, bx, bz) < Math.max(1.2, roads[o].w / 2 + 0.6)) { joined = true; break; }
      if (joined) continue;
      // against a building's wall, heading into it?
      const [ux, uz] = [(x - px) / l, (z - pz) / l];
      for (const b of near(x, z, 7)) {
        if (!grounded(b)) continue;
        const d = toRing(x, z, b.ring);
        if (d > 7 && !inRing(x, z, b.ring)) continue;
        if (!inRing(x + ux * (d + 2), z + uz * (d + 2), b.ring) && !inRing(x, z, b.ring)) continue;
        ends.push({ x, z, ux, uz, w: w.w, b, used: false });
        break;
      }
    }
  });
  const cuts = [];
  for (const a of ends) {
    if (a.used) continue;
    let best = null;
    for (const c of ends) {
      if (c === a || c.used || c.b !== a.b) continue;
      const [dx, dz] = [c.x - a.x, c.z - a.z]; const gap = Math.hypot(dx, dz);
      if (gap < 4 || gap > 220) continue;
      // facing each other down one line: a's heading is toward c, c's back toward a, and neither far off the line
      const along = (dx * a.ux + dz * a.uz) / gap; const back = -(dx * c.ux + dz * c.uz) / gap;
      const side = Math.abs(dx * -a.uz + dz * a.ux);
      if (along < 0.94 || back < 0.94 || side > Math.max(4, gap * 0.12)) continue;
      if (!best || gap < best.gap) best = { c, gap };
    }
    if (!best) continue;
    a.used = best.c.used = true;
    cuts.push({ name: a.b.name ?? '', a: [+a.x.toFixed(1), +a.z.toFixed(1)], b: [+best.c.x.toFixed(1), +best.c.z.toFixed(1)], w: +((a.w + best.c.w) / 2).toFixed(1), gap: +best.gap.toFixed(0), chunk: a.b.chunk, high: +(a.b.top - a.b.base).toFixed(0) });
  }
  const stops = ends.filter((e) => !e.used).length;

  const list = [...through.values()].sort((x, y) => y.m - x.m);
  const roadsThrough = list.filter((e) => e.kind === 'road' && e.m >= 4);
  const decks = list.filter((e) => e.kind === 'deck' && e.m >= 4);
  console.log(`\n== ${id}: ${buildings.length} buildings, ${ways.length} ways`);
  console.log(`   road through a building standing on the ground: ${roadIn.toFixed(0)} m, in ${roadsThrough.length} buildings`);
  for (const e of roadsThrough.slice(0, 12)) console.log(`      ${e.m.toFixed(0).padStart(4)} m  ${e.name || '(no name)'}  at ${e.at}  [${e.chunk}]`);
  console.log(`   streets that stop at a building and start again on its far side: ${cuts.length} (and ${stops} more ends that stop at a wall with nothing opposite)`);
  for (const c of cuts.sort((x, y) => y.gap * y.w - x.gap * x.w).slice(0, 14)) console.log(`      ${String(c.gap).padStart(4)} m missing, ${c.w} m wide, under ${c.name || '(no name)'} (${c.high} m high)  ${c.a} → ${c.b}  [${c.chunk}]`);
  console.log(`   bridge deck inside a building: ${deckIn.toFixed(0)} m, in ${decks.length} buildings`);
  for (const e of decks.slice(0, 8)) console.log(`      ${e.m.toFixed(0).padStart(4)} m  ${e.name || '(no name)'}  at ${e.at}  [${e.chunk}]`);
  console.log(`   (footpath through a building: ${walkIn.toFixed(0)} m; most of it is indoors as mapped)`);
  return { id, roadIn: Math.round(roadIn), roadsThrough, cuts, stops, deckIn: Math.round(deckIn), decks };
}

const out = [];
if (campus) out.push(audit('campus'));
for (const id of worlds.length || campus ? worlds : ['pittsburgh', 'sanjose', 'sanfrancisco']) out.push(audit(id));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out));
