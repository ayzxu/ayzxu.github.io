/* octagonSkin — what the fighters are made of. Their bodies are baked for this and nothing else (tools/campus/fighters.py): one skin from the
   neck to the toes, trunks over it, and no hands, which are in their gloves (octagonGloves.ts). Here's fetching them, and drawing them.

   Two things about that are different from everybody else on campus (humans.ts). A corner that goes with two bones is turned some of the way
   between them, and not put some of the way between where each would have it: an average of two places cuts the corner, and a shoulder
   with its arm up was pinched to half as thick as it is. And whatever's been done to them shows: `WOUND` has what there is of
   that, 0 … 1 each, and octagonWounds.ts says how much. */


import { BufferAttribute, type BufferGeometry } from 'three';
import { bodiesIn, ROW, type HumanModel, type Look } from './humans';
import { HOUSE } from './octagonHouse';
import { fetchFighters } from './peopleFiles';

/** The hips: a joint of their own, after the campus's fourteen and the colours (the baker's HIPS) */
export const HIPS = 16;

/** What there is to be wrong with them, and which number of theirs it is. Left and right are theirs */
export const WOUND = {
  eyeL: 0,
  eyeR: 1,
  cheekL: 2,
  cheekR: 3,
  nose: 4,
  mouth: 5,
  browL: 6,
  browR: 7,
  ribsL: 8,
  ribsR: 9,
  belly: 10,
  chest: 11,
  thighL: 12,
  thighR: 13,
  calfL: 14,
  calfR: 15,
  sweat: 16,
  flush: 17,
  jawL: 18,
  jawR: 19,
} as const;
export const WOUNDS = 20;
/** Where they're kept: texels past everybody else's (after the hips' three) */
const FROM = 3;
export const woundTexels = (crowd: { texelsOf(row: number, from: number, n: number): Float32Array }, row: number) => crowd.texelsOf(row, FROM, WOUNDS / 4);

const W = (name: keyof typeof WOUND) => `vW${Math.floor(WOUND[name] / 4)}.${'xyzw'[WOUND[name] % 4]}`;

const NOISE = /* glsl */ `
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float lumps(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/* how near the middle of somewhere: 1 in it … 0 at the edge */
float near(vec3 p, vec3 c, vec3 r) { vec3 d = (p - c) / r; return 1.0 - smoothstep(0.1, 1.0, dot(d, d)); }
/* a man's face and a woman's, the one laid over the other; and the rest of them */
vec3 onFace(vec3 p, bool her) { return her ? vec3(p.x * 1.07, (p.y - 1.458) * 1.13 + 1.588, (p.z - 0.134) * 1.05 + 0.174) : p; }
vec3 onBody(vec3 p, bool her) { return her ? vec3(p.x * 1.12, p.y > 0.819 ? 0.925 + (p.y - 0.819) * 1.029 : p.y * 1.129, p.z * 1.05 + 0.01) : p; }`;

