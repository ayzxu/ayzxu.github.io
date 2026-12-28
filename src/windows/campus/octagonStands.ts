/* octagonStands — everybody round the octagon on a fight night, and what they're on: a stand on each side of it, between the
   feet of the claws, a floor laid over the lawn, the way in from each gate, the tables at the front with the people who write
   it all down, and a lit board along the front of each stand. It's there while there's a fight, and gone after.

   The people, and how they carry on, are bowl.ts's, by the mood they're in (stands.ts). In the cage's frame (octagon.ts). */

import * as THREE from 'three';
import { boards, fans, flashes, paper, Terraces, type Round, type Spot } from './bowl';
import { toCage } from './octagon';
import { Heap, type P3 } from './octagonHeap';
import { EDGE, facing, lawnAt } from './octagonVenue';
import { TREES } from './world';

/** The front of a stand from the middle, and half as long as it is; a row: how deep, how much higher than the one in front, the first
    one's height off the floor, and how many (m) */
export const FRONT = 8.7;
export const HALF = 8;
const DEEP = 0.82;
const RISE = 0.4;
const FIRST = 0.5;
export const ROWS = 9;
export const BACK = FRONT + DEEP * ROWS + 0.3;
/** The way in, through the middle of the stands the gates face: half as wide as it is */
const AISLE = 1.5;

/** The lawn, as near as a flat floor goes over it: how high in the middle, and how much it climbs along x and z */
const SLOPE = (() => {
  const r = 13;
  const [e, w, s, n] = [lawnAt(r, 0), lawnAt(-r, 0), lawnAt(0, r), lawnAt(0, -r)];
  return { x: (e - w) / (2 * r), z: (s - n) / (2 * r) };
})();
const flat = (x: number, z: number) => SLOPE.x * x + SLOPE.z * z;
/** (high enough over it that no hump of it, and no grass, comes up through) */
const LIFT = (() => {
  let most = -Infinity;
  for (let x = -17; x <= 17; x += 1) for (let z = -17; z <= 17; z += 1) if (Math.hypot(x, z) < 19 && Math.hypot(x, z) > 5) most = Math.max(most, lawnAt(x, z) - flat(x, z));
  return most + 0.12;
})();
/** The floor laid round it for the night, at a place (m from the canvas) */
export const floorOf = (x: number, z: number) => flat(x, z) + LIFT;

/** One of the four: which way it is, the way along it, and what it stands on */
export type Stand = { k: number; round: Round; y: number; way: [number, number]; parted: boolean };
export function standOn(k: number): Stand {
  const [nx, nz] = facing(k);
  const parted = k === 2 || k === 6;
  const mid = FRONT + (DEEP * ROWS) / 2;
  return {
    k,
    way: [nx, nz],
    parted,
    y: floorOf(nx * mid, nz * mid),
    round: {
      length: HALF * 2,
      stations: parted ? [0, HALF - AISLE, HALF + AISLE, HALF * 2] : [0, HALF * 2],
      along: (l, off) => [nx * (FRONT + off) - nz * (l - HALF), nz * (FRONT + off) + nx * (l - HALF), nx, nz],
    },
  };
}
export const SIDES = [0, 2, 4, 6];

