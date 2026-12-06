import { layout3dPreset } from "./lib/layout3d-stage.mjs";

/* The big single-purpose sites, as sites: the farm county, the speedway, the
   fight arena, the airport's landside, the marina and the container docks.
   Every view is a fixed world coordinate both builds share. */
export default layout3dPreset({
  id: "layout3d2-big-sites",
  title: "Big sites: farms, speedway, arena, airport, marina, docks",
  description: "The plan, edge, gates, parking and the way in of each big site on the map.",
  subjects: [
    {
      id: "farm-plan", kind: "layout",
      label: "The farm county from 1.6 km up",
      focus: "BEFORE: a 4 by 4 chessboard of equal square fields in a square frame, with a lane between every one. AFTER: fields of many sizes off a few farm tracks, hedges between them, a farmyard on its own drive, and an uneven edge into meadow.",
      view: `return H.top(2420, -2040, 1600);`,
    },
    {
      id: "farm-fields", kind: "fake3d",
      label: "The fields from a low plane",
      focus: "BEFORE: the field edges were painted brown lanes and a thin rail, so the fields read as coloured tiles. AFTER: real hedgerows with oaks standing in them between fields, fences with field gates along the tracks.",
      view: `return H.air(2200, -1500, 150, 2450, -1850);`,
    },
    {
      id: "farm-yard", kind: "layout",
      label: "The farmyard, from its track",
      focus: "BEFORE: the barn, house and silos stood loose in the corner square of the grid with no drive. AFTER: a gravel farmyard on the end of its own track off the farm road, its fields hedged round it.",
      view: `return H.air(2900, -1350, 90, 2990, -1480);`,
    },
    {
      id: "speedway-plan", kind: "layout",
      label: "Diamond Speedway site, straight down",
      focus: "BEFORE: no car park at all for a speedway, a lawn with no fence round it, and a bare white rectangle showing behind it. AFTER: car parks in aisles either side of the gate plaza with coach bays, a fence round the site, and the country in the corners.",
      view: `return H.top(800, -320, 600);`,
    },
    {
      id: "speedway-arrival", kind: "layout",
      label: "Driving in to the speedway",
      focus: "BEFORE: the access road ran onto a lawn in front of the stands; there was nowhere to park. AFTER: the lanes off the access road lead into lit car parks either side of the plaza.",
      view: `return H.air(640, -620, 110, 800, -440);`,
    },
    {
      id: "airport-arrival", kind: "layout",
      label: "Arriving at Halloran Field from the causeway",
      focus: "BEFORE: the six-lane causeway ran up to the airport's fence and stopped on grass; the road to the terminal existed only for the traffic code, not on the ground. AFTER: the road goes in through the gate and along the fence to the terminal.",
      view: `return H.air(40, -420, 50, 0, -250);`,
    },
    {
      id: "airport-plan", kind: "layout",
      label: "Halloran Field, the terminal end from above",
      focus: "BEFORE: no road on the field: cars sent to the terminal crossed the lawn beside the runway. AFTER: the landside road runs in at the north-east gate, down the east side and along the front to the forecourt.",
      view: `return H.top(-150, -120, 420);`,
    },
    {
      id: "airport-frontage", kind: "layout",
      label: "The terminal front, from the fields south of it",
      focus: "BEFORE: the low 'sea wall' the airport had when it was an island stood on the field's edge, in the middle of the kerb road, with a ploughed field right behind it. AFTER: a wide footway runs along the front and the low wall stands at the road's far edge.",
      view: `return H.air(-200, 140, 70, -200, 0);`,
    },
    {
      id: "arena-plan", kind: "layout",
      label: "Ironjaw Arena site, straight down",
      focus: "BEFORE: a 20,000-seat arena on a bare white disc on a white disc, with no car park and no fence. AFTER: two lit surface car parks north and south off the Mercy road, a paved walk from each to the doors, a perimeter fence open at the gates and walks, and a planted ring round the apron.",
      view: `return H.top(450, -940, 600);`,
    },
    {
      id: "arena-arrival", kind: "layout",
      label: "Coming up to Ironjaw Arena",
      focus: "BEFORE: one narrow causeway onto a concrete disc in a field. AFTER: car parks either side of the approach, entered from the road.",
      view: `return H.air(470, -880, 90, 640, -950);`,
    },
    {
      id: "marina-plan", kind: "layout",
      label: "The marina, straight down",
      focus: "BEFORE: a hundred berths on a quay that no road reached: grass and sand between it and the shore road, nowhere to leave a car. AFTER: a car park behind the quay with its own lane off the road.",
      view: `const s = CBZ.cityMarina && CBZ.cityMarina.site(); return s ? H.top(s.QX, s.BZ, 300) : H.top(233, -440, 300);`,
    },
    {
      id: "docks-yard", kind: "layout",
      label: "Kingsport container terminal, straight down",
      focus: "BEFORE: two small stacks by the gate and a huge bare slab between them and the cranes. AFTER: the yard is full: six-row container blocks in bands from the road to the crane lane, with truck lanes between.",
      view: `return H.top(-2965, 4450, 600);`,
    },
    {
      id: "docks-gate", kind: "fake3d",
      label: "Kingsport terminal's truck gate",
      focus: "BEFORE: the gate was a small white box with a dark rectangle for a window and one bar across a 16 m opening. AFTER: a gate plaza: in and out lanes either side of a kerbed island, a canopy on four columns, a glazed booth facing each lane, and a striped lift barrier per lane.",
      view: `return H.air(-2733, 4588, 13, -2768, 4616);`,
    },
    {
      id: "cape-field", kind: "layout",
      label: "Cape Harbor Regional from 900 m",
      focus: "BEFORE: the turned runway sat in a big north-up rectangle of mown airfield lawn that matched nothing, not the runway, the fence or the town. AFTER: the airfield is its own fenced rectangle, turned with its runway, and the country runs up to the fence.",
      view: `return H.top(838, 3610, 900);`,
    },
  ],
});
