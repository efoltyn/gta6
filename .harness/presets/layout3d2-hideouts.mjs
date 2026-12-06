/* LAYOUT + FAKE-3D SWEEP, SECOND WAVE: GANG HIDEOUTS AND THE TRAP HOUSE
   Before/after pages for the hideouts lane. One subject = one page = one
   finding. The stage and the view helpers are lib/layout3d-stage.mjs.

   Every view finds its building by lot kind (the nearest hideout to downtown,
   the one trap house) and its place inside by the door frame and the stair
   core the shell reserved at its birth (b.stairPlan), which both builds have.
   The arithmetic below is the new plan's skeleton (city/fitout_gang.js): a
   spine hall from the street door, a cross hall in front of the stair door,
   a back band beside the stairs. On the old build the same points are just
   places on an open floor, which is the finding. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the hideout, its door frame, and the plan's lines in that frame.
// pt(u, v, y): u metres in from the street wall's INSIDE face, v across with
// the stair core on the +v side.
const HID = `
  const l = H.lots((l, b) => l.kind === "abandoned")[0];
  if (!l) return null;
  const b = l.building, F = H.frame(b), wt = b.wt != null ? b.wt : 0.4;
  const U = F.D - 2 * wt, half = F.halfTan - wt;
  const hole = b.stairPlan && b.stairPlan.hole;
  let s = 1, cu0 = U - 5.6, cv0 = half - 4.4;
  if (hole) {
    const cx = (hole.x0 + hole.x1) / 2, cz = (hole.z0 + hole.z1) / 2;
    s = (cx * F.tx + cz * F.tz) >= 0 ? 1 : -1;
    const d0 = hole.x0 * F.nx + hole.z0 * F.nz, d1 = hole.x1 * F.nx + hole.z1 * F.nz;
    cu0 = Math.min(d0, d1) + F.halfIn - wt;
    const v0 = s * (hole.x0 * F.tx + hole.z0 * F.tz), v1 = s * (hole.x1 * F.tx + hole.z1 * F.tz);
    cv0 = Math.min(v0, v1);
  }
  const xh0 = cu0 - 2.2, uf = Math.round(xh0 * 5) / 10;
  const pt = (u, v, k, up) => { const p = F.at(u + wt, s * v, F.floorY(k || 0) + (up == null ? 1.6 : up)); return [p.x, p.y, p.z]; };
  const eye = (k, u0, v0, u1, v1, o) => { o = o || {}; const a = pt(u0, v0, k, o.eye || 1.62), c = pt(u1, v1, k, o.aim == null ? 1.15 : o.aim);
    return { pos: a, look: c, fov: o.fov || 74, stand: [a[0], F.floorY(k) + 0.1, a[2]] }; };
  // from above at an angle, the storeys over it cut away
  const over = (k, u, v, dist, yawDeg, pitch) => { const c = pt(u, v, k, 0.6); const v2 = H.orbit(c, dist, yawDeg, pitch == null ? 52 : pitch, { fov: 50, clipY: F.floorY(k) + 2.45, stand: [c[0], F.floorY(k) + 0.1, c[2]] }); return v2; };
  // the way the camera looks down the building: yaw of the street door's inward normal
  const yawIn = Math.atan2(-F.nx, -F.nz) * 180 / Math.PI;
  // the side of the lobby the lookout's chair is on: the planner's own hash
  const sl = (CBZ.hash01 ? CBZ.hash01((b.ox || 0) + 3 * 1.37, (b.oz || 0) + 2.11, 0x52) : 0.5) < 0.5 ? 1 : -1;
  // a storey from straight above turned a quarter: the street door at one
  // side, the stair side at the bottom, so the back rooms beside the stairs
  // (the count room, the stash) are never under the caption
  const turned = (k, pad) => { const fy = F.floorY(k), c = F.at(F.halfIn, 0, fy), t = Math.tan(25 * Math.PI / 180);
    const h = Math.max(F.halfTan / t, F.halfIn / (t * 1.69)) * (pad || 1.1);
    return { pos: [c.x, fy + h, c.z], look: [c.x, fy, c.z], fov: 50, up: [-s * F.tx, 0, -s * F.tz], clipY: fy + 2.3, stand: [c.x, fy + 0.1, c.z] }; };
`;
const TRAP = `
  const l = H.lot((l, b) => l.kind === "drugs" || (b.shop && b.shop.kind === "drugs"));
  if (!l) return null;
  const b = l.building, F = H.frame(b), wt = b.wt != null ? b.wt : 0.4;
  const U = F.D - 2 * wt, half = F.halfTan - wt;
  // the trap is on the side of the hall away from the lift
  let ts = -1, s = 1;
  const hole = b.stairPlan && b.stairPlan.hole;
  if (hole) s = (((hole.x0 + hole.x1) / 2) * F.tx + ((hole.z0 + hole.z1) / 2) * F.tz) >= 0 ? 1 : -1;
  for (const r of (b.shaftRects || [])) {
    if (hole && Math.abs(r.x0 - hole.x0) < 0.6 && Math.abs(r.z0 - hole.z0) < 0.6) continue;
    const v = s * (((r.x0 + r.x1) / 2) * F.tx + ((r.z0 + r.z1) / 2) * F.tz);
    ts = v < 0 ? 1 : -1;
  }
  const t1 = 5.6, vm = ts * (1.5 + half) / 2;
  const pt = (u, v, up) => { const p = F.at(u + wt, s * v, F.floorY(0) + (up == null ? 1.6 : up)); return [p.x, p.y, p.z]; };
  const eye = (u0, v0, u1, v1, o) => { o = o || {}; const a = pt(u0, v0, o.eye || 1.62), c = pt(u1, v1, o.aim == null ? 1.15 : o.aim);
    return { pos: a, look: c, fov: o.fov || 74, stand: [a[0], F.floorY(0) + 0.1, a[2]] }; };
`;

const subjects = [
  { id: "hide-ground-plan", kind: "layout", label: "Gang hideout: the ground floor from above",
    focus: "BEFORE: one open floor the size of the building (street door on the right), an office reception desk facing the door, a sofa and the count table standing loose in it. AFTER: a lobby where the lookout sits and a steel gate, a hall, a front room, a kitchen, a room of mattresses, a store with the generator; across the back (left) the armoury, the stash and the count room beside the stairs.",
    view: HID + `return turned(0);` },

  { id: "hide-from-door", kind: "layout", label: "Gang hideout: what you see when you step in off the street",
    focus: "BEFORE: a white office reception desk with a blank board behind it, in a crew's building, and the whole floor open behind that. AFTER: the lookout on his chair beside the door, a steel mesh gate, and a hall with the crew's name sprayed on the wall at the end. No money in sight.",
    view: HID + `return eye(0, 0.2, -sl * 0.45, 3.8 + 2.5, sl * 0.5, { fov: 80 });` },

  { id: "hide-count-room", kind: "layout", label: "Gang hideout: where the money is counted",
    focus: "BEFORE: the count table stood in a strip of open floor along one wall, in view of half the building. AFTER: a room of its own beside the stairs behind a plated door, the man counting facing that door; the only way into the stash is through it.",
    view: HID + `const st = b.stash; const c = st ? [st.x, F.floorY(0) + 0.7, st.z] : pt(cu0 + 2.9, cv0 - 3, 0, 0.7);
      return H.orbit(c, 10, yawIn - s * 28, 56, { fov: 50, clipY: F.floorY(0) + 2.45, stand: [c[0], F.floorY(0) + 0.1, c[2]] });` },

  { id: "hide-stash", kind: "layout", label: "Gang hideout: the stash",
    focus: "BEFORE: there was no stash room: this end of the floor was bare boards and windows, the gang's bag on the floor by the far wall. AFTER: a strongroom on the back wall, concrete walls, its window bricked up, steel shelving with the product on it and a pallet of bales, reached only through the count room.",
    view: HID + `const hW = Math.min(6.0, (cv0 + half) * 0.36), gW = Math.min(4.4, (cv0 + half) * 0.26);
      return eye(0, cu0 + 0.7, cv0 - hW - 0.55, U - 1.2, cv0 - hW - gW + 0.9, { fov: 78 });` },

  { id: "hide-store", kind: "fake3d", label: "Gang hideout: the generator and the store",
    focus: "BEFORE: this corner of the ground floor was bare boards. A building with its power cut had nothing to make power with. AFTER: a site generator in its frame (engine, alternator, tank, wheels, a lead to a power strip), fuel cans and drums beside it, pallets and crates of what came off a truck.",
    view: HID + `return eye(0, 5.6, half - 3.6, 2.2, half - 0.5, { fov: 64, aim: 0.45 });` },

  { id: "hide-lab-plan", kind: "layout", label: "Gang hideout: the floor where they cook, from above",
    focus: "BEFORE: one bench in the middle of an empty storey, with a row of sandbags and a duty desk from a different game laid over it. AFTER: a cook room with its bench, a packing room, a chemical store, a stock room, a room for the cooks to rest in, and one room left as the last tenant abandoned it.",
    view: HID + `return H.plan(b, 1);` },

  { id: "hide-bunks-plan", kind: "layout", label: "Gang hideout: the floor where the crew sleeps, from above",
    focus: "BEFORE: a row of bunks down each side wall and one table, all in one open storey. AFTER: three bunk rooms off a corridor, a day room with a sofa, a pool table and the guns' crate, a locker room with two WC stalls.",
    view: HID + `return H.plan(b, 2);` },

  { id: "hide-bunks", kind: "fake3d", label: "Gang hideout: the bunks",
    focus: "BEFORE: the crew slept on two mattresses pushed into the corner of an empty storey. AFTER: a bunk room: steel bunks with posts, slatted frames, a guard rail and a ladder, each bed made up with a mattress, a pillow and a blanket; a footlocker, a card table.",
    view: HID + `return eye(2, uf - 1.3, -5.2, 1.8, -half + 0.6, { fov: 70, aim: 0.9 });` },

  { id: "hide-boss-plan", kind: "layout", label: "Gang hideout: the top floor from above",
    focus: "BEFORE: one open storey: the boss's desk on a rug by a side wall, a table, and the stairs coming up into the same room. AFTER: his men's room off the corridor, his family's living room, kitchen and bedrooms, and his own office at the far end of the corridor from the stairs, behind a steel door: desk, safe, a man beside him.",
    view: HID + `const n = (b.floorTops ? b.floorTops.length - 1 : b.storeys) | 0; return H.plan(b, Math.max(1, n - 1));` },

  { id: "hide-stairhead", kind: "layout", label: "Gang hideout: the top of the stairs, his floor",
    focus: "BEFORE: you came out of the stairs straight into the boss's living room, his desk in the same open floor. AFTER: a corridor with a man watching the stair door, rooms off it; the boss is at the other end of the building.",
    view: HID + `const n = (b.floorTops ? b.floorTops.length - 1 : b.storeys) | 0; return eye(Math.max(1, n - 1), cu0 - 0.25, (cv0 + half) / 2, cu0 - 1.6, -half + 2, { fov: 76 });` },

  { id: "hide-street", kind: "layout", label: "Gang hideout: from the street",
    focus: "BEFORE: clean shop glass all along the ground floor of a crew's building, the whole floor on show to the street. AFTER: every ground-floor window boarded over, plywood sheets with battens screwed across, and some of the windows of the floors they work on.",
    view: HID + `return H.street(b, 19, 5, { eye: 2.4, aim: 3.6, fov: 58 });` },

  { id: "trap-plan", kind: "layout", label: "The Trap House: the ground floor from above",
    focus: "BEFORE: a glass-fronted shop floor the size of the building, a shop counter at the far wall, and the tenants of the flats upstairs walking through it to the stairs. AFTER: a hall for the building, and off it a bare front room with a barred hatch, the dealer's room behind the hatch, and the stash behind a second door.",
    view: TRAP + `return H.plan(b, 0);` },

  { id: "trap-hatch", kind: "layout", label: "The Trap House: where you buy",
    focus: "BEFORE: an open shop counter across an empty hall, the dealer and everything he had in reach of anyone who walked in. AFTER: a hatch in a concrete wall, steel bars from the sill to the head and a pass tray under them; the dealer, his cash box and the product are on the other side.",
    view: TRAP + `return eye(1.9, vm + ts * 1.6, t1 + 0.6, vm - ts * 0.2, { fov: 72, aim: 1.25 });` },

  { id: "trap-street", kind: "layout", label: "The Trap House: from the street",
    focus: "BEFORE: a drug house dressed as a shop: an awning and a shop window you could see the whole floor through. AFTER: the awning is gone and every pane of the shopfront is boarded over.",
    view: TRAP + `return H.street(b, 18, 5, { eye: 2.2, aim: 2.6, fov: 58 });` },
];

export default layout3dPreset({
  id: "layout3d2-hideouts",
  title: "Gang hideouts and the Trap House",
  description: "Every storey of a gang hideout re-planned as rooms round its stair core; the trap house as a front room, a hatch and a dealer's room; boarded street faces.",
  subjects,
});
