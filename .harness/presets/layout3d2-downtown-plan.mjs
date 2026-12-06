/* layout3d2-downtown-plan — the plan of downtown, before and after.
   Downtown was 36 blocks of one building with the same 18 m road between
   every pair. It is now 16 blocks of two to six buildings on an avenue, a
   main street, three side streets and a back lane (src/city/downtown_plan.js).
   Each page is one camera on both builds; a view that follows a building
   (City Hall, the hospital) finds it by its kind, and says so. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const lotOf = (kind) => `H.lot((l, b) => l.kind === "${kind}" || (b.shop && b.shop.kind === "${kind}"))`;

export default layout3dPreset({
  id: "layout3d2-downtown-plan",
  title: "The plan of downtown",
  description: "Districts, a hierarchy of streets, blocks of several buildings, parking behind them.",
  subjects: [
    { id: "plan-from-above", kind: "layout", label: "Downtown from 420 m, straight down",
      focus: "BEFORE: a table. 36 blocks, one building in the middle of each, the same 18 m road between every pair, more road than building. AFTER: 16 blocks of two to six buildings. One avenue, a main street, three side streets, a back lane; car parks and yards behind the buildings.",
      view: `return H.top(0, -700, 420);` },

    { id: "street-hierarchy", kind: "layout", label: "The streets south-east of the centre, from 150 m",
      focus: "BEFORE: every street is the same four-lane road, and each building is an island in it. AFTER: the avenue (left, with its median) and Main Street (top) are the wide ones; Market Street and Exchange Street are one lane each way with parking at the kerb.",
      view: `return H.top(46, -664, 150);` },

    { id: "civic-square", kind: "layout", label: "City Hall and what is round it (the camera follows City Hall)",
      focus: "BEFORE: City Hall is one block of the table; its neighbours are a car dealer, a chop shop, flats and a gang hideout. AFTER: it stands at the head of a paved square with the park in it; the federal building and the courthouse face the square from the west, the bank and the tallest tower from across the avenue, the post office and the records office from across Main Street.",
      view: `const l = ${lotOf("cityhall")}; return H.top(l.cx, l.cz + 48, 175);` },

    { id: "city-hall-front", kind: "layout", label: "City Hall from in front of its door (the camera follows City Hall)",
      focus: "BEFORE: its door opens onto a four-lane road with a tower block across it. AFTER: its door opens onto the square: paving to its steps, the park's lawn and fountain in front.",
      view: `const l = ${lotOf("cityhall")}; return H.street(l.building, 24, 0, { eye: 1.75, aim: 6.5, fov: 62 });` },

    { id: "tower-cluster", kind: "layout", label: "The skyline from the south-west",
      focus: "BEFORE: one 52-storey tower alone on a block like any other; a two-storey shop stands on the next. AFTER: the tall buildings stand together on the avenue, east of the square: the tower, The Spire, the Aerie, a block of flats, the bank at their foot.",
      view: `return H.air(-330, -330, 230, 0, -700);` },

    { id: "avenue-fronts", kind: "layout", label: "The avenue at eye height, from the causeway end",
      focus: "BEFORE: the main road in from the causeway runs past the blank side wall of a building whose door is round the corner. AFTER: the avenue has a median and a parking lane, and the buildings on it (the transit hub, the hospital, the car dealer, the loft) have their doors and windows on it.",
      view: `return { pos: [-7.2, 1.7, -560], look: [-7.2, 6, -700], fov: 70, stand: [-7.2, 0.3, -560], steps: 60, settleMs: 2500 };` },

    { id: "main-street", kind: "layout", label: "Main Street at eye height, looking east to the bridge",
      focus: "BEFORE: the street to the bridge is the same road as all the others; a shop, a hideout and two towers each stand alone on it. AFTER: it is the shopping street: bank, jeweller, outfitter and optician on the left, estate agent and flats on the right, doors on the street, trees at the kerb.",
      view: `return { pos: [16, 1.75, -703.2], look: [150, 5, -699], fov: 70, stand: [16, 0.3, -703.2], steps: 60, settleMs: 2500 };` },

    { id: "quay-parking", kind: "layout", label: "The west quay, from 130 m",
      focus: "BEFORE: a car park 176 m long runs down the quay, round the corner from the beach it is for, one side of a ring of parking round the whole downtown. AFTER: the quay is clear. The courthouse and federal building's car park is behind them, inside the block, off Court Street.",
      view: `return H.top(-150, -700, 150);` },

    { id: "car-park-behind-shops", kind: "layout", label: "Behind the Main Street shops, from 80 m",
      focus: "BEFORE: this is a crossroads and four corners of four one-building blocks. AFTER: the public car park: marked bays off two aisles, a wheel stop at every bay, the gate on Exchange Street. The shops' fronts are on Main Street (bottom); their backs are on the car park.",
      view: `return H.top(121, -757, 80);` },

    { id: "hospital-on-the-avenue", kind: "layout", label: "The hospital (the camera follows it)",
      focus: "BEFORE: the hospital is on the far row by the beach, between a gym and a bank, as far from the causeway as downtown goes. AFTER: it is on the avenue, a block from the causeway, with its own yard behind it: ambulances in off the avenue, staff cars off Court Street.",
      view: `const l = ${lotOf("hospital")}; return H.air(l.cx + 75, l.cz + 95, 75, l.cx - 6, l.cz + 14);` },

    { id: "dock-corner", kind: "layout", label: "The south-east corner, by the docks",
      focus: "BEFORE: a gun shop, a pawn shop, a hideout and an office each on their own block; the trap house, the chop shop and four more hideouts are spread across the map, one between the courthouse and the jeweller. AFTER: the rough trades are here, on the corner that faces the docks: pawn shop, chop shop and two hideouts round one fenced yard.",
      view: `return H.air(236, -468, 95, 118, -596);` },

    { id: "projects-yard", kind: "layout", label: "The south-west corner: the projects",
      focus: "BEFORE: a hideout, a tower and two more blocks, each on its own island of road. AFTER: one block: flats, the trap house and two hideouts round a worn yard with a ball court in it.",
      view: `return H.air(-238, -470, 90, -120, -598);` },

    { id: "beachfront-row", kind: "layout", label: "The row that faces the beach, from over the water",
      focus: "BEFORE: four separate blocks; the diner, the gym and the hospital turn their sides to the beach. AFTER: a beachfront row on Beach Drive with a lane behind it: the motel court, the gym and the diner face the beach, and the beach car park is at the end of the avenue.",
      view: `return H.air(-70, -985, 75, -70, -845);` },
  ],
});
