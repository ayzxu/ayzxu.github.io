/* octagonSparks — what a shot looks like where it lands: a burst of light at the spot, a ring going out from it, and sparks thrown the way it was
   going, all as big as it was hard. One that's blocked is only a small cold puff off the gloves. Light, and nothing else: it's added to
   whatever's behind it, and the dark of the house (octagonHouse.ts) is what it shows up against. */

import * as THREE from 'three';

const MOST = 160;
const G = 6.5;

const VERT = /* glsl */ `
attribute vec4 what;
attribute vec3 tone;
varying float vKind;
varying float vAge;
varying vec3 vTone;
uniform float uTall;
void main() {
  vKind = what.x;
  // (how far through it is, 0 … 1)
  vAge = what.w > 0.0 ? 1.0 - what.z / what.w : 1.0;
  vTone = tone;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  float grown = vKind > 1.5 ? 0.25 + 0.75 * sqrt(vAge) : vKind > 0.5 ? 1.0 - 0.3 * vAge : 1.0;
  gl_PointSize = what.z > 0.0 ? clamp(what.y * grown * uTall * projectionMatrix[1][1] * 0.5 / -at.z, 1.0, 420.0) : 0.0;
}`;
const FRAG = /* glsl */ `
varying float vKind;
varying float vAge;
varying vec3 vTone;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float d = length(p);
  if (d > 1.0) discard;
  float a;
  if (vKind > 1.5) {
    // a ring, thinner as it goes out
    float w = 0.2 * (1.0 - vAge) + 0.03;
    a = smoothstep(w, 0.0, abs(d - (1.0 - w))) * (1.0 - vAge) * (1.0 - vAge);
  } else if (vKind > 0.5) {
    // the burst: a hot middle, and four points to it
    float star = max(0.0, 1.0 - abs(p.x) * 9.0 - abs(p.y) * 0.9) + max(0.0, 1.0 - abs(p.y) * 9.0 - abs(p.x) * 0.9);
    a = (exp(-d * d * 7.0) * 1.6 + star * 0.9 + (1.0 - d) * 0.12) * (1.0 - vAge) * (1.0 - vAge);
  } else {
    a = (1.0 - d * d) * (1.0 - vAge * vAge);
  }
  gl_FragColor = vec4(vTone * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (a: number, b: number) => a + (b - a) * Math.random();
/** Hot, for one that's landed; and cold, off a guard */
const HOT: [number, number, number] = [3.4, 2.5, 1.3];
const WHITE: [number, number, number] = [3.2, 3.0, 2.8];
const COLD: [number, number, number] = [0.9, 1.3, 2.2];

export class Sparks {
  readonly root = new THREE.Group();
  private readonly at = new Float32Array(MOST * 3);
  private readonly what = new Float32Array(MOST * 4);
  private readonly tone = new Float32Array(MOST * 3);
  private readonly go = new Float32Array(MOST * 3);
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('what', new THREE.BufferAttribute(this.what, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tone', new THREE.BufferAttribute(this.tone, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTall: { value: 800 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.userData.noAO = true;
    this.points.visible = false;
    this.root.add(this.points);
  }

  clear() {
    this.what.fill(0);
    this.points.visible = false;
  }
  /** How many of them are still going */
  get live() {
    let n = 0;
    for (let i = 0; i < MOST; i++) if (this.what[i * 4 + 2] > 0) n++;
    return n;
  }

  private put(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, tone: readonly [number, number, number], k = 1) {
    const o = this.next;
    this.next = (this.next + 1) % MOST;
    this.at.set([x, y, z], o * 3);
    this.go.set([vx, vy, vz], o * 3);
    this.what.set([kind, size, life, life], o * 4);
    this.tone.set([tone[0] * k, tone[1] * k, tone[2] * k], o * 3);
  }

  /** One's landed at (x, y, z), going (dx, dy, dz), as hard as `power` (0 … 1); or been stopped there */
  hit(x: number, y: number, z: number, dx: number, dy: number, dz: number, power: number, stopped = false) {
    if (stopped) {
      this.put(1, x, y, z, 0, 0, 0, 0.16 + 0.3 * power, 0.12, COLD, 0.7);
      for (let i = 0; i < 3 + Math.round(5 * power); i++) this.put(0, x, y, z, rand(-1.4, 1.4) - dx, rand(0, 1.6), rand(-1.4, 1.4) - dz, rand(0.012, 0.02), rand(0.12, 0.25), COLD);
      this.points.visible = true;
      return;
    }
    const big = power ** 1.2;
    // (never so big, or so bright, that whoever it's landed on can't be seen for it)
    this.put(1, x, y, z, 0, 0, 0, 0.26 + 0.44 * big, 0.08 + 0.1 * big, WHITE, 0.4 + 0.3 * big);
    if (power > 0.3) this.put(2, x, y, z, 0, 0, 0, 0.45 + 0.75 * big, 0.2 + 0.16 * big, HOT, 0.35 + 0.3 * big);
    const fast = 1.6 + 5 * power;
    for (let i = 0; i < 4 + Math.round(22 * big); i++) {
      const v = fast * rand(0.3, 1.1);
      this.put(0, x, y, z, dx * v + rand(-1, 1) * v * 0.7, dy * v + rand(-0.4, 1) * v * 0.7, dz * v + rand(-1, 1) * v * 0.7, rand(0.014, 0.03) * (0.8 + 0.6 * power), rand(0.18, 0.42), i % 3 ? HOT : WHITE);
    }
    this.points.visible = true;
  }

  step(dt: number, tall: number) {
    this.points.material.uniforms.uTall.value = tall;
    if (!this.points.visible || dt <= 0) return;
    const { at, go, what } = this;
    let live = 0;
    const drag = Math.exp(-dt * 3);
    for (let i = 0; i < MOST; i++) {
      if (what[i * 4 + 2] <= 0) continue;
      what[i * 4 + 2] = Math.max(0, what[i * 4 + 2] - dt);
      const j = i * 3;
      if (what[i * 4] < 0.5) {
        go[j] *= drag;
        go[j + 2] *= drag;
        go[j + 1] = go[j + 1] * drag - G * dt;
        at[j] += go[j] * dt;
        at[j + 1] += go[j + 1] * dt;
        at[j + 2] += go[j + 2] * dt;
      }
      if (what[i * 4 + 2] > 0) live++;
    }
    this.points.visible = live > 0;
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('what').needsUpdate = true;
    this.points.geometry.getAttribute('tone').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
