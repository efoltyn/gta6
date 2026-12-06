/* layout3d2-roads-network — the road network outside downtown and the metro
   grids: the country roads and the links between places, how a freeway ends,
   the ghost road beds at corners, and the bridges. One page per finding.

   Every view finds its place from a fixed world coordinate (the plan's own
   numbers: world/worldplan.js), so the same camera stands over the same
   ground on the build before and the build after. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// HARNESS TRAP: a highway's paint and its rails are shown or hidden by the
// distance from the camera that draws them, set while that camera draws
// (city/highways.js detailCull). The stage draws each page once, so a page
// whose camera arrives from far away came out with no lane lines and no
// guardrails. A clip plane far above everything (clipY: 9000) cuts nothing
// and makes the stage draw the page twice; the second frame has them.

// standing on the road, at a driver's eye height, looking along it
const eye = (x, z, tx, tz, h, fov) => `
  const f = (a, b) => (CBZ.floorAt ? CBZ.floorAt(a, b) : 0) || 0;
  const y = f(${x}, ${z}), y2 = f(${tx}, ${tz});
  return { pos: [${x}, y + ${h || 1.35}, ${z}], look: [${tx}, y2 + 1.1, ${tz}], fov: ${fov || 58}, far: 4000,
    stand: [${x}, y + 0.3, ${z}], steps: 90, settleMs: 3500, again: true, clipY: 9000 };`;

export default layout3dPreset({
  id: "layout3d2-roads-network",
  title: "Road network",
  description: "Country roads, links, freeway ends and bridges outside downtown and the metro grids",
  subjects: [
    { id: "pass-road-from-above", kind: "layout", label: "The Mercy Pass Road from 2,600 m (north is up)",
      focus: "BEFORE: one ruled line 4.7 km long, straight over the range. AFTER: it winds: round the Governor's wood, past the Mansion's gate, two bends up to the saddle and two down the far side.",
      view: `return H.top(-2750, -4900, 2600, { clipY: 9000 });` },
    { id: "pass-road-drivers-seat", kind: "layout", label: "Driving north up the Mercy Pass Road",
      focus: "BEFORE: the road runs dead straight to the horizon. AFTER: just ahead it leaves the straight and bends away left round the hill (follow the marker posts).",
      view: eye(-1948, -4390, -1962, -4720) },
    { id: "pass-road-end", kind: "layout", label: "The north end of the Mercy Pass Road, at the Cliff House",
      focus: "BEFORE: the road stops square in a field and a driveway dog-legs off its side to the estate. AFTER: it comes down to the estate's own gate and ends in a turning circle.",
      view: `return H.air(-2080, -6830, 190, -1760, -7230, { clipY: 9000 });` },
    { id: "coast-freeway-north-end", kind: "layout", label: "Where the Coast Freeway met Brandt Road, in the woods",
      focus: "BEFORE: six lanes of freeway end in a T on a two-lane country road. AFTER: the freeway ends 1.2 km south at the Crosstown junction; an ordinary two-lane road comes up to meet Brandt Road here.",
      view: `return H.air(-2150, -2080, 120, -2350, -2350, { clipY: 9000 });` },
    { id: "coast-freeway-end-junction", kind: "layout", label: "The Crosstown junction, where the Coast Freeway now ends",
      focus: "BEFORE: the six-lane freeway runs straight on north through the junction, a ruled line on to a country lane. AFTER: the freeway ends here and its traffic turns east; the road north is two lanes and narrows to them through a taper.",
      view: `return H.air(-2200, -1000, 130, -2380, -1200, { clipY: 9000 });` },
    { id: "coast-road-from-above", kind: "layout", label: "From the Crosstown junction (bottom) to Brandt Road (top), from 1,300 m (north is up)",
      focus: "BEFORE: six lanes of freeway ruled straight north for 1.2 km to a T with a two-lane country road in the woods. AFTER: the freeway stops at the junction at the bottom; a two-lane road goes on north through one double bend to Brandt Road.",
      view: `return H.top(-2735, -1765, 1300, { clipY: 9000 });` },
    { id: "brandt-road-from-above", kind: "layout", label: "Brandt Road from 1,200 m (north is up)",
      focus: "BEFORE: 3.3 km ruled dead straight through the woods. AFTER: it swings south and comes back to its line before the crossing.",
      view: `return H.top(-1100, -2290, 1200, { clipY: 9000 });` },
    { id: "brandt-road-drivers-seat", kind: "layout", label: "Driving east along Brandt Road",
      focus: "BEFORE: dead straight to the horizon. AFTER: ahead the road swings right into a long bend (follow the marker posts) and comes back left in the distance.",
      view: eye(-1900, -2348, -1350, -2288, 1.35, 44) },
    { id: "mbeya-road-from-above", kind: "layout", label: "The Mbeya Road from 1,100 m (north is up)",
      focus: "BEFORE: a 2 km ruled line from the freeway to the villages. AFTER: one long double bend on the way.",
      view: `return H.top(-3400, -1620, 1100, { clipY: 9000 });` },
    { id: "overseas-highway-from-above", kind: "layout", label: "The Overseas Highway down the desert, from 2,400 m (north is up)",
      focus: "BEFORE: dead straight for 5.5 km. AFTER: two long bends through the desert; straight past the gas stop and out along the cape.",
      view: `return H.top(5950, 4300, 2400, { clipY: 9000 });` },
    { id: "saltlands-shore-from-above", kind: "layout", label: "The Saltlands Highway down the gulf shore, from 2,400 m (north is up)",
      focus: "BEFORE: 2.6 km dead straight down the edge of the desert. AFTER: it swings east into the basin round the shore's bulge and comes back before it turns east for Dry Gulch.",
      view: `return H.top(3420, 1000, 2400, { clipY: 9000 });` },
    { id: "mercy-valley-climb-from-above", kind: "layout", label: "The Mercy Valley Road's climb to the Valley Highway, from 900 m (north is up)",
      focus: "BEFORE: from the corner past the ford it ran 900 m ruled straight north to the highway. AFTER: it eases east round the valley's shoulder and comes back to meet the highway square.",
      view: `return H.top(1880, -2800, 900, { clipY: 9000 });` },
    { id: "valley-road-from-above", kind: "layout", label: "The road up Mercy Valley from 1,700 m (north is up)",
      focus: "BEFORE: a white concrete causeway with snow banks, left from when the mountain was an island, ruled through green fields. AFTER: the valley's trunk road in the same black asphalt as the freeways that meet it. The snow is on the mountain.",
      view: `return H.top(170, -2000, 1700, { clipY: 9000 });` },
    { id: "valley-road-drivers-seat", kind: "layout", label: "On the Mercy Valley road, 2 km from the snow",
      focus: "BEFORE: six lanes of white plowed concrete between snow banks, in farmland. AFTER: an asphalt highway.",
      view: eye(476, -1500, 476, -1900, 1.6) },
    { id: "valley-road-mountain-end", kind: "layout", label: "Where the Valley Highway meets the mountain road",
      focus: "BEFORE: the six-lane white causeway runs on to the foot of the ski mountain. AFTER: north of the junction it is the two-lane resort road.",
      view: `return H.air(700, -3080, 120, 470, -3300, { clipY: 9000 });` },
    { id: "ghost-corner", kind: "layout", label: "A freeway corner from 1,000 m (the Valley Highway, north-east of Karvel)",
      focus: "BEFORE: beside the curve the ground wears a second road bed, round the square corner the road does not take. AFTER: one road.",
      view: `return H.top(6850, -3050, 1000, { clipY: 9000 });` },
    { id: "ford-bridge", kind: "fake3d", label: "The Mercy Ford bridge",
      focus: "BEFORE: the road carried on flat over the river: a slab on the water with a white box down each side and square blocks under it. AFTER: a bridge: the road climbs an embankment to abutments, steel girders on pile bents, a kerb and a railing.",
      view: `return H.air(1190, -2238, 34, 1325, -2352, { fov: 50, clipY: 9000 });` },
    { id: "ford-bridge-drivers-seat", kind: "fake3d", label: "Driving onto the Mercy Ford bridge",
      focus: "BEFORE: nothing says bridge but two white boxes. AFTER: the road rises onto the span between its railings.",
      view: eye(1196, -2348, 1300, -2349, 1.5) },
    { id: "gulf-head-bridge", kind: "fake3d", label: "The Saltlands Highway over the mouth of the Mercy, from the water",
      focus: "BEFORE: a strip of road lying on the river with boxes for piers. AFTER: two to three metres of air under steel girders, on round piles with a cap beam, between concrete abutments.",
      view: `return H.air(1612, -38, 1.6, 1556, -100, { fov: 58, clipY: 9000 });` },
    { id: "freeway-bridge", kind: "fake3d", label: "The Valley Highway over the Mercy",
      focus: "BEFORE: six lanes flat across the river on a slab. AFTER: a freeway bridge: embankments, a parapet with a top rail, four-column bents.",
      view: `return H.air(1345, -3140, 46, 1478, -3252, { fov: 52, clipY: 9000 });` },
    { id: "overseas-trestle", kind: "fake3d", label: "The Overseas Highway leaving Cape Solara",
      focus: "BEFORE: a road laid on the open sea for a kilometre. AFTER: a trestle: it climbs off the cape and crosses on piles, clear of the water, to the first key.",
      view: `return H.air(5780, 6360, 26, 5898, 6560, { fov: 55, clipY: 9000 });` },
  ],
});
