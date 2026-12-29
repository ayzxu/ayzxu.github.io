/* octagonMoves — every blow there is, and how long each takes. The fight (octagonGame.ts) lands them by these numbers, and the
   fighters are drawn to them (octagonPose.ts): a fist or a shin's at the end of its way at `hit`, so what's seen to land
   is what lands.

   They're a fighter's by the leg in front: `lead` is the hand and the foot that's forward, `rear` the ones behind, where the power is. */

export type StrikeId =
  | 'jab'
  | 'cross'
  | 'leadHook'
  | 'rearHook'
  | 'leadUpper'
  | 'rearUpper'
  | 'overhand'
  | 'bodyJab'
  | 'bodyCross'
  | 'leadBodyHook'
  | 'rearBodyHook'
  | 'leadLegKick'
  | 'rearLegKick'
  | 'leadBodyKick'
  | 'rearBodyKick'
  | 'leadHeadKick'
  | 'rearHeadKick'
  | 'teep'
  | 'spinBackfist'
  | 'spinBackKick';

export type Zone = 'head' | 'body' | 'leg';
/** How it gets there: straight down the middle, round the side, up under, over the top, or all the way round first */
export type Path = 'straight' | 'round' | 'up' | 'over' | 'spin';

export type Strike = {
  id: StrikeId;
  name: string;
  side: 'lead' | 'rear';
  limb: 'hand' | 'leg';
  zone: Zone;
  path: Path;
  /** seconds from the start till it lands; till it's too late to call it back (block, held, does: a feint); till another can be thrown after it
      in a combination, if it's one that follows; and till they're back on guard */
  hit: number;
  commit: number;
  chain: number;
  end: number;
  /** the furthest it lands, middle to middle, and the nearest it's any use (m); and how far it carries them forward */
  reach: number;
  near: number;
  step: number;
  /** what it does clean, and what it costs (of 100 each) */
  damage: number;
  cost: number;
};

const s = (id: StrikeId, name: string, side: 'lead' | 'rear', limb: 'hand' | 'leg', zone: Zone, path: Path, [hit, commit, chain, end]: number[], [reach, near, step]: number[], damage: number, cost: number): Strike => ({ id, name, side, limb, zone, path, hit, commit, chain, end, reach, near, step, damage, cost });

export const STRIKES: Record<StrikeId, Strike> = {
  jab: s('jab', 'Jab', 'lead', 'hand', 'head', 'straight', [0.17, 0.09, 0.27, 0.44], [1.46, 0.5, 0.2], 5, 3),
  cross: s('cross', 'Cross', 'rear', 'hand', 'head', 'straight', [0.24, 0.12, 0.38, 0.6], [1.5, 0.55, 0.18], 10, 6),
  leadHook: s('leadHook', 'Lead hook', 'lead', 'hand', 'head', 'round', [0.27, 0.14, 0.42, 0.66], [1.22, 0.4, 0.22], 10, 7),
  rearHook: s('rearHook', 'Rear hook', 'rear', 'hand', 'head', 'round', [0.3, 0.16, 0.46, 0.72], [1.24, 0.4, 0.2], 12, 8),
  leadUpper: s('leadUpper', 'Lead uppercut', 'lead', 'hand', 'head', 'up', [0.28, 0.15, 0.44, 0.68], [1.08, 0.35, 0.18], 12, 8),
  rearUpper: s('rearUpper', 'Rear uppercut', 'rear', 'hand', 'head', 'up', [0.32, 0.17, 0.48, 0.76], [1.12, 0.35, 0.18], 14, 9),
  overhand: s('overhand', 'Overhand', 'rear', 'hand', 'head', 'over', [0.38, 0.2, 0.58, 0.88], [1.34, 0.5, 0.26], 17, 11),
  bodyJab: s('bodyJab', 'Jab to the body', 'lead', 'hand', 'body', 'straight', [0.21, 0.11, 0.33, 0.52], [1.42, 0.5, 0.2], 5, 4),
  bodyCross: s('bodyCross', 'Cross to the body', 'rear', 'hand', 'body', 'straight', [0.27, 0.14, 0.42, 0.66], [1.44, 0.55, 0.2], 9, 7),
  leadBodyHook: s('leadBodyHook', 'Lead hook to the body', 'lead', 'hand', 'body', 'round', [0.3, 0.15, 0.46, 0.7], [1.16, 0.35, 0.22], 11, 8),
  rearBodyHook: s('rearBodyHook', 'Rear hook to the body', 'rear', 'hand', 'body', 'round', [0.33, 0.17, 0.5, 0.76], [1.18, 0.35, 0.2], 12, 9),
  leadLegKick: s('leadLegKick', 'Lead leg kick', 'lead', 'leg', 'leg', 'round', [0.31, 0.16, 0.54, 0.74], [1.36, 0.55, 0.12], 7, 7),
  rearLegKick: s('rearLegKick', 'Rear leg kick', 'rear', 'leg', 'leg', 'round', [0.37, 0.19, 0.62, 0.86], [1.46, 0.55, 0.16], 11, 9),
  leadBodyKick: s('leadBodyKick', 'Lead body kick', 'lead', 'leg', 'body', 'round', [0.37, 0.19, 0.64, 0.9], [1.48, 0.6, 0.12], 12, 10),
  rearBodyKick: s('rearBodyKick', 'Rear body kick', 'rear', 'leg', 'body', 'round', [0.42, 0.21, 0.72, 1], [1.54, 0.6, 0.16], 17, 13),
  leadHeadKick: s('leadHeadKick', 'Lead head kick', 'lead', 'leg', 'head', 'round', [0.42, 0.21, 0.74, 1], [1.46, 0.7, 0.12], 18, 14),
  rearHeadKick: s('rearHeadKick', 'Rear head kick', 'rear', 'leg', 'head', 'round', [0.48, 0.24, 0.84, 1.12], [1.52, 0.7, 0.16], 25, 17),
  teep: s('teep', 'Front kick', 'lead', 'leg', 'body', 'straight', [0.35, 0.18, 0.6, 0.86], [1.72, 0.8, 0.14], 9, 9),
  spinBackfist: s('spinBackfist', 'Spinning backfist', 'rear', 'hand', 'head', 'spin', [0.52, 0.26, 0.86, 1.1], [1.36, 0.5, 0.2], 19, 15),
  spinBackKick: s('spinBackKick', 'Spinning back kick', 'rear', 'leg', 'body', 'spin', [0.58, 0.3, 0.98, 1.24], [1.62, 0.7, 0.18], 23, 17),
};

/** The buttons: the left hand and the right (H and U), the left leg and the right (J and I) */
export type Button = 'leftHand' | 'rightHand' | 'leftLeg' | 'rightLeg';
