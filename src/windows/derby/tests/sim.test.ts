import { describe, expect, it } from 'vitest';
// the stands, fences and benches round the playing fields (the scene loads these)
import '../../campus/venues';
import { clearOfBuildings, damage, floorAt, postAt, tickDamage } from '../../campus/world';
import { cars } from '../../campus/trafficSim';
import { people } from '../../campus/crowdSim';
import { aiInput, makeAi } from '../ai';
import { DerbyRace, DT } from '../sim';

/** Everyone in, or the results up and 20 s gone since you finished */
const finished = (race: DerbyRace) =>
  !!race.results && (race.racers.every((r) => r.progress.finished !== null) || race.clock - (race.player.progress.finished ?? Infinity) > 20);
import { CAMPUS_CIRCUIT } from '../tracks/campus';
import { TRACKS } from '../tracks';
import { Track } from '../track';

/** Run a whole race with the player's kart on a CPU's brain; returns the race */
function runRace(seed: number, limit = 400, def = CAMPUS_CIRCUIT) {
  const race = new DerbyRace(def, undefined, seed);
  const you = race.player;
  const brain = makeAi(seed + 5);
  race.start();
  let t = 0;
  let wrongWays = 0;
  let rescues = 0;
  const lanes = new Set<number>();
  /** seconds from your crossing the line to the results coming up */
  let wait: number | null = null;
  let jumps = 0;
  const flying = race.racers.map(() => false);
  while (!finished(race) && t < limit) {
    you.input = aiInput(brain, { skill: 0.92, drift: 0.7, lane: 0, wobble: 0.8 }, you.ride, you.spec, race.track, you.progress, [], DT, race.phase === 'racing');
    race.step(DT);
    if (wait === null && race.results && race.player.progress.finished !== null) wait = race.clock - race.player.progress.finished;
    if (race.wrongWay()) wrongWays++;
    race.racers.forEach((r, k) => {
      lanes.add(r.progress.lane);
      if (r.ride.airborne && !flying[k] && r.jumped) jumps++;
      flying[k] = r.ride.airborne;
    });
    for (const c of race.cues.splice(0)) if (c.kind === 'rescue') rescues++;
    t += DT;
  }
  return { race, t, wrongWays, rescues, lanes, jumps, wait };
}

