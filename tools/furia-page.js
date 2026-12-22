/* tools/furia-page.js — THE FALCONE FURIA, standing where one would stand it.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/furia-page.js --var __cs --scenes front,rear,lamp,engine,doors,cockpit,night,crash

   In front of the casino if the world has one, else on the nearest straight road.
   Starts in the moment, steps the sim, waits for nothing. Returns what it measured. */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cs || "front"), out = { scene }, end = (o) => JSON.stringify(Object.assign(out, o || {})), step = (s) => { for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) { if (window.__speed && __speed.step) __speed.step(1); else C.stepSim(1 / 60); } };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  if (!C.carHero || !C.carHero.aventador) return end({ err: "no city/carfuria.js on this page" });
  if (!window.__fcam) { window.__fcam = { on: null }; for (const at of [96.1, 9999]) C.onAlways(at, () => { const q = window.__fcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); if (q.fov && C.camera.fov !== q.fov) { C.camera.fov = q.fov; C.camera.updateProjectionMatrix(); } C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); }
  const A = C.city.arena, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), casino = (A.lots || []).concat(A.shopLots || []).find((l) => l && /casino/i.test((l.kind || "") + " " + (l.name || ""))), near = casino ? { x: casino.cx, z: casino.cz } : { x: P.pos.x, z: P.pos.z }; out.casino = !!casino;
  const R = (A.roads || []).filter((r) => r.len > 60 && !r.elevated && r.deckLo == null).sort((a, b) => { const d = (r) => { const u = r.vertical ? near.x - r.x : near.z - r.z, v = Math.max(0, Math.abs(r.vertical ? near.z - r.z : near.x - r.x) - r.len / 2 + 14); return Math.hypot(u, v); }; return d(a) - d(b); })[0]; if (!R) return end({ err: "no road" });
  const half = (R.w || 18) / 2, side = Math.sign((R.vertical ? near.x - R.x : near.z - R.z) || 1), along = Math.max(-R.len / 2 + 16, Math.min(R.len / 2 - 16, R.vertical ? near.z - R.z : near.x - R.x)), x = R.vertical ? R.x + side * (half - 2.6) : R.x + along, z = R.vertical ? R.z + along : R.z + side * (half - 2.6), h = R.vertical ? 0 : Math.PI / 2, s = Math.sin(h), k = Math.cos(h);
  // a clean one each time, the street round it empty, the sun where it was
  if (window.__fcar) try { C.cityScrapCar(window.__fcar); } catch (e) {} for (const c of (C.cityCars || []).slice()) if (c && c.pos && !c.player && Math.hypot(c.pos.x - x, c.pos.z - z) < 12) try { C.cityScrapCar(c); } catch (e) {}
  const at = (f, l, y) => [x + s * f + k * l, Y(x, z) + y, z + k * f - s * l], look = (e, t, fov) => { window.__fcam.on = { eye: at(...e), at: at(...t), fov: fov }; const w = at(e[0] * 1.12, e[1] * 1.12, 0); P.pos.set(w[0], Y(w[0], w[2]), w[2]); };
  if (C.dayPhase) C.dayPhase(scene === "night" ? 0.80 : 0.22); if (P.driving && C.cityExitVehicle) C.cityExitVehicle();
  const c = window.__fcar = C.cityAddParkedCar(x, z, h, C.cityEcon.CARS.find((m) => m.name === "Falcone Furia"), 0.3); if (!c) return end({ err: "it would not stand there" }); if (C.cityWakeCar) C.cityWakeCar(c); c.owned = true; look([5.0, 3.9, 1.35], [0.3, 0, 0.5], 36); step(0.4);
  const V = c.group.userData.carVisual || c.group;
  if (scene === "front") {} else if (scene === "rear") look([-4.9, 3.6, 1.5], [-0.3, 0, 0.5], 36); else if (scene === "lamp") look([3.4, 1.55, 0.95], [2.0, 0.65, 0.52], 28); else if (scene === "engine") look([-3.0, 0.35, 2.35], [-1.55, 0, 0.8], 34);
  else if (scene === "doors") { look([3.9, 4.6, 1.5], [0.1, 0, 0.75], 38); for (let i = 1; i <= 24; i++) { C.carDoorPose(c, "FL", i / 24); C.carDoorPose(c, "FR", i / 24); step(1 / 60); } }
  else if (scene === "cockpit") { const I = V.userData.cabinInfo, e = I && I.eye; out.cabin = !!I; if (e) look([e.z - 0.20, e.x, e.y + 0.03], [0.55, 0.12, 0.66], 74); }
  else if (scene === "night") { look([5.2, 2.9, 1.1], [0.6, 0, 0.5], 38); if (C.cityEnterVehicle) C.cityEnterVehicle(c); step(0.6); }
  else if (scene === "crash") { const ax = R.vertical ? "z" : "x"; const d = c.dims || { length: 4.78 }; C.cityCarImpact && C.cityCarImpact(c, { x: x + s * d.length / 2, y: Y(x, z) + 0.5, z: z + k * d.length / 2 }, { x: -s, y: 0, z: -k }, 14, null); step(0.8); look([4.8, 3.2, 1.3], [1.2, 0, 0.5], 36); }
  else return end({ err: "no such scene" });
  step(0.3); let tris = 0, draws = 0; V.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); out.triangles = Math.round(tris); out.draws = draws; out.engine = !!V.getObjectByName("furia_engine"); out.cockpit = !!V.getObjectByName("furia_cockpit"); return end();
})()
