/* tools/militants-page.js — THE KITES, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210, after PLAY. Nothing here waits on the clock:
   a scene puts you, your car and their trucks where the picture is and steps
   the sim (CBZ.stepSim) until the moment has come. 20 s of wall time is the
   ceiling for each; out.wall says what it took, out.moment whether it came.

     window.__kt = "rim"     the west camp by day, from the lip of its hollow
                   "gate"    the same from the gate, on foot, being told to go
                   "glow"    the same from the rim at one in the night
                   "stop"    their checkpoint, from the driver's seat, the man in
                             the road with his hand up
                   "truck"   one of their pickups close, its gunner at the gun
                   "chase"   you on the highway at 80 km/h, one truck on your
                             tail (the camera looks back); out.ms: frame times
                   "sand"    the same across the dunes
                   "foot"    a pickup coming at a man on foot from 150 m of open
                             sand; out.had: the seconds until a hundred of health
                             were gone (counted, he is not killed), out.way: the
                             metres between them, second by second
                   "footrun" the same, and he runs across
                   "stray"   the man whose car they took, at the roadside
                   "old"     where the old track leaves the pumps
     (no scene: the numbers only: who is where)

   One command, from a worktree root:
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/militants-page.js
       --var __kt --scenes rim,gate,glow,stop,truck,chase,sand,stray,old [--params device=phone]   */
