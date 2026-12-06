/* LAYOUT + FAKE-3D SWEEP: shops that sell valuable or dangerous goods.
   Gang City's jeweller, pawn shop, outfitter, gun shop, car dealer and chop
   shop, before and after. One subject = one page = one finding.

   Every view finds its place from things both builds have: the lot's kind,
   the shell's door frame, the counter the shop build declared, the
   jeweller's own case list. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const shop = (kind) => `const l = H.lot((l, b) => l.kind === "${kind}"); const b = l.building; const F = H.frame(b);`;
// the counter the shop stands behind, in the world (the fit-out's record of it)
const counter = `const C = CBZ.storeFixtureKit.counterOf(l);`;

const subjects = [
  { id: "jeweller-plan", kind: "layout", label: "Jeweller: the ground floor from above",
    focus: "BEFORE: three cases by the door and one counter 22 m away at the far wall of an empty hall. AFTER: a shop-sized room with cases down both walls and the counter right across it, a strongroom behind the counter wall, a workshop on one side, offices on the other.",
    view: shop("jewelry") + `return H.plan(b, 0);` },
  { id: "jeweller-crown-case", kind: "layout", label: "Jeweller: where the most valuable pieces are kept",
    focus: "BEFORE: the crown case stands in the open under a street window, behind nothing but the counter. AFTER: it is inside a steel-lined strongroom with no windows, through a vault door behind the counter, beside the shop's safe.",
    view: shop("jewelry") + `const c = b.jewelry.cases.find((q) => q.vault);
      const px = c.x - F.nx * 2.2 - F.tx * 2.4, pz = c.z - F.nz * 2.2 - F.tz * 2.4;
      return { pos: [px, F.gy + 1.78, pz], look: [c.x + F.tx * 1.6 - F.nx * 0.4, F.gy + 1.0, c.z + F.tz * 1.6 - F.nz * 0.4], fov: 76, stand: [c.x - F.nx * 1.6, F.gy + 0.3, c.z - F.nz * 1.6] };` },
  { id: "pawn-plan", kind: "layout", label: "Pawn shop: the ground floor from above",
    focus: "BEFORE: one counter and one run of shelves at the far wall of an empty 26 m hall. AFTER: a small shop with the counter and loan window across it, a caged back room with the safe behind, and the rest of the floor racking for pledged goods.",
    view: shop("pawn") + `return H.plan(b, 0);` },
  { id: "pawn-counter", kind: "layout", label: "Pawn shop: the counter and the goods behind it",
    focus: "BEFORE: the shelves of pawned goods and the guitars stand across the street windows, a pane of glass from the pavement. AFTER: they hang on a solid wall behind the counter; the cage door beside them leads to the back room.",
    view: shop("pawn") + counter + `const px = C.x - F.nx * 3.9 + F.tx * 0.9, pz = C.z - F.nz * 3.9 + F.tz * 0.9;
      return { pos: [px, F.gy + 1.72, pz], look: [C.x + F.nx * 1.4, F.gy + 1.35, C.z + F.nz * 1.4], fov: 74, stand: [px, F.gy + 0.3, pz] };` },
  { id: "clothes-plan", kind: "layout", label: "Clothing store: the ground floor from above",
    focus: "BEFORE: one rail down the middle of a 27 m hall, a garment every two metres along the walls, one curtain in a corner. AFTER: a shop floor sized to its stock with full walls of clothes, the till and fitting room at the back, stock behind.",
    view: shop("clothing") + `return H.plan(b, 0);` },
  { id: "clothes-floor", kind: "layout", label: "Clothing store: walking in",
    focus: "BEFORE: a hall with a lift and a stair core standing in it, slatwall laid across the street windows. AFTER: a room with its own walls; the windows, the lift and the stairs are outside it.",
    view: shop("clothing") + `return H.eye(b, 4.6, 1.3, 12.5, 5.2, { fov: 84 });` },
  { id: "dealer-plan", kind: "layout", label: "Car dealer: the showroom from above",
    focus: "BEFORE: pads in a grid on one side of a bare hall, a taxi among the stock, a van parked on top of the sales desk. AFTER: cars in the window turned to the street and down one wall, sales desks, a glazed office and a customers' lounge.",
    // (the player is stood clear of the cars: next to one the game draws its "Open" prompt)
    view: shop("carlot") + `const v = H.plan(b, 0); const p = F.at(18.6, 3.0); v.stand = [p.x, F.gy + 0.3, p.z]; return v;` },
  { id: "dealer-desk", kind: "fake3d", label: "Car dealer: the sales desk",
    focus: "BEFORE: a plain brown box with a van standing through it. AFTER: a reception desk with a plinth, worktop, raised front, screen, brochures and key tray, under a lit brand wall with the key cabinet.",
    view: shop("carlot") + counter + `const px = C.x - F.nx * 4.4 + F.tx * 2.9, pz = C.z - F.nz * 4.4 + F.tz * 2.9;
      return { pos: [px, F.gy + 1.7, pz], look: [C.x, F.gy + 1.05, C.z], fov: 62, stand: [px, F.gy + 0.3, pz] };` },
  { id: "dealer-floor", kind: "layout", label: "Car dealer: walking in",
    focus: "BEFORE: cars on a bare foundation slab under a raw concrete soffit, nowhere to sit and nobody's desk. AFTER: a tiled showroom with a ceiling and lights, desks on carpet where a sale is made, an office and a lounge at the back.",
    view: shop("carlot") + `return H.eye(b, 2.4, 4.6, 16, 8.5, { fov: 84, eye: 1.7 });` },
  { id: "chop-plan", kind: "layout", label: "Chop shop: the garage from above",
    focus: "BEFORE: a lift, a desk and nothing else in a 26 m hall under an office ceiling. AFTER: a working garage: a car up on a second lift, an engine on a crane, a scrap skip, tool chests, a bench and a compressor on the walls, racks of doors, bumpers and tyres.",
    view: shop("chop") + `return H.plan(b, 0);` },
  { id: "chop-strip-bay", kind: "layout", label: "Chop shop: where cars are taken apart",
    focus: "BEFORE: bare floor and bare walls: nothing in the shop says a car was ever cut up here. AFTER: an engine hanging from a shop crane over a drip tray, gas bottles on a trolley, parts racked along the back wall.",
    view: shop("chop") + `return H.eye(b, 2.6, -1.2, 8.5, -9.0, { fov: 82 });` },
  { id: "gun-plan", kind: "layout", label: "Gun shop: the ground floor from above",
    focus: "BEFORE: the shop is a ten-metre room standing in an empty hall. AFTER: the hall behind it is the shop's shooting range (five lanes, booths, a bullet trap), with stock racking beside the shop.",
    view: shop("guns") + `return H.plan(b, 0);` },
  { id: "gun-loading-door", kind: "fake3d", label: "Gun shop: the back wall of the hall",
    focus: "BEFORE: a roller shutter drawn on the inside of a wall that has street windows outside and no door, and a cash register hanging in mid-air in front of it. AFTER: both are gone; this is the range, seen from down the lanes.",
    view: shop("guns") + `return H.eye(b, 19.4, 4.2, 25.4, -1.2, { fov: 74, eye: 1.7, aim: 1.3 });` },
  { id: "gun-range", kind: "layout", label: "Gun shop: behind the shop",
    focus: "BEFORE: bare concrete from wall to wall with shelving pushed to the edges. AFTER: the firing line: screens between the lanes, a bench at each, targets hung at different distances, baffles overhead and the bullet trap at the far end.",
    view: shop("guns") + `return H.eye(b, 24.7, 7.1, 20.6, -10, { fov: 84 });` },
];

export default layout3dPreset({
  id: "layout3d-stores-goods",
  title: "Shops that sell valuable or dangerous goods",
  description: "Gang City's jeweller, pawn shop, outfitter, gun shop, car dealer and chop shop: shops that were one counter in a 26 m hall, and the boxes that stood in for their fittings.",
  subjects,
});
