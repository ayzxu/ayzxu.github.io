/* Only what there is to see's drawn, and as simply as it can be from there: and nothing's missing for it. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beforeDrawing, drawing } from '../beforeDrawing';
import { CulledInstances, inSquares } from '../instanceCull';
import { createGrass, type GrassField } from '../materials';
import { Particles } from '../particles';
import { SkidMarks } from '../skids';
import { CROWN_SHAPES, TREE_DETAIL, bareCrown, leafyCrown, trunkGeometry } from '../trees';

afterEach(() => vi.unstubAllGlobals());
const faces = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('the grass', () => {
  const field = (): GrassField => {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    return { mask: t, maskOrigin: new THREE.Vector2(), maskSize: new THREE.Vector2(1, 1), heights: t, gridOrigin: new THREE.Vector2(), gridCell: 1, gridSize: new THREE.Vector2(2, 2) };
  };
  // (as many as High has)
  const COUNT = 80000;
  const tile = Math.sqrt(COUNT / 70);
  const made = createGrass(COUNT, { base: new THREE.Color(), tip: new THREE.Color() }, field());
  const meshes = made.mesh.children as THREE.Mesh<THREE.InstancedBufferGeometry>[];

  it('is all there, once, however it’s cut up', () => {
    const lists = new Set(meshes.map((m) => m.geometry.getAttribute('aBlade')));
    expect([...lists].reduce((n, a) => n + a.count, 0)).toBe(COUNT);
  });

  it('every blade that’s in view is drawn, wherever you are and whichever way you look; and not all of it for the sky', () => {
    const camera = new THREE.PerspectiveCamera(60, 1.6, 0.25, 3000);
    let [missing, looked] = [0, 0];
    for (let k = 0; k < 16; k++) {
      const [x, z, turn] = [Math.sin(k * 7.7) * 300, Math.cos(k * 3.1) * 300, k * 1.3];
      camera.position.set(x, 1.7, z);
      camera.rotation.set(-0.35 + 0.3 * Math.sin(k), turn, 0, 'YXZ');
      camera.updateMatrixWorld();
      const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const [cx, cz] = [x + ahead.x * 9, z + ahead.z * 9];
      made.update(0, cx, cz);
      made.look(camera);
      const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = new Set(meshes.filter((m) => m.visible).map((m) => m.geometry.getAttribute('aBlade')));
      const p = new THREE.Vector3();
      for (const at of new Set(meshes.map((m) => m.geometry.getAttribute('aBlade')))) {
        for (let i = 0; i < at.count; i++) {
          // (as the shader puts them)
          const spot = (v: number, c: number) => {
            const f = v - c / tile;
            return c + (f - Math.floor(f) - 0.5) * tile;
          };
          p.set(spot(at.getX(i), cx), 0, spot(at.getY(i), cz));
          const grows = Math.hypot(p.x - cx, p.z - cz) < tile * 0.49;
          if (!grows || !view.containsPoint(p)) continue;
          looked++;
          if (!seen.has(at)) missing++;
        }
      }
      // (one of the three to a square, and the fine ones where you are)
      for (const a of seen) expect(meshes.filter((m) => m.visible && m.geometry.getAttribute('aBlade') === a).length).toBe(1);
    }
    expect(looked).toBeGreaterThan(100000);
    expect(missing).toBe(0);
    camera.rotation.set(1.2, 0, 0, 'YXZ');
    camera.updateMatrixWorld();
    made.look(camera);
    expect(meshes.filter((m) => m.visible).length).toBeLessThan(14);
  });

  it('is simpler the further off it is', () => {
    expect([0, 1, 2].map((i) => faces(meshes[i].geometry))).toEqual([7, 3, 1]);
  });
});

describe('a tree', () => {
  it('a long way off has the same shape to it, of far fewer faces', () => {
    const size = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute).getSize(new THREE.Vector3()).toArray();
    for (const sh of CROWN_SHAPES) {
      const { lobes, forks } = TREE_DETAIL.high;
      for (const [near, far, less] of [
        [leafyCrown(sh, lobes), leafyCrown(sh, lobes, true), 0.34],
        [bareCrown(sh, forks), bareCrown(sh, forks, true), 0.72],
        [trunkGeometry(), trunkGeometry(true), 0.55],
      ] as const) {
        expect(faces(far) / faces(near)).toBeLessThan(less);
        const [a, b] = [size(near), size(far)];
        a.forEach((v, i) => expect(b[i] / v).toBeGreaterThan(0.9));
        a.forEach((v, i) => expect(b[i] / v).toBeLessThan(1.1));
      }
    }
  });

  it('is a near one or a far one, never both or neither, and doesn’t flicker between them', () => {
    const n = 300;
    const set = new CulledInstances(n);
    const sphere = new THREE.Sphere(new THREE.Vector3(), 3);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Matrix4().makeTranslation(i, 0, 0);
      set.setMatrix(i, m, { sphere, matrix: m });
    }
    const mesh = () => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), n);
    const [near, far] = [mesh(), mesh()];
    let changes = 0;
    let was = -1;
    for (let k = 0; k < 200; k++) {
      // (standing about, a step this way and that)
      set.split(2 * Math.sin(k), 0, 0, 85);
      set.fill(near, null, 'near');
      set.fill(far, null, 'far');
      expect(near.count + far.count).toBe(n);
      if (near.count !== was) changes++;
      was = near.count;
    }
    expect(changes).toBeLessThan(5);
    set.split(1000, 0, 0, 85);
    set.fill(near, null, 'near');
    expect(near.count).toBe(0);
  });
});

describe('the ground', () => {
  it('in squares is the same ground: every face of it, once, and each square knows how big it is', () => {
    const g = new THREE.PlaneGeometry(1000, 700, 60, 40).rotateX(-Math.PI / 2);
    const parts = inSquares(g, 260);
    expect(parts.length).toBeGreaterThan(8);
    const key = (ix: THREE.BufferAttribute, i: number) => [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)].join();
    const all = new Set<string>();
    for (let i = 0; i < g.index!.count; i += 3) all.add(key(g.index!, i));
    const p = new THREE.Vector3();
    for (const part of parts) {
      for (let i = 0; i < part.index!.count; i += 3) expect(all.delete(key(part.index!, i))).toBe(true);
      const at = g.getAttribute('position');
      for (let i = 0; i < part.index!.count; i++) expect(part.boundingSphere!.distanceToPoint(p.fromBufferAttribute(at, part.index!.getX(i)))).toBeLessThan(1e-3);
      expect(part.boundingSphere!.radius).toBeLessThan(230);
    }
    expect(all.size).toBe(0);
  });
});

describe('nothing there', () => {
  it('sparks and tyre marks are only drawn while there are any', () => {
    const g = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => g }) });
    const sparks = new Particles(10, 0.1);
    for (let i = 0; i < 20; i++) sparks.update(1 / 60);
    expect(sparks.points.visible).toBe(false);
    sparks.emit(0, 1, 0, 0, 1, 0, new THREE.Color('white'), 1, 0.3);
    expect(sparks.points.visible).toBe(true);
    for (let i = 0; i < 15; i++) {
      sparks.update(1 / 60);
      expect(sparks.points.visible).toBe(true);
    }
    for (let i = 0; i < 20; i++) sparks.update(1 / 60);
    expect(sparks.points.visible).toBe(false);

    const marks = new SkidMarks();
    for (let i = 0; i < 20; i++) marks.tick(i / 60);
    expect(marks.mesh.visible).toBe(false);
    marks.stamp(0, 0, 0, 1, 0, 0.3, 0.1, 1);
    for (let t = 0.4; t < 50; t += 1) {
      marks.tick(t);
      expect(marks.mesh.visible).toBe(true);
    }
    for (let i = 0; i < 20; i++) marks.tick(70 + i / 60);
    expect(marks.mesh.visible).toBe(false);
  });
});

describe('before it’s drawn', () => {
  it('everybody’s asked, whoever’s come and gone; and not twice for the one frame', () => {
    const scene = new THREE.Scene();
    const said: string[] = [];
    const offs = ['trees', 'grass', 'lamps'].map((s) => beforeDrawing(scene, () => said.push(s)));
    const draw = () => scene.onBeforeRender(null as never, scene, new THREE.Camera(), null as never, null as never, null as never);
    draw();
    expect(said).toEqual(['trees', 'grass', 'lamps']);
    // (the first to come's the first to go)
    offs[0]();
    draw();
    expect(said.slice(3)).toEqual(['grass', 'lamps']);
    drawing.again = true;
    draw();
    drawing.again = false;
    expect(said.length).toBe(5);
  });
});
