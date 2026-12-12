/**
 * Client for the Moon map. D (inlined by tools/build-map.ts) holds every extracted fact; the guide text is already in
 * the page, so this file only draws layers, runs the layer panel, search and the guide popover, and answers clicks.
 * Two modes share the map: the surface (satellite and every surface layer) and the underground moonrooms (the floor
 * plan alone, view locked to the complex). Each layer belongs to one mode.
 */
const S = D.size;
const P = (x, z) => [z, x];
const B = [[0, 0], [S, S]];
const map = L.map('map', { crs: L.CRS.Simple, minZoom: -6, maxZoom: 4, zoomSnap: 0.25, zoomControl: false, renderer: L.canvas({ padding: 0.5 }) });
L.control.zoom({ position: 'bottomright' }).addTo(map);
map.createPane('under').style.zIndex = 150;
Object.assign(map.createPane('plan').style, { zIndex: 390, pointerEvents: 'none' });
const surfaceBase = L.layerGroup([L.imageOverlay('satellite.jpg', B, { pane: 'under' })]);
if (D.tiles) L.tileLayer('tiles/{z}/{x}/{y}.jpg', { tileSize: 256, zoomOffset: 6, minNativeZoom: -6, maxNativeZoom: 0, minZoom: -6, maxZoom: 4, bounds: B, noWrap: true }).addTo(surfaceBase);
/** Opening view of the surface: every settlement, crash site and gate. */
const SURFACE_VIEW = L.latLngBounds([...D.names, ...D.sites, ...D.gates].map(o => P(o.x, o.z))).pad(0.05);
const PB = L.latLngBounds(P(...D.plan.bounds[0]), P(...D.plan.bounds[1]));
const underBase = L.layerGroup([L.imageOverlay('complex.png', PB, { pane: 'plan' })]);

// ---------- helpers ----------
function gps(x, z) { const p = n => String(Math.min(999, Math.max(0, Math.floor(n / 100)))).padStart(3, '0'); return `GPS ${p(x)} ${p(S - z)}`; }
function fromGps(gx, gz) { return [gx * 100 + 50, S - gz * 100 - 50]; }
function pos(x, z) { return `<b>${gps(x, z)}</b> <span class="note">(x ${Math.round(x)} z ${Math.round(z)})</span>`; }
function frac(x, z) { return `${(x / S).toFixed(2)} ${((S - z) / S).toFixed(2)}`; }
function heightAt(x, z) {
  const H = window.HEIGHT; if (!H || !H.data) return null;
  const c = Math.floor(x / S * H.w), r = H.rowOrder === 'north' ? Math.floor((S - z) / S * H.h) : Math.floor(z / S * H.h);
  return c < 0 || r < 0 || c >= H.w || r >= H.h ? null : H.min + H.data[r * H.w + c] * H.step;
}
const nearestGate = (x, z) => D.gates.map((g, i) => [i, Math.hypot(g.x - x, g.z - z)]).sort((a, b) => a[1] - b[1])[0];
const zoneAt = (x, z) => D.dark.find(d => Math.hypot(x - d.x, z - d.z) <= d.r);
const cardOfZone = d => D.cards.find(c => c.zone && c.zone.n === d.n);
const label = (x, z, cls, html, anchor) => L.marker(P(x, z), { icon: L.divIcon({ className: cls, html, iconAnchor: anchor }), interactive: false });
/**
 * The map is monochrome except for the keycard levels, whose colours are the game's own (cards, doors, dark-zone rings,
 * room tints). Every other category gets a grey tone here, so its glyph or shape tells it apart and the cards stand out.
 */
const TONE = { hi: '#ffffff', mid: '#c8c8c8', low: '#8f8f8f', dim: '#5f5f5f' };
const CAT_TONE = { oxygen: TONE.hi, water: TONE.hi, terminal: TONE.hi, sealed: TONE.hi, hab: TONE.mid, firepoint: TONE.mid, medhab: TONE.mid, greenhouse: TONE.mid,
  loot_weapons: TONE.hi, loot_clothes: TONE.mid, loot_tools: TONE.low, crate: TONE.dim, garage: TONE.hi, rooms: TONE.mid, lifepod: TONE.low, fuel: TONE.dim, vehicle: '#3a3a3a' };
for (const [k, c] of Object.entries(D.cats)) if (CAT_TONE[k]) c.color = CAT_TONE[k];
const dot = (x, z, col, r = 4.5) => L.circleMarker(P(x, z), { radius: r, color: '#000', weight: 1, fillColor: col, fillOpacity: 0.95 });

