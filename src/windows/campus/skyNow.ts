/* skyNow — what the night sky tells the rest of the campus: whether the
   Moon is up tonight, and the direction its light comes from (written by
   NightSky, read by the Atmosphere to point the moonlight's shadows). */

import * as THREE from 'three';

export const SKY_NOW = {
  /** the Moon is above the horizon and more than a thin crescent */
  moonUp: false,
  /** unit vector toward the Moon, raised so its shadows stay a sensible length */
  moonlight: new THREE.Vector3(0.4, 0.6, -0.5).normalize(),
};
