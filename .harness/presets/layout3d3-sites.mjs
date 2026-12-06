/* layout3d3-sites — the third wave's `sites` lane: what the second wave left
   open at the big sites (the speedway, the docks and the marina, the arena,
   Fort Brandt, the airports and their aircraft).

   Fort Brandt's views find the base from CBZ._militaryBase (centre fixed) in
   the base plan's own metres (world/basekit.js: +z toward the airfield). The
   airports' from CBZ.airportById(id).toWorldL. The rest are fixed world
   coordinates both trees share.

   PLAY PAGES run their check in the live game on each build: the first pass
   of the view stands the player there so the streamer builds the place
   (again: true), the second pass does the check (steps the sim, gets in,
   drives, flies, boards) and frames the result. What it measured comes back
   on the view as `note` (printed under the caption, on each side) and `data`
   (the shared stage hands it to the runner, which keeps it in the report's
   metadata.json captures). That is the stage contract the roads lane put in
   .harness/presets/lib/layout3d-stage.mjs; this preset needs no stage change
   of its own. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const FB = `const B = CBZ._militaryBase; const C = B ? B.center : { x: -3160, z: -2350 };
const L = (x, y, z) => [C.x + x, y, C.z + z];
const down = (x, z, h, clip, o) => Object.assign({ pos: [C.x + x, h, C.z + z + h * 0.18], look: [C.x + x, 0, C.z + z], up: [0, 0, -1], fov: 50, clipY: clip, stand: L(x, 0.3, z + 30), steps: 90, settleMs: 3000, again: true }, o || {});
`;
const AP = (id) => `const ap = CBZ.airportById && CBZ.airportById("${id}"); if (!ap || !ap.toWorldL) throw new Error("no airport ${id}");
const W = (lx, lz, y) => { const w = ap.toWorldL(lx, lz); return [w.x, (ap.y || 0) + y, w.z]; };
`;
// the marina slipway's place: the after side reads it off the marina's site;
// the before side has none, so it runs the same search over the same coast
// and roads (city/marina.js marinaSlipway) to stand the camera in the same spot
const SLIP = `const s = CBZ.cityMarina && CBZ.cityMarina.site(), w = s && s.slipway;
let X = 362, Z = -510;
if (w) { X = w.x; Z = w.zs; }
else if (s && CBZ.cityWaterAt && s.quay) {
  const WA = CBZ.cityWaterAt, QZ0 = s.quay.z0, QX = s.QX; let best = null;
  for (const r of (CBZ.city.arena.roads || [])) {
    if (!r || r.vertical || !(r.len > 40)) continue;
    const edge = r.z + (r.w || 14) / 2; if (edge > QZ0 || edge < QZ0 - 120) continue;
    const xa = Math.max(r.x - r.len / 2 + 6, QX - 60), xb = Math.min(r.x + r.len / 2 - 6, QX + 260);
    for (let x = xa; x <= xb; x += 3) {
      let zs = null; for (let z = edge + 2; z < edge + 60; z += 1) if (WA(x, z)) { zs = z; break; }
      if (zs == null || zs - edge < 12) continue;
      let ok = true;
      for (let z = edge + 2; z < zs - 1.5 && ok; z += 2) for (const dx of (z < zs - 6 ? [-11, -5, 0, 5, 11] : [-4, 0, 4])) if (WA(x + dx, z)) ok = false;
      for (let z = zs + 1; z < zs + 20 && ok; z += 2) for (const dx of [-4, 0, 4, 7]) if (!WA(x + dx, z)) ok = false;
      if (ok && s.arms && x + 9 > s.arms.x0 - 4 && x - 9 < s.arms.x1 + 4 && s.arms.n > zs && s.arms.n < zs + 26) ok = false;
      if (!ok) continue;
      const score = -Math.abs(zs - edge - 22) - Math.abs(x - QX) * 0.04;
      if (!best || score > best.score) best = { x: x, zs: zs, score: score };
    }
  }
  if (best) { X = best.x; Z = best.zs; }
}
`;
/* THE PLAY PRELUDE. M is this page's own record on the page (its pass count,
   what the check found, where to frame it), so a page's first pass can stand
   the player there and its second pass can run the check; done() puts the
   note and the numbers on the view the stage draws. The keys are the game's
   own (systems/input.js CBZ.keys): W/S the pedals or the cyclic, Space the
   throttle or the collective, Q the pedal turn. */
