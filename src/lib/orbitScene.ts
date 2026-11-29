/* orbitScene — what orbits the Macintosh, where each thing is, and where that
   lands on screen. Pure maths, no drawing.

   Everything is in the startup scene's own units, with the middle of the
   machine at the origin, so it shares the film's camera: one zoom (px per
   unit) and one screen position. The orbits are Keplerian, with the machine
   at the focus and one gravity for all of them, so things speed up as they
   swing in close and the outer ones really do take longer.

   As the camera dives they fall in (see `spiralPosition`): the plane of the
   orbits tips up to face the viewer, and everything winds down into the glass
   like water down a drain, turning faster the closer it gets. */

import type { WindowId } from '../components/windowConfig';
import type { LogoId } from './orbitLogos';
import type { MeshId } from './orbitMeshes';
import { solveKepler } from './kepler';
import { screenCentre, type CameraPose, type StartupLayout } from './startupGeometry';

export type V3 = [number, number, number];
/** Row-major 3×3 */
export type M3 = [V3, V3, V3];

export type OrbitShape = { kind: 'mesh'; id: MeshId } | { kind: 'logo'; id: LogoId };

export type OrbitBody = {
  id: string;
  /** For screen readers: nothing in orbit is captioned */
  name: string;
  shape: OrbitShape;
  /** The window it opens, and the section of it to scroll to */
  window: WindowId;
  section?: string;
  /** Distance out, 0 (closest) – 1 (farthest). Bodies that share a distance
      share a period, so they keep their spacing and never meet. */
  out: number;
  e: number;
  /** Inclination, ascending node, argument of periapsis (degrees) */
  inc: number;
  node: number;
  peri: number;
  /** Mean anomaly at the start (degrees) */
  start: number;
  /** Resting attitude (yaw, pitch, roll in degrees) and what it does from
      there: `spin` turns all the way round, `rock` swings about the pose, so
      flat things like the page are never edge-on for long */
  pose: V3;
  move: 'spin' | 'rock';
  size: number;
};

/** Which way the view faces when the camera first stands back. Found, along
    with every `start`, by searching for an arrangement where nothing is hidden
    or overlapping on common screens. */
export const START_YAW = 4.54;

const mesh = (id: MeshId): OrbitShape => ({ kind: 'mesh', id });
const logo = (id: LogoId): OrbitShape => ({ kind: 'logo', id });

/* The orbits. Work has its own, tipped up from the others about the line across
   the view, so it opens into a ring that passes over and under the machine. */
const NEAR = { out: 0, e: 0.04, inc: 7, node: 20, peri: 40 };
const WORK = { out: 0.34, e: 0.02, inc: 27, node: (-START_YAW * 180) / Math.PI, peri: 0 };
const MIDDLE = { out: 0.58, e: 0.04, inc: -8, node: 70, peri: 110 };
const FAR = { out: 1, e: 0.06, inc: 6, node: 150, peri: 250 };

