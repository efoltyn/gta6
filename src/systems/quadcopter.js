/* A QUADCOPTER, FLOWN BY ITS OWN CAMERA. Two of them in the shops:
     "Scout Drone"   a camera on a gimbal, quiet, eight minutes in the air. It comes home by itself when it is called, or when
                     nobody hears it any more, and can be flown again.
     "FPV Drone"     the war's (units/vehicles/fpv_drone.js): thirty metres a second, a warhead tied under it, and it goes off on
                     whatever it touches. It never comes home.
   He stands where he was, with the screen before him, and can be shot there. The picture is what its lens sees: it banks when the
   machine banks, and it breaks up the further it is from him, until there is nothing.

   KEYS   W S A D and the mouse; space up, shift down. A click sets the warhead off. E: the scout comes home, the other is let go.
   Others fly them too: `send` is one with nobody at the lens. It comes in low, goes up, dives. It can be shot out of the air by hand
   (CBZ.cityAirExtras), and one hears it long before.

     CBZ.quad = { fly(name) -> bool, on, eye() -> its place or null, send({ from, to, kind, by, alt, speed, done }), all, recall(), step(dt) }
     CBZ.quad.watch    [fn(quad, dt)]: what is made of what the lens sees (frontier/recon.js)
   LOAD: after city/cinematics.js, city/unitmodels.js, systems/impactbus.js                                                       */
