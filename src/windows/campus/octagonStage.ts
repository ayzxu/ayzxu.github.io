/* octagonStage — the octagon itself, to be drawn: the canvas and what's painted on it, the stage under it in its skirts, the walkway,
   the steps, the padded posts and rails, the gates, and the chain link between them. In the cage's frame (octagon.ts), the canvas at y 0.

   It's three things to draw. Any side of the fence can be made less and less to be seen (octagon.ts `unseen`), for when the
   camera's looking in through it. The gates swing (`uOpen`), and it's all lit from over it, on a night there's a fight. */

import * as THREE from 'three';
import { CAGE, HALF_SIDE } from './octagon';
import { Heap, type P3 } from './octagonHeap';
import { EDGE, facing, GATE, lawnAt, STEPS, stepsAt } from './octagonVenue';

/** What it's all drawn by: how unseen each side is (from 1; 0's anything that's always there), how far each gate's open (rad), how much light there is of
    its own on it, how much the strips of lamps shine, and the time */
export const stageUniforms = () => ({
  uUnseen: { value: new Float32Array(9) },
  uOpen: { value: new THREE.Vector2() },
  uLit: { value: 0 },
  uGlow: { value: 0 },
  uT: { value: 0 },
  /** the pool of light on the canvas, with the house dark (octagonHouse.ts): where its middle is, and how dark it is outside it (0: none of this) */
  uSpot: { value: new THREE.Vector3() },
});
export type StageUniforms = ReturnType<typeof stageUniforms>;

export const NAVY = '#13203f';
const INK = '#0d1017';
export const RED = '#c41230';
export const WHITE = '#f3f1ea';
const BLUE = '#2353b8';

/** A corner of an eight-sided ring `r` from the middle to its sides: the one after panel k, going round */
const corner = (k: number, r: number, y = 0): P3 => {
  const a = ((k + 0.5) * Math.PI) / 4;
  const out = r / Math.cos(Math.PI / 8);
  return [Math.sin(a) * out, y, Math.cos(a) * out];
};
const isGate = (k: number) => (CAGE.gates as readonly number[]).indexOf(k);

/* --- The body of it --------------------------------------------------------------------------------------- */

/** The prints on the skirts, on one sheet, six of them: across and down */
const CELLS: [number, number] = [2, 3];
/** which is on each side, from the one toward the main camera round */
const SAYS = [0, 4, 3, 2, 1, 2, 3, 4];
const PRINT_DEEP = 1.02;