(async () => {
  const C = window.CBZ, M = C.militants, R = C.militantRoad, D = C.militantDeeds, P = C.player, g = C.game, scene = window.__kt || "", T0 = performance.now(), out = { scene };
  if (!M || !M.camps.length) return JSON.stringify({ err: "no militants on this page" });
  const wall = () => (performance.now() - T0) / 1000, breath = () => new Promise((r) => setTimeout(r, 0)), H = (x, z) => (C.floorAt ? C.floorAt(x, z, 80) : 0), near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // step the sim until `f` says so, `s` seconds of the world at most; a breath now and then lets loads and slices land
  const until = async (f, s, dt) => { dt = dt || 1 / 20; let k = 0; for (let t = 0; t < s && wall() < 16; t += dt) { C.stepSim(dt); if (++k % 6 === 0) await breath(); if (f && f(t)) return true; } return !f; };
  const face = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.1 : pitch; } if (C.playerChar && C.playerChar.group && !P.driving) C.playerChar.group.rotation.y = y; };
  const heal = () => { P.dead = false; P.hp = P.maxHp || 100; if (C.cityHealWounds) C.cityHealWounds(); if (C.clearWounds) C.clearWounds(); g.wanted = 0; };
  const go = (x, z) => { window.__kd = null; if (P.driving && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} } P.pos.set(x, H(x, z), z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); };
  const tap = () => { document.querySelectorAll("button, .btn, [role=button]").forEach((q) => { if (/^\s*got it\s*$/i.test(q.textContent || "") && q.offsetParent !== null) q.click(); }); };          // the first-time driving card
  const quiet = () => { M.camps.forEach((k) => { M.standDown(k); k.wary = 0; k.pass = 0; }); M._t.S.pass = 0; for (const k of R.groups) { k.foe = null; k.toll = null; k.done = -999; } };
  if (!window.__kdOn) { window.__kdOn = true; C.onUpdate(36.9, () => { const f = window.__kd; if (f) f(); }); }
  heal(); if (!R.groups.length) await until(() => R.groups.length, 1); quiet(); if (C.carFpSetView) C.carFpSetView(scene === "stop");
  const c = M.camps[0], k = R.groups[0], b = k.block, u = b && { x: Math.sin(b.h), z: Math.cos(b.h) }, r = b && { x: u.z, z: -u.x }, at = (d, s) => [b.x + u.x * d + r.x * s, b.z + u.z * d + r.z * s];
  const rim = (deg, d) => { const a = (c.road ? Math.atan2(c.road.x - c.x, c.road.z - c.z) : 0) + deg / 57.3; return [c.x + Math.sin(a) * d, c.z + Math.cos(a) * d]; };
  const car = (x, z, h) => { const v = C.cityMakeCar(x, z, h, false, C.cityEcon.carByName("Bison Frontier"), 0.2); v.road = null; v.ai = false; v.owned = true; v.pos.y = H(x, z); if (C.carOccupancyClear) C.carOccupancyClear(v); C.cityEnterVehicle(v, { instant: true }); return v; };
  const seen = () => c.place && c.men.filter((m) => m.ped && m.ped.group && m.ped.group.visible !== false).length >= Math.min(6, c.men.length);
  const far = Math.round(R._t.near() * 0.86);          // where a group becomes real (nearer on a phone)
  const atBlock = async (d) => { C.cityHour(12.2); go(...at(d, 2)); if (P.driving) await until(() => !P.driving, 3); await until(null, 0.6); go(...at(d, 2));          // (out of the last scene's car first: getting out puts you beside it)
    quiet(); if (k.real) R.fold(k); k.state = "block"; k.set = false; k.toll = null; return until(() => k.real && k.set && k.trucks.every((t) => !t.alive || t.car && (!t.mount || t.mount.turret || t.mount.dead)), 5); };
  if (scene === "rim" || scene === "glow") {
    C.cityHour(scene === "rim" ? 10.6 : 1.1); const [x, z] = rim(52, 92); go(x, z); out.moment = await until(scene === "rim" ? seen : () => c.place && c.place.glow && c.place.glow.on, 6); quiet(); face(c.x, c.z, 0.06); await until(null, 1.5);
    out.men = c.men.map((m) => [m.row[0], m.at, !!m.ped, m.ped && m.ped.char && (m.ped.char.pose || m.ped.state)]); out.smoke = !!(c.place && c.place.smoke && c.place.smoke.visible);
  } else if (scene === "gate") {
    C.cityHour(15); const w = c.place && c.place.w(1.2, 44) || { x: rim(0, 44)[0], z: rim(0, 44)[1] }; go(w.x, w.z); face(c.x, c.z, 0.05); out.moment = await until(() => c.warn > 0 || c.up, 8); await until(null, 0.6); face(c.x, c.z, 0.05); out.warn = c.warn; out.up = c.up;
  } else if (b && scene === "stop") {
    out.moment = await atBlock(-far); g.cash = Math.max(g.cash || 0, 900); const v = car(...at(-46, 1.8), b.h); v.v = 9; window.__kd = () => { const d = near(v.pos, b), w = Math.max(0, Math.min(9, (d - 17) * 0.7)); v.heading = b.h; v.v = w < 0.3 ? 0 : w; if (C.cam) { C.cam.yaw = b.h + Math.PI; C.cam.pitch = 0.08; } };
    out.moment = await until(() => k.toll && k.toll.stage, 9); tap(); await until(null, 1); tap(); out.toll = k.toll && { stage: k.toll.stage, ask: k.toll.ask };
  } else if (b && scene === "truck") {
    out.moment = await atBlock(-far); const t = k.trucks.find((q) => q.car && q.mount) || k.trucks.find((q) => q.car);
    if (t) { const p = t.car.pos, h = t.car.heading; go(p.x + Math.sin(h) * 5.5 + Math.cos(h) * 4.2, p.z + Math.cos(h) * 5.5 - Math.sin(h) * 4.2); face(p.x, p.z, 0.02); await until(null, 1); face(p.x, p.z, 0.02); out.gun = t.mount && { rounds: t.mount.rounds, manned: !!t.mount.gunner, drawn: !!t.mount.turret }; }
  } else if (b && (scene === "chase" || scene === "sand")) {
    const sand = scene === "sand", L = !sand && M.roadPath({ x: at(30, 0)[0], z: at(30, 0)[1] }, C.desertGas || M.camps[1].road), top = sand ? 13 : 22; out.block = await atBlock(-far);
    const p0 = sand ? { x: at(40, 70)[0], z: at(40, 70)[1] } : M._t.along(L, 60, 1.8), p1 = sand ? { x: p0.x + u.x * 30 + r.x * 44, z: p0.z + u.z * 30 + r.z * 44 } : M._t.along(L, 90, 1.8), h0 = Math.atan2(p1.x - p0.x, p1.z - p0.z); let s = 60;
    const v = car(p0.x, p0.z, h0); v.v = top;
    window.__kd = () => { heal(); v.engineHp = 100; v.dead = false; let q = { x: v.pos.x + Math.sin(h0) * 16, z: v.pos.z + Math.cos(h0) * 16 }; if (L) for (let n = 0; n < 40; n++) { q = M._t.along(L, s, 1.8); if (near(q, v.pos) > 16) break; s += 3; } let e = Math.atan2(q.x - v.pos.x, q.z - v.pos.z) - v.heading; e = Math.atan2(Math.sin(e), Math.cos(e)); v.heading += Math.max(-0.05, Math.min(0.05, e)); v.v += (top - v.v) * 0.06; if (C.cam) { C.cam.yaw = v.heading; C.cam.pitch = 0.1; } };
    // everybody aboard, and the trucks thirty metres behind you at your speed
    k.trucks.forEach((t, i) => { if (!t.car) return; const q = L ? M._t.along(L, Math.max(0, 30 - i * 15), 1.8) : { x: p0.x - Math.sin(h0) * (30 + i * 15), z: p0.z - Math.cos(h0) * (30 + i * 15), face: h0 }; t.car.pos.set(q.x, H(q.x, q.z), q.z); t.car.heading = q.face == null ? h0 : q.face; if (t.car.group) t.car.group.rotation.y = t.car.heading; t.car.v = top; t.crew.forEach((p) => { if (p && !p.dead && !p._npcAttached) p.pos.set(q.x, H(q.x, q.z), q.z); }); });
    R.hostile(k, C.city.playerActor || P, "ran"); out.moment = await until((t) => t > 2.5 && k.trucks.some((q) => q.car && near(q.car.pos, v.pos) < 20), 9);
    const gap = () => k.trucks.filter((t) => t.car).map((t) => { const dx = t.car.pos.x - v.pos.x, dz = t.car.pos.z - v.pos.z; return { ahead: Math.round(dx * Math.sin(v.heading) + dz * Math.cos(v.heading)), side: Math.round(dx * Math.cos(v.heading) - dz * Math.sin(v.heading)), kmh: Math.round((t.car.v || 0) * 3.6), shots: t.mount && t.mount.shots, aboard: t.crew.filter((p) => p._npcAttached).length + "/" + t.crew.length }; });
    tap(); out.then = gap(); const ms = []; let last = performance.now(); await new Promise((done) => { const f = () => { const n = performance.now(); ms.push(n - last); last = n; if (ms.length > 160 || wall() > 19) done(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });      // the page's own frames, for their times
    const a = ms.slice(10).sort((x, y) => x - y); if (a.length) out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), frames: a.length }; out.now = gap();
  } else if (b && (scene === "foot" || scene === "footrun")) {
    // a man in the open sand and a pickup that comes at him from 150 m: how long he had. What hits him is added up, not
    // taken from him (dead, the picture would be the death card); a hundred is what a man has without a vest
    // (at the roadblock nobody stands at the gun: he climbs up when they have something against you)
    out.block = await atBlock(-far); R.hostile(k, C.city.playerActor || P, "gun"); await until(() => { heal(); return k.trucks.some((q) => q.car && q.mount && q.mount.turret && q.mount.gunner && q.car.npcDriver && !q.car.npcDriver.dead); }, 14); heal();
    const T = k.trucks.find((q) => q.car && q.mount && q.mount.gunner && q.car.npcDriver) || k.trucks.find((q) => q.car && q.mount && q.mount.gunner), t = T && T.car; out.manned = !!t; out.why = t ? null : k.trucks.map((q) => [!!q.car, !!q.mount, q.mount && !!q.mount.turret, q.crew.map((p) => p._role + (p._npcAttached ? "+" : "-")).join()]); if (t) {
      const [tx, tz] = at(40, 80), [mx, mz] = at(40, 230), h = Math.atan2(mx - tx, mz - tz), run = scene === "footrun", hurt = C.cityHurtPlayer, log = []; let sum = 0, now = 0, had = null, first = null, shot = null;
      go(mx, mz); await until(null, 0.4); go(mx, mz); face(tx, tz, 0.04); t.pos.set(tx, H(tx, tz), tz); t.heading = h; t.v = 10; t.vx = Math.sin(h) * 10; t.vz = Math.cos(h) * 10; if (t.group) t.group.rotation.y = h;
      k.trucks.forEach((q, i) => { if (q !== T && q.car) { const [x, z] = at(40 - 14 * (i + 1), 60); q.car.pos.set(x, H(x, z), z); } });
      C.cityHurtPlayer = (d, x, z, why) => { if (first == null) first = now; sum += d; if (log.length < 12) log.push([+now.toFixed(1), Math.round(d), String(why || "").slice(0, 40)]); if (sum >= 100 && had == null) had = now; };
      let clk = 0; if (!window.__kclk) { window.__kclk = { t: 0 }; C.onUpdate(41.9, (d) => { window.__kclk.t += Math.min(0.1, d || 0); }); } const c0 = window.__kclk.t, v0 = []; const s0 = T.mount.shots; k.seenT = 1e9; T.parked = false; t.ai = true; T.mount.track = 0; window.__kd = () => { P.dead = false; if (run) { P.pos.x += Math.sin(h + Math.PI / 2) * 6 / 30; P.pos.z += Math.cos(h + Math.PI / 2) * 6 / 30; P.pos.y = H(P.pos.x, P.pos.z); } }; out.way = [];
      try { await until(() => { const q = clk = window.__kclk.t - c0; now = q; if (v0.length < 12 && q > v0.length) v0.push(Math.round((t.v || 0) * 3.6)); if (shot == null && T.mount.shots > s0) shot = q; if (Math.floor(q) > out.way.length - 1) out.way.push(Math.round(near(t.pos, P.pos))); return had != null; }, 30, 1 / 30); } finally { C.cityHurtPlayer = hurt; window.__kd = null; }
      face(t.pos.x, t.pos.z, 0.04); C.stepSim(1 / 60); face(t.pos.x, t.pos.z, 0.04); out.firstShot = shot && +shot.toFixed(1); out.firstHit = first && +first.toFixed(1); out.had = had == null ? "30+" : +had.toFixed(1); out.kmh = v0; out.clock = +clk.toFixed(1); out.gap = Math.round(near(t.pos, P.pos)); out.rounds = T.mount.shots - s0; out.hits = log; out.moment = had != null; }
  } else if (scene === "stray") {
    C.cityHour(11); M.walker.on = false; M.walker.day = -9; await until(() => M.walker.on, 1.5); const q = M.walker.post && M.walker.post.at();
    if (q) { go(q.x + 9, q.z + 4); out.moment = await until(() => M.walker.ped, 5); const p = M.walker.ped; if (p) { go(p.pos.x + 3, p.pos.z + 3); await until(() => M.walker.said, 4); face(p.pos.x, p.pos.z, 0.05); await until(null, 0.6); } out.said = M.walker.said; }
  } else if (scene === "old") { C.cityHour(9.5); const L = M.oldTrack(), a = L[0], e = L[14]; go(a.x - (e.x - a.x) * 0.12, a.z - (e.z - a.z) * 0.12); face(e.x, e.z, 0.1); await until(null, 2); face(e.x, e.z, 0.1); out.moment = true; }
  out.trucks = k.trucks.map((t) => [!!t.car, t.crew.length, !!(t.mount && t.mount.gunner)]); out.log = M.log.slice(-6); out.camps = M.camps.map((q) => D.state(q)); out.groups = R.groups.map((q) => R.state(q)); out.wall = +wall().toFixed(1); return JSON.stringify(out);
})()
