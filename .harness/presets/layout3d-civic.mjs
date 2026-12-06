/* LAYOUT + FAKE-3D SWEEP — PUBLIC BUILDINGS (lane "civic")
   The police station, the hospital, the courthouse, the counter halls
   (federal building, post office, records & licensing) and City Hall's
   ground floor, before and after. One subject = one page = one finding.

   A view finds its place from things both builds have: the precinct's site
   (CBZ.cityPrecinctSite), a lot's trade, a government shell's name. Inside a
   lot building `a` is metres along the door wall measured toward the stair
   core's side and `v` metres in from the door wall, so a view written once
   lands on the same spot whichever way the plan is mirrored. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the precinct: its origin, local +z = the street
const P = `const S = CBZ.cityPrecinctSite(); if (!S) throw new Error("no precinct site"); const ox = S.x, oz = S.z;`;
const PV = (px, pz, lx, lz, fov, ly, py) =>
  P + ` return { pos: [ox + ${px}, ${py == null ? 1.65 : py}, oz + ${pz}], look: [ox + ${lx}, ${ly == null ? 1.2 : ly}, oz + ${lz}], fov: ${fov || 65}, stand: [ox, 0.3, oz + 2] };`;
// a lot building of one trade; E(v0, a0, v1, a1, o) is H.eye in plan terms
const K = (k) => `const l = H.lot((l, b) => ((b.shop && b.shop.kind) || l.kind) === "${k}"); if (!l) throw new Error("no ${k} in this city");
  const b = l.building, F = H.frame(b), sr = b.stairPlan && b.stairPlan.rect;
  const s = sr && ((sr.x0 + sr.x1) / 2 * F.tx + (sr.z0 + sr.z1) / 2 * F.tz) < 0 ? -1 : 1;
  const E = (v0, a0, v1, a1, o) => H.eye(b, v0, s * a0, v1, s * a1, o);`;
// a government complex's building
const G = (site, i) => `const sh = (CBZ.govShells ? CBZ.govShells() : []).filter((q) => q.site === "${site}"); const g = sh[${i || 0}]; if (!g) throw new Error("no ${site} shell"); const b = g.b, F = H.frame(b);`;

const subjects = [
  // ---------------------------------------------------------------- the police station
  { id: "station-street", kind: "layout", label: "Police station: from the street",
    focus: "BEFORE: a blank box with a hole for a door, grass growing through the forecourt, the bail bondsman at a counter on the pavement. AFTER: windows on the lobby, glazed doors under the station's name, the two blue lamps, the helicopter on a roof pad, the bondsman in a kiosk.",
    view: PV(14, 34, 0, 10, 60, 3, 2.2) },
  { id: "station-plan", kind: "layout", label: "Police station: the whole floor from above",
    focus: "BEFORE: one hall 32 m wide with the police helicopter parked in the middle of it and a lawn growing through the floor. AFTER: a public lobby across the front, the booking room, the detectives' room with the evidence cage behind its own wall, cells and an interview room on the right.",
    view: P + ` return { pos: [ox + 3, 46, oz - 5], look: [ox + 3, 0, oz - 5], up: [0, 0, -1], fov: 50, clipY: 2.6, stand: [ox, 0.3, oz + 4] };` },
  { id: "station-door", kind: "layout", label: "Police station: what you see from the door",
    focus: "BEFORE: from the entrance you look straight across the detectives' desks at the evidence cage, past a helicopter. AFTER: the desk sergeant in front of a wall, a rail with a gate, and nothing behind it that the public should see.",
    view: PV(-0.2, 7.0, -7, -10, 78) },
  { id: "station-cells-plan", kind: "layout", label: "Police station: cells and interview room from above",
    focus: "BEFORE: the cell is one screen of bars with both ends open, and the interview room has no fourth wall. AFTER: two cells with walls, barred fronts and sliding doors on their own corridor; the interview room is closed, with a door.",
    view: P + ` return { pos: [ox + 9.8, 16.5, oz - 11], look: [ox + 9.8, 0, oz - 11], up: [0, 0, -1], fov: 50, clipY: 2.6, stand: [ox + 8, 0.3, oz - 6] };` },
  { id: "station-cell", kind: "layout", label: "Police station: the holding cell",
    focus: "BEFORE: a prisoner sits behind a 4 m screen of bars he could walk round. AFTER: a cell: a barred front, a sliding door with a lock, a bench, a steel toilet.",
    view: P + ` return side === "before"
      ? { pos: [ox + 7, 1.65, oz - 2.5], look: [ox + 14, 1.2, oz - 6.2], fov: 65, stand: [ox, 0.3, oz + 2] }
      : { pos: [ox + 10.9, 1.65, oz - 4.6], look: [ox + 14, 1.2, oz - 7.2], fov: 80, stand: [ox, 0.3, oz + 2] };` },
  { id: "station-bail", kind: "fake3d", label: "Police station: the bail window",
    focus: "BEFORE: a counter in the open with a sheet of glass on it, a beam and a sign card hanging in the air above. AFTER: a booth: walls, the window in its wall, the sign fixed over it, a door for the clerk.",
    view: PV(8.2, 8, 8.2, 3.4, 60, 1.6) },
  { id: "station-evidence", kind: "fake3d", label: "Police station: the evidence cage",
    focus: "BEFORE: chain-link with holes 60 cm across, like a garden trellis, round one shelf and one bag. AFTER: chain-link at a fence's scale, steel shelving full of boxed and bagged evidence, record cabinets along the outside.",
    view: PV(-5, -10.4, -12, -16, 70) },
  { id: "station-bonds", kind: "layout", label: "Police station: the bail bondsman",
    focus: "BEFORE: a man at a counter on the open pavement with his safe standing beside him. AFTER: a kiosk against the station wall: the counter is its front, the safe is inside behind a wall, a roof with his sign.",
    view: PV(18.5, 14.8, 19.3, 5, 60, 2.2) },

  // ---------------------------------------------------------------- the hospital
  { id: "hospital-plan", kind: "layout", label: "City Hospital: ground floor from above",
    focus: "BEFORE: one hall with beds against the lobby walls and the reception desk 20 m from the door. AFTER: waiting room and reception inside the door; behind a wall and double doors, the emergency floor with curtained bays, a nurses' station, and rooms off it.",
    view: K("hospital") + ` return H.plan(b, 0);` },
  { id: "hospital-door", kind: "layout", label: "City Hospital: walking in",
    focus: "BEFORE: an empty hall, a bed on the left, the desk far away at the back. AFTER: the reception desk in front of you, rows of seats to wait in, the doors to the emergency floor.",
    view: K("hospital") + ` return E(1.0, -0.6, 9, 1.5, { fov: 80 });` },
  { id: "hospital-bed", kind: "fake3d", label: "City Hospital: a patient's bed",
    focus: "BEFORE: a bedroom bed with a headboard, standing in the lobby. AFTER: a hospital bed in a curtained bay: castors, a raised back, side rails, a drip stand, the monitor and the gas outlets on the wall behind.",
    view: K("hospital") + ` return side === "before"
      ? H.eye(b, 7.5, -F.halfTan + 5.5, 6.5, -F.halfTan + 1.6, { fov: 55, aim: 0.6 })
      : E(F.D - 4.6, -2.3, F.D - 1.3, -4.5, { fov: 62, aim: 0.85 });` },
  { id: "hospital-ward-plan", kind: "layout", label: "City Hospital: upstairs from above",
    focus: "BEFORE: the floor over a hospital was an empty office with one meeting table. AFTER: a ward: two four-bed rooms, a corridor, the operating theatre behind its scrub room, the nurses' base, intensive care.",
    view: K("hospital") + ` return H.plan(b, 1);` },
  { id: "hospital-theatre", kind: "layout", label: "City Hospital: upstairs, where the theatre is",
    focus: "BEFORE: office carpet and a meeting table. AFTER: the operating theatre: the table under its lights, the anaesthetic machine, instrument tables.",
    view: K("hospital") + ` return side === "before"
      ? E(13.5, -2, F.D - 2, -8, { fov: 80, floor: 1 })
      : E(16.4, -6.0, F.D - 2.6, -8.2, { fov: 82, floor: 1 });` },

  // ---------------------------------------------------------------- the courthouse
  { id: "court-plan", kind: "layout", label: "Courthouse: ground floor from above",
    focus: "BEFORE: two pews in an empty hall, facing a blank partition; the judge's bench and the clerk are shut behind it. AFTER: a lobby with a screening lane and the clerk's window, a courtroom through double doors, a corridor to the stair with the judge's chambers and a holding cell.",
    view: K("courthouse") + ` return H.plan(b, 0);` },
  { id: "court-door", kind: "layout", label: "Courthouse: from inside the entrance",
    focus: "BEFORE: pews face a white wall with a hole in it. AFTER: the lobby, and through the open doors the courtroom.",
    view: K("courthouse") + ` return E(5.2, -3.44, 14, -3.44, { fov: 80 });` },
  { id: "court-room", kind: "layout", label: "Courthouse: the courtroom",
    focus: "BEFORE: what stood for a courtroom: two benches and a wall. AFTER: the gallery, the bar and its gate, counsel's tables, the jury box, the witness stand, the judge's bench on its dais under the seal.",
    view: K("courthouse") + ` return side === "before"
      ? H.eye(b, 3.6, 3.2, F.D - 5.5, -0.5, { fov: 78 })
      : E(7.8, -3.44, F.D - 2.4, -2.8, { fov: 80 });` },

  // ---------------------------------------------------------------- the counter halls
  { id: "post-plan", kind: "layout", label: "Post office: ground floor from above",
    focus: "BEFORE: an empty hall; the counter and the clerk are behind a wall with one gap in it. AFTER: a public hall with a queue line and seats, a counter wall with windows and the clerk behind, the sorting office behind that, the box lobby and parcel lockers at the side.",
    view: K("postoffice") + ` return H.plan(b, 0);` },
  { id: "records-door", kind: "layout", label: "Records & Licensing: walking in",
    focus: "BEFORE: grey posts, two yellow ones, and a white wall with a hole at the far end. AFTER: a queue lane to the windows under the number being called, rows of seats, a desk to fill in forms at.",
    view: K("dmv") + ` return E(1.0, 0.7, 12.2, -1.2, { fov: 80 });` },
  { id: "queue-post", kind: "fake3d", label: "A queue post",
    focus: "BEFORE: a yellow stick with a grey cube on top. AFTER: a weighted base, a steel tube, the belt cassette at its head and the belt running to the next post.",
    view: K("dmv") + ` return side === "before"
      ? H.eye(b, 2.6, 0.2, 4.6, 1.4, { fov: 50, aim: 0.6 })
      : E(3.6, -0.7, 5.5, -2.2, { fov: 50, aim: 0.55 });` },
  { id: "federal-door", kind: "layout", label: "Federal Building: walking in",
    focus: "BEFORE: nothing between the door and a blank wall but two posts. AFTER: a screening lane (the arch and the X-ray belt), the hall, the flags and the seal over the counter windows.",
    view: K("federal") + ` return E(1.0, -4.2, 12.2, -0.5, { fov: 80 });` },

  // ---------------------------------------------------------------- City Hall (the government complex)
  { id: "cityhall-plan", kind: "layout", label: "City Hall: ground floor from above",
    focus: "BEFORE: a hall 43 m wide with one desk in it, and the strongroom's barred door facing the entrance. AFTER: a public hall with service counters, the clerk's and treasurer's offices beside it, a corridor and offices behind; the strongroom opens off the treasurer's office.",
    view: G("cityhall") + ` return H.plan(b, 0);` },
  { id: "cityhall-strongroom", kind: "layout", label: "City Hall: looking toward the strongroom from the door",
    focus: "BEFORE: the strongroom's steel door and its keypad face the public hall, in view from the entrance. AFTER: a wall and an office door; the strongroom opens off the treasurer's office behind it.",
    view: G("cityhall") + ` return H.eye(b, 3.0, -2.5, 6.4, 22, { fov: 75 });` },
];

export default layout3dPreset({
  id: "layout3d-civic",
  title: "Public buildings",
  description: "The police station, the hospital, the courthouse, the counter halls and City Hall: rooms where there were halls, and props built from their parts.",
  subjects,
});
