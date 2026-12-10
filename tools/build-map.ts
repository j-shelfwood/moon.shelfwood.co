#!/usr/bin/env bun
// Builds public/index.html: Leaflet CRS.Simple map of the @Moon terrain (10240 m) with the progression panel.
// Inputs (cwd = moon-map): objects.tsv (tools/parse-wrp.ts), classed.tsv (tools/parse-classed.ts), world_config.cpp,
// moonevents_config.cpp, cfg/moonlight.pbo_cpp, unpacked/moonsdc.pbo/.../MoonPortalSpawner.c,
// optional public/tiles/ (tile pyramid), public/hillshade.png, public/contours.json, public/height.json + public/height.f32.
// Usage: bun tools/build-map.ts
import { existsSync } from "node:fs";
const SIZE = 10240;
const cfg = await Bun.file("world_config.cpp").text();
const names = [...cfg.matchAll(/name = "([^"]+)";\s*position\[\] = \{([\d.]+),([\d.]+)\};\s*type = "(\w+)"/g)]
  .map((m) => ({ n: m[1], x: +m[2], z: +m[3], t: m[4] }));
const ev = await Bun.file("moonevents_config.cpp").text();
const sites = [...ev.matchAll(/class (Site(\d+))\s*\{\s*x = ([\d.]+);\s*z = ([\d.]+);/g)].map((m) => {
  const x = +m[3], z = +m[4];
  return { n: m[1], i: +m[2], x, z, fx: +(x / SIZE).toFixed(2), fy: +((SIZE - z) / SIZE).toFixed(2), img: `screens/screen_site${m[2]}.jpg` };
});
const light = await Bun.file("cfg/moonlight.pbo_cpp").text();
const dark = [...light.matchAll(/class (zone_\d+)\s*\{[^}]*?positionX = ([\d.]+);\s*positionZ = ([\d.]+);\s*radius = ([\d.]+);/g)]
  .map((m) => ({ n: m[1], x: +m[2], z: +m[3], r: +m[4] })).filter((d) => d.r > 0);
const spawner = await Bun.file("unpacked/moonsdc.pbo/scripts/4_World/MoonPortalSpawner.c").text();
const nums = (block: string) => [...block.replace(/\/\/[^\n]*/g, "").matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => +m[0]);
const gateNums = nums(spawner.match(/GATES =([\s\S]*?)\};/)![1]);
const targetNums = nums(spawner.match(/TARGETS =([\s\S]*?)\};/)![1]);
const plumeSrc = await Bun.file("unpacked/moonsdc.pbo/scripts/4_World/MoonPlumeExits.c").text();
const plumeNums = nums(plumeSrc.match(/PLUMES =([\s\S]*?)\};/)![1]);
const plumeTargets = nums(plumeSrc.match(/TARGETS =([\s\S]*?)\};/)![1]);
const plumes = Array.from({ length: plumeNums.length / 15 }, (_, i) => ({
  n: i + 1, x: plumeNums[i * 15], z: plumeNums[i * 15 + 2],
  targets: Array.from({ length: plumeTargets.length / 4 }, (_, k) => plumeTargets.slice(k * 4, k * 4 + 4)).filter((r) => r[0] === i).map((r) => [r[1], r[2]]),
}));
const gates = [];
// TARGETS rows: gate index, x, altitude, z; each gate has its own plume room with several random points, drawn at their mean
const targets = Array.from({ length: targetNums.length / 4 }, (_, k) => targetNums.slice(k * 4, k * 4 + 4));
for (let i = 0; i * 6 < gateNums.length; i++) {
  const pts = targets.filter((t) => t[0] === i);
  const mean = (j: number) => pts.reduce((a, t) => a + t[j], 0) / pts.length;
  gates.push({ x: gateNums[i * 6], z: gateNums[i * 6 + 2], yaw: gateNums[i * 6 + 3], tx: mean(1), tz: mean(3), n: pts.length });
}

