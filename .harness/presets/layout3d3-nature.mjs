import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Third wave, nature: the open items the second wave's book left on the
// land (Mount Mercy's ground, the desert's outline, the Greater Mercy range,
// the mesa's cliff). Every view is a fixed place, the same camera on both
// builds.
export default layout3dPreset({
  id: "layout3d3-nature",
  title: "Nature, third wave",
  description: "Mount Mercy's ground, the Saltlands from the air, the Greater Mercy range and the mesa cliffs.",
  subjects: [
    { id: "mercy-ground", kind: "layout", label: "Mount Mercy from the south",
      focus: "BEFORE: the mountain stood on a bright green rectangle with four ruled edges, its own valley floor drawn as a separate slab. AFTER: the valley is the country's own ground; the mountain's edge is its foot, the lake's shore and the ski run.",
      view: `return H.air(350,-2900,500,350,-3950);` },
    { id: "mercy-top", kind: "layout", label: "Mount Mercy from 2,200 m",
      focus: "BEFORE: from the air a green rectangle with the massif cut off along its top edge. AFTER: no rectangle: the massif ends on a wandering foot on every side and the valley round it is the same ground as the country.",
      view: `return H.top(350,-3850,2200);` },
    { id: "desert-outline", kind: "layout", label: "The Saltlands from 5,000 m",
      focus: "BEFORE: a rectangle of dunes (the dune tiles built round the player) in a khaki plain, cut by ruled lines where the basin ran on past it. AFTER: the basin is sand to its own rounded rim, the dune field inside it ends in sand along a wandering line, and the dunes far off are drawn on the ground too.",
      view: `return H.top(5575,2577,5000,{far:20000});` },
    { id: "desert-air", kind: "layout", label: "The Saltlands at an angle",
      focus: "BEFORE: the dune field ended in a straight sand edge against grey-olive ground. AFTER: the sand runs on past the dunes and fades to scrub at the basin's own rim.",
      view: `return H.air(3300,2300,700,5000,2600);` },
    { id: "range-front", kind: "fake3d", label: "The Greater Mercy range from the valley",
      focus: "BEFORE: smooth green domes poking out of a plain in front of the range: the ground was laid over the mountains and buried their lower 100 m. AFTER: the range stands on the land; its front summits are the ends of spurs running down from the main crest, wooded on their flanks.",
      view: `return H.air(-1200,-4100,350,-600,-5300);` },
    { id: "range-cone", kind: "fake3d", label: "The Greater Mercy range from the south east",
      focus: "BEFORE: a lone green cone with a white tip standing apart at the range's east end. AFTER: it is the end of an arm of the range, joined to the main crest by a ridge.",
      view: `return H.air(1700,-3900,600,300,-5300);` },
    { id: "range-top", kind: "layout", label: "The Greater Mercy range from 3,000 m",
      focus: "BEFORE: a main massif and, in front of it, separate blobs with ragged green skirts. AFTER: one massif with arms reaching south, ending on its own foot line.",
      view: `return H.top(150,-5300,3000);` },
    { id: "mesa-cliff", kind: "fake3d", label: "A mesa's cliff",
      focus: "BEFORE: rows of V-shaped saw teeth along the cliff, and a zigzag where the red rock met the sand: the mesa was drawn on the dunes' 7 m grid. AFTER: each mesa is its own mesh laid on its own contours: a clean cliff band, rock in beds, and a talus apron running out into the sand.",
      view: `return H.air(6486+220,3184-150,35,6486,3184,{fov:55});` },
    { id: "mesa-air", kind: "fake3d", label: "A mesa from the air",
      focus: "BEFORE: a red patch with a stair-stepped outline and saw-toothed bands. AFTER: a table of rock with a flat cap, a sheer band, a ledge and a talus apron, its outline smooth.",
      view: `return H.air(6486+360,3184-260,110,6486,3184,{fov:50});` },
  ],
});
