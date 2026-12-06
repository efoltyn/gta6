/* layout3d2-isles.mjs — the island worlds of the other modes (Disaster
   Island, Natural Disaster Survival; The Isles, the archipelago): their
   coast, their buildings' rooms, the venues. Its own stage
   (lib/layout3d-isles-stage.mjs) boots the island modes; the Disaster
   Island pages come first, then the game switches to The Isles once. */
import { layout3dIslesPreset } from "./lib/layout3d-isles-stage.mjs";

// a two-storey house near the middle of Disaster Island (both builds lay the same town)
const HOUSE = `H.bld((b) => b.kind === "house" && b.storeys >= 2)`;
const SHOP = `H.bld((b) => b.kind === "shop" && b.storeys >= 3)`;

export default layout3dIslesPreset({
  id: "layout3d2-isles",
  title: "The island worlds",
  description: "Disaster Island and The Isles: the coast, the rooms inside every building, the bank and the police station",
  subjects: [
    { id: "isle-coast", mode: "survival", kind: "layout",
      label: "Disaster Island from the air",
      focus: "BEFORE: the island is a perfect circle with the same strip of beach all the way round, a coast drawn with a compass. AFTER: headlands and bays, the beach wide in the bays and narrow on the points; the town and the harbour are where they were.",
      view: `return H.top(H.I.cx, H.I.cz + 20, 640);` },
    { id: "isle-hills", mode: "survival", kind: "layout",
      label: "The hills behind the town",
      focus: "BEFORE: the hills were straight-sided cones, each with a sharp round crease where it came out of the grass. AFTER: rounded hills with spurs and an uneven footprint that ease out into the plain; the coast below them is no longer a circle.",
      view: `return H.air(H.I.cx + 330, H.I.cz - 330, 95, H.I.cx + 120, H.I.cz - 120);` },
    { id: "lighthouse", mode: "survival", kind: "fake3d",
      label: "The harbour lighthouse",
      focus: "BEFORE: a plain white tube with a red cone on top: no door, no windows, a ring of posts round nothing and a grey drum for a lantern. AFTER: a tapered tower in its red day-mark bands, a door and a step at its foot, stair windows, a gallery on corbels with a railing, a glazed lantern with the lens inside, a dome with its ventilator ball.",
      view: `const L = H.I.harbour.lighthouse; return H.orbit([L.x, 8, L.z], 27, 215, 10, { fov: 55 });` },
    { id: "house-ground", mode: "survival", kind: "layout",
      label: "A house, ground floor from above",
      focus: "BEFORE: one 100 m2 room: a sofa, a dining table and a bookcase pushed to the walls, the stair standing in the open. AFTER: the stair behind its own wall, a living room at the front, a kitchen-diner with a fitted kitchen behind a wall with a door.",
      view: `return H.plan(${HOUSE}, 0, { tilt: 0.28 });` },
    { id: "house-upstairs", mode: "survival", kind: "layout",
      label: "The same house, upstairs",
      focus: "BEFORE: the whole floor was one bedroom: a bed and a desk in an empty hall. AFTER: a landing corridor along the stair, two bedrooms, a bathroom (bath, WC, basin) and a walk-in closet, each behind its own door.",
      view: `return H.plan(${HOUSE}, 1, { tilt: 0.28 });` },
    { id: "shop-ground", mode: "survival", kind: "layout",
      label: "A shop on the main street, from its door",
      focus: "BEFORE: behind the shop window was somebody's living room (a sofa, a dining table). AFTER: a shop: shelves of goods down the walls, the counter and till at the back, the stockroom door behind it, the stair to the flats behind its wall.",
      view: `const b = ${SHOP}; const F = H.frame(b); return H.eye(b, 0.5, 0.6, F.D - 1, 0.2);` },
    { id: "flats-upstairs", mode: "survival", kind: "layout",
      label: "The flat over that shop",
      focus: "BEFORE: each upper floor was one open bedroom. AFTER: a flat with its own front door off the stair, a hall, a living room, a bathroom and a bedroom.",
      view: `return H.plan(${SHOP}, 2, { tilt: 0.28 });` },
    { id: "church", mode: "survival", kind: "layout",
      label: "St. Mary's church, from the door",
      focus: "BEFORE: the church was furnished as a living room: a sofa and a dining table in a bare hall. AFTER: a nave: pews either side of the aisle facing the altar on its dais, the cross, the lectern.",
      view: `const b = H.bld((b) => b.name === "St. Mary's"); const F = H.frame(b); return H.eye(b, 0.8, 0.3, F.D - 1, 0.3);` },
    { id: "mosque", mode: "survival", kind: "layout",
      label: "The mosque, prayer hall from above",
      focus: "BEFORE: a living room: a sofa and a dining table in an empty hall. AFTER: the prayer hall: the carpet with its rows facing the qibla wall, the mihrab, the minbar, shoe racks by the door.",
      view: `return H.plan(H.bld((b) => b.name === "Mosque"), 0, { tilt: 0.25 });` },
    { id: "school", mode: "survival", kind: "layout",
      label: "The school, upstairs",
      focus: "BEFORE: one bedroom in a hall the size of the building. AFTER: two classrooms off a corridor, desks in rows facing the board, the teacher's desk, toilets.",
      view: `return H.plan(H.bld((b) => b.name === "School"), 1, { tilt: 0.25 });` },
    { id: "warehouse", mode: "survival", kind: "layout",
      label: "A harbour warehouse",
      focus: "BEFORE: the warehouse was a living room: a sofa, a coffee table, a dining table. AFTER: pallet racking in rows with loads on every level, aisles, a pallet truck, the site office in its corner.",
      view: `return H.plan(H.bld((b) => b.kind === "shed"), 0, { tilt: 0.25 });` },
    { id: "tower-lobby", mode: "survival", kind: "layout",
      label: "An office tower's lobby",
      focus: "BEFORE: the lift in the middle of an empty box, one table in a corner: nobody to ask, nowhere to wait. AFTER: a reception counter beside the walk in from the door with its chair behind, a waiting sofa and armchairs round a table on a rug, the building's directory on the lift core, palms by the door.",
      view: `return H.plan(H.bld((b) => b.kind === "tower"), 0, { tilt: 0.25 });` },
    { id: "bank-upstairs", mode: "archipelago", kind: "layout",
      label: "The Isles: the bank's first floor",
      focus: "BEFORE: the floor over the bank was somebody's bedroom (the police station's too). AFTER: the bank's offices off a corridor: desks, a meeting room, files, toilets.",
      view: `return H.plan(H.use("bank"), 1, { tilt: 0.28 });` },
    { id: "isles-flat", mode: "archipelago", kind: "layout",
      label: "The Isles: a flat to rent over the shops",
      focus: "BEFORE: the bed stood in the open next to the sofa. AFTER: the bedroom behind its own wall and door, off a little lobby by the bathroom.",
      view: `return H.plan(H.use("apartments"), 2, { tilt: 0.28 });` },
  ],
});
