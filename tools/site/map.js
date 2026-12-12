/**
 * Client for the Moon map. D (inlined by tools/build-map.ts) holds every extracted fact; the guide text is already in
 * the page, so this file only draws layers, runs the layer panel, search and the guide popover, and answers clicks.
 */
const S = D.size;
const P = (x, z) => [z, x];
const B = [[0, 0], [S, S]];
const map = L.map('map', { crs: L.CRS.Simple, minZoom: -6, maxZoom: 4, zoomSnap: 0.25, zoomControl: false, renderer: L.canvas({ padding: 0.5 }) });
L.control.zoom({ position: 'bottomright' }).addTo(map);
map.createPane('under').style.zIndex = 150;
/** The floor plan sits above the surface vectors (overlayPane 400) and lets clicks through to nothing below it. */
for (const [pane, z] of [['planbg', 410], ['plan', 420]]) Object.assign(map.createPane(pane).style, { zIndex: z, pointerEvents: 'none' });
L.imageOverlay('satellite.jpg', B, { pane: 'under' }).addTo(map);
if (D.tiles) L.tileLayer('tiles/{z}/{x}/{y}.jpg', { tileSize: 256, zoomOffset: 6, minNativeZoom: -6, maxNativeZoom: 0, minZoom: -6, maxZoom: 4, bounds: B, noWrap: true }).addTo(map);
map.fitBounds([[3000, 300], [9500, 6500]]);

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
const dot = (x, z, col, r = 4.5) => L.circleMarker(P(x, z), { radius: r, color: '#000', weight: 1, fillColor: col, fillOpacity: 0.95 });

// ---------- layer registry: group, key, label, swatch colour, count, default, builder ----------
const LAYERS = [];
const def = (group, key, name, col, count, on, build, sub) => LAYERS.push({ group, key, name, col, count, on, build, sub });

def('Map', 'hill', 'Hillshade', '#bdbdbd', null, false, () => L.imageOverlay('hillshade.png', B, { opacity: 0.55 }));
if (window.CONTOURS) def('Map', 'contours', 'Contours (elevation)', '#ffcc80', null, false, () => {
  const g = L.layerGroup();
  for (const [, pts, major] of window.CONTOURS) L.polyline(pts.map(([x, z]) => P(x, z)), { color: major ? '#ffcc80' : '#ffe0b2', weight: major ? 1.1 : 0.5, opacity: major ? 0.8 : 0.45, interactive: false }).addTo(g);
  return g;
});
def('Map', 'grid', 'GPS grid', '#ffffff', null, true, () => {
  const grid = L.layerGroup();
  for (let i = 0; i <= S; i += 1000) {
    const o = { color: '#fff', weight: 0.7, opacity: 0.3, interactive: false };
    L.polyline([P(i, 0), P(i, S)], o).addTo(grid); L.polyline([P(0, S - i), P(S, S - i)], o).addTo(grid);
    if (i < S) { const d = String(i / 100).padStart(3, '0'); for (const [x, z, a] of [[i + 500, S, [10, -4]], [i + 500, 0, [10, 16]], [0, S - i - 500, [34, 6]], [S, S - i - 500, [-6, 6]]]) label(x, z, 'glbl', d, a).addTo(grid); }
  }
  return grid;
});
def('Map', 'bound', 'Map boundary (300 to 9700 m)', '#ff5252', null, true, () => L.rectangle([[D.bounds.min, D.bounds.min], [D.bounds.max, D.bounds.max]], { color: '#ff5252', weight: 1, dashArray: '4 6', fill: false, interactive: false }));
def('Map', 'towns', 'Settlements', '#ffffff', D.names.length, true, () => {
  const g = L.layerGroup();
  for (const n of D.names) {
    L.circleMarker(P(n.x, n.z), { radius: 4, color: '#fff', weight: 1, fillColor: '#fff', fillOpacity: 1 }).bindPopup(() => nearbyHtml(n.n, n.x, n.z)).addTo(g);
    label(n.x, n.z, 'lbl', n.n, [-6, 7]).addTo(g);
  }
  return g;
});

