#!/usr/bin/env bun
// Dumps the OPRW classed-object table (class\0 model\0 f32 x, f32 y, f32 z, u32, u32) to TSV.
// Usage: bun tools/parse-classed.ts <x.wrp> <out.tsv> [scanStart] [scanEnd]
const [wrp, out, s0, s1] = Bun.argv.slice(2);
const buf = new Uint8Array(await Bun.file(wrp).arrayBuffer()); const dv = new DataView(buf.buffer);
const start = Number(s0 ?? 0), end = Number(s1 ?? Math.min(buf.length, 20_000_000));
const text = new TextDecoder("latin1").decode(buf.subarray(start, end));
const re = /([A-Za-z][A-Za-z0-9_]*)\0([a-z0-9_\\]+\.p3d)\0/g;
const rows = ["class\tmodel\tx\ty\tz\tu1\tu2"]; let m;
while ((m = re.exec(text))) {
  const o = start + m.index + m[0].length;
  const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
  if (!(x > -1000 && x < 20000 && z > -1000 && z < 20000)) continue;
  rows.push([m[1], m[2], x.toFixed(2), y.toFixed(2), z.toFixed(2), dv.getUint32(o + 12, true), dv.getUint32(o + 16, true)].join("\t"));
}
await Bun.write(out, rows.join("\n") + "\n");
console.error(`classed ${rows.length - 1}`);
