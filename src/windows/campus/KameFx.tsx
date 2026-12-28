/* KameFx — the kamehameha (kame.ts), as you see it: gathered, a ball of light
   between your hands with everything being drawn into it and flames of it
   round you; and let go of, the beam, white down the middle and blue round that,
   lighting up the ground on its way, and what it does where it ends. */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { brawl } from './brawl';
import { aimAlong, kame } from './kame';
import { auraMaterial, ballMaterial, beamMaterial, over, shineMaterial, softLight } from './kameLook';
import { Particles } from './particles';
import type { PlayerState } from './runner';
import { sim } from './sim';
import { floorAt } from './world';

const BLUE = new THREE.Color('#3f9dff');
const PALE = new THREE.Color('#d4f0ff');
const UP = new THREE.Vector3(0, 1, 0);
/** The strip of ground it lights: so many cuts along it, and so far (m) */
const CUTS = 34;
const SHINES = 60;
const RINGS = 5;

export function KameFx({ player }: { player: React.RefObject<PlayerState> }) {
  const { camera } = useThree();
  const fx = useMemo(() => {
    const root = new THREE.Group();
    const maps = { dot: softLight('dot'), ring: softLight('ring'), star: softLight('star') };
    const tube = new THREE.CylinderGeometry(1, 1, 1, 26, 56, true).translate(0, 0.5, 0);
    const round = new THREE.IcosahedronGeometry(1, 5);
    const card = new THREE.PlaneGeometry(1, 1);
    const beam = [new THREE.Mesh(tube, beamMaterial('glow')), new THREE.Mesh(tube, beamMaterial('core'))];
    const ball = new THREE.Mesh(round, ballMaterial());
    const burst = new THREE.Mesh(round, ballMaterial());
    const aura = new THREE.Mesh(card, auraMaterial());
    const light = (map: THREE.Texture) => new THREE.Sprite(new THREE.SpriteMaterial({ map, ...over }));
    const [glow, star, flash, far] = [light(maps.dot), light(maps.star), light(maps.dot), light(maps.dot)];
    const rings = Array.from({ length: RINGS }, () => {
      const m = new THREE.Mesh(card, new THREE.MeshBasicMaterial({ map: maps.ring, side: THREE.DoubleSide, toneMapped: false, ...over }));
      return { m, t: 9, big: 1, at: new THREE.Vector3(), way: new THREE.Vector3(0, 0, 1), goes: 0 };
    });
    // the ground under it
    const strip = new THREE.BufferGeometry();
    const n = (CUTS + 1) * 3;
    const uv = new Float32Array(n * 2);
    const index: number[] = [];
    for (let i = 0; i <= CUTS; i++)
      for (let k = 0; k < 3; k++) {
        uv.set([k / 2, i / CUTS], (i * 3 + k) * 2);
        if (i < CUTS && k < 2) {
          const a = i * 3 + k;
          index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        }
      }
    strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    strip.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    strip.setAttribute('aNear', new THREE.BufferAttribute(new Float32Array(n), 1));
    strip.setIndex(index);
    const shine = new THREE.Mesh(strip, shineMaterial());
    root.add(shine, aura, far, glow, ...beam, ball, burst, flash, star, ...rings.map((r) => r.m));
    [shine, aura, far, glow, beam[0], beam[1], ball, burst, flash, star].forEach((o, i) => (o.renderOrder = i === 0 ? 3 : 5 + i * 0.05));
    root.traverse((o) => {
      o.frustumCulled = false;
      o.userData.noAO = true;
      if (o !== root) o.visible = false;
    });
    rings.forEach((r) => (r.m.renderOrder = 6));
    return { root, maps, tube, round, card, strip, beam, ball, burst, aura, glow, star, flash, far, rings, shine, bits: new Particles(520, 0.085, 0), nextRing: 0, clock: 0, was: 'off', pulse: 0, show: 0 };
  }, []);
  useEffect(
    () => () => {
      for (const t of [...Object.values(fx.maps), fx.tube, fx.round, fx.card, fx.strip, fx.bits]) t.dispose();
      fx.root.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    },
    [fx],
  );
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), way: new THREE.Vector3(), q: new THREE.Quaternion(), end: new THREE.Vector3() }), []);

  // (after your hands are where they are)
  useFrame((_, delta) => {
    const s = player.current;
    if (sim.paused || !s) return;
    const dt = Math.min(delta, 0.05) * sim.rate;
    fx.clock += dt;
    const { phase, power, fades } = kame;
    const { v, way, end } = tmp;
    if (phase !== 'off') {
      // what's in the middle of the view's where it's to go
      camera.getWorldDirection(way);
      const { x, y, z } = camera.position;
      aimAlong(x, y, z, way.x, way.y, way.z, Math.hypot(x - s.x, y - s.y - 1.4, z - s.z), dt);
    }
    const ring = (x: number, y: number, z: number, wx: number, wy: number, wz: number, big: number, goes = 0) => {
      const r = fx.rings[fx.nextRing];
      fx.nextRing = (fx.nextRing + 1) % RINGS;
      r.at.set(x, y, z);
      r.way.set(wx, wy, wz);
      r.t = 0;
      r.big = big;
      r.goes = goes;
    };
    const spark = (x: number, y: number, z: number, speed: number, life: number, bright = 1.6) => {
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * 2 - 1;
      const c = Math.sqrt(1 - b * b);
      const k = speed * (0.35 + 0.65 * Math.random());
      fx.bits.emit(x, y, z, Math.cos(a) * c * k, b * k + 1, Math.sin(a) * c * k, Math.random() < 0.4 ? PALE : BLUE, bright, life * (0.5 + 0.5 * Math.random()));
    };
    const { x, y, z, dx, dy, dz } = kame;

    // (in your own eyes there's to be some seeing past it)
    const slim = brawl.real ? 0.42 : 1;

    /* gathered */
    const held = phase === 'gather';
    fx.ball.visible = fx.glow.visible = fx.star.visible = held;
    if (held) {
      const k = Math.min(1, kame.t / 0.35);
      const beat = 1 + 0.07 * Math.sin(fx.clock * 21) + 0.05 * Math.sin(fx.clock * 34);
      const r = (0.045 + 0.17 * power) * k * (brawl.real ? 0.55 : 1);
      fx.ball.position.set(x, y, z);
      fx.ball.scale.setScalar(r);
      fx.ball.material.uniforms.uTime.value = fx.clock;
      fx.ball.material.uniforms.uFade.value = k;
      fx.glow.position.copy(fx.ball.position);
      fx.glow.scale.setScalar((0.9 + 3 * power) * beat * k * slim);
      fx.glow.material.opacity = 0.45 + 0.45 * power;
      fx.star.position.copy(fx.ball.position);
      fx.star.scale.setScalar((1.1 + 4.2 * power) * beat * k * slim);
      fx.star.material.opacity = 0.35 + 0.6 * power;
      // drawn in from all round, from further off the more there is
      for (let n = dt * 60 * (1.2 + 3.2 * power) + Math.random(); n >= 1; n--) {
        const a = Math.random() * Math.PI * 2;
        const b = Math.random() * 2 - 1;
        const c = Math.sqrt(1 - b * b);
        const far = 0.7 + (0.6 + 1.7 * power) * Math.random();
        const [ux, uy, uz] = [Math.cos(a) * c, b, Math.sin(a) * c];
        const life = 0.26 + 0.16 * Math.random();
        fx.bits.emit(x + ux * far, y + uy * far, z + uz * far, (-ux * far) / life, (-uy * far) / life, (-uz * far) / life, Math.random() < 0.35 ? PALE : BLUE, 2.4, life);
      }
    }

    /* round you, all the while */
    const round = held ? Math.min(1, kame.t / 0.5) * (0.45 + 0.55 * power) : phase === 'fire' ? 0.75 : 0;
    const shown = fx.aura.material.uniforms.uFade;
    shown.value += (round - shown.value) * (1 - Math.exp(-dt * 7));
    // (not in your own eyes, where you'd be looking out through it)
    fx.aura.visible = shown.value > 0.01 && !brawl.real;
    if (fx.aura.visible) {
      fx.aura.position.set(s.x, s.y + 1.28, s.z);
      fx.aura.scale.set(2.5 + 0.5 * power, 3 + 0.7 * power, 1);
      v.copy(camera.position).setY(fx.aura.position.y);
      fx.aura.lookAt(v);
      // (behind you, from wherever it's seen)
      fx.aura.position.addScaledVector(v.sub(fx.aura.position).normalize(), -0.45);
      fx.aura.material.uniforms.uTime.value = fx.clock;
    }

    /* let go of */
    const on = phase === 'fire' || fades > 0;
    if (on && fx.was !== 'fire' && phase === 'fire') {
      for (let i = 0; i < 3; i++) ring(x + dx * i * 0.9, y + dy * i * 0.9, z + dz * i * 0.9, dx, dy, dz, (2 + 2.4 * power) * (1 - i * 0.22) * slim, 5 + i * 5);
      for (let i = 0; i < 60; i++) spark(x, y, z, 9, 0.45);
      fx.pulse = 0;
    }
    fx.was = phase;
    const { r } = kame;
    const reach = Math.max(0.5, kame.reach);
    way.set(dx, dy, dz);
    end.set(x, y, z).addScaledVector(way, reach);
    const meets = !!kame.meets && kame.reach >= kame.far - 0.05;
    // (up from nothing, and thin before it's gone)
    const thick = Math.min(1, 0.35 + kame.t / 0.12) * fades ** 0.8;
    // (where it leaves your hands)
    if (on) {
      fx.ball.visible = true;
      fx.ball.position.set(x, y, z).addScaledVector(way, 0.1);
      fx.ball.scale.setScalar(r * 0.72 * thick * slim * (brawl.real ? 0.6 : 1) * (1 + 0.02 * Math.sin(fx.clock * 29)));
      fx.ball.material.uniforms.uTime.value = fx.clock;
      fx.ball.material.uniforms.uFade.value = fades;
    }
    fx.beam.forEach((m, i) => {
      m.visible = on;
      if (!on) return;
      m.position.set(x, y, z);
      m.quaternion.setFromUnitVectors(UP, way);
      const u = m.material.uniforms;
      u.uTime.value = fx.clock;
      u.uLong.value = reach;
      u.uWide.value = r * (i ? 0.68 : 1.4) * thick * slim * (1 + 0.012 * Math.sin(fx.clock * 26));
      u.uMeets.value = +meets;
      u.uFade.value = Math.min(1, fades * 1.4);
    });
    fx.flash.visible = on;
    if (on) {
      fx.flash.position.set(x, y, z).addScaledVector(way, 0.15);
      fx.flash.scale.setScalar((2.2 + 2.6 * power) * thick * slim * slim * (1 + 0.02 * Math.sin(fx.clock * 31)));
      fx.flash.material.opacity = 0.85 * fades;
      fx.star.visible = true;
      fx.star.position.copy(fx.flash.position);
      fx.star.scale.setScalar((3.6 + 4.5 * power) * thick * slim * slim);
      fx.star.material.opacity = 0.75 * fades;
    }
    fx.burst.visible = fx.far.visible = on;
    if (on) {
      // the front of it, or what it's come up against
      const big = meets ? 1.25 + 1.5 * power : r * 1.3;
      fx.burst.position.copy(end);
      fx.burst.scale.setScalar(Math.max(0.01, big * thick * (1 + 0.03 * Math.sin(fx.clock * 24))));
      fx.burst.material.uniforms.uTime.value = fx.clock;
      fx.burst.material.uniforms.uFade.value = fades * 0.92;
      fx.far.position.copy(end);
      fx.far.scale.setScalar(big * 6 * thick);
      fx.far.material.opacity = 0.8 * fades;
      if (phase === 'fire') {
        if ((fx.pulse -= dt) <= 0) {
          fx.pulse = 0.17;
          if (meets) ring(end.x, end.y, end.z, -dx, -dy, -dz, big * 3.4);
          else ring(x, y, z, dx, dy, dz, r * 4.4 * slim, 26);
        }
        if (meets) for (let n = dt * 60 * 3.4 + Math.random(); n >= 1; n--) spark(end.x, end.y, end.z, 11 + 6 * power, 0.55);
        // (and off the sides of it, all the way along)
        for (let n = dt * 60 * 3 + Math.random(); n >= 1; n--) {
          const q = Math.random() ** 1.6 * Math.min(reach, 34);
          spark(x + dx * q, y + dy * q, z + dz * q, 3.2, 0.4);
        }
      }
    }

    /* and under it */
    fx.shine.visible = on;
    if (on) {
      const pos = fx.strip.getAttribute('position') as THREE.BufferAttribute;
      const near = fx.strip.getAttribute('aNear') as THREE.BufferAttribute;
      const l = Math.hypot(dx, dz) || 1;
      const [sx, sz] = [-dz / l, dx / l];
      const long = Math.min(reach, SHINES);
      for (let i = 0; i <= CUTS; i++) {
        const q = (i / CUTS) * long;
        const [px, py, pz] = [x + dx * q, y + dy * q, z + dz * q];
        const wide = 2.2 + 3 * r + Math.max(0, py - s.y) * 0.4;
        for (let k = 0; k < 3; k++) {
          const [gx, gz] = [px + sx * (k - 1) * wide, pz + sz * (k - 1) * wide];
          const f = floorAt(gx, gz, py + 0.5).y;
          pos.setXYZ(i * 3 + k, gx, f + 0.05, gz);
          near.setX(i * 3 + k, Math.max(0, 1 - (py - f) / 7) ** 1.3);
        }
      }
      pos.needsUpdate = near.needsUpdate = true;
      fx.shine.material.uniforms.uFade.value = fades;
    }

    for (const r of fx.rings) {
      r.t += dt;
      const k = r.t / 0.34;
      r.m.visible = k < 1;
      if (k >= 1) continue;
      r.m.position.copy(r.at).addScaledVector(r.way, r.goes * r.t);
      r.m.quaternion.setFromUnitVectors(v.set(0, 0, 1), r.way);
      r.m.scale.setScalar(r.big * (0.35 + 0.75 * (1 - (1 - k) ** 2.4)));
      r.m.material.opacity = 0.8 * (1 - k) ** 1.5;
    }
    fx.bits.update(dt);
  });

  return (
    <>
      <primitive object={fx.root} />
      <primitive object={fx.bits.points} />
    </>
  );
}
