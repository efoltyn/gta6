/* LAYOUT + FAKE-3D SWEEP, THIRD WAVE: GANG HIDEOUTS (what the second wave left)
   One subject = one page. The stage and the view helpers are
   lib/layout3d-stage.mjs.

   Every view finds its hideout by lot kind ("abandoned"; nearest downtown
   first, the same order on both builds) and its rooms by the door frame and
   the stair core the shell reserved at its birth (b.stairPlan), which both
   builds have. The back passage's line is the planner's own arithmetic
   (city/fitout_gang.js planFloor): on the new build the view follows the door
   the shell actually hung (b.backDoor); on the old build the same point is
   the back wall of the hall, which is the finding. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const HID = (i) => `
  const L = H.lots((l, b) => l.kind === "abandoned");
  const l = L[${i | 0}]; if (!l) return null;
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
  // the back passage: where the planner runs it (beside the stash's wall),
  // or where the shell hung the back door
  const VL = -half, hW = Math.min(6.0, (cv0 - VL) * 0.36), gW = Math.min(4.4, (cv0 - VL) * 0.26);
  let vb = cv0 - hW - gW - 0.8;
  if (b.backDoor) vb = s * ((b.backDoor.x) * F.tx + (b.backDoor.z) * F.tz);
  const pt = (u, v, k, up) => { const p = F.at(u + wt, s * v, F.floorY(k || 0) + (up == null ? 1.6 : up)); return [p.x, p.y, p.z]; };
  const eye = (k, u0, v0, u1, v1, o) => { o = o || {}; const a = pt(u0, v0, k, o.eye || 1.62), c = pt(u1, v1, k, o.aim == null ? 1.15 : o.aim);
    return { pos: a, look: c, fov: o.fov || 74, stand: [a[0], F.floorY(k) + 0.1, a[2]] }; };
  // the side of the house away from downtown's middle (its neighbour is
  // across the street there, not 6 m off), as a sign along the front
  const outward = ((l.cx - 0) * F.tx + (l.cz + 700) * F.tz) >= 0 ? 1 : -1;
  // outside: d metres out from a face (front: depth < 0; back: depth > F.D), lat along the front
  const outside = (dep, lat, y, dep2, lat2, y2, fov) => { const p = F.at(dep, lat, F.gy + y), q = F.at(dep2, lat2, F.gy + y2);
    return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: fov || 64, stand: [p.x, F.gy + 0.3, p.z] }; };
  // a storey from straight above turned a quarter (the street door at one
  // side, the stair side at the bottom), the storeys over it cut away
  const turned = (k, pad) => { const fy = F.floorY(k), c = F.at(F.halfIn, 0, fy), t = Math.tan(25 * Math.PI / 180);
    const h = Math.max(F.halfTan / t, F.halfIn / (t * 1.69)) * (pad || 1.1);
    return { pos: [c.x, fy + h, c.z], look: [c.x, fy, c.z], fov: 50, up: [-s * F.tx, 0, -s * F.tz], clipY: fy + 2.3, stand: [c.x, fy + 0.1, c.z] }; };
`;

const subjects = [
  { id: "hide-back-door", kind: "layout", label: "Gang hideout: the back of the building",
    focus: "BEFORE: the back wall of a crew's house was boarded windows and nothing else: the only way in or out was the street door. AFTER: a back door in its frame, on a step, with a lamp over it, opening onto the yard behind; the crew's name is sprayed beside it.",
    view: HID(0) + `return outside(F.D + 12.5, s * vb * 0.35, 1.9, F.D, s * vb * 0.6, 1.7, 70);` },

  { id: "hide-back-plan", kind: "layout", label: "Gang hideout: the ground floor from above, the way out the back",
    focus: "BEFORE: across the back (left) the armoury, the stash and the count room filled the wall; the hall stopped at them, so a crew under attack had one door, the one the attack came through. AFTER: a passage behind a steel door off the hall runs between the armoury and the stash to a back door, with a man posted in it.",
    view: HID(0) + `return turned(0);` },

  { id: "hide-back-way", kind: "layout", label: "Gang hideout: where the hall meets the back of the house",
    focus: "BEFORE: from the hall you faced the wall between the armoury and the stash: no way on. AFTER: a steel door stands open on a bare passage, bin bags by the far end, and the back door at the end of it.",
    view: HID(0) + `return eye(0, cu0 - 1.7, vb + 0.15, U, vb, { fov: 70, aim: 1.2 });` },

  { id: "hide-paint-street", kind: "layout", label: "Gang hideout: the street front",
    focus: "BEFORE: boards over the shop glass, clean, and no mark of who holds the house; the crew's name was only on a wall inside. AFTER: the crew's name thrown up across the boards either side of the door in its colours, and other writers' tags round it.",
    view: HID(1) + `return H.street(b, 15, 2.5, { eye: 1.8, aim: 1.7, fov: 62 });` },

  { id: "hide-paint-side", kind: "layout", label: "Gang hideout: the side wall from the street corner",
    focus: "BEFORE: a long blank side wall facing the street corner. AFTER: the crew's name sprayed big near the street end where the corner sees it, and a handstyle further along.",
    view: HID(1) + `return outside(-7.5, outward * (F.halfTan + 9), 1.8, F.halfIn * 0.55, outward * F.halfTan, 1.6, 62);` },

  { id: "hide-awning", kind: "layout", label: "Gang hideout on a brick street: the shopfront",
    focus: "BEFORE: a crew's boarded-up house still wore the long canvas awnings of the shops on its street, as if it were trading. AFTER: the awnings are gone with the trade; the boards carry the crew's name instead.",
    view: HID(0) + `return H.street(b, 17, 0, { eye: 2.2, aim: 2.9, fov: 62 });` },

  { id: "hide-changed-hands", kind: "play", label: "A hideout after a rival crew took it",
    focus: "PLAY CHECK: the view runs the game's own capture (what a raid that clears the house calls) and lets the world catch up. BEFORE: the house changed owner and nothing outside showed it. AFTER: the new crew's name is up on the boards and walls in its colours, and the old crew's name is crossed out where it was.",
    view: HID(2) + `
      const G = CBZ.cityGangs || [], lose = CBZ.cityGangById && CBZ.cityGangById(b.gang);
      const win = G.filter((g) => g !== lose && !g.isPlayer && g.turf && g.turf.length)
        .sort((p, q) => Math.hypot(p.center.x - l.cx, p.center.z - l.cz) - Math.hypot(q.center.x - l.cx, q.center.z - l.cz))[0];
      if (!window.__hideCapt && win && lose && CBZ.cityGangCaptureLot) { window.__hideCapt = CBZ.cityGangCaptureLot(win, lose, l) ? 1 : 2; for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30); }
      return Object.assign(outside(-11, outward * (F.halfTan + 5), 1.8, F.halfIn * 0.3, outward * F.halfTan * 0.35, 1.6, 66), { steps: 30 });` },

  { id: "hide-police-raid", kind: "play", label: "The police raid a gang's house",
    focus: "PLAY CHECK: the view calls the police raid on the house and lets three seconds run. BEFORE: nothing in the game ever sent the police into a gang's house: a raid could not happen. AFTER: a SWAT entry team stacked either side of the street door (two more take the back door), the men inside on the books and the house woken; when the ground floor is clear the count is seized and both doors are taped.",
    view: HID(3) + `
      if (!window.__hideRaid) { window.__hideRaid = (CBZ.cityPoliceRaid && CBZ.cityPoliceRaid(l, "page")) ? 1 : 2; for (let i = 0; i < 75; i++) CBZ.stepSim(1 / 30); }
      return Object.assign(outside(-15, outward * 4.5, 2.4, 0, -outward * 1.0, 1.4, 60), { steps: 4 });` },
];

export default layout3dPreset({
  id: "layout3d3-hideouts",
  title: "Gang hideouts, third wave",
  description: "A back door and a passage to it, the crew's paint outside (repainted when the house changes hands), no shop awnings on a gang's house.",
  subjects,
});
