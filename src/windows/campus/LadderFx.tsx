/* LadderFx — going up through somebody (ladder.ts), as it's left hanging in the
   air behind you: a ring of light where each one was kicked off from, turning, one over another
   all the way up; ribbons off your hands and your feet, wound round the way you went; and
   a scatter of petals where you came through. */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { brawl } from './brawl';
import { MARKED, MARKS, isRung, ladder } from './ladder';
import { sim } from './sim';
import { yourself } from './yourself';

const VIOLET = '#8a4bff';
const PINK = '#ff5fc8';
/** Points to a ribbon, and how long each of them's there (s) */
const LONG = 34;
const STAYS = 0.5;
const PETALS = 90;

/** Rings one inside another, two squares turned across each other between them, and marks round the edge like the ones on a watch */
function ringTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.translate(size / 2, size / 2);
  const R = size * 0.42;
  const draw = () => {
    for (const [r, w] of [[1, 11], [0.88, 4], [0.6, 8], [0.36, 4]]) {
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, 0, R * r, 0, Math.PI * 2);
      g.stroke();
    }
    g.lineWidth = 6;
    for (const turn of [0, Math.PI / 4]) {
      g.beginPath();
      for (let i = 0; i < 4; i++) g.lineTo(Math.cos(turn + (i * Math.PI) / 2) * R * 0.87, Math.sin(turn + (i * Math.PI) / 2) * R * 0.87);
      g.closePath();
      g.stroke();
    }
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const [from, to] = i % 6 ? [0.935, 0.965] : [0.92, 1.07];
      g.lineWidth = i % 6 ? 5 : 9;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * from, Math.sin(a) * R * from);
      g.lineTo(Math.cos(a) * R * to, Math.sin(a) * R * to);
      g.stroke();
    }
  };
  // (the glow of it, and then the line down the middle)
  g.strokeStyle = VIOLET;
  g.shadowColor = PINK;
  g.shadowBlur = 34;
  draw();
  draw();
  g.shadowBlur = 0;
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(255,214,250,0.55)';
  g.scale(0.998, 0.998);
  draw();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A strip of it: where something's been, the last while, turned to face you */
