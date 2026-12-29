/* octagonCard — who there is to fight, in order, up to whoever's got the belt; what each of them's like in there; and which of them
   you've beaten, kept for next time.

   They're all made up. There's two of each to look at, a man and a woman, and it's whichever matches you that turns up. */

import type { StrikeId } from './octagonMoves';

export type FighterLook = { skin: string; hair: [string, 'male' | 'female']; hairColour: string; trunks: string; trim: string; gloves: string; build: 'm' | 'f'; heavy: number };

/** What somebody's body can do (1: what yours can) */
export type Body = {
  power: number;
  speed: number;
  /** how much they can take on the chin, and how much wind they've got and how quick it's back */
  chin: number;
  cardio: number;
  /** getting about */
  feet: number;
};

/** What goes on in their head (0 … 1, but for the first) */
export type Mind = {
  /** how long before they've seen something (s), give or take a third of it */
  sees: number;
  /** how often they do something about one that's coming, and how often it's the right thing */
  guards: number;
  reads: number;
  /** how often it's getting out of the way of it, and not stopping it */
  slick: number;
  /** how often they go for it; how long they keep on once they have; and how often they come straight back after making you miss */
  busy: number;
  flows: number;
  counters: number;
  /** how well they judge how far off you are; look after their wind; and know what to do about you being hurt, or them */
  range: number;
  patience: number;
  finisher: number;
  /** how far off they like to be (m), and how much they come forward (1) or give ground (−1) */
  likes: number;
  presses: number;
};

/** What they throw: a combination, and how often it's that one */
export type Habit = [often: number, ...blows: StrikeId[]];

export type Foe = {
  name: string;
  nick: string;
  /** won and lost, before you */
  record: [number, number];
  style: string;
  /** what's said about them: how to beat them's in it somewhere */
  about: string;
  lead: 1 | -1;
  /** the man (for whoever only wants the one), and both */
  look: FighterLook;
  looks: Record<'m' | 'f', FighterLook>;
  body: Body;
  mind: Mind;
  habits: Habit[];
  /** changes stance now and then */
  switches?: boolean;
  /** off hard, how much of what they land you feel, and how much of what you throw takes it out of you (1: all of it): nobody's anybody's equal the
      first time they're in there, and there's no learning it flat on your back. (Found by having somebody lose at it: octagonBot.test.ts has a
      learner, and somebody who only mashes the keys. It isn't the better of them that's the harder on you: there's more in how they fight) */
  gentle: { hurts: number; tires: number };
  /** for the belt: five rounds */
  title?: boolean;
};

const both = (m: Omit<FighterLook, 'build'>, f: Partial<Omit<FighterLook, 'build'>>): Pick<Foe, 'look' | 'looks'> => {
  const looks = { m: { ...m, build: 'm' as const }, f: { ...m, ...f, build: 'f' as const } };
  return { look: looks.m, looks };
};

