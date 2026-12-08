#!/usr/bin/env node
/* race — runs the buggy race headless, on autopilot, inside the page (the
   real physics, course and world), as fast as the CPU allows at a fixed
   1/60 s step.

     node tools/campus/race.mjs [chuteLimit=12] [--runs 1] [--log]

   The autopilot steers at a point a little ahead on the course (further
   the faster it goes) and brakes for The Chute down to `chuteLimit` m/s.
   It prints the finish time, how many walls it hit, how far it strayed
   from the centreline, and with --log a line per section. Several --runs
   in one page should agree to the hundredth: the sim is deterministic.
   Needs the dev server: `npx vite --port 5173`. */

import { openCampus } from './page.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const log = args.includes('--log');
const runs = Number(opt('runs', 1));
const url = opt('url', undefined);
const chute = Number(args.find((a) => !a.startsWith('--')) ?? 12);

const { browser, page, errors } = await openCampus({ url, width: 640, height: 400 });
await page.waitForTimeout(3000);

const results = [];
for (let n = 0; n < runs; n++) {
  const r = await page.evaluate(async ({ chute }) => {
    const D = await window.__mod('drive');
    const T = await window.__mod('trialState');
    const V = await window.__mod('vehicle');
    const W = await window.__mod('world');
    const C = await window.__mod('trafficSim');
    const P = await window.__mod('crowdSim');
    /* The scene's frame loop can't run while this loop does, so the traffic
       never gets to clear off the closed roads, and whoever is standing
       about stays put: wherever they happened to be would decide the race.
       Set the cars and the people aside for the run (put back after). */
    const parked = C.cars.splice(0);
    const crowd = P.people.splice(0);
    const spec = V.specFor(V.BUGGY);
    const s = { mode: 'walk', ride: D.initialRide(0, 0, 0), jet: { thrust: 0, equipped: false }, keys: new Set(), joy: { x: 0, y: 0 }, x: 0, z: 0, y: 0 };
    T.startTrial(s);
    const r = s.ride;
    const dt = 1 / 60;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const chuteAt = T.SECTIONS.find((x) => x.name === 'The Chute').from;
    let t = 0;
    let walls = 0;
    let maxOff = 0;
    let maxAir = 0;
    let airborne = 0;
    let section = '';
    // what slowed it: a sudden loss of speed, and what was there
    const knocks = [];
    const smashed0 = W.damage.version;
    const sections = [];
    while (T.trial.phase !== 'done' && t < 400 + T.COUNTDOWN) {
      const p = T.trial.progress;
      const aim = T.pointAt(p + 7 + Math.abs(r.speed) * 0.5);
      let err = Math.atan2(-(aim.x - r.x), -(aim.z - r.z)) - r.heading;
      err -= Math.round(err / (Math.PI * 2)) * Math.PI * 2;
      const here = T.sectionAt(p);
      const inChute = here.name === 'The Chute' || (p > chuteAt - 30 && p < chuteAt);
      const brake = inChute && r.speed > chute ? 1 : 0;
      const inp = { throttle: brake ? 0 : 1, brake, steer: clamp(err * 3), drift: false };
      const before = r.speed;
      D.stepRide(r, spec, T.trialInput(inp, r), dt);
      if (r.bump > 0.9 && before > 3) walls++;
      if (T.trial.phase === 'racing' && before - r.speed > 1.2 && knocks.length < 20) {
        knocks.push({ at: Math.round(T.trial.progress), from: +before.toFixed(1), to: +r.speed.toFixed(1) });
      }
      if (r.airborne) {
        airborne += dt;
        maxAir = Math.max(maxAir, r.y - T.COURSE[T.trial.at].y);
      }
      // the scene keeps the rider with the ride; the trial reads s.mode
      s.x = r.x;
      s.z = r.z;
      s.y = r.y;
      T.stepTrial(s, dt);
      if (T.trial.phase === 'racing') maxOff = Math.max(maxOff, T.trial.off);
      if (T.trial.phase === 'racing' && here.name !== section) {
        section = here.name;
        sections.push({ name: section, at: Math.round(p), clock: +T.trial.clock.toFixed(2), speed: +r.speed.toFixed(1) });
      }
      t += dt;
    }
    const out = {
      done: T.trial.phase === 'done',
      time: T.trial.phase === 'done' ? T.trial.result.time : null,
      progress: Math.round(T.trial.progress),
      length: Math.round(T.LENGTH),
      walls,
      maxOff: +maxOff.toFixed(1),
      airborne: +airborne.toFixed(2),
      maxAir: +maxAir.toFixed(2),
      sections,
      knocks,
      smashed: W.damage.version - smashed0,
    };
    T.leaveTrial();
    C.cars.push(...parked);
    P.people.push(...crowd);
    return out;
  }, { chute });
  results.push(r);
  const time = r.done ? `${Math.floor(r.time / 60)}:${(r.time % 60).toFixed(2).padStart(5, '0')}` : `DNF at ${r.progress}/${r.length} m`;
  console.log(`run ${n + 1}: ${time}  walls ${r.walls}  max off-course ${r.maxOff} m  airborne ${r.airborne} s (max ${r.maxAir} m)`);
  if (r.smashed) console.log(`  knocked down ${r.smashed} thing(s)`);
  for (const k of r.knocks) console.log(`  lost speed at ${k.at} m: ${k.from} → ${k.to} m/s`);
  if (log) for (const s of r.sections) console.log(`  ${s.name.padEnd(10)} from ${String(s.at).padStart(4)} m at ${String(s.clock).padStart(7)} s, ${s.speed} m/s`);
}
if (runs > 1) {
  const times = results.map((r) => (r.done ? r.time : `DNF@${r.progress}`));
  console.log(times.every((t) => t === times[0]) && results.every((r) => r.done) ? 'consistent across runs' : `INCONSISTENT: ${times.join(', ')}`);
}
if (errors.length) console.error('page errors:\n  ' + errors.join('\n  '));
await browser.close();
