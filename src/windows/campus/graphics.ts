/* graphics — the campus's own settings (how hard to push the graphics
   card, the time of day, where the camera sits; kept in localStorage so a
   return visit looks the same), and the light for each time of day: where
   the sun or the moon is, the colour of its light and of the sky, the haze,
   the exposure, and how dark it is, which turns on the windows, the street
   lamps and the stars. Pittsburgh in early autumn, more or less. */

import { useSyncExternalStore } from 'react';
import * as THREE from 'three';

export type Quality = 'balanced' | 'high' | 'ultra';
export type TimeOfDay = 'morning' | 'afternoon' | 'golden' | 'night';
export type View = 'behind' | 'eyes';

export type CampusGraphics = { quality: Quality; time: TimeOfDay; view: View };

export type QualitySpec = {
  /** device-pixel-ratio range for the canvas */
  dpr: [number, number];
  /** ambient occlusion, and the fraction of full resolution it runs at */
  ao: number;
  /** multisampling on the main render */
  msaa: number;
  /** blades of grass around the walker */
  grass: number;
  /** shadow map size, and how many metres either side of the walker it covers */
  shadow: number;
  shadowSpan: number;
};

export const QUALITY: Record<Quality, QualitySpec> = {
  balanced: { dpr: [1, 1], ao: 0, msaa: 2, grass: 30000, shadow: 2048, shadowSpan: 90 },
  high: { dpr: [1, 1.5], ao: 0.5, msaa: 4, grass: 80000, shadow: 2048, shadowSpan: 110 },
  ultra: { dpr: [1, 2], ao: 1, msaa: 4, grass: 160000, shadow: 4096, shadowSpan: 150 },
};

export const QUALITY_LABEL: Record<Quality, string> = { balanced: 'Balanced', high: 'High', ultra: 'Ultra' };
export const TIME_LABEL: Record<TimeOfDay, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  golden: 'Golden hour',
  night: 'Night',
};

const KEY = 'andyos-campus-v1';

function defaults(): CampusGraphics {
  const phone = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return { quality: phone ? 'balanced' : 'high', time: 'morning', view: 'behind' };
}

function load(): CampusGraphics {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CampusGraphics>;
    return {
      quality: saved.quality && saved.quality in QUALITY ? saved.quality : base.quality,
      time: saved.time && saved.time in TIME_LABEL ? saved.time : base.time,
      view: saved.view === 'eyes' || saved.view === 'behind' ? saved.view : base.view,
    };
  } catch {
    return base;
  }
}

let current = load();
const listeners = new Set<() => void>();

function getCampusGraphics(): CampusGraphics {
  return current;
}

export function setCampusGraphics(patch: Partial<CampusGraphics>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: keep it for this visit only */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCampusGraphics(): CampusGraphics {
  return useSyncExternalStore(subscribe, getCampusGraphics, getCampusGraphics);
}

/* --- Light for each time of day --------------------------------------------- */

export type Lighting = {
  /** unit vector toward the light that casts shadows (sun, or moon at night) */
  light: THREE.Vector3;
  lightColor: THREE.Color;
  lightIntensity: number;
  /** the sun as the sky shader draws it (below the horizon at night) */
  skySun: THREE.Vector3;
  turbidity: number;
  rayleigh: number;
  mie: number;
  mieG: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  envIntensity: number;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
  exposure: number;
  /** 0 in daylight, 1 at night */
  night: number;
  /** bloom strength, and the HDR brightness where it starts */
  bloom: number;
  bloomThreshold: number;
  /** cloud cover in the sky shader, 0…1 */
  clouds: number;
};

/** Direction toward a body at an azimuth (degrees clockwise from north) and
    an elevation above the horizon. North is −z, east is +x. */
function toward(azimuth: number, elevation: number): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(azimuth);
  const e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}

const c = (s: string) => new THREE.Color(s);

const TIMES: Record<TimeOfDay, () => Lighting> = {
  morning: () => ({
    light: toward(138, 22),
    lightColor: c('#ffd9ae'),
    lightIntensity: 3,
    skySun: toward(138, 22),
    turbidity: 5,
    rayleigh: 1.6,
    mie: 0.004,
    mieG: 0.8,
    hemiSky: c('#c4d6f2'),
    hemiGround: c('#5a5646'),
    hemiIntensity: 0.3,
    envIntensity: 0.14,
    fog: c('#d9dfe6'),
    fogNear: 260,
    fogFar: 2300,
    exposure: 0.68,
    night: 0,
    bloom: 0.16,
    bloomThreshold: 4.5,
    clouds: 0.38,
  }),
  afternoon: () => ({
    light: toward(172, 48),
    lightColor: c('#fff3e2'),
    lightIntensity: 3.4,
    skySun: toward(172, 48),
    turbidity: 4,
    rayleigh: 1.25,
    mie: 0.004,
    mieG: 0.82,
    hemiSky: c('#cfe0ff'),
    hemiGround: c('#605d4b'),
    hemiIntensity: 0.3,
    envIntensity: 0.13,
    fog: c('#c6d5e6'),
    fogNear: 380,
    fogFar: 2900,
    exposure: 0.66,
    night: 0,
    bloom: 0.12,
    bloomThreshold: 5,
    clouds: 0.46,
  }),
  golden: () => ({
    light: toward(258, 7),
    lightColor: c('#ffb070'),
    lightIntensity: 3.1,
    skySun: toward(258, 4),
    turbidity: 5,
    rayleigh: 2.2,
    mie: 0.0035,
    mieG: 0.78,
    hemiSky: c('#ffcfa3'),
    hemiGround: c('#4b3a33'),
    hemiIntensity: 0.45,
    envIntensity: 0.22,
    fog: c('#e7c3a1'),
    fogNear: 300,
    fogFar: 2300,
    exposure: 0.78,
    night: 0.18,
    bloom: 0.18,
    bloomThreshold: 4.5,
    clouds: 0.42,
  }),
  night: () => ({
    light: toward(150, 38),
    lightColor: c('#9db4ff'),
    lightIntensity: 0.55,
    skySun: toward(300, -14),
    turbidity: 2,
    rayleigh: 0.6,
    mie: 0.002,
    mieG: 0.8,
    hemiSky: c('#3d5590'),
    hemiGround: c('#1c1a22'),
    hemiIntensity: 0.9,
    envIntensity: 0.5,
    fog: c('#0b1224'),
    fogNear: 140,
    fogFar: 1500,
    exposure: 1.25,
    night: 1,
    bloom: 0.85,
    bloomThreshold: 0.8,
    clouds: 0.25,
  }),
};

export function lightingFor(time: TimeOfDay): Lighting {
  return TIMES[time]();
}

/** Ease one lighting toward another, in place: a share k (0…1) of the way */
export function easeLighting(from: Lighting, to: Lighting, k: number) {
  from.light.lerp(to.light, k).normalize();
  from.skySun.lerp(to.skySun, k).normalize();
  from.lightColor.lerp(to.lightColor, k);
  from.hemiSky.lerp(to.hemiSky, k);
  from.hemiGround.lerp(to.hemiGround, k);
  from.fog.lerp(to.fog, k);
  for (const key of [
    'lightIntensity',
    'turbidity',
    'rayleigh',
    'mie',
    'mieG',
    'hemiIntensity',
    'envIntensity',
    'fogNear',
    'fogFar',
    'exposure',
    'night',
    'bloom',
    'bloomThreshold',
    'clouds',
  ] as const) {
    from[key] += (to[key] - from[key]) * k;
  }
}
