// Writes public/buildings.js: a rotated footprint for every placed structure in moon.wrp, from objects.tsv (position
// plus the x/z parts of the aside and dir axes) and bbox.tsv (model bounding box, model space). A corner (lx, lz) lands
// at x + ax*lx + dx*lz, z + az*lx + dz*lz. Rocks, mud decals, terrain masks, ivy and cables are skipped, and so is
// anything under 2 m². Each model entry is "name|enterable|height in m". Coordinates are stored as decimetre integers to keep the file small.
// Usage: bun tools/build-buildings.ts
const SKIP = /moon_round|rocks\\|moonmud|terrainmask|moon_ivy|mooncable|\\veg\\/;
const ENTERABLE = /\\(land_hab|hab_online|hab_large|medhab|hab2story|legacy_modules|lm_|moon_garage|sheds\\|shed_|land_domepartial|bunker|mooncomplex|moonpartments|moonrooms|underground|globe_storage|midgard|squat_building)/;
const bbox = new Map<string, number[]>();
for (const l of (await Bun.file("bbox.tsv").text()).trim().split("\n").slice(1)) {
  const [m, ...v] = l.split("\t"); bbox.set(m, v.map(Number));
}
const models: string[] = [], index = new Map<string, number>(), f: number[] = [];
let kept = 0, small = 0, nobox = 0;
for (const l of (await Bun.file("objects.tsv").text()).split("\n").slice(1)) {
  if (!l) continue;
  const [, model, xs, , zs, axs, azs, dxs, dzs] = l.split("\t");
  const m = model.toLowerCase();
  if (SKIP.test(m)) continue;
  const b = bbox.get(m); if (!b) { nobox++; continue; }
  const [minx, miny, minz, maxx, maxy, maxz] = b, x = +xs, z = +zs, ax = +axs, az = +azs, dx = +dxs, dz = +dzs;
  const area = (maxx - minx) * (maxz - minz) * Math.hypot(ax, az) * Math.hypot(dx, dz);
  if (area < 2) { small++; continue; }
  if (!index.has(m)) { index.set(m, models.length); models.push(m.split("\\").pop()!.replace(".p3d", "") + (ENTERABLE.test(m) ? "|1" : "|0") + "|" + Math.round(maxy - miny)); }
  f.push(index.get(m)!);
  for (const [lx, lz] of [[minx, minz], [maxx, minz], [maxx, maxz], [minx, maxz]])
    f.push(Math.round((x + ax * lx + dx * lz) * 10), Math.round((z + az * lx + dz * lz) * 10));
  kept++;
}
await Bun.write("public/buildings.js", `window.BUILDINGS=${JSON.stringify({ models, f })};`);
console.log(JSON.stringify({ kept, small, nobox, models: models.length, enterable: models.filter((m) => m.split("|")[1] === "1").length, bytes: (await Bun.file("public/buildings.js").size) }));