const PLAY = (id) => `const ST = window.__sitesPlay || (window.__sitesPlay = {});
const M = ST[${JSON.stringify(id)}] || (ST[${JSON.stringify(id)}] = { pass: 0 });
M.pass++;
const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
const carsIn = (x0, x1, z0, z1) => (CBZ.cityCars || []).filter((c) => c && c.pos && !c.dead && c.pos.x > x0 && c.pos.x < x1 && c.pos.z > z0 && c.pos.z < z1);
const K = CBZ.keys || (CBZ.keys = {});
const keysUp = () => { for (const k of ["w", "a", "s", "d", " ", "shift", "q", "e", "control"]) K[k] = false; };
const leaveCraft = () => { const P = CBZ.player; keysUp(); try { if (P._aircraft && CBZ.cityPlayerAircraftExit) CBZ.cityPlayerAircraftExit(); } catch (e) {} try { if (P.driving && CBZ.cityExitVehicle) CBZ.cityExitVehicle(); } catch (e) {} };
const errOf = (e) => String((e && e.message) || e).slice(0, 160);
// taking a machine (a fire engine, a tank, a parked jet) is a crime: the next
// page must not open on a manhunt
const calm = () => { try { if (CBZ.cityWantedReset) CBZ.cityWantedReset(); } catch (e) {} };
const plain = (o) => { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return { unserializable: errOf(e) }; } };
const done = (v) => Object.assign(v, { note: M.note || null, data: M.r ? plain(M.r) : null });
`;
const AFS = `const AF = CBZ.airframes; if (!AF) throw new Error("no airframes");
const KC = window.__ckp || (window.__ckp = {}); const O = [420, 430, -1650];
const get = (id, type, opts, dx) => { let g = KC[id]; if (!g || !g.parent) { g = AF.build(type, opts || {}); g.position.set(O[0] + dx, O[1], O[2]); CBZ.scene.add(g); g.updateMatrixWorld(true); KC[id] = g; } return g; };
const P = (g, x, y, z) => [g.position.x + x, g.position.y + y, g.position.z + z];
const V = (g, p, l, o) => { const pos = P(g, p[0], p[1], p[2]); AF.lodTick(1, new THREE.Vector3(pos[0], pos[1], pos[2])); return Object.assign({ pos, look: P(g, l[0], l[1], l[2]), fov: 72, near: 0.04, steps: 2, again: true, stand: [O[0], 2, O[2] + 40] }, o || {}); };
`;

