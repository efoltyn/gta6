/* LAYOUT + FAKE-3D SWEEP, second wave: the outside of buildings (facades).
   Shot with the shared stage in lib/layout3d-stage.mjs. Every view finds its
   place from things both builds have: a building's name, a lot kind, or a
   fixed coordinate (the metro and the towns are not in the city's lot list). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const eye = (x, z, tx, ty, tz, fov) => `return { pos: [${x}, 1.75, ${z}], look: [${tx}, ${ty}, ${tz}], fov: ${fov || 62}, stand: [${x}, 0.3, ${z}], steps: 120, settleMs: 3000 };`;
const shop = (test) => `const l = H.lot((l, b) => ${test}); if (!l) return null; const b = l.building;`;

export default layout3dPreset({
  id: "layout3d2-facades",
  title: "Facades",
  description: "The outside of buildings: the helipad, shop fronts, awnings, the chop shop, metro roof plant and the small towns' main streets.",
  subjects: [
    { id: "helipad", kind: "layout",
      label: "The tallest tower's helipad",
      focus: "BEFORE: the landing pad was painted on the roof under the tower's own crown: a helicopter would land inside a solid mechanical block. AFTER: the pad is a steel helideck on top of the crown, with a safety net, edge lights, a windsock and a stair down to the roof.",
      view: `const l = H.byName(/Apex/); if (!l) return null; const b = l.building; return H.orbit([b.ox, b.h + 6, b.oz], 58, -58, 24);` },
    { id: "shopfront-piers", kind: "layout",
      label: "Downtown diner: the shop front",
      focus: "BEFORE: one sheet of glass ran the whole front from corner to corner, and the brick piers of the floor above stood on it. AFTER: the piers come down to the pavement, the glass sits between them on a low brick base.",
      view: shop(`l.kind === "food" && l.cz < -500`) + ` return H.street(b, 16, 0);` },
    { id: "shop-awnings", kind: "fake3d",
      label: "Gun store: awning over the windows",
      focus: "BEFORE: one flat strip of colour 25 m long over the whole front, its stripes 1.6 m wide. AFTER: one canvas awning per window bay on its own frame and arms, with side cheeks.",
      view: shop(`l.kind === "guns" && l.cz < -500`) + ` const F = H.frame(b); const p = F.at(-7.5, F.halfTan * 0.62, F.gy + 1.7), q = F.at(0, F.halfTan * 0.05, F.gy + 2.4); return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 60, stand: [p.x, 0.3, p.z] };` },
    { id: "block-awnings", kind: "fake3d",
      label: "Gang hideout block: the awnings over its ground floor",
      focus: "BEFORE: each awning was four stacked slabs 12 m long, a red staircase across half the front. AFTER: one sloped canvas awning per window bay, on a wall rail and two drop arms, a valance on its edge.",
      view: shop(`l.kind === "abandoned"`) + ` const F = H.frame(b); const p = F.at(-9, F.halfTan * 0.55, F.gy + 1.8), q = F.at(0, -F.halfTan * 0.1, F.gy + 2.6); return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 60, stand: [p.x, 0.3, p.z] };` },
    { id: "chop-side", kind: "layout",
      label: "Chop shop wall on the main road",
      focus: "BEFORE: the side of the chop shop along the main road in from the airport was a long blank brown wall with four small shuttered windows. AFTER: a workshop wall: brick piers, high steel windows, a service door and the shop's painted name.",
      view: eye(-2, -560, -14, 3, -578, 66) },
    { id: "chop-air", kind: "fake3d",
      label: "Chop shop from above",
      focus: "BEFORE: a brown box with a flat grey lid. AFTER: a workshop with a roof light down the middle, brick piers and a parapet with coping.",
      view: `return H.orbit([-26, 3, -570], 45, 90, 28);` },
    { id: "metro-roofs", kind: "fake3d",
      label: "City west of downtown: a walk-up roof",
      focus: "BEFORE: a grey lid with plain cubes on it and a water tank on a solid drum. AFTER: the stair house has a door under a steel hood, the tank stands on four steel legs, and a condenser and a roof fan stand clear of the parapet.",
      view: `return Object.assign(H.orbit([-331, 14.2, -941], 27, 62, 42, { stand: [-331, 0.3, -942] }), { steps: 420, settleMs: 9000, again: true });` },
    { id: "metro-roofs-ne", kind: "fake3d",
      label: "North-east city: an office roof",
      focus: "BEFORE: a big flat roof with a few plain cubes and a blank box. AFTER: the lift room has a framed door under a hood and a louvre; a row of rooftop units on curbs with fan rings and louvred ends, exhaust fans and vent pipes.",
      view: `return Object.assign(H.orbit([4364, 32.4, -1903], 31, 318, 36, { stand: [4364, 0.3, -1900] }), { steps: 160, settleMs: 6000 });` },
    { id: "town-main", kind: "fake3d",
      label: "Fairview: main street",
      focus: "BEFORE: every shop the same tan box with the same cornice, a glass wall to the ground and nothing above the roof. AFTER: a main street of different shop buildings, each with its own front parapet, cornice and colour, and glass on a base between piers.",
      view: eye(240, -2266, 340, 4, -2262, 66) },
    { id: "town-air", kind: "fake3d",
      label: "Fairview from above",
      focus: "BEFORE: the shop blocks were identical tan boxes. AFTER: each shop has its own front, its own colour and roof line.",
      view: `return H.air(250, -2200, 50, 300, -2268);` },
    { id: "town-back", kind: "fake3d",
      label: "Fairview: behind the shops",
      focus: "BEFORE: the backs of the shops were copies of their sides: windows and piers, no back door, nothing a shop keeps out back. AFTER: each back wall has a steel service door with a step, a light and a hood, and downpipes from the roof.",
      // inside the 2.4 m gap between FEED & SEED's back wall (z -2298.8) and
      // the house behind it (z -2301.2), the widest shop-back gap in Fairview
      // with no yard fence along it, looking west along the back wall
      view: `return { pos: [356.9, 1.75, -2300.05], look: [342, 1.35, -2298.9], fov: 64, stand: [356.9, 0.3, -2300.05], steps: 320, settleMs: 8000 };` },
    { id: "coyote-main", kind: "fake3d",
      label: "Coyote Wells: main street",
      focus: "BEFORE: a desert town built of the same tan strip-mall boxes as everywhere else. AFTER: adobe and board fronts standing over the roof, in different colours, with roof-beam ends, stepped or curved tops and corner buttresses. There is no covered walk: a porch over the pavement does not fit on the lot.",
      view: eye(5500, 2537, 5620, 4, 2540, 66) },
  ],
});
