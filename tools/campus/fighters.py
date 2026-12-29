#!/usr/bin/env python3
"""fighters — the two bodies fight night is fought in (src/windows/campus/octagon*.ts), from MakeHuman's open assets (all CC0).

The campus's people (people.py) have only as much body as shows round their clothes. Somebody stripped to fight is one skin from the
neck to the toes, with a shoulder that's really a shoulder, so these are baked from the whole of it:

  * MakeHuman's own muscled body (its proxy of some 13,000 corners), on a frame with more muscle to it than the campus's have. The head
    stays the campus's: it's you, and you've a face already, and any of the campus's hair has to fit;
  * no hands (they're in gloves, octagonGloves.ts), nor whatever's under the trunks;
  * the trunks, and a woman's top, cut out of the suit MakeHuman fits its clothes with, and let out from it: loose at the hem;
  * the joints the campus poses, and one more: the hips turn on their own, for the waist to twist between them and the chest.

The skin goes on the same picture as everybody's (public/campus/people.webp), by the same places on it.

Output: public/campus/fighters.bin.gz, in people.py's own format and packed the same way.

    pip install numpy scipy pillow fast-simplification
    python3 tools/campus/fighters.py
"""

import os
import subprocess
import sys

import numpy as np
from scipy.spatial import cKDTree

import people as P

SYS = P.SYS
HIPS = 16  # (the joint past the campus's fourteen: its numbers go after the colours, humans.ts)

#          proxy, muscle/weight blend [(target, share)], hair, eyebrows, trunks (hem, waist: up from the floor as parts of the hip's height)
BUILDS = {
    'male': {
        'proxy': f'{SYS}/proxymeshes/male_muscle_13290',
        'blend': [('maxmuscle', 'averageweight', 0.55), ('maxmuscle', 'minweight', 0.45)],
        'heavy': [('maxmuscle', 'maxweight', 0.6), ('maxmuscle', 'averageweight', 0.4)],
        'hair': f'{SYS}/hair/short02', 'brows': 'eyebrow001', 'trunks': (0.735, 1.085), 'top': None, 'trained': 1.0,
    },
    'female': {
        'proxy': f'{SYS}/proxymeshes/female_muscle_13442',
        'blend': [('maxmuscle', 'averageweight', 0.5), ('averagemuscle', 'averageweight', 0.1), ('maxmuscle', 'minweight', 0.4)],
        'heavy': [('maxmuscle', 'maxweight', 0.45), ('maxmuscle', 'averageweight', 0.55)],
        'hair': f'{SYS}/hair/ponytail01', 'brows': 'eyebrow006', 'trunks': (0.70, 1.09), 'top': (0.36, 0.86), 'trained': 0.55,
    },
}


def smooth(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def shaped(base, sex, blend, keep):
    """The body so built, with the campus's own head on it (`keep`: how much of each corner's the head's)"""
    plain = base.body(sex)
    co = sum(base.body(sex, w, m) * k for m, w, k in blend) / sum(k for *_, k in blend)
    return plain * keep[:, None] + co * (1 - keep[:, None])


def joined(tris, n):
    """Each corner's neighbours, as a matrix that averages them"""
    from scipy.sparse import coo_matrix, diags
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0)
    m = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    return diags(1 / np.maximum(m.sum(1).A1 if hasattr(m.sum(1), 'A1') else np.asarray(m.sum(1)).ravel(), 1)) @ m


def eased(W, tris, times=6):
    """What each corner goes with, evened out with those round it: the arm runs into the chest with no steps in it for a raised arm to tear at"""
    mean = joined(tris, len(W))
    for _ in range(times):
        W = 0.5 * W + 0.5 * (mean @ W)
    return W / W.sum(1, keepdims=True)


def hollows(pos, nrm, tris):
    """How far each corner's in from those round it (a groove between two muscles) or out (the top of one), near by and further off, −1 … 1:
    a little of their own light and shade, that a lamp straight at them would take away"""
    mean = joined(tris, len(pos))
    out = np.zeros(len(pos))
    p = pos.copy()
    for k in range(1, 15):
        p = mean @ p
        if k in (3, 7, 14):
            d = ((p - pos) * nrm).sum(1)
            out += np.clip(d / (0.0009 * k ** 0.6), -1, 1) / 3
    for _ in range(2):
        out = 0.5 * out + 0.5 * (mean @ out)
    return np.clip(out, -1, 1)


