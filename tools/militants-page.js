/* tools/militants-page.js — THE KITES, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210, after PLAY. It puts you where a picture is
   wanted and leaves you there. Pick a scene first:

     window.__kt = "rim"     the west camp by day, from the lip of its hollow
                   "gate"    the same from the gate, on foot, being told to go
                   "glow"    the same from the rim at one in the night
                   "stop"    their checkpoint, from the driver's seat, as he
                             puts his hand up
                   "truck"   one of their pickups close, its gunner at the gun
                   "chase"   you on the highway at 80 km/h, their trucks behind
                             (the camera looks back); out.ms: frame times
                   "sand"    the same across the dunes
                   "stray"   the man whose car they took, at the roadside
                   "old"     where the old track leaves the pumps
     (no scene: the numbers only: who is where)

   One command, from a worktree root:
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/militants-page.js
       --var __kt --scenes rim,gate,glow,stop,truck,chase,sand,stray,old [--params device=phone]   */
(async () => {
  const C = window.CBZ, M = C.militants, R = C.militantRoad, D = C.militantDeeds, P = C.player, g = C.game, scene = window.__kt || "", out = { scene };
  if (!M || !M.camps.length) return JSON.stringify({ err: "no militants on this page" });
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), H = (x, z) => (C.floorAt ? C.floorAt(x, z, 80) : 0);
  const face = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.1 : pitch; } if (C.playerChar && C.playerChar.group && !P.driving) C.playerChar.group.rotation.y = y; };
  const off = () => { if (P.driving && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} } window.__kd = null; };
  const go = async (x, z, s) => { off(); P.pos.set(x, H(x, z), z); await wait(s == null ? 4 : s); P.pos.set(x, H(x, z), z); };
  const heal = () => { P.dead = false; P.hp = P.maxHp || 100; if (C.cityHealWounds) C.cityHealWounds(); if (C.clearWounds) C.clearWounds(); g.wanted = 0; };
  const c = M.camps[0], calm = () => { M.camps.forEach((k) => { M.standDown(k); k.wary = 0; k.pass = 0; }); M._t.S.pass = 0; for (const k of R.groups) { k.foe = null; k.toll = null; if (k.state === "hunt" || k.state === "seek") k.state = "back"; } };
  if (!window.__kdOn) { window.__kdOn = true; C.onUpdate(36.9, () => { const f = window.__kd; if (f) f(); }); }
  heal(); calm();
  const rim = (deg, d) => { const t = c.place ? c.place.face : 0, a = (c.road ? Math.atan2(c.road.x - c.x, c.road.z - c.z) : t) + deg / 57.3; return [c.x + Math.sin(a) * d, c.z + Math.cos(a) * d]; };
  // your own car, on the road at the checkpoint's line, d metres short of it
  const car = async (x, z, h) => { const k = C.cityMakeCar(x, z, h, false, C.cityEcon.carByName("Bison Frontier"), 0.2); k.road = null; k.ai = false; k.owned = true; k.pos.y = H(x, z); if (C.carOccupancyClear) C.carOccupancyClear(k); await wait(0.3); C.cityEnterVehicle(k, { instant: true }); return k; };
  if (scene === "rim" || scene === "glow") {
    C.cityHour(scene === "rim" ? 10.5 : 1); const [x, z] = rim(52, 92); await go(x, z, 7); C.cityHour(scene === "rim" ? 10.6 : 1.1); calm(); face(c.x, c.z, 0.06); await wait(1.5);
    out.men = c.men.map((m) => [m.row[0], m.at, !!m.ped, m.ped && m.ped.char && (m.ped.char.pose || m.ped.state)]); out.smoke = !!(c.place && c.place.smoke && c.place.smoke.visible);
  } else if (scene === "gate") {
    C.cityHour(15); const w = c.place && c.place.w(1.2, 44) || { x: rim(0, 44)[0], z: rim(0, 44)[1] }; await go(w.x, w.z, 6); face(c.x, c.z, 0.05); await wait(2.4); out.warn = c.warn; out.up = c.up; out.log = M.log.slice(-4);
  } else if (scene === "stop" || scene === "truck") {
    C.cityHour(12.2); const k = R.groups[0], b = k.block, u = { x: Math.sin(b.h), z: Math.cos(b.h) }, r = { x: u.z, z: -u.x }; if (k.real && k.state !== "block") R.fold(k); k.state = "block"; k.set = false; k.foe = null; k.done = -999;
    const at = (d, s) => [b.x - u.x * d + r.x * s, b.z - u.z * d + r.z * s]; await go(...at(250, 2), 5);
    if (scene === "stop") { g.cash = Math.max(g.cash || 0, 900); const v = await car(...at(95, 1.8), b.h); window.__kd = () => { const d = Math.hypot(v.pos.x - b.x, v.pos.z - b.z), w = Math.max(0, Math.min(12, (d - 24) * 0.6)); v.heading = b.h; v.v = w; if (w < 0.3) v.v = 0; }; await wait(9); if (C.cam) { C.cam.yaw = b.h + Math.PI; C.cam.pitch = 0.08; } await wait(1.5); out.toll = k.toll; }
    else { const t = k.trucks.find((q) => q.car); if (t) { const p = t.car.pos, h = t.car.heading; await go(p.x + Math.sin(h) * 5.5 + Math.cos(h) * 4.2, p.z + Math.cos(h) * 5.5 - Math.sin(h) * 4.2, 1.2); face(p.x, p.z, 0.02); await wait(0.8); out.gun = C.gunMount.state(t.mount) && { rounds: t.mount.rounds, manned: !!t.mount.gunner, drawn: !!t.mount.turret }; } }
    out.trucks = k.trucks.map((t) => [!!t.car, t.crew.length]); out.log = M.log.slice(-5);
  } else if (scene === "chase" || scene === "sand") {
    C.cityHour(12.4); const k = R.groups[0], b = k.block, u = { x: Math.sin(b.h), z: Math.cos(b.h) }, r = { x: u.z, z: -u.x }; if (k.real && k.state !== "block") R.fold(k); k.state = "block"; k.set = false; k.foe = null;
    await go(b.x + u.x * 60, b.z + u.z * 60, 6); const v = await car(b.x + u.x * 45 + r.x * 2, b.z + u.z * 45 + r.z * 2, b.h), L = M.roadPath({ x: b.x + u.x * 60, z: b.z + u.z * 60 }, C.desertGas || M.camps[1].road); let s = 20;
    const ms = []; let last = performance.now(); window.__kd = () => { const n = performance.now(); ms.push(n - last); last = n; heal(); let q; if (scene === "sand") q = { x: v.pos.x + u.x * 8 + r.x * 13, z: v.pos.z + u.z * 8 + r.z * 13 }; else { while (s < 1e5) { q = M._t.along(L, s, 1.8); if (Math.hypot(q.x - v.pos.x, q.z - v.pos.z) > 16) break; s += 3; if (s > 4000) break; } } const w = Math.atan2(q.x - v.pos.x, q.z - v.pos.z); let e = w - v.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; v.heading += Math.max(-0.05, Math.min(0.05, e)); v.v += ((scene === "sand" ? 15 : 22) - v.v) * 0.03; if (C.cam) { C.cam.yaw = v.heading; C.cam.pitch = 0.1; } };
    await wait(1.5); R.hostile(k, C.city.playerActor || P, "ran"); await wait(9); const a = ms.slice(60).sort((x, y) => x - y); out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), frames: a.length };
    out.trucks = k.trucks.filter((t) => t.car).map((t) => ({ d: Math.round(Math.hypot(t.car.pos.x - v.pos.x, t.car.pos.z - v.pos.z)), v: Math.round((t.car.v || 0) * 3.6), shots: t.mount && t.mount.shots, crew: t.crew.map((p) => p._role) })); out.log = M.log.slice(-6);
  } else if (scene === "stray") { C.cityHour(11); M.walker.on = false; M.walker.day = -9; await wait(0.6); const q = M.walker.post && M.walker.post.at(); if (q) { await go(q.x + 40, q.z + 6, 5); const p = M.walker.ped; if (p) { await go(p.pos.x + 3, p.pos.z + 3, 1.5); face(p.pos.x, p.pos.z, 0.05); await wait(2.5); } out.said = M.walker.said; out.on = !!p; } }
  else if (scene === "old") { C.cityHour(9.5); const L = M.oldTrack(), a = L[0], b = L[14]; await go(a.x - (b.x - a.x) * 0.12, a.z - (b.z - a.z) * 0.12, 5); face(b.x, b.z, 0.1); await wait(1); }
  out.camps = M.camps.map((k) => D.state(k)); out.groups = R.groups.map((k) => R.state(k)); return JSON.stringify(out);
})()
