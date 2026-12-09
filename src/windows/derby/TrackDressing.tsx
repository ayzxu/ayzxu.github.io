/* TrackDressing — what makes a stretch of campus a circuit: kerbs painted
   red and white round the corners and a white line along the straights,
   both laid on whatever's underneath (road, path or lawn), the
   start/finish line in checks, and a gantry over it carrying the derby's
   banner. One mesh for all the paint, one for the gantry. */

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { floorAt } from '../campus/world';
import { leftOf, type Track } from './track';

/** A bend sharper than this (radians a metre) gets kerbs */
const KERB_BEND = 0.011;
const LIFT = 0.05;

function paintGeometry(track: Track): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const red = new THREE.Color('#d0202f');
  const white = new THREE.Color('#f4f1ea');
  const n = track.pts.length;
  const at = (i: number, lateral: number): [number, number, number] => {
    const p = track.pts[i % n];
    const l = leftOf(p.heading);
    const x = p.x + l.x * lateral;
    const z = p.z + l.z * lateral;
    return [x, floorAt(x, z, p.y + 1).y + LIFT, z];
  };
  // how kerbed each sample is: near a bend, either side of it
  const kerb = track.pts.map((_, i) => {
    for (let k = -4; k <= 4; k++) if (Math.abs(track.pts[(i + k + n) % n].curve) > KERB_BEND) return true;
    return false;
  });
  for (let i = 0; i < n; i++) {
    for (const side of [1, -1]) {
      const kerbed = kerb[i] || kerb[(i + 1) % n];
      const here = track.pts[i].half;
      const inner = here * side;
      const outer = (here + (kerbed ? 0.9 : 0.22)) * side;
      const a = at(i, inner);
      const b = at(i, outer);
      const c = at(i + 1, outer);
      const d = at(i + 1, inner);
      const colour = kerbed ? (Math.floor(track.pts[i].d / 2.4) % 2 ? red : white) : white;
      // two triangles, facing up whichever side they're on
      const quad = side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
      for (const v of quad) {
        pos.push(...v);
        col.push(colour.r, colour.g, colour.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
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

export function TrackDressing({ track }: { track: Track }) {
  const paint = useMemo(() => paintGeometry(track), [track]);
  const paintMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    [],
  );

  /* the start line and its gantry */
  const start = useMemo(() => {
    const half = track.def.half;
    const p = track.pointAt(track.def.start);
    const l = leftOf(p.heading);
    const cols = Math.round((half * 2) / 0.75);
    // the line: a strip 1.5 m deep across the track, on the floor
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
        pos.push(x, floorAt(x, z, p.y + 1).y + LIFT * 1.4, z);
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
    // which side faces up
    const nrm = line.getAttribute('normal');
    if (nrm.getY(0) < 0) line.setIndex(index.map((_, k) => index[k - (k % 3) + [0, 2, 1][k % 3]]));
    line.computeVertexNormals();
    const lineMat = new THREE.MeshStandardMaterial({ map: checkTexture(cols), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

    // the gantry: two posts and the banner between
    const reach = half + 2.6;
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
      paint.dispose();
      paintMat.dispose();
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
    [paint, paintMat, start],
  );

  const { p, l, reach, y } = start;
  const yaw = p.heading;
  return (
    <>
      <mesh geometry={paint} material={paintMat} receiveShadow />
      <mesh geometry={start.line} material={start.lineMat} receiveShadow />
      {[1, -1].map((side) => (
        <mesh key={side} geometry={start.posts} material={start.postMat} position={[p.x + l.x * reach * side, y - 0.2, p.z + l.z * reach * side]} castShadow />
      ))}
      <mesh
        geometry={start.banner}
        // box faces: +x −x +y −y +z −z; the banner reads from both ways along the track
        material={[start.edge, start.edge, start.edge, start.edge, start.face, start.face]}
        position={[p.x, y + 5.6, p.z]}
        rotation={[0, yaw, 0]}
        castShadow
      />
    </>
  );
}