// ---------- layer registry: mode, group, key, label, swatch colour, count, default, builder ----------
const LAYERS = [];
let MODE = 'surface';
const def = (group, key, name, col, count, on, build, sub) => LAYERS.push({ mode: 'surface', group, key, name, col, count, on, build, sub });
const defU = (group, key, name, col, count, on, build) => LAYERS.push({ mode: 'under', group, key, name, col, count, on, build });

def('Map', 'hill', 'Hillshade', '#bdbdbd', null, false, () => L.imageOverlay('hillshade.png', B, { opacity: 0.55 }));
if (window.CONTOURS) def('Map', 'contours', 'Contours (elevation)', TONE.mid, null, false, () => {
  const g = L.layerGroup();
  for (const [, pts, major] of window.CONTOURS) L.polyline(pts.map(([x, z]) => P(x, z)), { color: '#fff', weight: major ? 1 : 0.5, opacity: major ? 0.55 : 0.3, interactive: false }).addTo(g);
  return g;
});
def('Map', 'grid', 'GPS grid', TONE.low, null, true, () => {
  const grid = L.layerGroup();
  for (let i = 0; i <= S; i += 1000) {
    const o = { color: '#fff', weight: 0.5, opacity: 0.28, interactive: false };
    L.polyline([P(i, 0), P(i, S)], o).addTo(grid); L.polyline([P(0, S - i), P(S, S - i)], o).addTo(grid);
    if (i < S) { const d = String(i / 100).padStart(3, '0'); for (const [x, z, a] of [[i + 500, S, [10, -4]], [i + 500, 0, [10, 16]], [0, S - i - 500, [34, 6]], [S, S - i - 500, [-6, 6]]]) label(x, z, 'glbl', d, a).addTo(grid); }
  }
  return grid;
});
def('Map', 'bound', 'Map boundary (300 to 9700 m)', TONE.hi, null, true, () => L.rectangle([[D.bounds.min, D.bounds.min], [D.bounds.max, D.bounds.max]], { color: '#fff', weight: 1, opacity: 0.7, dashArray: '2 6', fill: false, interactive: false }));
def('Map', 'towns', 'Settlements', '#ffffff', D.names.length, true, () => {
  const g = L.layerGroup();
  for (const n of D.names) {
    L.circleMarker(P(n.x, n.z), { radius: 3.5, color: '#000', weight: 1.5, fillColor: '#fff', fillOpacity: 1 }).bindPopup(() => nearbyHtml(n.n, n.x, n.z)).addTo(g);
    label(n.x, n.z, 'lbl', n.n, [-6, 7]).addTo(g);
  }
  return g;
});

/** Building footprints from moon.wrp (tools/build-buildings.ts): fill by model height, white tick towards the front. */
const footprints = (() => {
  if (!window.BUILDINGS) return null;
  const { models, f } = window.BUILDINGS, enter = L.layerGroup(), props = L.layerGroup(), pipes = L.layerGroup(), n = [0, 0, 0];
  const PIPE = /^(pipeline_segment|pipeline_support|largepipe|pipe\d|mooncable)/;
  const HEIGHTS = [[30, '#ffffff', 0.7], [15, '#d0d0d0', 0.5], [8, '#9a9a9a', 0.4], [0, '#6a6a6a', 0.3]];
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  for (let i = 0; i < f.length; i += 9) {
    const [id, kind, hs, name] = models[f[i]].split('|'), h = +hs, c = [];
    for (let k = 1; k < 9; k += 2) c.push([f[i + k] / 10, f[i + k + 1] / 10]);
    const big = kind === '1', [, fill, op] = HEIGHTS.find(([min]) => h >= min);
    const cx = (c[0][0] + c[2][0]) / 2, cz = (c[0][1] + c[2][1]) / 2, fx = (c[2][0] + c[3][0]) / 2, fz = (c[2][1] + c[3][1]) / 2;
    const facing = COMPASS[Math.round(((Math.atan2(fx - cx, fz - cz) * 180 / Math.PI + 360) % 360) / 45) % 8];
    const pipe = !big && PIPE.test(id);
    n[pipe ? 2 : +big]++;
    const g = big ? enter : pipe ? pipes : props;
    L.polygon(c.map(([x, z]) => P(x, z)), { color: big ? '#fff' : '#bdbdbd', weight: big ? 1.4 : 0.6, opacity: big ? 1 : 0.7, fillColor: fill, fillOpacity: op })
      .bindTooltip(`<b>${name}</b>${big ? ' (enterable)' : ''}<br>${h} m tall, front faces ${facing}<br><span style="opacity:.6">${id}</span>`, { sticky: true }).addTo(g);
    if (h >= 8) L.polyline([P(cx, cz), P(fx, fz)], { color: '#000', weight: 2, opacity: 0.9, interactive: false }).addTo(g);
  }
  return { enter, props, pipes, n };
})();
const box = (fill, stroke) => `<span class="lg" style="background:${fill};border-color:${stroke}"></span>`;
const heightLegend = `<div>${box('#ffffffb3', '#fff')}30 m and taller</div><div>${box('#d0d0d080', '#fff')}15 to 30 m</div><div>${box('#9a9a9a66', '#fff')}8 to 15 m</div><div>${box('#6a6a6a4d', '#fff')}under 8 m</div><div>${box('transparent', '#fff')}solid outline: enterable</div><div><span class="lg" style="border:0;height:2px;background:#000;box-shadow:0 0 0 1px #fff6"></span>dark tick: the front</div>`;
if (footprints) {
  def('Map', 'buildings', 'Buildings you can enter', TONE.hi, footprints.n[1], true, () => footprints.enter, heightLegend);
  def('Map', 'pipes', 'Pipelines and cables', TONE.mid, footprints.n[2], true, () => footprints.pipes);
  def('Map', 'props', 'Structures and props', TONE.low, footprints.n[0], false, () => footprints.props);
}

