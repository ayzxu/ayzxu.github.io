/* carnival — Spring Carnival's midway, set up on the Mall between Baker
   and Doherty: a Ferris wheel at the west end, looking down the lane, and
   two facing rows of Booth, the houses student groups build each spring,
   one theme apiece. Pure layout (no Three.js): world.ts makes them solid,
   Carnival.tsx builds and lights them. */

/** The lane down the middle of the midway, along x */
export const LANE = { x0: -170, x1: -104, z: 134 };

/** The Ferris wheel: its axle (turning about x, so it faces down the lane),
    the wheel's size, and its two A-frames either side */
export const WHEEL = { x: -190, z: 134, axle: 12, radius: 9.5, width: 2.2, legs: 6.6, cars: 16 };

export type Roof = 'gable' | 'pyramid' | 'cone' | 'dome' | 'crenel' | 'tiers' | 'falsefront' | 'cap';
export type Extra = 'turrets' | 'tower' | 'mast' | 'chimney' | 'stripes' | 'lanterns' | 'none';

export type Theme = {
  name: string;
  /** walls, trim, roof, and the sign's lettering on its ground */
  wall: string;
  trim: string;
  roof: string;
  sign: [string, string];
  shape: Roof;
  extra: Extra;
};

/** Sixteen booths, sixteen themes */
export const THEMES: Theme[] = [
  { name: 'Castle Keep', wall: '#9a958c', trim: '#6e6a63', roof: '#7d786f', sign: ['#2b2b2b', '#f2d16b'], shape: 'crenel', extra: 'turrets' },
  { name: 'Gingerbread Lane', wall: '#9c5a2e', trim: '#f7f1e6', roof: '#e78fb3', sign: ['#f7f1e6', '#b4321f'], shape: 'gable', extra: 'chimney' },
  { name: 'Haunted Manor', wall: '#3e2f4d', trim: '#7c6a8a', roof: '#1d1724', sign: ['#121014', '#8af27a'], shape: 'gable', extra: 'tower' },
  { name: 'The Saloon', wall: '#8a5a32', trim: '#d9b37a', roof: '#5a3a20', sign: ['#2a1a0e', '#f2c46b'], shape: 'falsefront', extra: 'none' },
  { name: 'Space Station', wall: '#d9dde3', trim: '#4a8fd6', roof: '#aeb6c2', sign: ['#0f1c33', '#7fd0ff'], shape: 'dome', extra: 'mast' },
  { name: 'Pagoda Garden', wall: '#b3261e', trim: '#f2c14a', roof: '#2f3b36', sign: ['#1c2420', '#f2c14a'], shape: 'tiers', extra: 'lanterns' },
  { name: "Pirate's Port", wall: '#5b3b24', trim: '#2b1d12', roof: '#3d2817', sign: ['#111111', '#f0e6c8'], shape: 'gable', extra: 'mast' },
  { name: 'Big Top', wall: '#f4f1ea', trim: '#c41230', roof: '#c41230', sign: ['#c41230', '#ffffff'], shape: 'cone', extra: 'stripes' },
  { name: 'Treehouse', wall: '#7a5a3a', trim: '#4e7a3a', roof: '#3f8f3a', sign: ['#2e4d24', '#f2f0d0'], shape: 'cap', extra: 'none' },
  { name: 'Neon Arcade', wall: '#17131f', trim: '#ff3fb4', roof: '#221c2e', sign: ['#0b0910', '#3ff2f2'], shape: 'crenel', extra: 'none' },
  { name: 'Lighthouse Point', wall: '#f2efe8', trim: '#c63a2f', roof: '#c63a2f', sign: ['#1f3f6b', '#ffffff'], shape: 'pyramid', extra: 'tower' },
  { name: 'Moonlight Diner', wall: '#5fb8b0', trim: '#e9edf0', roof: '#d94f5c', sign: ['#d94f5c', '#ffffff'], shape: 'falsefront', extra: 'none' },
  { name: 'Clocktower', wall: '#b58a5c', trim: '#5a3f26', roof: '#3a5a6b', sign: ['#2b1f14', '#f2e2b0'], shape: 'pyramid', extra: 'tower' },
  { name: 'Mushroom Cottage', wall: '#f0e3c8', trim: '#8a6a44', roof: '#d33a2c', sign: ['#8a2a20', '#fff6e0'], shape: 'cap', extra: 'chimney' },
  { name: 'Ice Palace', wall: '#cfe7f5', trim: '#ffffff', roof: '#9ccbe8', sign: ['#2a5a80', '#ffffff'], shape: 'cone', extra: 'turrets' },
  { name: 'Lantern Hall', wall: '#7a1f2a', trim: '#e3b04b', roof: '#2a1a14', sign: ['#2a1a14', '#ffcf6b'], shape: 'tiers', extra: 'lanterns' },
];

/** A booth: its middle, which way its front faces (+1 south, −1 north),
    its size, and its theme */
export type Booth = { x: number; z: number; face: 1 | -1; w: number; d: number; theme: Theme };

/** Booth's footprint (m): wide, deep */
export const BOOTH_W = 6.4;
export const BOOTH_D = 5;

/** Eight a side, facing each other across the lane */
export const BOOTHS: Booth[] = (() => {
  const out: Booth[] = [];
  const n = 8;
  const step = (LANE.x1 - LANE.x0) / (n - 1);
  for (let i = 0; i < n; i++) {
    const x = LANE.x0 + step * i;
    out.push({ x, z: LANE.z - 10, face: 1, w: BOOTH_W, d: BOOTH_D, theme: THEMES[i * 2] });
    out.push({ x, z: LANE.z + 10, face: -1, w: BOOTH_W, d: BOOTH_D, theme: THEMES[i * 2 + 1] });
  }
  return out;
})();
