# Compares two PBOs by header: prints added, removed and resized entries (path, old size, new size).
# usage: python3 -I tools/pbo-diff.py <old.pbo> <new.pbo>
import struct, sys

def entries(path):
    with open(path, 'rb') as f:
        b = f.read(4 << 20)
    o, out, first = 0, {}, True
    while True:
        e = b.index(b'\0', o); name = b[o:e].decode('latin-1'); o = e + 1
        meth, orig, res, ts, size = struct.unpack_from('<5I', b, o); o += 20
        if first and name == '' and meth == 0x56657273:
            while True:
                e = b.index(b'\0', o); k = b[o:e]; o = e + 1
                if not k: break
                e = b.index(b'\0', o); o = e + 1
            first = False; continue
        first = False
        if name == '': return out
        out[name.replace('\\', '/').lower()] = orig or size

old, new = entries(sys.argv[1]), entries(sys.argv[2])
for k in sorted(set(old) | set(new)):
    a, b = old.get(k), new.get(k)
    if a is None: print(f'+ {k}\t{b}')
    elif b is None: print(f'- {k}\t{a}')
    elif a != b: print(f'~ {k}\t{a} -> {b}')
