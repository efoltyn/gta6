/* city/doorshear.js: AN OPEN DOOR AND WHAT DRIVES INTO IT.

   A car door that stood open was air to every other car: you could drive through one at ninety and it hung there.
   Now the leaf is where it is drawn, from its hinge to its free edge:
     a car that goes through it     fast, it is torn off its hinges and thrown down the road the way that car was going
                                    (the car's own door with its dents, city/crashparts.js); slowly, it is pushed shut
     its own car, with it open      past a wall, a post, a parked car: the same
   Whoever did it has a mark for it and is a little slower, a lamp or a mirror on that side may go, and if the car was
   somebody's it is a hit like any other (CBZ.cityHitAndRun is left to the crash itself).

     CBZ.doorShear { off(car, id, vx, vz), open(car), tick(dt) }
   LOAD: after vehicles.js, crashparts.js, boarding.js */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game || {}, TEAR = 3.4, NEAR = 130, V = new THREE.Vector3(), W = new THREE.Vector3(), OUT = [];
  const rigOf = function (c) { const G = c && c.group, v = G && ((G.userData && G.userData.carVisual) || G); return v && v._cbzDoorRig || null; };
  // the leaves that stand out from the side of it now (one that goes up over the roof is out of everybody's way)
  function open(c) {
    OUT.length = 0; const R = rigOf(c); if (!R || !R.split) return OUT;
    for (const d of R.doors) if (d._cbzOpenT > 0.22 && !d._off && d.visible && !d.userData.carDoor.up) OUT.push(d);
    return OUT;
  }
  const halves = function (c) { const d = c.dims || {}, G = c.group && c.group.userData && c.group.userData.dims || {}; return { w: (d.width || G.width || 1.95) / 2, l: (d.length || G.length || 4.6) / 2 }; };
  // (lx, lz) is the point in the frame of car o
  const inside = function (o, x, z, pad) { const h = o.heading || 0, s = Math.sin(h), c = Math.cos(h), dx = x - o.pos.x, dz = z - o.pos.z, H = halves(o); return Math.abs(dx * c - dz * s) < H.w + pad && Math.abs(dx * s + dz * c) < H.l + pad; };
  function off(c, id, vx, vz) {
    if (!c || !CBZ.carBroken || !CBZ.carDents) return false;
    const P = CBZ.carBroken(c); if (P.doors[id] === 3) return false;
    P.doors[id] = 3; c._doorThrow = { x: (vx || 0) * 0.62, z: (vz || 0) * 0.62 };
    if (CBZ.boarding && CBZ.boarding.doorLost) CBZ.boarding.doorLost(c, id);
    CBZ.carDents.show(c); return true;
  }
  const at = function (d, k, out) { const q = d.userData.carDoor; d.updateWorldMatrix(true, false); return out.set(0, (q.y0 + q.belt) / 2, -(q.len || 1) * (q.coach ? 1 - k : k)).applyMatrix4(d.matrixWorld); };
  function hitBy(c, d, o, rel, vx, vz, x, z) {
    const id = d.userData.carDoor.id, y = c.group.position.y + 0.7;
    if (CBZ.crashBurst && CBZ.crashBurst.scrape) CBZ.crashBurst.scrape(x, z, c.group.position.y, Math.max(6, rel), vx, vz);
    const P = CBZ.player && CBZ.player.pos, dist = P ? Math.hypot(P.x - x, P.z - z) : 0;
    if (CBZ.carAudio && CBZ.carAudio.crash) CBZ.carAudio.crash(Math.min(9, 2.5 + rel * 0.3), { dist: (o || c).player ? 0 : dist }); else if (CBZ.sfx) CBZ.sfx("car_metal", { dist: dist });
    if (CBZ.debris && CBZ.debris.glassSpray && dist < 60) try { CBZ.debris.glassSpray(x, y + 0.3, z, { style: "tempered", color: 0xe8f4ff, dir: { x: vx / rel, y: 0.5, z: vz / rel }, power: 0.7, spread: 0.3 }); } catch (e) {}
    off(c, id, vx, vz);
    if (o) {                                                    // thirty kilos of door on the nose of it
      const k = 1 - Math.min(0.06, 0.4 / rel); o.v = (o.v || 0) * k; if (o.vx != null) { o.vx *= k; o.vz *= k; }
      if (CBZ.carDents.hit === undefined && CBZ.carBroken && rel > 9) { const s = Math.sin(o.heading || 0), co = Math.cos(o.heading || 0), lx = (x - o.pos.x) * co - (z - o.pos.z) * s, lz = (x - o.pos.x) * s + (z - o.pos.z) * co, bit = lz > 0 ? (lx > 0 ? 1 : 2) : 0; if (bit && !(CBZ.carBroken(o).lamps & bit)) { o._parts.lamps |= bit; CBZ.carDents.show(o); } }
      if (o.player && CBZ.shake) CBZ.shake(Math.min(0.5, 0.12 + rel * 0.015));
    }
  }
  // a slow one leans on it and it goes to
  function pushed(c, d, dt) { const id = d.userData.carDoor.id; if (CBZ.boarding && CBZ.boarding.doorLost) CBZ.boarding.doorLost(c, id); if (CBZ.carDoorPose) CBZ.carDoorPose(c, id, Math.max(0, d._cbzOpenT - dt * 2.6)); }
  function tick(dt) {
    const L = CBZ.cityCars, P = CBZ.player && CBZ.player.pos; if (!L || !P) return;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], R = c && c.group && !c._husk && rigOf(c); if (!R || !R.split || Math.abs(c.pos.x - P.x) > NEAR || Math.abs(c.pos.z - P.z) > NEAR) continue;
      const D = open(c).slice(); if (!D.length) continue; const cv = Math.hypot(c.vx || 0, c.vz || 0);
      for (const d of D) {
        let done = false;
        for (let j = 0; j < L.length && !done; j++) {
          const o = L[j]; if (!o || o === c || !o.pos || !o.group || o._crash && o._crash.a) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z; if (dx * dx + dz * dz > 90 || Math.abs((o.pos.y || 0) - (c.pos.y || 0)) > 1.4) continue;
          const sp = Math.hypot(o.vx || 0, o.vz || 0) > 0.5 || !o.v ? [o.vx || 0, o.vz || 0] : [Math.sin(o.heading || 0) * o.v, Math.cos(o.heading || 0) * o.v], rx = sp[0] - (c.vx || 0), rz = sp[1] - (c.vz || 0), rel = Math.hypot(rx, rz);
          for (const k of [1, 0.7, 0.4]) { at(d, k, V); if (!inside(o, V.x, V.z, 0.04)) continue; if (rel > TEAR) hitBy(c, d, o, rel, rx, rz, V.x, V.z); else pushed(c, d, dt); done = true; break; }
        }
        // its own car going past something that stands
        if (!done && cv > TEAR && CBZ.queryCollidersNear) {
          at(d, 0.85, W); const Q = CBZ.queryCollidersNear(W.x, W.z, 0.2);
          for (let q = 0; Q && q < Q.length; q++) { const b = Q[q]; if (!b || b.disabled || b.car || b.veh || b._car || W.x < b.minX || W.x > b.maxX || W.z < b.minZ || W.z > b.maxZ || b.y1 != null && b.y1 < W.y - 0.3 || b.y0 != null && b.y0 > W.y + 0.3) continue; hitBy(c, d, null, cv, -(c.vx || 0) * 0.4, -(c.vz || 0) * 0.4, W.x, W.z); break; }
        }
      }
    }
  }
  CBZ.onUpdate(33.6, function (dt) { if (g.mode === "city" && g.state === "playing" && dt > 0) tick(dt); });
  CBZ.doorShear = { off: off, open: function (c) { return open(c).map(function (d) { return d.userData.carDoor.id; }); }, tick: tick };
})();
