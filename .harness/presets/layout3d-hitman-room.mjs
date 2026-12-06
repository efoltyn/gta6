/* layout3d-hitman-room: the hitman's spawn room, before and after.

   Every view finds the room the same way on both builds: stand it up
   (CBZ.hmRoom.ensure), take the scene object named "hmRoom", and place the
   camera in the room's own metres (origin = the middle of its floor, +z =
   its front door's side). The room moved (from inside a tower to a room of
   the motel), so a camera tied to the room shows the same thing on both
   sides: what is in front of his door, what is behind his wall. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// rm = the room, L = room metres -> world, D = his front door in room metres (just outside it)
const ROOM = `
  const rm = CBZ.hmRoom.ensure({ force: true }); if (!rm) return null;
  const G = H.obj("hmRoom"); if (!G) return null; G.updateMatrixWorld(true);
  const L = (x, y, z) => H.local(G, x, y, z);
  const D = G.worldToLocal(new THREE.Vector3(rm.door.x, G.position.y, rm.door.z));
  const motel = !!(CBZ.cityMotel && CBZ.cityMotel());
  const st = [rm.spawn.x, G.position.y + 0.2, rm.spawn.z];
  const c = L(0, 0, 0), bk = L(0, 0, -1), up = [bk[0] - c[0], 0, bk[2] - c[2]];
`;

export default layout3dPreset({
  id: "layout3d-hitman-room",
  title: "The hitman's room",
  description: "The room he wakes in was a hut standing inside a tower. Now it is one room of a real motel.",
  subjects: [
    {
      id: "motel-street", kind: "layout",
      label: "Where he lives, seen from the street",
      focus: "BEFORE: there is no motel. The room he rents is inside the ground floor of this ten-storey block, which is for sale. AFTER: a motel on its own block: rows of rooms, an office, a sign, parking.",
      view: `${ROOM}
        const b = rm.lot.building, far = L(0, 0, 17);
        const mid = [(c[0] + b.door.x) / 2, c[1] + 2.0, (c[2] + b.door.z) / 2];
        const dx = far[0] - c[0], dz = far[2] - c[2];
        return { pos: [mid[0] + dx * 1.3, c[1] + 6.5, mid[2] + dz * 1.3], look: mid, fov: 62, stand: st };`,
    },
    {
      id: "block-from-above", kind: "layout",
      label: "His block from above, roofs cut off",
      focus: "BEFORE: his room is a small house standing in the tower's empty hall, with nothing round it. AFTER: his room is one door in an L of rooms round a parking court, with the office on the street corner.",
      view: `${ROOM}
        const l = rm.lot;
        return { pos: [l.cx, c[1] + 84, l.cz], look: [l.cx, c[1], l.cz], up: up, fov: 30, clipY: c[1] + 2.45, stand: st };`,
    },
    {
      id: "outside-his-door", kind: "layout",
      label: "Stepping out of his front door",
      focus: "BEFORE: his door opens into the tower's hall, a few steps from its shop window. AFTER: it opens onto the motel's covered walk: parked cars, the court, the sign at the street.",
      view: `${ROOM}
        return { pos: L(D.x + 0.1, 1.66, D.z - 0.55), look: L(D.x - 5, 1.5, D.z + 16), fov: 78, stand: st };`,
    },
    {
      id: "along-the-front", kind: "layout",
      label: "The front of his room and what is next to it",
      focus: "BEFORE: one door, one window, no neighbours. AFTER: numbered doors in a row under one roof, a window and a cooler by each, chairs outside.",
      view: `${ROOM}
        return { pos: L(D.x - 8.6, 1.7, D.z + 0.15), look: L(D.x + 2, 1.35, D.z - 0.55), fov: 64, stand: st };`,
    },
    {
      id: "front-desk", kind: "layout",
      label: "Walking in off the street to ask for a room",
      focus: "BEFORE: the building's street door leads to an empty hall with his hut in it. Nobody runs the place. AFTER: the motel office: a counter, the key board, the clerk's side behind it.",
      view: `${ROOM}
        const d = rm.lot.building.door, nx = d.nx || 0, nz = d.nz || 0;
        const o = [d.x - nx * 5.6, c[1] + 1.62, d.z - nz * 5.6];
        return { pos: o, look: [d.x + nx * 2.5 + nz * 0.9, c[1] + 1.2, d.z + nz * 2.5 - nx * 0.9], fov: 66, stand: [o[0], c[1] + 0.2, o[2]] };`,
    },
    {
      id: "room-plan", kind: "layout",
      label: "His room from above, ceiling cut off",
      focus: "BEFORE: a hall-sized room with the furniture pushed to the walls and a bare middle, on the tower's concrete floor. AFTER: a motel room: bed, dresser and TV, table by the window, bathroom and closet at the back, carpet.",
      view: `${ROOM}
        return { pos: L(0, 27, 0), look: c, up: up, fov: 23, clipY: c[1] + 2.35, stand: st };`,
    },
    {
      id: "room-from-door", kind: "layout",
      label: "His room from just inside the door",
      focus: "BEFORE: wide, shallow and empty in the middle. AFTER: laid out the way a motel room is, with the bathroom and the open closet at the far end.",
      view: `${ROOM}
        return { pos: L(D.x * 0.9, 1.66, D.z - 1.35), look: L(-D.x * 0.5, 1.0, -D.z * 0.5), fov: 78, stand: st };`,
    },
    {
      id: "bathroom", kind: "layout",
      label: "The bathroom door",
      focus: "BEFORE: a white slab stuck on the back wall with nothing behind it. AFTER: a door that stands open on a real bathroom: tub, toilet, tiled walls, a window.",
      view: `${ROOM}
        return motel ? { pos: L(1.8, 1.6, -0.85), look: L(-0.75, 0.85, -3.0), fov: 72, stand: st }
          : { pos: L(1.2, 1.6, 0.6), look: L(2.4, 1.1, -2.5), fov: 60, stand: st };`,
    },
    {
      id: "behind-the-wall", kind: "layout",
      label: "Behind the bathroom wall, from above",
      focus: "BEFORE: the bathroom door is on an outside wall. Behind it is the tower's hall. AFTER: behind the door there is a bathroom, and next to it the vanity and the rail of clothes.",
      view: `${ROOM}
        const z = motel ? -2.7 : -2.5;
        return { pos: L(0.4, 14, z + 0.4), look: L(0.4, 0, z), up: up, fov: 26, clipY: c[1] + 2.3, stand: st };`,
    },
    {
      id: "closet-and-sink", kind: "layout",
      label: "Where he hangs his clothes and washes",
      focus: "BEFORE: a rail of clothes between two boards, on the wall by the front door. There is no sink anywhere. AFTER: a dressing alcove at the back: the closet rail, a vanity with a basin and a mirror, the bathroom beside it.",
      view: `${ROOM}
        return motel ? { pos: L(0.6, 1.6, -0.15), look: L(1.3, 1.0, -3.6), fov: 64, stand: st }
          : { pos: L(0.7, 1.6, 2.1), look: L(3.1, 1.15, 0.8), fov: 72, stand: st };`,
    },
    {
      id: "back-of-room", kind: "layout",
      label: "The back of his room, from outside",
      focus: "BEFORE: a blank box standing in the middle of a hall. AFTER: the back wall of the motel on the next street, a frosted bathroom window for each room.",
      view: `${ROOM}
        return { pos: L(5.5, 2.4, -11.5), look: L(0.5, 1.4, -3.9), fov: 62, stand: st };`,
    },
    {
      id: "his-door", kind: "fake3d",
      label: "His front door, window and cooler up close",
      focus: "BEFORE: a flat brown slab for a door, a white box under the window, a box for a lamp. AFTER: a door with its number, a handle, a lock and a kick plate, a cooler with louvres set in brick, a glass lamp.",
      view: `${ROOM}
        // (the hut stands a couple of metres inside the tower's shop glass: the camera stays on its side of the glass)
        return motel ? { pos: L(D.x - 1.9, 1.5, D.z + 3.0), look: L(D.x - 1.7, 1.2, D.z - 0.8), fov: 62, stand: st }
          : { pos: L(D.x - 2.25, 1.5, D.z + 0.55), look: L(D.x - 2.25, 1.2, D.z - 0.8), fov: 100, stand: st };`,
    },
  ],
});
