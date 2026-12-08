/* pitches — what the map's playing fields are for. OpenStreetMap gives each
   pitch as a shape with no sport, so they're told by their size: a 110 × 49
   m rectangle is a gridiron, 105 × 62 a soccer pitch, 24 × 11 a tennis
   court, 18 × 9 sand volleyball, the rest of the small ones basketball, and
   a square-ish fan a ball diamond. Gesling Stadium's gridiron gets the 400 m
   track around it. Pure layout (no Three.js): world.ts levels the ground
   under each and makes their posts solid, and Sports.tsx paints and
   furnishes them. */

export type PitchKind = 'football' | 'soccer' | 'tennis' | 'basketball' | 'volleyball' | 'baseball';

export type Pitch = {
  kind: PitchKind;
  name?: string;
  /** its centre, and the unit vector down its length */
  x: number;
  z: number;
  ux: number;
  uz: number;
  /** the lines: length and width (m) */
  len: number;
  wid: number;
  /** the surface painted past them: at the ends, at the sides */
  run: [number, number];
};

/** A 400 m track (IAAF): straights, the inside radius, and its lanes */
export type Track = { x: number; z: number; ux: number; uz: number; straight: number; radius: number; lanes: number; lane: number };

export const TRACK_SIZE = { straight: 84.39, radius: 36.5, lanes: 8, lane: 1.22 };

type Field = { ring: [number, number][]; name?: string };

/** The smallest rectangle round a ring (one side lies along an edge) */
function minRect(ring: [number, number][]) {
  let best = { area: Infinity, len: 0, wid: 0, x: 0, z: 0, ux: 1, uz: 0 };
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const c = (bx - ax) / l;
    const s = (bz - az) / l;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * c + z * s;
      const v = -x * s + z * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= best.area) continue;
    const cu = (u0 + u1) / 2;
    const cv = (v0 + v1) / 2;
    const x = cu * c - cv * s;
    const z = cu * s + cv * c;
    // its length along u, or along v if that's longer
    best = u1 - u0 >= v1 - v0 ? { area, len: u1 - u0, wid: v1 - v0, x, z, ux: c, uz: s } : { area, len: v1 - v0, wid: u1 - u0, x, z, ux: -s, uz: c };
  }
  return best;
}

function ringArea(ring: [number, number][]) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

/** Lines of `len` × `wid` centred in a rectangle, and what's left round them */
const within = (r: { len: number; wid: number }, len: number, wid: number) => ({
  len,
  wid,
  run: [Math.max(0.5, (r.len - len) / 2), Math.max(0.5, (r.wid - wid) / 2)] as [number, number],
});

export function layoutPitches(fields: Field[]): { pitches: Pitch[]; track: Track | null } {
  const pitches: Pitch[] = [];
  const stadiums: (ReturnType<typeof minRect> & { ring: [number, number][] })[] = [];
  for (const f of fields) {
    const r = minRect(f.ring);
    const fill = ringArea(f.ring) / r.area;
    const at = { name: f.name, x: r.x, z: r.z, ux: r.ux, uz: r.uz };
    if (fill < 0.93) {
      if (r.len > 150) stadiums.push({ ...r, ring: f.ring });
      else if (r.len > 45 && r.wid > 0.8 * r.len && fill > 0.65) pitches.push({ kind: 'baseball', ...at, ...diamond(f.ring, r) });
      continue;
    }
    const ratio = r.len / r.wid;
    if (r.len >= 90) {
      if (ratio > 1.9) pitches.push({ kind: 'football', ...at, ...(r.len > 114 ? within(r, 109.7, 48.8) : { len: r.len, wid: r.wid, run: [5, 5] as [number, number] }) });
      else pitches.push({ kind: 'soccer', ...at, len: r.len, wid: r.wid, run: [3.5, 3.5] });
    } else if (r.len >= 20 && r.len < 38) {
      if (ratio > 2.05) pitches.push({ kind: 'tennis', ...at, len: r.len, wid: r.wid, run: [5.5, 1.75] });
      else pitches.push({ kind: 'basketball', ...at, ...(r.len > 30 ? within(r, 28, 15) : { len: r.len, wid: r.wid, run: [1.5, 1.5] as [number, number] }) });
    } else if (r.len >= 15 && r.len < 20) {
      pitches.push({ kind: 'volleyball', ...at, ...within(r, 16, 8) });
    }
  }
  // the track goes round the gridiron that's in a stadium big enough for it
  let track: Track | null = null;
  const { straight, radius, lanes, lane } = TRACK_SIZE;
  const outer = radius + lanes * lane;
  for (const s of stadiums) {
    if (s.len < straight + 2 * outer || s.wid < 2 * outer) continue;
    const f = pitches.find((p) => p.kind === 'football' && Math.hypot(p.x - s.x, p.z - s.z) < 20);
    if (!f) continue;
    track = { x: f.x, z: f.z, ux: f.ux, uz: f.uz, ...TRACK_SIZE };
    // its turf runs out to the inside of the track
    f.run = [straight / 2 + radius - f.len / 2 + 0.3, radius - f.wid / 2 + 0.3];
  }
  return { pitches, track };
}

