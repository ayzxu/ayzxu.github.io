/* octagonSound — what a fight sounds like: what each thing that happens in it makes a noise of (octagonNoise.ts has the noises), how the
   crowd's taking it (stands.ts, which is a real one: crowdNoise.ts), and what you can hear of any of it with your bell rung. */

import { sfx } from './sfx';
import { CAGE, outside, toWorld } from './octagon';
import { REVEAL } from './octagonGame';
import { STRIKES } from './octagonMoves';
import { fight, since, type FightEvent, type Fighter } from './octagonState';
import type { FightNoise } from './octagonNoise';
import { clearStands, erupt, stands, stepStands, type Mood } from './stands';

/** How much of what's going on you can't hear, for having been hit (0 … 1): Sound.tsx turns the top of everything down by it */
export const ears = { dull: 0 };

export type Noise = { kind: FightNoise; power: number; /** seconds after it's happened, on the fight's clock */ after?: number };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** What a thing that's happened makes a noise of */
export function noisesOf(e: FightEvent): Noise[] {
  const m = e.strike ? STRIKES[e.strike] : null;
  // (as hard as it was, or if nobody's said, as hard as they come)
  const power = e.power ?? (m ? m.damage / 25 : 0.5);
  switch (e.kind) {
    case 'throw':
      // the air, a moment before it's there. (A jab hardly makes any)
      if (!m) return [];
      return [{ kind: 'cageWhiff', power: m.limb === 'leg' ? 1.25 + 0.3 * power : 0.2 + 0.4 * power, after: Math.max(0, m.hit - 0.1) }, ...(m.limb === 'leg' || m.path === 'spin' ? [{ kind: 'cageScuff' as const, power: 0.6, after: 0.05 }] : [])];
    case 'land':
      if (!m) return [];
      if (e.landed === 'missed' || e.landed === 'slipped') return [{ kind: 'cageWhiff', power: m.limb === 'leg' ? 1.5 + 0.5 * power : 0.45 + 0.5 * power }];
      if (e.landed === 'checked') return [{ kind: 'cageCheck', power }];
      if (e.landed === 'blocked') return [{ kind: 'cageGuard', power: m.limb === 'leg' ? Math.min(1.1, power + 0.25) : power }];
      if (m.limb === 'leg') return [{ kind: m.zone === 'leg' ? 'cageThigh' : 'cageShin', power }];
      return [{ kind: m.zone === 'body' ? 'cageBody' : 'cageGlove', power }];
    case 'guardBreak':
      return [{ kind: 'cageGuard', power: 1.1 }];
    case 'rocked':
      // (it's you: there it goes)
      return e.on === 0 ? [{ kind: 'cageRing', power: 1 }] : [];
    case 'buckled':
      return [{ kind: 'cageScuff', power: 1 }];
    case 'bodied':
      return [{ kind: 'cageBreath', power: 1 }];
    case 'down':
      return [{ kind: 'cageFall', power: 0.7, after: 0.42 }];
    case 'up':
      return [{ kind: 'cageScuff', power: 0.8 }];
    case 'count':
      // the referee's hand on the canvas
      return [{ kind: 'cageSlap', power: 0.6 }];
    case 'horn':
    case 'end':
      return [{ kind: 'cageHorn', power: 1 }];
    case 'ten':
      return [{ kind: 'cageTen', power: 1 }];
    case 'over':
      return e.how === 'cards' || e.how === 'draw' ? [] : [{ kind: 'cageHorn', power: 1, after: 0.9 }];
    case 'feint':
    case 'recovered':
      return [];
  }
}

const now = {
  going: false,
  said: 0,
  /** noises still to come */
  due: [] as { at: number; kind: FightNoise; power: number; x: number; y: number; z: number; by: 0 | 1; n: number }[],
  /** how lively it's been lately (0 … 1), and since anybody last drew breath over it (s) */
  heat: 0,
  gasp: 9,
  /** when it's to be said who's won it, on the fight's clock: nobody cheers before that */
  verdict: 0,
  /** how far through it the end being shown again was */
  again: -9,
  /** each of them: where they were, how far they've gone since a foot last moved, when they next breathe out, how long since they were on the fence */
  who: [0, 1].map(() => ({ x: 0, z: 0, gone: 0, breath: 1, fence: 9, vx: 0, vz: 0, swapped: 9 })),
};