/** Building footprints from moon.wrp (tools/build-buildings.ts): fill by model height, white tick towards the front. */
const footprints = (() => {
  if (!window.BUILDINGS) return null;
  const { models, f } = window.BUILDINGS, enter = L.layerGroup(), props = L.layerGroup(), n = [0, 0];
  const HEIGHTS = [[30, '#ff1744', 0.75], [15, '#ff9100', 0.6], [8, '#ffd740', 0.45], [0, '#cfd8dc', 0.3]];
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  for (let i = 0; i < f.length; i += 9) {
    const [id, kind, hs, name] = models[f[i]].split('|'), h = +hs, c = [];
    for (let k = 1; k < 9; k += 2) c.push([f[i + k] / 10, f[i + k + 1] / 10]);
    const big = kind === '1', [, fill, op] = HEIGHTS.find(([min]) => h >= min);
    const cx = (c[0][0] + c[2][0]) / 2, cz = (c[0][1] + c[2][1]) / 2, fx = (c[2][0] + c[3][0]) / 2, fz = (c[2][1] + c[3][1]) / 2;
    const facing = COMPASS[Math.round(((Math.atan2(fx - cx, fz - cz) * 180 / Math.PI + 360) % 360) / 45) % 8];
    n[+big]++;
    const g = big ? enter : props;
    L.polygon(c.map(([x, z]) => P(x, z)), { color: big ? '#ffe082' : '#eceff1', weight: big ? 1.2 : 0.8, opacity: big ? 0.95 : 0.85, fillColor: fill, fillOpacity: op })
      .bindTooltip(`<b>${name}</b>${big ? ' (enterable)' : ''}<br>${h} m tall, front faces ${facing}<br><span style="opacity:.6">${id}</span>`, { sticky: true }).addTo(g);
    if (h >= 8) L.polyline([P(cx, cz), P(fx, fz)], { color: '#fff', weight: 2, opacity: 0.9, interactive: false }).addTo(g);
  }
  return { enter, props, n };
})();
const box = (fill, stroke) => `<span class="lg" style="background:${fill};border-color:${stroke}"></span>`;
const heightLegend = `<div>${box('#ff1744bf', '#fff')}30 m and taller</div><div>${box('#ff910099', '#fff')}15 to 30 m</div><div>${box('#ffd74073', '#fff')}8 to 15 m</div><div>${box('#cfd8dc4d', '#fff')}under 8 m</div><div>${box('transparent', '#ffe082')}yellow outline: enterable</div><div><span class="lg" style="border:0;height:2px;background:#fff"></span>white tick: the front</div>`;
if (footprints) {
  def('Map', 'buildings', 'Buildings you can enter', '#ffca28', footprints.n[1], true, () => footprints.enter, heightLegend);
  def('Map', 'props', 'Structures and props', '#90a4ae', footprints.n[0], true, () => footprints.props);
}

const catLayer = k => () => {
  const g = L.layerGroup(), c = D.cats[k];
  for (const [x, z, m] of c.pts) {
    let extra = '';
    if (k === 'terminal') { const t = D.terms.find(t => t.x === x && t.z === z); extra = `<br>Listed sites in range (1500 m): ${t && t.sites.length ? t.sites.join(', ') : 'none'}`; }
    dot(x, z, c.color).bindPopup(`<b>${c.label}</b><br>${m}<br>${pos(x, z)}${extra}`).addTo(g);
  }
  return g;
};
for (const [k, c] of Object.entries(D.cats)) def(c.group, k, c.label, c.color, c.pts.length, c.on, catLayer(k));

