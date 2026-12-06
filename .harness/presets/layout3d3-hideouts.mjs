/* LAYOUT + FAKE-3D SWEEP, THIRD WAVE: GANG HIDEOUTS (what the second wave left)
   One subject = one page. The stage and the view helpers are
   lib/layout3d-stage.mjs.

   Every view finds its hideout by lot kind ("abandoned"; nearest downtown
   first, the same order on both builds) and its rooms by the door frame and
   the stair core the shell reserved at its birth (b.stairPlan), which both
   builds have. The back passage's line is the planner's own arithmetic
   (city/fitout_gang.js planFloor): on the new build the view follows the door
   the shell actually hung (b.backDoor); on the old build the same point is
   the back wall of the hall, which is the finding.

   THE PLAY PAGES come after the pictures. Each view drives the game itself
   with the game's own calls (the house's alarm, a gang war sent against a
   house, the capture a raid that clears a house calls, the police raid, a
   body walking through the back door), steps the sim, reads the state back
   and frames what it left. Its numbers ride along: window.__l3dData (the
   stage hands it to the report's metadata.json) and view.data / view.note (a
   stage that prints a view's note shows them on the page). The player is
   held unhurt while a check runs (game.invuln: the checks watch the men, they
   do not let them kill the watcher). Every play page runs on both builds; the
   old one shows what it did. The long checks (the two raids) step at 0.1 s,
   the game's own largest step (core/loop.js WORLD_MAX), to keep them short.

   isolateBatch: these checks move the gangs' world (a war, a capture, a
   police raid), so in a batched capture this preset gets its own boot and
   leaves no war behind in another lane's pages. */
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

// ---- what a play check needs: the player, the sim, the numbers -------------
const PLAY = `
  const P = CBZ.player, PA = (CBZ.city && CBZ.city.playerActor) || P, Gm = CBZ.game;
  const step = (n, dt) => { for (let i = 0; i < n; i++) CBZ.stepSim(dt || 1 / 30); };
  const r1 = (v) => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
  const minOf = (a) => a.length ? Math.min.apply(null, a) : null;
  const put = (q, y) => { P.pos.set(q.x, y, q.z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); if (P.vy != null) P.vy = 0; };
  // held unhurt while the check runs; a little grace is left for the
  // stage's own steps after the view
  const unhurt = (on) => { if (Gm) Gm.invuln = on ? 1e6 : 3; };
  // the street door: m metres out from the wall's outer face (negative: in),
  // lat along the front (b.door is 1.6 m inside the outer face, nx/nz inward)
  const doorAt = (bb, m, lat) => { const d = bb.door, tx = -d.nz, tz = d.nx;
    return { x: d.x - d.nx * (1.6 + m) + tx * (lat || 0), z: d.z - d.nz * (1.6 + m) + tz * (lat || 0) }; };
  // a check's numbers: the report's metadata (window.__l3dData) and the
  // page's note (view.data / view.note), whichever the stage reads
  const done = (v, data, note) => { window.__l3dData = data; return Object.assign(v, { data: data, note: note, steps: 6 }); };
`;

