/* kameLook — what the kamehameha (kame.ts) is made of: the shaders of it, and the
   soft lights it's put together from, for KameFx.tsx to put where it is. */

import * as THREE from 'three';

const NOISE = /* glsl */ `
  float kHash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5453); }
  float kNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(kHash(i), kHash(i + vec3(1,0,0)), f.x), mix(kHash(i + vec3(0,1,0)), kHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(kHash(i + vec3(0,0,1)), kHash(i + vec3(1,0,1)), f.x), mix(kHash(i + vec3(0,1,1)), kHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;
const OUT = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;
export const over = { transparent: true, depthWrite: false } as const;

/** Along the beam: a tube a metre round and a metre long, up +y, drawn out to however long and wide it is. It's narrow
    where it leaves your hands, never quite still, and rounded off at the front till there's something for that to run into */
export function beamMaterial(kind: 'core' | 'glow'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...over,
    uniforms: { uTime: { value: 0 }, uLong: { value: 1 }, uWide: { value: 0.5 }, uMeets: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uLong, uWide, uMeets;
      varying float vAlong, vRound;
      varying vec3 vN, vV, vA;
      void main() {
        // (more of its rings near you: that's where there's any seeing them)
        float u = position.y * position.y;
        vAlong = u * uLong;
        vRound = atan(position.z, position.x);
        float r = uWide * mix(0.2, 1.0, sqrt(smoothstep(0.0, 1.9, vAlong)));
        r *= 1.0 + 0.055 * sin(vAlong * 2.1 - uTime * 34.0) + 0.045 * sin(vAlong * 5.3 - uTime * 47.0 + vRound * 2.0);
        float left = (uLong - vAlong) / (uWide * 1.7);
        r *= mix(sqrt(clamp(1.0 - pow(1.0 - clamp(left, 0.0, 1.0), 2.0), 0.0, 1.0)), 1.0, uMeets);
        vec4 p = modelViewMatrix * vec4(position.x * r, vAlong, position.z * r, 1.0);
        vN = normalize(normalMatrix * vec3(position.x, 0.0, position.z));
        vA = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
        vV = normalize(-p.xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWide, uFade, uLong;
      varying float vAlong, vRound;
      varying vec3 vN, vV, vA;
      ${NOISE}
      void main() {
        // (how near the middle of it, across: whether you're beside it or looking right along it)
        vec3 toward = vV - vA * dot(vV, vA);
        float into = clamp(dot(normalize(vN), toward / max(1e-4, length(toward))), 0.0, 1.0);
        // (streaming away down it, and winding round it)
        vec3 q = vec3(cos(vRound), sin(vRound), 0.0) * 1.6;
        float n = kNoise(q + vec3(0.0, 0.0, vAlong * 1.1 - uTime * 26.0)) * 0.6 + kNoise(q * 2.3 + vec3(4.0, 0.0, vAlong * 2.7 - uTime * 41.0)) * 0.4;
        ${
          kind === 'core'
            ? /* glsl */ `
        vec3 c = mix(vec3(0.03, 0.34, 1.0) * 1.2, vec3(0.35, 0.8, 1.0) * 1.5, smoothstep(0.12, 0.5, into + (n - 0.5) * 0.35));
        c = mix(c, vec3(1.0) * 2.3, smoothstep(0.5, 0.88, into + (n - 0.5) * 0.45));
        gl_FragColor = vec4(c, smoothstep(0.0, 0.34, into) * uFade);`
            : /* glsl */ `
        float wind = smoothstep(0.72, 1.0, sin(vRound * 2.0 + vAlong * 1.5 - uTime * 24.0) * 0.5 + 0.5);
        float soft = pow(into, 1.35);
        vec3 c = mix(vec3(0.0, 0.07, 0.95), vec3(0.02, 0.34, 1.0), smoothstep(0.3, 0.8, n)) + vec3(0.3, 0.7, 1.0) * wind * 0.8;
        gl_FragColor = vec4(c * 1.25, clamp(soft * (0.6 + 0.6 * n + 0.45 * wind), 0.0, 0.96) * uFade);`
        }
        ${OUT}
      }`,
  });
}

