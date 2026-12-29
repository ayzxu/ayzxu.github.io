/* octagonState — a fight as it stands, for everyone who's got something to do with it: the game (octagonGame.ts, the only one that
   moves it on), the fighters as they're drawn (OctagonCast.tsx), the cameras (octagonShow.ts), what's on the screen
   (OctagonHud.tsx) and what's heard (octagonSound.ts).

   Plain numbers in the cage's own frame (octagon.ts). It's as the big fighting game has it: each of them has a head, a body and two
   legs that all have to last them; wind for now and wind for the night; a chin that never comes back; and a bar nobody
   sees that fills as they're hit and drains as they're not, and when it's over they're rocked. */

import type { Button, StrikeId, Zone } from './octagonMoves';

/** You're 0, they're 1 */
export type Who = 0 | 1;
export const other = (w: Who): Who => (w ? 0 : 1);

/** What a fighter's body is doing. How long they've been at it's `t` */
export type Act =
  /** on guard: standing, or moving about (vx, vz say) */
  | 'guard'
  /** throwing something: `strike` says what */
  | 'strike'
  /** the head off the line (to `slipTo`), under it, or back out of range of it */
  | 'slip'
  | 'duck'
  | 'pull'
  /** caught clean: a moment when there's nothing to be done */
  | 'hit'
  /** put down: falling and lying there; getting up; and not getting up */
  | 'down'
  | 'rise'
  | 'out'
  /** legs kicked away or body gone, and that's that: down on a knee, or folded up */
  | 'folded'
  /** showing them what you think of them; and after: glad, or not */
  | 'taunt'
  | 'won'
  | 'lost'
  /** out of it: walking in, squaring up, on the stool, waiting on the cards */
  | 'wait';

/** How it turned out, once it's got there */
export type Landed = 'clean' | 'blocked' | 'slipped' | 'checked' | 'missed';

export type Health = { head: number; body: number; left: number; right: number };

export type Fighter = {
  readonly who: Who;
  name: string;
  /** what they're called on the walk in */
  nick: string;
  /** where they are on the canvas, the way they face (ahead is sin, cos), and how fast they're going */
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** the foot that's in front: 1 the left (orthodox), −1 the right (southpaw); and seconds since they last swapped */
  lead: 1 | -1;
  swapped: number;

  act: Act;
  t: number;
  /** what's being thrown: which one of theirs it is (it goes up by one each), where it's got to, and once it's got there, how it went.
      `pace`: how much quicker (or, tired, slower) than octagonMoves.ts says it is */
  strike: { id: StrikeId; n: number; t: number; pace: number; landed: Landed | null; /** called back before it was committed to */ feint: boolean; /** wound up: how much more there is behind it (0 … 1), and whether more's still going on */ load: number; loading: boolean } | null;
  /** a slip: to their left (1) or right (−1) */
  slipTo: 1 | -1;

  /** hands up: how much (0 … 1, eased), and whether it's low, for the body and to check a kick */
  block: number;
  low: boolean;
  /** how much their guard's got left to it (0 … 100): through it at nothing */
  guard: number;

  /** each part of them, 0 … 100: as it is, and the most it'll come back to */
  health: Health;
  most: Health;
  /** wind: as it is, and the most it'll come back to (0 … 100) */
  wind: number;
  gas: number;
  /** what nobody's shown: how near they are to being rocked (0 … 100), and how much chin they've got left (1 … 0) */
  stun: number;
  chin: number;

  /** seconds each has left to run: legs gone from a shot to the head; bent double from one to the body; a leg that won't hold them (and which: 1 left, −1 right) */
  rocked: number;
  bodied: number;
  buckled: number;
  lame: 1 | -1;

  /** put down so many times, this round and in all; and getting up: how much of it they've got together (0 … 1) */
  downs: number;
  downsAll: number;
  rising: number;
  /** where they lie, once whoever draws them has seen them come to rest (null till then, and with nobody drawing them) */
  lay: { x: number; z: number; yaw: number } | null;
};

/** Something that's happened. Everybody reads these off as they come: `n` is how many there have ever been */
export type FightEvent = {
  /** on the fight's own clock (s) */
  at: number;
  kind:
    | 'throw'
    | 'land'
    | 'feint'
    | 'guardBreak'
    /** a shot to the head, the body or a leg that's told on them */
    | 'rocked'
    | 'bodied'
    | 'buckled'
    | 'recovered'
    | 'down'
    | 'up'
    /** the horn to begin a round, ten seconds to go, the horn to end it, and a second counted */
    | 'horn'
    | 'ten'
    | 'end'
    | 'count'
    /** that's it: `how` says */
    | 'over';
  /** who did it, and who it was done to */
  by: Who;
  on: Who;
  strike?: StrikeId;
  zone?: Zone;
  landed?: Landed;
  /** how hard it was, 0 … 1 (a jab's 0.2; one that ends it's 1), and whether it was a counter, or part of a combination (how many in) */
  power?: number;
  counter?: boolean;
  combo?: number;
  /** where, in the cage (m); and the way it was going (a unit vector) */
  x?: number;
  y?: number;
  z?: number;
  dx?: number;
  dy?: number;
  dz?: number;
  count?: number;
  how?: Finish;
};

