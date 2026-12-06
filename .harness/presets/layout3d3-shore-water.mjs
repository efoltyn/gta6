import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// fixed places (both builds): downtown slab x -165..165, z -865..-535; its
// quay deck 28-34 m out; the beach on the north side between x -150 and 10,
// its groynes 9 m past each end; the annex centre (380, -700), its quay at
// x 238; Kingsport's container quay x -3190..-2740 south of z 4600; the
// Kings River through Kingsport's downtown at about x -3450; Karvel is the
// same plan moved by (+7780, -4400).
const eye = (x, y, z, tx, ty, tz, fov, o) =>
  `return Object.assign({ pos: [${x}, ${y}, ${z}], look: [${tx}, ${ty}, ${tz}], fov: ${fov || 65}, stand: [${x}, 0.5, ${z}], steps: 90, settleMs: 3000 }, ${JSON.stringify(o || {})});`;

export default layout3dPreset({
  id: "layout3d3-shore-water",
  title: "Shore and water",
  description: "The downtown quay and groynes in play, the channel into the harbour, the Commerce Annex re-planned and walkable, Kingsport's berth, and the embanked metro rivers.",
  subjects: [
    {
      id: "quay-deck-stand", kind: "play",
      label: "Jumping the downtown parapet onto the quay deck",
      focus: "BEFORE: the player was put on the outer metres of the stone deck, past the line the game took for the water's edge, and sank into the stone up to the chest. AFTER: the deck is solid all the way to its face: he stands on it.",
      view: `const A = CBZ.city.arena, P = CBZ.player, x = A.minX - 31, z = A.center.z + 40;
        P.pos.set(x, 0.4, z); P.vy = 0;
        for (let i = 0; i < 75; i++) CBZ.stepSim(1 / 30);
        return { pos: [x + 7.5, 2.4, z + 6], look: [x, 0.7, z], fov: 50, showPlayer: true, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 1 };`,
    },
    {
      id: "groyne-swim", kind: "play",
      label: "Swimming across the end of a beach groyne",
      focus: "BEFORE: a swimmer heading east across the last few metres of the western groyne swam straight through its stones and came out on the far side. AFTER: the stones are solid as drawn: he stops against them.",
      view: `const A = CBZ.city.arena, S = A.shore, P = CBZ.player, K = CBZ.keys;
        const gx = S.beach.x0 - 9, z = A.minZ - 28 - 24;
        P.pos.set(gx - 7, -1.9, z); P.vy = 0;
        for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
        K["w"] = true;
        for (let i = 0; i < 330; i++) { CBZ.cam.yaw = -Math.PI / 2; CBZ.stepSim(1 / 30); }
        K["w"] = false;
        for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
        return { pos: [gx - 1, 13, z + 15], look: [gx, -0.6, z - 1], fov: 52, showPlayer: true, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 1 };`,
    },
    {
      id: "moat-harbour-top", kind: "layout",
      label: "Where the downtown channel meets the harbour, from 330 m",
      focus: "BEFORE: the water round downtown stopped at its south-east corner, 38 m short of the harbour, with a strip of sand between them: a boat could not get from one to the other. AFTER: the channel runs on round the corner and opens into the harbour beside the marina, its banks in rough stone.",
      view: `return H.top(255, -485, 330);`,
    },
    {
      id: "moat-harbour-eye", kind: "layout",
      label: "Looking down the channel from downtown's south-east corner",
      focus: "BEFORE: the channel ended in a sand bank. AFTER: it carries on between stone banks and opens into the harbour, the marina beyond.",
      view: eye(186, 2.2, -502, 290, 0, -462, 62),
    },
    {
      id: "annex-plan-top", kind: "layout",
      label: "Commerce Annex from 330 m",
      focus: "BEFORE: a 4 by 4 table of identical 33 m lawn squares, one small house alone in each, the towers dropped into the squares. AFTER: a district with a high street from the bridge, a waterfront road, side streets ending in T junctions, blocks of different sizes built up along their streets, a square.",
      view: `return H.top(370, -700, 330);`,
    },
    {
      id: "annex-air", kind: "layout",
      label: "Commerce Annex from the bridge side",
      focus: "BEFORE: houses standing alone in lawn squares between streets of the same width. AFTER: buildings along the street fronts with gardens behind, the twin towers on the high street, the waterfront houses facing the promenade.",
      view: `return H.air(250, -520, 170, 390, -700);`,
    },
    {
      id: "annex-street", kind: "layout",
      label: "Walking into the annex off the bridge",
      focus: "BEFORE: a grid street with a lawn and one small house on each side. AFTER: Bridge Street, lined with shop-front houses, street trees and the twin towers ahead.",
      view: eye(292, 1.7, -696, 420, 3, -700, 64),
    },
    {
      id: "annex-quay-edge", kind: "fake3d",
      label: "The annex quay wall from the channel",
      focus: "BEFORE: a band of drawn sand lay between the quay wall and the water along most of the promenade. AFTER: the water runs right up to the stone face.",
      view: eye(206, 3.2, -640, 240, 0, -676, 62),
    },
    {
      id: "docks-top", kind: "layout",
      label: "Kingsport container terminal from 380 m",
      focus: "BEFORE: between the edge of the quay and the water lay 15 to 45 m of sand, and the container ship was moored on it. AFTER: the berth is dredged: deep water right up to the quay wall the whole length of the terminal, the ship alongside it.",
      view: `return Object.assign(H.top(-2990, 4690, 380), { stand: [-2950, 1, 4610], steps: 120, settleMs: 4000 });`,
    },
    {
      id: "docks-berth", kind: "layout",
      label: "Kingsport container terminal: the berth under the cranes",
      focus: "BEFORE: a strip of tan sand between the concrete quay and the water, the ship lying beyond it. AFTER: the quay wall stands in the water and the ship lies against it.",
      view: `return Object.assign(H.air(-2840, 4585, 42, -2990, 4712), { stand: [-2950, 1, 4610], steps: 120, settleMs: 4000 });`,
    },
    {
      id: "ksriver-top", kind: "layout",
      label: "Kingsport: the river through downtown from 420 m",
      focus: "BEFORE: the river ran between banks of sand and grass, towers on either side. AFTER: it is embanked: a stone river wall each side with a paved riverside walk on top, the water up to the wall.",
      view: `return Object.assign(H.top(-3300, 2600, 420), { steps: 120, settleMs: 4000 });`,
    },
    {
      id: "ksriver-walk", kind: "fake3d",
      label: "Kingsport: on the river bank downtown",
      focus: "BEFORE: a lawn running down to a strip of sand at the water. AFTER: the riverside walk: paving, a stone parapet on the river wall, lamps and benches, the water below the wall.",
      view: eye(-3470, 1.7, 2600, -3420, 0, 2700, 65, { steps: 120, settleMs: 4000 }),
    },
    {
      id: "karvel-top", kind: "layout",
      label: "Karvel: the river through the centre from 700 m",
      focus: "BEFORE: the same river and the same banks of sand and grass. AFTER: Karvel's copy of the embankment: walls and walks both sides.",
      view: `return Object.assign(H.top(4330, -1500, 700), { steps: 150, settleMs: 5000 });`,
    },
  ],
});