export const CARD: Foe[] = [
  {
    name: 'Sam Okafor',
    nick: 'Office Hours',
    record: [3, 2],
    style: 'All-rounder',
    about: 'Open door, honest jab. Drops both hands after a cross.',
    lead: 1,
    gentle: { hurts: 0.57, tires: 0.66 },
    ...both({ skin: '#7a4a2e', hair: ['white-tee', 'male'], hairColour: '#17120f', trunks: '#1b3a78', trim: '#ffc72c', gloves: '#1b3a78', heavy: 0.3 }, { hair: ['sweater', 'female'], heavy: 0.15 }),
    body: { power: 0.88, speed: 0.93, chin: 0.9, cardio: 0.95, feet: 0.92 },
    mind: { sees: 0.34, guards: 0.34, reads: 0.55, slick: 0.15, busy: 0.5, flows: 0.35, counters: 0.12, range: 0.55, patience: 0.4, finisher: 0.3, likes: 1.4, presses: 0.1 },
    habits: [
      [4, 'jab'],
      [4, 'jab', 'cross'],
      [2, 'jab', 'cross', 'leadHook'],
      [2, 'rearLegKick'],
      [1, 'leadLegKick'],
      [1, 'cross', 'leadHook'],
      [1, 'rearBodyKick'],
      [1, 'bodyJab', 'cross'],
    ],
  },
  {
    name: 'Alex Romano',
    nick: 'All-Nighter',
    record: [7, 3],
    style: 'Swarming boxer',
    about: 'Hooks to the body until something gives. Hates being kicked.',
    lead: 1,
    gentle: { hurts: 0.64, tires: 0.66 },
    ...both({ skin: '#e2b08c', hair: ['jacket', 'male'], hairColour: '#2c1c12', trunks: '#0b6b3a', trim: '#f4f4f2', gloves: '#0b6b3a', heavy: 0.55 }, { hair: ['tee-jeans', 'female'], heavy: 0.35 }),
    body: { power: 0.95, speed: 1, chin: 1.16, cardio: 1.1, feet: 1 },
    mind: { sees: 0.29, guards: 0.46, reads: 0.62, slick: 0.45, busy: 0.82, flows: 0.7, counters: 0.25, range: 0.7, patience: 0.35, finisher: 0.6, likes: 1.0, presses: 0.85 },
    habits: [
      [3, 'jab', 'cross', 'leadHook'],
      [3, 'jab', 'cross', 'leadBodyHook', 'leadHook'],
      [2, 'leadHook', 'rearBodyHook', 'leadHook'],
      [2, 'leadBodyHook', 'leadHook'],
      [2, 'rearHook', 'leadBodyHook', 'leadHook'],
      [2, 'jab', 'rearUpper', 'leadHook'],
      [1, 'overhand', 'leadHook'],
      [1, 'jab', 'jab', 'cross'],
      [1, 'cross', 'leadHook', 'rearUpper'],
    ],
  },
  {
    name: 'Robin Vale',
    nick: 'Long Division',
    record: [11, 3],
    style: 'Long-range kicker',
    about: 'Front kicks, leg kicks, never where you left them. Get inside.',
    lead: -1,
    gentle: { hurts: 0.46, tires: 0.51 },
    ...both({ skin: '#f1cdb0', hair: ['polo-cargo', 'male'], hairColour: '#c9a765', trunks: '#5b2a86', trim: '#f2c14a', gloves: '#5b2a86', heavy: 0 }, { hair: ['sport', 'female'] }),
    body: { power: 1.1, speed: 1.02, chin: 0.95, cardio: 1.04, feet: 1.08 },
    mind: { sees: 0.27, guards: 0.52, reads: 0.68, slick: 0.35, busy: 0.62, flows: 0.5, counters: 0.35, range: 0.82, patience: 0.6, finisher: 0.6, likes: 1.62, presses: -0.35 },
    habits: [
      [4, 'teep'],
      [4, 'rearLegKick'],
      [2, 'leadLegKick'],
      [2, 'jab', 'rearLegKick'],
      [2, 'jab', 'cross', 'leadBodyKick'],
      [2, 'rearBodyKick'],
      [2, 'leadHeadKick'],
      [1, 'jab', 'rearHeadKick'],
      [2, 'jab', 'cross'],
      [1, 'teep', 'cross', 'leadHook'],
      [1, 'spinBackKick'],
    ],
  },
  {
    name: 'Jordan Pike',
    nick: 'Peer Review',
    record: [16, 2],
    style: 'Counter-striker',
    about: 'Waits for your mistake, then grades it. Don’t lead with the big one.',
    lead: 1,
    gentle: { hurts: 0.53, tires: 0.56 },
    ...both({ skin: '#a26a45', hair: ['shirt', 'male'], hairColour: '#17120f', trunks: '#1b1c22', trim: '#c9ced6', gloves: '#1b1c22', heavy: 0.2 }, { hair: ['tee-shorts', 'female'], heavy: 0.1 }),
    body: { power: 1, speed: 1.02, chin: 0.98, cardio: 1.02, feet: 1.05 },
    mind: { sees: 0.27, guards: 0.56, reads: 0.66, slick: 0.66, busy: 0.44, flows: 0.55, counters: 0.52, range: 0.84, patience: 0.75, finisher: 0.6, likes: 1.5, presses: -0.1 },
    habits: [
      [4, 'jab'],
      [2, 'jab', 'cross'],
      [2, 'cross', 'leadHook'],
      [2, 'cross', 'leadHook', 'rearLegKick'],
      [1, 'jab', 'cross', 'leadHook', 'cross'],
      [2, 'rearLegKick'],
      [1, 'leadBodyHook', 'leadHook'],
      [1, 'jab', 'bodyCross', 'leadHook'],
      [1, 'jab', 'cross', 'leadHeadKick'],
    ],
  },
  {
    name: 'Casey Stone',
    nick: 'The Final',
    record: [22, 0],
    style: 'Champion',
    about: 'Everything, from either side, for five rounds. Counts for the whole grade.',
    lead: 1,
    gentle: { hurts: 0.59, tires: 0.61 },
    ...both({ skin: '#c98f68', hair: ['tee-jeans', 'male'], hairColour: '#1c1613', trunks: '#c9a23a', trim: '#101114', gloves: '#101114', heavy: 0.4 }, { hair: ['tee-jeans', 'female'], heavy: 0.2 }),
    body: { power: 1.03, speed: 1.04, chin: 1.06, cardio: 1.08, feet: 1.06 },
    mind: { sees: 0.25, guards: 0.62, reads: 0.72, slick: 0.5, busy: 0.58, flows: 0.66, counters: 0.46, range: 0.87, patience: 0.7, finisher: 0.7, likes: 1.36, presses: 0.4 },
    habits: [
      [3, 'jab', 'cross', 'leadHook'],
      [2, 'jab', 'cross', 'leadHook', 'rearLegKick'],
      [2, 'jab', 'cross', 'leadHeadKick'],
      [2, 'jab', 'cross', 'leadBodyHook', 'leadHook'],
      [2, 'cross', 'leadHook', 'rearUpper', 'leadHook'],
      [2, 'rearLegKick', 'jab', 'cross'],
      [2, 'teep', 'cross', 'leadHook'],
      [1, 'leadBodyHook', 'rearUpper', 'leadHook'],
      [1, 'rearBodyKick'],
      [1, 'cross', 'leadHook', 'rearHeadKick'],
      [1, 'spinBackKick'],
      [2, 'jab', 'jab', 'cross', 'leadHook'],
      [1, 'overhand', 'leadHook', 'cross'],
    ],
    switches: true,
    title: true,
  },
];

