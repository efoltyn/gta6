/* LAYOUT + FAKE-3D SWEEP — the Bullring race stadium (games/race.html).
   The race page has its own stage (lib/layout3d-race-stage.mjs) with the same
   overlay as the shared one. Views are placed in the circuit's own frame:
   H.at(s, u, y), s along the track from the start/finish line, u across it
   (+ toward the stands, - into the infield). */
import { layout3dRacePreset } from "./lib/layout3d-race-stage.mjs";

export default layout3dRacePreset({
  id: "layout3d-race",
  title: "Bullring race stadium",
  description: "Pit boxes, pit road, garages, team trucks, infield buildings and the car park at the Bullring.",
  subjects: [
    {
      id: "race-wagon-track", kind: "fake3d",
      label: "Pit boxes, seen from a car on the track",
      focus: "BEFORE: each team's pit box was a coloured cube with a lid on two poles and a blue card floating in the air: a lemonade stand. AFTER: a rolling tool cabinet on wheels with drawers, a deck, a ladder, seats, monitors, a rail and a canopy with the sponsor.",
      view: `const s = H.boxS(4); return { pos: H.at(s - 5.5, H.wallU + 6.5, 1.5), look: H.at(s + 0.5, H.wallU + 2.2, 1.9), fov: 50 };`,
    },
    {
      id: "race-wagon-row", kind: "fake3d",
      label: "The row of pit boxes from pit road",
      focus: "BEFORE: twelve identical cubes that differ only by paint. AFTER: twelve working pit boxes, each with the parts a crew uses; the team colour is on the canopy and the cabinet.",
      view: `return { pos: H.at(H.boxS(0) - 9, H.wallU - 3.2, 2.4), look: H.at(H.boxS(5), H.wallU, 1.4), fov: 50 };`,
    },
    {
      id: "race-pit-layout", kind: "layout",
      label: "Pit road from above: stalls, wall and pit boxes",
      focus: "BEFORE: the stalls were on the garage side, so the crews at their pit boxes behind the wall had to cross the fast lane to reach their car. AFTER: the stalls run along the pit wall where the crews come over it, the fast lane is on the garage side, and the boxes stand on a paved strip.",
      view: `const s = H.boxS(4); return { pos: H.at(s, 10, 24), look: H.at(s, H.PIT.u - 2, 0), fov: 55 };`,
    },
    {
      id: "race-garage-bay", kind: "fake3d",
      label: "A garage stall from pit road",
      focus: "BEFORE: the open garage doors were black rectangles painted on the wall. AFTER: each door opens into a real stall: floor, walls, lit ceiling, the door rolled up on its drum, tool chests, a bench, tyres and a back door.",
      view: `const s = H.boxS(2); return { pos: H.at(s + 1, H.uF + 7, 1.7), look: H.at(s, H.uF - 4, 1.6), fov: 60 };`,
    },
    {
      id: "race-hauler-front", kind: "fake3d",
      label: "A team transporter in the infield",
      focus: "BEFORE: the team trucks were a white brick on a black brick with a sticker: no wheels, no cab, no glass. AFTER: a tractor with cab glass, hood, grille, stacks, tanks and wheels, coupled to a trailer on two axles in the team's paint.",
      view: `const s = H.boxS(2); return { pos: H.at(s + 5.7, H.uB - 40, 3), look: H.at(s, H.uB - 21, 2.2), fov: 50 };`,
    },
    {
      id: "race-hauler-backup", kind: "layout",
      label: "Behind the garages: where the trucks park",
      focus: "BEFORE: the trucks parked cab-first against a blank garage back wall, so nothing could be unloaded. AFTER: each truck is backed up to its own garage with the lift gate at a roll-up door, a lane between, and the cab facing out.",
      view: `const s = H.boxS(3); return { pos: H.at(s + 5, H.uB - 1.2, 1.8), look: H.at(s - 1.5, H.uB - 9, 2.0), fov: 62 };`,
    },
    {
      id: "race-pylon", kind: "fake3d",
      label: "The scoring tower",
      focus: "BEFORE: three stacked boxes standing in the trucks' way behind the garages. AFTER: a tower on a plinth with an open steel frame, a caged ladder, framed screens and a crown with the sponsor, moved to the open spot behind the drivers' bay.",
      view: `return { pos: H.at(35, H.uB - 38, 7), look: H.at(3, H.uB - 9, 18), fov: 66 };`,
    },
    {
      id: "race-care-centre", kind: "fake3d",
      label: "The infield care centre",
      focus: "BEFORE: a white box with a red band and a smaller box for an ambulance. AFTER: a clinic with windows, a glass entrance under a canopy, an ambulance bay door, the red cross and roof plant, and an ambulance with wheels, glass and lights.",
      view: `return { pos: H.at(-118 + 8, -40 + 26, 3.2), look: H.at(-118 - 2, -40 + 5, 1.8), fov: 58 };`,
    },
    {
      id: "race-media-centre", kind: "fake3d",
      label: "The media centre",
      focus: "BEFORE: a grey box with two pale stripes for windows. AFTER: two storeys of glass behind mullions with a floor band between, an entrance canopy, an outside stair to the roof, a roof rail and satellite dishes.",
      view: `return { pos: H.at(120 - 16, -42 + 24, 8), look: H.at(120 + 1, -42, 5), fov: 60 };`,
    },
    {
      id: "race-car-park", kind: "fake3d",
      label: "The car park outside the stadium",
      focus: "BEFORE: hundreds of parked cars made of two boxes each, in team colours, packed in rows with no aisles. AFTER: real car shapes with wheels, glass and lamps in road-car colours, in painted stalls, nose to nose with drive aisles; lamp posts with arms and lights.",
      view: `const z0 = 69.7 + CBZ.race.venue.spec(H.core).outerU(0) + 10, zA = z0 + 11.1; return { pos: [-150, 2.0, zA], look: [-118, 0.6, zA + 4], fov: 60 };`,
    },
  ],
});