/** Its steps, its front and its back */
export function tiers(s: Stand): THREE.BufferGeometry {
  const on = (i: number) => !s.parted || i !== 1;
  const t = new Terraces(s.round, on);
  t.strip(-0.12, -1.2, -0.12, FIRST + 0.42, 0, 1, '#20283a');
  t.strip(-0.12, FIRST + 0.42, 0, FIRST + 0.42, 1, 0, '#c9ced6');
  for (let i = 0; i < ROWS; i++) {
    const y = FIRST + RISE * i;
    t.strip(DEEP * i, y, DEEP * (i + 1), y, 1, 0, i % 2 ? '#5b626e' : '#666d7a');
    t.strip(DEEP * (i + 1), y, DEEP * (i + 1), y + RISE, 0, 1, '#1a2340');
  }
  const [back, high] = [DEEP * ROWS, FIRST + RISE * ROWS + 0.75];
  t.strip(back, FIRST + RISE * ROWS, back, high, 0, 1, '#1a2340');
  t.strip(back + 0.3, -1.2, back + 0.3, high - 0.5, 0, -1, '#13203f');
  t.strip(back + 0.3, high - 0.5, back + 0.3, high - 0.18, 0, -1, '#f3f1ea');
  t.strip(back + 0.3, high - 0.18, back + 0.3, high, 0, -1, '#c41230');
  t.strip(back, high, back + 0.3, high, 1, 0, '#c9ced6');
  const g = t.geometry();
  // the ends of it, and both sides of the way through
  const h = new Heap();
  const ends: [number, 1 | -1][] = [[0, -1], [HALF * 2, 1]];
  if (s.parted) ends.push([HALF - AISLE, 1], [HALF + AISLE, -1]);
  for (const [l, side] of ends) {
    const at = (off: number, y: number): P3 => {
      const [x, z] = s.round.along(l, off);
      return [x, y, z];
    };
    const [nx, nz] = s.way;
    const out: P3 = [-nz * side, 0, nx * side];
    h.quad(at(-0.12, -1.2), at(0, -1.2), at(0, FIRST + 0.42), at(-0.12, FIRST + 0.42), '#20283a', out);
    for (let i = 0; i < ROWS; i++) h.quad(at(DEEP * i, -1.2), at(DEEP * (i + 1), -1.2), at(DEEP * (i + 1), FIRST + RISE * i + 0.02), at(DEEP * i, FIRST + RISE * i + 0.02), '#20283a', out);
    h.quad(at(back, -1.2), at(back + 0.3, -1.2), at(back + 0.3, high), at(back, high), '#20283a', out);
    // (a rail up it)
    h.rod(at(0.1, FIRST + 1), at(back, FIRST + RISE * ROWS + 0.75), 0.022, '#c9ced6', 5);
  }
  const e = h.geometry();
  const join = (name: 'position' | 'normal' | 'color') => new THREE.Float32BufferAttribute([...g.getAttribute(name).array, ...e.getAttribute(name).array], 3);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color'] as const) out.setAttribute(name, join(name));
  g.dispose();
  e.dispose();
  out.computeBoundingSphere();
  return out;
}

/** The trees that hang over the backs of them: where, and how far out their leaves come */
export const LEAVES = TREES.map(([x, z, s]): [number, number, number] => [...toCage(x, z), 2.5 * s]).filter(([x, z, r]) => Math.hypot(x, z) < 26 + r);

/** A place for each of them, looking at the middle of the canvas */
export function seats(s: Stand, gap: number, rand: () => number): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < ROWS; i++)
    for (let l = 0.45 + rand() * gap; l < HALF * 2 - 0.4; l += gap * (0.86 + 0.28 * rand())) {
      if (s.parted ? Math.abs(l - HALF) < AISLE + 0.35 : Math.abs(Math.abs(l - HALF) - HALF / 2) < 0.42) continue;
      if (rand() < 0.03) continue;
      const [x, z] = s.round.along(l, DEEP * (i + 0.5));
      if (LEAVES.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r)) continue;
      out.push({ x, y: FIRST + RISE * i, z, yaw: Math.atan2(-x, -z) + (rand() - 0.5) * 0.3, them: s.k === 2 ? rand() < 0.8 : rand() < 0.12 });
    }
  return out;
}

const OURS = ['#c41230', '#c41230', '#a50f28', '#f2efe9', '#f2efe9', '#2a2a2e', '#7c7f86', '#1b2747', '#3a2a55', '#8a6a3a'];
const THEIRS = ['#1d4fa8', '#1d4fa8', '#ffc72c', '#f2efe9', '#2a2a2e'];
export const crowdIn = (at: Spot[], rand: () => number, cloth: THREE.Material) => {
  const m = fans(at, OURS, THEIRS, rand, cloth);
  return m;
};