export type Finish = 'ko' | 'tko' | 'legs' | 'body' | 'cards' | 'draw';

export type Phase =
  /** in through the gate; nose to nose in the middle; fighting; one of them down and being counted; between rounds; it's stopped; seen
      again; and an arm held up */
  | 'walkout'
  | 'faceoff'
  | 'fight'
  | 'count'
  | 'corner'
  | 'stopped'
  | 'replay'
  | 'result';

export type Tally = { thrown: number; landed: number; head: number; body: number; leg: number; downs: number };
export const tally = (): Tally => ({ thrown: 0, landed: 0, head: 0, body: 0, leg: 0, downs: 0 });

export type RefPose = 'watch' | 'start' | 'count' | 'wave' | 'raise' | 'part';

export const fight = {
  on: false,
  /** you're stood by it, and could be in it any moment: whoever's to be drawn gets ready to be (somewhere nobody sees) */
  near: false,
  /** goes up by one with anything the screen should be told of (not every frame: subscribeFight) */
  version: 0,
  phase: 'walkout' as Phase,
  /** seconds into the phase, and since it all began (the fight's own clock: slow motion slows it, a pause stops it) */
  t: 0,
  clock: 0,

  /** which of the card you're up against (octagonCard.ts), and whether it's on hard */
  foe: 0,
  hard: false,
  /** the round (1 …), how many, and what the clock on the screen says is left of it (s) */
  round: 1,
  rounds: 3,
  left: 180,

  fighters: [null, null] as unknown as [Fighter, Fighter],
  tallies: [tally(), tally()] as [Tally, Tally],
  /** each judge's card, round by round: [yours, theirs] */
  cards: [[], [], []] as [number, number][][],
  /** the referee: where, which way, and what they're at */
  ref: { x: 0, z: 0, yaw: 0, pose: 'watch' as RefPose, t: 0 },
  /** a count that's on: which second it's got to (0: there isn't one) */
  count: 0,

  winner: null as Who | null,
  how: null as Finish | null,
  /** the blow that did it */
  last: null as StrikeId | null,
  /** a first belt: the last on the card's been beaten */
  belt: false,

  /** what's happened lately, the newest last; and how many there have ever been */
  events: [] as FightEvent[],
  said: 0,
  /** how many times they've been put on their marks (whoever draws them, or films them, has nothing to come from) */
  begun: 0,

  /** the end of it seen again: the cameras say when (`at`, on the fight's clock) and that they've done; the fighters are drawn as they were then */
  replay: { on: false, at: 0, of: 0, done: false },
  /** what's to be waited for before anything starts (somebody to draw them) */
  held: false,
};

/** How many events are kept to be read off */
export const KEEPS = 64;
export function say(e: Omit<FightEvent, 'at'>) {
  fight.events.push({ at: fight.clock, ...e });
  if (fight.events.length > KEEPS) fight.events.shift();
  fight.said++;
}
/** Everything that's happened since `last` (a count you keep: what it's to be next time comes back with it) */
export function since(last: number): { now: number; fresh: FightEvent[] } {
  const n = Math.min(fight.events.length, Math.max(0, fight.said - last));
  return { now: fight.said, fresh: n ? fight.events.slice(-n) : [] };
}

const listeners = new Set<() => void>();
export function subscribeFight(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
export function nearCage(on: boolean) {
  if (fight.near === on) return;
  fight.near = on;
  changed();
}
export function changed() {
  fight.version++;
  listeners.forEach((f) => f());
}

/** What you're pressing. The window puts it here (CampusWindow.tsx) and the game takes it */
export const hands = {
  /** pressed since the last frame, in order, with what was held as they were */
  presses: [] as { button: Button; /** Shift: hooks, and kicks to the head */ tech: boolean; /** E: to the body */ low: boolean }[],
  /** and which of those are down still: one held's wound up */
  held: { leftHand: false, rightHand: false, leftLeg: false, rightLeg: false } as Record<Button, boolean>,
  /** the way the keys push, as the picture has it: right and up (−1 … 1) */
  right: 0,
  up: 0,
  block: false,
  tech: false,
  low: false,
  /** pressed since the last frame: slip, duck, change your stance, taunt, get on with it */
  slip: false,
  duck: false,
  swap: false,
  taunt: false,
  skip: false,
};
export function letGo() {
  hands.presses.length = 0;
  Object.assign(hands.held, { leftHand: false, rightHand: false, leftLeg: false, rightLeg: false });
  Object.assign(hands, { right: 0, up: 0, block: false, tech: false, low: false, slip: false, duck: false, swap: false, taunt: false, skip: false });
}

/** The camera's way of looking at it, for the keys: right and up on the screen as ways across the canvas (unit vectors). octagonShow.ts keeps it */
export const facingCam = { rx: 1, rz: 0, ux: 0, uz: -1 };