const VERTEX = /* glsl */ `
${NOISE}
flat varying vec4 vW0;
flat varying vec4 vW1;
flat varying vec4 vW2;
flat varying vec4 vW3;
flat varying vec4 vW4;
varying float vHollow;
varying float vArm;
flat varying vec3 vTop;
vec4 turnOf(mat3 m) {
  float t = m[0][0] + m[1][1] + m[2][2];
  if (t > 0.0) {
    float s = sqrt(t + 1.0) * 2.0;
    return vec4((m[1][2] - m[2][1]) / s, (m[2][0] - m[0][2]) / s, (m[0][1] - m[1][0]) / s, 0.25 * s);
  }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
    float s = sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2.0;
    return vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s);
  }
  if (m[1][1] > m[2][2]) {
    float s = sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2.0;
    return vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s);
  }
  float s = sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2.0;
  return vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
}
/* one joint's turn and where it's taken (a dual quaternion), added on; the turn the short way round from \`first\` */
void addJoint(float k, float w, inout vec4 first, inout vec4 turn, inout vec4 move, inout float size) {
  if (w <= 0.0) return;
  mat4 m = boneAt(k);
  float s = length(m[0].xyz);
  vec4 q = turnOf(mat3(m) / s);
  if (dot(first, first) == 0.0) first = q;
  if (dot(first, q) < 0.0) q = -q;
  vec3 t = m[3].xyz;
  turn += w * q;
  move += w * 0.5 * vec4(t * q.w + cross(t, q.xyz), -dot(t, q.xyz));
  size += w * s;
}
mat4 skinMatrix() {
  vec4 first = vec4(0.0), r = vec4(0.0), d = vec4(0.0);
  float size = 0.0;
  addJoint(boneIndex.x, boneWeight.x, first, r, d, size);
  addJoint(boneIndex.y, boneWeight.y, first, r, d, size);
  addJoint(boneIndex.z, boneWeight.z, first, r, d, size);
  addJoint(boneIndex.w, boneWeight.w, first, r, d, size);
  float l = length(r);
  r /= l;
  d /= l;
  vec3 t = 2.0 * (d.xyz * r.w - r.xyz * d.w + cross(r.xyz, d.xyz));
  float x = r.x, y = r.y, z = r.z, w = r.w;
  return mat4(
    size * (1.0 - 2.0 * (y * y + z * z)), size * 2.0 * (x * y + w * z), size * 2.0 * (x * z - w * y), 0.0,
    size * 2.0 * (x * y - w * z), size * (1.0 - 2.0 * (x * x + z * z)), size * 2.0 * (y * z + w * x), 0.0,
    size * 2.0 * (x * z + w * y), size * 2.0 * (y * z - w * x), size * (1.0 - 2.0 * (x * x + y * y)), 0.0,
    t, 1.0);
}`;

/** An eye closing, a cheek coming up */
const SHAPE = /* glsl */ `
vW0 = personTexel(${6 + FROM});
vW1 = personTexel(${6 + FROM + 1});
vW2 = personTexel(${6 + FROM + 2});
vW3 = personTexel(${6 + FROM + 3});
vW4 = personTexel(${6 + FROM + 4});
vHollow = cut;
vec4 onArm = step(7.5, boneIndex) * step(boneIndex, vec4(13.5));
vArm = dot(onArm, boneWeight);
vTop = personTexel(2).rgb;
if (part == 0) {
  bool her = vKit.y > 3.5;
  vec3 f = onFace(position, her);
  if (f.y > 1.45) {
    float up = 0.0055 * (near(f, vec3(0.034, 1.626, 0.142), vec3(0.03, 0.024, 0.045)) * ${W('eyeL')} + near(f, vec3(-0.034, 1.626, 0.142), vec3(0.03, 0.024, 0.045)) * ${W('eyeR')});
    up += 0.0045 * (near(f, vec3(0.05, 1.594, 0.13), vec3(0.034, 0.03, 0.05)) * ${W('cheekL')} + near(f, vec3(-0.05, 1.594, 0.13), vec3(0.034, 0.03, 0.05)) * ${W('cheekR')});
    up += 0.0045 * (near(f, vec3(0.052, 1.53, 0.095), vec3(0.034, 0.03, 0.05)) * ${W('jawL')} + near(f, vec3(-0.052, 1.53, 0.095), vec3(0.034, 0.03, 0.05)) * ${W('jawR')});
    up += 0.003 * near(f, vec3(0.0, 1.546, 0.157), vec3(0.028, 0.013, 0.03)) * ${W('mouth')};
    shaped += normal * up;
  }
}`;