export function stageBody(): Heap {
  const h = new Heap();
  const up: P3 = [0, 1, 0];
  for (let k = 0; k < 8; k++) {
    const [nx, nz] = facing(k);
    const n: P3 = [nx, 0, nz];
    const [a, b] = [corner(k - 1, EDGE), corner(k, EDGE)];
    // the walkway, a light line along the edge of it
    const [c, d] = [corner(k - 1, CAGE.apothem), corner(k, CAGE.apothem)];
    const [e, f] = [corner(k - 1, EDGE - 0.16), corner(k, EDGE - 0.16)];
    h.quad(c, d, f, e, '#2b303c', up);
    h.quad(e, f, b, a, '#d9dbe0', up);
    // the lamps along its lip, and the skirt under them: what's printed on it, and on down to the lawn
    const at = (p: P3, y: number): P3 => [p[0], y, p[2]];
    h.word = [0, 0, 2, k / 8];
    h.quad(at(a, 0), at(b, 0), at(b, -0.07), at(a, -0.07), '#ffffff', n);
    h.word = [0, 0, 1, 0];
    const cell = SAYS[k];
    const [u, v] = [(cell % CELLS[0]) / CELLS[0], Math.floor(cell / CELLS[0]) / CELLS[1]];
    const [u1, v1] = [u + 1 / CELLS[0], v + 1 / CELLS[1]];
    // (it reads left to right from outside: that's from the corner before to the one after, as this goes round)
    h.quad(at(a, -0.07), at(b, -0.07), at(b, -0.07 - PRINT_DEEP), at(a, -0.07 - PRINT_DEEP), '#ffffff', n, [[u, v], [u1, v], [u1, v1], [u, v1]]);
    h.word = [0, 0, 0, 0];
    h.quad(at(a, -0.07 - PRINT_DEEP), at(b, -0.07 - PRINT_DEEP), at(b, lawnAt(b[0], b[2]) - 0.3), at(a, lawnAt(a[0], a[2]) - 0.3), INK, n);
  }

  // the posts, in their pads: red in your corner, blue in theirs. Each goes with the sides that meet at it
  for (let k = 0; k < 8; k++) {
    const p = corner(k, CAGE.apothem);
    h.word = [k + 1, ((k + 1) % 8) + 1, 0, 0];
    const pad = k === 5 || k === 6 ? RED : k === 1 || k === 2 ? BLUE : '#181c26';
    h.rod([p[0], -0.02, p[2]], [p[0], CAGE.fence + 0.1, p[2]], 0.115, pad, 10);
    h.rod([p[0], CAGE.fence + 0.1, p[2]], [p[0], CAGE.fence + 0.16, p[2]], 0.115, pad, 10, true, 0.05);
    for (const y of [0.55, 1.35]) h.rod([p[0], y, p[2]], [p[0], y + 0.06, p[2]], 0.12, WHITE, 10);
  }
  // the rails: a thick pad along the top, a bar along the bottom
  for (let k = 0; k < 8; k++) {
    const [nx, nz] = facing(k);
    const on = (along: number, y: number, r: number = CAGE.apothem): P3 => [nx * r + nz * along, y, nz * r - nx * along];
    const gate = isGate(k);
    h.word = [k + 1, 0, 0, 0];
    const runs: [number, number][] = gate < 0 ? [[-HALF_SIDE, HALF_SIDE]] : [[-HALF_SIDE, -GATE.half], [GATE.half, HALF_SIDE]];
    for (const [from, to] of runs) {
      h.rod(on(from, CAGE.fence), on(to, CAGE.fence), 0.07, '#181c26', 8);
      h.rod(on(from, 0.05), on(to, 0.05), 0.035, '#181c26', 6);
    }
    if (gate < 0) continue;
    // the gateway's own posts, and the gate: on its hinge, in a frame, its latch on the far side
    const pad = gate ? BLUE : RED;
    for (const s of [-1, 1]) h.rod(on(s * GATE.half, 0), on(s * GATE.half, CAGE.fence + 0.06), 0.05, pad, 8, true);
    const pin = on(-GATE.half, 0);
    h.hinge = [pin[0], gate + 1, pin[2]];
    const [l, r] = [-GATE.half + 0.06, GATE.half - 0.06];
    h.rod(on(l, 0.08), on(l, CAGE.fence), 0.028, pad, 6);
    h.rod(on(r, 0.08), on(r, CAGE.fence), 0.028, pad, 6);
    h.rod(on(l, 0.08), on(r, 0.08), 0.028, pad, 6);
    h.rod(on(l, CAGE.fence), on(r, CAGE.fence), 0.06, pad, 8, true);
    h.rod(on(l, 0.92), on(r, 0.92), 0.022, pad, 6);
    h.box(on(r - 0.03, 0.96, CAGE.apothem + 0.05), [nz * 0.05, 0, -nx * 0.05], [0, 0.07, 0], [nx * 0.03, 0, nz * 0.03], '#c9ced6');
    h.hinge = [0, 0, 0];
  }

  // the steps up to each, a white edge to every tread, and a rail either side of them
  h.word = [0, 0, 0, 0];
  for (const k of CAGE.gates) {
    const [nx, nz] = facing(k);
    const { base, rise } = stepsAt(k);
    const at = (along: number, y: number, out: number): P3 => [nx * out + nz * along, y, nz * out - nx * along];
    const side: P3 = [nz * STEPS.half, 0, -nx * STEPS.half];
    for (let i = 0; i < STEPS.n - 1; i++) {
      const top = -rise * (i + 1);
      const far = EDGE + STEPS.tread * (i + 1);
      const low = base - 0.3;
      const mid = (top + low) / 2;
      const deep = STEPS.tread / 2;
      h.box(at(0, mid, far - deep), side, [0, (top - low) / 2, 0], [nx * deep, 0, nz * deep], '#1c2230', [3, 5], '#343b4a');
      h.box(at(0, top - 0.012, far - 0.02), side, [0, 0.016, 0], [nx * 0.024, 0, nz * 0.024], WHITE, [3, 5]);
    }
    const foot = EDGE + STEPS.tread * (STEPS.n - 1) - 0.1;
    for (const s of [-1, 1]) {
      const w = s * (STEPS.half + 0.05);
      const low = lawnAt(nx * foot + nz * w, nz * foot - nx * w) - 0.1;
      const [a, b] = [at(w, base + rise + 0.86, foot), at(w, 0.92, EDGE + 0.02)];
      h.rod([a[0], low, a[2]], a, 0.024, '#c9ced6', 6);
      h.rod([b[0], -0.3, b[2]], b, 0.024, '#c9ced6', 6);
      h.rod(a, b, 0.028, '#c9ced6', 6, true);
      const [c, d] = [at(w, base + rise + 0.42, foot), at(w, 0.46, EDGE + 0.02)];
      h.rod(c, d, 0.016, '#c9ced6', 5);
    }
  }
  return h;
}

