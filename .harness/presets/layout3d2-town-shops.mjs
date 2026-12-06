/* LAYOUT + FAKE-3D SWEEP, second wave: the shops of the small towns.
   Their gun shops, pawnbrokers, outfitters and jewellers, the town casinos
   (Sundown Palace, Ruby Fortune), and the car lot and chop shop of Foundry
   Flats. One subject = one page = one finding.

   A town is built when you come near it, so every view first stands the
   player in the town and steps the world, then finds its shop by its trade
   and where it stands (both builds have both), walks into it so its fittings
   and fit-out build, and frames it. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the shop of this trade standing at (x, z), streamed in, walked into; `tail` frames it
const shop = (x, z, kind, tail) => `
  const go = (px, pz, n, y0) => { const y = y0 != null ? y0 : (CBZ.terrainHeight ? CBZ.terrainHeight(px, pz) : 0) + 1.5;
    CBZ.player.pos.set(px, y, pz); for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  const find = () => H.lots((l, b) => l.kind === "${kind}" && Math.hypot(l.cx - ${x}, l.cz - ${z}) < 40 && b.group)
    .sort((a, c) => Math.hypot(a.cx - ${x}, a.cz - ${z}) - Math.hypot(c.cx - ${x}, c.cz - ${z}))[0] || null;
  let l = find();
  if (!l) { go(${x}, ${z}, 160); l = find(); }
  if (!l) throw new Error("the town's shop never built");
  const b = l.building, F = H.frame(b);
  const p0 = F.at(F.halfIn, 0); go(p0.x, p0.z, 200, F.floorY(0) + 0.1);
  ${tail}`;
const plan = (o) => `const v = H.plan(b, 0${o ? ", " + o : ""}); v.steps = 30; return v;`;

export default layout3dPreset({
  id: "layout3d2-town-shops",
  title: "Town shops",
  description: "The small towns' gun shops, pawnbrokers, outfitters, jewellers, casinos, car lot and chop shop",
  subjects: [
    { id: "town-gun-plan", kind: "layout", label: "A town gun shop (Town Firearms, Fairview) from above",
      focus: "BEFORE: a brown box for a counter at the back of an empty 28 m room; nothing on the walls, no back room, no safe. AFTER: the downtown gun shop at this building's size: glass counter and gun wall, racks and cases, a barred back room with the safe, a stock room and an office through staff doors.",
      view: shop(323, -2229, "guns", plan()) },
    { id: "town-gun-counter", kind: "fake3d", label: "Walking into the town gun shop",
      focus: "BEFORE: one brown box with a till on it, a man behind it, bare walls. AFTER: a glass display counter of handguns, the gun wall behind the clerk, long guns racked down the side walls.",
      view: shop(323, -2229, "guns", `return H.eye(b, 1.4, 2.0, 9.0, -1.0, { fov: 80 });`) },
    { id: "town-pawn-plan", kind: "layout", label: "A town pawn shop (Second Chance Pawn, Fairview) from above",
      focus: "BEFORE: a counter box in an empty 28 m room. AFTER: a small shop with the counter and loan window across it, shelves of pledged goods behind, a caged back room with the safe, racking and an office either side through staff doors.",
      view: shop(255, -2247, "pawn", plan()) },
    { id: "town-clothes-plan", kind: "layout", label: "A town clothes shop (Town Threads, Fairview) from above",
      focus: "BEFORE: a corner shop's grey gondolas of boxed goods in rows, a counter box at the back. AFTER: an outfitter: clothes on wall rails, a centre rail, dressed forms in the window, the cash wrap and fitting room, a stockroom behind.",
      view: shop(322, -2307, "clothing", plan()) },
    { id: "town-jeweller-plan", kind: "layout", label: "The town jeweller (Bullion Jewelers, Goldspire) from above",
      focus: "BEFORE: a counter box in an empty room; nothing to sell, nothing locked away. AFTER: glass cases down both walls and a feature case, the counter across the room, and behind it a steel-lined strongroom with the crown case and the safe.",
      view: shop(219, 1326, "jewelry", plan()) },
    { id: "tower-pawn-plan", kind: "layout", label: "A pawn shop under a 19-storey tower (Quick Cash Pawn, Neon Reef)",
      focus: "BEFORE: a counter box in an empty ground floor with the tower's stair standing loose in the corner. AFTER: the pawn shop's own room beside the stair: counter, goods, caged back room; the stair is in the staff hall with the stock.",
      view: shop(-2067, -297, "pawn", plan()) },
    { id: "tower-casino-plan", kind: "layout", label: "Ruby Fortune casino (Neon Reef) from above",
      focus: "BEFORE: an empty room with a counter: the casino floor was never laid out, because the town is built after the pass that lays out casinos. AFTER: tables with dealers, slot machines, the cage, and the count room behind it.",
      view: shop(-2089, -239, "casino", plan("{ cut: 2.6, pad: 1.5 }")) },
    { id: "town-chop-plan", kind: "layout", label: "Foundry Flats chop shop from above",
      focus: "BEFORE: a garage front on an empty room with a counter box: no lift, no tools, nothing to take a car apart with. AFTER: a working garage: a car up on a lift, a shop crane, tool chests, a bench, tyre racks and parts racks.",
      view: shop(-2026, 776, "chop", plan()) },
    { id: "town-dealer-plan", kind: "layout", label: "Foundry Flats car dealer (Flats Motors) from above",
      focus: "BEFORE: cars on pads in a grid down one side of a bare hall, a van parked on top of the sales desk. AFTER: the showroom plan: cars in the window turned to the street and down one side, the sales desk clear, desks for selling and an office at the back.",
      view: shop(-2053, 685, "carlot", `const v = H.plan(b, 0, { pad: 1.5 }); const q = F.at(1.6, F.halfTan - 1.6); v.stand = [q.x, F.floorY(0) + 0.1, q.z]; v.steps = 30; return v;`) },
    { id: "sundown-cage", kind: "layout", label: "Sundown Palace casino: the cashier cage and the count room",
      focus: "BEFORE: the cage was the room's counter in the middle of the back wall, where the count room has to stand. AFTER: the count room is against the back wall with its vault door, and the cage stands beside it, a metre clear of its wall; carpet on the floor.",
      view: shop(5586, 2557, "casino", plan("{ cut: 2.6, pad: 1.5 }")) },
  ],
});
