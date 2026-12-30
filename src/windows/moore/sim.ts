/* Moore's War: the game itself, with nothing drawn. Two sides (0: yours, on
   the left; 1: theirs), stepped a fixed slice of time at a go, its own dice
   (so a seed plays the same game twice), and a list of what's just happened
   for whoever's drawing it and making the noises. */

import {
  DIFFS,
  ERAS,
  FRONT,
  LAST_ERA,
  OVERCLOCK_BY,
  OVERCLOCK_CD,
  OVERCLOCK_FOR,
  PERK_IDS,
  QUEUE,
  SLOT_COST,
  SPECIAL_CD,
  START_BITS,
  WIDTH,
  eraPower,
  type Diff,
  type PerkId,
  type SpecialKind,
  type UnitSpec,
} from './data';

export type Side = 0 | 1;

export type Unit = {
  id: number;
  side: Side;
  era: number;
  slot: number;
  x: number;
  hp: number;
  max: number;
  /** how far into a blow it is (s); 0: not swinging */
  swing: number;
  /** the blow's landed, this swing */
  struck: boolean;
  moving: boolean;
  /** seconds of moths left on it; and of being stunned */
  bugs: number;
  stun: number;
  /** when it was last hit (game time) */
  hitAt: number;
  born: number;
  /** how many of theirs it's broken: a seasoned one hits harder (up to VETERAN of them count) */
  kills: number;
};

export type Shot = {
  side: Side;
  era: number;
  /** thrown by one of the programs, or by a turret */
  turret: boolean;
  x0: number;
  y0: number;
  /** who it's for: a unit's id, or −1 for their machine */
  target: number;
  tx: number;
  /** the program that threw it (−1: a turret) */
  from: number;
  t: number;
  dur: number;
  dmg: number;
};

/** Something on its way down the wire, or out of the sky */
export type Hazard =
  | { kind: 'cog'; side: Side; x: number; dmg: number; hit: Set<number> }
  | { kind: 'moths'; side: Side; until: number }
  | { kind: 'block' | 'bomb' | 'bolt'; side: Side; x: number; at: number; dmg: number; r: number; done: boolean };

export type Team = {
  bits: number;
  research: number;
  era: number;
  hp: number;
  max: number;
  queue: { slot: number; era: number; left: number; total: number }[];
  /** the generation of the turret in each place (−1: empty), of the places bought */
  turrets: number[];
  turretCd: number[];
  special: number;
  overclock: number;
  fast: number;
  perks: PerkId[];
  /** two to choose between, having just moved on */
  choice: [PerkId, PerkId] | null;
  kills: number;
  made: number;
};

export type Happening =
  | { type: 'spawn' | 'die'; side: Side; era: number; slot: number; x: number }
  | { type: 'hit'; side: Side; x: number; y: number; dmg: number; base: boolean }
  | { type: 'throw'; side: Side; era: number; turret: boolean }
  | { type: 'era'; side: Side; era: number }
  | { type: 'special'; side: Side; kind: SpecialKind }
  | { type: 'boom'; side: Side; kind: 'block' | 'bomb' | 'bolt' | 'cog'; x: number; r: number }
  | { type: 'overclock'; side: Side }
  | { type: 'bits'; x: number; n: number }
  | { type: 'star'; side: Side; x: number; n: number }
  | { type: 'streak'; side: Side; x: number; n: number; bits: number }
  | { type: 'over'; winner: Side };

type Mind = { next: number; want: number | null; evolveAt: number };

export type Game = {
  t: number;
  diff: Diff;
  teams: [Team, Team];
  units: Unit[];
  shots: Shot[];
  hazards: Hazard[];
  happened: Happening[];
  winner: Side | null;
  seed: number;
  ids: number;
  minds: [Mind, Mind];
  /** each side's run of breakages, one soon after another: how many, and when the last was */
  streak: [{ n: number; at: number }, { n: number; at: number }];
};

