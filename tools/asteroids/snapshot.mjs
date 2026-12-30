// The prebuild step runs this with Node built-ins only.
// No raw responses: NeoWs includes request links with the key in the query.
import { writeFile } from 'node:fs/promises';

// The existing Pages job supplies the legacy name. Vite's envPrefix
// excludes both keys, even if a client module references import.meta.env.
const key = (process.env.NASA_API_KEY || process.env.VITE_NASA_API_KEY)?.trim();
const endpoint = 'https://api.nasa.gov/neo/rest/v1/';
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

async function get(path, signal) {
  const url = new URL(path, endpoint);
  url.searchParams.set('api_key', key);
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error('NASA unavailable');
  return response.json();
}

// Copy only the fields the map uses, including only the matching approach
// when a single asteroid has several approaches.
function project(neo, date) {
  const { id, name, is_potentially_hazardous_asteroid } = neo;
  const close = neo.close_approach_data.find((a) => a.close_approach_date === date);
  if (!close || !/^\d{1,16}$/.test(id) || typeof name !== 'string') return [];
  const { estimated_diameter_min, estimated_diameter_max } = neo.estimated_diameter.meters;
  return [{
    id, name, is_potentially_hazardous_asteroid,
    nasa_jpl_url: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=' + id,
    estimated_diameter: { meters: { estimated_diameter_min, estimated_diameter_max } },
    close_approach_data: [{
      epoch_date_close_approach: close.epoch_date_close_approach,
      relative_velocity: { kilometers_per_second: close.relative_velocity.kilometers_per_second },
      miss_distance: { kilometers: close.miss_distance.kilometers },
    }],
  }];
}

async function snapshot() {
  // Yesterday through tomorrow covers local dates on both sides of midnight.
  const now = Date.now();
  const start = day(now - 86400000);
  const end = day(now + 86400000);
  const signal = AbortSignal.timeout(35000);
  const feed = await get(`feed?start_date=${start}&end_date=${end}`, signal);
  const days = {};
  const orbits = {};
  for (const date of [start, day(now), end]) {
    const raw = feed.near_earth_objects[date];
    if (!Array.isArray(raw)) continue;
    days[date] = raw.flatMap((neo) => project(neo, date))
      .sort((a, b) => a.close_approach_data[0].miss_distance.kilometers - b.close_approach_data[0].miss_distance.kilometers)
      .slice(0, 40);
  }
  const ids = [...new Set(Object.values(days).flat().map((neo) => neo.id))];
  async function worker() {
    while (ids.length && !signal.aborted) {
      const id = ids.pop();
      try {
        const { orbital_data: data } = await get('neo/' + id, signal);
        const { epoch_osculation, eccentricity, semi_major_axis, inclination,
          ascending_node_longitude, perihelion_argument, mean_anomaly, mean_motion } = data;
        const { orbit_class_type, orbit_class_description } = data.orbit_class ?? {};
        orbits[id] = { epoch_osculation, eccentricity, semi_major_axis, inclination,
          ascending_node_longitude, perihelion_argument, mean_anomaly, mean_motion,
          orbit_class: { orbit_class_type, orbit_class_description } };
      } catch {
        // Missing elements can still be fetched independently by a visitor.
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  const json = JSON.stringify({ days, orbits });
  if (json.includes(key) || json.includes(encodeURIComponent(key)) || /api_key/i.test(json)) {
    throw new Error('Unexpected data');
  }
  await writeFile(new URL('../../src/data/neo.snapshot.json', import.meta.url), json);
}

if (key) {
  try {
    await snapshot();
  } catch {
    // Errors from fetch may include the request URL. Never print them.
    console.warn('::notice::Asteroid snapshot unavailable. Using the public feed.');
  }
}
