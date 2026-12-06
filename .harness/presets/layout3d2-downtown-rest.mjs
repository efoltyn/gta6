/* LAYOUT + FAKE-3D SWEEP, SECOND WAVE — DOWNTOWN: THE REST (lane "downtown-rest")
   The downtown ground floors nobody had opened (Central Transit, Shades
   Optical, the City Speedway office), the storeys over the courthouse, the
   federal building, the records office, the post office and City Hall, and
   the small things the first wave left: the courthouse's street front, the
   bank's office ceiling, the filling station's safe, shelving across
   windows, the operating theatre's windows. One subject = one page.

   A view finds its building by its trade. Inside, `a` is metres along the
   door wall measured toward the stair core's side and `v` metres in from
   the door wall, so a view written once lands on the same spot whichever
   way the shell is mirrored. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// a lot building of one trade; E(v0, a0, v1, a1, o) is H.eye in plan terms
const K = (k) => `const l = H.lot((l, b) => ((b.shop && b.shop.kind) || l.kind) === "${k}"); if (!l) throw new Error("no ${k} in this city");
  const b = l.building, F = H.frame(b), sr = b.stairPlan && b.stairPlan.rect;
  const s = sr && ((sr.x0 + sr.x1) / 2 * F.tx + (sr.z0 + sr.z1) / 2 * F.tz) < 0 ? -1 : 1;
  const E = (v0, a0, v1, a1, o) => H.eye(b, v0, s * a0, v1, s * a1, o);
  // a storey from above, the building slid to the right of the picture so
  // the caption (top left) covers the street and not the rooms
  const PL = (fl) => { const v = H.plan(b, fl, { pad: 1.2 }), cv = CBZ.renderer.domElement, asp = (cv.width / cv.height) || 1.686;
    const hh = v.pos[1] - F.floorY(fl), sft = Math.max(0, hh * Math.tan(25 * Math.PI / 180) * asp - F.halfTan - 0.8);
    for (const q of [v.pos, v.look, v.stand]) { q[0] -= F.tx * sft; q[2] -= F.tz * sft; }
    return v; };`;
// the filling station nearest downtown (the annex island's), its store in its own frame
const GAS = `const st = (CBZ.fuelStations || []).filter((q) => q && q.shopFloor && q.group && q.group.parent).sort((p, q) => Math.hypot(p.x, p.z + 700) - Math.hypot(q.x, q.z + 700))[0];
  if (!st) throw new Error("no filling station"); const sf = st.shopFloor, W = (lx, lz) => sf.toWorld(lx, lz), gy = st.deckY || 0;`;

const subjects = [
  // ---------------------------------------------------------------- Central Transit
  { id: "transit-plan", kind: "layout", label: "Central Transit: ground floor from above",
    focus: "BEFORE: a grocery in a 23 m hall: shelving across every window, eight gondolas, one counter at the far wall. Nothing says bus station. AFTER: a concourse with the departure board, seats, ticket machines and lockers; across the back the toilets, the station shop and the ticket office.",
    view: K("transit") + ` return PL(0);` },
  { id: "transit-door", kind: "layout", label: "Central Transit: walking in",
    focus: "BEFORE: supermarket aisles and a till 20 m away. AFTER: the departure board overhead, rows of seats, the shop and the ticket windows at the back of the hall.",
    view: K("transit") + ` return E(1.0, 0, 12, 0, { fov: 85 });` },
  { id: "transit-shop", kind: "layout", label: "Central Transit: where you buy a coffee",
    focus: "BEFORE: the counter stands alone at the back wall of the hall. AFTER: a station shop of its own: the counter and the clerk at its back, the cold drinks and the shelves on its walls, a low counter under the back windows.",
    view: K("transit") + ` return E(10.2, -2.7, 20, -2.7, { fov: 72 });` },

  { id: "transit-upper", kind: "layout", label: "Central Transit: the floor upstairs",
    focus: "BEFORE: forty-nine office desks over the bus station, one meeting room in a corner. AFTER: the station's own floor: the control room with the dispatch desk and its radio racks, the depot office, the drivers' mess and the toilets.",
    view: K("transit") + ` return PL(1);` },

  // ---------------------------------------------------------------- Shades Optical
  { id: "optician-plan", kind: "layout", label: "Shades Optical: ground floor from above",
    focus: "BEFORE: a 27 m hall with five pairs of glasses on forty metres of shelving, the shelves across the windows, the till at the far wall. AFTER: a showroom the size of a shop, a fitting room and a waiting room beside it, and behind them two consulting rooms, the lens workshop and the staff room.",
    view: K("eyewear") + ` return PL(0);` },
  { id: "optician-door", kind: "layout", label: "Shades Optical: walking in",
    focus: "BEFORE: an empty hall of white shelving. AFTER: a shop: frames on the walls either side, two display tables, the counter in front of you.",
    view: K("eyewear") + ` return E(1.0, 0, 11, 0, { fov: 85 });` },
  { id: "optician-exam", kind: "layout", label: "Shades Optical: the back of the building",
    focus: "BEFORE: bare floor to the back wall. An optician with nowhere to test anybody's eyes. AFTER: a consulting room: the patient's chair, the lens head on its arm, the lit chart on the wall, the lamp with its chin rest.",
    view: K("eyewear") + ` return E(19.8, -6.6, 22.4, -3.0, { fov: 82 });` },

  // ---------------------------------------------------------------- the City Speedway office
  { id: "speedway-plan", kind: "layout", label: "City Speedway office: ground floor from above",
    focus: "BEFORE: an empty 26 m floor, a brown counter at the back, three grey boxes. AFTER: a ticket and betting hall: the counter wall with its windows, seats facing the board, the trophy case, the circuit on the wall; the cash office behind.",
    view: K("raceway") + ` return PL(0);` },
  { id: "speedway-windows", kind: "fake3d", label: "City Speedway office: the betting windows",
    focus: "BEFORE: three grey boxes with a sheet of glass on each, far across an empty floor. AFTER: windows in a wall: a counter through it, a glazed screen with a speaking grille, the clerk behind, the board of runners and odds over them.",
    view: K("raceway") + ` return E(6.4, -1.0, 19.2, -9.2, { fov: 62 });` },

  { id: "speedway-upper", kind: "layout", label: "City Speedway office: the floor upstairs",
    focus: "BEFORE: an empty 26 m storey with one glass-walled meeting room against the back wall and three bits of furniture in the middle. AFTER: the promoter's office, the boardroom and toilets on the street side; the race office and its files across the corridor.",
    view: K("raceway") + ` return PL(1);` },

  // ---------------------------------------------------------------- the courthouse
  { id: "court-street", kind: "layout", label: "Courthouse: from the street",
    focus: "BEFORE: a glass shop front under a shop sign, with an estate agent's FOR SALE board at the kerb. AFTER: steps, a terrace and a row of columns under the building's name cut in stone; no board.",
    view: K("courthouse") + ` return H.street(b, 24, 7, { aim: 6.5, fov: 60, aimLat: 2.5 });` },
  { id: "court-f1-plan", kind: "layout", label: "Courthouse: first floor from above",
    focus: "BEFORE: eight office desks, a meeting table and a security console on an open floor. AFTER: a corridor; a second courtroom and the security office on one side; the jury room, two consulting rooms and the toilets on the other.",
    view: K("courthouse") + ` return PL(1);` },
  { id: "court-f1-courtroom", kind: "layout", label: "Courthouse: first floor, the second courtroom",
    focus: "BEFORE: office desks. AFTER: a courtroom: the public's pews, the bar and its gate, counsel's tables, the witness stand, the bench on its dais under the seal.",
    view: K("courthouse") + ` return E(14.2, -10.4, 18.4, -1.6, { fov: 85, floor: 1 });` },
  { id: "court-f2-plan", kind: "layout", label: "Courthouse: second floor from above",
    focus: "BEFORE: a warehouse of identical storage racks, wall to wall. AFTER: three judges' chambers, each behind its secretary's room, and the law library: stacks, reading tables by the windows, the librarian's desk.",
    view: K("courthouse") + ` return PL(2);` },

  // ---------------------------------------------------------------- federal, records, post office
  { id: "federal-f1-plan", kind: "layout", label: "Federal Building: first floor from above",
    focus: "BEFORE: a desk farm with a partition through it. AFTER: a public office with its own counter windows and seats to wait on, interview rooms with a mirror window, the security office.",
    view: K("federal") + ` return PL(1);` },
  { id: "records-f1-plan", kind: "layout", label: "Records & Licensing: first floor from above",
    focus: "BEFORE: rows of office desks. AFTER: the test hall: rows of screened desks with a screen each, the invigilator's desk inside the door; examiners' office and staff room across the corridor.",
    view: K("dmv") + ` return PL(1);` },
  { id: "post-f1-plan", kind: "layout", label: "Post office: first floor from above",
    focus: "BEFORE: storage racks, wall to wall. AFTER: the sorting floor: frames of pigeon-holes back to back, the facing table, mail hampers, sacks on their frame; the parcel store, the postmaster's office and the staff room.",
    view: K("postoffice") + ` return PL(1);` },
  { id: "post-windows", kind: "layout", label: "Post office: the sorting office behind the counter",
    focus: "BEFORE: the shelving and the sorting frames stand across the windows. AFTER: the frames are an island in the room, the shelving stands end-on to the wall, and the windows are clear.",
    view: K("postoffice") + ` return E(14.5, -1, 22, -7, { fov: 85 });` },

  // ---------------------------------------------------------------- City Hall
  { id: "cityhall-f1-plan", kind: "layout", label: "City Hall: first floor from above",
    focus: "BEFORE: a desk farm and a security console on one floor, a partition running through the desks. AFTER: planning and permits (its counter, drawing tables, the plan chests), a committee room, the city clerk's office, toilets and the security office off one corridor.",
    view: K("cityhall") + ` return PL(1);` },
  { id: "cityhall-f3-plan", kind: "layout", label: "City Hall: top floor from above",
    focus: "BEFORE: a gang boss's flat laid over forty-nine office desks: a sofa and a rug in the middle of the desks. AFTER: the mayor's floor: his office with its desk under the seal, a sitting group and a table for ten; the outer office, the deputy's office, a meeting room.",
    view: K("cityhall") + ` return PL(3);` },

  // ---------------------------------------------------------------- small things the first wave left
  { id: "bank-office-ceiling", kind: "fake3d", label: "Bank: the office floor upstairs",
    focus: "BEFORE: the office sits under the bare concrete slab, on a bare floor: the storey had no finish at all. AFTER: a ceiling with lights in it and a carpet.",
    view: K("bank") + ` return H.eye(b, 6, 0, 20, 3, { floor: 1, fov: 85, aim: 2.4 });` },
  { id: "station-safe", kind: "layout", label: "Filling station: the shop's safe",
    focus: "BEFORE: the safe stands on the floor at the end of the counter, in the clerk's corner, where every customer and the forecourt through the glass can see it. AFTER: it is let into the back of the counter, its door on the clerk's side; from the shop floor there is no safe to see.",
    view: GAS + ` const fy = (sf.gy || 0) + (sf.fy || 0), cx = sf.counter.x, p = W(cx - 2.4, sf.z1 - 1.3), q = W(cx + 0.9, sf.z1 - 0.55);
      return { pos: [p.x, fy + 2.0, p.z], look: [q.x, fy + 0.5, q.z], fov: 66, stand: [st.door.x, gy + 0.3, st.door.z], steps: 40, settleMs: 1500 };` },
  { id: "theatre-windows", kind: "layout", label: "City Hospital: the operating theatre from outside",
    focus: "BEFORE: clear windows: from across the street you look in at the operating table. AFTER: the theatre's outside walls are lined on the inside; the windows are blanked.",
    view: K("hospital") + ` const p = F.at(F.D + 9, s * -8.0, F.floorY(1) + 1.9), q = F.at(F.D, s * -8.0, F.floorY(1) + 1.3); return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 55, stand: (function () { const t = F.at(F.D - 3.2, s * -8.0, F.floorY(1) + 0.2); return [t.x, t.y, t.z]; })(), steps: 30 };` },
];

export default layout3dPreset({
  id: "layout3d2-downtown-rest",
  title: "Downtown: the rest",
  description: "Central Transit, Shades Optical, the Speedway office, the storeys over the courthouse, the federal building, the records office, the post office and City Hall, and what the first wave left downtown.",
  subjects,
});
