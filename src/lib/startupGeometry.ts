/* Geometry of the startup hardware scenes and the one camera that films them.

   Each scene is an SVG with a "screen glass" rect. Inside the glass sits the
   raster: the lit picture, which is the live desktop itself, drawn at the
   viewport's aspect ratio and shrunk to fit inside the glass (the dark border
   around it is the CRT's unlit margin). The camera pivots on the glass
   centre; when it has pushed in far enough that the raster is exactly the
   viewport, the desktop is at 1:1 and the intro can let go of it without a
   single pixel changing.

   The glass must stay centred horizontally (x + w/2 === viewW/2) so the camera
   only ever needs a vertical shift. */

import type { Viewport } from './windowBounds';
import type { Tether } from './tether';

export type DeviceGeometry = {
  viewW: number;
  viewH: number;
  glass: { x: number; y: number; w: number; h: number };
  /** The machine's outline, for framing it from a distance */
  body: { x: number; y: number; w: number; h: number };
  /** Unlit margin between the glass edge and the raster, in scene units */
  rasterInset: number;
  /** A tube that switches on and off as a line (Mac), or a backlight that
      simply fades (iPhone) */
  crt: boolean;
  /** The cable hanging from the machine */
  tether: Tether;
};

export const MAC_GEOMETRY: DeviceGeometry = {
  viewW: 620,
  viewH: 650,
  glass: { x: 160, y: 91, w: 300, h: 204 },
  body: { x: 103, y: 38, w: 414, h: 524 },
  rasterInset: 9,
  crt: true,
  // The coiled keyboard cord, from the RJ-11 port on the front of the base.
  tether: {
    port: { x: 466.5, y: 555 },
    drop: 40,
    sag: { x: 498, y: 668 },
    end: { x: 700, y: 790 },
    coil: { radius: 4.2, pitch: 6.4 },
    lead: 9,
  },
};

export const IPHONE_GEOMETRY: DeviceGeometry = {
  viewW: 400,
  viewH: 650,
  glass: { x: 89, y: 79, w: 222, h: 394 },
  body: { x: 46, y: 17, w: 319, h: 560 },
  rasterInset: 2,
  crt: false,
  // A charging cable from the port on its bottom edge.
  tether: {
    port: { x: 199, y: 545 },
    drop: 34,
    sag: { x: 186, y: 640 },
    end: { x: 40, y: 790 },
    coil: { radius: 0, pitch: 1 },
    lead: 0,
  },
};

export type StartupLayout = {
  /** Scene height as a fraction of the viewport height */
  svgVh: number;
  /** Glass-centre Y as a percentage of the scene: the camera's pivot */
  originYPct: number;
  /** Glass-centre Y in viewport px, with the camera at rest */
  glassCenterY: number;
  /** Raster width ÷ viewport width, with the camera at rest */
  rasterScale: number;
  /** Viewport px per scene unit, with the camera at rest */
  pxPerUnit: number;
  /** Vertical shift (px) that brings the glass centre to the viewport centre */
  landLift: number;
  /** How the machine is framed, and how much room its orbits have, when the
      camera stands back */
  orbit: OrbitLayout;
  vw: number;
  vh: number;
};

export type OrbitLayout = {
  /** The camera, standing back */
  pose: CameraPose;
  /** From the glass centre down to the machine's middle, in scene units */
  bodyDrop: number;
  /** Radii of the nearest and farthest orbits, and of the things on them */
  inner: number;
  outer: number;
  size: number;
  /** How far the orbits are tipped toward the viewer (radians): whatever
      fills the frame top to bottom */
  pitch: number;
  /** CSS px per dither cell: finer on small screens, where things are small */
  cell: number;
};

/** Share of the frame the machine takes up when the camera stands back */
const ORBIT_MACHINE = { h: 0.39, w: 0.215 };
/** Where the machine's middle sits, as a share of the frame's height: a little
    high, leaving room below for the near side of the orbits */
const ORBIT_CENTRE = 0.46;
/** Clear space kept at the sides and the bottom (px) */
const ORBIT_MARGIN = { x: 150, y: 48 };

function orbitLayout(
  device: DeviceGeometry,
  { w, h }: Viewport,
  pxPerUnit: number,
  glassCenterY: number,
): OrbitLayout {
  const { glass, body } = device;
  const k = Math.min((h * ORBIT_MACHINE.h) / body.h, (w * ORBIT_MACHINE.w) / body.w);
  const bodyDrop = body.y + body.h / 2 - (glass.y + glass.h / 2);
  const centreY = h * ORBIT_CENTRE;

  const size = Math.max(88, 27 / k);
  const inner = body.w / 2 + size * 1.3;
  const roomX = Math.max(w / 2 - ORBIT_MARGIN.x, w * 0.43) / k;
  const outer = Math.min(960, Math.max(inner * 1.3, roomX));
  // The near side is magnified by perspective; tip the orbits until it just
  // reaches the bottom margin.
  const roomY = (h - centreY - ORBIT_MARGIN.y) / k / 1.35 - size;
  const pitch = Math.asin(Math.min(0.9, Math.max(0.24, roomY / outer)));

  return {
    pose: {
      logScale: Math.log(k / pxPerUnit),
      lift: 0,
      pan: (centreY - bodyDrop * k - glassCenterY) / h,
    },
    bodyDrop,
    inner,
    outer,
    size,
    pitch,
    cell: Math.min(w, h) < 600 ? 1 : 2,
  };
}

