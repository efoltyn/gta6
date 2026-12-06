/* layout3d2-downtown-plan — the plan of downtown, before and after.
   Downtown was 36 blocks of one building with the same 18 m road between
   every pair, and a ring of parking round it. It is now 16 blocks of two to
   six buildings on an avenue, a main street, three side streets and a back
   lane (src/city/downtown_plan.js), with a paved walk along the water
   (src/city/downtown_blocks.js). Each page is one camera on both builds; a
   view that follows a building (City Hall, the hospital) finds it by its
   kind, and says so. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const lotOf = (kind) => `H.lot((l, b) => l.kind === "${kind}" || (b.shop && b.shop.kind === "${kind}"))`;
// (near 1.5: a passer-by at the lens is clipped, not a wall of face; the
// ground in the bottom of the frame is further off than that)
const eye = (x, z, tx, tz, ty, fov) => `return { pos: [${x}, 1.75, ${z}], look: [${tx}, ${ty == null ? 5 : ty}, ${tz}], fov: ${fov || 70}, near: 1.5, stand: [${x}, 0.3, ${z}], steps: 60, settleMs: 2500 };`;

export default layout3dPreset({
  id: "layout3d2-downtown-plan",
  title: "The plan of downtown",
  description: "Districts, a hierarchy of streets, blocks of several buildings, parking behind them, a walk along the water.",
  subjects: [
    { id: "plan-from-above", kind: "layout", label: "Downtown from 420 m, straight down",
      focus: "BEFORE: a table. 36 blocks, one building in the middle of each, the same 18 m road between every pair, more road than building, and parking painted all round the edge. AFTER: 16 blocks of two to six buildings on an avenue, a main street, side streets and a back lane, car parks and yards behind the buildings, and a tree-lined walk along the water.",
      view: `return H.top(0, -700, 420);` },

    { id: "street-hierarchy", kind: "layout", label: "The streets south-east of the centre, from 150 m",
      focus: "BEFORE: every street is the same four-lane road, and each building is an island in it. AFTER: the avenue (left, with its median) and Main Street (top) are the wide ones; Market Street and Exchange Street are one lane each way with parking at the kerb.",
      view: `return H.top(46, -664, 150);` },

    { id: "civic-square", kind: "layout", label: "City Hall and what is round it (the camera follows City Hall)",
      focus: "BEFORE: City Hall is one block of the table, alone on an island of road with no square and no frontage of its own; a gang hideout and the trap house are a block or two away. AFTER: it stands at the head of a paved square with the park in it; the federal building and the courthouse are across Court Street to the west, the bank and the towers across the avenue, the post office and the records office across Main Street.",
      view: `const l = ${lotOf("cityhall")}; return H.top(l.cx - 90, l.cz + 75, 200);` },

    { id: "city-hall-front", kind: "layout", label: "City Hall from in front of its door (the camera follows City Hall)",
      focus: "BEFORE: its door opens onto a four-lane road with a tower block across it. AFTER: its door opens onto the square: paving to its steps, the park's lawn and fountain in front.",
      view: `const l = ${lotOf("cityhall")}; const v = H.street(l.building, 24, 0, { eye: 1.75, aim: 6.5, fov: 62 }); v.near = 1.5; return v;` },

    { id: "avenue-fronts", kind: "layout", label: "The avenue at eye height, from the middle of the road at the causeway end",
      focus: "BEFORE: the road in from the causeway runs past the side walls of buildings whose doors face the middle of the map. AFTER: the avenue has a median and a parking lane, the buildings on it face it, and the steel highway billboards that stood along it are gone.",
      view: eye(0, -562, 0, -700, 6) },

    { id: "main-street", kind: "layout", label: "Main Street from its north pavement, looking east to the bridge",
      focus: "BEFORE: the street to the bridge is the same road as all the others: the courthouse, a gang hideout and a jeweller on one side, the federal building and two towers on the other, each alone on its block. AFTER: it is the shopping street: bank, jeweller, outfitter and optician on the left, estate agent, offices and flats on the right, doors on the street, trees at the kerb.",
      view: eye(16, -709, 150, -702, 5) },

    { id: "quay-walk", kind: "layout", label: "The west quay, from 130 m",
      focus: "BEFORE: a car park 176 m long runs down the quay, round the corner from the beach it is for, one side of a ring of parking bays painted round the whole downtown. AFTER: the water's edge is a paved walk with a row of trees and benches facing the water; the courthouse and federal building's car park is behind them, inside the block, off Court Street.",
      view: `return H.top(-150, -700, 150);` },

    { id: "quay-walk-eye", kind: "layout", label: "On the west quay at eye height, looking north",
      focus: "BEFORE: you stand in a long strip of parking bays on bare asphalt between the road and the water. AFTER: you stand on a paved walk: a kerb to the road on the right, trees in grates, benches by the parapet on the left looking at the water.",
      view: eye(-178, -650, -178, -780, 2.2, 72) },

    { id: "car-park-behind-shops", kind: "layout", label: "Behind the Main Street shops, from 80 m",
      focus: "BEFORE: this is a crossroads and four corners of four one-building blocks. AFTER: the public car park: marked bays off two aisles, a wheel stop at every bay, the gate on Exchange Street. The shops' fronts are on Main Street (bottom); their backs are on the car park.",
      view: `return H.top(121, -757, 80);` },

    { id: "hospital-on-the-avenue", kind: "layout", label: "The hospital (the camera follows it)",
      focus: "BEFORE: the hospital is on the far row by the beach, between a gym and a bank, as far from the causeway as downtown goes. AFTER: it is on the avenue, a block from the causeway, with its own yard behind it: ambulances in off the avenue, staff cars off Court Street.",
      view: `const l = ${lotOf("hospital")}; return H.air(l.cx + 75, l.cz + 95, 75, l.cx - 6, l.cz + 14);` },

    { id: "dock-corner", kind: "layout", label: "The south-east corner, by the docks",
      focus: "BEFORE: a gun shop, a pawn shop, a hideout and the speedway office, each alone on its block; the trap house, the chop shop and the other hideouts are spread over the grid, one between the courthouse and the jeweller. AFTER: the rough trades are here, on the corner by the water: pawn shop, chop shop and two hideouts round one fenced yard.",
      view: `return H.air(236, -468, 95, 118, -596);` },

    { id: "projects-yard", kind: "layout", label: "The south-west corner: the projects",
      focus: "BEFORE: a hideout, a tower and two more blocks, each on its own island of road. AFTER: one block: flats, the trap house and two hideouts round a worn yard with a ball court in it.",
      view: `return H.air(-238, -470, 90, -120, -598);` },

    { id: "beachfront-row", kind: "layout", label: "The row that faces the beach, from over the water",
      focus: "BEFORE: six separate blocks along the beach; the diner, the gym, the hospital, the bank, the optician and the motel all have their doors on the far side, their backs to the sand. AFTER: a beachfront row on Beach Drive with a lane behind it: the motel court, the gym and the diner face the beach, and the beach car park is at the end of the avenue.",
      view: `return H.air(-70, -985, 75, -70, -845);` },
  ],
});
