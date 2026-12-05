/* fetch-campus — downloads the raw inputs for the Carnegie Mellon campus
   world into tools/campus/cache (gitignored):

   - osm.json: buildings, roads and paths, landuse, trees and landmarks from
     OpenStreetMap via the Overpass API. © OpenStreetMap contributors, ODbL.
   - terrain/15-x-y.png: elevation from the AWS Terrain Tiles open dataset
     (Terrarium encoding; sources include USGS 3DEP).

   Then run build-campus.mjs to turn them into src/data/campus.json.

     node tools/campus/fetch-campus.mjs        # skips what's already cached
     node tools/campus/fetch-campus.mjs --force */

import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BBOX, TERRAIN_ZOOM, tileRange } from './campus-area.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, 'cache');
const force = process.argv.includes('--force');
mkdirSync(join(cache, 'terrain'), { recursive: true });

const UA = 'andyxu.dev-campus-builder/1.0 (+https://andyxu.dev)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* --- OpenStreetMap ---------------------------------------------------------- */

const { south, west, north, east } = BBOX;
const b = `${south},${west},${north},${east}`;
const QUERY = `[out:json][timeout:120];
(
  way["building"](${b});
  relation["building"](${b});
  way["building:part"](${b});
  way["highway"](${b});
  way["landuse"](${b});
  way["leisure"](${b});
  way["natural"](${b});
  node["natural"="tree"](${b});
  way["amenity"="parking"](${b});
  way["barrier"="fence"]["name"](${b});
  node["tourism"](${b});
  node["historic"](${b});
  way["man_made"](${b});
);
out body;
>;
out skel qt;`;

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

async function fetchOsm() {
  const out = join(cache, 'osm.json');
  if (existsSync(out) && !force) {
    console.log('osm.json cached');
    return;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    for (const url of ENDPOINTS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: QUERY }),
        });
        const text = await res.text();
        if (res.ok && text.length > 10_000 && text.trimStart().startsWith('{')) {
          writeFileSync(out, text);
          console.log(`osm.json from ${url} (${(text.length / 1e6).toFixed(1)} MB)`);
          return;
        }
        console.log(`  ${url}: ${res.status}, ${text.length} bytes — trying another`);
      } catch (err) {
        console.log(`  ${url}: ${err.message}`);
      }
    }
    const wait = 10_000 * 2 ** attempt;
    console.log(`  all busy; retrying in ${wait / 1000}s`);
    await sleep(wait);
  }
  throw new Error('Overpass unavailable; try again later');
}

/* --- Terrain ---------------------------------------------------------------- */

async function fetchTerrain() {
  const { x0, x1, y0, y1 } = tileRange(TERRAIN_ZOOM);
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const out = join(cache, 'terrain', `${TERRAIN_ZOOM}-${x}-${y}.png`);
      if (existsSync(out) && !force) continue;
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${TERRAIN_ZOOM}/${x}/${y}.png`;
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      writeFileSync(out, Buffer.from(await res.arrayBuffer()));
      console.log(`terrain ${TERRAIN_ZOOM}/${x}/${y}`);
    }
  }
}

await fetchOsm();
await fetchTerrain();
console.log('done — now run tools/campus/build-campus.mjs');
