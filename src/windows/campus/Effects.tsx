/* Effects — the Modern look's finishing: the scene is drawn in high dynamic
   range with multisampling, then ambient occlusion darkens the corners and
   creases where light can't reach (GTAO), bloom lets the sun, glints and
   lit windows glow, and the output pass tone-maps it for the screen. Takes
   over rendering from the canvas while mounted. */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { QualitySpec } from './graphics';
import type { Lighting } from './sky';

/** GTAO, minus whatever is marked userData.noAO (the grass is placed by its
    own shader, which the occlusion pass's normal material doesn't run) */
class CampusAO extends GTAOPass {
  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean,
  ) {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.userData.noAO && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    });
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    hidden.forEach((o) => (o.visible = true));
  }
}

/** Caps the brightest pixels before bloom: the sky shader's sun disc is
    thousands of times brighter than anything else and would flood the frame */
const CLAMP = {
  uniforms: { tDiffuse: { value: null }, uMax: { value: 6 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMax;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(min(c.rgb, vec3(uMax)), c.a);
    }
  `,
};

type Props = { quality: QualitySpec; light: React.RefObject<Lighting> };

export default function Effects({ quality, light }: Props) {
  const { gl, scene, camera, size } = useThree();

  const chain = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality.msaa });
    const composer = new EffectComposer(gl, target);
    composer.addPass(new RenderPass(scene, camera));
    let ao: CampusAO | null = null;
    if (quality.ao > 0) {
      ao = new CampusAO(scene, camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 2.2, scale: 1.15, samples: 12, distanceFallOff: 1 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 0.95;
      composer.addPass(ao);
    }
    composer.addPass(new ShaderPass(CLAMP));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.15, 0.28, 4);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    return { composer, ao, bloom, target };
  }, [gl, scene, camera, quality]);

  useEffect(
    () => () => {
      chain.composer.dispose();
      chain.target.dispose();
      chain.ao?.dispose();
      chain.bloom.dispose();
    },
    [chain],
  );

  useEffect(() => {
    const dpr = gl.getPixelRatio();
    chain.composer.setPixelRatio(dpr);
    chain.composer.setSize(size.width, size.height);
    // occlusion can run below full resolution; it's soft anyway
    chain.ao?.setSize(Math.round(size.width * dpr * quality.ao), Math.round(size.height * dpr * quality.ao));
  }, [chain, size, gl, quality]);

  // the shadow map is drawn once a frame, for the main render, not again for
  // the occlusion pass's own pass over the scene
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const l = light.current;
    if (l) {
      chain.bloom.strength = l.bloom;
      chain.bloom.threshold = l.bloomThreshold;
    }
    gl.shadowMap.needsUpdate = true;
    chain.composer.render(delta);
  }, 1);

  return null;
}