def('Events and travel', 'sites', 'Lander crash sites', '#ffeb3b', D.sites.length, true, () => {
  const g = L.layerGroup();
  for (const s of D.sites) {
    L.circle(P(s.x, s.z), { radius: 75, color: '#ffeb3b', weight: 2, fill: false }).addTo(g);
    L.marker(P(s.x, s.z), { icon: L.divIcon({ className: 'site', html: '✈ ' + s.n, iconAnchor: [-8, 6] }) })
      .bindPopup(`<b>Crash site ${s.n}</b><br>${pos(s.x, s.z)}<br>Terminal screen reads <b>${s.screen.map(v => v.toFixed(2)).join(' ')}</b><br><img src="${s.img}" alt="" style="width:160px;margin-top:4px">`).addTo(g);
  }
  return g;
});
def('Events and travel', 'dark', 'Dark zones', '#7e57c2', D.dark.length, true, () => {
  const g = L.layerGroup();
  for (const d of D.dark) {
    const c = cardOfZone(d), col = c ? c.col : '#7e57c2';
    L.circle(P(d.x, d.z), { radius: d.r, color: col, weight: 2, fillColor: '#000', fillOpacity: 0.3 }).addTo(g);
    L.circle(P(d.x, d.z), { radius: d.inner, color: col, weight: 3, fillColor: '#000', fillOpacity: 0.35 })
      .bindPopup(`<b>Dark zone ${d.n.replace('zone_0', '')}${c ? `: <span style="color:${c.col}">${c.name} keycards (L${c.lvl}, ${c.colour})</span>` : ''}</b><br>${pos(d.x, d.z)}<br>Fully dark within ${d.inner} m, fading out to ${d.r} m.<br>${c ? `Holds all ${c.pts.length} ${c.name} keycard spawners.<br>Nearest gate: <b>${D.gateNames[c.gate]}</b>, ${Math.round(c.dist)} m.` : ''}`).addTo(g);
    if (c) label(d.x, d.z, 'zlbl', `<span style="color:${c.col}">■</span> ${c.name} cards`, [40, 8]).addTo(g);
  }
  return g;
});
def('Events and travel', 'gates', 'Portal gates', '#e040fb', D.gates.length, true, () => {
  const g = L.layerGroup();
  for (const [i, gt] of D.gates.entries()) {
    const cards = D.cards.filter(c => c.gate === i).map(c => `Nearest gate to the <b style="color:${c.col}">${c.name}</b> dark zone (${Math.round(c.dist)} m).<br>`).join('');
    L.circleMarker(P(gt.x, gt.z), { radius: 9, color: '#e040fb', weight: 3, fillColor: '#4a148c', fillOpacity: 0.8 })
      .bindPopup(`<b>${D.gateNames[i]}</b><br>${pos(gt.x, gt.z)}<br>${cards}Opens when the dust storm front passes over it: 1 min spin-up, then 2 min teleporting. Walk into the beam from the front of the ring.<br>Lands you in arrival room ${i + 1} of the moonrooms.`).addTo(g);
    label(gt.x, gt.z, 'gate', '◎ ' + D.gateNames[i], [20, -12]).addTo(g);
  }
  return g;
});
def('Events and travel', 'plumes', 'Plume exits (complex to surface)', '#80deea', D.plumes.length, true, () => {
  const g = L.layerGroup();
  for (const p of D.plumes) {
    L.circleMarker(P(p.x, p.z), { radius: 7, color: '#80deea', weight: 2, fillColor: '#006064', fillOpacity: 0.9 }).bindPopup(`<b>Plume ${p.n} exit beam</b><br>${pos(p.x, p.z)}, east end of arrival room ${p.n} (underground)<br>Always on. Walk into it to go up to one of ${p.targets.length} surface points.`).addTo(g);
    for (const [x, z] of p.targets) {
      L.circleMarker(P(x, z), { radius: 4, color: '#80deea', weight: 1, fillColor: '#80deea', fillOpacity: 0.8 }).bindTooltip(`Plume ${p.n} surface exit<br>${gps(x, z)}`).addTo(g);
      L.polyline([P(p.x, p.z), P(x, z)], { color: '#80deea', weight: 1, dashArray: '2 8', opacity: 0.35, interactive: false }).addTo(g);
    }
  }
  return g;
});