const FRAGMENT = /* glsl */ `
${NOISE}
uniform float uHouse;
flat varying vec4 vW0;
flat varying vec4 vW1;
flat varying vec4 vW2;
flat varying vec4 vW3;
flat varying vec4 vW4;
varying float vHollow;
varying float vArm;
flat varying vec3 vTop;
float fightCloth = 0.0;
float fightWet = 0.0;
float across1(float d, float w) { return exp(-d * d / (w * w)); }
float span1(float a, float b, float s, float x) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
/* red first, then purple, and nearly black in the middle of a bad one; and yellowed out at the edge */
vec3 bruised(vec3 skin, float k) {
  vec3 c = mix(skin, skin * vec3(1.12, 0.64, 0.6) + vec3(0.02, 0.0, 0.0), smoothstep(0.0, 0.3, k));
  c = mix(c, skin * vec3(0.7, 0.36, 0.46) + vec3(0.012, 0.0, 0.006), smoothstep(0.28, 0.62, k));
  return mix(c, skin * vec3(0.34, 0.16, 0.26), smoothstep(0.66, 1.0, k));
}
/* down from somewhere: how much of it's run there */
float run1(vec3 p, vec2 from, float far, float wide) {
  float down = from.y - p.y, k = clamp(down / far, 0.0, 1.0);
  // (feeling its way: never straight, thick in one place and next to nothing in another, and it splits)
  float wander = (lumps(vec3(p.y * 62.0, from.x * 91.0, 3.0)) - 0.5) * 0.017 * smoothstep(0.0, 0.25, k) + (lumps(vec3(p.y * 190.0, from.x * 57.0, 9.0)) - 0.5) * 0.004;
  float w = wide * (0.35 + 0.9 * lumps(vec3(p.y * 105.0, from.x * 33.0, 5.0))) * (1.0 - 0.5 * k);
  float a = 1.0 - smoothstep(w * 0.45, w, abs(p.x - from.x - wander));
  float b = (1.0 - smoothstep(w * 0.2, w * 0.55, abs(p.x - from.x - wander * 0.4 - 0.006 * smoothstep(0.35, 0.8, k)))) * smoothstep(0.35, 0.45, k) * 0.9;
  return max(a, b) * step(0.0, down) * (1.0 - smoothstep(far * 0.85, far, down + (lumps(p * 210.0) - 0.5) * 0.01));
}`;

