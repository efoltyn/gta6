/* ============================================================
   city/carfluids.js — WHAT RUNS OUT OF A HIT CAR, AND WHAT COMES OF IT.

   A crash holes what stands behind the metal it folded (car._parts cool, fuel,
   oil: city/crashphys.js breakParts). From there it follows:
     water   steams and drips (city/enginebay.js draws it); the engine cooks
     oil     a black slick under it, a trail while it rolls: whoever drives over
             it slides, you, the police and the traffic
     fuel    a wet trail that burns (city/fuel_hazards.js: put a round or a
             spark to any of it and the fire runs along it to the car)
   and a fire has a cause, not a dice roll: sparks beside running petrol, oil on
   a cooking engine, a crushed battery. city/crashphys.js fluids() is the rule.

   Only cars that leak are on the list; each is looked at five times a second,
   and draws only what is near the camera. A city of whole cars costs one length
   test a frame.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const list = [], STEP = 0.2, NEAR2 = 90 * 90; let fuelMat = null;
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  const near = (p, r2) => { const c = CBZ.camera && CBZ.camera.position; if (!c) return false; const x = p.x - c.x, z = p.z - c.z; return x * x + z * z < r2; };
  const kind = (c) => (CBZ.engineBay && CBZ.engineBay.kindOf ? CBZ.engineBay.kindOf(c) : null);
  const spills = () => (CBZ.fuelHazards && CBZ.fuelHazards.puddles) || null;

  function add(car) {
    const P = car._parts; if (!P || !(P.cool || P.fuel || P.oil) || list.indexOf(car) >= 0) return;
    if (!car._fluid) { const f = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null; car._fluid = CBZ.crashPhys.newFluids(f ? f.litres : 40); car._fluid.t = 0; car._fluid.at = {}; }
    list.push(car);
  }
  // a puddle under a place on the car (z along it, x across), a string of them while it moves
  function spill(car, what, x, z, r) {
    const FH = CBZ.fuelHazards; if (!FH || !near(car.pos, NEAR2)) return;
    const h = car.heading || 0, s = Math.sin(h), c = Math.cos(h), wx = car.pos.x + c * x + s * z, wz = car.pos.z - s * x + c * z, A = car._fluid.at, a = A[what], v = Math.hypot(car.vx || 0, car.vz || 0);
    if (a && Math.hypot(a.x - wx, a.z - wz) < 1.1) { if (v < 1 && a.p && a.p.targetR < r * 1.9) a.p.targetR += 0.02; return; }
    // at speed the drops fall apart: fill in, so a fire can run the whole way
    const gap = a ? Math.hypot(a.x - wx, a.z - wz) : 0, n = gap > 2.1 && gap < 12 ? Math.min(5, Math.ceil(gap / 2.1)) : 1; let p = null;
    for (let i = 1; i <= n; i++) p = lay(FH, car, what, n > 1 ? a.x + (wx - a.x) * i / n : wx, n > 1 ? a.z + (wz - a.z) * i / n : wz, v, r) || p;
    A[what] = { x: wx, z: wz, p: p };
  }
  function lay(FH, car, what, wx, wz, v, r) {
    const p = FH.spawnOilPuddle(wx, wz, { y: car.pos.y, radius: v > 2 ? r * 0.55 : r, startR: 0.16, car: car, byPlayer: !!car._burnByPlayer });
    if (p && p.slick == null) {
      p.slick = what;
      if (what === "fuel" && p.mesh) { if (!fuelMat) { fuelMat = p.mesh.material.clone(); fuelMat.opacity = 0.42; fuelMat.color.setHex(0x9aa0a8); fuelMat._shared = true; } p.mesh.material = fuelMat; }   // petrol is thin and clear; oil is not
    }
    return p;
  }
  // what is under this place: "oil", "fuel" or null (a tanker's load and a holed pump count as fuel)
  function slickAt(x, z) {
    const L = spills(); if (!L) return null;
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i], dx = p.x - x, dz = p.z - z, r = p.r * 0.9 + 0.25; if (dx * dx + dz * dz < r * r && !p.lit) return p.slick || "fuel"; }
    return null;
  }
  // share of the grip a car has here, wheel by wheel
  function grip(car) {
    const L = spills(); if (!L || !L.length) return 1;
    const h = car.heading || 0, s = Math.sin(h), c = Math.cos(h), d = car.dims || {}, w = (d.width || 1.9) * 0.4, b = (d.wheelbase || 2.8) / 2; let k = 0;
    for (let i = 0; i < 4; i++) { const u = i & 1 ? -w : w, f = i & 2 ? -b : b, q = slickAt(car.pos.x + c * u + s * f, car.pos.z - s * u + c * f); k += q ? CBZ.crashPhys.SLICK[q] : 1; }
    return k / 4;
  }

  const _w = { running: false, sparks: false, ev: false };
  function step(car, dt) {
    const F = car._fluid, P = car._parts, CP = CBZ.crashPhys; if (!F || !P || car._husk || car._exploded || !car.group || !car.group.parent) return false;
    const v = Math.hypot(car.vx || 0, car.vz || 0), C = car._crash, over = !!(C && C.a && CP.lying(C.a) !== 0), hp = car.engineHp == null ? 100 : car.engineHp, k = kind(car), L = (car.dims && car.dims.length) || 4.6;
    // the motor turns while somebody has it, and it still can
    _w.ev = k === "ev"; _w.running = hp > 0 && !over && !!(car.player || (car.ai && !car.abandoned) || car.npcDriver);
    // steel on the road throws them: a hub, a side, a bumper that hangs; a tyre with no air in it is rubber still until it has run
    // a while on its rim. (Every car hit from behind stood on two flats with its tank open, and every one of them burned)
    F.rim = car._flats && v > 9 ? Math.min(9, (F.rim || 0) + dt) : 0;
    _w.sparks = v > 5 && !!(over || P.gone || P.bump.rear === 1 || F.rim > 4); if (F.u == null) F.u = hash(car.pos.x + car.pos.z * 3.1, L + v); _w.u = F.u;
    const f0 = F.fuel, loss = CP.fluids(F, P, hp, dt, _w);
    if (F.fuel < f0 && car._fuel != null) car._fuel = Math.max(0, Math.min(car._fuel, F.fuel));                            // (the same tank the gauge reads)
    if (loss > 0 && CBZ.cityEngineWear) CBZ.cityEngineWear(car, loss);
    // you are told while something can still be done about it (the first word was that the engine is dead)
    if (car.player && _w.running && CBZ.city && CBZ.city.note) {
      if (!F.said1 && !_w.ev && F.water < 1.5 && F.hot > 0.3) { F.said1 = true; CBZ.city.note("It has lost its water. The needle is in the red.", 2.6); }
      else if (!F.said2 && !_w.ev && F.oil < 0.6) { F.said2 = true; CBZ.city.note("Oil light. The motor is grinding.", 2.6); }
    }
    const back = !!(CBZ.engineBay && CBZ.engineBay.isRear(k)), e = L / 2;
    if (P.oil && F.oil > 0.05) spill(car, "oil", 0.1, back ? -e + 0.9 : e - 0.9, 0.55 + P.oil * 0.5);
    if (P.fuel && F.fuel > 0.05 && !_w.ev) spill(car, "fuel", -0.15, back ? e - 1.0 : -e + 1.0, 0.7 + P.fuel * 0.7);
    // fire that has run along its own trail to it
    const Lp = spills();
    if (Lp && !F.fire && P.fuel && F.fuel > 0.5 && !_w.ev) for (const p of Lp) if (p.lit && Math.hypot(p.x - car.pos.x, p.z - car.pos.z) < p.r + 1.6) { F.fire = "fuel"; break; }
    if (F.fire && F.fire !== "lit") {
      if (F.fire === "fuel" && CBZ.fuelHazards) CBZ.fuelHazards.igniteAt(car.pos.x, car.pos.z, 2.4, { byPlayer: !!car._burnByPlayer });
      // a tank that is open burns; one that is shut, in a fire, is a bomb
      if (!car._onFire && !car.dead && CBZ.cityCarIgnite) CBZ.cityCarIgnite(car, false, { crash: true, burnsOut: F.fire !== "engine" || P.fuel > 0.05 || F.fuel < 6 });
      F.fire = "lit";
    }
    return F.water > 0 || F.oil > 0.05 || F.fuel > 0.05 || F.hot > 0;
  }
  /* TRAFFIC FINDS IT TOO. A lane car's motion is the lane's, so oil means nothing
     to it until it is let go: its tail steps out and it is a slide like any other. */
  let slickT = 0;
  function traffic(dt) {
    const Lp = spills(); if (!Lp || !Lp.length || (slickT -= dt) > 0) return; slickT = 0.1;
    const cars = CBZ.cityCars || [], now = CBZ.now || 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (!c || !c.ai || c.player || c.dead || (c.v || 0) < 9 || (c._crash && c._crash.on) || (c._slipCD || 0) > now || !near(c.pos, NEAR2)) continue;
      const h = c.heading || 0, b = ((c.dims && c.dims.wheelbase) || 2.8) / 2, k = slickAt(c.pos.x - Math.sin(h) * b, c.pos.z - Math.cos(h) * b); if (!k) continue;
      c._slipCD = now + 4000;
      if (CBZ.cityCarLoose) CBZ.cityCarLoose(c, (hash(c.pos.x, c.pos.z) < 0.5 ? -1 : 1) * (k === "oil" ? 1.5 : 0.7), 0.5);
    }
  }

  CBZ.onUpdate(37.95, function (dt) {
    traffic(dt);
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i], F = c._fluid; if (!F) { list.splice(i, 1); continue; }
      F.t += dt; if (F.t < STEP) continue;
      const t = F.t; F.t = 0; if (!step(c, t)) list.splice(i, 1);
    }
  });
  CBZ.carFluids = { add: add, slickAt: slickAt, grip: grip, list: list, drop: function (car) { const i = list.indexOf(car); if (i >= 0) list.splice(i, 1); car._fluid = null; } };
})();
