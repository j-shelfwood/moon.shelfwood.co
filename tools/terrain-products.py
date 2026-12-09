# Builds public/hillshade.png (8192^2 LA, north up), public/contours.json and public/compare_sat_hillshade.png
# from public/height.f32. Python because scipy (bicubic resampling) and scikit-image (marching squares,
# Douglas-Peucker) do the work.
# Usage: uv run --with numpy --with scipy --with scikit-image --with pillow python -I tools/terrain-products.py <outdir> [interval=10]
import sys, json, numpy as np
from scipy.ndimage import map_coordinates
from skimage.measure import find_contours, approximate_polygon
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

outdir = sys.argv[1]; interval = float(sys.argv[2]) if len(sys.argv) > 2 else 10.0
m = json.load(open(f'{outdir}/height.json')); W, H, c, size = m['w'], m['h'], m['cellSize'], m['size']
h = np.fromfile(f'{outdir}/height.f32', '<f4').reshape(H, W).astype(np.float64)  # row j = z j*c (south first)

# Hillshade: pixel (r, p) centre at x=(p+.5)*px, z=size-(r+.5)*px; row 0 = north edge.
N = 8192; px = size / N; ZF = 3.0; AZ, ALT = np.radians(315), np.radians(45)
xi = ((np.arange(N) + .5) * px) / c
hs = np.empty((N, N), np.float32)
for r0 in range(0, N, 1024):
    zj = (size - (np.arange(r0, r0 + 1024) + .5) * px) / c
    Z, X = np.meshgrid(zj, xi, indexing='ij')
    hs[r0:r0 + 1024] = map_coordinates(h, [Z.ravel(), X.ravel()], order=3, mode='nearest').reshape(1024, N)
dzdrow, dzdx = np.gradient(hs, px)
dzdn = -dzdrow  # rows run southward
nx, ny, nz = -ZF * dzdx, -ZF * dzdn, np.ones_like(hs)
norm = np.sqrt(nx * nx + ny * ny + nz * nz)
L = (np.cos(ALT) * np.sin(AZ), np.cos(ALT) * np.cos(AZ), np.sin(ALT))
shade = np.clip((nx * L[0] + ny * L[1] + nz * L[2]) / norm, 0, 1)
dev = shade - np.sin(ALT)
gray = (shade * 255).astype(np.uint8)
alpha = np.clip(np.abs(dev) * 3 * 255, 0, 255).astype(np.uint8)
Image.fromarray(np.dstack([gray, alpha]), 'LA').save(f'{outdir}/hillshade.png', optimize=False)
print('hillshade', N, 'px', px, 'm/px zfactor', ZF)

# Side-by-side check image: satellite vs opaque hillshade, 1024 px each.
sat = Image.open(f'{outdir}/satellite_full.png').convert('RGB').resize((1024, 1024), Image.BOX)
hsl = Image.fromarray(gray).resize((1024, 1024), Image.BOX).convert('RGB')
cmp_ = Image.new('RGB', (2048, 1024)); cmp_.paste(sat, (0, 0)); cmp_.paste(hsl, (1024, 0))
cmp_.save(f'{outdir}/compare_sat_hillshade.png')

# Contours in game metres: find_contours returns (row, col) = (z/c, x/c).
levels = np.arange(np.ceil(h.min() / interval) * interval, h.max(), interval)
out = []; npts = 0
for lv in levels:
    for seg in find_contours(h, lv):
        seg = approximate_polygon(seg, tolerance=2.0 / c)
        if len(seg) < 2: continue
        pts = [[round(float(col) * c, 1), round(float(row) * c, 1)] for row, col in seg]
        npts += len(pts); out.append([float(lv), pts, bool(lv % 50 == 0)])
s = json.dumps(out, separators=(',', ':'))
open(f'{outdir}/contours.json', 'w').write(s)
print('contours', len(out), 'lines', npts, 'points', len(s), 'bytes', 'levels', levels.min(), levels.max(), 'interval', interval)
