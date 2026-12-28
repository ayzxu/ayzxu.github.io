/* lightsOut — a lamp that isn't lit costs nothing.

   Street lamps and the like are always there, dark by day: a light more or fewer
   has every material in the scene made again, and that's a stop you'd see. But three.js
   does a light's sums for every pixel there is whether there's any light from it or not, and
   four lamps that were off were a fifteenth of a frame. It works out how
   bright each is first, though; so here, if that comes to nothing (off, or too far
   away to reach), the rest is left undone. The picture's the same to the last pixel. */

import * as THREE from 'three';

const SUMS = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/** The shader as three.js has it, with that in the loops over the lamps and the spotlights (the sun's always out) */
export function skipDark(chunk: string): string {
  return ['getPointLightInfo(', 'getSpotLightInfo('].reduce((text, info) => {
    const from = text.indexOf(info);
    const at = from < 0 ? -1 : text.indexOf(SUMS, from);
    return at < 0 ? text : `${text.slice(0, at)}if ( directLight.visible ) { ${SUMS} }${text.slice(at + SUMS.length)}`;
  }, chunk);
}

THREE.ShaderChunk.lights_fragment_begin = skipDark(THREE.ShaderChunk.lights_fragment_begin);
