/* layout3d3-towns-plan — the small towns' street plan, the hut villages,
   Cape Harbor, the shops a town lost, and the shops inside the reshaped
   shells (the layout sweep, third wave).

   Every view is a fixed place in the world (seed 90210) or a shop found by
   its town and trade, so the same camera shows the old town and the new one:
     Mbeya City      -4660, -1600   the west capital (Kolo village west of it)
     Keshtown         7900, -2475   the hill kingdom's capital (Nur Hollow north of it)
     Foundry Flats   -2110,   765   the factory town
     Brandt Crossing   300, -2268   the grain town north of downtown
     Cape Harbor       490,  3095   the port town down the gulf's west shore
     Dry Gulch        5605,  2537   the desert town on the Saltlands highway
     Pinecrest         640, -3630   the mountain village */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// a still camera: where it is, what it looks at, where the player stands so the place is built
const cam = (px, py, pz, lx, ly, lz, fov, stand, steps) =>
  `return { pos: [${px}, ${py}, ${pz}], look: [${lx}, ${ly}, ${lz}], fov: ${fov || 60}, stand: [${stand ? stand[0] : lx}, 1, ${stand ? stand[1] : lz}], steps: ${steps || 150}, settleMs: 5000 };`;
// a far town straight from above (it is built while we wait)
const top = (x, z, h) => `return H.top(${x}, ${z}, ${h}, { steps: 240, settleMs: 6500, fog: false });`;
// the middle of each town a shop is looked for in (stood in first, so the town is built)
const TOWNS = { "Mbeya City": [-4660, -1600], "Cape Harbor": [490, 3095], "Brandt Crossing": [300, -2268], "Pinecrest": [640, -3630], "Dry Gulch": [5605, 2537] };
// the k-th lot of a trade in a town (west to east); not built yet: stand in the town, look again
const find = (town, kind, k, test) => `
  const C = ${JSON.stringify(TOWNS[town])};
  const L = H.lots((l, b) => l.town === ${JSON.stringify(town)} && l.kind === ${JSON.stringify(kind)}).sort((a, b) => a.cx - b.cx || a.cz - b.cz);
  const T = ${test ? "L.filter((l) => { const b = l.building, n = String(b.name || ''); return " + test + "; })" : "L"};
  const l = T.length ? T[Math.min(${k || 0}, T.length - 1)] : L[Math.min(${k || 0}, L.length - 1)];
  if (!l) return { pos: [C[0], 140, C[1] + 0.5], look: [C[0], 0, C[1]], up: [0, 0, -1], stand: [C[0], 1, C[1]], steps: 240, settleMs: 6500, again: true };
  const b = l.building;
  if (!isFinite(b.ox) || !b.group) return { pos: [l.cx, 40, l.cz + 0.5], look: [l.cx, 0, l.cz], up: [0, 0, -1], stand: [l.cx, 1, l.cz], steps: 150, settleMs: 4000, again: true };`;
// a shop's ground floor from above (everything over it cut away)
const plan = (town, kind, k) => find(town, kind, k) + `
  const v = H.plan(b, 0); v.steps = 60; v.settleMs = 2000; v.again = true; return v;`;
// a shop from across its street
const front = (town, kind, k, test) => find(town, kind, k, test) + `
  const v = H.street(b, 15, 0, { fov: 64, eye: 1.9, aim: 3.2 }); v.again = true; return v;`;

