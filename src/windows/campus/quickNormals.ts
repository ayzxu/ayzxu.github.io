/* quickNormals — which way a surface faces, at each of its corners: three.js's own sums
   (BufferGeometry.computeVertexNormals), in the same order and to the last
   bit, without going through three objects and a dozen calls for each corner of each
   triangle. For the big ones (the ground's), it's most of a tenth of a second. */

import * as THREE from 'three';

export function quickNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position');
  const { index } = g;
  if (!index || !(at.array instanceof Float32Array) || at.itemSize !== 3 || (at as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
    g.computeVertexNormals();
    return g;
  }
  const p = at.array;
  const t = index.array;
  const n = new Float32Array(p.length);
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const [bx, by, bz] = [p[b], p[b + 1], p[b + 2]];
    const [ux, uy, uz] = [p[c] - bx, p[c + 1] - by, p[c + 2] - bz];
    const [vx, vy, vz] = [p[a] - bx, p[a + 1] - by, p[a + 2] - bz];
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    const [ax, ay, az] = [n[a] + x, n[a + 1] + y, n[a + 2] + z];
    const [mx, my, mz] = [n[b] + x, n[b + 1] + y, n[b + 2] + z];
    const [cx, cy, cz] = [n[c] + x, n[c + 1] + y, n[c + 2] + z];
    n[a] = ax;
    n[a + 1] = ay;
    n[a + 2] = az;
    n[b] = mx;
    n[b + 1] = my;
    n[b + 2] = mz;
    n[c] = cx;
    n[c + 1] = cy;
    n[c + 2] = cz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const [x, y, z] = [n[i], n[i + 1], n[i + 2]];
    const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] = x * k;
    n[i + 1] = y * k;
    n[i + 2] = z * k;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}