(function (C) {
  "use strict";
  const THREE = window.THREE; if (!C || !THREE || C.quad) return;
  const abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, clamp = function (a, b, v) { return v < a ? a : v > b ? b : v; };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const KIND = {
    scout: { item: "Scout Drone", v: 17, climb: 7, grip: 2.6, tilt: 0.3, pack: 480, reach: 1500, hp: 14, lens: 62 },
    fpv: { item: "FPV Drone", v: 31, climb: 11, grip: 2.1, tilt: 0.62, pack: 300, reach: 1500, hp: 9, lens: 86 },
  };
  const ALL = [], EXTRA = C.cityAirExtras || (C.cityAirExtras = []), WATCH = [];
  let D = null, KEEP = null, model = 0;
  const ground = function (x, z) { return C.groundBaseAt ? C.groundBaseAt(x, z) : C.floorAt ? C.floorAt(x, z) : 0; };
  // (in a hall under the ground the ground is its floor)
  const floor = function (x, z, y) { const f = C.floorAt ? safe(function () { return C.floorAt(x, z, y + 0.4); }, ground(x, z)) : ground(x, z); return f; };
  const root = function () { const A = C.city && C.city.arena; return A && A.root || C.scene; };

  // ---- the body ------------------------------------------------------------------------------------------------------
  function ask() { if (model) return; const M = C.milModels; if (!M || !M.load) return; model = 1; safe(function () { M.load(["fpv_drone"]).then(function () { model = 2; }); }); }
  let GIM = null;
  function dress(q) {
    if (q.group || model !== 2) return; const made = safe(function () { return C.milModels.build("fpv_drone", {}); }); if (!made || !made.group) { model = 3; return; }
    const G = q.group = made.group; q.made = made; G.rotation.order = "YXZ"; G.userData.dynamic = true; G.userData.keepFar = true; G.name = "quadcopter";
    if (made.veh) made.veh.dr = { prop: 0.8, ph: "fly" };
    if (q.kind === "scout") {
      // no warhead: skids, and a lens on a gimbal
      G.traverse(function (m) { if (m.isMesh && m.parent && /pg7|og7|warhead/i.test(m.name + m.parent.name)) m.visible = false; });
      if (made.rig && made.rig.bare) made.rig.bare();
      if (!GIM) { GIM = new THREE.Group(); const a = new THREE.MeshLambertMaterial({ color: 0x2a2d31 }), b = new THREE.MeshLambertMaterial({ color: 0x0c1118, emissive: 0x10202c }), put = function (g, m, x, y, z) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); GIM.add(o); };
        put(new THREE.SphereGeometry(0.026, 14, 10), a, 0, 0.066, 0.075); put(new THREE.CylinderGeometry(0.013, 0.015, 0.012, 14).rotateX(Math.PI / 2), b, 0, 0.066, 0.1); put(new THREE.BoxGeometry(0.03, 0.02, 0.03), a, 0, 0.093, 0.07);
        for (const s of [-1, 1]) { put(new THREE.BoxGeometry(0.006, 0.006, 0.19), a, s * 0.06, 0.012, 0); for (const z of [-0.06, 0.06]) put(new THREE.CylinderGeometry(0.003, 0.003, 0.095, 6), a, s * 0.06, 0.058, z); } }
      G.add(GIM.clone());
    } else if (made.rig && made.rig.setWarhead) safe(function () { made.rig.setWarhead(q.frag ? "og7v_fpv" : "pg7vl_fpv"); });
    root().add(G); pose(q);
  }
  function strip(q) { const G = q.group; if (!G) return; G.removeFromParent(); if (C.disposeTree && q.kind !== "scout") safe(function () { C.disposeTree(G); }); q.group = q.made = null; }
  function pose(q) { const G = q.group; if (!G) return; G.position.set(q.pos.x, q.pos.y - 0.1, q.pos.z); G.rotation.set(q.nose, q.yaw, q.bank); }
  // which way its nose points: yaw 0 looks along +z
  function make(kind, x, y, z, yaw, more) {
    const K = KIND[kind], q = Object.assign({ kind: kind, K: K, pos: { x: x, y: y, z: z }, vel: { x: 0, y: 0, z: 0 }, yaw: yaw, nose: 0, bank: 0, hp: K.hp, t: 0, radius: 0.75, downed: false, group: null, over: false }, more || {});
    q.hurt = function (n) { if (q.downed || q.over) return; q.hp -= n || 0; if (q.hp <= 0) fall(q); };
    ALL.push(q); EXTRA.push(q); ask(); return q;
  }
  function gone(q) { if (q.over) return; q.over = true; strip(q); let i = ALL.indexOf(q); if (i >= 0) ALL.splice(i, 1); i = EXTRA.indexOf(q); if (i >= 0) EXTRA.splice(i, 1); if (D === q) back(q); if (q.done) safe(function () { q.done(q.how || "gone", q); }); }
  // hit, out of power, or out of hearing: it is a stone with propellers
  function fall(q) { if (q.downed) return; q.downed = true; q.how = "down"; q.spin = (q.t * 7 % 1 < 0.5 ? -1 : 1) * (4 + q.t * 3 % 3); if (q.made && q.made.rig && q.made.rig.damage) safe(function () { q.made.rig.damage(null, { pen: true }); }); }
  function bang(q, dx, dy, dz) {
    if (q.over) return; const p = q.pos; q.how = q.how === "down" ? "down" : "hit";
    if (C.detonate) safe(function () { C.detonate(p.x, p.y, p.z, q.frag ? "fpv_og7v" : "fpv_pg7vl", { byPlayer: !!q.mine, dirx: dx || 0, dirz: dz || 0, struck: q.struck || null, cause: "drone" }); });
    gone(q);
  }

  // ---- what is in its way ---------------------------------------------------------------------------------------------
  const RAY = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  function touch(q, x, y, z) {
    const p = q.pos, dx = x - p.x, dy = y - p.y, dz = z - p.z, l = hyp(dx, dy, dz); q.struck = null;
    if (l > 1e-5 && C.rayColliders) { RAY.hit = false; const r = safe(function () { return C.rayColliders(p.x, p.y, p.z, dx / l, dy / l, dz / l, l + 0.22, RAY); }, null); if (RAY.hit || r && r.hit) { const h = RAY.hit ? RAY : r; return { x: h.x, y: h.y, z: h.z, nx: h.nx || 0, ny: h.ny || 0, nz: h.nz || 0 }; } }
    const f = floor(x, z, max(p.y, y)); if (y < f + 0.12) return { x: x, y: f + 0.12, z: z, nx: 0, ny: 1, nz: 0, ground: true };
    // under a roof of earth it stops at the roof
    if (C.ceilAt) { const c = safe(function () { return C.ceilAt(x, z, y - 0.3); }, null); if (c != null && isFinite(c) && y > c - 0.12 && p.y < c + 0.3) return { x: x, y: c - 0.12, z: z, nx: 0, ny: -1, nz: 0 }; }
    // people, cars, machines
    const near = function (o, r, h) { const e = o && (o.pos || o.group && o.group.position); if (!e || o.dead && !o.destroyed || o === C.player) return false; const a = e.x - x, b = e.z - z, ey = e.y || 0; return a * a + b * b < r * r && y > ey - 0.2 && y < ey + h; };
    if (q.t > 0.8) {
      for (const o of C.cityPeds || []) if (near(o, 0.55, 1.9)) { q.struck = o; return { x: x, y: y, z: z, nx: 0, ny: 1, nz: 0, body: true }; }
      if (!q.mine || q.t > 2) { const P = C.player; if (P && P.pos && !P.dead && near(Object.create(P, { dead: { value: false } }), 0.55, 1.9)) return { x: x, y: y, z: z, nx: 0, ny: 1, nz: 0, body: true }; }
      for (const o of C.cityCars || []) if (near(o, 1.7, 1.8)) { q.struck = o; return { x: x, y: y, z: z, nx: 0, ny: 1, nz: 0, body: true }; }
    }
    return null;
  }
  function move(q, dt) {
    const v = q.vel, p = q.pos, n = max(1, Math.ceil(hyp(v.x, v.y, v.z) * dt / 0.6));
    for (let k = 0; k < n; k++) {
      const x = p.x + v.x * dt / n, y = p.y + v.y * dt / n, z = p.z + v.z * dt / n, h = touch(q, x, y, z);
      if (!h) { p.x = x; p.y = y; p.z = z; continue; }
      const s = hyp(v.x, v.y, v.z);
      if (q.kind === "fpv" && (q.t > 0.9 || !q.mine) && (s > 3 || h.body || q.downed)) { p.x = h.x; p.y = h.y; p.z = h.z; bang(q, v.x / s, v.y / s, v.z / s); return; }
      if (q.downed) { if (C.sfx) safe(function () { C.sfx("clank", { volume: 0.4, dist: dist(q) }); }); gone(q); return; }
      if (s > 9) { fall(q); v.x *= -0.2; v.z *= -0.2; return; }
      // it bumps, and hangs on
      const d = v.x * h.nx + v.y * h.ny + v.z * h.nz; if (d < 0) { v.x -= h.nx * d * 1.4; v.y -= h.ny * d * 1.4; v.z -= h.nz * d * 1.4; } if (h.ground) p.y = max(p.y, h.y); return;
    }
  }
  const dist = function (q) { const c = C.camera && C.camera.position; return c ? hyp(c.x - q.pos.x, c.y - q.pos.y, c.z - q.pos.z) : 1e3; };

  // ---- HE FLIES IT ------------------------------------------------------------------------------------------------------
  function busy() { const P = C.player; return !P || !P.pos || P.dead || P.driving || P._aircraft || P._swim || P._mountedAnimal || !(C.cineCam) || C.cineCam.active || !C.game || C.game.state !== "playing" || !!(C.verbs && C.verbs.playerHeld && C.verbs.playerHeld()); }
  function fly(name) {
    const kind = /fpv/i.test(name || "") ? "fpv" : "scout", K = KIND[kind], E = C.cityEcon; if (D || busy()) return false;
    if (E && !(E.count(K.item) > 0)) return false;
    const P = C.player.pos, a = C.cam ? C.cam.yaw : 0, fx = -sin(a), fz = -cos(a), x = P.x + fx * 1.3, z = P.z + fz * 1.3, y = (P.y || 0) + 1.35;
    if (C.ceilAt) { const c = safe(function () { return C.ceilAt(P.x, P.z, y); }, null); if (c != null && isFinite(c) && c - y < 0.6) return false; }
    if (E && E.take) E.take(K.item, 1); if (C.cityMenuClose) safe(C.cityMenuClose); else if (C.cityMenuOpen && C.closeInventory) safe(C.closeInventory);
    D = make(kind, x, y, z, Math.atan2(fx, fz), { mine: true, name: K.item });
    KEEP = { holster: !!C.game.cityHolstered, yaw: a, pitch: C.cam ? C.cam.pitch : 0, fov: C.camera.fov, hp: C.player.hp }; C.game.cityHolstered = true; if (C.setFPS) safe(function () { C.setFPS(false); });
    if (C.cam) C.cam.pitch = 0.08; const q = C.cineCam; q.active = true; q.snap = true; q.rigid = lens; screen(true); told = 0;
    if (C.sfx) safe(function () { C.sfx("click", { volume: 0.5 }); });
    return true;
  }
  const EYE = { pos: { x: 0, y: 0, z: 0 }, look: { x: 0, y: 0, z: 0 } };
  function dir() { const a = C.cam ? C.cam.yaw : 0, b = C.cam ? C.cam.pitch : 0; return { x: -sin(a) * cos(b), y: -sin(b), z: -cos(a) * cos(b) }; }
  function lens() { if (!D) return null; const d = dir(), p = D.pos; EYE.pos.x = p.x + d.x * 0.09; EYE.pos.y = p.y + 0.03; EYE.pos.z = p.z + d.z * 0.09; EYE.look.x = EYE.pos.x + d.x * 10; EYE.look.y = EYE.pos.y + d.y * 10; EYE.look.z = EYE.pos.z + d.z * 10; return EYE; }
  function back(q) {
    D = null; const c = C.cineCam; c.active = false; c.rigid = null; screen(false);
    if (KEEP) { C.game.cityHolstered = KEEP.holster; if (C.cam) { C.cam.yaw = KEEP.yaw; C.cam.pitch = KEEP.pitch; } C.camera.fov = KEEP.fov; C.camera.updateProjectionMatrix(); KEEP = null; }
    c.snap = true;
  }
  // it is called home: whoever flew it has it in his bag again
  function recall() {
    const q = D; if (!q || q.downed) return; if (q.kind !== "scout") { fall(q); return; }
    if (C.cityEcon) C.cityEcon.add(KIND.scout.item, 1); q.how = "home"; gone(q);
  }
  let told = 0;
  function pilot(q, dt) {
    const K = q.K, k = C.keys || {}, P = C.player, v = q.vel, me = P.pos, d = dir(), a = C.cam ? C.cam.yaw : 0;
    if (P.dead || KEEP && P.hp < KEEP.hp - 1) { if (P.dead || q.kind === "fpv") { fall(q); q.free = true; back(q); return; } recall(); return; }      // (somebody hit him: his eyes are his own again)
    KEEP.hp = max(P.hp, KEEP.hp - dt * 2);
    const far = hyp(q.pos.x - me.x, q.pos.z - me.z), hill = shade(q, me, dt); q.loss = clamp(0, 1, max((far - K.reach * 0.62) / (K.reach * 0.38), hill * (0.35 + far / K.reach)));
    q.sour = (q.sour || 0) + (q.loss > 0.97 ? dt : -dt * 2); if (q.sour < 0) q.sour = 0;
    if (q.sour > 2.5 || q.t > K.pack) { if (q.kind === "scout") { if (C.city && C.city.note) C.city.note(q.t > K.pack ? "The battery is flat. It came home by itself." : "It lost you, and came home by itself.", 3); recall(); } else fall(q); return; }
    const th = C.touchStickAxis && C.touchStickAxis(), f = th ? th.y : (k.w ? 1 : 0) - (k.s ? 1 : 0), s = th ? th.x : (k.d ? 1 : 0) - (k.a ? 1 : 0), u = (k[" "] ? 1 : 0) - (k.shift || k.control ? 1 : 0);
    // the scout keeps its height and looks where it likes; the other goes where it looks
    const level = q.kind === "scout", fx = level ? -sin(a) : d.x, fy = level ? 0 : d.y, fz = level ? -cos(a) : d.z, rx = cos(a), rz = -sin(a), n = 1 / max(1, hyp(f, s));
    const wx = (fx * f + rx * s * 0.75) * n * K.v, wz = (fz * f + rz * s * 0.75) * n * K.v, wy = fy * f * K.v + u * K.climb, g = min(1, dt * K.grip), ax = (wx - v.x), az = (wz - v.z);
    v.x += ax * g; v.y += (wy - v.y) * min(1, dt * K.grip * 1.3); v.z += az * g;
    // air is never still
    const w = level ? 0.10 : 0.22; v.x += sin(q.t * 1.7) * w * dt * 6; v.y += sin(q.t * 2.9 + 1) * w * dt * 5; v.z += cos(q.t * 1.3) * w * dt * 6;
    q.yaw = Math.atan2(-sin(a), -cos(a)); const side = (ax * rx + az * rz) / K.v, ahead = (wx * -sin(a) + wz * -cos(a)) / K.v, turn = clamp(-1, 1, wrap(a - (q.a0 == null ? a : q.a0)) / max(dt, 1e-3) * 0.22); q.a0 = a;
    const e = min(1, dt * 7); q.bank += (-clamp(-1, 1, side) * K.tilt * (level ? 0.5 : 1) + (level ? 0 : turn * min(1, hyp(v.x, v.z) / 14) * 0.55) - q.bank) * e; q.nose += (clamp(-1, 1, ahead) * K.tilt * 0.8 - q.nose) * e;
    q.thrust = clamp(0.35, 1, 0.55 + 0.35 * hyp(v.x, v.z) / K.v + 0.2 * max(0, v.y) / K.climb);
    const cam = C.camera, want = K.lens + (level ? 0 : 8 * hyp(v.x, v.y, v.z) / K.v); if (abs(cam.fov - want) > 0.05) { cam.fov += (want - cam.fov) * min(1, dt * 5); cam.updateProjectionMatrix(); }
    if (q.t > K.pack - 25 && !told) { told = 1; if (C.city && C.city.note) C.city.note("The battery is low.", 2.5); }
    move(q, dt); for (const w2 of WATCH) if (!q.over) safe(function () { w2(q, dt); });
  }
  const wrap = function (a) { while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; };
  // a hill between the two of them
  let shT = 0, sh = 0;
  function shade(q, me, dt) { if ((shT -= dt) <= 0) { shT = 0.3; let n = 0; const y0 = (me.y || 0) + 1.6; for (let i = 1; i < 12; i++) { const t = i / 12, x = me.x + (q.pos.x - me.x) * t, z = me.z + (q.pos.z - me.z) * t; if (ground(x, z) > y0 + (q.pos.y - y0) * t + 1) n++; } sh = min(1, n / 4); if (C.inBurrow && q.pos.y < ground(q.pos.x, q.pos.z) - 2) sh = max(sh, 0.45); } return sh; }

  // ---- the picture as it comes in: grain, tearing, and at the end nothing -------------------------------------------------
  let SC = null, scT = 0;
  function screen(on) {
    if (on && !SC) { const c = document.createElement("canvas"); c.width = 192; c.height = 108; c.id = "quadPicture"; c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;image-rendering:pixelated;opacity:0"; document.body.appendChild(c); SC = c; }
    if (SC) SC.style.display = on ? "block" : "none";
    const b = pad(on); if (b) b.style.display = on ? "flex" : "none";
  }
  function grain(q, dt) {
    if (!SC || (scT -= dt) > 0) return; scT = 0.045; const x = SC.getContext("2d"), W = SC.width, H = SC.height, n = (q.loss || 0) + (q.downed ? 0.55 : 0), base = q.kind === "fpv" ? 0.10 : 0; SC.style.opacity = String(clamp(0, 1, base + n * n * 1.1).toFixed(3)); if (base + n < 0.02) return;
    const I = SC._i || (SC._i = x.createImageData(W, H)), B = I.data; let s = (Math.random() * 1e9) | 1; const tear = Math.random() < n ? (Math.random() * H) | 0 : -99, th = 3 + n * 22;
    for (let k = 0; k < W * H; k++) { s = Math.imul(s, 48271) | 0; const y = (k / W) | 0, v = (s >>> 8) & 255, t = y >= tear && y < tear + th, o = k * 4; B[o] = B[o + 1] = B[o + 2] = t ? 120 + (v >> 1) : v; B[o + 3] = t ? 235 : v > 255 * (0.62 - n * 0.5) ? 170 : 0; }
    x.putImageData(I, 0, 0);
  }
  // fingers: up, down, home, and the one word that matters
  let PAD = null;
  function pad(on) {
    if (!(C.isTouch || C.touchMode || C.deviceClass === "phone" || C.deviceClass === "tablet")) return null;
    if (!PAD) {
      PAD = document.createElement("div"); PAD.id = "quadPad"; PAD.style.cssText = "position:fixed;right:max(18px,env(safe-area-inset-right));bottom:max(22px,env(safe-area-inset-bottom));display:none;gap:12px;align-items:flex-end;z-index:60;font:700 14px Fredoka,sans-serif";
      const put = function (t, dn, up) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.style.cssText = "min-width:62px;height:62px;border-radius:31px;border:1px solid rgba(255,255,255,.35);background:rgba(12,16,22,.55);color:#fff;padding:0 14px;touch-action:none"; b.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); dn(); }); if (up) for (const n of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(n, up); PAD.appendChild(b); return b; };
      const K = function () { return C.keys || {}; }; PAD._end = put("Home", function () { recall(); }); put("Down", function () { K().shift = true; }, function () { K().shift = false; }); put("Up", function () { K()[" "] = true; }, function () { K()[" "] = false; }); PAD._go = put("Detonate", function () { fire(); });
      document.body.appendChild(PAD);
    }
    if (on && D) { PAD._go.style.display = D.kind === "fpv" ? "" : "none"; PAD._end.textContent = D.kind === "fpv" ? "Let go" : "Home"; }
    return PAD;
  }
  const fire = function () { if (D && D.kind === "fpv" && !D.downed && D.t > 0.9) bang(D, 0, -1, 0); };
  addEventListener("keydown", function (e) {
    if (!D || e.repeat) return; const k = (e.key || "").toLowerCase();
    if (k === "e" || k === "f") { e.preventDefault(); e.stopImmediatePropagation(); recall(); }
  }, true);
  addEventListener("mousedown", function (e) { if (D && e.button === 0 && C.cam && C.cam.locked) { e.stopImmediatePropagation(); fire(); } }, true);

  // ---- WITH NOBODY AT THE LENS ---------------------------------------------------------------------------------------------
  function send(o) {
    const f = o.from, q = make(o.kind || "fpv", f.x, f.y != null ? f.y : ground(f.x, f.z) + 2, f.z, Math.atan2(o.to.x - f.x, o.to.z - f.z), { to: o.to, by: o.by, alt: o.alt || 16, top: o.speed || 27, done: o.done, wait: o.wait || 0, frag: !!o.frag, stay: o.stay || 0, seed: o.seed || Math.random() * 9 }); return q;
  }
  function alone(q, dt) {
    if (q.wait > 0) { q.wait -= dt; q.t = 0; return; }
    const p = q.pos, v = q.vel, T = q.to, ty = T.y != null ? T.y : ground(T.x, T.z) + 0.6, dx = T.x - p.x, dz = T.z - p.z, d = hyp(dx, dz), l = d || 1; let wx, wy, wz;
    if (q.kind === "scout") {
      // it circles over what it came for, and goes back the way it came
      if (q.home) { if (d < 14) { q.how = "home"; gone(q); return; } wx = dx / l * 15; wz = dz / l * 15; }
      else if (d > 46) { wx = dx / l * 15; wz = dz / l * 15; }
      else { q.stay -= dt; const w = (d - 34) * 0.22; wx = -dz / l * 9 + dx / l * w; wz = dx / l * 9 + dz / l * w; if (q.stay <= 0) { q.home = true; q.to = { x: q.x0, z: q.z0 }; } }
      if (q.x0 == null) { q.x0 = p.x; q.z0 = p.z; }
      wy = (ground(p.x, p.z) + q.alt - p.y) * 0.9;
    } else {
      const dive = d < 62 + q.seed * 3; if (dive) { const dy = ty - p.y, m = hyp(d, dy) || 1, s = q.top * 1.15; wx = dx / m * s; wy = dy / m * s; wz = dz / m * s; }
      else { const wob = sin(q.t * 1.1 + q.seed) * 0.16, c = cos(wob), s = sin(wob); wx = (dx * c - dz * s) / l * q.top; wz = (dz * c + dx * s) / l * q.top; const over = max(ground(p.x, p.z), ground(p.x + v.x * 1.4, p.z + v.z * 1.4)); wy = clamp(-9, 11, (over + q.alt + (d < 150 ? 9 : 0) - p.y) * 1.1); }
    }
    const g = min(1, dt * (q.kind === "scout" ? 1.6 : 2.6)); v.x += (wx - v.x) * g; v.y += (wy - v.y) * g; v.z += (wz - v.z) * g;
    const yaw = Math.atan2(v.x, v.z), t = wrap(yaw - q.yaw); q.yaw += t * min(1, dt * 5); const e = min(1, dt * 6); q.bank += (-clamp(-0.8, 0.8, t * 1.8) - q.bank) * e; q.nose += (clamp(-0.5, 0.75, hyp(v.x, v.z) / 38 + (v.y < -4 ? 0.3 : 0)) - q.nose) * e; q.thrust = 0.85;
    move(q, dt);
  }
  function drop(q, dt) { const v = q.vel; v.y -= 9.8 * dt; v.x *= 1 - dt * 0.5; v.z *= 1 - dt * 0.5; q.yaw += q.spin * dt; q.bank += q.spin * 0.8 * dt; q.nose += q.spin * 0.5 * dt; q.thrust = 0; q.smoke = (q.smoke || 0) - dt; if (q.smoke <= 0 && dist(q) < 260 && C.cityCrashSmoke) { q.smoke = 0.12; safe(function () { C.cityCrashSmoke(q.pos.x, q.pos.y, q.pos.z, { count: 1, scale: 0.3, shade: 0.3 }); }); } move(q, dt); }

  function step(dt) {
    dt = min(0.08, dt || 0); if (!ALL.length) return; let nq = null, nd = 1e9;
    if (!C.game || C.game.state !== "playing" && C.game.state !== "paused") { for (const q of ALL.slice()) { q.done = null; gone(q); } return; }
    for (const q of ALL.slice()) {
      q.t += dt; if (q.downed) { drop(q, dt); if (q === D) { q.loss = 0.4; } } else if (q === D) pilot(q, dt); else if (q.to) alone(q, dt); else drop(q, dt);
      if (q.over) continue; const d = dist(q); if (d < 420 || q === D) dress(q); else if (d > 480 && q.group) strip(q); pose(q);
      if (q.group) { if (q === D && q.kind === "scout") q.group.visible = false; else q.group.visible = !(q.wait > 0); const A = q.made && q.made.rig; if (A && A.tick) safe(function () { A.tick(dt, { prop: q.thrust || 0, ph: q.downed ? "spent" : "fly" }); }); }
      if (!q.downed && !(q.wait > 0) && d < nd) { nd = d; nq = q; }
    }
    if (D) grain(D, dt);
    if (nq && C.heavyVoice) C.heavyVoice.bed("quad", nq === D ? (D.kind === "scout" ? 0.16 : 0.3) : nq.kind === "scout" ? 0.6 : 1, nq === D ? 6 : nd, 0.75 + 0.5 * (nq.thrust || 0.6));
  }
  if (C.onUpdate) C.onUpdate(38.74, step);
  // the horizon leans with the machine: after the camera has been set
  if (C.onAlways) (C.onAlwaysSorted || C.onAlways)(94.02, function () { if (D && C.cineCam.active && C.cineCam.rigid === lens) { const r = -D.bank * (D.kind === "scout" ? 0.12 : 0.8); if (abs(r) > 0.002) { C.camera.rotateZ(r); C.camera.updateMatrixWorld(); } } });

  C.quad = { fly: fly, recall: recall, fire: fire, send: send, step: step, all: ALL, watch: WATCH, KIND: KIND, eye: function () { return D ? D.pos : null; }, look: dir, get on() { return D; } };
})(window.CBZ);