/** The fence, flat, a piece to a side (and the gates'): the wire's drawn on it by the shader, from how far along it is and how high (m) */
export function fenceWire(): THREE.BufferGeometry {
  const h = new Heap();
  for (let k = 0; k < 8; k++) {
    const [nx, nz] = facing(k);
    const n: P3 = [nx, 0, nz];
    const on = (along: number, y: number): P3 => [nx * CAGE.apothem + nz * along, y, nz * CAGE.apothem - nx * along];
    const piece = (a: number, b: number) => h.quad(on(a, 0.04), on(b, 0.04), on(b, CAGE.fence), on(a, CAGE.fence), '#ffffff', n, [[a, 0.04], [b, 0.04], [b, CAGE.fence], [a, CAGE.fence]]);
    h.word = [k + 1, 0, 0, 0];
    const gate = isGate(k);
    if (gate < 0) {
      piece(-HALF_SIDE, HALF_SIDE);
      continue;
    }
    piece(-HALF_SIDE, -GATE.half);
    piece(GATE.half, HALF_SIDE);
    const pin = on(-GATE.half, 0);
    h.hinge = [pin[0], gate + 1, pin[2]];
    piece(-GATE.half + 0.06, GATE.half - 0.06);
    h.hinge = [0, 0, 0];
  }
  return h.geometry();
}

/** The canvas: eight-sided, out to the fence */
const ACROSS = 10;
export function canvasFloor(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const put = (p: P3) => {
    pos.push(...p);
    nor.push(0, 1, 0);
    uv.push(p[0] / ACROSS + 0.5, p[2] / ACROSS + 0.5);
  };
  for (let k = 0; k < 8; k++) {
    put([0, 0, 0]);
    put(corner(k - 1, CAGE.apothem + 0.02));
    put(corner(k, CAGE.apothem + 0.02));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/* --- What's painted on it ---------------------------------------------------------------------------------- */

const FACE = '"Arial Black", Impact, "Arial Narrow", sans-serif';

/** Carnegie Mellon's tartan, over a piece of a canvas: `sett` pixels to a go of it */
export function tartan(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, sett: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#a8112a';
  g.fillRect(x, y, w, h);
  const bands: [number, number, string][] = [
    [0.1, 0.2, 'rgba(12,20,34,0.62)'],
    [0.36, 0.05, 'rgba(12,20,34,0.55)'],
    [0.6, 0.2, 'rgba(16,58,44,0.6)'],
    [0.46, 0.022, 'rgba(255,255,255,0.75)'],
    [0.9, 0.022, 'rgba(255,205,70,0.7)'],
  ];
  for (const [at, wide, ink] of bands) {
    g.fillStyle = ink;
    for (let i = 0; i <= w / sett + 1; i++) g.fillRect(x + (i + at) * sett, y, wide * sett, h);
    for (let i = 0; i <= h / sett + 1; i++) g.fillRect(x, y + (i + at) * sett, w, wide * sett);
  }
  g.restore();
}

/** A thistle, `s` high, its stalk's foot at (x, y) */
function thistle(g: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string, line: string) {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.lineJoin = g.lineCap = 'round';
  g.fillStyle = ink;
  g.strokeStyle = ink;
  // the stalk and two leaves
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -34);
  g.stroke();
  for (const m of [1, -1]) {
    g.beginPath();
    g.moveTo(0, -6);
    for (const [px, py] of [[14, -8], [16, -16], [26, -14], [27, -25], [38, -27], [30, -33], [29, -41], [20, -33], [14, -36], [10, -24]]) g.lineTo(px * m, py);
    g.closePath();
    g.fill();
  }
  // the head of it: a crown of spikes over a bulb
  g.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = -0.92 + (i / 14) * 1.84;
    const r = i % 2 ? 26 : 48;
    g.lineTo(Math.sin(a) * r, -52 - Math.cos(a) * r);
  }
  g.lineTo(0, -46);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(0, -48, 19, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(0, -48, 19, 17, 0, 0, Math.PI * 2);
  g.clip();
  for (let i = -5; i <= 5; i++) {
    g.moveTo(i * 8 - 24, -26);
    g.lineTo(i * 8 + 24, -70);
    g.moveTo(i * 8 + 24, -26);
    g.lineTo(i * 8 - 24, -70);
  }
  g.stroke();
  g.restore();
}

function eight(g: CanvasRenderingContext2D, r: number, k: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const [x, , z] = corner(i, r);
    g.lineTo(x * k, z * k);
  }
  g.closePath();
}

