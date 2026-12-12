/**
 * The guide popover, rendered at build time so its text is in the page for readers and search engines alike.
 * Every "show" button carries the layers to switch on and the points to fly to: data-show="k1,k2" data-pts="x,z;x,z".
 * Facts come from the 2026-12-09 mod scripts (see the About tab); the audit of 2026-12-12 corrected the earlier text.
 */
type Pt = [number, number];
const SIZE = 10240;

export function gps(x: number, z: number) {
  const p = (n: number) => String(Math.min(999, Math.max(0, Math.floor(n / 100)))).padStart(3, "0");
  return `GPS ${p(x)} ${p(SIZE - z)}`;
}

function show(label: string, layers: string[], pts: Pt[] = []) {
  return `<button class="go talos-button talos-button--xs talos-button--secondary" data-show="${layers.join(",")}" data-pts="${pts.map(([x, z]) => `${Math.round(x)},${Math.round(z)}`).join(";")}">${label}</button>`;
}

const sw = (c: string) => `<span class="sw" style="background:${c}"></span>`;

export function renderGuide(D: any) {
  const pts = (k: string): Pt[] => D.cats[k].pts.map(([x, z]: number[]) => [x, z]);
  const n = (k: string) => D.cats[k].pts.length;
  const doors = (lvl: number): Pt[] => D.complex.filter((o: any) => o.c === `keycard_door${lvl}`).map((o: any) => [o.x, o.z]);
  const gateName = (i: number) => D.gateNames[i];
  const steps = (items: string[]) => `<ol class="steps">${items.map((s) => `<li>${s}</li>`).join("")}</ol>`;

  const progression = [
    {
      t: "Survive the surface",
      why: "Your suit runs on oxygen. Everything else waits until you can refill it.",
      steps: [
        `Refill O2 canisters and tanks at an <b>oxygen station</b> (${n("oxygen")}). Packs hold 1200 O2 and drain 1 per second (about 20 min), twice as fast with a suit leak. Canisters hold 600, the extended canister 1200, the expedition tank 1800. Refilling a pack from a canister does not work within 2 m of a station. ${show("Show", ["oxygen"], pts("oxygen"))}`,
        `Fill bottles and canteens at <b>water tanks</b> (${n("water")}); you cannot drink from them directly. Hydration and nutrient sachets are given like an IV, so they work with the helmet on. ${show("Show", ["water"], pts("water"))}`,
        `Wear the full kit: approved helmet, suit, a life-support pack with oxygen left, EVA boots and gloves, none ruined. Without it, and outside a pressurized hab, you lose 3 health and 7 shock per second after a 2 s grace (8 s after repairing a kit item). Shock stops at 26, just above knock-out.`,
        `Stay inside the <b>map boundary</b> (300 to 9700 m on both axes). Outside it the HUD reads RADIATION GRADIENT RISING and you lose 1.5 health per second, flat (about 67 s from full). It stops once you are back inside. ${show("Show", ["bound"], [[300, 300], [9700, 9700]])}`,
        `Bring a light into the <b>dark zones</b> (${D.dark.length}): light is cut to almost nothing within the inner radius and fades out towards the edge. ${show("Show", ["dark"], D.dark.map((d: any) => [d.x, d.z]))}`,
        `<b>Moonfall</b> meteor showers: the first 2 to 3¾ h after a restart, then every 4 h, for 10 min (mod defaults; a server can change them). Get under a building, large item or vehicle within 30 m above your head, or take about 3 health and damage to every worn item every 15 to 25 s, plus heavy pain.`,
      ],
    },
    {
      t: "Gear up",
      why: "Loot spawners are fixed props. What they drop is set by the server, which is not in the client files.",
      steps: [
        `Weapons spawners (${n("loot_weapons")}). ${show("Show", ["loot_weapons"], pts("loot_weapons"))}`,
        `Clothes spawners (${n("loot_clothes")}). ${show("Show", ["loot_clothes"], pts("loot_clothes"))}`,
        `Loot crates (${n("crate")}), added in the 2026-12-09 build. ${show("Show", ["crate"], pts("crate"))}`,
        `Tools, pinchbar and container spawners (${n("loot_tools")}). ${show("Show", ["loot_tools"], pts("loot_tools"))}`,
      ],
    },
    {
      t: "Build an oxygen base (electrolyzer)",
      why: "A burning electrolyzer pressurizes a hab: no O2 drain, no suit needed, and the medical and washing actions that only work in a hab.",
      steps: [
        "Find <b>Thermal Lining</b> and an <b>Electrode Lattice</b> as loot and combine them: <i>Assemble Electrolysis Cradle</i>.",
        "Dig <b>Consolidated Regolith</b> with any digging tool (<i>Collect regolith</i>); it works on any ground.",
        `Go to a <b>pressurizable hab</b> (hab_online_single, ${n("hab")}). Each has one <b>fire point</b> about 5 m from it, the only place the electrolyzer can stand. With the cradle in your hands, place it on the fire point: that builds the Molten Regolith Electrolyzer. ${show("Show", ["hab", "firepoint"], pts("hab"))}`,
        "Put regolith in the <b>Chamber</b> slot and light it with a Plasma Spark Initiator, a blowtorch or another igniter (the hand drill does not work).",
        "The hab holds air while the electrolyzer burns. Never have an outer and an inner door open at once: opening an outer door closes the inner one first.",
        "Hab-only: pills, saline, blood, splints, sewing, disinfecting and washing. Bandages, rags, morphine, epinephrine and injectors work anywhere. Med habs (land_medhab) are plain buildings and do not pressurize.",
      ],
    },
    {
      t: "Grow food",
      why: "Cultivation modules need a burning electrolyzer within 15 m.",
      steps: [
        `Deploy a <b>Cultivation Module</b> from its kit within 15 m of your burning electrolyzer. ${show("Show habs", ["hab"], pts("hab"))}`,
        "Plant seed capsules: tomato, pepper, pumpkin, zucchini, cannabis.",
        "The <b>EVA Packet Processor</b> (9V battery, 5 energy per pack) turns an Electrolyte Capsule into a Hydration Pack, a Nutrient Capsule into a Nutrient Gel Pack, or both into a Total Parenteral Pack.",
      ],
    },
    {
      t: "Track the lander crashes",
      why: `Lander wrecks (USSR, USSR crashed, NASA) spawn as server events, mostly at ${D.sites.length} listed sites. Terminals tell you where one is live.`,
      steps: [
        `Visit a <b>crash-locator terminal</b> (${n("terminal")}). Within 300 m it shows the nearest live wreck up to 1500 m away. ${show("Show", ["terminal"], pts("terminal"))}`,
        "Read the two large numbers under <b>CONTACT</b> and enter them in the <b>Crash sites</b> tab: each listed site has its own fixed screen.",
        `Dashes (POSITION UNRESOLVED) mean a wreck more than 75 m from every listed site; NO PERSISTENT RETURN means nothing within 1500 m. ${show("Show sites", ["sites"], D.sites.map((s: any) => [s.x, s.z]))}`,
      ],
    },
    {
      t: "The dust storm and the portal gates",
      why: "One dust storm per restart, at a random moment 2 to 3 h after start, 15 min long including fade in and out (mod defaults). It needs no minimum number of players online and does no harm, but turns the screen grey. It crosses the map from east to west along the middle (z 5120).",
      steps: [
        `Wait at a <b>portal gate</b> (${D.gates.length}). A gate opens when the storm front passes over it: 1 min spin-up, then 2 min teleporting. In order: ${[...D.gates.keys()].sort((a, b) => D.gates[b].x - D.gates[a].x).map(gateName).join(", ")}. Storm music starts when the edge is within 3 km. ${show("Show", ["gates"], D.gates.map((g: any) => [g.x, g.z]))}`,
        "Walk into the beam from the <b>front</b> of the ring; from behind nothing happens. Not in a vehicle, and not unconscious.",
        `Each gate has its own dark <b>arrival room</b> on the east side of the moonrooms. ${show("Show plan", ["u_arrival"], D.gates.map((g: any) => [g.tx, g.tz]))}`,
        `To get out, walk into your room's <b>plume beam</b> (always on): it drops you at one of its surface points (5 by default). ${show("Show", ["plumes"], D.plumes.flatMap((p: any) => p.targets))}`,
      ],
    },
  ];

  let quest = `<p class="lede">The order the mod's scripts imply. Nothing in the mod enforces it.</p>`;
  progression.forEach((s, i) => {
    quest += `<section class="stage"><h3><span class="n">${i + 1}</span>${s.t}</h3><p class="why">${s.why}</p>${steps(s.steps)}</section>`;
  });
  quest += `<section class="stage"><h3><span class="n">7</span>Moonrooms and the LTV1</h3><p class="why">Keycards from the dark zones open the doors of the underground complex. The <b>Keycards &amp; complex</b> tab has the floor plan and a route per card.</p></section>`;

  const wings = `<p class="why">The moonrooms lie under the south-east corner (${gps(9520, 770)}). Three corridors run east to west: north, middle and south wing, joined by a west and an east connector. The three arrival rooms are at the east end of each wing, the LTV1 hall is south of the south wing.</p>`;
  let cards = `<section class="stage"><h3>The floor plan</h3>${wings}
    <p>${show("Open the floor plan", ["moonrooms"], [[9440, 690], [9615, 845]])}</p>
    <p>The corridors are open from every arrival room. Each keycard door leads into one locked room: ${D.cards.map((c: any) => `${sw(c.col)}${c.rooms} ${c.name}`).join(", ")}${D.cards[3].rooms === 1 ? " (the LTV1 hall)" : ""}. The plan tints each room in the colour of the card that opens it.</p><p class="note">Cut 1.2 m above the floor from the segment models in moonrooms.pbo; doors read from the placed keycard and button door objects.</p></section>`;
  cards += `<section class="stage"><h3>A keycard run</h3>${steps([
    "Get the card in its <b>dark zone</b>. Bring a light.",
    "Go to the nearest <b>portal gate</b> and wait for the <b>dust storm</b> to pass over it.",
    "Walk into the beam from the <b>front</b>. You land in that gate's arrival room, in the dark.",
    "Press the <b>button</b> on the arrival room door (it only works from the arrival side), then find a door of your card's colour and <b>swipe at the reader</b>.",
    "Out: walk into your arrival room's <b>plume beam</b>; it puts you on the surface.",
  ])}</section>`;
  for (const c of D.cards) {
    const g = c.gate != null ? D.gates[c.gate] : null;
    const where = c.zone
      ? `${c.pts.length} spawners inside dark zone ${c.zone.n.replace("zone_0", "")} (${gps(c.zone.x, c.zone.z)})`
      : `${c.pts.length} spawners outside the dark zones, near ${c.near}`;
    cards += `<section class="card" style="--c:${c.col}"><h3>${sw(c.col)}L${c.lvl} ${c.name} <span class="note">${c.colour}</span></h3><dl class="talos-dl">
      <dt>Cards</dt><dd>${where}</dd>
      <dt>Gate</dt><dd>${g ? `${gateName(c.gate)}, ${Math.round(c.dist)} m from the zone (${gps(g.x, g.z)})` : "the one nearest the spawner you loot"}</dd>
      <dt>Doors</dt><dd>${c.doors.length} in the moonrooms${c.lvl === 4 ? ", both into the <b>LTV1 hall</b>" : ""}${c.high ? `; ${c.high} of them sit above the corridor ceiling and look unreachable` : ""}</dd></dl>
      <p>${show("Spawners", [c.k, "dark"], c.pts)} ${g ? show("Gate", ["gates", "dark"], [[c.zone.x, c.zone.z], [g.x, g.z]]) : ""} ${show("Rooms and doors", [`u_l${c.lvl}`], c.doors)}</p></section>`;
  }
  cards += `<section class="stage"><h3>Door rules</h3><ul class="steps">
    <li>A card opens only doors of its own colour; a higher card does not open lower doors. Cards are not used up, but a ruined card cannot swipe. Lockpicks do not fit.</li>
    <li>A swiped door stays unlocked for everyone, also across restarts; anyone can close it again.</li>
    <li>Every keycard and button door relocks once a dust storm has ended, no storm or gate is active and no living player is inside. Whoever was seen inside before that reset and logs back in is moved up to a plume exit.</li></ul></section>`;
  cards += `<section class="stage"><h3>End-game: fly the LTV1 "Selene"</h3>${steps([
    `Get a <b style="color:#2979ff">Vaporum (blue)</b> card and open one of the two blue doors into the <b>LTV1 hall</b> under the vertical tunnel. ${show("Show pad", ["u_l4", "u_ltv1"], [[D.ltv1.x, D.ltv1.z], ...doors(4)])}`,
    `It spawns empty when the pad is clear, nobody is within 38 m and fewer than ${D.ltv1.max} exist. Bring a <b>Sealed Power Cell</b> (8 kg) from a sealed cell spawner near Undercroft for the Power Cell slot; the Rover Power Cell does not fit. ${show("Show", ["sealed"], pts("sealed"))}`,
    "Fill the four <b>Regolith Hoppers</b> with consolidated regolith (3 each, 12 total). A piece lasts about 250 s of steady hover, so a full load is about 50 min; boosting burns more than twice as fast, idling on the pad a third. The piece being burned is lost on a restart.",
    "With both doors shut and the engine on, the cabin is pressurized. The cell cannot be removed while the engine runs.",
    `Fly out through the vertical tunnel: cruise 20 m/s, boost 45 m/s. Taking it off the pad relocks both blue doors and lets a new one spawn.`,
  ])}</section>`;

  let term = `<p class="lede">Each listed site has its own fixed terminal screen. Type the two large numbers under <b>CONTACT</b>.</p>
    <form id="decode" class="row"><input id="fa" class="talos-input talos-input--sm" inputmode="decimal" placeholder="0.27" aria-label="First number"><input id="fb" class="talos-input talos-input--sm" inputmode="decimal" placeholder="0.66" aria-label="Second number"><button class="talos-button talos-button--sm">Find</button></form><div id="decr" class="note"></div>
    <h3>Site screens</h3><div class="thumbs">`;
  for (const s of D.sites) term += `<figure data-x="${s.x}" data-z="${s.z}"><img src="${s.img}" alt="Terminal screen for crash ${s.n}: ${s.screen.join(" ")}" loading="lazy" width="256" height="512"><figcaption>${s.n}: <b>${s.screen.map((v: number) => v.toFixed(2)).join(" ")}</b></figcaption></figure>`;
  term += `</div><h3>Terminals</h3><table class="k talos-table talos-table--dense">`;
  D.terms.forEach((t: any, i: number) => (term += `<tr data-x="${t.x}" data-z="${t.z}"><td>T${i + 1} · ${gps(t.x, t.z)}</td><td>${t.sites.length ? t.sites.join(", ") : '<span class="note">no listed site in range</span>'}</td></tr>`));
  term += `</table><p class="note">The terminal refreshes every 2 s while you are within 300 m. The screen numbers are roughly x/10240 and (10240 − z)/10240, but the second reads up to 0.02 high.</p>`;

  const about = `<h3>What this is</h3><p>An interactive map and progression guide for <b>The Moon</b>, a DayZ terrain mod by BATTLESQUATCH (Steam Workshop 3853328683). Everything is read from the mod's client files, build of 2026-12-09: moon.wrp (objects, elevation), the world config, the moonrooms segment models (floor plan), CfgMoonCrashSites, CfgMoonDarkZones and the scripts MoonPortalSpawner, MoonPlumeExits, MoonDustStorm, MoonKeycardDoor, MoonRoomsReset, LTV1Spawner, MoonfallTrigger and the cradle, electrolyzer and hab scripts.</p>
    <h3>Not in the client</h3><p>Loot tables (what spawners drop), player spawn points, vehicle spawns and live wreck positions. Those live in the server mission, and a server can change the event timings quoted here.</p>
    <h3>Coordinates</h3><p>Positions read like the in-game GPS: <b>XXX ZZZ</b> in 100 m cells, first number from the west, second from the north. Type a reading in the search box to jump to its cell. Click the map for the reading (copied to the clipboard), altitude and what is nearby.</p>
    <h3>Keys</h3><p><kbd class="talos-kbd">G</kbd> guide · <kbd class="talos-kbd">L</kbd> layers · <kbd class="talos-kbd">U</kbd> underground · <kbd class="talos-kbd">/</kbd> search · <kbd class="talos-kbd">Esc</kbd> close</p>`;

  return { quest, cards, term, about };
}

