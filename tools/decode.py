# usage: python3 -I decode.py <dump> <outdir>; writes entries, LZSS-decompresses Cprs entries (method in name suffix "#C<orig>")
import sys, os, base64
def lzss(src, outlen):
    out = bytearray(); i = 0
    while len(out) < outlen and i < len(src):
        flags = src[i]; i += 1
        for bit in range(8):
            if len(out) >= outlen or i >= len(src): break
            if flags & (1 << bit):
                out.append(src[i]); i += 1
            else:
                b1, b2 = src[i], src[i+1]; i += 2
                rpos = len(out) - (b1 | ((b2 & 0xF0) << 4)); rlen = (b2 & 0x0F) + 3
                for _ in range(rlen):
                    out.append(out[rpos] if rpos >= 0 else 0x20); rpos += 1
    return bytes(out[:outlen])
dump, outdir = sys.argv[1], sys.argv[2]; name = None; n = 0
for line in open(dump, encoding='latin-1'):
    line = line.rstrip('\r\n')
    if line.startswith('@@'): name = line[2:]; continue
    if name is None: continue
    data = base64.b64decode(line); rel = name
    if '#C' in rel:
        rel, orig = rel.split('#C'); data = lzss(data, int(orig))
    p = os.path.join(outdir, rel.replace('\\', '/')); os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'wb').write(data); n += 1; name = None
print(n, 'files')
