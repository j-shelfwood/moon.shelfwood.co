# PAA (Bohemia texture) decoder: top mipmap -> PIL Image.
# Python because Pillow ships the BCn (DXT1/DXT5) decoder; LZO1X is implemented here.
# Usage as module: from paa import load; img = load(path)
import struct, io
from PIL import Image

def lzo1x_decompress(src: bytes, out_len: int) -> bytes:
    # Port of lzo1x_d.ch (safe-free); states mirror its goto labels.
    dst = bytearray(); ip = 0
    def read_len(base):
        nonlocal ip
        n = 0
        while src[ip] == 0:
            n += 255; ip += 1
        n += base + src[ip]; ip += 1
        return n
    def copy_match(m_pos, n):
        for _ in range(n): dst.append(dst[m_pos]); m_pos += 1
    state = 'loop'
    if src[0] > 17:
        t = src[0] - 17; ip = 1
        if t < 4:
            state = 'match_next'
        else:
            dst += src[ip:ip+t]; ip += t; state = 'first_literal_run'
    while True:
        if state == 'loop':
            t = src[ip]; ip += 1
            if t >= 16: state = 'match'; continue
            if t == 0: t = read_len(15)
            dst += src[ip:ip+t+3]; ip += t + 3
            state = 'first_literal_run'; continue
        if state == 'first_literal_run':
            t = src[ip]; ip += 1
            if t >= 16: state = 'match'; continue
            m = len(dst) - 0x0801 - (t >> 2) - (src[ip] << 2); ip += 1
            copy_match(m, 3); state = 'match_done'; continue
        if state == 'match':
            if t >= 64:
                m = len(dst) - 1 - ((t >> 2) & 7) - (src[ip] << 3); ip += 1
                copy_match(m, (t >> 5) + 1)
            elif t >= 32:
                t &= 31
                if t == 0: t = read_len(31)
                m = len(dst) - 1 - ((src[ip] | (src[ip+1] << 8)) >> 2); ip += 2
                copy_match(m, t + 2)
            elif t >= 16:
                m = len(dst) - ((t & 8) << 11)
                t &= 7
                if t == 0: t = read_len(7)
                m -= (src[ip] | (src[ip+1] << 8)) >> 2; ip += 2
                if m == len(dst): break
                copy_match(m - 0x4000, t + 2)
            else:
                m = len(dst) - 1 - (t >> 2) - (src[ip] << 2); ip += 1
                copy_match(m, 2)
            state = 'match_done'; continue
        if state == 'match_done':
            t = src[ip-2] & 3
            if t == 0: state = 'loop'; continue
            state = 'match_next'; continue
        if state == 'match_next':
            dst += src[ip:ip+t]; ip += t
            t = src[ip]; ip += 1
            state = 'match'; continue
    if len(dst) != out_len:
        raise ValueError(f'lzo size {len(dst)} != {out_len}')
    return bytes(dst)

def _dds(w, h, fourcc, data):
    hdr = struct.pack('<4sIIIIIII44xII4sIIIIIIIIII', b'DDS ', 124, 0x1007 | 0x80000, h, w, len(data), 0, 1,
                      32, 4, fourcc, 0, 0, 0, 0, 0, 0x1000, 0, 0, 0, 0)
    return Image.open(io.BytesIO(hdr + data))

def load(path):
    b = open(path, 'rb').read()
    typ = struct.unpack_from('<H', b, 0)[0]; o = 2
    while b[o:o+4] == b'GGAT':
        ln = struct.unpack_from('<I', b, o+8)[0]; o += 12 + ln
    npal = struct.unpack_from('<H', b, o)[0]; o += 2 + npal * 3
    w, h = struct.unpack_from('<HH', b, o); o += 4
    size = b[o] | (b[o+1] << 8) | (b[o+2] << 16); o += 3
    data = b[o:o+size]
    lzo = bool(w & 0x8000); w &= 0x7fff
    fourcc = {0xff01: b'DXT1', 0xff05: b'DXT5'}.get(typ)
    if fourcc is None: raise ValueError(f'unsupported paa type {typ:#x}')
    blk = 8 if fourcc == b'DXT1' else 16
    raw_len = max(1, w // 4) * max(1, h // 4) * blk
    if lzo: data = lzo1x_decompress(data, raw_len)
    return _dds(w, h, fourcc, data).convert('RGB')