export const ORBIT_BODIES: OrbitBody[] = [
  { id: 'chess', name: 'Andy Chess', shape: mesh('knight'), window: 'chess', ...NEAR, start: 21, pose: [-24, 8, 0], move: 'rock', size: 1.08 },
  { id: 'resume', name: 'Résumé', shape: mesh('page'), window: 'resume', ...NEAR, start: 201, pose: [-20, 8, -6], move: 'rock', size: 0.94 },

  { id: 'mercor', name: 'Mercor', shape: logo('mercor'), window: 'about', section: 'Mercor', ...WORK, start: 310, pose: [-18, 6, 0], move: 'rock', size: 0.98 },
  { id: 'endeavor', name: 'Endeavor AI', shape: logo('endeavor'), window: 'about', section: 'Endeavor AI', ...WORK, start: 40, pose: [-18, 6, 0], move: 'rock', size: 0.9 },
  { id: 'ibm', name: 'IBM', shape: logo('ibm'), window: 'about', section: 'IBM', ...WORK, start: 130, pose: [-12, 4, 0], move: 'rock', size: 1.3 },
  { id: 'azuki', name: 'Azuki', shape: logo('azuki'), window: 'about', section: 'Chiru Labs (Azuki)', ...WORK, start: 220, pose: [-18, 6, 0], move: 'rock', size: 0.82 },

  { id: 'projects', name: 'Projects', shape: mesh('floppy'), window: 'projects', ...MIDDLE, start: 61, pose: [-24, 10, 7], move: 'rock', size: 0.96 },
  { id: 'art', name: 'Art', shape: mesh('shoe'), window: 'fun', section: 'Art', ...MIDDLE, start: 181, pose: [-28, 18, 4], move: 'rock', size: 1.06 },
  { id: 'volleyball', name: 'Volleyball', shape: mesh('volleyball'), window: 'fun', section: 'Volleyball', ...MIDDLE, start: 301, pose: [20, 20, 12], move: 'spin', size: 0.98 },

  { id: 'gym', name: 'Gym', shape: mesh('barbell'), window: 'fun', section: 'Gym', ...FAR, start: 262, pose: [12, 14, 12], move: 'rock', size: 1.06 },
  { id: 'asteroids', name: 'Asteroids', shape: mesh('asteroid'), window: 'asteroids', ...FAR, start: 22, pose: [0, 0, 18], move: 'spin', size: 0.96 },
  { id: 'music', name: 'AndyMusic', shape: mesh('note'), window: 'music', ...FAR, start: 144, pose: [-26, 6, 0], move: 'rock', size: 0.98 },
];

const DEG = Math.PI / 180;
/** Period of the innermost orbit */
const INNER_PERIOD_MS = 64_000;
/** How far off the camera is, in scene units: smaller is more perspective */
export const CAM_DIST = 2800;

/* --- Orbits ----------------------------------------------------------------- */

export type BodyOrbit = { a: number; e: number; n: number; m0: number; toWorld: (x: number, y: number) => V3 };

export function bodyOrbit(body: OrbitBody, inner: number, outer: number): BodyOrbit {
  const { e } = body;
  // Periapsis clears the machine; apoapsis stays in the frame.
  const lo = inner / (1 - e);
  const hi = Math.max(lo, outer / (1 + e));
  const a = lo + (hi - lo) * body.out;
  const n = ((2 * Math.PI) / INNER_PERIOD_MS) * (inner / a) ** 1.5;
  const [cw, sw] = [Math.cos(body.peri * DEG), Math.sin(body.peri * DEG)];
  const [ci, si] = [Math.cos(body.inc * DEG), Math.sin(body.inc * DEG)];
  const [co, so] = [Math.cos(body.node * DEG), Math.sin(body.node * DEG)];
  // Perifocal → world, where the reference plane is xz and y is up
  const toWorld = (px: number, py: number): V3 => {
    const x1 = cw * px - sw * py;
    const y1 = sw * px + cw * py;
    const y2 = ci * y1;
    const z2 = si * y1;
    return [co * x1 - so * y2, z2, -(so * x1 + co * y2)];
  };
  return { a, e, n, m0: body.start * DEG, toWorld };
}

export function orbitPosition(o: BodyOrbit, clock: number): V3 {
  const E = solveKepler(o.m0 + o.n * clock, o.e);
  return o.toWorld(o.a * (Math.cos(E) - o.e), o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E));
}

/** `count` points around the whole orbit, as x/y/z triplets */
export function orbitTrack(o: BodyOrbit, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const E = (i / count) * 2 * Math.PI;
    out.push(...o.toWorld(o.a * (Math.cos(E) - o.e), o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E)));
  }
  return out;
}

/* --- Rotation --------------------------------------------------------------- */

export function mul(a: M3, b: M3): M3 {
  const row = (r: V3): V3 => [
    r[0] * b[0][0] + r[1] * b[1][0] + r[2] * b[2][0],
    r[0] * b[0][1] + r[1] * b[1][1] + r[2] * b[2][1],
    r[0] * b[0][2] + r[1] * b[1][2] + r[2] * b[2][2],
  ];
  return [row(a[0]), row(a[1]), row(a[2])];
}

