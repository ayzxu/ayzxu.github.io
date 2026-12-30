/* Moore's War: everything you see. All of it is drawn here, shape by shape,
   onto a 2D canvas: no pictures are loaded. Two looks from the one set of
   drawings: in colour (the modern theme), and in greys that are then
   dithered down to black and white, a pixel to a point, for the classic one.

   The desk is drawn in its own units: WIDTH across, VIEW_H high, the wire
   the programs walk at GROUND. A thing is drawn facing right, its feet at
   (0, 0), up being minus; theirs are drawn the same and turned round. */

import { ERAS, FRONT, WIDTH, type SpecialKind } from './data';
import { OVERHEAT, dirOf, frontOf, specOf, type Game, type Happening, type Side, type Unit } from './sim';

export type Look = 'classic' | 'modern';

export const VIEW_H = 300;
const GROUND = 236;
const TAU = Math.PI * 2;

/* --- colours -------------------------------------------------------------------- */

type Team = { body: string; body2: string };
type Mat = { a: string; b: string; glow: string };
type Scene = { sky: [string, string]; far: string; far2: string; ground: string; ground2: string; wire: string };
type Pal = {
  ink: string;
  paper: string;
  glass: string;
  red: string;
  gold: string;
  smoke: string;
  hp: string;
  team: [Team, Team];
  mat: Mat[];
  scene: Scene[];
};

const MODERN: Pal = {
  ink: '#1c1e2b',
  paper: '#fbfaf5',
  glass: '#e9f6ff',
  red: '#e5484d',
  gold: '#f5b83d',
  smoke: '#c9c9d2',
  hp: '#3ecf6e',
  team: [
    { body: '#4f8ff7', body2: '#2c5fc4' },
    { body: '#f0624f', body2: '#b53a2c' },
  ],
  mat: [
    { a: '#e0aa46', b: '#9a6a22', glow: '#fff1c2' },
    { a: '#9db1ad', b: '#5b6f70', glow: '#ffb84d' },
    { a: '#e9dfc6', b: '#b3a582', glow: '#63f58f' },
    { a: '#e2e2e6', b: '#a3a3ad', glow: '#7fd4ff' },
    { a: '#565c78', b: '#2c3046', glow: '#62f2ff' },
  ],
  scene: [
    { sky: ['#f6e7c8', '#ecc98c'], far: '#dcb673', far2: '#c79c58', ground: '#b98a4e', ground2: '#96693a', wire: '#5d3f1f' },
    { sky: ['#e3ece4', '#b7cbc3'], far: '#a3b9b0', far2: '#8aa39a', ground: '#7d8f86', ground2: '#647870', wire: '#2f3d3a' },
    { sky: ['#1f2059', '#6d4ea0'], far: '#4a3f8c', far2: '#3a2f78', ground: '#2f8f5b', ground2: '#237247', wire: '#12351f' },
    { sky: ['#7cc3c0', '#b4e2d8'], far: '#69b0ad', far2: '#579d9b', ground: '#8f8fa0', ground2: '#757588', wire: '#3b3b4a' },
    { sky: ['#bcdcff', '#f7d9ea'], far: '#a9c6ee', far2: '#93b0de', ground: '#c9cede', ground2: '#a9b0c6', wire: '#5a6385' },
  ],
};

/* Greys, for the dither: black, white, and the three even patterns between */
const G = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff'];
/* (what's behind is left as line on white, so the greys are the programs' and the machines') */
const BW_SCENE: Scene = { sky: [G[4], G[4]], far: G[4], far2: G[4], ground: G[4], ground2: G[4], wire: G[0] };
const CLASSIC: Pal = {
  ink: G[0],
  paper: G[4],
  glass: G[4],
  red: G[0],
  gold: G[4],
  smoke: G[4],
  hp: G[0],
  team: [
    { body: G[4], body2: G[3] },
    { body: G[1], body2: G[0] },
  ],
  mat: [0, 1, 2, 3, 4].map(() => ({ a: G[3], b: G[2], glow: G[4] })),
  scene: [0, 1, 2, 3, 4].map(() => BW_SCENE),
};

/* --- the pen ---------------------------------------------------------------------- */

let c: CanvasRenderingContext2D;
let P: Pal = MODERN;
/** the look being drawn */
let BW = false;

const fill = (tone: string) => {
  c.fillStyle = tone;
  c.fill();
};
const stroke = (w = 1.4, tone = P.ink) => {
  c.lineWidth = w;
  c.strokeStyle = tone;
  c.stroke();
};

function rrPath(x: number, y: number, w: number, h: number, r: number) {
  const q = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + q, y);
  c.lineTo(x + w - q, y);
  c.arcTo(x + w, y, x + w, y + q, q);
  c.lineTo(x + w, y + h - q);
  c.arcTo(x + w, y + h, x + w - q, y + h, q);
  c.lineTo(x + q, y + h);
  c.arcTo(x, y + h, x, y + h - q, q);
  c.lineTo(x, y + q);
  c.arcTo(x, y, x + q, y, q);
  c.closePath();
}

function box(x: number, y: number, w: number, h: number, tone: string | null, r = 0, lw = 1.4) {
  if (r > 0) rrPath(x, y, w, h, r);
  else {
    c.beginPath();
    c.rect(x, y, w, h);
  }
  if (tone) fill(tone);
  if (lw > 0) stroke(lw);
}

function disc(x: number, y: number, r: number, tone: string | null, lw = 1.4) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (tone) fill(tone);
  if (lw > 0) stroke(lw);
}

function poly(pts: number[], tone: string | null, lw = 1.4, close = true) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  if (close) c.closePath();
  if (tone) fill(tone);
  if (lw > 0) stroke(lw);
}

function seg(x1: number, y1: number, x2: number, y2: number, w = 1.4, tone = P.ink) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.lineCap = 'round';
  stroke(w, tone);
  c.lineCap = 'butt';
}

function gear(r: number, teeth: number, tone: string, lw = 1.4, tall = 3) {
  c.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU;
    const w = TAU / teeth;
    for (const [da, rr] of [
      [-0.3, r],
      [-0.18, r + tall],
      [0.18, r + tall],
      [0.3, r],
    ]) {
      const x = Math.cos(a + da * w * 1.6) * rr;
      const y = Math.sin(a + da * w * 1.6) * rr;
      if (i === 0 && da === -0.3) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
  }
  c.closePath();
  fill(tone);
  if (lw > 0) stroke(lw);
}

/** A pair of eyes, looking the way it's going */
function eyes(x: number, y: number, gap: number, r = 2.1, cross = false) {
  for (const dx of [0, gap]) {
    disc(x + dx, y, r, P.paper, 0.9);
    disc(x + dx + r * 0.3, y, r * 0.45, P.ink, 0);
    // (a brow, when it's a bad-tempered one)
    if (cross) seg(x + dx - r, y - r - 0.6, x + dx + r, y - r + 0.9, 1.1);
  }
}

/** Two stubby legs down to the wire from (xa, top) and (xb, top) */
function legs(xa: number, xb: number, top: number, ph: number, moving: boolean, lw = 2.1, foot = 3) {
  for (const [x, o] of [
    [xa, 0],
    [xb, Math.PI],
  ]) {
    const a = ph * TAU + o;
    const dx = moving ? Math.sin(a) * 3 : 0;
    const up = moving ? Math.max(0, Math.cos(a)) * 2.2 : 0;
    seg(x, top, x + dx, -up - 1, lw);
    seg(x + dx - 0.6, -up - 0.8, x + dx + foot, -up - 0.8, lw + 0.3);
  }
}