const NIGHT = [0.62, 0.8, 0.8, 0.78, 1];
/** On hard: the same person, the same body, and they're having the night of their life. Nobody's let see quicker than anybody can */
export function onHard(f: Foe): Foe {
  const m = f.mind;
  // (the further up the card, the better a night of it: or there's nothing in it between the first of them and the last)
  const at = CARD.findIndex((c) => c.nick === f.nick);
  const good = at < 0 ? 1 : NIGHT[at];
  const up = (x: number, k: number) => x + (1 - x) * k * good;
  const b = f.body;
  // (nor hit harder than a champion does)
  const least = (x: number, y: number) => x + Math.max(0, y - x) * good;
  return {
    ...f,
    body: { power: least(b.power, 1.03), speed: least(b.speed, 1.04), chin: least(b.chin, 1.1), cardio: least(b.cardio, 1.12), feet: least(b.feet, 1.06) },
    mind: {
      ...m,
      sees: m.sees + (Math.max(0.16, 0.11 + m.sees * 0.26) - m.sees) * good,
      guards: up(m.guards, 0.72),
      reads: up(m.reads, 0.76),
      slick: up(m.slick, 0.2),
      busy: up(m.busy, 0.52),
      flows: up(m.flows, 0.7),
      counters: up(m.counters, 0.6),
      range: up(m.range, 0.88),
      patience: up(m.patience, 0.6),
      finisher: up(m.finisher, 0.7),
    },
  };
}

/* --- What you've done about them ------------------------------------------------------------------------- */

const KEY = 'andyos-campus-fights-v1';
type Kept = { beaten: boolean[]; won: number; lost: number; drawn: number; belts: number };
const none = (): Kept => ({ beaten: CARD.map(() => false), won: 0, lost: 0, drawn: 0, belts: 0 });

/** What was kept, whatever state it's in */
export function readFights(raw: string | null): Kept {
  const out = none();
  try {
    const got = JSON.parse(raw ?? '{}') as Partial<Record<keyof Kept, unknown>> | null;
    const beaten = got?.beaten;
    if (Array.isArray(beaten)) out.beaten = out.beaten.map((_, i) => beaten[i] === true);
    for (const k of ['won', 'lost', 'drawn', 'belts'] as const) {
      const n = got?.[k];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
    }
  } catch {
    // (not ours, or cut short: as if there were nothing)
  }
  return out;
}
function load(): Kept {
  try {
    return readFights(localStorage.getItem(KEY));
  } catch {
    return none();
  }
}
const kept = load();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // (no room, or not allowed: it's only for this visit)
  }
}

/** Whether you've beaten that one; and whether you've got the belt */
export const beaten = (foe: number) => !!kept.beaten[foe];
export const champion = () => kept.belts > 0;
/** Yours: won, lost, drawn */
export const yourRecord = (): [number, number, number] => [kept.won, kept.lost, kept.drawn];
/** Whoever's next: the first you've not beaten, or, with all of them beaten, the champion again */
export function nextUp(): number {
  const i = kept.beaten.indexOf(false);
  return i < 0 ? CARD.length - 1 : i;
}
/** How one ended. True: it's the belt, for the first time */
export function recordFight(foe: number, how: 'won' | 'lost' | 'drawn'): boolean {
  kept[how]++;
  let first = false;
  if (how === 'won') {
    kept.beaten[foe] = true;
    if (CARD[foe].title) first = ++kept.belts === 1;
  }
  save();
  return first;
}
/** From the beginning again (the tests) */
export function forgetFights() {
  Object.assign(kept, none());
  save();
}
