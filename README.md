# moon.shelfwood.co

Interactive map and progression guide for the DayZ **The Moon** terrain (BATTLESQUATCH, Steam Workshop 3853328683),
built from the client mod files: satellite imagery, elevation, placed objects, crash sites, dark zones, portal gates,
the underground complex and loot spawner props. Coordinates read like the in-game GPS (`XXX ZZZ`, 100 m cells).

- `public/` is the site, committed as built; `Dockerfile` serves it with nginx (Coolify, deploys on push to `main`).
- `tools/` holds the extractors and the build. `bun tools/build-map.ts` writes `public/index.html`; building footprints come from
  `python3 -I tools/p3d-bbox.py objects.tsv raw bbox.tsv` then `bun tools/build-buildings.ts` (writes `public/buildings.js`); it needs the mod's
  PBOs unpacked into `raw/`, `unpacked/` and `cfg/`, which stay out of the repo.
- Locally the site is served by Valet at http://moon.shelfwood.co.test.

Not in the client and therefore not on the map: loot tables and tiers, player spawn points (the green circles are an
inference), keycard spawns and live wreck positions. Those live in the server mission.