const TINT = /* glsl */ `
{
  bool her = vKit.y > 3.5;
  float soft = fwidth(vRest.y) + 0.0015;
  if (vPart < 0.5) {
    vec3 skin = vSkinTone;
    vec3 f = onFace(vRest.xyz, her), b = onBody(vRest.xyz, her);
    float mottle = lumps(vRest.xyz * 60.0) * 0.6 + lumps(vRest.xyz * 145.0) * 0.4;
    // working hard: the face and the chest colour up
    skin = mix(skin, skin * vec3(1.1, 0.8, 0.76), ${W('flush')} * 0.55 * smoothstep(1.05, 1.5, b.y) * (0.6 + 0.8 * mottle));
    // (in between the muscles, and on top of them; nothing of it on the face, which has its own)
    float spine = step(vRest.w, 0.0) * (1.0 - smoothstep(0.045, 0.1, abs(b.x)));
    skin *= 1.0 - (vHollow > 0.0 ? 0.62 - 0.54 * spine : 0.24) * vHollow * (1.0 - smoothstep(1.46, 1.53, f.y));
    float k = 0.0, blood = 0.0;
    if (f.y > 1.44) {
      k = max(k, near(f, vec3(0.034, 1.624, 0.142), vec3(0.036, 0.028, 0.05)) * ${W('eyeL')});
      k = max(k, near(f, vec3(-0.034, 1.624, 0.142), vec3(0.036, 0.028, 0.05)) * ${W('eyeR')});
      k = max(k, near(f, vec3(0.052, 1.594, 0.125), vec3(0.036, 0.032, 0.055)) * ${W('cheekL')} * 0.85);
      k = max(k, near(f, vec3(-0.052, 1.594, 0.125), vec3(0.036, 0.032, 0.055)) * ${W('cheekR')} * 0.85);
      k = max(k, near(f, vec3(0.055, 1.532, 0.09), vec3(0.036, 0.034, 0.055)) * ${W('jawL')} * 0.8);
      k = max(k, near(f, vec3(-0.055, 1.532, 0.09), vec3(0.036, 0.034, 0.055)) * ${W('jawR')} * 0.8);
      k = max(k, near(f, vec3(0.0, 1.6, 0.165), vec3(0.02, 0.03, 0.03)) * ${W('nose')} * 0.6);
      if (vRest.w > -0.1) {
        // out of the nose: down over the lip, round the mouth and off the chin, the more of it there is
        float n = ${W('nose')};
        float far = 0.012 + 0.075 * smoothstep(0.15, 0.9, n);
        if (n > 0.02) blood = max(blood, max(run1(f, vec2(0.0085, 1.577), far, 0.0052 + 0.004 * n), run1(f, vec2(-0.0085, 1.577), far * 0.8, 0.0045 + 0.004 * n)) * smoothstep(0.02, 0.2, n));
        // a split lip
        float m = ${W('mouth')};
        if (m > 0.02) {
          blood = max(blood, near(f, vec3(0.008, 1.543, 0.157), vec3(0.012, 0.0065, 0.03)) * smoothstep(0.05, 0.4, m));
          blood = max(blood, run1(f, vec2(0.013, 1.541), 0.012 + 0.05 * m, 0.004 + 0.003 * m) * smoothstep(0.2, 0.6, m));
        }
        // cut over the eye, and what comes down from it: past the outside of the eye, and down the cheek
        for (int i = 0; i < 2; i++) {
          float c = i == 0 ? ${W('browL')} : ${W('browR')};
          if (c < 0.02) continue;
          float s = i == 0 ? 1.0 : -1.0;
          vec2 at = vec2(f.x * s - 0.041, f.y - 1.6505);
          float open = (1.0 - smoothstep(0.0012, 0.003, abs(at.y - at.x * 0.3 + (mottle - 0.5) * 0.003))) * (1.0 - smoothstep(0.009, 0.015, abs(at.x)));
          blood = max(blood, open * smoothstep(0.05, 0.25, c));
          blood = max(blood, run1(vec3(f.x * s, f.y, f.z), vec2(0.047, 1.6505), 0.012 + 0.12 * smoothstep(0.2, 1.0, c), 0.0035 + 0.0045 * c) * smoothstep(0.12, 0.4, c));
          k = max(k, near(vec3(f.x * s, f.y, f.z), vec3(0.04, 1.65, 0.145), vec3(0.022, 0.014, 0.05)) * c * 0.6);
        }
      }
    } else {
      // the ribs and the stomach, and the legs where they've been kicked
      vec3 r = vec3(0.062, 0.088, 0.13);
      float trunk = 1.0 - smoothstep(0.1, 0.45, vArm);
      k = max(k, trunk * near(b, vec3(0.135, 1.13, 0.06), r) * ${W('ribsL')});
      k = max(k, trunk * near(b, vec3(-0.135, 1.13, 0.06), r) * ${W('ribsR')});
      k = max(k, near(b, vec3(0.0, 1.13, 0.12), vec3(0.08, 0.075, 0.08)) * ${W('belly')} * 0.8);
      k = max(k, near(b, vec3(0.175, 0.62, 0.0), vec3(0.075, 0.105, 0.09)) * ${W('thighL')});
      k = max(k, near(b, vec3(-0.175, 0.62, 0.0), vec3(0.075, 0.105, 0.09)) * ${W('thighR')});
      k = max(k, near(b, vec3(0.13, 0.32, 0.0), vec3(0.075, 0.11, 0.09)) * ${W('calfL')});
      k = max(k, near(b, vec3(-0.13, 0.32, 0.0), vec3(0.075, 0.11, 0.09)) * ${W('calfR')});
      // what's come down off the face, on the neck and the chest
      float c = ${W('chest')};
      if (c > 0.02 && vRest.w > 0.0 && b.y > 1.1) {
        float drops = lumps(vec3(b.x * 75.0, b.y * 26.0, 7.0)) * 0.62 + lumps(vec3(b.x * 190.0, b.y * 120.0, 2.0)) * 0.38;
        blood = max(blood, smoothstep(0.86 - 0.3 * c, 0.92 - 0.3 * c, drops) * span1(1.18, 1.6, 0.05, b.y) * (1.0 - smoothstep(0.05, 0.13, abs(b.x))));
      }
    }
    skin = bruised(skin, clamp(k * (0.72 + 0.56 * mottle), 0.0, 1.0));
    tint = skin;
    // (hers has straps: over the shoulders, and to the middle at the back)
    if (her && vRest.y > 1.19 && vRest.y < 1.335 && vArm < 0.6) {
      float up = smoothstep(1.2, 1.3, vRest.y);
      float mid = vRest.w > -0.05 ? 0.082 - 0.012 * up : 0.05 + 0.022 * up;
      float strap = 1.0 - smoothstep(0.0135, 0.0155, abs(abs(vRest.x) - mid));
      tint = mix(tint, vTop * (0.94 + 0.06 * abs(sin(vRest.x * 900.0))), strap);
      fightCloth = strap;
    }
    if (blood > 0.0 && fightCloth < 0.5) {
      tint = mix(tint, vec3(0.17, 0.006, 0.008), blood * 0.94);
      texel.rgb = mix(texel.rgb, vec3(0.5), blood);
      fightWet = blood;
    }
    // (the shadow of the trunks on the leg, and of the band on the stomach)
    float hem = her ? 0.573 : 0.68, band = her ? 0.892 : 1.004;
    if (abs(vRest.x) < 0.2 && vRest.y < band + 0.05) tint *= 1.0 - 0.45 * smoothstep(hem - 0.05, hem, vRest.y) * (1.0 - smoothstep(band + 0.004, band + 0.02, vRest.y));
  } else if (vPart > 1.5 && vPart < 3.5) {
    fightCloth = 1.0;
    bool top = vPart < 2.5;
    float lo = top ? 0.98 : her ? 0.573 : 0.68, hi = top ? 1.204 : her ? 0.892 : 1.004;
    texel.rgb = vec3(0.47);
    vec3 cloth = vTint;
    float ax = abs(vRest.x);
    if (!top) {
      // a panel down the side, an edge to it and round the hem, and the band they're held up by
      float side = abs(vRest.z - 0.004);
      float panel = (1.0 - smoothstep(0.03, 0.033, side)) * smoothstep(0.1, 0.115, ax);
      cloth = mix(cloth, vSock, panel);
      cloth = mix(cloth, cloth * 0.55, across1(side - 0.036, 0.0025) * smoothstep(0.1, 0.115, ax));
      cloth = mix(cloth, vSock, 1.0 - smoothstep(lo + 0.016 - soft, lo + 0.016 + soft, vRest.y));
      float waist = smoothstep(hi - 0.038 - soft, hi - 0.038 + soft, vRest.y);
      cloth = mix(cloth, vSock * (0.93 + 0.07 * sin(vRest.y * 1100.0)), waist);
      cloth *= 1.0 - 0.4 * across1(vRest.y - hi + 0.04, 0.003);
    } else {
      cloth = mix(vSock, cloth, smoothstep(lo + 0.03 - soft, lo + 0.03 + soft, vRest.y));
    }
    tint = cloth * (gl_FrontFacing ? 1.0 : 0.35);
  }
}`;

