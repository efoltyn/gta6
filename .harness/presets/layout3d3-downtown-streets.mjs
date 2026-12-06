/* layout3d3-downtown-streets — the downtown streets, third wave: what the
   second wave's downtown chapters left open. Each page is one camera on both
   builds; a view that follows a thing (a bus stop, a building's stair) finds
   it from what both builds have, and says so. Downtown's centre is (0, -700);
   north (-z) is up in the straight-down views.

   The "play" pages run their check in the live game on each build (move the
   player, drive a car, swing at a tree, open a door), frame what it left and
   hand their numbers back. They come last: they move cars, fell a tree and
   open a door, so every picture before them is of the world untouched. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const lotOf = (kind) => `H.lot((l, b) => l.kind === "${kind}" || (b.shop && b.shop.kind === "${kind}"))`;

/* THE PLAY PRELUDE. Every play view starts with it. It leaves the player on
   foot, unarmed, unwanted and in daylight (another preset's page may have left
   him in a car or with a gun out), and its report() hands the numbers back
   three ways, so whichever stage the merge keeps returns them:
   window.__l3dData, view.data with view.note, and view.metrics. */
const PLAY = `
const A = CBZ.city.arena, P = CBZ.player, K = CBZ.keys || (CBZ.keys = {}), I = CBZ.interactions;
const step = function (n) { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
const r1 = function (v) { return Math.round(v * 10) / 10; };
const r2 = function (v) { return Math.round(v * 100) / 100; };
const keysUp = function () { for (const k of ["w", "a", "s", "d", "shift", " "]) K[k] = false; };
const calm = function () {
  keysUp();
  let rode = false;
  try { if (P._aircraft && CBZ.cityPlayerAircraftExit) { CBZ.cityPlayerAircraftExit(); rode = true; } } catch (e) {}
  try { if (P.driving && CBZ.cityExitVehicle) { CBZ.cityExitVehicle(); rode = true; } } catch (e) {}
  if (rode) step(20);
  try { if (CBZ.game) CBZ.game.cityHolstered = true; } catch (e) {}
  try { if (CBZ.game && CBZ.game.wanted > 0 && CBZ.cityWantedReset) CBZ.cityWantedReset(); } catch (e) {}
  if (CBZ.dayPhase) CBZ.dayPhase(0.42);
};
const face = function (x, z) { if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)); };
const camAt = function (x, y, z) { const c = CBZ.camera; if (c) { c.position.set(x + 8, (y || 0) + 22, z + 16); c.lookAt(x, y || 0, z); c.updateMatrixWorld(true); } };
const rowsNow = function () { try { return I.rowsFor().map(function (r) { return String(r.label || r.id || ""); }); } catch (e) { return []; } };
const report = function (view, data, note) { window.__l3dData = data; view.data = data; view.metrics = data; view.note = note; return view; };
`;

