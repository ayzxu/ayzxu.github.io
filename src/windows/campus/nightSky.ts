/* nightSky — what the campus night sky is made of: the stars, the Milky
   Way, the galaxies and nebulae, the planets, the Moon with its real phase,
   and the near-Earth asteroids from the Asteroids app.

   Everything here sits on a dome around the camera. The stars, the Milky
   Way and the deep-sky objects are fixed in J2000 equatorial coordinates
   inside one group that `NightSky` turns, every frame, by Pittsburgh's
   sidereal time (and the precession since 2000): so the sky drawn is the sky
   over campus at this moment. The Moon, the planets and the asteroids move
   against the stars and are placed one by one.

   The Milky Way is real in where it runs (along the galactic equator, widest
   and brightest toward the centre in Sagittarius, split by the Great Rift
   from Cygnus down to Aquila) and painted in its detail; it and the
   galaxies are drawn as a dark country sky would show them, brighter than
   Pittsburgh's own sky ever lets them be. */

import * as THREE from 'three';
import { fromRaDec } from '../../lib/astro';
import { DEEP_SKY, OPEN_CLUSTERS, STARS, type DeepSkyKind } from './starCatalog';

const DEG = Math.PI / 180;

/** Radii of the layers, before the dome is scaled to sit inside the far plane */
export const DOME = { milkyWay: 2400, stars: 2360, planets: 2340, moon: 2300 } as const;

/** J2000 equatorial → galactic (the IAU definition) */
const GALACTIC = new THREE.Matrix3().set(
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.44482963, 0.7469822445,
  -0.867666149, -0.1980763734, 0.4559837762,
);

/** A star's colour from its B−V index: blue-white through white and yellow
    to orange-red, a little richer than the eye sees it */
export function starColour(bv: number, out = new THREE.Color()): THREE.Color {
  const stops: [number, [number, number, number]][] = [
    [-0.35, [0.58, 0.7, 1.0]],
    [0.0, [0.8, 0.87, 1.0]],
    [0.4, [1.0, 0.98, 0.95]],
    [0.8, [1.0, 0.9, 0.74]],
    [1.3, [1.0, 0.78, 0.55]],
    [2.0, [1.0, 0.62, 0.4]],
  ];
  const v = Math.min(2, Math.max(-0.35, bv));
  let k = 0;
  while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
  const [b0, c0] = stops[k];
  const [b1, c1] = stops[k + 1];
  const t = (v - b0) / (b1 - b0);
  return out.setRGB(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t);
}

/* --- Points of light: stars, planets, asteroids -------------------------------- */

/** One material for every point of light: sized and brightened by magnitude,
    dimmed and reddened toward the horizon, twinkling low down */
