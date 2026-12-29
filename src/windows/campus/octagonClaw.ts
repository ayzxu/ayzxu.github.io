/* octagonClaw — what stands over the octagon: four great claws, up off the lawn at its corners, out a little, and then over
   and in to points above the middle of it. Stars at the top and stripes down the legs, front and back, and between
   the two faces you see right into the trusses they're built of. From their points hangs a ring of lamps, and under
   that the screens, one each way. Strips of lamps run up every edge.

   In the cage's frame (octagon.ts). It's one thing to draw, and the screens another. */

import * as THREE from 'three';
import { add, cross, Heap, unit, type P3 } from './octagonHeap';
import { CLAWS, FOOT, lawnAt } from './octagonVenue';

/** A claw's middle line, as far out and as high up as it goes (m): four points a curve's drawn by */
const LINE: [number, number][] = [
  [FOOT.out, -1.6],
  [19.4, 10.2],
  [14, 24.2],
  [4.35, 13.7],
];
/** How many pieces it's in */
const PIECES = 26;
/** How wide it is, and how deep front to back, up it (0 the foot … 1 the point) */
const wide = (t: number) => 2.9 + 0.8 * Math.sin(Math.PI * Math.min(1, t * 1.3)) - 3.2 * Math.max(0, (t - 0.4) / 0.6) ** 1.35;
const deep = (t: number) => 1.75 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.2)) - 1.7 * Math.max(0, (t - 0.38) / 0.62) ** 1.2;

const bez = (t: number, i: 0 | 1) => {
  const u = 1 - t;
  return u * u * u * LINE[0][i] + 3 * u * u * t * LINE[1][i] + 3 * u * t * t * LINE[2][i] + t * t * t * LINE[3][i];
};
/** Where the middle of one is, `t` of the way up it: out, and up */
export const clawAt = (t: number): [number, number] => [bez(t, 0), bez(t, 1)];
export const POINT = clawAt(1);

/** The ring of lamps: how high, how far across, and the screens under it */
export const RIG = { y: 12.9, r: 4.1, lamps: 24 };
export const SCREENS = { y: 10.35, half: 2.75, high: 1.45, out: 2.95, lean: 0.13 };

const STEEL = '#aab0ba';
const DARK = '#1b2130';

