#!/usr/bin/env node
/* audit-ground — how bumpy the roads are to be on, measured in the page
   (the real floor, ground and strips), headless.

     node tools/campus/audit-ground.mjs [--world pittsburgh|sanjose|sanfrancisco] [--url http://localhost:5173/cmu]

   With no world: the campus's own roads and paths. With one: the chunks
   drawn round where that world sets you down. It prints

     ride      along the map's roads and paths, how sharply the floor's slope
               changes (over 2 m either side) and how big its steps are
     floor     how far the floor is from the road it's on (it should be the
               road: anything else is another road's strip lapped over it)
     folds     along each road, how much its slope changes from one strip to
               the next
     across    whether the ground stands over a road's edge, or the edge
               hangs over the ground (a street on a hillside nobody levelled)
     seams     whether two chunks agree on the ground along the edge between
               them (a crack, if they don't)

   Needs the dev server (`npx vite --port 5173`) and, for a world, its data
   under public/world-data. */

import { openCampus, URL_DEFAULT } from './page.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : args[i + 1];
};
const world = opt('world', '');
const url = opt('url', URL_DEFAULT) + (world ? `?world=${world}` : '');

const { browser, page, errors } = await openCampus({ url, width: 640, height: 400 });
await page.waitForTimeout(world ? 9000 : 3000);

const lines = await page.evaluate(async (world) => {
  const W = await window.__mod('world');
  const O = await window.__mod('outskirts');
  const out = [];
  const m = (n) => Math.round(n);
  const chunks = world ? [...O.outskirts.drawn].map((k) => O.outskirts.chunks.get(k)).filter(Boolean) : [];
  const strips = world ? chunks.flatMap((c) => c.strips) : W.STRIPS;
  out.push(world ? `${world}: ${chunks.length} chunks drawn` : 'the campus');

  // ride: along the map's own lines (the campus only: a chunk's are cut up)
  if (!world) {
    const data = (await import('/src/data/campus.json')).default;
    for (const kind of ['road', 'walk']) {
      let [len, k8, k15, s10] = [0, 0, 0, 0];
      const worst = [];
      for (const p of data.paths) {
        if (p.b || p.k !== kind) continue;
        const s = [];
        for (let k = 2; k < p.p.length; k += 2) {
          const [ax, az, bx, bz] = [p.p[k - 2] / 10, p.p[k - 1] / 10, p.p[k] / 10, p.p[k + 1] / 10];
          const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.5));
          for (let j = k === 2 ? 0 : 1; j <= n; j++) s.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
        }
        let last = null;
        const y = s.map(([x, z]) => (last = W.floorAt(x, z, (last ?? W.groundAt(x, z)) + 0.6).y));
        for (let i = 4; i + 4 < s.length; i++) {
          const kink = Math.abs((y[i + 4] - y[i]) / 2 - (y[i] - y[i - 4]) / 2);
          len += 0.5;
          if (kink > 0.08) k8 += 0.5;
          if (kink > 0.15) k15 += 0.5;
          if (Math.abs(y[i + 1] - y[i]) > 0.1) s10++;
          if (kink > 0.25) worst.push([kink, m(s[i][0]), m(s[i][1]), p.n ?? '']);
        }
      }
      const seen = [];
      for (const e of worst.sort((a, b) => b[0] - a[0])) if (!seen.some((o) => Math.hypot(o[1] - e[1], o[2] - e[2]) < 25)) seen.push(e);
      out.push(`  ride, ${kind}s: ${m(len)} m; slope changes by more than 8% over ${m(k8)} m, 15% over ${m(k15)} m; ${s10} steps of over 10 cm`);
      out.push(`    worst: ${seen.slice(0, 8).map((e) => `${e[3] || '-'} ${e[1]},${e[2]} ${e[0].toFixed(2)}`).join(' | ')}`);
    }
  }

  // floor, across: along every road strip
  let [road, off15, off30, over15, over30, hang30, hang60] = [0, 0, 0, 0, 0, 0, 0];
  for (const s of strips) {
    if (s.bridge || !s.road) continue;
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
    const [nx, nz] = [-(s.bz - s.az) / len, (s.bx - s.ax) / len];
    for (let d = 0.5; d < len; d += 1) {
      const t = d / len;
      const [x, z, top] = [s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, s.ya + (s.yb - s.ya) * t];
      road++;
      const f = Math.abs(W.floorAt(x, z, top + 0.6).y - top);
      if (f > 0.15) off15++;
      if (f > 0.3) off30++;
      const o = s.half * 0.85;
      const [g1, g2] = [W.groundAt(x + nx * o, z + nz * o), W.groundAt(x - nx * o, z - nz * o)];
      if (Math.max(g1, g2) - top > 0.15) over15++;
      if (Math.max(g1, g2) - top > 0.3) over30++;
      if (top - Math.min(g1, g2) > 0.3) hang30++;
      if (top - Math.min(g1, g2) > 0.6) hang60++;
    }
  }
  out.push(`  floor: ${road} m of road; more than 15 cm off the road it's on over ${off15} m, 30 cm over ${off30} m`);
  out.push(`  across: the ground more than 15 cm over an edge for ${over15} m, 30 cm for ${over30} m; an edge more than 30 cm over the ground for ${hang30} m, 60 cm for ${hang60} m`);

  // folds: from one strip of a road to the next
  let [joints, f4, f8, f15] = [0, 0, 0, 0];
  for (let i = 1; i < strips.length; i++) {
    const [a, b] = [strips[i - 1], strips[i]];
    if (a.bridge || b.bridge || !a.road || !b.road || Math.hypot(a.bx - b.ax, a.bz - b.az) > 0.01 || Math.abs(a.yb - b.ya) > 0.001) continue;
    const [la, lb] = [Math.hypot(a.bx - a.ax, a.bz - a.az), Math.hypot(b.bx - b.ax, b.bz - b.az)];
    if (la < 1 || lb < 1) continue;
    const k = Math.abs((b.yb - b.ya) / lb - (a.yb - a.ya) / la);
    joints++;
    if (k > 0.04) f4++;
    if (k > 0.08) f8++;
    if (k > 0.15) f15++;
  }
  out.push(`  folds: ${joints} joints; the slope changes by more than 4% at ${f4}, 8% at ${f8}, 15% at ${f15}`);

  // seams: each pair of chunks, along their edge
  if (world) {
    let [pairs, points, apart, worst] = [0, 0, 0, 0];
    for (const a of chunks)
      for (const [di, dj] of [
        [1, 0],
        [0, 1],
      ]) {
        const b = O.outskirts.chunks.get(`${a.world.def.id}/${a.i + di}_${a.j + dj}`);
        if (!b || !O.outskirts.drawn.has(b.key)) continue;
        pairs++;
        for (let s = 0; s <= a.size; s += 2) {
          const [x, z] = di ? [a.x0 + a.size, a.z0 + s] : [a.x0 + s, a.z0 + a.size];
          const d = Math.abs(O.onChunk(a, () => W.groundAt(x, z)) - O.onChunk(b, () => W.groundAt(x, z)));
          points++;
          if (d > 0.002) apart++;
          worst = Math.max(worst, d);
        }
      }
    out.push(`  seams: ${pairs} edges, ${points} points; the two sides apart at ${apart} (${worst.toFixed(2)} m at the most)`);
  }
  return out;
}, world);

for (const l of lines) console.log(l);
if (errors.length) console.error(`page errors:\n  ${errors.slice(0, 5).join('\n  ')}`);
await browser.close();
