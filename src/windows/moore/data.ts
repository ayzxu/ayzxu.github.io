/* Moore's War: what there is to field. Two machines at either end of a desk,
   each sending its own little programs down the wire at the other; every so
   often one of them is rebuilt a generation on (gears, valves, eight bits,
   the desktop, the cloud) and everything it makes after that is the new kind.

   All of it is numbers here: sim.ts plays them, draw.ts draws them. */

export type Kind = 'light' | 'ranged' | 'heavy';

export type UnitSpec = {
  name: string;
  kind: Kind;
  /** what it's drawn as (draw.ts) */
  art: string;
  cost: number;
  hp: number;
  dmg: number;
  /** seconds from one blow to the next */
  rate: number;
  /** how far off it hits from (px, between the two of them) */
  range: number;
  speed: number;
  /** seconds to make */
  train: number;
  /** half its width on the wire (px) */
  half: number;
  /** hits everything in front of it within reach, not only the first */
  cleave: boolean;
  blurb: string;
};

export type TurretSpec = { name: string; cost: number; dmg: number; rate: number; range: number };

export type SpecialKind = 'cog' | 'moths' | 'blocks' | 'bomb' | 'storm';

export type EraSpec = {
  name: string;
  /** when it was */
  years: string;
  units: [UnitSpec, UnitSpec, UnitSpec];
  turret: TurretSpec;
  special: { name: string; kind: SpecialKind; blurb: string };
  /** the research it takes to leave it (none, from the last) */
  need: number;
  baseHp: number;
  /** what a second's worth of nothing pays (bits), and teaches */
  income: number;
};

/** How much stronger each generation is, and how much dearer */
const POWER = [1, 1.9, 3.6, 6.8, 12.5];
const PRICE = [1, 1.7, 2.9, 4.9, 8.2];

type Tweak = Partial<Pick<UnitSpec, 'speed' | 'rate' | 'range'>> & { hp?: number; dmg?: number; cost?: number };

const LIGHT = { kind: 'light' as const, cost: 15, hp: 55, dmg: 10, rate: 0.8, range: 6, speed: 46, train: 1.0, half: 9, cleave: false };
const RANGED = { kind: 'ranged' as const, cost: 25, hp: 35, dmg: 10, rate: 1.1, range: 120, speed: 38, train: 1.6, half: 9, cleave: false };
const HEAVY = { kind: 'heavy' as const, cost: 100, hp: 370, dmg: 34, rate: 1.5, range: 10, speed: 27, train: 3.6, half: 17, cleave: true };

function unit(era: number, base: typeof LIGHT | typeof RANGED | typeof HEAVY, name: string, art: string, blurb: string, tweak: Tweak = {}): UnitSpec {
  const round = (n: number) => Math.round(n);
  return {
    ...base,
    name,
    art,
    blurb,
    cost: round((base.cost * PRICE[era] * (tweak.cost ?? 1)) / 5) * 5,
    hp: round(base.hp * POWER[era] * (tweak.hp ?? 1)),
    dmg: round(base.dmg * POWER[era] * (tweak.dmg ?? 1)),
    speed: tweak.speed ?? base.speed,
    rate: tweak.rate ?? base.rate,
    range: tweak.range ?? base.range,
  };
}

const turret = (era: number, name: string, tweak: Partial<TurretSpec> = {}): TurretSpec => ({
  name,
  cost: Math.round((100 * PRICE[era]) / 10) * 10,
  dmg: Math.round(12 * POWER[era]),
  rate: 0.9,
  range: 300,
  ...tweak,
});