// ---- THE RIVAL RAID: two houses on one street --------------------------------
// doors facing the same way, on a line along the street, the nearest pair:
// the crew of the nearer one (downtown first) is sent against the other
const PAIR = `
  const HL = H.lots((q, qb) => q.kind === "abandoned" && qb.door && qb.door.nx != null);
  let pair = null;
  for (let i = 0; i < HL.length; i++) for (let j = i + 1; j < HL.length; j++) {
    const a = HL[i].building.door, c = HL[j].building.door;
    if (Math.abs(a.nx - c.nx) > 0.01 || Math.abs(a.nz - c.nz) > 0.01) continue;
    if (Math.abs((c.x - a.x) * a.nx + (c.z - a.z) * a.nz) > 3) continue;
    const dd = Math.hypot(c.x - a.x, c.z - a.z);
    if (!pair || dd < pair.d) pair = { home: HL[i], target: HL[j], d: dd };
  }
  if (!pair) throw new Error("no two gang houses on one street");
  const l = pair.target, b = l.building, F = H.frame(b);
  // which way along the front the raiders come from
  const hs = ((pair.home.building.door.x - b.door.x) * F.tx + (pair.home.building.door.z - b.door.z) * F.tz) >= 0 ? 1 : -1;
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

  // ======================================================== the play pages
  { id: "hide-back-walk", kind: "play", label: "Out of the back door, into the yard",
    focus: "PLAY CHECK: the view walks a body down the back passage and out through the back door into the yard, pushing against the walls the way the game does. BEFORE: there was no door here to go out of. AFTER: the door swings open for him as he reaches it and stays open behind him; he is out in the yard.",
    view: HID(1) + PLAY + `return (async () => {
      let D = window.__hideWalk;
      if (!D) {
        D = window.__hideWalk = { backDoor: !!b.backDoor };
        const bd = b.backDoor;
        if (bd) {
          unhurt(true);
          // the door on the back wall's outer face, its normal pointing in;
          // start in the clear floor kept in front of it, clear of the bags
          const wx = b.ox + bd.x, wz = b.oz + bd.z, tx = -bd.nz, tz = bd.nx;
          const s0 = { x: wx + bd.nx * 1.9 + tx * 0.3, z: wz + bd.nz * 1.9 + tz * 0.3 }, s1 = { x: wx - bd.nx * 3.2 + tx * 0.3, z: wz - bd.nz * 3.2 + tz * 0.3 };
          const dr = (b.doors || []).find((q) => q && q.back) || null;
          D.doorWasShut = !!(dr && !dr.open && dr.t < 0.05);
          put(s0, F.floorY(0) + 0.05); step(12);
          let n = 0, reached = false, swung = false;
          for (; n < 220; n++) {
            const dx = s1.x - P.pos.x, dz = s1.z - P.pos.z, d = Math.hypot(dx, dz);
            if (d < 0.35) { reached = true; break; }
            P.pos.x += dx / d * 0.05; P.pos.z += dz / d * 0.05;
            if (CBZ.collide) CBZ.collide(P.pos, 0.35, P.pos.y + 0.3, P.pos.y + 1.7);
            step(1);
            if (dr && dr.t > 0.3) swung = true;
          }
          step(20);
          D.reachedYard = reached; D.doorSwung = swung; D.leftOpen = !!(dr && dr.open);
          D.walkedM = r1(n * 0.05);
          D.outM = r1(-((P.pos.x - wx) * bd.nx + (P.pos.z - wz) * bd.nz));
          unhurt(false);
        }
      }
      const note = !D.backDoor ? "Checked: this house has no back door to walk out of."
        : "Checked: walked " + D.walkedM + " m from the passage to " + D.outM + " m out in the yard (" + (D.reachedYard ? "got out" : "did not get out") + "); the door " + (D.doorSwung ? "swung open for him" : "did not open") + (D.leftOpen ? " and stayed open." : ".");
      // from the yard, 2.6 m out (inside the yard fence one house has 3 m off its back wall)
      return done(outside(F.D + 2.6, s * vb + 1.2, 1.65, F.D - 1.6, s * vb, 1.2, 78), D, note);
    })();` },

  { id: "hide-guards-up", kind: "play", label: "A gang's house alarmed: the men in the chairs get up",
    focus: "PLAY CHECK: the house as it stands (the lookout on his chair by the street door, a man on the count room's chair), then the house's own alarm raised with you inside the street door, and a second and a half let run. Both builds: the men in the chairs get up and turn on you, guns out, and the lookout's chair stands empty.",
    view: HID(4) + PLAY + `return (async () => {
      const gy = F.floorY(0);
      const sitA = ((CBZ.fitoutOwnAnchors && CBZ.fitoutOwnAnchors(b, 0)) || []).filter((a) => a && a.pose === "sit");
      // the lookout's chair: the seat nearest the street door
      const chair = sitA.slice().sort((p, q) => Math.hypot(p.x - b.door.x, p.z - b.door.z) - Math.hypot(q.x - b.door.x, q.z - b.door.z))[0] || null;
      const sL = chair ? (((chair.x - b.door.x) * F.tx + (chair.z - b.door.z) * F.tz) >= 0 ? 1 : -1) : 1;
      let D = window.__hideGuards;
      if (!D) {
        D = window.__hideGuards = { gang: (CBZ.cityGangById && (CBZ.cityGangById(b.gang) || {}).name) || b.gang, chairs: sitA.length };
        const rec = l._occupancy;
        if (!rec) D.err = "no garrison in this house";
        else {
          unhurt(true);
          put(doorAt(b, 6), gy + 0.1); step(60);
          const seated = rec.peds.filter((p) => p && !p.dead && p._occupyFloor === 0 && p._occupyPost &&
            sitA.some((a) => Math.hypot(a.x - p._occupyPost.x, a.z - p._occupyPost.z) < 0.3));
          const st = (p) => ({ sitting: !!(p.char && p.char.sitting), fighting: p.state === "fight", onYou: p.rage === PA, held: !!p.staffPost });
          D.seated = seated.length; D.before = seated.map(st);
          const at = seated.map((p) => [p.pos.x, p.pos.z]);
          // you step in at the street door; the house is alarmed by you
          put(doorAt(b, -1.9), gy + 0.05); step(6);
          D.woken = CBZ.cityOccupyAlarm ? CBZ.cityOccupyAlarm(l, PA, 0) : 0;
          step(45);
          D.after = seated.map(st);
          D.movedM = seated.map((p, k) => r1(Math.hypot(p.pos.x - at[k][0], p.pos.z - at[k][1])));
          D.stoodUp = D.after.filter((q) => !q.sitting).length;
          D.fighting = D.after.filter((q) => q.fighting).length;
          unhurt(false);
        }
      }
      const note = D.err ? "Checked: " + D.err + "."
        : "Checked: " + D.stoodUp + " of the " + D.seated + " men in the chairs were on their feet 1.5 s after the alarm, " + D.fighting + " of them fighting.";
      // just inside the street door, across the lobby from the lookout's chair
      const E = doorAt(b, -0.75, -sL * 0.95), Q = doorAt(b, -3.4, sL * 0.9);
      return done({ pos: [E.x, gy + 1.7, E.z], look: [Q.x, gy + 1.0, Q.z], fov: 84, stand: [E.x, gy + 0.05, E.z] }, D, note);
    })();` },

  { id: "hide-rival-raid", kind: "play", label: "A rival crew raids a gang's house",
    focus: "PLAY CHECK: the view sends the crew of the house along the street against this one with the game's own call (a turf war, an assault on the house) and lets up to 90 seconds run. BEFORE: the raiders stood in their own house's back rooms and never got out of it. AFTER: they come down the street and line up across from the door; once the house's men are gone from the street at its door for 25 seconds it falls to them. The note says how far the raid got.",
    view: PAIR + PLAY + `return (async () => {
      let D = window.__hideRival;
      if (!D) {
        D = window.__hideRival = { metresApart: r1(pair.d) };
        const Atk = CBZ.cityGangById && CBZ.cityGangById(pair.home.building.gang), Def = CBZ.cityGangById && CBZ.cityGangById(b.gang);
        if (!Atk || !Def || Atk === Def || !CBZ.cityStartGangWar) D.err = "no two crews to fight";
        else {
          D.attacker = Atk.name; D.house = Def.name;
          unhurt(true);
          const eye = F.at(-12, hs * 12, F.gy);
          put(eye, F.gy + 0.2); step(30);
          // where the street meets the door (the head-count's point), and
          // who of the house stands out on the street there
          const door0 = F.at(-1.8, 0, F.gy);
          const dist = (m) => Math.hypot(m.pos.x - door0.x, m.pos.z - door0.z);
          const inHouse = (m) => Math.abs(m.pos.x - b.ox) < b.w / 2 && Math.abs(m.pos.z - b.oz) < b.d / 2;
          const streetDef = () => Def.members.filter((m) => m && !m.dead && !m.ko && !inHouse(m) && dist(m) < 8).length;
          Atk.treasury = Math.max(Atk.treasury || 0, 900);           // a raid is paid for
          D.sent = CBZ.cityStartGangWar(Atk, Def, { lot: l, assault: true }) | 0;
          const raiders = Atk.members.filter((m) => m && m.raidLot === l);
          D.startM = r1(minOf(raiders.map(dist)));
          D.houseOnStreet0 = streetDef();
          D.cols = "seconds | raiders standing | of them within 15 m of the door | nearest raider to the door (m) | the house's men on the street at its door | seconds the door has been held | war clock (s)";
          D.rows = [];
          const id0 = Def.id;
          for (let k = 1; k <= 18; k++) {
            step(50, 0.1);
            const live = raiders.filter((m) => !m.dead);
            D.rows.push([k * 5, live.length, live.filter((m) => dist(m) < 15).length, r1(minOf(live.map(dist))), streetDef(), r1(Atk._siegeT || 0), r1(Atk.warRemain || 0)]);
            if (b.gang !== id0) { D.fellAt = k * 5; step(30, 0.1); break; }
          }
          D.changedHands = b.gang !== id0;
          D.holder = ((CBZ.cityGangById(b.gang) || {}).name) || b.gang;
          D.atTheDoorMost = Math.max.apply(null, D.rows.map((r) => r[2]).concat([0]));
          D.nearestM = minOf(D.rows.map((r) => r[3]).filter((v) => v != null));
          D.garrisonLeft = l._occupancy ? l._occupancy.peds.filter((p) => p && !p.dead).length : 0;
          unhurt(false);
        }
      }
      const last = D.rows && D.rows.length ? D.rows[D.rows.length - 1][0] : 0;
      const note = D.err ? "Checked: " + D.err + "." : "Checked: " + D.sent + " men sent " + D.metresApart + " m down the street. Nearest a raider came to the door: " + D.nearestM + " m; at most " + D.atTheDoorMost + " at the door at once. "
        + (D.changedHands ? "The house fell to " + D.holder + " after " + D.fellAt + " s." : "The house still held after " + last + " s.");
      const p = F.at(-12, hs * 12, F.gy + 7.5), q = F.at(-4, hs * 2, F.gy + 0.8), st = F.at(-12, hs * 12, F.gy + 0.2);
      return done({ pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 66, stand: [st.x, st.y, st.z] }, D, note);
    })();` },

  { id: "hide-changed-hands", kind: "play", label: "A hideout after a rival crew took it",
    focus: "PLAY CHECK: the view runs the game's own capture (what a raid that clears the house calls) and lets five seconds run. BEFORE: the house changed owner and nothing showed it: the old crew stayed posted in every room. AFTER: the new crew's name is up on the boards and walls in its colours, the old crew's name is crossed out where it was, the old garrison walks out of the street door and the new holder's men take the chairs.",
    view: HID(2) + PLAY + `return (async () => {
      let D = window.__hideCapt;
      if (!D) {
        D = window.__hideCapt = {};
        const G = CBZ.cityGangs || [], lose = CBZ.cityGangById && CBZ.cityGangById(b.gang);
        const win = G.filter((g) => g !== lose && !g.isPlayer && g.turf && g.turf.length)
          .sort((p, q) => Math.hypot(p.center.x - l.cx, p.center.z - l.cz) - Math.hypot(q.center.x - l.cx, q.center.z - l.cz))[0];
        unhurt(true);
        put(doorAt(b, 9), F.gy + 0.1); step(45);
        const alive = (o) => o ? o.peds.filter((p) => p && !p.dead).length : 0;
        D.from = lose && lose.name; D.to = win && win.name;
        D.garrisonBefore = alive(l._occupancy);
        D.captured = !!(win && lose && CBZ.cityGangCaptureLot && CBZ.cityGangCaptureLot(win, lose, l));
        step(150);
        D.holder = ((CBZ.cityGangById && CBZ.cityGangById(b.gang)) || {}).name || b.gang;
        D.garrisonAfter = alive(l._occupancy);
        const ud = b.group && b.group.userData, at = ud && ud.hidePaintAt;
        D.namePainted = at ? at.holder.length : 0; D.oldNameCrossed = at ? at.past.length : 0;
        const crew = (CBZ.cityPeds || []).filter((p) => p && !p.dead && p._hideout && p._hideout.lot === l);
        D.newCrew = crew.length; D.newCrewSeated = crew.filter((p) => (p.char && p.char.sitting) || p._propSeat).length;
        unhurt(false);
      }
      const note = "Checked: " + D.from + " to " + D.holder + (D.captured ? "" : " (the capture refused)") + ". Outside: the name in " + D.namePainted + " places, the old one crossed out in " + D.oldNameCrossed
        + ". The old garrison inside: " + D.garrisonBefore + " before, " + D.garrisonAfter + " after. The new crew posted: " + D.newCrew + " (" + D.newCrewSeated + " in the chairs).";
      return done(outside(-11, outward * (F.halfTan + 5), 1.8, F.halfIn * 0.3, outward * F.halfTan * 0.35, 1.6, 66), D, note);
    })();` },

  { id: "hide-police-raid", kind: "play", label: "The police raid a gang's house",
    focus: "PLAY CHECK: the view calls a police raid on the house and lets up to a minute run. BEFORE: nothing in the game ever sent the police into a gang's house: a raid could not happen. AFTER: a SWAT team stacks either side of the street door (two more take the back door) with every man inside on the books; when the ground floor is clear the count is seized and both doors are taped. The note says how far it got.",
    view: HID(4) + PLAY + `return (async () => {
      let D = window.__hidePolice;
      if (!D) {
        D = window.__hidePolice = { gang: (CBZ.cityGangById && (CBZ.cityGangById(b.gang) || {}).name) || b.gang, raid: false };
        unhurt(true);
        put(doorAt(b, 16), F.gy + 0.1); step(45);
        const R = CBZ.cityPoliceRaid ? CBZ.cityPoliceRaid(l, "page") : null;
        if (R) {
          D.raid = true; D.team = R.team.length; D.onTheBooks = R.men;
          step(75);
          const d0 = doorAt(b, 0);
          D.stackedAtDoor = R.team.filter((c) => c && !c.dead && Math.hypot(c.pos.x - d0.x, c.pos.z - d0.z) < 12).length;
          D.cols = "seconds | officers standing | the house's men left on the ground floor";
          D.rows = [];
          const me = () => { const S = CBZ.cityPoliceRaids && CBZ.cityPoliceRaids(); return S ? S.active.find((a) => a.at && Math.abs(a.at[0] - l.cx) < 1 && Math.abs(a.at[1] - l.cz) < 1) : null; };
          for (let k = 1; k <= 12 && !R.end; k++) {
            step(50, 0.1);
            const a = me();
            D.rows.push([2.5 + k * 5, R.team.filter((c) => c && !c.dead).length, a ? a.left : null]);
          }
          D.end = R.end || "still going";
          D.countSeized = !!(b.stash && b.stash.seized);
          D.doorsTaped = !!(b.group && b.group.userData && b.group.userData.hideTape);
        }
        unhurt(false);
      }
      const secs = D.rows && D.rows.length ? D.rows[D.rows.length - 1][0] : 2.5;
      const END = { won: "the ground floor was cleared", lost: "the team was beaten back", off: "called off" };
      const note = !D.raid ? "Checked: there is no police raid on a gang's house in this build."
        : "Checked: a SWAT team of " + D.team + " (" + D.stackedAtDoor + " at the street door after 2.5 s); " + D.onTheBooks + " men inside put on the books. After " + secs + " s: " + (END[D.end] || D.end)
          + (D.countSeized ? ", the count seized" : "") + (D.doorsTaped ? ", both doors taped" : "") + ".";
      return done(outside(-15, outward * 4.5, 2.4, 0, -outward * 1.0, 1.4, 60), D, note);
    })();` },
];

export default Object.assign(layout3dPreset({
  id: "layout3d3-hideouts",
  title: "Gang hideouts, third wave",
  description: "A back door and a passage to it, the crew's paint outside (repainted when the house changes hands), no shop awnings on a gang's house; play checks: out of the back door, the men in the chairs getting up, a rival raid, a capture, a police raid.",
  subjects,
}), { isolateBatch: true });
