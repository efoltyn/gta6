/* layout3d3-metro — the third wave's metro pages: the planned cities' open
   items from the second wave's book (metro-fabric and vehicles chapters).

   Every view finds its place from plan data both builds have (the cities'
   plan records: CBZ.metroCities[...].plan) or a fixed coordinate, so the
   same camera shows the same place before and after. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the plan of one city, as the view's first lines
const city = (id) => `const M = (CBZ.metroCities || []).find((m) => m.id === "${id}"); if (!M) return null; const P = M.plan;`;
// the building of `type` in city `id` whose centre is nearest (x, z), optional extra test `ok`
const pick = (id, type, x, z, ok) => `${city(id)}
const B = P.bldgs.filter((b) => b.type === "${type}" && !b.rot ${ok ? "&& (" + ok + ")" : ""}).sort((a, c) => Math.hypot(a.x - (${x}), a.z - (${z})) - Math.hypot(c.x - (${x}), c.z - (${z})));
const b = B[0]; if (!b) return null;`;
// a building's front (the plan's face letters: n is +z, s is -z)
const front = `const F = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }[b.face] || [0, 1];
const hx = F[0] ? b.w / 2 : 0, hz = F[1] ? b.d / 2 : 0;`;
// cut open from above (roof and storeys over the ground floor sliced off),
// the street at the bottom of the picture, standing the player at the door first
const cutaway = (h) => `${front}
const dx = b.x + F[0] * (hx + 2.5), dz = b.z + F[1] * (hz + 2.5);
return { pos: [b.x + F[0] * 0.6, ${h}, b.z + F[1] * 0.6], look: [b.x, 0, b.z], up: [-F[0], 0, -F[1]], fov: 50, clipY: 2.55,
  stand: [dx, 0.5, dz], steps: 150, settleMs: 2500 };`;

export default layout3dPreset({
  id: "layout3d3-metro",
  title: "The planned cities (third wave)",
  description: "Kingsport, Karvel, Goldspire and Gang City: going into the buildings, Karvel's square and station, the Goldspire moat, the tree nurseries, the mover stations, the car parks and the end of the railway.",
  subjects: [
    // ---------------------------------------------------------------- walk-in
    {
      id: "walkin-terrace", kind: "fake3d", label: "Kingsport: a terrace house, cut open",
      focus: "BEFORE: the terraces were solid boxes with a painted door: cut open, there is nothing inside, not even a floor. AFTER: walk up to the door and the house is real: the hall, the stair, the front room and the kitchen behind it.",
      view: `${pick("kingsport", "row", -3300, 2500, "!b.shop && b.st >= 2")}
${cutaway(24)}`,
    },
    {
      id: "walkin-corner-shop", kind: "fake3d", label: "Kingsport: the corner shop at the end of a terrace",
      focus: "BEFORE: the corner unit had a shop front painted on a solid box. AFTER: you can walk in: the counter, the shelves and the stock, the flat upstairs.",
      view: `${pick("kingsport", "row", -3300, 2500, "b.shop")}
${cutaway(26)}`,
    },
    {
      id: "walkin-walkup", kind: "fake3d", label: "Kingsport: a walk-up block, cut open",
      focus: "BEFORE: a five-storey block of flats was a box: no lobby, no stair, no flats. AFTER: the street door opens on the stair and the flats off the hall, on every storey.",
      view: `${pick("kingsport", "apt", -3300, 2500, "b.w * b.d < 900")}
${cutaway(38)}`,
    },
    {
      id: "walkin-church", kind: "fake3d", label: "Kingsport: a neighbourhood church, cut open",
      focus: "BEFORE: the church was a box with a painted door. AFTER: the nave inside: pews either side of the aisle, the altar on its step at the far end, the font by the door.",
      view: `${pick("kingsport", "civic", -3300, 2500, "b.kind === 'church'")}
${cutaway(34)}`,
    },
    {
      id: "walkin-office", kind: "fake3d", label: "Kingsport: an office building's ground floor",
      focus: "BEFORE: the offices were solid: a painted lobby door on a box. AFTER: the lobby is real: the reception desk facing the door, the stair core and the floors above it.",
      view: `${pick("kingsport", "office", -3700, 3000, "b.st >= 4 && b.st <= 12 && b.w * b.d < 3000")}
${cutaway(46)}`,
    },
    // ---------------------------------------------------------------- Karvel
    {
      id: "karvel-square-air", kind: "layout", label: "Karvel Square from the air",
      focus: "BEFORE: the capital's centre was a whole superblock, 370 m across, paved and empty round one pylon, the backs of ordinary office blocks all round it. AFTER: a square framed by the buildings of a capital: the House of the Republic and its tower, the ministry, the museum and the assembly hall, the hotel and the palace of culture, avenues of trees, the reviewing stand and the flag masts.",
      view: `${city("karvel")} const s = P.square; if (!s) return null; const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2; return H.air(x - 230, z + 330, 190, x, z - 20);`,
    },
    {
      id: "karvel-square-eye", kind: "layout", label: "Karvel Square from the avenue",
      focus: "BEFORE: standing at the edge of the square you saw a field of paving to the far side with one pylon in it. AFTER: the square is a place: the tower and the reviewing stand ahead, the flags, the avenues and the long buildings down both sides.",
      view: `${city("karvel")} const s = P.square; if (!s) return null; const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2; return { pos: [x + 14, 1.7, s.z1 + 6], look: [x, 18, z - 60], fov: 72, stand: [x + 14, 0.5, s.z1 + 6], steps: 90, settleMs: 3000 };`,
    },
    {
      id: "karvel-station", kind: "layout", label: "Karvel Union Station",
      focus: "BEFORE: the capital's station was its train shed alone in the middle of the park, 200 m from any street. AFTER: a stone booking hall with its clock tower against the shed, a square in front of its doors, a garden and a small car park out to the avenue, facing Karvel Square.",
      view: `${city("karvel")} const st = P.stations[0]; if (!st) return null; return H.air(st.x - 170, st.z - 260, 150, st.x, st.z - 90);`,
    },
    // ---------------------------------------------------------------- Goldspire
    {
      id: "goldspire-top", kind: "layout", label: "Goldspire's old town from 700 m",
      focus: "BEFORE: the old town stood in a square of grass 60 to 70 m wide on every side, the city's avenues boxing it in with nothing between. AFTER: the city is built up to it: a frontage of offices faces the avenues all round, with passages through to the old town and a tree-lined walk along its edge.",
      view: `${city("goldspire-ring")} const c = (P.cores || [])[0]; if (!c) return null; return H.top((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, 700);`,
    },
    {
      id: "goldspire-eye", kind: "layout", label: "Goldspire: the avenue along the old town",
      focus: "BEFORE: from the avenue you looked across a wide lawn to the old town's towers. AFTER: the avenue has its street wall: the new frontage on the old town's side of the road.",
      // (from the old town's centre: its padded rect is 22 m smaller on the new build)
      view: `${city("goldspire-ring")} const c = (P.cores || [])[0]; if (!c) return null; const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2; return { pos: [x + 70, 1.7, z + 186], look: [x - 20, 6, z + 156], fov: 70, stand: [x + 70, 0.5, z + 186], steps: 90, settleMs: 3000 };`,
    },
    // ---------------------------------------------------------------- Gang City North
    {
      id: "north-verge-air", kind: "layout", label: "Gang City North: the freeway verge",
      focus: "BEFORE: two blocks by the freeway were planted with trees in rows, a tree every 9 m: they read as a tree nursery. AFTER: a woodland screen: trees in clumps with glades between, thick against the freeway and thinning to open lawn toward the street.",
      view: `${city("citynorth")} const v = P.parks.filter((p) => p.kind === "verge"); if (!v.length) return null; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of v) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1); } const x = (x0 + x1) / 2, z = (z0 + z1) / 2; return H.air(x - 150, z + 170, 95, x, z);`,
    },
    {
      id: "north-verge-top", kind: "layout", label: "Gang City North: the verge from above",
      focus: "BEFORE: from above the trees stood in a grid. AFTER: no rows: groups of trees and open ground.",
      view: `${city("citynorth")} const v = P.parks.filter((p) => p.kind === "verge"); if (!v.length) return null; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of v) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1); } return H.top((x0 + x1) / 2, (z0 + z1) / 2, 330);`,
    },
    // ---------------------------------------------------------------- the mover
    {
      id: "mover-station-air", kind: "fake3d", label: "Kingsport: a Downtown Loop station from above the street",
      focus: "BEFORE: the station was a dark concrete slab round the track with a roof slab on posts and two dark glass boxes. AFTER: side platforms on hammerhead cross-heads, screen doors on the platform edges, glazed screens with mullions and a handrail, a canopy roof with its fascia and a roof light, and the stair tower's glazed bridge.",
      view: `${city("kingsport")} const mv = P.structs && P.structs.mover; if (!mv) return null; const st = mv.stations[1] || mv.stations[0]; const s = Math.sin(st.yaw), c = Math.cos(st.yaw); return Object.assign({ pos: [st.x + s * 34 + c * 24, mv.deckY + 16, st.z + c * 34 - s * 24], look: [st.x, mv.deckY + 1.5, st.z], fov: 55, stand: [st.x + c * 16, 0.5, st.z - s * 16], steps: 90, settleMs: 3000 });`,
    },
    {
      id: "mover-stair-street", kind: "fake3d", label: "Kingsport: the station's stair tower from the pavement",
      focus: "BEFORE: the way up was a solid concrete box with a dark band, joined to nothing. AFTER: a steel-framed glass tower: you see the stair's flights and landings and the lift inside, the street door is an opening, and a glazed bridge crosses from its top landing over the traffic to the platform.",
      view: `${city("kingsport")} const mv = P.structs && P.structs.mover; if (!mv) return null; const st = mv.stations[1] || mv.stations[0]; const s = Math.sin(st.yaw), c = Math.cos(st.yaw); const t = st.stair || { x: st.x + c * 13, z: st.z - s * 13 }; const bT = (t.x - st.x) * c - (t.z - st.z) * s, out = bT >= 0 ? 1 : -1; const px = t.x + c * out * 9 + s * 16, pz = t.z - s * out * 9 + c * 16; return { pos: [px, 1.7, pz], look: [(t.x + st.x) / 2, 7, (t.z + st.z) / 2], fov: 70, stand: [px, 0.5, pz], steps: 90, settleMs: 3000 };`,
    },
    {
      id: "mover-platform", kind: "play", label: "Kingsport: on the platform, after climbing the stair",
      focus: "BEFORE: there was no way up: the station could not be reached on foot. AFTER: walked up the stair tower's four flights and across the bridge, the player stands on the platform: the screen doors, the bench, the name board, the canopy over the track.",
      view: `${city("kingsport")} const mv = P.structs && P.structs.mover; if (!mv) return null; const st = mv.stations[1] || mv.stations[0]; const s = Math.sin(st.yaw), c = Math.cos(st.yaw); const t = st.stair || { x: st.x + c * 13, z: st.z - s * 13 }; const bT = (t.x - st.x) * c - (t.z - st.z) * s, out = bT >= 0 ? 1 : -1; const FL = mv.deckY + 0.75; const px = st.x + c * out * 4.6 + s * 14, pz = st.z - s * out * 4.6 + c * 14; return { pos: [px, FL + 1.65, pz], look: [st.x + c * out * 2.2 - s * 10, FL + 1.3, st.z - s * out * 2.2 - c * 10], fov: 72, stand: [px, FL + 0.2, pz], steps: 60, settleMs: 2500 };`,
    },
    // ---------------------------------------------------------------- car parks
    {
      id: "mall-site-air", kind: "layout", label: "Kingsport: a regional mall and its car park",
      focus: "BEFORE: the mall stood in two fields of bays kerb to kerb across its whole superblock: 3,432 bays, twice what its floor area needs. AFTER: about 1,650 bays for the mall in three double rows each side, a planted divider, and the avenue frontage given to pads: a cinema, restaurants, a bank, an auto centre, an office and a hotel, each with its own few bays.",
      view: `${city("kingsport")} const m = P.bldgs.find((b) => b.type === "mall" && b.shop); if (!m) return null; return H.air(m.x - 300, m.z + 330, 230, m.x, m.z);`,
    },
    {
      id: "mall-site-top", kind: "layout", label: "Karvel: a mall's superblock from 600 m",
      focus: "BEFORE: from above, a superblock of bays round one building. AFTER: the mall's own car park, the pads round the avenues, trees on every divider and along the street.",
      view: `${city("karvel")} const m = P.bldgs.find((b) => b.type === "mall" && b.shop); if (!m) return null; return H.top(m.x, m.z, 600);`,
    },
    {
      id: "garage-block", kind: "layout", label: "Kingsport midtown: the block that was a car park",
      focus: "BEFORE: a whole midtown block was one surface car park, 75 by 175 m of bays between the towers. AFTER: a six-deck multi-storey car park on the block's end, shops along its ground floor, and an office building on the rest of the block.",
      view: `${city("kingsport")} return H.air(-3852 + 150, 3302 + 170, 120, -3852, 3302);`,
    },
    // ---------------------------------------------------------------- the railway
    {
      id: "rail-east-end", kind: "layout", label: "Kingsport: the east end of the main line",
      focus: "BEFORE: past the freight yard the main line ran on 600 m through the fields and stopped dead in the grass at the city's edge. AFTER: the line ends in the freight yard, at buffer stops on its headshunt; the stub into the fields is gone.",
      view: `${city("kingsport")} const r = P.rail.find((q) => !q.yard); if (!r) return null; return H.air(-560, r.at - 150, 85, -830, r.at);`,
    },
    {
      id: "rail-west-end", kind: "layout", label: "Kingsport: the west end of the main line",
      focus: "BEFORE: the line ran on past the works, over the last avenue, and stopped dead in the field at the city's west edge. AFTER: it ends at buffer stops beside the works it serves, short of the avenue.",
      view: `${city("kingsport")} const r = P.rail.find((q) => !q.yard); if (!r) return null; return H.air(-4930, r.at - 120, 62, -5050, r.at);`,
    },
  ],
});
