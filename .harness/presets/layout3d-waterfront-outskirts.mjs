/* layout3d-waterfront-outskirts — the places out past the city: the desert
   roadside stop (motel, diner), the farm (barn, farmhouse, farm stand), the
   beach carts, the snow cabin and the ski lodge. Views find each place from
   fixed coordinates (the world plan's footprints and the farm/snow lots,
   which are seeded and the same on both builds). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const DES = `const F = CBZ.worldFoot("desert"); const CX = F.cx, CZ = F.cz;`;
const MOT = `${DES} const MX = CX + 208, MZ = CZ - 14;`;
const DIN = `${DES} const DX = CX - 146, DZ = CZ - 16;`;
const top = (x, z, h, clip, extra) => `({ pos: [${x}, ${h}, ${z} - 0.01], look: [${x}, 0, ${z}], up: [0, 0, 1], fov: 50, clipY: ${clip}, stand: [${x}, 0.4, ${z} - 6], steps: 60, settleMs: 3000${extra || ""} })`;
const BEACH = `const A = CBZ.city.arena, B = A.shore.beach;`;
const LODGE = (body) => `const all = [].concat(CBZ.city.arena.lots || [], CBZ.city.arena.shopLots || [], CBZ.city.lots || []);
  const l = all.find((l) => l && l.building && /Ski Lodge/.test(String(l.building.name || "")));
  if (!l) return { pos: [360, 30, -3700], look: [360, 3, -3650], stand: [360, 0.4, -3665], steps: 60, settleMs: 3000, again: true };
  const b = l.building; const v = (function () { ${body} })(); v.steps = 60; v.settleMs = 3000; v.again = true; return v;`;

export default layout3dPreset({
  id: "layout3d-waterfront-outskirts",
  title: "Out of town: desert stop, farm, beach, snow",
  description: "The roadside motel and diner, the farm's barn, house and stand, the beach carts, the snow cabin and the ski lodge, rebuilt as the real places.",
  subjects: [
    {
      id: "motel-front", kind: "layout",
      label: "Desert roadside motel, seen from the highway",
      focus: "BEFORE: the motel was one long glass shop box: no rooms, no doors, no office, no parking. AFTER: an office by the road sign, nine rooms behind a covered walk, each with its own door, window and AC, a parking stall at every door.",
      view: `${MOT} return { pos: [MX - 4, 5.0, MZ - 27], look: [MX - 4, 1.8, MZ + 3], fov: 62, stand: [MX, 0.4, MZ - 14], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "motel-plan", kind: "layout",
      label: "Desert motel from above, roof cut off",
      focus: "BEFORE: inside the box, one empty hall. AFTER: the office with its desk, back office and safe, then room after room: bed, TV, chair, and a bathroom with tub and toilet behind its own door.",
      view: `${MOT} return ${top("MX", "MZ + 2", 44, 2.75)};`,
    },
    {
      id: "diner-front", kind: "layout",
      label: "The diner by the desert gas stop",
      focus: "BEFORE: a glass shop box with nothing inside, called a diner. AFTER: a stainless diner with ribbon windows, an entrance porch, a rooftop sign, a back door and its own parking.",
      view: `${DIN} return { pos: [DX + 7, 3.2, DZ - 22], look: [DX, 2.4, DZ], fov: 58, stand: [DX, 0.4, DZ - 12], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "diner-plan", kind: "layout",
      label: "The diner from above, roof cut off",
      focus: "BEFORE: an empty floor. AFTER: booths along the windows, a counter with stools, the staff aisle and coffee bar behind it, a hatch through to a real kitchen (griddle under a hood, fryer, fridge, sink), a restroom.",
      view: `${DIN} return ${top("DX", "DZ", 30, 3.05)};`,
    },
    {
      id: "mine-head", kind: "fake3d",
      label: "The old mine out in the desert",
      focus: "BEFORE: the mine was a small shop building with a flat roof; nothing said mine. AFTER: a timber headframe over the shaft, sheave wheels and cable to the winding drum in a tin hoist house, an ore bin, a track with an ore car, the spoil heap.",
      view: `${DES} const x = CX - 222, z = CZ + 60; return { pos: [x - 16, 9, z - 30], look: [x + 2, 4, z], fov: 58, stand: [x, 0.4, z - 14], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "barn-yard", kind: "fake3d",
      label: "The farm's red barn",
      focus: "BEFORE: a long town shop building with a grey four-sided pyramid stuck through it for a roof, and a white bar on the wall for a door. AFTER: a gambrel barn with sliding doors on a track, a hayloft door under its hay hood, a lean-to for the machinery.",
      view: `return { pos: [2983 - 26, 9, -1492 - 44], look: [2983 - 2, 4, -1492], fov: 55, stand: [2983, 0.4, -1520], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "barn-plan", kind: "layout",
      label: "Inside the barn, from above",
      focus: "BEFORE: an empty shop floor under the pyramid. AFTER: a centre aisle between box stalls, a tack room with saddles, hay stacked in the bays, the lean-to with round bales.",
      view: `return ${top(2983, -1492, 48, 3.6)};`,
    },
    {
      id: "farm-stand", kind: "layout",
      label: "The roadside farm stand",
      focus: "BEFORE: a solid cream box with three pastel slabs on top, and the seller stood outside on the customers' side. AFTER: a timber stand the farmer stands inside, behind the counter, with crates of produce tipped toward the road.",
      view: `return { pos: [2574 - 7.5, 3.6, -1306 - 4.5], look: [2574 + 0.5, 1.0, -1306], fov: 55, stand: [2574 - 6, 0.4, -1306], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "beach-carts", kind: "fake3d",
      label: "Vendor carts on the beach boardwalk",
      focus: "BEFORE: a table, four sticks and a striped lid: a lemonade stand. AFTER: a push cart with spoked wheels, a stand, a push bar, freezer lids, a menu board and a ribbed umbrella.",
      view: `${BEACH} const x = B.x0 + 66 + 4.5, z = A.minZ - 7.4; return { pos: [x + 3.6, 2.3, z + 4.2], look: [x, 1.2, z], fov: 58, stand: [x, 0.5, z + 3] };`,
    },
    {
      id: "snow-cabin", kind: "fake3d",
      label: "The hunter's cabin in the snow",
      focus: "BEFORE: a glass shop front with a FOR SALE board, under a white slab floating on top. AFTER: a log cabin: notched logs, a plank door, a steep roof with snow on it, a stone chimney, a porch and a woodpile.",
      view: `return { pos: [700 - 9, 4.2, -3785 - 15], look: [700, 2.2, -3785], fov: 55, stand: [700, 0.4, -3795], steps: 60, settleMs: 3000 };`,
    },
    {
      id: "snow-cabin-plan", kind: "layout",
      label: "The hunter's cabin from above, roof cut off",
      focus: "BEFORE: one empty room behind a glass shop front. AFTER: one log room: the fireplace you warm up at, a bunk, a table and chairs by the window, shelves, a rifle rack.",
      view: `return ${top(700, -3785, 16, 2.6)};`,
    },
    {
      id: "lodge-roof", kind: "fake3d",
      label: "The ski lodge from outside",
      focus: "BEFORE: a big white slab floated above the lodge's real roof, with a box chimney hanging in the air. AFTER: the lodge's own roof, nothing floating.",
      view: LODGE(`return { pos: [l.cx - 14, 8, l.cz - 38], look: [l.cx, 5, l.cz], fov: 55, stand: [l.cx, 0.4, l.cz - 14] };`),
    },
    {
      id: "lodge-plan", kind: "layout",
      label: "The ski lodge's ground floor from above",
      focus: "BEFORE: the ground floor was stamped with flats (bedrooms and kitchenettes off a corridor): no front desk, no lounge, no fireplace. AFTER: the front desk by the door, a great room round a stone fireplace, dining tables, a ski rack.",
      view: LODGE(`return H.plan(b, 0);`),
    },
  ],
});
