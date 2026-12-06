import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the first building of a kind with an upstairs, nearest downtown first
const K = (kind) => `const L = H.lots((l, b) => l.kind === ${JSON.stringify(kind)} && (b.storeys | 0) >= 2); if (!L.length) return null; const b = L[0].building;`;
const MT = `const m = CBZ.cityMegaTower(); if (!m) return null; const b = m.lot.building;`;

export default layout3dPreset({
  id: "layout3d-offices-towers",
  title: "Offices and towers",
  description: "Office floors, control rooms, boardrooms, the Spire's ground floor and the office furniture in them.",
  subjects: [
    {
      id: "control-room-plan", kind: "layout",
      label: "Casino, first floor: the security floor from above",
      focus: "BEFORE: the CCTV console and screen wall stood at the far end of an empty 25 m floor. AFTER: the control room is a walled room with a door; in front of it the guards' office: desks, lockers, a briefing table.",
      view: K("casino") + `return H.plan(b, 1);`,
    },
    {
      id: "control-room-eye", kind: "layout",
      label: "Casino, first floor: walking in from the stairs",
      focus: "BEFORE: a hall with one desk and a TV wall 20 m away. AFTER: the guards' desks and lockers, and the control room behind its own wall and door.",
      view: K("casino") + `return H.eye(b, 3, 0, 20, 0, { floor: 1 });`,
    },
    {
      id: "server-rack", kind: "fake3d",
      label: "Control room: the server racks beside the screen wall",
      focus: "BEFORE: each rack was one black box with four lit stripes. AFTER: a real rack: plinth, posts, side panels, rails, and servers with drive bays and status lights.",
      view: K("casino") + `return H.eye(b, 22.4, 0.4, 25.5, 2.5, { floor: 1, aim: 1.1, fov: 58 });`,
    },
    {
      id: "spire-lobby-plan", kind: "layout",
      label: "The Apex Penthouse (52 storeys): ground floor from above",
      focus: "BEFORE: no lobby at all; the tower's only lift stood alone on the car deck. AFTER: a residents' lobby round the lift: glass wall and door, concierge desk, mailboxes, seating, a walkway from the drive-in.",
      view: MT + `return H.plan(b, 0);`,
    },
    {
      id: "spire-lobby-eye", kind: "layout",
      label: "The Apex Penthouse: crossing the car deck to the lift",
      focus: "BEFORE: a steel lift box standing on bare concrete. AFTER: the lift opens into a glazed lobby with a concierge desk.",
      view: MT + `return H.eye(b, 4, 6, 14, -10);`,
    },
    {
      id: "boardroom-plan", kind: "layout",
      label: "City Hospital, admin floor from above",
      focus: "BEFORE: one meeting table standing in a 25 m hall. AFTER: a glass-walled boardroom on the far wall with a door, and a waiting lounge in front of it.",
      view: K("hospital") + `return H.plan(b, 1);`,
    },
    {
      id: "boardroom-eye", kind: "layout",
      label: "City Hospital, admin floor: from the stairs",
      focus: "BEFORE: a table and chairs in the middle of an empty floor. AFTER: the boardroom is a room you walk into through its glass door.",
      view: K("hospital") + `return H.eye(b, 2, 0, 20, 0, { floor: 1 });`,
    },
    {
      id: "desk-floor-plan", kind: "layout",
      label: "Casino, second floor (the back office) from above",
      focus: "BEFORE: 56 identical desks stamped wall to wall, and no office for whoever runs the floor. AFTER: the manager's glazed corner office with its door, desk and visitors' chairs, the desks kept clear of it.",
      view: K("casino") + `return H.plan(b, 2);`,
    },
    {
      id: "reception-desk", kind: "fake3d",
      label: "Lobby reception desk (City Hall)",
      focus: "BEFORE: a grey block with a slab on top. AFTER: a built desk: panelled timber front, stone ends, a visitors' ledge on brackets, the staff worktop with drawers, monitor and phone.",
      view: K("cityhall") + `return H.eye(b, 2.6, -1.6, 6.2, 0, { aim: 0.9, fov: 62 });`,
    },
  ],
});