/** A blow, `k` of the way through: out fast, back slow (0…1…0) */
const jab = (k: number) => (k <= 0 ? 0 : k < 0.35 ? Math.sin((k / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (k - 0.35) / 0.5));

/* --- the programs ----------------------------------------------------------------- */

type Pose = { ph: number; moving: boolean; k: number; t: number; T: Team; M: Mat };

/* a sprite, sixteen-bit-less: ten by ten, two frames of legs */
const SPRITE = ['..XXXXXX..', '.HHHHHHHH.', '.XooXXooX.', '.XopXXopX.', '.XXXXXXXX.', '..XXXXXX..', '.XXXXXXXX.', 'XXXXXXXXXX'];
const SPRITE_LEGS = [
  ['.XX....XX.', '.XX....XX.'],
  ['..XX..XX..', '.XX....XX.'],
];

const ART: Record<string, (p: Pose) => void> = {
  cog({ ph, moving, k, T, M }) {
    const j = jab(k) * 8;
    legs(-4, 4, -9, ph, moving);
    c.save();
    c.translate(j, -18 - (moving ? Math.abs(Math.sin(ph * TAU)) * 1.2 : 0));
    c.save();
    c.rotate(ph * TAU * 0.5 + jab(k) * 2.5);
    gear(8.5, 8, T.body);
    disc(0, 0, 3, M.a, 1.1);
    c.restore();
    eyes(1.5, -1.5, 5.2, 2);
    c.restore();
  },
  flinger({ ph, moving, k, T, M }) {
    legs(-4, 4, -8, ph, moving);
    box(-7, -23, 14, 15, T.body, 2);
    box(-7, -15, 14, 3, T.body2, 0, 0);
    // the deck it deals from
    box(-5.5, -28, 11, 5, P.paper, 1, 1.1);
    seg(-3, -25.5, 3, -25.5, 0.8);
    disc(-8, -13, 2.2, M.a, 1.1);
    eyes(1, -19, 5, 1.9);
    const a = -2.3 + jab(k) * 2.4;
    const hx = 6 + Math.cos(a) * 9;
    const hy = -18 + Math.sin(a) * 9;
    seg(6, -18, hx, hy, 2);
    if (k <= 0 || k < 0.35) box(hx - 2, hy - 3.5, 4.5, 6, P.paper, 0, 1);
  },
  engine({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-7, 7, -9, ph, moving, 3.4, 5);
    // the ram
    seg(10, -27, 14 + j * 11, -27, 3);
    box(14 + j * 11, -32, 8, 10, M.a, 2);
    box(-13, -50, 26, 42, T.body, 3, 1.6);
    box(-13, -50, 26, 7, T.body2, 0, 0);
    box(-13, -50, 26, 42, null, 3, 1.6);
    for (let r = 0; r < 3; r++) {
      for (let q = 0; q < 3; q++) {
        const x = -7 + q * 7;
        const y = -36 + r * 9;
        disc(x, y, 3, M.a, 1);
        const a = t * (1.5 + q) + r * 2 + ph * 4;
        seg(x, y, x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, 1);
      }
    }
    box(-4, -57, 8, 7, M.b, 1);
    eyes(1, -46.5, 6, 1.9, true);
  },
  valve({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-3.5, 3.5, -7, ph, moving, 1.8);
    box(-7, -13, 14, 6, T.body, 1.5);
    rrPath(-6, -33, 12, 21, 6);
    fill(P.glass);
    // the filament, alight
    c.beginPath();
    c.moveTo(-2.5, -14);
    c.lineTo(-2.5, -22);
    c.lineTo(0, -25 - Math.sin(t * 9) * 0.6);
    c.lineTo(2.5, -22);
    c.lineTo(2.5, -14);
    stroke(1.6, BW ? P.ink : M.glow);
    rrPath(-6, -33, 12, 21, 6);
    stroke(1.4);
    eyes(0, -28, 4.2, 1.6);
    if (j > 0.3) {
      const x = 8 + j * 10;
      poly([7, -24, x - 5, -27, x - 3, -22, x + 3, -24], null, 1.6, false);
      disc(x + 3, -24, 1.6, BW ? P.paper : M.glow, 1);
    }
  },
  reel({ ph, moving, k, T, M }) {
    const j = jab(k);
    legs(-4, 4, -9, ph, moving);
    // tape, lashed out
    c.beginPath();
    c.moveTo(6, -14);
    c.quadraticCurveTo(12 + j * 8, -8 - j * 14, 15 + j * 14, -16 - j * 4);
    stroke(2.2, P.ink);
    disc(0, -19, 10, T.body);
    c.save();
    c.translate(0, -19);
    c.rotate(ph * TAU * 0.6 + j * 3);
    for (let i = 0; i < 3; i++) disc(Math.cos((i / 3) * TAU) * 5.6, Math.sin((i / 3) * TAU) * 5.6, 2.2, T.body2, 1);
    c.restore();
    disc(0, -19, 2.6, M.a, 1.1);
    eyes(2.5, -24, 4.6, 1.7);
  },
  mainframe({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-9, 9, -9, ph, moving, 3.4, 5);
    c.save();
    c.translate(0, -8);
    c.rotate(j * 0.22);
    box(-17, -40, 34, 40, T.body, 2, 1.6);
    box(-14, -18, 28, 14, T.body2, 1, 1);
    // its reels are its eyes
    for (const x of [-7.5, 7.5]) {
      disc(x, -29, 6, P.paper, 1.2);
      c.save();
      c.translate(x, -29);
      c.rotate(t * 2.2 + x);
      for (let i = 0; i < 3; i++) disc(Math.cos((i / 3) * TAU) * 3.4, Math.sin((i / 3) * TAU) * 3.4, 1.2, P.ink, 0);
      c.restore();
      disc(x + 1, -29, 1.4, P.ink, 0);
    }
    for (let i = 0; i < 10; i++) {
      const on = Math.sin(t * 5 + i * 1.9) > 0.1;
      box(-12 + (i % 5) * 5.2, -15.5 + Math.floor(i / 5) * 5.5, 3, 3, on ? M.glow : P.ink, 0, 0);
    }
    c.restore();
  },
  sprite({ ph, moving, k, T, M }) {
    const s = 2.2;
    const rows = SPRITE.concat(SPRITE_LEGS[moving && ph % 0.5 < 0.25 ? 1 : 0]);
    const j = jab(k);
    c.save();
    c.translate(-5 * s + j * 5, -rows.length * s);
    const cell = (x: number, y: number, tone: string, grow = 0) => {
      c.fillStyle = tone;
      c.fillRect(x * s - grow, y * s - grow, s + grow * 2, s + grow * 2);
    };
    for (const pass of [1, 0]) {
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          if (pass) cell(x, y, P.ink, 1.2);
          else cell(x, y, ch === 'o' ? (BW ? P.ink : P.paper) : ch === 'p' ? (BW ? P.paper : P.ink) : ch === 'H' ? T.body2 : T.body, 0.05);
        }
      });
    }
    // a sword, three squares long
    const a = -1.25 + j * 1.5;
    for (const pass of [1, 0]) {
      for (let i = 1; i <= 4; i++) {
        const x = 10 + Math.cos(a) * i * 1.05;
        const y = 6.2 + Math.sin(a) * i * 1.05;
        if (pass) cell(x, y, P.ink, 1.2);
        else cell(x, y, i === 1 ? M.b : P.paper, 0.05);
      }
    }
    c.restore();
  },
  joystick({ ph, moving, k, T }) {
    const j = jab(k);
    legs(-5, 5, -6, ph, moving);
    const tx = 1 + j * 7;
    seg(1, -15, tx, -29 + j * 3, 2.6);
    disc(tx, -30 + j * 3, 4, BW ? T.body2 : P.red);
    box(-10, -16, 20, 10, T.body, 2.5);
    disc(-5.5, -17, 2.4, BW ? P.ink : P.red, 1);
    eyes(1.5, -11, 4.6, 1.7);
  },
  cartridge({ ph, moving, k, T, M }) {
    const j = jab(k);
    legs(-8, 8, -9, ph, moving, 3.4, 5);
    c.save();
    c.translate(0, -8);
    c.rotate(j * 0.3);
    c.translate(j * 4, 0);
    poly([-15, 0, -15, -38, -11, -38, -11, -42, 11, -42, 11, -38, 15, -38, 15, 0], T.body, 1.6);
    box(-11, -3.5, 22, 3.5, M.a, 0, 1);
    for (let i = 0; i < 6; i++) seg(-8 + i * 3.2, -3, -8 + i * 3.2, -0.8, 0.9);
    box(-11, -35, 22, 17, P.paper, 1, 1.1);
    eyes(-2.5, -26, 7, 2.4, true);
    for (let i = 0; i < 3; i++) seg(-10, -14 + i * 3.4, 10, -14 + i * 3.4, 1, T.body2);
    c.restore();
  },
  pointer({ ph, moving, k, T }) {
    const j = jab(k);
    legs(-5, 1, -9, ph, moving);
    c.save();
    c.translate(-6 + j * 9, -9);
    c.rotate(0.15 + j * 0.75);
    poly([9, -25, 9, -5, 4.5, -9.5, 1, -1.5, -2.5, -3, 1, -10.5, -5, -10.5], T.body, 1.6);
    eyes(3.2, -13, 3.6, 1.5);
    c.restore();
    if (j > 0.6) {
      c.beginPath();
      c.arc(15, -22, (j - 0.6) * 16, -1, 1);
      stroke(1.2);
    }
  },
  spray({ ph, moving, k, T, M }) {
    const j = jab(k);
    legs(-4, 4, -8, ph, moving);
    box(-6.5, -27, 13, 19, T.body, 2.5);
    box(-6.5, -21, 13, 5, T.body2, 0, 0);
    box(-6.5, -27, 13, 19, null, 2.5);
    box(-4, -31.5, 8, 5, M.a, 1.5, 1.1);
    box(2.5, -33.5, 4.5, 2.4, P.ink, 0, 0);
    eyes(0.5, -12.5, 4.4, 1.7);
    if (j > 0.2) for (let i = 0; i < 5; i++) disc(9 + i * 3 * j + (i % 2) * 2, -33 + ((i * 7) % 5) - 2, 1 + (i % 3) * 0.6, BW ? P.ink : T.body, 0);
  },
  trash({ ph, moving, k, T, M }) {
    const j = jab(k);
    legs(-8, 8, -9, ph, moving, 3.4, 5);
    c.save();
    c.translate(j * 5, -8);
    poly([-12, 0, 12, 0, 15, -31, -15, -31], T.body, 1.6);
    for (const x of [-7, 0, 7]) seg(x, -4, x * 1.15, -27, 1.1, P.ink);
    // (what's inside, when the lid's up)
    if (j > 0.05) poly([-15, -31, 15, -31, 13, -31 - j * 9, -13, -31 - j * 3], P.ink, 0);
    eyes(1, -22 + j * 2, 7, 2.3, true);
    c.save();
    c.translate(-16, -32);
    c.rotate(-j * 0.75);
    box(-1, -5, 34, 5.5, T.body2, 2, 1.5);
    box(12, -9, 8, 4.5, M.a, 1.5, 1.1);
    c.restore();
    c.restore();
  },
  chatbot({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-4, 4, -11, ph, moving, 1.8);
    c.save();
    c.translate(j * 7, -12 + Math.sin(t * 5) * 0.8);
    const g = 1 + j * 0.25;
    c.scale(g, g);
    poly([-5, -3, -8, 4, 0, -3], T.body, 1.4);
    box(-11, -19, 22, 17, T.body, 6.5);
    seg(0, -19, 0, -24, 1.4);
    disc(0, -25, 1.8, BW ? P.paper : M.glow, 1);
    eyes(-2.5, -11.5, 6.5, 2.2);
    seg(-2, -6, 4, -6, 1.2);
    c.restore();
  },
  router({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-6, 6, -8, ph, moving);
    for (const [x, lean] of [
      [-8, -0.25],
      [0, 0],
      [8, 0.25 + j * 0.5],
    ]) {
      seg(x, -18, x + lean * 12, -31, 1.8);
      disc(x + lean * 12, -31.5, 1.7, BW ? P.paper : M.glow, 1);
    }
    box(-12, -19, 24, 11, T.body, 3);
    for (let i = 0; i < 4; i++) box(-10 + i * 3.4, -11.5, 2, 2, Math.sin(t * 8 + i * 2) > 0 ? (BW ? P.ink : M.glow) : T.body2, 0, 0);
    eyes(3.5, -14.5, 4.6, 1.6);
    if (j > 0.25) {
      for (let i = 1; i <= 2; i++) {
        c.beginPath();
        c.arc(12, -31, i * 4.5 * j + 2, -0.9, 0.9);
        stroke(1.3, BW ? P.ink : M.glow);
      }
    }
  },
  rack({ ph, moving, k, t, T, M }) {
    const j = jab(k);
    legs(-8, 8, -9, ph, moving, 3.4, 5);
    c.save();
    c.translate(0, -8);
    c.rotate(j * 0.24);
    box(-13, -46, 26, 46, T.body, 2, 1.6);
    for (let i = 0; i < 6; i++) {
      const y = -43 + i * 7;
      if (i === 0) {
        eyes(-3, y + 3.5, 8, 2.3, true);
        continue;
      }
      box(-10.5, y, 21, 5, T.body2, 1, 0.9);
      const on = Math.sin(t * 6 + i * 2.3) > -0.2;
      box(-8.5, y + 1.5, 2.2, 2.2, on ? (BW ? P.paper : M.glow) : P.ink, 0, 0);
      seg(-3, y + 2.6, 8, y + 2.6, 0.9, BW ? P.paper : P.ink);
    }
    c.restore();
  },
};