/** One step of the game's clock (s) */
export const TICK = 1 / 30;
/** A machine's own heat: after this long, both take more and more from every blow, so it ends */
export const OVERHEAT = 720;
/** what breaking one of theirs pays, of what it cost them */
const BOUNTY = 0.35;
const SHOT_SPEED = 430;
/** the breakages that season a program, and what each adds to its blows */
export const VETERAN = 3;
const SEASONED = 0.06;
/** breakages this close together (s) are one run; the runs that pay */
const STREAK_GAP = 1.6;
const STREAKS = [3, 5, 8, 12];
/** what a thrown thing does to a heavy, over what it does to anything else */
export const VS_HEAVY = 1.8;
const COG_SPEED = 330;
/** how far back in its doorway a machine's programs can stand (px) */
const DOORWAY = 64;
/** how near its door one has to be for a blow at it to tell on the machine too (px), and how much of it does */
const AT_DOOR = 70;
const THROUGH = 1;

/* --- dice ------------------------------------------------------------------------ */

function roll(g: Game): number {
  g.seed = (g.seed + 0x6d2b79f5) >>> 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* --- where things are ------------------------------------------------------------- */

export const dirOf = (side: Side) => (side === 0 ? 1 : -1);
export const frontOf = (side: Side) => (side === 0 ? FRONT : WIDTH - FRONT);
export const specOf = (u: { era: number; slot: number }): UnitSpec => ERAS[u.era].units[u.slot];
const other = (side: Side): Side => (side === 0 ? 1 : 0);
const has = (t: Team, p: PerkId) => t.perks.includes(p);

function newTeam(): Team {
  return {
    bits: START_BITS,
    research: 0,
    era: 0,
    hp: ERAS[0].baseHp,
    max: ERAS[0].baseHp,
    queue: [],
    turrets: [-1],
    turretCd: [0],
    special: SPECIAL_CD * 0.5,
    overclock: 12,
    fast: 0,
    perks: [],
    choice: null,
    kills: 0,
    made: 0,
  };
}

export function newGame(diff: Diff, seed: number): Game {
  return {
    t: 0,
    diff,
    teams: [newTeam(), newTeam()],
    units: [],
    shots: [],
    hazards: [],
    happened: [],
    winner: null,
    seed: seed >>> 0,
    ids: 1,
    streak: [
      { n: 0, at: -9 },
      { n: 0, at: -9 },
    ],
    minds: [
      { next: 0, want: null, evolveAt: 0 },
      { next: 2, want: null, evolveAt: 0 },
    ],
  };
}

/* --- what a side can do ------------------------------------------------------------ */

export function canTrain(g: Game, side: Side, slot: number): boolean {
  const t = g.teams[side];
  return g.winner === null && t.queue.length < QUEUE && t.bits >= ERAS[t.era].units[slot].cost;
}

export function train(g: Game, side: Side, slot: number): boolean {
  if (!canTrain(g, side, slot)) return false;
  const t = g.teams[side];
  const spec = ERAS[t.era].units[slot];
  t.bits -= spec.cost;
  const total = spec.train * (has(t, 'factory') ? 0.65 : 1);
  t.queue.push({ slot, era: t.era, left: total, total });
  return true;
}

export type TurretDeal = { kind: 'unlock' | 'build' | 'upgrade' | 'none'; cost: number };

/** What pressing turret place `i` would do, and for how much */
export function turretDeal(g: Game, side: Side, i: number): TurretDeal {
  const t = g.teams[side];
  if (i > t.turrets.length || i >= SLOT_COST.length) return { kind: 'none', cost: 0 };
  if (i === t.turrets.length) return { kind: 'unlock', cost: SLOT_COST[i] };
  const now = t.turrets[i];
  const cost = ERAS[t.era].turret.cost;
  if (now < 0) return { kind: 'build', cost };
  // (the old one's worth half what it cost, towards the new)
  if (now < t.era) return { kind: 'upgrade', cost: cost - Math.round(ERAS[now].turret.cost / 2) };
  return { kind: 'none', cost: 0 };
}

export function buyTurret(g: Game, side: Side, i: number): boolean {
  const t = g.teams[side];
  const deal = turretDeal(g, side, i);
  if (g.winner !== null || deal.kind === 'none' || t.bits < deal.cost) return false;
  t.bits -= deal.cost;
  if (deal.kind === 'unlock') {
    t.turrets.push(-1);
    t.turretCd.push(0);
  } else t.turrets[i] = t.era;
  return true;
}

export const canEvolve = (g: Game, side: Side) => {
  const t = g.teams[side];
  return g.winner === null && t.era < LAST_ERA && !t.choice && t.research >= ERAS[t.era].need;
};

export function evolve(g: Game, side: Side): boolean {
  if (!canEvolve(g, side)) return false;
  const t = g.teams[side];
  t.research -= ERAS[t.era].need;
  t.era++;
  const more = ERAS[t.era].baseHp - t.max;
  t.max += more;
  t.hp += more;
  // (two cards it hasn't got, to pick one of)
  const left = PERK_IDS.filter((p) => !t.perks.includes(p));
  const a = left.splice(Math.floor(roll(g) * left.length), 1)[0];
  const b = left[Math.floor(roll(g) * left.length)];
  t.choice = [a, b];
  g.happened.push({ type: 'era', side, era: t.era });
  return true;
}

export function pickPerk(g: Game, side: Side, i: 0 | 1): boolean {
  const t = g.teams[side];
  if (!t.choice) return false;
  const p = t.choice[i];
  t.perks.push(p);
  t.choice = null;
  if (p === 'armor') {
    for (const u of g.units) {
      if (u.side !== side) continue;
      u.hp *= 1.2;
      u.max *= 1.2;
    }
  }
  return true;
}

export const canSpecial = (g: Game, side: Side) => g.winner === null && g.teams[side].special <= 0;

export function special(g: Game, side: Side): boolean {
  if (!canSpecial(g, side)) return false;
  const t = g.teams[side];
  const foe = other(side);
  const kind = ERAS[t.era].special.kind;
  const dmg = 40 * eraPower(t.era);
  const theirs = g.units.filter((u) => u.side === foe);
  t.special = SPECIAL_CD;
  g.happened.push({ type: 'special', side, kind });
  if (kind === 'cog') {
    g.hazards.push({ kind: 'cog', side, x: frontOf(side) - dirOf(side) * 60, dmg: dmg * 1.5, hit: new Set() });
  } else if (kind === 'moths') {
    for (const u of theirs) u.bugs = 6;
    // (and the ones that come out while they're about)
    g.hazards.push({ kind: 'moths', side, until: g.t + 6 });
  } else if (kind === 'blocks') {
    for (let i = 0; i < 12; i++) {
      const on = theirs.length ? theirs[Math.floor(roll(g) * theirs.length)].x : WIDTH / 2 + dirOf(side) * roll(g) * 300;
      g.hazards.push({ kind: 'block', side, x: on + (roll(g) - 0.5) * 50, at: g.t + 0.5 + i * 0.22, dmg: dmg * 0.9, r: 34, done: false });
    }
  } else if (kind === 'bomb') {
    // (where they're thickest)
    let best = WIDTH / 2;
    let most = -1;
    for (const u of theirs) {
      const n = theirs.filter((v) => Math.abs(v.x - u.x) < 110).length;
      if (n > most) [most, best] = [n, u.x];
    }
    g.hazards.push({ kind: 'bomb', side, x: best, at: g.t + 1.3, dmg: dmg * 3, r: 110, done: false });
  } else {
    for (let i = 0; i < 10; i++) g.hazards.push({ kind: 'bolt', side, x: 0, at: g.t + 0.4 + i * 0.35, dmg: dmg * 1.3, r: 22, done: false });
  }
  return true;
}

export const canOverclock = (g: Game, side: Side) => g.winner === null && g.teams[side].overclock <= 0;

export function overclock(g: Game, side: Side): boolean {
  if (!canOverclock(g, side)) return false;
  const t = g.teams[side];
  t.overclock = OVERCLOCK_CD;
  t.fast = OVERCLOCK_FOR;
  g.happened.push({ type: 'overclock', side });
  return true;
}

/* --- a step -------------------------------------------------------------------------- */

function hurt(g: Game, u: Unit, dmg: number, by: Side, who: Unit | null = null) {
  if (u.hp <= 0) return;
  u.hp -= dmg;
  u.hitAt = g.t;
  g.happened.push({ type: 'hit', side: u.side, x: u.x, y: 14, dmg, base: false });
  if (u.hp > 0) return;
  const cost = specOf(u).cost;
  const killer = g.teams[by];
  const pay = Math.round(cost * BOUNTY * (has(killer, 'bounty') ? 1.3 : 1));
  killer.bits += pay;
  killer.research += cost;
  killer.kills++;
  g.teams[u.side].research += cost * 0.3;
  g.happened.push({ type: 'die', side: u.side, era: u.era, slot: u.slot, x: u.x });
  if (by === 0) g.happened.push({ type: 'bits', x: u.x, n: pay });
  // the one that did it has earned a stripe
  if (who && who.hp > 0 && who.kills < VETERAN) {
    who.kills++;
    g.happened.push({ type: 'star', side: by, x: who.x, n: who.kills });
  }
  // and one soon after another is a run of them: worth a little extra at three, five, eight…
  const run = g.streak[by];
  run.n = g.t - run.at < STREAK_GAP ? run.n + 1 : 1;
  run.at = g.t;
  if (STREAKS.includes(run.n)) {
    const bits = Math.round(run.n * ERAS[killer.era].units[0].cost * 0.1) * 5;
    killer.bits += bits;
    g.happened.push({ type: 'streak', side: by, x: u.x, n: run.n, bits });
  }
}

function hurtBase(g: Game, side: Side, dmg: number, x: number) {
  const t = g.teams[side];
  if (g.winner !== null) return;
  t.hp -= dmg;
  g.happened.push({ type: 'hit', side, x, y: 40, dmg, base: true });
  if (t.hp <= 0) {
    t.hp = 0;
    g.winner = other(side);
    g.happened.push({ type: 'over', winner: g.winner });
  }
}

/** A blow at one of theirs that's stood in its own doorway goes on into the machine behind it */
function through(g: Game, u: Unit, dmg: number) {
  if (Math.abs(u.x - frontOf(u.side)) <= AT_DOOR) hurtBase(g, u.side, dmg * THROUGH, frontOf(u.side));
}

/** The nearest of the other side's in front of `u` (null: only their machine), and the gap to it */
function ahead(g: Game, u: Unit, half: number): { foe: Unit | null; gap: number } {
  const dir = dirOf(u.side);
  let foe: Unit | null = null;
  let gap = (frontOf(other(u.side)) - u.x) * dir - half;
  for (const v of g.units) {
    if (v.side === u.side || v.hp <= 0) continue;
    const d = (v.x - u.x) * dir - half - specOf(v).half;
    if (d < gap) {
      gap = d;
      foe = v;
    }
  }
  return { foe, gap };
}

export function step(g: Game, dt = TICK) {
  if (g.winner !== null) return;
  g.t += dt;
  if (g.happened.length > 600) g.happened.splice(0, g.happened.length - 600);

  // both machines running hot: they burn, faster and faster, and the one that's taken more goes first
  if (g.t > OVERHEAT) {
    const burn = (0.004 + (g.t - OVERHEAT) * 0.00012) * dt;
    const [a, b] = g.teams;
    a.hp -= a.max * burn;
    b.hp -= b.max * burn;
    if (a.hp <= 0 || b.hp <= 0) {
      g.winner = a.hp / a.max < b.hp / b.max ? 1 : 0;
      g.teams[other(g.winner)].hp = 0;
      g.teams[g.winner].hp = Math.max(1, g.teams[g.winner].hp);
      g.happened.push({ type: 'over', winner: g.winner });
      return;
    }
  }

  for (const side of [0, 1] as Side[]) {
    const t = g.teams[side];
    const era = ERAS[t.era];
    const cut = side === 1 ? DIFFS[g.diff].income : 1;
    t.bits += era.income * dt * cut * (has(t, 'interest') ? 1.6 : 1);
    t.research += era.income * 0.7 * dt * cut;
    const cool = dt * (has(t, 'coolant') ? 1.5 : 1);
    t.special = Math.max(0, t.special - cool);
    t.overclock = Math.max(0, t.overclock - cool);
    t.fast = Math.max(0, t.fast - dt);
    if (has(t, 'firewall')) t.hp = Math.min(t.max, t.hp + t.max * 0.0008 * dt);

    // the one being made (and out it comes, if there's room at the door)
    const q = t.queue[0];
    if (q) {
      q.left -= dt;
      if (q.left <= 0) {
        const spec = ERAS[q.era].units[q.slot];
        // (out of the door; or, with the doorway full, in behind whoever's standing in it)
        let door = frontOf(side);
        const dir = dirOf(side);
        for (const u of g.units) {
          if (u.side !== side) continue;
          const back = u.x - dir * (spec.half + specOf(u).half + 3);
          if ((u.x - door) * dir < spec.half + specOf(u).half + 3 && (back - door) * dir < 0) door = back;
        }
        if (Math.abs(door - frontOf(side)) <= DOORWAY) {
          t.queue.shift();
          const max = spec.hp * (has(t, 'armor') ? 1.2 : 1);
          g.units.push({ id: g.ids++, side, era: q.era, slot: q.slot, x: door, hp: max, max, swing: 0, struck: false, moving: true, bugs: 0, stun: 0, hitAt: -9, born: g.t, kills: 0 });
          t.made++;
          g.happened.push({ type: 'spawn', side, era: q.era, slot: q.slot, x: door });
        } else q.left = 0;
      }
    }

    // its turrets
    for (let i = 0; i < t.turrets.length; i++) {
      const e = t.turrets[i];
      if (e < 0) continue;
      t.turretCd[i] -= dt * (has(t, 'rapid') ? 1.35 : 1);
      if (t.turretCd[i] > 0) continue;
      const spec = ERAS[e].turret;
      const door = frontOf(side);
      let near: Unit | null = null;
      for (const u of g.units) {
        if (u.side === side || u.hp <= 0) continue;
        const d = Math.abs(u.x - door);
        if (d <= spec.range && (!near || d < Math.abs(near.x - door))) near = u;
      }
      if (!near) {
        t.turretCd[i] = 0;
        continue;
      }
      t.turretCd[i] = spec.rate;
      const x0 = door - dirOf(side) * 46;
      const y0 = 78 + i * 26;
      const dur = Math.max(0.1, Math.hypot(near.x - x0, y0) / (SHOT_SPEED * 1.3));
      g.shots.push({ side, era: e, turret: true, x0, y0, target: near.id, tx: near.x, from: -1, t: 0, dur, dmg: spec.dmg });
      g.happened.push({ type: 'throw', side, era: e, turret: true });
    }
  }

  // the programs: the front of each side first, so the ones behind close up on where it's got to
  const order = g.units.slice().sort((a, b) => (a.side === b.side ? (b.x - a.x) * dirOf(a.side) : a.side - b.side));
  for (const u of order) {
    if (u.hp <= 0) continue;
    const spec = specOf(u);
    const team = g.teams[u.side];
    const quick = (team.fast > 0 ? OVERCLOCK_BY : 1) * (u.bugs > 0 ? 0.55 : 1);
    if (u.bugs > 0) {
      u.bugs -= dt;
      hurtSoft(g, u, 6 * eraPower(g.teams[other(u.side)].era) * dt, other(u.side));
      if (u.hp <= 0) continue;
    }
    if (u.stun > 0) {
      u.stun -= dt;
      u.moving = false;
      continue;
    }
    const { foe, gap } = ahead(g, u, spec.half);
    const inReach = gap <= spec.range;
    if (u.swing > 0 || inReach) {
      u.moving = false;
      u.swing += dt * quick;
      const land = spec.rate * 0.35;
      if (!u.struck && u.swing >= land) {
        u.struck = true;
        if (inReach) {
          const dmg = spec.dmg * (has(team, 'edge') ? 1.15 : 1) * (1 + SEASONED * u.kills);
          if (spec.kind === 'ranged') {
            const tx = foe ? foe.x : frontOf(other(u.side));
            const dur = Math.max(0.12, Math.abs(tx - u.x) / SHOT_SPEED);
            g.shots.push({ side: u.side, era: u.era, turret: false, x0: u.x + dirOf(u.side) * 8, y0: 20, target: foe ? foe.id : -1, tx, from: u.id, t: 0, dur, dmg });
            g.happened.push({ type: 'throw', side: u.side, era: u.era, turret: false });
          } else if (foe) {
            through(g, foe, dmg);
            hurt(g, foe, dmg, u.side, u);
            if (spec.cleave) {
              const dir = dirOf(u.side);
              for (const v of g.units) {
                if (v === foe || v.side === u.side || v.hp <= 0) continue;
                const d = (v.x - u.x) * dir - spec.half - specOf(v).half;
                if (d <= spec.range + 26 && d > -40) hurt(g, v, dmg * 0.5, u.side);
              }
            }
          } else hurtBase(g, other(u.side), dmg, frontOf(other(u.side)));
        }
      }
      if (u.swing >= spec.rate) {
        u.swing = 0;
        u.struck = false;
      }
      continue;
    }
    // on down the wire, up to whoever of its own is in front
    let room = gap - spec.range;
    const dir = dirOf(u.side);
    for (const v of g.units) {
      if (v.side !== u.side || v === u || v.hp <= 0) continue;
      const d = (v.x - u.x) * dir;
      if (d <= 0 || (d === 0 && v.id > u.id)) continue;
      room = Math.min(room, d - spec.half - specOf(v).half - 3);
    }
    const go = Math.min(Math.max(0, room), spec.speed * quick * dt);
    u.moving = go > 0.01;
    u.x += go * dir;
  }

  // what's in the air
  for (const s of g.shots) {
    s.t += dt;
    if (s.t < s.dur) continue;
    if (s.target < 0) hurtBase(g, other(s.side), s.dmg, s.tx);
    else {
      const u = g.units.find((v) => v.id === s.target);
      // (a big slow thing is easy to hit, and hit hard, from a way off)
      if (u && u.hp > 0) {
        if (!s.turret) through(g, u, s.dmg);
        hurt(g, u, s.dmg * (!s.turret && specOf(u).kind === 'heavy' ? VS_HEAVY : 1), s.side, s.from < 0 ? null : (g.units.find((v) => v.id === s.from) ?? null));
      }
    }
  }
  g.shots = g.shots.filter((s) => s.t < s.dur);

  for (const h of g.hazards) {
    const foe = other(h.side);
    if (h.kind === 'cog') {
      h.x += dirOf(h.side) * COG_SPEED * dt;
      for (const u of g.units) {
        if (u.side !== foe || u.hp <= 0 || h.hit.has(u.id) || Math.abs(u.x - h.x) > 30) continue;
        h.hit.add(u.id);
        hurt(g, u, h.dmg, h.side);
        g.happened.push({ type: 'boom', side: h.side, kind: 'cog', x: u.x, r: 20 });
      }
      continue;
    }
    if (h.kind === 'moths') {
      // (still about: onto whatever's come out since)
      for (const u of g.units) if (u.side === foe && u.bugs <= 0 && g.t - u.born < dt * 1.5) u.bugs = h.until - g.t;
      continue;
    }
    if (h.done) continue;
    if (g.t < h.at) continue;
    h.done = true;
    if (h.kind === 'bolt') {
      // (the one of theirs that's got furthest)
      let lead: Unit | null = null;
      for (const u of g.units) {
        if (u.side !== foe || u.hp <= 0) continue;
        if (!lead || (u.x - lead.x) * dirOf(foe) > 0) lead = u;
      }
      if (!lead) continue;
      h.x = lead.x;
    }
    for (const u of g.units) {
      if (u.side !== foe || u.hp <= 0 || Math.abs(u.x - h.x) > h.r) continue;
      hurt(g, u, h.dmg, h.side);
      if (h.kind === 'bomb') u.stun = 1.5;
    }
    g.happened.push({ type: 'boom', side: h.side, kind: h.kind, x: h.x, r: h.r });
  }
  g.hazards = g.hazards.filter((h) => (h.kind === 'cog' ? h.x > -80 && h.x < WIDTH + 80 : h.kind === 'moths' ? g.t < h.until : !h.done));
  g.units = g.units.filter((u) => u.hp > 0);
}

/** Eaten at, not struck: no flash and no number for every nibble */
function hurtSoft(g: Game, u: Unit, dmg: number, by: Side) {
  if (u.hp - dmg > 0) u.hp -= dmg;
  else hurt(g, u, dmg, by);
}

/* --- the other machine's mind (and, in the tests, a stand-in for you) ---------------------- */

export type Policy = {
  /** seconds between its thoughts */
  think: number;
  /** how long it sits on being able to move on (s) */
  lag: number;
  /** only ever makes this one (the tests' spammer) */
  only?: number;
};

export const policyFor = (diff: Diff): Policy => ({ think: DIFFS[diff].think, lag: DIFFS[diff].lag });

/** Decide what `side` does now, and do it */
export function think(g: Game, side: Side, p: Policy) {
  const m = g.minds[side];
  const t = g.teams[side];
  if (g.winner !== null) return;
  if (t.choice) pickPerk(g, side, roll(g) < 0.5 ? 0 : 1);
  if (g.t < m.next) return;
  m.next = g.t + p.think * (0.7 + roll(g) * 0.6);

  const foe = other(side);
  const door = frontOf(side);
  const mine = g.units.filter((u) => u.side === side);
  const theirs = g.units.filter((u) => u.side === foe);
  const pressed = theirs.filter((u) => Math.abs(u.x - door) < 320).length;

  if (canEvolve(g, side)) {
    if (m.evolveAt === 0) m.evolveAt = g.t + p.lag;
    if (g.t >= m.evolveAt) {
      evolve(g, side);
      m.evolveAt = 0;
      m.want = null;
    }
  }
  if (canSpecial(g, side) && (theirs.length >= 4 || pressed >= 2)) special(g, side);
  if (canOverclock(g, side) && mine.length >= 3 && mine.some((u) => u.swing > 0)) overclock(g, side);

  const era = ERAS[t.era];
  // a turret, when there's a place for one and it isn't being overrun
  if (p.only === undefined && pressed < 3) {
    for (let i = 0; i <= t.turrets.length && i < SLOT_COST.length; i++) {
      const deal = turretDeal(g, side, i);
      if (deal.kind === 'none') continue;
      const spare = deal.kind === 'unlock' ? deal.cost * 1.6 : deal.cost * 1.25 + era.units[0].cost * 2;
      if (t.bits >= spare && mine.length >= 2) buyTurret(g, side, i);
      break;
    }
  }
  if (t.queue.length >= 2) return;
  if (m.want === null) {
    if (p.only !== undefined) m.want = p.only;
    else {
      const r = roll(g);
      const front = mine.filter((u) => specOf(u).kind !== 'ranged').length;
      const back = mine.length - front;
      const of = (k: string) => theirs.filter((u) => specOf(u).kind === k).length / Math.max(1, theirs.length);
      // (something to stand in front, then something to stand behind it; a big one when it can wait for it)
      if (pressed >= 2 && t.bits < era.units[2].cost) m.want = r < 0.6 ? 0 : 1;
      else if (back > front * 2) m.want = r < 0.55 ? 0 : 2;
      // (and what they're sending answered: a crowd of small ones with a big one, throwers run down, big ones
      // thrown at)
      else if (theirs.length >= 3 && of('light') > 0.6) m.want = r < 0.6 ? 2 : r < 0.8 ? 1 : 0;
      else if (theirs.length >= 3 && of('ranged') > 0.6) m.want = r < 0.6 ? 0 : r < 0.9 ? 2 : 1;
      else if (theirs.length >= 2 && of('heavy') >= 0.4) m.want = front === 0 ? 0 : r < 0.7 ? 1 : r < 0.85 ? 0 : 2;
      else m.want = r < 0.3 ? 0 : r < 0.68 ? 1 : 2;
    }
  }
  if (train(g, side, m.want)) m.want = null;
  // (not saving up for ever with them at the door)
  else if (pressed >= 1 && m.want === 2 && train(g, side, roll(g) < 0.5 ? 0 : 1)) m.want = null;
}