describe('the circuits', () => {
  it('every circuit closes, and has a sensible length', () => {
    for (const def of TRACKS) {
      const t = new Track(def);
      expect(t.length).toBeGreaterThan(300);
      const a = t.pts[0];
      const b = t.pts[t.pts.length - 1];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(3);
    }
  });

  it.each(TRACKS.map((d) => [d.name, d] as const))("%s: every route stays clear of walls and fences, with room either side", (_, def) => {
    // (another session may move the Carnival or add buildings: this says where)
    const t = new Track(def);
    const tight: string[] = [];
    for (const p of t.lanes.flatMap((L) => L.pts.map((q) => ({ ...q, lane: L.name })))) {
      const y = floorAt(p.x, p.z).y;
      const where = `${p.lane} ${p.d.toFixed(0)} m (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
      if (!clearOfBuildings(p.x, p.z, Math.min(3, p.half - 0.8), y)) tight.push(`wall at ${where}`);
      // trees and lamps may stand near the line (they can be dodged, or knocked down); fences, stands and statues can't
      const post = postAt(p.x, p.z, Math.min(3.5, p.half - 1), y);
      if (post && post.kind !== 'tree' && post.kind !== 'lamp') tight.push(`${post.kind} at ${where}`);
    }
    expect(tight).toEqual([]);
  });
});

describe('a race', () => {
  // no traffic or people on the closed circuit
  cars.length = 0;
  people.length = 0;

  it.each(TRACKS.map((d) => [d.name, d] as const))('%s: runs from the lights to the flag, everyone finishing every lap', (_, def) => {
    const { race, t, rescues, lanes, jumps, wait } = runRace(1, 400, def);
    const laps = def.laps;
    // the results come up a moment after you cross the line, not when the last kart does
    expect(wait).not.toBeNull();
    expect(wait!).toBeLessThan(3);
    // every way round gets driven, and the ramps get jumped
    expect([...lanes].sort()).toEqual(race.track.lanes.map((L) => L.id));
    expect(jumps).toBeGreaterThan(race.track.features.filter((f) => f.kind === 'ramp').length * laps);
    expect(race.results).not.toBeNull();
    const results = race.results!;
    expect(results).toHaveLength(6);
    const L = race.track.length * laps;
    // an average of 15–30 m/s round
    for (const r of results) {
      expect(r.time).not.toBeNull();
      expect(r.time!).toBeGreaterThan(L / 30);
      expect(r.time!).toBeLessThan(L / 15);
    }
    // the ones who really finished ran the whole distance
    const finishers = race.racers.filter((r) => r.progress.finished !== null);
    expect(finishers.length).toBeGreaterThanOrEqual(4);
    for (const r of finishers) expect(r.progress.run).toBeGreaterThanOrEqual(L);
    // places are 1…6, in time order
    expect(results.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(t).toBeLessThan(400);
    // the autopilot shouldn't need lifting back more than now and then
    expect(rescues).toBeLessThanOrEqual(2);
    console.log(
      `finished in ${t.toFixed(1)} s; ` +
        results.map((r) => `${r.place}. ${r.name} ${r.time!.toFixed(2)} (best lap ${r.bestLap?.toFixed(2)})`).join(', ') +
        `; rescues ${rescues}; racer rescues ${race.racers.map((r) => r.progress.splits.length).join('/')}`,
    );
  });

  it('is the same every time with the same seed', () => {
    // whatever the last race knocked down, stood back up
    const regrow = () => {
      for (let k = 0; k < 400; k++) tickDamage(damage.now + 0.5, 0.5, () => false);
    };
    regrow();
    const a = runRace(7, 120).race;
    regrow();
    const b = runRace(7, 120).race;
    expect(a.racers.map((r) => r.progress.run.toFixed(3))).toEqual(b.racers.map((r) => r.progress.run.toFixed(3)));
  });

  it('holds everyone on the grid through the countdown', () => {
    const race = new DerbyRace(CAMPUS_CIRCUIT, undefined, 3);
    const start = race.racers.map((r) => [r.ride.x, r.ride.z]);
    race.start();
    race.player.input = { throttle: 1, brake: 0, steer: 0, drift: false };
    for (let t = 0; t < 3.5; t += DT) race.step(DT);
    expect(race.phase).toBe('countdown');
    race.racers.forEach((r, k) => {
      expect(Math.hypot(r.ride.x - start[k][0], r.ride.z - start[k][1])).toBeLessThan(0.05);
    });
    const cues = race.cues.map((c) => c.kind);
    expect(cues).toEqual(['count', 'count', 'count']);
  });

  it('gives a rocket start for the throttle just before GO, and floods it held from the start', () => {
    const rocket = new DerbyRace(CAMPUS_CIRCUIT, undefined, 3);
    rocket.start();
    while (rocket.clock < -0.7) rocket.step(DT);
    rocket.player.input = { throttle: 1, brake: 0, steer: 0, drift: false };
    while (rocket.phase === 'countdown') rocket.step(DT);
    expect(rocket.cues.some((c) => c.kind === 'rocket')).toBe(true);
    expect(rocket.player.ride.boost).toBeGreaterThan(0.9);

    const flood = new DerbyRace(CAMPUS_CIRCUIT, undefined, 3);
    flood.start();
    flood.player.input = { throttle: 1, brake: 0, steer: 0, drift: false };
    while (flood.phase === 'countdown') flood.step(DT);
    expect(flood.cues.some((c) => c.kind === 'stall')).toBe(true);
  });

  it('the steering assist steers a kart that only holds the throttle round corners, off the barriers', () => {
    const hands = (assist: boolean, seed: number) => {
      const race = new DerbyRace(CAMPUS_CIRCUIT, undefined, seed);
      race.assist = assist;
      race.start();
      while (race.phase === 'countdown') race.step(DT);
      let knocks = 0;
      for (let t = 0; t < 30; t += DT) {
        race.player.input = { throttle: 1, brake: 0, steer: 0, drift: false };
        race.step(DT);
        if (race.player.ride.bump > 0.4) knocks++;
        race.cues.length = 0;
      }
      return { run: race.player.progress.run, knocks };
    };
    // (whoever else is on the grid changes where it's knocked: the same holds for each of them)
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const off = hands(false, seed);
      const on = hands(true, seed);
      console.log(`no hands, 30 s, grid ${seed}: assist off ran ${off.run.toFixed(0)} m (${off.knocks} knocks), on ran ${on.run.toFixed(0)} m (${on.knocks} knocks)`);
      expect(on.run, `grid ${seed}`).toBeGreaterThan(off.run + 50);
      // (for the ground it covers: it gets round more corners in the time, with more barriers to meet)
      expect(on.knocks / on.run, `grid ${seed}`).toBeLessThan(off.knocks / off.run);
    }
  });

  it('lifts a kart driven off into the distance back onto the line', () => {
    const race = new DerbyRace(CAMPUS_CIRCUIT, undefined, 3);
    race.start();
    while (race.phase === 'countdown') race.step(DT);
    const you = race.player;
    // dropped far off the circuit, on the lawn of the Mall
    Object.assign(you.ride, { x: -150, z: 160, y: floorAt(-150, 160).y, speed: 0 });
    for (let t = 0; t < 3; t += DT) race.step(DT);
    expect(race.cues.some((c) => c.kind === 'rescue')).toBe(true);
    expect(Math.abs(you.progress.lateral)).toBeLessThan(6);
  });
});
