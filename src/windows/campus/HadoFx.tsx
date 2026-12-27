/* HadoFx — the hadouken (hado.ts), as you see it: a ball of light in your
   hands with bits of it being drawn in from all round, then on its way with a
   tail behind it, lighting up the ground under it; and going off, a flash and
   a ring and what's left of it flying out. */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { hado } from './hado';
import { Particles } from './particles';
import { sim } from './sim';
import { standAt } from './world';

const BLUE = new THREE.Color('#4fb4ff');
const PALE = new THREE.Color('#cdeeff');
/** One in the hands, and as many as there are on their way */
const ORBS = 7;
const RINGS = 6;
const GONE = 0.6;

const swirl = /* glsl */ `
  varying vec3 vAt; varying vec3 vN; varying vec3 vV;
  uniform float time, seed;
  void main() {
    vAt = position;
    // (never quite round)
    float w = sin(position.x * 5. + time * 9. + seed) * sin(position.y * 6. - time * 11.) * sin(position.z * 5. + time * 7.);
    vec4 p = modelViewMatrix * vec4(position * (1. + .09 * w), 1.);
    vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz);
    gl_Position = projectionMatrix * p;
  }`;
const swirlLit = /* glsl */ `
  varying vec3 vAt; varying vec3 vN; varying vec3 vV;
  uniform float time, seed, fade;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    // round and round, and folded over itself
    float a = time * 5. + length(vAt.xy) * 4.;
    vec3 q = vec3(mat2(cos(a), -sin(a), sin(a), cos(a)) * vAt.xy, vAt.z);
    float n = noise(q * 3.4 + seed) * .65 + noise(q * 7.5 - time * 3.) * .35;
    float into = clamp(dot(vN, vV), 0., 1.);
    float rim = pow(1. - into, 1.6);
    float bands = smoothstep(.42, .75, n);
    // (its own colour, whatever's behind it: blue, and white where it's thickest)
    vec3 c = mix(vec3(0., .055, .72), vec3(.03, .4, 1.), bands) + vec3(.7, .9, 1.) * (smoothstep(.72, 1., into) * 1.5 + bands * rim * .3);
    gl_FragColor = vec4(c * (1. + .5 * bands), clamp(.7 + .25 * bands + .3 * into, 0., .98) * fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const tailLit = /* glsl */ `
  varying vec2 vUv; uniform float time, seed, fade;
  void main() {
    // (thick at the ball, and pulled out to nothing behind it)
    float along = vUv.y;
    float w = .55 + .45 * sin(vUv.x * 25.1 + time * 30. + along * 9. + seed);
    float k = pow(along, 1.7) * (.35 + .65 * w);
    gl_FragColor = vec4(mix(vec3(0., .1, .85), vec3(.2, .6, 1.), along * along * w) * 1.15, k * .85 * fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const plain = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

function softDot(ring = false): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, ring ? size * 0.3 : 0, size / 2, size / 2, size / 2);
  if (ring) {
    grad.addColorStop(0, 'rgba(30,110,255,0)');
    grad.addColorStop(0.55, 'rgba(30,110,255,0.35)');
    grad.addColorStop(0.74, 'rgba(90,180,255,0.95)');
    grad.addColorStop(0.82, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(20,90,255,0)');
  } else {
    grad.addColorStop(0, 'rgba(190,230,255,0.95)');
    grad.addColorStop(0.25, 'rgba(90,175,255,0.5)');
    grad.addColorStop(0.6, 'rgba(50,120,255,0.14)');
    grad.addColorStop(1, 'rgba(40,100,255,0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const UP = new THREE.Vector3(0, 1, 0);

export function HadoFx() {
  const { camera } = useThree();
  const fx = useMemo(() => {
    const root = new THREE.Group();
    root.userData.noAO = true;
    const dot = softDot();
    const hoop = softDot(true);
    const ball = new THREE.IcosahedronGeometry(1, 4);
    // (its wide end at the ball, its point trailing: along +y, from there back)
    const cone = new THREE.CylinderGeometry(0.92, 0.12, 1, 20, 6, true).translate(0, -0.5, 0);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // (not added on: light added to a bright lawn's only a brighter lawn. What's to be blue there covers it)
    const over = { transparent: true, depthWrite: false };
    const orbs = Array.from({ length: ORBS }, () => {
      const g = new THREE.Group();
      const uniforms = { time: { value: 0 }, seed: { value: 0 }, fade: { value: 1 } };
      const shell = new THREE.Mesh(ball, new THREE.ShaderMaterial({ vertexShader: swirl, fragmentShader: swirlLit, uniforms, ...over }));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, ...over }));
      glow.scale.setScalar(4.6);
      const tail = new THREE.Mesh(cone, new THREE.ShaderMaterial({ vertexShader: plain, fragmentShader: tailLit, uniforms, side: THREE.DoubleSide, ...over }));
      g.add(shell, glow, tail);
      const under = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: dot, ...over, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      g.visible = under.visible = false;
      g.traverse((o) => {
        o.frustumCulled = false;
        o.renderOrder = 5;
        o.userData.noAO = true;
      });
      under.renderOrder = 3;
      under.userData.noAO = true;
      root.add(g, under);
      return { g, shell, glow, tail, under, uniforms };
    });
    const rings = Array.from({ length: RINGS }, () => {
      const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: hoop, ...over }));
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, ...over }));
      // (and the ball itself, coming apart)
      const uniforms = { time: { value: 0 }, seed: { value: 0 }, fade: { value: 1 } };
      const blast = new THREE.Mesh(ball, new THREE.ShaderMaterial({ vertexShader: swirl, fragmentShader: swirlLit, uniforms, ...over }));
      blast.frustumCulled = false;
      blast.renderOrder = 5;
      blast.userData.noAO = true;
      ring.visible = flash.visible = blast.visible = false;
      ring.renderOrder = flash.renderOrder = 6;
      ring.userData.noAO = flash.userData.noAO = true;
      root.add(ring, flash, blast);
      return { ring, flash, blast, uniforms };
    });
    const bits = new Particles(360, 0.075, 0);
    return { root, dot, hoop, ball, cone, flat, orbs, rings, bits, clock: 0 };
  }, []);
  useEffect(
    () => () => {
      for (const t of [fx.dot, fx.hoop, fx.ball, fx.cone, fx.flat, fx.bits]) t.dispose();
      for (const o of fx.orbs) for (const m of [o.shell, o.glow, o.tail, o.under]) (m.material as THREE.Material).dispose();
      for (const r of fx.rings) for (const m of [r.ring, r.flash, r.blast]) (m.material as THREE.Material).dispose();
    },
    [fx],
  );
  const tmp = useMemo(() => ({ v: new THREE.Vector3() }), []);

  // (after your hands are where they are)
  useFrame((_, delta) => {
    if (sim.paused) return;
    const dt = Math.min(delta, 0.05) * sim.rate;
    fx.clock += dt;
    const put = (i: number, x: number, y: number, z: number, r: number, seed: number, v: { x: number; y: number; z: number } | null, fade: number, long = 1) => {
      const o = fx.orbs[i];
      o.g.visible = true;
      o.g.position.set(x, y, z);
      o.g.scale.setScalar(r);
      o.uniforms.time.value = fx.clock;
      o.uniforms.seed.value = seed;
      o.uniforms.fade.value = fade;
      const beat = 1 + 0.12 * Math.sin(fx.clock * 31 + seed);
      o.glow.scale.setScalar(4.4 * beat);
      o.glow.material.opacity = 0.6 * fade;
      o.tail.visible = !!v;
      if (v) {
        const s = Math.hypot(v.x, v.y, v.z) || 1;
        // (the tail's as long as it's had time to be)
        o.tail.quaternion.setFromUnitVectors(UP, tmp.v.set(v.x / s, v.y / s, v.z / s));
        o.tail.scale.set(1, 5.2 * long, 1);
      }
      // what it lights up under it
      const floor = standAt(x, z, y + 0.3).y;
      const off = y - floor;
      o.under.visible = off < 3;
      if (o.under.visible) {
        o.under.position.set(x, floor + 0.03, z);
        o.under.scale.setScalar(r * 9);
        o.under.material.opacity = 0.55 * fade * (1 - off / 3);
      }
    };
    for (const o of fx.orbs) o.g.visible = o.under.visible = false;
    if (hado.charge > 0) {
      const { charge, x, y, z } = hado;
      put(0, x, y, z, 0.05 + 0.24 * charge, 0, null, Math.min(1, charge * 3));
      // (drawn in from all round)
      for (let n = Math.random() < dt * 60 * (0.6 + charge) ? 2 : 0; n > 0; n--) {
        const a = Math.random() * Math.PI * 2;
        const b = Math.random() * 2 - 1;
        const s = Math.sqrt(1 - b * b);
        const r = 0.5 + 0.5 * Math.random();
        const [ux, uy, uz] = [Math.cos(a) * s, b, Math.sin(a) * s];
        const life = 0.22 + 0.12 * Math.random();
        fx.bits.emit(x + ux * r, y + uy * r, z + uz * r, (-ux * r) / life, (-uy * r) / life, (-uz * r) / life, Math.random() < 0.3 ? PALE : BLUE, 2.2, life);
      }
    }
    hado.balls.forEach((b, i) => {
      if (i + 1 >= ORBS) return;
      const v = { x: b.vx, y: Math.abs(b.vy) < 2.5 ? 0 : b.vy, z: b.vz };
      // (running out, it goes thin)
      put(i + 1, b.x, b.y, b.z, b.r * (0.5 + 0.5 * Math.min(1, b.t / 0.14)), b.seed, v, Math.min(1, Math.max(0, (2.1 - b.t) / 0.25)), Math.min(1, b.t / 0.12));
      if (Math.random() < dt * 60 * 0.9) {
        const a = Math.random() * Math.PI * 2;
        const l = Math.hypot(b.vx, b.vz) || 1;
        const [ox, oy, oz] = [(-b.vz / l) * Math.cos(a) * b.r, Math.sin(a) * b.r, (b.vx / l) * Math.cos(a) * b.r];
        fx.bits.emit(b.x + ox, b.y + oy, b.z + oz, b.vx * 0.25 + ox * 3, oy * 3, b.vz * 0.25 + oz * 3, Math.random() < 0.4 ? PALE : BLUE, 1, 0.25 + Math.random() * 0.3);
      }
    });
    for (const r of fx.rings) r.ring.visible = r.flash.visible = r.blast.visible = false;
    hado.bursts.forEach((b, i) => {
      if (i >= RINGS) return;
      const r = fx.rings[i];
      const k = b.t / GONE;
      // (no bigger than it need be, right up in your eyes)
      const near = Math.min(1, camera.position.distanceTo(tmp.v.set(b.x, b.y, b.z)) / 4);
      const big = (1 + 0.6 * b.power) * near;
      // (three things, one inside another: it's white, and then it's blue and coming apart, and then it's the ring going out)
      const out = Math.min(1, k * 1.8);
      r.blast.visible = out < 1;
      r.blast.position.set(b.x, b.y, b.z);
      r.blast.scale.setScalar(big * (0.45 + 0.75 * (1 - (1 - out) ** 3)));
      r.uniforms.time.value = fx.clock * 0.6;
      r.uniforms.seed.value = b.x + b.z;
      r.uniforms.fade.value = (1 - out) ** 1.4;
      r.ring.visible = k < 1;
      r.ring.position.set(b.x, b.y, b.z);
      r.ring.scale.setScalar(big * (0.8 + 3.8 * (1 - (1 - k) ** 3)));
      r.ring.material.opacity = (1 - k) ** 2.2;
      r.flash.visible = k < 0.5;
      r.flash.position.copy(r.ring.position);
      r.flash.scale.setScalar(big * (3.4 + 3 * k));
      r.flash.material.opacity = Math.max(0, 1 - k * 2);
      if (b.t <= dt * 1.5) {
        for (let n = 0; n < 46 + 30 * b.power; n++) {
          const a = Math.random() * Math.PI * 2;
          const c = Math.random() * 2 - 1;
          const s = Math.sqrt(1 - c * c);
          const v = 2 + Math.random() * 7;
          fx.bits.emit(b.x, b.y, b.z, Math.cos(a) * s * v, c * v, Math.sin(a) * s * v, n % 3 ? BLUE : PALE, 1.3, 0.2 + Math.random() * 0.4);
        }
      }
    });
    fx.bits.update(dt);
  });

  return (
    <>
      <primitive object={fx.root} />
      <primitive object={fx.bits.points} />
    </>
  );
}
