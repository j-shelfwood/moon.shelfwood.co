# Reads the model bounding box of every .p3d named in objects.tsv straight from the PBOs, without unpacking them.
# Binarised models (ODOL v56 in @Moon) start: "ODOL", u32 version, u32 lodCount, f32 resolutions[lodCount], then
# ModelInfo: i32 special, f32 sphere, f32 geoSphere, i32 remarks, i32 andHints, i32 orHints, f32[3] aimingCenter,
# u32 color, u32 colorType, f32 viewDensity, f32[3] bboxMin, f32[3] bboxMax (model space, x aside, y up, z dir).
# usage: python3 -I tools/p3d-bbox.py <objects.tsv> <raw pbo dir> <out.tsv>
import os, struct, sys

def index(pbo):
    """Map 'prefix\\entry' (lowercase) to (data offset, size, packing) for every entry of one PBO."""
    with open(pbo, 'rb') as f:
        b = f.read(8 << 20)
    o, first, prefix, ents = 0, True, '', []
    while True:
        e = b.index(b'\0', o); name = b[o:e].decode('latin-1'); o = e + 1
        meth, orig, res, ts, size = struct.unpack_from('<5I', b, o); o += 20
        if first and name == '' and meth == 0x56657273:
            while True:
                e = b.index(b'\0', o); k = b[o:e].decode('latin-1'); o = e + 1
                if not k: break
                e = b.index(b'\0', o); v = b[o:e].decode('latin-1'); o = e + 1
                if k.lower() == 'prefix': prefix = v.strip('\\')
            first = False; continue
        first = False
        if name == '': break
        ents.append((name, meth, size))
    out, off = {}, o
    for name, meth, size in ents:
        out[(prefix + '\\' + name).lower()] = (off, size, meth)
        off += size
    return out

objs, rawdir, dst = sys.argv[1:4]
models = set()
with open(objs) as f:
    next(f)
    for line in f:
        m = line.split('\t', 2)[1].lower()
        if 'moon_round' not in m: models.add(m)
found = {}
for pbo in sorted(os.listdir(rawdir)):
    if not pbo.endswith('.pbo') or pbo == 'navmesh.pbo': continue
    path = os.path.join(rawdir, pbo)
    for k, (off, size, meth) in index(path).items():
        if k in models and k not in found: found[k] = (path, off, size, meth)
rows, skipped = [], []
for m in sorted(models):
    if m not in found: skipped.append((m, 'not in these PBOs')); continue
    path, off, size, meth = found[m]
    with open(path, 'rb') as f:
        f.seek(off); h = f.read(512)
    if meth != 0 or h[:4] != b'ODOL': skipped.append((m, f'packing {meth:#x} magic {h[:4]!r}')); continue
    ver, n = struct.unpack_from('<2I', h, 4)
    bb = struct.unpack_from('<6f', h, 12 + 4 * n + 48)
    rows.append(m + '\t' + '\t'.join(f'{v:.3f}' for v in bb))
with open(dst, 'w') as f:
    f.write('model\tminx\tminy\tminz\tmaxx\tmaxy\tmaxz\n' + '\n'.join(rows) + '\n')
print(f'models {len(models)} bbox {len(rows)} skipped {len(skipped)}')
for m, why in skipped: print('skip', m, why)