/** Icons for the rarer categories, drawn as dark round badges with the glyph in the category tone; common spawners stay dots. */
const svg = body => `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  oxygen: svg('<rect x="8" y="7" width="8" height="14" rx="3" fill="currentColor" stroke="none"/><path d="M12 7V3M9 3h6"/>'),
  water: svg('<path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z" fill="currentColor" stroke="none"/>'),
  hab: svg('<path d="M4 18a8 8 0 0 1 16 0z"/><path d="M3 18h18"/><path d="M10 18v-3h4v3"/>'),
  firepoint: svg('<path d="M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5.5.3 1.8 1 2.8 2 3.3C12 9 11.5 6 12 3z" fill="currentColor" stroke="none"/>'),
  medhab: svg('<path d="M12 6v12M6 12h12" stroke-width="3.5"/>'),
  greenhouse: svg('<path d="M12 20v-8"/><path d="M12 12c0-4-3-6.5-7-6.5 0 4 3 6.5 7 6.5zM12 11c0-3.5 2.5-6 6.5-6 0 3.5-2.5 6-6.5 6z" fill="currentColor"/>'),
  terminal: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4M7 9l2 2-2 2M11 13h4"/>'),
  key1: 'L1', key2: 'L2', key3: 'L3', key4: 'L4',
  sealed: svg('<rect x="3" y="7" width="15" height="10" rx="1.5"/><path d="M21 10.5v3"/><path d="M11 9l-2 3h3l-2 3" />'),
};
/** Black or white text, whichever reads better on a keycard colour. */
const ink = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#000' : '#fff'; };
/** Keycards are card-shaped badges in their level colour; the rest are round badges with a glyph. */
const isCard = k => /^key\d$/.test(k);
const badge = (k, col, size = 24) => isCard(k)
  ? `<span class="badge card" style="width:${Math.round(size * 1.25)}px;height:${Math.round(size * 0.85)}px;font-size:${Math.round(size * 0.45)}px;background:${col};color:${ink(col)}">${ICONS[k]}</span>`
  : `<span class="badge" style="width:${size}px;height:${size}px;background:#000000d9;border-color:${col};color:${col}">${ICONS[k]}</span>`;
const iconMarker = (x, z, k, col) => {
  const [w, h] = isCard(k) ? [30, 20] : [24, 24];
  return L.marker(P(x, z), { icon: L.divIcon({ className: '', html: badge(k, col), iconSize: [w, h], iconAnchor: [w / 2, h / 2], popupAnchor: [0, -h / 2] }), zIndexOffset: isCard(k) ? 500 : 0 });
};
const catLayer = k => () => {
  const g = L.layerGroup(), c = D.cats[k];
  for (const [x, z, m] of c.pts) {
    let extra = '';
    if (k === 'terminal') { const t = D.terms.find(t => t.x === x && t.z === z); extra = `<br>Listed sites in range (1500 m): ${t && t.sites.length ? t.sites.join(', ') : 'none'}`; }
    (ICONS[k] ? iconMarker(x, z, k, c.color) : dot(x, z, c.color)).bindPopup(`<b>${c.label}</b><br>${m}<br>${pos(x, z)}${extra}`).addTo(g);
  }
  return g;
};
for (const [k, c] of Object.entries(D.cats)) def(c.group, k, c.label, c.color, c.pts.length, c.on, catLayer(k));

def('Events and travel', 'sites', 'Lander crash sites', TONE.hi, D.sites.length, true, () => {
  const g = L.layerGroup();
  for (const s of D.sites) {
    L.circle(P(s.x, s.z), { radius: 75, color: '#fff', weight: 1.5, dashArray: '3 4', fill: false }).addTo(g);
    L.marker(P(s.x, s.z), { icon: L.divIcon({ className: 'site', html: '✈ ' + s.n, iconAnchor: [-8, 6] }) })
      .bindPopup(`<b>Crash site ${s.n}</b><br>${pos(s.x, s.z)}<br>Terminal screen reads <b>${s.screen.map(v => v.toFixed(2)).join(' ')}</b><br><img src="${s.img}" alt="" style="width:160px;margin-top:4px;display:block">`).addTo(g);
  }
  return g;
});
def('Events and travel', 'dark', 'Dark zones', TONE.dim, D.dark.length, true, () => {
  const g = L.layerGroup();
  for (const d of D.dark) {
    const c = cardOfZone(d), col = c ? c.col : TONE.low;
    L.circle(P(d.x, d.z), { radius: d.r, color: col, weight: 2, fillColor: '#000', fillOpacity: 0.3 }).addTo(g);
    L.circle(P(d.x, d.z), { radius: d.inner, color: col, weight: 3, fillColor: '#000', fillOpacity: 0.35 })
      .bindPopup(`<b>Dark zone ${d.n.replace('zone_0', '')}${c ? `: <span style="color:${c.col}">${c.name} keycards (L${c.lvl}, ${c.colour})</span>` : ''}</b><br>${pos(d.x, d.z)}<br>Fully dark within ${d.inner} m, fading out to ${d.r} m.<br>${c ? `Holds all ${c.pts.length} ${c.name} keycard spawners.<br>Nearest gate: <b>${D.gateNames[c.gate]}</b>, ${Math.round(c.dist)} m.` : ''}`).addTo(g);
    if (c) label(d.x, d.z - d.r, 'zlbl', `<span><i style="background:${c.col}"></i>${c.name} cards</span>`, [0, -6]).addTo(g);
  }
  return g;
});
def('Events and travel', 'gates', 'Portal gates', TONE.hi, D.gates.length, true, () => {
  const g = L.layerGroup();
  for (const [i, gt] of D.gates.entries()) {
    const cards = D.cards.filter(c => c.gate === i).map(c => `Nearest gate to the <b style="color:${c.col}">${c.name}</b> dark zone (${Math.round(c.dist)} m).<br>`).join('');
    L.circleMarker(P(gt.x, gt.z), { radius: 9, color: '#fff', weight: 3, fillColor: '#000', fillOpacity: 0.85 })
      .bindPopup(`<b>${D.gateNames[i]}</b><br>${pos(gt.x, gt.z)}<br>${cards}Opens when the dust storm front passes over it: 1 min spin-up, then 2 min teleporting. Walk into the beam from the front of the ring.<br>Lands you in arrival room ${i + 1} of the moonrooms.`).addTo(g);
    label(gt.x, gt.z, 'gate', '◎ ' + D.gateNames[i], [20, -12]).addTo(g);
  }
  return g;
});
def('Events and travel', 'plumes', 'Plume exits (complex to surface)', TONE.mid, D.plumes.length, false, () => {
  const g = L.layerGroup();
  for (const p of D.plumes) {
    L.circleMarker(P(p.x, p.z), { radius: 7, color: TONE.mid, weight: 2, fillColor: '#000', fillOpacity: 0.9 }).bindPopup(`<b>Plume ${p.n} exit beam</b><br>${pos(p.x, p.z)}, east end of arrival room ${p.n} (underground)<br>Always on. Walk into it to go up to one of ${p.targets.length} surface points.`).addTo(g);
    for (const [x, z] of p.targets) {
      L.circleMarker(P(x, z), { radius: 4, color: '#000', weight: 1, fillColor: TONE.mid, fillOpacity: 0.9 }).bindTooltip(`Plume ${p.n} surface exit<br>${gps(x, z)}`).addTo(g);
      L.polyline([P(p.x, p.z), P(x, z)], { color: '#fff', weight: 1, dashArray: '2 8', opacity: 0.3, interactive: false }).addTo(g);
    }
  }
  return g;
});

/** Underground: the floor plan (tools/complex-plan.py) with one layer per card: its doors and the rooms it opens. */
const pin = (x, z, size, fill, ring) => L.marker(P(x, z), { icon: L.divIcon({ className: '', html: `<div class="pin" style="width:${size}px;height:${size}px;background:${fill};border-color:${ring}"></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }) });
const doorShape = (o, col, html) => {
  const [hx, hz] = o.axis === 'z' ? [0.3, 0.8] : [0.8, 0.3];
  return L.rectangle([P(o.x - hx, o.z - hz), P(o.x + hx, o.z + hz)], { color: col, weight: 4, fillColor: col, fillOpacity: 1 }).bindPopup(html);
};
for (const c of D.cards) {
  const doors = D.plan.doors.filter(o => o.lvl === c.lvl), rooms = D.plan.regions.filter(r => r.need && r.need.length === 1 && r.need[0] === c.lvl);
  defU('Keycard rooms', `u_l${c.lvl}`, `L${c.lvl} ${c.name} (${c.colour})`, c.col, `${rooms.length} rooms`, true, () => {
    const g = L.layerGroup([L.imageOverlay(`complex-l${c.lvl}.png`, PB, { pane: 'plan' })]);
    for (const o of doors) {
      const html = o.high ? `<b>${c.name} keycard door</b><br>Placed ${Math.round(o.y - D.plan.floor)} m above the corridor floor, above the ceiling: looks unreachable.`
        : `<b>${c.name} keycard door (L${c.lvl}, ${c.colour})</b><br>${gps(o.x, o.z)}<br>Swipe a ${c.colour} card at the reader. Only ${c.colour} cards open it.`;
      if (o.high) pin(o.x, o.z, 12, c.col, '#000').bindPopup(html).addTo(g); else doorShape(o, c.col, html).addTo(g);
    }
    return g;
  });
}
defU('Getting around', 'u_button', 'Arrival-room button doors', '#ffffff', D.plan.doors.filter(o => o.lvl === 0).length, true, () =>
  L.layerGroup(D.plan.doors.filter(o => o.lvl === 0).map(o => doorShape(o, '#ffffff', '<b>Button door</b><br>Press the button from the arrival side; from outside it does not open.'))));