/** One of the programs, feet at (0, 0), facing right; `side` is whose it is */
function drawUnitArt(era: number, slot: number, side: Side, ph: number, moving: boolean, k: number, t: number) {
  ART[ERAS[era].units[slot].art]({ ph, moving, k, t, T: P.team[side], M: P.mat[era] });
}

/* --- what they throw ---------------------------------------------------------------- */

function drawShot(era: number, turret: boolean, side: Side, p: number, t: number) {
  const T = P.team[side];
  const M = P.mat[era];
  const hot = BW ? P.paper : M.glow;
  if (turret) {
    if (era === 0) disc(0, 0, 3, M.a, 1.2);
    else if (era === 1) {
      poly([-6, -2, -2, 2, 2, -2, 6, 2], null, 1.8, false);
      disc(6, 2, 1.5, hot, 0.8);
    } else if (era === 2) box(-2.5, -2.5, 5, 5, hot, 0, 1.2);
    else if (era === 3) {
      c.rotate(t * 9);
      box(-4, -4, 8, 8, T.body, 1, 1.2);
      box(-2.5, -4, 5, 3, P.paper, 0, 0.8);
    } else disc(0, 0, 2.6, hot, 1.2);
    return;
  }
  if (era === 0) {
    c.rotate(p * 9);
    box(-2.5, -3.5, 5, 7, P.paper, 0, 1);
  } else if (era === 1) {
    c.beginPath();
    c.moveTo(-6, 0);
    c.quadraticCurveTo(-2, -5, 0, 0);
    c.quadraticCurveTo(2, 5, 6, 0);
    stroke(2.2);
  } else if (era === 2) box(-2.2, -2.2, 4.4, 4.4, BW ? P.paper : P.gold, 0, 1.2);
  else if (era === 3) {
    disc(0, 0, 2.8, T.body, 1.1);
    disc(-4, 1, 1.5, T.body, 0.8);
    disc(-7, -1, 1, T.body, 0.6);
  } else {
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(-6 + i * 3.4, 0, 3.4, -0.95, 0.95);
      stroke(1.3, BW ? P.ink : M.glow);
    }
  }
}

/* --- the machines --------------------------------------------------------------------- */

/** A face on a screen: how it's doing */
function face(x: number, y: number, s: number, hp: number, tone: string) {
  const mood = hp > 0.6 ? 1 : hp > 0.3 ? 0 : -1;
  const dot = (dx: number, dy: number) => {
    c.fillStyle = tone;
    c.fillRect(x + dx * s, y + dy * s, s, s * (hp <= 0 ? 0.5 : 2));
  };
  dot(-3, -3);
  dot(2, -3);
  c.beginPath();
  c.moveTo(x - 3 * s, y + (2 - mood * 0.6) * s);
  c.quadraticCurveTo(x, y + (2 + mood * 2.4) * s, x + 3 * s, y + (2 - mood * 0.6) * s);
  stroke(s * 0.8, tone);
}

