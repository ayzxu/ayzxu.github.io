/* craterGround — the ground, less what's been knocked out of it (craters.ts):
   told to a material that's laid on it, it isn't drawn where there's a hole. */

import type * as THREE from 'three';
import { HOLES, MOST } from './holes';

export function holed<M extends THREE.Material>(material: M): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uHoles = HOLES.n;
    shader.uniforms.uHoleAt = HOLES.at;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHoleAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHoleAt = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vHoleAt;\nuniform int uHoles;\nuniform vec4 uHoleAt[${MOST}];`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        for (int i = 0; i < uHoles; i++) {
          vec2 off = vHoleAt - uHoleAt[i].xy;
          if (dot(off, off) < uHoleAt[i].z * uHoleAt[i].z) discard;
        }`,
      );
  };
  material.customProgramCacheKey = () => `${key.call(material)}-holed`;
  material.needsUpdate = true;
  return material;
}
