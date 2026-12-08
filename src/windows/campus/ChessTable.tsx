/* ChessTable — a stone chess table on the Cut, by the Fence, with a seat at
   either side. Walk up and you can play Andy Chess (the Chess app opens on
   the desktop); the pieces on the table follow the game, move by move. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHESS_TABLE, groundAt } from './world';
import { chessLive } from '../../lib/chessLive';

/** The board's squares (m), and the table top's height */
const SQUARE = 0.055;
const TOP = 0.76;

/** Turned profiles (radius, height) for each piece, a club set's sizes */
const PROFILES: Record<string, [number, number][]> = {
  p: [[0.016, 0], [0.016, 0.006], [0.011, 0.01], [0.006, 0.022], [0.01, 0.026], [0.011, 0.033], [0.008, 0.04], [0, 0.042]],
  r: [[0.018, 0], [0.018, 0.007], [0.013, 0.011], [0.011, 0.036], [0.015, 0.038], [0.015, 0.048], [0.011, 0.048], [0.011, 0.045], [0, 0.045]],
  n: [[0.018, 0], [0.018, 0.007], [0.012, 0.012], [0.009, 0.03], [0.013, 0.04], [0.008, 0.052], [0, 0.054]],
  b: [[0.018, 0], [0.018, 0.007], [0.012, 0.012], [0.007, 0.036], [0.011, 0.04], [0.009, 0.052], [0.004, 0.058], [0.003, 0.062], [0, 0.063]],
  q: [[0.019, 0], [0.019, 0.008], [0.013, 0.013], [0.008, 0.045], [0.013, 0.05], [0.011, 0.062], [0.006, 0.066], [0.004, 0.07], [0, 0.071]],
  k: [[0.019, 0], [0.019, 0.008], [0.013, 0.013], [0.008, 0.05], [0.013, 0.055], [0.011, 0.066], [0.004, 0.07], [0.003, 0.078], [0, 0.079]],
};
/** how many of each a side could have (promotions included) */
const MOST: Record<string, number> = { p: 16, r: 6, n: 6, b: 6, q: 6, k: 2 };
const WHITE = new THREE.Color('#efe6d2');
const BLACK = new THREE.Color('#2b2520');

function pieceGeometry(kind: string): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    PROFILES[kind].map(([r, y]) => new THREE.Vector2(Math.max(0.0004, r), y)),
    16,
  );
  if (kind === 'n') {
    // a knight's head, leaning forward
    const head = new THREE.BoxGeometry(0.012, 0.022, 0.026);
    head.rotateX(-0.5);
    head.translate(0, 0.046, 0.006);
    return mergeGeometries([g.toNonIndexed(), head.toNonIndexed()]) ?? g;
  }
  if (kind === 'k') {
    // and the king's cross
    const bar = new THREE.BoxGeometry(0.004, 0.016, 0.004);
    bar.translate(0, 0.086, 0);
    const arm = new THREE.BoxGeometry(0.012, 0.004, 0.004);
    arm.translate(0, 0.088, 0);
    return mergeGeometries([g.toNonIndexed(), bar.toNonIndexed(), arm.toNonIndexed()]) ?? g;
  }
  return g;
}

function boardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  // a granite border round eight by eight squares
  g.fillStyle = '#4a4744';
  g.fillRect(0, 0, 256, 256);
  const cell = 28;
  const o = (256 - cell * 8) / 2;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      g.fillStyle = (r + f) % 2 ? '#5f7f4c' : '#e9e0c8';
      g.fillRect(o + f * cell, o + r * cell, cell, cell);
    }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function ChessTable() {
  const table = CHESS_TABLE;
  const built = useMemo(() => {
    const stone = new THREE.MeshStandardMaterial({ color: '#a19d95', roughness: 0.85 });
    const board = new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.6 });
    const piece = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
      g.translate(x, y, z);
      parts.push(g.index ? g.toNonIndexed() : g);
    };
    add(new THREE.CylinderGeometry(0.6, 0.6, 0.07, 40), 0, TOP - 0.035, 0);
    add(new THREE.CylinderGeometry(0.11, 0.16, TOP - 0.1, 20), 0, (TOP - 0.1) / 2 + 0.04, 0);
    add(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 28), 0, 0.03, 0);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.2, 0.17, 0.46, 24), 0, 0.23, 0.95 * s);
    const body = mergeGeometries(parts) ?? parts[0];
    const top = new THREE.PlaneGeometry(SQUARE * 8 * (256 / 224), SQUARE * 8 * (256 / 224));
    top.rotateX(-Math.PI / 2);
    top.translate(0, TOP + 0.001, 0);
    const pieces = Object.keys(PROFILES).map((kind) => {
      const m = new THREE.InstancedMesh(pieceGeometry(kind), piece, MOST[kind] * 2);
      m.castShadow = true;
      m.receiveShadow = true;
      m.count = 0;
      m.frustumCulled = false;
      return { kind, mesh: m };
    });
    return {
      body,
      top,
      stone,
      board,
      pieces,
      dispose() {
        body.dispose();
        top.dispose();
        stone.dispose();
        board.map?.dispose();
        board.dispose();
        piece.dispose();
        for (const p of pieces) {
          p.mesh.geometry.dispose();
          p.mesh.dispose();
        }
      },
    };
  }, []);
  useEffect(() => () => built.dispose(), [built]);

  // set the pieces out as the game stands, whenever it moves
  const seen = useRef(-1);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), up: new THREE.Vector3(0, 1, 0) }), []);
  useFrame(() => {
    if (seen.current === chessLive.version) return;
    seen.current = chessLive.version;
    const counts: Record<string, number> = {};
    for (const p of built.pieces) counts[p.kind] = 0;
    const rows = chessLive.fen.split(' ')[0].split('/');
    rows.forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') {
          f += Number(ch);
          continue;
        }
        const kind = ch.toLowerCase();
        const entry = built.pieces.find((p) => p.kind === kind);
        if (entry && counts[kind] < entry.mesh.instanceMatrix.count) {
          const white = ch !== kind;
          // rank 8 (r = 0) is the far side from white's seat (+z)
          tmp.v.set((f - 3.5) * SQUARE, TOP + 0.001, (r - 3.5) * SQUARE);
          // knights look across the board, at the other side
          tmp.q.setFromAxisAngle(tmp.up, white ? Math.PI : 0);
          tmp.m.compose(tmp.v, tmp.q, tmp.s);
          const i = counts[kind]++;
          entry.mesh.setMatrixAt(i, tmp.m);
          entry.mesh.setColorAt(i, white ? WHITE : BLACK);
        }
        f++;
      }
    });
    for (const p of built.pieces) {
      p.mesh.count = counts[p.kind];
      p.mesh.instanceMatrix.needsUpdate = true;
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
  });

  if (!table) return null;
  return (
    <group position={[table.x, groundAt(table.x, table.z), table.z]} rotation={[0, table.yaw, 0]}>
      <mesh geometry={built.body} material={built.stone} castShadow receiveShadow />
      <mesh geometry={built.top} material={built.board} receiveShadow />
      {built.pieces.map((p) => (
        <primitive key={p.kind} object={p.mesh} />
      ))}
    </group>
  );
}