/** Their machine, or yours: drawn with its front at x = 0, facing right */
function drawBase(era: number, side: Side, hp: number, t: number) {
  const T = P.team[side];
  const M = P.mat[era];
  const hot = BW ? P.paper : M.glow;
  const blink = (i: number, rate = 4) => Math.sin(t * rate + i * 2.1) > 0;

  // the way out, and the lean-to it's in
  box(-52, -58, 52, 58, M.a, 0, 1.6);
  poly([-56, -58, 4, -58, -2, -66, -50, -66], M.b, 1.6);
  rrPath(-30, -44, 26, 60, 12);
  fill(P.ink);
  box(-46, -50, 12, 9, T.body, 1, 1.2);

  if (era === 0) {
    // an engine of brass: wheels in columns, a chimney, a crank
    box(-124, -150, 72, 150, T.body, 3, 1.8);
    box(-124, -150, 72, 10, T.body2, 0, 0);
    box(-124, -12, 72, 12, T.body2, 0, 0);
    box(-124, -150, 72, 150, null, 3, 1.8);
    for (let q = 0; q < 3; q++) {
      seg(-108 + q * 20, -134, -108 + q * 20, -18, 1.2);
      for (let r = 0; r < 5; r++) {
        c.save();
        c.translate(-108 + q * 20, -124 + r * 24);
        c.rotate((t * (0.6 + q * 0.3) + r) * ((q + r) % 2 ? 1 : -1));
        gear(6.5, 8, M.a, 1.1, 2.4);
        disc(0, 0, 2, M.b, 0.9);
        c.restore();
      }
    }
    box(-112, -176, 16, 26, M.b, 1, 1.6);
    box(-115, -180, 22, 6, M.a, 1, 1.4);
    // a gauge: how it's holding up
    disc(-70, -160, 9, P.paper, 1.5);
    seg(-70, -160, -70 + Math.cos(Math.PI * (1 - hp)) * -6.5, -160 - Math.sin(Math.PI * Math.max(0.02, hp)) * 6.5, 1.5);
    seg(-126, -70, -134, -70, 2.4);
    seg(-134, -70, -134 + Math.cos(t * 2) * 2, -82 + Math.sin(t * 2) * 6, 2.4);
  } else if (era === 1) {
    // a room of cabinets: valves along the top, tape going round, lights
    box(-124, -140, 72, 140, T.body, 2, 1.8);
    for (let i = 0; i < 3; i++) {
      const x = -112 + i * 24;
      box(x - 7, -146, 14, 6, M.b, 1, 1.2);
      rrPath(x - 6, -170, 12, 25, 6);
      fill(P.glass);
      seg(x - 2, -148, x - 2, -158, 1.3, blink(i, 6) ? hot : P.ink);
      seg(x + 2, -148, x + 2, -158, 1.3, blink(i, 6) ? hot : P.ink);
      rrPath(x - 6, -170, 12, 25, 6);
      stroke(1.4);
    }
    for (const x of [-106, -72]) {
      disc(x, -110, 13, P.paper, 1.5);
      c.save();
      c.translate(x, -110);
      c.rotate(t * 1.6 * (x < -100 ? 1 : -1));
      for (let i = 0; i < 3; i++) disc(Math.cos((i / 3) * TAU) * 7, Math.sin((i / 3) * TAU) * 7, 2.8, T.body2, 1);
      c.restore();
      disc(x, -110, 3, M.a, 1.1);
    }
    box(-118, -84, 60, 34, T.body2, 1, 1.2);
    const lit = Math.round(hp * 24);
    for (let i = 0; i < 24; i++) box(-114 + (i % 8) * 6.8, -79 + Math.floor(i / 8) * 9, 4, 5, i < lit ? (blink(i) ? hot : M.a) : P.ink, 0, 0);
    for (let i = 0; i < 5; i++) seg(-116, -40 + i * 7, -60, -40 + i * 7, 1, P.ink);
  } else if (era === 2) {
    // a home computer: all keyboard, a television on top of it
    box(-126, -46, 74, 46, M.a, 3, 1.8);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 9; q++) box(-121 + q * 7.2 + r * 1.5, -40 + r * 8, 5.4, 5.6, r === 2 && q > 6 ? T.body : P.paper, 1, 0.9);
    box(-104, -15, 34, 6, P.paper, 1, 0.9);
    box(-126, -46, 74, 6, T.body, 0, 1.2);
    box(-122, -140, 66, 92, T.body, 6, 1.8);
    box(-116, -134, 44, 68, P.ink, 8, 1.2);
    face(-94, -100, 3.2, hp, BW ? P.paper : M.glow);
    for (let i = 0; i < 3; i++) disc(-64, -126 + i * 11, 3, i === 0 ? (BW ? P.paper : P.red) : M.b, 1);
    for (let i = 0; i < 5; i++) seg(-116, -60 + i * 2, -74, -60 + i * 2, 0.8);
    seg(-96, -140, -112, -166, 1.6);
    seg(-90, -140, -72, -168, 1.6);
    disc(-93, -141, 4, M.b, 1.3);
  } else if (era === 3) {
    // the beige box with a face: a screen, a slot for a disk, a mouse on its lead
    box(-124, -8, 72, 8, M.b, 2, 1.6);
    box(-122, -152, 68, 146, M.a, 7, 1.8);
    box(-116, -146, 56, 62, P.ink, 5, 1.2);
    box(-113, -143, 50, 56, P.paper, 3, 0);
    box(-113, -143, 50, 7, T.body, 0, 0);
    for (let i = 0; i < 3; i++) seg(-110, -141.5 + i * 2, -96, -141.5 + i * 2, 0.7, P.paper);
    face(-88, -112, 3.2, hp, P.ink);
    box(-96, -66, 34, 4, P.ink, 2, 0);
    box(-116, -70, 12, 9, T.body, 1, 1.1);
    for (let i = 0; i < 6; i++) seg(-116 + i * 9.5, -22, -116 + i * 9.5, -12, 1);
    c.beginPath();
    c.moveTo(-124, -30);
    c.bezierCurveTo(-140, -30, -128, -4, -146, -4);
    stroke(1.3);
    box(-158, -10, 16, 10, M.a, 4, 1.4);
    seg(-150, -10, -150, -6, 1);
  } else {
    // somebody else's computers, floors of them, and the weather over it
    box(-124, -138, 72, 138, M.b, 2, 1.8);
    for (let r = 0; r < 9; r++) {
      const y = -132 + r * 14.4;
      box(-119, y, 62, 10.5, M.a, 1.5, 1);
      for (let i = 0; i < 6; i++) {
        const ok = (r * 6 + i) / 54 < hp;
        box(-115 + i * 5, y + 3.6, 3, 3, ok ? (blink(r * 6 + i, 5) ? hot : T.body) : BW ? P.ink : P.red, 0, 0);
      }
      seg(-80, y + 3.5, -62, y + 3.5, 0.9, P.ink);
      seg(-80, y + 6.5, -62, y + 6.5, 0.9, P.ink);
    }
    seg(-70, -138, -70, -164, 1.6);
    for (let i = 1; i <= 2; i++) {
      c.beginPath();
      c.arc(-70, -164, 4 + i * 4 + Math.sin(t * 3) * 1, -2.4, -0.7);
      stroke(1.2, BW ? P.ink : hot);
    }
    c.save();
    c.translate(-98 + Math.sin(t * 0.7) * 3, -162);
    c.beginPath();
    c.arc(-12, 2, 9, 0, TAU);
    c.arc(0, -4, 12, 0, TAU);
    c.arc(13, 2, 8, 0, TAU);
    c.rect(-12, 3, 25, 8);
    fill(P.paper);
    c.beginPath();
    c.arc(-12, 2, 9, Math.PI * 0.5, Math.PI * 1.4);
    c.arc(0, -4, 12, Math.PI * 1.15, Math.PI * 1.9);
    c.arc(13, 2, 8, Math.PI * 1.6, Math.PI * 0.5);
    c.closePath();
    stroke(1.5);
    c.restore();
  }

  // whose it is: a flag off the front
  seg(-6, -66, -6, -92, 1.6);
  poly([-6, -92, 12, -87, -6, -81], T.body, 1.3);
}

function drawTurret(era: number, side: Side, kick: number) {
  const T = P.team[side];
  const M = P.mat[era];
  const hot = BW ? P.paper : M.glow;
  // the shelf it stands on
  poly([-10, 8, 12, 8, 12, 11, -10, 15], M.b, 1.3);
  c.save();
  c.translate(-kick * 2.5, 0);
  if (era === 0) {
    box(-6, -2, 12, 10, T.body, 2);
    c.save();
    c.translate(0, -2);
    c.rotate(-0.9 + kick * 1.3);
    seg(0, 0, 0, -12, 2.2);
    disc(0, -13, 3.6, M.a, 1.2);
    c.restore();
  } else if (era === 1) {
    box(-6, 2, 12, 6, T.body, 1.5);
    for (let i = 0; i < 4; i++) box(-4.5 + i * 0.4, -1 - i * 3.6, 9 - i * 0.8, 3, M.a, 1.5, 1);
    disc(0, -14, 3.4 + kick * 1.5, hot, 1.2);
  } else if (era === 2) {
    box(-8, -10, 16, 18, T.body, 3);
    box(-5.5, -7.5, 11, 10, P.ink, 2.5, 0);
    box(-2, -4.5, 4, 4, kick > 0.2 ? hot : M.b, 0, 0);
  } else if (era === 3) {
    box(-9, -6, 19, 14, T.body, 2);
    box(-1, -1, 10, 2.6, P.ink, 1, 0);
    box(-6, 3, 3, 2.4, kick > 0.2 ? hot : M.b, 0, 0);
  } else {
    box(-3, 0, 6, 8, T.body, 1);
    c.save();
    c.translate(0, -2);
    c.rotate(0.5);
    c.beginPath();
    c.arc(0, 0, 9, Math.PI * 0.5 - 1.25, Math.PI * 0.5 + 1.25, true);
    c.closePath();
    fill(T.body);
    stroke(1.3);
    seg(0, 0, 0, -9.5, 1.3);
    disc(0, -10.5, 1.8 + kick, hot, 1);
    c.restore();
  }
  c.restore();
}

/* --- behind it all ----------------------------------------------------------------------- */

