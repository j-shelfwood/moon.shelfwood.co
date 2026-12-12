#!/usr/bin/env bun
// Builds public/index.html (plus sitemap.xml): Leaflet CRS.Simple map of the @Moon terrain (10240 m) with the guide
// popover rendered in, from tools/site/ (page.html shell, style.css, map.js client, guide.ts guide text).
// Inputs (cwd = moon-map): objects.tsv (tools/parse-wrp.ts), classed.tsv (tools/parse-classed.ts), world_config.cpp,
// moonevents_config.cpp, cfg/moonlight.pbo_cpp, unpacked/moonsdc.pbo/.../MoonPortalSpawner.c,
// public/complex.json + complex.png (tools/complex-plan.py), optional public/tiles/ (tile pyramid).
// Usage: bun tools/build-map.ts
import { existsSync } from "node:fs";
import { faq, renderGuide } from "./site/guide.ts";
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
const dark = [...light.matchAll(/class (zone_\d+)\s*\{[^}]*?positionX = ([\d.]+);\s*positionZ = ([\d.]+);\s*radius = ([\d.]+);\s*inner = ([\d.]+);/g)]
  .map((m) => ({ n: m[1], x: +m[2], z: +m[3], r: +m[4], inner: +m[5] })).filter((d) => d.r > 0);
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