export default layout3dPreset({
  id: "layout3d3-towns-plan",
  title: "Small towns: the street plan, villages, Cape Harbor, shops",
  description: "The small towns are no longer a grid of blocks in a box, the hut villages' tracks wind, Cape Harbor looked at and played, every shop a town had back under its own name, and the shops inside the reshaped shells.",
  subjects: [
    // ---- 1. the towns no longer read as a grid from above
    { id: "mbeya-plan", kind: "layout", label: "Mbeya City from above",
      focus: "BEFORE: nine square blocks in a box. Every street ran the whole width of the town and crossed every other, and one more ran round the outside: from the air, a noughts-and-crosses board. AFTER: the road in runs through as Main Street with the shops along it; side streets branch off it at T-junctions, each side at its own places, and run on out into the fields; no street goes round the outside, the last houses have gardens to the fields.",
      view: top(-4660, -1600, 270) },
    { id: "mbeya-air", kind: "layout", label: "Mbeya City from the air",
      focus: "BEFORE: a table of equal blocks with a road round it. AFTER: a main street with side streets of houses off it, a back street where the town is deep, and gardens and lanes at the edge.",
      view: `return H.air(-4560, -1400, 150, -4660, -1600, { steps: 60, settleMs: 3000 });` },
    { id: "keshtown-plan", kind: "layout", label: "Keshtown from above",
      focus: "BEFORE: the same nine blocks in a box, the roads from west, east and south all docking on the ring. AFTER: the road from the south is Main Street; the roads from the west and the east come in as side streets at their own places, and the edge of town is gardens, lanes and fields.",
      view: top(7900, -2475, 270) },
    { id: "foundry-plan", kind: "layout", label: "Foundry Flats from above",
      focus: "BEFORE: nine big blocks in a box. AFTER: a main street through, side streets off it on each side at different places, short back streets only at the ends where a block would be too deep, and no ring road.",
      view: top(-2110, 765, 330) },
    { id: "brandt-plan", kind: "layout", label: "A grain town from above (Brandt Crossing)",
      focus: "BEFORE: four blocks in a box, the street round the outside the length of the town on every side. AFTER: Main Street from the road, one side street off each side at its own place, a back street at one end, gardens to the fields, and the church, school and water tower by the lanes.",
      view: top(300, -2268, 280) },
    { id: "drygulch-air", kind: "layout", label: "Dry Gulch, the desert town, from the air",
      focus: "BEFORE: six blocks in a box on the sand. AFTER: the highway is Main Street, with short side streets off it on alternate sides and the homesteads behind, open to the desert.",
      view: `return H.air(5605, 2735, 118, 5605, 2545, { steps: 200, settleMs: 6000 });` },
    // ---- 2. the villages' tracks wind
    { id: "kolo-plan", kind: "layout", label: "A hut village from above (Kolo)",
      focus: "BEFORE: two straight lanes crossing in a plus, a fenced yard in each quarter. AFTER: a worn track winds in from the road to the meeting ground and its well and on out to the fields, a second one leaves the other way, and the compounds stand along them where they fall, each with its gate on its track.",
      view: top(-4920, -1600, 140) },
    { id: "nur-plan", kind: "layout", label: "Nur Hollow from above",
      focus: "BEFORE: the same straight plus. AFTER: tracks that bend, a meeting ground off the middle, compounds along the tracks and on paths behind them.",
      view: top(7900, -2255, 140) },
    { id: "kolo-walk", kind: "layout", label: "Walking into Kolo from the road",
      focus: "BEFORE: the road ends at a straight dirt lane at the edge of the plus. AFTER: past the village's gateway the track bends away between the compounds toward the meeting ground.",
      view: cam(-4848, 2.4, -1577, -4905, 1.6, -1592, 62, [-4880, -1590]) },
    // ---- 3. Cape Harbor, looked at and played
    { id: "cape-plan", kind: "layout", label: "Cape Harbor from above",
      focus: "BEFORE: the port town had the second wave's street plan but nobody had looked: still twelve blocks in a box with a road round them. AFTER: the causeway runs on as Main Street; side streets off it on alternate sides, short back streets at the ends, no ring road; the edge is gardens and lanes.",
      view: top(490, 3095, 340) },
    { id: "cape-air", kind: "layout", label: "Cape Harbor from the air",
      focus: "BEFORE: a grid of blocks on a grey slab. AFTER: a main street of shops with side streets of houses off it.",
      view: `return H.air(700, 3330, 170, 490, 3095, { steps: 60, settleMs: 3000 });` },
    { id: "cape-street", kind: "play", label: "Cape Harbor's Main Street at eye height",
      focus: "BEFORE: Main Street crossed by a street every block. AFTER: shop fronts side by side down both sides, a side street opening off one side and then off the other. Walked: the floor is street the length of it.",
      view: cam(493.5, 2.1, 3030, 489, 2.6, 3140, 64, [490, 3095]) },
    { id: "cape-diner", kind: "play", label: "In Cape Harbor's diner (played)",
      focus: "BEFORE: the same check had never been run here. AFTER (played): walked in off Main Street, the clerk behind the counter sold a meal (cash went down, the bag changed); every shop in town was walked through and offers its trade.",
      view: front("Cape Harbor", "food", 0) },
    // ---- 4. the shops a town lost, back under their own names
    { id: "drygulch-stores", kind: "layout", label: "Dry Gulch's general stores",
      focus: "BEFORE: two shops in town were both called GENERAL STORE, and two more general stores the town once had were gone. AFTER: four general stores again, each under its own name, besides the Mercantile.",
      view: front("Dry Gulch", "hardware", 0, `side === "before" ? n === "GENERAL STORE" : /GENERAL STORE/.test(n) && n !== "GENERAL STORE"`) },
    { id: "pinecrest-spa", kind: "layout", label: "Pinecrest's second spa",
      focus: "BEFORE: Pinecrest had one ALPINE SPA; the second it once had was gone. AFTER: both are back, the second under a name of its own.",
      view: front("Pinecrest", "gym", 0, `side === "before" ? true : n !== "ALPINE SPA"`) },
    // ---- 5. inside the reshaped shells
    { id: "mbeya-store-plan", kind: "layout", label: "Inside a Mbeya City shop (from above)",
      focus: "BEFORE: the town's shops stood in the second wave's row shells. AFTER: the shells of the new plan, and the shop inside each fitted to it: the counter and the back room at the back, the floor open from the door.",
      view: plan("Mbeya City", "hardware", 0) },
    { id: "cape-diner-plan", kind: "layout", label: "Inside Cape Harbor's diner (from above)",
      focus: "BEFORE: a diner in the old row shell. AFTER: the diner in its new shell: booths down both walls, the counter and the kitchen at the back.",
      view: plan("Cape Harbor", "food", 0) },
    { id: "brandt-bank-plan", kind: "layout", label: "Inside the Brandt Crossing bank (from above)",
      focus: "BEFORE: the corner bank of the row, its strongroom behind the teller line. AFTER: the bank on its corner lot in the new plan, the strongroom still behind the teller line and the side passage kept.",
      view: plan("Brandt Crossing", "bank", 0) },
    { id: "pinecrest-gym-plan", kind: "layout", label: "Inside a Pinecrest spa (from above)",
      focus: "BEFORE: the spa in its row shell. AFTER: the spa in the new shell, its machines and benches laid out on the floor.",
      view: plan("Pinecrest", "gym", 0) },
  ],
});