const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The country the wire runs through: what's far off, for the age you're in.
    Drawn across [x0, x1] of its own slow-moving ground. */
function drawFar(era: number, x0: number, x1: number, t: number) {
  const S = P.scene[era];
  const hill = (y: number, amp: number, len: number, tone: string, lw: number) => {
    c.beginPath();
    c.moveTo(x0, GROUND);
    for (let x = x0; x <= x1 + 8; x += 8) c.lineTo(x, y + Math.sin(x / len) * amp + Math.sin(x / (len * 0.37) + 2) * amp * 0.4);
    c.lineTo(x1 + 8, GROUND);
    c.closePath();
    fill(tone);
    if (lw) stroke(lw, BW ? P.ink : S.far2);
  };
  const each = (step: number, fn: (x: number, i: number) => void) => {
    for (let i = Math.floor(x0 / step) - 1; i <= Math.ceil(x1 / step) + 1; i++) fn(i * step + noise(i + era * 9) * step * 0.5, i);
  };
  const lw = BW ? 1 : 0;
  if (era === 0) {
    hill(176, 14, 160, S.far, lw);
    each(210, (x, i) => {
      // mills, each with its chimney and what comes out of it
      const h = 44 + noise(i) * 26;
      box(x, GROUND - 60 - h, 9, h + 20, S.far2, 0, lw);
      box(x - 26, GROUND - 78, 58, 40, S.far2, 0, lw);
      poly([x - 26, GROUND - 78, x - 12, GROUND - 90, x - 12, GROUND - 78, x + 2, GROUND - 90, x + 2, GROUND - 78], S.far2, lw);
      for (let k = 0; k < 4; k++) {
        const a = (t * 0.25 + k / 4 + noise(i)) % 1;
        disc(x + 4 + a * 22, GROUND - 64 - h - a * 30, 4 + a * 7, BW ? P.paper : S.far, BW ? 0.8 : 0);
      }
    });
    each(520, (x) => {
      // and a clock tower, keeping everyone to time
      box(x + 120, GROUND - 150, 26, 110, S.far2, 0, lw);
      poly([x + 116, GROUND - 150, x + 133, GROUND - 176, x + 150, GROUND - 150], S.far2, lw);
      disc(x + 133, GROUND - 132, 8, BW ? P.paper : S.far, BW ? 1 : 0);
      seg(x + 133, GROUND - 132, x + 133 + Math.cos(t * 0.2) * 5, GROUND - 132 + Math.sin(t * 0.2) * 5, 1, BW ? P.ink : S.far2);
    });
    hill(204, 8, 90, S.far2, lw);
  } else if (era === 1) {
    hill(180, 10, 210, S.far, lw);
    each(260, (x, i) => {
      // masts, and the wires between them
      const h = 90 + noise(i) * 40;
      const y = GROUND - 40;
      poly([x - 12, y, x, y - h, x + 12, y], null, 1.2, true);
      for (let k = 1; k < 5; k++) {
        const w = 12 * (1 - k / 5);
        seg(x - w, y - (h * k) / 5, x + w, y - (h * k) / 5, 1, BW ? P.ink : S.far2);
      }
      if (Math.sin(t * 3 + i) > 0.3) disc(x, y - h - 2, 2, BW ? P.ink : P.red, 0);
      c.beginPath();
      c.moveTo(x, y - h * 0.8);
      c.quadraticCurveTo(x + 130, y - h * 0.5, x + 260, y - h * 0.8);
      stroke(0.8, BW ? P.ink : S.far2);
    });
    hill(206, 6, 120, S.far2, lw);
  } else if (era === 2) {
    // hills in steps, clouds in squares, a sun with corners
    const u = 12;
    c.fillStyle = BW ? P.paper : '#ffd866';
    for (const [dx, dy, w, h] of [
      [1, 0, 3, 5],
      [0, 1, 5, 3],
    ]) c.fillRect(x0 + (x1 - x0) * 0.7 + dx * u, 34 + dy * u, w * u, h * u);
    if (BW) {
      c.strokeStyle = P.ink;
      c.lineWidth = 1;
      c.strokeRect(x0 + (x1 - x0) * 0.7 + u, 34 + u, 3 * u, 3 * u);
    }
    for (let x = Math.floor(x0 / u) * u; x <= x1; x += u) {
      const h = Math.round((70 + Math.sin(x / 150) * 30 + Math.sin(x / 47) * 12) / u) * u;
      c.fillStyle = S.far;
      c.fillRect(x, GROUND - h, u + 0.5, h);
      if (BW) {
        c.fillStyle = P.ink;
        c.fillRect(x, GROUND - h, u + 0.5, 1);
      }
      const h2 = Math.round((34 + Math.sin(x / 90 + 2) * 16) / u) * u;
      c.fillStyle = S.far2;
      c.fillRect(x, GROUND - h2, u + 0.5, h2);
    }
    each(230, (x, i) => {
      const y = 40 + noise(i) * 60;
      c.fillStyle = BW ? P.paper : '#ffffff';
      const d = (t * 6) % 230;
      for (const [dx, dy, w] of [
        [1, 0, 3],
        [0, 1, 5],
      ]) {
        c.fillRect(x + d + dx * u, y + dy * u, w * u, u);
        if (BW) {
          c.strokeStyle = P.ink;
          c.lineWidth = 1;
          c.strokeRect(x + d + dx * u, y + dy * u, w * u, u);
        }
      }
    });
  } else if (era === 3) {
    hill(190, 10, 170, S.far, lw);
    each(250, (x, i) => {
      // windows, left open, drifting
      const y = 36 + noise(i) * 70;
      const w = 70 + noise(i + 3) * 40;
      const d = Math.sin(t * 0.3 + i) * 6;
      box(x + d, y, w, 46, BW ? P.paper : '#f4f4f4', 0, 1);
      box(x + d, y, w, 9, BW ? P.paper : S.far2, 0, 1);
      for (let k = 0; k < 3; k++) seg(x + d + 12, y + 2.5 + k * 2, x + d + w - 4, y + 2.5 + k * 2, 0.6, BW ? P.ink : '#ffffff');
      box(x + d + 3, y + 2, 5, 5, P.paper, 0, 0.8);
      for (let k = 0; k < 3; k++) seg(x + d + 6, y + 18 + k * 8, x + d + w * (0.5 + noise(i + k) * 0.4), y + 18 + k * 8, 1, BW ? P.ink : S.far2);
    });
    each(170, (x) => {
      // a file, stood on the hill like a tree
      const y = GROUND - 48;
      poly([x, y, x + 12, y, x + 17, y + 5, x + 17, y + 22, x, y + 22], BW ? P.paper : S.far2, lw || 0.01);
    });
    hill(208, 5, 80, S.far2, lw);
  } else {
    each(120, (x, i) => {
      // towers of them, lit
      const h = 60 + noise(i) * 90;
      const w = 30 + noise(i + 5) * 24;
      box(x, GROUND - h, w, h, i % 2 ? S.far : S.far2, 0, lw);
      for (let r = 0; r < h / 12 - 1; r++) {
        for (let q = 0; q < w / 8 - 1; q++) {
          if (noise(i * 31 + r * 7 + q) < 0.45) continue;
          c.fillStyle = BW ? P.ink : Math.sin(t * 2 + r + q + i) > 0.6 ? '#ffffff' : S.sky[0];
          c.fillRect(x + 4 + q * 8, GROUND - h + 6 + r * 12, 3, 4);
        }
      }
    });
    each(300, (x, i) => {
      const y = 40 + noise(i) * 50;
      const d = (t * 4) % 300;
      c.beginPath();
      c.arc(x + d, y, 12, 0, TAU);
      c.arc(x + d + 16, y - 6, 16, 0, TAU);
      c.arc(x + d + 34, y, 11, 0, TAU);
      c.rect(x + d, y, 34, 12);
      fill(BW ? P.paper : '#ffffff');
      if (BW) {
        c.beginPath();
        c.arc(x + d + 16, y - 6, 16, Math.PI * 1.1, Math.PI * 1.9);
        stroke(1);
      }
    });
  }
}