/** The canvas's paint: up on it's toward the College, so it reads from the main camera's side */
export function canvasPaint(size = 2048): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const k = size / ACROSS;
  g.translate(size / 2, size / 2);
  g.fillStyle = NAVY;
  g.fillRect(-size / 2, -size / 2, size, size);
  // the border by the fence: navy, stars on it, and a stripe of white and of red
  g.fillStyle = RED;
  eight(g, 4.06, k);
  g.fill();
  g.fillStyle = WHITE;
  eight(g, 3.98, k);
  g.fill();
  g.fillStyle = NAVY;
  eight(g, 3.9, k);
  g.fill();
  g.fillStyle = '#e4e2dc';
  eight(g, 3.84, k);
  g.fill();
  g.fillStyle = WHITE;
  for (let i = 0; i < 8; i++) {
    const [nx, nz] = facing(i);
    for (let j = -3; j <= 3; j++) star(g, (nx * 4.31 + nz * j * 0.5) * k, (nz * 4.31 - nx * j * 0.5) * k, 0.12 * k, Math.atan2(nx, -nz));
  }

  // the middle: tartan in a ring, a thistle on it, and round it what it's called
  g.fillStyle = NAVY;
  g.beginPath();
  g.arc(0, 0, 1.62 * k, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(0, 0, 1.16 * k, 0, Math.PI * 2);
  g.clip();
  tartan(g, -1.2 * k, -1.2 * k, 2.4 * k, 2.4 * k, 0.62 * k);
  g.restore();
  g.strokeStyle = WHITE;
  g.lineWidth = 0.035 * k;
  for (const r of [1.17, 1.56]) {
    g.beginPath();
    g.arc(0, 0, r * k, 0, Math.PI * 2);
    g.stroke();
  }
  thistle(g, 0, 0.82 * k, 1.62 * k, WHITE, '#a8112a');
  g.fillStyle = WHITE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${0.25 * k}px ${FACE}`;
  round(g, 'CARNEGIE MELLON', 1.365 * k, -Math.PI / 2, 1);
  round(g, 'FIGHT NIGHT', 1.365 * k, Math.PI / 2, -1);

  // where each of them starts from, a line in their colour
  for (const [s, ink] of [[-1, RED], [1, BLUE]] as const) {
    g.fillStyle = ink;
    g.fillRect(s * 2.05 * k - 0.06 * k, -0.55 * k, 0.12 * k, 1.1 * k);
    g.fillRect(s * 2.24 * k - 0.025 * k, -0.55 * k, 0.05 * k, 1.1 * k);
  }
  // big, both ways up; and smaller, on the slant
  g.fillStyle = NAVY;
  for (const turn of [0, Math.PI]) {
    g.save();
    g.rotate(turn);
    g.font = `900 ${0.74 * k}px ${FACE}`;
    g.fillText('FIGHT NIGHT', 0, 2.52 * k, 3.9 * k);
    g.fillStyle = RED;
    g.font = `900 ${0.27 * k}px ${FACE}`;
    g.fillText('AT THE COLLEGE OF FINE ARTS', 0, 3.1 * k, 2.9 * k);
    g.restore();
  }
  for (const [turn, say] of [[-Math.PI / 4, 'andyxu.dev'], [Math.PI / 4, 'SCHENLEY PARK'], [(Math.PI * 3) / 4, 'andyxu.dev'], [(-Math.PI * 3) / 4, 'PITTSBURGH']] as const) {
    g.save();
    g.rotate(turn);
    g.fillStyle = NAVY;
    g.font = `900 ${0.27 * k}px ${FACE}`;
    g.fillText(say, 0, 3.42 * k, 1.6 * k);
    g.restore();
  }
  // walked and fought on: scuffs, a bit of a sheen gone where it's been scrubbed
  let q = 7;
  const rand = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 3.7 * k;
    const [x, y, l, w] = [Math.cos(a) * r, Math.sin(a) * r, (0.05 + rand() * 0.28) * k, rand() * Math.PI];
    g.strokeStyle = `rgba(${rand() < 0.5 ? '70,66,60' : '255,255,255'},${0.03 + rand() * 0.06})`;
    g.lineWidth = (0.01 + rand() * 0.03) * k;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(w) * l * 0.5 + rand() * 9, y + Math.sin(w) * l * 0.5, x + Math.cos(w) * l, y + Math.sin(w) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = turn + (i * Math.PI) / 5 - Math.PI / 2;
    const at = i % 2 ? r * 0.4 : r;
    g.lineTo(x + Math.cos(a) * at, y + Math.sin(a) * at);
  }
  g.closePath();
  g.fill();
}

/** Written round a circle, its middle at `mid`: `way` 1 with its feet inward, −1 with them outward */
function round(g: CanvasRenderingContext2D, say: string, r: number, mid: number, way: 1 | -1) {
  const wide = [...say].map((l) => g.measureText(l).width * 1.06);
  const all = wide.reduce((a, b) => a + b, 0);
  let a = mid - (way * all) / 2 / r;
  [...say].forEach((l, i) => {
    a += (way * wide[i]) / 2 / r;
    g.save();
    g.rotate(a);
    g.translate(r, 0);
    g.rotate((way * Math.PI) / 2);
    g.fillText(l, 0, 0);
    g.restore();
    a += (way * wide[i]) / 2 / r;
  });
}

/** What's on the skirts, six to the sheet */
export function skirtPrints(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 672;
  const g = c.getContext('2d')!;
  const [w, h] = [c.width / CELLS[0], c.height / CELLS[1]];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cell = (i: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((i % CELLS[0]) * w, Math.floor(i / CELLS[0]) * h, w, h);
    g.clip();
    g.translate((i % CELLS[0]) * w, Math.floor(i / CELLS[0]) * h);
    draw();
    // along the top of every one, stars and stripes
    g.fillStyle = RED;
    g.fillRect(0, 0, w, 12);
    g.fillStyle = WHITE;
    g.fillRect(0, 12, w, 8);
    g.fillStyle = RED;
    g.fillRect(0, h - 12, w, 12);
    g.fillStyle = WHITE;
    g.fillRect(0, h - 20, w, 8);
    g.restore();
  };
  const words = (say: string, ink: string, size: number, x = w / 2, most = w - 90) => {
    g.fillStyle = ink;
    g.font = `900 ${size}px ${FACE}`;
    g.fillText(say, x, h / 2 + 4, most);
  };
  const night = (ground: string) => () => {
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    g.fillStyle = WHITE;
    for (const x of [58, w - 58]) star(g, x, h / 2, 38);
    words('FIGHT NIGHT', WHITE, 142, w / 2, w - 230);
  };
  cell(0, night(NAVY));
  cell(1, night('#8e1024'));
  cell(2, () => {
    g.fillStyle = WHITE;
    g.fillRect(0, 0, w, h);
    words('CARNEGIE MELLON', NAVY, 100);
  });
  cell(3, () => {
    tartan(g, 0, 0, w, h, 132);
  });
  cell(4, () => {
    g.fillStyle = NAVY;
    g.fillRect(0, 0, w, h);
    words('MY HEART IS IN THE WORK', WHITE, 76);
  });
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* --- What they're made of --------------------------------------------------------------------------------------- */

const SWING = /* glsl */ `
attribute vec4 tag;
attribute vec3 door;
uniform vec2 uOpen;
varying vec4 vTag;
varying vec2 vOn;
// round its hinge, if it's a gate
vec3 swung(vec3 p) {
  if (door.y < 0.5) return p;
  float a = door.y < 1.5 ? uOpen.x : uOpen.y;
  float c = cos(a), s = sin(a);
  vec2 q = p.xz - door.xz;
  return vec3(door.x + q.x * c + q.y * s, p.y, door.z - q.x * s + q.y * c);
}`;
/** How much of a piece isn't to be seen: the most of the (at most two) sides it goes with */
const UNSEEN = /* glsl */ `
uniform float uUnseen[9];
varying vec4 vTag;
varying vec2 vOn;
float unseenOf() { return max(uUnseen[int(vTag.x + 0.5)], uUnseen[int(vTag.y + 0.5)]); }`;

/** The stage, its posts, pads and steps: whatever it's painted; its prints; and the lamps along its lip */
export function bodyMaterial(own: StageUniforms, print: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own, { uPrint: { value: print } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${SWING}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = swung(normal + door * step(0.5, door.y) * vec3(1.0, 0.0, 1.0)) - door * step(0.5, door.y) * vec3(1.0, 0.0, 1.0);')
      .replace('#include <begin_vertex>', 'vec3 transformed = swung(position);\nvTag = tag;\nvOn = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${UNSEEN}\nuniform sampler2D uPrint;\nuniform float uLit;\nuniform float uGlow;\nuniform float uT;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float gone = unseenOf();
        // (through it, more and more, in a fine even speckle: it's still solid, for what's behind it to be sorted against)
        if (gone > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < gone * 1.02) discard;
        vec4 ink = texture2D(uPrint, vOn);
        if (vTag.z > 0.5 && vTag.z < 1.5) diffuseColor.rgb *= ink.rgb;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (vTag.z > 1.5) outgoingLight = vec3(1.0, 0.96, 0.9) * (0.6 + uGlow * (0.4 + 0.15 * sin(uT * 1.7 + vTag.w * 6.2832)));
        else outgoingLight += diffuseColor.rgb * uLit;
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'octagon-stage';
  return m;
}

/** The canvas, a weave to it close to */
export function floorMaterial(own: StageUniforms, paint: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map: paint, roughness: 0.86, envMapIntensity: 0.5 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;\nuniform float uLit;\nuniform vec3 uSpot;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 weave = vAt * 190.0;
        float fine = clamp(1.0 - max(fwidth(weave.x), fwidth(weave.y)) * 0.9, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 + 0.07 * fine * (sin(weave.x * 3.1416) * sin(weave.y * 3.1416));`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uLit * (1.12 - 0.02 * dot(vAt, vAt));\noutgoingLight *= mix(1.0, 0.2 + 0.85 * (1.0 - smoothstep(1.3, 5.4, length(vAt - uSpot.xy))), uSpot.z);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'octagon-floor';
  return m;
}

