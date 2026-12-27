"use strict";
/* src/battle/wrecks.js — NPC War: A WRECK IS A THING ON THE FIELD.

   A hull that was knocked out was a picture of one. Tanks drove through it, men walked
   through it, rounds crossed it. Now, once its crew is out and it has stopped going off,
   it stands there like any other solid thing on the ground:

     cover   it is in the field's own list of cover (arenas/cover.js): men get in behind it,
             rounds stop on it, nobody sees through it
     road    the hulls' map of ways round goes round it (mass.js HULLF)
     shoved  a tracked hull that outweighs it two to one does not go round. It puts its nose
             on it and pushes: the wreck turns off the line it was pushed on, ploughs the
             ground, and is left where it slides clear. What it cannot shift (it has fetched
             up on a wall, a tree, another wreck) it backs off from and goes round after all

   vehicles.js vehMove asks open() and push(), mass.js hullWay asks mayShove(). */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines;
  if (!M || typeof CBZ.battleCover === "undefined") return;
  const W = (M.wrecks = []),
    Q = [],
    P = { x: 0, y: 0, z: 0 };
  let t = 0,
    stale = 0;
  M.led.shoved = 0;
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const boxOf = function (u) {
    const air = !!u.air;
    return [air ? Math.min(1.5, u.vwid || 1.5) : (u.vwid || 1.4) * 0.96, (u.vlen || 3) * (air ? 0.62 : 0.96)];
  };
  function inside(u, b, x, z, pad) {
    const dx = x - u.pos.x,
      dz = z - u.pos.z,
      c = Math.cos(u.h),
      s = Math.sin(u.h);
    return Math.abs(dx * c - dz * s) < b[0] + pad && Math.abs(dx * s + dz * c) < b[1] + pad;
  }
  // somebody living is where it is: he gets out of there first
  function taken(u, b) {
    const r = b[1] + 1.5;
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m === u || m.dead || m.air) continue;
      if (
        m.vehicle
          ? Math.hypot(m.pos.x - u.pos.x, m.pos.z - u.pos.z) < b[1] + (m.vlen || 3) &&
            (inside(u, b, m.pos.x + Math.sin(m.h) * m.vlen, m.pos.z + Math.cos(m.h) * m.vlen, m.vwid) ||
              inside(u, b, m.pos.x - Math.sin(m.h) * m.vlen, m.pos.z - Math.cos(m.h) * m.vlen, m.vwid) ||
              inside(u, b, m.pos.x, m.pos.z, m.vwid))
          : inside(u, b, m.pos.x, m.pos.z, 0.35)
      )
        return true;
    }
    if (MASS.on) {
      Q.length = 0;
      MASS.nearRows("red", u.pos.x, u.pos.z, r, Q);
      MASS.nearRows("blue", u.pos.x, u.pos.z, r, Q);
      const C = STORE.cols;
      for (let i = 0; i < Q.length; i += 2) if (inside(u, b, C.x[Q[i].row], C.z[Q[i].row], 0.35)) return true;
    }
    return false;
  }
  function told(rec) {
    if (MASS.on && MASS.coverGone)
      try {
        MASS.coverGone(rec);
      } catch (e) {
        console.warn("[wrecks]", e);
      }
    stale = simT + 1;
  }
  function put(w) {
    const u = w.u;
    w.rec = CBZ.battleCover.add({
      x: u.pos.x,
      z: u.pos.z,
      yaw: u.h,
      hw: w.b[0],
      hd: w.b[1],
      h: Math.max(1.1, (u.vheight || 2.4) * (u.air ? 0.6 : 0.8)),
      kind: "wreck",
      hp: 1e12,
    });
    if (w.rec.col) {
      w.rec.col.mat = "steel";
      w.rec.col.fill = 0.6;
    }
    told(w.rec);
  }
  function take(w) {
    const r = w.rec;
    if (!r) return;
    w.rec = null;
    r.alive = false;
    for (let i = 0; i < r.pts.length; i++) r.pts[i].alive = false;
    if (r.col && CBZ.micro.removeCollider) CBZ.micro.removeCollider(r.col);
    r.col = null;
    told(r);
  }

  // knocked out, at rest, nobody still climbing out of it and nothing left in it to go off
  function look() {
    for (let i = 0; i < men.length; i++) {
      const u = men[i];
      if (!u.dead || !u.vehicle || u.drone || u._wk || !u.group) continue;
      if (!u._wkT) u._wkT = simT + 1.2;
      if (simT < u._wkT) continue;
      if (u.air ? !u.crashed || simT < (u.landAt || u._wkT) + 3 : Math.abs(u.ds.v || 0) > 0.3) continue;
      const long = simT > u._wkT + 25;
      if (u.cook && !u.cook.done && !long) continue;
      let busy = false;
      if (!long) {
        for (let k = 0; k < M.out.length && !busy; k++) busy = M.out[k].u === u;
        for (let k = 0; k < men.length && !busy; k++) busy = !!men[k]._exit && men[k]._exit.u === u && !men[k].dead;
      }
      const b = boxOf(u);
      if (busy || taken(u, b)) continue;
      u._wk = { u: u, b: b, kg: Math.max(900, (u._mass || 10000) * 0.94), rec: null, stuck: 0, by: null, byT: -9, mk: 0, snd: 0 };
      W.push(u._wk);
      put(u._wk);
    }
  }

  /* ------------------------------------------------------------ PUSHED */
  const can = function (u, w) {
    return (
      u.def.drive === "tracked" &&
      !u.air &&
      !u.dead &&
      (u._mass || 0) > 18000 &&
      w.kg < (u._mass || 0) * 0.55 &&
      w.stuck < simT &&
      w.u.group &&
      w.u.group.parent
    );
  };
  // mass.js hullWay: the straight way is shut there. By something it would push out of the way?
  M.mayShove = function (u, x, z) {
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (can(u, w) && inside(w.u, w.b, x, z, 3.4)) return true;
    }
    return false;
  };
  // vehicles.js vehMove, before it moves: is its nose on one. It is his to push, and no wall for now
  M.open = function (u, thr) {
    if (!W.length || !thr || u.def.drive !== "tracked") return null;
    const s = thr > 0 ? 1 : -1,
      nx = u.pos.x + Math.sin(u.h) * u.vlen * s,
      nz = u.pos.z + Math.cos(u.h) * u.vlen * s;
    for (let i = 0; i < W.length; i++) {
      const w = W[i],
        dx = w.u.pos.x - nx,
        dz = w.u.pos.z - nz;
      if (dx * dx + dz * dz > (w.b[1] + 3) * (w.b[1] + 3) || !can(u, w)) continue;
      if (!inside(w.u, w.b, nx, nz, (u.vwid || 1.6) + 0.35) || (dx * Math.sin(u.h) + dz * Math.cos(u.h)) * s < 0) continue;
      if (w.by !== u) {
        w.by = u;
        w.from = { x: w.u.pos.x, z: w.u.pos.z };
        if (near(u.pos, 500)) M.sfx("metal_hit", u.pos, { volume: 0.9, pitch: 0.45 });
        u.ds.v *= Math.max(0.2, 1 - w.kg / u._mass);
      }
      w.byT = simT;
      if (w.rec) take(w);
      return w;
    }
    return null;
  };
  // and after: whatever of the nose is in it, it gives way by. Off its middle, it turns
  M.push = function (u, w, sdt) {
    const s = u.ds.v < 0 ? -1 : 1,
      fx = Math.sin(u.h) * s,
      fz = Math.cos(u.h) * s,
      q = w.u,
      k2 = (w.b[0] * w.b[0] + w.b[1] * w.b[1]) / 3,
      x0 = q.pos.x,
      z0 = q.pos.z,
      h0 = q.h;
    let moved = 0;
    for (let it = 0; it < 2; it++) {
      const c = Math.cos(q.h),
        n = Math.sin(q.h),
        flx = fx * c - fz * n,
        flz = fx * n + fz * c;
      let best = 0,
        bx = 0,
        bz = 0;
      for (let i = -1; i <= 1; i++) {
        const px = u.pos.x + fx * u.vlen + fz * i * u.vwid * 0.92,
          pz = u.pos.z + fz * u.vlen - fx * i * u.vwid * 0.92,
          dx = px - q.pos.x,
          dz = pz - q.pos.z,
          lx = dx * c - dz * n,
          lz = dx * n + dz * c;
        if (Math.abs(lx) >= w.b[0] || Math.abs(lz) >= w.b[1]) continue;
        const tx = Math.abs(flx) < 1e-3 ? 99 : (lx + Math.sign(flx) * w.b[0]) / flx,
          tz = Math.abs(flz) < 1e-3 ? 99 : (lz + Math.sign(flz) * w.b[1]) / flz,
          d = Math.min(tx, tz);
        if (d > best && d < 6) {
          best = d;
          bx = dx;
          bz = dz;
        }
      }
      if (best < 1e-3) break;
      const arm = bz * fx - bx * fz,
        g = (best * k2) / (k2 + arm * arm),
        off = (q.pos.x - u.pos.x) * fz - (q.pos.z - u.pos.z) * fx,
        e = best * 0.2 * (off < 0 ? -1 : 1); // (never dead square on it: it works its way off to the side it is on)
      q.pos.x += fx * g + fz * e;
      q.pos.z += fz * g - fx * e;
      q.h += (best * arm * 0.7) / (k2 + arm * arm);
      moved += best;
    }
    if (!moved) return;
    u.ds.v = s * Math.min(Math.abs(u.ds.v), 3.6 * (1 - w.kg / u._mass));
    w.byT = simT;
    P.x = q.pos.x;
    P.y = q.pos.y;
    P.z = q.pos.z;
    HOST.resolveCircle(P, Math.min(w.b[0], w.b[1]), q.pos.y, 2);
    if (Math.hypot(P.x - q.pos.x, P.z - q.pos.z) > 0.03) {
      // it has come up against something: this is as far as it goes
      q.pos.x = x0;
      q.pos.z = z0;
      q.h = h0;
      u.pos.x -= fx * moved;
      u.pos.z -= fz * moved;
      u.ds.v = 0;
      w.stuck = simT + 40;
      w.byT = -9;
      u._wayT = null;
      return;
    }
    q.yaw = q.heading = q.h;
    if (!q.air) {
      CBZ.vehicleDrive.pose(q.ds, HOST.groundAt, q.pos.x, q.pos.z, q.h, w.b[1] * 2, w.b[0] * 2, sdt);
      q.pos.y = q.ds.y;
      q.group.rotation.set(-q.ds.pitch, q.h, -q.ds.roll);
    } else {
      q.group.rotation.y = q.h;
      q.pos.y = HOST.groundAt(q.pos.x, q.pos.z) + 0.1;
    }
    // steel along the ground
    w.mk += moved;
    if (w.mk > 1.1) {
      w.mk = 0;
      if (CBZ.battleGround && CBZ.battleGround.mark && near(q.pos, 700)) {
        const c = Math.cos(q.h),
          n = Math.sin(q.h);
        for (let i = -1; i <= 1; i += 2)
          CBZ.battleGround.mark(q.pos.x + c * i * w.b[0] * 0.8, q.pos.z - n * i * w.b[0] * 0.8, Math.atan2(fx, fz), 4, 0.7, 1.8, 0.9);
      }
    }
    w.snd -= sdt;
    if (w.snd <= 0 && near(q.pos, 420)) {
      w.snd = 0.28 + fxr() * 0.3;
      M.sfx("metal_hit", q.pos, { volume: 0.25 + fxr() * 0.3, pitch: 0.3 + fxr() * 0.3 });
      const px = u.pos.x + fx * u.vlen,
        pz = u.pos.z + fz * u.vlen;
      if (near(q.pos, 160))
        try {
          if (CBZ.debris && CBZ.debris.chips)
            CBZ.debris.chips(px, u.pos.y + 1, pz, {
              kind: "metal",
              color: 0xffb060,
              count: 3,
              size: 0.03,
              power: 2.4,
              dir: { x: fz, y: 0.7, z: -fx },
              spread: 1.4,
            });
          if (CBZ.munitions && !(CBZ.npcwar.sky && CBZ.npcwar.sky.wet))
            CBZ.munitions.smoke(q.pos.x, q.pos.y + 0.2, q.pos.z, fx, 0.5, fz, 1, 3.6, 2.4, 0.2, 0.55, 0.49, 0.4, { drag: 1 });
        } catch (e) {}
    }
  };

  M.parts.push(function (dt) {
    t -= dt;
    if (t > 0) return;
    t = 0.4;
    look();
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (w.rec || simT - w.byT < 0.8) continue;
      if (taken(w.u, w.b) && simT - w.byT < 20) continue;
      if (w.by && w.from && Math.hypot(w.u.pos.x - w.from.x, w.u.pos.z - w.from.z) > 1.5) M.led.shoved++;
      w.by = null;
      put(w);
    }
    if (stale && simT > stale) {
      stale = 0;
      if (MASS.on && !HOST.street && typeof footBuild === "function") footBuild();
    }
  });
});
