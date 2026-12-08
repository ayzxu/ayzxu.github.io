/* ChessTable — a stone chess table on the Cut, by the Fence, with a seat at
   either side and someone always sat at the far one, chin in hand. Sit down
   opposite and you play them (Andy Chess, in a panel over the view); the
   pieces on the table follow the game move by move, your colour on your
   side, and whoever moves reaches out over the board to do it. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHESS_SEAT as SEAT, CHESS_TABLE, groundAt } from './world';
import { chessLive, lastMover } from '../../lib/chessLive';
import { buildRunner, fitRig, poseFigure, poseSeated, SEAT_HIPS, type FigureRest, type RunnerAnim } from './runner';
import { HumanCrowd, loadHumans } from './humans';

/** The board's squares (m), and the table top's height */
const SQUARE = 0.068;
/** the pieces' profiles are for 55 mm squares: scaled up to these */
const PIECE_SCALE = SQUARE / 0.055;
const TOP = 0.76;

/** Turned profiles (radius, height) for each piece, a club set's sizes */
const PROFILES: Record<string, [number, number][]> = {
  p: [
    [0.016, 0],
    [0.016, 0.006],
    [0.011, 0.01],
    [0.006, 0.022],
    [0.01, 0.026],
    [0.011, 0.033],
    [0.008, 0.04],
    [0, 0.042],
  ],
  r: [
    [0.018, 0],
    [0.018, 0.007],
    [0.013, 0.011],
    [0.011, 0.036],
    [0.015, 0.038],
    [0.015, 0.048],
    [0.011, 0.048],
    [0.011, 0.045],
    [0, 0.045],
  ],
  n: [
    [0.018, 0],
    [0.018, 0.007],
    [0.012, 0.012],
    [0.009, 0.03],
    [0.013, 0.04],
    [0.008, 0.052],
    [0, 0.054],
  ],
  b: [
    [0.018, 0],
    [0.018, 0.007],
    [0.012, 0.012],
    [0.007, 0.036],
    [0.011, 0.04],
    [0.009, 0.052],
    [0.004, 0.058],
    [0.003, 0.062],
    [0, 0.063],
  ],
  q: [
    [0.019, 0],
    [0.019, 0.008],
    [0.013, 0.013],
    [0.008, 0.045],
    [0.013, 0.05],
    [0.011, 0.062],
    [0.006, 0.066],
    [0.004, 0.07],
    [0, 0.071],
  ],
  k: [
    [0.019, 0],
    [0.019, 0.008],
    [0.013, 0.013],
    [0.008, 0.05],
    [0.013, 0.055],
    [0.011, 0.066],
    [0.004, 0.07],
    [0.003, 0.078],
    [0, 0.079],
  ],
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
    const stone = new THREE.MeshStandardMaterial({
      color: '#a19d95',
      roughness: 0.85,
    });
    const board = new THREE.MeshStandardMaterial({
      map: boardTexture(),
      roughness: 0.6,
    });
    const piece = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.45,
    });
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
  const tmp = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      s: new THREE.Vector3(PIECE_SCALE, PIECE_SCALE, PIECE_SCALE),
      up: new THREE.Vector3(0, 1, 0),
    }),
    [],
  );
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
          // your colour on your side (+z, the visitor's seat)
          const flip = chessLive.userColor === 'black' ? -1 : 1;
          tmp.v.set((f - 3.5) * SQUARE * flip, TOP + 0.001, (r - 3.5) * SQUARE * flip);
          // knights look across the board, at the other side
          tmp.q.setFromAxisAngle(tmp.up, white === flip > 0 ? Math.PI : 0);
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
    <>
      <group position={[table.x, groundAt(table.x, table.z), table.z]} rotation={[0, table.yaw, 0]}>
        <mesh geometry={built.body} material={built.stone} castShadow receiveShadow />
        <mesh geometry={built.top} material={built.board} receiveShadow />
        {built.pieces.map((p) => (
          <primitive key={p.kind} object={p.mesh} />
        ))}
      </group>
      <Opponent x={table.x - Math.sin(table.yaw) * SEAT} z={table.z - Math.cos(table.yaw) * SEAT} facing={table.yaw} />
    </>
  );
}

/** Whoever's always at the table: sat at the far seat, thinking, and
    reaching over to move whenever Andy does */
function Opponent({ x, z, facing }: { x: number; z: number; facing: number }) {
  const rig = useMemo(() => buildRunner(), []);
  useEffect(() => () => rig.dispose(), [rig]);
  const anim = useRef<RunnerAnim>({ phase: 0, time: 3, air: 0, bank: 0 });
  const [figure, setFigure] = useState<{
    human: HumanCrowd;
    model: number;
    rest: FigureRest;
  } | null>(null);
  useEffect(() => {
    let live = true;
    let made: HumanCrowd | null = null;
    loadHumans().then((set) => {
      if (!live || !set) return;
      made = new HumanCrowd(set, 1);
      const model = Math.max(
        0,
        set.models.findIndex((m) => m.name === 'sweater' && m.sex === 'female'),
      );
      const rest = fitRig(rig, set.models[model].skeleton);
      for (const o of rig.carried) o.visible = false;
      made.colours(0, new THREE.Color('#8a5a3c'), new THREE.Color('#1b1410'), new THREE.Color('#2f6d58'), new THREE.Color('#3a3d48'), 0.1);
      setFigure({ human: made, model, rest });
    });
    return () => {
      live = false;
      made?.dispose();
    };
  }, [rig]);
  // the figure is drawn in the world; it follows the rig's world matrices
  const reach = useRef(1);
  const seen = useRef(chessLive.version);
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (seen.current !== chessLive.version) {
      seen.current = chessLive.version;
      if (lastMover() === 'andy') reach.current = 0;
    }
    reach.current += dt / 0.9;
    const think = THREE.MathUtils.smoothstep((Math.sin(anim.current.time * 0.21) + 1) / 2, 0.35, 0.65) * (reach.current >= 1 ? 1 : 0);
    poseSeated(rig, anim.current, dt, reach.current, think);
    if (!figure) return;
    const { human, model, rest } = figure;
    human.begin();
    // only when it could be seen
    if (state.camera.position.distanceToSquared(rig.root.getWorldPosition(tmpV)) < 160 * 160) {
      rig.root.updateMatrixWorld(true);
      poseFigure(rig, rest, human, 0);
      human.draw(model, 0, 0);
    }
    human.end();
  });
  return (
    <>
      <group position={[x, groundAt(x, z) + SEAT_HIPS, z]} rotation={[0, facing, 0]}>
        <primitive object={rig.root} visible={!!figure} />
      </group>
      {figure && <primitive object={figure.human.meshes[figure.model][0]} />}
    </>
  );
}

const tmpV = new THREE.Vector3();
