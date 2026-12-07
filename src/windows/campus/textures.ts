/* textures — facades painted on a canvas, one per building style. Each
   texture is 4 window bays wide and 4 floors tall (world.ts maps BAY and
   FLOOR metres onto it), with small variations so a long wall doesn't
   repeat visibly. The Classic look dithers the same pictures to 1-bit. */

import * as THREE from 'three';
import type { BuildingStyle } from './world';

type Facade = {
  wall: string;
  /** brick or stone texture: 0 smooth render, 1 brick, 2 ashlar blocks */
  grain: 0 | 1 | 2;
  /** the window opening inside one 64-px bay × floor cell */
  win: { x: number; y: number; w: number; h: number };
  frame: string;
  /** a band of trim at each floor line */
  band?: string;
};

const FACADES: Record<BuildingStyle, Facade> = {
  // CMU's buff brick with stone trim, tall windows (Hornbostel's campus)
  cmu: { wall: '#cfa96f', grain: 1, win: { x: 17, y: 9, w: 30, h: 40 }, frame: '#efe4c8', band: '#e3d3ad' },
  // Oakland's grey stone: Pitt, the museum, churches
  stone: { wall: '#a9a397', grain: 2, win: { x: 22, y: 10, w: 20, h: 38 }, frame: '#cfc9bc' },
  // Pittsburgh's red-brick houses
  house: { wall: '#9a4c3d', grain: 1, win: { x: 20, y: 16, w: 24, h: 28 }, frame: '#efeae2' },
  // everything else: render with ribbon windows
  plain: { wall: '#cdc5b3', grain: 0, win: { x: 6, y: 14, w: 52, h: 26 }, frame: '#a39c8e' },
};

export type FacadeMaps = {
  /** the colour picture */
  map: THREE.CanvasTexture;
  /** roughness in green, metalness in blue: the glass is smooth and mirror-like */
  orm: THREE.CanvasTexture;
  /** the windows that are lit after dark */
  glow: THREE.CanvasTexture;
};

const cache = new Map<BuildingStyle, FacadeMaps>();

/** Deterministic noise, so the facades are the same on every visit */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const NIGHT_LIGHTS = ['#ffd08a', '#ffe2b0', '#ffc36e', '#e9f0ff', '#fff3d6'];

function paint(style: BuildingStyle, maxAnisotropy: number): FacadeMaps {
  const f = FACADES[style];
  const size = 256;
  const cell = size / 4;
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return { canvas, g: canvas.getContext('2d')! };
  };
  const colour = make();
  const orm = make();
  const glow = make();
  const g = colour.g;
  const rand = rng(style.length * 7919 + 17);

  g.fillStyle = f.wall;
  g.fillRect(0, 0, size, size);
  // walls: rough, not metal
  orm.g.fillStyle = 'rgb(0, 232, 0)';
  orm.g.fillRect(0, 0, size, size);
  glow.g.fillStyle = '#000';
  glow.g.fillRect(0, 0, size, size);

  // the wall's grain
  if (f.grain === 1) {
    for (let y = 0; y < size; y += 4) {
      const off = (y / 4) % 2 ? 4 : 0;
      for (let x = -off; x < size; x += 8) {
        g.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rand() * 0.06})`;
        g.fillRect(x, y, 7, 3);
      }
    }
  } else if (f.grain === 2) {
    for (let y = 0; y < size; y += 16) {
      const off = (y / 16) % 2 ? 12 : 0;
      for (let x = -off; x < size; x += 24) {
        g.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.05})`;
        g.fillRect(x, y, 23, 15);
      }
    }
  }

  for (let fy = 0; fy < 4; fy++) {
    // trim at the floor line
    if (f.band) {
      g.fillStyle = f.band;
      g.fillRect(0, fy * cell + cell - 4, size, 3);
    }
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * cell + f.win.x;
      const y = fy * cell + f.win.y;
      // frame / surround
      g.fillStyle = f.frame;
      g.fillRect(x - 2, y - 2, f.win.w + 4, f.win.h + 4);
      // glass: sky reflected at the top, darker below; a few lit or shaded
      const grad = g.createLinearGradient(0, y, 0, y + f.win.h);
      const lit = rand() < 0.12;
      const shade = rand() < 0.2;
      grad.addColorStop(0, lit ? '#e9d9a6' : shade ? '#c9c4b8' : '#9fb4c4');
      grad.addColorStop(0.45, lit ? '#d1b878' : shade ? '#b7b1a3' : '#4f6576');
      grad.addColorStop(1, lit ? '#b89654' : shade ? '#a59f91' : '#2c3b48');
      g.fillStyle = grad;
      g.fillRect(x, y, f.win.w, f.win.h);
      // the glass is smooth and reflects (blinds drawn are matte)
      orm.g.fillStyle = shade ? 'rgb(0, 150, 40)' : 'rgb(0, 26, 150)';
      orm.g.fillRect(x, y, f.win.w, f.win.h);
      // after dark: some rooms lit, warm or cool, brighter at the top
      if (lit || rand() < 0.4) {
        const tone = NIGHT_LIGHTS[Math.floor(rand() * NIGHT_LIGHTS.length)];
        const lg = glow.g.createLinearGradient(0, y, 0, y + f.win.h);
        lg.addColorStop(0, tone);
        lg.addColorStop(1, shade ? '#5a4a30' : '#8a6a3a');
        glow.g.globalAlpha = 0.55 + rand() * 0.45;
        glow.g.fillStyle = lg;
        glow.g.fillRect(x, y, f.win.w, f.win.h);
        glow.g.globalAlpha = 1;
      }
      // mullions, on every map
      for (const c of [g, orm.g, glow.g]) {
        const fill = c === g ? f.frame : c === orm.g ? 'rgb(0, 200, 0)' : '#000';
        c.fillStyle = fill;
        if (f.win.w > 26) c.fillRect(x + f.win.w / 2 - 1, y, 2, f.win.h);
        if (f.win.h > 30) c.fillRect(x, y + f.win.h * 0.38, f.win.w, 2);
      }
      // stone sill
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(x - 3, y + f.win.h + 2, f.win.w + 6, 2);
    }
  }

  const texture = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };
  return { map: texture(colour.canvas, true), orm: texture(orm.canvas, false), glow: texture(glow.canvas, true) };
}

export function facadeMaps(style: BuildingStyle, maxAnisotropy = 8): FacadeMaps {
  const hit = cache.get(style);
  if (hit) return hit;
  const maps = paint(style, maxAnisotropy);
  cache.set(style, maps);
  return maps;
}

export function facadeTexture(style: BuildingStyle, maxAnisotropy = 8): THREE.CanvasTexture {
  return facadeMaps(style, maxAnisotropy).map;
}

export const ROOF_COLOURS: Record<BuildingStyle, string> = {
  cmu: '#8c8f8f', // grey membrane, some copper-green trim reads as grey from afar
  stone: '#7e7a72',
  house: '#5f5048',
  plain: '#9b9a95',
};
