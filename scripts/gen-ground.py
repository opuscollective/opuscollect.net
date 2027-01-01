#!/usr/bin/env python3
"""World's own ground: coast, water, built-up land, main roads, rivers and town names, in small files of 5 by 5 degrees.
Drawn only when the street map's tiles are not there yet (src/scripts/world-ground.ts), so a city is never an empty map.

  python3 scripts/gen-ground.py <folder with the Natural Earth 10m .shp/.dbf files>   (needs: pip install shapely)

Source: Natural Earth 1:10m, public domain. Towns: GeoNames through the `all-the-cities` package, CC BY 4.0.
Each file is JSON: o = sea and lakes, u = built-up land, a / b / c = main, secondary and small roads, r = rivers, t = towns.
A shape is a list of whole numbers: the first point in 1/500 degree from the cell's south-west corner, then the steps."""
import json, math, os, shutil, struct, subprocess, sys
from shapely import STRtree, make_valid, box
from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge, unary_union

SRC, OUT, CELL, Q = sys.argv[1], os.path.join(os.path.dirname(__file__), '../public/data/ground'), 5, 500

def dbf(f, want):
    b = open(f, 'rb').read(); n, h, r = struct.unpack('<IHH', b[4:12]); o, off, cols = 32, 1, {}
    while b[o] != 13:
        cols[b[o:o + 11].split(b'\0')[0].decode().lower()] = (off, b[o + 16]); off += b[o + 16]; o += 32
    def cell(i, c): s, l = cols[c]; return b[h + i * r + s:h + i * r + s + l].decode('latin1').strip('\0 ')
    return [tuple(cell(i, c) for c in want) for i in range(n)]

def shp(f):
    b = open(f, 'rb').read(); o, out = 100, []
    while o < len(b):
        ln = struct.unpack('>i', b[o + 4:o + 8])[0] * 2; p = o + 8; o = p + ln
        if struct.unpack('<i', b[p:p + 4])[0] == 0: out.append([]); continue
        parts, pts = struct.unpack('<ii', b[p + 36:p + 44]); ps = list(struct.unpack(f'<{parts}i', b[p + 44:p + 44 + 4 * parts])) + [pts]
        q = p + 44 + 4 * parts; xy = struct.unpack(f'<{pts * 2}d', b[q:q + pts * 16])
        out.append([[(xy[2 * i], xy[2 * i + 1]) for i in range(ps[k], ps[k + 1])] for k in range(parts)])
    return out

def polys(f):
    """Shapefile polygons: outer rings run clockwise, holes the other way and follow their outer ring."""
    out = []
    for rings in shp(f):
        cur = None; group = []
        for r in rings:
            if len(r) < 4: continue
            area = sum(a[0] * c[1] - c[0] * a[1] for a, c in zip(r, r[1:]))
            if area < 0 or cur is None: cur = [r, []]; group.append(cur)
            else: cur[1].append(r)
        out += [make_valid(Polygon(a, h)) for a, h in group]
    return out

def lines(f, keep):
    """keep(row index) -> class or None."""
    by = {}
    for i, parts in enumerate(shp(f)):
        k = keep(i)
        if k: by.setdefault(k, []).extend(LineString(p) for p in parts if len(p) > 1)
    return by

p = lambda n: os.path.join(SRC, n)
land = polys(p('ne_10m_land.shp')) + (polys(p('ne_10m_minor_islands.shp')) if os.path.exists(p('ne_10m_minor_islands.shp')) else [])
lakes, urban = polys(p('ne_10m_lakes.shp')), polys(p('ne_10m_urban_areas.shp'))
wr = dbf(p('ne_10m_roads.dbf'), ['type', 'scalerank', 'continent' if b'continent' in open(p('ne_10m_roads.dbf'), 'rb').read(4000) else 'sov_a3'])
na = dbf(p('ne_10m_roads_north_america.dbf'), ['type', 'class', 'country'])
NA = {'North America', 'United States', 'USA', 'Canada', 'Mexico', 'CAN', 'MEX', 'US1'}
def world(i):
    t, rank, where = wr[i]
    if 'Ferry' in t or where in NA: return None
    return 'a' if t in ('Major Highway', 'Beltway', 'Bypass') or int(rank or 9) <= 4 else 'b' if t == 'Secondary Highway' or int(rank or 9) <= 7 else 'c'