defU('Getting around', 'u_arrival', 'Arrival points and plume exits', TONE.hi, null, true, () => {
  const g = L.layerGroup();
  for (const [i, gt] of D.gates.entries()) pin(gt.tx, gt.tz, 14, '#000', '#fff').bindPopup(`<b>Arrival room ${i + 1}</b><br>${D.gateNames[i]} drops you here, at one of ${gt.n} points, in the dark.`).addTo(g);
  for (const p of D.plumes) pin(p.x, p.z, 14, TONE.mid, '#000').bindPopup(`<b>Plume ${p.n} exit beam</b><br>East end of arrival room ${p.n}. Always on: walk into it to go up to one of ${p.targets.length} surface points.`).addTo(g);
  return g;
});
defU('Getting around', 'u_ltv1', 'LTV1 "Selene" pad', TONE.hi, null, true, () => pin(D.ltv1.x, D.ltv1.z, 20, '#fff', '#000')
  .bindPopup(`<b>LTV1 "Selene" pad</b> (alt ${Math.round(D.ltv1.y)} m)<br>Behind the two blue Vaporum doors, under the vertical tunnel. A new LTV1 spawns when the pad is clear, nobody is within 38 m and fewer than ${D.ltv1.max} exist.`));
defU('Getting around', 'u_names', 'Room names', TONE.low, null, true, () => L.layerGroup(D.plan.rooms.map(r => label(r.x, r.z, 'room', r.t, [0, 0]))));
const UNDER_LEGEND = `<div class="legend"><div><span class="lg" style="background:#d6dee2;border-color:#d6dee2"></span>wall</div><div><span class="lg" style="background:#78848c;border-color:#78848c"></span>ordinary door</div><div><span class="lg" style="background:#fff;border-color:#000"></span>button door</div><div><span class="lg" style="background:#ffd600;border-color:#000"></span>keycard door, in its card colour</div><div><span class="lg" style="background:#ffd60070;border-color:#ffd600"></span>tinted room: opened by that card</div><div class="note">Cut 1.2 m above the floor. The corridors are open from every arrival room; each keycard door leads into one locked room.</div></div>`;

