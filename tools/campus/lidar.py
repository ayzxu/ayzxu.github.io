#!/usr/bin/env python3
"""lidar — measures the campus's buildings against an aerial laser scan and
rebuilds their shapes from it.

OpenStreetMap draws good footprints but knows few heights, and a campus on a
hillside makes guessed heights go badly wrong: a building that is five storeys
on the Mall and eight on the ravine side can't be one number above the lowest
ground. So every building is measured against USGS 3DEP LiDAR (the 2019
western Pennsylvania flights, public on AWS as Entwine point tiles): the
roof's real elevation, the tiers it steps down in, which parts are pitched
(the red tile roofs) and where the footprint is really open sky (courtyards,
passages). Each footprint is cut into the tiers the laser saw, along the
building's own wall directions, so the outer walls stay exactly as mapped.

Buildings finished after the 2019 flights keep build-campus.mjs's heights.

  pip install "laspy[lazrs]" numpy scipy shapely rasterio
  python3 tools/campus/lidar.py fetch    # points → tools/campus/cache/lidar (gitignored)
  python3 tools/campus/lidar.py apply    # after build-campus.mjs: rewrites src/data/campus.json
  python3 tools/campus/lidar.py report   # how far each building is from the scan
  python3 tools/campus/tidy.py           # then: straighter lines between tiers
  python3 tools/campus/loggias.py        # then: the walkways under Purnell and the UC

The LiDAR is public domain (USGS). Elevations are NAVD88 metres, the same
datum as the AWS terrain tiles build-campus.mjs uses.
"""

import io
import json
import math
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'cache', 'lidar')
CAMPUS = os.path.join(HERE, '..', '..', 'src', 'data', 'campus.json')

# campus-area.mjs
SOUTH, WEST, NORTH, EAST = 40.4378, -79.9562, 40.4497, -79.9358
OLAT, OLON = 40.4432, -79.9428
M_LAT = 110_540.0
M_LON = 111_320.0 * math.cos(math.radians(OLAT))

DATASETS = ['PA_WesternPA_1_2019', 'PA_WesternPA_2_2019']
EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public'

# finished after the 2019 flights: the scan shows their sites, not them
NEWER = {
    'Highmark Center',
    'TCS Hall',
    'Richard King Mellon Hall of Sciences',
    'Forbes Beeler Apartments',
    'Fifth and Clyde Residence Hall',
}

# LAS classes: 2 ground, 7 low noise, 17 bridge deck, 18 high noise
GROUND, NOISE = 2, (7, 17, 18)

# --- fetch ------------------------------------------------------------------------


def get(url):
    err = None
    for _ in range(5):
        try:
            with urllib.request.urlopen(url, timeout=90) as r:
                return r.read()
        except Exception as e:  # flaky network: try again
            err = e
    raise err


def merc(lat, lon):
    R = 6378137.0
    return math.radians(lon) * R, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R