export function claw(): Heap {
  const h = new Heap();
  let long = 0;
  const steps: { t: number; r: number; y: number; at: number }[] = [];
  for (let i = 0; i <= PIECES; i++) {
    const t = i / PIECES;
    const [r, y] = clawAt(t);
    if (i) long += Math.hypot(r - steps[i - 1].r, y - steps[i - 1].y);
    steps.push({ t, r, y, at: long });
  }
  CLAWS.forEach(([nx, nz], arm) => {
    const side: P3 = [nz, 0, -nx];
    /** each piece's four corners: out left, out right, in right, in left */
    const rings = steps.map(({ t, r, y }) => {
      const [r0, y0] = clawAt(Math.max(0, t - 0.004));
      const [r1, y1] = clawAt(Math.min(1, t + 0.004));
      const l = Math.hypot(r1 - r0, y1 - y0);
      // (out of its back: a quarter turn from the way it's going)
      const back: P3 = [(nx * (y1 - y0)) / l, -(r1 - r0) / l, (nz * (y1 - y0)) / l];
      const m: P3 = [nx * r, y, nz * r];
      const [w, d] = [wide(t) / 2, deep(t) / 2];
      const to = (s: number, b: number) => add(add(m, side, s * w), back, b * d);
      return { m, back, w, d, c: [to(-1, 1), to(1, 1), to(1, -1), to(-1, -1)] as [P3, P3, P3, P3] };
    });
    for (let i = 0; i < PIECES; i++) {
      const [a, b] = [rings[i], rings[i + 1]];
      const [v0, v1] = [steps[i].at, steps[i + 1].at];
      // the two faces, printed: across (−1 … 1), and how far up (m)
      h.word = [0, 0, 1, long];
      for (const [p, q, face] of [[0, 1, 1], [3, 2, -1]] as const) {
        const n: P3 = [a.back[0] * face, a.back[1] * face, a.back[2] * face];
        const n1: P3 = [b.back[0] * face, b.back[1] * face, b.back[2] * face];
        // (set in a finger from the corners, that the tubes run up)
        h.quad(a.c[p], a.c[q], b.c[q], b.c[p], '#ffffff', n, [[-a.w, v0], [a.w, v0], [b.w, v1], [-b.w, v1]], [n, n, n1, n1]);
      }
      // the tubes at its corners, and what braces them on the open sides
      h.word = [0, 0, 0, 0];
      const thin = 0.075 - 0.035 * steps[i].t;
      for (let k = 0; k < 4; k++) h.rod(a.c[k], b.c[k], thin, STEEL, 5);
      for (const [p, q] of [[0, 3], [1, 2]]) {
        h.rod(a.c[p], a.c[q], thin * 0.62, STEEL, 4);
        h.rod(i % 2 ? a.c[p] : a.c[q], i % 2 ? b.c[q] : b.c[p], thin * 0.62, STEEL, 4);
      }
      // a strip of lamps up each edge, on the faces
      h.word = [0, 0, 2, (v0 + v1) / 2 / long + arm * 0.25];
      for (const k of [0, 1, 2, 3]) {
        const face = k < 2 ? 1 : -1;
        const inward = k === 0 || k === 3 ? 1 : -1;
        const on = (g: typeof a, away: number) => add(add(g.c[k], side, inward * away), g.back, face * 0.03);
        h.quad(on(a, 0.06), on(a, 0.2), on(b, 0.2), on(b, 0.06), '#ffffff', add([0, 0, 0], a.back, face));
      }
    }
    // the point of it, closed off
    h.word = [0, 0, 0, 0];
    const tip = rings[PIECES];
    h.quad(tip.c[0], tip.c[1], tip.c[2], tip.c[3], DARK, unit([-nx, -0.6, -nz]));

    // its foot: a block of ballast in a printed skirt, bolted down through a plate
    const low = Math.min(...[-1, 1].flatMap((s) => [-1, 1].map((o) => lawnAt(nx * (FOOT.out + (o * FOOT.deep) / 2) + (nz * s * FOOT.wide) / 2, nz * (FOOT.out + (o * FOOT.deep) / 2) - (nx * s * FOOT.wide) / 2)))) - 0.25;
    const high = lawnAt(nx * FOOT.out, nz * FOOT.out) + FOOT.high;
    const foot = (y: number): P3 => [nx * FOOT.out, y, nz * FOOT.out];
    h.box(foot((low + high) / 2), [side[0] * (FOOT.wide / 2), 0, side[2] * (FOOT.wide / 2)], [0, (high - low) / 2, 0], [(nx * FOOT.deep) / 2, 0, (nz * FOOT.deep) / 2], '#17213d', [3], '#39404f');
    h.word = [0, 0, 2, arm * 0.25];
    h.box(foot(high - 0.06), [side[0] * (FOOT.wide / 2 + 0.02), 0, side[2] * (FOOT.wide / 2 + 0.02)], [0, 0.035, 0], [nx * (FOOT.deep / 2 + 0.02), 0, nz * (FOOT.deep / 2 + 0.02)], '#ffffff', [2, 3]);
    h.word = [0, 0, 0, 0];

    // what hangs from it: two cables to the ring
    for (const s of [-1, 1]) {
      const a = (Math.atan2(nx, nz) + s * 0.34) % (Math.PI * 2);
      h.rod(tip.m, [Math.sin(a) * RIG.r, RIG.y + 0.45, Math.cos(a) * RIG.r], 0.022, DARK, 4);
    }
  });

  // the ring: four hoops of tube, braced, and lamps hung round under it
  const hoop = (r: number, y: number, k: number): P3 => {
    const a = (k / RIG.lamps) * Math.PI * 2;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  for (let k = 0; k < RIG.lamps; k++) {
    for (const [r, y] of [[RIG.r, RIG.y], [RIG.r, RIG.y + 0.45], [RIG.r - 0.45, RIG.y], [RIG.r - 0.45, RIG.y + 0.45]]) h.rod(hoop(r, y, k), hoop(r, y, k + 1), 0.045, STEEL, 5);
    h.rod(hoop(RIG.r, RIG.y, k), hoop(RIG.r, RIG.y + 0.45, k + 1), 0.026, STEEL, 4);
    h.rod(hoop(RIG.r - 0.45, RIG.y, k), hoop(RIG.r, RIG.y + 0.45, k), 0.026, STEEL, 4);
    // (a can, and its glass)
    const at = hoop(RIG.r - 0.22, RIG.y - 0.12, k + 0.5);
    const to = unit([-at[0] * 0.5, -RIG.y, -at[2] * 0.5]);
    const end = add(at, to, 0.42);
    h.rod(at, end, 0.13, DARK, 8, false, 0.17);
    h.word = [0, 0, 3, k / RIG.lamps];
    h.rod(add(end, to, -0.03), add(end, to, -0.02), 0.16, '#ffffff', 8, true);
    h.word = [0, 0, 0, 0];
  }

  // the screens' box: hung off the ring at its corners, its top and bottom shut, a frame round each face
  const { y, half, high, out, lean } = SCREENS;
  const [sl, cl] = [Math.sin(lean), Math.cos(lean)];
  for (let k = 0; k < 4; k++) {
    const [nx, nz] = CLAWS[0].map((_, i) => (i ? Math.cos((k * Math.PI) / 2) : Math.sin((k * Math.PI) / 2)));
    const side: P3 = [nz, 0, -nx];
    const up: P3 = [nx * sl, cl, nz * sl];
    const n = cross(side, up);
    const front: P3 = n[0] * nx + n[2] * nz > 0 ? n : [-n[0], -n[1], -n[2]];
    const m: P3 = [nx * (out - 0.1), y, nz * (out - 0.1)];
    h.box(m, add([0, 0, 0], side, half + 0.09), add([0, 0, 0], up, high + 0.09), add([0, 0, 0], front, 0.08), DARK);
    for (const s of [-1, 1]) {
      const top = add(add(m, side, s * half * 0.9), up, high);
      const a = Math.atan2(top[0], top[2]);
      h.rod(top, [Math.sin(a) * (RIG.r - 0.2), RIG.y, Math.cos(a) * (RIG.r - 0.2)], 0.028, STEEL, 4);
    }
  }
  h.box([0, y - high - 0.04, 0], [out - 0.36, 0, 0], [0, 0.05, 0], [0, 0, out - 0.36], DARK);
  h.box([0, y + high, 0], [out, 0, 0], [0, 0.05, 0], [0, 0, out], DARK);
  return h;
}

/** The screens, one each way: what's on them is one picture, the same on all four */
export function screenFaces(): THREE.BufferGeometry {
  const { y, half, high, out, lean } = SCREENS;
  const [sl, cl] = [Math.sin(lean), Math.cos(lean)];
  const h = new Heap();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const [nx, nz] = [Math.sin(a), Math.cos(a)];
    const at = (s: number, v: number): P3 => [nx * (out + sl * v) + nz * s, y + cl * v, nz * (out + sl * v) - nx * s];
    h.quad(at(-half, high), at(half, high), at(half, -high), at(-half, -high), '#ffffff', [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  return h.geometry();
}

/** What it's all drawn by: how much its lamps shine, how much light there is up into it, how the lamps run up it (0: they're still), the time */
export const clawUniforms = () => ({ uGlow: { value: 0 }, uUp: { value: 0 }, uRun: { value: 0 }, uT: { value: 0 } });
export type ClawUniforms = ReturnType<typeof clawUniforms>;

export function clawMaterial(own: ClawUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.7 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 tag;\nvarying vec4 vTag;\nvarying vec2 vOn;\nvarying float vHigh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = tag;\nvOn = uv;\nvHigh = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vTag;
        varying vec2 vOn;
        varying float vHigh;
        uniform float uGlow;
        uniform float uUp;
        uniform float uRun;
        uniform float uT;
        // a five-pointed star about 0, its points r out: how far outside it
        float starry(vec2 p, float r) {
          const vec2 k1 = vec2(0.809016994, -0.587785252);
          const vec2 k2 = vec2(-0.809016994, -0.587785252);
          p.x = abs(p.x);
          p -= 2.0 * max(dot(k1, p), 0.0) * k1;
          p -= 2.0 * max(dot(k2, p), 0.0) * k2;
          p.x = abs(p.x);
          p.y -= r;
          vec2 ba = 0.42 * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
          float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
          return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vTag.z > 0.5 && vTag.z < 1.5) {
          // stripes up the leg, seven of them, and stars on blue from there to the point, the blue coming down in a V
          float px = max(fwidth(vOn.x), fwidth(vOn.y));
          float s = vOn.x / 0.46;
          float w = clamp(px / 0.46, 0.001, 1.0);
          float b = abs(fract(s * 0.5 + 0.25) - 0.5) * 2.0;
          vec3 stripes = mix(vec3(0.9, 0.88, 0.84), vec3(0.48, 0.006, 0.026), smoothstep(0.5 - w, 0.5 + w, b));
          stripes = mix(stripes, vec3(0.7, 0.44, 0.43), smoothstep(0.5, 1.6, w));
          float top = 14.2 - 1.5 * abs(vOn.x);
          vec2 g = vec2(vOn.x / 0.92, vOn.y / 1.2);
          g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 at = (fract(g) - 0.5) * vec2(0.92, 1.2);
          float d = starry(at, 0.36);
          vec3 stars = mix(vec3(0.86), vec3(0.006, 0.017, 0.085), smoothstep(-px, px, d));
          stars = mix(stars, vec3(0.17, 0.18, 0.23), smoothstep(0.25, 0.8, px));
          float over = smoothstep(top - px, top + px, vOn.y);
          vec3 band = mix(stripes, vec3(0.88), smoothstep(top - 0.22 - px, top - 0.22 + px, vOn.y));
          diffuseColor.rgb = mix(band, stars, over);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (vTag.z > 1.5) {
          // (no brighter than it takes to see the shape of it by: there are a couple of hundred metres of them, and any more
          // and the glow off them was the whole sky)
          // the strips of lamps: on a little by day, and a run of light up them when there's something on; and the lamps themselves
          float run = 0.55 + 0.45 * uRun * sin((vTag.w * 5.0 - uT * 0.55) * 6.2832);
          outgoingLight = vTag.z < 2.5 ? vec3(1.0, 0.95, 0.88) * (0.55 + uGlow * 0.35 * mix(0.8, run * 1.5, uRun)) : vec3(1.0, 0.97, 0.9) * (0.5 + uGlow * 1.3);
        } else if (uUp > 0.0) {
          // lit from down at their feet
          float lift = vTag.z > 0.5 ? 1.0 : 0.45;
          outgoingLight += diffuseColor.rgb * uUp * lift * (0.35 + 0.65 * smoothstep(19.0, -2.0, vHigh));
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'octagon-claw';
  return m;
}
