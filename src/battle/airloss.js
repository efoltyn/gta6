"use strict";
/* src/battle/airloss.js — NPC War: AN AIRCRAFT IS HIT, AND THEN WHAT.

   An aircraft that was lost stopped flying in the same instant and fell like a
   stone, turning over, with everybody in it dead before it reached the ground.

     engine      a helicopter whose engines are gone still has a rotor, and the
                 air going up through it keeps it turning: the pilot puts the
                 collective down, glides, pulls the nose up over the last few
                 metres and sets it down hard. They get out of it
     tail rotor  nothing holds the body against the turning of the blades: it goes
                 round, faster and faster, smoking, and comes down wherever that is
     the lot     a missile in the middle of it: it breaks up where it is
     jets        roll over burning along the line they were flying. The pilot
                 pulls the handle, goes up on his seat and comes down under a
                 canopy, and is a man of the infantry when he has got rid of it

   NPC War's page only (CBZ.npcwar.machines). vehicles.js stepWreck asks. */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    L = M.led;
  L.glides = 0;
  L.spins = 0;
  L.ejected = 0;
  L.landed = 0;
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const CREW = { f35: 1, harrier: 1, f16: 1, f15: 2, rafale: 1, b2_spirit: 2, b52: 4 }; // seats that go up
  const JET_EJECT = 0.72;

  // vehicles.js vehicleWrecked: how it goes down. True: it is not finished yet, leave its paint alone
  M.airLost = function (u, imp) {
    const rotor = u.def.drive === "rotor",
      S = u.def.stats || {},
      th = (imp && imp.threat) || {},
      r = lcg();
    const all = !u._abandoned && (u.vs.hp < -u.maxHp * 0.45 || (/atgm|sam|aam/.test(th.cls || "") && r < 0.45));
    const g = (u.fall = {
      mode: "drop",
      t: 0,
      w: 0,
      dir: lcg() < 0.5 ? -1 : 1,
      vy: u.ds.vy || 0,
      v: u.ds.v || 0,
      h: u.h,
      smoke: 0,
      ph: lcg() * 6.28,
      pitch: u.ds.pitch || 0,
      roll: rotor ? 0 : -(u.ds.roll || 0) * 0.9,
    });
    if (rotor && !all && !S.remote) {
      g.mode = r < 0.52 ? "auto" : "spin";
      L[g.mode === "auto" ? "glides" : "spins"]++;
      u.gliding = true;
      u.burnT = 90;
      return true;
    }
    if (!rotor && !all && (u.ds.v || 0) > 60) g.mode = "roll";
    if (all) {
      // it comes apart in the air
      vehKillFx(u, true, u.pos);
      try {
        STUDIO.boom({ x: u.pos.x, y: u.pos.y, z: u.pos.z }, { W: 5, kind: "carcook", by: (imp && imp.by) || null });
      } catch (e) {}
    }
    if (!rotor && CREW[u.unitId] && !(all && lcg() < 0.6))
      for (let i = 0; i < CREW[u.unitId]; i++) if (lcg() < JET_EJECT) SEATS.push({ u: u, at: simT + 0.5 + i * 0.45 + lcg() * 0.5 });
    vehBailOut(u, true);
    u.burnT = 90;
    return false;
  };
  // stepWreck, while it is still in the air
  M.airFall = function (u, dt) {
    const g = u.fall;
    g.t += dt;
    const gy = HOST.groundAt(u.pos.x, u.pos.z),
      agl = u.pos.y - gy;
    if (g.mode === "auto") {
      // down with the nose a little low, then the flare
      const flare = agl < 15;
      g.vy += ((flare ? -Math.max(2.1, agl * 0.55) : -10.5) - g.vy) * Math.min(1, dt * (flare ? 3.2 : 0.9));
      g.v += ((flare ? 3 : 21) - g.v) * Math.min(1, dt * (flare ? 0.9 : 0.3));
      g.pitch += ((flare && agl > 2.2 ? -0.3 : flare ? -0.05 : 0.1) - g.pitch) * Math.min(1, dt * 2.6);
      g.roll = Math.sin(g.t * 1.7 + g.ph) * (flare ? 0.03 : 0.07);
      u.ds.w = Math.sin(g.t * 0.9 + g.ph) * 0.08;
    } else if (g.mode === "spin") {
      g.w += (g.dir * 3.6 - g.w) * Math.min(1, dt * 0.55);
      g.vy += (-(6.5 + Math.min(6, g.t * 0.9)) - g.vy) * Math.min(1, dt * 1.1);
      g.v *= Math.exp(-dt * 0.22);
      u.ds.w = g.w;
      g.pitch = 0.12 * Math.sin(g.t * 2.1 + g.ph) + 0.05;
      g.roll = g.dir * 0.12 + 0.15 * Math.sin(g.t * 1.6);
    } else if (g.mode === "roll") {
      g.w = 0;
      g.vy -= 7.4 * dt;
      g.v *= Math.exp(-dt * 0.04);
      g.roll += g.dir * Math.min(2.4, 0.5 + g.t * 0.8) * dt;
      g.pitch = Math.atan2(-g.vy, Math.max(20, g.v));
    } else {
      g.vy -= 9.81 * dt;
      g.v *= Math.exp(-dt * 0.3);
      g.roll += g.dir * 1.3 * dt;
      g.pitch += 0.5 * dt;
    }
    if (g.mode !== "spin") g.h = u.h;
    u.h = CBZ.vehicleDrive.wrap(u.h + (u.ds.w || 0) * dt);
    if (g.mode === "drop" || g.mode === "roll") u.h = g.h;
    // (spinning it goes on the way it was going; gliding it goes where it points)
    u.pos.x += Math.sin(g.h) * g.v * dt;
    u.pos.z += Math.cos(g.h) * g.v * dt;
    u.pos.y += g.vy * dt;
    u.ds.v = g.v;
    u.ds.vy = g.vy;
    u.yaw = u.heading = u.h;
    u.group.rotation.set(g.pitch, u.h, g.roll);
    trail(u, g, dt);
    const g1 = HOST.groundAt(u.pos.x, u.pos.z);
    if (u.pos.y > g1 + 0.35) return;
    down(u, g, g1);
  };
  function trail(u, g, dt) {
    g.smoke -= dt;
    if (g.smoke > 0 || !near(u.pos, 1600) || !CBZ.munitions || !CBZ.munitions.smoke) return;
    g.smoke = g.mode === "roll" ? 0.03 : 0.06;
    const jet = g.mode === "roll" || g.v > 60,
      s = jet ? 1.6 : 1;
    const x = u.pos.x + (fxr() - 0.5),
      y = u.pos.y + (jet ? 0 : 2.6),
      z = u.pos.z + (fxr() - 0.5);
    try {
      CBZ.munitions.smoke(
        x,
        y,
        z,
        (fxr() - 0.5) * 1.5,
        0.8,
        (fxr() - 0.5) * 1.5,
        0.9 * s,
        (4.5 + fxr() * 2) * s,
        4 + fxr() * 2.5,
        0.62,
        0.09,
        0.085,
        0.08,
        { drag: 0.8, rise: 0.25, wind: 1 }
      );
      if (g.mode !== "auto" || g.t < 4)
        CBZ.munitions.fire(x, y - 0.2, z, (fxr() - 0.5) * 2, 1, (fxr() - 0.5) * 2, 0.5 * s, 1.5 * s, 0.24 + fxr() * 0.16, 0.85, 1, 0.5, 0.16, {
          drag: 1.2,
          rise: 1,
        });
    } catch (e) {}
  }
  // the ground
  function down(u, g, gy) {
    const hard = -g.vy,
      soft = g.mode === "auto" && hard < 5.5;
    u.pos.y = gy + 0.3;
    u.crashed = true;
    u.gliding = false;
    u.landAt = simT;
    L.landed += soft ? 1 : 0;
    const ax = u.vlen || 6,
      hx = Math.sin(u.h),
      hz = Math.cos(u.h);
    u.settle = {
      t: 0,
      v: soft ? g.v : Math.min(14, g.v * 0.5),
      w: soft ? 0 : g.w,
      r0: g.roll,
      p0: g.pitch,
      roll: soft ? 0.05 * g.dir : g.mode === "spin" ? 1.15 * g.dir : Math.round(g.roll / Math.PI) * Math.PI + 0.25 * g.dir,
      pitch: -Math.atan2(
        HOST.groundAt(u.pos.x + hx * ax * 0.6, u.pos.z + hz * ax * 0.6) - HOST.groundAt(u.pos.x - hx * ax * 0.6, u.pos.z - hz * ax * 0.6),
        ax * 1.2
      ),
    };
    dust(u, soft ? 1 : 1.8);
    if (soft) {
      M.sfx("explosion", u.pos, { volume: 0.4, pitch: 1.5 });
      vehBlacken(u, 0.8);
      u._black = true;
      u.burnT = 60;
      M.ignite(u, "engine", null, null);
      u.blaze.k = 0.12;
      M.exits(u, false);
      return;
    }
    vehKillFx(u, true);
    vehBlacken(u, 0.34);
    u._black = true;
    u.burnT = 90;
    M.ignite(u, "fuel", null, null);
    u.blaze.k = 0.8;
    M.busy.add(u);
    const fast = g.mode === "roll" || g.mode === "drop";
    try {
      STUDIO.boom({ x: u.pos.x, y: gy + 1, z: u.pos.z }, { W: fast ? Math.min(40, 0.0008 * (u._mass || 10000)) : 2.2, kind: "carcook", by: null });
    } catch (e) {}
    if (!fast) M.exits(u, true);
    if (fast && CBZ.battleGround && CBZ.battleGround.mark && near(u.pos, 900))
      try {
        for (let i = 0; i < 5; i++) CBZ.battleGround.mark(u.pos.x + Math.sin(g.h) * i * 5, u.pos.z + Math.cos(g.h) * i * 5, g.h, 7, 3.5, 6, 0.9);
      } catch (e) {}
  }
  function dust(u, k) {
    if (!near(u.pos, 700) || !CBZ.munitions || !CBZ.munitions.smoke) return;
    const c = groundColor(groundMatAt()),
      r = ((c >> 16) & 255) / 255,
      g = ((c >> 8) & 255) / 255,
      b = (c & 255) / 255;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283 + fxr() * 0.3,
        s = (6 + fxr() * 9) * k;
      try {
        CBZ.munitions.smoke(
          u.pos.x + Math.sin(a) * 2,
          u.pos.y + 0.3,
          u.pos.z + Math.cos(a) * 2,
          Math.sin(a) * s,
          0.8 + fxr() * 1.5,
          Math.cos(a) * s,
          1,
          5 + fxr() * 3,
          3 + fxr() * 2,
          0.5,
          r,
          g,
          b,
          { drag: 1.8, rise: 0.2, wind: 1 }
        );
      } catch (e) {}
    }
  }
  // on the ground it slides out, and lies the way it came to lie
  M.airRest = function (u, dt) {
    const q = u.settle;
    if (!q || q.t > 2.5) return;
    q.t += dt;
    const k = 1 - Math.exp(-q.t * 4),
      v = q.v * Math.exp(-q.t * 2.2);
    q.w *= Math.exp(-dt * 3);
    u.pos.x += Math.sin(u.fall.h) * v * dt;
    u.pos.z += Math.cos(u.fall.h) * v * dt;
    u.pos.y += (HOST.groundAt(u.pos.x, u.pos.z) + (Math.abs(q.roll) > 0.6 ? 0.5 : 0) - u.pos.y) * Math.min(1, dt * 8);
    u.h += q.w * dt;
    u.ds.v = 0;
    u.group.rotation.set(q.p0 + (q.pitch - q.p0) * k, u.h, q.r0 + (q.roll - q.r0) * k);
    if (v > 2 && fxr() < dt * 12) dust(u, 0.35);
  };

  /* ------------------------------------------------------------ THE SEAT AND THE CANOPY */
  const SEATS = [],
    CH = (M.chutes = []),
    CLOTH = [];
  let G = null;
  function geo() {
    if (G) return G;
    const g = new THREE.SphereGeometry(3.1, 20, 7, 0, Math.PI * 2, 0, 1.28),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        a = Math.atan2(z, x),
        r = Math.hypot(x, z),
        k = r / 3;
      p.setY(i, (p.getY(i) - 0.9) * 0.78 + 0.1 * k * Math.cos(a * 20));
    } // gores between the lines
    g.computeVertexNormals();
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.283;
      pts.push(Math.cos(a) * 2.95, 0, Math.sin(a) * 2.95, i & 1 ? 0.18 : -0.18, -5.3, 0);
    }
    const l = new THREE.BufferGeometry();
    l.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const seat = new THREE.BoxGeometry(0.52, 0.95, 0.5);
    const cloth = new THREE.MeshLambertMaterial({ color: 0x8f927c, side: THREE.DoubleSide });
    G = {
      dome: g,
      lines: l,
      seat: seat,
      cloth: cloth,
      line: new THREE.LineBasicMaterial({ color: 0x6d6a5c, transparent: true, opacity: 0.7 }),
      grey: CBZ.cmat ? CBZ.cmat(0x33363a) : cloth,
    };
    return G;
  }
  function eject(s) {
    const u = s.u,
      m = makeMan(u.team, spawnCount[u.team]++);
    if (!m) return;
    const Q = geo(),
      q = new THREE.Group();
    q.name = "canopy";
    const dome = new THREE.Mesh(Q.dome, Q.cloth),
      lines = new THREE.LineSegments(Q.lines, Q.line),
      seat = new THREE.Mesh(Q.seat, Q.grey);
    dome.castShadow = true;
    q.add(dome, lines);
    q.visible = false;
    CBZ.scene.add(q);
    CBZ.scene.add(seat);
    L.ejected++;
    m.pos.set(u.pos.x, u.pos.y + 2, u.pos.z);
    m.group.visible = true;
    if (m._weaponProp) m._weaponProp.visible = false;
    const v = u.fall ? u.fall.v : u.ds.v;
    CH.push({
      m: m,
      u: u,
      q: q,
      seat: seat,
      sp: m.pos.clone(),
      sv: null,
      t: 0,
      open: 0,
      vx: Math.sin(u.fall.h) * v * 0.75,
      vz: Math.cos(u.fall.h) * v * 0.75,
      vy: 34 + (u.ds.vy || 0) * 0.3,
      sw: fxr() * 6.28,
      puff: 0,
    });
    if (near(u.pos, 1200)) {
      M.sfx("whoosh", u.pos, { volume: 0.8, pitch: 0.7 });
      try {
        CBZ.debris.wreckage(u.pos.x, u.pos.y + 2, u.pos.z, {
          color: 0x8aa0a8,
          plates: 2,
          plateSize: 0.7,
          power: 2,
          dir: { x: 0, y: 1, z: 0 },
          spread: 0.6,
        });
      } catch (e) {}
    }
  }
  function stepChute(c, dt) {
    const m = c.m,
      t = (c.t += dt);
    m.group.position.copy(m.pos);
    if (t < 0.45) {
      c.vy += 40 * dt;
      if (CBZ.munitions && CBZ.munitions.fire && near(m.pos, 900))
        try {
          CBZ.munitions.fire(m.pos.x, m.pos.y - 0.5, m.pos.z, c.vx * 0.6, -8, c.vz * 0.6, 0.25, 0.8, 0.16, 0.9, 1, 0.8, 0.5, { drag: 1 });
          CBZ.munitions.smoke(m.pos.x, m.pos.y - 0.8, m.pos.z, 0, -2, 0, 0.4, 2, 1.8, 0.5, 0.8, 0.8, 0.8, { drag: 2 });
        } catch (e) {}
    }
    const open = (c.open = t < 1.5 ? 0 : Math.min(1, (t - 1.5) / 1.1)),
      k = open * open * (3 - 2 * open),
      drag = 0.25 + k * 2.4;
    const W = CBZ.npcwar.veil.wind; // (the wind that takes the smoke takes him)
    c.vx += (W.x - c.vx) * Math.min(1, dt * drag * 0.6);
    c.vz += (W.z - c.vz) * Math.min(1, dt * drag * 0.6);
    if (open > 0) c.vy += (-6 - c.vy) * Math.min(1, dt * (0.6 + k * 2.6));
    else if (t >= 0.45) c.vy -= 9.81 * dt;
    m.pos.x += c.vx * dt;
    m.pos.y += c.vy * dt;
    m.pos.z += c.vz * dt;
    const g = HOST.groundAt(m.pos.x, m.pos.z),
      sw = Math.sin(t * 1.5 + c.sw) * 0.13 * k;
    // the seat goes with him till the canopy is out, then falls away by itself
    if (!open) {
      c.sp.copy(m.pos);
      c.seat.position.set(m.pos.x, m.pos.y + 0.5, m.pos.z - 0.3);
    } else if (c.seat.visible) {
      c.sv = (c.sv || 0) + 9.81 * dt;
      c.sp.y -= c.sv * dt;
      c.sp.x += c.vx * 0.5 * dt;
      c.seat.position.copy(c.sp);
      c.seat.rotation.x += dt * 4;
      const sg = HOST.groundAt(c.sp.x, c.sp.z);
      if (c.sp.y < sg + 0.3) {
        c.sp.y = sg + 0.3;
        c.sv = 0;
        c.seat.rotation.x = 1.4;
      }
    }
    m.yaw += dt * 0.12 * k;
    m.group.rotation.set(0, m.yaw, sw, "YXZ");
    if (m.char && near(m.pos, 260) && CBZ.animChar) {
      m.char.pose = "canopy";
      m.char._climb = m.pos.y - g < 9 ? 1 : 0;
      m.char.sitting = false;
      try {
        CBZ.animChar(m.char, 0, dt);
      } catch (e) {}
    }
    c.q.visible = open > 0;
    const w = 0.18 + 0.82 * k,
      br = 1 + 0.03 * Math.sin(t * 5);
    c.q.position.set(m.pos.x - Math.sin(sw) * 6.6, m.pos.y + 1.5 + 5.3 * Math.cos(sw), m.pos.z);
    c.q.rotation.set(0, m.yaw, sw);
    c.q.scale.set(w * br, 1 + (1 - k) * 0.5, w * br);
    if (m.pos.y > g + 0.05) return false;
    // down: he rolls with it, gets out of the harness, and is one of them
    m.pos.y = g;
    m.group.position.copy(m.pos);
    m.group.rotation.set(0, m.yaw, 0);
    m.char && (m.char.pose = null);
    CLOTH.push({ q: c.q, t: 0, x: c.q.position.x, y: c.q.position.y, z: c.q.position.z, dx: W.x, dz: W.z });
    const at = Object.create(c.u, { pos: { value: { x: m.pos.x, y: g, z: m.pos.z } }, vlen: { value: -3 }, h: { value: m.yaw } });
    if (m._weaponProp) m._weaponProp.visible = true;
    m.supp = Math.min(SUPP_CAP, 0.9);
    vehPutOnField(at, m, 2);
    if (MASS.on) MASS.landed(c.u.force);
    return true;
  }
  // the canopy comes down beside him, drags a little on the wind, and stays there as a sheet on the ground
  function stepCloth(c, dt) {
    c.t += dt;
    const k = Math.min(1, c.t / 2.4),
      e = k * k * (3 - 2 * k);
    c.x += c.dx * dt * (1 - k) * 2;
    c.z += c.dz * dt * (1 - k) * 2;
    const g = HOST.groundAt(c.x + 3 * e, c.z + 1.5 * e) + 0.12;
    c.q.children[1].visible = k < 0.4;
    c.q.position.set(c.x + 3 * e, c.y + (g - c.y) * e, c.z + 1.5 * e);
    c.q.rotation.set(0, c.q.rotation.y, 0.9 * Math.sin(e * Math.PI));
    c.q.scale.set(1 + 0.25 * e, 1 - 0.93 * e, 1 - 0.25 * e);
    return k >= 1;
  }
  if (CBZ.charPoses && !CBZ.charPoses.canopy) {
    const damp = function (o, k, t, r, dt) {
      o[k] += (t - o[k]) * (1 - Math.exp(-r * dt));
    };
    // hands up on the risers, legs hanging; knees together and bent for the ground
    CBZ.charPoses.canopy = function (ch, dt) {
      const p = ch.parts || {},
        J = ch.low || {},
        o = p.la && p.la.position.x < 0 ? -1 : 1,
        n = ch._climb || 0;
      if (p.la) {
        damp(p.la.rotation, "x", -2.75, 8, dt);
        damp(p.la.rotation, "z", o * 0.3, 8, dt);
      }
      if (p.ra) {
        damp(p.ra.rotation, "x", -2.75, 8, dt);
        damp(p.ra.rotation, "z", -o * 0.3, 8, dt);
      }
      if (J.la) damp(J.la.rotation, "x", -0.75, 8, dt);
      if (J.ra) damp(J.ra.rotation, "x", -0.75, 8, dt);
      if (p.ll) damp(p.ll.rotation, "x", n ? -0.45 : -0.16, 6, dt);
      if (p.rl) damp(p.rl.rotation, "x", n ? -0.45 : 0.06, 6, dt);
      if (J.ll) damp(J.ll.rotation, "x", n ? 0.7 : 0.3, 6, dt);
      if (J.rl) damp(J.rl.rotation, "x", n ? 0.7 : 0.45, 6, dt);
    };
    CBZ.charPoses.canopy.carry = true;
  }
  /* A HULL IN THE AIR THAT HAS BEEN HIT SHOWS IT: a thin trail at half, a thick one near the end. */
  let trT = 0;
  M.parts.push(function (dt) {
    for (let i = SEATS.length - 1; i >= 0; i--)
      if (simT >= SEATS[i].at) {
        const s = SEATS[i];
        SEATS.splice(i, 1);
        if (!s.u.crashed && s.u.pos.y - HOST.groundAt(s.u.pos.x, s.u.pos.z) > 25)
          try {
            eject(s);
          } catch (e) {
            console.warn("[airloss] seat", e);
          }
      }
    for (let i = CH.length - 1; i >= 0; i--) if (stepChute(CH[i], dt)) CH.splice(i, 1);
    for (let i = CLOTH.length - 1; i >= 0; i--) if (stepCloth(CLOTH[i], dt)) CLOTH.splice(i, 1);
    trT -= dt;
    if (trT > 0) return;
    trT = 0.12;
    if (!CBZ.munitions || !CBZ.munitions.smoke) return;
    for (let i = 0; i < men.length; i++) {
      const u = men[i];
      if (!u.air || u.drone || u.dead || u.fled || !(u.vs && u.vs.hp < u.maxHp * 0.6) || !near(u.pos, 900)) continue;
      const k = 1 - Math.max(0, u.vs.hp) / (u.maxHp * 0.6);
      try {
        CBZ.munitions.smoke(
          u.pos.x - Math.sin(u.h) * 1.5,
          u.pos.y + (u.def.drive === "rotor" ? 2.4 : 0.2),
          u.pos.z - Math.cos(u.h) * 1.5,
          0,
          0.4,
          0,
          0.5,
          2.4 + k * 3,
          2 + k * 3,
          0.16 + 0.4 * k,
          0.24,
          0.23,
          0.22,
          { drag: 0.8, rise: 0.2, wind: 1 }
        );
      } catch (e) {}
    }
  });
});
