/* ============================================================
   city/boatwalk.js — OUT OF THE SEAT, ONTO YOUR OWN DECK.

   OWNER ASK: "I should be able to not drive and get up and walk around —
   just jump button when seated is get up, that easy."

   Two verbs, both wired into things that already exist:

   1. GET UP — CBZ.boatStandUp(car). world/water_helm.js calls it on a fresh
      Space press at the wheel (the touch GET UP pill calls it directly).
      It routes through CBZ.cityExitVehicle — the ONE exit path, which owns
      the audio key-off, the rig release and the demotion — and then moves
      your feet from "beside the hull at y=0" (the road-car step-out, i.e.
      the sea) onto the hull's own walkable deck, found by asking
      CBZ.mpGroundAt: the SAME ground query physics.js will support you with
      next frame, so the deck you are stood on is a deck that will actually
      hold you. An open hull (RIB, runabout, skiff — no deck rig) keeps the
      honest answer: getting up off a jockey seat IS hopping over the side,
      and swim.js takes the body from there.

   2. TAKE THE HELM — an interaction zone at every live hull's helm station
      (water_hulls.js spec.helm — the same point the first-person eye uses),
      so "you have the helm back the moment you step to the wheel" is true
      on EVERY boat, including the ones whose wheelhouse sits five metres and
      two decks away from the hull's centre point, where the generic
      "vehicle" card (cityNearestCar, 3.8 m of the CENTRE) can never reach.
      Entering stays CBZ.cityEnterVehicle — the crime check, the occupant
      jack and the promotion are its, untouched.

   FLAG: CBZ.CONFIG.BOAT_WALK (default true). false -> Space at the wheel
   degrades to the old astern thrust (water_helm checks the flag itself) and
   the helm zone never surfaces.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.BOAT_WALK == null) CFG.BOAT_WALK = true;

  function on() { return CFG.BOAT_WALK !== false; }
  function specOf(car) {
    if (!car) return null;
    if (car._hullSpec) return car._hullSpec;
    if (CBZ.marineHulls && CBZ.marineHulls.specFor) {
      try { return CBZ.marineHulls.specFor(car); } catch (e) { return null; }
    }
    return null;
  }

  // scratch — the zone find and the stand-up probe run per frame; no allocs
  let _v = null;
  function vec() {
    if (_v) return _v;
    if (!window.THREE) return null;
    _v = new window.THREE.Vector3();
    return _v;
  }

  // hull-local -> world through the group's LIVE matrix (position, heading,
  // trim, heel, buoyancy seat — all of it), never a hand-rolled sin/cos: on a
  // 156 m hull one degree of trim moves the bridge more than a metre.
  function toWorld(car, x, y, z) {
    const v = vec();
    if (!v || !car.group) return null;
    car.group.updateWorldMatrix(true, false);
    return v.set(x, y, z).applyMatrix4(car.group.matrixWorld);
  }

  // Stand in the aisle aft of the wheel instead of on the adjacent
  // captain's chair. Use the rig's own yaw/tilt convention: a point transformed
  // through the full visual matrix drifts sideways on a tall, heeled bridge.
  function deckSpot(car, S) {
    const rig = car._deckRig;
    if (!CBZ.mpGroundAt || !car.group || !rig || !rig.active || !rig.worldOf || !rig.contains) return null;
    const H = S.helm || { x: 0, y: (S.deckY || 1) + 1.5, z: 0 };
    const cands = [
      [0, H.z - 1.20], [H.x, H.z - 1.35],
      [H.x + 0.82, H.z - 0.8], [H.x - 0.82, H.z - 0.8],
      [0, H.z - 0.64], [0, H.z - 1.90],
    ];
    const hit = {};
    for (let i = 0; i < cands.length; i++) {
      const w = rig.worldOf(cands[i][0], H.y - 1.35, cands[i][1], hit);
      const top = CBZ.mpGroundAt(w.x, w.z, w.y, -Infinity);
      if (!Number.isFinite(top) || Math.abs(w.y - top) > 0.75 || !rig.contains(w.x, top, w.z)) continue;
      const spot = { x: w.x, y: top, z: w.z };
      if (CBZ.mpCollide) CBZ.mpCollide(spot, 0.32, top, top + 1.8);
      if (Math.abs(spot.x - w.x) + Math.abs(spot.z - w.z) < 0.005) return spot;
    }
    return null;
  }

  function placeFeet(P, spot) {
    P.pos.set(spot.x, spot.y + 0.04, spot.z);
    P.vy = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.visible = true;
    }
  }

  // A stern-to slip puts the dock beside a swim step, often ten or more
  // metres from the car interaction point. Use the outside edge of the
  // lowest aft platform and test the ground on BOTH sides of the transfer.
  function sternContact(c, S, P, leavingSeat) {
    if (!CBZ.builtTopAt || Math.abs(c.v || 0) > 0.55 || c._stab && (c._stab.capsized || c._stab.flooded)) return null;
    const rig = c._deckRig, h = c.heading || 0;
    if (rig && (!rig.active || !rig.decks || !rig.worldOf || !rig.contains)) return null;
    if (!rig && !c._berthId && !c._marinaResident) return null;
    const sx = Math.sin(h), sz = Math.cos(h);
    if (!leavingSeat) {
      const dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z;
      if (dx * sx + dz * sz > -S.loa / 2 + 2.6 || Math.abs(dx * sz - dz * sx) > 2.6) return null;
    }
    let aft = S.loa / 2, top = S.boardY || 0.32;
    if (rig) {
      for (const d of rig.decks()) {
        if (d.off || Math.abs(d.x) > d.hw || d.top > 1.8 || d.z - d.hd >= -aft) continue;
        aft = d.hd - d.z; top = d.top;
      }
    }
    const ex = c.pos.x - sx * aft, ez = c.pos.z - sz * aft;
    const dx = P.pos.x - ex, dz = P.pos.z - ez;
    if (!leavingSeat && (dx * dx + dz * dz > 2.6 * 2.6 || P.grounded === false)) return null;
    const aboard = !leavingSeat && dx * sx + dz * sz > 0.015;
    if (aboard && !rig) return null;
    const foot = rig ? rig.worldOf(0, top, -aft + 0.40, {}) :
      { x: ex + sx * 0.4, y: (c.group.position.y || 0) + top, z: ez + sz * 0.4 };
    const dock = { x: ex - 0.85 * sx, z: ez - 0.85 * sz };
    dock.y = CBZ.builtTopAt(dock.x, dock.z, foot.y + 0.8);
    if (!Number.isFinite(dock.y) || Math.abs(dock.y - foot.y) > 1.1) return null;
    if (rig && !rig.contains(foot.x, foot.y, foot.z)) return null;
    if (leavingSeat) return dock;
    const here = aboard ? foot : dock, there = aboard ? dock : foot;
    if (Math.abs(P.pos.y - here.y) > 0.65 || (P.pos.x - there.x) ** 2 + (P.pos.z - there.z) ** 2 > 2.65 ** 2) return null;
    return { car: c, x: there.x, y: there.y, z: there.z, name: c.model && c.model.name,
      transfer: aboard ? "Step ashore" : "Board", enter: !rig };
  }

  /* ---- 1. GET UP --------------------------------------------------------
     Returns true when the exit ran (water_helm then owns nothing further this
     frame). The deck placement is best-effort on top of the one exit path:
     with no deck found, the step-out beside the hull stands — over water
     that is a splash, and swim.js's entry claim is already the owner of a
     body that arrives in the sea. */
  CBZ.boatStandUp = function (car) {
    if (!on()) return false;
    const P = CBZ.player;
    if (!P || !P.driving || P._vehicle !== car || !car || car.dead) return false;
    if (!CBZ.cityExitVehicle) return false;
    const S = specOf(car);
    const spot = S ? deckSpot(car, S) || sternContact(car, S, P, true) : null;
    CBZ.cityExitVehicle();
    if (spot && !P.driving) placeFeet(P, spot);
    return true;
  };

  /* ---- 2. TAKE THE HELM -------------------------------------------------
     The wheel is a PLACE (doors beat markers): stand at it, the card offers
     the verb. Works aboard your own hull, a hull you jacked, or one you
     boarded under way — the enter path's own rules decide what that makes
     you. The vertical gate keeps the card off the deck BELOW a raised
     bridge: standing under the wheelhouse is not standing at the wheel. */
  const REACH = 3.2;
  function nearestHelm(px, pz) {
    const cars = CBZ.cityCars;
    if (!cars) return null;
    const P = CBZ.player;
    let transfer = null, best = null, bd = REACH * REACH, bx = 0, by = 0, bz = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || c.player || !c.pos || !c.group) continue;
      const rx = c.pos.x - px, rz = c.pos.z - pz;
      const reject = Math.pow((c._hullSpec ? c._hullSpec.loa : 40) * 0.75 + REACH, 2);
      if (rx * rx + rz * rz > reject) continue;
      if (!CBZ.isMarineHull || !CBZ.isMarineHull(c)) continue;
      const S = specOf(c);
      if (!S || !S.helm) continue;
      const step = sternContact(c, S, P, false);
      if (step) {
        const d = (step.x - px) ** 2 + (step.z - pz) ** 2;
        if (d < bd) { bd = d; transfer = step; }
        continue;
      }
      const w = toWorld(c, S.helm.x, S.helm.y, S.helm.z);
      if (!w) continue;
      const dx = w.x - px, dz = w.z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= bd) continue;
      // helm.y is the EYE; your pos is your FEET — the ~1.2-1.7 m between
      // them is the same floor. Keep a raised helm off the lower saloon
      // card, even on a short flybridge only two metres above its sole.
      if (P && P.pos && Math.abs((w.y - 1.45) - P.pos.y) > (c._deckRig ? 1.05 : 2.4)) continue;
      transfer = null; bd = d2; best = c; bx = w.x; by = w.y; bz = w.z;
    }
    if (transfer) return transfer;
    return best ? { car: best, x: bx, y: by, z: bz, name: "The helm" } : null;
  }

  let wired = false;
  function wire() {
    if (wired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    wired = true;
    const I = CBZ.interactions;
    I.registerZone({
      id: "boat-helm", kind: "boatHelm", radius: REACH, thumb: true,
      find: function (px, pz) {
        if (!on()) return null;
        if (!CBZ.game || CBZ.game.mode !== "city") return null;
        const P = CBZ.player;
        if (!P || P.driving || P._swim || P.dead) return null;
        return nearestHelm(px, pz);
      },
      options: [{
        id: "helm-take", slot: "e",
        canShow: function (t) { return !!(t && t.car && !t.car.dead && CBZ.cityEnterVehicle); },
        label: function (t) { return t && t.transfer || "Steer"; },
        onSelect: function (t) {
          const P = CBZ.player;
          if (!t || !t.car || t.car.dead || !P || P.driving || P.dead || P._swim) return;
          if (t.transfer) {
            // The menu can outlive its target. Recheck the two moving
            // surfaces at selection time, including direction of travel.
            const S = specOf(t.car), step = S && sternContact(t.car, S, P, false);
            if (!step || step.transfer !== t.transfer || t.car.player) return;
            if (!step.enter) { placeFeet(P, step); return; }
          }
          if (CBZ.cityEnterVehicle) CBZ.cityEnterVehicle(t.car);
        },
      }],
    });
    if (I.describe) I.describe("boatHelm", function (t) {
      const c = t && t.car;
      const name = (c && c.model && c.model.name) || "the boat";
      if (t && t.transfer) return { label: name };
      return { label: "Wheel", note: c && c.owned ? "Your boat, your water" : name };
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(37.36, function () { wire(); });
  wire();
})();
