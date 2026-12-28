/* contrail — a ribbon of vapour drawn back from a point (a wingtip) as it
   moves: the newest end bright, fading to nothing along its length. One
   additive mesh, rebuilt each frame from a ring of the last few positions. */

import * as THREE from 'three';

export class Contrail {
  readonly mesh: THREE.Mesh;
  private readonly pts: Float32Array;
  /** how bright each point was laid, 0…1 */
  private readonly lit: Float32Array;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private head = 0;
  private count = 0;
  /** how many have been laid since the last with anything to see in it */
  private dark = 0;
  private readonly n: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;

  constructor(n = 64, colour = '#eef4ff') {
    this.n = n;
    this.pts = new Float32Array(n * 3);
    this.lit = new Float32Array(n);
    this.pos = new Float32Array(n * 2 * 3);
    this.col = new Float32Array(n * 2 * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(index);
    this.geometry = g;
    this.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour),
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noAO = true;
  }

  /** Lay the next point at (x, y, z), `bright` 0 (none) … 1 */
  push(x: number, y: number, z: number, bright: number) {
    const i = this.head;
    this.pts[i * 3] = x;
    this.pts[i * 3 + 1] = y;
    this.pts[i * 3 + 2] = z;
    this.lit[i] = bright;
    this.dark = bright > 0 ? 0 : this.dark + 1;
    this.head = (i + 1) % this.n;
    this.count = Math.min(this.n, this.count + 1);
  }

  /** Rebuild the ribbon, `width` across, flat to the camera at `eye` */
  update(eye: THREE.Vector3, width: number) {
    const { n, pts, lit, pos, col } = this;
    // (as many dark ones laid as it's long: there's nothing of it left)
    if (this.dark >= n || this.count < 2) {
      this.mesh.visible = false;
      return;
    }
    let any = false;
    for (let k = 0; k < n; k++) {
      // k = 0 is the newest
      const i = (this.head - 1 - k + n * 2) % n;
      const j = (i - 1 + n) % n;
      const old = k >= this.count - 1;
      const x = pts[i * 3];
      const y = pts[i * 3 + 1];
      const z = pts[i * 3 + 2];
      // along the trail, and across it, square to the view
      let ax = x - pts[j * 3];
      let ay = y - pts[j * 3 + 1];
      let az = z - pts[j * 3 + 2];
      const al = Math.hypot(ax, ay, az) || 1;
      ax /= al;
      ay /= al;
      az /= al;
      const vx = x - eye.x;
      const vy = y - eye.y;
      const vz = z - eye.z;
      let cx = ay * vz - az * vy;
      let cy = az * vx - ax * vz;
      let cz = ax * vy - ay * vx;
      const cl = Math.hypot(cx, cy, cz) || 1;
      const fade = 1 - k / (n - 1);
      const w = (width * (0.35 + 0.65 * (1 - fade))) / 2 / cl;
      cx *= w;
      cy *= w;
      cz *= w;
      const o = k * 6;
      pos[o] = x + cx;
      pos[o + 1] = y + cy;
      pos[o + 2] = z + cz;
      pos[o + 3] = x - cx;
      pos[o + 4] = y - cy;
      pos[o + 5] = z - cz;
      const b = old ? 0 : lit[i] * fade * fade * 0.55;
      if (b > 0.002) any = true;
      for (let c = 0; c < 6; c++) col[o + c] = b;
    }
    this.mesh.visible = any;
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
