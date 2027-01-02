/* ============================================================
   city/throwns.js — WHAT LEAVES THE HAND: the grenade and the smoke can.

   (Taken out of city/combat.js, where a thrown grenade knew the floor and nothing
   else: it went through walls, slid like soap and was gone after a second and a half.)

   THE FLIGHT. A small hard body: it falls at 9.8, turns in the air as it left the
   hand, knocks against walls, cars and steps (CBZ.collide, the same walls he runs
   into) and gives back a third of its speed; on the ground it hops two or three
   times, then ROLLS, on its side, down whatever slope there is, and slows. The can
   rolls on its long side only.
   THE LEVER flies off as the hand lets go: a bit of tin with a ring to it. From then
   on it is a matter of seconds.

   GRENADE     systems/impactbus.js "grenade" row, where it lies. What makes it look like one is the metal: in
               the same instant dust leaps from the ground and from every wall
               round about, in points, out to nine metres.
   SMOKE CAN   a spit of sparks, a hiss, a hard jet, and a bank of smoke that
               builds in ten seconds and stands for a minute (systems/smokebodies.js
               bank). Nobody sees through it, he neither (brain.js, city/los.js).
               The can lies there afterwards, scorched.

   One key [G] throws what is in the hand, or a grenade if there is one.
     CBZ.cityThrowFromInventory({ power, item })   CBZ.cityGrenadeCount()
     CBZ.citySmokeCount(item?)                     CBZ.citySmokeItem()
     CBZ.cityLobExplosive(x,y,z, dx,dy,dz, opts)   opts.smoke = a colour: a can
     CBZ.cityThrowGrenade(x,z, dx,dz, opts)        CBZ.cityClearGrenades()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onAlways) return;
  const g = CBZ.game, PHONE = CBZ.deviceClass === "phone";
  let seed = 90187; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

  // ---- the goods ----------------------------------------------------------
  const FRAG = "Grenade", SMOKES = { "Smoke Grenade": "white", "Red Smoke": "red", "Green Smoke": "green", "Violet Smoke": "violet", "Yellow Smoke": "yellow" };
  function goods() {
    const e = CBZ.cityEcon; if (!e || !e.ITEMS) return;
    for (const n in SMOKES) if (!e.ITEMS[n]) e.ITEMS[n] = { value: 90, tag: "throwable", throwable: "smoke", smoke: SMOKES[n] };
    const S = e.SHOP_STOCK && e.SHOP_STOCK.guns; if (S && S.indexOf("Smoke Grenade") < 0) { const i = S.indexOf(FRAG); S.splice(i < 0 ? S.length : i + 1, 0, ...Object.keys(SMOKES)); }
  }
  goods();
  const count = (n) => CBZ.cityEcon && CBZ.cityEcon.count ? CBZ.cityEcon.count(n) | 0 : ((g.cityInv && g.cityInv[n]) || 0) | 0;
  let chosen = null;                                           // the colour he took in hand last
  function smokeItem(want) { if (want && SMOKES[want]) chosen = want; if (chosen && count(chosen) > 0) return chosen; for (const n in SMOKES) if (count(n) > 0) return (chosen = n); return null; }
  function hud() { g.cityGrenades = count(FRAG); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }

  // ---- in the air, on the ground --------------------------------------------
  const R = { frag: 0.034, can: 0.032, bit: 0.008 }, FUSE = { frag: 3.2, can: 1.7 }, MAX = 14, G9 = 9.8;
  const live = [], bits = [], _p = { x: 0, y: 0, z: 0 }, _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _v = new THREE.Vector3();
  function floorOf(b) {
    let f = (CBZ.floorAt ? CBZ.floorAt(b.x, b.z, b.y + 0.25) : 0) || 0;
    // (floorAt knows the land: over water it lies on the swell)
    if (CBZ.citySeaHeightAt && CBZ.cityWaterAt && CBZ.cityWaterAt(b.x, b.z)) { const s = CBZ.citySeaHeightAt(b.x, b.z); if (isFinite(s) && s > f) f = s; }
    return f;
  }
  const sound = (n, b, v, pitch) => { if (CBZ.sfx && CBZ.player && CBZ.player.pos) { const d = Math.hypot(b.x - CBZ.player.pos.x, b.z - CBZ.player.pos.z); if (d < 45) try { CBZ.sfx(n, { volume: v, pitch: pitch, dist: d }); } catch (e) {} } };
  function turn(b, dt) { const m = b.mesh; if (!m || !b.w) return; _q.setFromAxisAngle(_ax.set(b.ux, b.uy, b.uz), b.w * dt); m.quaternion.premultiply(_q); }
  // lies on its long side, rolling about it: the axis across the way it goes
  function lay(b, dt) {
    const v = Math.hypot(b.vx, b.vz), m = b.mesh; if (!m) return; if (v > 0.05) { b.ux = b.vz / v; b.uy = 0; b.uz = -b.vx / v; } b.w = v / b.r;
    turn(b, dt); if (b.kind === "frag") return;
    _v.set(0, 1, 0).applyQuaternion(m.quaternion); _ax.set(b.ux, 0, b.uz); if (_ax.lengthSq() < 0.1) _ax.set(1, 0, 0); if (_v.dot(_ax) < 0) _ax.negate(); _q.setFromUnitVectors(_v, _ax.normalize()); const k = new THREE.Quaternion().slerp(_q, 1 - Math.exp(-dt * 12)); m.quaternion.premultiply(k);
  }
  function move(b, dt) { if (b.dice == null) return go(b, dt); const s = seed; seed = b.dice; try { go(b, dt); } finally { b.dice = seed; seed = s; } }
  function go(b, dt) {
    const n = Math.max(1, Math.ceil(dt * Math.max(4, Math.hypot(b.vx, b.vy, b.vz)) / 0.09)), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (!b.down) b.vy -= G9 * h;
      let nx = b.x + b.vx * h, nz = b.z + b.vz * h; const ny = b.y + b.vy * h;
      if (CBZ.collide && (b.vx || b.vz)) {                       // a wall, a car, a counter: it knocks and comes back
        _p.x = nx; _p.z = nz; CBZ.collide(_p, b.r, ny - b.r, ny + b.r); const px = _p.x - nx, pz = _p.z - nz, l = Math.hypot(px, pz);
        if (l > 0.004) {
          const ux = px / l, uz = pz / l, into = b.vx * ux + b.vz * uz; nx = _p.x; nz = _p.z;
          if (into < 0) { b.vx -= 1.34 * into * ux; b.vz -= 1.34 * into * uz; b.vx *= 0.86; b.vz *= 0.86; if (into < -0.8) { hit(b, -into); b.w = 6 + rnd() * 10; b.ux = -uz; b.uy = rnd() - 0.5; b.uz = ux; } }
        }
      }
      b.x = nx; b.z = nz; b.y = ny; const f = floorOf(b) + b.r;
      if (b.down) {
        if (f < b.y - 0.12) { b.down = false; b.vy = 0; continue; }          // over an edge, down a stair
        if (f > b.y + 0.12) { b.x -= b.vx * h; b.z -= b.vz * h; b.vx *= -0.3; b.vz *= -0.3; continue; }
        b.y = f; const e = 0.15, sx = (floorOf({ x: b.x + e, y: b.y, z: b.z }) - floorOf({ x: b.x - e, y: b.y, z: b.z })) / (2 * e), sz = (floorOf({ x: b.x, y: b.y, z: b.z + e }) - floorOf({ x: b.x, y: b.y, z: b.z - e })) / (2 * e);
        if (Math.abs(sx) < 0.8 && Math.abs(sz) < 0.8) { b.vx -= G9 * 0.7 * sx * h; b.vz -= G9 * 0.7 * sz * h; }
        const v = Math.hypot(b.vx, b.vz), d = b.drag * h, k = v > d ? (v - d) / v : 0; b.vx *= k; b.vz *= k;
      } else if (b.y <= f) {
        b.y = f; const s = -b.vy; b.vx *= 0.68; b.vz *= 0.68; if (s > 1.1) { b.vy = s * (0.3 + 0.1 * rnd()); b.w = (4 + rnd() * 14) * Math.min(1, s / 5); b.ux = rnd() - 0.5; b.uy = rnd() - 0.5; b.uz = rnd() - 0.5; const l = Math.hypot(b.ux, b.uy, b.uz) || 1; b.ux /= l; b.uy /= l; b.uz /= l; hit(b, s); } else { b.vy = 0; b.down = true; }
      }
    }
    if (b.down) lay(b, dt); else turn(b, dt);
    if (b.mesh) b.mesh.position.set(b.x, b.y + (b.lift || 0), b.z);
  }
  function hit(b, s) { if (b.kind === "bit") { if (s > 1.5) sound("shell", b, 0.16, 1.7); return; } sound(b.kind === "can" ? "shell" : "metal_hit", b, Math.min(0.5, 0.06 * s), b.kind === "can" ? 0.8 : 1.5); if (!b.told) { b.told = true; warn(b); } }
  // somebody near sees what has come to rest at his feet
  function warn(b) {
    const B = CBZ.cityBrain, L = CBZ.cityPeds; if (!L || !B || !B.perform) return; let n = 0;
    for (const p of L) { if (!p || p.dead || !p.pos || p.ko > 0 || n > 10) continue; const d = Math.hypot(p.pos.x - b.x, p.pos.z - b.z); if (d > (b.kind === "can" ? 6 : 9) || d > 3 && rnd() < 0.35) continue; n++; try { B.perform(p, "flee", { x: b.x, z: b.z, armed: b.kind !== "can" }); } catch (e) {} }
  }

  let leverGeo = null, leverMat = null;
  function lever(b) {
    if (!leverGeo) { leverGeo = new THREE.BoxGeometry(0.012, 0.07, 0.003); leverGeo._shared = true; leverMat = new THREE.MeshLambertMaterial({ color: 0x7b8076 }); leverMat._shared = true; }
    const m = new THREE.Mesh(leverGeo, leverMat); m.position.set(b.x, b.y, b.z); if (CBZ.scene) CBZ.scene.add(m); CBZ.unseenThin(bits, 5, (o) => ({ x: o.x, y: o.y, z: o.z, r: 0.05, h: 0.05 }), (o) => { if (o.mesh.parent) o.mesh.parent.remove(o.mesh); }, 30);
    const a = Math.atan2(b.vx, b.vz) + 1.2 + rnd(); bits.push({ kind: "bit", x: b.x, y: b.y + 0.05, z: b.z, vx: b.vx * 0.35 + Math.sin(a) * 2, vy: b.vy * 0.4 + 2.6, vz: b.vz * 0.35 + Math.cos(a) * 2, r: R.bit, drag: 9, w: 24, ux: 1, uy: 0, uz: 0, t: 0, mesh: m });
    sound("shell", b, 0.3, 2.1);
  }

  function lob(x, y, z, dx, dy, dz, o) {
    o = o || {}; if (g.mode !== "city") return false; const can = o.smoke != null; let n = 0; for (const b of live) if (!b.spent) n++; if (n >= MAX) return false;
    const l = Math.hypot(dx, dy, dz) || 1, v = o.speed || 13.5, m = can ? (CBZ.smokeCanMesh ? CBZ.smokeCanMesh(THREE, o.smoke) : null) : CBZ.grenadeMesh ? CBZ.grenadeMesh(THREE) : null;
    const b = { kind: can ? "can" : "frag", color: o.smoke, x: x, y: y, z: z, vx: dx / l * v + (o.vx || 0), vy: dy / l * v + (o.up != null ? o.up : 2.6), vz: dz / l * v + (o.vz || 0), r: can ? R.can : R.frag, drag: can ? 1.6 : 1.2, t: 0, fuse: o.fuse || (can ? FUSE.can : FUSE.frag), mesh: m, down: false, w: 13, ux: 0, uy: 0, uz: 0, by: o.by || null, mine: o.mine !== false };
    b.ux = b.vz / v; b.uz = -b.vx / v; if (m) { if (m.userData.ring) m.userData.ring.visible = false; if (m.userData.lever) m.userData.lever.visible = false; m.position.set(x, y, z); if (CBZ.scene) CBZ.scene.add(m); }
    // (his own dice for the way it hops, so that it hops the same on every machine of a room: net/netseen.js)
    b.dice = o.dice != null ? o.dice : (seed ^ (live.length + 1) * 7919) & 0x7fffffff; b.net = !!o.net;
    if (!b.net && CBZ.thrownSaid) CBZ.thrownSaid(b);
    live.push(b); lever(b); return true;
  }
  CBZ.cityLobExplosive = lob;
  CBZ.cityThrowGrenade = function (x, z, dx, dz, o) { return lob(x, ((CBZ.floorAt && CBZ.floorAt(x, z)) || 0) + 1.5, z, dx || 0, 0.3, dz || 0, o); };

  // ---- the hand ---------------------------------------------------------------
  let cd = 0;
  function aim() { const yaw = (CBZ.cam && CBZ.cam.yaw) || 0, p = (CBZ.fps && CBZ.fps.active) ? (CBZ.fps.fp || 0) : -((CBZ.cam && CBZ.cam.pitch) || 0), c = Math.cos(p); return { x: -Math.sin(yaw) * c, y: Math.sin(p), z: -Math.cos(yaw) * c }; }
  const tied = () => { const C = CBZ.cuffedPlayer; return !!(C && C.on && C.on()); };
  function throwIt(o) {
    o = o || {}; const P = CBZ.player, H = CBZ.heldItem ? CBZ.heldItem.current() : null; if (g.mode !== "city" || g.state !== "playing" || !P || P.dead || P.driving || (P.stun || 0) > 0 || tied()) return false;
    const item = o.item || (H === "smoke" ? smokeItem() : count(FRAG) > 0 ? FRAG : smokeItem());
    if (!item || count(item) <= 0) { if (CBZ.city) CBZ.city.note("Nothing to throw", 1.4); return false; }
    if (!CBZ.cityEcon || !CBZ.cityEcon.take || !CBZ.cityEcon.take(item)) return false;
    // the arm gives it what the wind-up had; he who runs throws further
    const d = aim(), pw = o.power > 0 ? Math.min(1, o.power) : 1, rx = Math.cos((CBZ.cam && CBZ.cam.yaw) || 0), rz = -Math.sin((CBZ.cam && CBZ.cam.yaw) || 0), v = P.vel || P;
    const h = CBZ.playerChar?.stature || 1, strength = CBZ.careerBuild?.stats().strength || 1;
    lob(P.pos.x + (d.x * 0.5 + rx * 0.2) * h, P.pos.y + 1.68 * h, P.pos.z + (d.z * 0.5 + rz * 0.2) * h, d.x, d.y, d.z, { speed: 15 * pw * strength, up: 2.8 * (0.5 + 0.5 * pw) * strength, smoke: SMOKES[item], vx: isFinite(v.vx) ? v.vx * 0.6 : 0, vz: isFinite(v.vz) ? v.vz * 0.6 : 0 });
    hud(); if (CBZ.sfx) try { CBZ.sfx("whoosh", { volume: 0.45 }); } catch (e) {} if (!o.held && CBZ.fpsPunchAnim) CBZ.fpsPunchAnim(true); cd = 0.4; return true;
  }
  CBZ.cityThrowFromInventory = throwIt; CBZ.cityGrenadeCount = () => count(FRAG);
  CBZ.citySmokeCount = (n) => n ? count(n) : Object.keys(SMOKES).reduce((s, k) => s + count(k), 0); CBZ.citySmokeItem = smokeItem; CBZ.citySmokeColour = () => SMOKES[smokeItem()] || "white";
  addEventListener("keydown", function (e) {
    if (e.repeat || (e.key || "").toLowerCase() !== "g" || g.mode !== "city" || g.state !== "playing" || CBZ.cityMenuOpen || cd > 0 || (CBZ.player && CBZ.player.driving)) return; throwIt();
  });

  // ---- it goes off ---------------------------------------------------------------
  /* THE METAL. Rays out from where it lies: along the ground and up at the walls. Where one ends, a spurt of what
     the place is made of, a few a frame. */
  const spurts = [], _ray = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function strikes(x, y, z) {
    const n = PHONE ? 16 : 38; for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, up = i < n * 0.45 ? 0 : 0.08 + rnd() * 0.9, c = Math.cos(up); spurts.push({ x: x, y: y + 0.12, z: z, dx: Math.sin(a) * c, dy: Math.sin(up), dz: Math.cos(a) * c, r: 1.6 + rnd() * rnd() * 7 }); }
  }
  function spurt(q) {
    const GP = CBZ.gpuParticles; if (!GP) return; let d = 9.5, nx = 0, ny = 1, nz = 0, wall = false;
    if (CBZ.losRaycast && CBZ.losBlockers) { _ray.set(_o.set(q.x, q.y, q.z), _d.set(q.dx, q.dy, q.dz)); _ray.near = 0; _ray.far = d; let h = null; try { h = CBZ.losRaycast(_ray, CBZ.losBlockers); } catch (e) {} if (h && h[0]) { d = h[0].distance; wall = true; const f = h[0].face && h[0].face.normal; if (f) { nx = f.x; ny = f.y; nz = f.z; if (nx * q.dx + ny * q.dy + nz * q.dz > 0) { nx = -nx; ny = -ny; nz = -nz; } } } }
    if (!wall && q.dy > 0.05) return; if (!wall) d = q.r;
    const x = q.x + q.dx * d, z = q.z + q.dz * d, y = wall ? q.y + q.dy * d : ((CBZ.floorAt && CBZ.floorAt(x, z, q.y + 0.5)) || 0) + 0.03;
    GP.emit("dust", { x: x + nx * 0.06, y: y + ny * 0.06, z: z + nz * 0.06, n: 2, r: 0.04, vx: nx * 2.6 + q.dx * 0.5, vy: ny * 2.4 + 0.35, vz: nz * 2.6 + q.dz * 0.5, vr: 0.7, life: 1.4 + rnd() * 1.2, size: 0.09, grow: 0.75, op: 0.62, tone: 0.32, drag: 3.2, buoy: -0.1 });
    if (wall && rnd() < 0.35) GP.emit("spark", { x: x, y: y, z: z, n: 2, r: 0.02, vx: nx * 4, vy: ny * 4 + 1, vz: nz * 4, vr: 2.5, life: 0.35, size: 0.03 });
    if (wall && CBZ.cityScuffAt) try { CBZ.cityScuffAt(x, y, z, nx, ny, nz); } catch (e) {}
  }
  function bang(b) {
    const x = b.x, z = b.z, y = b.y, by = { byPlayer: b.mine, by: b.by || undefined };
    const seat = CBZ.blastSeatY ? CBZ.blastSeatY(x, z) : 1; if (CBZ.detonate) CBZ.detonate(x, y > seat + 1.2 ? y + 0.2 : seat, z, "grenade", by); else if (CBZ.cityExplosion) CBZ.cityExplosion(x, z, { power: 1, radius: 5.5, byPlayer: b.mine, kind: "grenade" });
    strikes(x, y, z); if (CBZ.cityShatter) CBZ.cityShatter(x, z, 7.5);
    const P = CBZ.player && CBZ.player.pos, d = P ? Math.hypot(P.x - x, P.z - z) : 99; if (CBZ.shake) CBZ.shake(1.3 / (1 + d * 0.12)); if (CBZ.doHitstop && d < 25) CBZ.doHitstop(0.04);
    if (b.mine) { if (CBZ.cityCrime) CBZ.cityCrime(120, { x: x, z: z, type: "shots-fired" }); if (CBZ.cityAlarm && CBZ.city) CBZ.cityAlarm(x, z, 40, 1.6, CBZ.city.playerActor); }
    if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "explosion", pos: { x: x, z: z }, radius: 80, intensity: 2 }); if (CBZ.cityEvent) CBZ.cityEvent("bullet-impact", { weapon: "grenade", panic: 4, damage: 0.3 }, { silent: true, noWanted: true });
  }
  function hiss(b) {
    const X = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus(); if (!X || !bus) return null;
    try { const n = X.sampleRate, B = X.createBuffer(1, n, n), D = B.getChannelData(0); for (let i = 0; i < n; i++) D[i] = Math.random() * 2 - 1; const s = X.createBufferSource(), f = X.createBiquadFilter(), h = X.createBiquadFilter(), v = X.createGain(); s.buffer = B; s.loop = true; f.type = "bandpass"; f.frequency.value = 3600; f.Q.value = 0.55; h.type = "highpass"; h.frequency.value = 900; v.gain.value = 0; s.connect(f); f.connect(h); h.connect(v); v.connect(bus); s.start(); return { s: s, v: v, X: X }; } catch (e) { return null; }
  }
  function smoulder(b, dt) {
    const GP = CBZ.gpuParticles, t = b.t - b.fuse, on = t < 70; if (!b.bank) {
      b.at = { x: b.x, y: b.y, z: b.z, gone: false }; b.bank = CBZ.smokeBodies ? CBZ.smokeBodies.bank({ x: b.x, y: b.y, z: b.z, color: b.color, ttl: 70, follow: b.at }) : true; b.hiss = hiss(b); sound("steam", b, 0.5, 1.3); warn(b);
      if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "smoke", pos: { x: b.x, z: b.z }, radius: 14, intensity: 0.5 });
    }
    b.at.x = b.x; b.at.y = b.y; b.at.z = b.z;
    // the jet: out of the one end, hard, and it pushes the can about while it is new
    _v.set(0, 1, 0); if (b.mesh) _v.applyQuaternion(b.mesh.quaternion); if (b.down && t < 7) { const k = 1.7 * dt * (1 - t / 7); b.vx -= _v.x * k * (1 + Math.sin(t * 9)); b.vz -= _v.z * k * (1 + Math.cos(t * 7)); }
    if (GP && on) { b.pf = (b.pf || 0) - dt; if (b.pf <= 0) { b.pf = PHONE ? 0.09 : 0.045; const c = CBZ.smokeBodies && CBZ.smokeBodies.COLOURS[b.color] || [0.85, 0.85, 0.85], h = (v) => Math.round(255 * Math.pow(Math.min(1, v), 1 / 2.2)); GP.emit("smoke", { x: b.x + _v.x * 0.08, y: b.y + 0.03, z: b.z + _v.z * 0.08, n: 1, r: 0.02, vx: _v.x * 3.4, vy: 0.5 + Math.max(0, _v.y) * 3 + rnd() * 0.5, vz: _v.z * 3.4, vr: 0.45, life: 1.5, size: 0.10, grow: 1.5, op: 0.75, drag: 2.4, buoy: 0.35, wet: true, color: h(c[0]) << 16 | h(c[1]) << 8 | h(c[2]) }); if (t < 0.7) GP.emit("spark", { x: b.x + _v.x * 0.08, y: b.y + 0.03, z: b.z + _v.z * 0.08, n: 3, r: 0.01, vx: _v.x * 3, vy: 1.5, vz: _v.z * 3, vr: 1.6, life: 0.4, size: 0.02 }); } }
    if (b.hiss) { const P = CBZ.player && CBZ.player.pos, d = P ? Math.hypot(P.x - b.x, P.z - b.z) : 40, k = on ? 0.10 * Math.min(1, t * 3) * Math.min(1, (70 - t) / 5) / (1 + d * d * 0.03) : 0; try { b.hiss.v.gain.setTargetAtTime(k, b.hiss.X.currentTime, 0.08); if (!on) { b.hiss.s.stop(b.hiss.X.currentTime + 0.4); b.hiss = null; } } catch (e) { b.hiss = null; } }
    if (!on && !b.spent) { b.spent = true; b.at.gone = true; }
  }
  function off(b) { if (b.mesh && b.mesh.parent) b.mesh.parent.remove(b.mesh); if (b.hiss) { try { b.hiss.s.stop(); } catch (e) {} b.hiss = null; } if (b.at) b.at.gone = true; if (b.bank && b.bank.stop) b.bank.stop(); }
  function clear() { for (const b of live) off(b); for (const b of bits) if (b.mesh.parent) b.mesh.parent.remove(b.mesh); live.length = bits.length = spurts.length = 0; }
  CBZ.cityClearGrenades = clear;

  // what lies spent is cleared only while nobody sees it (asked once a second)
  function clearable(b) { if (b.t < (b.ask || 0)) return false; b.ask = b.t + 1; return !CBZ.unseen || CBZ.unseen({ x: b.x, y: b.y, z: b.z, r: 0.1, h: 0.15 }); }

  let was = 0;
  CBZ.onAlways(53.5, function (dt) {
    if (cd > 0) cd = Math.max(0, cd - dt); const el = g.elapsed || 0; if (el + 0.001 < was) { clear(); hud(); } was = el;
    if (g.mode !== "city") { if (live.length) clear(); return; } goods(); if (!(dt > 0)) return; dt = Math.min(dt, 0.05);
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t < 4) move(b, dt); else if (b.t > 25 && clearable(b)) { if (b.mesh.parent) b.mesh.parent.remove(b.mesh); bits.splice(i, 1); } }
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i]; b.t += dt; if (!b.down || Math.abs(b.vx) + Math.abs(b.vz) > 0.02) move(b, dt); if (b.t < b.fuse) continue;
      if (b.kind === "frag") { live.splice(i, 1); off(b); if (b.net) strikes(b.x, b.y, b.z); else bang(b); continue; }      // (another player's: he says when and where it went off)
      smoulder(b, dt); if (b.t > 200 && clearable(b)) { live.splice(i, 1); off(b); }
    }
    for (let n = spurts.length ? (PHONE ? 6 : 14) : 0; n > 0 && spurts.length; n--) spurt(spurts.pop());
  });
  CBZ.cityThrowns = { live: live, SMOKES: SMOKES };
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("combat:grenade");
})();
