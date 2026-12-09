/* TrackDressing — what makes a stretch of campus a circuit you can read
   at speed: tarmac laid along every route (over road, path or lawn alike),
   kerbs painted red and white round the corners and a white line along the
   straights, red-and-white barriers down both sides (open where routes
   fork and meet), chevron boards on the outside of the sharp corners, a
   sign at each fork, the ramps striped yellow and black, boost pads whose
   arrows run, the start/finish line in checks and a gantry over it with
   the derby's banner. Everything is built once into a handful of meshes. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { floorAt } from '../campus/world';
import { leftOf, WALL_OUT, type Lane, type Track } from './track';

/** A bend sharper than this (radians a metre) gets kerbs */
const KERB_BEND = 0.011;
const LIFT = 0.05;
const WALL_H = 0.85;

type Builder = { pos: number[]; col: number[]; uv: number[] };
const builder = (): Builder => ({ pos: [], col: [], uv: [] });

function toGeometry(b: Builder, uv = false): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  if (b.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Two triangles a b c d (in order round the quad), facing up or out the way given */
function quad(b: Builder, a: number[], c1: number[], c: number[], d: number[], colour: THREE.Color, flip = false) {
  const tri = flip ? [a, c, c1, a, d, c] : [a, c1, c, a, c, d];
  for (const v of tri) {
    b.pos.push(v[0], v[1], v[2]);
    b.col.push(colour.r, colour.g, colour.b);
  }
}

/** A point beside a route's line, on the floor there */
function beside(L: Lane, i: number, lateral: number, lift = LIFT): number[] {
  const n = L.pts.length;
  const p = L.pts[L.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  const l = leftOf(p.heading);
  const x = p.x + l.x * lateral;
  const z = p.z + l.z * lateral;
  return [x, deck(x, z, p.y) + lift, z];
}

/** The floor at a point, or the highest of it round about, so a kerb or a
    raised path between samples doesn't poke through what's laid on it */
function deck(x: number, z: number, near: number): number {
  let y = -Infinity;
  for (const [a, c] of [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    y = Math.max(y, floorAt(x + a, z + c, near + 1).y);
  return y;
}

/** The tarmac: the racing surface, a strip across every route */
function tarmac(track: Track, modern: boolean): THREE.BufferGeometry {
  const b = builder();
  const base = new THREE.Color(modern ? '#45484e' : '#5c5c5c');
  const worn = new THREE.Color(modern ? '#4d5056' : '#666666');
  const across = 8;
  for (const L of track.lanes) {
    const n = L.closed ? L.pts.length : L.pts.length - 1;
    for (let i = 0; i < n; i++) {
      const h0 = L.pts[i].half;
      const h1 = L.pts[(i + 1) % L.pts.length].half;
      for (let k = 0; k < across; k++) {
        const t0 = -1 + (2 * k) / across;
        const t1 = -1 + (2 * (k + 1)) / across;
        // the racing line, down the middle, worn a shade lighter
        const c = k === across / 2 - 1 || k === across / 2 ? worn : base;
        quad(b, beside(L, i, h0 * t1, 0.03), beside(L, i, h0 * t0, 0.03), beside(L, i + 1, h1 * t0, 0.03), beside(L, i + 1, h1 * t1, 0.03), c);
      }
    }
  }
  return toGeometry(b);
}

/** Kerbs on the corners, edge lines on the straights */
function paint(track: Track): THREE.BufferGeometry {
  const b = builder();
  const red = new THREE.Color('#d0202f');
  const white = new THREE.Color('#f4f1ea');
  for (const L of track.lanes) {
    const n = L.pts.length;
    const kerb = L.pts.map((_, i) => {
      for (let k = -4; k <= 4; k++) {
        const j = L.closed ? (i + k + n) % n : Math.max(0, Math.min(n - 1, i + k));
        if (Math.abs(L.pts[j].curve) > KERB_BEND) return true;
      }
      return false;
    });
    const segs = L.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      for (const side of [1, -1]) {
        const kerbed = kerb[i] || kerb[(i + 1) % n];
        const h0 = L.pts[i].half;
        const h1 = L.pts[(i + 1) % n].half;
        const w = kerbed ? 0.9 : 0.22;
        const colour = kerbed ? (Math.floor(L.pts[i].d / 2.4) % 2 ? red : white) : white;
        quad(b, beside(L, i, h0 * side), beside(L, i, (h0 + w) * side), beside(L, i + 1, (h1 + w) * side), beside(L, i + 1, h1 * side), colour, side < 0);
      }
    }
  }
  // arrows on the tarmac before each fork: one straight on, one bearing off
  const main = track.lanes[0];
  for (const L of track.lanes) {
    if (L.id === 0) continue;
    const ahead = track.lanePoint(L.id, Math.min(L.length, 18));
    const m = track.pointAt(L.from + 18);
    const ml = leftOf(m.heading);
    const side = (ahead.x - m.x) * ml.x + (ahead.z - m.z) * ml.z >= 0 ? 1 : -1;
    for (const [lat, bear] of [
      [side * 0.45, side * 0.5],
      [-side * 0.45, 0],
    ]) {
      for (const back of [16, 30]) {
        const at = track.pointAt(L.from - back);
        const i = track.index(L.from - back);
        const h = at.heading + bear;
        const half = main.pts[i].half;
        const l = leftOf(at.heading);
        const cx = at.x + l.x * lat * half;
        const cz = at.z + l.z * lat * half;
        const fx = -Math.sin(h);
        const fz = -Math.cos(h);
        const ax = leftOf(h);
        const y = (dx: number, dz: number) => deck(dx, dz, at.y) + 0.06;
        const v = (a: number, c: number) => {
          const x = cx + fx * a + ax.x * c;
          const z = cz + fz * a + ax.z * c;
          return [x, y(x, z), z];
        };
        // a shaft and a head, pointing the way to go
        quad(b, v(-2.2, 0.35), v(-2.2, -0.35), v(0.6, -0.35), v(0.6, 0.35), white);
        quad(b, v(0.6, 1.1), v(0.6, -1.1), v(2.4, 0), v(2.4, 0), white);
      }
    }
  }
  return toGeometry(b);
}

/** The barriers: low blocks down both sides, red and white by turns */
function barriers(track: Track): THREE.BufferGeometry {
  const b = builder();
  const red = new THREE.Color('#c8202c');
  const white = new THREE.Color('#f2f0ea');
  const shade = new THREE.Color('#8f1620');
  const thick = 0.35;
  track.lanes.forEach((L, li) => {
    const n = L.pts.length;
    const segs = L.closed ? n : n - 1;
    const walls = track.walls[li];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      for (const side of [1, -1]) {
        const has = side > 0 ? walls.left : walls.right;
        if (!has[i] || !has[j]) continue;
        const o0 = (L.pts[i].half + WALL_OUT) * side;
        const o1 = (L.pts[j].half + WALL_OUT) * side;
        const colour = Math.floor(L.pts[i].d / 4) % 2 ? red : white;
        const a = beside(L, i, o0, 0);
        const c = beside(L, j, o1, 0);
        const ao = beside(L, i, o0 + thick * side, 0);
        const co = beside(L, j, o1 + thick * side, 0);
        const up = (v: number[]) => [v[0], v[1] + WALL_H, v[2]];
        const down = (v: number[]) => [v[0], v[1] - 0.3, v[2]];
        // the face toward the track, the top, the back
        quad(b, down(a), up(a), up(c), down(c), colour, side < 0);
        quad(b, up(a), up(ao), up(co), up(c), colour === red ? shade : white, side < 0);
        quad(b, up(ao), down(ao), down(co), up(co), colour, side < 0);
      }
    }
  });
  return toGeometry(b);
}

/** A ramp: a wedge up to its lip, striped */
function rampGeometry(track: Track): THREE.BufferGeometry {
  const b = builder();
  const yellow = new THREE.Color('#ffc21a');
  const black = new THREE.Color('#1c1c1f');
  const side = new THREE.Color('#3a3d44');
  for (const f of track.features) {
    if (f.kind !== 'ramp') continue;
    const fwd = { x: -Math.sin(f.heading), z: -Math.cos(f.heading) };
    const l = leftOf(f.heading);
    const bands = 8;
    const pt = (t: number, lat: number, up: number) => {
      const along = -f.length / 2 + t * f.length;
      const x = f.x + fwd.x * along + l.x * lat;
      const z = f.z + fwd.z * along + l.z * lat;
      return [x, f.y + up + 0.02, z];
    };
    const w = f.width / 2;
    for (let k = 0; k < bands; k++) {
      const t0 = k / bands;
      const t1 = (k + 1) / bands;
      quad(b, pt(t0, w, f.height * t0), pt(t0, -w, f.height * t0), pt(t1, -w, f.height * t1), pt(t1, w, f.height * t1), k % 2 ? black : yellow);
    }
    // the sides and the lip's face
    for (const s of [1, -1]) quad(b, pt(0, w * s, 0), pt(1, w * s, 0), pt(1, w * s, f.height), pt(1, w * s, f.height), side, s > 0);
    quad(b, pt(1, w, 0), pt(1, w, f.height), pt(1, -w, f.height), pt(1, -w, 0), black);
  }
  return toGeometry(b);
}

/** Boost pads: flat panels with arrows, their texture scrolled to make the arrows run */
function padGeometry(track: Track): THREE.BufferGeometry {
  const b = builder();
  for (const f of track.features) {
    if (f.kind !== 'boost') continue;
    const fwd = { x: -Math.sin(f.heading), z: -Math.cos(f.heading) };
    const l = leftOf(f.heading);
    const corner = (along: number, lat: number) => {
      const x = f.x + fwd.x * along + l.x * lat;
      const z = f.z + fwd.z * along + l.z * lat;
      return [x, floorAt(x, z, f.y + 1).y + 0.07, z];
    };
    const w = f.width / 2;
    const L = f.length / 2;
    const vs = [corner(-L, w), corner(-L, -w), corner(L, -w), corner(L, w)];
    const uvs = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      b.pos.push(...vs[k]);
      b.uv.push(...uvs[k]);
    }
  }
  return toGeometry(b, true);
}

function arrowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff6a00';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#ffe14a';
  g.beginPath();
  // a chevron pointing up the texture (the way the pad runs)
  g.moveTo(8, 18);
  g.lineTo(32, 2);
  g.lineTo(56, 18);
  g.lineTo(56, 34);
  g.lineTo(32, 18);
  g.lineTo(8, 34);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 2);
  return t;
}

