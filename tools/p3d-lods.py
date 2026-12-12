# Reads the polygons of every LOD of a binarised (ODOL v56) DayZ model without a full ODOL parser.
# Two signatures carry the geometry: the face block (u32 nFaces, u32 offset to the sections, u16 0, then nFaces x [u8 n, n x u16 vertex])
# and the vertex positions (u32 count, then count x f32[3], LZO1X-compressed when larger than 1024 bytes).
# LODs are stored in reverse resolution order; each face block is followed by its own position array.
# Usage: python3 -I tools/p3d-lods.py <model.p3d> [--summary]
#   -> JSON {resolutions, bbox, lods: [{faces: [[[x,y,z],...],...], index: [[vertex,...],...], sels: {name: [face,...]}}]}
# Model space: x east, y up, z north (identity placement), relative to the model's bounding centre.
import json, math, re, struct, sys

def lzo(src, ip, out_len):
    """LZO1X decode starting at src[ip]; returns the output, or None when the stream is not valid for out_len bytes."""
    dst = bytearray()
    def rl(base):
        nonlocal ip
        n = 0
        while src[ip] == 0: n += 255; ip += 1
        n += base + src[ip]; ip += 1
        return n
    def cp(m, n):
        if m < 0: raise ValueError
        for _ in range(n): dst.append(dst[m]); m += 1
    try:
        state = 'loop'
        if src[ip] > 17:
            t = src[ip] - 17; ip += 1
            if t < 4: state = 'next'
            else: dst += src[ip:ip + t]; ip += t; state = 'first'
        while len(dst) <= out_len:
            if state == 'loop':
                t = src[ip]; ip += 1
                if t >= 16: state = 'match'; continue
                if t == 0: t = rl(15)
                dst += src[ip:ip + t + 3]; ip += t + 3; state = 'first'; continue
            if state == 'first':
                t = src[ip]; ip += 1
                if t >= 16: state = 'match'; continue
                m = len(dst) - 0x0801 - (t >> 2) - (src[ip] << 2); ip += 1
                cp(m, 3); state = 'done'; continue
            if state == 'match':
                if t >= 64:
                    m = len(dst) - 1 - ((t >> 2) & 7) - (src[ip] << 3); ip += 1; cp(m, (t >> 5) + 1)
                elif t >= 32:
                    t &= 31
                    if t == 0: t = rl(31)
                    m = len(dst) - 1 - ((src[ip] | (src[ip + 1] << 8)) >> 2); ip += 2; cp(m, t + 2)
                elif t >= 16:
                    m = len(dst) - ((t & 8) << 11); t &= 7
                    if t == 0: t = rl(7)
                    m -= (src[ip] | (src[ip + 1] << 8)) >> 2; ip += 2
                    if m == len(dst): return bytes(dst) if len(dst) == out_len else None
                    cp(m - 0x4000, t + 2)
                else:
                    m = len(dst) - 1 - (t >> 2) - (src[ip] << 2); ip += 1; cp(m, 2)
                state = 'done'; continue
            if state == 'done':
                t = src[ip - 2] & 3
                state = 'loop' if t == 0 else 'next'; continue
            if state == 'next':
                dst += src[ip:ip + t]; ip += t; t = src[ip]; ip += 1; state = 'match'; continue
    except (IndexError, ValueError):
        return None
    return None

def faces_at(b, o):
    """A face block at o, as (vertex index lists, end offset), or None."""
    if o + 10 > len(b): return None
    n, size, z = struct.unpack_from('<IIH', b, o)
    if not (1 <= n <= 200000) or z != 0 or size < 7 * n: return None
    p, out = o + 10, []
    for _ in range(n):
        if p + 9 > len(b): return None
        k = b[p]
        if k not in (3, 4): return None
        out.append(struct.unpack_from(f'<{k}H', b, p + 1)); p += 1 + 2 * k
    return out, p

def positions_at(b, o, need, box):
    """A position array of at least `need` vertices at o, inside the model box (1 m slack), or None."""
    if o + 4 > len(b): return None
    n = struct.unpack_from('<I', b, o)[0]
    if not (need <= n <= 200000): return None
    raw = b[o + 4:o + 4 + 12 * n] if 12 * n <= 1024 else lzo(b, o + 4, 12 * n)
    if raw is None or len(raw) != 12 * n: return None
    v = [struct.unpack_from('<3f', raw, 12 * i) for i in range(n)]
    lo, hi = box
    if all(math.isfinite(c) and lo[j] - 1 <= c <= hi[j] + 1 for p in v for j, c in enumerate(p)): return v
    return None

def selections(b, lo, hi, nfaces):
    """Named selections stored uncompressed in [lo, hi): name, u32 n, n x u16 face index (all below nfaces)."""
    out = {}
    for m in re.finditer(rb'([A-Za-z][A-Za-z0-9_]{1,40})\0', b[lo:hi]):
        o = lo + m.end()
        if o + 4 > hi: continue
        n = struct.unpack_from('<I', b, o)[0]
        if not (1 <= n <= 512) or o + 4 + 2 * n > hi: continue
        idx = struct.unpack_from(f'<{n}H', b, o + 4)
        if max(idx) < nfaces and m.group(1).decode() not in out: out[m.group(1).decode()] = list(idx)
    return out

def read(path):
    b = open(path, 'rb').read()
    ver, nl = struct.unpack_from('<2I', b, 4)
    res = list(struct.unpack_from(f'<{nl}f', b, 12))
    bb = struct.unpack_from('<6f', b, 12 + 4 * nl + 48)
    box = (bb[:3], bb[3:])
    blocks, o = [], 12
    while o < len(b) - 10:
        f = faces_at(b, o)
        if f: blocks.append((o, f[0], f[1])); o = f[1]
        else: o += 1
    lods = []
    for i, (o, fl, end) in enumerate(blocks):
        need = max(max(f) for f in fl) + 1
        stop = blocks[i + 1][0] if i + 1 < len(blocks) else len(b)
        pos = None
        for p in range(end, stop - 4):
            pos = positions_at(b, p, need, box)
            if pos: break
        lods.append({'at': o, 'faces': [[[round(c, 3) for c in pos[k]] for k in f] for f in fl] if pos else None,
                     'index': fl, 'nfaces': len(fl), 'nverts': len(pos) if pos else None, 'sels': selections(b, end, stop, len(fl))})
    return {'version': ver, 'resolutions': res, 'bbox': bb, 'lods': lods}

if __name__ == '__main__':
    d = read(sys.argv[1])
    if len(sys.argv) > 2 and sys.argv[2] == '--summary':
        print(json.dumps({**d, 'lods': [{**{k: v for k, v in l.items() if k not in ('faces', 'index', 'sels')}, 'sels': sorted(l['sels'])} for l in d['lods']]}))
    else:
        print(json.dumps(d))
