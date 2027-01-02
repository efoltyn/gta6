/* ============================================================
   city/bailout.js: OUT OF AN AIRCRAFT, AND EVERY WAY DOWN FROM THERE.

   Two halves. The machine nobody flies any more (a graveyard spiral that tightens by itself, or somebody else aboard takes it),
   and whoever stepped out of it. The shapes he wears and hangs from are city/jumpkit.js.

   HE FALLS     9.81, and the air: about 54 m/s flat, 75 head down. He looks where he wants to drift to and does.
   HE FLIES     in a wingsuit: lift and drag of 1.6 square metres of cloth under 85 kg. Nothing here says how fast or how far: look
                down and he dives and is fast, look up and he spends that speed on height, and with none left he mushes.
                About 2.7 m forward for one down. He goes where one looks; a turn is a bank and costs height like one.
   HE HANGS     under a ram-air canopy: 11 m/s forward, 4 down. One brake turns it, both slow it, and both pulled at the right
                moment before the ground stop him (that is the flare: the speed he has is spent on not sinking). The main can be
                let go; the reserve is the last one.

   Every aircraft carries a parachute. Who owns one, or a wingsuit (it comes with one), has it on a roof as well.
   Too late, and the ground is where the ordinary fall ladder (systems/physics.js) takes over: there is no second one here.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;
  CBZ.CONFIG = CBZ.CONFIG || {};
  for (const [k, v] of [["BAILOUT", true], ["BAILOUT_CHUTE", true], ["BAILOUT_TAKEOVER", true], ["BAILOUT_WATER_LANDING", true], ["BAILOUT_CUTAWAY", true],
    ["BAILOUT_MIN_AGL", 9]]) if (CBZ.CONFIG[k] == null) CBZ.CONFIG[k] = v;      // (MIN_AGL: lower than this, stepping out is just getting out)

  const on = () => CBZ.CONFIG.BAILOUT !== false;
  const { sin, cos, max, min, abs, hypot, exp, PI, sqrt } = Math, G = 9.81, VT = 54;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, ease = (r, dt) => 1 - exp(-r * dt), sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const turnTo = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };
  const kit = () => CBZ.jumpKit || null;

  function terrainFloorAt(x, z) {
    if (CBZ.cityCraftFloorY) { try { return CBZ.cityCraftFloorY(x, z); } catch (e) {} }
    if (CBZ.floorAt) { try { return CBZ.floorAt(x, z); } catch (e) {} }
    return 0;
  }

  function surfaceAt(x, z, fromY) {
    const P = CBZ.player;
    const fy = fromY != null ? fromY : (P && P.pos ? P.pos.y + 0.45 : undefined);
    const terr = terrainFloorAt(x, z);
    let surf = -Infinity;
    if (CBZ.walkGroundAt) { try { surf = CBZ.walkGroundAt(x, z, fy); } catch (e) {} }
    else if (CBZ.groundAt) { try { surf = CBZ.groundAt(x, z, fy); } catch (e) {} }
    if (!(surf === surf) || surf === -Infinity) return terr;
    const overWater = !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z));
    if (overWater) {
      const built = CBZ.builtTopAt ? CBZ.builtTopAt(x, z, fy) : -Infinity;
      if (built > terr && isFinite(built)) return Math.max(surf, built);
      return surf > Math.max(terr + 0.5, 0.25) ? surf : terr;
    }
    return Math.max(surf, terr);
  }

  /* ================= THE FALLING BODY ================= */
  const F = { active: false, phase: "", t: 0, yaw: 0, vx: 0, vz: 0, canopy: null, opening: 0, openT: 0, openFor: 2.4, bl: 0, br: 0, flare: 0, left: 2, suit: false, bank: 0, tilt: 0, vf: 0, cl: 0.42, speed: 0, fill: 0, rearm: false, auto: 0 };

  /* YOUR OWN EYES. No pair of arms of its own any more: it is the same body, the same cloth and the same lines everybody sees, looked at
     from where the head is (which goes, the lens is in it). In the suit the eye is a hand above the crown, where a camera sits on a
     helmet, or the wings would be behind it. */
  const EYE = { hid: [], on: false }, _h = THREE ? new THREE.Vector3() : null, _d = THREE ? new THREE.Vector3() : null;
  function eyes(ch, st) {
    const want = !!(st && CBZ.fps && CBZ.fps.active && ch && ch.group && ch.neck && CBZ.camera && !(CBZ.cineCam && CBZ.cineCam.active));
    if (!want) { if (EYE.on) { EYE.on = false; if (EYE.near) { CBZ.camera.near = EYE.near; CBZ.camera.updateProjectionMatrix(); } for (const o of EYE.hid) o.visible = true; EYE.hid.length = 0; if (CBZ.fps && CBZ.fps.active && ch && ch.group) ch.group.visible = false; } return; }
    if (!EYE.on) { EYE.on = true; EYE.near = CBZ.camera.near; for (const o of [ch.head, ch.neck]) if (o && o.visible !== false) { o.visible = false; EYE.hid.push(o); } }
    ch.group.visible = true; ch.group.updateMatrixWorld(true); const cam = CBZ.camera, a = CBZ.cam.yaw, p = CBZ.cam.pitch, hung = st.phase === "canopy" || st.phase === "opening"; ch.neck.getWorldPosition(_h);
    _d.set(-sin(a) * cos(p), -sin(p), -cos(a) * cos(p));
    if (hung) { _h.y += 0.13; _h.addScaledVector(_d, 0.10); } else { const y = ch.group.rotation.y, b = st.suit ? 0.62 : 0.02; _h.x -= sin(y) * b; _h.z -= cos(y) * b; _h.y += st.suit ? 0.40 : 0.17; }
    if (cam.near > 0.12) { cam.near = 0.12; cam.updateProjectionMatrix(); } cam.position.copy(_h); _h.add(_d); cam.up.set(0, 1, 0); cam.lookAt(_h); cam.rotateZ(-(F.bank || 0) * (st.suit ? 0.7 : 0.5)); cam.updateMatrixWorld(true);
  }
  CBZ.onAlways(99, function () { const ch = CBZ.playerChar; eyes(ch, ch && ch.skydiving && !(CBZ.player && CBZ.player.dead) ? ch.skydiving : null); });

  // ---- what he has
  const owns = (name) => { const E = CBZ.cityEcon; try { return !!(E && E.count && E.count(name) > 0); } catch (e) { return false; } };
  const suited = () => CBZ.game && CBZ.game.cityOutfitId === "wingsuit";
  // put on, or taken off again for what he had on before (the bag: city/itemicons.js)
  function wear(name) {
    const g = CBZ.game, ch = CBZ.playerChar; if (!g || !owns(name) || F.active) return false;
    if (/wing/i.test(name)) {
      if (suited()) { const was = g._suitOver; g._suitOver = null; if (CBZ.cityWearOutfit) CBZ.cityWearOutfit(was && was !== "wingsuit" ? was : "street", { silent: true }); }
      else { g._suitOver = g.cityOutfitId; if (CBZ.cityWearOutfit) CBZ.cityWearOutfit("wingsuit", { silent: true }); g.cityPackOn = true; }
    } else g.cityPackOn = !g.cityPackOn;
    if (CBZ.sfx) { try { CBZ.sfx("cloth"); } catch (e) {} } dressed(ch); return true;
  }
  // what is on his back and between his limbs while he is not falling
  function dressed(ch) { const K = kit(); if (!K || !ch) return; const g = CBZ.game || {}, w = suited(), p = g.mode === "city" && (F.active || w && (owns("Wingsuit") || w) || g.cityPackOn && owns("Parachute")); if (p || ch._bailoutHarness) K.rig(ch, !!p); if (w || ch._wingsuit) K.wings(ch, w && g.mode === "city"); }

  /* HIT WHILE HE FALLS (a blast, a blow) he is pushed along, and goes on falling. Given to the body solver instead, physics.js
     called him grounded, 400 metres up: the landing below took that for the street and killed him on it. */
  function shoved(v) {
    if (!F.active) return false; const P = CBZ.player, h = P._phys;
    if (v) { F.vx += v.vx || 0; F.vz += v.vz || 0; P.vy += v.vy || 0; }
    if (h) { h.air = false; h.down = 0; h.vx = h.vy = h.vz = h.kx = h.kz = 0; h._downEl = 0; } return true;
  }

  // seat: a rocket under it. It throws him clear of her, up, and the parachute opens by itself
  function beginFall(from, seat, keep) {
    const P = CBZ.player, g = CBZ.game || {}, ch = CBZ.playerChar; if (!P) return;
    Object.assign(F, { active: true, phase: "freefall", t: 0, rearm: false, opening: 0, openT: 0, bl: 0, br: 0, flare: 0, left: 2, auto: seat ? 1.15 : 0, bank: 0, tilt: 0, cl: 0.42, speed: 0, fill: 0, vf: 0, seen: null });
    if (from) {      // he goes on with the speed she had
      F.yaw = from.heading || 0; F.vx = (from.vx || 0) * 0.85; F.vz = (from.vz || 0) * 0.85; P.vy = min(0, (from.vy || 0) * 0.8);
      if (seat) { P.pos.y += 2.4; P.vy = clamp((from.vy || 0) * 0.35, -24, 14) + 24; F.vx *= 0.6; F.vz *= 0.6; }
    } else { F.yaw = CBZ.cam ? CBZ.cam.yaw + PI : 0; const v = keep || {}; F.vx = v.x || 0; F.vz = v.z || 0; }
    shoved(null);                                          // (what hit him in the seat does not throw him now)
    P.grounded = false; P._chuteTouchVy = 0; P._fallPeak = max(0, -(P.vy || 0));
    // the suit he owns goes on for the jump
    if (!seat && !suited() && owns("Wingsuit") && CBZ.cityWearOutfit) { g._suitOver = g.cityOutfitId; try { CBZ.cityWearOutfit("wingsuit", { silent: true }); } catch (e) {} }
    F.suit = !seat && suited(); if (F.suit) F.yaw = CBZ.cam ? CBZ.cam.yaw + PI : F.yaw;
    if (ch && ch.group) { ch.group.visible = true; ch.group.rotation.x = ch.group.rotation.z = 0; ch.skydiving = { phase: "freefall", t: 0, opening: 0, flare: 0, bailout: true, suit: F.suit }; }
    dressed(ch);
    // sewn while he still falls: it is there, drawn, the moment he pulls
    const K = kit(); if (K && !F.spare) { F.spare = K.canopy("main"); try { if (CBZ.renderer && CBZ.renderer.compileAsync) CBZ.renderer.compileAsync(F.spare, CBZ.camera, CBZ.scene).catch(function () {}); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("wind"); } catch (e) {} }
  }

  function deploy() {
    if (!F.active || F.phase !== "freefall" || !(F.left > 0) || CBZ.CONFIG.BAILOUT_CHUTE === false) return false; const K = kit(); if (!K) return false;
    const low = aglNow() < 150; F.phase = "canopy"; F.openT = 0; F.opening = 0; F.flare = F.bl = F.br = 0; F.tilt = 0; F.openFor = low ? 1.35 : 2.5;      // (low down it is packed to open fast)
    const sp = hypot(F.vx, F.vz); if (sp > 6) F.yaw = Math.atan2(F.vx, F.vz); F.vf = min(16, sp);
    F.canopy = F.left > 1 ? F.spare || K.canopy("main") : K.canopy("reserve"); if (F.left > 1) F.spare = null; F.left--; if (CBZ.scene) CBZ.scene.add(F.canopy); hang();
    if (CBZ.sfx) { try { CBZ.sfx("cloth"); } catch (e) {} } return true;
  }
  CBZ.cityChuteDeploy = deploy;

  // let the main go and fall again. The key has to come up before it pulls the next one
  function cutAway() {
    if (!F.active || F.phase !== "canopy" || CBZ.CONFIG.BAILOUT_CUTAWAY === false) return false;
    release(false); F.phase = "freefall"; F.opening = 0; F.flare = 0; F.rearm = true; F.suit = suited(); F.fill = 0; F.cl = 0.42;
    if (CBZ.sfx) { try { CBZ.sfx("cloth"); } catch (e) {} } return true;
  }
  CBZ.cityChuteCut = cutAway;
  function release(held) { const K = kit(), P = CBZ.player; if (F.canopy) { if (K && F.opening > 0.3) K.drop(F.canopy, { x: F.vx * (held ? 0.5 : 0.8), y: held ? -1 : (P.vy || 0) * 0.6, z: F.vz * (held ? 0.5 : 0.8), held: held }); else if (F.canopy.parent) F.canopy.parent.remove(F.canopy); } F.canopy = null; }
  if (typeof addEventListener === "function") addEventListener("keydown", function (e) { if (!e || e.repeat || (e.key !== " " && e.key !== "f" && e.key !== "F")) return; if (F.active && F.phase === "canopy" && F.openT > 0.5) cutAway(); });

  CBZ.cityChuteState = function () { return F.active ? { phase: F.phase, agl: aglNow(), opening: F.opening, flare: F.flare, suit: F.suit && F.phase === "freefall", speed: F.speed, bank: F.bank, left: F.left } : null; };
  function aglNow() { const P = CBZ.player; return P ? max(0, P.pos.y - surfaceAt(P.pos.x, P.pos.z, P.pos.y + 1)) : 0; }

  function endFall(landed) {
    release(true); F.active = false; F.phase = ""; F.opening = 0; F.flare = 0; F.speed = 0; F.bank = 0;
    const ch = CBZ.playerChar, P = CBZ.player; if (ch) { if (ch.skydiving && ch.skydiving.bailout) ch.skydiving = null; if (ch.setHandPose) ch.setHandPose("both", "relaxed"); if (ch.group) { ch.group.rotation.x = ch.group.rotation.z = 0; } dressed(ch); }
    if (P) { P._chuteTouchVy = 0; if (landed) { P.grounded = true; P.vy = 0; } }
  }

  // the canopy over him, tilted with him
  const _e = THREE ? new THREE.Euler(0, 0, 0, "YXZ") : null, _u = THREE ? new THREE.Vector3() : null;
  function hang() {
    const c = F.canopy, P = CBZ.player, K = kit(); if (!c || !P) return; _e.set(F.tilt, F.yaw, F.bank); _u.set(0, K.HANG, 0).applyEuler(_e); c.rotation.order = "YXZ"; c.rotation.copy(_e); c.position.set(P.pos.x + _u.x, P.pos.y + _u.y, P.pos.z + _u.z);
    K.shape(c, { open: F.opening, bl: F.bl, br: F.br, t: F.t, load: 1 / max(0.4, cos(F.bank)) });
  }

  // ---- the three ways through the air. v is what he does against it; P.vy is his, and physics.js only moves him by it
  const inp = { x: 0, y: 0 };
  function input() { const k = CBZ.keys || {}, s = CBZ.touchStickAxis ? CBZ.touchStickAxis() : null; inp.x = (k["d"] ? 1 : 0) - (k["a"] ? 1 : 0); inp.y = (k["w"] ? 1 : 0) - (k["s"] ? 1 : 0); if (s && (abs(s.x) > 0.08 || abs(s.y) > 0.08)) { inp.x = clamp(s.x, -1, 1); inp.y = clamp(s.y, -1, 1); } return inp; }
  function falling(P, dt, I) {
    const cam = CBZ.cam, a = cam ? cam.yaw : F.yaw - PI, fx = -sin(a), fz = -cos(a), v = hypot(F.vx, P.vy, F.vz), head = max(0, I.y), vt = mix(VT, 74, head * 0.8), q = G * v / (vt * vt);
    // flat on the air he can push himself along it
    const grip = sm((-P.vy - 12) / 25), wx = (fx * I.y - fz * I.x) * 15, wz = (fz * I.y + fx * I.x) * 15; F.vx += (-F.vx * q + (wx * grip - F.vx * grip * 0.5) * 0.7) * dt; F.vz += (-F.vz * q + (wz * grip - F.vz * grip * 0.5) * 0.7) * dt; P.vy += (-G - P.vy * q) * dt;
    F.yaw += turnTo(F.yaw, a + PI) * ease(2.2, dt); F.bank += (I.x * 0.22 - F.bank) * ease(3, dt); F.tilt += (I.y * 0.42 - F.tilt) * ease(2.5, dt); F.speed = v;
  }
  const S = 1.6, RHO = 1.2, KG = 85;
  function flying(P, dt, I) {
    const cam = CBZ.cam; if (cam && I.x) cam.yaw -= I.x * 0.85 * dt;
    F.fill = min(1, F.fill + dt * sm((hypot(F.vx, P.vy, F.vz) - 6) / 16) * 2.2);
    const v = max(0.5, hypot(F.vx, P.vy, F.vz)), h = max(0.5, hypot(F.vx, F.vz)), look = cam ? cam.pitch : 0.25, way = cam ? cam.yaw + PI : F.yaw;
    // how much he asks of the cloth: looking level is the long glide, down is the dive, up is the pull
    const ask = clamp(0.46 - (look - 0.22) * 0.72 - I.y * 0.34, 0.06, 1.12), off = turnTo(Math.atan2(F.vx, F.vz), way), want = clamp(-off * 1.7, -1.15, 1.15); F.bank += (clamp(want + I.x * 0.25, -1.2, 1.2) - F.bank) * ease(3.4, dt);
    const stall = sm((v - 13) / 12), load = 1 / max(0.45, cos(F.bank)); F.cl += (min(1.15, ask * mix(1, load, 0.75)) - F.cl) * ease(3.2, dt);
    const cl = F.cl * stall * F.fill, cd = mix(0.62, 0.075 + 0.40 * cl * cl, F.fill * mix(0.5, 1, stall)), q = 0.5 * RHO * S * v / KG, L = min(q * v * cl, 34), D = q * cd;
    // lift: at right angles to the way he goes, in the plane he is banked in
    const ux = F.vx / v, uy = P.vy / v, uz = F.vz / v, rx = -F.vz / h, rz = F.vx / h, nx = -uy * (F.vx / h), ny = h / v, nz = -uy * (F.vz / h), cb = cos(F.bank), sb = sin(F.bank) * 1.35; void ux; void uz;
    F.vx += (nx * L * cb + rx * L * sb - F.vx * D) * dt; F.vz += (nz * L * cb + rz * L * sb - F.vz * D) * dt; P.vy += (ny * L * cb - G - P.vy * D) * dt;
    if (h < 14) { const p = 5.5 * (1 - h / 14) * F.fill; F.vx += sin(way) * p * dt; F.vz += cos(way) * p * dt; }      // (out of the door or off a roof he dives into it)
    F.yaw += turnTo(F.yaw, h > 5 ? Math.atan2(F.vx, F.vz) : way) * ease(6, dt); F.speed = v; const path = Math.atan2(-P.vy, h); F.tilt += (path - (0.06 + F.cl * 0.30) - F.tilt) * ease(5, dt);
  }
  function hanging(P, dt, I) {
    F.openT += dt; const x = clamp(F.openT / F.openFor, 0, 1); F.opening = x < 0.28 ? 0.32 * sm(x / 0.28) : x < 0.58 ? mix(0.32, 0.50, (x - 0.28) / 0.30) : mix(0.50, 1, sm((x - 0.58) / 0.42)); const up = sm((F.opening - 0.45) / 0.5);
    const both = max(0, -I.y), pull = (s) => clamp(both + max(0, s * I.x) * 0.72, 0, 1), k = ease(6.5, dt); F.bl += (pull(-1) * up - F.bl) * k; F.br += (pull(1) * up - F.br) * k; F.flare = min(F.bl, F.br);
    const b = (F.bl + F.br) / 2, dif = F.br - F.bl, r = dif * 1.55 * up, front = max(0, I.y) * up, goal = 11.2 - 6.6 * F.flare - 1.0 * abs(dif) + 3.2 * front; void b;
    F.yaw -= r * dt; if (CBZ.cam) CBZ.cam.yaw -= r * dt; const lean = Math.atan(max(F.vf, 4) * r / G); F.bank += (lean - F.bank) * ease(3.2, dt);
    // the speed it has over the speed its brakes want is lift, and what is missing is sink
    if (up > 0.02) F.vf += (goal - F.vf) * ease(0.75, dt); const sink = 4.3 - 1.3 * F.flare + 3.0 * front + 5.5 * (1 / max(0.45, cos(F.bank)) - 1) - 0.62 * (F.vf - goal), stalled = F.flare > 0.93 && F.vf < 5.4; F.stall = stalled ? min(1, (F.stall || 0) + dt * 0.5) : max(0, (F.stall || 0) - dt * 1.5);
    const w = wind(), tx = sin(F.yaw) * F.vf * up + w.x * up, tz = cos(F.yaw) * F.vf * up + w.z * up, ty = -max(-0.6, sink + 4.5 * F.stall);
    if (up < 1) {      // it opens: from the speed he falls at down to its own, never harder than about four g
      const vt = mix(VT, 5.4, Math.pow(sm(F.opening), 0.55)), v = hypot(F.vx, P.vy, F.vz), a = min(G * (v / vt) * (v / vt), 40), d = a / max(1, v); F.vx -= F.vx * d * dt; F.vz -= F.vz * d * dt; P.vy += (-G - P.vy * d) * dt;
    }
    const f = ease(6 * up * up, dt); F.vx += (tx - F.vx) * f; F.vz += (tz - F.vz) * f; P.vy += (ty - P.vy) * f; F.speed = hypot(F.vx, P.vy, F.vz);
    F.tilt += (clamp((goal - F.vf) * 0.055, -0.4, 0.4) * up + 0.05 * sin(F.t * 1.3) * (1 - up) - F.tilt) * ease(2.6, dt); P._fallPeak = max(0, -P.vy);
  }
  const _w = { x: 0, z: 0 };
  function wind() { let w = null; try { w = CBZ.weatherWind && CBZ.weatherWind(); } catch (e) {} const v = w && isFinite(w.speed) ? min(14, +w.speed) / (hypot(w.x, w.z) || 1) : 0; _w.x = v ? w.x * v : 0; _w.z = v ? w.z * v : 0; return _w; }

  /* ================= THE PILOTLESS MACHINE ================= */
  const ghosts = [], _away = THREE ? new THREE.Vector3() : null;

  function crewAboard(craft) {
    if (CBZ.CONFIG.BAILOUT_TAKEOVER === false) return false;
    if (!craft) return false;
    if (craft.pilot || craft.copilot) return true;
    const ud = craft.group && craft.group.userData;
    // An airliner has a modelled cabin and flight deck — somebody is up front.
    if (ud && (ud.cabin || ud.cockpit)) return true;
    if (craft.airClass === "airliner") return true;
    return false;
  }

  function abandon(craft) {
    if (!craft) return;
    const recovered = !craft.lost && !(craft.hp <= 0) && !(CBZ.airEjects && CBZ.airEjects(craft)) && crewAboard(craft);      // (nobody flies on what has no wing, and a fighter has one seat)
    ghosts.push({
      craft: craft,
      recovered: recovered,
      t: 0,
      roll: (craft.roll || 0) || 0.05,   // whatever bank you left it in, or a nudge
      pitch: craft.pitch || 0,
      spin: 0,
      heli: craft.kind === "heli" || craft.airClass === "heli",
    });
    if (recovered && CBZ.city && CBZ.city.note) {
      CBZ.city.note("Someone else has the controls.", 3, { from: "Radio", app: "messages" });
    }
  }

  function tickGhost(G, dt) {
    const c = G.craft;
    if (!c || !c.group) return false;
    G.t += dt;
    const gy = Math.max(terrainFloorAt(c.pos.x, c.pos.z), CBZ.surfaceTopAt ? CBZ.surfaceTopAt(c.pos.x, c.pos.z) : -1e9);

    // a wing or the tail is off: it goes on falling the way it fell with him in it
    if (c.lost && CBZ.airBreak) {
      CBZ.airBreak.effects(c, dt); CBZ.airBreak.lostStep(c, dt); c.pos.x += c.vx * dt; c.pos.y += c.vy * dt; c.pos.z += c.vz * dt; G.roll = c.roll; G.pitch = c.pitch; applyPose(c, G);
      if (c.pos.y - (c.belly || 1.2) <= gy + 0.4) { impact(c, gy); return false; } return G.t < 90;
    }
    if (G.recovered) {
      // Levels out over a couple of seconds, climbs away and flies home: once
      // it is far off or nobody looks it stands where it was taken from. (It
      // was let go of after forty seconds and hung in the sky for good.)
      G.roll += (0 - G.roll) * Math.min(1, dt * 1.6);
      // (whoever has it looks where it goes: a mountain, a tower ahead, and it climbs)
      if (!(G.look > 0)) { G.look = 0.4; let top = gy; for (const m of [250, 600, 1100]) { const x = c.pos.x + Math.sin(c.heading) * m, z = c.pos.z + Math.cos(c.heading) * m; top = Math.max(top, terrainFloorAt(x, z), CBZ.surfaceTopAt ? CBZ.surfaceTopAt(x, z) : -1e9); } G.up = c.pos.y < top + 160 ? 0.36 : 0.05; } G.look -= dt;
      G.pitch += (G.up - G.pitch) * Math.min(1, dt * 1.4);
      const sp = Math.max(28, c.speed || 40);
      c.pos.x += Math.sin(c.heading) * sp * dt;
      c.pos.z += Math.cos(c.heading) * sp * dt;
      c.pos.y += Math.sin(G.pitch) * sp * dt;
      applyPose(c, G);
      // a recovery too low to clear what is under it is an impact like any
      // other: it used to have no floor at all, so a jet abandoned in a dive
      // over the bay went down through the sea and climbed back out of it
      if (c.pos.y - (c.belly || 1.2) <= gy + 0.4) { impact(c, gy); return false; }
      if (G.t < 25) return true;
      const C = CBZ.camera, d = C ? hypot(c.pos.x - C.position.x, c.pos.y - C.position.y, c.pos.z - C.position.z) : 1e9;
      if (d < 2600 && G.t < 240) { if (d < 500 || !C) return true; C.getWorldDirection(_away); if (((c.pos.x - C.position.x) * _away.x + (c.pos.y - C.position.y) * _away.y + (c.pos.z - C.position.z) * _away.z) / d > 0.3) return true; }
      const H = c.home; if (H && C && hypot(H.x - C.position.x, H.z - C.position.z) < 260 && G.t < 240) return true;      // (not onto its stand in front of him)
      if (CBZ.airHome) CBZ.airHome(c); return false;
    }

    if (G.heli) {
      // No collective: it sinks, and engine torque with no tail authority
      // walks the nose round.
      G.spin += dt * 1.5;
      c.heading += G.spin * dt;
      c.vy = (c.vy || 0) - 9.4 * dt * 0.75;
      c.pos.y += c.vy * dt;
      G.roll += (Math.sin(G.t * 2.2) * 0.28 - G.roll) * dt * 2;
      G.pitch = -0.18;
    } else {
      // THE SPIRAL. Bank tilts the lift vector, so the nose drops; the nose
      // dropping builds speed; speed deepens the bank. Each term feeds the
      // next, so it tightens by itself rather than on a script.
      G.roll += Math.sign(G.roll || 1) * dt * (0.34 + Math.abs(G.roll) * 0.55);
      G.roll = Math.max(-1.5, Math.min(1.5, G.roll));
      G.pitch -= Math.abs(G.roll) * dt * 0.55;
      G.pitch = Math.max(-1.15, G.pitch);
      c.speed = Math.min(140, (c.speed || 40) + (-G.pitch) * 26 * dt);
      c.heading -= G.roll * dt * 0.85;                       // bank turns it (roll + = right, a right turn lowers heading)
      const fwd = Math.cos(G.pitch) * c.speed;
      c.pos.x += Math.sin(c.heading) * fwd * dt;
      c.pos.z += Math.cos(c.heading) * fwd * dt;
      c.pos.y += Math.sin(G.pitch) * c.speed * dt;
    }
    applyPose(c, G);

    if (c.pos.y - (c.belly || 1.2) <= gy + 0.4) {
      impact(c, gy);
      return false;
    }
    return G.t < 90;
  }

  function applyPose(c, G) {
    c.roll = G.roll; c.pitch = G.pitch;
    if (CBZ.citySetCraftRotation) {
      try { CBZ.citySetCraftRotation(c, G.pitch, c.heading, G.roll); } catch (e) {}
    }
    if (c.group) c.group.position.set(c.pos.x, c.pos.y, c.pos.z);
  }

  /* The wreck is priced through the shared ordnance bus so it damages
     buildings, starts fires and kills exactly like any other impact of that
     mass and speed. No second blast path — CLAUDE.md forbids hand-rolling
     one, and the bus already models kinetic energy from mass and speed. */
  function impact(c, gy) {
    const speed = Math.max(20, c.speed || 40);
    const mass = (c.mass || (c.airClass === "airliner" ? 72000 : c.kind === "heli" ? 5200 : 12000));
    /* INTO THE SEA it goes under. The fireball and the vanish below are a
       land crash; over open water (and no deck between) the machine hit the
       sea at the bus's own floor, burst at the waterline and disappeared, which
       read as the water being a hard floor. Now: the splash
       (world/water_impact.js), and the airframe swamps and sinks to the
       seabed (world/water_float.js, the same owner as a drowned car). */
    const sea = !!(CBZ.cityWaterAt && CBZ.cityWaterAt(c.pos.x, c.pos.z)) &&
      !(CBZ.surfaceTopAt && CBZ.surfaceTopAt(c.pos.x, c.pos.z) > (CBZ.floorAt ? +CBZ.floorAt(c.pos.x, c.pos.z) || 0 : 0) + 0.01);
    const vf = Math.cos(c.pitch || 0) * speed, sink = Math.max(4, c.vy < 0 ? -c.vy : 0, -Math.sin(c.pitch || 0) * speed), fall = { x: c.pos.x, y: c.pos.y, z: c.pos.z, vx: Math.sin(c.heading) * vf, vy: -sink, vz: Math.cos(c.heading) * vf, yaw: c.modelYawOffset, byPlayer: true };
    if (sea && CBZ.airFire) { try { const d = c.group && c.group.userData.aircraftDims || {}; CBZ.airFire.water({ x: c.pos.x, z: c.pos.z, dx: Math.sin(c.heading), dz: Math.cos(c.heading), v: vf, sink: sink, span: d.span || 11, cls: (d.length || 12) > 24 ? "airliner" : "jet" }); } catch (e) {} }
    if (sea && CBZ.airBreak && c.group && c.group.parent && CBZ.airBreak.crash(c.group, Object.assign({ kind: "water" }, fall))) { c.dead = true; return; }
    if (sea && c.group && c.group.parent && CBZ.waterFloat) {
      const sy = CBZ.citySeaHeightAt ? +CBZ.citySeaHeightAt(c.pos.x, c.pos.z) || 0 : 0;
      if (CBZ.waterHit) {
        try { CBZ.waterHit(c.pos.x, sy, c.pos.z, { kind: "vehicle", mass: mass, speed: speed, src: c.group }); } catch (e) {}
      }
      c.pos.y = sy + 0.3; c.group.position.y = c.pos.y;
      try {
        CBZ.waterFloat(c.group, { len: c.airClass === "airliner" ? 36 : 12, beam: c.airClass === "airliner" ? 5 : 3,
          ride: 0.2, waterlog: 0.8, tilt: false, keepDead: true, kind: "wreck" });
      } catch (e) {}
      c.dead = true;
      return;
    }
    if (CBZ.detonate) {
      try {
        // "aircraft-impact" was never a bus row — it degraded to the unknown-kind
        // firecracker (power 1, radius 6) for this path's whole life; and
        // `frontal` is METRES of sever, so `true` coerced to a 1 m nick. Route
        // by the craft's real class and let the kinetic law price mass×speed².
        CBZ.detonate(c.pos.x, Math.max(gy, c.pos.y), c.pos.z,
                     c.airClass === "airliner" ? "crashAirliner" : c.kind === "heli" ? "crashSmall" : "crashJet",
                     { mass: mass, speed: speed, byPlayer: true, frontal: 3 });
      } catch (e) {}
    } else if (CBZ.cityAirstrikeExplosion) {
      try { CBZ.cityAirstrikeExplosion(c.pos.x, c.pos.z, { power: 3.0, radius: 16, y: c.pos.y, byPlayer: true }); } catch (e) {}
    }
    if (CBZ.airBreak && c.group && c.group.parent) { try { CBZ.airBreak.crash(c.group, fall); } catch (e) {} }
    if (c.group && c.group.parent) c.group.parent.remove(c.group);
    c.dead = true;
  }

  /* PUBLIC: playeraircraft.js hands the machine over here when you step out of
     it in flight. Returns true when this file has taken ownership. */
  CBZ.cityBailOut = function (craft, seat) {
    if (!on() || !craft || !craft.pos) return false;
    const gy = surfaceAt(craft.pos.x, craft.pos.z, craft.pos.y + 1);
    const agl = craft.pos.y - gy;
    if (!(agl > (seat ? 1 : CBZ.CONFIG.BAILOUT_MIN_AGL))) return false;   // parked/landing: normal exit
    if (craft.onGround) return false;
    abandon(craft);
    beginFall(craft, seat);
    return true;
  };

  /* ================= TICK ================= */
  CBZ.onUpdate(CBZ.PRIO && CBZ.PRIO.after ? CBZ.PRIO.after(CBZ.PRIO.VEHICLES, 7) : 17.7, function (dt) {
    if (!dt) return;
    for (let i = ghosts.length - 1; i >= 0; i--) { let keep = false; try { keep = tickGhost(ghosts[i], dt); } catch (e) { keep = false; } if (!keep) ghosts.splice(i, 1); }
    const P = CBZ.player, ch = CBZ.playerChar, g = CBZ.game || {}, K = kit();
    if (!F.active) {
      const air = !!(P && !P.dead && !P.driving && !P._swim && !P._mountedAnimal && g.state === "playing" && !P.grounded && (P.vy || 0) < -8 && (P._fallPeak || 0) > 8);
      // off a roof with a parachute, or the suit: the same fall, if there is room for it
      if (air && on() && g.mode === "city" && P._parachuted !== false && (suited() || owns("Wingsuit") || owns("Parachute")) && aglNow() > 26) { const v = F.last || { x: 0, z: 0 }; beginFall(null, false, v); return; }
      if (P && P.pos) { const l = F.last || (F.last = { x: 0, z: 0, px: P.pos.x, pz: P.pos.z }); l.x = clamp((P.pos.x - l.px) / dt, -14, 14); l.z = clamp((P.pos.z - l.pz) / dt, -14, 14); l.px = P.pos.x; l.pz = P.pos.z; }
      if (ch) {
        if (air) ch.skydiving = { phase: "freefall", t: (ch.skydiving && ch.skydiving.generic ? ch.skydiving.t : 0) + dt, opening: 0, flare: 0, generic: true }; else if (ch.skydiving && ch.skydiving.generic) ch.skydiving = null;
        dressed(ch); if (K && ch._wingsuit && ch._wingsuit.mesh.visible && ch.group.visible) K.wingsPose(ch, { fill: 0, t: 0, speed: 0 });
      }
      return;
    }
    if (!P || P.dead) { endFall(false); return; }
    F.t += dt; const k = CBZ.keys || {}, prevVy = P.vy || 0;

    // the water, a roof, the ground: before he is moved along, or a roof under his feet is not one
    const overWater = !!(CBZ.cityWaterAt && CBZ.cityWaterAt(P.pos.x, P.pos.z)), seaY = overWater ? (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(P.pos.x, P.pos.z) : (CBZ.waterSeaY ? CBZ.waterSeaY() : -0.48)) : -0.48;
    const surfY = surfaceAt(P.pos.x, P.pos.z, P.pos.y + 0.45), openWater = overWater && surfY <= max(seaY + 0.5, 0.25);
    if (CBZ.CONFIG.BAILOUT_WATER_LANDING !== false && openWater && P.pos.y <= max(seaY + 0.45, 0.12)) { const sink = min(prevVy || -(P._chuteTouchVy || 0) || 0, -2.5); endFall(false); P.grounded = false; P.vy = sink; return; }
    if (P._ragOn) { endFall(false); return; }              // (the body solver has him: he lands when his body does, and is charged for it there)
    const solid = P.grounded && !(openWater && P.pos.y <= 0.15);
    if (F.t > 0.15 && (solid || (!openWater && P.pos.y <= surfY + 0.08))) {
      // (belly first in the suit the ground takes the speed forward as well)
      const hung = F.phase === "canopy", hit = max(-prevVy, P._chuteTouchVy || 0, P._fallPeak || 0, hung ? 0 : hypot(F.vx, F.vz) * 0.65); if (!solid || P.pos.y < surfY) P.pos.y = surfY;      // (on a deck that moves he stays where physics.js stood him)
      endFall(true);
      if (hit > (hung ? 10 : 11)) {
        const dead = hit >= 24; if (g.mode !== "city" && CBZ.hurtWorldPlayer) { try { CBZ.hurtWorldPlayer(dead ? 9999 : max(8, ((hit - 9) / 15) * 120), P.pos.x, P.pos.z, "fell without a parachute"); } catch (e) {} }
        else { if (CBZ.cityFallLand) { try { CBZ.cityFallLand(hit); } catch (e) {} } if ((dead || !CBZ.cityFallLand) && !P.dead && CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(dead ? 9999 : 0.95 * (hit - 9) * (hit - 9) + 2 * (hit - 9), P.pos.x, P.pos.z, "fell", false, null, false); } catch (e) {} } }
      } else { P._fallPeak = 0; if (CBZ.sfx) { try { CBZ.sfx("land"); } catch (e) {} } }
      return;
    }

    if (F.phase === "freefall") { if (F.auto > 0 && (F.auto -= dt) <= 0) deploy(); if (F.rearm) { if (!k[" "] && !k["f"]) F.rearm = false; } else if (F.t > 0.35 && (k[" "] || k["f"])) deploy(); }
    const I = input(), n = max(1, Math.ceil(dt / 0.02)), h = dt / n; for (let i = 0; i < n; i++) { if (F.phase === "canopy") hanging(P, h, I); else if (F.suit) flying(P, h, I); else falling(P, h, I); }
    P.pos.x += F.vx * dt; P.pos.z += F.vz * dt; const cx = P.pos.x, cz = P.pos.z;
    if (CBZ.collide) { try { CBZ.collide(P.pos, P.radius || 0.38, P.pos.y + 0.15, P.pos.y + 1.75); } catch (e) {} }
    // into a wall: at that speed it is one
    const bx = P.pos.x - cx, bz = P.pos.z - cz, bl = hypot(bx, bz); if (bl > 0.01) { const nx = bx / bl, nz = bz / bl, into = -(F.vx * nx + F.vz * nz); if (into > 0) { F.vx += nx * into * 1.15; F.vz += nz * into * 1.15; F.vf *= 0.4; if (into > 14 && CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(into > 24 ? 9999 : (into - 12) * 6, P.pos.x, P.pos.z, "flew into a wall", false, null, false); } catch (e) {} } } }
    P.grounded = false; if (P.dead) { endFall(false); return; }

    if (ch && ch.group) {
      const c = F.phase === "canopy"; ch.group.rotation.order = "YXZ"; ch.group.position.set(P.pos.x, P.pos.y, P.pos.z); ch.group.rotation.set(c ? F.tilt * 0.8 : 0, F.yaw, F.bank);
      ch.skydiving = { phase: c && F.opening < 0.98 ? "opening" : F.phase, t: F.t, opening: F.opening, flare: F.flare, bl: F.bl, br: F.br, bailout: true, suit: F.suit, tilt: F.tilt, fill: F.fill, drive: max(0, I.y) }; dressed(ch);
      if (ch.setHandPose) ch.setHandPose("both", c ? "grip" : "open");
      if (K && F.suit) K.wingsPose(ch, { fill: c ? 0 : F.fill, t: F.t, speed: F.speed });
    }
    hang(); const V = CBZ.heavyVoice; if (V && V.bed) V.bed("rush", clamp((F.speed - 3) / 50, 0.05, 1.1), 0, 0.5 + F.speed / 45);
  });

  CBZ.cityChutePrompt = function () { return (F.active && F.phase === "freefall" && F.left > 0) ? "Deploy chute" : null; };
  CBZ.bailoutAudit = function () { return { ghosts: ghosts.length, falling: !!F.active, phase: F.phase || null, suit: F.suit, speed: F.speed, left: F.left, bank: F.bank, cl: F.cl, vf: F.vf }; };
  CBZ.cityJump = { wear: wear, worn: function (name) { return /wing/i.test(name) ? suited() : !!(CBZ.game && CBZ.game.cityPackOn); }, begin: beginFall, shoved: shoved };
})();
