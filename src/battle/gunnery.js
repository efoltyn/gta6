"use strict";
/* src/battle/gunnery.js — NPC War: THE GUNS OF THE MACHINES.

   A tank's dart was a roll of the dice: the gun went off and in the same instant
   the hull it was laid on was hit or it was not. Now the round FLIES: at its own
   speed (the munition table's), with the drop, from the muzzle to whatever stands
   on the line first — the hull, the crest it hides behind, a house, another hull.

     the lay        led by how the mark is moving, aimed at what can be seen of it
                    (over a crest only the turret shows, and only the turret can
                    be hit), scattered by the gun, the range, his own movement,
                    a broken sight; the next round at the same mark is corrected
                    by where the last one went
     a miss         throws up the ground where it struck, and at a flat angle
                    skips off it and goes on, its trace still burning
     the report     crosses the field at the speed of sound; the ground jumps
                    and the camera with it
     tracks         a hull that turns on the spot tears the ground open

   NPC War's page only (CBZ.npcwar.machines): Gang City keeps vehFireKE's own. */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    _a = new THREE.Vector3(),
    _e = new THREE.Vector3(1, 0, 0);
  M.led.rounds = 0;
  M.led.struck = 0;
  M.led.skips = 0;
  M.led.short = 0;
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  // six uniforms: near enough a normal of one
  const bell = function () {
    let s = -3;
    for (let i = 0; i < 6; i++) s += lcg();
    return s * 1.414;
  };
  const rowOf = function (w) {
    return CBZ.munitionTable && w.mun ? CBZ.munitionTable.get(w.mun) : null;
  };
  const muzzleV = function (w) {
    const r = rowOf(w);
    return r && r.v > 0 ? r.v : w.speed || (w.kind === "cannon" ? 1550 : 1200);
  };

  // his scatter in metres at the mark, one sigma
  function sigma(u, w, t, d) {
    let s = 0.5 + d * 0.0007;
    if (w.kind === "autocannon") s *= 1.3;
    if (u.speed > 1.5) s *= u.def.drive === "tracked" ? 1.3 : 1.7;
    if (u.blind) s *= 2.4;
    if (u._rng && u._rng.t === t && simT - u._rng.at < 14) s *= Math.pow(0.68, Math.min(4, u._rng.n));
    return s;
  }
  // what of it can be aimed at from here: the middle of the hull, or over the crest the top of it
  function markY(from, t) {
    const y = t.pos.y + (t.aimY || 1);
    if (t.air || !t.vehicle || !HOST.terrainLos) return y;
    if (!terrainBlocked(from.x, from.y, from.z, t.pos.x, y, t.pos.z)) return y;
    return t.pos.y + (t.vheight || 2.4) * 0.86;
  }
  function fly(u, w, from, dx, dy, dz) {
    const v = muzzleV(w);
    M.led.rounds++;
    rockets.push({
      ke: w,
      pos: new THREE.Vector3(from.x, from.y, from.z),
      vel: new THREE.Vector3(dx * v, dy * v, dz * v),
      grav: 9.81,
      t: 0,
      by: u,
      life: 5,
      mun: w.mun || null,
      fx: null,
      streak: w.kind === "cannon" ? 70 : 34,
      replayKind: "Shell",
      w: { blastRadius: 0, blastPower: 0 },
    });
    report(u, w, from, dx, dz);
  }
  // vehicles.js vehFireKE hands every armour round here
  M.ke = function (u, w, t, dist, from) {
    const v = muzzleV(w),
      d0 = Math.max(4, Math.hypot(t.pos.x - from.x, t.pos.z - from.z)),
      tf = d0 / v,
      off = 1 + bell() * 0.14;
    const sp = t.vehicle && t.ds ? t.ds.v : 0,
      mvx = t.vehicle && t.ds ? Math.sin(t.h) * sp : t._vx || 0,
      mvz = t.vehicle && t.ds ? Math.cos(t.h) * sp : t._vz || 0,
      mvy = t.air && t.ds ? t.ds.vy || 0 : 0;
    const s = sigma(u, w, t, d0),
      x = t.pos.x + mvx * tf * off,
      z = t.pos.z + mvz * tf * off,
      y = markY(from, t) + mvy * tf * off + bell() * s * 0.62;
    let dx = x - from.x,
      dz = z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const side = (bell() * s) / d;
    const ax = dx + dz * side,
      az = dz - dx * side,
      al = Math.hypot(ax, az);
    const el = CBZ.vehicleDrive.ballistic(y - from.y, d, v, 9.81).elev,
      c = Math.cos(el);
    if (u._rng && u._rng.t === t) {
      u._rng.n++;
      u._rng.at = simT;
    } else u._rng = { t: t, n: 1, at: simT };
    fly(u, w, from, (ax / al) * c, Math.sin(el), (az / al) * c);
    muzzleFx(u, w, from, _a.set(from.x + ax * 60, from.y, from.z + az * 60));
    return true;
  };
  // a gunner with nobody on his line (vehYou): the round goes where the barrel points
  M.loose = function (u, w, from, dx, dz, el) {
    fly(u, w, from, dx * Math.cos(el), Math.sin(el), dz * Math.cos(el));
    muzzleFx(u, w, from, _a.set(from.x + dx * 60, from.y, from.z + dz * 60));
  };
  const muzzleFx = function (u, w, from, to) {
    gunShot(u, w, from, to, null, true);
  }; // (the round draws its own trace in flight)
  function report(u, w, from, dx, dz) {
    const big = w.kind === "cannon";
    M.sfx(big ? "explosion" : "shoot_shotgun", from, { volume: big ? 1 : 0.8, pitch: big ? 0.5 : 1.15 });
    if (!big) return;
    if (near(from, 260) && typeof feelBoom === "function") feelBoom(from, 1.5, 6);
    const g = HOST.groundAt(from.x, from.z);
    if (from.y - g > 4) return;
    // the blast lies on the ground in front of the muzzle: grass flat, dust off, a pale fan left behind
    if (CBZ.battleGround && CBZ.battleGround.mark && !(u._fanAt && Math.hypot(u._fanAt.x - from.x, u._fanAt.z - from.z) < 3)) {
      u._fanAt = { x: from.x, z: from.z };
      try {
        CBZ.battleGround.mark(from.x + dx * 3.4, from.z + dz * 3.4, Math.atan2(dx, dz), 6, 4.2, 7.5, 0.5);
      } catch (e) {}
    }
    // a man in front of it is knocked flat by it; anybody close beside it keeps his head down
    const L = fineNear(from.x + dx * 3, from.z + dz * 3, 7, []);
    for (let i = 0; i < L.length; i++) {
      const m = L[i];
      if (m.vehicle || m.beast || m.dead) continue;
      m.supp = Math.min(SUPP_CAP, (m.supp || 0) + 0.7);
    }
  }

  /* IT STRIKES (fire.js rocketLand hands a round with `ke` here). */
  M.keLand = function (r, hit, sw) {
    const w = r.ke,
      u = r.by,
      v = r.vel.length() || 1,
      dx = r.vel.x / v,
      dy = r.vel.y / v,
      dz = r.vel.z / v,
      p = r.pos,
      big = w.kind === "cannon";
    if (hit) {
      if (hit.team !== u.team) {
        stats[u.team].hits++;
        u.hitsF++;
        if (u._rng && u._rng.t === hit) {
          u._rng.n += 2;
          u._rng.at = simT;
        }
      }
      const slow = Math.min(1, v / muzzleV(w)),
        pen = (w.pen || 300) * slow * slow;
      M.led.struck++;
      hurtMan(hit, (w.beh || 400) * (hit.vehicle ? 1 : 3), {
        by: u,
        replay: r.replay,
        origin: { x: p.x - dx * 40, y: p.y - dy * 40, z: p.z - dz * 40 },
        fromX: p.x - dx * 40,
        fromZ: p.z - dz * 40,
        at: { x: p.x, y: p.y, z: p.z },
        shotKind: "Shell",
        threat: { pen: pen, beh: w.beh || 400, he: false, cls: w.keCls || (big ? "apfsds" : "ap") },
      });
      if (!hit.vehicle && hit.dead && r.t < 4) {
        r.vel.multiplyScalar(0.985);
        r.pos.addScaledVector(r.vel, 0.0008);
        rockets.push(r);
      } // (a man does not stop it)
      return;
    }
    if (!sw) return;
    const g = HOST.groundAt(p.x, p.z);
    if (sw.ground) {
      M.led.short++;
      const m = groundMatAt(),
        col = groundColor(m);
      if (near(p, big ? 700 : 420)) {
        _e.set(p.x, g + 0.04, p.z);
        try {
          CBZ.bulletImpact(_e, { x: 0, y: 1, z: 0 }, { kind: "dust", surface: m === "water" ? undefined : m, color: col, power: big ? 2.6 : 1.3 });
        } catch (e) {}
        if (m !== "water") heavyThrow(p.x, g, p.z, m, col, dx, dz);
        const cr = ((col >> 16) & 255) / 255,
          cg = ((col >> 8) & 255) / 255,
          cb = (col & 255) / 255,
          n = big ? 7 : 2; // a plume thrown on along the line it came
        if (CBZ.munitions && CBZ.munitions.smoke)
          for (let i = 0; i < n; i++) {
            const k = 3 + fxr() * (big ? 13 : 5);
            try {
              CBZ.munitions.smoke(
                p.x + dx * i * 0.5,
                g + 0.3,
                p.z + dz * i * 0.5,
                dx * k + (fxr() - 0.5) * 2,
                1.5 + fxr() * (big ? 5 : 2.4),
                dz * k + (fxr() - 0.5) * 2,
                0.4,
                (big ? 3.6 : 1.6) + fxr() * 1.6,
                2 + fxr() * 2.4,
                0.5,
                cr,
                cg,
                cb,
                { drag: 2, rise: 0.1, wind: 1 }
              );
            } catch (e) {}
          }
      }
      if (big && CBZ.battleGround && CBZ.battleGround.mark && near(p, 700))
        try {
          CBZ.battleGround.mark(p.x + dx * 0.8, p.z + dz * 0.8, Math.atan2(dx, dz), 7, 0.5, 3.2, 0.9);
        } catch (e) {}
      if (!r.skip && dy > -0.1 && m !== "water" && lcg() < 0.55) {
        r.skip = 1;
        M.led.skips++;
        const s = v * (0.3 + lcg() * 0.25),
          up = 0.05 + lcg() * 0.12,
          a = (lcg() - 0.5) * 0.16,
          c = Math.cos(a),
          q = Math.sin(a);
        r.vel.set((dx * c - dz * q) * s, up * s, (dx * q + dz * c) * s);
        r.pos.y = g + 0.35;
        r.life = r.t + 1.6;
        rockets.push(r);
      }
      return;
    }
    // a wall, a sandbag, a trunk: a hole in it and what was inside it out of the far side
    if (big && sw.c) {
      try {
        STUDIO.boom(
          { x: p.x, y: p.y, z: p.z },
          {
            W: 0.12,
            kind: "ke",
            by: u,
            structural: true,
            dirx: dx,
            dirz: dz,
            struck: { kind: "collider", c: sw.c, nx: sw.nx, ny: sw.ny, nz: sw.nz },
            contact: true,
          }
        );
      } catch (e) {}
    }
    if (near(p, 420))
      missImpact({ x: p.x - dx * 3, y: p.y - dy * 3, z: p.z - dz * 3 }, { x: p.x + dx * 1.2, y: p.y + dy * 1.2, z: p.z + dz * 1.2 }, 0, big);
  };

  /* ------------------------------------------------------------ THE GROUND UNDER IT
     Track marks are laid by distance travelled (arenas/ground.js treads), so a tank
     that swung round where it stood left none. Skidding sideways is what tears. */
  let tearT = 0;
  M.parts.push(function (dt) {
    tearT -= dt;
    if (tearT > 0) return;
    const step = 0.16 - tearT;
    tearT = 0.16;
    const L = typeof PHYS === "object" && PHYS.hulls;
    if (!L || !CBZ.battleGround || !CBZ.battleGround.mark) return;
    for (let i = 0; i < L.length; i++) {
      const u = L[i];
      if (u.dead || !u.ds || u.def.drive !== "tracked") continue;
      const w = Math.abs(u.ds.w || 0),
        v = Math.abs(u.ds.v || 0);
      u._skid = v < 2.2 && w > 0.12 ? (u._skid || 0) + w * step : 0;
      if (u._skid < 0.16 || !near(u.pos, 240)) continue;
      u._skid = 0;
      const c = Math.cos(u.h),
        s = Math.sin(u.h),
        W = u.vwid * 0.8,
        m = groundMatAt(),
        col = groundColor(m),
        cr = ((col >> 16) & 255) / 255,
        cg = ((col >> 8) & 255) / 255,
        cb = (col & 255) / 255;
      for (let q = -1; q <= 1; q += 2)
        for (let e = -1; e <= 1; e += 2) {
          const lx = q * W,
            lz = e * u.vlen * 0.62,
            x = u.pos.x + c * lx + s * lz,
            z = u.pos.z - s * lx + c * lz;
          CBZ.battleGround.mark(x, z, u.h + 1.571, 7, u.vlen * 0.5, 0.9, 0.55);
          if (fxr() < 0.6 && near(u.pos, 140)) {
            const dir = -q * Math.sign(u.ds.w || 1) * e,
              vx = c * dir * 1.6,
              vz = -s * dir * 1.6;
            try {
              CBZ.munitions.smoke(x, HOST.groundAt(x, z) + 0.2, z, vx, 0.5 + fxr() * 0.5, vz, 0.5, 2.2 + fxr(), 1.6 + fxr(), 0.34, cr, cg, cb, {
                drag: 2,
                rise: 0.1,
                wind: 1,
              });
              if (fxr() < 0.4)
                CBZ.debris.chips(x, HOST.groundAt(x, z) + 0.1, z, {
                  kind: m,
                  color: col,
                  count: 3,
                  size: 0.06,
                  power: 1.3,
                  dir: { x: vx * 0.4, y: 1, z: vz * 0.4 },
                  spread: 0.8,
                });
            } catch (err) {}
          }
        }
    }
  });
});
