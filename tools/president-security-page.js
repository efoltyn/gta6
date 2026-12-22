/* tools/president-security-page.js — WOULD YOU SEE A GUARD POP? in the real page.

   One expression that returns JSON (await it), for whoever has the browser.
   What tools/president-security-check.mjs says in Node with stand-in people,
   asked of the real ones: the real peds.js draws, hides and moves them, the
   real cars and doors. Boot as the President and pick a scene:

     node scenes.mjs <outdir> --origin president --file tools/president-security-page.js
        --var __sec --scenes door,lawn,gate,shot,town,left,lockdown [--params device=phone]

     window.__sec = "door"      out of the residence door, round on the step
                    "lawn"      across the lawn, round on his heel three times
                    "gate"      out through the arch on foot, down the street, round
                    "shot"      a guard shot in front of him; who comes, from where, when
                    "town"      the state car into town, out of it, round
                    "left"      put down in town alone: they have to come by car
                    "lockdown"  the lane men and the crowd line called out while he watches
                    "crossfire" three stray rounds between gate officers (needs no picture)

   Every scene logs, for every guard and every convoy man: popIn / popOut (made
   or taken away, switched on or off, inside the true frustum and not behind a
   wall), jump (further in one step than legs or a car go, seen or within 15 m),
   beside (made or taken away within 15 m, unseen). `faults` is the sum: 0 is
   the answer wanted. The picture at the end is taken looking at his people.
   NOT_REACHED says why a scene tested nothing (null is wanted): he is no longer
   President, the city is no longer the game, or a step never came. A scene
   starts and ends the same way: approval 70, no crowd at the gate, him on foot
   on his own drive. `ended` lists what took him out of office, if anything did. */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, scene = window.__sec || "lawn", DT = 1 / 30, HEAR = 15, SHARE = 0.0065;
  const site = C.presidency.site(), S = site.security, O = C.presidentOffice, PR = C.protection, V = new window.THREE.Vector3();
  const out = { scene, faults: 0, popIn: 0, popOut: 0, jump: 0, beside: 0, events: [], said: [], people: null };
  let t = 0, steps = 0; out.NOT_REACHED = null;
  const K = window.__secK || (window.__secK = { ended: [] });
  if (!K.hook) { K.hook = true; const on = C.presidency.on; if (on) for (const k of ["arrest", "impeach", "succession", "assassinated"]) on.call(C.presidency, k, (e) => K.ended.push([k, Math.round((C.now || 0) / 1000), JSON.stringify(e || {}).slice(0, 160)])); const f = C.setMode; if (f) C.setMode = function (m) { K.ended.push(["setMode " + m, Math.round((C.now || 0) / 1000), String(new Error().stack || "").split("\n").slice(2, 6).map((l) => l.trim().replace(/^at /, "").replace(/\(?https?:.*\/src\//, "(")).join(" < ")]); return f.apply(this, arguments); }; }
  class Stop extends Error {}
  const stop = (why) => { throw new Stop(why); };
  const alive = () => { if (g.mode !== "city" || g.state !== "playing") stop("the game is " + g.mode + " / " + g.state + ", not the city: " + (K.ended.length ? K.ended.map((e) => e[0] + ": " + e[2]).join(" | ") : "nothing on the bus says why")); const c = C.presidency.current(); if (!c || c.kind !== "player") stop("he is not President any more"); };
  const noCrowd = () => { try { C.politics.setApproval(70); const M = C.mob, st = C.presidentPublic._state().prot; if (M) for (const m of M.list()) M.disperse(m.id, false); st.until = 0; st.cooldownUntil = 1e9; } catch (e) { /* no crowd on this page */ } };
  // ---- could he be seen: head or chest inside the real frustum, tall enough, no wall between
  const sees = (p) => {
    const cam = C.camera, y = p.pos.y || 0, d = cam.position.distanceTo(p.pos); if (1.75 / (2 * d * Math.tan(cam.fov * Math.PI / 360)) < SHARE) return false;
    for (const h of [1.6, 1.1]) { V.set(p.pos.x, y + h, p.pos.z).applyMatrix4(cam.matrixWorldInverse); if (V.z > -0.15) continue; V.applyMatrix4(cam.projectionMatrix); if (Math.abs(V.x) <= 1 && Math.abs(V.y) <= 1) return !C.npcOccluded(p.pos.x, y, p.pos.z, cam); }
    return false;
  };
  const drawn = (p) => { let o = p.group; if (!o || !o.parent) return false; while (o) { if (o.visible === false) return false; o = o.parent; } return true; };
  const guard = (p) => !!(p._protUnit || p._protRole || p._protOff || p._motorcade || p._occupySrc === "motorcade");
  // who moved him: every write of a guard's place more than a step long, with the caller's name
  const HOPS = []; const trap = (p) => { const v = p.pos; if (!v || v._trap) return; let x = v.x, z = v.z, x0 = x, z0 = z, f0 = -1; const note = () => { if (f0 !== steps) { f0 = steps; x0 = x; z0 = z; return; } }; const set = (k) => (n) => { note(); if (k === "x") x = n; else z = n; const d = Math.hypot(x - x0, z - z0); if (d > 1.5 && d < 60 && !quiet && !p.inCar && !p._npcAttached && p.state !== "sit" && HOPS.length < 24 && f0 !== v._f) { v._f = f0; HOPS.push([+t.toFixed(2), p.name, d.toFixed(1) + " m", p.state + (p._cbzArc ? ", to a car: " + p._cbzArc.phase : ""), String(new Error().stack || "").split("\n").slice(2, 7).map((l) => l.trim().replace(/^at /, "").replace(/\(?https?:.*\/src\//, "(")).join(" < ")]); } };
    try { Object.defineProperty(v, "x", { get: () => x, set: set("x"), configurable: true, enumerable: true }); Object.defineProperty(v, "z", { get: () => z, set: set("z"), configurable: true, enumerable: true }); Object.defineProperty(v, "_trap", { value: true, enumerable: false }); Object.defineProperty(v, "_f", { value: -1, writable: true, enumerable: false }); } catch (e) { /* a frozen place: not watched */ } };
  const ROAD = []; let roadT = 0; const road = () => { const a = C.motorcade && C.motorcade.active && C.motorcade.active(); if (!a || t < roadT) return; roadT = t + 12; ROAD.push([Math.round(t), a.phase + "/" + a.column, (a.v || 0).toFixed(1) + " m/s", Math.round(a.left || 0) + " m to go", a.held || "", det().map((q) => q._cbzSeat ? q._cbzSeat.id : q._cbzArc ? "at the door: " + q._cbzArc.phase : q.inCar ? "in a car" : Math.round(dist(q.pos)) + " m").join(" ")]); };
  const G = new Map(), dist = (q) => Math.hypot(q.x - P.pos.x, q.z - P.pos.z) + Math.abs((q.y || 0) - (P.pos.y || 0)) * 0.5;
  let quiet = true, cut = true;
  const ev = (k, p, why) => { if (quiet) return; out[k]++; out.faults++; if (out.events.length < 40) out.events.push([+t.toFixed(1), k, p.name, p._protRole || p.job || "", why, Math.round(dist(p.pos)) + " m", [p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(1))]); };
  function watch(dt) {
    C.camera.updateMatrixWorld(); const R = new Set(C.cityPeds);
    for (const p of C.cityPeds) if (!G.has(p) && guard(p) && !p.dead) { G.set(p, { first: true }); trap(p); }
    road();
    for (const [p, m] of G) {
      if (p.dead) { G.delete(p); continue; }
      const here = (R.has(p) || p._dormant) && !!(p.group && (p.group.parent || p._dormant)), on = here && !p._dormant && drawn(p), see = on && sees(p), car = !!p.inCar;
      if (m.first) { if (!cut) { if (see) ev("popIn", p, "made in view"); else if (dist(p.pos) < HEAR && !car) ev("beside", p, "made beside you"); } }
      else if (!here) { if (!cut) { if (m.see) ev("popOut", p, "taken away in view"); else if (Math.hypot(m.x - P.pos.x, m.z - P.pos.z) < HEAR && !m.car) ev("beside", p, "gone beside you"); } G.delete(p); continue; }
      else if (!cut) {
        if (see && !m.on) ev("popIn", p, "switched on in view"); if (!on && m.see && sees(p)) ev("popOut", p, "switched off in view");
        const far = Math.hypot(p.pos.x - m.x, p.pos.y - m.y, p.pos.z - m.z); if (far > 1.5 + 9 * Math.max(0, dt - DT) && !car && !m.car && (see || m.see || dist(p.pos) < HEAR)) ev("jump", p, far.toFixed(1) + " m in one step");
      }
      m.first = false; m.on = on; m.see = see; m.car = car; m.x = p.pos.x; m.y = p.pos.y; m.z = p.pos.z;
    }
    cut = false;
  }
  if (!window.__secSay) { window.__secSay = []; const f = C.citySay; C.citySay = function (p, l) { if (p && guard(p)) window.__secSay.push([p.name, l]); return f.apply(this, arguments); }; if (C.speech && C.speech.phone) { const h = C.speech.phone; C.speech.phone = function (l) { window.__secSay.push(["phone", l]); return h.apply(this, arguments); }; } }
  window.__secSay.length = 0;
  // ---- stepping, walking, turning. The world runs; the page breathes ten times a second of play
  let last = C.now;
  const step = async (n, fn) => { for (let i = 0; i < n; i++) { if (steps % 15 === 0) alive(); if (fn) fn(i); C.stepSim(DT); t += DT; steps++; watch((C.now - last) / 1000); last = C.now; if (P.maxHp) P.hp = P.maxHp; if (steps % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  const run = (s, fn) => step(Math.round(s / DT), fn), until = async (s, ok) => { const n = Math.round(s / DT); for (let i = 0; i < n; i++) { if (ok()) return +(i * DT).toFixed(1); await step(1); } return null; };
  const yawTo = (x, z) => Math.atan2(P.pos.x - x, P.pos.z - z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const put = (x, y, z) => { P.pos.set(x, y || 0, z); P.vy = 0; P.grounded = true; if (C.playerChar) C.playerChar.group.position.copy(P.pos); cut = true; };
  const turn = async (a, s) => { const y0 = C.cam.yaw, d = wrap(a - y0), n = Math.max(1, Math.round(s / DT)); await step(n, (i) => { C.cam.yaw = y0 + d * (i + 1) / n; }); };
  const walk = async (pts, v) => { for (const q of pts) for (let k = 0; k < 6000; k++) { const dx = q.x - P.pos.x, dz = q.z - P.pos.z, d = Math.hypot(dx, dz); if (d < 0.25) break; const s = Math.min(d, v * DT); P.pos.x += dx / d * s; P.pos.z += dz / d * s; const y = C.groundAt ? C.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.4) : 0; if (isFinite(y)) P.pos.y = y; P.vy = 0; const h = Math.atan2(dx, dz); if (C.playerChar) C.playerChar.group.rotation.y = h; C.cam.yaw += Math.max(-0.14, Math.min(0.14, wrap(h + Math.PI - C.cam.yaw))); if (O.openDoorAt) O.openDoorAt(P.pos.x, P.pos.z, P.pos.y, 1.8); await step(1); } };
  const det = () => (PR.detail("president").units || []).filter((u) => /agent|shift/.test(u.role) && u.alive).map((u) => u.ped), near = (r) => det().filter((q) => dist(q.pos) < r).length;
  const outOf = (n, m) => { const d = S.doors[n]; return { x: d.x - d.nx * m, z: d.z - d.nz * m }; }, gt = S.gate, A = gt.arch;
  // everybody where he would be after a minute of him standing there, then the log opens
  const from = async (x, y, z, s) => { put(x, y, z); await run(s); quiet = false; };
  if (C.setFPS) C.setFPS(false);
  try {
  if (window.__secAfter) { window.__secAfter(); window.__secAfter = null; }
  alive(); noCrowd();
  if (scene === "door") { await from(site.cx, 0.2, S.doors.mansion.z + S.doors.mansion.nz * 7, 45); await walk([outOf("mansion", 0), outOf("mansion", 7)], 2.6); await turn(C.cam.yaw + Math.PI, 0.3); out.together = await until(40, () => near(9) >= 4); }
  else if (scene === "lawn") { await from(site.cx - 30, 0, site.cz + 20, 40); await walk([{ x: site.cx + 30, z: site.cz + 40 }], 3); for (let i = 0; i < 3; i++) { await run(1.2); await turn(C.cam.yaw + Math.PI, 0.3); } await run(1.5); }
  else if (scene === "gate") { await from(A.x, 0, A.z - 5, 45); await walk([{ x: A.x, z: A.z + 7 }, { x: gt.x + 4, z: gt.z + 34 }], 2.8); await turn(C.cam.yaw + Math.PI, 0.3); await run(1.5); await walk([{ x: gt.x + 4, z: gt.z + 95 }], 6.5); await turn(C.cam.yaw + Math.PI, 0.3); out.together = await until(45, () => near(10) >= 4); }
  else if (scene === "shot") {
    await from(site.cx + 4, 0, gt.z - 60, 40); out.before = det().map((q) => q.name); const q = det().sort((a, b) => dist(a.pos) - dist(b.pos))[1]; if (!q) stop("fewer than two of his people were with him: " + out.before.join(", ")); await turn(yawTo(q.pos.x, q.pos.z), 0.3);
    C.cityKillPed(q, { fromX: q.pos.x + 6, fromZ: q.pos.z + 6, force: 5 }, "shot"); await run(4); out.fell = q.name; out.standing = det().length;
    out.nextManAfter = await until(300, () => det().length >= out.before.length); const m = det().find((p) => !out.before.includes(p.name)); if (m) { out.next = m.name; out.cameFrom = [m.pos.x, m.pos.y, m.pos.z].map((v) => +v.toFixed(0)); out.thatFarOff = Math.round(dist(m.pos)); out.withHimAfter = await until(120, () => dist(m.pos) < 10); await turn(yawTo(m.pos.x, m.pos.z), 0.3); }
  } else if (scene === "town" || scene === "left") {
    // (the nearest place there is, further than he would walk: the first on the list is eight kilometres off, ten minutes at a column's pace)
    const d = C.motorcade.destinations().filter((q) => Math.hypot(q.x - site.cx, q.z - site.cz) > 350).sort((a, b) => Math.hypot(a.x - site.cx, a.z - site.cz) - Math.hypot(b.x - site.cx, b.z - site.cz))[0] || C.motorcade.destinations()[0]; out.to = d && d.name + ", " + Math.round(Math.hypot(d.x - site.cx, d.z - site.cz)) + " m";
    if (scene === "town") { await from(site.cx + 6, 0, site.cz - 2, 40); out.boarded = C.motorcade._boardPlayer(); C.motorcade.run({ principal: "player", to: { x: d.x, z: d.z }, name: d.name }); await run(14); out.riding = det().map((q) => (q._cbzSeat ? q._cbzSeat.id : "-")); const a0 = C.motorcade.active(), limit = Math.max(180, ((a0 && a0.left) || 6000) / 11 + 90); out.limit = Math.round(limit); out.arrived = await until(limit, () => { const a = C.motorcade.active(); return !a || a.phase === "venue"; }); if (C.cityExitVehicle) C.cityExitVehicle(); }
    // (twenty metres a frame: he outran them. More would be a cut, and on a cut they come with him)
    else { await from(site.cx + 4, 0, gt.z - 40, 30); quiet = true; for (let k = 0; k < 900 && Math.hypot(d.x - P.pos.x, d.z - P.pos.z) > 45; k++) { const L = Math.hypot(d.x - P.pos.x, d.z - P.pos.z); P.pos.x += (d.x - P.pos.x) / L * 20; P.pos.z += (d.z - P.pos.z) / L * 20; P.pos.y = 0; P.vy = 0; P.grounded = true; await step(1); } const k = C.cityKerbSpot && C.cityKerbSpot(P.pos.x, P.pos.z); if (k) { P.pos.x = k.x + 3; P.pos.z = k.z + 3; } quiet = false; }
    await run(1); await turn(C.cam.yaw + Math.PI, 0.3); out.together = await until(240, () => near(12) >= 3); await run(3);
  } else if (scene === "lockdown") {
    await from(site.cx + 3, 0, gt.z - 46, 40); await turn(yawTo(gt.x, gt.z), 0.4); const L = C.presidency.lockdown, pen = C.perimeter; C.presidency.lockdown = () => ({ active: true }); if (pen && pen.openPen) pen.openPen(site.id, "check"); for (let i = 0; i < 7; i++) { await turn(yawTo(gt.x, gt.z), 0.4); await run(6); await turn(C.cam.yaw + Math.PI, 0.3); await run(2); } out.gate = PR.gateDefenseCount(); C.presidency.lockdown = L; if (pen && pen.closePen) pen.closePen(site.id, "check"); await turn(yawTo(gt.x, gt.z), 0.4); await run(20); out.after = PR.gateDefenseCount(); for (const k of [out.gate, out.after]) k.guards = k.guards.length;
  } else if (scene === "crossfire") {
    await from(site.cx + 3, 0, gt.z - 60, 20); const men = PR._presidential().posts.filter((p) => p.role === "gate" && p.ped).map((p) => p.ped); out.worst = 0;
    for (let k = 0; k + 1 < men.length && k < 3; k++) { if (C.cityNpcOffense) C.cityNpcOffense(men[k], 36, "assault"); if (C.cityStruck) C.cityStruck(men[k], men[k + 1], false); await run(6, () => { out.worst = Math.max(out.worst, men.filter((q) => q.rage && men.includes(q.rage)).length); }); } out.down = men.filter((q) => q.dead || q.ko > 0).length; out.men = men.length;
  }
  if ("together" in out && out.together == null) out.NOT_REACHED = "his people never got back to him";
  if ("arrived" in out && out.arrived == null) out.NOT_REACHED = "the column never got there";
  const L = det().sort((a, b) => dist(a.pos) - dist(b.pos)); if (L[0] && scene !== "lockdown") { await turn(yawTo(L[0].pos.x, L[0].pos.z), 0.3); await run(0.4); }
  out.people = det().map((q) => [q.name, q._protRole, Math.round(dist(q.pos)) + " m", drawn(q) ? "drawn" : "HIDDEN", q.inCar ? "in a car" : q.state]); out.posture = PR.posture("president"); out.said = window.__secSay.slice(0, 24); out.seconds = Math.round(t); out.leave = C.leave && C.leave.audit ? C.leave.audit().removedInView : null;
  } catch (e) { if (!(e instanceof Stop)) throw e; out.NOT_REACHED = e.message; }
  out.hops = HOPS; out.road = ROAD.slice(0, 40); out.ended = K.ended.slice();
  // the next scene begins where this one does: on foot, on his own drive (the picture is taken first: it is the last frame drawn)
  window.__secAfter = () => { try { if (C.cityExitVehicle && (P.driving || P._vehicle)) C.cityExitVehicle(); if (C.motorcade && C.motorcade.active && C.motorcade.active()) C.motorcade.abort("scene over"); } catch (e) { /* nothing to end */ } };
  return JSON.stringify(out);
})()
