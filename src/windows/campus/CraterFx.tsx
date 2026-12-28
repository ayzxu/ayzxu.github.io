/* CraterFx — somebody put into the ground (craters.ts), seen: the dish of
   broken earth where they went in, with its edge thrown up and cracks running out from
   it; clods and a ring of dust as it's made; and the bits that were left lying round it. */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { shake } from './blasts';
import { Burning } from './burning';
import { CRACKS, FILLS, clearCraters, craters, dentAt, openOf, stepCraters, type Crater } from './craters';
import { Flakes, litBy } from './flakes';
import { MOST } from './holes';
import type { Lighting } from './graphics';
import { SNOW } from './materials';
import { sim } from './sim';
import { bareFloorAt, floorAt } from './world';
import { sendOnly } from './sendOnly';

/** Its mesh: rings, so many of its own widths out, and how many sides they've got */
const RINGS = [0, 0.16, 0.32, 0.47, 0.6, 0.72, 0.83, 0.92, 1, 1.08, 1.17, 1.28, 1.42, 1.6, 1.85, 2.1, CRACKS];
const SIDES = 44;
/** Bits lying about, for each */
const ROCKS = 15;

const EARTH = new THREE.Color('#4a3524');
const DRY = new THREE.Color('#7a5c3d');
const STONE = new THREE.Color('#8d8880');
const DARK = new THREE.Color('#4b4843');

function dish(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = RINGS.length * SIDES;
  const uv = new Float32Array(n * 2);
  RINGS.forEach((q, i) => {
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      uv.set([Math.cos(a) * q, Math.sin(a) * q], (i * SIDES + k) * 2);
    }
  });
  const index: number[] = [];
  for (let i = 0; i + 1 < RINGS.length; i++)
    for (let k = 0; k < SIDES; k++) {
      const [a, b] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES)];
      const [c, d] = [a + SIDES, b + SIDES];
      if (i) index.push(a, b, c);
      index.push(b, d, c);
    }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // (how much of its height is the dent's)
  g.setAttribute('aDip', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setIndex(index);
  return g;
}

/** Just round about a corner of it, out and across (in its own widths): halfway to the next */
const ROUND_ABOUT = [[0.07, 0], [-0.05, 0], [0, 0.09], [0, -0.09], [0.06, 0.08], [0.06, -0.08]] as const;

/** Laid over the ground as it is there now, with the dent in it */
function lay(g: THREE.BufferGeometry, c: Crater) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dip = g.getAttribute('aDip') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = c.x + uv.getX(i) * c.r;
    const z = c.z + uv.getY(i) * c.r;
    // (only cracks: over whatever it is, and not down the side of it)
    const ground = c.deep ? bareFloorAt : floorAt;
    let floor = ground(x, z, c.y + 0.6).y;
    // (where it's thrown up round the edge, over the highest there is of it till the next corner: down off a path in one go from
    // here to there, the edge of the path came up through it)
    const q = Math.hypot(uv.getX(i), uv.getY(i));
    if (c.deep && q > 0.9 && q < 1.5) {
      const [ux, uz] = [uv.getX(i) / q, uv.getY(i) / q];
      for (const [a, b] of ROUND_ABOUT) floor = Math.max(floor, ground(x + (ux * a - uz * b) * c.r, z + (uz * a + ux * b) * c.r, c.y + 0.6).y);
    }
    floor = Math.max(c.y - 0.8, Math.min(c.y + 0.8, floor));
    const d = c.deep ? dentAt(x, z, true) : 0;
    pos.setXYZ(i, x - c.x, floor + d + 0.012 - c.y, z - c.z);
    dip.setX(i, d);
  }
  pos.needsUpdate = dip.needsUpdate = true;
  g.computeVertexNormals();
}

type Uniforms = { uOpen: { value: number }; uSeed: { value: number }; uSoft: { value: number }; uDug: { value: number }; uSnow: { value: number }; uR: { value: number } };