export const ERAS: EraSpec[] = [
  {
    name: 'Gears',
    years: '1830s',
    units: [
      unit(0, LIGHT, 'Cog', 'cog', 'A gear on two legs. Cheap, quick, bites.'),
      unit(0, RANGED, 'Card Flinger', 'flinger', 'Throws punched cards from a way back.'),
      unit(0, HEAVY, 'Engine', 'engine', 'A walking column of brass. Slow; crushes whatever is in front.'),
    ],
    turret: turret(0, 'Bead Launcher'),
    special: { name: 'Runaway Cog', kind: 'cog', blurb: 'A great wheel rolls the length of the wire.' },
    need: 1500,
    baseHp: 1500,
    income: 5,
  },
  {
    name: 'Valves',
    years: '1940s',
    units: [
      unit(1, LIGHT, 'Valve', 'valve', 'A hot glass tube with a short temper.'),
      unit(1, RANGED, 'Tape Reel', 'reel', 'Lashes out with a length of tape.', { range: 135 }),
      unit(1, HEAVY, 'Mainframe', 'mainframe', 'A cabinet the size of a room, on the move.'),
    ],
    turret: turret(1, 'Spark Coil'),
    special: { name: 'Bugs!', kind: 'moths', blurb: 'Moths get into everything of theirs: slowed and eaten at.' },
    need: 2600,
    baseHp: 2400,
    income: 8.5,
  },
  {
    name: 'Eight Bits',
    years: '1980s',
    units: [
      unit(2, LIGHT, 'Sprite', 'sprite', 'Sixteen pixels square and all of them angry.', { speed: 50 }),
      unit(2, RANGED, 'Joystick', 'joystick', 'One button. It is the fire button.'),
      unit(2, HEAVY, 'Cartridge', 'cartridge', 'Blow on it and it only gets madder.'),
    ],
    turret: turret(2, 'Raster Gun', { rate: 0.7 }),
    special: { name: 'Game Over', kind: 'blocks', blurb: 'Blocks fall out of the sky onto them.' },
    need: 4400,
    baseHp: 4000,
    income: 14.5,
  },
  {
    name: 'Desktop',
    years: '1990s',
    units: [
      unit(3, LIGHT, 'Pointer', 'pointer', 'Click. Click. Click.', { speed: 56, rate: 0.7 }),
      unit(3, RANGED, 'Spray Can', 'spray', 'From the paint program; aims roughly.', { range: 130 }),
      unit(3, HEAVY, 'Trash', 'trash', 'Everything ends up in it in the end.'),
    ],
    turret: turret(3, 'Disk Drive'),
    special: { name: 'System Error', kind: 'bomb', blurb: 'A bomb, where they are thickest. Sorry.' },
    need: 7400,
    baseHp: 6500,
    income: 24.5,
  },
  {
    name: 'Cloud',
    years: 'now',
    units: [
      unit(4, LIGHT, 'Chatbot', 'chatbot', 'Very confident. Occasionally right.'),
      unit(4, RANGED, 'Router', 'router', 'Five bars, and it uses all of them.', { range: 145 }),
      unit(4, HEAVY, 'Rack', 'rack', 'Forty-two units of somebody else’s computer.'),
    ],
    turret: turret(4, 'Dish', { rate: 0.6 }),
    special: { name: 'Outage', kind: 'storm', blurb: 'The cloud comes down on them, bolt by bolt.' },
    need: 0,
    baseHp: 10000,
    income: 41,
  },
];

export const LAST_ERA = ERAS.length - 1;

/** What a special does, a generation's worth (sim.ts scales it by POWER) */
export const eraPower = (era: number) => POWER[era];

export type PerkId = 'bounty' | 'armor' | 'edge' | 'rapid' | 'factory' | 'coolant' | 'firewall' | 'interest';

export const PERKS: Record<PerkId, { name: string; blurb: string }> = {
  bounty: { name: 'Salvage', blurb: '+30% bits from what you break' },
  armor: { name: 'Heat Sinks', blurb: 'Your programs take 20% more to break' },
  edge: { name: 'Turbo Button', blurb: 'Your programs hit 15% harder' },
  rapid: { name: 'Hair Trigger', blurb: 'Your turrets fire a third faster' },
  factory: { name: 'Batch Jobs', blurb: 'Programs are made a third faster' },
  coolant: { name: 'Coolant', blurb: 'Special and Overclock recharge a third faster' },
  firewall: { name: 'Firewall', blurb: 'Your machine slowly mends itself' },
  interest: { name: 'Compound Interest', blurb: '+60% bits for doing nothing' },
};

export const PERK_IDS = Object.keys(PERKS) as PerkId[];

export type Diff = 'easy' | 'normal' | 'hard';

/** The other machine: how much of what it's owed it gets, and how long it dithers */
export const DIFFS: Record<Diff, { name: string; income: number; think: number; lag: number }> = {
  easy: { name: 'Easy', income: 0.6, think: 1.4, lag: 30 },
  normal: { name: 'Normal', income: 0.92, think: 0.9, lag: 12 },
  hard: { name: 'Hard', income: 1.25, think: 0.5, lag: 0 },
};

/* --- the desk ------------------------------------------------------------------ */

/** The wire, end to end (px), and where each machine's front is */
export const WIDTH = 1280;
export const FRONT = 130;
/** as many as can be in the making at once */
export const QUEUE = 5;
export const START_BITS = 180;
/** turret places: the first is there, the others are bought */
export const SLOT_COST = [0, 300, 900];
export const SPECIAL_CD = 55;
export const OVERCLOCK_CD = 45;
export const OVERCLOCK_FOR = 8;
export const OVERCLOCK_BY = 1.4;