/** Somewhere in the cage, making a noise */
function noise(kind: FightNoise, x: number, y: number, z: number, power: number) {
  const [wx, wz] = toWorld(x, z);
  sfx(kind, wx, CAGE.y + y, wz, power);
}

/** That's it, and whose it is */
function won() {
  if (fight.winner === null) return;
  erupt(fight.winner ? 'them' : 'us', 1);
  if (!fight.winner) stands.tape = 0;
}

/** The people round it, over something that's happened */
function crowd(e: FightEvent, most: FightEvent['kind'] | undefined) {
  // (all of it off the one shot: they only go up the once, for the most of it)
  const lesser = most !== undefined && e.kind !== most;
  const power = e.power ?? 0;
  const mine = e.by === 0 ? 'us' : 'them';
  switch (e.kind) {
    case 'land': {
      const hit = e.landed === 'clean';
      now.heat = Math.min(1, now.heat + (hit ? 0.1 + 0.32 * power : 0.035));
      // (a good one, and they all go "ohhh": not over every one, or it'd be nothing else)
      if (hit && power > 0.55 && now.gasp > 1.6 && !lesser) {
        now.gasp = 0;
        stands.loud = 0.12 + 0.4 * power;
        stands.groans++;
        stands.flash = Math.max(stands.flash, 0.5 * power);
      }
      return;
    }
    case 'rocked':
      now.gasp = 0;
      now.heat = 1;
      if (!lesser) erupt(mine, 0.55);
      return;
    case 'down':
      now.gasp = 0;
      now.heat = 0.6;
      if (!lesser) erupt(mine, 0.85);
      return;
    case 'up':
      // (up off the canvas: they like that, whoever it is)
      erupt(e.on === 0 ? 'us' : 'them', 0.5);
      return;
    case 'over':
      if (e.how === 'cards' || e.how === 'draw') now.verdict = e.at + REVEAL;
      else won();
      return;
    case 'horn':
      erupt('us', 0.45);
      return;
    case 'end':
      now.heat *= 0.4;
      return;
  }
}

/** What they're doing while nothing's happened */
export function mood(): Mood {
  const { heat } = now;
  switch (fight.phase) {
    case 'walkout':
      return { tense: 0, swell: 0.3, chant: 0.85, jeer: 0 };
    case 'faceoff':
      return { tense: 0.35, swell: 0.4, chant: 0.1, jeer: 0 };
    case 'fight':
      // a murmur while they're looking at each other, and up and up as they're not
      return { tense: 0.3 * (1 - heat), swell: 0.62 * heat ** 1.3, chant: 0.06, jeer: 0 };
    case 'count':
      return { tense: 0.85, swell: 0.28, chant: 0, jeer: 0 };
    case 'corner':
      return { tense: 0, swell: 0, chant: 0.6, jeer: 0 };
    case 'stopped':
    case 'replay':
      return { tense: 0, swell: 0.2, chant: 0.2, jeer: 0 };
    case 'result':
      return now.verdict ? { tense: 0.7, swell: 0.2, chant: 0, jeer: 0 } : { tense: 0, swell: 0, chant: fight.winner === 0 ? 1 : 0.35, jeer: 0 };
  }
}

/** Their feet, their breath, and the fence if they're put into it */
function body(f: Fighter, dt: number) {
  const w = now.who[f.who];
  const [dx, dz] = [f.x - w.x, f.z - w.z];
  const moved = Math.hypot(dx, dz);
  w.fence += dt;
  // (put somewhere else altogether: nobody's walked there)
  if (moved < 0.6) {
    w.gone += moved;
    const speed = moved / dt;
    const up = f.act !== 'down' && f.act !== 'out';
    if (w.gone > 0.5 && up) {
      w.gone = 0;
      noise('cageScuff', f.x, 0.05, f.z, clamp(0.15 + speed * 0.16, 0.15, 0.7));
    }
    // stopped dead by the fence, that they were going at
    const { by, panel } = outside(f.x, f.z);
    const a = (panel * Math.PI) / 4;
    const into = w.vx * Math.sin(a) + w.vz * Math.cos(a);
    if (by > -0.62 && into > 1.2 && speed < into * 0.6 && w.fence > 0.7) {
      w.fence = 0;
      noise('cageFence', f.x, 1, f.z, clamp(into / 4, 0.3, 1));
    }
    [w.vx, w.vz] = [dx / dt, dz / dt];
  }
  [w.x, w.z] = [f.x, f.z];
  // (feet the other way round)
  if (f.swapped < w.swapped && f.swapped < 0.1) noise('cageScuff', f.x, 0.05, f.z, 0.7);
  w.swapped = f.swapped;
  // blowing: sooner, and harder, the less wind there is
  const blown = clamp((46 - f.wind) / 46, 0, 1);
  if (blown > 0 && fight.phase === 'fight') {
    w.breath -= dt * (0.5 + 0.7 * blown);
    if (w.breath <= 0) {
      w.breath = 1;
      // (you hear your own)
      noise('cageBreath', f.x, 1.5, f.z, (f.who ? 0.35 : 0.8) * (0.3 + 0.7 * blown));
    }
  } else w.breath = 0.6;
}

