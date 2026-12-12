// Writes public/buildings.js: a rotated footprint for every placed structure in moon.wrp, from objects.tsv (position
// plus the x/z parts of the aside, up and dir axes) and bbox.tsv (model bounding box, model space). The footprint spans
// the two model axes that lie most horizontal: aside and dir for upright objects, up and one of them for objects tipped
// on their side (megaframes, crater supports). Rocks, mud decals, terrain masks, ivy and cables are skipped, and so is
// anything under 2 m². Each model entry is "model|enterable|placed height in m|label", one per model and height (scale and tilt change it). Coordinates are stored as decimetre integers to keep the file small.
// Usage: bun tools/build-buildings.ts
const SKIP = /moon_round|rocks\\|moonmud|terrainmask|moon_ivy|mooncable|\\veg\\/;
const ENTERABLE = /\\(land_hab|hab_online|hab_large|medhab|hab2story|legacy_modules|lm_|moon_garage|sheds\\|shed_|land_domepartial|bunker|mooncomplex|moonpartments|moonrooms|underground|globe_storage|midgard|squat_building)/;
const LABELS: Record<string, string> = {
  moonpartments: "Apartment block", land_hab1: "Hab", land_hab1_closed: "Hab (closed)", land_hab1_extended: "Hab (extended)",
  land_hab2story1: "Two-storey hab", land_hab_large1: "Large hab", hab_online_single: "Hab (powered)", medhab: "Medical hab",
  moon_garage: "Garage", shed1_basic: "Shed", shed_extended: "Shed (extended)", land_domepartial: "Partial dome",
  globe_storage: "Globe storage", bunker1: "Bunker", bunker2: "Bunker", squat_building_fireplace: "Squat with fireplace",
  midgard0: "Midgard station", mid_antenna1: "Midgard antenna", mid_antenna2: "Midgard antenna mast", mid_array: "Midgard array",
  mid_generator: "Midgard generator", mc_chunkel: "Moon complex core", corridor_rocktunnel: "Rock tunnel corridor",
  lm_single: "Legacy module", lm_single_capsule: "Legacy capsule", lm_doublecon: "Legacy double module",
  jumbo_tank: "Jumbo tank", supplytank_base: "Supply tank", supplytank_top: "Supply tank", fueltank: "Fuel tank", tank_large: "Large tank",
  midtank: "Tank", land_antenna_large1: "Antenna", land_antenna_large2: "Antenna", antenna_blocky: "Block antenna",
  tower_antennadome: "Antenna dome tower", towerstairs_bottom: "Stair tower", towerstairs_top: "Stair tower", towerstairs_topalt: "Stair tower",
  support_vertical: "Crater support (scaffolding beam)", ms_supportanchor: "Support anchor", craterwall: "Crater wall", largewall_support1: "Wall support", megaframe: "Megaframe (scaffolding)",
  cf4_rocket: "CF4 rocket", luna16: "Luna 16 lander", lander_international: "Lander", lifepod: "Lifepod", lifepod_crashed: "Crashed lifepod",
  lifepod_crashed2: "Crashed lifepod", lifepod_crashed3: "Crashed lifepod", radiator_structure: "Radiator", sca: "SCA unit",
  moon_greenhouse: "Greenhouse", radardish: "Radar dish", crane: "Crane", tram: "Tram", spiderpost: "Spider post", extractor: "Extractor",
  refiner_stack_single: "Refiner stack", solarpanel1: "Solar panel", moon_container_large: "Container", moon_container_small: "Container",
  barrier1: "Barrier", moon_solidfence: "Fence", airlock_cycle: "Airlock", catwalk_tower: "Catwalk tower",
};
const label = (id: string) => LABELS[id] ?? id.replace(/^(land_|moon_|ms_|mc_)/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const bbox = new Map<string, number[]>();
for (const l of (await Bun.file("bbox.tsv").text()).trim().split("\n").slice(1)) {
  const [m, ...v] = l.split("\t"); bbox.set(m, v.map(Number));
}
const models: string[] = [], index = new Map<string, number>(), f: number[] = [];
let kept = 0, small = 0, nobox = 0;
for (const l of (await Bun.file("objects.tsv").text()).split("\n").slice(1)) {
  if (!l) continue;
  const [, model, xs, , zs, axs, azs, dxs, dzs, uxs, uzs, ays, uys, dys] = l.split("\t");
  const m = model.toLowerCase();
  if (SKIP.test(m)) continue;
  const b = bbox.get(m); if (!b) { nobox++; continue; }
  const [minx, miny, minz, maxx, maxy, maxz] = b;
  const [p, q, r] = [[+axs, +azs, minx, maxx], [+uxs, +uzs, miny, maxy], [+dxs, +dzs, minz, maxz]]
    .sort((s, t) => Math.hypot(t[0], t[1]) * (t[3] - t[2]) - Math.hypot(s[0], s[1]) * (s[3] - s[2]));
  const x = +xs + (r[0] * (r[2] + r[3])) / 2, z = +zs + (r[1] * (r[2] + r[3])) / 2;
  const area = Math.abs(p[0] * q[1] - p[1] * q[0]) * (p[3] - p[2]) * (q[3] - q[2]);
  if (area < 2) { small++; continue; }
  const h = Math.round(Math.abs(+ays) * (maxx - minx) + Math.abs(+uys) * (maxy - miny) + Math.abs(+dys) * (maxz - minz));
  const key = `${m}|${h}`;
  if (!index.has(key)) {
    index.set(key, models.length);
    const id = m.split("\\").pop()!.replace(".p3d", "");
    models.push([id, ENTERABLE.test(m) ? 1 : 0, h, label(id)].join("|"));
  }
  f.push(index.get(key)!);
  for (const [lp, lq] of [[p[2], q[2]], [p[3], q[2]], [p[3], q[3]], [p[2], q[3]]])
    f.push(Math.round((x + p[0] * lp + q[0] * lq) * 10), Math.round((z + p[1] * lp + q[1] * lq) * 10));
  kept++;
}
await Bun.write("public/buildings.js", `window.BUILDINGS=${JSON.stringify({ models, f })};`);
console.log(JSON.stringify({ kept, small, nobox, models: models.length, enterable: models.filter((m) => m.split("|")[1] === "1").length, bytes: (await Bun.file("public/buildings.js").size) }));