// ---------- layer state, modes and the panel ----------
/** Saved layer choices record which layers existed at the time, so a layer added later starts at its default. */
const STATE_KEY = 'moon.layers.v4', GROUPS_KEY = 'moon.groups.v1';
const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
const closedGroups = new Set(JSON.parse(localStorage.getItem(GROUPS_KEY) || '["Loot","Other structures"]'));
const wanted = new Set(LAYERS.filter(l => saved && saved.known.includes(l.key) ? saved.on.includes(l.key) : l.on).map(l => l.key));
const built = {};
const layerOf = k => built[k] || (built[k] = LAYERS.find(l => l.key === k).build());
const isOn = k => built[k] && map.hasLayer(built[k]);
function setLayer(k, on) {
  const l = LAYERS.find(l => l.key === k); if (!l) return;
  on ? wanted.add(k) : wanted.delete(k);
  localStorage.setItem(STATE_KEY, JSON.stringify({ on: [...wanted], known: LAYERS.map(l => l.key) }));
  if (l.mode !== MODE) return;
  if (on && !isOn(k)) layerOf(k).addTo(map);
  if (!on && isOn(k)) map.removeLayer(built[k]);
  document.querySelectorAll(`.lay input[data-k="${k}"]`).forEach(b => { b.checked = on; });
  const sub = document.getElementById('sub-' + k); if (sub) sub.hidden = !on;
}
function renderLayerPanel() {
  const groups = [...new Set(LAYERS.filter(l => l.mode === MODE).map(l => l.group))];
  let h = MODE === 'under' ? UNDER_LEGEND : '';
  for (const grp of groups) {
    const ls = LAYERS.filter(l => l.mode === MODE && l.group === grp), open = !closedGroups.has(grp);
    h += `<section class="grp"><button class="grp-h talos-eyebrow" aria-expanded="${open}" data-g="${grp}"><span>${grp}</span><span class="talos-flag talos-flag--sm" title="layers on">${ls.filter(l => wanted.has(l.key)).length} of ${ls.length} on</span></button><div class="grp-b"${open ? '' : ' hidden'}>`;
    for (const l of ls) {
      h += `<label class="lay">${ICONS[l.key] ? badge(l.key, l.col, 18) : `<span class="sw" style="background:${l.col}"></span>`}<span class="t">${l.name}</span>${l.count != null ? `<span class="ct">${l.count}</span>` : ''}<input type="checkbox" class="talos-switch" data-k="${l.key}"${wanted.has(l.key) ? ' checked' : ''}></label>`;
      if (l.sub) h += `<div class="sub" id="sub-${l.key}"${wanted.has(l.key) ? '' : ' hidden'}>${l.sub}</div>`;
    }
    h += '</div></section>';
  }
  const el = document.getElementById('layer-list'); el.innerHTML = h;
  document.getElementById('layers-title').textContent = MODE === 'under' ? 'Underground layers' : 'Surface layers';
  el.querySelectorAll('.lay input').forEach(b => b.onchange = () => { setLayer(b.dataset.k, b.checked); renderLayerPanel(); });
  el.querySelectorAll('.grp-h').forEach(b => b.onclick = () => {
    closedGroups.has(b.dataset.g) ? closedGroups.delete(b.dataset.g) : closedGroups.add(b.dataset.g);
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...closedGroups])); renderLayerPanel();
  });
}
/** Switch between the surface and the moonrooms: swap base and layers, lock the view to the complex underground. */
const views = {};
function setMode(mode, fit = true) {
  if (mode === MODE && Object.keys(views).length) return;
  if (Object.keys(views).length) views[MODE] = [map.getCenter(), map.getZoom()];
  for (const l of LAYERS) if (built[l.key] && map.hasLayer(built[l.key])) map.removeLayer(built[l.key]);
  map.removeLayer(surfaceBase); map.removeLayer(underBase); map.closePopup();
  MODE = mode;
  const under = mode === 'under';
  map.getContainer().classList.toggle('under', under);
  map.options.minZoom = under ? 0 : -6;
  map.setMaxBounds(null);
  if (fit || !map._loaded) views[mode] ? map.setView(...views[mode], { animate: false }) : under ? map.fitBounds(PB, { animate: false, padding: [20, 20] }) : map.fitBounds(SURFACE_VIEW, { animate: false });
  if (under) map.setMaxBounds(PB.pad(0.25));
  (under ? underBase : surfaceBase).addTo(map);
  for (const l of LAYERS) if (l.mode === mode && wanted.has(l.key)) layerOf(l.key).addTo(map);
  views[mode] = views[mode] || [map.getCenter(), map.getZoom()];
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-current', b.dataset.mode === mode));
  document.getElementById('xy').textContent = under ? 'Underground: the moonrooms, floor at alt 37 m' : '';
  history.replaceState(null, '', under ? '#underground' : location.pathname);
  renderLayerPanel();
}
setMode(location.hash === '#underground' ? 'under' : 'surface');

