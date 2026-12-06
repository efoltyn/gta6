/* layout3d2-metro-fabric — the cities the metro planner lays (city/metroplan.js,
   built by metro_fabric.js and metro_ground.js): Gang City West across the
   harbour, the Goldspire / Cape Harbor / Neon Reef rings, Kingsport and Karvel.
   Seen from the air and from the street, before and after.

   Every view is a fixed world coordinate: the plans are deterministic and the
   places did not move, so the same camera shows the same block on both builds.
   (Karvel, the owner's copy-paste city, is left as it was on purpose.) */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const eye = (x, z, tx, tz, o) => `return Object.assign({ pos: [${x}, 1.7, ${z}], look: [${tx}, 1.9, ${tz}], fov: 70, stand: [${x}, 0.5, ${z}], steps: 90, settleMs: 3000 }, ${JSON.stringify(o || {})});`;

export default layout3dPreset({
  id: "layout3d2-metro-fabric",
  title: "The planned cities",
  description: "Gang City West, the town rings and Kingsport: the backs of the terraces, the neighbourhood buildings, the car parks, the works, the river ends and the station.",
  subjects: [
    {
      id: "terrace-backs-air", kind: "layout", label: "Gang City West: a terrace block from 40 m",
      focus: "BEFORE: behind every row of houses ran one open lawn the length of the block. Nobody owned any of it and nothing led to the back doors. AFTER: a service alley runs down the middle. Each house has its own fenced yard, about half have a back kitchen wing, and a third have a garage on the alley.",
      view: `return H.air(-760, -820, 40, -700, -880);`,
    },
    {
      id: "terrace-backs-eye", kind: "fake3d", label: "Gang City West: standing behind the terraces",
      focus: "BEFORE: behind the houses was only a flat green field and the bare backs of the houses. AFTER: you stand in the back alley. There are board fences and brick yard walls, gates, and garages with their doors set back in a real opening.",
      view: `const M = CBZ.metroCities.find((m) => m.id === "cityborough");
const b = M.plan.blocks.find((k) => k.use === "rows" && -713 > k.x0 && -713 < k.x1 && -820 > k.z0 && -820 < k.z1);
if (!b) return null;
const alongX = (b.x1 - b.x0) >= (b.z1 - b.z0);
const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
return alongX ? { pos: [b.x1 - b.sw - 2, 1.7, mz], look: [b.x0, 1.9, mz], fov: 70, stand: [b.x1 - b.sw - 2, 0.5, mz], steps: 90, settleMs: 3000 }
              : { pos: [mx, 1.7, b.z1 - b.sw - 2], look: [mx, 1.9, b.z0], fov: 70, stand: [mx, 0.5, b.z1 - b.sw - 2], steps: 90, settleMs: 3000 };`,
    },
    {
      id: "ring-church-school", kind: "layout", label: "Goldspire: the terrace streets round the old town",
      focus: "BEFORE: block after block of the same terraces, nothing else. AFTER: each neighbourhood has its school on its middle block and a church on a far corner, its steeple and clock on the corner and the nave along the street. The terraces carry on past it.",
      view: `return H.air(-300, 900, 60, -200, 1000);`,
    },
    {
      id: "mall-carpark", kind: "layout", label: "Gang City West: Stonegate Mall's car park",
      focus: "BEFORE: two fields of identical stall rows, 360 m long, no tree, no kerb, no way to walk to the doors. AFTER: every pair of rows is backed by a kerbed, planted island with trees, and a paved walk crosses the car park to the mall's entrances.",
      view: `return H.air(-1100, -620, 50, -1020, -700);`,
    },
    {
      id: "mall-carpark-top", kind: "fake3d", label: "Gang City West: the mall from 300 m",
      focus: "BEFORE: from the air the car park was stall lines painted on grass, with torn patches of asphalt (the lawn under it showed through). AFTER: the lawn is laid round the car parks, not under them, so the asphalt is solid at any height.",
      view: `return H.top(-1020, -700, 300);`,
    },
    {
      id: "works-blocks", kind: "layout", label: "Gang City West: the works blocks by the terraces",
      focus: "BEFORE: each works block was asphalt kerb to kerb, two sheds standing in a 10,000 m2 slab of tarmac across the street from the houses. AFTER: the hard standing is the service yard in front of the loading docks, open to both side streets, plus the tank pads. The rest is a planted verge with trees on the street faces.",
      view: `return H.air(-1250, -1150, 110, -1000, -1080);`,
    },
    {
      id: "river-street-end", kind: "layout", label: "Kingsport: a downtown street at the river",
      focus: "BEFORE: the street ran on past the last crossing, through the riverside park, and stopped in a rounded blob of asphalt on the grass a few metres from the water. Nobody's door was on it and there was no bridge. AFTER: it ends at the avenue as a plain T junction. The riverside park runs unbroken to the water.",
      view: `return H.air(-3420, 2620, 25, -3480, 2680);`,
    },
    {
      id: "river-street-ends-top", kind: "layout", label: "Kingsport: the river through downtown from 400 m",
      focus: "BEFORE: street after street ran down to the river bank and stopped on the sand or the grass, with no bridge. AFTER: the streets with nothing on them that led only to the water are gone. The ones still fronted by a building stop at that building.",
      view: `return H.top(-3200, 2600, 400);`,
    },
    {
      id: "station-forecourt", kind: "layout", label: "Kingsport Union Station",
      focus: "BEFORE: the city's main station was its train shed alone, standing in a field. There was no building to buy a ticket in, no forecourt and no road to it. AFTER: a stone head house with its clock tower stands against the shed. A forecourt runs from its doors to the street, with a paved square and then the station car park.",
      view: `return H.air(-3900, 3560, 130, -3745, 3700);`,
    },
  ],
});