/** Folds, in what cloth there is */
const NORMAL = /* glsl */ `
if (fightCloth > 0.5 && vPart > 2.5) {
  float at = atan(vRest.z, abs(vRest.x) - 0.1);
  float rise = 0.0028 * sin(at * 7.0 + 5.0 * sin(vRest.y * 11.0 + vRest.x * 9.0)) * (1.0 - smoothstep(0.84, 0.95, vRest.y)) + 0.0012 * sin(at * 17.0 + vRest.y * 40.0);
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(rise) * r1 + dFdy(rise) * r2));
}`;

/** Under the house lights (octagonHouse.ts): a red lamp behind them on the one side and a blue one on the other, so there's an edge of
    light all the way round each of them, and they stand out of the dark */
const RIM = /* glsl */ `
if (uHouse > 0.0) {
  vec3 toEye = normalize(vViewPosition);
  float edge = pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 3.0);
  float red = clamp(dot(normal, vec3(-0.862, 0.254, -0.438)) * 1.5 + 0.35, 0.0, 1.0);
  float blue = clamp(dot(normal, vec3(0.862, 0.254, -0.438)) * 1.5 + 0.35, 0.0, 1.0);
  totalEmissiveRadiance += uHouse * edge * (red * vec3(1.0, 0.13, 0.08) + blue * vec3(0.1, 0.36, 1.0)) * 1.05;
}`;