/** Switch layers on and fly to points: the "show" buttons in the guide call this. "moonrooms" means the underground. */
function show(keys, pts) {
  const under = keys.some(k => k === 'moonrooms' || k.startsWith('u_'));
  setMode(under ? 'under' : 'surface', !pts || !pts.length);
  if (keys.some(k => /^u_l\d$/.test(k))) for (const c of D.cards) setLayer(`u_l${c.lvl}`, keys.includes(`u_l${c.lvl}`));
  for (const k of keys) if (k && k !== 'moonrooms') setLayer(k, true);
  renderLayerPanel();
  if (pts && pts.length) map.flyToBounds(L.latLngBounds(pts.map(([x, z]) => P(x, z))).pad(0.15), { duration: 0.6, maxZoom: under ? 3 : 1 });
}

// ---------- panels: guide (left) and layers (right), one at a time on narrow screens ----------
const narrow = () => innerWidth <= 900;
function setPop(id, open) {
  const el = document.getElementById(id), btn = document.getElementById(id + '-btn');
  if (open && narrow()) for (const other of ['guide', 'layers']) if (other !== id) setPop(other, false);
  el.hidden = !open; btn.setAttribute('aria-expanded', open);
}
for (const id of ['guide', 'layers']) document.getElementById(id + '-btn').onclick = () => setPop(id, document.getElementById(id).hidden);
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => setPop(b.dataset.close, false));
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(t => t.setAttribute('aria-selected', t === b));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === b.dataset.p));
});
document.querySelectorAll('#guide [data-show]').forEach(b => b.onclick = () => {
  const pts = b.dataset.pts ? b.dataset.pts.split(';').map(p => p.split(',').map(Number)) : [];
  show(b.dataset.show.split(','), pts);
  if (narrow()) setPop('guide', false);
});
document.querySelectorAll('#guide [data-x]').forEach(r => r.onclick = () => { setMode('surface', false); map.flyTo(P(+r.dataset.x, +r.dataset.z), 0.5, { duration: 0.6 }); });
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
map.on('click', () => { if (narrow()) { setPop('guide', false); setPop('layers', false); } });