/** A board of arrows, or a fork's sign: white on red, readable at speed */
function signTexture(text: string, arrows: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c41230';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#ffffff';
  if (arrows) {
    // chevrons, pointing the way the corner goes (right on the canvas; flipped for left)
    for (let k = 0; k < 4; k++) {
      const x = 22 + k * 58;
      g.beginPath();
      g.moveTo(x, 14);
      g.lineTo(x + 30, 48);
      g.lineTo(x, 82);
      g.lineTo(x + 16, 82);
      g.lineTo(x + 46, 48);
      g.lineTo(x + 16, 14);
      g.closePath();
      g.fill();
    }
  } else {
    g.font = `bold ${text.length > 10 ? 22 : 28}px "Press Start 2P", monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 50);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Board = { x: number; y: number; z: number; yaw: number; flip: boolean; kind: 'chevron' | 'fork'; text: string };

/** Chevron boards outside the sharp corners, and a sign at each fork */
function boards(track: Track): Board[] {
  const out: Board[] = [];
  for (const L of track.lanes) {
    const n = L.pts.length;
    let last = -100;
    for (let i = 0; i < n; i++) {
      const p = L.pts[i];
      if (p.d - last < 40) continue;
      // a corner of 60° or more within the next 24 m
      const ahead = L.pts[L.closed ? (i + 12) % n : Math.min(n - 1, i + 12)];
      let turn = ahead.heading - p.heading;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(turn) < 1.05) continue;
      last = p.d;
      // on the outside of the bend, a little way in, facing the way you come
      const at = L.pts[L.closed ? (i + 7) % n : Math.min(n - 1, i + 7)];
      const out1 = -Math.sign(turn);
      const l = leftOf(at.heading);
      const off = (at.half + WALL_OUT + 1.6) * out1;
      const x = at.x + l.x * off;
      const z = at.z + l.z * off;
      out.push({ x, z, y: floorAt(x, z, at.y + 1).y, yaw: p.heading, flip: turn > 0, kind: 'chevron', text: '' });
    }
  }
  for (const L of track.lanes) {
    if (L.id === 0) continue;
    // a little before the fork, beside the main loop on the branch's side
    const ahead = track.lanePoint(L.id, Math.min(L.length, 18));
    const m = track.pointAt(L.from + 18);
    const ml = leftOf(m.heading);
    const side = (ahead.x - m.x) * ml.x + (ahead.z - m.z) * ml.z >= 0 ? 1 : -1;
    const at = track.lanePoint(0, L.from - 4);
    const l = leftOf(at.heading);
    const off = (at.half + WALL_OUT + 3.2) * side;
    const x = at.x + l.x * off;
    const z = at.z + l.z * off;
    out.push({ x, z, y: floorAt(x, z, at.y + 1).y, yaw: at.heading, flip: false, kind: 'fork', text: `${side > 0 ? '◀' : ''} ${L.name.toUpperCase()} ${side > 0 ? '' : '▶'}`.trim() });
  }
  return out;
}

/** Checks across the start line: `cols` squares across, two rows */
function checkTexture(cols: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = cols * 16;
  c.height = 32;
  const g = c.getContext('2d')!;
  for (let x = 0; x < cols; x++)
    for (let y = 0; y < 2; y++) {
      g.fillStyle = (x + y) % 2 ? '#111111' : '#f4f1ea';
      g.fillRect(x * 16, y * 16, 16, 16);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** The banner across the gantry: the name in pixels, between checks */
function bannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 1024, 128);
  for (let x = 0; x < 6; x++)
    for (let y = 0; y < 8; y++) {
      g.fillStyle = (x + y) % 2 ? '#000000' : '#ffffff';
      g.fillRect(x * 16, y * 16, 16, 16);
      g.fillRect(1024 - 96 + x * 16, y * 16, 16, 16);
    }
  g.fillStyle = '#000000';
  g.font = '52px "Press Start 2P", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('DESKTOP DERBY', 512, 68);
  g.fillRect(96, 6, 832, 6);
  g.fillRect(96, 116, 832, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function TrackDressing({ track, modern }: { track: Track; modern: boolean }) {
  const parts = useMemo(() => {
    const flat = (offset: number) =>
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
    const arrows = arrowTexture();
    return {
      tarmac: tarmac(track, modern),
      tarmacMat: flat(-3),
      paint: paint(track),
      paintMat: flat(-5),
      walls: barriers(track),
      wallMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      ramps: rampGeometry(track),
      rampMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }),
      pads: padGeometry(track),
      arrows,
      padMat: new THREE.MeshStandardMaterial({
        map: arrows,
        emissive: '#ffffff',
        emissiveMap: arrows,
        emissiveIntensity: modern ? 1.4 : 0.6,
        roughness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      }),
    };
  }, [track, modern]);

  const signs = useMemo(() => {
    const list = boards(track);
    const chevron = signTexture('', 4);
    const forks = new Map<string, THREE.CanvasTexture>();
    for (const b of list) if (b.kind === 'fork' && !forks.has(b.text)) forks.set(b.text, signTexture(b.text, 0));
    const chevronMat = new THREE.MeshStandardMaterial({ map: chevron, emissive: '#ffffff', emissiveMap: chevron, emissiveIntensity: 0.25, roughness: 0.5, side: THREE.DoubleSide });
    const forkMats = new Map([...forks].map(([k, t]) => [k, new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.5, side: THREE.DoubleSide })]));
    const board = new THREE.PlaneGeometry(3.2, 1.2);
    // a fork's sign: bigger, and up higher, to be read from a way off
    const forkBoard = new THREE.PlaneGeometry(6, 2.25);
    const post = new THREE.CylinderGeometry(0.07, 0.07, 1.6, 6).translate(0, 0.8, 0);
    const tallPost = new THREE.CylinderGeometry(0.1, 0.1, 3.4, 6).translate(0, 1.7, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.5, metalness: 0.5 });
    return { list, chevron, forks, chevronMat, forkMats, board, forkBoard, post, tallPost, postMat };
  }, [track]);

  /* the start line and its gantry */
  const start = useMemo(() => {
    const half = track.def.half;
    const p = track.pointAt(track.def.start);
    const l = leftOf(p.heading);
    const cols = Math.round((half * 2) / 0.75);
    const across = 16;
    const pos: number[] = [];
    const uv: number[] = [];
    const fx = -Math.sin(p.heading);
    const fz = -Math.cos(p.heading);
    for (let k = 0; k <= across; k++) {
      const u = k / across;
      const lat = -half + u * half * 2;
      for (const [v, ahead] of [
        [0, -0.75],
        [1, 0.75],
      ]) {
        const x = p.x + l.x * lat + fx * ahead;
        const z = p.z + l.z * lat + fz * ahead;
        pos.push(x, floorAt(x, z, p.y + 1).y + LIFT * 1.6, z);
        uv.push(u, v);
      }
    }
    const index: number[] = [];
    for (let k = 0; k < across; k++) {
      const a = k * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    line.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    line.setIndex(index);
    line.computeVertexNormals();
    if (line.getAttribute('normal').getY(0) < 0) {
      line.setIndex(index.map((_, k) => index[k - (k % 3) + [0, 2, 1][k % 3]]));
      line.computeVertexNormals();
    }
    const lineMat = new THREE.MeshStandardMaterial({ map: checkTexture(cols), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const reach = half + WALL_OUT + 0.6;
    const y = Math.max(floorAt(p.x + l.x * reach, p.z + l.z * reach).y, floorAt(p.x - l.x * reach, p.z - l.z * reach).y);
    const posts = new THREE.CylinderGeometry(0.18, 0.22, 6.4, 10).translate(0, 3.2, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: '#2b2d31', metalness: 0.6, roughness: 0.4 });
    const banner = new THREE.BoxGeometry(reach * 2, 1.4, 0.2);
    const bannerTex = bannerTexture();
    const face = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: bannerTex, emissiveIntensity: 0.25 });
    const edge = new THREE.MeshStandardMaterial({ color: '#c41230', roughness: 0.5 });
    return { p, l, reach, y, line, lineMat, posts, postMat, banner, face, edge, bannerTex };
  }, [track]);

  useEffect(
    () => () => {
      for (const v of Object.values(parts)) v.dispose();
    },
    [parts],
  );
  useEffect(
    () => () => {
      const s = signs;
      s.chevron.dispose();
      s.chevronMat.dispose();
      for (const t of s.forks.values()) t.dispose();
      for (const m of s.forkMats.values()) m.dispose();
      s.board.dispose();
      s.forkBoard.dispose();
      s.post.dispose();
      s.tallPost.dispose();
      s.postMat.dispose();
    },
    [signs],
  );
  useEffect(
    () => () => {
      const s = start;
      s.line.dispose();
      s.lineMat.map?.dispose();
      s.lineMat.dispose();
      s.posts.dispose();
      s.postMat.dispose();
      s.banner.dispose();
      s.face.dispose();
      s.edge.dispose();
      s.bannerTex.dispose();
    },
    [start],
  );

  // the pads' arrows run forward
  useFrame((_, delta) => {
    parts.arrows.offset.y = (parts.arrows.offset.y - Math.min(delta, 0.05) * 2.2) % 1;
  });

  const { p, l, reach, y } = start;
  return (
    <>
      <mesh geometry={parts.tarmac} material={parts.tarmacMat} receiveShadow />
      <mesh geometry={parts.paint} material={parts.paintMat} receiveShadow />
      <mesh geometry={parts.walls} material={parts.wallMat} castShadow receiveShadow />
      <mesh geometry={parts.ramps} material={parts.rampMat} castShadow receiveShadow />
      <mesh geometry={parts.pads} material={parts.padMat} receiveShadow />
      {signs.list.map((b, k) =>
        b.kind === 'fork' ? (
          <group key={k} position={[b.x, b.y, b.z]} rotation={[0, b.yaw, 0]}>
            <mesh geometry={signs.tallPost} material={signs.postMat} position={[-2.4, 0, 0]} castShadow />
            <mesh geometry={signs.tallPost} material={signs.postMat} position={[2.4, 0, 0]} castShadow />
            <mesh geometry={signs.forkBoard} material={signs.forkMats.get(b.text)!} position={[0, 3.9, 0]} castShadow />
          </group>
        ) : (
          <group key={k} position={[b.x, b.y, b.z]} rotation={[0, b.yaw, 0]}>
            <mesh geometry={signs.post} material={signs.postMat} position={[-1.2, 0, 0]} castShadow />
            <mesh geometry={signs.post} material={signs.postMat} position={[1.2, 0, 0]} castShadow />
            <mesh geometry={signs.board} material={signs.chevronMat} position={[0, 2.1, 0]} scale={[b.flip ? -1 : 1, 1, 1]} castShadow />
          </group>
        ),
      )}
      <mesh geometry={start.line} material={start.lineMat} receiveShadow />
      {[1, -1].map((side) => (
        <mesh key={side} geometry={start.posts} material={start.postMat} position={[p.x + l.x * reach * side, y - 0.2, p.z + l.z * reach * side]} castShadow />
      ))}
      <mesh
        geometry={start.banner}
        // box faces: +x −x +y −y +z −z; the banner reads from both ways along the track
        material={[start.edge, start.edge, start.edge, start.edge, start.face, start.face]}
        position={[p.x, y + 5.6, p.z]}
        rotation={[0, p.heading, 0]}
        castShadow
      />
    </>
  );
}
