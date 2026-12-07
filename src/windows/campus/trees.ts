/* trees — what the campus trees are made of. Each crown is a sphere pushed
   in and out by noise into lumps of foliage, darker underneath and in its
   hollows (a cheap stand-in for light not getting in); there are three
   shapes, so a row of trees doesn't look stamped. Trunks fork into a few
   limbs that disappear into the crown. A shader patch sways the crowns. */

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Smooth 3D value noise, enough for lumps */
function noise3(x: number, y: number, z: number, seed: number): number {
  const h = (i: number, j: number, k: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + seed * 13.3) * 43758.5453;
    return n - Math.floor(n);
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

export type CrownShape = { seed: number; scale: [number, number, number] };

export const CROWN_SHAPES: CrownShape[] = [
  { seed: 1, scale: [1, 0.92, 1] }, // round
  { seed: 2, scale: [0.82, 1.18, 0.82] }, // tall
  { seed: 3, scale: [1.2, 0.78, 1.15] }, // spreading
];

/** A unit-ish crown, centred on the origin, with vertex colours for shading */
export function crownGeometry(shape: CrownShape): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const colour = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const big = noise3(v.x * 1.6 + 5, v.y * 1.6, v.z * 1.6, shape.seed);
    const small = noise3(v.x * 4.2, v.y * 4.2 + 3, v.z * 4.2, shape.seed + 7);
    const r = 0.78 + 0.32 * big + 0.12 * small;
    // flatter underneath, as a crown is
    const y = v.y < 0 ? v.y * 0.72 : v.y;
    pos.setXYZ(i, v.x * r * shape.scale[0], y * r * shape.scale[1], v.z * r * shape.scale[2]);
    const shade = THREE.MathUtils.clamp(0.55 + 0.32 * (v.y * 0.5 + 0.5) + 0.35 * (r - 0.95), 0.35, 1.05);
    colour[i * 3] = colour[i * 3 + 1] = colour[i * 3 + 2] = shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.computeVertexNormals();
  return g;
}

/** A trunk 1 unit of scale tall to the crown, forking into three limbs */
export function trunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.15, 0.27, 3.6, 8, 1);
  trunk.translate(0, 1.8, 0);
  parts.push(trunk);
  for (const [a, lean] of [
    [0.3, 0.55],
    [2.4, 0.5],
    [4.3, 0.62],
  ]) {
    const limb = new THREE.CylinderGeometry(0.06, 0.12, 2.2, 6, 1);
    limb.translate(0, 1.1, 0);
    limb.rotateZ(lean);
    limb.rotateY(a);
    limb.translate(0, 3.1, 0);
    parts.push(limb);
  }
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/** Leaf colours: mostly summer-into-autumn greens, a few trees turning */
export const LEAF_MODERN = ['#5f8f3a', '#4f7f31', '#6e9a45', '#587f36', '#7a9d3f', '#c58a2a', '#b35a24', '#d2a43a'];
export const LEAF_TURNING_FROM = 5; // indices from here are the turning trees

/** Sway a material's vertices with the wind, more the higher they are.
    `time` is shared and updated by the caller. */
export function windPatch(material: THREE.Material, time: { value: number }, amount: number, key: string) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 rootPos = instanceMatrix[3].xyz;
        #else
          vec3 rootPos = vec3(0.0);
        #endif
        float sway = sin(uWindTime * 1.15 + rootPos.x * 0.07 + rootPos.z * 0.05) * 0.6
                   + sin(uWindTime * 2.3 + rootPos.z * 0.11) * 0.3;
        float lift = max(0.0, transformed.y + 1.0);
        transformed.x += sway * ${amount.toFixed(3)} * lift;
        transformed.z += cos(uWindTime * 1.7 + rootPos.x * 0.09) * ${(amount * 0.6).toFixed(3)} * lift;`,
      );
  };
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
}
