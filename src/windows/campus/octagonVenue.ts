/* octagonVenue — the ground the octagon stands on, and what of it's solid: the stage you can climb up onto by its steps,
   the fence that stops you (but for the gates), and the feet of the four claws over it. Whoever's strolling about can go up
   and in by their own gate when there's no fight on.

   Pure numbers in the cage's frame (octagon.ts): the drawing's in octagonStage.ts, octagonClaw.ts and octagonStands.ts.
   Made solid as it's first asked for, like the rest of the campus's furniture (venues.ts). */

import { addBlock } from './blocks';
import { CAGE, HALF_SIDE, toWorld } from './octagon';
import { addPost, groundAt } from './world';

/** Out to the edge of the walkway, middle to side, and half as long as each of its sides (m) */
export const EDGE = CAGE.apothem + CAGE.walk;
export const EDGE_HALF = EDGE * Math.tan(Math.PI / 8);

/** A gate in the middle of its panel: half as wide as it is (a body goes through with a bit to spare); how far it swings open (rad) */
export const GATE = { half: 0.58, open: 1.75 };
/** The steps up to each: half as wide, how deep a tread, how many (as many as it takes for two of them to be no more than a body gets up at once) */
export const STEPS = { half: 0.85, tread: 0.3, n: 6 };

/** Panel `k`'s way out (x, z), and along it */
export const facing = (k: number): [number, number] => [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)];

/** The lawn under a place in the cage's frame, from the canvas (m, under 0) */
export const lawnAt = (x: number, z: number) => {
  const [wx, wz] = toWorld(x, z);
  return groundAt(wx, wz) - CAGE.y;
};

/** The way the claws' feet are, round from the middle; how far out they stand, and how big they are on the ground: across, and in and out (m) */
export const CLAWS = [1, 3, 5, 7].map((k) => facing(k));
export const FOOT = { out: 15.7, wide: 3.2, deep: 2.3, high: 1.1 };

/** Where the steps up to gate `k` begin, on the lawn, and how high each is */
export function stepsAt(k: number): { out: number; base: number; rise: number } {
  const [nx, nz] = facing(k);
  const out = EDGE + STEPS.tread * (STEPS.n - 1);
  const base = Math.min(lawnAt(nx * out, nz * out), lawnAt(nx * EDGE, nz * EDGE));
  return { out, base, rise: -base / STEPS.n };
}

/* --- Solid ------------------------------------------------------------------------------------------------ */

const way = (x: number, z: number): [number, number] => {
  const [ax, az] = toWorld(0, 0);
  const [bx, bz] = toWorld(x, z);
  return [bx - ax, bz - az];
};

/** How low it goes under the canvas, for the lawn's not level */
const DEEP = 2;
// the stage: four long boxes across it, each from one side to the other, are an eight-sided one exactly
for (let k = 0; k < 4; k++) {
  const [nx, nz] = facing(k);
  const [x, z] = toWorld(-nx * EDGE, -nz * EDGE);
  const [bx, bz] = way(nx, nz);
  const [ux, uz] = way(nz, -nx);
  addBlock({ x, z, ux, uz, bx, bz, half: EDGE_HALF, depth: EDGE * 2, rows: 1, rise: DEEP, base: CAGE.y - DEEP });
}
// the steps up to the gates (the last of them's the stage)
for (const k of CAGE.gates) {
  const [nx, nz] = facing(k);
  const { out, base, rise } = stepsAt(k);
  const [x, z] = toWorld(nx * out, nz * out);
  const [bx, bz] = way(-nx, -nz);
  const [ux, uz] = way(nz, -nx);
  addBlock({ x, z, ux, uz, bx, bz, half: STEPS.half, depth: STEPS.tread, rows: STEPS.n - 1, rise, base: CAGE.y + base });
}
// the fence, a post every hand's breadth or two, and none in the gateways
const EACH = 0.2;
for (let k = 0; k < 8; k++) {
  const [nx, nz] = facing(k);
  const gate = (CAGE.gates as readonly number[]).includes(k);
  const n = Math.ceil((HALF_SIDE * 2) / EACH);
  for (let i = 0; i <= n; i++) {
    const along = -HALF_SIDE + (HALF_SIDE * 2 * i) / n;
    if (gate && Math.abs(along) < GATE.half + 0.04) continue;
    const [x, z] = toWorld(nx * CAGE.apothem + nz * along, nz * CAGE.apothem - nx * along);
    addPost(x, z, 0.08, CAGE.y + CAGE.fence - groundAt(x, z), 'pier');
  }
}
// and the claws' feet: across, a circle at each end and one in the middle
for (const [nx, nz] of CLAWS)
  for (const s of [-1, 0, 1]) {
    const along = s * (FOOT.wide / 2 - FOOT.deep * 0.42);
    const [x, z] = toWorld(nx * FOOT.out + nz * along, nz * FOOT.out - nx * along);
    addPost(x, z, FOOT.deep * 0.46, 7, 'pier');
  }