export default layout3dPreset({
  id: "layout3d3-downtown-streets",
  title: "Downtown streets (third wave)",
  description: "Corners sized for their streets, STOP signs on the back lane, bends with no stop lines, party walls and wall bulletins, bus stops kept clear, the harvest trees drawn where they belong, real stair huts on the roofs; a car at the STOP line, a tree felled, a roof door and the traffic checked in play.",
  subjects: [
    { id: "avenue-corner", kind: "layout", label: "Where Central Avenue crosses Main Street, from 30 m straight down",
      focus: "BEFORE: every corner in downtown had the 3.5 m kerb of the narrow back lane, so the avenue and Main Street turned on tight corners. AFTER: each corner is sized for its own two streets: the avenue and Main Street turn on 4.8 m again; only the back lane keeps 3.5 m.",
      view: `return H.top(0, -700, 30);` },

    { id: "back-lane-stop", kind: "layout", label: "Where the back lane meets Court Street",
      focus: "BEFORE: a 7 m back lane had full traffic lights on four masts and stop lines on every side, like a crossing of two main roads. AFTER: no lights. The lane stops at a STOP sign (street names on its post) and its own stop line; Court Street runs through.",
      view: `return H.air(-58, -796, 21, -82, -816.5);` },

    { id: "back-lane-stop-eye", kind: "layout", label: "Driving down the back lane toward Central Avenue",
      focus: "BEFORE: a set of traffic lights over a back lane. AFTER: a STOP sign on the right with the two street names on its post, a stop line across the lane, and the avenue running through.",
      view: `return { pos: [-34, 1.45, -814.8], look: [0, 2.0, -816.5], fov: 62, near: 0.5, stand: [-34, 0.3, -814.8], steps: 40, settleMs: 1500 };` },

    { id: "quay-bend", kind: "layout", label: "The north-west corner of the quay road, from 32 m straight down",
      focus: "BEFORE: where the quay road turns the corner there is nobody to give way to, but a stop line was painted across both lanes on both sides. AFTER: no stop lines; the centre line and the edge lines curve round the corner with the kerb.",
      view: `return H.top(-153, -853, 32);` },

    { id: "party-walls-air", kind: "layout", label: "The north side of Main Street, from the air over the south side",
      focus: "BEFORE: each building on a block stood alone in its parcel, 5 to 9 m from the next, with windows on all four sides, so a street front was a row of separate boxes with gaps. AFTER: neighbours share a party wall: the jeweller and the bank, the outfitter and the optician (right) stand wall to wall on the street, each keeping its own build line, height and front.",
      view: `return H.air(80, -660, 55, 85, -735);` },

    { id: "party-walls-eye", kind: "layout", label: "On Main Street's south pavement, looking at the outfitter and the optician",
      focus: "BEFORE: a gap between the two shops, with the side walls and their windows showing down it. AFTER: one continuous street front; the two buildings meet on a party wall.",
      view: `return { pos: [96, 1.7, -686], look: [124, 7.5, -713], fov: 66, near: 1.0, stand: [96, 0.3, -686], steps: 40, settleMs: 1500 };` },

    { id: "wall-billboard", kind: "layout", label: "From the corner of Central Avenue and Main Street, looking at the jeweller's side wall",
      focus: "BEFORE: the roadside billboards were gone from downtown and the ad market had lost them; the jeweller's side wall was a row of windows over a gap. AFTER: where the jeweller rises over the bank next door, its blank party wall carries a wall bulletin: a framed face on stand-off brackets, a catwalk and floodlights. It is a board you can rent, like the rooftop boards.",
      view: `return { pos: [6, 5.5, -697], look: [43, 13, -727], fov: 58, near: 1.0, stand: [6, 0.3, -697], steps: 40, settleMs: 1500 };` },

    { id: "bus-stop-clear", kind: "layout", label: "The bus stop on Central Avenue near the causeway (the camera follows the stop)",
      focus: "BEFORE: a car was parked across the front of the bus stop, in a marked parking bay, so a bus could not pull in. AFTER: the 24 m in front of the stop is a bus zone: red kerb, no parking bays, and no car parks there.",
      view: `const A = CBZ.city.arena; let best = null, bd = 1e9;
        for (const p of A.streetProps || []) if (p.type === "busstop") { const d = Math.hypot(p.x - 11, p.z + 596); if (d < bd) { bd = d; best = p; } }
        if (!best) return null;
        return { pos: [best.x - 21, 8.5, best.z + 13], look: [best.x - 1.5, 0.6, best.z - 2], fov: 55, near: 1.0, stand: [best.x - 21, 0.3, best.z + 13], steps: 40, settleMs: 1500 };` },

    { id: "harvest-park", kind: "fake3d", label: "The park on the Civic Square, from the air",
      focus: "BEFORE: the game's choppable trees, rocks and scrap piles (130) stood along the pavements and were never drawn: you could chop a tree you could not see. AFTER: they are drawn, and stand where a city has them: trees and boulders in the park (here), more trees in City Hall's gardens and the projects' yard, scrap in the dock yard.",
      view: `const l = ${lotOf("park")}; return H.air(l.cx + 34, l.cz + 40, 34, l.cx, l.cz - 2);` },

    { id: "harvest-dockyard", kind: "fake3d", label: "The dock yard behind the pawn shop and the chop shop",
      focus: "BEFORE: an empty gravel yard; the scrap piles you could pick through stood unseen on the pavements. AFTER: the scrap piles and stone are in the fenced yard, along its fences, where a scrapper would leave them; each is solid and can be picked over for Scrap or Stone.",
      view: `return H.air(156, -570, 26, 118, -598);` },

    { id: "stair-hut", kind: "fake3d", label: "The stair hut on the optician's roof (the camera follows its stair)",
      focus: "BEFORE: the stair came out on the roof in its own dark steel shaft run up past the parapet, with a flat lid and an open slot for a door: from above, a white box with a hole in it. AFTER: a stair hut of the building's own brick, a coping round its roof, the roof membrane turned up its foot, a steel door in a frame that opens as you come to it, a canopy and a light over the door, a louvre and a vent stack.",
      view: `const l = ${lotOf("eyewear")}; if (!l) return null; const b = l.building, P = b.stairPlan; if (!P) return null;
        const c = P.pt((P.D0 + P.D1) / 2, P.latMid), f = P.pt(P.D0 - 7.5, P.latMid + P.side * 1.5);
        return { pos: [b.ox + f.x, b.h + 3.4, b.oz + f.z], look: [b.ox + c.x, b.h + 1.1, b.oz + c.z], fov: 60, near: 0.4,
          stand: [b.ox + c.x, b.h + 0.3, b.oz + c.z], steps: 36, settleMs: 1200 };` },

    // ---- the rooms inside the shells the party walls changed. A paired shell
    // runs to the party line, so it is a few metres wider or deeper than the
    // one the first wave fitted its rooms to: these pages check the rooms were
    // laid out again in the bigger shell, not dropped to a crude fallback.
    { id: "party-bank-plan", kind: "layout", label: "Meridian Trust's ground floor from above (the bank's back wall is now the party wall)",
      focus: "BEFORE: the bank stood alone in its parcel. AFTER: its back wall is the party wall it shares with the jeweller, so the shell is a few metres deeper; this page checks the bank was laid out again in it: the public hall, the teller line, the strongroom behind it and the offices.",
      view: `const l = ${lotOf("bank")}; if (!l) return null; return Object.assign(H.plan(l.building, 0), { steps: 40, settleMs: 2000 });` },
    { id: "party-jeweller-plan", kind: "layout", label: "The jeweller's ground floor from above (its west wall is now the party wall)",
      focus: "BEFORE: the jeweller stood alone, a gap on each side. AFTER: its west wall is the party wall with the bank, so the shop is wider; this page checks the cases, the counter and the back room were laid out again in the wider shell.",
      view: `const l = ${lotOf("jewelry")}; if (!l) return null; return Object.assign(H.plan(l.building, 0), { steps: 40, settleMs: 2000 });` },
    { id: "party-optician-plan", kind: "layout", label: "Shades Optical's ground floor from above (its west wall is now the party wall)",
      focus: "BEFORE: the optician stood alone, a gap on each side. AFTER: its west wall is the party wall with the outfitter; this page checks the showroom, the consulting rooms and the workshop were laid out again in the wider shell.",
      view: `const l = ${lotOf("eyewear")}; if (!l) return null; return Object.assign(H.plan(l.building, 0), { steps: 40, settleMs: 2000 });` },
    { id: "party-courthouse-plan", kind: "layout", label: "The courthouse's ground floor from above (its back wall is now the party wall)",
      focus: "BEFORE: the courthouse stood alone in its parcel. AFTER: its back wall is the party wall with the flats behind it, so the shell is deeper; this page checks the courtroom, the public hall and the offices were laid out again in it.",
      view: `const l = ${lotOf("courthouse")}; if (!l) return null; return Object.assign(H.plan(l.building, 0), { steps: 40, settleMs: 2000 });` },

    // ---- PLAY CHECKS ------------------------------------------------------
    { id: "stop-line-car", kind: "play", label: "Checked in play: a car on the back lane at Court Street",
      focus: "A traffic car was sent down the back lane toward Court Street and another down Court Street at the same moment. On the old build the lane had traffic lights. Now the lane's car has to stop with its bumper at the STOP line, let the Court Street car by, and pull out; the Court Street car must not stop. Pictured: the lane's car at the line.",
      view: PLAY + `
        calm();
        const lane = (A.roads || []).find(function (r) { return r && r.grid && !r.vertical && r.cls === "lane"; });
        if (!lane) throw new Error("no back lane on this build");
        let J = null, bd = 1e9;
        for (const it of (A.intersections || [])) { const d = Math.hypot(it.x + 82, it.z - lane.z); if (d < bd) { bd = d; J = it; } }
        if (!J || bd > 12) throw new Error("no junction where the back lane meets Court Street");
        const cross = (A.roads || []).find(function (r) { return r && r.grid && r.vertical && Math.abs(r.x - J.x) < 0.6; }) || null;
        const G = A.street && A.street.solve;
        const line = G && G.stopFar ? r1(G.stopFar(J.hx)) : null;       // the stop line's approach edge, from the junction's centre
        const control = J.stop ? "a STOP sign" : (J.noSignal ? "nothing" : "traffic lights");
        const CI = CBZ.carInstances;
        const free = function (q) { return q && q.ai && q.road && !q.dead && !q.player && q.group && !q._patrolCar && !q.turning && !q._kerbParked && !q.parked; };
        const pool = (CBZ.cityCars || []).filter(free);
        pool.sort(function (a, b) { return Math.hypot(a.pos.x - J.x, a.pos.z - J.z) - Math.hypot(b.pos.x - J.x, b.pos.z - J.z); });
        if (!pool.length) throw new Error("no traffic car to drive");
        const put = function (c, road, dir, along) {
          if (c._proxy && CI && CI.release) CI.release(c);
          const ln = CBZ.roadLaneCenter(road, dir, 0);
          const x = road.vertical ? road.x + ln : along, z = road.vertical ? along : road.z + ln;
          CBZ.roadPlace(c, { road: road, vertical: !!road.vertical, dirSign: dir, lane: ln, laneIdx: 0, x: x, z: z,
            heading: road.vertical ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2) });
          c.v = 7; c.baseV = 9; c.ai = true; c.destX = null; c._stopJ = null; c._stopT = 0; c.reckless = false;
        };
        const car = pool[0], thru = cross && pool[1] ? pool[1] : null;
        put(car, lane, 1, J.x - 46);
        if (thru) put(thru, cross, 1, J.z - 40);
        P.pos.set(J.x - 9, 0.4, J.z - lane.w / 2 - 1.3);                  // on the lane's footway, by the junction
        const halfLen = ((car.dims && car.dims.length > 0) ? car.dims.length : 4.6) / 2;
        const dist = function () { return J.x - car.pos.x; };
        let stopped = null, waitF = 0, out = null, crossedAt = null, thruMin = 99, thruStopped = false, thruPast = null;
        for (let i = 0; i < 330; i++) {
          camAt(car.pos.x, 0, car.pos.z);
          CBZ.stepSim(1 / 30);
          const d = dist();
          if (d > 0 && car.v < 0.3) { waitF++; if (!stopped) stopped = { bumper: r1(d - halfLen), at: r1(i / 30) }; }
          if (stopped && out == null && car.v > 1 && d > 0) out = r1(i / 30);
          if (crossedAt == null && (d < -2 || car.road !== lane)) crossedAt = r1(i / 30);
          if (thru) {
            const dz = J.z - thru.pos.z;
            if (dz > 0 && dz < 30) { thruMin = Math.min(thruMin, thru.v); if (thru.v < 0.5) thruStopped = true; }
            if (thruPast == null && dz < -2) thruPast = r1(i / 30);
          }
          if (crossedAt != null && (!thru || thruPast != null) && i > 60) break;
        }
        const res = { control: control, line: line, stopped: stopped, waited: r1(waitF / 30), pulledOut: out, crossed: crossedAt,
          thru: thru ? { slowest: r1(thruMin), stopped: thruStopped, past: thruPast } : null };
        // the picture: the lane's car brought up to the line again, caught standing at it
        put(car, lane, 1, J.x - 30);
        if (thru) put(thru, cross, 1, J.z + 60);                        // down the street, driving away
        for (let i = 0; i < 150; i++) { camAt(car.pos.x, 0, car.pos.z); CBZ.stepSim(1 / 30); if (i > 20 && dist() > 0 && car.v < 0.2) break; }
        res.pictured = { bumper: r1(dist() - halfLen), speed: r1(car.v) };
        const note = "The back lane at Court Street is controlled by " + control + ". " +
          (stopped ? "The lane's car stopped with its bumper " + stopped.bumper + " m from the junction's centre (the line's edge is at " + line + " m), stood " + res.waited + " s" + (out != null ? " and pulled out." : " and had not pulled out.") : "The lane's car did not stop.") +
          (thru ? " The Court Street car " + (thruStopped ? "stopped" : "did not stop") + " (slowest " + res.thru.slowest + " m/s)." : "");
        const zc = lane.z + CBZ.roadLaneCenter(lane, 1, 0) * 0.4;
        return report({ pos: [J.x - 31, 4.4, zc], look: [J.x - 6, 1.0, lane.z], fov: 58, near: 0.3, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0 }, res, note);` },

    { id: "harvest-chop", kind: "play", label: "Checked in play: felling the tree nearest the park",
      focus: "The player walked into the choppable tree nearest the park, then swung at it until it fell, then walked through where it stood. On the old build the tree was never drawn and had nothing to stop you. Now its trunk has to stop you, the swings have to give Wood and fell it, and the spot has to be open once it is down. Pictured: the player where it stood.",
      view: PLAY + `
        calm();
        const pk = ${lotOf("park")};
        const cx = pk ? pk.cx : -43, cz = pk ? pk.cz : -744;
        const all = (CBZ.resourceNodes || []).filter(function (n) { return n && !n.depleted; });
        // a tree with nothing else in swinging reach of it, so the swing finds this one
        const trees = all.filter(function (n) { return n.kind === "tree" && !all.some(function (o) { return o !== n && Math.hypot(o.x - n.x, o.z - n.z) < 3.2; }); });
        if (!trees.length) throw new Error("no harvest tree on this build");
        trees.sort(function (a, b) { return Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz); });
        const n = trees[0];
        let ux = cx - n.x, uz = cz - n.z; const ul = Math.hypot(ux, uz);
        if (ul < 0.5) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
        const y0 = n.y || 0;
        // walk at it from 2.4 m holding forward: how close does the body get to the trunk's centre?
        const walkAt = function () {
          keysUp();
          P.pos.set(n.x + ux * 2.4, y0 + 0.3, n.z + uz * 2.4); if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
          step(6);
          let min = 99;
          for (let i = 0; i < 40; i++) { face(n.x, n.z); K.w = true; CBZ.stepSim(1 / 30); min = Math.min(min, Math.hypot(P.pos.x - n.x, P.pos.z - n.z)); }
          keysUp(); step(2);
          return r2(min);
        };
        const before = walkAt();
        P.pos.set(n.x + ux * 1.3, y0 + 0.3, n.z + uz * 1.3); step(6);
        const E = CBZ.cityEcon, wood0 = E && E.count ? E.count("Wood") : 0;
        let swings = 0;
        for (; swings < 16 && !n.depleted; swings++) { face(n.x, n.z); if (CBZ.resourceHarvestSwing) CBZ.resourceHarvestSwing(); step(3); }
        const wood = (E && E.count ? E.count("Wood") : 0) - wood0;
        const colIn = !!(n.col && CBZ.colliders && CBZ.colliders.indexOf(n.col) >= 0);
        const after = n.depleted ? walkAt() : null;
        const res = { tree: [r1(n.x), r1(n.z)], fromPark: r1(Math.hypot(n.x - cx, n.z - cz)), closestBefore: before, swings: swings, wood: wood, felled: !!n.depleted, solidAfter: colIn, closestAfter: after };
        const note = "The tree " + res.fromPark + " m from the park's middle: walking into it the body got within " + before + " m of its trunk's centre (" + (before > 0.45 ? "it stopped you" : "you walked through it") + "). " +
          (n.depleted ? swings + " swings felled it for " + wood + " Wood; then walking at the spot got within " + after + " m." : "It did not fall in " + swings + " swings (" + wood + " Wood).");
        // the picture: the player beside the stump, the park beyond
        keysUp(); P.pos.set(n.x + ux * 0.8, y0 + 0.3, n.z + uz * 0.8); face(n.x + ux * 5, n.z + uz * 5); step(8);
        // the picture is drawn with no step after this; the tree grows back on the
        // next page's first step (its respawn clock), so no later page loses it
        if (n.depleted) n.respawnAt = (CBZ.now || 0) + 1;
        return report({ pos: [n.x - ux * 5.5, y0 + 2.4, n.z - uz * 5.5], look: [n.x + ux * 4, y0 + 1.2, n.z + uz * 4], fov: 62, near: 0.3,
          stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0, showPlayer: true }, res, note);` },

    { id: "roof-door", kind: "play", label: "Checked in play: the door of the optician's stair hut",
      focus: "The player stood on the top floor under the stair hut's door, then walked up to it on the roof and through it. On the old build the stair came out through an open slot. Now the door has to stay shut for someone a storey below, swing open as you come to it on the roof (its wall taken out of the way) and let you through. Pictured: the player in the open doorway.",
      view: PLAY + `
        calm();
        const l = ${lotOf("eyewear")}; if (!l) throw new Error("no optician");
        const b = l.building, SP = b.stairPlan;
        if (!SP) throw new Error("the optician has no stair plan");
        const gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
        const tops = Array.isArray(b.floorTops) && b.floorTops.length >= 2 ? b.floorTops : null;
        const roofY = gy + (tops ? tops[tops.length - 1] : b.h);
        const topFloorY = gy + (tops ? tops[tops.length - 2] : b.h - 3.2);
        const W = function (dep, lat) { const p = SP.pt(dep, lat); return { x: b.ox + p.x, z: b.oz + p.z }; };
        const door = W(SP.D0, SP.latMid), inner = W(SP.D0 + 1, SP.latMid);
        let nx = inner.x - door.x, nz = inner.z - door.z; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;   // into the hut
        const outP = function (d) { return { x: door.x - nx * d, z: door.z - nz * d }; };
        // on the roof, 6 m out: the city builds a stair when you come near
        const shells = (A.root && A.root.userData && A.root.userData.shells) || [];
        const shell = shells.find(function (s) { return s && Math.abs(s.ox - b.ox) < 0.2 && Math.abs(s.oz - b.oz) < 0.2; }) || b;
        let q = outP(6); P.pos.set(q.x, roofY + 0.4, q.z);
        for (let k = 0; k < 90 && !shell._stairCore && !shell._stairCoreFailed; k++) CBZ.stepSim(1 / 30);
        step(6);
        let dr = null;
        for (const d of (b.doors || shell.doors || [])) if (d && d.doorY != null && d.doorY > roofY && (!dr || d.doorY > dr.doorY)) dr = d;
        const core = shell._stairCore || null;
        const res = { stair: !!core, toTheRoof: !!(core && core.roof), door: !!dr };
        if (dr) {
          res.shutAtFirst = !dr.open && dr.t < 0.05;
          // a storey below, in the stair's doorway on the top floor: not his door
          const under = W(SP.D0 + 0.6, SP.latMid);
          P.pos.set(under.x, topFloorY + 0.3, under.z); step(24);
          res.openedFromBelow = !!dr.open || dr.t > 0.05;
          q = outP(6); P.pos.set(q.x, roofY + 0.4, q.z); step(75);
          // up to it on the roof, facing it
          q = outP(1.4); P.pos.set(q.x, roofY + 0.3, q.z); face(door.x + nx * 3, door.z + nz * 3); step(24);
          res.opened = !!dr.open; res.swing = r2(dr.t); res.wallOutOfTheWay = !dr.colIn;
          // and through it
          const across = function () { return (P.pos.x - door.x) * nx + (P.pos.z - door.z) * nz; };
          const a0 = across();
          for (let i = 0; i < 45; i++) { face(door.x + nx * 4, door.z + nz * 4); K.w = true; CBZ.stepSim(1 / 30); }
          keysUp(); step(3);
          res.walked = r1(across() - a0); res.inside = across() > 0.6; res.height = r1(P.pos.y - roofY);
        }
        const note = !dr ? "No door on the optician's roof: " + (!res.stair ? "no stair was built." : res.toTheRoof ? "the stair comes out on the roof through an open slot." : "its stair stops at the top floor.") :
          "The roof door " + (res.openedFromBelow ? "OPENED" : "stayed shut") + " for the player a storey below; on the roof it " + (res.opened ? "swung open (" + Math.round(res.swing * 100) + "%)" : "did NOT open") +
          (res.wallOutOfTheWay ? " and its wall was out of the way" : "") + "; walking on, the player " + (res.inside ? "went in through it (" + res.walked + " m)." : "did not get through (" + res.walked + " m).");
        // the picture: in the doorway, the door open
        q = outP(0.9); P.pos.set(q.x, roofY + 0.3, q.z); face(door.x + nx * 3, door.z + nz * 3); step(14);
        const c = outP(5.6);
        return report({ pos: [c.x - nz * 1.2, roofY + 2.2, c.z + nx * 1.2], look: [door.x, roofY + 1.3, door.z], fov: 58, near: 0.3,
          stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0, showPlayer: true }, res, note);` },

    { id: "bus-zones", kind: "play", label: "Checked in play: what is parked at each downtown bus stop",
      focus: "Every bus stop downtown was looked at once the street's parked cars were in place: is a car parked on its side of the street within 12 m of it? On the old build a car stood 2 m from the stop on Central Avenue near the causeway. Now every stop has to have its 24 m bus zone clear. Pictured: that stop from above.",
      view: PLAY + `
        calm();
        const X = A.xLines || [], Z = A.zLines || [], XW = A.xWidths || [], ZW = A.zWidths || [];
        const parked = (CBZ.cityCars || []).filter(function (c) { return c && c._kerbParked && !c.dead && c.pos; });
        const stops = [];
        // a stop is a shelter and a pole a metre or two apart: count it once
        for (const p of (A.streetProps || [])) {
          if (!p || p.type !== "busstop") continue;
          if (stops.some(function (s) { return Math.hypot(s.x - p.x, s.z - p.z) < 6; })) continue;
          stops.push({ x: p.x, z: p.z });
        }
        const rows = [];
        for (const s of stops) {
          let st = null;
          for (let i = 0; i < X.length; i++) { const d = Math.abs(s.x - X[i]) - (XW[i] || 18) / 2; if (!st || d < st.d) st = { d: d, vertical: true, c: X[i], h: (XW[i] || 18) / 2 }; }
          for (let j = 0; j < Z.length; j++) { const d = Math.abs(s.z - Z[j]) - (ZW[j] || 18) / 2; if (!st || d < st.d) st = { d: d, vertical: false, c: Z[j], h: (ZW[j] || 18) / 2 }; }
          if (!st) continue;
          const side = st.vertical ? Math.sign(s.x - st.c) : Math.sign(s.z - st.c);
          let near = null;
          for (const c of parked) {
            const across = st.vertical ? c.pos.x - st.c : c.pos.z - st.c, along = st.vertical ? c.pos.z - s.z : c.pos.x - s.x;
            if (Math.sign(across) !== side || Math.abs(across) > st.h + 0.5) continue;      // its own kerb
            if (near == null || Math.abs(along) < near) near = Math.abs(along);
          }
          rows.push({ x: r1(s.x), z: r1(s.z), street: (st.vertical ? "x " : "z ") + Math.round(st.c), parkedWithin: near == null ? null : r1(near) });
        }
        const blocked = rows.filter(function (r) { return r.parkedWithin != null && r.parkedWithin < 12; });
        const res = { stops: rows.length, blocked: blocked.length, zonesPainted: (A.busZones || []).length, baysLeftOut: A.kerbBusZoneSkipped != null ? A.kerbBusZoneSkipped : null, kerbParked: parked.length, each: rows };
        const note = rows.length + " bus stops downtown, " + parked.length + " cars parked at the kerbs: " + (blocked.length ? blocked.length + " stop(s) with a car parked within 12 m (" + blocked.map(function (r) { return r.parkedWithin + " m at " + r.x + ", " + r.z; }).join("; ") + ")." : "no stop has a car parked within 12 m.");
        let pic = null, pd = 1e9;
        for (const s of stops) { const d = Math.hypot(s.x - 11, s.z + 596); if (d < pd) { pd = d; pic = s; } }
        if (!pic) pic = { x: 11, z: -596 };
        return report(H.top(pic.x - 3, pic.z, 30, { steps: 20, settleMs: 1200 }), res, note);` },

    { id: "wall-board-rent", kind: "play", label: "Checked in play: renting a wall bulletin from the pavement",
      focus: "The player stood on the pavement under the wall bulletin over the bank and looked up at it, and the ad boards were counted. On the old build there was no wall board and the roadside boards were gone from downtown. Now the board has to be offered to rent (Rent and its weekly price), as the rooftop boards are. Pictured: the board from down the street.",
      view: PLAY + `
        calm();
        const AB = CBZ.cityAdBoards || [];
        const kinds = {}; for (const b of AB) if (b) kinds[b.kind || "?"] = (kinds[b.kind || "?"] || 0) + 1;
        const walls = AB.filter(function (b) { return b && b.kind === "wall" && b.wall; });
        const KS = A._kerbFurniture || {};
        const res = { boards: kinds, wallBoards: walls.length, highwayBoardsPlaced: KS.highwayBoards != null ? KS.highwayBoards : null };
        if (!walls.length) {
          return report({ pos: [6, 5.5, -697], look: [43, 13, -727], fov: 58, near: 1.0, stand: [6, 0.3, -697], steps: 40, settleMs: 1500 }, res,
            "No wall board on this build. Boards to rent: " + JSON.stringify(kinds) + ".");
        }
        walls.sort(function (a, b) { return Math.hypot(a.wall.x - 43, a.wall.z + 727) - Math.hypot(b.wall.x - 43, b.wall.z + 727); });
        const wb = walls[0], w = wb.wall;
        P.pos.set(wb.x, (wb.y || 0) + 0.3, wb.z); step(8); face(w.x, w.z); step(10);
        let cand = null; try { cand = I.currentCand ? I.currentCand() : null; } catch (e) {}
        res.at = [r1(wb.x), r1(wb.z)]; res.face = [r1(w.x), r1(w.y), r1(w.z), r1(w.w) + " x " + r1(w.h) + " m"];
        res.offered = cand ? cand.kind : null; res.rows = rowsNow();
        const rent = res.rows.filter(function (s) { return /Rent|Cancel/.test(s); });
        const note = walls.length + " wall bulletins; boards to rent: " + JSON.stringify(kinds) + ". Under the one over the bank the game offered: " + (rent.length ? rent.join(" / ") : "nothing to rent (" + (res.rows.join(" / ") || "no rows") + ")") + ".";
        return report({ pos: [wb.x + w.nx * 24, (wb.y || 0) + 6, wb.z + w.nz * 24], look: [w.x, w.y, w.z], fov: 58, near: 0.5,
          stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0 }, res, note);` },

    { id: "streets-moving", kind: "play", label: "Checked in play: traffic and people downtown",
      focus: "The player stood at the corner of Central Avenue and Main Street while the game ran 8 s: how many of downtown's traffic cars moved, whether any car on the back lane stood the whole time at a STOP line, and how many people near him walked. The list of every named building rides with the page. Pictured: the avenue at Main Street.",
      view: PLAY + `
        calm();
        P.pos.set(11.5, 0.4, -690.5); step(30);
        const inSlab = function (c) { return c.pos.x > -165 && c.pos.x < 165 && c.pos.z < -535 && c.pos.z > -865; };
        const cars = (CBZ.cityCars || []).filter(function (c) { return c && !c.dead && !c.player && c.ai && c.road && !c._kerbParked && !c.parked && c.pos && inSlab(c); });
        const c0 = cars.map(function (c) { return [c.pos.x, c.pos.z, !!(c.road && c.road.cls === "lane")]; });
        const peds = (CBZ.cityPeds || []).filter(function (p) { return p && !p.dead && p.pos && !p.vendor && !p.staffPost && Math.hypot(p.pos.x - 11.5, p.pos.z + 690.5) < 150; });
        const p0 = peds.map(function (p) { return [p.pos.x, p.pos.z]; });
        const SL = CBZ.streetLife && CBZ.streetLife.audit ? CBZ.streetLife : null;
        const crowd0 = SL ? SL.audit() : null;
        step(240);
        const crowd1 = SL ? SL.audit() : null;
        const moved = cars.filter(function (c, i) { return Math.hypot(c.pos.x - c0[i][0], c.pos.z - c0[i][1]) > 4; }).length;
        let onLane = 0, stuck = 0;
        cars.forEach(function (c, i) { if (!c0[i][2]) return; onLane++; if (Math.hypot(c.pos.x - c0[i][0], c.pos.z - c0[i][1]) < 1) stuck++; });
        const walked = peds.filter(function (p, i) { return Math.hypot(p.pos.x - p0[i][0], p.pos.z - p0[i][1]) > 1; }).length;
        const lots = [];
        for (const l of (A.lots || [])) if (l && l.building) lots.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz));
        const res = { cars: cars.length, moved: moved, onBackLane: onLane, stoodStillOnLane: stuck, people: peds.length, walked: walked,
          crowd: crowd1 ? { people: crowd1.rows, crossing: crowd1.crossing, waiting: crowd1.waiting, walkingBefore: crowd0 ? crowd0.rows - crowd0.standing : null, walkingAfter: crowd1.rows - crowd1.standing } : null,
          lots: lots.sort(), colliders: (CBZ.colliders || []).length };
        const note = moved + " of " + cars.length + " traffic cars downtown moved in 8 s; " + onLane + " were on the back lane and " + stuck + " of them stood still the whole time. " + walked + " of " + peds.length + " people near the corner walked" +
          (crowd1 ? "; the street crowd: " + crowd1.rows + " people, " + crowd1.crossing + " crossing a street." : ".");
        return report(H.air(44, -650, 52, 2, -712, { steps: 4, settleMs: 600 }), res, note);` },
  ],
});
