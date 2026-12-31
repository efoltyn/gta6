/* tools/soak-scenes.js — runs in the page (tools/soak.mjs). A scene is a
   generator that does something and yields how many seconds to let pass; it is
   begun again when it ends. */
(function () {
  "use strict";
  const S = window.__soak, C = window.CBZ, P = C.player, g = C.game;
  let it = null, name = "", wait = 0, draw = 8, dt = 0.05, loops = 0, note = "", rng = 12345;
  const R = S.rnd = () => { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
  const pick = (a) => a[Math.floor(R() * a.length)];

  /* sizes of what hangs on CBZ: [path] -> entries */
  function sizes() {
    const out = {}, seen = new Set([C.scene, C.THREE, window.THREE, C.renderer]);
    let q = [["", C, 0]], next = [];
    while (q.length) { for (const [p, o, d] of q) {
      let ks; try { ks = Object.keys(o); } catch (e) { continue; }
      if (ks.length > 600 && d > 0) continue;
      for (const k of ks) { let v; try { const D = Object.getOwnPropertyDescriptor(o, k); if (!D || D.get) continue; v = D.value; } catch (e) { continue; }
        if (!v || (typeof v !== "object" && typeof v !== "function") || seen.has(v) || v.isObject3D || v.nodeType || v.isMaterial || v.isTexture || v.isBufferGeometry) continue; seen.add(v);
        const path = p + "." + k; let n = 0;
        if (Array.isArray(v) || ArrayBuffer.isView(v)) n = v.length; else if (v instanceof Map || v instanceof Set) n = v.size; else { try { n = Object.keys(v).length; } catch (e) {} if (d < 3 && n < 600) next.push([path, v, d + 1]); }
        if (n > 8) out[path] = n; } }
      q = next; next = []; }
    return out;
  }
  let was = null;
  S.census = function () {
    const i = C.renderer.info, z = sizes(), o = { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, calls: i.render.calls };
    let n = 0; C.scene.traverse(() => n++); o.scene = n;
    o.dom = document.getElementsByTagName("*").length; o.timers = S.timers.size; o.every = S.every.size;
    let L = 0; for (const v of S.live.values()) L += v; o.listeners = L; o.listenerKinds = Object.fromEntries([...S.live].filter((e) => e[1] > 0));
    o.peds = C.cityPeds?.length; o.cars = C.cityCars?.length; o.cops = C.cityCops?.length; o.updaters = C.updaters.length; o.always = C.always.length;
    if (window.$vm) try { gc(); } catch (e) { try { $vm.gc(); } catch (e2) {} }
    if (window.$vm && $vm.heapSize) o.heap = +($vm.heapSize() / 1048576).toFixed(1);
    if (!was) o.sizes = z; else { o.sizes = {}; for (const k in z) if (z[k] !== was[k]) o.sizes[k] = z[k]; } was = z;
    o.loops = loops; o.slowN = S.slow.length; o.note = `${name} ${g.state} hp${Math.round(P.hp)} w${g.wanted | 0} at ${P.pos.x.toFixed(0)},${P.pos.y.toFixed(0)},${P.pos.z.toFixed(0)} ${note}`;
    o.stepMs = S.stepN ? +(S.stepMs / S.stepN).toFixed(2) : 0; o.drawMs = S.drawN ? +(S.drawMs / S.drawN).toFixed(0) : 0; S.stepMs = S.stepN = S.drawMs = S.drawN = 0;
    return o;
  };

  /* who made a step long */
  S.stepMs = S.stepN = S.drawMs = S.drawN = 0;
  let cost = [];
  const wrap = (L) => { for (const u of L) if (!u.__s) { u.__s = 1; const f = u.fn, n = (d) => { const a = performance.now(), r = f(d), b = performance.now() - a; if (b > 25) cost.push([Math.round(b), u.source || f.name, u.order]); return r; }; if (f._third) n._third = f._third; u.fn = n; } };
  function one() {
    wrap(C.updaters); wrap(C.always); cost.length = 0;
    const a = performance.now(); C.stepSim(dt); const b = performance.now() - a;
    S.t += dt; S.steps++; S.stepMs += b; S.stepN++;
    if (b > 100) S.slow.push([+S.t.toFixed(1), Math.round(b), S.doing || "", cost.sort((x, y) => y[0] - x[0]).slice(0, 4).map((c) => c.join(" ")), (C.piecesStats && C.piecesStats().who) || ""]);
    if (draw && S.steps % draw === 0) { const c = performance.now(); C.renderFrame(); S.drawMs += performance.now() - c; S.drawN++; }
  }
  /* the page's own loop is held for good; the game's own hold (a place built behind the black) stops the steps */
  let held = false;
  S.start = function (n, dr, d) { Object.defineProperty(C, "loopHold", { configurable: true, get: () => true, set: (v) => { held = !!v; } }); name = n; draw = dr; dt = d; it = S.scenes[n](); };
  S.setDraw = (n) => { draw = n; };
  S.step = function (s) { C.loopHold = true; for (let t = 0; t < s; t += dt) one(); return S.t; };
  S.run = function (ms, minute) {
    const end = performance.now() + ms;
    while (!held && performance.now() < end && S.t < minute * 60) {
      if (wait > 0) { one(); wait -= dt; continue; }
      let r; const a = performance.now(); try { r = it.next(); } catch (e) { console.error("[soak scene] " + (e.stack || e)); r = { done: true }; }
      const b = performance.now() - a; if (b > 100) S.slow.push([+S.t.toFixed(1), Math.round(b), "scene:" + (S.doing || name), []]);
      if (r.done) { loops++; it = S.scenes[name](); wait = 0.05; } else wait = r.value;
    }
    return { t: S.t };
  };

  /* ---- hands ---- */
  const H = S.h = {
    key(k, on) { C.keys[k] = !!on; },
    stop() { for (const k of ["w", "a", "s", "d", "shift", " "]) C.keys[k] = false; try { C.fpsFire && C.fpsFire(false); } catch (e) {} },
    put(x, z, y) { try { C.seatExit && C.seatExit(); } catch (e) {} if (P._vehicle) C.cityExitVehicle(); P.pos.set(x, y != null ? y : (C.floorAt(x, z) || 0) + 0.1, z); if (P.vel) P.vel.set ? P.vel.set(0, 0, 0) : 0; },
    face(x, z) { C.cam.yaw = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)); },
    near(L, r, ok) { let b = null, bd = r * r; for (const o of L || []) { const p = o && (o.pos || o.group && o.group.position); if (!p || ok && !ok(o)) continue; const d = (p.x - P.pos.x) ** 2 + (p.z - P.pos.z) ** 2; if (d < bd) { bd = d; b = o; } } return b; },
  };
  /* ---- scenes ---- */
  function* arrive(mode) { for (let i = 0; i < 400 && g.mode !== mode; i++) yield 0.2; }
  const A = () => C.city.arena, lots = (f) => A().lots.filter((l) => l.building && l.building.door && !l.building.park && (!f || f(l)));
  const say = (t) => { S.doing = t; };
  // he goes on foot (or at the wheel) towards a place, with his eyes on it
  function* go(x, z, secs, o) {
    let lx = P.pos.x, lz = P.pos.z, stuck = 0; const near = (o && o.near) || 3;
    for (let t = 0; t < secs && !P.dead && g.mode === "city"; t += 0.4) {
      H.face(x, z); H.key("w", 1); H.key("shift", o && o.run);
      yield 0.4;
      if (Math.hypot(P.pos.x - x, P.pos.z - z) < near) break;
      if (Math.hypot(P.pos.x - lx, P.pos.z - lz) < 0.3) { stuck++; H.key(R() < 0.5 ? "a" : "d", 1); H.key(" ", 1); yield 0.5; H.key("a", 0); H.key("d", 0); H.key(" ", 0); } lx = P.pos.x; lz = P.pos.z;
      if (stuck > 5) break;
    }
    H.stop();
  }
  // the wheel turned towards a place
  function* drive(x, z, secs) {
    for (let t = 0; t < secs && P._vehicle && !P.dead; t += 0.2) {
      const c = P._vehicle, d = Math.hypot(c.pos.x - x, c.pos.z - z); if (d < 14) break;
      let e = Math.atan2(x - c.pos.x, z - c.pos.z) - c.heading; e = Math.atan2(Math.sin(e), Math.cos(e));
      H.key("a", e > 0.12); H.key("d", e < -0.12); H.key("w", 1); H.key("s", 0); yield 0.2;
      if (Math.abs(c.v || 0) < 0.6 && t > 2) { H.key("w", 0); H.key("s", 1); H.key("a", R() < 0.5); yield 1.2; }
    }
    H.stop();
  }
  function* alive() {
    let t = 0; while ((P.dead || g.state !== "playing" || g.mode !== "city") && t < 90) { if (g.mode === "escape") { if (t > 12) C.cityJailBreakout(); } else if (t > 4 && C.cityRespawnNow) C.cityRespawnNow(); yield 1; t++; }
    if (t >= 90) console.error("[soak] never came back: " + g.state + " " + g.mode + " dead " + P.dead);
    P.hp = P.maxHp || 100;
  }
  const calm = () => { C.cityWantedReset(); P.hp = P.maxHp || 100; };
  const guns = () => { for (const n of ["SMG", "Rifle"]) C.cityGiveWeapon(n); if (C.fpsRefill) C.fpsRefill(); };
  function* shoot(secs, L, r) {
    for (let t = 0; t < secs && !P.dead && g.mode === "city"; t += 0.5) { const m = H.near(L(), r, (o) => !o.dead); if (m) H.face(m.pos.x, m.pos.z); C.fpsFire(true); yield 0.4; C.fpsFire(false); if (m && !m.dead && R() < 0.35) C.cityKillPed(m, { fromX: P.pos.x, fromZ: P.pos.z, force: 6, byPlayer: true }, "shot"); yield 0.1; }
    H.stop();
  }
  const scenes = S.scenes = {
    *idle() { yield 5; },
    // the same seven doors downtown, on foot, and into each
    *foot() {
      const L = lots((l) => l.building.shop || l.building.vendorSpot).slice(0, 7);
      for (const l of L) { say("foot " + l.building.name); const d = l.building.door; H.put(d.x + (d.nx || 0) * 14, d.z + (d.nz || 0) * 14); yield 1; yield* go(d.x, d.z, 6, { near: 1.2 }); const v = l.building.vendorSpot || { x: l.cx, z: l.cz }; yield* go(v.x, v.z, 5, { near: 1.5 }); yield 2; }
      calm();
    },
    // three crowds: the rally, a corner downtown, the arena
    *crowd() {
      const a = [[773, -769], [A().spawn ? A().spawn.x : 0, A().spawn ? A().spawn.z : 0], [lots((l) => l.kind === "arena" || l.building.name && /arena/i.test(l.building.name))[0]?.cx || 0, lots()[0].cz]];
      for (const [x, z] of a) { say("crowd " + (x | 0) + "," + (z | 0)); H.put(x, z); for (let i = 0; i < 12; i++) { C.cam.yaw += 0.52; yield 1; } yield* go(x + 30, z + 10, 8); C.cityExplosion && i3(x); }
      function i3() {}
      calm();
    },
    // the wheel, through downtown and out over the metro
    *drive() {
      const M = (C.metroCities || []).slice(0, 4).map((m) => { const p = m.plan || m, c = p.center || p; return [c.cx ?? c.x ?? p.cx ?? m.x, c.cz ?? c.z ?? p.cz ?? m.z]; }).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
      const stops = [[0, -400], ...M];
      for (const [x, z] of stops) {
        say("drive " + (x | 0) + "," + (z | 0)); H.put(x, z); yield 1.5;
        let c = H.near(C.cityCars, 90, (o) => !o.dead && !o._raceCar && o.group && o.group.visible && !o.isBoat && !o.police); if (!c) c = C.citySpawnOwnedCar(P.pos.x + 4, P.pos.z);
        if (c) { H.put(c.pos.x + 2, c.pos.z + 2); C.cityEnterVehicle(c, { instant: true }); }
        for (let i = 0; i < 4 && P._vehicle; i++) { const near = C.roadsNear ? C.roadsNear(P.pos.x, P.pos.z, 220) : []; const r = near.length ? pick(near) : null; const tx = r ? (r.x ?? r.cx ?? P.pos.x + 80) : P.pos.x + 120, tz = r ? (r.z ?? r.cz ?? P.pos.z) : P.pos.z + 60; yield* drive(tx, tz, 9); }
        if (P._vehicle) C.cityExitVehicle(); yield 1;
      }
      calm(); yield* alive();
    },
    // up over the whole map and down again
    *fly() {
      say("fly"); if (!C.airWantJet) { yield 5; return; } C.airWantJet(); yield 2;
      H.put(0, -500); const c = C.citySpawnStolenJet(P.pos.x, P.pos.z, 0, { owned: true });
      if (c) { c.pos.y = 420; c.onGround = false; c.airspeed = c.speed = 150; c.thr = null; c.vy = 0; for (let i = 0; i < 30 && P._aircraft && !P.dead; i++) { if (c.pos.y < 200) { c.pos.y = 420; c.pitch = 0; } if (i % 5 === 4) { c.heading += 1.2; } H.key("w", 1); yield 2; } H.stop(); }
      if (P._aircraft) { C.seatExit && C.seatExit(); if (P._aircraft) C.cityPlayerAircraftReset(); } yield 1; H.put(0, -400); calm(); yield 3; yield* alive();
    },
    // up to five stars, shooting, until they have him
    *chase() {
      say("chase"); guns(); H.put(0, -400); yield 1; C.cityAddStars(5, "soak");
      for (let i = 0; i < 9 && !P.dead && g.mode === "city"; i++) { yield* go(P.pos.x + (R() - 0.5) * 90, P.pos.z + (R() - 0.5) * 90, 5, { run: 1 }); yield* shoot(4, () => C.cityCops, 60); if (i < 6) P.hp = P.maxHp || 100; if ((g.wanted | 0) < 5) C.cityAddStars(5, "soak"); }
      if (!P.dead && g.mode === "city") C.cityKillPlayer("shot"); say("chase dead"); yield 5; yield* alive(); calm(); yield 5;
    },
    // from gang to gang: provoked, shot at, a grenade among them
    *gangs() {
      guns();
      for (const G of (C.cityGangs || []).filter((q) => !q.isPlayer).slice(0, 5)) {
        const t = G.turf && G.turf[0], x = t ? t.cx : 0, z = t ? t.cz : 0; say("gang " + G.id); const d = t && t.building && t.building.door; H.put(d ? d.x + (d.nx || 0) * 9 : x, d ? d.z + (d.nz || 0) * 9 : z); yield 2;
        C.cityGangProvoke(G.id, 3); C.cityGangHunt(G, 30); yield* shoot(6, () => G.members, 70); const m = H.near(G.members, 80, (o) => !o.dead); if (m) C.cityThrowGrenade(P.pos.x, P.pos.z, m.pos.x - P.pos.x, m.pos.z - P.pos.z); yield* shoot(7, () => G.members, 70); P.hp = P.maxHp || 100; yield* alive(); calm();
      }
    },
    // cars burnt, one street after the other
    *wrecks() {
      for (const [x, z] of [[0, -400], [60, -520], [-90, -300]]) {
        say("wrecks " + x); H.put(x, z); yield 1.5;
        for (let i = 0; i < 6; i++) { const c = H.near(C.cityCars, 120, (o) => !o.dead && !o._exploded && o.group); if (!c) break; P.hp = P.maxHp || 100; H.face(c.pos.x, c.pos.z); if (i % 2) C.cityDamageCar(c, 400, { byPlayer: true, x: c.pos.x, z: c.pos.z }); C.cityExplosion(c.pos.x, c.pos.z, { power: 1.2, byPlayer: true, kind: i % 3 ? "rpg" : "grenade" }); yield 2.5; }
        yield 4; yield* alive(); calm();
      }
    },
    // taken in, booked, in the cell, out again
    *jail() {
      say("jail in"); H.put(0, -400); yield 3; g.jailSentence = 60; C.cityArrestToPrison(); yield* arrive("escape"); yield 12; say("jail yard"); yield* prison(18); say("jail out");
      if (g.mode === "escape") { if (loops % 2) C.cityJailBreakout("soak"); else C.cityJailRelease("served"); yield* arrive("city"); } yield 6; yield* alive(); calm(); yield 6;
    },
    // homes, clothes, tills, beds
    *life() {
      const L = lots(), O = ["hoodie", "suit", "tux", "biker", "inmate", "lotto"]; let n = 0;
      for (const l of L.filter((q) => q.building.vendorSpot || q.building.home || q.building.storeys > 3).slice(0, 12)) {
        say("life " + l.building.name); const v = l.building.vendorSpot || l.building.door; H.put(v.x, v.z); yield 3; try { C.cityRegisters.popForLot(l); } catch (e) { console.error("[soak till] " + e.stack); }
        C.cityWearOutfit && C.cityWearOutfit(O[n++ % O.length], { silent: true }); yield 2; const b = C.propNearestBed && C.propNearestBed(P.pos.x, P.pos.z, 40, P.pos.y); if (b && C.propSleep) { H.put(b.x, b.z, (b.y || b.floorY || P.pos.y)); if (C.propSleep(P, b, { instant: true })) { yield 5; } C.propWake(P, { instant: true }); } yield 1;
      }
      calm();
    },
    *die() { say("die"); H.put(0, -400); yield 3; C.cityKillPlayer("shot"); yield 6; yield* alive(); yield 6; },
    // everything, one after the other
    *all() { for (const k of ["foot", "crowd", "drive", "gangs", "wrecks", "chase", "die", "life", "fly", "jail"]) { yield* alive(); yield* scenes[k](); H.stop(); } },
  };
  function* prison(secs) { for (let t = 0; t < secs && g.mode === "escape"; t += 1) { C.cam.yaw += 0.6; H.key("w", t % 3 < 2); yield 1; } H.stop(); }
})();
