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
