import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// fixed places (both builds): downtown slab x -165..165, z -865..-535; its quay
// 28 m out; the annex centre (380, -700); the annex bridge on z = -700.
const eye = (x, y, z, tx, ty, tz, fov) =>
  `return { pos: [${x}, ${y}, ${z}], look: [${tx}, ${ty}, ${tz}], fov: ${fov || 65}, stand: [${x}, 0.5, ${z}], steps: 60, settleMs: 2500 };`;

export default layout3dPreset({
  id: "layout3d2-downtown-shore",
  title: "Downtown's waterfront",
  description: "The water round downtown, its quays, the annex district across the channel, the annex bridge and the bay.",
  subjects: [
    {
      id: "shore-moat-top", kind: "layout",
      label: "The water round downtown, from 1,000 m",
      focus: "BEFORE: downtown sat in a square moat, the same 67 m wide all the way round, with square outside corners. AFTER: the far bank wanders, so the channel narrows and widens, and its outer corners are rounded like a river bend. The near side stays a straight built quay.",
      view: `return H.top(60, -660, 1000);`,
    },
    {
      id: "shore-far-bank", kind: "layout",
      label: "The far bank, seen from the downtown quay",
      focus: "BEFORE: across the water, a ruled strip of sand at the same distance all along. AFTER: a bank that comes and goes, armoured with rough stone at the waterline.",
      view: eye(-188, 1.7, -640, -260, 0, -790, 60),
    },
    {
      id: "shore-quay-eye", kind: "fake3d",
      label: "Standing on the downtown quay",
      focus: "BEFORE: the car park just stopped at the water behind a plain grey box. AFTER: a stone quay: a granite-capped parapet, a coping course on the edge, a stone wall face down into the water with a weed line, iron bollards and ladders.",
      view: eye(-186, 1.7, -650, -186, 0.3, -800, 65),
    },
    {
      id: "shore-quay-edge", kind: "fake3d",
      label: "The downtown quay wall, from the water",
      focus: "BEFORE: the slab's edge was a grey box on asphalt, with a strip of sand sloping into the water. AFTER: the quay's stone deck runs out over that slope to a wall face that drops into the water, with bollards along its edge and ladders down it.",
      view: eye(-212, 1.2, -700, -192, 0.2, -660, 55),
    },
    {
      id: "shore-beach-top", kind: "layout",
      label: "The city beach, from 260 m",
      focus: "BEFORE: a strip of sand laid along the edge of the car park, with nothing at either end. AFTER: the beach sits in a pocket between two rock groynes running out into the water, which is what holds sand on a city channel; the far bank backs off to give it open water.",
      view: `return H.top(-70, -905, 260, { stand: [-70, 1, -870] });`,
    },
    {
      id: "shore-annex-top", kind: "layout",
      label: "Commerce Annex from 330 m",
      focus: "BEFORE: a compass-drawn disc of lawn with a ring of beach sand, standing on dry land. AFTER: a district with a shape: a straight quay and promenade on the channel facing downtown, the rest of its edge kerbed and following its streets. No sand.",
      view: `return H.top(370, -700, 330);`,
    },
    {
      id: "shore-annex-quay", kind: "layout",
      label: "On the annex waterfront, looking at downtown",
      focus: "BEFORE: grass and a band of sand running down to the water. AFTER: a paved promenade on a quay wall, with bollards and chains, benches and lamps, looking across the channel at downtown.",
      view: eye(250, 1.7, -650, 200, 1.5, -720, 65),
    },
    {
      id: "shore-annex-edge", kind: "layout",
      label: "The annex's south edge, from the field",
      focus: "BEFORE: the lawn ended in a ring of beach sand in the middle of a field, 300 m from the sea. AFTER: no sand: the district's turf runs out into the field round it.",
      view: eye(380, 1.7, -575, 380, 0, -625, 65),
    },
    {
      id: "shore-bridge-side", kind: "fake3d",
      label: "The annex bridge from the channel",
      focus: "BEFORE: a road painted on a sheet lying on the water, with two 19 m cable-stay towers holding up a deck that had nothing under it. AFTER: a concrete road bridge that rises over the water: a deck with thickness, a pier with cutwaters, abutments, retaining walls on the ramps, a railing and lamps.",
      view: eye(215, 2.2, -655, 216, 0.8, -700, 60),
    },
    {
      id: "shore-bridge-eye", kind: "fake3d",
      label: "Driving onto the annex bridge",
      focus: "BEFORE: flat road straight across, with towers and cables overhead. AFTER: the deck climbs over the water and comes down on the far bank, between a railing on a concrete upstand.",
      view: eye(176, 1.6, -697, 280, 2.2, -700, 65),
    },
    {
      id: "shore-bay-top", kind: "layout",
      label: "The harbour bay south-east of downtown, from 1,100 m",
      focus: "BEFORE: the bay's shores were ruled lines with a square corner. AFTER: the marina keeps its straight quay; south of it and along the north shore the coast wanders as ground does.",
      view: `return H.top(380, -120, 1100, { stand: [120, 1, -120] });`,
    },
  ],
});
