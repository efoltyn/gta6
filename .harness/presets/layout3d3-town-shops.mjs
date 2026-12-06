/* LAYOUT + FAKE-3D SWEEP, third wave: the town shops' open items.
   FEED & SEED's shelves, the security firms' rooms, the boarding house that
   traded as a diner, the Velvet Club that did not exist, and the photographs
   of Goldspire's Exchange Pawn and Continental Outfitters the second wave did
   not take. One subject = one page.

   A town is built when you come near it, so a town view first finds its shop
   by name (and town), stands the player there (or at the town's anchor first,
   for a town not yet registered) and steps the world, walks into the shop so
   its fittings and fit-out build, and frames it. Both builds have every one
   of these lots; the Velvet Club's spot is found from the downtown plan
   (the outfitter on Main Street stands at column 6, row 3 on both). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the lot named `re` in the town whose name contains `town`; (ax, az) is a
// point in that town to go to first when the town is not registered yet
const named = (re, town, ax, az, tail) => `
  const go = (px, pz, n, y0) => { const y = y0 != null ? y0 : (CBZ.terrainHeight ? CBZ.terrainHeight(px, pz) : 0) + 1.5;
    CBZ.player.pos.set(px, y, pz); for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  const find = () => H.lots((l, b) => ${re}.test(String(b.name || "")) && String(l.town || "").indexOf(${JSON.stringify(town)}) >= 0)[0] || null;
  let l = find();
  if (!l) { go(${ax}, ${az}, 200); l = find(); }
  if (!l) throw new Error("no such shop in ${town}");
  if (!l.building.group) { go(l.cx, l.cz, 220); l = find(); }
  if (!l || !l.building.group) throw new Error("the shop never built");
  const b = l.building, F = H.frame(b);
  const p0 = F.at(F.halfIn, 0); go(p0.x, p0.z, 200, F.floorY(0) + 0.1);
  ${tail}`;
const plan = (o) => `const v = H.plan(b, 0, ${o || "{ pad: 1.25 }"}); v.steps = 40; return v;`;
// the downtown plan's centre, from a parcel both builds have
const DT = `const dl = H.lot((q) => q.kind === "clothing" && !q.town); if (!dl) throw new Error("no downtown outfitter"); const cx = dl.cx - 105, cz = dl.cz + 25;`;

// Brandt Crossing, Dry Gulch and Goldspire: a point in each town
const BRANDT = [300, -2250], DRYGULCH = [5620, 2530], GOLDSPIRE = [219, 1326];

export default layout3dPreset({
  id: "layout3d3-town-shops",
  title: "Town shops, the open items",
  description: "FEED & SEED's shelves, the security firm's rooms, the boarding house, the Velvet Club, and Goldspire's pawn shop and outfitter photographed",
  subjects: [
    { id: "feed-seed-shelves", kind: "layout", label: "FEED & SEED, Brandt Crossing, from above",
      focus: "BEFORE: an empty concrete hall with the counter at the back; the clerk sold everything over it, because a shop built after the town's first pass never had its shelves planned. AFTER: wall bays down both sides and gondolas of the hardware it sells, every piece one you can take to the till.",
      view: named(/^FEED & SEED$/, "Brandt", BRANDT[0], BRANDT[1], plan()) },
    { id: "sentinel-plan", kind: "layout", label: "SENTINEL SECURITY, Goldspire: the ground floor from above",
      focus: "BEFORE: a hall of gondolas and wall bays stocked with pistols, vests and bandages, like a corner shop. AFTER: a security firm's front office: the reception desk, the monitoring wall behind it, waiting chairs and a display case; through a steel door, the equipment cage with lockers and the safe; stores and the office behind.",
      view: named(/SENTINEL SECURITY/, "Goldspire", GOLDSPIRE[0], GOLDSPIRE[1], plan("{ pad: 1.2, cut: 2.6 }")) },
    { id: "sentinel-desk", kind: "layout", label: "Walking into SENTINEL SECURITY",
      focus: "BEFORE: rows of shop shelving between the door and the counter. AFTER: the reception desk with the firm's six camera screens on the wall behind it, the display case of plate carriers, pistols and rounds on one side, waiting chairs on the other.",
      view: named(/SENTINEL SECURITY/, "Goldspire", GOLDSPIRE[0], GOLDSPIRE[1],
        `const P = b.shopPlan, ld = b.localDoor || { x: 0, z: 0 }, dl = ld.x * F.tx + ld.z * F.tz;
         const um = P ? (P.ua + P.ub) / 2 : dl; return H.eye(b, 1.1, dl, 8.0, um - 1.0, { fov: 78, aim: 1.35 });`) },
    { id: "sheriff-plan", kind: "layout", label: "The SHERIFF's office, Dry Gulch, from above",
      focus: "BEFORE: the same trade's other building, fitted like a corner shop: gondolas and wall bays of pistols, vests and bandages. AFTER: a sheriff's office: the deputy's desk with the gun cabinet behind it, the wanted board and a bench by the door; through a steel door, the holding cells, each with a barred front and door, a bunk and a toilet.",
      view: named(/^SHERIFF$/, "Dry Gulch", DRYGULCH[0], DRYGULCH[1], plan("{ pad: 1.2, cut: 2.6 }")) },
    { id: "boarding-ground", kind: "layout", label: "BOARDING HOUSE, Dry Gulch: the ground floor from above",
      focus: "BEFORE: it traded as a diner: a food counter, a drinks cooler and a hall of tables, no room to let anywhere. AFTER: a lodging house: a corridor from the street door, the office by the door with its counter in a hatch and the key board, rooms to let off both sides, each with its own shower room, and the stair up.",
      view: named(/^BOARDING HOUSE$/, "Dry Gulch", DRYGULCH[0], DRYGULCH[1], plan("{ pad: 1.2, cut: 2.5 }")) },
    { id: "boarding-upstairs", kind: "layout", label: "BOARDING HOUSE, Dry Gulch: the upper floor from above",
      focus: "BEFORE: the upper floor furnished as one family flat. AFTER: the rooms to let off the corridor at the top of the stair. The landlady at the hatch rents the best one for $35 a night; its bed is yours until noon (a full night's rest, and you wake there after a death).",
      view: named(/^BOARDING HOUSE$/, "Dry Gulch", DRYGULCH[0], DRYGULCH[1],
        `const v = H.plan(b, 1, { pad: 1.2, cut: 2.5 }); const c = F.at(F.halfIn, 0, F.floorY(1) + 0.1); v.stand = [c.x, F.floorY(1) + 0.1, c.z]; v.steps = 60; return v;`) },
    { id: "velvet-street", kind: "layout", label: "The Velvet Club on Exchange Street",
      focus: "BEFORE: the city's one nightclub did not exist: the city plan had no club, so the bouncer, the rope and the dress code had nowhere to stand. This was the car park's entrance. AFTER: the Velvet Club: a brass and velvet rope at its door, the bouncer at the rope, the line along its front, the canopy and its pink light.",
      view: DT + `const dx = cx + 82, dz = cz - 60.5;
        return { pos: [dx - 7.5, 2.0, dz - 11.0], look: [dx + 11.5, 2.4, dz + 1.0], fov: 62, stand: [dx + 4, 1, dz], steps: 120, settleMs: 1500 };` },
    { id: "velvet-air", kind: "layout", label: "The Velvet Club from the air",
      focus: "BEFORE: a car park filled the middle of the block behind the Main Street shops, from Exchange Street to the East Quay. AFTER: the club stands on its Exchange Street half, 2 m clear of its neighbours; the car park keeps the quay half, with its way in off the East Quay.",
      view: DT + `return H.air(cx + 121, cz - 18, 120, cx + 121, cz - 70);` },
    { id: "velvet-inside", kind: "layout", label: "Inside the Velvet Club, from above",
      focus: "BEFORE: no club: from above, the car park's bays. AFTER: past the rope, the back bar and its stools, the dance floor under its truss, the DJ riser and the VIP banquettes (city/club.js builds the room when you come to its door).",
      view: DT + `const A = CBZ.city.arena, cl = A.clubLot;
        if (!cl || !cl.building || !cl.building.club) return H.top(cx + 105, cz - 60.5, 42);
        const b = cl.building, c = b.club;
        CBZ.player.pos.set(c.insideSpot.x, 1.2, c.insideSpot.z); for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30);
        const v = H.plan(b, 0, { pad: 1.15, cut: 2.9 }); v.stand = [c.insideSpot.x, 0.6, c.insideSpot.z]; v.steps = 40; return v;` },
    { id: "exchange-pawn", kind: "layout", label: "Exchange Pawn, Goldspire (a narrow tower shell), from above",
      focus: "BEFORE and AFTER: the second wave's fix, photographed at last: the pawn shop is its own room beside the tower's stair, with the counter and loan window, the shelves of pledges, and the caged back room with the safe. (This wave changed nothing here: both sides are the same game.)",
      view: named(/^Exchange Pawn$/i, "Goldspire", GOLDSPIRE[0], GOLDSPIRE[1], plan("{ pad: 1.2, cut: 2.6 }")) },
    { id: "continental-outfitters", kind: "layout", label: "Continental Outfitters, Goldspire (a narrow tower shell), from above",
      focus: "BEFORE and AFTER: the second wave's fix, photographed at last: the outfitter takes the shell's width with wall rails, a centre rail, the cash wrap, the fitting room and the stockroom behind. (This wave changed nothing here: both sides are the same game.)",
      view: named(/Continental Outfitters/i, "Goldspire", GOLDSPIRE[0], GOLDSPIRE[1], plan("{ pad: 1.2, cut: 2.6 }")) },
  ],
});
