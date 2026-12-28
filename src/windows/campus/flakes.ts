/* flakes — a pool of bits that fly about and are gone: ash off somebody
   (DustFx.tsx), clods of earth out of a crater (CraterFx.tsx). They cover what's
   behind them, where particles.ts's add light to it; and once they're off, it's
   the graphics card that works out where each has got to, so a thousand of them
   cost no more here than one. */

import * as THREE from 'three';

type Style = {
  /** how many there can be at once */
  most: number;
  /** what pulls them down (m/s²), what holds them back (per second), and what the wind does to them (m/s, once they've been in it a bit) */
  falls: number;
  drag: number;
  wind: [number, number, number];
  /** how much they flutter about (m/s), and turn */
  flutter: number;
};

const vertex = /* glsl */ `
  attribute vec4 aFrom; // where from, and when
  attribute vec4 aGo; // how fast, and for how long
  attribute vec4 aLook; // its colour, and how big
  uniform float uTime, uHigh, uFalls, uDrag, uFlutter;
  uniform vec3 uWind;
  varying vec3 vTint;
  varying float vAge, vTurn, vSeed;
  void main() {
    float t = uTime - aFrom.w;
    vAge = t / aGo.w;
    vTint = aLook.rgb;
    if (t < 0.0 || vAge >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    vSeed = fract(aFrom.w * 43.7 + aFrom.x * 17.3 + aFrom.y * 91.7 + aFrom.z * 7.9);
    vec3 p = aFrom.xyz + aGo.xyz * (1.0 - exp(-uDrag * t)) / uDrag;
    p += uWind * t * t / (t + 0.8);
    p.y -= 0.5 * uFalls * t * t;
    p += vec3(sin(t * 3.1 + vSeed * 40.0), sin(t * 2.3 + vSeed * 70.0) * 0.7, cos(t * 2.7 + vSeed * 55.0)) * uFlutter * t;
    vTurn = vSeed * 6.28 + t * (2.0 + 9.0 * fract(vSeed * 7.7)) * (vSeed > 0.5 ? 1.0 : -1.0);
    vec4 v = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * v;
    // (never less than there's any seeing)
    gl_PointSize = max(1.2, aLook.a * uHigh * projectionMatrix[1][1] / max(0.05, -v.z));
  }`;
const fragment = /* glsl */ `
  uniform float uLit;
  uniform vec3 uTo;
  varying vec3 vTint;
  varying float vAge, vTurn, vSeed;
  void main() {
    // a scrap of something, turning over: never square, and edge on every so often
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float c = cos(vTurn), s = sin(vTurn);
    q = mat2(c, -s, s, c) * q;
    q.y /= 0.3 + 0.7 * abs(cos(vTurn * 1.7 + vSeed * 9.0));
    float a = atan(q.y, q.x);
    float edge = 0.62 + 0.2 * sin(a * 3.0 + vSeed * 20.0) + 0.14 * sin(a * 5.0 + vSeed * 50.0);
    if (length(q) > edge) discard;
    vec3 col = mix(vTint, uTo, smoothstep(0.0, 0.22, vAge)) * (0.75 + 0.5 * fract(vSeed * 3.3));
    gl_FragColor = vec4(col * uLit, 1.0 - smoothstep(0.6, 1.0, vAge));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const view = new THREE.Vector4();

export class Flakes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private from = Infinity;
  private to = -1;
  private last = -Infinity;
  private readonly at: THREE.BufferAttribute[];

  /** `to`: what colour they all end up (null: the one they set off with) */
  constructor(private readonly style: Style, to: readonly [number, number, number]) {
    const g = new THREE.BufferGeometry();
    this.at = ['aFrom', 'aGo', 'aLook'].map((name) => {
      const a = new THREE.BufferAttribute(new Float32Array(style.most * 4).fill(name === 'aFrom' ? -1e6 : 1), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    });
    // (three.js wants to see one; it's aFrom that's gone by)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(style.most * 3), 3));
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uHigh: { value: 400 },
        uFalls: { value: style.falls },
        uDrag: { value: Math.max(0.01, style.drag) },
        uFlutter: { value: style.flutter },
        uWind: { value: new THREE.Vector3(...style.wind) },
        uLit: { value: 1 },
        uTo: { value: new THREE.Vector3(...to) },
      },
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.visible = false;
    this.points.userData.noAO = true;
    // (how big a metre is on whatever it's being drawn to)
    this.points.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(view);
      m.uniforms.uHigh.value = view.w / 2;
    };
  }

  /** One off from (x, y, z) at (vx, vy, vz), `size` across (m), in a colour, for so long (s) */
  emit(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, r: number, g: number, b: number, life: number) {
    const i = this.next;
    this.next = (i + 1) % this.style.most;
    const [from, go, look] = this.at;
    from.setXYZW(i, x, y, z, now);
    go.setXYZW(i, vx, vy, vz, life);
    look.setXYZW(i, r, g, b, size);
    this.from = Math.min(this.from, i);
    this.to = Math.max(this.to, i);
    this.last = Math.max(this.last, now + life);
  }

  /** `lit`: how light it is out there (1 a clear day) */
  frame(now: number, lit: number) {
    const u = this.points.material.uniforms;
    u.uTime.value = now;
    u.uLit.value = lit;
    this.points.visible = now < this.last;
    if (this.to < 0) return;
    for (const a of this.at) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.from * 4, (this.to - this.from + 1) * 4);
      a.needsUpdate = true;
    }
    this.from = Infinity;
    this.to = -1;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** How light it is, for something that isn't lit by the lights: by day, in the evening, at night (Lighting's) */
export const litBy = (l: { lightIntensity: number; hemiIntensity: number; night: number }) => Math.min(1.3, (0.16 * l.lightIntensity + 0.62 * l.hemiIntensity) * (1 - 0.55 * l.night));
