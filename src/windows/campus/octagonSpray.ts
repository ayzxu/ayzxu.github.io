/* octagonSpray — what comes off somebody who's been hit: sweat, as soon as they've got any on them, and a bit of blood off whatever's open, thrown
   the way the shot was going and as far as it was hard. What's blood leaves a spot where it comes down, and the canvas keeps those
   till the end of the night. */

import * as THREE from 'three';
import { outside } from './octagon';

const DROPS = 220;
/** The most spots there are on the canvas; the oldest go */
export const SPOTS = 120;
const G = 9.8;

const VERT = /* glsl */ `
attribute vec4 what;
varying float vKind;
varying float vLeft;
uniform float uTall;
void main() {
  vKind = what.x;
  vLeft = what.z;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  gl_PointSize = what.z > 0.0 ? clamp(what.y * uTall * projectionMatrix[1][1] * 0.5 / -at.z, 1.0, 14.0) : 0.0;
}`;
const FRAG = /* glsl */ `
varying float vKind;
varying float vLeft;
uniform float uLight;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = dot(p, p);
  if (d > 0.25) discard;
  // (a bead of sweat's mostly the light in it)
  float glint = smoothstep(0.06, 0.0, dot(p + vec2(0.14, 0.16), p + vec2(0.14, 0.16)));
  vec3 c = vKind > 0.5 ? vec3(0.23, 0.008, 0.01) * uLight + glint * 0.18 : vec3(0.78, 0.8, 0.84) * uLight + glint * 0.5;
  gl_FragColor = vec4(c, (vKind > 0.5 ? 0.95 : 0.42) * smoothstep(0.0, 0.12, vLeft));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (a: number, b: number) => a + (b - a) * Math.random();

export class Spray {
  readonly root = new THREE.Group();
  private readonly at = new Float32Array(DROPS * 3);
  private readonly what = new Float32Array(DROPS * 4);
  private readonly go = new Float32Array(DROPS * 3);
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly spots: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private next = 0;
  private live = 0;
  private spot = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('what', new THREE.BufferAttribute(this.what, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTall: { value: 800 }, uLight: { value: 1 } }, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    // (a blot, not a disc: its edge in and out)
    const blot = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    const pos = blot.getAttribute('position');
    for (let i = 1; i < pos.count; i++) {
      const k = 1 + 0.2 * Math.sin(i * 2.4) + 0.14 * Math.sin(i * 5.1);
      pos.setXYZ(i, pos.getX(i) * k, 0, pos.getZ(i) * k);
    }
    this.spots = new THREE.InstancedMesh(blot, new THREE.MeshStandardMaterial({ color: '#5c0a0c', roughness: 0.42, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), SPOTS);
    this.spots.count = 0;
    this.spots.frustumCulled = false;
    this.spots.receiveShadow = true;
    this.spots.userData.noAO = true;
    this.root.add(this.points, this.spots);
    this.points.visible = false;
  }

  /** All of it gone: another fight */
  clear() {
    this.what.fill(0);
    this.live = this.spot = this.spots.count = 0;
    this.points.visible = false;
  }
  /** How many spots there are on the canvas */
  get marks() {
    return this.spots.count;
  }

  /** Off (x, y, z), going (dx, dy, dz), as hard as `power` (0 … 1): how wet they are, and how much they're bleeding, 0 … 1 each */
  burst(x: number, y: number, z: number, dx: number, dy: number, dz: number, power: number, sweat: number, blood: number) {
    const wet = Math.round((3 + 34 * power ** 1.3) * Math.min(1, sweat * 1.5));
    const red = blood > 0.05 ? Math.round((2 + 20 * power ** 1.2) * Math.min(1, 0.3 + blood)) : 0;
    const fast = 1.1 + 4.2 * power;
    for (let i = 0; i < wet + red; i++) {
      const o = this.next;
      this.next = (this.next + 1) % DROPS;
      const isRed = i >= wet;
      const v = fast * rand(0.35, 1.1);
      const wide = isRed ? 0.42 : 0.62;
      this.at.set([x + rand(-0.05, 0.05), y + rand(-0.06, 0.06), z + rand(-0.05, 0.05)], o * 3);
      this.go.set([dx * v + rand(-1, 1) * wide * v, dy * v * 0.6 + rand(0.1, 1.5) * (0.6 + power), dz * v + rand(-1, 1) * wide * v], o * 3);
      this.what.set([isRed ? 1 : 0, rand(0.006, 0.013) * (isRed ? 1.15 : 1) * (0.8 + 0.5 * power), rand(0.35, 0.8), 0], o * 4);
    }
    if (wet + red) this.points.visible = true;
  }
  /** One, off whatever's running */
  drip(x: number, y: number, z: number) {
    const o = this.next;
    this.next = (this.next + 1) % DROPS;
    this.at.set([x, y, z], o * 3);
    this.go.set([rand(-0.1, 0.1), 0, rand(-0.1, 0.1)], o * 3);
    this.what.set([1, rand(0.008, 0.012), 1.2, 0], o * 4);
    this.points.visible = true;
  }

  private mark(x: number, z: number, size: number, fast: number) {
    if (outside(x, z).by > -0.05) return;
    const i = this.spot;
    this.spot = (this.spot + 1) % SPOTS;
    const r = size * rand(0.7, 1.7);
    // (flung, it's a streak; let fall, it's round)
    const long = 1 + Math.min(1.8, fast * 0.45);
    this.m.compose(this.p.set(x, 0.002 + i * 1e-6, z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), rand(0, 6.28)), this.s.set(r * long, 1, r));
    this.spots.setMatrixAt(i, this.m);
    this.spots.count = Math.max(this.spots.count, i + 1);
    this.spots.instanceMatrix.needsUpdate = true;
  }

  step(dt: number, tall: number, light: number) {
    this.points.material.uniforms.uTall.value = tall;
    this.points.material.uniforms.uLight.value = light;
    if (!this.points.visible || dt <= 0) return;
    const { at, go, what } = this;
    this.live = 0;
    for (let i = 0; i < DROPS; i++) {
      if (what[i * 4 + 2] <= 0) continue;
      const j = i * 3;
      const drag = Math.exp(-dt * 1.6);
      go[j] *= drag;
      go[j + 2] *= drag;
      go[j + 1] -= G * dt;
      at[j] += go[j] * dt;
      at[j + 1] += go[j + 1] * dt;
      at[j + 2] += go[j + 2] * dt;
      what[i * 4 + 2] -= dt;
      if (at[j + 1] <= 0.004) {
        if (what[i * 4] > 0.5) this.mark(at[j], at[j + 2], what[i * 4 + 1], Math.hypot(go[j], go[j + 2]));
        what[i * 4 + 2] = 0;
      } else if (what[i * 4] > 0.5) what[i * 4 + 2] = Math.max(what[i * 4 + 2], 0.05);
      this.live++;
    }
    this.points.visible = this.live > 0;
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('what').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.spots.geometry.dispose();
    this.spots.material.dispose();
    this.spots.dispose();
  }
}
