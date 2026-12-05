/* oneBit — the Classic look for the campus: the scene is rendered in
   colour off-screen, then every 2 × 2 block of pixels becomes black or
   white by a Bayer ordered dither (as in the Asteroids app), and ink lines
   are drawn where the depth jumps, so buildings read as drawn outlines the
   way MacPaint art would. */

import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 uRes;
  uniform float uCell;
  uniform float uNear;
  uniform float uFar;

  // 4 × 4 Bayer threshold from two 2 × 2 levels
  float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

  float viewDepth(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
  }

  void main() {
    vec2 cell = floor(gl_FragCoord.xy / uCell);
    vec2 uv = (cell + 0.5) * uCell / uRes;
    // the off-screen frame is linear light; encode it as the eye sees it
    vec3 c = pow(clamp(texture2D(tColor, uv).rgb, 0.0, 1.0), vec3(1.0 / 2.2));
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    // lift the mid-tones a little so lawns and walls stay apart
    lum = clamp((lum - 0.45) * 1.35 + 0.52, 0.0, 1.0);
    float ink = lum > bayer4(cell) + 0.02 ? 1.0 : 0.0;

    // outlines where the next cell over is much nearer or farther
    vec2 step = uCell / uRes;
    float d0 = viewDepth(uv);
    float dx = viewDepth(uv + vec2(step.x, 0.0));
    float dy = viewDepth(uv + vec2(0.0, step.y));
    float jump = max(abs(dx - d0), abs(dy - d0)) / max(d0, 0.001);
    if (jump > 0.09 && d0 < uFar * 0.55) ink = 0.0;

    gl_FragColor = vec4(vec3(ink), 1.0);
  }
`;

export function createOneBitPass() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uCell: { value: 2 },
      uNear: { value: 0.5 },
      uFar: { value: 3000 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const screen = new THREE.Scene();
  screen.add(quad);
  const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    setSize(width: number, height: number, cell: number) {
      target.setSize(width, height);
      material.uniforms.uRes.value.set(width, height);
      material.uniforms.uCell.value = cell;
    },
    render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      material.uniforms.uNear.value = camera.near;
      material.uniforms.uFar.value = camera.far;
      gl.setRenderTarget(target);
      gl.render(scene, camera);
      gl.setRenderTarget(null);
      gl.render(screen, screenCamera);
    },
    dispose() {
      target.depthTexture?.dispose();
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
