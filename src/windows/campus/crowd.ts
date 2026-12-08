/* crowd — the people on campus: students walking the paths (keeping right,
   picking a way at each junction, stopping now and then to look at a
   phone), and little groups standing or sitting about on the lawns. They
   jump out of the way of the ride, stumble when it clips them, flinch when
   a snowball hits and then either run off, shake a fist, or throw one back;
   some wave as you go by. Walkers that end up far away are brought back
   somewhere out of sight nearer you. Crowd.tsx draws them. */

import * as THREE from 'three';
import { LANDMARKS, clearOfBuildings, floorAt, groundAt, isFree } from './world';
import { network, pointOn, spotAround, waysOn, type Network, type Point } from './routes';
import type { PlayerState } from './runner';

export const SKINS = ['#f3d6c1', '#eac0a0', '#d9a57f', '#c08a62', '#9b6744', '#77492f', '#55331f'];
export const HAIRS = ['#17120e', '#2b1d15', '#47301f', '#6a4a2c', '#a47a48', '#d3b27c', '#8c8c8c', '#7c321e'];
export const SHIRTS = [
  '#b51f2b', // Carnegie red
  '#c41230',
  '#2a2a2c',
  '#f1efe9',
  '#36598a',
  '#6c7e58',
  '#9a9a9a',
  '#c9a96b',
  '#7a2c3a',
  '#3d6b6b',
  '#e1b33d',
  '#5a4a8c',
  '#d6793b',
  '#1f2f4f',
  '#a8c3d6',
  '#e6e1d3',
];
export const PANTS = ['#2e3d5c', '#3c4d6e', '#1c1c1f', '#6b6458', '#b6a786', '#47474b', '#7a8ea7', '#2b2b30'];
export const PACKS = ['#202226', '#36506d', '#7c2a2a', '#4e5c39', '#8a7a5a', '#5a5a62', '#c45a2a'];

export type Look = {
  skin: number;
  hair: number;
  /** 0 short, 1 long, 2 bun, 3 beanie (in `hat` colour) */
  style: number;
  hat: number;
  shirt: number;
  pants: number;
  /** a backpack's colour, or −1 */
  pack: number;
  /** 1 is 1.75 m tall */
  size: number;
  girth: number;
};

/** What someone's doing about you */
export const Act = { None: 0, Dodge: 1, Stagger: 2, Flee: 3, Shake: 4, Wave: 5, Throw: 6 } as const;
export type Act = (typeof Act)[keyof typeof Act];

export type Person = {
  /** walking the paths, or staying put standing or sitting */
  kind: 'walk' | 'stand' | 'sit';
  look: Look;
  route: number;
  d: number;
  dir: 1 | -1;
  next: number;
  /** metres right of the path's middle */
  lane: number;
  /** walking speed they like, and now */
  stride: number;
  pace: number;
  /** where the path puts them (eased), and where they are: plus any
      pushing about */
  rx: number;
  rz: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  x: number;
  z: number;
  y: number;
  /** a hop up, as when jumping out of the way */
  hop: number;
  vy: number;
  yaw: number;
  /** extra turn while spun round by a knock */
  spin: number;
  spinRate: number;
  /** seconds stood still on the phone */
  pause: number;
  react: Act;
  reactT: number;
  /** a snowball thrown back: has it gone yet */
  thrown: boolean;
  /** the gait: phase of the stride */
  phase: number;
  /** for those staying put: where, facing which way */
  home: [number, number, number];
  /** they've seen you (so they wave once, not every frame) */
  met: boolean;
  /** metres from the player, last frame */
  far: number;
  seed: number;
};

/** Everyone on campus now (Crowd.tsx fills this and steps it) */
export const people: Person[] = [];

/** Snowballs thrown by people, for Snowballs.tsx to launch: from, velocity,
    and who threw it (so it doesn't hit them) */
export const throwsBack: { x: number; y: number; z: number; vx: number; vy: number; vz: number; by: Person }[] = [];

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const idx = (n: number) => Math.floor(Math.random() * n);