function groundMaterial(u: Uniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, { uEarth: { value: EARTH }, uDry: { value: DRY }, uStone: { value: STONE }, uDark: { value: DARK }, uSnowColour: SNOW.colour });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDip;\nuniform float uOpen;\nvarying vec2 vQ;\nvarying float vDip;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;\nvDip = aDip * uOpen;\ntransformed.y -= aDip * (1.0 - uOpen);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vQ;
        varying float vDip;
        uniform float uOpen, uSeed, uSoft, uDug, uSnow, uR;
        uniform vec3 uEarth, uDry, uStone, uDark, uSnowColour;
        float cHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 w = f * f * (3.0 - 2.0 * f);
          return mix(mix(cHash(i), cHash(i + vec2(1, 0)), w.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), w.x), w.y);
        }
        /* cracks, out from the middle: so many of them, each its own way and its own length, and none of them straight */
        float cracked(vec2 q, float far, float many) {
          float a = atan(q.y, q.x) / 6.2831853 + 0.5;
          float wob = (cNoise(vec2(far * 5.0, uSeed * 91.0 + floor(a * many) * 3.7)) - 0.5) * 0.34;
          float c = a * many + wob * smoothstep(0.1, 0.9, far);
          float id = mod(floor(c), many);
          float at = 0.5 + 0.55 * (cHash(vec2(id, uSeed * 13.0)) - 0.5);
          float reach = 1.25 + 1.1 * cHash(vec2(id + 7.0, uSeed * 31.0));
          float off = abs(fract(c) - at) / many * 6.2831853 * far * uR;
          float wide = 0.034 * uR * (1.0 - smoothstep(0.5, reach, far));
          return 1.0 - smoothstep(wide * 0.55, wide + 0.004, off);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float far = length(vQ);
        vec2 p = vQ * uR;
        float lump = cNoise(p * 2.7 + uSeed * 40.0) * 0.6 + cNoise(p * 8.0) * 0.4;
        float fine = cNoise(p * 26.0);
        float crack = max(cracked(vQ, far, 11.0), cracked(vQ.yx, far * 1.15, 7.0));
        // thrown out over the edge, in tongues and then in bits
        // (the last of it goes as the ground closes over)
        float there = smoothstep(0.0, 0.3, uOpen);
        float thrown = uDug * (1.0 - smoothstep(1.02, 1.62, far + (lump - 0.5) * 0.75)) + (1.0 - uDug) * (1.0 - smoothstep(0.15, 0.75, far + (lump - 0.5) * 0.7)) * 0.62;
        thrown *= there;
        // (what's raised is all there: through a gap in it, low down, there was nothing to see but out under the bowl of it,
        // and through the bottom of the world. Its own edge, that is: the next one's sees to that one's)
        thrown = max(thrown, 1.1 * smoothstep(0.012, 0.04, vDip + (lump - 0.5) * 0.02) * (1.0 - step(1.36, far)));
        float inside = uDug * (1.0 - step(min(1.0, uOpen / 0.1), far));
        if (inside < 0.5 && fine * 0.85 + 0.1 > thrown && crack * there < 0.5) discard;
        vec3 earth = mix(uEarth, uDry, smoothstep(0.35, 0.8, lump) * 0.75 + 0.25 * smoothstep(0.7, 1.2, far));
        vec3 stone = mix(uDark, uStone, smoothstep(0.25, 0.75, lump));
        // (whatever's laid over it broken up round the edge, and earth in the bottom)
        vec3 made = mix(mix(stone, earth, uDug * (1.0 - smoothstep(0.35, 0.8, far + (lump - 0.5) * 0.4))), earth, uSoft);
        made *= 0.72 + 0.5 * fine;
        // darker down in it, where there's less of the sky
        made *= mix(1.0, 0.62, clamp(-vDip / (0.3 * uR), 0.0, 1.0));
        made = mix(made, uSnowColour, uSnow * smoothstep(0.85, 1.5, far) * smoothstep(0.35, 0.65, lump) * 0.8);
        diffuseColor.rgb = mix(made, vec3(0.012, 0.01, 0.008), crack * (1.0 - 0.35 * step(1.0, far)) * smoothstep(0.02, 0.2, far));`,
      );
  };
  m.customProgramCacheKey = () => 'campus-crater';
  return m;
}

type Rock = { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wx: number; wy: number; size: number; flat: number; rest: boolean; dark: number };

export function CraterFx({ light, still }: { light: React.RefObject<Lighting>; still: boolean }) {
  const { camera } = useThree();
  const fx = useMemo(() => {
    const root = new THREE.Group();
    const slots = Array.from({ length: MOST }, () => {
      const uniforms: Uniforms = { uOpen: { value: 0 }, uSeed: { value: 0 }, uSoft: { value: 1 }, uDug: { value: 1 }, uSnow: SNOW.amount, uR: { value: 1 } };
      const mesh = new THREE.Mesh(dish(), groundMaterial(uniforms));
      mesh.receiveShadow = true;
      mesh.visible = false;
      mesh.frustumCulled = false;
      root.add(mesh);
      return { mesh, uniforms, n: 0, rocks: [] as Rock[], soft: true };
    });
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, MOST * ROCKS);
    rocks.setColorAt(0, new THREE.Color(1, 1, 1));
    rocks.count = 0;
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    root.add(rocks);
    return {
      root,
      slots,
      rockGeo,
      rockMat,
      rocks,
      clods: new Flakes({ most: 900, falls: 13, drag: 0.5, wind: [0, 0, 0], flutter: 0 }, [0.075, 0.045, 0.024]),
      dust: new Burning(),
      o: new THREE.Object3D(),
      c: new THREE.Color(),
      lit: new THREE.Color(),
      shade: new THREE.Color(),
    };
  }, []);
  useEffect(
    () => () => {
      for (const s of fx.slots) {
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
      }
      fx.rockGeo.dispose();
      fx.rockMat.dispose();
      fx.rocks.dispose();
      fx.clods.dispose();
      fx.dust.dispose();
      clearCraters();
    },
    [fx],
  );

  useFrame((_, delta) => {
    const now = sim.time;
    const dt = sim.paused ? 0 : Math.min(delta, 0.05) * sim.rate;
    stepCraters(dt);
    // a new one: a slot nobody's got, or whoever's went
    for (const c of craters) {
      if (fx.slots.some((s) => s.n === c.n)) continue;
      const slot = fx.slots.find((s) => !craters.some((o) => o.n === s.n))!;
      slot.n = c.n;
      slot.soft = c.soft;
      slot.mesh.position.set(c.x, c.y, c.z);
      slot.uniforms.uSeed.value = c.seed;
      slot.uniforms.uSoft.value = +c.soft;
      slot.uniforms.uDug.value = +(c.deep > 0);
      slot.uniforms.uR.value = c.r;
      // (and any it's run into, now there's that in the side of them)
      for (const s of fx.slots) {
        const o = craters.find((q) => q.n === s.n);
        if (o && (o === c || Math.hypot(o.x - c.x, o.z - c.z) < (o.r + c.r) * 1.7)) lay(s.mesh.geometry, o);
      }
      const near = Math.max(0, 1 - Math.hypot(camera.position.x - c.x, camera.position.z - c.z) / 55);
      if (!still && !c.burnt) shake.k = Math.max(shake.k, Math.min(0.95, 0.2 + c.hard / 34) * near);
      slot.rocks = Array.from({ length: ROCKS }, (_, i) => {
        const a = (i / ROCKS) * Math.PI * 2 + Math.random() * 0.5;
        const v = (0.9 + Math.random() * 1.3) * Math.sqrt(c.r);
        const size = c.r * (0.03 + 0.075 * Math.random() ** 2);
        return { x: c.x + Math.cos(a) * c.r * 0.7, y: c.y + 0.1, z: c.z + Math.sin(a) * c.r * 0.7, vx: Math.cos(a) * v, vy: 2.2 + Math.random() * 3.2 + c.r * 0.6, vz: Math.sin(a) * v, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - 0.5) * 16, wy: (Math.random() - 0.5) * 16, size, flat: 0.45 + Math.random() * 0.4, rest: false, dark: Math.random() };
      });
      const far = Math.hypot(camera.position.x - c.x, camera.position.z - c.z);
      if (far > 160) continue;
      const tint = c.soft ? EARTH : DARK;
      // (one of a row of them, the beam going along: some of that each time)
      const much = c.burnt ? 0.4 : 1;
      for (let i = 0; i < (70 + 40 * c.r) * much; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() ** 0.5 * c.r * 0.9;
        const out = 0.6 + Math.random() * 2.6;
        fx.clods.emit(now, c.x + Math.cos(a) * r, c.y + 0.05, c.z + Math.sin(a) * r, Math.cos(a) * out * (0.6 + c.r * 0.35), 2.5 + Math.random() * (3 + 2.2 * c.r), Math.sin(a) * out * (0.6 + c.r * 0.35), 0.025 + 0.07 * Math.random() ** 2 * c.r, tint.r, tint.g, tint.b, 0.6 + 0.8 * Math.random());
      }
      const puff = (a: number, r: number, out: number, up: number, wide: number, life: number, thick: number) =>
        fx.dust.puff(now, { x: c.x + Math.cos(a) * r, y: c.y + 0.15, z: c.z + Math.sin(a) * r, vx: Math.cos(a) * out, vy: up, vz: Math.sin(a) * out, life, from: wide * 0.35, to: wide, shade: 0.62, thick, rise: 0.25, floor: c.y });
      // out along the ground all round, and up from the middle
      for (let i = 0; i < 16 * much; i++) puff((i / (16 * much)) * 6.283 + Math.random() * 0.3, c.r * 0.8, 3.4 + 1.9 * c.r + Math.random(), 0.35, 0.8 + 0.75 * c.r, 0.9 + 0.35 * c.r * Math.random(), 0.4);
      for (let i = 0; i < 7 * much; i++) puff(Math.random() * 6.283, c.r * 0.35 * Math.random(), 0.5, 2 + 2.4 * Math.random() * c.r ** 0.5, 0.9 + 0.7 * c.r, 1 + 0.7 * Math.random(), 0.45);
    }
    let n = 0;
    for (const s of fx.slots) {
      const c = craters.find((q) => q.n === s.n);
      s.mesh.visible = !!c;
      if (!c) continue;
      const open = openOf(c);
      s.uniforms.uOpen.value = open;
      for (const r of s.rocks) {
        if (!r.rest && dt > 0) {
          r.vy -= 13 * dt;
          r.x += r.vx * dt;
          r.y += r.vy * dt;
          r.z += r.vz * dt;
          r.rx += r.wx * dt;
          r.ry += r.wy * dt;
          const floor = floorAt(r.x, r.z, r.y + 0.6).y + r.size * r.flat * 0.35;
          if (r.y <= floor && r.vy < 0) {
            r.y = floor;
            // (once more, and that's it)
            if (r.vy > -2.4) r.rest = true;
            r.vy *= -0.28;
            for (const k of ['vx', 'vz', 'wx', 'wy'] as const) r[k] *= 0.4;
          }
        }
        // (and down into it, as it fills in)
        const gone = c.t > FILLS ? 1 - open : 0;
        fx.o.position.set(r.x, r.y - gone * r.size * 2, r.z);
        fx.o.rotation.set(r.rx, r.ry, 0);
        fx.o.scale.set(r.size, r.size * r.flat, r.size * 0.85);
        fx.o.updateMatrix();
        fx.rocks.setMatrixAt(n, fx.o.matrix);
        fx.rocks.setColorAt(n, s.soft ? fx.c.copy(EARTH).lerp(DRY, r.dark * 0.7) : fx.c.copy(DARK).lerp(STONE, r.dark));
        n++;
      }
    }
    sendOnly(fx.rocks, n);
    const L = light.current;
    fx.clods.frame(now, litBy(L));
    fx.dust.frame(now, camera, L.light, fx.lit.copy(L.lightColor).multiplyScalar(L.lightIntensity * 0.3).multiply(fx.c.set('#d9b48c')), fx.shade.copy(L.hemiSky).multiplyScalar(L.hemiIntensity * 0.55).multiply(fx.c), 0);
  });
  return (
    <>
      <primitive object={fx.root} />
      <primitive object={fx.clods.points} />
      <primitive object={fx.dust.mesh} />
    </>
  );
}
