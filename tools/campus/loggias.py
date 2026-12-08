#!/usr/bin/env python3
"""loggias — opens up the covered walkways that OpenStreetMap draws as solid
building.

The Purnell Center for the Arts and the Cohon University Center face each
other across the Cut, and each has a loggia along the lawn: a walkway under
the building's upper floors, open to the lawn between pillars. The map gives
each building one footprint that takes the loggia in, so the model has them
solid to the ground, but it does map the footpath that runs along them. The
aerial scan (lidar.py) agrees: the building's roof carries on over the path.

So for each, the strip of footprint between the path and the lawn (and a
little behind the path) is cut out of the building and raised CLEAR metres
off the ground, with pillars along its open side. The roof stays where it
was. Run after lidar.py apply and tidy.py:

  python3 tools/campus/loggias.py
"""

import json
import math
import os
import sys

from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
CAMPUS = os.path.join(HERE, '..', '..', 'src', 'data', 'campus.json')

# the building, how high the loggia is (from the highest ground under it to
# its ceiling), how far it reaches behind the path, and the pillar spacing
LOGGIAS = [
    {'name': 'Purnell Center for the Arts', 'clear': 7.0, 'behind': 1.6, 'bay': 5.0},
    {'name': 'Cohon University Center', 'clear': 7.0, 'behind': 1.6, 'bay': 5.0},
]
PILLAR = 0.8  # square, metres


def ring_of(flat):
    return [(flat[i] / 10, flat[i + 1] / 10) for i in range(0, len(flat), 2)]


def flat_of(coords):
    out = []
    for x, z in coords:
        out += [round(x * 10), round(z * 10)]
    return out


class Terrain:
    """world.ts groundAt"""

    def __init__(self, t):
        import base64

        import numpy as np

        self.t = t
        self.h = np.frombuffer(base64.b64decode(t['dm']), dtype=np.int16).astype(float) / 10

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


def along(geom, step=1.0):
    """Points a metre apart along a polygon's outline"""
    out = []
    for ring in [geom.exterior, *geom.interiors]:
        n = max(1, int(ring.length / step))
        out += [ring.interpolate(ring.length * k / n) for k in range(n)]
    return out


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]


def ccw(poly):
    from shapely.geometry.polygon import orient

    return orient(poly, 1.0)


def main():
    camp = json.load(open(CAMPUS))
    if camp['meta'].get('loggias'):
        sys.exit('campus.json already has its loggias: rebuild it (build-campus.mjs, lidar.py apply) first')
    terrain = Terrain(camp['terrain'])
    B = camp['buildings']
    walks = [LineString(ring_of(p['p'])) for p in camp['paths'] if p['k'] == 'walk' and not p.get('b')]

    for spec in LOGGIAS:
        # the building piece, and the walk that runs along inside it
        best = None
        for k, b in enumerate(B):
            if b.get('n') != spec['name'] or b.get('m'):
                continue
            F = Polygon(ring_of(b['p']), [ring_of(q) for q in b.get('q', [])]).buffer(0)
            for w in walks:
                inside = w.intersection(F).length
                if w.length >= 40 and inside >= 0.9 * w.length and (best is None or inside > best[2]):
                    best = (k, F, inside, w)
        if best is None:
            sys.exit(f'no walk along {spec["name"]}')
        k, F, _, path = best
        b = B[k]

        # which side of the path is the lawn: the one where the footprint ends soon
        sides = {s: path.buffer(s * 8, single_sided=True) for s in (1, -1)}
        out_side = max(sides, key=lambda s: sides[s].difference(F).area)
        band = unary_union([path.buffer(out_side * 12, single_sided=True), path.buffer(-out_side * spec['behind'], single_sided=True)])
        strip = F.intersection(band)
        rest = F.difference(band)
        strip_parts = sorted(polygons(strip), key=lambda p: -p.area)
        loggia = strip_parts[0]
        # slivers either side go back to the building
        rest = unary_union([rest, *strip_parts[1:]])
        rest_parts = [p for p in polygons(rest.buffer(0)) if p.area >= 1.0]
        loggia = ccw(loggia.simplify(0.15))

        # heights: the roof stays where it was; the ceiling clears the
        # highest ground under the loggia by `clear`
        top = b['y'] + b['h']
        gs = [terrain.at(p.x, p.y) for p in along(loggia)]
        low, high = min(gs), max(gs)
        y = round(low, 1)
        m = round(high + spec['clear'] - y, 1)

        # pillars along the open side: the part of the loggia's outline on
        # the building's old outer wall
        edge = loggia.exterior.intersection(F.exterior.buffer(0.2))
        lines = [g for g in getattr(edge, 'geoms', [edge]) if g.geom_type == 'LineString']
        open_side = max(lines, key=lambda g: g.length)
        a, z = open_side.coords[0], open_side.coords[-1]
        ux, uz = z[0] - a[0], z[1] - a[1]
        n = math.hypot(ux, uz)
        ux, uz = ux / n, uz / n
        bays = max(1, round(open_side.length / spec['bay']))
        pillars = []
        for i in range(bays + 1):
            p = open_side.interpolate(open_side.length * i / bays)
            # step in off the wall line, into the loggia
            for s in (1, -1):
                q = (p.x - uz * s * PILLAR * 0.6, p.y + ux * s * PILLAR * 0.6)
                if loggia.contains(Polygon([(q[0] - 0.05, q[1] - 0.05), (q[0] + 0.05, q[1] - 0.05), (q[0] + 0.05, q[1] + 0.05), (q[0] - 0.05, q[1] + 0.05)])):
                    pillars.append(q)
                    break

        # the building without its loggia
        base = {kk: v for kk, v in b.items() if kk not in ('p', 'q')}
        pieces = []
        for part in sorted(rest_parts, key=lambda p: -p.area):
            part = ccw(part)
            piece = dict(base)
            piece['p'] = flat_of(part.exterior.coords[:-1])
            if part.interiors:
                piece['q'] = [flat_of(list(r.coords[:-1])) for r in part.interiors]
            pieces.append(piece)
        B[k] = pieces[0]
        B.extend(pieces[1:])
        B.append(
            {
                'h': round(top - y, 1),
                'y': y,
                's': b['s'],
                'p': flat_of(loggia.exterior.coords[:-1]),
                'm': m,
                'n': spec['name'],
                'l': [round(ux * 1000), round(uz * 1000), *flat_of(pillars)],
            }
        )
        print(
            f'{spec["name"]}: loggia {loggia.area:.0f} m² along {open_side.length:.0f} m, '
            f'{high + spec["clear"] - low:.1f}–{spec["clear"]:.1f} m clear, {len(pillars)} pillars; '
            f'building left in {len(pieces)} piece(s)'
        )

    camp['meta']['loggias'] = [s['name'] for s in LOGGIAS]
    with open(CAMPUS, 'w') as f:
        json.dump(camp, f, separators=(',', ':'))


if __name__ == '__main__':
    main()
