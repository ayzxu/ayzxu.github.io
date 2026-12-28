/* instanceCull — drawing only the instances that can be seen. The campus's
   trees are a few big instanced meshes, one per kind of crown, spread over
   the whole map, and three.js can only skip a mesh whole: every tree was
   drawn every frame, the ones behind you included, and again into the sun's
   shadow map even outside the box the shadows cover. Here each kind keeps
   all its instances (matrix, colour, a bounding sphere) to one side, and
   before each render the mesh that's drawn is filled with just the ones
   inside the camera's view; a second mesh, seen only by the sun's shadow
   camera, gets just the ones inside the shadow box. Same draw calls as
   before, the same pictures, far fewer triangles. The mesh is written again
   only when the set in view, or an instance, has changed.

   And of those in view, the ones far off can go to a mesh of their own, of
   something simpler (`split`). */

import * as THREE from 'three';
import { sendOnly } from './sendOnly';

/** Kept apart from the camera's layer (0): seen only by the sun's shadow
    camera (`shadowFrustum` switches it on there) */
export const SHADOW_ONLY_LAYER = 7;

/** Metres added to every bounding sphere, for anything moved since */
const MARGIN = 1;

/** Once it's far it's still far till it's this much nearer than where it became so (m), so nothing goes back and forth
    between the one and the other as you stand there */
const SLACK = 6;

/** how big a square they're filed by (m) */
const SQUARE = 48;
/** The six sides of what's to be seen: which way each faces, and how far off it is */
const PLANES = new Float64Array(24);
const OUT = 0;
const IN = 2;
/** Whether a sphere (x, y, z, r at `o`) is out of it, across an edge of it (1), or in it */
function within(s: Float32Array, o: number): number {
  const x = s[o];
  const y = s[o + 1];
  const z = s[o + 2];
  const r = s[o + 3];
  let all = IN;
  for (let p = 0; p < 24; p += 4) {
    const d = PLANES[p] * x + PLANES[p + 1] * y + PLANES[p + 2] * z + PLANES[p + 3];
    if (d < -r) return OUT;
    if (d < r) all = 1;
  }
  return all;
}

export class CulledInstances {
  readonly count: number;
  readonly matrices: Float32Array;
  readonly colours: Float32Array;
  /** x, y, z, radius for each instance */
  readonly spheres: Float32Array;
  /** which instances each mesh shows now, and whether they need writing */
  private shown = new Map<THREE.InstancedMesh, { list: Int32Array; n: number; dirty: boolean }>();
  /** which of them are far ones just now (1), as `split` left it */
  private far: Uint8Array | null = null;
  /** the lot of them by which square they're in: where each square's begin in `order` (and where the last one's end), and
      a sphere round it. There may be thousands of them, and it's the squares that are asked about first: most are all in view, or
      all out of it. Worked out when it's first wanted, and again if any of them's put somewhere else */
  private order = new Int32Array(0);
  private squares: Int32Array | null = null;
  private round = new Float32Array(0);

  constructor(count: number) {
    this.count = count;
    this.matrices = new Float32Array(count * 16);
    this.colours = new Float32Array(count * 3);
    this.spheres = new Float32Array(count * 4);
  }

  /** Instance j's matrix, and its bounds given the geometry's own bounding
      sphere (pass `bounds` for the whole-grown size, so one still growing
      back from a stump is never left out) */
  setMatrix(j: number, m: THREE.Matrix4, bounds?: { sphere: THREE.Sphere; matrix: THREE.Matrix4 }) {
    m.toArray(this.matrices, j * 16);
    if (bounds) {
      _sphere.copy(bounds.sphere).applyMatrix4(bounds.matrix);
      this.spheres[j * 4] = _sphere.center.x;
      this.spheres[j * 4 + 1] = _sphere.center.y;
      this.spheres[j * 4 + 2] = _sphere.center.z;
      this.spheres[j * 4 + 3] = _sphere.radius + MARGIN;
      this.squares = null;
    }
    this.touch();
  }