function drawGround(era: number, x0: number, x1: number) {
  const S = P.scene[era];
  c.fillStyle = S.ground;
  c.fillRect(x0, GROUND, x1 - x0, VIEW_H - GROUND);
  c.fillStyle = S.ground2;
  c.fillRect(x0, GROUND + 22, x1 - x0, VIEW_H - GROUND - 22);
  seg(x0, GROUND, x1, GROUND, 1.6);
  // the wire itself, pinned down every so often
  seg(x0, GROUND + 10, x1, GROUND + 10, 2.4, S.wire);
  for (let x = Math.floor(x0 / 46) * 46; x <= x1; x += 46) {
    box(x - 3, GROUND + 7, 6, 6, BW ? P.paper : S.ground2, 1, 1);
    const k = noise(x * 0.13 + era);
    if (era === 0) seg(x + 20, GROUND + 22, x + 20, VIEW_H, 1, BW ? P.ink : S.wire);
    else if (era === 2) {
      c.fillStyle = BW ? P.ink : S.ground;
      c.fillRect(x + k * 30, GROUND + 28 + k * 20, 6, 6);
    } else if (era === 4) seg(x + 10, GROUND + 22, x - 20, VIEW_H, 0.8, BW ? P.ink : S.ground);
    else seg(x + k * 30, GROUND + 30 + k * 18, x + k * 30 + 14, GROUND + 30 + k * 18, 1, BW ? P.ink : S.wire);
  }
}

/* --- what's left behind, and what flies off ------------------------------------------------- */

type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; tone: string; kind: 'chip' | 'puff' | 'spark' | 'ring' };
type Word = { x: number; y: number; text: string; age: number; tone: string; big: boolean };
type Boom = { kind: string; x: number; age: number; r: number; side: Side; y?: number };

export type Fx = {
  bits: Bit[];
  words: Word[];
  booms: Boom[];
  /** each machine: when it was last hit, when it last moved on a generation, its turrets' last shots */
  struck: [number, number];
  grew: [number, number];
  fired: [number[], number[]];
  shake: number;
  special: { kind: SpecialKind; side: Side; age: number } | null;
  /** the machine that's lost, coming apart */
  fall: { side: Side; age: number; next: number } | null;
  clock: number;
};

export const newFx = (): Fx => ({ bits: [], words: [], booms: [], struck: [-9, -9], grew: [-9, -9], fired: [[], []], shake: 0, special: null, fall: null, clock: 0 });

function burst(fx: Fx, x: number, y: number, n: number, tone: string, kind: Bit['kind'], speed = 70, size = 2.4) {
  for (let i = 0; i < n && fx.bits.length < 320; i++) {
    const a = Math.random() * TAU;
    const v = speed * (0.4 + Math.random() * 0.8);
    fx.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'chip' ? speed * 0.7 : 0), age: 0, life: 0.35 + Math.random() * 0.45, size: size * (0.6 + Math.random() * 0.8), tone, kind });
  }
}

/** Take in what the game says has just happened: dust, bits, numbers */
export function noteFx(fx: Fx, g: Game, look: Look, list: Happening[]) {
  const pal = look === 'classic' ? CLASSIC : MODERN;
  const bw = look === 'classic';
  for (const h of list) {
    if (h.type === 'hit') {
      if (h.base) {
        fx.struck[h.side] = fx.clock;
        fx.shake = Math.min(5, fx.shake + 1.2);
        burst(fx, h.x - dirOf(h.side) * 20, -30 - Math.random() * 40, 2, bw ? pal.ink : pal.mat[g.teams[h.side].era].a, 'chip', 80);
      } else burst(fx, h.x, -h.y - Math.random() * 10, 2, bw ? pal.ink : pal.paper, 'spark', 60, 1.6);
    } else if (h.type === 'die') {
      const T = pal.team[h.side];
      const heavy = h.slot === 2;
      burst(fx, h.x, heavy ? -24 : -14, heavy ? 12 : 7, T.body, 'chip', heavy ? 110 : 80, heavy ? 3.4 : 2.6);
      burst(fx, h.x, -12, heavy ? 5 : 3, bw ? pal.ink : pal.mat[h.era].a, 'chip', 70);
      burst(fx, h.x, -10, heavy ? 5 : 3, pal.smoke, 'puff', 26, 5);
    } else if (h.type === 'spawn') burst(fx, h.x, -12, 4, pal.smoke, 'puff', 22, 4);
    else if (h.type === 'bits') fx.words.push({ x: h.x + (Math.random() - 0.5) * 16, y: -34 - Math.random() * 14, text: `+${h.n}`, age: 0, tone: pal.gold, big: false });
    else if (h.type === 'era') {
      fx.grew[h.side] = fx.clock;
      const x = frontOf(h.side) - dirOf(h.side) * 70;
      burst(fx, x, -80, 26, pal.smoke, 'puff', 90, 8);
      burst(fx, x, -80, 14, bw ? pal.ink : pal.gold, 'spark', 150, 2.4);
      fx.words.push({ x, y: -170, text: ERAS[h.era].name.toUpperCase(), age: -0.2, tone: pal.gold, big: true });
    } else if (h.type === 'throw' && h.turret) fx.fired[h.side].push(fx.clock);
    else if (h.type === 'special') fx.special = { kind: h.kind, side: h.side, age: 0 };
    else if (h.type === 'boom') {
      fx.booms.push({ kind: h.kind, x: h.x, age: 0, r: h.r, side: h.side });
      if (h.kind === 'bomb') {
        fx.shake = 9;
        burst(fx, h.x, -20, 30, bw ? pal.ink : pal.gold, 'spark', 260, 3);
        burst(fx, h.x, -20, 16, pal.smoke, 'puff', 90, 10);
      } else if (h.kind === 'block') {
        fx.shake = Math.min(6, fx.shake + 2);
        burst(fx, h.x, -4, 6, pal.smoke, 'puff', 50, 5);
      } else if (h.kind === 'bolt') burst(fx, h.x, -12, 8, bw ? pal.ink : pal.mat[4].glow, 'spark', 130, 2);
    } else if (h.type === 'star') fx.words.push({ x: h.x, y: -46, text: '▲'.repeat(h.n), age: 0, tone: pal.gold, big: false });
    else if (h.type === 'streak') {
      fx.shake = Math.min(6, fx.shake + 2);
      fx.words.push({ x: h.x, y: -64, text: h.side === 0 ? `${h.n}× COMBO  +${h.bits}` : `${h.n}× COMBO`, age: 0, tone: h.side === 0 ? pal.gold : pal.red, big: false });
    } else if (h.type === 'over') fx.fall = { side: h.winner === 0 ? 1 : 0, age: 0, next: 0 };
    else if (h.type === 'overclock') {
      const x = frontOf(h.side);
      fx.words.push({ x: x + dirOf(h.side) * 40, y: -70, text: 'OVERCLOCK!', age: 0, tone: pal.gold, big: false });
    }
  }
  for (const side of [0, 1]) if (fx.fired[side].length > 6) fx.fired[side].splice(0, fx.fired[side].length - 6);
}

export function stepFx(fx: Fx, dt: number) {
  fx.clock += dt;
  fx.shake = Math.max(0, fx.shake - dt * 14);
  if (fx.fall) {
    // going up, a piece at a time
    const f = fx.fall;
    f.age += dt;
    if (f.age < 3 && f.age >= f.next) {
      f.next = f.age + 0.09 + Math.random() * 0.1;
      const x = frontOf(f.side) - dirOf(f.side) * (10 + Math.random() * 110);
      const y = -20 - Math.random() * 130;
      fx.booms.push({ kind: 'blast', x, age: 0, r: 16 + Math.random() * 22, side: f.side, y });
      burst(fx, x, y, 7, BW ? P.ink : P.gold, 'spark', 190, 2.6);
      burst(fx, x, y, 4, P.team[f.side].body, 'chip', 150, 4);
      burst(fx, x, y, 2, P.smoke, 'puff', 40, 9);
      fx.shake = Math.max(fx.shake, 5);
    }
  }
  for (const b of fx.bits) {
    b.age += dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.kind === 'chip') {
      b.vy += 420 * dt;
      if (b.y > 0) {
        b.y = 0;
        b.vy *= -0.35;
        b.vx *= 0.6;
      }
    } else if (b.kind === 'puff') {
      b.vy -= 30 * dt;
      b.vx *= 1 - dt * 2;
    }
  }
  fx.bits = fx.bits.filter((b) => b.age < b.life);
  for (const w of fx.words) {
    w.age += dt;
    w.y -= dt * (w.big ? 10 : 26);
  }
  fx.words = fx.words.filter((w) => w.age < (w.big ? 2.2 : 0.9));
  for (const b of fx.booms) b.age += dt;
  fx.booms = fx.booms.filter((b) => b.age < 0.7);
  if (fx.special) {
    fx.special.age += dt;
    if (fx.special.age > 7) fx.special = null;
  }
}

/* --- the whole picture ------------------------------------------------------------------------ */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Greys to black and white, by an ordered dither */
function dither(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const v = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const on = v > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) * 16 ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = on;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
}

function pen(ctx: CanvasRenderingContext2D, look: Look) {
  c = ctx;
  BW = look === 'classic';
  P = BW ? CLASSIC : MODERN;
  c.lineJoin = 'round';
}