def quads(faces, want):
    out = []
    for f, g in zip(faces, want):
        if g:
            out += [(f[0][0], f[i][0], f[i + 1][0]) for i in range(1, len(f) - 1)]
    return np.array(out)


def clip(pos, tris, attrs, y, above):
    """Cut a mesh off level at a height: whatever's the wrong side goes, and what's across it is cut there"""
    side = (pos[:, 1] - y) * (1 if above else -1)
    pos, attrs, out, cut = list(pos), [list(a) for a in attrs], [], {}

    def at(i, j):
        k = (min(i, j), max(i, j))
        if k not in cut:
            t = side[i] / (side[i] - side[j])
            cut[k] = len(pos)
            pos.append(pos[i] + (pos[j] - pos[i]) * t)
            for a in attrs:
                a.append(a[i] + (a[j] - a[i]) * t)
        return cut[k]

    for t in tris:
        inn = [side[i] >= 0 for i in t]
        if all(inn):
            out.append(tuple(t))
        elif any(inn):
            poly = []
            for a in range(3):
                i, j = t[a], t[(a + 1) % 3]
                if inn[a]:
                    poly.append(i)
                if inn[a] != inn[(a + 1) % 3]:
                    poly.append(at(i, j))
            out += [(poly[0], poly[k], poly[k + 1]) for k in range(1, len(poly) - 1)]
    return np.array(pos), np.array(out), [np.array(a) for a in attrs], sorted(cut.values())


def weld(tris):
    used, t = np.unique(tris, return_inverse=True)
    return used, t.reshape(-1, 3)


def waisted(W, y, hip_y, chest_y):
    """What goes with the body goes with the hips, lower down, and with the chest, higher up, and with some of each between"""
    k = 1 - smooth(hip_y + 0.02, chest_y - 0.14, y)
    body = W[:, 0].copy()
    W[:, 0] = body * (1 - k)
    return np.concatenate([W, (body * k)[:, None]], 1)


def trained(pos, body, hip, sh, J, much, lo, hi):
    """Somebody who does this for a living: more to the arms and the neck, and what muscle there is standing out further from what's round it"""
    mean = joined(body.tri_v, len(pos))
    arm = smooth(0.4, 0.95, body.W[:, 8:12].sum(1)) * smooth(J['hand.L'][1] + 0.01, J['hand.L'][1] + 0.12, pos[:, 1])
    s = np.where(pos[:, 0] >= 0, 1, -1)
    out = pos.copy()
    big = 1 + 0.13 * much * arm
    out[:, 0] = s * sh[0] + (pos[:, 0] - s * sh[0]) * big
    out[:, 2] = sh[2] + (pos[:, 2] - sh[2]) * big
    head = body.W[:, 1]
    neck = smooth(sh[1] - 0.02, sh[1] + 0.06, pos[:, 1]) * (1 - smooth(J['head'][1] + 0.0, J['head'][1] + 0.045, pos[:, 1])) * (np.abs(pos[:, 0]) < 0.1)
    thick = 1 + 0.09 * much * neck
    out[:, 0] *= thick
    out[:, 2] = J['head'][2] + (out[:, 2] - J['head'][2]) * thick
    # (what stands out stands out more: not on the face, the feet or the hands)
    p = out.copy()
    for _ in range(9):
        p = mean @ p
    # (nor under the trunks, or it'd be out through them)
    k = (1 - smooth(0.1, 0.6, head)) * (1 - 0.9 * smooth(lo - 0.12, lo - 0.02, pos[:, 1]) * (1 - smooth(hi + 0.01, hi + 0.06, pos[:, 1]))) * smooth(0.14, 0.24, pos[:, 1]) * (1 - smooth(0.2, 0.6, body.W[:, 12:].sum(1)))
    more = np.clip(out - p, -0.012, 0.012) * (0.95 * much * k)[:, None]
    for _ in range(2):
        more = 0.5 * more + 0.5 * (mean @ more)
    return out + more


