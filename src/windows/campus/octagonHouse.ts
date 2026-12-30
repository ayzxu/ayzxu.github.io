/* octagonHouse — the house lights. A fight's a show: when one's on, whatever the time of day is, everything outside the cage
   goes dark, and what's in it is under one hard lamp from the rig overhead, with a red one and a blue one behind the two of
   them (octagonSkin.ts draws those on them). What's past the fence is only just there; the campus isn't there at all.

   CampusScene.tsx's Atmosphere calls this last, after it's set everything as the hour has it. */

import * as THREE from 'three';
import { CAGE } from './octagon';
import { fight } from './octagonState';

/** How dark the house is, 0 … 1: eased down as a fight starts, and back up after */
export const house = { dark: 0 };
/** …for whatever's drawn by it (the two of them: octagonSkin.ts) */
export const HOUSE = { uHouse: { value: 0 } };

/** The lamp: where it's from (over them, and a bit from the side the picture's taken from), what colour, how bright */
/** (how high, to how far toward whoever's looking, and off to their right: it's always their faces it's on, wherever they're seen from) */
const LAMP = { up: 0.86, toward: 0.44, aside: 0.26 };
const lamp = new THREE.Vector3();
const LAMP_WHITE = new THREE.Color('#fff0dc');
const LAMP_BRIGHT = 3.1;
/** What there is besides: next to nothing, and cold */
const AIR_SKY = new THREE.Color('#2b3c70');
const AIR_GROUND = new THREE.Color('#1c1016');
const AIR = 0.5;
/** The dark itself, and how far past the middle of the cage anything's still to be seen at all (m) */
const DARK = new THREE.Color('#020308');
const SEEN = [3.2, 21] as const;
const EXPOSURE = 1.05;

const from = new THREE.Vector3();

/** On by dt: how dark it is by now */
export function stepHouse(dt: number, modern: boolean): number {
  const to = fight.on && modern ? 1 : 0;
  // (down quickly, and up again slowly)
  house.dark += (to - house.dark) * (1 - Math.exp(-dt * (to ? 2.6 : 1.5)));
  if (Math.abs(to - house.dark) < 0.002) house.dark = to;
  HOUSE.uHouse.value = house.dark;
  return house.dark;
}

type Lights = {
  sun: THREE.DirectionalLight | null;
  hemi: THREE.HemisphereLight | null;
  fog: THREE.Fog | null;
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** what the sun's shadows are round */
  focus: THREE.Vector3;
  /** the brightness everything's shown at (the setting) */
  bright: number;
};

/** Everything that lights the world, taken over by as much as the house is dark */
export function houseLights({ sun, hemi, fog, gl, scene, camera, focus, bright }: Lights) {
  const k = house.dark;
  if (k <= 0) return;
  if (sun) {
    const [cx, cz] = [camera.position.x - CAGE.x, camera.position.z - CAGE.z];
    const far = Math.hypot(cx, cz) || 1;
    lamp.set((cx * LAMP.toward + cz * LAMP.aside) / far, LAMP.up, (cz * LAMP.toward - cx * LAMP.aside) / far).normalize();
    from.copy(sun.position).sub(focus).normalize().lerp(lamp, k).normalize();
    sun.position.copy(focus).addScaledVector(from, 700);
    sun.color.lerp(LAMP_WHITE, k);
    sun.intensity += (LAMP_BRIGHT - sun.intensity) * k;
  }
  if (hemi) {
    hemi.color.lerp(AIR_SKY, k);
    hemi.groundColor.lerp(AIR_GROUND, k);
    hemi.intensity += (AIR - hemi.intensity) * k;
  }
  if (fog) {
    // (from wherever it's looked at from: the cage is always in it, and what's behind the cage isn't)
    const far = Math.hypot(camera.position.x - CAGE.x, camera.position.z - CAGE.z);
    fog.color.lerp(DARK, k);
    fog.near += (far + SEEN[0] - fog.near) * k;
    fog.far += (far + SEEN[1] - fog.far) * k;
  }
  gl.toneMappingExposure += (EXPOSURE * bright - gl.toneMappingExposure) * k;
  scene.environmentIntensity *= 1 - 0.85 * k;
}