/** A ball diamond: home plate at the centre of the outfield fence's arc
    (the ring's gently turning corners), facing out to it */
function diamond(ring: [number, number][], r: { x: number; z: number; len: number; wid: number }) {
  const arc = ring.filter(([x, z], i) => {
    const [px, pz] = ring[(i + ring.length - 1) % ring.length];
    const [nx, nz] = ring[(i + 1) % ring.length];
    let turn = Math.abs(Math.atan2(pz - z, px - x) - Math.atan2(nz - z, nx - x));
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    return turn > (145 * Math.PI) / 180;
  });
  // the circle through them (least squares): x² + z² = 2ax + 2bz + c
  let hx = r.x;
  let hz = r.z;
  let reach = Math.max(r.len, r.wid);
  if (arc.length >= 3) {
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const v = [0, 0, 0];
    for (const [x, z] of arc) {
      const row = [2 * x, 2 * z, 1];
      const rhs = x * x + z * z;
      for (let i = 0; i < 3; i++) {
        v[i] += row[i] * rhs;
        for (let j = 0; j < 3; j++) m[i * 3 + j] += row[i] * row[j];
      }
    }
    const det = (a: number[]) => a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
    const D = det(m);
    if (Math.abs(D) > 1e-6) {
      const col = (k: number) => m.map((e, i) => (i % 3 === k ? v[Math.floor(i / 3)] : e));
      const a = det(col(0)) / D;
      const b = det(col(1)) / D;
      const c = det(col(2)) / D;
      hx = a;
      hz = b;
      reach = Math.sqrt(Math.max(1, c + a * a + b * b));
    }
  }
  // out toward the middle of the fence
  const mx = arc.reduce((t, p) => t + p[0], 0) / Math.max(1, arc.length);
  const mz = arc.reduce((t, p) => t + p[1], 0) / Math.max(1, arc.length);
  const d = Math.hypot(mx - hx, mz - hz) || 1;
  const ux = (mx - hx) / d;
  const uz = (mz - hz) / d;
  // the painted square runs from 6 m behind home plate out to the fence
  const len = reach + 6;
  return { x: hx + ux * (len / 2 - 6), z: hz + uz * (len / 2 - 6), ux, uz, len, wid: len, run: [0, 0] as [number, number] };
}

/** Where a point on a pitch is, in its own frame: along its length, across */
export function pitchLocal(p: { x: number; z: number; ux: number; uz: number }, x: number, z: number): [number, number] {
  const dx = x - p.x;
  const dz = z - p.z;
  return [dx * p.ux + dz * p.uz, -dx * p.uz + dz * p.ux];
}