def fetch():
    import laspy

    X0, Y0 = merc(SOUTH, WEST)
    X1, Y1 = merc(NORTH, EAST)
    R = 6378137.0
    for ds in DATASETS:
        tiles = os.path.join(CACHE, 'tiles', ds)
        os.makedirs(tiles, exist_ok=True)
        meta = json.loads(get(f'{EPT}/{ds}/ept.json'))
        bx0, by0, _, bx1, _, _ = meta['bounds']

        def hits(key):
            d, x, y, _ = map(int, key.split('-'))
            s = (bx1 - bx0) / 2**d
            return bx0 + x * s < X1 and bx0 + (x + 1) * s > X0 and by0 + y * s < Y1 and by0 + (y + 1) * s > Y0

        nodes = []

        def walk(key):
            for k, n in json.loads(get(f'{EPT}/{ds}/ept-hierarchy/{key}.json')).items():
                if not hits(k):
                    continue
                if n == -1:
                    walk(k)
                elif n > 0:
                    nodes.append(k)

        walk('0-0-0-0')

        def load(key):
            out = os.path.join(tiles, key + '.npz')
            if os.path.exists(out):
                return
            las = laspy.read(io.BytesIO(get(f'{EPT}/{ds}/ept-data/{key}.laz')))
            x, y = np.asarray(las.x), np.asarray(las.y)
            keep = (x >= X0) & (x <= X1) & (y >= Y0) & (y <= Y1)
            lon = np.degrees(x[keep] / R)
            lat = np.degrees(2 * np.arctan(np.exp(y[keep] / R)) - math.pi / 2)
            np.savez(
                out,
                x=((lon - OLON) * M_LON).astype(np.float32),
                z=(-(lat - OLAT) * M_LAT).astype(np.float32),
                e=np.asarray(las.z)[keep].astype(np.float32),
                c=np.asarray(las.classification)[keep].astype(np.uint8),
                r=np.asarray(las.return_number)[keep].astype(np.uint8),
                n=np.asarray(las.number_of_returns)[keep].astype(np.uint8),
            )

        with ThreadPoolExecutor(12) as pool:
            list(pool.map(load, nodes))
        print(f'{ds}: {len(nodes)} tiles')

    parts = [np.load(os.path.join(CACHE, 'tiles', ds, f)) for ds in DATASETS for f in os.listdir(os.path.join(CACHE, 'tiles', ds))]
    pts = {k: np.concatenate([p[k] for p in parts]) for k in 'xzecrn'}
    keep = ~np.isin(pts['c'], NOISE)
    pts = {k: v[keep] for k, v in pts.items()}
    np.savez(os.path.join(CACHE, 'points.npz'), **pts)

    # the bare ground, on a 1 m grid: ground returns averaged, gaps (under
    # buildings) filled in from around them
    x0, z0 = math.floor(pts['x'].min()), math.floor(pts['z'].min())
    cols = int(math.ceil(pts['x'].max() - x0)) + 1
    rows = int(math.ceil(pts['z'].max() - z0)) + 1
    g = pts['c'] == GROUND
    idx = ((pts['z'][g] - z0).astype(np.int64)) * cols + (pts['x'][g] - x0).astype(np.int64)
    s = np.bincount(idx, pts['e'][g], rows * cols)
    n = np.bincount(idx, None, rows * cols)
    dtm = np.where(n > 0, s / np.maximum(n, 1), np.nan).reshape(rows, cols)
    from scipy import ndimage

    hole = np.isnan(dtm)
    near = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
    dtm = dtm[tuple(near)]
    dtm = ndimage.uniform_filter(dtm, 3)
    np.savez(os.path.join(CACHE, 'dtm.npz'), dtm=dtm.astype(np.float32), x0=x0, z0=z0)
    print(f'{len(pts["x"]):,} points; ground grid {cols} × {rows}')


# --- shared -----------------------------------------------------------------------


class Points:
    """The scan, filed in 16 m cells for quick lookups by box"""

    CELL = 16.0

    def __init__(self):
        p = np.load(os.path.join(CACHE, 'points.npz'))
        self.x, self.z, self.e, self.c, self.n = p['x'], p['z'], p['e'], p['c'], p['n']
        gx = np.floor(self.x / self.CELL).astype(np.int64)
        gz = np.floor(self.z / self.CELL).astype(np.int64)
        self.gx0, self.gz0 = gx.min(), gz.min()
        self.gcols = gx.max() - self.gx0 + 1
        key = (gz - self.gz0) * self.gcols + (gx - self.gx0)
        order = np.argsort(key, kind='stable')
        self.order = order
        self.keys = key[order]
        d = np.load(os.path.join(CACHE, 'dtm.npz'))
        self.dtm, self.dx0, self.dz0 = d['dtm'], float(d['x0']), float(d['z0'])

    def box(self, x0, z0, x1, z1):
        out = []
        for gz in range(int(math.floor(z0 / self.CELL)), int(math.floor(z1 / self.CELL)) + 1):
            a = (gz - self.gz0) * self.gcols + int(math.floor(x0 / self.CELL)) - self.gx0
            b = (gz - self.gz0) * self.gcols + int(math.floor(x1 / self.CELL)) - self.gx0
            lo, hi = np.searchsorted(self.keys, [a, b + 1])
            out.append(self.order[lo:hi])
        i = np.concatenate(out) if out else np.zeros(0, np.int64)
        m = (self.x[i] >= x0) & (self.x[i] <= x1) & (self.z[i] >= z0) & (self.z[i] <= z1)
        return i[m]

    def ground(self, x, z):
        r = np.clip(np.round(np.asarray(z) - self.dz0).astype(int), 0, self.dtm.shape[0] - 1)
        c = np.clip(np.round(np.asarray(x) - self.dx0).astype(int), 0, self.dtm.shape[1] - 1)
        return self.dtm[r, c]


