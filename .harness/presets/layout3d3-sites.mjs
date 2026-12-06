/* layout3d3-sites — the third wave's `sites` lane: what the second wave left
   open at the big sites (the speedway, the docks and the marina, the arena,
   Fort Brandt, the airports and their aircraft).

   Fort Brandt's views find the base from CBZ._militaryBase (centre fixed) in
   the base plan's own metres (world/basekit.js: +z toward the airfield). The
   airports' from CBZ.airportById(id).toWorldL. The rest are fixed world
   coordinates both trees share. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const FB = `const B = CBZ._militaryBase; const C = B ? B.center : { x: -3160, z: -2350 };
const L = (x, y, z) => [C.x + x, y, C.z + z];
const down = (x, z, h, clip, o) => Object.assign({ pos: [C.x + x, h, C.z + z + h * 0.18], look: [C.x + x, 0, C.z + z], up: [0, 0, -1], fov: 50, clipY: clip, stand: L(x, 0.3, z + 30), steps: 90, settleMs: 3000, again: true }, o || {});
`;
const AP = (id) => `const ap = CBZ.airportById && CBZ.airportById("${id}"); if (!ap || !ap.toWorldL) throw new Error("no airport ${id}");
const W = (lx, lz, y) => { const w = ap.toWorldL(lx, lz); return [w.x, (ap.y || 0) + y, w.z]; };
`;
const AFS = `const AF = CBZ.airframes; if (!AF) throw new Error("no airframes");
const K = window.__ckp || (window.__ckp = {}); const O = [420, 430, -1650];
const get = (id, type, opts, dx) => { let g = K[id]; if (!g || !g.parent) { g = AF.build(type, opts || {}); g.position.set(O[0] + dx, O[1], O[2]); CBZ.scene.add(g); g.updateMatrixWorld(true); K[id] = g; } return g; };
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
      focus: "BEFORE: a cabinet of drawers and a counter with nothing over them (the second wave's page never showed it). AFTER: the galley's upper unit follows the hull: a microwave behind its glass door and a locker, a light under it, a fiddle rail on the counter and a waste flap in the cabinet.",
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
      view: FB + `return { pos: L(-38, 32, -60), look: L(-36, 0, -114), fov: 60, stand: L(-36, 0.3, -100), steps: 120, settleMs: 3000, again: true };`,
    },
    {
      id: "fort-motor-pool", kind: "play", label: "Fort Brandt: the motor pool and the apron with their machines",
      focus: "Checked in play: the second wave's photo of this ground was taken before the base's fleet had loaded, so it showed empty stands. The fleet loads as you come near: tanks, carriers, utility vehicles and trucks stand in their ranks, and the check got into one and drove it.",
      view: FB + `return { pos: L(150, 60, 50), look: L(120, 0, -60), fov: 60, stand: L(140, 0.3, -40), steps: 240, settleMs: 6000, again: true };`,
    },
    {
      id: "arena-car-parks", kind: "layout", label: "Ironjaw Arena's car parks, straight down",
      focus: "BEFORE: two big car parks either side of the arena, painted, with a handful of cars in the north one's first rows and the south one empty. AFTER: cars in both, fullest by the walks to the doors.",
      view: `return Object.assign(H.top(640, -950, 420), { stand: [640, 1, -950], steps: 150, settleMs: 4000 });`,
    },
    {
      id: "docks-stacks-air", kind: "fake3d", label: "Kingsport container yard from above the gate road",
      focus: "BEFORE: the stacks are flat-coloured cuboids. AFTER: ISO containers: corrugated walls, corner posts and castings, the door ends with their lock rods, some 20 ft boxes among the 40s.",
      view: `return Object.assign(H.air(-3000, 4560, 38, -3000, 4650), { stand: [-3000, 1, 4620], steps: 120, settleMs: 3000 });`,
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
      view: `return Object.assign(H.air(890, -40, 110, 890, -230), { stand: [890, 1, -170], steps: 150, settleMs: 4000 });`,
    },
    {
      id: "fort-fire-engine", kind: "play", label: "Fort Brandt: getting in a fire engine and driving it out",
      focus: "BEFORE: the two engines in the crash-rescue bays were models: you could not get in. AFTER: they are real vehicles; the page's check got in one and drove it out of its bay onto the apron.",
      view: FB + `if (!window.__fbFire) { window.__fbFire = 1; return { pos: L(50, 16, 92), look: L(22, 2, 50), fov: 58, stand: L(22, 0.3, 62), steps: 60, again: true }; }
if (window.__fbFire === 1) {
  window.__fbFire = 2;
  const eng = (CBZ.cityCars || []).filter((c) => c && c.model && /Fire Engine/.test(c.model.name) && Math.hypot(c.pos.x - C.x - 22, c.pos.z - C.z - 38) < 40);
  if (eng.length) {
    const car = eng[0], P = CBZ.player, K = CBZ.keys || (CBZ.keys = {});
    P.pos.set(car.pos.x + 2.6, 0.3, car.pos.z);
    for (let i = 0; i < 5; i++) CBZ.stepSim(1 / 30);
    let ok = false; try { ok = CBZ.cityEnterVehicle(car, { instant: true }) !== false; } catch (e) {}
    if (ok && P.driving) { K.w = true; for (let i = 0; i < 100; i++) CBZ.stepSim(1 / 30); K.w = false; for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30); try { CBZ.cityExitVehicle(); } catch (e) {} for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30); }
  }
}
return { pos: L(50, 16, 92), look: L(22, 2, 50), fov: 58, showPlayer: true };`,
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
      view: `const s = CBZ.cityMarina && CBZ.cityMarina.site(), w = s && s.slipway; const X = w ? w.x : 362, Z = w ? w.zs : -510;
return Object.assign(H.air(X + 45, Z - 50, 38, X, Z - 2), { stand: [X, 1, Z - 10], steps: 90, settleMs: 2500 });`,
    },
    {
      id: "marina-slipway-eye", kind: "layout", label: "Down the slipway from its head, a man standing on it",
      focus: "BEFORE: the beach, and the sea off it. AFTER: the ramp, grooved across for grip, running down between its walls into the water, the jetty beside it; the man was put on the ramp near the water's edge and stands on its concrete.",
      view: `const s = CBZ.cityMarina && CBZ.cityMarina.site(), w = s && s.slipway; const X = w ? w.x : 362, Z = w ? w.zs : -510;
return { pos: [X - 3.2, 2.4, Z - 12], look: [X + 0.6, -0.2, Z + 6], fov: 62, stand: [X - 0.8, 0.5, Z - 0.5], steps: 60, settleMs: 1500, showPlayer: true };`,
    },
    {
      id: "marina-close", kind: "layout", label: "The marina's landward end from above",
      focus: "survey",
      view: `const s = CBZ.cityMarina && CBZ.cityMarina.site(); return s ? H.top(s.QX - 40, s.BZ - 10, 230) : H.top(203, -450, 230);`,
    },
    {
      id: "hlr-hangar", kind: "layout", label: "Halloran Field: inside the big maintenance hangar",
      focus: "BEFORE: a 90 by 66 m hangar with nothing on its floor but one work stand and two jacks standing under nothing. AFTER: an airliner in for maintenance, nose to the doors, the work stand at its forward fuselage and the jacks under its wings and nose.",
      view: AP("halloran") + `return { pos: W(30, 195, 7), look: W(-5, 160, 2), fov: 66, stand: W(5, 175, 0.3), steps: 150, settleMs: 3000, again: true };`,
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
      view: AP("halloran") + `return { pos: W(-200, 171, 3.2), look: W(-235, 192, 1.0), fov: 66, stand: W(-215, 179, 0.3), steps: 90, settleMs: 1500, again: true };`,
    },
    {
      id: "hlr-fuel-stand", kind: "layout", label: "Halloran Field: the fuel farm's loading stand",
      focus: "BEFORE: a lid on four posts with two tubes hanging from it, on grass. AFTER: a loading island under the canopy with a bottom-loading arm for each bay, meter cabinets and emergency stops, on a concrete apron, and a fuel tanker drawn up at it.",
      view: AP("halloran") + `return { pos: W(-262, 158, 3.0), look: W(-273, 176, 1.4), fov: 62, stand: W(-262, 158, 0.3), steps: 90, settleMs: 1500, again: true };`,
    },
    {
      id: "race-driven", kind: "play", label: "Diamond Speedway: a race driven from No. 17",
      focus: "Not checked before: nobody had driven a race. The check sat in No. 17 on the grid, the lights went green and it raced on the game's own pedals (an AI thumb on them); here the pack 25 s in, from behind the car.",
      view: `const P = CBZ.player, RA = CBZ.speedwayRaceAudit;
if (!window.__race) { window.__race = 1; const gt = CBZ.speedwayGate ? CBZ.speedwayGate() : { x: 890, z: -470 }; return { pos: [gt.x, 60, gt.z - 80], look: [890, 0, -338], stand: [gt.x, 0.3, gt.z], steps: 240, again: true }; }
if (window.__race === 1) {
  window.__race = 2;
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  for (let i = 0; i < 30 && !(RA && RA() && RA().built); i++) step(10);
  if (RA && RA() && RA().built) {
    CBZ.speedwayRace.seatOnGrid();
    for (let i = 0; i < 40 && !P.driving; i++) step(5);
    const car = P._vehicle, S = CBZ.speedwayRace.F.ses;
    if (car && car._raceCar && S) {
      let thumb = null; const orig = car._raceHelm;
      car._raceHelm = function (cr, thr, steer, hb, dt) { const e = cr._raceEntry; let t2 = 0, s2 = 0;
        if (S.phase === "race") { if (!thumb || thumb._car !== e.car) { thumb = CBZ.race.ai.create(e.car, { skill: 0.95, aggression: 0.3, seed: 77 }); thumb._car = e.car; }
          const inp = thumb.drive(e.car, S.entries.map((x) => x.car), dt); t2 = (inp.throttle || 0) - (inp.brake || 0); s2 = Math.max(-1, Math.min(1, (inp.steer || 0) * 1.4)); }
        return orig.call(this, cr, t2, s2, false, dt); };
      for (let i = 0; i < 30 * 25 && S.phase !== "done"; i++) CBZ.stepSim(1 / 30);
      window.__raceCar = { x: car.pos.x, y: car.pos.y, z: car.pos.z, h: car.heading, phase: S.phase };
      car._raceHelm = orig;
      try { CBZ.cityExitVehicle(); } catch (e) {}
      for (let i = 0; i < 3; i++) CBZ.stepSim(1 / 30);
    }
  }
}
const c = window.__raceCar;
if (!c) return { pos: [890, 60, -560], look: [890, 0, -338], fov: 55 };
return { pos: [c.x - Math.sin(c.h) * 11, c.y + 3.6, c.z - Math.cos(c.h) * 11], look: [c.x + Math.sin(c.h) * 14, c.y + 0.8, c.z + Math.cos(c.h) * 14], fov: 60, showPlayer: true };`,
    },
    {
      id: "hlr-fuel", kind: "layout", label: "Halloran Field: the fuel farm",
      focus: "BEFORE: tanks on grass in their bund, three pipes lying across the grass from the middle of a tank, a dark box for a pump house. AFTER: a sealed bund floor, each tank piped through a valve to a manifold on sleepers, a block pump house with a steel door and louvres, the line on a low rack to the loading stand.",
      view: AP("halloran") + `return { pos: W(-280, 130, 45), look: W(-320, 177, 0), fov: 55, stand: W(-320, 150, 0.3), steps: 120, settleMs: 2000, again: true };`,
    },
    {
      id: "jet-flight", kind: "play", label: "Halloran Field: the private jet taken off, gear up",
      focus: "Not checked before: nobody had flown the rebuilt private jet or raised its gear. The check took a parked jet the way a hijack ends, lined it up on the runway, took off on the flight model and climbed past 60 m: the gear is up in its wells.",
      view: `const P = CBZ.player, K = CBZ.keys || (CBZ.keys = {});
if (!window.__jf) {
  window.__jf = 1;
  const ap = CBZ.airportById && CBZ.airportById("halloran");
  return { pos: [ap ? ap.x : -525, 120, (ap ? ap.z : -220) + 200], look: [ap ? ap.x : -525, 0, ap ? ap.z : -220], stand: [ap ? ap.x : -525, 0.3, (ap ? ap.z : -220) + 120], steps: 120, again: true };
}
if (window.__jf === 1) {
  window.__jf = 2;
  const ap = CBZ.airportById && CBZ.airportById("halloran");
  const recs = []; if (CBZ.cityCivilAircraftEnumTargets) CBZ.cityCivilAircraftEnumTargets((r) => { recs.push(r); });
  const jet = recs.find((r) => r.flightKind === "privatejet" && (!ap || Math.hypot(r.pos.x - ap.x, r.pos.z - ap.z) < 900));
  if (jet && CBZ.citySpawnFlyableFromProp) {
    CBZ.citySpawnFlyableFromProp(jet);
    for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
    const cr = P._aircraft;
    if (cr) {
      cr.pos.x = (ap ? ap.x : -525) - 470; cr.pos.z = ap ? ap.z : -220; cr.heading = Math.PI / 2; cr.vx = cr.vz = cr.vy = 0; cr.speed = 0; cr.airspeed = 0; cr.thr = 0;
      for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
      const y0 = cr.pos.y; K[" "] = true; let rot = false;
      for (let i = 0; i < 30 * 60; i++) { CBZ.stepSim(1 / 30); const as = cr.airspeed != null ? cr.airspeed : cr.speed; if (!rot && as > 70) { K.s = true; rot = true; } if (rot && cr.pos.y - y0 > 50) K.s = false; if (cr.pos.y - y0 > 75 && cr._afs && cr._afs.gear === 0) break; }
      K.s = false;
      window.__jfc = { x: cr.pos.x, y: cr.pos.y, z: cr.pos.z, h: cr.heading, up: cr._afs ? cr._afs.gear : null, agl: cr.pos.y - y0 };
    }
  }
}
const c = window.__jfc;
if (!c) return { pos: [-525, 120, -20], look: [-525, 0, -220], fov: 55 };
const fx = Math.sin(c.h), fz = Math.cos(c.h);
return { pos: [c.x - fz * 16 - fx * 6, c.y - 3.5, c.z + fx * 16 - fz * 6], look: [c.x + fx * 1.5, c.y, c.z + fz * 1.5], fov: 50, showPlayer: true };`,
    },
  ],
});
