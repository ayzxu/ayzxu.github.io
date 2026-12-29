/* octagonNoise — the noises of a fight, made on the spot as the rest of the campus's are (audio.ts has what they're made of). What
   sets each of them off, and how hard, is octagonSound.ts's.

   They're all dry and close, as they are with a microphone under the canvas: a glove's a crack with something soft behind it, a shin's a flat
   slap on a thigh, and most of what you hear of either's the canvas and the air. Nobody says anything. */

import type { Synth } from './audio';

export type FightNoise =
  /** a glove to the head (power: a jab's 0.2, the biggest 1); one to the body, and the air going out of them; and one off their arms */
  | 'cageGlove'
  | 'cageBody'
  | 'cageGuard'
  /** a shin across a thigh, round somebody's ribs or into their guard, up side of the head; and shin on shin */
  | 'cageThigh'
  | 'cageShin'
  | 'cageCheck'
  /** a fist, or a leg (power over 1), going through the air */
  | 'cageWhiff'
  /** a foot shifted on the canvas; somebody's whole weight dropped on it; a palm slapped on it; and into the fence */
  | 'cageScuff'
  | 'cageFall'
  | 'cageSlap'
  | 'cageFence'
  /** the horn; and the clapper, with ten seconds to go */
  | 'cageHorn'
  | 'cageTen'
  /** somebody blowing hard; and the ringing in your ears */
  | 'cageBreath'
  | 'cageRing';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** One of them, into `o`, from `t`: how long it goes on (s) */
