/* tools/chop-page.js — THE CHOP SHOP IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210 after PLAY (frontier=1 for a town's shop). It
   goes to the chop shop, puts a car on the lift, has the man do the work, and
   holds the camera where you would stand.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/chop-page.js --var __cs \
          --scenes shop,carry,engine,stripped,plating,built,builtrear,street,plain,hot,night,desert,rocket,live

     window.__cs = "shop"       the room from its door: the lift, the man at his counter
                   "carry"      a saloon up on the lift, the man on his way with its door
                   "engine"     the hood up, the engine on the hoist
                   "stripped"   the shell on the lift and all of the car on the floor
                   "plating"    half plated, the man fixing the next one
                   "built"      a muscle car with 12 mm all round, the wedge and (with
                                city/gunmount.js on the page) the gun on its roof
                   "builtrear"  the same from behind
                   "street"     the same outside the door
                   "plain"      a saloon in 6 mm, for the difference
                   "hot"        a stolen car, a policeman in the street: does he see it
                   "night"      eleven in the evening: the door pulled down to his hip,
                                the light under it, seen from the street
                   "desert"     an SUV lifted on mud tyres, ram bar, 6 mm plates, outside the door
                   "rocket"     outside the door, the rocket on the tail burning, somebody
                                behind it, from behind
                   "live"       a door off at the real pace: does the man get there and
                                back in this room, and how long does it take            */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cs || "shop"), out = { scene }, bad = (e) => JSON.stringify(Object.assign(out, { err: e }));
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.max(1, Math.round(s * 60))); else if (C.stepSim) for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) C.stepSim(1 / 60); else await new Promise((r) => setTimeout(r, s * 1000)); };
  const wait = async (f, s) => { for (let i = 0; i < s * 5 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return !!f(); };
  if (!await wait(() => C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena && C.chopShop, 240)) return bad("the world never came up, or there is no city/chopshop.js in it");
  if (!window.__cscam) { window.__cscam = { on: null }; for (const at of [96.1, 9999]) C.onAlways(at, () => {          // (once before the verbs are placed: they stand where this eye would have them)
     const q = window.__cscam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); }
  if (!window.__cswarm) { window.__cswarm = 1; await step(4); }
  const A = C.city.arena, H = C.chopShop; window.__cscam.on = null; C.game.wanted = 0; C.game.heat = 0; if (P.maxHp) P.hp = P.maxHp; if (C.dayPhase) C.dayPhase(/^(hot|night)$/.test(scene) ? 0.72 : 0.25);
  const lot = A.chopShop || (A.shopLots || []).filter((l) => l && l.kind === "chop").sort((a, b) => Math.hypot(a.cx - P.pos.x, a.cz - P.pos.z) - Math.hypot(b.cx - P.pos.x, b.cz - P.pos.z))[0]; if (!lot) return bad("no chop shop in this world");
  const b = lot.building, d = b.localDoor || b.door, ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz, half = Math.abs(d.nx) > 0.5 ? b.w / 2 : b.d / 2, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), go = (x, z) => { P.pos.set(x, Y(x, z), z); if (P.vy != null) P.vy = 0; };
  // from far off first, so that the man is behind his counter before anybody looks
  if (!H.shops.get(lot) || !b.vendor) { go(ox - d.nx * (half + 46), oz - d.nz * (half + 46)); await step(2.5); for (let i = 0; i < 12 && !(H.shops.get(lot) && b.vendor); i++) { go(ox - d.nx * (half + 14), oz - d.nz * (half + 14)); await step(0.8); } }
  const S = H.shops.get(lot); out.room = [b.w, b.d].map((x) => +x.toFixed(1)); if (!S) return bad("the garage has no lift: the room is " + out.room.join(" x "));
  const B = S.bay, sn = Math.sin(B.yaw), cs = Math.cos(B.yaw), at = (lat, dep) => ({ x: B.x + cs * lat + sn * dep, z: B.z - sn * lat + cs * dep });                 // lat: to the left of the way in, dep: further in
  const front = -Math.abs((B.x - ox) * d.nx + (B.z - oz) * d.nz + half);                                                                                              // the door's wall, from the lift
  const see = (e, y, t, ty) => { const q = at(...e), w = at(...t); if (e[1] < front - 1) { const k = at(e[0] + (e[0] - t[0]) * 0.1, e[1] - 1.6); go(k.x, k.z); }     // (you stand where you look from: in the street the man indoors has nothing to say to you)
    window.__cscam.on = { eye: [q.x, B.y + y, q.z], at: [w.x, B.y + ty, w.z] }; };
  // the last scene goes
  for (const c of window.__cscars || []) { try { C.cityScrapCar(c); } catch (e) {} } window.__cscars = []; for (const p of S.floor.slice()) if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj); S.floor.length = 0; if (S.loose && S.loose.parent) S.loose.parent.remove(S.loose); S.loose = null; S.his.length = 0; S.car = S.job = S.run = S.carry = null; S.h = 0; if (B.lift) B.lift(0); if (S.chain) S.chain.visible = false; if (window.__csundo) { window.__csundo(); window.__csundo = null; }
  { const q = at(3.6, 5.2); go(q.x, q.z); } await step(0.4);
  const put = (name, dep, o) => { const q = at(0, dep), c = C.cityAddParkedCar(q.x, q.z, B.yaw, { model: C.cityEcon.CARS.find((m) => m.name === name) }); if (!c) return null; (out.cars || (out.cars = [])).push(c.model && c.model.name); if (C.cityWakeCar) C.cityWakeCar(c); c.owned = true; c.stolen = false; Object.assign(c, o || {}); window.__cscars.push(c); return c; };
  // the shop's own clock, with nobody watching him walk: hours in a moment
  const quick = (until, max) => { const x = P.pos.x; P.pos.x += 500; let t = 0; while (S.job && t < (max || 900) && !(until && until())) { H.tick(S, 1 / 30); t += 1 / 30; } P.pos.x = x; return t; };
  const job = (J, c) => { const cash = C.game.cash; C.game.cash = 1e6; const r = H.start(S, J, c); C.game.cash = cash; if (!r) out.refused = J.kind; return r; }, fit = (id, tier) => ({ kind: "fit", fit: H.fitOf(id), tier }), all = (c, L) => { for (const [id, t] of L) if (H.fitOf(id) && (!H.fitOf(id).when || H.fitOf(id).when(c))) { job(fit(id, t), c); quick(); } };
  const stand = (lat, dep) => { const q = at(lat, dep), m = b.vendor; if (m && m.pos) { m.pos.x = q.x; m.pos.z = q.z; if (m.target && m.target.set) m.target.set(q.x, 0, q.z); } };          // (quick() left him where he was)
  const man = () => { const m = b.vendor; return m && !m.dead ? { at: [m.pos.x, m.pos.z].map((x) => +x.toFixed(1)), state: m.state, fromCar: S.car ? +Math.hypot(m.pos.x - S.car.pos.x, m.pos.z - S.car.pos.z).toFixed(1) : null } : null; };
  const FULL = [["plates-side", "heavy"], ["plates-front", "heavy"], ["plates-rear", "heavy"], ["wedge"], ["gun-roof"]];
  if (C.gunMount && C.gunMount.load) await C.gunMount.load();
  if (scene === "shop") { see([0.6, front + 0.9], 1.7, [0, 3], 1.2); await step(1.5); }
  else if (scene === "carry") { const c = put("Bison Vista", -0.5); job({ kind: "strip", only: (p) => p.kind === "door" }, c); quick(() => S.floor.length >= 1 && S.h > 0.9); stand(-2.4, 1.4); for (let i = 0; i < 40 && !S.carry; i++) await step(0.5); await step(0.7); see([4.9, -5.6], 1.8, [0.8, 0.4], 0.9); await step(0.05); }
  else if (scene === "engine") { const c = put("Bison Stampede", -0.5); job({ kind: "strip", only: (p) => p.kind === "motor" }, c); quick(() => S.chain && S.chain.visible); stand(0.4, 3.9); await step(3.4); see([-4.4, 5.6], 1.75, [0.4, 1.2], 1.5); await step(0.05); }
  else if (scene === "stripped") { const c = put("Bison Vista", -0.5), all12 = H.sheet(c).parts.length; job({ kind: "strip" }, c); quick(() => S.floor.length >= all12); see([5.4, -6.2], 2.3, [0.2, 0.2], 0.7); await step(0.3); }
  else if (scene === "plating") { const c = put("Bison Vista", -0.5); job(fit("plates-side", "heavy"), c); quick(() => Object.keys((c.mods && c.mods.plates) || {}).length >= 3); stand(2.6, 6.5); for (let i = 0; i < 40 && !S.carry; i++) await step(0.5); for (let i = 0; i < 40 && S.carry; i++) await step(0.4); await step(1.6); see([4.6, 3.6], 1.7, [0.4, 0.3], 1.0); await step(0.05); }
  else if (/^(built|builtrear|street|plain|desert)$/.test(scene)) {
    const c = put(scene === "plain" ? "Bison Vista" : scene === "desert" ? "Bison Frontier" : "Bison Stampede", -0.5); all(c, scene === "desert" ? [["lift", 1], ["lift", 2], ["bar"], ["plates-side", "light"], ["plates-front", "light"], ["quiet"]] : scene === "plain" ? [["plates-side", "light"], ["plates-front", "light"], ["plates-rear", "light"]] : FULL); out.mods = Object.keys(c.mods || {}); out.kg = Math.round(c.loadKg || 0); out.lying = S.floor.map((p) => p.name);
    if (scene === "street" || scene === "desert") { H.letGo(c); const q = at(1.6, front - 5.5); c.pos.set(q.x, Y(q.x, q.z), q.z); c.heading = B.yaw + Math.PI - 0.5; c.group.position.copy(c.pos); c.group.rotation.y = c.heading; await step(0.6); see([5.4, front - 9.6], 1.6, [1.4, front - 5.2], 0.8); } else see(scene === "builtrear" ? [3.3, -4.6] : [3.4, 4.9], 1.6, [0, 0.4], 0.8); await step(0.5);
  }
  else if (scene === "rocket") {
    const c = put("Kotori Pip", -0.5); all(c, [["booster"]]); out.mods = Object.keys(c.mods || {}); H.letGo(c); const q = at(2.2, front - 7); c.pos.set(q.x, Y(q.x, q.z), q.z); c.heading = B.yaw + Math.PI / 2; c.group.position.copy(c.pos); c.group.rotation.y = c.heading; await step(0.5);
    const p = (C.cityPeds || []).find((k) => k && !k.dead && !k.inCar && !k.vendor && !k.child && k.pos && k.kind === "civilian"), bx = c.pos.x - Math.sin(c.heading) * 4.6, bz = c.pos.z - Math.cos(c.heading) * 4.6; if (p) { p.pos.set(bx, Y(bx, bz), bz); p.controlled = true; window.__csundo = () => { p.controlled = false; }; } const hp0 = p ? p.hp : null;
    const w = { x: c.pos.x - Math.sin(c.heading) * 3.6 + Math.cos(c.heading) * 4.4, z: c.pos.z - Math.cos(c.heading) * 3.6 - Math.sin(c.heading) * 4.4 }; window.__cscam.on = { eye: [w.x, c.pos.y + 1.5, w.z], at: [c.pos.x - Math.sin(c.heading) * 2.4, c.pos.y + 0.8, c.pos.z - Math.cos(c.heading) * 2.4] };
    if (C.carRocket) { C.carRocket.on(c, true); await step(0.55); out.fuel = +C.carRocket.kg(c).toFixed(1); out.nose = +(c._lift || 0).toFixed(2); out.behind = p ? [hp0, Math.round(p.hp)] : null; setTimeout(() => C.carRocket.on(c, false), 4000); }
  }
  else if (scene === "hot") { const c = put("Bison Vista", -0.5, { owned: false, stolen: true }); job({ kind: "strip" }, c); const q = at(0.4, front - 14); let cop = (C.cityCops || []).find((k) => k && !k.dead && !k.inCar && k.pos); if (cop) { const was = cop.pos.clone(); cop.pos.set(q.x, Y(q.x, q.z), q.z); window.__csundo = () => cop.pos.copy(was); out.sees = H.sees(S, cop); await step(1.5); out.stopped = !!S.halt || !S.job; out.caught = S.seenT > 1; out.stars = C.game.wanted; out.heat = Math.round(C.game.heat || 0); } else out.sees = "no policeman about"; see([1.2, front - 17], 1.7, [0, -2], 1.2); await step(0.05); }
  else if (scene === "night") { const c = put("Bison Stampede", -0.5, { owned: false, stolen: true }); out.refused = !job({ kind: "strip" }, c); stand(2.4, 3); await step(7); out.door = +(S.door || 0).toFixed(2); see([2.6, front - 9], 1.6, [0.2, front], 1.1); await step(0.4); }
  else if (scene === "live") { const c = put("Bison Vista", -0.5); let t = 0, far = 0, path = 0, near = 99, inside = 0, last = null; const w0 = b.vendor && b.vendor.pos.clone(), off = () => (b.vendor && w0 ? Math.hypot(b.vendor.pos.x - w0.x, b.vendor.pos.z - w0.z) : 0); job({ kind: "strip", only: (p) => p.id === "door:FL" }, c); while (S.job && t < 90) { await step(0.5); t += 0.5; far = Math.max(far, off()); const m = b.vendor && b.vendor.pos; if (m && c.pos) { if (last) path += Math.hypot(m.x - last.x, m.z - last.z); last = m.clone(); const h = c.heading || 0, dx = m.x - c.pos.x, dz = m.z - c.pos.z, lx = Math.cos(h) * dx - Math.sin(h) * dz, lz = Math.sin(h) * dx + Math.cos(h) * dz; near = Math.min(near, Math.hypot(Math.max(0, Math.abs(lx) - 0.95), Math.max(0, Math.abs(lz) - 2.3))); if (Math.abs(lx) < 0.85 && Math.abs(lz) < 2.2) inside++; } } out.took = t; out.walked = +far.toFixed(1); out.path = +path.toFixed(1); out.nearestToCar = +near.toFixed(2); out.throughTheCar = inside; out.done = !S.job; out.off = !!(c._parts && c._parts.doors.FL === 3); await step(14); out.fromHisCounter = +off().toFixed(1); see([4.9, -5.6], 1.8, [0.8, 0.4], 0.9); await step(0.05); }
  else return bad("no such scene");
  return JSON.stringify(Object.assign(out, { man: man(), lift: +S.h.toFixed(2), onFloor: S.floor.length, car: S.car ? { parts: S.car._parts && { doors: S.car._parts.doors, gone: S.car._parts.gone, hood: S.car._parts.hood, motor: S.car._parts.motor }, price: H.sheet(S.car).whole } : null, gun: !!C.gunMount }));
})()
