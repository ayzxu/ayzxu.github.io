/* What hasn't been drawn yet, got ready before it has to be (warmUp.ts): each thing the once, a bit at a time, into what the scene's drawn to. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { byKind, warmer } from '../warmUp';

/** As much of a renderer as it asks anything of */
function pretend() {
  const programs = new Map<THREE.Material, { currentProgram?: unknown }>();
  const log: { into: unknown; mats: THREE.Material[] }[] = [];
  const sent: THREE.Texture[] = [];
  let into: unknown = 'screen';
  const gl = {
    properties: { get: (m: THREE.Material) => programs.get(m) ?? programs.set(m, {}).get(m)! },
    getRenderTarget: () => into,
    setRenderTarget: (t: unknown) => (into = t),
    compile(o: THREE.Object3D) {
      const mats: THREE.Material[] = [];
      o.traverse((q) => mats.push((q as THREE.Mesh).material as THREE.Material));
      for (const m of mats) programs.set(m, { currentProgram: {} });
      log.push({ into, mats });
    },
    initTexture: (t: THREE.Texture) => sent.push(t),
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, programs, log, sent, where: () => into };
}

describe('getting ready', () => {
  const box = new THREE.BoxGeometry();
  it('does everything there is, hidden or not, once each and never two in a frame; and what comes later', () => {
    const scene = new THREE.Scene();
    const target = {} as THREE.WebGLRenderTarget;
    const { gl, log, sent, where, programs } = pretend();
    const picture = new THREE.Texture({ width: 1, height: 1 } as unknown as HTMLImageElement);
    picture.needsUpdate = true;
    const mats = Array.from({ length: 12 }, (_, i) => new THREE.MeshBasicMaterial({ map: i === 3 ? picture : null }));
    mats.forEach((m, i) => {
      const g = new THREE.Group();
      g.visible = i % 2 === 0;
      g.add(new THREE.Mesh(box, m), new THREE.Mesh(box, m));
      scene.add(g);
    });
    // (one's been drawn already)
    programs.set(mats[7], { currentProgram: {} });
    const w = warmer(gl, scene, new THREE.PerspectiveCamera(), target);
    let most = 0;
    for (let i = 0; i < 400; i++) {
      const n = log.length;
      w.step();
      most = Math.max(most, log.length - n);
    }
    expect(most).toBe(1);
    expect(log.map((l) => l.mats.length)).toEqual(Array(11).fill(1));
    expect(new Set(log.flatMap((l) => l.mats)).size).toBe(11);
    expect(log.every((l) => l.into === target)).toBe(true);
    expect(where()).toBe('screen');
    expect(sent).toEqual([picture]);
    const late = new THREE.MeshBasicMaterial();
    scene.add(new THREE.Mesh(box, late));
    for (let i = 0; i < 60; i++) w.step();
    expect(log.length).toBe(12);
    expect(log[11].mats).toEqual([late]);
  });

  it('instances have a shadow’s material of their own, unless they’re not solid, or have one already', () => {
    const scene = new THREE.Scene();
    const mine = new THREE.MeshDepthMaterial();
    const make = (m: THREE.Material, colour = false) => {
      const o = new THREE.InstancedMesh(box, m, 2);
      o.castShadow = true;
      if (colour) o.setColorAt(0, new THREE.Color());
      scene.add(o);
      return o;
    };
    const plain = make(new THREE.MeshStandardMaterial());
    const again = make(new THREE.MeshStandardMaterial());
    const tinted = make(new THREE.MeshStandardMaterial(), true);
    const leaves = make(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));
    const own = make(new THREE.MeshStandardMaterial());
    own.customDepthMaterial = mine;
    const w = warmer(pretend().gl, scene, new THREE.PerspectiveCamera(), null);
    for (let i = 0; i < 10; i++) w.step();
    expect(plain.customDepthMaterial).toBeDefined();
    expect(again.customDepthMaterial).toBe(plain.customDepthMaterial);
    expect(tinted.customDepthMaterial).toBeDefined();
    expect(tinted.customDepthMaterial).not.toBe(plain.customDepthMaterial);
    expect(leaves.customDepthMaterial).toBeUndefined();
    expect(own.customDepthMaterial).toBe(mine);
  });

  it('puts those of a kind together, the nearest first', () => {
    const m = new THREE.MeshBasicMaterial();
    const list = [3, 1, 2].flatMap((z) => [
      { object: new THREE.Mesh(box, m) as THREE.Object3D, z },
      { object: new THREE.InstancedMesh(box, m, 1) as THREE.Object3D, z },
    ]);
    const said = list.sort(byKind).map((i) => `${(i.object as THREE.InstancedMesh).isInstancedMesh ? 'i' : 'm'}${i.z}`);
    expect(said).toEqual(['m1', 'm2', 'm3', 'i1', 'i2', 'i3']);
  });
});
