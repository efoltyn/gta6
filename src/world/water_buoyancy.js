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

  const FAR_M = 200;
  const NPC_FAR_M = 360;
  const _wbRemotes = [];
  let _wbFrame = 0;
  let _lcX = 1e9, _lcZ = 1e9, _lcDist = 0, _lcFrame = -999, _lcArch = null;
  function cachedCoastAt(x, z, arch) {
    const wf = CBZ.waterField;
    if (!wf || typeof wf.coastAt !== "function") return 0;
    const dx = x - _lcX, dz = z - _lcZ;
    if (_lcArch !== arch || _wbFrame - _lcFrame >= 16 || dx * dx + dz * dz > 64) {
      _lcX = x; _lcZ = z; _lcArch = arch; _lcFrame = _wbFrame;
      _lcDist = wf.coastAt(x, z);
    }
    return _lcDist;
  }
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
    const seaHidden = CBZ.seaShown === false;
    // Deep inland downtown (including high downtown cameras): stagger boat
    // seakeeping 1-in-4 per boat whenever coastAt > 220 m inland.
    const inlandSkip = !arch && !surgeActive && cam && !inBoat &&
      cachedCoastAt(cam.x, cam.z, arch) > (seaHidden ? 40 : 220);      // (no water in the last picture: core/drawpack.js)
    const stride4 = inlandSkip || isGuest;

    // Respect remote players in MP so boats near peers stay buoyant.
    _wbRemotes.length = 0;
    if (CBZ.net && CBZ.net.active && CBZ.netRemoteList) CBZ.netRemoteList(_wbRemotes);

    // (phone pool, config.js CBZ.phonePool: an idle hull rides the swell
    // within 150 m; desktop uses 200 m.)
    const farM = (CBZ.phonePool && CBZ.phonePool()) ? 150 : (inlandSkip && seaHidden ? 120 : FAR_M);
    const npcCap = inlandSkip ? (seaHidden ? 220 : 320) : NPC_FAR_M;
    const farM2 = farM * farM, npcCap2 = npcCap * npcCap;
    const npcDt = stride4 ? Math.min(0.05, dt * 4) : Math.min(0.05, dt);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car || car.dead || !car.group || !car.pos || car._airborne) continue;
      if (!isMarine(car)) continue;
      if (arch && car._world !== "archipelago") continue;   // a Gang City boat is not in this sea
      if (stride4 && !car.player && ((_wbFrame + i) & 3) !== 0) continue;
      /* A HULL NOBODY CAN SEE DOES NOT RIDE THE SWELL. Every boat in the world
         ran the seakeeping solve every frame (1.3 ms of the phone profile's
         frame at the downtown spawn, the marina and the anchored fleet far
         out past the fog). An idle hull past FAR_M of the camera, local player,
         and remote MP peers keeps its last pose; non-player moving/NPC boats
         are capped at NPC_FAR_M unless close or visible. */
      if (!car.player) {
        const dc = cam ? (car.pos.x - cam.x) * (car.pos.x - cam.x) + (car.pos.z - cam.z) * (car.pos.z - cam.z) : 0;
        const dp = P ? (car.pos.x - P.x) * (car.pos.x - P.x) + (car.pos.z - P.z) * (car.pos.z - P.z) : 0;
        const capM2 = (!car.npcDriver && !(Math.abs(car.v || 0) > 0.2)) ? farM2 : npcCap2;
        if (dc > capM2 && dp > capM2) {
          let nearPeer = false;
          for (let j = 0; j < _wbRemotes.length; j++) {
            const rp = _wbRemotes[j] && _wbRemotes[j].pos;
            if (!rp) continue;
            const rx = car.pos.x - rp.x, rz = car.pos.z - rp.z;
            if (rx * rx + rz * rz <= capM2) { nearPeer = true; break; }
          }
          if (!nearPeer) continue;
        }
      }
      // a hull on dry land belongs to the road path; one the water carried
      // over a street (a flood) is still the water's while there is water
      if (!overWater(car.pos.x, car.pos.z) &&
          !((surgeActive || car.player || arch) && CBZ.waterSample && CBZ.waterSample(car.pos.x, car.pos.z, _ws, car).wet)) { car._waveHeave = 0; continue; }

      const hdt = car.player ? dt : npcDt;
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
