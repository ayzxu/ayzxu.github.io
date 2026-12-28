/* warmUp — what hasn't been drawn yet, got ready before it has to be.

   A material's nothing but a few words till the first time it's drawn: then they're
   made into a program for the graphics card, which can take it anything from
   a few hundredths of a second to a good part of one, and everything stops while it does.
   The campus has a lot that isn't there till it's called for (the sparks off a
   punch, a beam, a crater, a car going up), so the first of each was a jolt, and always just as it mattered.

   So once everybody's in, the whole scene's gone over, a few things to a frame, and
   whatever there is in it that's not been drawn is made ready: its program, which the
   card gets on with by itself, and then its pictures. It goes round and round, slowly, for
   whatever's put there later. */

import * as THREE from 'three';

/** Not till so many frames have gone by; then so many things to a frame; and no more than one of them made ready in this many */
const AFTER = 100;
/** and once in so many, what casts a shadow is gone over */
const SHADED = 400;
const LOOKS = 60;
const EVERY = 3;

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[] };

/** What sort of thing it is to a material that's drawing all of them: there's a program for each, and to go from one to
    another's a good deal of looking up */
function kindOf(o: THREE.Object3D): number {
  const m = o as THREE.InstancedMesh & THREE.SkinnedMesh;
  const colour = m.geometry?.attributes?.color as THREE.BufferAttribute | undefined;
  return (m.isInstancedMesh ? (m.instanceColor ? 2 : 1) : 0) + (m.isSkinnedMesh ? 4 : 0) + (m.geometry?.morphAttributes?.position ? 8 : 0) + (colour?.itemSize === 4 ? 16 : 0);
}
/** The things to be drawn with the one material, in order: those of a kind together, and the nearest of them first */
export const byKind = (a: { object: THREE.Object3D; z: number }, b: { object: THREE.Object3D; z: number }) => kindOf(a.object) - kindOf(b.object) || a.z - b.z;

/** What instances are drawn into the shadows with, without a colour each and with. three.js has the one for everything there is,
    instances or not, and went from one program of it to the other a dozen times a frame */
const SHADES = [new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })];
/** Whatever's drawn with them holds on to them, and they to it: let go of when it's done with, or every campus there's ever been
    open would still be in memory (they're made afresh, for the next) */
export const forgetShades = () => SHADES.forEach((m) => m.dispose());

function shade(o: THREE.InstancedMesh) {
  const m = o.material as THREE.MeshStandardMaterial;
  const { customDepthMaterial: has } = o;
  if (has && !SHADES.includes(has as THREE.MeshDepthMaterial)) return;
  // (with holes in it, or pushed about, it's one of its own that three.js makes for it)
  const plain = !Array.isArray(m) && !m.alphaMap && !(m.alphaTest > 0) && !m.alphaToCoverage && !m.displacementMap && !m.clippingPlanes;
  o.customDepthMaterial = plain ? SHADES[o.instanceColor ? 1 : 0] : undefined;
}
/** (three.js keeps what it's made of a material here) */
type Made = { get(m: THREE.Material): { currentProgram?: unknown } };

/** Whatever pictures it's got, in it or handed to its shader */
function picturesOf(m: THREE.Material): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  const see = (v: unknown) => {
    const t = v as THREE.Texture | null;
    if (t?.isTexture && !t.isRenderTargetTexture && !(t as THREE.VideoTexture).isVideoTexture && t.version > 0 && t.image) out.push(t);
  };
  for (const v of Object.values(m)) see(v);
  for (const u of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) see(u?.value);
  return out;
}

/** A frame at a time (`step`), into `target`: what the scene's drawn to makes a difference to a program */
export function warmer(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null) {
  const made = gl.properties as unknown as Made;
  const ready = new WeakSet<THREE.Material>();
  const sent = new WeakSet<THREE.Texture>();
  const pictures: THREE.Texture[] = [];
  let left: THREE.Object3D[] = [];
  let frame = 0;
  /** how many have been made ready (for the tests) */
  const st = { programs: 0, pictures: 0, rounds: 0 };

  function prepare(o: Drawn, ms: THREE.Material[]) {
    const was = gl.getRenderTarget();
    gl.setRenderTarget(target);
    // (this and nothing under it: all it does with what it's handed is go over it)
    const only = { traverse: (f: (o: THREE.Object3D) => void) => f(o), traverseVisible: () => {} };
    try {
      gl.compile(only as unknown as THREE.Object3D, camera, scene);
      st.programs++;
    } finally {
      gl.setRenderTarget(was);
    }
    for (const m of ms)
      for (const t of picturesOf(m))
        if (!sent.has(t)) {
          sent.add(t);
          pictures.push(t);
        }
  }

  /** Whatever there is that's not been drawn yet, all of it, for as long as `ms` lets it: before the first frame of all. Whether
      that's everything, and the card's done with it */
  const early: THREE.Material[] = [];
  function ahead(ms: number): boolean {
    const till = performance.now() + ms;
    let more = false;
    scene.traverse((o) => {
      const { material } = o as Drawn;
      if (more || !material || !('isMesh' in o || 'isPoints' in o || 'isLine' in o || 'isSprite' in o)) return;
      const list = Array.isArray(material) ? material : [material];
      if (list.every((m) => ready.has(m))) return;
      if (performance.now() > till) {
        more = true;
        return;
      }
      list.forEach((m) => ready.add(m));
      early.push(...list);
      if (o.castShadow && (o as THREE.InstancedMesh).isInstancedMesh) shade(o as THREE.InstancedMesh);
      if (!list.every((m) => made.get(m).currentProgram)) prepare(o as Drawn, list);
    });
    while (pictures.length && performance.now() < till) {
      gl.initTexture(pictures.pop()!);
      st.pictures++;
    }
    if (more || pictures.length) return false;
    // (the card's getting on with them by itself, if it's one that can: to draw with one that isn't done is to stand and wait for it)
    return early.every((m) => (made.get(m).currentProgram as { isReady?: () => boolean } | undefined)?.isReady?.() ?? true);
  }

  function step() {
    frame++;
    // (and again now and then, for whatever's been put there since)
    if (frame % SHADED === 5)
      scene.traverse((o) => {
        if (o.castShadow && (o as THREE.InstancedMesh).isInstancedMesh) shade(o as THREE.InstancedMesh);
      });
    if (frame < AFTER || frame % EVERY) return;
    const picture = pictures.pop();
    if (picture) {
      gl.initTexture(picture);
      st.pictures++;
      return;
    }
    if (!left.length) {
      left = [scene];
      st.rounds++;
    }
    for (let n = 0; n < LOOKS * EVERY && left.length; n++) {
      const o = left.pop() as Drawn;
      for (const c of o.children) left.push(c);
      const { material } = o;
      if (!material || !('isMesh' in o || 'isPoints' in o || 'isLine' in o || 'isSprite' in o)) continue;
      const ms = Array.isArray(material) ? material : [material];
      if (ms.every((m) => ready.has(m))) continue;
      ms.forEach((m) => ready.add(m));
      if (ms.every((m) => made.get(m).currentProgram)) continue;
      prepare(o, ms);
      return;
    }
  }
  return { step, ahead, st };
}