export function fightNoise(sy: Synth, o: AudioNode, t: number, kind: FightNoise, power: number): number {
  const r = () => sy.rand();
  const g = clamp(power, 0.1, 1.2);
  switch (kind) {
    case 'cageGlove': {
      // the leather: a snap that's lower and fatter the harder it is; and their head going back, under it
      const bright = 2500 - 1150 * g + r() * 300;
      sy.burst(o, t, { type: 'bandpass', f: bright, f2: bright * 0.42, q: 0.8, gain: 0.19 + 0.24 * g, attack: 0.002, decay: 0.028 + 0.034 * g });
      sy.burst(o, t, { type: 'lowpass', f: 560 + 260 * g, gain: 0.12 + 0.34 * g, decay: 0.05 + 0.05 * g, brown: true });
      // (and a big one you feel more than hear)
      sy.thud(o, t + 0.002, 0.06 + 0.38 * g, 152 - 66 * g, 0.05 + 0.13 * g);
      return 0.4;
    }
    case 'cageBody': {
      // deep and dull, nothing sharp to it; and then what it does to them
      sy.thud(o, t, 0.15 + 0.27 * g, 96 - 18 * g, 0.12 + 0.05 * g);
      sy.burst(o, t, { type: 'lowpass', f: 480, gain: 0.2 + 0.28 * g, decay: 0.09, brown: true });
      sy.burst(o, t, { type: 'bandpass', f: 1050, f2: 420, q: 0.9, gain: 0.07 + 0.09 * g, decay: 0.05 });
      if (g > 0.3) sy.burst(o, t + 0.05, { type: 'bandpass', f: 1250 + r() * 250, f2: 620, q: 1.1, gain: 0.035 + 0.055 * g, attack: 0.025, decay: 0.12 + 0.14 * g });
      return 0.6;
    }
    case 'cageGuard':
      // forearms: dead, and nothing of the crack
      sy.burst(o, t, { type: 'lowpass', f: 760, gain: 0.13 + 0.2 * g, decay: 0.05 + 0.03 * g, brown: true });
      sy.thud(o, t, 0.08 + 0.2 * g, 128, 0.07);
      sy.burst(o, t, { type: 'bandpass', f: 1300 + r() * 200, q: 1.2, gain: 0.05 + 0.05 * g, decay: 0.022 });
      return 0.3;
    case 'cageThigh':
      // bare shin on bare leg: the flattest, loudest slap there is
      sy.burst(o, t, { type: 'bandpass', f: 1500 + r() * 260, f2: 800, q: 1, gain: 0.2 + 0.24 * g, attack: 0.002, decay: 0.05 });
      sy.burst(o, t + 0.004, { type: 'highpass', f: 2600, gain: 0.05 + 0.05 * g, decay: 0.02 });
      sy.thud(o, t, 0.1 + 0.28 * g, 112, 0.1);
      return 0.35;
    case 'cageShin':
      // round the ribs, or up by the ear: some of the slap, and all of the weight
      sy.burst(o, t, { type: 'bandpass', f: 1150 + r() * 200, f2: 480, q: 0.8, gain: 0.18 + 0.24 * g, attack: 0.002, decay: 0.06 });
      sy.burst(o, t, { type: 'lowpass', f: 520, gain: 0.16 + 0.3 * g, decay: 0.1, brown: true });
      sy.thud(o, t, 0.13 + 0.3 * g, 88, 0.15);
      if (g > 0.35) sy.burst(o, t + 0.06, { type: 'bandpass', f: 1200, f2: 600, q: 1.1, gain: 0.03 + 0.04 * g, attack: 0.025, decay: 0.2 });
      return 0.6;
    case 'cageCheck':
      // bone on bone: a short hard knock, that you feel for whoever threw it
      sy.tone(o, t, { type: 'triangle', f: 660 + r() * 80, f2: 300, glide: 0.04, gain: 0.13 + 0.1 * g, attack: 0.002, decay: 0.05 });
      sy.burst(o, t, { type: 'bandpass', f: 2100, q: 2.2, gain: 0.14 + 0.1 * g, decay: 0.02 });
      sy.thud(o, t, 0.12 + 0.14 * g, 170, 0.06);
      return 0.3;
    case 'cageWhiff': {
      // nothing but air: a fist's quick and high, a leg's low and goes on for longer
      const leg = power > 1;
      const k = leg ? power - 1 : power;
      sy.burst(o, t, { type: 'bandpass', f: leg ? 330 : 620, f2: leg ? 980 : 1700, q: 1.4, gain: (leg ? 0.34 : 0.24) * (0.5 + k), attack: leg ? 0.05 : 0.025, decay: leg ? 0.15 : 0.08 });
      return 0.35;
    }
    case 'cageScuff':
      sy.burst(o, t, { type: 'bandpass', f: 900 + r() * 500, f2: 600, q: 0.8, gain: 0.05 + 0.06 * g, attack: 0.012, decay: 0.06 });
      sy.thud(o, t, 0.03 + 0.05 * g, 92 + r() * 20, 0.05);
      return 0.2;
    case 'cageFall':
      // boards, on a frame, with a sheet of foam on top: a boom, and an arm after the rest of them
      sy.thud(o, t, 0.2 + 0.2 * g, 58, 0.3);
      sy.thud(o, t + 0.01, 0.15 + 0.12 * g, 118, 0.12);
      sy.burst(o, t, { type: 'lowpass', f: 700, gain: 0.2 + 0.14 * g, decay: 0.12, brown: true });
      sy.burst(o, t + 0.13 + r() * 0.05, { type: 'lowpass', f: 900, gain: 0.08 + 0.05 * g, decay: 0.05, brown: true });
      return 0.8;
    case 'cageSlap':
      sy.burst(o, t, { type: 'bandpass', f: 1200 + r() * 200, q: 1, gain: 0.12 + 0.08 * g, decay: 0.03 });
      sy.thud(o, t, 0.16 + 0.12 * g, 84, 0.13);
      return 0.35;
    case 'cageFence': {
      // the whole panel of it going, and the links after
      sy.thud(o, t, 0.08 + 0.12 * g, 105, 0.1);
      for (let i = 0; i < 3; i++) sy.burst(o, t + i * (0.045 + r() * 0.02), { type: 'bandpass', f: 2300 + r() * 900, q: 3, gain: (0.07 + 0.05 * g) * (1 - i * 0.28), decay: 0.05 });
      sy.crackle(o, t + 0.02, 7, 0.28, 2200, 5200, 0.022 + 0.016 * g);
      return 0.6;
    }
    case 'cageHorn': {
      // an air horn from the other side of the cage: two notes a bit off from each other, round at the edges, and not for long
      for (const [f, level] of [[311, 0.07], [370, 0.055], [155.5, 0.05]] as const) sy.tone(o, t, { type: 'sawtooth', f: f * 0.985, f2: f, glide: 0.06, gain: level, attack: 0.03, decay: 0.95, filter: 1050 });
      sy.burst(o, t, { type: 'bandpass', f: 1500, q: 0.6, gain: 0.02, attack: 0.05, decay: 0.7 });
      return 1.3;
    }
    case 'cageTen':
      // two bits of wood, knocked together
      for (const at of [0, 0.17, 0.34]) {
        sy.tone(o, t + at, { type: 'triangle', f: 1180, f2: 900, glide: 0.03, gain: 0.15, attack: 0.001, decay: 0.045 });
        sy.burst(o, t + at, { type: 'bandpass', f: 2500, q: 3, gain: 0.09, decay: 0.018 });
      }
      return 0.6;
    case 'cageBreath':
      // out, and in again quicker
      sy.burst(o, t, { type: 'bandpass', f: 900 + r() * 140, f2: 620, q: 0.8, gain: 0.08 + 0.08 * g, attack: 0.09, decay: 0.26 });
      sy.burst(o, t + 0.46, { type: 'bandpass', f: 1350, f2: 1800, q: 1, gain: 0.045 + 0.045 * g, attack: 0.12, decay: 0.14 });
      return 0.95;
    case 'cageRing':
      // high, thin, a long way in, and going
      sy.tone(o, t, { type: 'sine', f: 3150, gain: 0.02 + 0.012 * g, attack: 0.05, decay: 2.1 });
      sy.tone(o, t, { type: 'sine', f: 3162, gain: 0.014, attack: 0.05, decay: 1.8 });
      return 2.4;
  }
}

/** How close each has to be to be heard full on (m): the camera's never far off, and the horn's for everybody */
export const FIGHT_NEAR: Record<FightNoise, number> = {
  cageGlove: 6,
  cageBody: 6,
  cageGuard: 5,
  cageThigh: 6,
  cageShin: 6,
  cageCheck: 6,
  cageWhiff: 4,
  cageScuff: 3.5,
  cageFall: 8,
  cageSlap: 6,
  cageFence: 6,
  cageHorn: 16,
  cageTen: 10,
  cageBreath: 4,
  cageRing: 30,
};
export const isFightNoise = (k: string): k is FightNoise => k in FIGHT_NEAR;