function randomLook(): Look {
  const style = Math.random() < 0.42 ? 1 : Math.random() < 0.2 ? 2 : Math.random() < 0.18 ? 3 : 0;
  return {
    skin: idx(SKINS.length),
    hair: Math.random() < 0.85 ? idx(5) : idx(HAIRS.length),
    style,
    hat: idx(SHIRTS.length),
    shirt: idx(SHIRTS.length),
    pants: idx(PANTS.length),
    pack: Math.random() < 0.55 ? idx(PACKS.length) : -1,
    size: 0.92 + Math.random() * 0.15,
    girth: 0.92 + Math.random() * 0.22,
  };
}

function blank(kind: Person['kind']): Person {
  return {
    kind,
    look: randomLook(),
    route: 0,
    d: 0,
    dir: 1,
    next: 1,
    lane: 0.5,
    stride: 1.1 + Math.random() * 0.5,
    pace: 0,
    rx: 0,
    rz: 0,
    ox: 0,
    oz: 0,
    vx: 0,
    vz: 0,
    x: 0,
    z: 0,
    y: 0,
    hop: 0,
    vy: 0,
    yaw: Math.random() * Math.PI * 2,
    spin: 0,
    spinRate: 0,
    pause: 0,
    react: Act.None,
    reactT: 0,
    thrown: false,
    phase: Math.random() * Math.PI * 2,
    home: [0, 0, 0],
    met: false,
    far: 0,
    seed: Math.random(),
  };
}

const p0 = { x: 0, z: 0, ux: 1, uz: 0, seg: 0 } as Point;

function laneFor(half: number) {
  // keeping right, mostly; on a broad walk, anywhere
  return half > 2.5 ? (Math.random() * 2 - 0.6) * half * 0.6 : (0.15 + Math.random() * 0.6) * half;
}

/** Where the path puts a walker: on its line, in their lane */
function onPath(net: Network, w: Person, out: Point) {
  pointOn(net.routes[w.route], w.d, out);
  const fx = out.ux * w.dir;
  const fz = out.uz * w.dir;
  out.x += -fz * w.lane;
  out.z += fx * w.lane;
  return out;
}

function placeWalker(w: Person, net: Network, route: number, d: number) {
  const r = net.routes[route];
  w.route = route;
  w.d = d;
  w.dir = Math.random() < 0.5 ? 1 : -1;
  pointOn(r, d, p0);
  w.next = w.dir > 0 ? p0.seg + 1 : p0.seg;
  w.lane = laneFor(r.half);
  onPath(net, w, p0);
  w.rx = w.x = p0.x;
  w.rz = w.z = p0.z;
  w.ox = w.oz = w.vx = w.vz = 0;
  w.y = r.bridge ? floorAt(p0.x, p0.z).y : floorAt(p0.x, p0.z, groundAt(p0.x, p0.z) + 0.5).y;
  w.yaw = Math.atan2(p0.ux * w.dir, p0.uz * w.dir);
  w.pace = w.stride;
  w.react = Act.None;
  w.pause = 0;
  w.look = randomLook();
}

/** Turn a walker round where they are */
function turnRound(net: Network, w: Person) {
  pointOn(net.routes[w.route], w.d, p0);
  w.dir = w.dir > 0 ? -1 : 1;
  w.next = w.dir > 0 ? p0.seg + 1 : p0.seg;
}

/** Fill the campus: walkers on the paths around (x, z), and groups standing
    and sitting about on the lawns near the landmarks */
