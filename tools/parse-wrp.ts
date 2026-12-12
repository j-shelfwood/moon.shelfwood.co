#!/usr/bin/env bun
// Dumps every object of a DayZ OPRW v32 wrp (Deer Isle) to TSV: id, model, x, y, z.
// Layout observed in deerisle.wrp: model table = u32 count + C strings; object records are
// 64 bytes: u32 2, u32 0, u32 objectId, u32 modelIndex, float[9] rotation, float[3] x,y(alt),z.
// Columns ax az / dx dz: x and z parts of the aside and dir axes (scale included), for rotated footprints;
// ux uz: x and z parts of the up axis, ay uy dy: y parts of all three (objects tipped on their side have dir vertical).
// Usage: bun parse-wrp.ts <x.wrp> <out.tsv> <modelTableOffset> [recordScanStart]
// Offsets: deerisle 0x02d0bf4f 49254203; moon 3902212
const [wrp, out, mt, rs] = Bun.argv.slice(2);
const buf = new Uint8Array(await Bun.file(wrp).arrayBuffer()); const dv = new DataView(buf.buffer);
const td = new TextDecoder("latin1");
const f = (o: number) => dv.getFloat32(o, true);
// model table: find "\0\0<count>dz\" preceding the first .p3d string run
const MODEL_TABLE = Number(mt);
let o = MODEL_TABLE; const nModels = dv.getUint32(o, true); o += 4; const models: string[] = [];
for (let i = 0; i < nModels; i++) { let e = o; while (buf[e]) e++; models.push(td.decode(buf.subarray(o, e))); o = e + 1; }
const isRec = (p: number) => {
  if (dv.getUint32(p, true) !== 2 || dv.getUint32(p + 4, true) !== 0) return false;
  if (dv.getUint32(p + 12, true) >= nModels) return false;
  const q = p + 16, a=f(q),b=f(q+4),c=f(q+8),d=f(q+12),e=f(q+16),g=f(q+20),h=f(q+24),i=f(q+28),j=f(q+32);
  const l0=a*a+b*b+c*c, l1=d*d+e*e+g*g, l2=h*h+i*i+j*j; if (!(l0>0.0025&&l0<400)) return false;
  if (Math.abs(l0-l1)>0.05*l0||Math.abs(l1-l2)>0.05*l0) return false;
  const x = f(q+36), z = f(q+44); return x > -100 && x < 20500 && z > -100 && z < 20500;
};
const lines: string[] = ["id\tmodel\tx\ty\tz\tax\taz\tdx\tdz\tux\tuz\tay\tuy\tdy"]; let p = rs ? Number(rs) : o, n = 0, gaps = 0;
while (p < buf.length - 64) {
  if (isRec(p)) { const q = p + 16; lines.push(`${dv.getUint32(p+8,true)}\t${models[dv.getUint32(p+12,true)]}\t${f(q+36).toFixed(2)}\t${f(q+40).toFixed(2)}\t${f(q+44).toFixed(2)}\t${f(q).toFixed(4)}\t${f(q+8).toFixed(4)}\t${f(q+24).toFixed(4)}\t${f(q+32).toFixed(4)}\t${f(q+12).toFixed(4)}\t${f(q+20).toFixed(4)}\t${f(q+4).toFixed(4)}\t${f(q+16).toFixed(4)}\t${f(q+28).toFixed(4)}`); n++; p += 64; }
  else { p++; gaps++; }
}
await Bun.write(out, lines.join("\n") + "\n");
console.error(`models ${nModels} objects ${n} skippedBytes ${gaps}`);
