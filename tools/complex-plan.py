# Floor plan of the moonrooms complex. Cuts every placed segment model 1.2 m above its floor: each convex collision
# component becomes a filled wall (the convex hull of its cut), components in a door* selection become doors, and the
# visual LOD adds thin furniture lines. Placements come from classed.tsv (the segments sit unrotated on one grid); the
# models from the moonrooms PBO unpacked into <modeldir> (python3 -I tools/unpbo.py raw/moonrooms.pbo <modeldir>).
# Then it closes the keycard and button doors, splits the free floor into rooms and works out which card reaches each
# room from the arrival rooms (gate targets in MoonPortalSpawner.c).
# Usage: uv run --with pillow --with numpy --with scipy python3 -I tools/complex-plan.py <modeldir> \\
#          public/complex.png public/complex.json   (also writes complex-l1..l4.png: the rooms each card opens)
# complex.json: {bounds, floor, cells: [{seg, x, z, w, h}], doors: [{lvl, x, y, z, high, axis, joins}], regions: [{id, area, need, x, z, arrival}]}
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

DOOR_W = 1.56  # keycard_door*.p3d and button_door.p3d span x -0.74..0.82, 0.17 m thick
LEVELS = {'Land_keycard_door1': 1, 'Land_keycard_door2': 2, 'Land_keycard_door3': 3, 'Land_keycard_door4': 4, 'Land_button_door': 0}

def access(wall, inside, doors, starts, x0, z1):
    """Rooms (connected free space with keycard and button doors closed) and which card reaches each from the arrival
    rooms. Returns (labels, regions, doors with axis); a region's need is [] (no card), [levels each enough alone],
    or None (not reachable with one card)."""
    import numpy as np
    from scipy import ndimage
    px = lambda x, z: (int((x - x0) * K), int((z1 - z) * K))
    block = wall.copy()
    for d in doors:
        if d['high']: continue
        cx, cz = px(d['x'], d['z']); h, r = int((DOOR_W / 2 + 0.35) * K), int(0.5 * K)
        ends = {a: block[cz - 4:cz + 5, cx - h - 6:cx - h + 1].sum() + block[cz - 4:cz + 5, cx + h:cx + h + 7].sum() if a == 'x'
                else block[cz - h - 6:cz - h + 1, cx - 4:cx + 5].sum() + block[cz + h:cz + h + 7, cx - 4:cx + 5].sum() for a in 'xz'}
        d['axis'] = max(ends, key=ends.get)
        if d['axis'] == 'x': block[cz - r:cz + r + 1, cx - h:cx + h + 1] = True
        else: block[cz - h:cz + h + 1, cx - r:cx + r + 1] = True
    free = inside & ~block
    labels, n = ndimage.label(free)
    def region_at(x, z, rad=1.2):
        cx, cz = px(x, z); k = int(rad * K); win = labels[cz - k:cz + k + 1, cx - k:cx + k + 1]
        ids, counts = np.unique(win[win > 0], return_counts=True)
        return [int(i) for i in ids[np.argsort(-counts)]]
    edges = []
    for d in doors:
        if d['high']: continue
        ids = region_at(d['x'], d['z'])
        d['joins'] = ids[:2]
        if len(ids) >= 2: edges.append((ids[0], ids[1], d['lvl']))
    start = {r for x, z in starts for r in region_at(x, z, 0.5)[:1]}
    def reach(cards):
        seen, todo = set(start), list(start)
        while todo:
            a = todo.pop()
            for u, v, lvl in edges:
                if lvl in cards and a in (u, v):
                    b = v if a == u else u
                    if b not in seen: seen.add(b); todo.append(b)
        return seen
    base, single = reach({0}), {c: reach({0, c}) for c in (1, 2, 3, 4)}
    sizes = ndimage.sum(free, labels, range(1, n + 1))
    dist = ndimage.distance_transform_edt(free)
    peaks = ndimage.maximum_position(dist, labels, range(1, n + 1))
    regions = []
    for i in range(1, n + 1):
        area = sizes[i - 1] / K / K
        if area < 2: continue
        need = [] if i in base else [c for c in (1, 2, 3, 4) if i in single[c]] or None
        (pz, pxx) = peaks[i - 1]
        regions.append({'id': i, 'area': round(area, 1), 'need': need, 'x': round(x0 + pxx / K, 1), 'z': round(z1 - pz / K, 1), 'arrival': i in start})
    return labels, regions, doors

