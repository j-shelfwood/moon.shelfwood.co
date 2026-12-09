# Cuts public/satellite_full.png (10240^2, 1 m/px, row 0 = north) into a Leaflet pyramid for plain
# L.CRS.Simple with latlng = game metres (lat = z, lng = x). Tiles use Leaflet's own indices:
#   leaflet zoom n in -6..0 (2^n px per metre), file zoom Z = n + 6 (zoomOffset 6),
#   x = floor(lng*2^n/256) >= 0, y = floor(-lat*2^n/256) <= -1 (negative file names, as Leaflet asks for them).
# The image is anchored at the south-west corner (0,0); partial tiles are padded black to the north/east.
# Python because Pillow does the resampling and JPEG encoding (vips is not installed).
# Usage: uv run --with pillow python -I tools/make-tiles.py <satellite_full.png> <outdir/tiles>
import sys, os, math
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
SIZE, T, ZMAX = 10240, 256, 6
img = Image.open(src).convert('RGB'); assert img.size == (SIZE, SIZE)
n_tiles = 0
for Z in range(ZMAX, -1, -1):
    S = SIZE >> (ZMAX - Z)
    lvl = img if S == SIZE else img.resize((S, S), Image.LANCZOS)
    nt = math.ceil(S / T); C = nt * T
    canvas = Image.new('RGB', (C, C)); canvas.paste(lvl, (0, C - S))  # south-west anchored
    for tx in range(nt):
        os.makedirs(f'{out}/{Z}/{tx}', exist_ok=True)
        for t in range(nt):
            y = t - nt  # canvas tile row t (0 = top) -> leaflet y
            canvas.crop((tx * T, t * T, tx * T + T, t * T + T)).save(f'{out}/{Z}/{tx}/{y}.jpg', quality=85)
            n_tiles += 1
    print('zoom', Z, 'image', S, 'tiles', nt, 'x', nt)
print('total tiles', n_tiles)