export function apply(m: M3, v: V3): V3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

const rotX = (a: number): M3 => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const rotY = (a: number): M3 => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const rotZ = (a: number): M3 => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];

/** The view: turned about the machine, then tipped toward the viewer */
export const viewRotation = (yaw: number, pitch: number): M3 => mul(rotX(pitch), rotY(yaw));

/** How a body is turned at `clock` (its own attitude: it doesn't turn with
    the view, so it always shows a good side) */
export function bodyAttitude(body: OrbitBody, clock: number): M3 {
  const [yaw, pitch, roll] = body.pose.map((d) => d * DEG);
  // The period varies with the start angle, so no two move in step.
  const w = (2 * Math.PI) / (9000 + body.start * 12);
  const turn = body.move === 'spin' ? clock * w * 0.55 : 0.42 * Math.sin(clock * w + body.start);
  const nod = body.move === 'rock' ? 0.12 * Math.sin(clock * w * 0.7 + body.start * 2) : 0;
  return mul(rotZ(roll), mul(rotX(pitch + nod), rotY(yaw + turn)));
}

export const IDENTITY: M3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/* --- Falling in --------------------------------------------------------------- */

/** How far the things farthest out lag the ones closest in */
const STAGGER = 0.28;
/** Turns made on the way in: closest, and farthest */
const TURNS = [3.2, 1.9] as const;
/** How far the plane of the orbits has tipped up by then (radians): not quite
    face-on, so the whole whirl fits in the frame */
const FACING = 1.02;

/** How far along its own fall a body is (0–1), when the whole fall is at `s` */
export function fall(body: OrbitBody, s: number): number {
  return Math.min(1, Math.max(0, s * (1 + STAGGER) - STAGGER * body.out));
}

/** Where a body is (view space) with the fall at `s`: 0 in its orbit, 1 gone
    into the glass, `mouth` above the machine's middle. */
export function spiralPosition(
  body: OrbitBody,
  orbit: BodyOrbit,
  clock: number,
  yaw: number,
  pitch: number,
  s: number,
  mouth: number,
): V3 {
  const p = orbitPosition(orbit, clock);
  const t = fall(body, s);
  if (t <= 0) return apply(viewRotation(yaw, pitch), p);
  // Slow to leave its orbit, quick at the end; and turning faster all the way
  const radius = 1 - t ** 1.35;
  const turns = TURNS[0] + (TURNS[1] - TURNS[0]) * body.out;
  const swirl = 2 * Math.PI * turns * t ** 2;
  const x = Math.min(1, t / 0.5);
  const tip = x * x * (3 - 2 * x);
  const v = apply(viewRotation(yaw + swirl, pitch + (FACING - pitch) * tip), p);
  return [
    v[0] * radius,
    v[1] * radius + mouth * tip,
    // Brought round to the front, so nothing winds in through the case
    v[2] * radius * (1 - tip) + (150 + 24 * body.out) * tip,
  ];
}

/* --- Projection --------------------------------------------------------------- */

export type OrbitCamera = {
  /** CSS px per scene unit at the machine's depth */
  k: number;
  /** Where the machine's middle is on screen, CSS px */
  cx: number;
  cy: number;
};

export function orbitCamera(pose: CameraPose, layout: StartupLayout): OrbitCamera {
  const k = layout.pxPerUnit * Math.exp(pose.logScale);
  const glass = screenCentre(pose, layout);
  return { k, cx: glass.x, cy: glass.y + layout.orbit.bodyDrop * k };
}

/** View-space point (y up, +z toward the viewer) → CSS px, and the scale there */
export function project(p: V3, cam: OrbitCamera): { x: number; y: number; k: number } {
  const k = (cam.k * CAM_DIST) / Math.max(200, CAM_DIST - p[2]);
  return { x: cam.cx + p[0] * k, y: cam.cy - p[1] * k, k };
}