class Terrain:
    """The model's own ground (world.ts groundAt), which buildings stand on"""

    def __init__(self, t):
        import base64

        self.t = t
        self.h = np.frombuffer(base64.b64decode(t['dm']), dtype=np.int16).astype(np.float64) / 10

    def at(self, x, z):
        t = self.t
        gx = min(t['cols'] - 1.001, max(0.0, (x - t['x0']) / t['cell']))
        gz = min(t['rows'] - 1.001, max(0.0, (z - t['z0']) / t['cell']))
        c, r = int(gx), int(gz)
        fx, fz = gx - c, gz - r
        i = r * t['cols'] + c
        a, b, d = self.h[i], self.h[i + 1], self.h[i + t['cols']]
        if fx + fz <= 1:
            return a + (b - a) * fx + (d - a) * fz
        e = self.h[i + t['cols'] + 1]
        return e + (d - e) * (1 - fx) + (b - e) * (1 - fz)


def ring_of(flat):
    return [(flat[i] / 10, flat[i + 1] / 10) for i in range(0, len(flat), 2)]


def flat_of(coords):
    out = []
    for x, z in coords:
        out += [round(x * 10), round(z * 10)]
    return out


# --- massing ----------------------------------------------------------------------

RES = 1.0  # grid cell, metres
STEP = 1.4  # a jump bigger than this between neighbouring cells is a wall between tiers
OPEN_MIN = 14.0  # open sky inside a footprint, m², before it counts as a courtyard or passage
MAX_TIERS = 9


def dominant_angle(coords):
    """The direction most of the walls run in, folded into [0, 90°)"""
    hist = np.zeros(90)
    for (ax, az), (bx, bz) in zip(coords, coords[1:] + coords[:1]):
        L = math.hypot(bx - ax, bz - az)
        if L < 0.5:
            continue
        a = math.degrees(math.atan2(bz - az, bx - ax)) % 90
        for k in range(-2, 3):  # a little smoothing
            hist[int(round(a + k)) % 90] += L * (1 - abs(k) / 3)
    return math.radians(float(np.argmax(hist)))


def largest_rect(m):
    """The biggest axis-aligned rectangle of True cells: (r0, c0, r1, c1)"""
    rows, cols = m.shape
    hgt = np.zeros(cols, np.int64)
    best, box = 0, None
    for r in range(rows):
        hgt = np.where(m[r], hgt + 1, 0)
        stack = []
        for c in range(cols + 1):
            hc = int(hgt[c]) if c < cols else 0
            start = c
            while stack and stack[-1][1] >= hc:
                s, hh = stack.pop()
                if hh * (c - s) > best:
                    best, box = hh * (c - s), (r - hh + 1, s, r + 1, c)
                start = s
            stack.append((start, hc))
    return box