TINT = {1: (255, 214, 0, 110), 2: (255, 23, 68, 110), 3: (0, 230, 118, 100), 4: (41, 121, 255, 110)}

def main(modeldir, png, meta):
    import numpy as np
    rows = [l.rstrip('\n').split('\t') for l in open('classed.tsv')][1:]
    segs = [(r[1].split('\\')[-1], float(r[2]), float(r[3]), float(r[4])) for r in rows if r[1].startswith('moon\\moonrooms\\seg')]
    cache, cells = {}, []
    for name, x, y, z in segs:
        if name not in cache: cache[name] = (p3d.read(os.path.join(modeldir, name)),)
        bb = cache[name][0]['bbox']
        cells.append({'seg': name[:-4], 'x': x, 'z': z, 'w': round(bb[3] - bb[0], 2), 'h': round(bb[5] - bb[2], 2)})
    x0 = min(c['x'] - c['w'] / 2 for c in cells) - 4; x1 = max(c['x'] + c['w'] / 2 for c in cells) + 4
    z0 = min(c['z'] - c['h'] / 2 for c in cells) - 4; z1 = max(c['z'] + c['h'] / 2 for c in cells) + 4
    size = (round((x1 - x0) * K), round((z1 - z0) * K))
    im = Image.new('RGBA', size, (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    wm = Image.new('1', size, 0); dw = ImageDraw.Draw(wm)
    cm = Image.new('1', size, 0); dc = ImageDraw.Draw(cm)
    P = lambda x, z: ((x - x0) * K, (z1 - z) * K)
    floors = []
    for (name, x, y, z), c in zip(segs, cells):
        if len(cache[name]) == 1: cache[name] += plan(cache[name][0])
        floors.append(round(y + cache[name][4], 2))
        rect = [P(x - c['w'] / 2, z + c['h'] / 2), P(x + c['w'] / 2, z - c['h'] / 2)]
        d.rectangle(rect, fill=(24, 28, 34, 255)); dc.rectangle(rect, fill=1)
    for (name, x, y, z) in segs:
        _, walls, doors, lines, floor = cache[name]
        for a, b in lines: d.line([P(x + a[0], z + a[1]), P(x + b[0], z + b[1])], fill=(84, 98, 108, 255), width=1)
        for _, h in walls:
            poly = [P(x + px, z + pz) for px, pz in h]
            d.polygon(poly, fill=(214, 222, 226, 255)); dw.polygon(poly, fill=1)
        for _, h in doors: d.polygon([P(x + px, z + pz) for px, pz in h], fill=(120, 132, 140, 255))
    im.save(png, optimize=True)
    floor = min(floors)
    doors = [{'lvl': LEVELS[r[0]], 'x': round(float(r[2]), 2), 'y': round(float(r[3]), 2), 'z': round(float(r[4]), 2), 'high': float(r[3]) > floor + 4}
             for r in rows if r[0] in LEVELS]
    spawner = open('unpacked/moonsdc.pbo/scripts/4_World/MoonPortalSpawner.c').read()
    import re
    t = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', re.sub(r'//[^\n]*', '', spawner.split('TARGETS =')[1].split('};')[0]))]
    starts = [(t[k + 1], t[k + 3]) for k in range(0, len(t), 4)]
    labels, regions, doors = access(np.array(wm, dtype=bool), np.array(cm, dtype=bool), doors, starts, x0, z1)
    for lvl, rgba in TINT.items():
        tint = np.zeros((size[1], size[0], 4), dtype=np.uint8)
        for r in regions:
            if r['need'] == [lvl]: tint[labels == r['id']] = rgba
        Image.fromarray(tint, 'RGBA').save(png.replace('.png', f'-l{lvl}.png'), optimize=True)
    json.dump({'bounds': [[round(x0, 2), round(z0, 2)], [round(x1, 2), round(z1, 2)]], 'floor': floor, 'cut': CUT, 'cells': cells,
               'doors': doors, 'regions': regions}, open(meta, 'w'))
    from collections import Counter
    print(json.dumps({'segs': len(segs), 'px': size, 'regions': len(regions), 'need': Counter(str(r['need']) for r in regions),
                      'axis': Counter(d.get('axis') for d in doors), 'unjoined': [(d['lvl'], d['x'], d['z']) for d in doors if not d['high'] and len(d.get('joins', [])) < 2]}))

main(*sys.argv[1:])