/** A ball of it: in your hands, or going off where the beam ends */
export function ballMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...over,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uHot: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vAt, vN, vV;
      void main() {
        vAt = position;
        float w = sin(position.x * 5.0 + uTime * 13.0) * sin(position.y * 6.0 - uTime * 17.0) * sin(position.z * 5.0 + uTime * 11.0);
        vec4 p = modelViewMatrix * vec4(position * (1.0 + 0.1 * w), 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-p.xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFade, uHot;
      varying vec3 vAt, vN, vV;
      ${NOISE}
      void main() {
        float into = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float n = kNoise(vAt * 3.0 + vec3(0.0, uTime * 5.0, uTime * 3.0)) * 0.6 + kNoise(vAt * 7.0 - uTime * 6.0) * 0.4;
        vec3 c = mix(vec3(0.02, 0.2, 1.0), vec3(0.25, 0.7, 1.0), smoothstep(0.35, 0.75, n));
        c = mix(c, vec3(1.0) * 2.4, smoothstep(0.45, 0.95, into + (n - 0.5) * 0.35) * uHot);
        gl_FragColor = vec4(c * 1.2, smoothstep(0.0, 0.5, into) * (0.75 + 0.25 * n) * uFade);
        ${OUT}
      }`,
  });
}

/** Round you as you gather it: flames of it, going up, on a card that's always turned to whoever's looking */
export function auraMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...over,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uFade;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        vec2 q = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float n = kNoise(vec3(q.x * 2.6, q.y * 3.4 - uTime * 3.6, uTime * 0.7)) * 0.62 + kNoise(vec3(q.x * 6.0, q.y * 7.5 - uTime * 7.0, 3.0)) * 0.38;
        // (wide at your knees, and up to a point over your head)
        float edge = mix(0.66, 0.05, pow(q.y, 1.6)) * smoothstep(0.0, 0.14, q.y);
        float d = abs(q.x) - edge * (0.7 + 0.75 * n);
        float in1 = 1.0 - smoothstep(-0.22, 0.03, d);
        // (hollow: it's round you, not over you)
        float rim = in1 * (0.2 + 0.8 * smoothstep(-0.42, -0.04, d));
        vec3 c = mix(vec3(0.02, 0.28, 1.0), vec3(0.55, 0.88, 1.0) * 1.35, smoothstep(0.35, 0.95, rim * (0.5 + n)));
        gl_FragColor = vec4(c, rim * (0.42 + 0.62 * n) * uFade * (1.0 - smoothstep(0.75, 1.0, q.y)));
        ${OUT}
      }`,
  });
}

/** What it lights up under it: a strip laid along the ground, brightest down the middle, less the higher over it the beam is */
export function shineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...over,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
    uniforms: { uFade: { value: 1 } },
    vertexShader: 'attribute float aNear; varying vec2 vUv; varying float vNear; void main() { vUv = uv; vNear = aNear; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec2 vUv;
      varying float vNear;
      void main() {
        float a = 1.0 - abs(vUv.x * 2.0 - 1.0);
        a = a * a * vNear * smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
        gl_FragColor = vec4(vec3(0.16, 0.55, 1.0), a * 0.75 * uFade);
        ${OUT}
      }`,
  });
}

/** A soft light, or a ring of it; or a star, long and thin either way */
export function softLight(kind: 'dot' | 'ring' | 'star'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const h = size / 2;
  const round = (stops: [number, string][], from = 0) => {
    const grad = g.createRadialGradient(h, h, from, h, h, h);
    for (const [at, c] of stops) grad.addColorStop(at, c);
    return grad;
  };
  if (kind === 'star') {
    for (const [wide, tall] of [[1, 0.035], [0.05, 0.62]]) {
      g.save();
      g.translate(h, h);
      g.scale(wide, tall);
      g.translate(-h, -h);
      g.fillStyle = round([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(170,225,255,0.75)'], [0.55, 'rgba(70,150,255,0.22)'], [1, 'rgba(40,110,255,0)']]);
      g.fillRect(0, 0, size, size);
      g.restore();
    }
  } else {
    g.fillStyle =
      kind === 'dot'
        ? round([[0, 'rgba(225,244,255,0.95)'], [0.16, 'rgba(130,200,255,0.55)'], [0.5, 'rgba(50,130,255,0.16)'], [1, 'rgba(30,100,255,0)']])
        : round([[0, 'rgba(40,130,255,0)'], [0.6, 'rgba(60,150,255,0.25)'], [0.8, 'rgba(230,247,255,1)'], [1, 'rgba(40,120,255,0)']], size * 0.28);
    g.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}