class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly at: { p: THREE.Vector3; t: number; on: number }[] = Array.from({ length: LONG }, () => ({ p: new THREE.Vector3(), t: 9, on: 0 }));
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos = new Float32Array(LONG * 6);
  private readonly col = new Float32Array(LONG * 8);
  private readonly colour: THREE.Color;

  constructor(colour: string) {
    this.colour = new THREE.Color(colour);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < LONG - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    this.geo.setIndex(index);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noAO = true;
  }

  /** On by dt; and it's at `p` now, if it's to be drawn (`on`, 0 … 1: how much) */
  step(dt: number, p: THREE.Vector3 | null, on: number, eye: THREE.Vector3, wide: number) {
    const { at } = this;
    let any = false;
    for (const q of at) {
      q.t += dt;
      any ||= q.t < STAYS && q.on > 0;
    }
    if (p) {
      const last = at.pop()!;
      last.p.copy(p);
      last.t = 0;
      last.on = on;
      at.unshift(last);
      any = true;
    }
    this.mesh.visible = any;
    if (!any) return;
    for (let i = 0; i < LONG; i++) {
      const q = at[i];
      const [a, b] = [at[Math.max(0, i - 1)], at[Math.min(LONG - 1, i + 1)]];
      // (across the way it's going, and across the way you're looking)
      along.copy(a.p).sub(b.p);
      side.copy(eye).sub(q.p).cross(along);
      const l = side.length();
      const k = Math.max(0, 1 - q.t / STAYS);
      side.multiplyScalar(l > 1e-6 ? (wide * (0.25 + 0.75 * k)) / l : 0);
      // (not from where it was last time to where it is this)
      const gone = q.on <= 0 || b.t - q.t > 0.12 || q.t - a.t > 0.12;
      for (let j = 0; j < 2; j++) {
        const s = j ? 1 : -1;
        const o = (i * 2 + j) * 3;
        this.pos[o] = q.p.x + side.x * s;
        this.pos[o + 1] = q.p.y + side.y * s;
        this.pos[o + 2] = q.p.z + side.z * s;
        const c = (i * 2 + j) * 4;
        // (white where it's just been, and its own colour after)
        const w = Math.max(0, k * 1.5 - 0.95);
        this.col[c] = this.colour.r + (1 - this.colour.r) * w;
        this.col[c + 1] = this.colour.g + (1 - this.colour.g) * w;
        this.col[c + 2] = this.colour.b + (1 - this.colour.b) * w;
        this.col[c + 3] = gone ? 0 : k ** 1.4 * q.on * 0.95;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
const along = new THREE.Vector3();
const side = new THREE.Vector3();

export function LadderFx() {
  const { camera } = useThree();
  const fx = useMemo(() => {
    const root = new THREE.Group();
    const map = ringTexture();
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const rings = Array.from({ length: MARKS }, () => {
      const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false;
      m.renderOrder = 3;
      m.userData.noAO = true;
      root.add(m);
      return m;
    });
    const ribbons = [PINK, VIOLET, VIOLET, PINK].map((c) => new Ribbon(c));
    ribbons.forEach((r) => root.add(r.mesh));
    // (a petal's four corners, and it turns as it falls)
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.5);
    shape.quadraticCurveTo(0.42, 0, 0, 0.5);
    shape.quadraticCurveTo(-0.42, 0, 0, -0.5);
    const petal = new THREE.ShapeGeometry(shape, 3);
    const petals = new THREE.InstancedMesh(petal, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false }), PETALS);
    petals.frustumCulled = false;
    petals.renderOrder = 4;
    petals.userData.noAO = true;
    const each = Array.from({ length: PETALS }, () => ({ t: 9, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Vector3(), size: 0.1 }));
    const [a, b] = [new THREE.Color(PINK), new THREE.Color('#c9a2ff')];
    each.forEach((_, i) => {
      petals.setMatrixAt(i, NOWHERE);
      petals.setColorAt(i, i % 3 ? a : b);
    });
    root.add(petals);
    return { root, map, flat, rings, ribbons, petal, petals, each, next: 0, hits: 0, clock: 0, live: false };
  }, []);
  useEffect(
    () => () => {
      fx.map.dispose();
      fx.flat.dispose();
      fx.petal.dispose();
      fx.petals.dispose();
      (fx.petals.material as THREE.Material).dispose();
      for (const r of fx.rings) (r.material as THREE.Material).dispose();
      for (const r of fx.ribbons) r.dispose();
    },
    [fx],
  );
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new THREE.Vector3(), m: new THREE.Matrix4() }), []);

  // (after you're where you are)
  useFrame((_, delta) => {
    if (sim.paused) return;
    const dt = Math.min(delta, 0.05) * sim.rate;
    fx.clock += dt;
    fx.rings.forEach((r, i) => {
      const m = ladder.marks[i];
      r.visible = !!m;
      if (!m) return;
      // out, with a bit of a spring in it; and slowly gone
      const k = Math.min(1, m.t / 0.2);
      const out = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
      const gone = Math.max(0, (m.t - 2) / (MARKED - 2));
      r.position.set(m.x, m.y, m.z);
      r.scale.setScalar(Math.max(0.01, 2.9 * out * (1 + 0.25 * gone)));
      r.rotation.y = (m.n % 2 ? 1 : -1) * (m.t * 0.9 + 3 * (1 - (1 - k) ** 2));
      (r.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - gone) ** 1.5;
    });
    const rig = yourself.rig;
    const { on, blow, t, count } = brawl;
    const going = on && isRung(blow) && !!rig;
    const ends = rig ? [rig.hands[0], rig.hands[1], rig.soles[1], rig.soles[3]] : [];
    fx.ribbons.forEach((r, i) => {
      // (the drill's off all of you; the kick's off the one foot, and your hands behind you; the heel's only the heel)
      const some = !going || t < 0.03 || t > 0.46 ? 0 : blow === 'twist' ? 1 : blow === 'burner' ? (i === 3 ? 1 : i < 2 ? 0.5 : 0) : i === 3 ? 1 : 0;
      r.step(dt, some ? ends[i].getWorldPosition(tmp.p) : null, some, camera.position, i === 3 && blow !== 'twist' ? 0.13 : 0.075);
    });
    // each time you've come through them
    if (going && count !== fx.hits && ladder.n) {
      const w = brawl.at;
      for (let n = blow === 'meteor' ? 26 : 9; w && n > 0; n--) {
        const q = fx.each[fx.next];
        fx.next = (fx.next + 1) % PETALS;
        const a = Math.random() * Math.PI * 2;
        const v = 1.5 + Math.random() * 3.2;
        q.p.set(w.x, w.y + w.hop + 0.2 + (Math.random() - 0.5) * 0.7, w.z);
        q.v.set(Math.cos(a) * v, 1 + Math.random() * 4, Math.sin(a) * v);
        q.turn.set(Math.random() * 9, Math.random() * 9, Math.random() * 9);
        q.life = 0.9 + Math.random() * 1.1;
        q.size = 0.09 + Math.random() * 0.12;
        q.t = 0;
      }
    }
    fx.hits = count;
    let live = false;
    for (let i = 0; i < PETALS; i++) {
      const q = fx.each[i];
      if (q.t >= q.life) continue;
      q.t += dt;
      live = true;
      const drag = Math.exp(-dt * 2.2);
      q.v.multiplyScalar(drag);
      q.v.y -= 2.4 * dt;
      q.p.addScaledVector(q.v, dt);
      const left = Math.max(0, 1 - q.t / q.life);
      tmp.e.set(q.turn.x * q.t, q.turn.y * q.t, q.turn.z * q.t);
      tmp.m.compose(q.p, tmp.q.setFromEuler(tmp.e), tmp.s.setScalar(left > 0 ? q.size * Math.min(1, left * 2.5) : 0));
      fx.petals.setMatrixAt(i, tmp.m);
    }
    fx.petals.visible = live;
    if (live) fx.petals.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={fx.root} />;
}
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);