/** The moonrooms floor plan (tools/complex-plan.py) at its true position, with doors, rooms and the LTV1 pad on top. */
const LVL = { 1: ['#ffd600', 'Marginis (L1, yellow)'], 2: ['#ff1744', 'Crisium (L2, red)'], 3: ['#00e676', 'Imbrium (L3, green)'], 4: ['#2979ff', 'Vaporum (L4, blue)'] };
def('Underground', 'moonrooms', 'Moonrooms floor plan', '#ea80fc', null, false, () => {
  const pl = D.plan, g = L.layerGroup(), [[x0, z0], [x1, z1]] = pl.bounds;
  L.rectangle([P(x0 - 40, z0 - 40), P(x1 + 40, z1 + 40)], { pane: 'planbg', stroke: false, fillColor: '#0b0c0e', fillOpacity: 0.9, interactive: false }).addTo(g);
  L.imageOverlay('complex.png', [P(x0, z0), P(x1, z1)], { pane: 'plan', className: 'plan' }).addTo(g);
  for (const r of pl.rooms) label(r.x, r.z, 'room', r.t, [0, 0]).addTo(g);
  for (const o of D.complex) {
    const lvl = (o.c.match(/keycard_door(\d)/) || [])[1], high = o.y > pl.floor + 4;
    if (!lvl && o.c !== 'button_door') continue;
    const [col, name] = lvl ? LVL[lvl] : ['#ffffff', 'Arrival-room button door'];
    const note = lvl ? (high ? `<br>Sits ${Math.round(o.y - pl.floor)} m above the corridor floor, above the ceiling: looks unreachable.` : '<br>Swipe a card of this colour at the reader.') : '<br>Press the button from the arrival side.';
    L.marker(P(o.x, o.z), { icon: L.divIcon({ className: '', html: `<div class="door${high ? ' high' : ''}" style="background:${col};width:16px;height:16px">${lvl || '●'}</div>`, iconSize: [16, 16], iconAnchor: [8, 8] }) })
      .bindPopup(`<b>${name}${lvl ? ' keycard door' : ''}</b><br>${gps(o.x, o.z)} · alt ${Math.round(o.y)} m${note}`).addTo(g);
  }
  const pin = (x, z, size, fill, ring) => L.marker(P(x, z), { icon: L.divIcon({ className: '', html: `<div class="pin" style="width:${size}px;height:${size}px;background:${fill};border-color:${ring}"></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }) });
  pin(D.ltv1.x, D.ltv1.z, 20, '#ffab00', '#2979ff')
    .bindPopup(`<b>LTV1 "Selene" pad</b> (alt ${Math.round(D.ltv1.y)} m)<br>${pos(D.ltv1.x, D.ltv1.z)}<br>Behind the two blue Vaporum doors, under the vertical tunnel. A new LTV1 spawns when the pad is clear, nobody is within 38 m and fewer than ${D.ltv1.max} exist.`).addTo(g);
  for (const [i, gt] of D.gates.entries()) pin(gt.tx, gt.tz, 12, '#4a148c', '#e040fb').bindTooltip(`Arrival room ${i + 1}: where ${D.gateNames[i]} drops you (one of ${gt.n} points)`).addTo(g);
  for (const p of D.plumes) pin(p.x, p.z, 14, '#006064', '#80deea').bindPopup(`<b>Plume ${p.n} exit beam</b><br>East end of arrival room ${p.n}. Always on: walk into it to go up to one of ${p.targets.length} surface points.`).addTo(g);
  return g;
});

// ---------- layer state and the panel ----------
const STATE_KEY = 'moon.layers.v2';
const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
const built = {};
const layerOf = k => built[k] || (built[k] = LAYERS.find(l => l.key === k).build());
const isOn = k => built[k] && map.hasLayer(built[k]);
function setLayer(k, on) {
  if (!LAYERS.find(l => l.key === k)) return;
  if (on && !isOn(k)) layerOf(k).addTo(map);
  if (!on && isOn(k)) map.removeLayer(built[k]);
  document.querySelectorAll(`.lay[data-k="${k}"]`).forEach(b => b.setAttribute('aria-pressed', on));
  const sub = document.getElementById('sub-' + k); if (sub) sub.hidden = !on;
  if (k === 'moonrooms') document.getElementById('under-btn').setAttribute('aria-pressed', on);
  localStorage.setItem(STATE_KEY, JSON.stringify(LAYERS.filter(l => isOn(l.key)).map(l => l.key)));
}
(function renderLayerPanel() {
  let h = '', grp = '';
  for (const l of LAYERS) {
    if (l.group !== grp) { grp = l.group; h += `<div class="grp">${grp}</div>`; }
    h += `<button class="lay" data-k="${l.key}" aria-pressed="false"><span class="sw" style="background:${l.col}"></span><span class="t">${l.name}</span>${l.count != null ? `<span class="ct">${l.count}</span>` : ''}</button>`;
    if (l.sub) h += `<div class="sub" id="sub-${l.key}" hidden>${l.sub}</div>`;
  }
  const el = document.getElementById('layer-list'); el.innerHTML = h;
  el.querySelectorAll('.lay').forEach(b => b.onclick = () => setLayer(b.dataset.k, !isOn(b.dataset.k)));
  for (const l of LAYERS) if (saved ? saved.includes(l.key) : l.on) setLayer(l.key, true);
})();

/** Switch layers on and fly to points: the "show" buttons in the guide call this. */
function show(keys, pts) {
  for (const k of keys) if (k) setLayer(k, true);
  if (pts && pts.length) map.flyToBounds(L.latLngBounds(pts.map(([x, z]) => P(x, z))).pad(0.15), { duration: 0.6, maxZoom: keys.includes('moonrooms') ? 3 : 1 });
}

// ---------- popovers: guide (left) and layers (right) ----------
function setPop(id, open) {
  const el = document.getElementById(id), btn = document.getElementById(id + '-btn');
  el.hidden = !open; btn.setAttribute('aria-expanded', open);
  localStorage.setItem('moon.pop.' + id, open ? '1' : '0');
}
const narrow = () => innerWidth <= 700;
for (const id of ['guide', 'layers']) {
  document.getElementById(id + '-btn').onclick = () => { const open = document.getElementById(id).hidden; if (open && narrow()) setPop(id === 'guide' ? 'layers' : 'guide', false); setPop(id, open); };
  const pref = localStorage.getItem('moon.pop.' + id);
  setPop(id, pref ? pref === '1' && !narrow() : !narrow());
}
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
document.querySelectorAll('#guide [data-x]').forEach(r => r.onclick = () => map.flyTo(P(+r.dataset.x, +r.dataset.z), 0.5, { duration: 0.6 }));
document.getElementById('under-btn').onclick = () => {
  const on = !isOn('moonrooms'); setLayer('moonrooms', on);
  if (on) map.flyToBounds([P(...D.plan.bounds[0]), P(...D.plan.bounds[1])], { duration: 0.6 });
};

// ---------- crash terminal decoder: each listed site has a fixed screen ----------
document.getElementById('decode').onsubmit = e => {
  e.preventDefault();
  const a = parseFloat(document.getElementById('fa').value.replace(',', '.')), b = parseFloat(document.getElementById('fb').value.replace(',', '.'));
  const out = document.getElementById('decr');
  if (!isFinite(a) || !isFinite(b)) { out.textContent = 'Type both numbers from the screen.'; return; }
  const hits = D.sites.map(s => [s, Math.hypot(s.screen[0] - a, s.screen[1] - b)]).sort((p, q) => p[1] - q[1]);
  const [s, d] = hits[0];
  out.innerHTML = d < 0.005 ? `That is <b>${s.n}</b>, ${gps(s.x, s.z)}.` : `No site shows exactly that; closest is <b>${s.n}</b> (${s.screen.map(v => v.toFixed(2)).join(' ')}).`;
  setLayer('sites', true); map.flyTo(P(s.x, s.z), 0, { duration: 0.6 });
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
  if (it.gps) gpsBox = L.rectangle([P(it.x - 50, it.z - 50), P(it.x + 50, it.z + 50)], { color: '#ffeb3b', weight: 2, fillOpacity: 0.2, interactive: false }).addTo(map);
  if (it.layer) setLayer(it.layer, true);
  if (it.pts) return show([it.layer, 'dark'], it.pts);
  map.flyTo(P(it.x, it.z), it.layer === 'moonrooms' ? 2 : 1, { duration: 0.6 });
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
  let h = `<b>${title}</b><br>${pos(x, z)}${h0 != null ? `, alt ${h0.toFixed(0)} m` : ''}<table class="k" style="margin-top:4px">`;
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
map.on('mousemove', e => { const x = e.latlng.lng, z = e.latlng.lat, h = heightAt(x, z); xy.textContent = `${gps(x, z)} · x ${x.toFixed(0)} z ${z.toFixed(0)}${h != null ? ` · alt ${h.toFixed(0)} m` : ''}`; });
map.on('click', e => { const x = e.latlng.lng, z = e.latlng.lat; L.popup().setLatLng(e.latlng).setContent(nearbyHtml(gps(x, z), x, z)).openOn(map); navigator.clipboard?.writeText(gps(x, z).slice(4)).catch(() => {}); });
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'g') document.getElementById('guide-btn').click();
  else if (k === 'l') document.getElementById('layers-btn').click();
  else if (k === 'u') document.getElementById('under-btn').click();
  else if (k === '/') { e.preventDefault(); q.focus(); }
  else if (k === 'escape') { setPop('guide', false); setPop('layers', false); map.closePopup(); }
});