function drawUnit(u: Unit, g: Game, fx: Fx) {
  const spec = specOf(u);
  const team = g.teams[u.side];
  const k = u.swing > 0 ? u.swing / spec.rate : 0;
  const ph = (u.x / (spec.kind === 'heavy' ? 26 : 18)) * (u.side === 0 ? 1 : -1);
  const hurt = g.t - u.hitAt < 0.09;
  const young = Math.min(1, (g.t - u.born) / 0.25);
  c.save();
  c.translate(u.x, 0);
  // its shadow on the desk
  c.beginPath();
  c.ellipse(0, 1.5, spec.half + 3, 2.6, 0, 0, TAU);
  fill(BW ? G[2] : 'rgba(0,0,0,0.22)');
  c.save();
  c.scale(dirOf(u.side) * young, young);
  if (hurt) c.translate(-2, 0);
  if (u.stun > 0) c.rotate(Math.sin(fx.clock * 30) * 0.08);
  drawUnitArt(u.era, u.slot, u.side, ph - Math.floor(ph), u.moving, k, fx.clock + u.id);
  c.restore();
  const top = spec.kind === 'heavy' ? -62 : -40;
  if (u.hp < u.max) {
    box(-9, top, 18, 4, P.paper, 0, 1);
    c.fillStyle = BW ? P.ink : u.hp / u.max > 0.35 ? P.hp : P.red;
    c.fillRect(-8.3, top + 0.7, 16.6 * Math.max(0, u.hp / u.max), 2.6);
  }
  // its stripes
  for (let i = 0; i < u.kills; i++) poly([-7 + i * 5, top - 3, -4.5 + i * 5, top - 7.5, -2 + i * 5, top - 3], BW ? P.ink : P.gold, 0.9);
  if (u.bugs > 0) {
    // moths at it
    for (let i = 0; i < 3; i++) {
      const a = fx.clock * (5 + i) + i * 2 + u.id;
      const x = Math.cos(a) * 9;
      const y = -18 + Math.sin(a * 1.3) * 9;
      const f = Math.sin(fx.clock * 40 + i) * 2.5;
      poly([x - 3, y - f, x, y, x + 3, y - f], null, 1.2, false);
    }
  }
  if (team.fast > 0 && u.moving) {
    const d = -dirOf(u.side);
    for (let i = 0; i < 2; i++) seg(d * (spec.half + 4 + i * 5), -10 - i * 8, d * (spec.half + 12 + i * 5), -10 - i * 8, 1.3, BW ? P.ink : P.gold);
  }
  c.restore();
}

function drawHazards(g: Game, fx: Fx) {
  for (const h of g.hazards) {
    if (h.kind === 'cog') {
      c.save();
      c.translate(h.x, -26);
      c.rotate((h.x / 26) * dirOf(h.side));
      gear(22, 10, P.mat[0].a, 2, 6);
      disc(0, 0, 8, P.team[h.side].body, 1.6);
      for (let i = 0; i < 5; i++) disc(Math.cos((i / 5) * TAU) * 15, Math.sin((i / 5) * TAU) * 15, 2.6, P.mat[0].b, 1);
      c.restore();
      continue;
    }
    if (h.kind === 'moths' || h.done) continue;
    const left = h.at - g.t;
    if (h.kind === 'block' && left < 0.5) {
      const y = -GROUND * (left / 0.5) - 14;
      const tone = [P.team[h.side].body, BW ? P.paper : P.gold, P.team[h.side].body2][Math.floor(h.x) % 3];
      const shape = Math.floor(h.x) % 2;
      for (const [dx, dy] of shape ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [2, 0], [1, 1]]) box(h.x - 14 + dx * 14, y - dy * 14, 14, 14, tone, 0, 1.4);
    } else if (h.kind === 'bomb') {
      const y = left > 0.45 ? -GROUND + 40 : -GROUND * (left / 0.45) * 0.84 - 16;
      disc(h.x, y, 15, P.ink, 0);
      disc(h.x - 5, y - 5, 3.5, P.paper, 0);
      box(h.x - 4, y - 20, 8, 6, P.ink, 1, 0);
      c.beginPath();
      c.moveTo(h.x, y - 20);
      c.quadraticCurveTo(h.x + 8, y - 30, h.x + 13, y - 24);
      stroke(1.6);
      disc(h.x + 13 + Math.sin(fx.clock * 40) * 1.5, y - 24, 3, BW ? P.paper : P.gold, 1);
      // where it's coming down
      c.beginPath();
      c.ellipse(h.x, 2, h.r * (1 - left / 1.3) * 0.9 + 6, 4, 0, 0, TAU);
      stroke(1.2);
    }
  }
}

function drawBooms(fx: Fx) {
  for (const b of fx.booms) {
    const k = b.age / 0.7;
    if (b.kind === 'bolt') {
      if (b.age > 0.22) continue;
      c.beginPath();
      c.moveTo(b.x + 10, -GROUND + 30);
      let y = -GROUND + 30;
      let x = b.x + 10;
      while (y < -14) {
        y += 22;
        x = b.x + (noise(y + b.x) - 0.5) * 22;
        c.lineTo(x, Math.min(-4, y));
      }
      stroke(4, P.ink);
      stroke(2, BW ? P.paper : P.mat[4].glow);
    } else if (b.kind === 'bomb') {
      c.beginPath();
      c.arc(b.x, -14, b.r * Math.min(1, k * 2.2), Math.PI, TAU);
      c.closePath();
      c.globalAlpha = BW ? 1 : 1 - k;
      if (!BW || k < 0.35) fill(BW ? P.paper : P.gold);
      stroke(3 * (1 - k) + 0.5);
      c.globalAlpha = 1;
      if (k < 0.75) {
        // sorry
        const w = 86;
        box(b.x - w / 2, -118, w, 34, P.paper, 2, 1.6);
        disc(b.x - w / 2 + 14, -101, 6, P.ink, 0);
        seg(b.x - w / 2 + 17, -108, b.x - w / 2 + 21, -112, 1.4);
        seg(b.x - w / 2 + 26, -106, b.x + w / 2 - 8, -106, 2);
        seg(b.x - w / 2 + 26, -99, b.x + w / 2 - 20, -99, 2);
        box(b.x + w / 2 - 30, -95, 22, 8, P.paper, 3, 1.2);
      }
    } else if (b.kind === 'blast') {
      if (k > 0.6) continue;
      disc(b.x, b.y ?? -40, b.r * (0.3 + k * 1.4), k < 0.25 ? P.paper : BW ? null : P.gold, 2.4 * (1 - k / 0.6) + 0.4);
    } else if (b.kind === 'block' || b.kind === 'cog') {
      c.beginPath();
      c.ellipse(b.x, 0, b.r * (0.4 + k), 5 * (1 - k) + 1, 0, 0, TAU);
      stroke(1.6 * (1 - k) + 0.4);
    }
  }
}

function drawBits(fx: Fx) {
  for (const b of fx.bits) {
    const k = b.age / b.life;
    if (b.kind === 'puff') {
      c.globalAlpha = BW ? 1 : 0.7 * (1 - k);
      disc(b.x, b.y, b.size * (0.6 + k), b.tone, BW ? 0.8 : 0);
      c.globalAlpha = 1;
    } else if (b.kind === 'spark') {
      seg(b.x, b.y, b.x - b.vx * 0.03, b.y - b.vy * 0.03, b.size * (1 - k) + 0.4, b.tone);
    } else {
      c.save();
      c.translate(b.x, b.y - b.size / 2);
      c.rotate(b.age * 9 + b.size);
      box(-b.size / 2, -b.size / 2, b.size, b.size, b.tone, 0, 0.9);
      c.restore();
    }
  }
}

function drawWords(fx: Fx, font: string) {
  c.textAlign = 'center';
  for (const w of fx.words) {
    if (w.age < 0) continue;
    const size = w.big ? 22 : 12;
    c.font = BW ? `${w.big ? 32 : 16}px VT323, monospace` : `700 ${size}px ${font}`;
    c.lineWidth = BW ? 4 : 3;
    c.strokeStyle = BW ? P.paper : P.ink;
    c.lineJoin = 'round';
    c.strokeText(w.text, w.x, w.y);
    c.fillStyle = BW ? P.ink : w.tone;
    c.fillText(w.text, w.x, w.y);
  }
}