def wings(m, most=14, cover=0.93, side=4):
    """A building's wings: rectangles inside its mask, each grown as far as the
    mask allows (through the others, so a cross is two long wings), until
    they cover it"""
    out, left, total = [], m.copy(), m.sum()
    while left.sum() > (1 - cover) * total and len(out) < most:
        box = largest_rect(left)
        if box is None:
            break
        r0, c0, r1, c1 = box
        if min(r1 - r0, c1 - c0) < side:
            break
        grew = True
        while grew:
            grew = False
            if r0 > 0 and m[r0 - 1, c0:c1].all():
                r0, grew = r0 - 1, True
            if r1 < m.shape[0] and m[r1, c0:c1].all():
                r1, grew = r1 + 1, True
            if c0 > 0 and m[r0:r1, c0 - 1].all():
                c0, grew = c0 - 1, True
            if c1 < m.shape[1] and m[r0:r1, c1].all():
                c1, grew = c1 + 1, True
        out.append((r0, c0, r1, c1))
        left[r0:r1, c0:c1] = False
    return out


def fit_roof(hs):
    """Least squares on one rectangle of roof: a hip, a gable along its length,
    or flat. Returns (error, kind, eave, slope) for the better pitched fit, and
    the flat fit's error."""
    nv, nu = hs.shape
    dv = np.abs(np.arange(nv) + 0.5 - nv / 2)[:, None] * np.ones((1, nu))
    du = np.abs(np.arange(nu) + 0.5 - nu / 2)[None, :] * np.ones((nv, 1))
    # the short way across is the slope; the long way the ridge
    if nu >= nv:
        short, long_, half_s, half_l = dv, du, nv / 2, nu / 2
    else:
        short, long_, half_s, half_l = du, dv, nu / 2, nv / 2
    best = None
    for kind, f in ((1, np.minimum(half_s - short, half_l - long_)), (2, half_s - short)):
        A = np.stack([np.ones(f.size), f.ravel()], 1)
        (e0, k), *_ = np.linalg.lstsq(A, hs.ravel(), rcond=None)
        err = float(np.sqrt(np.mean((A @ [e0, k] - hs.ravel()) ** 2)))
        if best is None or err < best[0]:
            best = (err, kind, float(e0), float(k))
    return best, float(hs.std()), half_s


def sections(hs, along_u):
    """Where a long wing is really a row of roofs (Baker Hall's pavilions):
    split it at the dips in its ridge line"""
    prof = np.percentile(hs, 85, axis=0 if along_u else 1)
    if len(prof) < 12:
        return [(0, len(prof))]
    sm = np.convolve(prof, np.ones(3) / 3, mode='same')
    sm[0], sm[-1] = prof[0], prof[-1]
    cuts = []
    for i in range(4, len(sm) - 4):
        if sm[i] <= sm[i - 1] and sm[i] <= sm[i + 1]:
            left, right = sm[:i].max(), sm[i + 1:].max()
            if min(left, right) - sm[i] > 1.2 and (not cuts or i - cuts[-1] >= 4):
                cuts.append(i)
    # and where it steps up or down a storey
    for i in range(3, len(prof) - 3):
        if abs(np.median(prof[i:i + 3]) - np.median(prof[i - 3:i])) > 2.0 and all(abs(i - c) >= 4 for c in cuts):
            cuts.append(i)
    cuts.sort()
    edges = [0, *cuts, len(prof)]
    return [(a, b) for a, b in zip(edges, edges[1:]) if b - a >= 3]