/** The chain link: black wire in diamonds, worked out as so much of each pixel, so it's a fence close to and a shade of grey
    from the far side of the lawn, and never a shimmer in between */
export function wireMaterial(own: StageUniforms) {
  const m = new THREE.MeshBasicMaterial({ color: '#0b0d11', transparent: true, side: THREE.DoubleSide, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SWING}`).replace('#include <begin_vertex>', 'vec3 transformed = swung(position);\nvTag = tag;\nvOn = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${UNSEEN}
        // how much of what a pixel takes in, of a stripe that's \`w\` of the way across every one
        float stripes(float x, float w) {
          float f = max(fwidth(x), 1e-4);
          float a = x - 0.5 * f, b = x + 0.5 * f;
          return clamp((floor(b) * w + min(fract(b), w) - floor(a) * w - min(fract(a), w)) / f, 0.0, 1.0);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 d = vec2(vOn.x + vOn.y, vOn.x - vOn.y) / 0.078;
        float wire = 1.0 - (1.0 - stripes(d.x, 0.075)) * (1.0 - stripes(d.y, 0.075));
        diffuseColor.a = wire * (1.0 - unseenOf());
        if (diffuseColor.a < 0.004) discard;`,
      );
  };
  m.customProgramCacheKey = () => 'octagon-wire';
  return m;
}
