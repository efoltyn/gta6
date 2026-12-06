/* layout3d-airport-transit — the airport pages of the layout + fake-3D book.
   Halloran Field's terminal (check-in, the baggage halls, security, the gate
   floor, reclaim), its control tower, car park and car hire hut, the currency
   exchange booth, and Cape Harbor Regional's one-level terminal.

   Every view finds its place from the airport record both builds publish
   (CBZ.airportById(id).terminal.plan and toWorld), so the same camera stands
   in the same building before and after. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Halloran: W(lx, lz, y) is a point in the field's own metres; MY is the gate floor
const HLR = `const ap = CBZ.airportById("halloran"); const pl = ap.terminal.plan;
const W = (lx, lz, y) => { const w = ap.toWorld(lx, lz); return [w.x, y, w.z]; };
const cx = (pl.x0 + pl.x1) / 2, MY = pl.mezzY;
const down = (lx, lz, h, y, clip) => { const c = W(lx, lz, y || 0); return { pos: [c[0], (y || 0) + h, c[2] + 0.01], look: c, up: [0, 0, -1], fov: 50, clipY: clip, stand: W(lx, lz, (y || 0) + 0.2) }; };
`;
// Cape Harbor is turned on the map: UP is the field's "away from the kerb"
const CHR = `const ap = CBZ.airportById("capeharbor-air"); const pl = ap.terminal.plan;
const W = (lx, lz, y) => { const w = ap.toWorld(lx, lz); return [w.x, y, w.z]; };
const cx = (pl.x0 + pl.x1) / 2; const a0 = ap.toWorld(0, 0), a1 = ap.toWorld(0, -1); const UP = [a1.x - a0.x, 0, a1.z - a0.z];
`;

export default layout3dPreset({
  id: "layout3d-airport-transit",
  title: "Airport and transit",
  description: "Halloran Field and Cape Harbor Regional: terminals that work as buildings, and the things in them built from their real parts.",
  subjects: [
    {
      id: "checkin-plan", kind: "layout", label: "Halloran: the check-in hall from above",
      focus: "BEFORE: check-in desks stand as islands in an empty hall. The staff are wedged in a half-metre slot on top of the bag belt, and the belt ends under the desks. AFTER: the desks are piers that grow out of a back wall. Each has a staff aisle with its own door, and its belt runs through the wall into a baggage hall.",
      view: HLR + `return down(pl.x0 + 44, (pl.z0 + pl.z1) / 2 + 1, 58, 0, 4.0);`,
    },
    {
      id: "checkin-desk", kind: "fake3d", label: "Halloran: a check-in desk",
      focus: "BEFORE: a wood-grain box with a grey slab on it, a grey block for a bag scale, a flat grey card for a screen, in front of a blank wall. AFTER: a desk with a passenger shelf and a worktop, screen, printers, a weigh belt with side rails, a belt on to the collector, numbered screens overhead.",
      view: HLR + `const s = pl.islands[0]; return { pos: W(s.x - 5.6, s.z1 - 2.2, 1.6), look: W(s.x - 1.4, s.z1 - 5.6, 0.95), fov: 62, stand: W(s.x - 11, s.z1 + 4, 0.2) };`,
    },
    {
      id: "baggage-hall", kind: "layout", label: "Halloran: behind check-in, under the gate floor",
      focus: "BEFORE: nothing is behind check-in. The whole ground floor under the gates is one open 175 m floor with a single bare belt on it. AFTER: a walled baggage hall for staff: the check-in belts come through the wall onto a sorting belt and a make-up carousel, bag carts wait by roller doors to the apron.",
      view: HLR + `const c = W(pl.x0 + 38, pl.z0 + 10, 0); return { pos: [c[0] + 4, 30, c[2] - 34], look: c, fov: 55, clipY: MY - 0.6, stand: W(pl.x0 + 38, pl.z0 + 24, 0.2) };`,
    },
    {
      id: "security-plan", kind: "layout", label: "Halloran: security from above",
      focus: "BEFORE: five machines in a row on the lip of the gate floor, a metre from the stair head, with a line of bare glass either side. AFTER: a walled checkpoint. You come up the stair into a queue, go through a lane, and leave sideways by the apron glass. Glass closes every gap between the lanes.",
      view: HLR + `return down(cx, pl.z0 + 10.5, 36, MY, MY + 3.3);`,
    },
    {
      id: "security-lane", kind: "fake3d", label: "Halloran: a security lane",
      focus: "BEFORE: the X-ray machine is a grey cube, its roller tables are two floating slabs, the metal detector is three planks. AFTER: an X-ray tunnel with lead curtains on a cabinet, roller beds on legs with trays, the operator's screens and stool, a walk-through arch on foot plates with its control head.",
      view: HLR + `const x = pl.secLanes[1], z = pl.secZ; return { pos: W(x + 2.7, z + 5.4, MY + 1.65), look: W(x - 0.5, z + 0.2, MY + 0.95), fov: 62, stand: W(x + 2.7, z + 5.4, MY + 0.2) };`,
    },
    {
      id: "gate-seats", kind: "fake3d", label: "Halloran: gate lounge seating",
      focus: "BEFORE: pastel blue slabs on a white brick with white sticks for armrests. No legs, no frame. AFTER: airport beam seating: a steel beam on two legs with feet, shaped seat and back shells with pads, armrests, in back-to-back rows.",
      view: HLR + `const g = ap.bridges[1]; return { pos: W(g.ax + 5.5, pl.z0 + 3.1, MY + 1.3), look: W(g.ax + 8.5, pl.z0 + 5.5, MY + 0.45), fov: 60, stand: W(g.ax + 5.5, pl.z0 + 3.1, MY + 0.2) };`,
    },
    {
      id: "gate-desk", kind: "fake3d", label: "Halloran: a gate, its desk and its door",
      focus: "BEFORE: the gate desk is a wood-grain box, the agent stands on the passengers' side of it with his back to them, and the way to the aircraft is a bare gap in the glass. AFTER: a podium with screen, printer and flight board, the agent behind it facing the lounge, a framed boarding door with pass readers and a queue lane.",
      view: HLR + `const g = ap.bridges[1]; return { pos: W(g.ax + 8.2, pl.z0 + 7.2, MY + 1.6), look: W(g.ax + 1.4, pl.z0 + 0.8, MY + 1.25), fov: 62, stand: W(g.ax + 8.2, pl.z0 + 7.2, MY + 0.2) };`,
    },
    {
      id: "gate-floor", kind: "layout", label: "Halloran: the gate floor at gate 1 from above",
      focus: "BEFORE: single rows of seats across an empty floor, all facing one way, and nothing else on the whole level. AFTER: back-to-back rows either side of a clear way to the door, a queue lane and podium at the gate, and a coffee bar with tables.",
      view: HLR + `return down(pl.x0 + 44, pl.z0 + 10.5, 36, MY, MY + 3.3);`,
    },
    {
      id: "jet-bridge", kind: "fake3d", label: "Halloran: inside a jet bridge",
      focus: "BEFORE: a bare steel trough: the floor is the same plate as the walls, nothing to hold, no lights. AFTER: a ribbed rubber floor, a handrail down each side on brackets, a light strip overhead, and the operator's console in the cab at the aircraft door.",
      view: HLR + `const g = ap.bridges[1], j = g.jb; return { pos: W(g.ax - 0.2, g.az - 0.4, MY + 1.7), look: W(j.cab.x, j.cab.z, j.cab.y + 1.3), fov: 78, stand: W(g.ax, g.az, MY + 0.2) };`,
    },
    {
      id: "reclaim-plan", kind: "layout", label: "Halloran: arrivals, under the gate floor at the east end",
      focus: "BEFORE: arriving passengers had no way down from the gates, and this end of the ground floor was bare. AFTER: a stair comes down from the gate floor into a reclaim hall with two belts. The bags are fed through a wall from a strip the carts drive into. Two doorways lead out to the arrivals side of the main hall.",
      view: HLR + `return down(pl.x1 - 37, pl.z0 + 11.5, 44, 0, MY - 0.6);`,
    },
    {
      id: "reclaim-belt", kind: "fake3d", label: "Halloran: a baggage reclaim belt",
      focus: "BEFORE: a grey slab with a smaller slab on top, fed by a black plank from the window. AFTER: a carousel of overlapping plates with a steel skirt and a rubber bumper rail, a feed belt that comes through a curtained hatch in the wall and slides bags onto it, suitcases going round, the belt's number on a post.",
      view: HLR + `const r = pl.reclaim; return { pos: W(r.x - 8.8, r.z + 4.9, 1.7), look: W(r.x + 0.8, r.z - 0.5, 0.75), fov: 64, stand: W(r.x - 8.8, r.z + 4.9, 0.2) };`,
    },
    {
      id: "arrivals-hall", kind: "layout", label: "Halloran: the arrivals side of the main hall",
      focus: "BEFORE: the hall had check-in desks and nothing else: no toilets, nowhere to eat, no car hire, nowhere to wait. AFTER: the east half is arrivals: doorways from reclaim, car hire counters, a cafe with a back room and tables, benches, and public toilets by the stair.",
      view: HLR + `return { pos: W(pl.x1 - 62, pl.z1 - 9, 2.9), look: W(pl.x1 - 40, pl.zm + 1.5, 1.2), fov: 72, stand: W(pl.x1 - 62, pl.z1 - 9, 0.2) };`,
    },
    {
      id: "exchange-booth", kind: "fake3d", label: "Halloran: the currency exchange",
      focus: "BEFORE: a green block with a dark slab on its face and a glowing chip. AFTER: a booth you deal with through glass: a counter wall with a shelf, a glazed screen with a speaking grille and a cash tray, the rates on lit boards, the clerk's desk and door, a roof with the name on it. The safe is under the counter, out of sight.",
      view: `const t = CBZ.city.arena.airportTerminal; const px = t.ox + t.w / 2 - 10, pz = t.oz + t.d / 2 - 3;
return { pos: [px - 3.4, 1.65, pz - 5.0], look: [px + 0.2, 1.25, pz - 0.4], fov: 62, stand: [px - 6, 0.2, pz - 8] };`,
    },
    {
      id: "tower-door", kind: "layout", label: "Halloran: the foot of the control tower",
      focus: "BEFORE: the tower's door is a black card stuck on solid concrete, and the only stair starts on the far side of the tower from it. AFTER: a real doorway into a lobby with the controllers' lift, and the stair starts just round the corner from the door.",
      view: HLR + `return { pos: W(125 - 3.6, 250 + 8.6, 1.7), look: W(125 - 0.4, 250 + 1.6, 1.7), fov: 66, stand: W(125 - 3.6, 250 + 8.6, 0.3) };`,
    },
    {
      id: "tower-cab", kind: "fake3d", label: "Halloran: inside the control tower cab",
      focus: "BEFORE: a lid across the whole cab at desk height. The controller stands buried to the chest in it, his console is hidden under it and the screens sit on it like ornaments. AFTER: the cab is a room: the console with its screens and strip bay, chairs, a supervisor's desk, a rail round the stair opening.",
      view: HLR + `return { pos: W(125 - 2.9, 250 + 3.2, 34.05 + 1.75), look: W(125 + 0.6, 250 - 2.0, 34.05 + 0.85), fov: 84, stand: W(125 - 1, 250 + 1.5, 34.3) };`,
    },
    {
      id: "carpark-ramp", kind: "layout", label: "Halloran: the car park ramp",
      focus: "BEFORE: the ramp climbs straight into the underside of the deck above. There is no opening: nothing could drive up it. AFTER: the deck is cut open over each ramp with a wall round the opening, the ramps alternate sides so a car can turn from one onto the next, and the way in has a height bar, ticket machines and barriers.",
      view: HLR + `return { pos: W(39 - 21, 238 + 9.8, 1.7), look: W(39 + 4, 238 + 9, 2.7), fov: 74, stand: W(39 - 24, 238 + 16, 0.3) };`,
    },
    {
      id: "carpark-stair", kind: "layout", label: "Halloran: the car park's stair and lift",
      focus: "BEFORE: the stair treads pass through a concrete wall, the lift is an empty glass box, and the flight to the top deck stops two metres short of it. AFTER: a dog-leg stair with half landings and handrails that reaches every level, a lift with doors on each floor and its car at the bottom, a pay machine in the lobby.",
      view: HLR + `return { pos: W(39 + 34 - 11.5, 238 - 14 + 10.5, 1.7), look: W(39 + 34 - 2.6, 238 - 14 + 3.6, 2.6), fov: 74, stand: W(39 + 34 - 11.5, 238 - 14 + 10.5, 0.3) };`,
    },
    {
      id: "hire-hut", kind: "fake3d", label: "Halloran: the car hire return office",
      focus: "BEFORE: a grey cube with a pale rectangle on one face. AFTER: a cabin on a plinth with clad walls, a service window with a shelf, a door with a frame and handle, a roof with the sign on its fascia, a key drop, and a desk and key board inside.",
      view: HLR + `return { pos: W(-15.2 - 4.6, 234.9 + 6.2, 1.7), look: W(-15.2 - 0.2, 234.9, 1.5), fov: 62, stand: W(-15.2 - 5, 234.9 + 7, 0.3) };`,
    },
    {
      id: "cargo-docks", kind: "layout", label: "Halloran: the cargo shed's truck docks",
      focus: "BEFORE: six loading docks open onto a lawn. No lorry could reach them. AFTER: a paved truck court joins the docks to the service road.",
      view: HLR + `return { pos: W(-215 - 26, 179 + 42, 7), look: W(-215 + 14, 179 + 20, 1.5), fov: 62, stand: W(-215 - 20, 179 + 36, 0.3) };`,
    },
    {
      id: "hangar-floor", kind: "layout", label: "Halloran: inside the maintenance hangar",
      focus: "BEFORE: a shed with one work stand in it and four dark boxes for tool chests. No office, no stores, nowhere to work. AFTER: along the back wall, a two-storey block with the stores below and the hangar office above up a steel stair, parts racking, a workbench under a tool board, roller tool cabinets with drawers, jacks and oil drums, a marked walkway.",
      view: HLR + `return { pos: W(5 + 10, 175 + 6, 2.2), look: W(5 - 26, 175 + 31, 2.6), fov: 78, stand: W(5 + 10, 175 + 6, 0.3) };`,
    },
    {
      id: "regional-hall", kind: "layout", label: "Cape Harbor Regional: the hall from the doors",
      focus: "BEFORE: meadow grass grows through the terminal floor. The check-in islands stand in front of the security lanes, and security is a row of boxes on a line of glass. AFTER: no grass. Check-in piers on the left with the baggage hall behind their wall, a walled checkpoint in the middle, toilets, car hire and a cafe on the right, reclaim in its own room at the end.",
      view: CHR + `return { pos: W(cx - 4, pl.z1 - 2.5, 3.0), look: W(cx - 34, pl.z0 + 15, 1.0), fov: 80, stand: W(cx, pl.z1 - 3, 0.2), steps: 90, settleMs: 2500 };`,
    },
    {
      id: "regional-plan", kind: "layout", label: "Cape Harbor Regional: the terminal from above",
      focus: "BEFORE: one hall. Islands, a carousel and seats spread over it with a glass line across, and grass coming through. AFTER: zones: check-in piers and the staff baggage hall, the checkpoint through the wall, the gate lounge behind it, concessions along the wall, reclaim walled off at the end with its own door from the apron.",
      view: CHR + `const c = W(cx + 8, (pl.z0 + pl.z1) / 2, 0); return { pos: [c[0], 96, c[2]], look: c, up: UP, fov: 50, clipY: 3.9, stand: W(cx + 8, pl.z1 - 4, 0.2), steps: 40, settleMs: 1200 };`,
    },
  ],
});
