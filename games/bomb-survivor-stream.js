/* ============================================================
   games/bomb-survivor-stream.js — THE OTHER HEAVIES.

   The five round you on the first night and the nine that come over on the
   second are the same aeroplane doing the same thing: fly to a target, open
   up, let a stick go when the wind says it will land, turn for home. Hit, one
   burns for a while with men coming out of it, then rolls over and goes in
   wherever it was, and the wreck is still lying there the next night.

     BombStream(G) -> T {
       heavy({name, x, z, alt, yaw, tgt{x,z}, load, spd, exit{x,z}, tell}) -> w
       step(w, dt), away(w)          (away: out of sight, back in the pool)
       chute(pos, vel), stepChutes(dt), canopyGeo, canopyMat
     }
     w: a G.targets entry {team "raid", up, pos, vel, hit(), lit, litBy}, state
        in | out | burn | fall | gone | home, crew, chutes. tell(kind) hears
        "burn", "fall", "in" (hit the ground), "home".
   ============================================================ */
(function () {
  "use strict";
  window.BombStream = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp, wrap = G.wrapPi, fx = G.fx, C = G.city, K = G.plane, S = G.snd, rnd = Math.random, cam = CBZ.camera;
    const _l = new THREE.Vector3(), _w = new THREE.Vector3(), POOL = [], T = {};
    const toward = function (x, z, tx, tz) { return Math.atan2(x - tx, z - tz); };

    T.heavy = function (o) {
      const p = POOL.pop() || K.heavy({}); if (!p.group.parent) CBZ.scene.add(p.group); p.group.visible = true; p.char = 0; p.lit = 0; p.doors = 0; for (let i = 0; i < 4; i++) { p.rpm[i] = 1; p.feather[i] = 0; } p.group.rotation.order = "YXZ";
      const w = { name: o.name || "", plane: p, team: "raid", up: true, pos: p.group.position, vel: new THREE.Vector3(), yaw: o.yaw, bank: 0, pitch: 0, alt: o.alt, spd: o.spd || 112, dmg: 0, tough: o.tough || 1.1, state: "in", load: o.load == null ? 6 : o.load, dropT: 0, crew: 7, chutes: 0, ph: rnd() * 6, tgt: o.tgt, exit: o.exit, tell: o.tell || function () {}, t: 0, lit: 0, litBy: 0 };
      w.pos.set(o.x, o.alt, o.z); w.vel.set(-Math.sin(w.yaw) * w.spd, 0, -Math.cos(w.yaw) * w.spd);
      w.hit = function (dmg) {
        if (!w.up || !(dmg > 0)) return; w.dmg += dmg * 0.55; if (w.dmg > w.tough * 0.45 && !w.smoke) { w.smoke = true; const e = K.ENGINES[(rnd() * 4) | 0]; w.fireAt = e; w.trail = fx.smokeTrail(function () { return w.up ? p.at(e, _l) : null; }, { life: 6, size: 0.7, fire: false }); p.rpm[K.ENGINES.indexOf(e)] = 0.35; w.spd -= 8; }
        if (w.dmg > w.tough && w.state !== "burn" && w.state !== "fall") { w.state = "burn"; w.burnT = 7 + rnd() * 9; const e = w.fireAt; w.trail.stop(); w.trail = fx.smokeTrail(function () { return w.up ? p.at(e, _l) : null; }, { life: 9, size: 1.7, fire: true }); p.rpm[K.ENGINES.indexOf(e)] = 0; w.tell("burn"); }
      };
      return w;
    };
    T.away = function (w) { if (w.trail) w.trail.stop(); if (w.state !== "gone") { w.plane.group.visible = false; if (POOL.indexOf(w.plane) < 0) POOL.push(w.plane); } w.up = false; };

    T.step = function (w, dt) {
      if (!w.up) return; w.t += dt; const p = w.plane; let want = w.yaw, alt = w.alt + Math.sin(w.t * 0.5 + w.ph) * 5, spd = w.spd;
      if (w.state === "in") {
        const d = Math.hypot(w.tgt.x - w.pos.x, w.tgt.z - w.pos.z); want = toward(w.pos.x, w.pos.z, w.tgt.x, w.tgt.z); p.doors += ((d < 1900 && w.load > 0 ? 1 : 0) - p.doors) * dt;
        // the first one short of it, so the stick walks over it
        const L = C.predict(w.pos, w.vel, w.L || (w.L = {})); const al = (w.tgt.x - L.x) * -Math.sin(w.yaw) + (w.tgt.z - L.z) * -Math.cos(w.yaw);
        if (w.load > 0 && al < 24 + w.load * 5 && d < 1700) { w.dropT -= dt; if (w.dropT <= 0) { w.dropT = 0.16; w.load--; C.bomb({ pos: p.at({ x: 0, y: -1.4, z: -2 + w.load * 0.8 }, _w), vel: w.vel, by: "raid", dud: C.bombs % 11 === 7 }); } }
        if (d < 160 || w.load <= 0) { w.state = "out"; w.outT = 0; }
      } else if (w.state === "out") {
        w.outT += dt; p.doors = Math.max(0, p.doors - dt * 0.6); if (w.outT > 5) want = toward(w.pos.x, w.pos.z, w.exit.x, w.exit.z);
        if (Math.hypot(w.pos.x - w.exit.x, w.pos.z - w.exit.z) < 400) { T.away(w); w.state = "home"; w.tell("home"); return; }
      } else if (w.state === "burn") {
        w.burnT -= dt; w.alt -= dt * 6; alt = w.alt; want = w.yaw + 0.05; w.chuteT = (w.chuteT || 2.5) - dt;
        if (w.chuteT <= 0 && w.crew > 1) { w.chuteT = 0.8 + rnd(); w.crew--; w.chutes++; T.chute(w.pos, w.vel); }
        if (w.burnT <= 0) { w.state = "fall"; w.rr = (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.6); w.tell("fall"); }
      }
      if (w.state === "fall") {
        w.pitch = Math.max(-1.15, w.pitch - dt * 0.32); w.bank += w.rr * dt; w.yaw += w.rr * 0.4 * dt; spd = w.spd = Math.min(190, w.spd + 9 * dt);
        const cp = Math.cos(w.pitch); w.vel.set(-Math.sin(w.yaw) * cp * spd, Math.sin(w.pitch) * spd, -Math.cos(w.yaw) * cp * spd); w.pos.addScaledVector(w.vel, dt);
        if (w.pos.y < Math.max(G.SEA_Y, G.groundAt(w.pos.x, w.pos.z)) + 3) { crash(w); return; }
      } else {
        const dy = wrap(want - w.yaw), r = clamp(dy * 0.8, -0.14, 0.14); w.yaw = wrap(w.yaw + r * dt); w.bank += (r * 3.6 - w.bank) * Math.min(1, dt * 1.4);
        const vy = clamp((alt - w.pos.y) * 0.4, -9, 6); w.pitch += (vy / spd - w.pitch) * dt; w.vel.set(-Math.sin(w.yaw) * spd, vy, -Math.cos(w.yaw) * spd); w.pos.addScaledVector(w.vel, dt);
      }
      p.group.rotation.set(w.pitch, w.yaw, w.bank); p.lit += (w.lit - p.lit) * Math.min(1, dt * 6); p.update(dt); p.group.updateMatrixWorld(true);
    };
    function crash(w) {
      const x = w.pos.x, z = w.pos.z, land = G.groundAt(x, z) > G.SEA_Y; w.up = false; w.state = "gone"; w.plane.char = 1; w.plane.lit = 0; for (let i = 0; i < 4; i++) w.plane.rpm[i] = 0; w.plane.update(0.01);
      C.blast(x, 1, z, land ? 160 : 120, "wreck", {}); if (land) { C.fireAt(x, 2, z, 1.8, { fuel: 200, oil: true }); w.pos.y = G.groundAt(x, z) + 0.9; w.plane.group.rotation.set(-0.12, w.yaw, 0.2); S.rumble(cam.position.distanceTo(w.pos), 2.4); } else w.plane.group.visible = false;
      w.tell("in");
    }

    // ------------------------------------------------------------ parachutes
    const chGeo = T.canopyGeo = (function () { const c = new THREE.SphereGeometry(3.4, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.42); c.scale(1, 0.82, 1); c.translate(0, 4.6, 0); const L = [K.paint(c, 0xd9d6cc)]; const q = L[0].attributes.color; for (let i = 0; i < q.count; i++) { const k = (Math.floor(i / 3) % 2) ? 0.88 : 1; q.setXYZ(i, q.getX(i) * k, q.getY(i) * k, q.getZ(i) * k); } for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const r = new THREE.BoxGeometry(0.025, 5.0, 0.025); r.translate(0, 2.5, 0); r.rotateZ(-0.62); r.rotateY(a); r.translate(0, 1.4, 0); L.push(K.paint(r, 0xb8b4a8)); } return K.merge(L); })();
    const chMat = T.canopyMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), manGeo = K.merge([K.box(0.42, 0.62, 0.26, 0, 1.15, 0, 0x4a3323), K.box(0.26, 0.28, 0.26, 0, 1.62, 0, 0x3a281a), K.box(0.17, 0.85, 0.2, -0.11, 0.42, 0.04, 0x3b4250, 0.15), K.box(0.17, 0.85, 0.2, 0.11, 0.42, 0, 0x3b4250, -0.1), K.box(0.12, 0.6, 0.12, -0.3, 1.7, 0, 0x4a3323, 0, 0, 0.35), K.box(0.12, 0.6, 0.12, 0.3, 1.7, 0, 0x4a3323, 0, 0, -0.35)]);
    const CH = [];
    /* They fall clear, open, and swing down on the wind. onLand(x, z, yaw) is
       asked at the end of it whether somebody will take the man from here. */
    T.onLand = null;
    T.chute = function (pos, vel) {
      if (CH.length > 14) return null;
      const g = new THREE.Group(), c = new THREE.Mesh(chGeo, chMat), b = new THREE.Mesh(manGeo, chMat); g.add(c, b); c.position.y = 1.4; c.scale.set(0.05, 0.3, 0.05); CBZ.scene.add(g); g.position.set(pos.x, pos.y - 3, pos.z);
      const o = { g: g, c: c, b: b, v: vel.clone().multiplyScalar(0.7), t: 0, ph: rnd() * 6, yaw: Math.atan2(C.wind.x, C.wind.z) + (rnd() - 0.5) * 0.8, down: -1 }; CH.push(o); return o;
    };
    // what is under him: the sea, the street, or somebody's roof
    function under(x, z) { const L = G.lotAt(x, z, 0); return L && !C.isDown(L) ? L.h + 0.1 : Math.max(G.SEA_Y, G.groundAt(x, z)); }
    T.stepChutes = function (dt) {
      for (let i = CH.length - 1; i >= 0; i--) {
        const o = CH[i], p = o.g.position; o.t += dt;
        if (o.down >= 0) {      // it spills, goes over downwind and settles
          o.down += dt; const k = clamp(o.down / 1.7, 0, 1), e = k * k * (3 - 2 * k), f = Math.sin(k * Math.PI); o.c.rotation.x = 1.45 * e; o.c.position.y = 1.4 - 1.2 * e; o.c.scale.set(1 + 0.22 * f, 1 - 0.68 * e + 0.05 * Math.sin(o.down * 13) * f, 1); if (k >= 1) CH.splice(i, 1); continue;
        }
        const open = clamp((o.t - 1.6) / 0.9, 0, 1), vt = open > 0 ? -6.2 : -46, sw = open * 0.14;
        o.v.y += (vt - o.v.y) * Math.min(1, dt * (open > 0 ? 2.4 : 0.35)); o.v.x += (C.wind.x - o.v.x) * dt * (0.3 + open * 1.6); o.v.z += (C.wind.z - o.v.z) * dt * (0.3 + open * 1.6); p.addScaledVector(o.v, dt);
        const e = 0.05 + 0.95 * open + Math.sin(clamp((o.t - 2.2) / 0.7, 0, 1) * Math.PI) * 0.16; o.c.scale.set(e, 0.3 + 0.7 * open, e);
        const gy = under(p.x, p.z), near = clamp((p.y - gy) / 12, 0, 1); o.g.rotation.set((Math.sin(o.t * 1.3 + o.ph) * sw + (1 - open) * 1.2) * near, o.yaw, Math.cos(o.t * 1.1 + o.ph) * sw * near);      // (he hangs straight for the last of it)
        if (p.y > gy) continue;
        if (gy <= G.SEA_Y + 0.01) { CBZ.scene.remove(o.g); CH.splice(i, 1); continue; }
        p.y = gy; o.g.rotation.set(0, o.yaw, 0); o.down = 0; o.b.visible = false; S.thud(cam.position.distanceTo(p)); if (T.onLand) T.onLand(p.x, p.z, o.yaw + Math.PI);
      }
    };
    return T;
  };
})();
