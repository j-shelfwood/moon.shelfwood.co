# Sanity check: |obj_y - terrain(x,z)| over 1000 random moon_round1 rocks, for each grid orientation.
# Usage: uv run --with numpy python -I tools/check-height.py <objects.tsv> <outdir>
import sys, json, numpy as np
tsv, outdir = sys.argv[1], sys.argv[2]
m = json.load(open(f'{outdir}/height.json')); W, H, c = m['w'], m['h'], m['cellSize']
h = np.fromfile(f'{outdir}/height.f32', '<f4').reshape(H, W)
rows = [l.split('\t') for l in open(tsv) if 'moon_round1.p3d' in l]
rng = np.random.default_rng(1); pick = rng.choice(len(rows), 1000, replace=False)
P = np.array([[float(rows[k][2]), float(rows[k][3]), float(rows[k][4])] for k in pick])
def bil(g, x, z):
    fx, fz = np.clip(x / c, 0, W - 1.001), np.clip(z / c, 0, H - 1.001)
    i, j = fx.astype(int), fz.astype(int); tx, tz = fx - i, fz - j
    return (g[j, i] * (1-tx)*(1-tz) + g[j, i+1]*tx*(1-tz) + g[j+1, i]*(1-tx)*tz + g[j+1, i+1]*tx*tz)
for name, g in [('south-first', h), ('north-first', h[::-1]), ('transposed', h.T), ('transposed-flip', h.T[::-1])]:
    d = P[:, 1] - bil(g, P[:, 0], P[:, 2])
    print(f'{name:16s} median|d|={np.median(np.abs(d)):.3f} median d={np.median(d):.3f} p95|d|={np.percentile(np.abs(d),95):.3f} max|d|={np.abs(d).max():.2f}')
