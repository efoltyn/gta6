/* tools/fast-page.js — DOES THE STREET LOAD IN TIME at 125? For the coordinator's one page run.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "device=phone" --file tools/fast-page.js --var __fs --scenes avenue,highway --tries 500

   The Kanzler, foot down, for forty seconds (or to the end of the road): `avenue` down the longest street
   of the city, `highway` down the longest road outside it. Driven by the real keys on the real chassis; the
   traffic in its way is taken out, for this is about loading, not about driving. Returns JSON:
     mph            how fast it went at most, and `metres` how far
     missing        the nearest thing AHEAD of the car that is meant to stand there and does not yet: metres,
                    and what it is; `missingAt` seconds after the start. Beyond `fog` nobody can see it.
     popIns         how many things came to be ahead of you, inside the fog; `nearestPop` how near the nearest
     worstMs, slow  the longest step (updates and drawing), and how many took over 50 ms; `steps`
     realSeconds    the wall clock. More than `seconds` means the loaders had that much longer than in play.
   The picture is the road as it stands at the end, through the game's own camera. */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__fs || "avenue"), out = { scene }, end = (o) => JSON.stringify(Object.assign(out, o || {})), T0 = performance.now(), MPH = 2.2369;
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  C.CONFIG.CONTROLS_CARD = false; if (C.controls && C.controls.hide) C.controls.hide(); if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (C.dayPhase) C.dayPhase(0.22); C.game.wanted = 0; if (window.__rcam) window.__rcam.on = null;
  const A = C.city.arena, len = (r) => r.len || 0, ok = (r) => len(r) > 300 && !r.elevated && r.deckLo == null && r.oneWay == null && !(C.roadOpen && !C.roadOpen(r)), town = (r) => !r.district, far = (r) => /highway|bridge|desert|farmland|town/.test(r.district || "");
  const R = (A.roads || []).filter((r) => ok(r) && (scene === "highway" ? far(r) : town(r))).sort((a, b) => len(b) - len(a))[0] || (A.roads || []).filter(ok).sort((a, b) => len(b) - len(a))[0]; if (!R) return end({ err: "no road" });
  out.road = { metres: Math.round(R.len), width: R.w, district: R.district || "city", at: [Math.round(R.x), Math.round(R.z)] };
  const Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), lat = C.roadLaneCenter(R, 1, Math.max(0, C.roadLanesPerDir(R) - 1)), a0 = (R.vertical ? R.z : R.x) - R.len / 2 + 12, a1 = a0 + R.len - 40, h = R.vertical ? 0 : Math.PI / 2, at = (a) => (R.vertical ? [R.x + lat, a] : [a, R.z + lat]);
  // to its start, and let the place itself come up first: this is about what comes AFTER
  { const q = at(a0); P.pos.set(q[0], Y(q[0], q[1]), q[1]); if (C.streamTick) try { C.streamTick(true); } catch (e) {} } let draws = false; const draw = () => { try { C.renderer.render(C.scene, C.camera); draws = true; } catch (e) {} };
  for (let i = 0; i < 240; i++) { C.stepSim(1 / 60); if (i % 12 === 0) { draw(); await new Promise((r) => setTimeout(r, 0)); } }
  const q = at(a0), m = C.cityEcon.carByName("Adler Kanzler"), car = (C.cityAddParkedCar && C.cityAddParkedCar(q[0], q[1], h, { modelName: "Adler Kanzler", force: true })) || C.cityMakeCar(q[0], q[1], h, R.vertical, m, 0); if (!car) return end({ err: "no car" }); if (C.cityCars.indexOf(car) < 0) C.cityCars.push(car); car.owned = true; car.heading = h; C.cityEnterVehicle(car, { instant: true }); for (let i = 0; i < 40 && !(P.driving && P._vehicle === car); i++) C.stepSim(1 / 60); if (!P.driving) return end({ err: "not at the wheel" });
  if (C.cam) C.cam.yaw = h + Math.PI;
  // what is meant to stand, and does it: the streamer's jobs and the metro's tiles
  const fog = (C.cityFogFar || (C.sight && C.sight().far) || 400), along = (x, z) => (R.vertical ? z : x), side = (x, z) => (R.vertical ? x - R.x : z - R.z), gap = (r) => { const x = Math.max(r.minX, Math.min(car.pos.x, r.maxX)), z = Math.max(r.minZ, Math.min(car.pos.z, r.maxZ)), d = Math.hypot(x - car.pos.x, z - car.pos.z); return along(x, z) >= along(car.pos.x, car.pos.z) - 5 ? d : 1e9; };
  const rectOf = (t) => t.rect || (t.minX != null ? t : t.x0 != null ? { minX: t.x0, maxX: t.x1, minZ: t.z0, maxZ: t.z1 } : null), things = () => { const L = []; for (const j of C.streamJobs || []) if (j.rect) L.push({ k: j, r: j.rect, up: j.state === "built", n: "job " + (j.name || "?") }); for (const M of C.metroCities || []) for (const t of M.tiles || []) { const r = rectOf(t); if (r) L.push({ k: t, r: r, up: !!(t.built || (t.fab && t.fab.farBuilt)), n: "tile of " + M.name }); } return L; };
  const was = new Map(); for (const t of things()) was.set(t.k, t.up); out.fog = Math.round(fog); out.watched = was.size;
  let near = 1e9, what = null, when = null, pops = 0, popNear = 1e9, popWhat = null, worst = 0, slow = 0, top = 0, steps = 0; const s0 = C.touchCarSteerValue, from = along(car.pos.x, car.pos.z), st = [];
  C.touchCarSteerValue = () => { const e = side(car.pos.x, car.pos.z) - lat, dh = Math.atan2(Math.sin(car.heading - h), Math.cos(car.heading - h)), s = R.vertical ? 1 : -1; return Math.max(-1, Math.min(1, -(e * s * 0.02 + dh * 0.9) * 2)); };
  let sec = 0; for (; sec < 40 && along(car.pos.x, car.pos.z) < a1; sec += 1 / 60) {
    if (steps % 6 === 0) for (const c of C.cityCars.slice()) if (c && c !== car && c.pos && !c._patrolCar) { const d = along(c.pos.x, c.pos.z) - along(car.pos.x, car.pos.z); if (d > -6 && d < 260 && Math.abs(side(c.pos.x, c.pos.z) - lat) < 3.2) try { C.cityScrapCar(c); } catch (e) {} }
    C.keys.w = true; C.game.wanted = 0; if (P.hp != null) P.hp = P.maxHp || 100; const t = performance.now(); C.stepSim(1 / 60); draw(); const ms = performance.now() - t; worst = Math.max(worst, ms); if (ms > 50) slow++; steps++; top = Math.max(top, car.v || 0);
    if (steps % 15 === 0) { for (const x of things()) { const d = gap(x.r), up = was.get(x.k); if (x.up && up === false && d < fog) { pops++; if (d < popNear) { popNear = d; popWhat = x.n; } } was.set(x.k, x.up); if (!x.up && d < near) { near = d; what = x.n; when = +sec.toFixed(1); } } st.push(Math.round((car.v || 0) * MPH)); await new Promise((r) => setTimeout(r, 0)); }
    if (car.dead || !P.driving) { out.stopped = car.dead ? "wrecked" : "out of the car"; break; }
  }
  C.keys.w = false; C.touchCarSteerValue = s0;
  Object.assign(out, { seconds: +sec.toFixed(1), mph: Math.round(top * MPH), metres: Math.round(along(car.pos.x, car.pos.z) - from), missing: near < 1e8 ? Math.round(near) : null, missingWhat: what, missingAt: when, popIns: pops, nearestPop: popNear < 1e8 ? Math.round(popNear) : null, popWhat: popWhat, worstMs: Math.round(worst), slow: slow, steps: steps, drew: draws, every5s: st.filter((v, i) => i % 20 === 19), realSeconds: +((performance.now() - T0) / 1000).toFixed(1) });
  if (C.streamStats) out.stream = C.streamStats.ms || null; return end();
})()
