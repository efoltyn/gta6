/* LAYOUT + FAKE-3D SWEEP: HOMES
   Blocks of flats, the Apex Penthouse and the towers' pool floors, before and
   after. One subject = one page = one finding. The stage is shared
   (lib/layout3d-stage.mjs); this file is only the list of pages.

   The towers are found by the names on the property ladder (config.js
   CITY.homes), which both builds have. Three pages show a thing that moved
   to a different room (the penthouse's bed, kitchen, bar, piano and pool
   table, the hot tub): their cameras look where the thing is on each side.

   HARNESS TRAP: those cameras are typed in the tower's own metres (Q below),
   read off this seed's towers (90210, the stage's): the flagship's lift on
   its -x wall at z +8.4, the Aerie's street door on -x. Another seed or a
   moved lift wants them worked out again. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const T = (re) => `const l = H.byName(${re}); if (!l) throw new Error("no such tower"); const b = l.building;`;
// the penthouse storey: Q(x, z, y) is a point in the tower's own metres, y over that floor
const PH = `${T("/Apex Penthouse/")} const fy = H.frame(b).floorY(51); const Q = (x, z, y) => [b.ox + x, fy + y, b.oz + z];`;
// the Aerie's pool storey
const AP = `${T("/Skyline Aerie/")} const fy = H.frame(b).floorY(4); const Q = (x, z, y) => [b.ox + x, fy + y, b.oz + z];`;

const subjects = [
  { id: "flats-every-floor", kind: "layout", label: "The Studio tower: a storey of flats, from above",
    focus: "BEFORE: nine of this tower's ten storeys are a bare slab with strip lights and a toilet block in one corner. AFTER: every storey is a hall with flats off it, each with a kitchen, a bathroom and a bedroom at the window.",
    view: `${T("/The Studio/")} return Object.assign(H.plan(b, 1), { steps: 90 });` },

  { id: "ground-floor", kind: "layout", label: "The Studio tower: ground floor, from above",
    focus: "BEFORE: behind its shop windows the whole ground floor is one empty concrete box (the small house standing in it is the hitman's room). AFTER: a lobby inside the door, the laundry and the manager's office behind the windows, flats behind them, the lift at the end of the hall.",
    view: `${T("/The Studio/")} return Object.assign(H.plan(b, 0), { steps: 90 });` },

  // (the player is stood on the pavement outside the door for these two, so the
  // people who walk up to talk to him gather out there and not in the picture)
  { id: "lobby", kind: "layout", label: "Open-Plan Flat tower: the way in",
    focus: "BEFORE: the entrance is a bare box two flats wide, with nothing in it but a grey slab. AFTER: a lobby: mailboxes and the door panel on the wall by the street door, a directory and plants, the hall to the lift, and a room of the building either side (a notice board and a bench are on the wall behind the camera).",
    view: `${T("/Open-Plan Flat/")} const v = H.eye(b, 0.6, -2.5, 4.8, 2.3, { fov: 86, eye: 2.3, aim: 0.9 }); const F = H.frame(b); const s = F.at(-3.5, 0, F.gy + 0.2); v.stand = [s.x, s.y, s.z]; v.steps = 90; return v;` },

  { id: "mailboxes", kind: "fake3d", label: "Open-Plan Flat tower: the mailboxes",
    focus: "BEFORE: a grey slab with three grey rectangles on it, standing in the middle of the floor. AFTER: a cabinet on the wall with a locked door and a name card for every flat, a slot for outgoing post, two parcel lockers and a ledge.",
    view: `${T("/Open-Plan Flat/")} const d = b.localDoor, tx = -d.nz, tz = d.nx; const mx = b.ox + d.x + d.nx * 3.0 + tx * 1.35, mz = b.oz + d.z + d.nz * 3.0 + tz * 1.35; const fy = H.frame(b).floorY(0);
      return { pos: [mx - tx * 2.4 + d.nx * 0.3, fy + 1.5, mz - tz * 2.4 + d.nz * 0.3], look: [mx, fy + 1.15, mz], fov: 60, stand: [b.ox + d.x - d.nx * 3.5, fy + 0.1, b.oz + d.z - d.nz * 3.5], steps: 90 };` },

  { id: "stairs-and-lift", kind: "layout", label: "Open-Plan Flat tower: second storey, from above",
    focus: "BEFORE: the corridor reaches neither the stairs (they are inside the corner flat) nor the lift (it opens into a living room), and the bays over the street door are a bare hole on every storey. AFTER: the hall runs from the front to the lift, a cross hall leads to the stair door, and flats fill the floor.",
    view: `${T("/Open-Plan Flat/")} return Object.assign(H.plan(b, 1), { steps: 90 });` },

  { id: "penthouse-plan", kind: "layout", label: "The Apex Penthouse, from above",
    focus: "BEFORE: the top of the property ladder is one 27 metre white floor: a bed in a corner, a sofa in another, blocks along the walls, a door standing in a stub of wall. AFTER: a foyer off the lift, a front door, a gallery, a study, a games room, a master suite, a guest room, and a great room with the kitchen in it.",
    view: `${T("/Apex Penthouse/")} return Object.assign(H.plan(b, 51, { tilt: 0.5, cut: 2.6 }), { steps: 90 });` },

  { id: "penthouse-bedroom", kind: "layout", label: "The Apex Penthouse: the bedroom",
    focus: "BEFORE: the bedroom is a bed on a plinth in a corner of the open floor, in plain view of the lift, with no walls, no wardrobe and no bathroom anywhere on the storey. AFTER: a bedroom of its own in the glass corner, reached through a dressing room, with a bathroom beside it.",
    view: `${PH} if (side === "before") return { pos: Q(-5.6, -5.2, 1.7), look: Q(-11.0, -10.8, 0.7), fov: 70, stand: Q(-5.6, -5.2, 0.1), steps: 90 };
      return { pos: Q(3.9, 6.5, 1.65), look: Q(10.2, 11.6, 0.8), fov: 88, stand: Q(3.9, 6.5, 0.1), steps: 90 };` },

  { id: "penthouse-kitchen", kind: "fake3d", label: "The Apex Penthouse: the kitchen",
    focus: "BEFORE: the kitchen is the white block with a lid and one stool: no fridge, no cooker, no sink. AFTER: a wall of tall units with two ovens and a coffee niche, an island with a sink, a hob and drawers, stools at its overhang, lamps over it.",
    view: `${PH} if (side === "before") return { pos: Q(5.8, -3.6, 1.6), look: Q(10.6, 0.4, 0.7), fov: 62, stand: Q(5.8, -3.6, 0.1), steps: 90 };
      return { pos: Q(-7.1, -7.1, 1.65), look: Q(-11.2, -1.9, 0.9), fov: 80, stand: Q(-7.1, -7.1, 0.1), steps: 90 };` },

  { id: "penthouse-bar", kind: "fake3d", label: "The Apex Penthouse: the bar",
    focus: "BEFORE: the bar is a brown block in front of a glowing blue panel, with five coloured sticks for bottles. AFTER: a back bar with cabinets, a mirror and lit glass shelves of bottles, and a counter with a brass foot rail and stools.",
    view: `${PH} if (side === "before") return { pos: Q(7.6, 8.6, 1.6), look: Q(12.4, 11.4, 1.1), fov: 62, stand: Q(7.6, 8.6, 0.1), steps: 90 };
      return { pos: Q(2.9, -7.1, 1.6), look: Q(0.4, -2.4, 1.1), fov: 70, stand: Q(2.9, -7.1, 0.1), steps: 90 };` },

  { id: "penthouse-piano", kind: "fake3d", label: "The Apex Penthouse: the grand piano",
    focus: "BEFORE: the piano is the dark slab lying on the floor in front of the lift doors (the green cube is a plant). AFTER: a grand piano in the great room: the curved case, the lid up on its prop, the strings under it, keys, pedals, three legs on casters and a bench.",
    view: `${PH} if (side === "before") return { pos: Q(-7.4, 12.9, 1.5), look: Q(-11.0, 10.0, 0.5), fov: 60, stand: Q(-7.4, 12.9, 0.1), steps: 90 };
      return { pos: Q(0.2, -8.4, 1.55), look: Q(2.4, -11.0, 0.85), fov: 62, stand: Q(0.2, -8.4, 0.1), steps: 90 };` },

  { id: "penthouse-pool-table", kind: "fake3d", label: "The Apex Penthouse: the pool table",
    focus: "BEFORE: the pool table is the green box with a brown lid on six stubs, out on the open floor. AFTER: a games room with a pool table: turned legs, cloth, cushions and rails with sights, six pockets, the balls racked, cues, a light over it and a cue rack on the wall.",
    view: `${PH} if (side === "before") return { pos: Q(5.4, -5.0, 1.6), look: Q(9.4, -1.2, 0.6), fov: 62, stand: Q(5.4, -5.0, 0.1), steps: 90 };
      return { pos: Q(-4.4, 3.5, 1.6), look: Q(-1.6, 0.9, 0.75), fov: 66, stand: Q(-4.4, 3.5, 0.1), steps: 90 };` },

  { id: "pool-hall", kind: "fake3d", label: "Skyline Aerie tower: the pool floor",
    focus: "BEFORE: the pool is a blue rectangle laid on a white floor and the sun beds are white boxes. AFTER: a tiled tank with a stone coping, steps with handrails, a ladder and lane lines; slatted loungers with tables between them; palms.",
    view: `${T("/Skyline Aerie/")} return Object.assign(H.eye(b, 4, -8, 20, 6, { floor: 4, fov: 80 }), { steps: 90 });` },

  { id: "pool-hot-tub", kind: "fake3d", label: "Skyline Aerie tower: the hot tub",
    focus: "BEFORE: the hot tub is a grey box with a blue lid in a corner. AFTER: a round stone tub with a wide rim, lit water, head rests, steps up to it and a grab rail.",
    view: `${AP} if (side === "before") return { pos: Q(7.4, 7.6, 1.5), look: Q(11.15, 11.05, 0.4), fov: 60, stand: Q(7.4, 7.6, 0.1), steps: 90 };
      return { pos: Q(-6.4, -6.2, 1.5), look: Q(-10.35, -10.15, 0.5), fov: 60, stand: Q(-6.4, -6.2, 0.1), steps: 90 };` },

  { id: "pool-flagship", kind: "layout", label: "The flagship tower: its pool floor, from above",
    focus: "BEFORE: the storey sold as the pool floor is an empty white plate: the pool was never drawn, and no lift or stair reaches it. AFTER: a pool hall: the pool, loungers, changing rooms with showers and a WC, a hot tub and a sauna, and the lift stops here.",
    view: `${T("/Apex Penthouse/")} return Object.assign(H.plan(b, 49, { tilt: 0.35 }), { steps: 90 });` },

  { id: "cabin", kind: "layout", label: "The Hunter's Cabin, from above",
    focus: "BEFORE: the cabin is an empty box with a strip light: no bed, no kitchen, no bathroom. AFTER: a cabin somebody lives in: a room with a kitchen corner, a table, a sofa and a TV, a bedroom with a wardrobe, and a bathroom.",
    view: `${T("/Hunter.s Cabin/")} return Object.assign(H.plan(b, 0, { pad: 1.8 }), { steps: 180, settleMs: 2500, again: true });` },
];

export default layout3dPreset({
  id: "layout3d-homes",
  title: "Homes",
  description: "Blocks of flats get a real floor plan (lobby, halls, lift landing, stair door, flats on every storey); the Apex Penthouse and the towers' pool floors become rooms with real fittings; the hunter's cabin becomes a house.",
  subjects,
});
