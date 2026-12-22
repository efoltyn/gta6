/* tools/road-page.js — SOMETHING IN THE WAY, for the coordinator's one page run (city/roadsense.js).

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/road-page.js --var __cs --scenes kneels,calls,round,crew,inway,left,siren,knock      (and jam in a page of its own)

   A stretch of street by the casino between two crossings, a man on the ground in the lane, cars
   behind him. Starts in the moment and steps the sim to the picture; nothing waits on the clock.
     kneels   the first driver has stopped, got out and kneels by him
     calls    he telephones
     round    the next one goes round them, slowly
     crew     the ambulance is there and its people work on him
     inway    an ambulance called for somebody else finds one lying in its road, cars at the kerb: its people
              get out and work on him first
     left     the driver who knelt by him is shot: his car stands there, open, and the next one goes round it
     siren    an ambulance threads a street whose cars have drawn to the kerb
     knock    two cars have touched: both drivers stand at the metal
     jam      no picture worth having, a number: six cars behind him, when each is through (its own page)
   None runs over 40 s of sim. Nobody else is on the street while a scene runs (`alone`), and you cannot be
   hurt in it. `near`: how far he who got out is from him who lies there; `drawn`: whether he is to be seen.
   Returns JSON: what the numbers say. */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cs || "kneels"), out = { scene }, end = (o) => JSON.stringify(Object.assign(out, o || {})), T0 = performance.now();
  // nobody but ours within ninety metres, and you unhurt
  const ours = (p) => p === window.__rman || p === window.__rman2 || p._aiding || p.isPlayer || C.road.men.some((m) => m.p === p) || (window.__rcars || []).some((c) => (c._drvOut && c._drvOut.p === p) || c.npcDriver === p || p._occCar === c || p.inCar === c);
  const alone = () => { C.game.wanted = 0; if (P.hp != null) P.hp = P.maxHp || 100; for (const L of [C.cityPeds || [], C.cityCops || []]) for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; if (!p || !p.pos || ours(p) || Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 90) continue; try { if (L === C.cityPeds) C.cityDespawnPed(p); else { p.rage = null; p.pos.x += 400; if (p.group) p.group.position.x = p.pos.x; } } catch (e) {} } };
  const step = (s) => { alone(); for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) { if (window.__speed && __speed.step) __speed.step(1); else C.stepSim(1 / 60); } };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  if (!C.road || !C.road.way) return end({ err: "no city/roadsense.js on this page" });
  C.CONFIG.CONTROLS_CARD = false; if (C.controls && C.controls.hide) C.controls.hide(); if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (C.dayPhase) C.dayPhase(0.22); C.game.wanted = 0;
  if (!window.__rcam) { window.__rcam = { on: null }; for (const at of [96.1, 9999]) C.onAlways(at, () => { const q = window.__rcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); if (q.fov && C.camera.fov !== q.fov) { C.camera.fov = q.fov; C.camera.updateProjectionMatrix(); } C.camera.updateMatrixWorld(true); } }); }
  // away with what the last scene left
  const left = C.road.men.map((m) => m.p); C.road.reset(); for (const p of left) try { C.cityDespawnPed(p); } catch (e) {} for (const c of window.__rcars || []) try { C.cityScrapCar(c); } catch (e) {} if (window.__rman) try { C.cityDespawnPed(window.__rman); } catch (e) {} if (window.__rman2) try { C.cityDespawnPed(window.__rman2); } catch (e) {} window.__rcars = []; window.__rman = window.__rman2 = null; if (C.cityEmergencyReset) C.cityEmergencyReset(); if (C.morgueReset) C.morgueReset();
  const A = C.city.arena, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), casino = (A.lots || []).concat(A.shopLots || []).find((l) => l && /casino/i.test((l.kind || "") + " " + (l.name || ""))), near = casino ? { x: casino.cx, z: casino.cz } : { x: P.pos.x, z: P.pos.z };
  const R = (A.roads || []).filter((r) => r.len > 160 && !r.elevated && r.deckLo == null && !r.oneWay).sort((a, b) => Math.abs(a.vertical ? near.x - a.x : near.z - a.z) - Math.abs(b.vertical ? near.x - b.x : near.z - b.z))[0]; if (!R) return end({ err: "no straight road" });
  // the middle of the block, off the crossings
  const cross = (R.vertical ? A.zLines : A.xLines) || [], n0 = R.vertical ? near.z : near.x, c0 = R.vertical ? R.z : R.x, L = cross.slice().sort((a, b) => a - b); let a0 = Math.max(c0 - R.len / 2 + 70, Math.min(c0 + R.len / 2 - 70, n0)); for (let i = 0; i + 1 < L.length; i++) if (n0 >= L[i] && n0 < L[i + 1]) a0 = (L[i] + L[i + 1]) / 2;
  const lat = C.roadLaneCenter(R, 1, 0), at = (a, l, y) => { const x = R.vertical ? R.x + l : a0 + a, z = R.vertical ? a0 + a : R.z + l; return [x, Y(x, z) + (y || 0), z]; }, h = R.vertical ? 0 : Math.PI / 2, sg = Math.sign(lat) || 1, hw = (R.w || 18) / 2;
  const look = (e, t, fov) => { window.__rcam.on = { eye: at(...e), at: at(...t), fov: fov || 40 }; }, along = (p) => (R.vertical ? p.z : p.x) - a0; out.road = { width: R.w, lanes: C.roadLanesPerDir(R) };
  { const q = at(-4, sg * (hw + 3), 0); P.pos.set(q[0], q[1], q[2]); }
  for (const c of (C.cityCars || []).slice()) { if (!c || !c.pos || c.player) continue; const a = along(c.pos), l = R.vertical ? c.pos.x - R.x : c.pos.z - R.z; if (a > -130 && a < 60 && Math.abs(l) < hw + 0.5) try { C.cityScrapCar(c); } catch (e) {} }
  const names = ["Bison Vista", "Kotori Pip", "Voltra Ion", "Bison Vista", "Bison Hauler", "Kotori Sprout", "Bison Vista", "Adler Kanzler"], put = (a, i, v) => { const q = at(a, lat, 0), m = C.cityEcon.carByName(names[i % names.length]), c = C.cityMakeCar(q[0], q[2], h, R.vertical, m, 0.35); if (!c) return null; if (C.cityCars.indexOf(c) < 0) C.cityCars.push(c); if (c.group && !c.group.parent && A.root) A.root.add(c.group); Object.assign(c, { ai: true, road: R, dirSign: 1, laneIdx: 0, lane: lat, v: v, baseV: 10, heading: h, reckless: false, turnCD: 60 }); if (c.driver) c.driver.aggr = 0.35; c.pos.x = q[0]; c.pos.z = q[2]; window.__rcars.push(c); return c; };
  const until = (f, max) => { let t = 0; while (t < max) { step(0.1); t += 0.1; if (f(t)) return +t.toFixed(1); } return null; }, men = () => C.road.men;
  let man = null; const lay = () => { const q = at(0, lat, 0); let r = 7; man = C.cityMakePed(q[0], q[2], () => ((r = (r * 16807) % 2147483647) / 2147483647), { archetype: "resident", job: "clerk", wealth: 0.4 }); if (!man) return false; A.root.add(man.group); if (C.cityPeds.indexOf(man) < 0) C.cityPeds.push(man); window.__rman = man; step(0.1); if (C.vitals && C.vitals.ko) C.vitals.ko(man, 600, {}); man.ko = Math.max(man.ko || 0, 600); step(1.2); out.lies = C.road.lies(man); return true; };
  look([-9, sg * -6.5, 3.2], [-1.5, lat, 0.7], 46);
  // an ambulance on this street, `a` metres from him, on its way to `to`
  const set = (e, a) => { const s = at(a, 0, 0); e.pos.x = s[0]; e.pos.z = s[2]; e.heading = h; e.v = 14; e.state = "drive"; if (e.grp) e.grp.position.set(s[0], s[1], s[2]); }, unit = (a, to) => { const q = at(to, 0, 0), e = C.cityDispatchEmergencyAt("ambulance", q[0], q[2]); if (e) set(e, a); return e; };
  if (scene === "inway") {
    if (!lay()) return end({ err: "nobody to lie there" }); { const q = at(0, -lat * 0.8, 0); man.pos.x = q[0]; man.pos.z = q[2]; man.group.position.set(q[0], q[1], q[2]); } for (let i = 0; i < 5; i++) put(-20 + i * 12, i, 5); const e = unit(-80, 200); out.unit = !!e; if (e) { out.t = until(() => (C.cityMedics || []).some((m) => m.state === "work" && m.t > 0.8), 30); out.state = e.state; out.noseToHim = +(Math.hypot(e.pos.x - man.pos.x, e.pos.z - man.pos.z) - C.road.half(e).l).toFixed(1); out.medics = (C.cityMedics || []).length; } look([6.5, sg * 3.6, 3.0], [-2, -lat * 0.8, 0.8], 50); step(1 / 60);
  } else if (scene === "siren") {
    for (let i = 0; i < 5; i++) put(-i * 13, i, 7); const e = unit(-86, 200); out.unit = !!e; if (e) { const third = window.__rcars[2]; out.t = until(() => along(e.pos) > along(third.pos) - 3, 14); const a = along(e.pos); look([a + 17, 0.6, 5.2], [a - 6, 0, 0.6], 44); out.kerb = window.__rcars.slice(0, 5).map((c) => +((R.vertical ? c.pos.x - R.x : c.pos.z - R.z) * sg).toFixed(1)); out.speeds = window.__rcars.slice(0, 5).map((c) => +c.v.toFixed(1)); out.unitSpeed = +e.v.toFixed(1); step(0.05); out.unitDrawn = !!(e.grp && e.grp.visible); out.highest = +Math.max(...window.__rcars.map((c) => (c.group ? c.group.position.y - Y(c.pos.x, c.pos.z) : 0))).toFixed(2); }
  } else if (scene === "knock") {
    const b = put(-1, 0, 0), a = put(-6.1, 3, 0); put(-30, 1, 8); if (!a || !b) return end({ err: "no cars" }); const m = at(-3.5, lat, 0); C.road.met(a, b, 5, m[0], m[2]); out.t = until(() => (men().length > 1 && men().every((q) => q.k > 0)) || men().some((q) => q.ph === "talk" && q.t > 5), 20); out.men = men().length; look([-6.5, sg * -5.2, 1.9], [-3.4, sg * 0.4, 1.0], 48); step(1 / 60);
  } else {
    if (["kneels", "calls", "round", "crew", "left", "jam"].indexOf(scene) < 0) return end({ err: "no such scene" }); if (!lay()) return end({ err: "nobody to lie there" }); const n = scene === "jam" ? 6 : 5; for (let i = 0; i < n; i++) put(-26 - i * 12, i, 8);
    if (scene === "kneels" || scene === "calls") { out.t = until(() => men().some((q) => (scene === "kneels" ? q.ph === "look" && q.t > 1.6 : q.ph === "call" && q.t > 1.5)), 30); look([3.6, sg * -3.4, 1.7], [-0.6, lat, 0.7], 50); }
    else if (scene === "round") { out.t = until(() => window.__rcars.some((c) => c._round && along(c.pos) > -5 && along(c.pos) < 1), 40); look([13, sg * -4.5, 3.4], [-3, lat * 0.5, 0.6], 42); }
    else if (scene === "left") { let gone = 0; const t = until((t) => { const m = men()[0]; if (!gone && m && m.ph === "look" && m.t > 1) { gone = t; window.__rman2 = m.p; if (C.cityKillPed) try { C.cityKillPed(m.p, 0, 0, null, "shot"); } catch (e) {} if (!m.p.dead) { m.p.dead = true; m.p.hp = 0; } } return gone && window.__rcars.some((c) => c._round && along(c.pos) > -14 && along(c.pos) < -4); }, 34); out.shotAt = gone || null; out.t = t; look([9, sg * -4.6, 3.6], [-8, lat * 0.4, 0.6], 46); }
    else if (scene === "crew") { let near = 0; out.t = until(() => { if (!near) { const e = (C.cityEmergencyUnits ? C.cityEmergencyUnits() : []).find((u) => u.kind === "ambulance" && u.state === "drive"); if (e) { near = 1; set(e, 60); e.heading = h + Math.PI; } } return (C.cityMedics || []).some((m) => m.state === "work" && m.t > 0.8); }, 40); look([5.2, sg * -4.6, 2.3], [-0.5, lat, 0.7], 48); out.medics = (C.cityMedics || []).length; out.knee = +Math.max(0, ...(C.cityMedics || []).map((m) => (m.char && m.char.kneelB) || 0)).toFixed(1); }
    else { const by = []; let still = 0, hit = 0; const S = window.__rcars.map(() => 0); until((t) => { window.__rcars.forEach((c, i) => { S[i] = !c._drvOut && Math.abs(c.v) < 0.3 ? S[i] + 0.1 : 0; still = Math.max(still, S[i]); const a = along(c.pos); if (by[i] == null && (a > 9 || (c.dirSign < 0 && a < -18) || c.road !== R)) by[i] = +t.toFixed(0); if (C.road.lies(man) && Math.abs(a - along(man.pos)) < 2.2 && Math.abs(R.vertical ? c.pos.x - man.pos.x : c.pos.z - man.pos.z) < 1.0) hit++; }); return by.filter((q) => q != null).length === window.__rcars.length; }, 40); out.through = by; out.longestStood = +still.toFixed(0); out.touchedHim = hit; look([18, sg * -5, 6], [-14, 0, 0], 50); }
    { const m = men()[0]; out.doing = men().map((q) => q.ph); if (m) { out.near = +Math.hypot(m.p.pos.x - man.pos.x, m.p.pos.z - man.pos.z).toFixed(1); out.drawn = !!(m.p.group && m.p.group.visible); out.pose = (m.p.char && m.p.char.pose) || "-"; out.knee = +((m.p.char && m.p.char.kneelB) || 0).toFixed(1); } } step(1 / 60);
  }
  out.hp = P.hp; out.realSeconds = +((performance.now() - T0) / 1000).toFixed(1); return end();
})()
