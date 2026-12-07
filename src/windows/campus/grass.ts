/* grass — the ground up close. A mask painted from the map at a metre a
   pixel says where lawn is (and where paths, plazas and buildings cut it),
   and where the woods are. The ground shader uses it for crisp lawn edges
   with a mottled colour, and the grass uses it to grow blades only on lawns:
   one instanced blade drawn tens of thousands of times in a tile that
   follows the camera, each blade fixed to its spot in the world, bent by
   the wind, faded out at the tile's edge. */

import * as THREE from 'three';
import { AREAS, BOUNDS, BUILDINGS, PATHS, terrainGrid } from './world';

/* --- The mask ------------------------------------------------------------- */

export type GroundMask = {
  texture: THREE.DataTexture;
  origin: THREE.Vector2;
  size: THREE.Vector2;
};

let mask: GroundMask | null = null;

/** R: blades may grow here · G: lawn colour · B: woods. Built once. */
export function groundMask(): GroundMask {
  if (mask) return mask;
  const w = Math.ceil(BOUNDS.maxX - BOUNDS.minX);
  const h = Math.ceil(BOUNDS.maxZ - BOUNDS.minZ);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.setTransform(1, 0, 0, 1, -BOUNDS.minX, -BOUNDS.minZ);

  const fillRing = (ring: [number, number][]) => {
    g.beginPath();
    ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.closePath();
    g.fill();
  };

  // lawns and fields light up red and green; woods blue
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgb(255,255,0)';
  for (const a of AREAS) if (a.k === 'grass' || a.k === 'field') fillRing(a.ring);
  g.fillStyle = 'rgb(0,0,255)';
  for (const a of AREAS) if (a.k === 'wood') fillRing(a.ring);

  // paths, plazas, car parks, water and buildings take the blades away
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = g.strokeStyle = 'rgb(0,255,255)';
  for (const a of AREAS) if (a.k === 'parking' || a.k === 'plaza' || a.k === 'water') fillRing(a.ring);
  for (const b of BUILDINGS) fillRing(b.ring);
  g.lineCap = g.lineJoin = 'round';
  for (const p of PATHS) {
    if (p.bridge) continue;
    g.lineWidth = p.w + 0.9;
    g.beginPath();
    p.line.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.stroke();
  }

  const pixels = g.getImageData(0, 0, w, h).data;
  const texture = new THREE.DataTexture(new Uint8Array(pixels), w, h, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  mask = { texture, origin: new THREE.Vector2(BOUNDS.minX, BOUNDS.minZ), size: new THREE.Vector2(w, h) };
  return mask;
}

let heights: THREE.DataTexture | null = null;

/** The terrain heights as a float texture, read with texelFetch */
function heightTexture(): THREE.DataTexture {
  if (heights) return heights;
  const t = terrainGrid();
  heights = new THREE.DataTexture(t.heights, t.cols, t.rows, THREE.RedFormat, THREE.FloatType);
  heights.magFilter = heights.minFilter = THREE.NearestFilter;
  heights.needsUpdate = true;
  return heights;
}

/* --- The ground ------------------------------------------------------------ */

const NOISE = /* glsl */ `
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float gFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * gNoise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
`;

export type GroundColours = { pavement: THREE.Color; lawn: THREE.Color; lawnDry: THREE.Color; woods: THREE.Color };

/** Teach a ground material to colour itself from the mask, with mottling
    so a lawn isn't a flat sheet of green */
export function patchGroundMaterial(material: THREE.MeshStandardMaterial, colours: GroundColours) {
  const m = groundMask();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMask = { value: m.texture };
    shader.uniforms.uMaskOrigin = { value: m.origin };
    shader.uniforms.uMaskSize = { value: m.size };
    shader.uniforms.uPave = { value: colours.pavement };
    shader.uniforms.uLawn = { value: colours.lawn };
    shader.uniforms.uLawnDry = { value: colours.lawnDry };
    shader.uniforms.uWoods = { value: colours.woods };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vGround;
        uniform sampler2D uMask;
        uniform vec2 uMaskOrigin;
        uniform vec2 uMaskSize;
        uniform vec3 uPave;
        uniform vec3 uLawn;
        uniform vec3 uLawnDry;
        uniform vec3 uWoods;
        ${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec4 groundMask = texture2D(uMask, (vGround - uMaskOrigin) / uMaskSize);
        float broad = gFbm(vGround * 0.045);
        float fine = gNoise(vGround * 0.9);
        vec3 lawn = mix(uLawn, uLawnDry, smoothstep(0.35, 0.8, broad)) * (0.9 + 0.18 * fine);
        vec3 pave = uPave * (0.93 + 0.12 * gNoise(vGround * 0.35));
        vec3 woods = uWoods * (0.8 + 0.35 * broad);
        vec3 ground = mix(pave, lawn, groundMask.g);
        ground = mix(ground, woods, groundMask.b * (1.0 - groundMask.g));
        diffuseColor.rgb = ground;`,
      );
  };
  material.customProgramCacheKey = () => 'campus-ground';
  material.needsUpdate = true;
}

/* --- The grass --------------------------------------------------------------- */

export type Grass = {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  /** call each frame with the time and the point the tile centres on */
  update(time: number, centreX: number, centreZ: number): void;
  dispose(): void;
};

/** About this many blades a square metre */
const DENSITY = 70;

export function createGrass(count: number, colours: { base: THREE.Color; tip: THREE.Color }): Grass {
  const tile = Math.sqrt(count / DENSITY);

  // one blade: a tapering strip in 4 segments, 0…1 tall, centred on x
  const levels = [0, 0.3, 0.58, 0.82, 1];
  const widths = [1, 0.86, 0.64, 0.36, 0];
  const pos: number[] = [];
  levels.forEach((y, i) => {
    if (widths[i] === 0) pos.push(0, y, 0);
    else pos.push(-0.5 * widths[i], y, 0, 0.5 * widths[i], y, 0);
  });
  const index: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  index.push(6, 7, 8);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(index);
  const seeds = new Float32Array(count * 4);
  let s = 1234567;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = rand();
    seeds[i * 4 + 1] = rand();
    seeds[i * 4 + 2] = 0.09 + rand() * rand() * 0.2; // height, mostly short
    seeds[i * 4 + 3] = rand();
  }
  geometry.setAttribute('aBlade', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;

  const m = groundMask();
  const t = terrainGrid();
  const uniforms = {
    uTime: { value: 0 },
    uCentre: { value: new THREE.Vector2() },
    uTile: { value: tile },
    uMask: { value: m.texture },
    uMaskOrigin: { value: m.origin },
    uMaskSize: { value: m.size },
    uHeights: { value: heightTexture() },
    uGridOrigin: { value: new THREE.Vector2(t.x0, t.z0) },
    uGridCell: { value: t.cell },
    uGridSize: { value: new THREE.Vector2(t.cols, t.rows) },
    uBase: { value: colours.base },
    uTip: { value: colours.tip },
  };

  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aBlade;
        uniform float uTime;
        uniform vec2 uCentre;
        uniform float uTile;
        uniform sampler2D uMask;
        uniform vec2 uMaskOrigin;
        uniform vec2 uMaskSize;
        uniform sampler2D uHeights;
        uniform vec2 uGridOrigin;
        uniform float uGridCell;
        uniform vec2 uGridSize;
        varying float vTip;
        varying float vTone;
        float groundHeight(vec2 p) {
          vec2 g = (p - uGridOrigin) / uGridCell;
          vec2 c = clamp(floor(g), vec2(0.0), uGridSize - 2.0);
          vec2 f = clamp(g - c, 0.0, 1.0);
          ivec2 i = ivec2(c);
          float a = texelFetch(uHeights, i, 0).r;
          float b = texelFetch(uHeights, i + ivec2(1, 0), 0).r;
          float d = texelFetch(uHeights, i + ivec2(0, 1), 0).r;
          float e = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
          return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
        }`,
      )
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace(
        '#include <begin_vertex>',
        `vec2 spot = uCentre + (fract(aBlade.xy - uCentre / uTile) - 0.5) * uTile;
        vec4 here = texture2D(uMask, (spot - uMaskOrigin) / uMaskSize);
        float away = length(spot - uCentre);
        float grow = smoothstep(0.45, 0.75, here.r) * smoothstep(uTile * 0.5, uTile * 0.18, away);
        float tall = aBlade.z * grow;
        float turn = aBlade.w * 6.2831853;
        vec3 blade = vec3(position.x * (0.028 + 0.02 * fract(aBlade.w * 7.13)), position.y * tall, 0.0);
        vec3 transformed = vec3(blade.x * cos(turn), blade.y, blade.x * sin(turn));
        float gust = sin(uTime * 1.6 + spot.x * 0.21 + spot.y * 0.13) * 0.6 + sin(uTime * 3.1 + spot.x * 0.83 - spot.y * 0.41) * 0.25;
        float bend = (0.32 + 0.28 * gust) * position.y * position.y * tall;
        transformed.xz += vec2(0.83, 0.45) * bend + vec2(cos(turn * 3.0), sin(turn * 3.0)) * 0.12 * tall * position.y;
        transformed.y -= bend * 0.35;
        transformed += vec3(spot.x, groundHeight(spot) + 0.015, spot.y);
        vTip = position.y;
        vTone = fract(aBlade.w * 13.7);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uBase;
        uniform vec3 uTip;
        varying float vTip;
        varying float vTone;`,
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( mix(uBase, uTip, vTip) * (0.86 + 0.24 * vTone), opacity );',
      );
  };
  material.customProgramCacheKey = () => 'campus-grass';

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.userData.noAO = true;

  return {
    mesh,
    update(time, cx, cz) {
      uniforms.uTime.value = time;
      uniforms.uCentre.value.set(cx, cz);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
