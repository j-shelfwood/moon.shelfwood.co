// Writes public/buildings.js: a rotated footprint for every placed structure in moon.wrp, from objects.tsv (position
// plus the x/z parts of the aside and dir axes) and bbox.tsv (model bounding box, model space). A corner (lx, lz) lands
// at x + ax*lx + dx*lz, z + az*lx + dz*lz. Rocks, mud decals, terrain masks, ivy and cables are skipped, and so is
// anything under 2 m². Each model entry is "model|enterable|height in m|label". Coordinates are stored as decimetre integers to keep the file small.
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
  support_vertical: "Crater support pillar", craterwall: "Crater wall", largewall_support1: "Wall support", megaframe: "Megaframe",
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
  const [, model, xs, , zs, axs, azs, dxs, dzs] = l.split("\t");
  const m = model.toLowerCase();
  if (SKIP.test(m)) continue;
  const b = bbox.get(m); if (!b) { nobox++; continue; }
  const [minx, miny, minz, maxx, maxy, maxz] = b, x = +xs, z = +zs, ax = +axs, az = +azs, dx = +dxs, dz = +dzs;
  const area = (maxx - minx) * (maxz - minz) * Math.hypot(ax, az) * Math.hypot(dx, dz);
  if (area < 2) { small++; continue; }
  if (!index.has(m)) {
    index.set(m, models.length);
    const id = m.split("\\").pop()!.replace(".p3d", "");
    models.push([id, ENTERABLE.test(m) ? 1 : 0, Math.round(maxy - miny), label(id)].join("|"));
  }
  f.push(index.get(m)!);
  for (const [lx, lz] of [[minx, minz], [maxx, minz], [maxx, maxz], [minx, maxz]])
    f.push(Math.round((x + ax * lx + dx * lz) * 10), Math.round((z + az * lx + dz * lz) * 10));
  kept++;
}
await Bun.write("public/buildings.js", `window.BUILDINGS=${JSON.stringify({ models, f })};`);
console.log(JSON.stringify({ kept, small, nobox, models: models.length, enterable: models.filter((m) => m.split("|")[1] === "1").length, bytes: (await Bun.file("public/buildings.js").size) }));