export function populate(walkers: number, x: number, z: number) {
  people.length = 0;
  const net = network(false);
  for (let i = 0; i < walkers; i++) {
    // most close by, thinning out further off
    const spot = spotAround(net, x, z, 4, 30 + Math.random() ** 1.6 * 240);
    if (!spot) continue;
    const w = blank('walk');
    placeWalker(w, net, spot.route, spot.d + (Math.random() - 0.5) * 8);
    people.push(w);
  }
  // groups: two or three near each landmark on campus, and on the Mall
  const centres: [number, number][] = LANDMARKS.filter((l) => Math.hypot(l.x + 100, l.z - 50) < 420).map((l) => [l.x, l.z]);
  centres.push([x, z], [x - 60, z - 30]);
  for (const [cx, cz] of centres) {
    for (let g = 0; g < 2; g++) {
      for (let tries = 0; tries < 20; tries++) {
        const a = Math.random() * Math.PI * 2;
        const dist = 10 + Math.random() * 34;
        const gx = cx + Math.cos(a) * dist;
        const gz = cz + Math.sin(a) * dist;
        const ground = groundAt(gx, gz);
        // on open ground: not in a building, not on a road or path
        if (!isFree(gx, gz, 2.4) || floorAt(gx, gz).y > ground + 0.02) continue;
        const sit = Math.random() < 0.35;
        const n = 2 + idx(sit ? 2 : 3);
        const ring = (sit ? 0.85 : 0.62) + n * 0.08;
        for (let k = 0; k < n; k++) {
          const b = (k / n) * Math.PI * 2 + Math.random() * 0.4;
          const px = gx + Math.cos(b) * ring;
          const pz = gz + Math.sin(b) * ring;
          const s = blank(sit ? 'sit' : 'stand');
          const face = Math.atan2(gx - px, gz - pz) + (Math.random() - 0.5) * 0.3;
          s.home = [px, pz, face];
          s.x = s.rx = px;
          s.z = s.rz = pz;
          s.y = groundAt(px, pz);
          s.yaw = face;
          people.push(s);
        }
        break;
      }
    }
  }
}

/** Carry a walker along the paths by `dist` metres */
function advance(net: Network, w: Person, dist: number) {
  for (let guard = 0; dist > 0 && guard < 6; guard++) {
    const r = net.routes[w.route];
    const at = r.cum[w.next];
    const gap = (at - w.d) * w.dir;
    if (gap > dist) {
      w.d += w.dir * dist;
      return;
    }
    w.d = at;
    dist -= Math.max(0, gap);
    const prev = w.next - w.dir;
    const inX = prev >= 0 && prev < r.pts.length ? r.pts[w.next][0] - r.pts[prev][0] : 0;
    const inZ = prev >= 0 && prev < r.pts.length ? r.pts[w.next][1] - r.pts[prev][1] : 0;
    const inLen = Math.hypot(inX, inZ) || 1;
    const ways = waysOn(net, w.route, w.next, w.dir).filter((q) => (q.ux * inX + q.uz * inZ) / inLen > -0.2);
    if (!ways.length) {
      // the end of the path: stand a moment, then go back
      w.dir = w.dir > 0 ? -1 : 1;
      w.next = w.next + w.dir;
      w.pause = Math.max(w.pause, 0.6 + Math.random() * 2);
      return;
    }
    const q = Math.random() < 0.45 ? ways[0] : pick(ways);
    if (q.route !== w.route) w.lane = laneFor(net.routes[q.route].half);
    w.route = q.route;
    w.dir = q.dir;
    w.d = net.routes[w.route].cum[q.vertex];
    w.next = q.vertex + q.dir;
  }
}

/** A snowball hit someone, going (vx, vz): they flinch, then react */
export function hitPerson(w: Person, vx: number, vz: number) {
  w.vx += vx * 0.08;
  w.vz += vz * 0.08;
  w.react = Act.Stagger;
  w.reactT = 0;
  w.spinRate = 0;
  w.thrown = false;
  w.pause = 0;
}

const WAVE_NEAR = 7;
/** Walkers further than this from you are brought back nearer, out of sight */
const RECYCLE = 270;

/** One frame for everyone: walking, reacting to the player, the ride and
    snowballs. `unseen` says whether a spot is out of the camera's sight. */