def pitched_roofs(m, h):
    """Fit each wing of a tier (each section of a long wing) with a hipped
    roof, a gable along its length, or a flat one, by least squares on the
    scan. If pitched roofs cover most of the tier, return their shared eave
    and each roof's own eave and ridge."""
    if m.sum() < 40:
        return None
    fits, pitched_area = [], 0
    for r0, c0, r1, c1 in wings(m):
        hs_all = h[r0:r1, c0:c1]
        along_u = (c1 - c0) >= (r1 - r0)
        for a, b in sections(hs_all, along_u):
            box = (c0 + a, r0, c0 + b, r1) if along_u else (c0, r0 + a, c1, r0 + b)
            hs = h[box[1]:box[3], box[0]:box[2]]
            (err, kind, e0, k), flat_err, half_s = fit_roof(hs)
            rise = k * half_s
            if err < 0.8 * flat_err and 0.2 < k < 1.8 and rise > 1.2:
                fits.append({'type': kind, 'box': box, 'eave': e0, 'ridge': e0 + rise, 'area': hs.size})
                pitched_area += hs.size
            else:
                fits.append({'type': 0, 'box': box, 'ridge': float(np.percentile(hs, 85)), 'area': hs.size})
    pitched = [f for f in fits if f['type']]
    if not pitched or pitched_area < 0.3 * m.sum():
        return None
    w = np.array([f['area'] for f in pitched], float)
    order = np.argsort([f['eave'] for f in pitched])
    cum = np.cumsum(w[order])
    eave = pitched[order[np.searchsorted(cum, cum[-1] / 2)]]['eave']
    # flat sections no higher than the eaves are just the top of the walls
    fits = [f for f in fits if f['type'] or f['ridge'] > eave + 0.8]
    for f in fits:
        f.setdefault('eave', eave)
    return {'eave': eave, 'rects': fits}


def snap_rect(box, polys, u0, v0):
    """A wing's sides moved onto the walls they were traced from (the grid
    only knows them to a metre)"""
    c0, r0, c1, r1 = box
    ua, ub = u0 + c0 * RES, u0 + c1 * RES
    va, vb = v0 + r0 * RES, v0 + r1 * RES
    edges = []
    for g in polys:
        if g is None:
            continue
        for poly in getattr(g, 'geoms', [g]):
            for ring in [poly.exterior, *poly.interiors]:
                cs = list(ring.coords)
                edges += list(zip(cs, cs[1:]))

    def snap(val, along_u, lo, hi):
        best, bd = val, 1.01
        for (pa, qa), (pb, qb) in edges:
            # a side at u = val runs along v: look for walls that do too
            a0, a1 = (pa, pb) if along_u else (qa, qb)  # the coordinate across
            b0, b1 = (qa, qb) if along_u else (pa, pb)  # the coordinate along
            if abs(a1 - a0) > 0.15 * abs(b1 - b0) + 0.05:
                continue
            overlap = min(max(b0, b1), hi) - max(min(b0, b1), lo)
            if overlap < 0.3 * (hi - lo):
                continue
            d = abs((a0 + a1) / 2 - val)
            if d < bd:
                best, bd = (a0 + a1) / 2, d
        return best

    return snap(ua, True, va, vb), snap(va, False, ua, ub), snap(ub, True, va, vb), snap(vb, False, ua, ub)