/** Marker categories: key, "label|colour", model regex, on by default, panel group. */
const CATS: [string, string, RegExp, boolean, string][] = [
  ["oxygen", "Oxygen station|#40c4ff", /moon_oxygenstation/, true, "Survival"],
  ["water", "Water tank|#2979ff", /moon_watertank/, true, "Survival"],
  ["hab", "Pressurizable hab|#00897b", /hab_online_single\.p3d/, false, "Survival"],
  ["firepoint", "Electrolyzer fire point|#ff6e40", /squat_building_fireplace/, false, "Survival"],
  ["medhab", "Med hab (not pressurized)|#ff80ab", /medhab/, false, "Survival"],
  ["greenhouse", "Greenhouse|#76ff03", /moon_greenhouse\.p3d/, false, "Survival"],
  ["terminal", "Crash-locator terminal|#00e676", /land_moon_terminal/, true, "Events and travel"],
  ["key1", "Keycard spawner: Marginis (L1)|#ffd600", /moonloot_keycard1/, true, "Keycards"],
  ["key2", "Keycard spawner: Crisium (L2)|#ff1744", /moonloot_keycard2/, true, "Keycards"],
  ["key3", "Keycard spawner: Imbrium (L3)|#00e676", /moonloot_keycard3/, true, "Keycards"],
  ["key4", "Keycard spawner: Vaporum (L4)|#2979ff", /moonloot_keycard4/, true, "Keycards"],
  ["sealed", "Sealed power cell spawner|#e0e0e0", /moonloot_sealedcell/, true, "Keycards"],
  ["loot_weapons", "Weapons spawner|#ff4040", /moonloot_weapons/, false, "Loot"],
  ["loot_clothes", "Clothes spawner|#ff9f40", /moonloot_clothes/, false, "Loot"],
  ["loot_tools", "Tools, pinchbar, containers|#ffd740", /moonloot_(tools|pinchbar|containers)/, false, "Loot"],
  ["crate", "Loot crate|#a1887f", /\\crate_loot\.p3d/, false, "Loot"],
  ["garage", "Garage|#b388ff", /moon_garage/, false, "Other structures"],
  ["rooms", "Bunkers and tunnels|#ea80fc", /mooncomplex\\mc_round_1|bunkers\\bunker|terrainmask_tunnelentrance|moonpartments|underground\\corridor_nexus/, false, "Other structures"],
  ["lifepod", "Lifepods and lander props|#ffab40", /lifepod_crashed|lifepod\.p3d|lander_international|luna16|cf4_rocket/, false, "Other structures"],
  ["fuel", "Fuel tank|#c6ff00", /\\fueltank\.p3d/, false, "Other structures"],
  ["vehicle", "LTU (prop)|#18ffff", /\\ltu\.p3d/, false, "Other structures"],
];
const rows = (await Bun.file("objects.tsv").text()).trim().split("\n").slice(1).map((l) => l.split("\t"));
const cats: Record<string, { label: string; color: string; on: boolean; group: string; pts: [number, number, string][] }> = {};
for (const [k, lc, , on, group] of CATS) { const [label, color] = lc.split("|"); cats[k] = { label, color, on, group, pts: [] }; }
for (const [, model, xs, , zs] of rows) {
  if (model.includes("moon_round1")) continue;
  const x = Math.round(+xs), z = Math.round(+zs);
  if (x < 0 || z < 0 || x > SIZE || z > SIZE) continue;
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
const ltvSrc = await Bun.file("unpacked/moonltv1.pbo/scripts/5_Mission/LTV1Spawner.c").text();
const ltvNum = (k: string) => +ltvSrc.match(new RegExp(`${k}\\s*=\\s*([\\d.]+)`))![1];
const [lx, ly, lz] = ltvSrc.match(/SPAWN_POS\s*=\s*"([\d.]+) ([\d.]+) ([\d.]+)"/)!.slice(1).map(Number);
const ltv1 = { x: lx, y: ly, z: lz, max: ltvNum("MAX_LTV1") };

/** What each site's terminal screen texture shows under CONTACT, read off public/screens (fixed per site, 2026-12-12). */
const SCREENS: Record<number, [number, number]> = { 1: [0.27, 0.66], 2: [0.37, 0.64], 3: [0.07, 0.69], 4: [0.06, 0.6], 5: [0.24, 0.21], 6: [0.3, 0.73], 7: [0.13, 0.68], 8: [0.08, 0.7], 9: [0.24, 0.5] };
for (const s of sites) (s as any).screen = SCREENS[s.i];

const nearestName = (x: number, z: number) => names.map((n) => [n.n, Math.hypot(n.x - x, n.z - z)] as const).sort((a, b) => a[1] - b[1])[0][0];
const gateNames = gates.map((g, i) => `Gate ${i + 1} · ${nearestName(g.x, g.z)}`);
const nearestGate = (x: number, z: number) => gates.map((g, i) => [i, Math.hypot(g.x - x, g.z - z)] as const).sort((a, b) => a[1] - b[1])[0];

/** Keycard levels: the dark zone that holds all of a level's spawners, the gate nearest that zone, and its doors. */
const CARDS = [
  { k: "key1", name: "Marginis", colour: "yellow", col: "#ffd600", lvl: 1 },
  { k: "key2", name: "Crisium", colour: "red", col: "#ff1744", lvl: 2 },
  { k: "key3", name: "Imbrium", colour: "green", col: "#00e676", lvl: 3 },
  { k: "key4", name: "Vaporum", colour: "blue", col: "#2979ff", lvl: 4 },
];
const plan = await Bun.file("public/complex.json").json();
const cards = CARDS.map((c) => {
  const pts = cats[c.k].pts.map(([x, z]) => [x, z] as [number, number]);
  const zone = dark.find((d) => pts.length && pts.every(([x, z]) => Math.hypot(x - d.x, z - d.z) <= d.r)) ?? null;
  const [gate, dist] = zone ? nearestGate(zone.x, zone.z) : [null, null];
  const ds = complex.filter((o) => o.c === `keycard_door${c.lvl}`);
  const near = zone ? null : [...new Set(pts.map(([x, z]) => nearestName(x, z)))].join(", ");
  const rooms = plan.regions.filter((r: any) => r.need?.length === 1 && r.need[0] === c.lvl).length;
  return { ...c, pts, zone, gate, dist, near, rooms, doors: ds.map((o) => [o.x, o.z]), high: ds.filter((o) => o.y > plan.floor + 4).length };
});

/** Room labels for the floor plan: wings by row, connectors and arrival rooms by segment, the LTV1 hall. */
const planRows = [...new Set(plan.cells.map((c: any) => c.z))].filter((z) => plan.cells.filter((c: any) => c.z === z).length >= 4).sort((a: any, b: any) => b - a) as number[];
const WING = ["North wing", "Middle wing", "South wing", "LTV1 hall"];
const westX = Math.min(...plan.cells.map((c: any) => c.x));
const rooms: { t: string; x: number; z: number }[] = planRows.map((z, i) => ({ t: WING[i], x: westX - 12, z: z + 14 }));
for (const [i, g] of gates.entries()) {
  const room = plan.cells.filter((c: any) => c.seg === "seg28").sort((a: any, b: any) => Math.abs(a.z - g.tz) - Math.abs(b.z - g.tz))[0];
  rooms.push({ t: `Arrival ${i + 1}`, x: room.x - 11, z: room.z + 6 });
}
plan.rooms = rooms;

const tiles = existsSync("public/tiles/README.txt");
const data = { size: SIZE, names, sites, dark, gates, gateNames, cats, complex, terms, plumes, ltv1, cards, plan, tiles, bounds: { min: 300, max: 9700 } };
const g = renderGuide(data);
const jsonld = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": "https://moon.shelfwood.co/#site", url: "https://moon.shelfwood.co/", name: "The Moon DayZ Map", inLanguage: "en" },
    { "@type": "Map", "@id": "https://moon.shelfwood.co/#map", url: "https://moon.shelfwood.co/", name: "The Moon DayZ Map: Keycards, Moonrooms Floor Plan & Guide", mapType: "https://schema.org/VenueMap",
      description: "Interactive map of The Moon DayZ mod: keycard locations, the underground moonrooms floor plan, portal gates, crash terminals, oxygen stations and a progression guide.",
      image: "https://moon.shelfwood.co/og.jpg", isPartOf: { "@id": "https://moon.shelfwood.co/#site" }, dateModified: new Date().toISOString().slice(0, 10),
      about: { "@type": "VideoGame", name: "DayZ", gamePlatform: ["PC", "PlayStation", "Xbox"] } },
    { "@type": "FAQPage", mainEntity: faq(data).map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ],
};
const site = (f: string) => Bun.file(new URL(`./site/${f}`, import.meta.url).pathname).text();
const html = (await site("page.html"))
  .replace("/*__CSS__*/", await site("style.css"))
  .replace("/*__JSONLD__*/", JSON.stringify(jsonld).replace(/</g, "\\u003c"))
  .replace("/*__QUEST__*/", g.quest).replace("/*__CARDS__*/", g.cards).replace("/*__TERM__*/", g.term).replace("/*__ABOUT__*/", g.about)
  .replace("/*__DATA__*/null", JSON.stringify(data).replace(/</g, "\\u003c"))
  .replace("/*__JS__*/", await site("map.js"));
await Bun.write("public/index.html", html);
await Bun.write("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://moon.shelfwood.co/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url></urlset>\n`);
const counts = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.pts.length]));
console.log(JSON.stringify({ names: names.length, sites: sites.length, dark: dark.length, gates: gates.length, complex: complex.length, counts, cards: cards.map((c) => [c.name, c.zone?.n ?? c.near, c.gate, c.doors.length, c.high]), tiles, bytes: html.length }));