// ---------- crash terminal decoder: each listed site has a fixed screen ----------
document.getElementById('decode').onsubmit = e => {
  e.preventDefault();
  const a = parseFloat(document.getElementById('fa').value.replace(',', '.')), b = parseFloat(document.getElementById('fb').value.replace(',', '.'));
  const out = document.getElementById('decr');
  if (!isFinite(a) || !isFinite(b)) { out.textContent = 'Type both numbers from the screen.'; return; }
  const hits = D.sites.map(s => [s, Math.hypot(s.screen[0] - a, s.screen[1] - b)]).sort((p, q) => p[1] - q[1]);
  const [s, d] = hits[0];
  out.innerHTML = d < 0.005 ? `That is <b>${s.n}</b>, ${gps(s.x, s.z)}.` : `No site shows exactly that; closest is <b>${s.n}</b> (${s.screen.map(v => v.toFixed(2)).join(' ')}).`;
  show(['sites'], []); map.flyTo(P(s.x, s.z), 0, { duration: 0.6 });
};

// ---------- search ----------
const q = document.getElementById('q'), qr = document.getElementById('qr');
let gpsBox, sel = 0;
const items = [...D.names.map(n => ({ n: n.n, x: n.x, z: n.z, k: 'settlement' })), ...D.sites.map(s => ({ n: 'Crash ' + s.n, x: s.x, z: s.z, k: 'crash site' })),
  ...D.gates.map((g, i) => ({ n: D.gateNames[i], x: g.x, z: g.z, k: 'portal gate' })), { n: 'Moonrooms', x: 9520, z: 770, k: 'underground complex', layer: 'moonrooms' },
  ...D.cards.map(c => ({ n: `${c.name} keycards`, x: c.zone ? c.zone.x : c.pts[0][0], z: c.zone ? c.zone.z : c.pts[0][1], k: `L${c.lvl} ${c.colour}`, layer: c.k, pts: c.pts }))];