/** What's over them all, while a special's about */
function drawWeather(g: Game, fx: Fx, x0: number, x1: number) {
  const sp = fx.special;
  if (!sp) return;
  if (sp.kind === 'storm' && sp.age < 4.4) {
    // the cloud, come down
    const k = Math.min(1, sp.age * 2) * Math.min(1, (4.4 - sp.age) * 2);
    c.globalAlpha = BW ? 1 : k;
    for (let x = Math.floor(x0 / 60) * 60; x < x1 + 60; x += 60) {
      const y = -GROUND - 30 + k * 44 + Math.sin(x * 0.05 + fx.clock) * 4;
      disc(x, y, 34, BW ? G[1] : '#4b5068', BW ? 1.4 : 0);
    }
    c.globalAlpha = 1;
  }
  if (sp.kind === 'moths' && sp.age < 1.2) {
    // in they come, from behind whoever sent them
    const from = frontOf(sp.side);
    for (let i = 0; i < 26; i++) {
      const x = from + dirOf(sp.side) * (sp.age * 900 - i * 22 + noise(i) * 60);
      const y = -40 - noise(i + 9) * 120 + Math.sin(fx.clock * 9 + i) * 8;
      const f = Math.sin(fx.clock * 40 + i) * 3;
      poly([x - 4, y - f, x, y, x + 4, y - f], null, 1.3, false);
    }
  }
  void g;
}

export type Shown = {
  /** the canvas's size in its own pixels, and how many of them to one of the desk's units */
  w: number;
  h: number;
  k: number;
  /** the desk's x at the left edge */
  cam: number;
  look: Look;
  font: string;
};

/** How much of the desk shows across the canvas */
export const viewWidth = (s: { w: number; k: number }) => s.w / s.k;

export function drawGame(ctx: CanvasRenderingContext2D, g: Game, fx: Fx, s: Shown) {
  pen(ctx, s.look);
  const vw = viewWidth(s);
  const era = g.teams[0].era;
  const S = P.scene[era];
  c.setTransform(s.k, 0, 0, s.k, 0, 0);

  // sky
  if (BW) {
    c.fillStyle = P.paper;
    c.fillRect(0, 0, vw, VIEW_H);
  } else {
    const sky = c.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, S.sky[0]);
    sky.addColorStop(1, S.sky[1]);
    c.fillStyle = sky;
    c.fillRect(0, 0, vw, VIEW_H);
  }
  // far off, going by slower
  const slow = s.cam * 0.35;
  c.save();
  c.translate(-slow, 0);
  drawFar(era, slow, slow + vw, fx.clock);
  c.restore();
  // running hot: the sky says so
  if (g.t > OVERHEAT && !BW) {
    c.fillStyle = `rgba(255, 60, 30, ${0.12 + 0.08 * Math.sin(fx.clock * 4)})`;
    c.fillRect(0, 0, vw, GROUND);
  }

  const jolt = fx.shake > 0 ? (noise(fx.clock * 60) - 0.5) * fx.shake : 0;
  c.save();
  c.translate(-s.cam + jolt, (noise(fx.clock * 61 + 5) - 0.5) * fx.shake * 0.6);
  drawGround(era, s.cam - 10, s.cam + vw + 10);
  c.translate(0, GROUND);

  for (const side of [0, 1] as Side[]) {
    const team = g.teams[side];
    const front = frontOf(side);
    if ((side === 0 && front + 20 < s.cam) || (side === 1 && front - 170 > s.cam + vw)) continue;
    c.save();
    c.translate(front, 0);
    const hit = fx.clock - fx.struck[side];
    if (hit < 0.12) c.translate(-dirOf(side) * 1.5, 0);
    const grew = fx.clock - fx.grew[side];
    c.scale(dirOf(side), 1);
    if (grew < 0.5) {
      const q = 1 + Math.sin((grew / 0.5) * Math.PI) * 0.06;
      c.scale(q, q);
    }
    if (fx.fall?.side === side) {
      // (down it goes)
      const q = Math.min(1, fx.fall.age / 2.6);
      c.translate(0, q * q * 70);
      c.rotate(-q * 0.07);
    }
    drawBase(team.era, side, team.hp / team.max, fx.clock + side * 3);
    for (let i = 0; i < team.turrets.length; i++) {
      c.save();
      c.translate(-44, -(70 + i * 26));
      const e = team.turrets[i];
      if (e < 0) {
        poly([-10, 8, 12, 8, 12, 11, -10, 15], P.mat[team.era].b, 1.3);
      } else {
        const last = fx.fired[side][fx.fired[side].length - 1 - (i % Math.max(1, fx.fired[side].length))] ?? -9;
        drawTurret(e, side, Math.max(0, 1 - (fx.clock - last) / 0.18));
      }
      c.restore();
    }
    c.restore();
    // how it's holding up, over it
    const bx = front - dirOf(side) * 88;
    box(bx - 40, -206, 80, 8, P.paper, 2, 1.4);
    c.fillStyle = BW ? P.ink : team.hp / team.max > 0.35 ? P.team[side].body : P.red;
    c.fillRect(bx - 38.6, -204.6, 77.2 * Math.max(0, team.hp / team.max), 5.2);
    if (team.hp / team.max < 0.5 && Math.random() < 0.25 && fx.bits.length < 300) {
      fx.bits.push({ x: front - dirOf(side) * (60 + Math.random() * 50), y: -120 - Math.random() * 30, vx: (Math.random() - 0.5) * 10, vy: -24, age: 0, life: 1.1, size: 5, tone: P.smoke, kind: 'puff' });
    }
  }

  const units = g.units.slice().sort((a, b) => specOf(b).half - specOf(a).half || a.id - b.id);
  for (const u of units) if (u.x > s.cam - 60 && u.x < s.cam + vw + 60) drawUnit(u, g, fx);

  for (const sh of g.shots) {
    const p = sh.t / sh.dur;
    const x = sh.x0 + (sh.tx - sh.x0) * p;
    const lob = sh.turret ? 0 : sh.era === 2 || sh.era === 4 ? 0 : 20;
    const y = -(sh.y0 + (16 - sh.y0) * p) - Math.sin(p * Math.PI) * lob;
    c.save();
    c.translate(x, y);
    c.scale(dirOf(sh.side), 1);
    if (sh.turret) c.rotate(Math.atan2(sh.y0 - 16, Math.abs(sh.tx - sh.x0)));
    drawShot(sh.era, sh.turret, sh.side, p, fx.clock);
    c.restore();
  }

  drawHazards(g, fx);
  drawBooms(fx);
  drawBits(fx);
  drawWeather(g, fx, s.cam, s.cam + vw);
  drawWords(fx, s.font);
  c.restore();

  c.setTransform(1, 0, 0, 1, 0, 0);
  if (BW) dither(ctx, s.w, s.h);
}

/** One of the programs on its own, for the button that makes it */
export function drawPortrait(ctx: CanvasRenderingContext2D, look: Look, era: number, slot: number, w: number, h: number, k: number, clock = 0) {
  pen(ctx, look);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  if (BW) {
    c.fillStyle = P.paper;
    c.fillRect(0, 0, w, h);
  }
  const heavy = slot === 2;
  const z = k * (heavy ? 0.62 : 0.9);
  c.setTransform(z, 0, 0, z, w / 2 - (heavy ? 2 : 0) * z, h - 3 * k);
  drawUnitArt(era, slot, 0, clock - Math.floor(clock), clock > 0, 0, clock);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (BW) dither(ctx, w, h);
}

/** The whole wire, small: who's where on it */
export function drawMap(ctx: CanvasRenderingContext2D, g: Game, s: { w: number; h: number; look: Look; cam: number; vw: number }) {
  pen(ctx, s.look);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const k = s.w / WIDTH;
  c.fillStyle = BW ? P.paper : 'rgba(127,127,140,0.18)';
  c.fillRect(0, 0, s.w, s.h);
  for (const side of [0, 1] as Side[]) {
    c.fillStyle = BW ? P.ink : P.team[side].body2;
    const x = side === 0 ? 0 : (WIDTH - FRONT) * k;
    c.fillRect(x, 1, FRONT * k, s.h - 2);
  }
  for (const u of g.units) {
    c.fillStyle = BW ? P.ink : P.team[u.side].body;
    const big = specOf(u).kind === 'heavy';
    const hh = big ? s.h - 4 : (s.h - 4) * 0.6;
    if (BW && u.side === 0) {
      c.strokeStyle = P.ink;
      c.lineWidth = 1;
      c.strokeRect(u.x * k - 1.5, s.h - 2 - hh + 0.5, 3, hh - 1);
    } else c.fillRect(u.x * k - 1.5, s.h - 2 - hh, 3, hh);
  }
  c.strokeStyle = BW ? P.ink : P.gold;
  c.lineWidth = BW ? 1 : 1.5;
  c.strokeRect(s.cam * k + 0.5, 0.5, s.vw * k - 1, s.h - 1);
}
