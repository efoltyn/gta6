"use strict";
/* src/battle/veil.js — NPC War: SMOKE THAT HIDES.

   Smoke was drawn and nothing else: a gunner looked straight through a burning
   tank's column and through a wall of phosphorus. Here every cloud has a place, a
   size and a thickness, and a sight line that goes through enough of it is shut,
   for the crews (fire.js eyeLos), the infantry (core/infantry.js lineClear) and a
   missile's seeker (vehicles.js stepVehShots).

     dischargers   a hull that carries them (the Abrams, the Bradley, the Stryker)
                   throws a wall of it between itself and what shot at it or is
                   on its way to it, and backs off behind it (hulls.js orders)
     wrecks        a burning hull stands in its own smoke, leaning off downwind
     guidance      a missile whose mark is gone behind smoke flies on to where it
                   last saw it

   CBZ.npcwar.veil = { blocks(ax,ay,az,bx,by,bz), add(cloud), pop(unit, dx, dz), clouds } */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    WIND = { x: 0.55, z: 0.28 },
    CL = [],
    FLY = [];
  const V = (CBZ.npcwar.veil = { clouds: CL, pops: 0, lost: 0, shut: 0, wind: WIND, wash: 1 }); // (wash: rain and wind clear it sooner, conditions.js)
  // hulls with dischargers: how many a salvo throws, how many salvos, how wide the fan is (radians, half)
  const TUBES = { m1_abrams: [12, 2, 0.95], bradley_ifv: [8, 2, 0.8], stryker_apc: [8, 2, 0.8] };
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const size = function (c) {
    return c.r0 + (c.r1 - c.r0) * (1 - Math.exp(-c.t / c.grow));
  };
  const thick = function (c) {
    return c.k * Math.min(1, c.t / 0.7) * Math.min(1, (c.life - c.t) / (c.life * 0.4));
  };

  V.blocks = function (ax, ay, az, bx, by, bz) {
    const n = CL.length;
    if (!n) return false;
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (az < z0 && bz < z0) || (az > z1 && bz > z1)) return false;
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1) return false;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const c = CL[i],
        ox = c.x - ax,
        oy = c.y - ay,
        oz = c.z - az,
        t = (ox * dx + oy * dy + oz * dz) / d,
        r = c.r;
      if (t < -r || t > d + r) continue;
      const p2 = ox * ox + oy * oy + oz * oz - t * t,
        r2 = r * r;
      if (p2 >= r2) continue;
      const h = Math.sqrt(r2 - p2),
        a = Math.max(0, t - h),
        b = Math.min(d, t + h);
      if (b <= a) continue;
      sum += (b - a) * c.d;
      if (sum > 1) {
        V.shut++;
        return true;
      }
    }
    return false;
  };
  // k: thickness per metre (a sight line is shut at one)
  V.add = function (o) {
    const c = Object.assign({ r0: 1.6, r1: 5.6, grow: 2.4, life: 26, k: 0.32, t: 0, puff: 0, col: 0.88 }, o);
    c.life *= V.wash;
    c.r = size(c);
    c.d = 0;
    if (CL.length > 90) CL.shift();
    CL.push(c);
    return c;
  };

  /* A SALVO. Grenades out of both sides of the turret in a fan toward the threat,
     each bursting a man's height over the ground some thirty metres out. */
  V.pop = function (u, dx, dz) {
    const S = TUBES[u.unitId];
    if (!S) return false;
    if (u._tubes == null) u._tubes = S[1];
    if (u._tubes <= 0) return false;
    u._tubes--;
    u._popT = simT;
    u.backT = simT + 9;
    V.pops++;
    const d = Math.hypot(dx, dz) || 1,
      b = Math.atan2(dx / d, dz / d),
      n = S[0],
      top = u.pos.y + (u.vheight || 2.4) * 0.86;
    for (let i = 0; i < n; i++) {
      const k = (i / (n - 1)) * 2 - 1,
        a = b + k * S[2],
        s = k < 0 ? -1 : 1,
        go = 24 + fxr() * 5,
        T = 1.25 + fxr() * 0.15,
        bx = u.pos.x + Math.cos(b) * s * 1.1,
        bz = u.pos.z - Math.sin(b) * s * 1.1,
        ty = HOST.groundAt(bx + Math.sin(a) * go, bz + Math.cos(a) * go) + 1.6;
      FLY.push({
        x: bx,
        y: top,
        z: bz,
        vx: (Math.sin(a) * go) / T,
        vz: (Math.cos(a) * go) / T,
        vy: (ty - top) / T + 4.9 * T,
        t: -(i % 4) * 0.05,
        T: T,
        tr: 0,
      });
    }
    if (near(u.pos, 600)) {
      M.sfx("shoot_shotgun", u.pos, { volume: 0.7, pitch: 0.6 });
      if (CBZ.munitions && CBZ.munitions.smoke)
        for (let i = 0; i < 6; i++) {
          const s = i & 1 ? 1 : -1;
          try {
            CBZ.munitions.smoke(
              u.pos.x + Math.cos(b) * s * 1.2,
              top,
              u.pos.z - Math.sin(b) * s * 1.2,
              (dx / d) * 5 + fxr(),
              2.4,
              (dz / d) * 5 + fxr(),
              0.4,
              2.4,
              1.6,
              0.5,
              0.9,
              0.9,
              0.88,
              { drag: 2.4 }
            );
          } catch (e) {}
        }
    }
    return true;
  };
  function burst(g) {
    V.add({ x: g.x, y: HOST.groundAt(g.x, g.z) + 2.2, z: g.z, vx: WIND.x, vz: WIND.z, wall: true });
    if (!near(g, 700) || !CBZ.munitions || !CBZ.munitions.fire) return;
    M.sfx("whoosh", g, { volume: 0.35, pitch: 1.5 });
    for (let i = 0; i < 5; i++) {
      const a = fxr() * 6.283;
      try {
        CBZ.munitions.fire(g.x, g.y, g.z, Math.cos(a) * 5, 1 + fxr() * 3, Math.sin(a) * 5, 0.12, 0.5, 0.3 + fxr() * 0.25, 0.9, 1, 0.85, 0.6, {
          drag: 2,
          rise: -2,
        });
      } catch (e) {}
    }
  }
  // what the eye gets: a few big soft puffs kept alive in each cloud while it lasts
  function draw(c, dt) {
    c.puff -= dt;
    if (c.puff > 0 || c.quiet || !near(c, 750) || !CBZ.munitions || !CBZ.munitions.smoke) return;
    const left = c.life - c.t;
    if (left < 3) return;
    const young = c.t < 1.6;
    c.puff = young ? 0.24 : 1.7 + fxr() * 0.6;
    const r = c.r,
      a = 0.8 * Math.min(1, left / (c.life * 0.4)),
      q = c.col - fxr() * 0.06,
      L = young ? 7 : 6.5;
    try {
      CBZ.munitions.smoke(
        c.x + (fxr() - 0.5) * r * 1.1,
        c.y - 0.6 + (fxr() - 0.5) * r * 0.7,
        c.z + (fxr() - 0.5) * r * 1.1,
        c.vx + (fxr() - 0.5),
        0.12,
        c.vz + (fxr() - 0.5),
        young ? 1.4 : r * 0.9,
        r * 1.9,
        Math.min(L, left),
        a,
        q,
        q,
        q * 0.985,
        { drag: 0.6, rise: 0.02, wind: 0.6, fadeIn: young ? 0.1 : 1.4 }
      );
    } catch (e) {}
  }

  /* A MISSILE'S EYE (stepVehShots asks): shut out for half a second it has lost him,
     and goes on to where he was, give or take. */
  V.guide = function (s, dt) {
    const t = s.tgt;
    if (t.lost || t.air || !CL.length) return;
    if (!V.blocks(s.pos.x, s.pos.y, s.pos.z, t.pos.x, t.pos.y + (t.aimY || 1), t.pos.z)) {
      s.dark = 0;
      return;
    }
    s.dark = (s.dark || 0) + dt;
    if (s.dark < 0.45) return;
    const a = lcg() * 6.283,
      r = 5 + lcg() * 13,
      x = t.pos.x + Math.cos(a) * r,
      z = t.pos.z + Math.sin(a) * r;
    V.lost++;
    s.tgt = { lost: true, dead: false, aimY: 0, pos: new THREE.Vector3(x, HOST.groundAt(x, z), z), was: t };
  };
  // something guided is on its way to this hull and still far enough out to do something about
  function inbound(u) {
    for (let k = 0; k < men.length; k++) {
      const o = men[k];
      if (!o.shots || !o.shots.length || o.team === u.team) continue;
      for (let j = 0; j < o.shots.length; j++) {
        const s = o.shots[j];
        if (s.tgt === u && s.t > 0.5 && Math.hypot(s.pos.x - u.pos.x, s.pos.z - u.pos.z) > 130) return s.pos;
      }
    }
    for (let k = 0; k < rockets.length; k++) {
      const r = rockets[k];
      if (r.tgt === u && r.by && r.by.team !== u.team && r.t > 0.35 && Math.hypot(r.pos.x - u.pos.x, r.pos.z - u.pos.z) > 90) return r.pos;
    }
    return null;
  }
  let askT = 0,
    wreckT = 0;
  function crews() {
    const L = typeof PHYS === "object" && PHYS.hulls;
    if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const u = L[i],
        S = TUBES[u.unitId];
      if (!S) continue;
      if (u.rig) u.rig.smokePopped = true; // (the Stryker's rig threw its own, for show: units/vehicles/stryker_apc.js)
      if (u.dead || u.you || !vehCrewN(u) || u._tubes === 0 || simT - (u._popT || -99) < 14 || u.ramp) continue;
      const from = simT - (u._atT || -99) < 1.6 ? u._from : inbound(u);
      if (!from) continue;
      if (u._popAt == null) {
        u._popAt = simT + 0.5 + lcg() * 0.7;
        u._popTo = { x: from.x, z: from.z };
      } // it takes the commander a moment
    }
  }
  function wrecks() {
    for (let k = CL.length - 1; k >= 0; k--) if (CL[k].hull) CL.splice(k, 1);
    M.busy.forEach(function (u) {
      // (every hull on fire, its crew's or nobody's: hulls.js)
      const f = u.blaze;
      if (!f || f.k < (u.dead ? 0.25 : 0.55)) return;
      const k = Math.min(1, f.k * 1.2),
        h = u.vheight || 2.4;
      for (let j = 0; j < 3; j++) {
        const c = V.add({
          x: u.pos.x + WIND.x * j * 7,
          y: u.pos.y + h * 0.9 + j * 3.4,
          z: u.pos.z + WIND.z * j * 7,
          r0: 2 + j * 1.3,
          r1: 2 + j * 1.3,
          k: (0.3 - j * 0.06) * k,
          life: 9,
          t: 1.5,
          quiet: true,
          hull: u,
          vx: 0,
          vz: 0,
        });
        c.r = c.r1;
      }
    });
  }
  M.parts.push(function (dt) {
    if (MASS.I && !MASS.I.veil) MASS.I.veil = V.blocks;
    askT -= dt;
    if (askT <= 0) {
      askT = 0.25;
      crews();
      const L = PHYS.hulls || [];
      for (let i = 0; i < L.length; i++) {
        const u = L[i];
        if (u._popAt != null && simT >= u._popAt) {
          const q = u._popTo;
          u._popAt = null;
          if (!u.dead) V.pop(u, q.x - u.pos.x, q.z - u.pos.z);
        }
      }
    }
    wreckT -= dt;
    if (wreckT <= 0) {
      wreckT = 1;
      wrecks();
    }
    for (let i = FLY.length - 1; i >= 0; i--) {
      const g = FLY[i];
      g.t += dt;
      if (g.t < 0) continue;
      g.vy -= 9.8 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      if (g.t >= g.T) {
        burst(g);
        FLY[i] = FLY[FLY.length - 1];
        FLY.pop();
        continue;
      }
      g.tr -= dt;
      if (g.tr <= 0 && near(g, 260) && CBZ.munitions && CBZ.munitions.smoke) {
        g.tr = 0.07;
        try {
          CBZ.munitions.smoke(g.x, g.y, g.z, 0, 0, 0, 0.12, 0.5, 0.8, 0.5, 0.92, 0.92, 0.9, { drag: 3 });
        } catch (e) {}
      }
    }
    x0 = z0 = 1e9;
    x1 = z1 = -1e9;
    for (let i = CL.length - 1; i >= 0; i--) {
      const c = CL[i];
      if (!c.hull) c.t += dt;
      if (c.t >= c.life) {
        CL.splice(i, 1);
        continue;
      }
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      if (!c.hull) c.r = size(c);
      c.d = c.hull ? c.k : thick(c);
      draw(c, dt);
      if (c.x - c.r < x0) x0 = c.x - c.r;
      if (c.x + c.r > x1) x1 = c.x + c.r;
      if (c.z - c.r < z0) z0 = c.z - c.r;
      if (c.z + c.r > z1) z1 = c.z + c.r;
    }
  });
});
