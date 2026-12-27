"use strict";
/* src/battle/hulls.js — NPC War: WHAT A HIT DOES TO A MACHINE, AND TO ITS CREW.

   units/kit/vehicle.js resolve() says whether a round went in and what it did
   behind the plate; which PART it broke was a roll of the dice (one in five the
   gun, one in five the running gear, one in three a fire, wherever it struck).
   Here the part is the one on the round's way in: every hull has its engine,
   its fuel, its ammunition, its gun and its sights where the real one has them,
   and the turret's go round with the turret.

     running gear   the track is thrown on the side that was hit: the hull slews
                    round on the other one and stops, the shoes lie behind it
     sights         the gunner is on his spare: he lays slower and worse
     engine, fuel   it burns. The crew pulls the bottles; if they do not hold it
                    the fire grows and they get out
     ammunition     a tank with its rounds behind blow-off doors loses the gun
                    and lives; anything else goes up

   A HULL THAT IS LOST IS NOT EMPTY AND NOT FINISHED. The crew climbs out of its
   own hatches, one at a time, over the side, down, and away from it (a man on
   the deck can be shot off it), a squad comes down the ramp a man at a time.
   Then the fire gets to what is stowed: rounds go off one by one, flame stands
   out of the hatches, and at the end the turret leaves the ring.

   Only on NPC War's page. The sim files ask for it by name
   (CBZ.npcwar.machines) and in Gang City there is nobody of that name. */