  setColour(j: number, c: THREE.Color) {
    c.toArray(this.colours, j * 3);
    this.touch();
  }

  /** Every mesh shows this again from scratch at its next fill */
  touch() {
    for (const s of this.shown.values()) s.dirty = true;
  }

  /** Put into their squares */
  private file(): Int32Array {
    if (this.squares) return this.squares;
    const sp = this.spheres;
    const bins = new Map<string, number[]>();
    for (let j = 0; j < this.count; j++) {
      const k = `${Math.floor(sp[j * 4] / SQUARE)},${Math.floor(sp[j * 4 + 2] / SQUARE)}`;
      const bin = bins.get(k);
      if (bin) bin.push(j);
      else bins.set(k, [j]);
    }
    this.order = new Int32Array(this.count);
    this.round = new Float32Array(bins.size * 4);
    const from = new Int32Array(bins.size + 1);
    let n = 0;
    let i = 0;
    for (const bin of bins.values()) {
      let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const j of bin) {
        this.order[n++] = j;
        const r = sp[j * 4 + 3];
        x0 = Math.min(x0, sp[j * 4] - r);
        y0 = Math.min(y0, sp[j * 4 + 1] - r);
        z0 = Math.min(z0, sp[j * 4 + 2] - r);
        x1 = Math.max(x1, sp[j * 4] + r);
        y1 = Math.max(y1, sp[j * 4 + 1] + r);
        z1 = Math.max(z1, sp[j * 4 + 2] + r);
      }
      this.round.set([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2], i * 4);
      from[++i] = n;
    }
    return (this.squares = from);
  }

  /** Sort them into near and far, from a point: `at` (m) is where the one becomes the other */
  split(x: number, y: number, z: number, at: number) {
    const fresh = !this.far;
    const far = (this.far ??= new Uint8Array(this.count));
    const sp = this.spheres;
    const from = this.file();
    const { round, order } = this;
    for (let i = 0; i + 1 < from.length; i++) {
      // (a square that's all of it one or the other: nearly always as it was last time)
      const d = Math.sqrt((round[i * 4] - x) ** 2 + (round[i * 4 + 1] - y) ** 2 + (round[i * 4 + 2] - z) ** 2);
      const r = round[i * 4 + 3];
      if (d - r > at || d + r < at - SLACK) {
        const all = d - r > at ? 1 : 0;
        if (fresh || far[order[from[i]]] !== all || far[order[from[i + 1] - 1]] !== all || this.mixed.has(i)) {
          for (let k = from[i]; k < from[i + 1]; k++) far[order[k]] = all;
          this.mixed.delete(i);
        }
        continue;
      }
      this.mixed.add(i);
      for (let k = from[i]; k < from[i + 1]; k++) {
        const j = order[k];
        const dx = sp[j * 4] - x;
        const dy = sp[j * 4 + 1] - y;
        const dz = sp[j * 4 + 2] - z;
        const edge = far[j] ? at - SLACK : at;
        far[j] = dx * dx + dy * dy + dz * dz > edge * edge ? 1 : 0;
      }
    }
  }
  /** the squares that have had some of each in them, since they were last all one or the other */
  private mixed = new Set<number>();

  /** Fill `mesh` with the instances whose bounds meet `frustum` (all of them
      when it's null), or only the near ones of those, or the far (`split`);
      true when the mesh was written */
  fill(mesh: THREE.InstancedMesh, frustum: THREE.Frustum | null, which: 'all' | 'near' | 'far' = 'all'): boolean {
    let s = this.shown.get(mesh);
    if (!s) this.shown.set(mesh, (s = { list: new Int32Array(this.count), n: -1, dirty: true }));
    const sp = this.spheres;
    const { list } = s;
    let n = 0;
    let same = !s.dirty;
    const far = which === 'all' ? null : this.far;
    const want = which === 'far' ? 1 : 0;
    const from = this.file();
    const { round, order } = this;
    const planes = PLANES;
    if (frustum)
      frustum.planes.forEach(({ normal, constant }, p) => {
        planes[p * 4] = normal.x;
        planes[p * 4 + 1] = normal.y;
        planes[p * 4 + 2] = normal.z;
        planes[p * 4 + 3] = constant;
      });
    for (let i = 0; i + 1 < from.length; i++) {
      // (out of it altogether, in it altogether, or they've each to be asked)
      const whole = frustum ? within(round, i * 4) : IN;
      if (whole === OUT) continue;
      for (let k = from[i]; k < from[i + 1]; k++) {
        const j = order[k];
        if (far && far[j] !== want) continue;
        if (whole !== IN && within(sp, j * 4) === OUT) continue;
        if (same && (n >= s.n || list[n] !== j)) same = false;
        list[n++] = j;
      }
    }
    if (same && n === s.n) return false;
    const mats = mesh.instanceMatrix.array as Float32Array;
    const cols = mesh.instanceColor?.array as Float32Array | undefined;
    for (let k = 0; k < n; k++) {
      const j = s.list[k];
      mats.set(this.matrices.subarray(j * 16, j * 16 + 16), k * 16);
      if (cols) cols.set(this.colours.subarray(j * 3, j * 3 + 3), k * 3);
    }
    s.n = n;
    s.dirty = false;
    // (none of them to be seen, and it isn't drawn at all)
    sendOnly(mesh, n);
    return true;
  }

  forget(mesh: THREE.InstancedMesh) {
    this.shown.delete(mesh);
  }
}

