#!/usr/bin/env bun
// Writes public/height.js (8-bit quantized 1024x1024 grid, base64) and public/contours.js for file:// loading,
// and prints the median |rock altitude - terrain height| over 2000 rocks as a check.
const meta = await Bun.file("public/height.json").json();
const f = new Float32Array(await Bun.file("public/height.f32").arrayBuffer());
const { w, h, min, max } = meta; const step = (max - min) / 255;
const q = new Uint8Array(w * h); for (let i = 0; i < q.length; i++) q[i] = Math.round((f[i] - min) / step);
await Bun.write("public/height.js", `window.HEIGHT=${JSON.stringify({ w, h, min, step, rowOrder: "south" })};(()=>{const s=atob(${JSON.stringify(Buffer.from(q).toString("base64"))});const a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);window.HEIGHT.data=a})();`);
await Bun.write("public/contours.js", "window.CONTOURS=" + (await Bun.file("public/contours.json").text()) + ";");
const rocks = (await Bun.file("objects.tsv").text()).split("\n").filter((l) => l.includes("moon_round1")).filter((_, i) => i % 400 === 0).slice(0, 2000);
const bil = (x: number, z: number) => { const gx = x / 10, gz = z / 10, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j; const g = (a: number, b: number) => f[Math.min(h - 1, b) * w + Math.min(w - 1, a)]; return g(i, j) * (1 - fx) * (1 - fz) + g(i + 1, j) * fx * (1 - fz) + g(i, j + 1) * (1 - fx) * fz + g(i + 1, j + 1) * fx * fz; };
const d = rocks.map((l) => { const [, , x, y, z] = l.split("\t"); return Math.abs(+y - bil(+x, +z)); }).sort((a, b) => a - b);
console.log(JSON.stringify({ step: +step.toFixed(3), rocks: d.length, medianAbs: +d[d.length >> 1].toFixed(2), p95: +d[Math.floor(d.length * 0.95)].toFixed(2) }));
