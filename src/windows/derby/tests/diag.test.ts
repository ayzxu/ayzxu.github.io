import { it } from 'vitest';
import '../../campus/venues';
import { cars } from '../../campus/trafficSim';
import { people } from '../../campus/crowdSim';
import { damage } from '../../campus/world';
import { sfxQueue } from '../../campus/sfx';
import { aiInput, makeAi } from '../ai';
import { DerbyRace, DT } from '../sim';

/** Everyone in, or the results up and 20 s gone since you finished */
const finished = (race: DerbyRace) =>
  !!race.results && (race.racers.every((r) => r.progress.finished !== null) || race.clock - (race.player.progress.finished ?? Infinity) > 20);
import { trackById } from '../tracks';

it.skipIf(!process.env.DIAG)('diagnose a race', () => {
  cars.length = 0;
  people.length = 0;
  const race = new DerbyRace(trackById(process.env.TRACK ?? 'campus'), undefined, Number(process.env.SEED ?? 1));
  const you = race.player;
  const brain = makeAi(11);
  race.start();
  const st = race.racers.map(() => ({ walls: [] as string[], drifts: 0, boosts: 0, off: 0, rescues: 0, maxLat: 0, air: 0, lanes: new Set<string>(), jumps: 0, wallHits: 0 }));
  const wasAir = race.racers.map(() => false);
  const wasDrift = race.racers.map(() => 0);
  const wasRescue = race.racers.map(() => 0);
  let t = 0;
  const smashed0 = damage.version;
  while (!finished(race) && t < 600) {
    you.input = aiInput(brain, { skill: 0.92, drift: 0.7, lane: 0, wobble: 0.8 }, you.ride, you.spec, race.track, you.progress, [], DT, race.phase === 'racing');
    const before = race.racers.map((r) => r.ride.speed);
    race.step(DT);
    sfxQueue.length = 0;
    race.cues.length = 0;
    race.racers.forEach((r, k) => {
      const s = st[k];
      if (r.ride.drift && !wasDrift[k]) s.drifts++;
      if (!r.ride.drift && wasDrift[k] && r.ride.boost > 0) s.boosts++;
      wasDrift[k] = r.ride.drift;
      if (r.rescue > 0 && !wasRescue[k]) {
        s.rescues++;
        s.walls.push(`R@${r.progress.s.toFixed(0)}(${r.ride.x.toFixed(0)},${r.ride.z.toFixed(0)})`);
      }
      wasRescue[k] = r.rescue;
      if (r.ride.bump > 0.9 && before[k] > 4 && s.walls.length < 12) s.walls.push(`${r.progress.s.toFixed(0)}@${before[k].toFixed(0)}`);
      if (Math.abs(r.progress.lateral) > race.track.def.half + 1.5) s.off += DT;
      s.maxLat = Math.max(s.maxLat, Math.abs(r.progress.lateral));
      if (r.ride.airborne) s.air += DT;
      if (r.progress.lane) s.lanes.add(`${r.progress.lane}@${r.progress.laps}`);
      if (r.ride.airborne && !wasAir[k] && r.jumped) s.jumps++;
      wasAir[k] = r.ride.airborne;
      if (r.ride.bump > 0.5 && before[k] > 6 && Math.abs(r.progress.lateral) > 5) s.wallHits++;
    });
    t += DT;
  }
  console.log(`t=${t.toFixed(1)} smashed=${damage.version - smashed0}`);
  race.results?.forEach((r) => {
    const s = st[r.index];
    console.log(`${r.place}. ${r.name.padEnd(15)} ${r.time?.toFixed(2)} best ${r.bestLap?.toFixed(2)} laps ${race.racers[r.index].progress.splits.map((x, k, a) => (x - (k ? a[k - 1] : 0)).toFixed(1)).join('/')} drifts ${s.drifts} boosts ${s.boosts} rescues ${s.rescues} off ${s.off.toFixed(1)}s maxLat ${s.maxLat.toFixed(1)} air ${s.air.toFixed(1)} jumps ${s.jumps} wallHits ${s.wallHits} lanes ${[...s.lanes].join(',')} walls ${s.walls.join(' ')}`);
  });
});
