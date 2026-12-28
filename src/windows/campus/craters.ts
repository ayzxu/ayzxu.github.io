/* craters — the dent somebody leaves in the ground, put into it hard enough: kicked
   down out of the air, for the most part (falls.ts says when), or where a
   kamehameha's ended (kame.ts).

   It's a real one. The floor goes down there (world.ts asks `dentAt`), so whoever
   made it is lying in the bottom of it, and you can go down in it and look; the
   ground that was there isn't drawn (holes.ts, craterGround.ts), and CraterFx.tsx draws what is.
   Where the ground's something that can't be dug (a court, a roof, a city street) there's no
   hole, only the cracks. After a while it fills in again.

   Plain numbers. */

import { CORE, bareFloorAt, groundAt, isFree, onLevelled, roofAt, setDents, floorAt } from './world';
import { lawnCourts } from './lawn';
import { HOLES, MOST } from './holes';
import { surfaceAt as waterAt } from './water';
import { sfx } from './sfx';

export type Crater = {
  x: number;
  y: number;
  z: number;
  /** how wide it is to the edge, and how deep in the middle (0: only cracks) (m) */
  r: number;
  deep: number;
  /** how hard it was hit (m/s, more or less), and how long ago (s) */
  hard: number;
  t: number;
  seed: number;
  /** earth, or something laid over it */
  soft: boolean;
  /** which it is, for whoever draws them: never the same twice */
  n: number;
  /** bored out by a beam going along, one of a row of them, not hit all at once */
  burnt?: boolean;
};

/** How long one's there (s), and how long it takes to fill in */
const LASTS = 70;
export const FILLS = 5;
/** and to be made */
const OPENS = 0.07;
/** With this much of it left, it's as good as level */
const SHALLOW = 0.1;
/** How far out from the middle the ground's raised round it (in its own widths), and how far its cracks go */
export const RIM = 1.6;
export const CRACKS = 2.4;

export const craters: Crater[] = [];
let made = 0;

/** How wide somebody makes one, coming down at `v` (m/s) */
export const wideFor = (v: number) => Math.min(3.3, 0.62 + 0.07 * v);

/** How much of one there is: opening, there, or filling in (0 … 1) */
export const openOf = (c: Crater) => {
  if (c.t < OPENS) return 1 - (1 - c.t / OPENS) ** 2;
  const u = Math.max(0, Math.min(1, (LASTS + FILLS - c.t) / FILLS));
  return u * u * (3 - 2 * u);
};

/** The dish of it, and the earth thrown up round the edge (m), so many of its own widths from the middle */
const dish = (c: Crater, q: number) => (q < 1 ? -c.deep * (1 - q * q) : 0);
const rim = (c: Crater, q: number) => (q < RIM ? 0.3 * c.deep * Math.exp(-(((q - 1.05) / 0.2) ** 2)) : 0);

/** How far up (or down) the ground is at a place, for all of them there are (m); `whole`: as they are when they're made, whatever they've got to */
export function dentAt(x: number, z: number, whole = false): number {
  let down = 0;
  let up = 0;
  for (const c of craters) {
    if (!c.deep) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const far = c.r * RIM;
    if (Math.abs(dx) > far || Math.abs(dz) > far) continue;
    const q = Math.hypot(dx, dz) / c.r;
    const k = whole ? 1 : openOf(c);
    down = Math.min(down, dish(c, q) * k);
    up = Math.max(up, rim(c, q) * k);
  }
  return down + up;
}

/** Whether there's anything there to dig: the campus's own ground and paths, and nothing built on it */
function diggable(x: number, z: number, y: number, r: number): boolean {
  const m = r * 2;
  if (x < CORE.minX + m || x > CORE.maxX - m || z < CORE.minZ + m || z > CORE.maxZ - m || onLevelled(x, z, r)) return false;
  const { volley, spike } = lawnCourts();
  for (const p of [volley, spike]) if (p && Math.hypot(p.x - x, p.z - z) < 9 + r) return false;
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [px, pz] = i === 8 ? [x, z] : [x + Math.cos(a) * r * 1.2, z + Math.sin(a) * r * 1.2];
    const f = bareFloorAt(px, pz, y + 1);
    if (f.deck || Math.abs(f.y - y) > 0.35 + r * 0.45 || f.y > groundAt(px, pz) + 0.4 || !isFree(px, pz, 0.05, f.y, -1)) return false;
    if (waterAt(px, pz) !== null) return false;
  }
  return true;
}

/** Somebody (or something) into the ground at (x, z), at `hard` m/s. `r`: how wide, if it isn't for that to say; `burnt`: it's been bored out, a bit at a time, and not hit (no thump to it). What was made's returned */
export function crater(x: number, y: number, z: number, hard: number, r = wideFor(hard), burnt = false): Crater | null {
  if (!Number.isFinite(x + y + z)) return null;
  const f = floorAt(x, z, y + 0.6);
  const top = Math.max(f.y, roofAt(x, z, y + 0.6));
  if (y - top > 1.6) return null;
  const level = bareFloorAt(x, z, y + 0.6);
  const digs = top <= f.y + 0.01 && !f.deck && diggable(x, z, level.y, r);
  const c: Crater = { x, y: digs ? level.y : top, z, r, deep: digs ? Math.min(0.85, 0.3 * r) : 0, hard, t: 0, seed: (made * 0.618 + 0.13) % 1, soft: level.y <= groundAt(x, z) + 0.02, n: ++made, burnt };
  // (one more than there can be, and the oldest's gone)
  if (craters.length >= MOST) craters.shift();
  craters.push(c);
  tell();
  if (!burnt) sfx('crater', x, y, z, Math.min(1.6, 0.35 + hard / 22));
  return c;
}

function tell() {
  let n = 0;
  for (const c of craters) {
    if (!c.deep) continue;
    // (as wide as ever till there's next to no depth to it, and then closed over: or there'd be ground hung out over nothing)
    HOLES.at.value.set([c.x, c.z, c.r * (c.t < 1 ? 1 : Math.min(1, openOf(c) / SHALLOW)), 0], n * 4);
    n++;
  }
  HOLES.n.value = n;
  setDents(n ? dentAt : null);
}

/** On by dt */
export function stepCraters(dt: number) {
  if (!craters.length || dt <= 0) return;
  for (let i = craters.length - 1; i >= 0; i--) if ((craters[i].t += dt) >= LASTS + FILLS) craters.splice(i, 1);
  tell();
}

/** None of them (a world unloaded, a test begun) */
export function clearCraters() {
  craters.length = 0;
  tell();
}