/** Questions and answers for the FAQ structured data; each answer is text the guide shows. */
export function faq(D: any) {
  return [
    ["How do I get into the underground complex (moonrooms) on The Moon?", "Wait at a portal gate for the dust storm, which comes once per restart 2 to 3 hours after start. When the storm front passes over the gate it spins up for 1 minute and then teleports for 2 minutes: walk into the beam from the front and you land in that gate's arrival room."],
    ["Where are the keycards on The Moon DayZ map?", D.cards.map((c: any) => `${c.name} (L${c.lvl}, ${c.colour}): ${c.zone ? `dark zone ${c.zone.n.replace("zone_0", "")} at ${gps(c.zone.x, c.zone.z)}` : `outside the dark zones, near ${c.near}`}.`).join(" ")],
    ["What do the crash terminal numbers mean?", "Each listed crash site has a fixed terminal screen with two numbers under CONTACT. Enter them on the map to find the site. Dashes mean the wreck is more than 75 m from every listed site, NO PERSISTENT RETURN means nothing within 1500 m."],
    ["How do I fly the LTV1 Selene?", "Open a blue Vaporum door into the LTV1 hall, fit a Sealed Power Cell and fill the four Regolith Hoppers with consolidated regolith (3 each). A full load lasts about 50 minutes of hover. Fly out through the vertical tunnel."],
    ["How do I refill oxygen on The Moon?", `Refill O2 canisters and tanks at one of the ${D.cats.oxygen.pts.length} oxygen stations. A pack holds 1200 O2 and drains 1 per second, about 20 minutes. A burning electrolyzer in a hab gives you air without the suit.`],
  ];
}