const ROUGH = `float roughnessFactor = fightCloth > 0.5 ? 0.62 : vPart < 0.5 ? mix(mix(0.56, 0.3, ${W('sweat')}), 0.2, fightWet) : vPart < 1.5 ? 0.62 : 0.4;`;

export const FIGHT_LOOK: Look = { name: '-fight', wide: ROW + FROM + WOUNDS / 4, vertex: VERTEX, shape: SHAPE, fragment: FRAGMENT, tint: TINT, normal: NORMAL + RIM, rough: ROUGH, uniforms: HOUSE };

/** …and if those bodies can't be had, whoever's there in their stead is drawn as anybody is (with room for all that's kept of a fighter) */
export const PLAIN_LOOK: Look = { name: '', wide: FIGHT_LOOK.wide };

/** The baker leaves how far into a groove (or out on a muscle) each bit of skin is in with what part it's of: put where the shader has it */
function shaded(m: HumanModel): HumanModel {
  for (const g of m.lods) {
    const part = g.getAttribute('partId').array;
    const cut = new Float32Array(part.length);
    for (let i = 0; i < part.length; i++) {
      if (part[i] < 100) continue;
      cut[i] = (part[i] - 120) / 20;
      part[i] = 0;
    }
    g.setAttribute('cut', new BufferAttribute(cut, 1));
  }
  return m;
}

/** Hair off their face: a fringe comes to over the eyes, and fighting's done with the chin down, so all there was to be seen of whoever had one
    from the side was the fringe. What's below the eyebrows at the front's drawn up to just over them. (The eyebrows themselves are little pieces
    on their own, and stay where they are.) `face`: where the bridge of their nose is */
export function fringeUp(g: BufferGeometry, face: { y: number; z: number }) {
  const pos = g.getAttribute('position');
  const part = g.getAttribute('partId').array;
  const index = g.index!.array;
  const up = Int32Array.from({ length: part.length }, (_, i) => i);
  const root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let i = 0; i < index.length; i += 3) if (part[index[i]] === 1) for (const k of [1, 2]) up[root(index[i + k])] = root(index[i]);
  const tall = new Map<number, [number, number]>();
  for (let i = 0; i < part.length; i++) {
    if (part[i] !== 1) continue;
    const r = root(i);
    const [lo, hi] = tall.get(r) ?? [Infinity, -Infinity];
    tall.set(r, [Math.min(lo, pos.getY(i)), Math.max(hi, pos.getY(i))]);
  }
  const line = face.y + 0.052;
  for (let i = 0; i < part.length; i++) {
    if (part[i] !== 1) continue;
    const [lo, hi] = tall.get(root(i))!;
    if (hi - lo < 0.03 && lo > face.y) continue;
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    if (y > line + 0.03) continue;
    // (all of it at the front of the head, none by the ears)
    const k = Math.min(1, Math.max(0, (z - face.z + 0.115) / 0.035)) * Math.min(1, Math.max(0, (0.082 - Math.abs(x)) / 0.012));
    if (k <= 0) continue;
    const to = line + 0.03 + (y - line - 0.03) * 0.28;
    pos.setY(i, y + (Math.max(y, to) - y) * k);
  }
}

let loading: Promise<Record<'m' | 'f', HumanModel> | null> | null = null;
/** The two bodies, fetched once (null if they can't be had: whoever asks next, asks again) */
export function loadFighters() {
  loading ??= fetchFighters()
    .then(bodiesIn)
    .then((all) => ({ m: shaded(all.find((b) => b.sex === 'male')!), f: shaded(all.find((b) => b.sex === 'female')!) }))
    .catch((err) => {
      console.warn('campus: no fighters;', err);
      loading = null;
      return null;
    });
  return loading;
}