const CATS: [string, string, RegExp, boolean][] = [
  ["oxygen", "Oxygen station|#40c4ff", /moon_oxygenstation/, true],
  ["water", "Water tank|#2979ff", /moon_watertank/, true],
  ["hab", "Pressurizable hab (electrolyzer fire point)|#00e5ff", /hab_online_single\.p3d/, false],
  ["medhab", "Med hab|#ff80ab", /medhab/, false],
  ["terminal", "Crash-locator terminal|#00e676", /land_moon_terminal/, true],
  ["key1", "Keycard spawner: Marginis (L1)|#ffd600", /moonloot_keycard1/, true],
  ["key2", "Keycard spawner: Crisium (L2)|#ff1744", /moonloot_keycard2/, true],
  ["key3", "Keycard spawner: Imbrium (L3)|#00e676", /moonloot_keycard3/, true],
  ["key4", "Keycard spawner: Vaporum (L4)|#2979ff", /moonloot_keycard4/, true],
  ["sealed", "Sealed cell spawner|#e0e0e0", /moonloot_sealedcell/, true],
  ["crate", "Loot crate|#a1887f", /\\crate_loot\.p3d/, false],
  ["loot_weapons", "Loot: weapons|#ff4040", /moonloot_weapons/, false],
  ["loot_clothes", "Loot: clothes|#ff9f40", /moonloot_clothes/, false],
  ["loot_tools", "Loot: tools/pinchbar/containers|#ffd740", /moonloot_(tools|pinchbar|containers|food)/, false],
  ["greenhouse", "Greenhouse|#76ff03", /moon_greenhouse\.p3d/, false],
  ["garage", "Garage|#b388ff", /moon_garage/, false],
  ["rooms", "Bunkers / tunnels / complex parts|#ea80fc", /mooncomplex\\mc_round_1|bunkers\\bunker|terrainmask_tunnelentrance|moonpartments|underground\\corridor_nexus/, false],
  ["lifepod", "Lifepods / lander props|#ffab40", /lifepod_crashed|lifepod\.p3d|lander_international|luna16|cf4_rocket/, false],
  ["fuel", "Fuel tank|#c6ff00", /\\fueltank\.p3d/, false],
  ["vehicle", "LTU (prop)|#18ffff", /\\ltu\.p3d/, false],
];
const rows = (await Bun.file("objects.tsv").text()).trim().split("\n").slice(1).map((l) => l.split("\t"));
const cats: Record<string, { label: string; color: string; on: boolean; pts: [number, number, string][] }> = {};
for (const [k, lc, , on] of CATS) { const [label, color] = lc.split("|"); cats[k] = { label, color, on, pts: [] }; }
const structs: [number, number][] = [];
for (const [, model, xs, , zs] of rows) {
  if (model.includes("moon_round1")) continue;
  const x = Math.round(+xs), z = Math.round(+zs);
  if (x < 0 || z < 0 || x > SIZE || z > SIZE) continue;
  structs.push([x, z]);
  for (const [k, , re] of CATS) if (re.test(model)) { cats[k].pts.push([x, z, model.split("\\").pop()!.replace(".p3d", "")]); break; }
}
// underground complex: keycard doors, arrival-room button doors, room segments (classed table only)
const classed = (await Bun.file("classed.tsv").text()).trim().split("\n").slice(1).map((l) => l.split("\t"));
const complex: { c: string; x: number; y: number; z: number }[] = [];
for (const [c, , xs, ys, zs] of classed) {
  if (/keycard_door|button_door|Land_seg\d+|mc_chunkel/.test(c)) complex.push({ c: c.replace(/^Land_/, ""), x: +(+xs).toFixed(1), y: +(+ys).toFixed(1), z: +(+zs).toFixed(1) });
}
// terminals: which listed sites lie within the 1500 m locator range
const terms = cats.terminal.pts.map(([x, z]) => ({ x, z, sites: sites.filter((s) => Math.hypot(s.x - x, s.z - z) <= 1500).map((s) => s.n) }));
const opt = (p: string) => existsSync(p);
const extras = {
  tiles: opt("public/tiles/README.txt") ? await Bun.file("public/tiles/README.txt").text() : null,
  hillshade: opt("public/hillshade.png"),
  contours: opt("public/contours.json"),
  height: opt("public/height.json") ? await Bun.file("public/height.json").json() : null,
};
// inferred spawn areas: settlements with no placed loot spawner within 600 m and more than 2 km from every dark zone
const LOOT = ["loot_weapons", "loot_clothes", "loot_tools"];
const spawnGuess = names.filter((n: any) =>
  LOOT.every((k) => cats[k].pts.every(([x, z]) => Math.hypot(x - n.x, z - n.z) > 600)) &&
  dark.every((d: any) => Math.hypot(d.x - n.x, d.z - n.z) - d.r > 2000)).map((n: any) => n.n);
const ltvSrc = await Bun.file("unpacked/moonltv1.pbo/scripts/5_Mission/LTV1Spawner.c").text();
const ltvNum = (k: string) => +ltvSrc.match(new RegExp(`${k}\\s*=\\s*([\\d.]+)`))![1];
const [lx, ly, lz] = ltvSrc.match(/SPAWN_POS\s*=\s*"([\d.]+) ([\d.]+) ([\d.]+)"/)!.slice(1).map(Number);
const ltv1 = { x: lx, y: ly, z: lz, max: ltvNum("MAX_LTV1") };
const data = { size: SIZE, names, sites, dark, gates, cats, structs, complex, terms, extras, spawnGuess, plumes, ltv1, bounds: { min: 300, max: 9700 } };
const TILES = `bases['Satellite (sharp tiles)'] = L.tileLayer('tiles/{z}/{x}/{y}.jpg', { tileSize: 256, zoomOffset: 6, minNativeZoom: -6, maxNativeZoom: 0, minZoom: -6, maxZoom: 3, bounds: B, noWrap: true });`;
const html = (await Bun.file(new URL("./map.template.html", import.meta.url).pathname).text())
  .replace("/*__DATA__*/null", JSON.stringify(data)).replace("/*__TILES__*/", extras.tiles ? TILES : "");
await Bun.write("public/index.html", html);
const counts = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.pts.length]));
console.log(JSON.stringify({ spawnGuess, names: names.length, sites: sites.length, dark: dark.length, gates: gates.length, complex: complex.length, terms, counts, extras: Object.fromEntries(Object.entries(extras).map(([k, v]) => [k, !!v])), bytes: html.length }));
