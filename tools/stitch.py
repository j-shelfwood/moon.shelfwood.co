# Stitch S_iii_jjj_lco.paa satellite tiles into one image covering 0..size metres.
# Tile (i,j): i = x column, j = row from north; covers 512 m with 16 m overlap per side (step 480 m),
# from rvmat TexGen3 pos = {-(i*0.9375-0.03125), 20.03125 - j*0.9375}.
# Usage: uv run --with pillow python -I tools/stitch.py <layersdir> <out.png> [out_px]
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paa import load
from PIL import Image

layers, out = sys.argv[1], sys.argv[2]
out_px = int(sys.argv[3]) if len(sys.argv) > 3 else 8192
tiles = {}
for f in os.listdir(layers):
    m = re.match(r'S_(\d+)_(\d+)_lco\.paa$', f, re.I)
    if m: tiles[(int(m[1]), int(m[2]))] = os.path.join(layers, f)
n = max(i for i, _ in tiles) + 1
size = 480 * n - 320  # 10240 for 22 tiles: last tile ends at 480*21-16+512 = 10576; terrain is 10240
first = load(next(iter(tiles.values())))
tp = first.width; mpp = 512 / tp  # metres per tile pixel
inner = round(480 / mpp); trim = round(16 / mpp)
full = Image.new('RGB', (inner * n, inner * n))
for (i, j), p in sorted(tiles.items()):
    img = load(p)
    full.paste(img.crop((trim, trim, trim + inner, trim + inner)), (i * inner, j * inner))
# full image spans x 0..480n, z (480n-? ) ; row 0 top edge is z = 10256-16 = 10240
crop_px = round(size / mpp)
full = full.crop((0, 0, crop_px, crop_px))
print(f'tiles {len(tiles)} n {n} tilepx {tp} m/px {mpp:.3f} full {full.size} terrain {size} m')
full.save(out.replace('.png', '_full.png'))
full.resize((out_px, out_px), Image.LANCZOS).save(out)