/** A point in a pitch's frame, back in the world */
export function pitchWorld(p: { x: number; z: number; ux: number; uz: number }, u: number, v: number): [number, number] {
  return [p.x + p.ux * u - p.uz * v, p.z + p.uz * u + p.ux * v];
}

/** The track's oval `d` metres out from its inside edge, as a closed loop
    (straight, bend, straight, bend), with how far round each point is */
export function trackLoop(t: Track, d: number, step = 2): { x: number; z: number; s: number }[] {
  const r = t.radius + d;
  const half = t.straight / 2;
  const out: { x: number; z: number; s: number }[] = [];
  let s = 0;
  const push = (u: number, v: number) => {
    const [x, z] = pitchWorld(t, u, v);
    if (out.length) {
      const last = out[out.length - 1];
      s += Math.hypot(x - last.x, z - last.z);
    }
    out.push({ x, z, s });
  };
  const n = Math.max(2, Math.ceil(t.straight / step));
  const m = Math.max(8, Math.ceil((Math.PI * r) / step));
  // down the near straight, round the far bend, back, round the near bend
  for (let i = 0; i < n; i++) push(-half + (t.straight * i) / n, r);
  for (let i = 0; i < m; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / m;
    push(half + Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = 0; i < n; i++) push(half - (t.straight * i) / n, -r);
  for (let i = 0; i <= m; i++) {
    const a = -Math.PI / 2 - (Math.PI * i) / m;
    push(-half + Math.cos(a) * r, Math.sin(a) * r);
  }
  return out;
}

/** The size of a ball diamond's bases for a field this big */
export const baseFor = (p: Pitch) => (p.len > 95 ? 27.43 : 18.3);

/** A post standing on a pitch, in the pitch's frame: what it holds up, where
    (u along the length, v across), how thick, and how tall */
export type PitchPost = { part: 'gooseneck' | 'goalpost' | 'hoop' | 'netpost'; u: number; v: number; r: number; height: number };

/** Gridiron uprights, apart, on top of a crossbar this high (the gooseneck
    holding them stands this far behind the end line) */
export const UPRIGHTS = { half: 2.82, bar: 3.05, top: 12.2, back: 1.8 };
/** A soccer goal: half its width, its height */
export const GOAL = { half: 3.66, height: 2.44 };
/** A tennis net's posts stand this far out from the middle */
export const TENNIS_POST = 10.97 / 2 + 0.914;

/** The posts that stand on a pitch: drawn by Sports.tsx and solid in
    world.ts, both from here so they can't drift apart. (A gridiron's
    uprights start at the crossbar, over your head: only the gooseneck under
    it, in its pad, is in the way.) */
export function pitchPosts(p: Pitch): PitchPost[] {
  const L = p.len / 2;
  const W = p.wid / 2;
  const out: PitchPost[] = [];
  if (p.kind === 'football') {
    for (const s of [-1, 1]) out.push({ part: 'gooseneck', u: s * (L + UPRIGHTS.back), v: 0, r: 0.2, height: UPRIGHTS.bar });
  } else if (p.kind === 'soccer') {
    for (const s of [-1, 1]) for (const t of [-1, 1]) out.push({ part: 'goalpost', u: s * L, v: t * GOAL.half, r: 0.06, height: GOAL.height });
  } else if (p.kind === 'basketball') {
    for (const s of [-1, 1]) out.push({ part: 'hoop', u: s * (L + Math.min(1.2, p.run[0] - 0.3)), v: 0, r: 0.09, height: 3.3 });
  } else if (p.kind === 'tennis') {
    for (const t of [-1, 1]) out.push({ part: 'netpost', u: 0, v: t * TENNIS_POST, r: 0.045, height: 1.07 });
  } else if (p.kind === 'volleyball') {
    for (const t of [-1, 1]) out.push({ part: 'netpost', u: 0, v: t * (W + 1), r: 0.05, height: 2.55 });
  }
  return out;
}