/** On by dt, after the fight and the cameras: the noises for whatever's just happened, and the crowd's mood */
export function stepFightSound(dt: number) {
  if (!fight.on || dt <= 0) return;
  const fresh = !now.going;
  if (fresh || fight.said < now.said) {
    Object.assign(now, { going: true, said: 0, heat: 0, gasp: 9, verdict: 0, again: -9 });
    now.due.length = 0;
    fight.fighters.forEach((f, i) => Object.assign(now.who[i], { x: f.x, z: f.z, gone: 0, breath: 1, fence: 9, vx: 0, vz: 0, swapped: f.swapped }));
    ears.dull = 0;
    clearStands(true);
  }
  const got = since(now.said);
  now.said = got.now;
  const most = (['over', 'down', 'rocked'] as const).find((k) => got.fresh.some((e) => e.kind === k));
  for (const e of got.fresh) {
    const f = fight.fighters[e.kind === 'land' || e.kind === 'down' ? e.on : e.by];
    const [x, y, z] = [e.x ?? f.x, e.y ?? 1.3, e.z ?? f.z];
    // (called back before it went anywhere: no air moved)
    if (e.kind === 'feint') now.due = now.due.filter((d) => d.by !== e.by || d.kind !== 'cageWhiff');
    for (const n of noisesOf(e)) {
      const pace = e.kind === 'throw' ? (f.strike?.pace ?? 1) : 1;
      if (n.after) now.due.push({ at: e.at + n.after / pace, kind: n.kind, power: n.power, x, y: n.kind === 'cageFall' ? 0.1 : y, z, by: e.by, n: got.now });
      else noise(n.kind, x, y, z, n.power);
    }
    crowd(e, most);
  }
  for (let i = now.due.length - 1; i >= 0; i--) {
    const d = now.due[i];
    if (fight.clock < d.at) continue;
    now.due.splice(i, 1);
    noise(d.kind, d.x, d.y, d.z, d.power);
  }
  if (now.verdict && fight.clock >= now.verdict) {
    now.verdict = 0;
    won();
  }
  // the one that did it, each time it's shown again: slower, so lower, and from further off
  const u = fight.replay.on ? fight.replay.at - fight.replay.of : -9;
  if (u >= 0 && now.again < 0 && now.again > -3 && fight.last) {
    const m = STRIKES[fight.last];
    const l = fight.fighters[fight.winner === 0 ? 1 : 0];
    noise(m.limb === 'leg' ? 'cageShin' : m.zone === 'body' ? 'cageBody' : 'cageGlove', l.x, 1.4, l.z, 0.7);
  }
  now.again = u;
  for (const f of fight.fighters) body(f, dt);

  now.gasp += dt;
  now.heat *= Math.exp(-dt / 2.6);
  stepStands(dt, mood());
  // your ears: gone as you're rocked, and back a bit before your legs are
  const you = fight.fighters[0];
  const dull = fight.phase === 'fight' || fight.phase === 'count' ? (you.act === 'down' ? 0.8 : you.rocked > 0 ? clamp(0.35 + you.rocked * 0.3, 0, 0.85) : 0) : 0;
  ears.dull += (dull - ears.dull) * (1 - Math.exp(-dt * (dull > ears.dull ? 14 : 2.2)));
  if (ears.dull < 0.002) ears.dull = 0;
}

export function endFightSound() {
  now.going = false;
  now.due.length = 0;
  ears.dull = 0;
}
