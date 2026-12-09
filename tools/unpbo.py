# usage: python3 -I unpbo.py <pbo> <outdir>  (handles Cprs/LZSS entries)
import struct, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from decode_lzss import lzss
def cstr(b, o):
    e = b.index(b'\0', o); return b[o:e].decode('latin-1'), e + 1
import re
b = open(sys.argv[1], 'rb').read(); out = sys.argv[2]
FILTER = re.compile(sys.argv[3], re.I) if len(sys.argv) > 3 else None; o = 0; ents = []; first = True
while True:
    name, o = cstr(b, o); meth, orig, res, ts, size = struct.unpack_from('<5I', b, o); o += 20
    if first and name == '' and meth == 0x56657273:
        while True:
            k, o = cstr(b, o)
            if k == '': break
            v, o = cstr(b, o)
        first = False; continue
    first = False
    if name == '': break
    ents.append((name, meth, orig, size))
for name, meth, orig, size in ents:
    data = b[o:o+size]; o += size
    if FILTER and not FILTER.search(name): continue
    if meth == 0x43707273: data = lzss(data, orig)
    p = os.path.join(out, name.replace('\\', '/')); os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'wb').write(data)
print(len(ents), 'entries')