export function stepCrowd(dt: number, s: PlayerState, unseen: (x: number, z: number) => boolean) {
  if (dt <= 0) return;
  const net = network(false);
  const r = s.ride;
  const px = s.mode === 'ride' ? r.x : s.x;
  const pz = s.mode === 'ride' ? r.z : s.z;
  const rideV = { x: -Math.sin(r.heading) * r.speed, z: -Math.cos(r.heading) * r.speed };
  const rideFast = Math.abs(r.speed) > 4;
  let respawns = 3;

  for (const w of people) {
    w.far = Math.hypot(w.x - px, w.z - pz);
    const close = w.far < 90;

    /* walkers far off come back nearer, out of sight */
    if (w.kind === 'walk' && w.far > RECYCLE && s.mode !== 'fly' && respawns > 0) {
      const spot = spotAround(net, px, pz, 45, 220, (q) => unseen(q.x, q.z));
      if (spot) {
        placeWalker(w, net, spot.route, spot.d);
        respawns--;
        continue;
      }
    }

    /* reactions */
    if (close) {
      // the ride bearing down: jump clear; clipped: spun round
      const qx = w.x - r.x;
      const qz = w.z - r.z;
      const qd = Math.hypot(qx, qz);
      if (rideFast && qd < 14 && w.react !== Act.Stagger) {
        const v2 = rideV.x * rideV.x + rideV.z * rideV.z;
        const tt = Math.max(0, Math.min(1.4, (qx * rideV.x + qz * rideV.z) / v2));
        const mx = qx - rideV.x * tt;
        const mz = qz - rideV.z * tt;
        const miss = Math.hypot(mx, mz);
        if (qd < 0.95 && w.hop < 0.3) {
          w.vx += rideV.x * 0.4 + (qx / (qd || 1)) * 3;
          w.vz += rideV.z * 0.4 + (qz / (qd || 1)) * 3;
          w.vy = 4.2;
          w.react = Act.Stagger;
          w.reactT = 0;
          w.spinRate = (Math.random() < 0.5 ? -1 : 1) * 11;
          w.thrown = true; // no snowball for this one
        } else if (tt > 0 && miss < 1.6 && w.react !== Act.Dodge) {
          // out of its path, sideways
          let ax = mx;
          let az = mz;
          if (miss < 0.05) {
            ax = -rideV.z;
            az = rideV.x;
          }
          const al = Math.hypot(ax, az) || 1;
          w.vx += (ax / al) * 5.2;
          w.vz += (az / al) * 5.2;
          w.vy = Math.max(w.vy, 3.4);
          w.react = Act.Dodge;
          w.reactT = 0;
          w.pause = 0;
        }
      }
      // someone walking at you steps aside; bumped into, gives way
      if (s.mode === 'walk') {
        const dx = w.x - s.x;
        const dz = w.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.6 && d > 1e-3) {
          w.vx += (dx / d) * (0.6 - d) * 40 * dt;
          w.vz += (dz / d) * (0.6 - d) * 40 * dt;
        }
        if (w.kind === 'walk' && w.pace > 0.3 && d < 2.6) {
          const fx = Math.sin(w.yaw);
          const fz = Math.cos(w.yaw);
          const ahead = -(dx * fx + dz * fz);
          const side = dx * fz - dz * fx;
          if (ahead > 0 && Math.abs(side) < 0.75) {
            const sign = side >= 0 ? 1 : -1;
            w.vx += fz * sign * 2.4 * dt;
            w.vz += -fx * sign * 2.4 * dt;
          }
        }
        // a wave, now and then, as you pass
        if (!w.met && d < WAVE_NEAR && w.react === Act.None) {
          w.met = true;
          const facing = Math.sin(w.yaw) * -dx + Math.cos(w.yaw) * -dz > 0;
          if (facing && Math.random() < (w.kind === 'walk' ? 0.18 : 0.4)) {
            w.react = Act.Wave;
            w.reactT = 0;
          }
        } else if (w.met && d > WAVE_NEAR * 2) w.met = false;
      }
    }

    /* what the reaction does over time */
    if (w.react !== Act.None) {
      w.reactT += dt;
      switch (w.react) {
        case Act.Dodge:
          if (w.reactT > 0.9) w.react = Act.None;
          break;
        case Act.Stagger:
          if (w.reactT > (w.spinRate ? 1.1 : 0.55)) {
            w.spinRate = 0;
            // then: run off, shake a fist, or throw one back
            // (those standing about in a group hold their ground)
            const roll = Math.random();
            const flee = w.kind === 'walk' && (w.thrown || roll < 0.32);
            w.react = flee ? Act.Flee : roll < 0.62 || w.thrown ? Act.Shake : Act.Throw;
            w.reactT = 0;
            w.thrown = false;
            if (w.react === Act.Flee && w.kind === 'walk') {
              const fx = Math.sin(w.yaw);
              const fz = Math.cos(w.yaw);
              if ((px - w.x) * fx + (pz - w.z) * fz > 0) turnRound(net, w);
            }
          }
          break;
        case Act.Flee:
          if (w.reactT > 3.5) w.react = Act.None;
          break;
        case Act.Shake:
          if (w.reactT > 1.6) w.react = Act.None;
          break;
        case Act.Wave:
          if (w.reactT > 1.8) w.react = Act.None;
          break;
        case Act.Throw:
          if (!w.thrown && w.reactT > 0.55 && s.mode !== 'fly') {
            w.thrown = true;
            const k = w.look.size;
            const hx = w.x + Math.cos(w.yaw) * -0.2 * k;
            const hz = w.z - Math.sin(w.yaw) * -0.2 * k;
            const hy = w.y + 1.7 * k;
            const tx = px - hx;
            const tz = pz - hz;
            const flat = Math.hypot(tx, tz) || 1;
            const ty = (s.mode === 'ride' ? r.y + 1 : s.y + 1.2) - hy;
            // a lob that lands about where you are (if you stand still)
            const speed = Math.min(20, 8 + flat * 0.55);
            const time = flat / speed;
            throwsBack.push({ x: hx, y: hy, z: hz, vx: (tx / flat) * speed, vy: ty / time + 0.5 * 13 * time, vz: (tz / flat) * speed, by: w });
          }
          if (w.reactT > 1.1) w.react = Act.None;
          break;
      }
    }

    /* walking the path */
    const facePlayer = w.react === Act.Shake || w.react === Act.Throw || w.react === Act.Wave;
    if (w.kind === 'walk') {
      if (w.pause > 0) w.pause -= dt;
      else if (close && w.react === Act.None && Math.random() < dt * 0.006) w.pause = 3 + Math.random() * 6;
      const stopped = w.pause > 0 || facePlayer || w.react === Act.Stagger;
      const want = stopped ? 0 : w.react === Act.Flee ? 3.9 : w.stride;
      w.pace += (want - w.pace) * Math.min(1, dt * (want > w.pace ? 2.5 : 5));
      advance(net, w, w.pace * dt);
      onPath(net, w, p0);
      w.rx += (p0.x - w.rx) * Math.min(1, dt * 5);
      w.rz += (p0.z - w.rz) * Math.min(1, dt * 5);
      // facing the way they walk
      if (!facePlayer && w.pace > 0.1) {
        const yaw = Math.atan2(p0.ux * w.dir, p0.uz * w.dir);
        w.yaw += Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw)) * Math.min(1, dt * 6);
      }
    } else {
      w.rx = w.home[0];
      w.rz = w.home[1];
      if (!facePlayer && w.react === Act.None) w.yaw += Math.atan2(Math.sin(w.home[2] - w.yaw), Math.cos(w.home[2] - w.yaw)) * Math.min(1, dt * 2);
      w.pace = 0;
    }
    if (facePlayer) {
      const yaw = Math.atan2(px - w.x, pz - w.z);
      w.yaw += Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw)) * Math.min(1, dt * 8);
    }

    /* pushed about: slides, eases back to where they belong */
    if (w.vx || w.vz) {
      const nx = w.rx + w.ox + w.vx * dt;
      const nz = w.rz + w.oz + w.vz * dt;
      if (!close || clearOfBuildings(nx, nz, 0.25, w.y)) {
        w.ox += w.vx * dt;
        w.oz += w.vz * dt;
      } else w.vx = w.vz = 0;
      const damp = Math.exp(-dt * (w.hop > 0 ? 1.5 : 5));
      w.vx *= damp;
      w.vz *= damp;
      if (Math.abs(w.vx) + Math.abs(w.vz) < 0.01) w.vx = w.vz = 0;
    }
    const back = Math.exp(-dt * (w.kind === 'walk' ? 0.7 : 0.35));
    w.ox *= back;
    w.oz *= back;
    w.x = w.rx + w.ox;
    w.z = w.rz + w.oz;
    if (w.vy || w.hop > 0) {
      w.vy -= 20 * dt;
      w.hop += w.vy * dt;
      if (w.hop <= 0) {
        w.hop = 0;
        w.vy = 0;
      }
    }
    if (w.spinRate) w.spin += w.spinRate * dt;
    else if (w.spin) {
      // finish the turn the short way, back to facing forward
      const back = Math.atan2(Math.sin(w.spin), Math.cos(w.spin));
      w.spin = Math.abs(back) < 0.02 ? 0 : back * (1 - Math.min(1, dt * 6));
    }

    /* feet on the floor, near the player (far ones keep the height they had) */
    if (w.far < 260) w.y += (floorAt(w.x, w.z, w.y + 0.6).y - w.y) * Math.min(1, dt * 12);

    /* the stride */
    const rate = w.pace < 2.2 ? 4.3 : 3.4;
    w.phase = (w.phase + w.pace * rate * dt) % (Math.PI * 200);
  }
}