export function pointsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
      uTime: { value: 0 },
      uTwinkle: { value: 1 },
      uPulse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aMag;
      attribute vec3 aColour;
      attribute float aSeed;
      uniform float uOpacity, uPixelRatio, uTime, uTwinkle, uPulse;
      varying vec3 vColour;
      varying float vCore;
      void main() {
        vec3 dir = normalize(mat3(modelMatrix) * position);
        float alt = dir.y;
        // through more air low down: dimmer and warmer, gone below the horizon
        float air = 1.0 / max(alt + 0.06, 0.06);
        float ext = exp(-0.09 * (air - 1.0));
        float flux = pow(10.0, -0.4 * (aMag - 1.0));
        float tw = 1.0 + uTwinkle * 0.3 * (1.0 - smoothstep(0.05, 0.7, alt)) * sin(uTime * (7.0 + aSeed * 11.0) + aSeed * 60.0);
        float pulse = 1.0 + uPulse * 0.35 * sin(uTime * 2.4 + aSeed * 20.0);
        float b = clamp(pow(flux, 0.5), 0.08, 6.0) * ext * tw * pulse * smoothstep(-0.01, 0.06, alt);
        vColour = aColour * mix(vec3(1.0, 0.72, 0.5), vec3(1.0), ext) * b * uOpacity;
        vCore = b;
        gl_PointSize = (1.7 + 2.7 * sqrt(b)) * uPixelRatio;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColour;
      varying float vCore;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float d = dot(p, p);
        if (d > 1.0) discard;
        float a = exp(-d * 4.5);
        gl_FragColor = vec4(vColour * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

/** Points from directions (any frame) with magnitudes, colours and seeds */
export function pointsGeometry(n: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('aColour', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}

/** A seeded random number generator (Park–Miller) */
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Galactic latitude (radians) of a J2000 equatorial direction */
function galacticLatitude(v: THREE.Vector3): number {
  const g = v.clone().applyMatrix3(GALACTIC);
  return Math.asin(THREE.MathUtils.clamp(g.z, -1, 1));
}

/** The star field: the catalogue's bright stars where they really are, the
    open clusters, and the faint background filled in, thickest along the
    Milky Way. Positions are J2000 equatorial, on the star dome. */
export function starGeometry(): THREE.BufferGeometry {
  const rand = seeded(20261211);
  const dirs: THREE.Vector3[] = [];
  const mags: number[] = [];
  const bvs: number[] = [];
  const add = (v: THREE.Vector3, mag: number, bv: number) => {
    dirs.push(v);
    mags.push(mag);
    bvs.push(bv);
  };
  const at = (raH: number, decDeg: number) => {
    const p = fromRaDec(raH * 15 * DEG, decDeg * DEG);
    return new THREE.Vector3(p.x, p.y, p.z);
  };

  for (const [, ra, dec, mag, bv] of STARS) add(at(ra, dec), mag, bv);

  // open clusters: a scatter of faint stars where each really is
  const tmp = new THREE.Vector3();
  for (const [ra, dec, radius, count] of OPEN_CLUSTERS) {
    const c = at(ra, dec);
    const east = new THREE.Vector3(-Math.sin(ra * 15 * DEG), Math.cos(ra * 15 * DEG), 0);
    const north = new THREE.Vector3().crossVectors(c, east);
    for (let k = 0; k < count; k++) {
      const r = radius * DEG * Math.sqrt(rand()) * (0.4 + 0.6 * rand());
      const a = rand() * Math.PI * 2;
      tmp.copy(c).addScaledVector(east, Math.cos(a) * r).addScaledVector(north, Math.sin(a) * r).normalize();
      add(tmp.clone(), 5.2 + rand() * 1.6, -0.1 + rand() * 0.9);
    }
  }

  // the faint background, thickest along the Milky Way
  let filled = 0;
  while (filled < 2600) {
    const z = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const v = new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
    const b = galacticLatitude(v) / DEG;
    if (rand() > 0.3 + 0.7 * Math.exp(-(b * b) / (16 * 16))) continue;
    // more faint stars than bright: magnitudes 4.2 to 6.5, weighted faint
    const mag = 6.5 - 2.3 * Math.pow(rand(), 2.2);
    add(v, mag, -0.2 + rand() * rand() * 1.9);
    filled++;
  }

  const g = pointsGeometry(dirs.length);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const mag = g.getAttribute('aMag') as THREE.BufferAttribute;
  const col = g.getAttribute('aColour') as THREE.BufferAttribute;
  const seed = g.getAttribute('aSeed') as THREE.BufferAttribute;
  const c = new THREE.Color();
  dirs.forEach((v, i) => {
    pos.setXYZ(i, v.x * DOME.stars, v.y * DOME.stars, v.z * DOME.stars);
    mag.setX(i, mags[i]);
    starColour(bvs[i], c);
    col.setXYZ(i, c.r, c.g, c.b);
    seed.setX(i, rand());
  });
  g.computeBoundingSphere();
  return g;
}

/* --- The Milky Way and the deep sky --------------------------------------------- */

const KIND: Record<DeepSkyKind, number> = { spiral: 0, elliptical: 1, emission: 2, reflection: 3, globular: 4 };
const N_DSO = DEEP_SKY.length;

/** The dome behind the stars: the Milky Way and the galaxies, nebulae and
    globular clusters, drawn per pixel from the direction looked along */
export function milkyWayMaterial(): THREE.ShaderMaterial {
  const centre: THREE.Vector3[] = [];
  const axis: THREE.Vector3[] = [];
  const shape: THREE.Vector4[] = [];
  for (const o of DEEP_SKY) {
    const ra = o.ra * 15 * DEG;
    const dec = o.dec * DEG;
    const p = fromRaDec(ra, dec);
    const c = new THREE.Vector3(p.x, p.y, p.z);
    const north = new THREE.Vector3(-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec));
    const east = new THREE.Vector3(-Math.sin(ra), Math.cos(ra), 0);
    centre.push(c);
    axis.push(north.multiplyScalar(Math.cos(o.pa * DEG)).addScaledVector(east, Math.sin(o.pa * DEG)).normalize());
    shape.push(new THREE.Vector4((o.major / 2) * DEG, (o.minor / 2) * DEG, KIND[o.kind], o.glow));
  }
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uGalactic: { value: GALACTIC },
      uCentre: { value: centre },
      uAxis: { value: axis },
      uShape: { value: shape },
      // the cosine of how far from its centre each object is drawn
      uReach: { value: shape.map((v) => Math.cos(v.x * 1.8)) },
      uOctaves: { value: 5 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vEq;
      varying float vAlt;
      void main() {
        vEq = position;
        vAlt = normalize(mat3(modelMatrix) * position).y;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #define N_DSO ${N_DSO}
      uniform float uOpacity;
      uniform mat3 uGalactic;
      uniform vec3 uCentre[N_DSO];
      uniform vec3 uAxis[N_DSO];
      uniform vec4 uShape[N_DSO];
      uniform float uReach[N_DSO];
      uniform float uOctaves;
      varying vec3 vEq;
      varying float vAlt;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) {
        float s = 0.0;
        float a = 0.5;
        for (int k = 0; k < 6; k++) {
          if (float(k) >= uOctaves) break;
          s += a * noise(p);
          p = p * 2.03 + 11.7;
          a *= 0.5;
        }
        return s / (1.0 - pow(0.5, uOctaves));
      }

      vec3 milkyWay(vec3 d) {
        vec3 g = uGalactic * d;
        float b = degrees(asin(clamp(g.z, -1.0, 1.0)));
        float l = degrees(atan(g.y, g.x)); // −180…180, 0 toward the centre
        // the band swells and narrows along its length
        float width = (3.6 + 7.0 * exp(-l * l / (40.0 * 40.0))) * (0.75 + 0.5 * noise(d * 3.0 + 1.3));
        float disk = exp(-b * b / (width * width)) * (0.3 + 0.7 * exp(-l * l / (75.0 * 75.0)));
        float bulge = exp(-l * l / (13.0 * 13.0) - b * b / (8.5 * 8.5));
        float halo = 0.18 * exp(-b * b / (22.0 * 22.0));
        vec3 haloGlow = vec3(0.55, 0.62, 0.9) * halo * 0.8;
        // away from the band, only its faint glow: no noise to work out (most of the sky)
        if (disk + bulge < 0.006) return haloGlow;
        float n = fbm(d * 9.0);
        float fine = fbm(d * 26.0 + 3.1);
        // star clouds: clumped, then grainy, as the stars too faint to see one by one gather
        float grain = 0.7 + 0.6 * noise(d * 140.0);
        float clouds = (disk + 1.1 * bulge) * (0.12 + 2.1 * pow(n, 1.7) * (0.45 + fine)) * grain;
        // the Great Rift, from Cygnus down through Aquila to Sagittarius, and dust all along the plane
        float riftCentre = 1.2 + 1.5 * sin(l * 0.06);
        float rift = exp(-pow((b - riftCentre) / (2.2 + 0.03 * max(l, 0.0)), 2.0)) * smoothstep(-25.0, 5.0, l) * (1.0 - smoothstep(70.0, 95.0, l));
        float dust = rift * (0.55 + 0.45 * smoothstep(0.35, 0.7, fbm(d * 16.0 + 5.0)));
        dust += smoothstep(0.55, 0.8, fbm(d * 13.0 + 9.0)) * exp(-b * b / 36.0) * 0.7;
        clouds *= 1.0 - 0.85 * clamp(dust, 0.0, 1.0);
        vec3 warm = vec3(1.0, 0.8, 0.58);
        vec3 cool = vec3(0.62, 0.72, 1.0);
        vec3 c = mix(cool, warm, clamp(1.4 * bulge + 0.45 * exp(-l * l / 3600.0), 0.0, 1.0)) * clouds;
        // glowing hydrogen: pink knots along the plane
        float ha = smoothstep(0.66, 0.86, fbm(d * 19.0 + 7.0)) * disk;
        c += vec3(1.0, 0.3, 0.5) * ha * 0.55;
        return c + haloGlow;
      }

      vec3 deepSky(vec3 d) {
        vec3 sum = vec3(0.0);
        for (int i = 0; i < N_DSO; i++) {
          vec4 s = uShape[i];
          vec3 c = uCentre[i];
          if (dot(d, c) < uReach[i]) continue;
          vec3 ax = uAxis[i];
          vec3 ay = cross(c, ax);
          float x = dot(d, ax) / s.x;
          float y = dot(d, ay) / s.y;
          float r = length(vec2(x, y));
          float kind = s.z;
          vec3 col = vec3(0.0);
          if (kind < 0.5) {
            // spiral: a warm core, a bluer disk wound into arms, pink knots, a dust lane when tilted
            float core = exp(-r * r * 70.0) * 2.2;
            float bulge = exp(-r * r * 9.0) * 0.7;
            float th = atan(y, x + 1e-5);
            float arms = pow(0.5 + 0.5 * cos(2.0 * th - 8.0 * log(r + 0.03)), 2.0);
            float disk = exp(-r * 3.0) * mix(0.3, 1.15, arms) * (1.0 - smoothstep(0.75, 1.15, r));
            float knots = smoothstep(0.72, 0.92, noise(vec3(x * 16.0, y * 16.0, float(i) * 7.0))) * disk * arms;
            float tilt = s.y / s.x;
            float lane = tilt < 0.5 ? exp(-pow((y - 0.18) / 0.12, 2.0)) * (1.0 - smoothstep(0.2, 1.0, abs(x))) : 0.0;
            col = core * vec3(1.0, 0.9, 0.75) + bulge * vec3(1.0, 0.84, 0.64) + disk * vec3(0.62, 0.74, 1.0) + knots * vec3(1.0, 0.4, 0.62) * 1.4;
            col *= 1.0 - 0.7 * lane;
          } else if (kind < 1.5) {
            col = exp(-r * r * 5.0) * vec3(1.0, 0.85, 0.68) * 1.1 + exp(-r * r * 40.0) * vec3(1.0, 0.9, 0.78);
          } else if (kind < 2.5) {
            float n = fbm(vec3(x * 2.2, y * 2.2, float(i) * 3.0));
            float cloud = exp(-r * r * 2.0) * (0.25 + 1.4 * n * n);
            float heart = exp(-r * r * 14.0);
            col = cloud * vec3(1.0, 0.28, 0.42) + heart * vec3(0.55, 0.95, 0.9) * 0.9;
          } else if (kind < 3.5) {
            float n = fbm(vec3(x * 3.0 + y, y * 1.5, float(i)));
            col = exp(-r * r * 2.2) * (0.2 + 1.2 * n * n) * vec3(0.45, 0.62, 1.0);
          } else {
            col = (exp(-r * r * 6.0) * 0.8 + exp(-r * r * 40.0)) * vec3(1.0, 0.93, 0.8);
            col *= 0.75 + 0.5 * noise(vec3(x * 30.0, y * 30.0, float(i)));
          }
          sum += col * s.w;
        }
        return sum;
      }

      void main() {
        vec3 d = normalize(vEq);
        float horizon = smoothstep(-0.01, 0.22, vAlt);
        if (horizon <= 0.0) discard;
        vec3 c = milkyWay(d) * 0.19 + deepSky(d) * 0.34;
        gl_FragColor = vec4(c * horizon * uOpacity, 1.0);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

/* --- The Moon ------------------------------------------------------------------- */

/** The share of the Moon's quad its disc takes (the rest is its halo) */
export const MOON_DISC = 0.3;

/** A quad that always faces the camera; the shader draws a lit sphere on it,
    so the phase and the tilt of the crescent come from where the Sun really is */
export function moonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSun: { value: new THREE.Vector3(0, 0, 1) },
      uOpacity: { value: 0 },
      uLit: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      uniform float uOpacity, uLit;
      varying vec2 vUv;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec2 q = p / ${MOON_DISC.toFixed(3)};
        float rr = dot(q, q);
        vec3 disc = vec3(0.0);
        float alpha = 0.0;
        if (rr < 1.0) {
          vec3 n = vec3(q, sqrt(1.0 - rr));
          float lit = smoothstep(-0.03, 0.08, dot(n, uSun)) * max(dot(n, uSun), 0.0) * 0.6 + smoothstep(-0.03, 0.08, dot(n, uSun)) * 0.4;
          float maria = smoothstep(0.45, 0.7, noise(n * 3.2 + vec3(1.7, 0.4, 2.2)) * 0.7 + noise(n * 7.0) * 0.3);
          float albedo = 1.0 - 0.32 * maria;
          // the lit part bright enough to bloom, the dark part faintly lit by the Earth
          disc = vec3(1.0, 0.97, 0.9) * (lit * 2.4 * albedo + 0.03 * albedo);
          alpha = 1.0 - smoothstep(0.93, 1.0, rr);
        }
        float h = exp(-max(dot(p, p) - ${(MOON_DISC * MOON_DISC).toFixed(4)}, 0.0) * 9.0) * (1.0 - smoothstep(0.85, 1.0, length(p)));
        vec3 halo = vec3(0.72, 0.8, 1.0) * h * 0.14 * uLit;
        // premultiplied: the disc hides the stars behind it, the halo adds
        gl_FragColor = vec4((disc * alpha + halo) * uOpacity, alpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    fog: false,
  });
}

/* --- Asteroid labels -------------------------------------------------------------- */

/** A small text label for an asteroid: its name and how far away it is */
export function labelSprite(text: string, hazardous: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = '500 26px "Geist Variable", system-ui, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 16;
  canvas.width = w;
  canvas.height = 40;
  g.font = font;
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.9)';
  g.shadowBlur = 6;
  g.fillStyle = hazardous ? '#ffb4a0' : '#ffe2b0';
  g.fillText(text, 8, 21);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, sizeAttenuation: false, opacity: 0 });
  m.color.setScalar(0.62); // readable, under the bloom threshold
  const s = new THREE.Sprite(m);
  const h = 0.022;
  s.scale.set((h * w) / 40, h, 1);
  s.center.set(-0.06, 0.5); // just to the right of the dot
  s.userData.noAO = true;
  return s;
}