def massing(b, pts, terrain, base):
    """Cut one building into the tiers the scan saw. Returns (pieces, info) or
    (None, info) to leave it as it is."""
    from rasterio import features
    from rasterio.transform import Affine
    from scipy import ndimage
    from shapely import affinity, coverage_simplify
    from shapely.geometry import Point, Polygon, shape
    from shapely.geometry.polygon import orient
    from shapely.ops import unary_union

    info = {'n': b.get('n', ''), 'old_top': base + b['y'] + b['h']}
    outer = ring_of(b['p'])
    holes = [ring_of(q) for q in b.get('q', [])]
    F = Polygon(outer, holes).buffer(0)
    if F.is_empty or F.area < 20:
        return None, info
    th = dominant_angle(outer)
    c, s = math.cos(th), math.sin(th)
    to_uv = [c, s, -s, c, 0, 0]
    to_xz = [c, -s, s, c, 0, 0]
    Fr = affinity.affine_transform(F, to_uv)
    u0, v0, u1, v1 = Fr.bounds
    u0, v0 = math.floor(u0) - 1, math.floor(v0) - 1
    cols, rows = int(math.ceil(u1 - u0)) + 2, int(math.ceil(v1 - v0)) + 2
    T = Affine(RES, 0, u0, 0, RES, v0)
    inside = features.rasterize([(Fr, 1)], out_shape=(rows, cols), transform=T, fill=0).astype(bool)
    if inside.sum() < 12:
        return None, info

    x0, z0, x1, z1 = F.bounds
    i = pts.box(x0 - 2, z0 - 2, x1 + 2, z1 + 2)
    x, z, e, cl, nr = pts.x[i], pts.z[i], pts.e[i], pts.c[i], pts.n[i]
    u, v = x * c + z * s, -x * s + z * c
    iu = np.floor((u - u0) / RES).astype(np.int64)
    iv = np.floor((v - v0) / RES).astype(np.int64)
    ok = (iu >= 0) & (iu < cols) & (iv >= 0) & (iv < rows)
    iu, iv, e, cl, nr = iu[ok], iv[ok], e[ok], cl[ok], nr[ok]
    key = iv * cols + iu
    N = rows * cols
    total = np.bincount(key, None, N)
    ground_n = np.bincount(key[cl == GROUND], None, N)
    single = (nr == 1) & (cl != GROUND)
    single_n = np.bincount(key[single], None, N)

    # roof: the median single return in each cell (trees give several returns)
    roof = np.full(N, np.nan)
    ks, es = key[single], e[single]
    o = np.lexsort((es, ks))
    ks, es = ks[o], es[o]
    uk, start, cnt = np.unique(ks, return_index=True, return_counts=True)
    roof[uk] = es[start + cnt // 2]
    roof = roof.reshape(rows, cols)
    total, ground_n, single_n = total.reshape(rows, cols), ground_n.reshape(rows, cols), single_n.reshape(rows, cols)

    # the ground under each cell, from the scan
    cu = u0 + (np.arange(cols) + 0.5) * RES
    cv = v0 + (np.arange(rows) + 0.5) * RES
    CU, CV = np.meshgrid(cu, cv)
    gnd = pts.ground(CU * c - CV * s, CU * s + CV * c)

    open_ = inside & (total > 0) & ((ground_n > 0.5 * total) | (np.nan_to_num(roof, nan=1e9) - gnd < 2.0))
    open_ = ndimage.binary_opening(open_, iterations=1)
    tree = (total > 0) & (single_n < 0.4 * total)
    valid = inside & ~open_ & ~tree & ~np.isnan(roof)
    if valid.sum() < 0.3 * inside.sum():
        info['skip'] = 'trees over it' if (tree & inside).sum() > 0.4 * inside.sum() else 'not in the scan'
        return None, info
    if open_.sum() > 0.35 * inside.sum():
        info['skip'] = 'mostly open ground in the scan (built since, or demolished)'
        return None, info

    # fill trees and gaps from the nearest roof seen, then take out the
    # chimneys, vents and noise
    near = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    h = roof[tuple(near)]
    h = ndimage.median_filter(h, size=3)
    solid = inside & ~open_
    # small open patches are just noise on a roof
    lab, n = ndimage.label(open_ & inside)
    for k in range(1, n + 1):
        if (lab == k).sum() * RES * RES < OPEN_MIN:
            solid |= lab == k

    # tiers: neighbouring cells with no wall between them
    label = -np.ones((rows, cols), np.int64)
    parent = {}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    idx = np.flatnonzero(solid.ravel())
    for a in idx:
        parent[a] = a
    hv = h.ravel()
    sv = solid.ravel()
    for a in idx:
        for bb in (a + 1, a + cols):
            if bb < N and sv[bb] and (bb % cols != 0 or bb == a + cols) and abs(hv[a] - hv[bb]) < STEP:
                ra, rb = find(a), find(bb)
                if ra != rb:
                    parent[rb] = ra
    flat_label = label.ravel()
    roots = {}
    for a in idx:
        r = find(a)
        flat_label[a] = roots.setdefault(r, len(roots))
    label = flat_label.reshape(rows, cols)

    # merge slivers and bumps into the neighbour they share most wall with
    min_area = max(25.0, 0.025 * solid.sum())
    while True:
        ids, area = np.unique(label[label >= 0], return_counts=True)
        if len(ids) <= 1:
            break
        small = [(a, k) for k, a in zip(ids, area) if a < min_area]
        if not small and len(ids) <= MAX_TIERS:
            break
        a, k = min(small) if small else min(zip(area, ids))
        m = label == k
        ring = ndimage.binary_dilation(m) & ~m & (label >= 0)
        if not ring.any():
            label[m] = -1  # an island on its own: drop it into the open
            continue
        nb, shared = np.unique(label[ring], return_counts=True)
        mean_h = h[m].mean()
        best = max(zip(nb, shared), key=lambda t: t[1] - 4 * abs(h[label == t[0]].mean() - mean_h))
        label[m] = best[0]

    # strips a cell or two wide (parapets, eaves seen edge-on) belong to the
    # tier beside them
    core = np.zeros_like(solid)
    for k in np.unique(label[label >= 0]):
        core |= ndimage.binary_opening(label == k, iterations=1)
    thin = (label >= 0) & ~core
    if thin.any() and core.any():
        near = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
        label[thin] = label[tuple(near)][thin]

    tiers = []
    for k in np.unique(label[label >= 0]):
        m = label == k
        hs = h[m]
        p85 = float(np.percentile(hs, 85))
        tier = {'k': int(k), 'area': float(m.sum()), 'top': p85}
        roofs = pitched_roofs(m, h)
        if roofs:
            tier.update(pitched=True, eave=roofs['eave'], top=max(r['ridge'] for r in roofs['rects']), rects=roofs['rects'])
        tiers.append(tier)

    # trace the tiers (and real open courtyards) as polygons along the walls'
    # own directions, simplify them as one coverage so shared edges stay
    # shared, and cut them out of the mapped footprint
    shapes = {}
    grid = np.where(label >= 0, label, -2)
    lab, n = ndimage.label(inside & ~solid)
    for k in range(1, n + 1):
        grid[lab == k] = -3 - k
    for geom, val in features.shapes(grid.astype(np.int32), mask=inside, transform=T, connectivity=4):
        shapes.setdefault(int(val), []).append(shape(geom))
    keys = sorted(shapes)
    cover = [unary_union(shapes[k]) for k in keys]
    cover = list(coverage_simplify(cover, 0.75))
    cover_of = dict(zip(keys, cover))
    pieces = {}
    for k, g in zip(keys, cover):
        g = affinity.affine_transform(g, to_xz).buffer(0).intersection(F)
        if not g.is_empty:
            pieces[k] = g
    # whatever the grid missed along the walls goes to the tier beside it
    tiers_by_k = {t['k']: t for t in tiers}
    covered = unary_union(list(pieces.values())) if pieces else Polygon()
    rest = F.difference(covered)
    for part in getattr(rest, 'geoms', [rest]):
        if part.is_empty or part.area < 0.01:
            continue
        best, blen = None, 0.0
        for k, g in pieces.items():
            if k not in tiers_by_k:
                continue
            L = part.buffer(0.05).intersection(g).area
            if L > blen:
                best, blen = k, L
        if best is not None:
            pieces[best] = pieces[best].union(part)
    open_area = sum(g.area for k, g in pieces.items() if k <= -3)
    info['open'] = open_area

    out = []
    for t in tiers:
        g = pieces.get(t['k'])
        if g is None or g.is_empty:
            continue
        g = g.buffer(0.02, join_style='mitre').buffer(-0.02, join_style='mitre')  # heal hairlines
        for poly in getattr(g, 'geoms', [g]):
            if not isinstance(poly, Polygon) or poly.area < 6:
                continue
            poly = orient(poly.simplify(0.15), 1.0)
            ext = list(poly.exterior.coords)[:-1]
            if len(ext) < 3:
                continue
            ys = [terrain.at(px, pz) for px, pz in ext]
            y = min(ys)
            # the scan's ground and the model's differ by a metre here and
            # there: keep the height above the ground the scan saw
            shift = float(np.median([terrain.at(px, pz) + base - pts.ground(px, pz) for px, pz in ext]))
            piece = {
                'h': round(t['top'] + shift - base - y, 1),
                'y': round(y, 1),
                's': b['s'],
                'p': flat_of(ext),
            }
            holes_ = [list(r.coords)[:-1] for r in poly.interiors]
            holes_ = [hh for hh in holes_ if len(hh) >= 3]
            if holes_:
                piece['q'] = [flat_of(hh) for hh in holes_]
            if piece['h'] < 2.5:
                continue
            if t.get('pitched'):
                rects = []
                for r in t['rects']:
                    (ua, va, ub, vb) = snap_rect(r['box'], [Fr, cover_of.get(t['k'])], u0, v0)
                    corners = [(ua, va), (ub, va), (ub, vb), (ua, vb)]
                    xz = [(cu_ * c - cv_ * s, cu_ * s + cv_ * c) for cu_, cv_ in corners]
                    mid = (sum(p[0] for p in xz) / 4, sum(p[1] for p in xz) / 4)
                    if not poly.buffer(0.5).contains(Point(mid)):
                        continue
                    ridge = round(r['ridge'] + shift - base - y, 1)
                    own = max(round(r['eave'] + shift - base - y, 1), round(t['eave'] + shift - base - y, 1))
                    rects.append([r['type']] + flat_of(xz) + [round(own * 10), round(ridge * 10)])
                eave = round(t['eave'] + shift - base - y, 1)
                if rects and eave > 2.0:
                    piece['e'] = eave
                    piece['r'] = rects
                    piece['h'] = max(r[-1] for r in rects) / 10
            if b.get('n'):
                piece['n'] = b['n']
            piece['_area'] = poly.area
            out.append(piece)
    if not out:
        return None, info
    out.sort(key=lambda p: -p['_area'])
    if b.get('t'):
        out[0]['t'] = b['t']
    for p in out:
        del p['_area']
    info['new_top'] = max(base + p['y'] + p['h'] for p in out)
    info['tiers'] = len(out)
    info['pitched'] = sum(1 for p in out if 'e' in p)
    return out, info


def apply(report_only=False):
    camp = json.load(open(CAMPUS))
    if camp['meta'].get('lidar') and not report_only:
        sys.exit('campus.json already has the LiDAR applied: run build-campus.mjs first')
    pts = Points()
    terrain = Terrain(camp['terrain'])
    base = camp['terrain']['base']
    out, rows = [], []
    for b in camp['buildings']:
        if b.get('m') or b.get('n') in NEWER:
            out.append(b)
            continue
        pieces, info = massing(b, pts, terrain, base)
        if pieces:
            out += pieces
        else:
            out.append(b)
        rows.append(info)
    if report_only:
        return rows
    camp['buildings'] = out
    camp['meta']['lidar'] = 'USGS 3DEP LiDAR (2019)'
    camp['meta']['credit'] = camp['meta']['credit'] + ' · Building heights: USGS 3DEP LiDAR'
    txt = json.dumps(camp, separators=(',', ':'))
    open(CAMPUS, 'w').write(txt)
    print(f'campus.json: {len(out)} building pieces ({len(txt) / 1024:.0f} KB)')
    return rows


def report(rows):
    rows = [r for r in rows if r['n'] and 'new_top' in r]
    rows.sort(key=lambda r: -abs(r['new_top'] - r['old_top']))
    print(f"{'building':44s} {'model roof':>10s} {'scan roof':>9s} {'off by':>7s} {'tiers':>5s}")
    for r in rows:
        print(f"{r['n'][:44]:44s} {r['old_top']:10.1f} {r['new_top']:9.1f} {r['old_top'] - r['new_top']:+7.1f} {r['tiers']:5d}"
              + (f"  ({r['pitched']} pitched)" if r['pitched'] else '') + (f"  open {r['open']:.0f} m²" if r.get('open', 0) > 1 else ''))


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'fetch':
        fetch()
    elif cmd == 'apply':
        report(apply())
    elif cmd == 'report':
        report(apply(report_only=True))
    else:
        sys.exit(__doc__)