def outside(pos, body, nrm, by):
    """Cloth, nowhere nearer the skin than that (m): out from the nearest of it"""
    tree = cKDTree(body)
    for _ in range(3):
        d, near = tree.query(pos, k=6)
        out = ((pos[:, None] - body[near]) * nrm[near]).sum(2).min(1)
        n = nrm[near].mean(1)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        pos = pos + n * np.clip(by - out, 0, 0.03)[:, None]
    return pos


def cloth(base, bodies, rest, origin, faces, lo, hi, kind, hip, under):
    """Trunks or a top, out of the suit round the body between two heights (m, at rest)"""
    used, tris = weld(faces)
    co = bodies['avg'][used]
    n = P.vertex_normals(co, tris)
    pos, nrm = P.skin(rest, co, base.W[used], n)
    heavy = P.skin(rest, bodies['heavy'][used], base.W[used])[0] - pos
    pos = (pos - origin) * P.UNIT
    heavy = heavy * P.UNIT
    W = base.W[used]
    # (the trunk of them, and the legs: never the arms, hung down beside them)
    arm = W[:, 8:].sum(1) > 0.35
    tris = tris[~arm[tris].any(1)]
    pos, tris, (nrm, heavy, W), low = clip(pos, tris, [nrm, heavy, W], lo, True)
    pos, tris, (nrm, heavy, W), top = clip(pos, tris, [nrm, heavy, W], hi, False)
    used, tris = weld(tris)
    pos, nrm, heavy, W = pos[used], nrm[used], heavy[used], W[used]
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
    y = pos[:, 1]
    if kind == 'trunks':
        # off the skin a little all over, and further out the nearer the hem, round the middle of each leg
        s = np.sign(pos[:, 0]) + (pos[:, 0] == 0)
        k = 1 - smooth(lo, lo + 0.2, y)
        out = pos.copy()
        flat = np.stack([pos[:, 0] - s * hip[0], np.zeros(len(pos)), pos[:, 2] - 0.005], 1)
        flat /= np.linalg.norm(flat, axis=1, keepdims=True) + 1e-9
        # (and the band of them pulled in tight)
        out += nrm * (0.0095 - 0.0075 * smooth(hi - 0.05, hi - 0.015, y))[:, None] + flat * (0.021 * k)[:, None]
        # (the two legs of them never through each other)
        out[:, 0] = np.where(np.abs(pos[:, 0]) < 0.004, pos[:, 0], s * np.maximum(np.abs(out[:, 0]), np.minimum(np.abs(pos[:, 0]), 0.004)))
        pos = outside(out, *under, 0.0075 - 0.0028 * smooth(hi - 0.05, hi - 0.015, y))
    else:
        pos = outside(pos + nrm * 0.0045, *under, 0.004)
    return pos, P.vertex_normals(pos, tris), heavy, W, tris