def north(i):
    t, c, _ = na[i]
    if t in ('Ferry', 'Winter', 'Trail', 'Unpaved'): return None
    return 'a' if t in ('Freeway', 'Tollway') else 'b' if t == 'Primary' or c == 'Federal' else 'c'
roads = {}
for src in (lines(p('ne_10m_roads.shp'), world), lines(p('ne_10m_roads_north_america.shp'), north)):
    for k, v in src.items(): roads.setdefault(k, []).extend(v)
rivers = lines(p('ne_10m_rivers_lake_centerlines.shp'), lambda i: 'r')['r']
print({k: len(v) for k, v in roads.items()}, len(rivers), len(land), len(urban))

towns = json.loads(subprocess.check_output(['node', '-e', "const c=require('all-the-cities');console.log(JSON.stringify(c.filter(x=>x.population>=3000&&x.featureCode!=='PPLX').map(x=>[x.name,x.loc.coordinates[0],x.loc.coordinates[1],x.population])))"], cwd=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')))
bins = {}
for t in towns: bins.setdefault((math.floor(t[1] / CELL), math.floor(t[2] / CELL)), []).append(t)

layers = {'land': land, 'lake': lakes, 'u': urban, 'r': rivers, **roads}
trees = {k: STRtree(v) for k, v in layers.items()}
def clip(k, cell, tol, merge=True):
    got = [layers[k][i] for i in trees[k].query(cell, predicate='intersects')]
    if not got: return None
    if k in 'rabc':
        return linemerge([g for x in got for g in parts(x, 'LineString')]).simplify(tol).intersection(cell) if len(got) > 1 else got[0].simplify(tol).intersection(cell)
    return unary_union([g.buffer(0) for g in got]).intersection(cell)
def parts(g, kind):
    if g is None or g.is_empty: return []
    return [g] if g.geom_type == kind else [x for s in getattr(g, 'geoms', []) for x in parts(s, kind)]
def code(pts, x0, y0):
    out, px, py = [], 0, 0
    for x, y in pts:
        a, b = round((x - x0) * Q), round((y - y0) * Q)
        if out and a == px and b == py: continue
        out += [a - px, b - py]; px, py = a, b
    return out

shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); total = 0; big = (0, '')
for cx in range(-180 // CELL, 180 // CELL):
    for cy in range(-60 // CELL, 80 // CELL):
        x0, y0 = cx * CELL, cy * CELL; cell = box(x0, y0, x0 + CELL, y0 + CELL); d = {}
        ground = clip('land', cell, 0)
        if ground is None or ground.is_empty: continue
        lake = clip('lake', cell, 0); sea = cell.difference(ground)
        water = unary_union([g for g in (sea, lake) if g is not None])
        def shapes(g, tol, least):
            return [[code(r.coords, x0, y0) for r in [q.exterior, *(i for i in q.interiors if Polygon(i).area > least)]] for q in parts(g.simplify(tol), 'Polygon') if q.area > least] if g is not None else []
        d['o'] = shapes(water, .003, .00004); d['u'] = shapes(clip('u', cell, 0), .003, .0002)
        for k, tol, least in (('a', .003, .01), ('b', .004, .02), ('c', .005, .04), ('r', .004, .03)):
            d[k] = [c for l in parts(clip(k, cell, tol) if k in layers else None, 'LineString') if l.length > least and len(c := code(l.coords, x0, y0)) > 2]
        # The largest first; where a place is crowded the small ones are dropped, and the map itself spaces the rest.
        ts = sorted(bins.get((cx, cy), []), key=lambda t: -t[3]); seen = {}; keep = []
        for n, x, y, pop in ts:
            s = (math.floor(x * 5), math.floor(y * 5))
            if seen.get(s, 0) >= 2 or len(keep) >= 260: continue
            seen[s] = seen.get(s, 0) + 1; keep.append([n, round((x - x0) * Q), round((y - y0) * Q), max(1, round(pop / 1000))])
        d['t'] = keep
        d = {k: v for k, v in d.items() if v}
        if not any(d.get(k) for k in 'uabct'): continue
        s = json.dumps(d, separators=(',', ':'), ensure_ascii=False).encode(); total += len(s); big = max(big, (len(s), f'{cx}_{cy}'))
        open(os.path.join(OUT, f'{cx}_{cy}.json'), 'wb').write(s)
names = sorted(f[:-5] for f in os.listdir(OUT))
open(os.path.join(OUT, 'index.json'), 'w').write(json.dumps(names, separators=(',', ':')))
print(len(names), 'files', total // 1024, 'KB, largest', big)