CBZ.npcwar.onBoot(function () {
  const M = (CBZ.npcwar.machines = {
    parts: [],
    busy: new Set(),
    led: { tracks: 0, optics: 0, fires: 0, out: 0, abandoned: 0, cooks: 0, blown: 0, bailed: 0, ramp: 0 },
  });
  M.step = function (sdt) {
    for (let i = 0; i < M.parts.length; i++) M.parts[i](sdt);
  };
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const sfx = function (n, p, o) {
    const d = Math.sqrt(camDist2(p));
    if (d > 900) return;
    o.dist = d;
    o.ghost = true;
    o.delay = Math.min(2.6, d / 343);
    try {
      CBZ.sfx(n, o);
    } catch (e) {}
  };
  M.sfx = sfx;

  /* ------------------------------------------------------------ WHERE THINGS ARE
     hull space: x left, y up from the ground, z forward; metres. T: it turns with
     the turret. w: the TNT it is worth when all of it goes, kilograms. */
  const LAY = new Map();
  function layout(u) {
    let L = LAY.get(u.unitId);
    if (L) return L;
    const l = u.vlen,
      w = u.vwid,
      h = u.vheight || 2.4,
      d = u.def,
      S = d.stats || {},
      tracked = d.drive === "tracked",
      side = (S.armour && S.armour.side) || 0;
    const id = u.unitId,
      front = id !== "m1_abrams";
    L = {
      tracked: tracked,
      armoured: side >= 14,
      gearY: tracked ? h * 0.44 : h * 0.34,
      gearX: w * 0.7,
      roof: tracked || id === "stryker_apc",
      parts: [],
      W: 0,
      vent: false,
      bottles: side >= 14 ? 2 : 1,
    };
    const box = function (k, x0, y0, z0, x1, y1, z1, T) {
      L.parts.push({ k: k, b: [x0, y0, z0, x1, y1, z1], T: !!T });
    };
    if (front) box("engine", -w * 0.75, h * 0.2, l * 0.42, w * 0.35, h * 0.62, l * 0.98);
    else box("engine", -w * 0.7, h * 0.2, -l, w * 0.7, h * 0.66, -l * 0.42);
    if (id === "m1_abrams") {
      box("fuel", w * 0.3, h * 0.25, l * 0.35, w * 0.9, h * 0.55, l * 0.8);
      box("fuel", -w * 0.9, h * 0.25, l * 0.35, -w * 0.3, h * 0.55, l * 0.8);
      box("ammo", -1.15, h * 0.62, -3.0, 1.15, h, -1.35, true);
      L.vent = true;
      L.W = 9;
      box("gun", -0.45, h * 0.62, 0.6, 0.45, h * 0.95, 2.0, true);
      box("optics", -1.0, h * 0.72, 0.5, -0.4, h * 1.05, 1.7, true);
    } else if (id === "bradley_ifv") {
      box("ammo", -1.1, h * 0.25, -1.3, 1.1, h * 0.6, 0.6);
      L.W = 11;
      box("fuel", -w * 0.8, h * 0.2, -0.4, w * 0.5, h * 0.35, 1.0);
      box("gun", -0.3, h * 0.72, 0.2, 0.4, h, 1.4, true);
      box("optics", -0.8, h * 0.8, 0.1, -0.3, h * 1.05, 1.0, true);
    } else {
      box("fuel", -w, h * 0.18, -l * 0.25, -w * 0.45, h * 0.42, l * 0.2);
      if (id === "stryker_apc") {
        box("ammo", 0.1, h * 0.3, -l * 0.5, w * 0.8, h * 0.62, -l * 0.05);
        L.W = 2.4;
      } else if (/mlrs|patriot|shahed_launcher/.test(id)) {
        box("ammo", -w * 0.9, h * 0.45, -l, w * 0.9, h, l * 0.05);
        L.W = 36;
      } else {
        box("ammo", -w * 0.5, h * 0.4, -l * 0.6, w * 0.5, h * 0.6, -l * 0.2);
        L.W = 0;
      }
      if (d.turret) box("gun", -0.5, h * 0.8, -0.5, 0.5, h * 1.25, 1.4, true);
    }
    LAY.set(u.unitId, L);
    return L;
  }
  M.layout = layout;
  // the turret's middle, in hull space
  function ring(u) {
    const t = u.rig && u.rig.turret;
    return t && t.position ? t.position : null;
  }
  function toRing(u, x, z, out) {
    const p = ring(u),
      a = u.tur ? u.tur.yaw : 0,
      c = Math.cos(a),
      s = Math.sin(a),
      dx = x - (p ? p.x : 0),
      dz = z - (p ? p.z : 0);
    out[0] = dx * c - dz * s;
    out[1] = dx * s + dz * c;
    return out;
  }
  function fromRing(u, x, z, out) {
    const p = ring(u),
      a = u.tur ? u.tur.yaw : 0,
      c = Math.cos(a),
      s = Math.sin(a);
    out[0] = (p ? p.x : 0) + x * c + z * s;
    out[1] = (p ? p.z : 0) - x * s + z * c;
    return out;
  }
  const _v3 = new THREE.Vector3(),
    _r = [0, 0],
    _q = [0, 0];
  function world(u, x, y, z, out) {
    u.group.updateMatrixWorld();
    return (out || _v3).set(x, y, z).applyMatrix4(u.group.matrixWorld);
  }
  M.world = world;
  function through(b, ax, ay, az, dx, dy, dz, pad) {
    let t0 = 0,
      t1 = 1;
    const o = [ax, ay, az],
      d = [dx, dy, dz];
    for (let k = 0; k < 3; k++) {
      const lo = b[k] - pad,
        hi = b[k + 3] + pad;
      if (Math.abs(d[k]) < 1e-6) {
        if (o[k] < lo || o[k] > hi) return false;
        continue;
      }
      let p = (lo - o[k]) / d[k],
        q = (hi - o[k]) / d[k];
      if (p > q) {
        const s = p;
        p = q;
        q = s;
      }
      if (p > t0) t0 = p;
      if (q < t1) t1 = q;
      if (t0 > t1) return false;
    }
    return true;
  }
  /* THE ROUND GOES IN. Called in place of the kit's resolve(): the kit still says
     whether the plate held and what the round had left; what it broke is read off
     the line it took through the hull. */
  M.resolve = function (u, st, zn, th, dmg, hp, fx, fz, by) {
    const D = CBZ.vehicleDrive,
      vs = u.vs,
      was = [vs.mobility, vs.firepower, vs.burning, vs.wreck],
      hp0 = vs.hp;
    const res = D.resolve(vs, st, zn, th, dmg, lcg);
    if (u.drone || u.air || th.cls === "small" || th.cls === "teeth" || res.slat) {
      if (u.air && res.pen) M.airHit && M.airHit(u, res, th, hp);
      return res;
    }
    const L = layout(u),
      c = Math.cos(u.h),
      s = Math.sin(u.h);
    let dx = (fx - u.pos.x) * c - (fz - u.pos.z) * s,
      dz = (fx - u.pos.x) * s + (fz - u.pos.z) * c;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    let ix,
      iy,
      iz,
      H = u.vheight || 2.4;
    if (hp) {
      ix = hp[0];
      iy = hp[1];
      iz = hp[2];
    } else if (zn === "top" || zn === "belly") {
      ix = (lcg() * 2 - 1) * u.vwid * 0.8;
      iz = (lcg() * 2 - 1) * u.vlen * 0.85;
      iy = zn === "top" ? H : 0.3;
    } else {
      const t = Math.min(u.vwid / Math.max(1e-3, Math.abs(dx)), u.vlen / Math.max(1e-3, Math.abs(dz)));
      ix = dx * t;
      iz = dz * t;
      iy = H * (0.2 + lcg() * 0.65);
    }
    // (somewhere along the face it came at, not always dead on the middle of it)
    if (!hp && zn === "side") iz = Math.max(-u.vlen, Math.min(u.vlen, iz + (lcg() * 2 - 1) * u.vlen * 0.7));
    if (!hp && (zn === "front" || zn === "rear")) ix = Math.max(-u.vwid, Math.min(u.vwid, ix + (lcg() * 2 - 1) * u.vwid * 0.6));
    res.hx = ix;
    res.hy = iy;
    res.hz = iz;
    res.seen = true;
    u._from = { x: fx, z: fz };
    if (th.pen >= 150) u._atT = simT;
    const low = iy < L.gearY && Math.abs(ix) > L.gearX,
      big = th.beh || 0;
    vs.mobility = was[0];
    vs.firepower = was[1];
    vs.burning = was[2];
    vs.wreck = was[3];
    let gear = (low && th.pen >= 20 && lcg() < Math.min(0.85, 0.22 + big / 900)) || (res.mobility && (!res.pen || zn === "belly"));
    res.mobility = res.firepower = res.burning = res.wreck = false;
    if (zn === "belly" && big > 300 && lcg() < 0.6) gear = true;
    if (res.pen) {
      vs.hp = hp0 - res.dmg;
      const px = zn === "top" || zn === "belly" ? 0 : -dx,
        py = zn === "top" ? -1 : zn === "belly" ? 1 : 0,
        pz = zn === "top" || zn === "belly" ? 0 : -dz;
      const R = 0.5 + Math.min(5, big / 190),
        k = Math.min(1, big / 620);
      if (big > 60)
        for (let i = 0; i < L.parts.length; i++) {
          const p = L.parts[i];
          let ax = ix,
            az = iz,
            ex = px,
            ez = pz;
          if (p.T) {
            toRing(u, ix, iz, _r);
            toRing(u, ix + px, iz + pz, _q);
            ax = _r[0];
            az = _r[1];
            ex = _q[0] - ax;
            ez = _q[1] - az;
          }
          if (!through(p.b, ax, iy, az, ex * R, py * R, ez * R, 0.18)) continue;
          const r = lcg();
          if (p.k === "engine") {
            if (r < 0.3 + 0.5 * k) vs.mobility = res.mobility = res.engine = true;
            if (lcg() < 0.16 + 0.4 * k) M.ignite(u, "engine", p, by);
          } else if (p.k === "fuel") {
            if (r < 0.12 + 0.45 * k) M.ignite(u, "fuel", p, by);
          } else if (p.k === "gun") {
            if (r < 0.25 + 0.4 * k) vs.firepower = res.firepower = true;
          } else if (p.k === "optics") {
            if (r < 0.7) M.blind(u, p);
          } else if (p.k === "ammo" && r < 0.12 + 0.55 * k) {
            if (L.vent) {
              vs.firepower = res.firepower = true;
              M.cook(u, 0.4 + lcg() * 1.2, by);
              M.ignite(u, "ammo", p, by);
            } else if (L.W > 0 && r > 0.08 + 0.22 * k) {
              M.ignite(u, "ammo", p, by);
              u.blaze.k = Math.max(u.blaze.k, 0.45);
            } // it burns first: they have seconds
            else if (L.W > 0) {
              vs.wreck = vs.burning = res.wreck = res.burning = true;
              u.goes = true;
              vs.hp = Math.min(vs.hp, 0);
            } else M.ignite(u, "ammo", p, by);
          }
        }
      if (vs.hp <= 0) {
        vs.wreck = res.wreck = true;
      }
      res.burning = !was[2] && vs.burning;
    } else if (th.pen >= 20 && !low && iy > H * 0.62 && (zn === "front" || zn === "side") && lcg() < 0.1) {
      for (let i = 0; i < L.parts.length; i++)
        if (L.parts[i].k === "optics") {
          M.blind(u, L.parts[i]);
          break;
        }
    }
    if (gear && !was[0]) {
      vs.mobility = res.mobility = true;
      res.gear = ix >= 0 ? 1 : -1;
      if (L.tracked) M.throwTrack(u, res.gear);
    }
    return res;
  };
  // the primary sight is gone: he uses the telescope beside the gun (gunnery.js reads u.blind)
  M.blind = function (u, p) {
    if (u.blind) return;
    u.blind = true;
    M.led.optics++;
    if (!near(u.pos, 160)) return;
    const b = p.b;
    fromRing(u, (b[0] + b[3]) / 2, b[5], _r);
    const w = world(u, _r[0], (b[1] + b[4]) / 2, _r[1]);
    try {
      CBZ.debris.chips(w.x, w.y, w.z, { kind: "glass", color: 0x9fb4bb, count: 12, size: 0.05, power: 1.8, dir: { x: 0, y: 0.6, z: 0 }, spread: 1 });
    } catch (e) {}
  };

  /* ------------------------------------------------------------ A THROWN TRACK
     The shoes come off the return run and lie in a line behind the wheels on that
     side (one instanced mesh for the field). The hull, driven by one side only,
     comes round toward the dead one and stops. */
  const SH = { cap: 360, n: 0, im: null, fall: [] };
  function shoes() {
    if (SH.im || typeof document === "undefined") return SH.im;
    const g = new THREE.BoxGeometry(0.62, 0.075, 0.16);
    SH.im = new THREE.InstancedMesh(g, CBZ.cmat(0x2c2a27), SH.cap);
    SH.im.castShadow = SH.im.receiveShadow = true;
    SH.im.frustumCulled = false;
    SH.im.userData.dynamic = true;
    SH.im.name = "thrown-tracks";
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < SH.cap; i++) SH.im.setMatrixAt(i, z);
    SH.im.count = SH.cap;
    CBZ.scene.add(SH.im);
    return SH.im;
  }
  M.throwTrack = function (u, side) {
    if (u.trackOff) return;
    u.trackOff = side;
    M.led.tracks++;
    u.slew = Math.abs(u.ds.v) > 0.6 ? { side: side, t: 0.35 + Math.min(1.4, Math.abs(u.ds.v) * 0.12) } : null;
    M.busy.add(u);
    if (u.rig) u.rig.trackOff = side; // (a rig that draws its belts leaves this one off: m1_abrams.js, bradley_ifv.js)
    if (u.slew && near(u.pos, 400)) sfx("explosion", u.pos, { volume: 0.25, pitch: 2.2 });
    if (!near(u.pos, 700) || !shoes()) return;
    const sx = Math.sin(u.h),
      cz = Math.cos(u.h),
      v = u.ds.v < -0.3 ? -1 : 1,
      x0 = side * (u.vwid - 0.33),
      n = 34,
      bend = (fxr() - 0.5) * 0.5;
    for (let i = 0; i < n; i++) {
      // from under the middle road wheels out behind, the tail of it fallen over sideways
      const k = i / (n - 1),
        z = (0.35 - k * 1.9) * u.vlen * v,
        off = x0 + side * bend * k * k * 1.6 + (fxr() - 0.5) * 0.03;
      const wx = u.pos.x + sx * z + cz * off,
        wz = u.pos.z + cz * z - sx * off,
        late = Math.max(0, k - 0.35);
      SH.fall.push({
        i: SH.n++ % SH.cap,
        x: wx,
        z: wz,
        y: 0.9 * (k > 0.35 ? 1 : 0.02),
        t: -late * 0.55,
        h: u.h + (fxr() - 0.5) * 0.16 + bend * k * side * 0.6,
        r: k > 0.8 ? (fxr() - 0.5) * 0.7 : 0,
        down: false,
      });
    }
  };
  const _m4 = new THREE.Matrix4(),
    _qt = new THREE.Quaternion(),
    _qe = new THREE.Euler(0, 0, 0, "YXZ"),
    _p3 = new THREE.Vector3(),
    _s3 = new THREE.Vector3(1, 1, 1);
  function stepShoes(dt) {
    const L = SH.fall;
    if (!L.length) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i];
      q.t += dt;
      const g = HOST.groundAt(q.x, q.z) + 0.05,
        y = Math.max(0, q.y - 4.9 * Math.max(0, q.t) * Math.max(0, q.t));
      _qe.set(y > 0.02 ? q.r : q.r * 0.3, q.h, y > 0.02 ? q.r : 0);
      _m4.compose(_p3.set(q.x, g + y, q.z), _qt.setFromEuler(_qe), _s3);
      SH.im.setMatrixAt(q.i, _m4);
      if (y <= 0) {
        L[i] = L[L.length - 1];
        L.pop();
      }
    }
    SH.im.instanceMatrix.needsUpdate = true;
  }

  /* ------------------------------------------------------------ FIRE */
  M.ignite = function (u, kind, part, by) {
    u.vs.burning = true;
    if (u.blaze) {
      u.blaze.k = Math.min(1, u.blaze.k + 0.25);
      return;
    }
    const b = part ? part.b : [-0.5, 1, -0.5, 0.5, 1.6, 0.5],
      L = layout(u);
    u.blaze = {
      kind: kind,
      k: kind === "engine" ? 0.14 : 0.26,
      T: !!(part && part.T),
      x: (b[0] + b[3]) / 2,
      y: b[4],
      z: (b[2] + b[5]) / 2,
      t: 0,
      bottles: L.bottles,
      next: 1.4 + lcg() * 1.6,
      by: by || null,
      fx: 0,
    };
    M.led.fires++;
    M.busy.add(u);
  };
  function blazeAt(u, out) {
    const f = u.blaze;
    if (f.T) {
      fromRing(u, f.x, f.z, _r);
      return world(u, _r[0], f.y, _r[1], out);
    }
    return world(u, f.x, f.y, f.z, out);
  }
  const _w = new THREE.Vector3();
  function stepBlaze(u, dt) {
    const f = u.blaze,
      live = !u.dead;
    f.t += dt;
    if (live) {
      f.k = Math.min(1, f.k + dt * (f.kind === "engine" ? 0.034 : 0.05));
      if (f.t >= f.next && f.bottles > 0) {
        f.bottles--;
        f.next = f.t + 2.6 + lcg() * 2.4;
        const held = lcg() < (f.kind === "engine" ? 0.55 : f.kind === "ammo" ? 0.3 : 0.38) * (f.k < 0.5 ? 1 : 0.55);
        if (near(u.pos, 400) && CBZ.munitions && CBZ.munitions.smoke) {
          // the bottle: white fog driven out of the grilles
          blazeAt(u, _w);
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * 6.283;
            try {
              CBZ.munitions.smoke(
                _w.x,
                _w.y,
                _w.z,
                Math.cos(a) * 3.4,
                0.8 + fxr(),
                Math.sin(a) * 3.4,
                0.5,
                3 + fxr() * 1.6,
                2.4 + fxr(),
                0.55,
                0.93,
                0.94,
                0.95,
                { drag: 2.4, rise: 0.2 }
              );
            } catch (e) {}
          }
          sfx("whoosh", u.pos, { volume: 0.4, pitch: 0.7 });
        }
        if (held) {
          u.blaze = null;
          u.vs.burning = false;
          u.steam = 14;
          M.led.out++;
          return;
        }
      }
      // it has got away from them: everybody out
      if (f.k > 0.62 || (!f.bottles && f.k > 0.44 && f.t > f.next - 0.6)) {
        u._abandoned = true;
        M.led.abandoned++;
        killMan(u, { by: f.by });
        return;
      }
    } else if (u.burnT > 0) f.k = Math.min(1, f.k + dt * 0.05);
    else {
      f.k -= dt * 0.04;
      if (f.k <= 0) {
        u.blaze = null;
        return;
      }
    }
    // flames that say how far it has got (the rigs draw their own smoke column)
    f.fx -= dt;
    if (f.fx > 0 || !near(u.pos, 420) || !CBZ.munitions || !CBZ.munitions.fire) return;
    f.fx = 0.05 + 0.1 * (1 - f.k);
    blazeAt(u, _w);
    const s = 0.5 + f.k * 1.3;
    try {
      if (!u.flamed)
        CBZ.munitions.fire(
          _w.x + (fxr() - 0.5) * s * 1.2,
          _w.y - 0.1,
          _w.z + (fxr() - 0.5) * s * 1.2,
          (fxr() - 0.5) * 0.6,
          1.4 + 2.4 * f.k * fxr(),
          (fxr() - 0.5) * 0.6,
          0.35 * s,
          1.1 * s,
          0.4 + fxr() * 0.35,
          0.8,
          1,
          0.42 + fxr() * 0.24,
          0.1,
          { drag: 0.7, rise: 1.6, wind: 0.5 }
        );
      if (fxr() < 0.35)
        CBZ.munitions.smoke(
          _w.x,
          _w.y + 0.5,
          _w.z,
          (fxr() - 0.5) * 0.8,
          2.2 + fxr() * 1.4,
          (fxr() - 0.5) * 0.8,
          0.8 * s,
          5 * s,
          5 + fxr() * 3,
          0.42 * Math.min(1, 0.4 + f.k),
          0.06,
          0.055,
          0.05,
          { drag: 0.5, rise: 0.5, wind: 1 }
        );
    } catch (e) {}
  }

  /* ------------------------------------------------------------ WHAT WAS STOWED
     (jets) flame stands out of every open hatch while the propellant burns, and
     rounds go off in it, singly, then in handfuls; (bang) whatever is left goes
     at once. Behind blow-off doors there is no bang: it burns out through them. */
  M.cook = function (u, wait, by) {
    if (u.cook) return;
    u.cook = { at: simT + wait, t: 0, dur: 0, pop: 0, jet: 0, by: by || null };
    M.busy.add(u);
  };
  function stowed(u) {
    let n = 0,
      a = 0;
    for (let k = 0; k < u.wpn.length; k++) {
      const W = u.wpn[k],
        full = W.w.ammo;
      if (W.w.kind === "mg" || !(full > 0) || !(full < 1e8)) continue;
      n++;
      a += Math.max(0, W.ammo) / full;
    }
    return n ? a / n : 1;
  }
  function hatches(u) {
    if (u._hat) return u._hat;
    const L = layout(u),
      out = [],
      H = u.vheight || 2.4;
    if (L.vent)
      return (u._hat = [
        [-0.78, H, -2.1, 1],
        [0.78, H, -2.1, 1],
        [0, H, -0.6, 1],
      ]);
    for (let k = 0; k < u.seats.length && out.length < 4; k++) {
      const s = u.seats[k];
      if (s.crew && s.pos) out.push([s.pos[0], L.roof ? H * 0.92 : (s.pos[1] || 1.5) + 0.3, s.pos[2], 0]);
    }
    return (u._hat = out.length ? out : [[0, H * 0.8, 0, 0]]);
  }
  // (flames.js draws the near ones: where the fire is, the engine deck, and the hatches)
  M.blazeAt = blazeAt;
  M.vents = function (u) {
    return hatches(u).length;
  };
  M.deckAt = function (u, out) {
    return world(u, 0, (u.vheight || 2.4) * 0.62, (u.blaze && u.blaze.z > 0 ? -0.55 : 0.5) * (u.vlen || 3), out);
  };
  M.ventAt = function (u, i, out) {
    const q = hatches(u)[i] || hatches(u)[0];
    if (!q[3]) return world(u, q[0], q[1], q[2], out);
    fromRing(u, q[0], q[2], _r);
    return world(u, _r[0], q[1], _r[1], out);
  };
  function stepCook(u, dt) {
    const C = u.cook,
      L = layout(u);
    if (simT < C.at || C.done) return;
    if (!C.dur) {
      C.dur = (L.vent ? 5 : 2.2) + lcg() * 3;
      C.left = stowed(u);
      M.led.cooks++;
      if (!u.dead && !L.vent) {
        C.done = true;
        return;
      }
    }
    C.t += dt;
    C.pop -= dt;
    C.jet -= dt;
    const k = Math.min(1, C.t / 1.1) * Math.min(1, (C.dur - C.t) / 0.8 + 0.15),
      show = near(u.pos, 600) && CBZ.munitions && CBZ.munitions.fire;
    if (C.jet <= 0 && show) {
      C.jet = 0.045;
      const H = hatches(u);
      for (let i = 0; i < H.length; i++) {
        const q = H[i];
        let x = q[0],
          z = q[2];
        if (q[3]) {
          fromRing(u, x, z, _r);
          x = _r[0];
          z = _r[1];
        }
        const w = world(u, x, q[1], z, _w),
          v = (9 + fxr() * 8) * (0.4 + 0.6 * k);
        try {
          if (!u.flamed || fxr() < 0.2)
            CBZ.munitions.fire(
              w.x,
              w.y,
              w.z,
              (fxr() - 0.5) * 1.6,
              v,
              (fxr() - 0.5) * 1.6,
              0.35,
              1.7 + 1.5 * k,
              0.32 + fxr() * 0.16,
              0.95,
              1,
              0.62 + fxr() * 0.2,
              0.24,
              { drag: 1.3, rise: 0, wind: 0.3 }
            );
          if (i === 0 && fxr() < 0.4)
            CBZ.munitions.smoke(w.x, w.y + 3, w.z, (fxr() - 0.5) * 2, 7, (fxr() - 0.5) * 2, 1.4, 9, 7, 0.5, 0.07, 0.065, 0.06, {
              drag: 0.6,
              rise: 0.5,
            });
        } catch (e) {}
      }
      if (CBZ.blastFlash && fxr() < 0.3) {
        try {
          CBZ.blastFlash(u.pos.x, u.pos.y + 4, u.pos.z, 1.6 * k, 30);
        } catch (e) {}
      }
    }
    if (C.pop <= 0) {
      C.pop = 0.12 + fxr() * 0.5;
      sfx(fxr() < 0.3 ? "explosion" : "shoot_shotgun", u.pos, { volume: 0.4 + 0.3 * fxr(), pitch: 0.8 + fxr() * 0.9 });
      if (near(u.pos, 300) && CBZ.debris && CBZ.debris.chips)
        try {
          CBZ.debris.chips(u.pos.x, u.pos.y + (u.vheight || 2.4), u.pos.z, {
            kind: "metal",
            color: 0xffa040,
            count: 4,
            size: 0.06,
            power: 4.5,
            dir: { x: fxr() - 0.5, y: 1.2, z: fxr() - 0.5 },
            spread: 1.2,
          });
        } catch (e) {}
    }
    if (C.t < C.dur) return;
    C.done = true;
    for (let j = 0; j < u.wpn.length; j++) if (u.wpn[j].w.kind !== "mg") u.wpn[j].ammo = 0;
    if (L.vent && !u.dead) return;
    M.bang(u, Math.max(0.2, C.left == null ? 1 : C.left), C.by);
  }
  M.bang = function (u, left, by) {
    const L = layout(u);
    if (u.blown || !(L.W > 0)) return;
    u.blown = true;
    M.led.blown++;
    const W = Math.max(0.6, L.W * left);
    try {
      STUDIO.boom({ x: u.pos.x, y: u.pos.y + (u.vheight || 2.4) * 0.8, z: u.pos.z }, { W: W, kind: "carcook", by: by || null });
    } catch (e) {}
    if (u.rig && u.rig.blow) {
      try {
        u.rig.blow();
      } catch (e) {}
    } // the turret off its ring (each rig its own)
    vehKillFx(u, true);
    u.burnT = Math.max(u.burnT || 0, 70 + lcg() * 50);
    u.vs.burning = true;
    if (!u.blaze) M.ignite(u, "ammo", null, by);
    if (u.blaze) u.blaze.k = 1;
  };

  /* ------------------------------------------------------------ OUT OF IT
     lost(): vehicles.js vehicleWrecked asks here who gets out and what burns. */
  M.lost = function (u, imp, cat) {
    const L = layout(u),
      fire = u.vs.burning || cat,
      by = (imp && imp.by) || (u.blaze && u.blaze.by) || null;
    if (u.goes) cat = true;
    u.burnT = fire ? 70 + lcg() * 80 : 0;
    if (fire && !u.blaze)
      M.ignite(
        u,
        "fuel",
        L.parts.find(function (p) {
          return p.k === "fuel";
        }),
        by
      );
    if (u.blaze && cat) u.blaze.k = Math.max(u.blaze.k, 0.6);
    M.exits(u, cat && !u._abandoned);
    if (u.goes) M.bang(u, stowed(u), by);
    else if (fire && L.W > 0 && !(u.cook && u.cook.done)) {
      u.cook = null;
      M.cook(u, 7 + lcg() * 24, by);
    }
    M.busy.add(u);
  };
  /* THE CREW, BY THEIR OWN HATCHES. Who lives is what it was (vehBailOut); how he
     gets out is a climb: up through the hatch, across the deck to the side away
     from the fire, down, and he is a man of the infantry from there. One man to a
     hatch at a time. A truck's crew steps out of its doors. */
  const LIST = (M.out = []);
  M.exits = function (u, cat) {
    const L = layout(u),
      t = u._from || (u.tgt && u.tgt.pos) || null,
      busy = {};
    let sd = lcg() < 0.5 ? 1 : -1;
    if (t) {
      const a = (t.x - u.pos.x) * Math.cos(u.h) - (t.z - u.pos.z) * Math.sin(u.h);
      if (Math.abs(a) > 3) sd = a > 0 ? -1 : 1;
    }
    for (let k = 0; k < u.seats.length; k++) {
      const seat = u.seats[k];
      if (!seat.man && !seat.implicit) continue;
      const lives = lcg() < (cat ? 0.3 : 0.85),
        held = seat.man,
        p = seat.pos || [0, 1.5, 0];
      seat.implicit = false;
      if (held) CBZ.vehicleDrive.unseat(u.seats, seat);
      seat.man = null;
      if (!lives) {
        if (held) {
          held.dead = true;
          held.hp = 0;
          DEADN[held.team] = (DEADN[held.team] || 0) + 1;
          if (held.group) STUDIO.drop(held.group);
        }
        continue;
      }
      const x = { u: u, man: held, i: held ? held.i : spawnCount[u.team]++, hp: 0.35 + lcg() * 0.5, side: sd, t: 0, stage: 0 };
      let door;
      if (u.air) {
        x.way = "door";
        x.side = k & 1 ? 1 : -1;
        door = "air" + x.side;
      } else if (!seat.crew) {
        door = "rear";
        x.way = "rear";
      } else if (!L.roof) {
        x.way = "door";
        x.side = p[0] >= 0 ? 1 : -1;
        if (Math.abs(p[0]) < 0.2) x.way = "roof";
        door = x.way + x.side;
      }
      // the gunner has no hatch of his own: he follows the commander out of his
      else {
        x.way = "roof";
        door = seat.seat === "gunner" ? "commander" : seat.seat;
      }
      const own =
        door === "commander"
          ? (
              u.seats.find(function (q) {
                return q.seat === "commander";
              }) || seat
            ).pos || p
          : p;
      x.p = [own[0], own[1], own[2]];
      x.T = x.way === "roof" && !!ring(u) && seat.seat !== "driver" && L.tracked;
      x.wait = simT + (busy[door] || 0.5 + lcg() * 0.9);
      busy[door] = (busy[door] || 0.7) + (x.way === "rear" ? 0.45 : 1.25);
      if (seat.seat === "gunner" && busy.commander) x.wait += 0.35;
      LIST.push(x);
    }
  };
  // a point of the hull now, in the world, hatch space turned with the turret as it stands
  function spot(x, lx, ly, lz, out) {
    if (x.T) {
      fromRing(x.u, lx - (ring(x.u) ? ring(x.u).x : 0), lz - (ring(x.u) ? ring(x.u).z : 0), _r);
      lx = _r[0];
      lz = _r[1];
    }
    return world(x.u, lx, ly, lz, out);
  }
  const ease = function (k) {
    return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  };
  function begins(x) {
    const u = x.u;
    let m = x.man;
    if (!m) {
      m = makeMan(u.team, x.i);
      if (!m) return false;
    } else m.inVeh = null;
    m.hp = Math.max(8, m.hp * x.hp);
    x.man = m;
    if (!x.quiet) {
      m.supp = Math.min(SUPP_CAP, (m.supp || 0) + 0.8);
      M.led.bailed++;
    }
    if (!near(u.pos, 260)) {
      landed(u, x, m);
      return true;
    }
    const H = u.vheight || 2.4,
      L = layout(u),
      deck = L.roof ? H * (u.unitId === "m1_abrams" ? 0.6 : 0.72) : (x.p[1] || 1.5) - 0.9;
    x.a = new THREE.Vector3();
    x.b = new THREE.Vector3();
    x.c = new THREE.Vector3();
    x.d = new THREE.Vector3();
    if (x.way === "rear") {
      spot(x, (lcg() - 0.5) * 0.7, H * 0.32, -u.vlen + 0.2, x.a);
      x.b.copy(x.a);
      spot(x, (lcg() - 0.5) * 1.2, H * 0.2, -u.vlen - 0.7, x.c);
      world(u, (lcg() - 0.5) * 2.4, 0, -u.vlen - 1.9, x.d);
      x.T3 = [0.01, 0.4, 0.3];
    } else if (x.way === "door") {
      spot(x, x.side * (u.vwid - 0.35), deck, x.p[2], x.a);
      x.b.copy(x.a);
      spot(x, x.side * (u.vwid + 0.12), deck, x.p[2] - 0.2, x.c);
      world(u, x.side * (u.vwid + 0.95), 0, x.p[2] - 0.5, x.d);
      x.T3 = [0.25, 0.35, 0.4];
    } else {
      const rim = x.T || x.p[1] > H * 0.55 ? H * 0.95 : H * 0.66;
      spot(x, x.p[0], rim - 1.15, x.p[2], x.a);
      spot(x, x.p[0], rim - 0.06, x.p[2], x.b);
      _r[0] = x.p[0];
      _r[1] = x.p[2];
      if (x.T) fromRing(u, x.p[0] - ring(u).x, x.p[2] - ring(u).z, _r);
      const z = Math.max(-u.vlen * 0.8, Math.min(u.vlen * 0.8, _r[1] - 0.6));
      world(u, x.side * (u.vwid - 0.28), deck, z, x.c);
      world(u, x.side * (u.vwid + 0.85), 0, z - 0.4, x.d);
      x.T3 = [0.85, 0.35 + x.b.distanceTo(x.c) / 2.6, 0.5];
    }
    x.d.y = HOST.groundAt(x.d.x, x.d.z);
    x.T3[2] = Math.max(0.28, Math.sqrt(Math.max(0.1, x.c.y - x.d.y + 0.12) / 4.9) + 0.12);
    m.pos.copy(x.a);
    m.group.visible = true;
    m.yaw = Math.atan2(x.d.x - x.a.x, x.d.z - x.a.z);
    m.group.rotation.set(0, m.yaw, 0);
    m.target.set(x.d.x, 0, x.d.z);
    m.home = { x: x.d.x, z: x.d.z };
    m._exit = x;
    if (m._weaponProp) m._weaponProp.visible = false;
    x.core = M.enlist(m, x.a, !u.cv);
    return true;
  }
  /* EVERYBODY NEAR THERE GOES FLAT: something is coming down on them, or a flare has opened
     over them. k: the share who do. team: only that side's; moving: only those caught on their feet. */
  const _fn = [];
  M.flatNear = function (x, z, r, k, team, moving) {
    const I = MASS.on && MASS.I;
    if (!I || !I.flat) return 0;
    const C = STORE.cols;
    let n = 0;
    const go = function (row) {
      if (moving && C.vx[row] * C.vx[row] + C.vz[row] * C.vz[row] < 0.5) return;
      if (lcg() < k && I.flat(row)) n++;
    };
    _fn.length = 0;
    if (team !== "blue") MASS.nearRows("red", x, z, r, _fn);
    if (team !== "red") MASS.nearRows("blue", x, z, r, _fn);
    for (let i = 0; i < _fn.length; i += 2) go(_fn[i].row);
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m.puppet && !m.dead && m.row != null && (!team || m.team === team) && Math.hypot(m.pos.x - x, m.pos.z - z) < r) go(m.row);
    } // (those with a body near the lens)
    return n;
  };
  /* A MAN THE PAGE MOVES ITSELF FOR NOW (climbing out, serving a mortar). He is a row
     of the infantry the moment he shows, seen and shot at, in his own body; MASS.adopt
     hands him over when he is done. True: he is one of the core's. */
  M.enlist = function (m, at, core) {
    if (MASS.on && MASS_GUNS[pickGun(gunChoiceAt(m.team, m.i), m.i)] && core) {
      VEH.out[m.team + ":" + m.i] = true;
      if (m._mc) {
        ARMY[m.team].p0 -= m._mw;
        ARMY[m.team].men0--;
      }
      const r = massAddRow(m.team, m.i, { x: at.x, z: at.z }, 1),
        C = STORE.cols;
      STORE.ref[r] = m;
      m.row = r;
      m.puppet = true;
      C.tier[r] = 0;
      C.cap[r] = Math.max(0.3, Math.min(1, m.hp / (m.maxHp || 100)));
      m._mc = 1;
      m._mw = (MASS.unitOf[C.unit[r]] || {}).w || 1;
      const hp = m.hp,
        mx = m.maxHp;
      MASS.release(m);
      m.hp = hp;
      m.maxHp = mx;
      men.push(m);
      return true;
    }
    if (STORE && (m.row == null || m.row < 0)) {
      m.row = STORE.alloc(m.team, "man");
      STORE.sync(m.row, m);
      if (MASS.on) STORE.cols.squad[m.row] = massSquadId(m.team, m.sq);
    }
    const S = (squads[m.team][m.sq] = squads[m.team][m.sq] || []);
    if (S.indexOf(m) < 0) S.push(m);
    men.push(m);
    return false;
  };
  // too far off to be watched climbing: he is on the ground behind it
  function landed(u, x, m) {
    if (x.quiet && u.ramp) u.ramp.pend--;
    vehPutOnField(u, m, (u._outN = (u._outN || 0) + 1));
    const o = MASS.outNow;
    if (!o || !o.length) return;
    const r = o.pop();
    if (x.quiet) book(u, r);
    else runFrom(u, r, STORE.cols.x[r], STORE.cols.z[r]);
  }
  // the squad off the ramp: to either side of the tail, down, until the last man is out; then into a line
  function book(u, r) {
    const R = u.ramp;
    if (!R) {
      (MASS.outNow || (MASS.outNow = [])).push(r);
      MASS.fresh = true;
      return;
    }
    const k = R.rows.push(r) - 1,
      sd = k & 1 ? 1 : -1,
      a = -u.vlen - 1.5 + (k >> 1) * 1.6,
      b = sd * (u.vwid + 2.2 + (k >> 1) * 1.7),
      s = Math.sin(u.h),
      c = Math.cos(u.h);
    goTo(r, u.pos.x + s * a + c * b, u.pos.z + c * a - s * b);
    MASS.fresh = true;
  }
  function goTo(r, x, z) {
    const C = STORE.cols;
    if (!C.dgs) return;
    C.dgx[r] = x;
    C.dgz[r] = z;
    C.dgt[r] = MASS.I ? MASS.I.simT : 0;
    C.dgs[r] = 2;
  }
  function runFrom(u, r, x, z) {
    const dx = x - u.pos.x,
      dz = z - u.pos.z,
      d = Math.hypot(dx, dz) || 1,
      go = 15 + lcg() * 9,
      a = (lcg() - 0.5) * 0.9,
      c = Math.cos(a),
      s = Math.sin(a);
    goTo(r, x + ((dx * c - dz * s) / d) * go, z + ((dx * s + dz * c) / d) * go);
    MASS.fresh = true;
  }
  // step.js stepMan: a man on his way out is moved by this and by nothing else
  M.exitStep = function (m, dt) {
    const x = m._exit;
    if (x.post) {
      x.post(m, x, dt);
      return;
    } // (at his mortar: mortars.js)
    const T = x.T3;
    x.t += dt;
    m.tgt = null;
    m.speed = 0;
    m.sees = false;
    if (x.stage === 0) {
      const k = x.t / T[0];
      m.pos.lerpVectors(x.a, x.b, ease(k));
      pose(m, "hatchUp", k);
      m.stance = "stand";
      if (k >= 1) {
        x.stage = 1;
        x.t = 0;
      }
    } else if (x.stage === 1) {
      const k = x.t / T[1];
      m.pos.lerpVectors(x.b, x.c, ease(k));
      if (x.way === "roof") m.pos.y += 0.1 * Math.sin(Math.PI * Math.min(1, k));
      m.stance = "crouch";
      m.speed = x.way === "roof" ? 1.6 : 2.2;
      pose(m, "hatchOver", k);
      if (k >= 1) {
        x.stage = 2;
        x.t = 0;
        x.y0 = m.pos.y;
      }
    } else if (x.stage === 2) {
      // off the edge: a hop and the fall
      const t = x.t,
        TT = T[2],
        k = Math.min(1, t / TT),
        g = HOST.groundAt(m.pos.x, m.pos.z);
      m.pos.x = x.c.x + (x.d.x - x.c.x) * k;
      m.pos.z = x.c.z + (x.d.z - x.c.z) * k;
      const v0 = (x.d.y - x.y0) / TT + 4.9 * TT;
      m.pos.y = Math.max(g, x.y0 + v0 * t - 4.9 * t * t);
      m.stance = "stand";
      pose(m, "hatchDrop", k);
      if (k >= 1) {
        x.stage = 3;
        x.t = 0;
        m.pos.y = g;
      }
    } else {
      m.pos.y = HOST.groundAt(m.pos.x, m.pos.z);
      m.stance = "crouch";
      pose(m, null);
      if (x.t > 0.28) done(m, x);
    }
    if (x.stage < 3) {
      const w = Math.atan2(x.d.x - x.b.x, x.d.z - x.b.z),
        e = CBZ.vehicleDrive.wrap(w - m.yaw);
      m.yaw += e * Math.min(1, dt * 8);
      m.group.rotation.set(0, m.yaw, 0);
    }
  };
  function pose(m, n, k) {
    const ch = m.char;
    if (!ch) return;
    ch._climb = k || 0;
    if (ch.pose !== n && (n || /^hatch/.test(ch.pose || ""))) ch.pose = n;
  }
  function done(m, x) {
    m._exit = null;
    pose(m, null);
    m.stance = "stand";
    m.thinkAt = simT;
    const u = x.u;
    if (x.quiet && u.ramp) u.ramp.pend--;
    if (x.core && m.row != null) {
      MASS.adopt(m);
      STORE.cols.heading[m.row] = m.yaw;
      if (x.quiet) book(u, m.row);
      else runFrom(u, m.row, m.pos.x, m.pos.z);
      return;
    }
    // (a man with a launcher is the page's own: away from what is burning beside him)
    const dx = m.pos.x - u.pos.x,
      dz = m.pos.z - u.pos.z,
      d = Math.hypot(dx, dz) || 1,
      go = 12 + lcg() * 9;
    m.target.set(m.pos.x + (dx / d) * go, 0, m.pos.z + (dz / d) * go);
    m.slot = "push";
    m.cvTask = { kind: "cover", x: m.target.x, z: m.target.z, pace: 5.4, until: simT + 5 };
  }
  // shot on the deck: he goes over the side
  function offDeck(m, x, dt) {
    if (x.stage < 2) {
      x.stage = 2;
      x.t = 0;
      x.y0 = m.pos.y;
      x.c.copy(m.pos);
    }
    const g = HOST.groundAt(x.d.x, x.d.z);
    x.t += dt;
    const k = Math.min(1, x.t / 0.55);
    m.pos.x = x.c.x + (x.d.x - x.c.x) * k;
    m.pos.z = x.c.z + (x.d.z - x.c.z) * k;
    m.pos.y = Math.max(g, x.y0 - 4.9 * x.t * x.t);
    if (k >= 1 && m.pos.y <= g + 0.01) {
      m._exit = null;
      return true;
    }
    return false;
  }

  /* THE SQUAD, DOWN THE RAMP. (vehDismount put all six behind the hull in the same
     step.) The hull stands still until the last man is off it. */
  M.dismount = function (u) {
    if (u.cv || u.air || u.force || !MASS.on || u.dead) return false;
    if (!u.ramp) {
      u.ramp = { at: simT + 0.5, pend: 0, rows: [], end: 0 };
      M.busy.add(u);
      u.dismounted = layout(u).armoured;
    }
    return true;
  };
  function stepRamp(u) {
    const R = u.ramp;
    if (u.dead) {
      u.ramp = null;
      return;
    }
    u.target.set(u.pos.x, 0, u.pos.z);
    if (Math.abs(u.ds.v) > 0.7) {
      R.at = simT + 0.4;
      return;
    }
    if (simT < R.at) return;
    let seat = null;
    for (let k = 0; k < u.seats.length; k++)
      if (!u.seats[k].crew && u.seats[k].man) {
        seat = u.seats[k];
        break;
      }
    if (!seat) {
      u.dismounted = true;
      if (!R.end) R.end = simT + 5;
      if (R.pend > 0 && simT < R.end) return;
      const C = STORE.cols;
      u.ramp = null;
      for (let i = 0; i < R.rows.length; i++) {
        C.dgs[R.rows[i]] = 0;
        (MASS.outNow || (MASS.outNow = [])).push(R.rows[i]);
      }
      MASS.fresh = true;
      return;
    }
    const man = CBZ.vehicleDrive.unseat(u.seats, seat);
    R.at = simT + 0.38 + lcg() * 0.2;
    M.led.ramp++;
    R.pend++;
    LIST.push({
      u: u,
      man: man,
      i: man.i,
      hp: 1,
      side: 1,
      t: 0,
      stage: 0,
      way: "rear",
      p: seat.pos || [0, 1.5, 0],
      T: false,
      wait: simT,
      quiet: true,
    });
  }
  // what the crew does before it thinks about anything else (vehicles.js thinkVehicle)
  M.orders = function (u) {
    if (u.ramp) {
      u.target.set(u.pos.x, 0, u.pos.z);
      u.slot = u.tgt && u.sees ? "fire" : "hold";
      u.backUp = false;
      return true;
    }
    if ((u.blaze || simT < (u.backT || 0)) && !u.vs.mobility) {
      // on fire, or behind his own smoke: back, nose to it
      const t = u.tgt && !u.tgt.dead ? u.tgt.pos : objectiveOf(u),
        dx = u.pos.x - t.x,
        dz = u.pos.z - t.z,
        d = Math.hypot(dx, dz) || 1;
      u.target.set(u.pos.x + (dx / d) * 34, 0, u.pos.z + (dz / d) * 34);
      u.backUp = true;
      u.slot = "fallback";
      return true;
    }
    return false;
  };

  /* ------------------------------------------------------------ THE STEP */
  M.parts.push(function (dt) {
    stepShoes(dt);
    for (let i = LIST.length - 1; i >= 0; i--) {
      const x = LIST[i];
      if (simT < x.wait) continue;
      LIST.splice(i, 1);
      try {
        begins(x);
      } catch (e) {
        console.warn("[hulls] out", e);
      }
    }
    for (let i = men.length - 1; i >= 0; i--) {
      const m = men[i];
      const x = m._exit;
      if (!x || x.post || !(m.dead || m.downed)) continue;
      if (x.quiet && x.u.ramp) {
        x.u.ramp.pend--;
        x.quiet = false;
      }
      if (m.ragdoll || m.bodyfall) m._exit = null;
      else offDeck(m, x, dt);
    }
    M.busy.forEach(function (u) {
      if (u.slew) {
        const q = u.slew;
        q.t -= dt;
        u.h = CBZ.vehicleDrive.wrap(u.h + q.side * Math.min(1.1, Math.abs(u.ds.v) * 0.2) * dt * (u.ds.v < 0 ? -1 : 1));
        if (q.t <= 0 || Math.abs(u.ds.v) < 0.2) u.slew = null;
      }
      if (u.ramp) stepRamp(u);
      if (u.blaze) stepBlaze(u, dt);
      if (u.cook) stepCook(u, dt);
      if (u.steam > 0) {
        u.steam -= dt;
        if (near(u.pos, 300) && fxr() < dt * 7) {
          world(u, 0, (u.vheight || 2.4) * 0.6, layout(u).parts[0].b[2] + 0.6, _w);
          try {
            CBZ.munitions.smoke(_w.x, _w.y, _w.z, 0, 1.2, 0, 0.5, 3.2, 3.5, 0.3, 0.7, 0.7, 0.7, { rise: 0.4 });
          } catch (e) {}
        }
      }
      if (!u.slew && !u.ramp && !u.blaze && !(u.steam > 0) && (!u.cook || u.cook.done)) M.busy.delete(u);
    });
  });
});
