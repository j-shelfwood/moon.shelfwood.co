# moon.shelfwood.co

Interactive map and progression guide for the DayZ **The Moon** terrain (BATTLESQUATCH, Steam Workshop 3853328683),
built from the client mod files: satellite imagery, elevation, placed objects, crash sites, dark zones, portal gates,
the underground complex and loot spawner props. Coordinates read like the in-game GPS (`XXX ZZZ`, 100 m cells).

- `public/` is the site, committed as built; `Dockerfile` serves it with nginx (Coolify, deploys on push to `main`).
- `tools/` holds the extractors and the build. `bun tools/build-map.ts` writes `public/index.html` and `sitemap.xml` from
  `tools/site/` (page shell with the SEO head, `style.css`, `map.js` client, `guide.ts` guide text rendered at build time).
  Building footprints: `python3 -I tools/p3d-bbox.py objects.tsv raw bbox.tsv` then `bun tools/build-buildings.ts`.
  Moonrooms floor plan: `python3 -I tools/unpbo.py raw/moonrooms.pbo <dir>` then
  `uv run --with pillow python3 -I tools/complex-plan.py <dir> public/complex.png public/complex.json` (cuts each segment
  model 1.2 m above its floor; `tools/p3d-lods.py` reads ODOL v56 faces, positions and named selections).
  The build needs the mod's PBOs unpacked into `raw/`, `unpacked/` and `cfg/`, which stay out of the repo.
- The UI is built on talos-ui (`@j_shelfwood/talos-ui`), vendored at a pinned version in `public/vendor/talos-ui/<version>/`
  (the CSS modules the page links plus the Oxanium fonts, copied from the npm tarball). `style.css` holds only what talos
  has no class for. Chrome is monochrome; colour on the map is kept for the keycard levels.
- Locally the site is served by Valet at http://moon.shelfwood.co.test.

Not in the client and therefore not on the map: loot tables, player spawn points, vehicle spawns and live wreck
positions. Those live in the server mission.
