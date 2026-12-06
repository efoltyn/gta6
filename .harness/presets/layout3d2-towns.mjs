/* layout3d2-towns — the small towns and settlements: their plan, their edge,
   how you arrive, the villages round them (the layout sweep, second wave).

   Every view is a fixed place in the world (seed 90210), so the same camera
   shows the old town and the new one. The towns used:
     Brandt Crossing   300, -2268   the grain town 1.5 km north of downtown
     Mbeya City      -4660, -1600   the west capital, with Kolo village west of it
     Dry Gulch        5605,  2537   the desert town on the Saltlands highway
     Pinecrest         640, -3630   the mountain village under Mount Mercy */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// a still camera: where it is, what it looks at
const cam = (px, py, pz, lx, ly, lz, fov, stand, steps) =>
  `return { pos: [${px}, ${py}, ${pz}], look: [${lx}, ${ly}, ${lz}], fov: ${fov || 58}, stand: [${stand ? stand[0] : lx}, 1, ${stand ? stand[1] : lz}], steps: ${steps || 90}, settleMs: ${steps ? 6000 : 3500} };`;

export default layout3dPreset({
  id: "layout3d2-towns",
  title: "Small towns",
  description: "The small towns and villages outside the cities: the street plan, Main Street, the edge of town, the church, school and water tower, the hut villages.",
  subjects: [
    { id: "town-plan", kind: "layout", label: "A small town from above (Brandt Crossing)",
      focus: "BEFORE: four blocks on a slab of asphalt, the same wide road round every one, a whole block of lawn, and grass right up to the outer kerb. AFTER: the road in becomes Main Street with shops in a row down both sides, narrow streets of houses behind, and past the last street more houses with yards, a church, a school and a water tower.",
      view: `return H.top(285, -2305, 280);` },
    { id: "town-arrive", kind: "layout", label: "Arriving in town off the country road",
      focus: "BEFORE: the road in met a ring road, with a lawn on one side and the blank side of a block on the other. AFTER: it runs straight on as Main Street: the filling station on the corner, shop fronts side by side, the church at the far end.",
      view: cam(300, 13, -2366, 300, 1, -2262, 60, [300, -2300]) },
    { id: "main-street", kind: "layout", label: "Main Street at eye height",
      focus: "BEFORE: a wide road with a filling station and a gap on one side. AFTER: a street of shops on both sides, each with its own front, sign and door, standing wall to wall.",
      view: cam(301.5, 2.1, -2219, 299, 3.2, -2330, 66, [300, -2268]) },
    { id: "back-street", kind: "layout", label: "A street behind Main Street",
      focus: "BEFORE: every street in town was the same wide road with a centre line and parking bays. AFTER: the side streets are about half as wide, with the green, fences and the backs of the yards along them.",
      view: cam(236, 2.3, -2269.5, 372, 2.2, -2268, 64, [300, -2268]) },
    { id: "town-edge", kind: "layout", label: "Where the town ends",
      focus: "BEFORE: the last kerb, then grass, drawn with a ruler. AFTER: houses with yards and sheds on the far side of the last street, a lane that runs out to a field gate, trees behind the gardens, gaps where a field comes up to the road.",
      view: cam(418, 34, -2176, 322, 0, -2244, 58, [330, -2250]) },
    { id: "town-church", kind: "layout", label: "The end of Main Street",
      focus: "BEFORE: Main Street ended at the ring road and open grass; no town had a church. AFTER: the church closes the street: a nave with pointed windows, a tower with a louvred belfry and a spire, a walled yard with a gate and graves.",
      view: cam(279, 9, -2222, 302, 6, -2184, 60, [300, -2230]) },
    { id: "town-school", kind: "layout", label: "The school at the edge of town",
      focus: "BEFORE: empty grass past the outer road; no town had a school. AFTER: a brick schoolhouse with tall windows, a porch and a bell cupola, a flagpole, swings and a see-saw in a railed yard.",
      view: cam(240, 11, -2222, 266, 2, -2185, 60, [262, -2230]) },
    { id: "water-tower", kind: "layout", label: "The town's water tower",
      focus: "BEFORE: nothing stood over the roofs; one town looked like the next from the road. AFTER: a steel tank on four braced legs with its riser, catwalk and ladder, the town's name on it.",
      view: cam(240, 7, -2287, 203, 11, -2321, 62, [240, -2290]) },
    { id: "capital-plan", kind: "layout", label: "Mbeya City from above",
      focus: "BEFORE: nine blocks on a black rectangle, a ring road, a lawn in the middle block, half the lots empty. AFTER: Main Street runs between the two roads that come into town with the shops along it, narrow house streets behind, and the edge goes on in houses, lanes, a church, a school and a water tower.",
      view: `return H.top(-4660, -1615, 255, { steps: 260, settleMs: 7000, fog: false });` },
    { id: "capital-and-villages", kind: "layout", label: "The west capital and its villages",
      focus: "BEFORE: a grid on an asphalt slab with two tan rectangles hung off it by roads. AFTER: a town with a main street, a church and outlying houses; each village is fenced compounds along its lanes, entered through a gateway.",
      view: cam(-4600, 160, -1400, -4700, 0, -1570, 55, [-4660, -1600], 200) },
    { id: "village-plan", kind: "layout", label: "A hut village from above (Kolo)",
      focus: "BEFORE: the town's grid drawn in dirt: a track round all four sides, a cross through the middle, street lamps on a hut village. AFTER: the lanes run only where people walk, each hut stands in its own fenced yard with the opening on the lane, and there are no lamp posts.",
      view: `return H.top(-4920, -1600, 125);` },
    { id: "village-gate", kind: "layout", label: "The way into the village",
      focus: "BEFORE: the road stopped at a dirt ring road with lamp posts round it. AFTER: a pole gateway with the village's name on it, and the lane running in between fenced yards.",
      view: cam(-4846, 2.6, -1577, -4905, 2.2, -1586, 62, [-4880, -1590]) },
    { id: "desert-town", kind: "layout", label: "Dry Gulch, the desert town",
      focus: "BEFORE: six blocks of lawn on an asphalt slab in the sand. AFTER: the highway is Main Street with the saloon, the casino and the stores along it, bare dirt yards instead of lawns, and past the last street homesteads, an adobe mission and a school.",
      view: `return H.air(5605, 2735, 118, 5605, 2545, { steps: 200, settleMs: 6000 });` },
    { id: "mountain-village", kind: "layout", label: "Pinecrest, the mountain village",
      focus: "BEFORE: six blocks on a black slab at the foot of the mountain, one or two buildings a block. AFTER: a village street with the lodge bar, the clinic and the shops in a row, houses on the streets behind, and outlying houses and a timber chapel past the last street.",
      view: `return H.air(640, -3442, 118, 640, -3622, { steps: 200, settleMs: 6000 });` },
  ],
});
