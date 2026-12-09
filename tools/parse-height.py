# Decodes the elevation grid of moon.wrp (DayZ OPRW v32) to public/height.f32 + public/height.json.
# Python because numpy does the grid work and tools/paa.py already holds the LZO1X port.
# Layout observed in moon.wrp:
#   0x11 u32 layerW=256, 0x15 u32 layerH=256, 0x19 u32 gridW=1024, 0x1d u32 gridH=1024,
#   0x21 f32 layerCellSize=40.0  (256*40 = 1024*10 = 10240 m)
#   0x37e4a: LZO1X stream (no length prefix) -> 1024*1024 float32 LE, ends with EOS 11 00 00 at 0x3b18d5
#   0x3b18d8: u32 texture count (735) + rvmat strings, then model table at 3902212.
# Grid point (i, j) sits at x = i*cell, z = j*cell; row j=0 is the SOUTH edge (z=0).
# The stream start moves between builds (2026-12-03: 0x37e4a, 2026-12-09: 0x37f27); pass it as the third argument.
# Usage: uv run --with numpy --with pillow python -I tools/parse-height.py <moon.wrp> <outdir> [start offset, hex]
import sys, os, struct, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from paa import lzo1x_decompress

wrp, outdir = sys.argv[1], sys.argv[2]
ELEV_OFFSET = int(sys.argv[3], 16) if len(sys.argv) > 3 else 0x37e4a
b = open(wrp, 'rb').read()
assert b[:4] == b'OPRW' and struct.unpack_from('<I', b, 4)[0] == 32
lw, lh, gw, gh = struct.unpack_from('<4I', b, 0x11)
lcell = struct.unpack_from('<f', b, 0x21)[0]
size = lw * lcell
cell = size / gw
raw = lzo1x_decompress(b[ELEV_OFFSET:ELEV_OFFSET + 8 * gw * gh], gw * gh * 4)
assert len(raw) == gw * gh * 4, 'height stream did not decode to the full grid'
ELEV_END = b.find(b'\x11\x00\x00', ELEV_OFFSET + 3_000_000) + 3
h = np.frombuffer(raw, '<f4').reshape(gh, gw)  # row 0 = south
h.astype('<f4').tofile(os.path.join(outdir, 'height.f32'))
meta = dict(w=gw, h=gh, cellSize=cell, size=size, min=float(h.min()), max=float(h.max()),
            rowOrder='south-first: row j holds z = j*cellSize, column i holds x = i*cellSize',
            source=dict(file='moon.wrp', offset=ELEV_OFFSET, end=ELEV_END, compression='lzo1x', layer=[lw, lh, lcell]))
json.dump(meta, open(os.path.join(outdir, 'height.json'), 'w'), indent=1)
print(json.dumps(meta))
