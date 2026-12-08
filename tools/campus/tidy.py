#!/usr/bin/env python3
"""tidy — cleans up the tiers lidar.py cuts buildings into.

The scan is read on a 1 m grid, so where a tier ends on a slant its edge
comes out as a staircase of 1 m steps, and here and there a piece is left
that's too small or thin to be a real part of the building. This keeps every
building's outline exactly as mapped and only touches the lines between its
tiers:

  - a piece under MIN_AREA m², or thinner than MIN_WIDTH, joins the
    neighbour it shares the most wall with
  - each line between two tiers is straightened (Douglas–Peucker, TOLERANCE
    metres, its ends held where they meet the outline or another line)

Raised parts (skybridges, loggias) are left alone. Run after lidar.py apply
(and before loggias.py):

  python3 tools/campus/tidy.py
"""

import json
import os
import sys

from shapely.geometry import LineString, MultiLineString, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, polygonize, unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
CAMPUS = os.path.join(HERE, '..', '..', 'src', 'data', 'campus.json')

MIN_AREA = 15.0
MIN_WIDTH = 1.2
TOLERANCE = 1.1


def ring_of(flat):
    return [(flat[i] / 10, flat[i + 1] / 10) for i in range(0, len(flat), 2)]


def flat_of(coords):
    out = []
    for x, z in coords:
        out += [round(x * 10), round(z * 10)]
    return out


def poly_of(b):
    return Polygon(ring_of(b['p']), [ring_of(q) for q in b.get('q', [])]).buffer(0)


def lines(g):
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    if isinstance(g, MultiLineString):
        return list(g.geoms)
    return [p for p in getattr(g, 'geoms', []) for p in lines(p)]


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]


def extend(ln, d):
    """A line with both ends pushed out d metres the way they point"""
    c = list(ln.coords)
    if len(c) < 2 or ln.is_ring:
        return ln

    def out(a, b):
        dx, dz = a[0] - b[0], a[1] - b[1]
        n = (dx * dx + dz * dz) ** 0.5 or 1
        return (a[0] + dx / n * d, a[1] + dz / n * d)

    return LineString([out(c[0], c[1]), *c, out(c[-1], c[-2])])


def width(p):
    return p.area / (p.length / 2) if p.length else 0


def main():
    camp = json.load(open(CAMPUS))
    B = camp['buildings']
    P = [poly_of(b) for b in B]
    free = [i for i, b in enumerate(B) if not b.get('m') and not b.get('l') and not P[i].is_empty]

    # pieces of one building: touching along a wall, same name (or both none)
    from shapely.strtree import STRtree

    tree = STRtree([P[i] for i in free])
    parent = {i: i for i in free}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    shared = {}
    for n, i in enumerate(free):
        for m in tree.query(P[i].buffer(0.05)):
            j = free[m]
            if j <= i or B[i].get('n') != B[j].get('n'):
                continue
            if P[i].intersection(P[j]).area > 0.5:
                continue  # overlapping footprints: separate buildings
            L = P[i].boundary.intersection(P[j].buffer(0.05)).length
            if L >= 0.5:
                shared[(i, j)] = L
                parent[find(i)] = find(j)
    groups = {}
    for i in free:
        groups.setdefault(find(i), []).append(i)
    groups = [g for g in groups.values() if len(g) > 1]

    dropped = set()
    merged = straightened = 0
    for g in groups:
        polys = {i: P[i] for i in g}
        outline = unary_union(list(polys.values()))

        # slivers join their best neighbour
        changed = True
        while changed:
            changed = False
            for i in sorted(polys, key=lambda i: polys[i].area):
                p = polys[i]
                if p.area >= MIN_AREA and width(p) >= MIN_WIDTH:
                    continue
                best, blen = None, 0.0
                for j, q in polys.items():
                    if j == i:
                        continue
                    L = p.boundary.intersection(q.buffer(0.05)).length
                    if L > blen:
                        best, blen = j, L
                if best is None or blen < 0.3:
                    continue
                polys[best] = unary_union([polys[best], p]).buffer(0)
                del polys[i]
                dropped.add(i)
                merged += 1
                changed = True
                break
        if len(polys) < 2:
            for i, p in polys.items():
                P[i] = p
            continue

        # the lines between tiers, straightened; the outline stays. Shared
        # walls don't quite coincide (decimetre rounding), so the line between
        # two pieces is the stretch of one's outline that runs within 15 cm of
        # the other, its ends pushed out a little past the outline so they
        # always meet it
        edge = outline.boundary
        near_edge = edge.buffer(0.2)
        inner = []
        keys = list(polys)
        for a in range(len(keys)):
            for b in range(a + 1, len(keys)):
                pa, pb = polys[keys[a]], polys[keys[b]]
                if pa.distance(pb) > 0.2:
                    continue
                ls = lines(pa.boundary.intersection(pb.buffer(0.15)))
                for ln in lines(linemerge(ls)) if ls else []:
                    if ln.length < 0.3 or ln.difference(near_edge).length < 0.3:
                        continue
                    inner.append(extend(ln.simplify(TOLERANCE, preserve_topology=False), 0.4))
        faces = [f for f in polygonize(unary_union([edge, *inner])) if f.area > 0.01 and outline.buffer(0.01).contains(f.representative_point())]
        if abs(sum(f.area for f in faces) - outline.area) > 0.5:
            # the lines didn't close up: leave this building's tiers as they were
            for i, p in polys.items():
                P[i] = p
            continue
        new = {i: [] for i in keys}
        for f in faces:
            new[max(keys, key=lambda i: polys[i].intersection(f).area)].append(f)
        shapes = {}
        crumbs = []
        for i in keys:
            parts = sorted(polygons(unary_union(new[i]).buffer(0)) if new[i] else [], key=lambda p: -p.area)
            if not parts:
                dropped.add(i)
                continue
            shapes[i] = parts[0]
            crumbs += parts[1:]
        # bits cut off from their piece go to whoever they share most wall with
        for c in crumbs:
            best = max(shapes, key=lambda i: shapes[i].boundary.intersection(c.buffer(0.05)).length)
            shapes[best] = unary_union([shapes[best], c]).buffer(0)
        for i, p in shapes.items():
            P[i] = max(polygons(p), key=lambda q: q.area)
            straightened += 1

    out = []
    for i, b in enumerate(B):
        if i in dropped:
            continue
        if i in parent and P[i].area < 2.0:
            continue  # a crumb: nobody would see it
        if i in parent:
            p = orient(P[i].simplify(0.02), 1.0)
            b = dict(b)
            b['p'] = flat_of(p.exterior.coords[:-1])
            if p.interiors:
                b['q'] = [flat_of(list(r.coords[:-1])) for r in p.interiors]
            else:
                b.pop('q', None)
        out.append(b)
    camp['buildings'] = out
    camp['meta']['tidy'] = True
    txt = json.dumps(camp, separators=(',', ':'))
    open(CAMPUS, 'w').write(txt)
    print(f'{len(groups)} buildings in tiers; {merged} slivers joined their neighbours; {straightened} tiers straightened; '
          f'{len(B)} → {len(out)} pieces ({len(txt) / 1024:.0f} KB)')


if __name__ == '__main__':
    if len(sys.argv) > 1:
        sys.exit(__doc__)
    main()