def build(base, sex, tile, eyes_tile, donors):
    B = BUILDS[sex]
    keep = smooth(0.35, 0.95, base.W[:, P.D['head']])
    bodies = {'avg': shaped(base, sex, B['blend'], keep), 'heavy': shaped(base, sex, B['heavy'], keep)}
    rest = P.rest_pose(base, bodies['avg'])
    root = P.CACHE
    body = P.Piece(base, os.path.join(root, B['proxy']), 'skin', bodies, rest)
    eyes = P.Piece(base, os.path.join(root, P.EYES), 'eyes', bodies, rest)
    hair = P.Piece(base, os.path.join(root, B['hair']), 'hair', bodies, rest)
    brow = P.Piece(base, os.path.join(root, f'{SYS}/eyebrows/{B["brows"]}'), 'brows', bodies, rest)

    hipL, hipR = rest['thigh.L'][2], rest['thigh.R'][2]
    origin = np.array([(hipL[0] + hipR[0]) / 2, body.pos[:, 1].min(), (hipL[2] + hipR[2]) / 2])
    J = {k: (v[2] - origin) * P.UNIT for k, v in rest.items()}
    hip, sh = J['thigh.L'], J['upper.L']
    lo, hi = [hip[1] * k for k in B['trunks']]

    body.pos = origin + trained((body.pos - origin) * P.UNIT, body, hip, sh, J, B['trained'], lo, hi) / P.UNIT
    body.nrm = P.vertex_normals(body.pos, body.tri_v)
    pos = (body.pos - origin) * P.UNIT
    hand = body.W[:, 12:].sum(1)
    wrist = J['hand.L'][1]
    # no hands, and nothing where it's covered (a little way in from the edges of what covers it)
    gone = (hand > 0.5) & (pos[:, 1] < wrist - 0.03)
    trunk = body.W[:, 8:].sum(1) < 0.35
    gone |= trunk & (pos[:, 1] > lo + 0.022) & (pos[:, 1] < hi - 0.003)
    # (not the arms, hung down beside it: they're nothing to do with where the cloth goes)
    skin = (pos[trunk], body.nrm[trunk])
    faces = quads(base.faces, [g == 'helper-tights' for g in base.groups])
    clothes = [('bottom', cloth(base, bodies, rest, origin, faces, lo, hi, 'trunks', hip, skin))]
    if B['top']:
        a, b = [hip[1] + (sh[1] - hip[1]) * k for k in B['top']]
        clothes.append(('top', cloth(base, bodies, rest, origin, faces, a, b, 'top', hip, skin)))
        gone |= trunk & (pos[:, 1] > a + 0.02) & (pos[:, 1] < b - 0.02)
    kept = ~gone[body.tri_v].all(1)
    # (the side of the chest, under the arm, stays where it is as that goes up: it was drawn out after it like a wing)
    arm = body.W[:, 8:].sum(1)
    low = np.where(arm < 0.55, 1 - smooth(sh[1] - 0.15, sh[1] - 0.075, pos[:, 1]), 0)
    body.W[:, 0] += (body.W[:, 8:] * low[:, None]).sum(1)
    body.W[:, 8:] *= (1 - low)[:, None]
    body.W = eased(body.W, body.tri_v)
    # (and round the top of the shoulder it's eased a good deal more: as an arm goes up, all of that goes some of the way with it)
    s = np.where(pos[:, 0] >= 0, 1, -1)
    from_joint = np.linalg.norm(pos - np.stack([s * (sh[0] - 0.02), np.full(len(pos), sh[1] + 0.02), np.full(len(pos), sh[2])], 1), axis=1)
    top = smooth(sh[1] - 0.07, sh[1], pos[:, 1])
    for times, near in ((14, np.exp(-(from_joint / 0.12) ** 2)), (30, np.exp(-(from_joint / 0.13) ** 2) * top)):
        body.W = body.W * (1 - near[:, None]) + eased(body.W, body.tri_v, times) * near[:, None]
    # (kept in what part it's of, for want of anywhere else: 100 and up is skin, octagonSkin.ts takes it out again)
    # (less of it in the fold at the front of the shoulder, which opens as the arm comes up: it was a smudge there)
    fold = np.linalg.norm(pos - np.stack([s * (sh[0] - 0.045), np.full(len(pos), sh[1] - 0.045), np.full(len(pos), sh[2] + 0.05)], 1), axis=1)
    shade = np.round(120 + 20 * hollows(pos, body.nrm, body.tri_v) * (1 - 0.8 * np.exp(-(fold / 0.07) ** 2))).astype(int)
    print(sex, 'body', len(body.pos), 'corners,', len(body.tri_v), 'triangles, keeping', int(kept.sum()))

    out = {k: [] for k in ('P', 'N', 'UV', 'W', 'PT', 'H')}
    tris, double = [], []
    start = 0

    def add(pos, nrm, uv, W, part, heavy, t, both):
        nonlocal start
        for k, v in zip(('P', 'N', 'UV', 'W', 'PT', 'H'), (pos, nrm, uv, W, np.full(len(pos), P.PART[part]) if isinstance(part, str) else part, heavy)):
            out[k].append(v)
        tris.append(t + start)
        double.append(np.full(len(t), both))
        start += len(pos)

    def piece(pc, part, where, both, keep=None, marks=None):
        tv, tt = (pc.tri_v, pc.tri_t) if keep is None else (pc.tri_v[keep], pc.tri_t[keep])
        pair, t = np.unique(np.stack([tv.reshape(-1), tt.reshape(-1)], 1), axis=0, return_inverse=True)
        v, u = pair[:, 0], pair[:, 1]
        uv = P.Atlas.remap(pc.vt[u], where)
        add((pc.pos[v] - origin) * P.UNIT, pc.nrm[v], uv, pc.W[v], part if marks is None else marks[v], pc.heavy[v] * P.UNIT, t.reshape(-1, 3), both)

    piece(body, 'skin', tile, False, kept, shade)
    piece(eyes, 'orig', eyes_tile, False)
    piece(hair, 'hair', donors['hair'], True)
    piece(brow, 'hair', donors['brows'], True)
    # (cloth's plain: all of it at the one spot on the picture; it's coloured by where on it it is)
    for part, (p, n, h, w, t) in clothes:
        add(p, n, np.full((len(p), 2), 0.5) * 0 + donors['plain'], w, part, h, t, True)

    pos, nrm, uv, W, part, heavy = (np.concatenate(out[k]) for k in ('P', 'N', 'UV', 'W', 'PT', 'H'))
    tris, double = np.concatenate(tris), np.concatenate(double)
    # (the wrist goes with the forearm: whatever's done to a hand to close it's nothing to do with it)
    W[:, 10:12] += W[:, 12:14]
    W[:, 12:14] = 0
    W = waisted(W / W.sum(1, keepdims=True), pos[:, 1], hip[1], sh[1])
    order = np.argsort(-W, 1)[:, :4]
    w4 = np.take_along_axis(W, order, 1)
    w4 /= w4.sum(1, keepdims=True)
    joints = np.array(list(range(14)) + [HIPS])[order]
    skeleton = {
        'hip': hip.tolist(), 'thigh': float(hip[1] - J['shin.L'][1]), 'shin': float(J['shin.L'][1] - J['foot.L'][1]),
        'shoulder': sh.tolist(), 'upper': float(sh[1] - J['fore.L'][1]), 'fore': float(J['fore.L'][1] - wrist),
        'neck': J['head'].tolist(), 'height': float(pos[:, 1].max()), 'back': float(pos[(np.abs(pos[:, 0]) < 0.1) & (np.abs(pos[:, 1] - sh[1] + 0.2) < 0.08), 2].min()),
    }
    print('  ', len(pos), 'corners', len(tris), 'triangles; trunks', round(lo, 3), 'to', round(hi, 3), {k: (np.round(v, 3).tolist() if isinstance(v, list) else round(v, 3)) for k, v in skeleton.items()})
    return {'name': 'fighter', 'sex': sex, 'skeleton': skeleton, 'lods': [P.pack(pos, nrm, uv, joints, w4, part, heavy, tris, double, turn=False)]}