export default layout3dPreset({
  id: "layout3d3-sites",
  title: "Big sites: what was left open",
  description: "The speedway's south car park, the docks' rail and containers, the marina's slipway, the arena's and Fort Brandt's parked cars, the barracks, the fire engines, the airports' hangars, cargo sheds and fuel farms, and the aircraft and the race checked in play.",
  subjects: [
    {
      id: "fort-barracks-plan", kind: "layout", label: "Fort Brandt barracks: the ground floor from above",
      focus: "BEFORE: in each wing a short run of bunks along the two long walls, stopping 4 m short of the end wall, with a 10 m empty floor between the rows. AFTER: the bed spaces run the wing's whole length, wall to end wall, in three rows (one against each long wall and a double row head to head down the middle) with two aisles between.",
      view: FB + `return down(-70, -172, 44, 2.6);`,
    },
    {
      id: "fort-barracks-bay", kind: "layout", label: "Fort Brandt barracks: down a dormitory wing to its end wall",
      focus: "BEFORE: the bunks stop well short of the end wall and the middle of the wing is bare floor. AFTER: bunks and lockers all the way to the end wall, and a double row of bunks down the middle with an aisle either side.",
      view: FB + `return { pos: L(-64.6, 1.65, -175.6), look: L(-49.5, 0.9, -171.5), fov: 70, stand: L(-70, 0.3, -160), steps: 60, again: true };`,
    },
    {
      id: "jet-galley", kind: "fake3d", label: "Private jet: the galley by the door",
      focus: "BEFORE: a cabinet of drawers and a counter, nothing else (the second wave's page never showed it). AFTER: a microwave behind a glass door in the cabinet, a waste flap, a fiddle rail on the counter, and a locker hung under the curve of the hull with a light under it.",
      view: AFS + `const g = get("bj", "bizjet", {}, 90); return V(g, [-0.25, 2.5, 3.2], [0.62, 1.75, 5.5], { fov: 70 });`,
    },
    {
      id: "jet-lav", kind: "fake3d", label: "Private jet: through the toilet's doorway",
      focus: "BEFORE: a flat brown bulkhead with a hole in it onto a white box. AFTER: a trimmed door frame, the pocket door with its pull and the vacant sign, and in the room a real toilet (pedestal, bowl, seat, lid up, flush plate), a basin with its tap, a mirror, a towel ring and a stone floor.",
      view: AFS + `const g = get("bj", "bizjet", {}, 90); return V(g, [0.1, 2.45, 0.4], [0.0, 1.55, -3.2], { fov: 66 });`,
    },
    {
      id: "fort-car-park", kind: "layout", label: "Fort Brandt: the staff car park from the air",
      focus: "BEFORE: thirty painted stalls with no car in them, four utility vehicles on one row, and the lot on the grass with no way in from the road. AFTER: the staff's cars in the stalls, fullest by the new drive down to the cross road.",
      view: FB + PLAY("fort-car-park") + `
if (M.pass >= 2) {
  const n = carsIn(C.x - 64, C.x - 2, C.z - 136, C.z - 94).length;
  M.r = { carsInLot: n };
  M.note = "Cars standing in the staff car park: " + n + ".";
}
return done({ pos: L(-38, 32, -60), look: L(-36, 0, -114), fov: 60, stand: L(-36, 0.3, -100), steps: 150, settleMs: 3000, again: true });`,
    },
    {
      id: "fort-motor-pool", kind: "play", label: "Fort Brandt: the motor pool and the apron with their machines",
      focus: "Checked in play: the second wave's photo of this ground was taken before the base's fleet had loaded, so it showed empty stands. The fleet loads as you come near: tanks, carriers, utility vehicles and trucks stand in their ranks, and the check got into one and drove it.",
      view: FB + PLAY("fort-motor-pool") + `
const at = { pos: L(150, 60, 50), look: L(120, 0, -60), fov: 60 };
if (M.pass === 1) return Object.assign({}, at, { stand: L(140, 0.3, -40), steps: 300, settleMs: 6000, again: true });
if (M.pass === 2) {
  const r = {}, P = CBZ.player;
  // the machines are the military registry's (city/militaryvehicles.js), not
  // the city's cars; the fleet's models arrive while the page waits and are
  // stood one a frame
  const pool = () => (CBZ.cityMilitaryVehicles || []).filter((v) => v && v.pos && !v.destroyed && v.pos.x > C.x + 70 && v.pos.x < C.x + 210 && v.pos.z > C.z - 110 && v.pos.z < C.z - 5);
  try {
    let n = -1; for (let i = 0; i < 12 && pool().length !== n; i++) { n = pool().length; step(20); }
    const recs = pool();
    r.onStands = recs.length; r.kinds = {};
    for (const v of recs) { const k = (v.model && v.model.name) || v.kind || "?"; r.kinds[k] = (r.kinds[k] || 0) + 1; }
    const ground = recs.filter((v) => v.kind !== "heli" && v.kind !== "plane" && !v.taken);
    const v = ground.find((x) => /Utility|Truck|LUV|JLTV|Humvee|MaxxPro/i.test((x.model && x.model.name) || "")) || ground[0];
    if (v && CBZ.cityBoardMilitaryVehicle) {
      const x0 = v.pos.x, z0 = v.pos.z;
      P.pos.set(v.pos.x + 3.2, 0.3, v.pos.z); step(5);
      let ok = false; try { ok = !!CBZ.cityBoardMilitaryVehicle(v); } catch (e) {}
      calm();
      r.took = (v.model && v.model.name) || v.kind || null;
      r.entered = !!(ok && (!CBZ.cityArmorActive || CBZ.cityArmorActive()));
      if (r.entered) { K.w = true; step(90); K.w = false; step(30); }
      r.moved = +Math.hypot(v.pos.x - x0, v.pos.z - z0).toFixed(1);
      try { if (CBZ.cityArmorActive && CBZ.cityArmorActive() && CBZ.cityExitArmor) CBZ.cityExitArmor(); } catch (e) {}
    }
  } catch (e) { r.err = errOf(e); }
  leaveCraft(); calm(); step(5);
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : "On the stands: " + (r.onStands || 0) + " machines." + (r.took ? (r.entered ? " Got into a " + r.took + " and drove it " + r.moved + " m." : " Could not get into the " + r.took + ".") : "");
}
return done(at);`,
    },
    {
      id: "arena-car-parks", kind: "layout", label: "Ironjaw Arena's car parks, straight down",
      focus: "BEFORE: two big car parks either side of the arena, painted, with a handful of cars in the north one's first rows and the south one empty. AFTER: cars in both, fullest by the walks to the doors.",
      view: PLAY("arena-car-parks") + `
if (M.pass >= 2) {
  const n = carsIn(480, 800, -1250, -1040).length, so = carsIn(480, 800, -860, -650).length;
  let lots = null; try { const a = CBZ.carParks && CBZ.carParks.audit(); lots = a ? a.filled.filter((f) => /^ironjaw/.test(f[0])) : null; } catch (e) {}
  M.r = { north: n, south: so, filler: lots };
  M.note = "Cars in the north car park: " + n + "; in the south car park: " + so + ".";
}
return done(Object.assign(H.top(640, -950, 420), { stand: [640, 1, -950], steps: 180, settleMs: 4000, again: true }));`,
    },
    {
      id: "docks-stacks-air", kind: "fake3d", label: "Kingsport container yard from above the gate road",
      focus: "BEFORE: the stacks are flat-coloured cuboids. AFTER: ISO containers: corrugated walls, corner posts and castings, the door ends with their lock rods, some 20 ft boxes among the 40s.",
      view: `return Object.assign(H.air(-3000, 4560, 38, -3000, 4650), { stand: [-3000, 1, 4620], steps: 120, settleMs: 3000, data: { stacks: CBZ._kingsportStacks || null, rail: CBZ._kingsportRail || null } });`,
    },
    {
      id: "docks-stacks-eye", kind: "fake3d", label: "Between the container stacks at eye level",
      focus: "BEFORE: smooth coloured blocks with nothing on them. AFTER: corrugated steel boxes with their frames, door ends, rods and handles.",
      view: `return { pos: [-2991.5, 1.7, 4609.2], look: [-3013, 2.6, 4619], fov: 62, stand: [-2992, 0.5, 4608], steps: 120, settleMs: 2500 };`,
    },
    {
      id: "speedway-site", kind: "layout", label: "Diamond Speedway's site, straight down",
      focus: "BEFORE: the site's edge ran 10 m off the bowl on the south side, so every car park was north of it, by the access road. AFTER: the site runs down to the county road, and a south car park with its own gate lane off that road fills it.",
      view: `return H.top(890, -335, 640);`,
    },
    {
      id: "speedway-south", kind: "layout", label: "The speedway from the county road to its south",
      focus: "BEFORE: open country between the road and the bowl, no way in from this side. AFTER: a gate lane off the road into a south car park in the same aisles as the north ones, lit, fenced, with cars in it.",
      view: PLAY("speedway-south") + `
if (M.pass >= 2) {
  const n = carsIn(676, 1104, -245, -112).length, parks = CBZ.speedwayParks ? CBZ.speedwayParks() : null;
  M.r = { southLotCars: n, parks: parks };
  M.note = parks && parks.southBays ? "The south car park: " + parks.southBays + " bays, " + n + " cars standing in them." : "No car park on this side of the bowl.";
}
return done(Object.assign(H.air(890, -40, 110, 890, -230), { stand: [890, 1, -170], steps: 180, settleMs: 4000, again: true }));`,
    },
    {
      id: "fort-fire-engine", kind: "play", label: "Fort Brandt: getting in a fire engine and driving it out",
      focus: "BEFORE: the two engines in the crash-rescue bays were models: you could not get in. AFTER: they are real vehicles; the page's check got in one and drove it out of its bay onto the apron.",
      view: FB + PLAY("fort-fire-engine") + `
const at = { pos: L(50, 16, 92), look: L(22, 2, 50), fov: 58, showPlayer: true };
if (M.pass === 1) return Object.assign({}, at, { stand: L(22, 0.3, 62), steps: 60, again: true });
if (M.pass === 2) {
  const r = {}, P = CBZ.player;
  try {
    const eng = (CBZ.cityCars || []).filter((c) => c && !c.dead && c.pos && c.model && /Fire Engine/.test(c.model.name) && Math.hypot(c.pos.x - C.x - 22, c.pos.z - C.z - 38) < 40);
    r.engines = eng.length;
    if (eng.length) {
      const car = eng[0], x0 = car.pos.x, z0 = car.pos.z;
      P.pos.set(car.pos.x + 2.6, 0.3, car.pos.z); step(5);
      let ok = false; try { ok = CBZ.cityEnterVehicle(car, { instant: true }) !== false; } catch (e) {}
      calm();
      r.entered = !!(ok && P.driving);
      if (r.entered) { K.w = true; step(100); K.w = false; step(40); }
      r.moved = +Math.hypot(car.pos.x - x0, car.pos.z - z0).toFixed(1);
    }
  } catch (e) { r.err = errOf(e); }
  leaveCraft(); calm(); step(10);
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : !r.engines ? "No fire engine in the bays that a player can get into."
    : r.entered ? "Got into one of the " + r.engines + " fire engines and drove it " + r.moved + " m out of its bay." : "There are " + r.engines + " fire engines, but the check could not get into one.";
}
return done(at);`,
    },
    {
      id: "docks-rail-air", kind: "layout", label: "Kingsport: the rail branch and the yard by the docks",
      focus: "BEFORE: the main line passed 880 m north of the container terminal and nothing left it. AFTER: a branch leaves the main line, crosses the street at a level crossing and runs down beside the arterial into a three-track yard across the Dock Road from the terminal gate, with container wagons on it.",
      view: `return Object.assign(H.air(-2590, 4720, 210, -2860, 4300), { stand: [-2800, 1, 4560], steps: 150, settleMs: 4000, far: 4000 });`,
    },
    {
      id: "docks-rail-eye", kind: "fake3d", label: "Kingsport's rail yard: container wagons at the Dock Road",
      focus: "BEFORE: grass between the Dock Road and the fields. AFTER: the yard: ballast, sleepers and rails, strings of intermodal flat cars carrying 40 ft and 20 ft boxes, a reach stacker working them, buffer stops and light masts.",
      view: `return { pos: [-2902, 2.4, 4584.5], look: [-2985, 2.2, 4573], fov: 62, stand: [-2902, 0.5, 4588], steps: 150, settleMs: 3000 };`,
    },
    {
      id: "marina-slipway-air", kind: "layout", label: "The marina's north shore: the public slipway",
      focus: "BEFORE: a hundred berths and no way to put a trailered boat in the water: sand between the street and the sea. AFTER: a hard standing off the street with car-and-trailer bays, a concrete ramp at 1 in 8 down into the water between two low walls, a jetty on piles beside it, a sign.",
      view: SLIP + `return Object.assign(H.air(X + 45, Z - 50, 38, X, Z - 2), { stand: [X, 1, Z - 10], steps: 90, settleMs: 2500 });`,
    },
    {
      id: "marina-slipway-eye", kind: "layout", label: "Down the slipway from its head, a man standing on it",
      focus: "BEFORE: the beach, and the sea off it. AFTER: the ramp, grooved across for grip, running down between its walls into the water, the jetty beside it; the man was put on the ramp near the water's edge and stands on its concrete.",
      view: SLIP + PLAY("marina-slipway-eye") + `
if (M.pass >= 2) {
  const P = CBZ.player, swim = !!(P.swimming || (CBZ.citySwimming && (typeof CBZ.citySwimming === "function" ? CBZ.citySwimming() : CBZ.citySwimming)));
  const r = { slipway: w || null, scan: (s && s.slipwayScan) || null, standY: +P.pos.y.toFixed(2), swimming: swim };
  if (w) { r.floor = []; for (let z = w.ramp[0] - 2; z <= w.ramp[1]; z += 3) { const f = CBZ.floorAt ? CBZ.floorAt(X, z, 5) : null; r.floor.push([Math.round(z - Z), f == null ? null : +f.toFixed(2), CBZ.cityWaterAt && CBZ.cityWaterAt(X, z) ? 1 : 0]); } }
  M.r = r;
  M.note = w ? "The ramp runs " + Math.round(Math.abs(w.ramp[1] - w.ramp[0])) + " m down into the water; the man put on it at the water's edge stands " + r.standY.toFixed(2) + " m up" + (swim ? ", swimming." : ", on its concrete.")
    : "No slipway here: the man stands " + r.standY.toFixed(2) + " m up" + (swim ? ", swimming." : ", on the beach.");
}
return done({ pos: [X - 3.2, 2.4, Z - 12], look: [X + 0.6, -0.2, Z + 6], fov: 62, stand: [X - 0.8, 0.5, Z - 0.5], steps: 60, settleMs: 1500, showPlayer: true, again: true });`,
    },
    {
      id: "hlr-hangar", kind: "layout", label: "Halloran Field: inside the big maintenance hangar",
      focus: "BEFORE: a 90 by 66 m hangar with nothing on its floor but one work stand and two jacks standing under nothing. AFTER: an airliner in for maintenance, nose to the doors, the work stand at its forward fuselage and the jacks under its wings and nose.",
      view: AP("halloran") + `let n = 0; CBZ.scene.traverse((o) => { if (o.userData && o.userData.inHangar) n++; });
return { pos: W(30, 195, 7), look: W(-5, 160, 2), fov: 66, stand: W(5, 175, 0.3), steps: 150, settleMs: 3000, again: true, data: { hangarAirframes: n } };`,
    },
    {
      id: "hlr-cargo", kind: "layout", label: "Halloran Field: inside the cargo shed",
      focus: "BEFORE: a steel shell with the field's grass for a floor and nothing in it. AFTER: a slab floor: pallet racking with cartons, drums and wrapped loads, roller-deck build-up stations with containers and netted pallets at the airside doors, a weighing platform, forklifts and a tug, portal frames and lamps overhead.",
      view: AP("halloran") + `return { pos: W(-190, 179, 6), look: W(-235, 179, 1), fov: 66, stand: W(-215, 179, 0.3), steps: 120, settleMs: 2000, again: true };`,
    },
    {
      id: "hlr-hangar-arch", kind: "layout", label: "Halloran Field: inside an arch hangar",
      focus: "BEFORE: an empty floor with a work stand and two jacks under nothing. AFTER: a business jet in for maintenance, the stand at its engine and the jacks at its jacking points.",
      view: AP("halloran") + `return { pos: W(-80, 156, 3.5), look: W(-80, 195, 2), fov: 66, stand: W(-80, 175, 0.3), steps: 120, settleMs: 2000, again: true };`,
    },
    {
      id: "chr-hangar", kind: "layout", label: "Cape Harbor Regional: inside its hangar",
      focus: "BEFORE: an empty floor with a work stand and two jacks under nothing. AFTER: a turboprop airliner in for maintenance with the stand and jacks set round it.",
      view: AP("capeharbor-air") + `return { pos: W(-258, 140, 3.5), look: W(-258, 175, 2), fov: 66, stand: W(-258, 162, 0.3), steps: 150, settleMs: 4000, again: true };`,
    },
    {
      id: "hlr-cargo-dock", kind: "layout", label: "Halloran Field: the cargo shed's truck docks from inside",
      focus: "BEFORE: grass inside the dock doors. AFTER: a dock-height platform behind the dock doors with a leveller at each, a guard rail and a ramp down to the floor, and the glazed cargo office with its counter hatch.",
      view: AP("halloran") + `return { pos: W(-243, 167, 6.5), look: W(-203, 194, 1.0), fov: 64, stand: W(-215, 179, 0.3), steps: 90, settleMs: 1500, again: true };`,
    },
    {
      id: "hlr-fuel-stand", kind: "layout", label: "Halloran Field: the fuel farm's loading stand",
      focus: "BEFORE: a lid on four posts with two tubes hanging from it, on grass. AFTER: a loading island under the canopy with a bottom-loading arm for each bay, meter cabinets and emergency stops, on a concrete apron, and a fuel tanker drawn up at it.",
      view: AP("halloran") + `return { pos: W(-262, 158, 3.0), look: W(-273, 176, 1.4), fov: 62, stand: W(-262, 158, 0.3), steps: 90, settleMs: 1500, again: true, data: { tankers: CBZ.airportTankers ? CBZ.airportTankers() : null } };`,
    },
    {
      id: "race-driven", kind: "play", label: "Diamond Speedway: a race driven to the flag in No. 17",
      focus: "Not checked before: nobody had driven a race. The check sat in No. 17 on the grid, the lights went green and it raced five laps on the game's own pedals (an AI thumb on them) to the chequered flag; here No. 17 just after the flag, the field round it.",
      view: PLAY("race-driven") + `
const P = CBZ.player, RA = CBZ.speedwayRaceAudit;
if (M.pass === 1) { leaveCraft(); const gt = CBZ.speedwayGate ? CBZ.speedwayGate() : { x: 890, z: -470 }; return { pos: [gt.x, 60, gt.z - 80], look: [890, 0, -338], stand: [gt.x, 0.3, gt.z], steps: 240, again: true }; }
if (M.pass === 2) {
  const r = {};
  try {
    for (let i = 0; i < 30 && !(RA && RA() && RA().built); i++) step(10);
    r.built = !!(RA && RA() && RA().built);
    if (r.built) {
      CBZ.speedwayRace.seatOnGrid();
      for (let i = 0; i < 40 && !P.driving; i++) step(5);
      const car = P._vehicle, S = CBZ.speedwayRace.F.ses;
      r.seated = !!(car && car._raceCar); r.car = car && car.model ? car.model.name : null;
      if (r.seated && S) {
        // an AI thumb on the game's own pedals: race_ai drives No. 17 through
        // the same helm the keys and the touch pedals reach
        let thumb = null; const orig = car._raceHelm;
        car._raceHelm = function (cr, thr, steer, hb, dt) {
          const e = cr._raceEntry; let t2 = 0, s2 = 0;
          if (S.phase === "race" && e) {
            if (!thumb || thumb._car !== e.car) { thumb = CBZ.race.ai.create(e.car, { skill: 0.95, aggression: 0.3, seed: 77 }); thumb._car = e.car; }
            const inp = thumb.drive(e.car, S.entries.map((x) => x.car), dt);
            t2 = (inp.throttle || 0) - (inp.brake || 0); s2 = Math.max(-1, Math.min(1, (inp.steer || 0) * 1.4));
          }
          return orig.call(this, cr, t2, s2, false, dt);
        };
        const paid = [], add0 = CBZ.city && CBZ.city.addCash;
        if (add0) CBZ.city.addCash = function (n) { paid.push(n); return add0.apply(this, arguments); };
        try {
          const phases = []; let maxMph = 0, n = 0;
          for (let i = 0; i < 30 * 240 && S.phase !== "done" && P.driving; i++) {
            CBZ.stepSim(1 / 30); n++;
            if (phases[phases.length - 1] !== S.phase) phases.push(S.phase);
            if (CBZ.speedMph) maxMph = Math.max(maxMph, CBZ.speedMph(car.v || 0));
          }
          r.phases = phases; r.phase = S.phase; r.simSeconds = Math.round(n / 30); r.maxMph = Math.round(maxMph);
          r.laps = S.laps; r.of = S.entries.length; r.place = S.me ? S.me.place : null;
          r.finishT = S.me && S.me.finishT ? +S.me.finishT.toFixed(1) : null; r.paid = paid;
          step(45);
          M.car = { x: car.pos.x, y: car.pos.y, z: car.pos.z, h: car.heading };
        } finally { car._raceHelm = orig; if (add0) CBZ.city.addCash = add0; }
      }
    }
  } catch (e) { r.err = errOf(e); }
  leaveCraft(); calm(); step(3);
  M.r = r;
  const ord = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
  const mins = (t) => Math.floor(t / 60) + " min " + Math.round(t % 60) + " s";
  const purse = (r.paid || []).reduce((a, b) => a + (+b || 0), 0);
  M.note = r.err ? "The check failed: " + r.err
    : !r.built ? "The race field was never built."
    : !r.seated ? "The check could not sit in No. 17 on the grid."
    : r.finishT ? "No. 17 raced " + r.laps + " laps to the chequered flag in " + mins(r.finishT) + ": " + ord(r.place) + " of " + r.of + ", top speed " + r.maxMph + " mph" + (purse ? ", a purse of $" + purse.toLocaleString("en-US") : "") + "."
    : "The race did not reach the flag: it stopped at '" + r.phase + "' after " + r.simSeconds + " s.";
}
const c = M.car;
if (!c) return done({ pos: [890, 60, -560], look: [890, 0, -338], fov: 55 });
return done({ pos: [c.x - Math.sin(c.h) * 11, c.y + 3.6, c.z - Math.cos(c.h) * 11], look: [c.x + Math.sin(c.h) * 14, c.y + 0.8, c.z + Math.cos(c.h) * 14], fov: 60, showPlayer: true });`,
    },
    {
      id: "hlr-fuel", kind: "layout", label: "Halloran Field: the fuel farm",
      focus: "BEFORE: tanks on grass in their bund, three pipes lying across the grass from the middle of a tank, a dark box for a pump house. AFTER: a sealed bund floor, each tank piped through a valve to a manifold on sleepers, a block pump house with a steel door and louvres, the line on a low rack to the loading stand.",
      view: AP("halloran") + `return { pos: W(-280, 130, 45), look: W(-320, 177, 0), fov: 55, stand: W(-320, 150, 0.3), steps: 120, settleMs: 2000, again: true };`,
    },
    {
      id: "jet-flight", kind: "play", label: "Halloran Field: the private jet taken off, gear up",
      focus: "Not checked before: nobody had flown the rebuilt private jet or raised its gear. The check took a parked jet the way a hijack ends, lined it up on the runway, took off on the flight model and climbed past 45 m: the gear has come up into its wells.",
      view: PLAY("jet-flight") + `
const P = CBZ.player, ap = CBZ.airportById && CBZ.airportById("halloran");
const AX = ap ? ap.x : -525, AZ = ap ? ap.z : -220;
if (M.pass === 1) { leaveCraft(); return { pos: [AX, 120, AZ + 200], look: [AX, 0, AZ], stand: [AX, 0.3, AZ + 120], steps: 120, again: true }; }
if (M.pass === 2) {
  const r = {};
  try {
    const recs = []; if (CBZ.cityCivilAircraftEnumTargets) CBZ.cityCivilAircraftEnumTargets((x) => { recs.push(x); });
    const jet = recs.find((x) => x.flightKind === "privatejet" && x.pos && Math.hypot(x.pos.x - AX, x.pos.z - AZ) < 900);
    r.found = !!jet;
    if (jet && CBZ.citySpawnFlyableFromProp) {
      CBZ.citySpawnFlyableFromProp(jet); calm(); step(10);
      const cr = P._aircraft; r.flying = !!cr;
      if (cr) {
        r.airClass = cr.airClass || null;
        // lined up 470 m west of the field's middle, heading east down the runway
        cr.pos.x = AX - 470; cr.pos.z = AZ; cr.heading = Math.PI / 2; cr.vx = cr.vz = cr.vy = 0; cr.speed = 0; cr.airspeed = 0; cr.thr = 0;
        step(10);
        const y0 = cr.pos.y, x0 = cr.pos.x, trace = []; let rot = false;
        K[" "] = true;
        for (let i = 0; i < 30 * 60; i++) {
          CBZ.stepSim(1 / 30);
          const as = cr.airspeed != null ? cr.airspeed : cr.speed;
          if (!rot && as > 40) { K.s = true; rot = true; r.rotateAtRun = Math.round(cr.pos.x - x0); }
          if (rot && cr.pos.y - y0 > 50) K.s = false;
          if (i % 60 === 0) trace.push([Math.round(i / 30), Math.round(as || 0), Math.round(cr.pos.y - y0), cr._afs ? cr._afs.gear : null]);
          if (cr.pos.y - y0 > 75 && cr._afs && cr._afs.gear === 0) break;
        }
        keysUp();
        r.trace = trace; r.agl = Math.round(cr.pos.y - y0); r.speed = Math.round(cr.airspeed || cr.speed || 0); r.gear = cr._afs ? cr._afs.gear : null;
        const rig = CBZ.airframes && CBZ.airframes.rig ? CBZ.airframes.rig(cr.group) : null;
        if (rig) r.gearLegs = rig.gear.map((o) => [+o.rotation.x.toFixed(2), +o.rotation.z.toFixed(2)]);
        M.craft = { x: cr.pos.x, y: cr.pos.y, z: cr.pos.z, h: cr.heading };
      }
    }
  } catch (e) { r.err = errOf(e); }
  keysUp(); calm();
  M.r = r;
  const gear = r.gear === 0 ? "the gear up in its wells" : r.gear === 1 ? "the gear still down" : "the gear part way up";
  M.note = r.err ? "The check failed: " + r.err
    : !r.found ? "No private jet parked at the field."
    : !r.flying ? "The check could not take the jet."
    : r.rotateAtRun == null ? "The jet never reached flying speed (" + r.speed + " m/s)."
    : "Rotated after a " + r.rotateAtRun + " m run; now " + r.agl + " m up at " + r.speed + " m/s, " + gear + ".";
}
const c = M.craft;
if (!c) return done({ pos: [AX, 120, AZ + 200], look: [AX, 0, AZ], fov: 55 });
const fx = Math.sin(c.h), fz = Math.cos(c.h);
return done({ pos: [c.x - fz * 16 - fx * 6, c.y - 3.5, c.z + fx * 16 - fz * 6], look: [c.x + fx * 1.5, c.y, c.z + fz * 1.5], fov: 50, showPlayer: true });`,
    },
    {
      id: "heli-flight", kind: "play", label: "The helicopter flown off the penthouse pad",
      focus: "Not checked before: nobody had flown a helicopter since its cockpit was rebuilt. The check boarded the owner's helicopter on the penthouse pad the way the game does, lifted off on the collective, flew forward on the cyclic and turned on the pedals; here it is in the air.",
      view: PLAY("heli-flight") + `
const P = CBZ.player;
if (M.pass === 1) {
  leaveCraft(); step(5);
  CBZ.game.cityOwnsHeli = true; if (CBZ.cityPlayerAircraftRefresh) CBZ.cityPlayerAircraftRefresh();
  const T = CBZ.cityMegaTower ? CBZ.cityMegaTower() : null, pad = T && T.helipad;
  M.pad = pad ? { x: pad.x, y: pad.y || 0, z: pad.z } : null;
  if (!M.pad) return { pos: [0, 200, -400], look: [0, 0, -700], fov: 55, again: true };
  const d = M.pad;
  return { pos: [d.x + 30, d.y + 25, d.z + 30], look: [d.x, d.y, d.z], stand: [d.x + 3.2, d.y + 0.3, d.z], steps: 30, again: true };
}
if (M.pass === 2) {
  const d = M.pad, r = { pad: !!d };
  try {
    if (d) {
      if (CBZ.cityPlayerAircraftRefresh) CBZ.cityPlayerAircraftRefresh();
      P.pos.set(d.x + 3.2, d.y + 0.3, d.z); step(5);
      r.boarded = CBZ.cityAircraftBoardNearest ? !!CBZ.cityAircraftBoardNearest() : null;
      for (let i = 0; i < 60 && !P._aircraft; i++) step(3);
      const cr = P._aircraft; r.flying = !!cr;
      if (cr) {
        r.kind = cr.kind || null;
        const y0 = cr.pos.y;
        K[" "] = true; step(120); K[" "] = false;
        r.climbed = +(cr.pos.y - y0).toFixed(1);
        K.w = true; step(120); K.w = false;
        r.speed = +Math.hypot(cr.vx || 0, cr.vz || 0).toFixed(1);
        const h0 = cr.heading; K.q = true; step(45); K.q = false;
        r.pedalTurnDeg = +((cr.heading - h0) * 180 / Math.PI).toFixed(1);
        M.craft = { x: cr.pos.x, y: cr.pos.y, z: cr.pos.z, h: cr.heading };
      }
    }
  } catch (e) { r.err = errOf(e); }
  keysUp(); calm();
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : !r.pad ? "No helicopter pad on the penthouse tower."
    : !r.flying ? "The check could not board the helicopter."
    : "Lifted " + r.climbed + " m on the collective, flew forward at " + r.speed + " m/s on the cyclic, turned " + Math.abs(r.pedalTurnDeg) + " degrees on the pedals.";
}
const c = M.craft, pd = M.pad;
if (!c) return done(pd ? { pos: [pd.x + 30, pd.y + 25, pd.z + 30], look: [pd.x, pd.y, pd.z], fov: 55 } : { pos: [0, 200, -400], look: [0, 0, -700], fov: 55 });
const fx = Math.sin(c.h), fz = Math.cos(c.h);
return done({ pos: [c.x - fz * 14 - fx * 4, c.y + 2.5, c.z + fx * 14 - fz * 4], look: [c.x, c.y, c.z], fov: 55, showPlayer: true });`,
    },
    {
      id: "airliner-board", kind: "play", label: "Halloran Field: boarding an airliner",
      focus: "Not checked before: nobody had boarded the rebuilt airliner. The check walked up to a parked airliner's door, took the Board row the game offers there, and stepped aboard; here he stands inside by the door, the cabin running aft.",
      view: PLAY("airliner-board") + `
const P = CBZ.player, hlr = CBZ.airportById && CBZ.airportById("halloran");
if (M.pass === 1) {
  leaveCraft(); step(5);
  const recs = []; if (CBZ.cityCivilAircraftEnumTargets) CBZ.cityCivilAircraftEnumTargets((x) => { recs.push(x); });
  const rec = recs.find((x) => x.flightKind === "airliner" && x.group && x.group.userData.cabin && x.pos && (!hlr || Math.hypot(x.pos.x - hlr.x, x.pos.z - hlr.z) < 900));
  M.rec = rec || null;
  if (!rec) return { pos: [-525, 80, -120], look: [-525, 0, -220], fov: 55, again: true };
  const cab = rec.group.userData.cabin; rec.group.updateMatrixWorld(true);
  const d = new THREE.Vector3(cab.doorX || 0, 0, cab.doorZ || 0).applyMatrix4(rec.group.matrixWorld);
  M.door = { x: d.x, z: d.z };
  return { pos: [d.x + 8, 6, d.z + 8], look: [d.x, 3, d.z], stand: [d.x, 0.3, d.z], steps: 40, again: true };
}
if (M.pass === 2) {
  const rec = M.rec, r = { found: !!rec };
  try {
    if (rec) {
      if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(rec.pos.x - P.pos.x), -(rec.pos.z - P.pos.z));
      step(20);
      r.rows = CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : null;
      const bd = (r.rows || []).find((x) => /board/i.test(x.label || ""));
      if (bd) { window.dispatchEvent(new KeyboardEvent("keydown", { key: bd.key })); window.dispatchEvent(new KeyboardEvent("keyup", { key: bd.key })); step(45); }
      r.boardRow = bd ? bd.label : null;
      r.aboard = CBZ.cityCabinAboard ? !!CBZ.cityCabinAboard(rec) : null;
      r.at = [+P.pos.x.toFixed(1), +P.pos.y.toFixed(2), +P.pos.z.toFixed(1)];
      r.rowsAboard = CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : null;
    }
  } catch (e) { r.err = errOf(e); }
  calm();
  // every lot in the city, by kind and name: the report compares the two builds' lists
  try { const A = CBZ.city.arena, kinds = {}, names = []; for (const l of A.lots) { if (!l) continue; kinds[l.kind] = (kinds[l.kind] || 0) + 1; if (l.building) names.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz)); } r.lots = { lots: A.lots.length, kinds: kinds, names: names.sort() }; } catch (e) { r.lotsErr = errOf(e); }
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : !r.found ? "No airliner parked at the field with a cabin."
    : !r.boardRow ? "At the door the game offered no Board row."
    : "At the door the game offered '" + r.boardRow + "'; taken, he is " + (r.aboard ? "aboard, standing in the cabin." : "not aboard.");
}
const rec = M.rec;
if (!rec) return done({ pos: [-525, 80, -120], look: [-525, 0, -220], fov: 55 });
const g = rec.group; g.updateMatrixWorld(true);
const cab = g.userData.cabin || {};
const o = new THREE.Vector3(0, 0, 0).applyMatrix4(g.matrixWorld), nv = new THREE.Vector3(1, 0, 0).applyMatrix4(g.matrixWorld).sub(o); nv.y = 0; nv.normalize();
const fy = (g.position.y || 0) + (cab.floorTop || 0), p0 = P.pos;
if (!(M.r && M.r.aboard)) { const d = M.door || { x: p0.x, z: p0.z }; return done({ pos: [d.x + 9, 5, d.z + 9], look: [d.x, 3, d.z], fov: 58, showPlayer: true }); }
return done({ pos: [p0.x + nv.x * 2.4, fy + 1.7, p0.z + nv.z * 2.4], look: [p0.x - nv.x * 10, fy + 1.0, p0.z - nv.z * 10], fov: 72, near: 0.05, showPlayer: true });`,
    },
  ],
});