/** The person whose body a point (a snowball) is in, if any */
export function personAt(x: number, y: number, z: number, r: number, skip?: Person): Person | null {
  for (const w of people) {
    if (w === skip || w.far > 120) continue;
    const dx = x - w.x;
    const dz = z - w.z;
    if (Math.abs(dx) > 1 || Math.abs(dz) > 1) continue;
    const k = w.look.size;
    const foot = w.y + w.hop;
    const top = foot + (w.kind === 'sit' ? 1.0 : 1.82) * k;
    if (y < foot || y > top) continue;
    if (Math.hypot(dx, dz) < 0.27 * k * w.look.girth + r) return w;
  }
  return null;
}

/** How far to move a body of radius r (the player on foot) out of the
    people it's walking into; they're nudged too */
export function outOfPeople(x: number, z: number, r: number, y: number): [number, number] | null {
  let mx = 0;
  let mz = 0;
  let hit = false;
  for (const w of people) {
    if (w.far > 6 || Math.abs(w.y - y) > 1.5) continue;
    const dx = x - w.x;
    const dz = z - w.z;
    const d = Math.hypot(dx, dz);
    const need = r + 0.26 * w.look.size * w.look.girth - d;
    if (need <= 0 || d < 1e-4) continue;
    hit = true;
    mx += (dx / d) * need * 0.6;
    mz += (dz / d) * need * 0.6;
  }
  return hit ? [mx, mz] : null;
}

/** Everyone walking near the player, for the traffic to stop for */
export function hazardsFromPeople(out: { x: number; z: number }[]) {
  for (const w of people) if (w.kind === 'walk' && w.far < 320) out.push(w);
}

/** Colours, made once */
export const palette = {
  skins: SKINS.map((c) => new THREE.Color(c)),
  hairs: HAIRS.map((c) => new THREE.Color(c)),
  shirts: SHIRTS.map((c) => new THREE.Color(c)),
  pants: PANTS.map((c) => new THREE.Color(c)),
  packs: PACKS.map((c) => new THREE.Color(c)),
};
