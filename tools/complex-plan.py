# Floor plan of the moonrooms complex. Cuts every placed segment model 1.2 m above its floor: each convex collision
# component becomes a filled wall (the convex hull of its cut), components in a door* selection become doors, and the
# visual LOD adds thin furniture lines. Placements come from classed.tsv (the segments sit unrotated on one grid); the
# models from the moonrooms PBO unpacked into <modeldir> (python3 -I tools/unpbo.py raw/moonrooms.pbo <modeldir>).
# Usage: uv run --with pillow python3 -I tools/complex-plan.py <modeldir> public/complex.png public/complex.json
# complex.json: {bounds: [[x0, z0], [x1, z1]], cells: [{seg, x, z, w, h}], floor} for the map overlay.
import importlib.util, json, os, sys
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('p3d', os.path.join(here, 'p3d-lods.py'))
p3d = importlib.util.module_from_spec(spec); spec.loader.exec_module(p3d)
K = 16  # pixels per metre
CUT = 1.2

def cut(face, y):
    """Points where a polygon's edges cross the plane at height y."""
    pts = []
    for a, b in zip(face, face[1:] + face[:1]):
        if (a[1] - y) * (b[1] - y) < 0:
            t = (y - a[1]) / (b[1] - a[1]); pts.append((a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])))
    return pts

def hull(pts):
    pts = sorted(set((round(x, 3), round(z, 3)) for x, z in pts))
    if len(pts) < 3: return pts
    def half(seq):
        h = []
        for p in seq:
            while len(h) >= 2 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
            h.append(p)
        return h[:-1]
    return half(pts) + half(pts[::-1])

def plan(model):
    """Model-space cut of one segment: (walls, doors, detail lines, floor height)."""
    lods = [l for l in model['lods'] if l['faces']]
    vis = max(lods, key=lambda l: l['nfaces'])
    geo = [l for l in lods if l is not vis and l['nfaces'] > 8][-1]
    floor = min(v[1] for f in geo['faces'] for v in f)
    y = floor + CUT
    walls, doors = [], []
    for name, fs in geo["sels"].items():
        if not (name.startswith('component') or name.startswith('door')): continue
        pts = [p for i in fs for p in cut(geo['faces'][i], y)]
        if len(pts) >= 3: (doors if name.startswith('door') else walls).append((name, hull(pts)))
    door_fs = {f for n, fs in geo['sels'].items() if n.startswith('door') for f in fs}
    walls = [(n, h) for n, h in walls if not set(geo['sels'][n]) <= door_fs]
    lines = [c for f in vis['faces'] if len(c := cut(f, y)) == 2]
    return walls, doors, lines, floor

def main(modeldir, png, meta):
    rows = [l.rstrip('\n').split('\t') for l in open('classed.tsv')][1:]
    segs = [(r[1].split('\\')[-1], float(r[2]), float(r[3]), float(r[4])) for r in rows if r[1].startswith('moon\\moonrooms\\seg')]
    cache, cells = {}, []
    for name, x, y, z in segs:
        if name not in cache: cache[name] = (p3d.read(os.path.join(modeldir, name)),)
        bb = cache[name][0]['bbox']
        cells.append({'seg': name[:-4], 'x': x, 'z': z, 'w': round(bb[3] - bb[0], 2), 'h': round(bb[5] - bb[2], 2)})
    x0 = min(c['x'] - c['w'] / 2 for c in cells) - 4; x1 = max(c['x'] + c['w'] / 2 for c in cells) + 4
    z0 = min(c['z'] - c['h'] / 2 for c in cells) - 4; z1 = max(c['z'] + c['h'] / 2 for c in cells) + 4
    im = Image.new('RGBA', (round((x1 - x0) * K), round((z1 - z0) * K)), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    P = lambda x, z: ((x - x0) * K, (z1 - z) * K)
    floors = []
    for (name, x, y, z), c in zip(segs, cells):
        if len(cache[name]) == 1: cache[name] += plan(cache[name][0])
        _, walls, doors, lines, floor = cache[name]
        floors.append(round(y + floor, 2))
        d.rectangle([P(x - c['w'] / 2, z + c['h'] / 2), P(x + c['w'] / 2, z - c['h'] / 2)], fill=(30, 36, 44, 235))
    for (name, x, y, z) in segs:
        _, walls, doors, lines, floor = cache[name]
        for a, b in lines: d.line([P(x + a[0], z + a[1]), P(x + b[0], z + b[1])], fill=(120, 144, 156, 200), width=1)
        for _, h in walls: d.polygon([P(x + px, z + pz) for px, pz in h], fill=(207, 216, 220, 255))
        for _, h in doors: d.polygon([P(x + px, z + pz) for px, pz in h], fill=(255, 171, 64, 255))
    im.save(png, optimize=True)
    json.dump({'bounds': [[round(x0, 2), round(z0, 2)], [round(x1, 2), round(z1, 2)]], 'floor': min(floors), 'cut': CUT, 'cells': cells}, open(meta, 'w'))
    n = {k: sum(len(cache[s][i]) for s, *_ in segs) for k, i in (('walls', 1), ('doors', 2), ('lines', 3))}
    print(json.dumps({'segs': len(segs), 'models': len(cache), **n, 'px': im.size, 'floor': [min(floors), max(floors)]}))

main(*sys.argv[1:])