function results() {
  const v = q.value.trim(), out = [];
  const g = v.match(/^(?:gps\s*)?(\d{3})[\s,]+(\d{3})$/i), m = v.match(/^(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)$/);
  if (g) { const [x, z] = fromGps(+g[1], +g[2]); out.push({ n: `GPS ${g[1]} ${g[2]}`, x, z, k: '100 m cell', gps: true }); }
  if (m && !g) out.push({ n: `x ${m[1]} z ${m[2]}`, x: +m[1], z: +m[2], k: 'metres' });
  if (v) out.push(...items.filter(it => it.n.toLowerCase().includes(v.toLowerCase())).slice(0, 12));
  return out;
}
function renderResults() {
  const r = results(); sel = 0;
  qr.innerHTML = r.map((it, i) => `<div class="res${i ? '' : ' sel'}" role="option" data-i="${i}"><b>${it.n}</b> <span class="note">${it.k} · ${gps(it.x, it.z)}</span></div>`).join('');
  qr.classList.toggle('on', r.length > 0);
  qr.querySelectorAll('.res').forEach(el => el.onmousedown = e => { e.preventDefault(); go(r[+el.dataset.i]); });
  return r;
}
function go(it) {
  if (!it) return;
  qr.classList.remove('on'); q.blur();
  if (gpsBox) map.removeLayer(gpsBox);
  if (it.gps) gpsBox = L.rectangle([P(it.x - 50, it.z - 50), P(it.x + 50, it.z + 50)], { color: '#fff', weight: 2, fillColor: '#fff', fillOpacity: 0.15, interactive: false }).addTo(map);
  if (it.layer === 'moonrooms') return setMode('under');
  setMode('surface', false);
  if (it.pts) return show([it.layer, 'dark'], it.pts);
  map.flyTo(P(it.x, it.z), 1, { duration: 0.6 });
  if (!it.layer) L.popup().setLatLng(P(it.x, it.z)).setContent(nearbyHtml(it.n, it.x, it.z)).openOn(map);
}
q.oninput = renderResults;
q.onfocus = renderResults;
q.onblur = () => setTimeout(() => qr.classList.remove('on'), 100);
q.onkeydown = e => {
  const rows = qr.querySelectorAll('.res');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(rows.length, 1); rows.forEach((r, i) => r.classList.toggle('sel', i === sel)); }
  if (e.key === 'Enter') go(results()[sel]);
  if (e.key === 'Escape') q.blur();
};

// ---------- what is near a point ----------
function nearbyHtml(title, x, z, rad = 300) {
  const h0 = heightAt(x, z);
  let h = `<b>${title}</b><br>${pos(x, z)}${h0 != null ? `, alt ${h0.toFixed(0)} m` : ''}<table class="k talos-table talos-table--dense">`;
  for (const c of Object.values(D.cats)) {
    const n = c.pts.filter(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 <= rad * rad).length;
    if (n) h += `<tr><td><span class="sw" style="background:${c.color}"></span> ${c.label}</td><td>${n}</td></tr>`;
  }
  for (const [k, lab] of [['oxygen', 'Nearest oxygen'], ['water', 'Nearest water'], ['hab', 'Nearest hab']]) {
    const d = Math.min(...D.cats[k].pts.map(([px, pz]) => Math.hypot(px - x, pz - z)));
    if (isFinite(d)) h += `<tr><td>${lab}</td><td>${Math.round(d)} m</td></tr>`;
  }
  const [gi, gd] = nearestGate(x, z), zn = zoneAt(x, z), zc = zn && cardOfZone(zn);
  h += `<tr><td>Nearest gate</td><td>${D.gateNames[gi]}, ${Math.round(gd)} m</td></tr>`;
  if (zn) h += `<tr><td colspan="2"><b>Inside dark zone ${zn.n.replace('zone_0', '')}</b>${zc ? `: <span style="color:${zc.col}">${zc.name} cards</span>` : ''}</td></tr>`;
  return h + `</table><span class="note">within ${rad} m · terminal fractions ${frac(x, z)}</span>`;
}

// ---------- cursor readout, click, keys ----------
const xy = document.getElementById('xy');
map.on('mousemove', e => { if (MODE === 'under') return; const x = e.latlng.lng, z = e.latlng.lat, h = heightAt(x, z); xy.textContent = `${gps(x, z)} · x ${x.toFixed(0)} z ${z.toFixed(0)}${h != null ? ` · alt ${h.toFixed(0)} m` : ''}`; });
map.on('click', e => { if (MODE === 'under') return; const x = e.latlng.lng, z = e.latlng.lat; L.popup().setLatLng(e.latlng).setContent(nearbyHtml(navigator.clipboard ? 'Map point <span class="note">GPS copied</span>' : 'Map point', x, z)).openOn(map); navigator.clipboard?.writeText(gps(x, z).slice(4)).catch(() => {}); });
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'g') document.getElementById('guide-btn').click();
  else if (k === 'l') document.getElementById('layers-btn').click();
  else if (k === 'u') setMode(MODE === 'under' ? 'surface' : 'under');
  else if (k === '/') { e.preventDefault(); q.focus(); }
  else if (k === 'escape') { setPop('guide', false); setPop('layers', false); map.closePopup(); }
});