/** Where the board goes along the front of one */
const SAYS = 3.2;
export function boardOf(s: Stand): THREE.BufferGeometry {
  const g = boards(s.round, -0.14, 0.04, FIRST + 0.36, SAYS * 5, (i) => !s.parted || i !== 1);
  // (and big across the back of it, for whoever's outside: the other way about, so it reads from there)
  const pos = [...g.getAttribute('position').array];
  const uv = [...g.getAttribute('uv').array];
  g.dispose();
  const [y0, y1] = [FIRST + RISE * ROWS - 1.9, FIRST + RISE * ROWS - 0.45];
  for (const [l0, l1, u0] of s.parted ? [[0.6, HALF - AISLE - 0.5, 0.4], [HALF + AISLE + 0.5, HALF * 2 - 0.6, 0.4]] : [[1.6, HALF * 2 - 1.6, 0]]) {
    const u1 = u0 + (l1 - l0) / 32;
    const [a, b] = [s.round.along(l0, BACK - FRONT + 0.03), s.round.along(l1, BACK - FRONT + 0.03)];
    for (const [p, y, u, v] of [[a, y0, u1, 0], [b, y0, u0, 0], [b, y1, u0, 1], [a, y0, u1, 0], [b, y1, u0, 1], [a, y1, u1, 1]] as const) {
      pos.push(p[0], y, p[1]);
      uv.push(u, v);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
export const camerasIn = (at: Spot[], n: number, rand: () => number) => flashes(at, n, rand);

/** The tables on the College's side of it: who sits at them */
const DESK = { z: -7.35, half: 4.6, high: 0.74 };
export function deskPeople(rand: () => number): Spot[] {
  return Array.from({ length: 9 }, (_, i) => {
    const x = -DESK.half + 0.5 + (i * (DESK.half * 2 - 1)) / 8;
    const z = DESK.z - 0.62;
    return { x, y: floorOf(x, z) - 0.42, z, yaw: Math.atan2(-x, -z) * 0.4 + (rand() - 0.5) * 0.2, them: false };
  });
}

/** The floor, the carpet in from each gate, and the tables */
export function floorAndDesk(): THREE.BufferGeometry {
  const h = new Heap();
  const up: P3 = [0, 1, 0];
  const at = (x: number, z: number, y = 0): P3 => [x, floorOf(x, z) + y, z];
  // (in under the stage, and out to the backs of the stands; in again between them, where the claws' feet are)
  const [o, c, r] = [BACK - 0.05, HALF + 0.3, 9.6];
  const quarter: [number, number][] = [[-c, o], [c, o], [c, r], [r, c]];
  const edge = [0, 1, 2, 3].flatMap((t) => quarter.map(([x, z]): [number, number] => [[x, z], [z, -x], [-x, -z], [-z, x]][t] as [number, number]));
  edge.forEach(([x, z], i) => {
    const [x1, z1] = edge[(i + 1) % edge.length];
    const k = (EDGE - 0.4) / Math.max(Math.hypot(x, z), 1);
    h.quad(at(x, z), at(x1, z1), at(x1 * k, z1 * k), at(x * k, z * k), '#2a2f3a', up);
    // (its edge, down to the lawn)
    h.quad(at(x, z), at(x1, z1), at(x1, z1, -1), at(x, z, -1), '#13203f', [(x + x1) / 2, 0, (z + z1) / 2]);
  });
  for (const s of [-1, 1]) {
    const ink = s < 0 ? '#8e1024' : '#1b3a86';
    h.quad(at(s * EDGE, -1.05, 0.02), at(s * EDGE, 1.05, 0.02), at(s * o, 1.05, 0.02), at(s * o, -1.05, 0.02), ink, up);
    for (const w of [-1, 1]) {
      h.quad(at(s * EDGE, w * 1.05, 0.02), at(s * EDGE, w * 1.12, 0.02), at(s * o, w * 1.12, 0.02), at(s * o, w * 1.05, 0.02), '#e8e6df', up);
      // a barrier down each side of it, from the stage to the stand
      const [a, b] = [at(s * (EDGE + 1.5), w * 1.35), at(s * (FRONT - 0.2), w * 1.35)];
      h.quad([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1] + 0.95, b[2]], [a[0], a[1] + 0.95, a[2]], '#13203f', [0, 0, -w]);
      h.quad([a[0], a[1], a[2] + w * 0.04], [b[0], b[1], b[2] + w * 0.04], [b[0], b[1] + 0.95, b[2] + w * 0.04], [a[0], a[1] + 0.95, a[2] + w * 0.04], '#13203f', [0, 0, w]);
      h.rod([a[0], a[1] + 0.96, a[2] + w * 0.02], [b[0], b[1] + 0.96, b[2] + w * 0.02], 0.03, '#c9ced6', 5, true);
    }
  }
  // the tables, in a cloth, and what's on them: a screen and a light each
  const y = floorOf(0, DESK.z) + DESK.high;
  h.box([0, y - DESK.high / 2 - 0.1, DESK.z], [DESK.half, 0, 0], [0, DESK.high / 2 + 0.1, 0], [0, 0, 0.36], '#101a33', [3], '#232a3a');
  h.box([0, y - 0.06, DESK.z + 0.365], [DESK.half, 0, 0], [0, 0.05, 0], [0, 0, 0.004], '#c41230', [3]);
  for (let i = 0; i < 9; i++) {
    const x = -DESK.half + 0.5 + (i * (DESK.half * 2 - 1)) / 8;
    h.box([x, y + 0.13, DESK.z + 0.06], [0.2, 0, 0], [0, 0.13, 0.03], [0, 0, 0.012], '#0f1218', [], '#30384a');
    h.box([x, y + 0.012, DESK.z - 0.12], [0.2, 0, 0], [0, 0.01, 0], [0, 0, 0.13], '#2b303c');
    h.rod([x + 0.3, y, DESK.z], [x + 0.3, y + 0.22, DESK.z - 0.08], 0.008, '#0f1218', 4);
  }
  return h.geometry();
}

/** Ticker tape, over the cage and round it */
export function tape(n: number, rand: () => number) {
  const g = paper(n, rand);
  const at = g.getAttribute('from');
  for (let i = 0; i < at.count; i++) at.setXYZW(i, at.getX(i) * 0.36, at.getY(i), ((at.getZ(i) - 14) / 11) * 5.4, at.getW(i));
  return g;
}

/* --- Light ------------------------------------------------------------------------------------------------------- */

/** Beams, down from the ring of lamps onto the canvas: seen in the night air */
export function beams(from: number, r: number, n = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const how: number[] = [];
  const round = 14;
  for (let b = 0; b < n; b++) {
    const a = ((b + 0.5) / n) * Math.PI * 2;
    const [x0, z0] = [Math.sin(a) * r, Math.cos(a) * r];
    const [x1, z1] = [Math.sin(a) * 0.5 * r, Math.cos(a) * 0.5 * r];
    const at = (i: number, down: boolean): number[] => {
      const k = (i / round) * Math.PI * 2;
      const w = down ? 1.7 : 0.15;
      return [(down ? x1 : x0) + Math.cos(k) * w, down ? 0.03 : from, (down ? z1 : z0) + Math.sin(k) * w, Math.cos(k), Math.sin(k), down ? 0 : 1];
    };
    for (let i = 0; i < round; i++)
      for (const p of [at(i, true), at(i + 1, true), at(i + 1, false), at(i, true), at(i + 1, false), at(i, false)]) {
        pos.push(p[0], p[1], p[2]);
        how.push(p[3], p[4], p[5]);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('how', new THREE.Float32BufferAttribute(how, 3));
  g.computeBoundingSphere();
  return g;
}
export function beamMaterial(uBeam: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { uBeam },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 how;
      varying float vEdge;
      varying float vUp;
      void main() {
        vec4 m = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * vec3(how.x, 0.1, how.y));
        // (thin at the edges of it, where there's less of it to look through)
        vEdge = pow(abs(dot(n, normalize(-m.xyz))), 1.6);
        vUp = how.z;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying float vEdge;
      varying float vUp;
      uniform float uBeam;
      void main() {
        float a = uBeam * vEdge * (0.05 + 0.4 * vUp * vUp);
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * a, a);
        #include <colorspace_fragment>
      }`,
  });
}