/** One big mesh as several, by which square (`size` m) each face is in: so only those in view need be drawn. They share the
    one's corners, and it can be let go of with them. (Which is on top of which, if any lie on one another, isn't kept) */
export function inSquares(g: THREE.BufferGeometry, size: number): THREE.BufferGeometry[] {
  const at = g.getAttribute('position');
  const p = at.array;
  const index = g.index!.array;
  const bins = new Map<number, number[]>();
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    const key = Math.floor((p[a * 3] + p[b * 3] + p[c * 3]) / 3 / size) * 65536 + Math.floor((p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3 / size);
    const bin = bins.get(key);
    if (bin) bin.push(a, b, c);
    else bins.set(key, [a, b, c]);
  }
  const box = new THREE.Box3();
  return [...bins.values()].map((list) => {
    const part = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(g.attributes)) part.setAttribute(name, attribute);
    part.setIndex(new THREE.BufferAttribute(at.count > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1));
    // (three.js would take in every corner they share)
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < list.length; k++) {
      const [x, y, z] = [p[list[k] * 3], p[list[k] * 3 + 1], p[list[k] * 3 + 2]];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    box.min.set(x0, y0, z0);
    box.max.set(x1, y1, z1);
    part.boundingBox = box.clone();
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
}

const _sphere = new THREE.Sphere();
const _m = new THREE.Matrix4();

/** The camera's view, as three.js itself culls with */
export function viewFrustum(camera: THREE.Camera, out: THREE.Frustum): THREE.Frustum {
  _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return out.setFromProjectionMatrix(_m, camera.coordinateSystem, (camera as THREE.PerspectiveCamera).reversedDepth);
}

/** The scene's shadow-casting directional light (the sun), if any */
export function shadowLight(scene: THREE.Scene, cached: THREE.DirectionalLight | null): THREE.DirectionalLight | null {
  if (cached && cached.parent && cached.castShadow) return cached;
  let found: THREE.DirectionalLight | null = null;
  scene.traverse((o) => {
    if (!found && (o as THREE.DirectionalLight).isDirectionalLight && o.castShadow) found = o as THREE.DirectionalLight;
  });
  return found;
}

/** The box the sun's shadows cover this frame, as the shadow map will use it */
export function shadowFrustum(light: THREE.DirectionalLight): THREE.Frustum {
  light.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
  light.shadow.updateMatrices(light);
  return light.shadow.getFrustum();
}
