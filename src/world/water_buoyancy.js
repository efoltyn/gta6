/* ============================================================
   src/world/water_buoyancy.js — CITY BOATS SIT IN THE WATER.

   city/vehicles.js floats a marine car at a constant height and never asks
   the water. This post-pass (order 38.5, after every vehicles.js transform
   writer and the helm, before the swimmer at 45.8 and the camera at 50)
   hands every marine city car over water to the one seakeeping model
   (world/water_stability.js, CBZ.hullSeakeep): heave, pitch and roll from the
   hull's own numbers against the water sampled along it, flight and slam,
   the water's flow carrying it, grounding. Then it writes that pose onto the
   car's group, and lifts the driver and camera with it.

   Sea craft (world/sea_craft.js) call the same function from their own ride;
   there is one model of a hull in the water, not two.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  const _e = new THREE.Euler(0, 0, 0, "YXZ");
  const _ws = {};

  function isMarine(car) {
    if (!car) return false;
    if (CBZ.isMarineHull) return CBZ.isMarineHull(car);
    const feel = car._playerCarFeel;
    if (feel) return !!feel.marine;
    return !!(car.model && car.model.body === "boat");
  }
  function overWater(x, z) { return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); }

  const FAR_M = 420;
  const NPC_FAR_M = 600;
  let _wbFrame = 0;
  CBZ.onUpdate(38.5, function (dt) {
    if (CFG.WATER_V2 === false || !CBZ.hullSeakeep) return;
    const g = CBZ.game;
    // (the archipelago floats its boats on its own sea: cityWaterAt answers
    // the island water there, world/water_survival.js)
    const arch = !!g && g.mode === "archipelago";
    if (!g || (g.mode !== "city" && !arch)) return;
    const cars = CBZ.cityCars;
    if (!cars || !cars.length || !(dt > 0)) return;
    _wbFrame++;
    const cam = CBZ.camera && CBZ.camera.position, P = CBZ.player && CBZ.player.pos;
    const isGuest = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    const surgeActive = !!(CBZ.waterSurge && CBZ.waterSurge() > 0.5);
    const inBoat = !!(CBZ.player && (CBZ.player._aquaticMount || (CBZ.player._vehicle && isMarine(CBZ.player._vehicle))));
    // Deep inland downtown: stride boat seakeeping to 1-in-4 frames (zero visible
    // difference from behind skyscrapers; full 60 Hz whenever near coast or in a boat).
    const inlandSkip = !arch && !surgeActive && cam && cam.y < 220 && !inBoat &&
      CBZ.waterField && typeof CBZ.waterField.coastAt === "function" && CBZ.waterField.coastAt(cam.x, cam.z) > (CBZ.seaShown === false ? 40 : 220);      // (no water in the last picture: core/drawpack.js)
    if (inlandSkip && (_wbFrame & 3) !== 0) return;
    if (inlandSkip) dt = Math.min(0.1, dt * 4);

    // (phone pool, config.js CBZ.phonePool: an idle hull rides the swell
    // within 150 m, about where a phone still draws its hull's motion)
    const farM = (CBZ.phonePool && CBZ.phonePool()) ? 150 : (inlandSkip ? 200 : FAR_M);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car || car.dead || !car.group || !car.pos || car._airborne) continue;
      if (!isMarine(car)) continue;
      if (arch && car._world !== "archipelago") continue;   // a Gang City boat is not in this sea
      if (isGuest && !car.player && !inlandSkip && ((_wbFrame + i) & 3) !== 0) continue;
      /* A HULL NOBODY CAN SEE DOES NOT RIDE THE SWELL. Every boat in the world
         ran the seakeeping solve every frame (1.3 ms of the phone profile's
         frame at the downtown spawn, the marina and the anchored fleet far
         out past the fog). An idle hull past FAR_M of the camera and the
         player keeps its last pose; non-player moving/NPC boats are capped at
         NPC_FAR_M unless close or visible. */
      if (!car.player) {
        const dc = cam ? (car.pos.x - cam.x) * (car.pos.x - cam.x) + (car.pos.z - cam.z) * (car.pos.z - cam.z) : 0;
        const dp = P ? (car.pos.x - P.x) * (car.pos.x - P.x) + (car.pos.z - P.z) * (car.pos.z - P.z) : 0;
        const capM = (!car.npcDriver && !(Math.abs(car.v || 0) > 0.2)) ? farM : NPC_FAR_M;
        if (dc > capM * capM && dp > capM * capM) continue;
      }
      // a hull on dry land belongs to the road path; one the water carried
      // over a street (a flood) is still the water's while there is water
      if (!overWater(car.pos.x, car.pos.z) &&
          !(CBZ.waterSample && CBZ.waterSample(car.pos.x, car.pos.z, _ws, car).wet)) { car._waveHeave = 0; continue; }

      const hdt = (isGuest && !car.player && !inlandSkip) ? Math.min(0.1, dt * 4) : dt;
      const st = CBZ.hullSeakeep(car, hdt);
      if (!st || !st.init) continue;
      const y = st.Y;
      car._waveHeave = y - car.group.position.y;    // read by the wake FX
      car.group.position.set(car.pos.x, y, car.pos.z);
      _e.set(-st.th, car.heading || 0, st.phi, "YXZ");
      car.group.quaternion.setFromEuler(_e);
      car._waveY = y;
      car._pitchNow = -st.th; car._rollNow = st.phi;

      // the player's own boat also owns the player transform this frame
      if (car.player && CBZ.player && CBZ.player.driving) {
        CBZ.player.pos.x = car.pos.x; CBZ.player.pos.z = car.pos.z;
        CBZ.player.pos.y = y;
        if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.set(car.pos.x, y, car.pos.z);
      }
    }
  });

  // "How high is this hull riding right now", for anything that wants to sit
  // something on a boat.
  CBZ.cityBoatRideY = function (car) {
    if (!car) return null;
    return car._waveY != null ? car._waveY : null;
  };
})();