def places(base):
    """Where on everybody's picture each thing is: people.py puts them in the one order, so by going through it again"""
    atlas = P.Atlas()
    atlas.add_to = None
    for o in P.OUTFITS:
        P.build(base, atlas, *o)
    return atlas


def main():
    P.fetch()
    base = P.Base()
    P.LODS = [1.0]
    atlas = places(base)
    tiles = atlas.tiles
    key = lambda name, mode: next(v for k, v in tiles.items() if k[0] and os.path.basename(k[0]).startswith(name) and k[2] == mode)
    for k, v in tiles.items():
        print(' ', os.path.relpath(k[0], P.CACHE) if k[0] else None, k[2], v)
    skins = {s: next(v for k, v in tiles.items() if k[0] and f'/skins/{os.path.basename(P.SKIN[s])}/' in k[0]) for s in ('male', 'female')}
    eyes = next(v for k, v in tiles.items() if k[0] and '/eyes/' in k[0] and 'eyebrow' not in k[0])
    models = []
    for s in ('male', 'female'):
        hair = os.path.basename(BUILDS[s]['hair'])
        d = {'hair': next(v for k, v in tiles.items() if k[0] and f'/hair/{hair}/' in k[0]), 'brows': next(v for k, v in tiles.items() if k[0] and f'/{BUILDS[s]["brows"]}/' in k[0]), 'plain': 0.0}
        models.append(build(base, s, skins[s], eyes, d))
    h = atlas.bottom + (-atlas.bottom) % 4
    header = {'version': 1, 'drivers': P.DRIVERS, 'parts': P.PART, 'scale': {'position': 2.5, 'heavy': 0.12}, 'atlas': {'width': P.ATLAS, 'height': h, 'vScale': P.ATLAS_H / h}}
    P.save(header, models, 'fighters.bin.gz')


if __name__ == '__main__':
    sys.exit(main())
