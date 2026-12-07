/* player — the runner's state, shared by the campus window (which feeds it
   keys, drags and the touch stick) and the scene (which moves the runner and
   the camera that follows them). */

import { TREES, buildingAt, groundAt, isFree } from './world';

export type Mode = 'walk' | 'fly';

export type PlayerState = {
  x: number;
  z: number;
  /** height of the feet */
  y: number;
  /** velocity over the ground and up, m/s */
  vx: number;
  vz: number;
  vy: number;
  speed: number;
  airborne: boolean;
  /** a jump asked for, taken on the next frame if on the ground */
  jump: boolean;
  /** the way the runner faces: 0 is north (−z), positive turns west */
  facing: number;
  /** how fast the facing is turning, rad/s (the body leans into it) */
  turnRate: number;
  /** the camera: which way it looks (0 north, positive west) and up/down */
  yaw: number;
  pitch: number;
  /** how far behind the runner the camera would like to be, and is */
  zoom: number;
  camDist: number;
  /** the camera's aim height, smoothed so steps and jumps don't jolt it */
  camY: number;
  mode: Mode;
  keys: Set<string>;
  /** the touch stick, −1…1 (y down is forward) */
  joy: { x: number; y: number };
  /** drag since the last frame, in pixels */
  lookDX: number;
  lookDY: number;
  fly: { angle: number; radius: number; height: number; dragging: boolean };
  /** the place you went to with Go to, named until you walk away from it */
  goal: { n: string; x: number; z: number } | null;
};

/** Hamerschlag Hall, at the far end of the Mall */
const HAMERSCHLAG = { x: -333.6, z: 93.2 };

/** Where you arrive: on the Mall by the College of Fine Arts, looking up it
    to Hamerschlag Hall, the view on half the brochures */
export function initialPlayer(): PlayerState {
  const x = -61.5;
  const z = 167.4;
  return {
    x,
    z,
    y: groundAt(x, z),
    vx: 0,
    vz: 0,
    vy: 0,
    speed: 0,
    airborne: false,
    jump: false,
    facing: Math.atan2(-(HAMERSCHLAG.x - x), -(HAMERSCHLAG.z - z)),
    turnRate: 0,
    yaw: Math.atan2(-(HAMERSCHLAG.x - x), -(HAMERSCHLAG.z - z)),
    pitch: -0.14,
    zoom: 5.2,
    camDist: 5.2,
    camY: groundAt(x, z) + 1.75,
    mode: 'walk',
    keys: new Set(),
    joy: { x: 0, y: 0 },
    lookDX: 0,
    lookDY: 0,
    fly: { angle: 0.6, radius: 520, height: 210, dragging: false },
    goal: null,
  };
}

export type Viewpoint = { x: number; z: number; yaw: number; pitch: number };

/** Landmarks that aren't buildings but stand well over a person's head */
const TALL: Record<string, number> = { 'Walking to the Sky': 30 };

/** Where to stand to see a landmark: back far enough to take in a building
    (close up for a statue or the Fence), with nothing else in the way,
    preferring the side that faces the Cut. Looks up at anything tall. */
export function viewpointFor(tx: number, tz: number, name?: string): Viewpoint {
  const target = buildingAt(tx, tz);
  const half = target ? Math.hypot(target.box[2] - target.box[0], target.box[3] - target.box[1]) / 2 : 0;
  const tall = target ? target.top - target.base : (name && TALL[name]) || 2;
  const lookUp = !!target || tall > 6;
  const distances = target
    ? [half + Math.max(24, tall * 0.6), half + 40, half + 15, half + 70]
    : lookUp
      ? [tall * 0.8, tall, tall * 0.6, tall * 1.4]
      : [11, 15, 8, 22];
  const toward = Math.atan2(0 - tz, 0 - tx);
  const face = (x: number, z: number): Viewpoint => {
    const d = Math.hypot(tx - x, tz - z);
    const rise = lookUp ? Math.min(tall * 0.45, 40) - 1.7 : -0.8;
    return {
      x,
      z,
      yaw: Math.atan2(-(tx - x), -(tz - z)),
      pitch: Math.max(-0.15, Math.min(0.5, Math.atan2(rise, Math.max(1, d - half * 0.7)))),
    };
  };

  const search = (minding: 'trees' | 'buildings'): Viewpoint | null => {
    for (const d of distances) {
      for (let k = 0; k < 24; k++) {
        const a = toward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
        const x = tx + Math.cos(a) * d;
        const z = tz + Math.sin(a) * d;
        if (!isFree(x, z, target ? 4 : 3)) continue;
        // nothing but the landmark itself between here and there, sampled
        // finely enough to catch a corner; something small also wants a
        // metre clear either side of the line, and ideally no tree either
        const ux = (tx - x) / d;
        const uz = (tz - z) / d;
        const sides = target ? [] : [-1, 1];
        let clear = minding === 'buildings' || !treeBetween(x, z, tx, tz, lookUp);
        for (let t = 1; clear && t < d - 1; t += 0.75) {
          const hit = buildingAt(x + ux * t, z + uz * t);
          if (target && hit === target) break;
          clear = !hit && sides.every((o) => !buildingAt(x + ux * t - uz * o, z + uz * t + ux * o));
        }
        if (clear) return face(x, z);
      }
    }
    return null;
  };
  const view = search('trees') ?? search('buildings');
  if (view) return view;

  // nowhere clear: settle for anywhere free
  for (const d of distances) {
    for (let k = 0; k < 24; k++) {
      const a = toward + (k / 24) * Math.PI * 2;
      const x = tx + Math.cos(a) * d;
      const z = tz + Math.sin(a) * d;
      if (isFree(x, z)) return face(x, z);
    }
  }
  return face(tx, tz + 30);
}

/** Whether a tree stands across the line from (ax, az) to (bx, bz). Looking
    up at something tall, any crown is in the way; looking at something small,
    only a trunk is, or a crown hanging lower than about 2 m (crowns are drawn
    from 2.1 × scale up). */
function treeBetween(ax: number, az: number, bx: number, bz: number, lookingUp: boolean): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  for (const [x, z, s] of TREES) {
    const t = ((x - ax) * dx + (z - az) * dz) / len2;
    if (t <= 0 || t >= 1) continue;
    const reach = lookingUp || 2.1 * s < 2 ? 3.1 * s + 0.4 : 0.6;
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < reach) return true;
  }
  return false;
}