export function computeStartupLayout(
  device: DeviceGeometry,
  { w, h }: Viewport,
): StartupLayout {
  // The scene is sized by height, so on portrait screens cap the height to
  // keep its width within ~94% of the viewport.
  const aspect = device.viewW / device.viewH;
  const svgVh = Math.min(w < 480 ? 0.85 : 0.9, (0.94 * w) / (h * aspect));

  const { glass, rasterInset } = device;
  const originY = (glass.y + glass.h / 2) / device.viewH;
  const svgH = svgVh * h;
  const pxPerUnit = svgH / device.viewH;

  // The biggest viewport-shaped rect inside the glass, less its margin.
  const room = {
    w: (glass.w - rasterInset * 2) * pxPerUnit,
    h: (glass.h - rasterInset * 2) * pxPerUnit,
  };
  const rasterW = Math.min(room.w, room.h * (w / h));
  const glassCenterY = (h - svgH) / 2 + originY * svgH;

  return {
    svgVh,
    originYPct: originY * 100,
    glassCenterY,
    rasterScale: rasterW / w,
    pxPerUnit,
    landLift: h / 2 - glassCenterY,
    orbit: orbitLayout(device, { w, h }, pxPerUnit, glassCenterY),
    vw: w,
    vh: h,
  };
}

/** Where the camera is: a zoom (as a natural log, so equal steps read as an
    equal closing speed), how far the glass centre has been lifted toward the
    viewport centre (0 = at rest, 1 = landed), and any shift down from there
    (share of the viewport's height). */
export type CameraPose = { logScale: number; lift: number; pan?: number };

/** Where the glass centre is on screen, before the machine's float (px) */
export function screenCentre(
  pose: CameraPose,
  layout: StartupLayout,
): { x: number; y: number } {
  return {
    x: layout.vw / 2,
    y: layout.glassCenterY + pose.lift * layout.landLift + (pose.pan ?? 0) * layout.vh,
  };
}

/** How the machine floats: its height above its resting place (scene units,
    up is positive) and its roll about the glass centre (degrees). */
export type Hover = { rise: number; roll: number };

export const STILL: Hover = { rise: 0, roll: 0 };

/** CSS transform (in the scene's own px, origin at the glass centre) that
    floats the machine inside the camera's frame */
export function hoverTransform(hover: Hover, layout: StartupLayout): string {
  return `translate(0, ${(-hover.rise * layout.pxPerUnit).toFixed(3)}px) rotate(${hover.roll.toFixed(4)}deg)`;
}

/** Where a point on the machine (scene units, at rest) is, once floated */
export function hoverPoint(
  p: { x: number; y: number },
  hover: Hover,
  device: DeviceGeometry,
): { x: number; y: number } {
  const cx = device.glass.x + device.glass.w / 2;
  const cy = device.glass.y + device.glass.h / 2;
  const a = (hover.roll * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return {
    x: cx + dx * Math.cos(a) - dy * Math.sin(a),
    y: cy + dx * Math.sin(a) + dy * Math.cos(a) - hover.rise,
  };
}

/** The zoom at which the raster exactly fills the viewport */
export function landedLogScale(layout: StartupLayout): number {
  return -Math.log(layout.rasterScale);
}

/** CSS transform for the scene, which pivots on the glass centre */
export function stageTransform(pose: CameraPose, layout: StartupLayout): string {
  const s = Math.exp(pose.logScale);
  const ty = screenCentre(pose, layout).y - layout.glassCenterY;
  return `translate(0, ${ty.toFixed(2)}px) scale(${s.toFixed(5)})`;
}

/** The raster's on-screen scale: 1 means the desktop is at exactly 1:1 */
export function rasterZoom(pose: CameraPose, layout: StartupLayout): number {
  return Math.exp(pose.logScale) * layout.rasterScale;
}

/** CSS transform (origin 0 0) that carries a viewport-sized layer onto the
    raster under the given camera, riding the machine's float, and optionally
    squashed about its centre the way a tube collapses when it switches off.
    Exactly `none` once landed (by then the float has died away). */
export function rasterTransform(
  pose: CameraPose,
  layout: StartupLayout,
  hover: Hover = STILL,
  squash: { x: number; y: number } = { x: 1, y: 1 },
): string {
  const z = rasterZoom(pose, layout);
  const s = Math.exp(pose.logScale);
  const squashed = squash.x !== 1 || squash.y !== 1;
  const floating = Math.abs(hover.rise) > 1e-4 || Math.abs(hover.roll) > 1e-5;
  if (Math.abs(z - 1) < 1e-4 && Math.abs(pose.lift - 1) < 1e-4 && !squashed && !floating) {
    return 'none';
  }
  const { vw, vh } = layout;
  // The glass centre on screen: camera lift, plus the float carried through
  // the camera's zoom. The roll pivots on it.
  const centre = screenCentre(pose, layout);
  const cx = centre.x;
  const cy = centre.y - hover.rise * layout.pxPerUnit * s;
  let t = `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px)`;
  if (floating) t += ` rotate(${hover.roll.toFixed(4)}deg)`;
  t += ` scale(${z.toFixed(5)})`;
  if (squashed) t += ` scale(${squash.x.toFixed(4)}, ${squash.y.toFixed(4)})`;
  t += ` translate(${(-vw / 2).toFixed(2)}px, ${(-vh / 2).toFixed(2)}px)`;
  return t;
}
