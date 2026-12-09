#!/usr/bin/env bun
// Derapify DayZ config.bin -> config.cpp text. usage: bun derap.ts <in.bin> [out.cpp]
import { readFileSync, writeFileSync } from "node:fs";
const b = readFileSync(process.argv[2]);
const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
if (b.toString("latin1", 0, 4) !== "\0raP") { console.error("not rap"); process.exit(1); }
let o = 0;
const cstr = () => { const e = b.indexOf(0, o); const s = b.toString("latin1", o, e); o = e + 1; return s; };
const cint = () => { let r = 0, sh = 0, x; do { x = b[o++]; r |= (x & 0x7f) << sh; sh += 7; } while (x & 0x80); return r; };
const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
const fl = (f: number) => (Number.isInteger(f) ? f.toString() : parseFloat(f.toPrecision(7)).toString());
function arr(): string {
  const n = cint(); const items: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = b[o++];
    if (t === 0 || t === 4) items.push(q(cstr()));
    else if (t === 1) { items.push(fl(dv.getFloat32(o, true))); o += 4; }
    else if (t === 2) { items.push(dv.getInt32(o, true).toString()); o += 4; }
    else if (t === 3) items.push(arr());
    else throw new Error("arr type " + t + " at " + o);
  }
  return "{" + items.join(",") + "}";
}
function body(at: number, ind: string): string {
  const save = o; o = at; cstr(); const n = cint(); let out = "";
  for (let i = 0; i < n; i++) {
    const t = b[o++];
    if (t === 0) {
      const name = cstr(); const off = dv.getUint32(o, true); o += 4;
      const s2 = o; o = off; const inh = cstr(); o = s2;
      out += `${ind}class ${name}${inh ? ": " + inh : ""}\n${ind}{\n${body(off, ind + "\t")}${ind}};\n`;
    } else if (t === 1) {
      const st = b[o++]; const name = cstr(); let v: string;
      if (st === 0 || st === 4) v = q(cstr()); else if (st === 1) { v = fl(dv.getFloat32(o, true)); o += 4; } else if (st === 2) { v = dv.getInt32(o, true).toString(); o += 4; } else throw new Error("val type " + st);
      out += `${ind}${name} = ${v};\n`;
    } else if (t === 2) { const name = cstr(); out += `${ind}${name}[] = ${arr()};\n`; }
    else if (t === 3) out += `${ind}class ${cstr()};\n`;
    else if (t === 4) out += `${ind}delete ${cstr()};\n`;
    else if (t === 5) { o += 4; const name = cstr(); out += `${ind}${name}[] += ${arr()};\n`; }
    else throw new Error("entry type " + t + " at " + o);
  }
  o = save; return out;
}
const txt = body(16, "");
if (process.argv[3]) writeFileSync(process.argv[3], txt); else process.stdout.write(txt);
