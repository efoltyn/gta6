/* tools/crash-page.js — CRASHES IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210 after PLAY. It takes open ground near the
   player, drives one car into another or into a block it sets down for the
   purpose (and takes away again), waits until it is over and holds the camera
   where a man on the pavement would stand. With scenes.mjs:

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/crash-page.js --var __cr \
          --scenes wall20,wall35,wall56,pole,corner,tbone,truck,rear,roof,side,police,lamp,dark,oil,fire,thrown,out,hit

     window.__cr = "wall20"   a saloon at 20 mph into a wall: nose gone a foot, bumper hanging, hood on its catch
                   "wall35"   the same at 35: hood up, bumper off, screen crazed, steam
                   "wall56"   the same at 56: the end of the car
                   "pole"     a pole in the middle of the nose at 28 mph, still wrapped round it
                   "corner"   the left front corner on a pole at 38 mph: the wheel is off
                   "tbone"    a pickup into the side of a saloon at 40 mph: doors hang, that side's glass gone
                   "truck"    27 tonnes at 31 mph into the back of a hatchback
                   "rear"     a pickup into the back of a muscle car at 47 mph
                   "roof"     an SUV thrown sideways over soft ground: on its side or its roof
                   "side"     a van, the same
                   "police"   a cruiser nose to nose with a saloon
                   "lamp"     midnight, one headlamp smashed, the other lighting its side of the road
                   "dark"     midnight, both smashed
                   "oil"      a holed sump and the slick it left, and the car that found it
                   "fire"     a trail of petrol burning to the car that laid it
                   "thrown"   no belts, 36 mph into a wall, two seconds later
                   "out"      an SUV on its side, the people climbing out of it
                   "hit"      the tenth of a second of a 40 mph crash (the picture is taken in it)

   For tools/crash-film.mjs (window.__crfilm: set up and let go, the tool steps it):
                   "film-truck"  a hatchback crossing in front of 27 tonnes at 60 km/h
                   "film-pole"   a saloon into a pole at 80 km/h
                   "film-roll"   an SUV sliding broadside into a kerb at 68 km/h
                   "film-lamp"   midnight: the left of the nose on a post, one lamp left
                   "film-petrol" running on two rims, rammed from behind: petrol meets the sparks
                   "film-nobelt" two people without belts, a concrete barrier, 58 km/h      */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cr || "wall35"), out = { scene };
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.max(1, Math.round(s * 60))); else await new Promise((r) => setTimeout(r, s * 1000)); };
  const wait = async (f, s) => { for (let i = 0; i < s * 5 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return !!f(); };
  if (!await wait(() => C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena && C.crashPhys, 240)) return JSON.stringify(Object.assign(out, { err: "the world never came up" }));
  const veil = () => [...document.querySelectorAll("div,section")].some((e) => /BUILDING THE WORLD/i.test(e.textContent || "") && e.offsetParent !== null && getComputedStyle(e).opacity !== "0" && e.children.length < 6);
  await wait(() => !veil(), 120); if (!window.__crwarm) { window.__crwarm = 1; await new Promise((r) => setTimeout(r, 4000)); }
  if (!window.__crcam) { window.__crcam = { on: null }; C.onAlways(9999, () => { const q = window.__crcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); }
  // the last scene goes
  for (const c of window.__crcars || []) if (C.cityScrapCar) { try { C.cityScrapCar(c); } catch (e) {} } window.__crcars = []; window.__crcam.on = null; if (C.fuelHazards) C.fuelHazards.clearFx();
  if (window.__crwall) { const w = window.__crwall, L = C.colliders || []; w.mesh.parent && w.mesh.parent.remove(w.mesh); const i = L.indexOf(w.col); if (i >= 0) L.splice(i, 1); if (C.markCollidersDirty) C.markCollidersDirty(); window.__crwall = null; }
  if (window.__crundo) { window.__crundo(); window.__crundo = null; }
  const dark = /^(lamp|dark|film-lamp)$/.test(scene), long = /^film-(truck|petrol|roll)$/.test(scene); if (C.dayPhase) C.dayPhase(dark ? 0.75 : 0.22); C.game.wanted = 0; if (P.maxHp) P.hp = P.maxHp;
  // open, dry, level ground, 14 m of it, a new spot every time
  const Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), near = [], solid = (x, z, r) => (C.queryCollidersNear ? C.queryCollidersNear(x, z, r, near) || near : C.colliders || []).some((c) => { const X = c.minX != null ? Math.max(c.minX - x, 0, x - c.maxX) : Math.abs(c.cx - x) - Math.max(c.hw, c.hd), Z = c.minZ != null ? Math.max(c.minZ - z, 0, z - c.maxZ) : Math.abs(c.cz - z) - Math.max(c.hw, c.hd); return Math.max(X, 0) ** 2 + Math.max(Z, 0) ** 2 < r * r && !(c.y0 > 3); });
  // (and inside the city proper: past its edge the game holds traffic back, and a sliding car with it)
  const inCity = (x, z) => { const A = C.city.arena, q = { x, y: y1(x, z), z }; if (A.clampToCity) A.clampToCity(q, 2.6); return Math.hypot(q.x - x, q.z - z) < 0.01; }, y1 = Y;
  const used = window.__crused || (window.__crused = []), home = window.__crhome || (window.__crhome = [P.pos.x, P.pos.z]); let at = null;
  for (let r = 14; r < 420 && !at; r += 9) for (let i = 0; i < 18 && !at; i++) { const x = home[0] + Math.cos(i / 18 * 6.283) * r, z = home[1] + Math.sin(i / 18 * 6.283) * r, y = Y(x, z); if (C.cityWaterAt && C.cityWaterAt(x, z)) continue; if (![[0, 0], [0, 20], [0, -20], [8, 0], [-8, 0]].every((d) => inCity(x + d[0], z + d[1]))) continue; if ([[9, 0], [-9, 0], [0, 9], [0, -9]].some((d) => Math.abs(Y(x + d[0], z + d[1]) - y) > 0.25)) continue; if (used.some((q) => Math.hypot(q[0] - x, q[1] - z) < 26) || solid(x, z, 13) || (long && (solid(x, z + 17, 9) || Math.abs(Y(x, z + 20) - y) > 0.4 || (C.cityCars || []).some((c) => c.pos && Math.hypot(c.pos.x - x, c.pos.z - z - 17) < 10))) || (C.cityCars || []).some((c) => c.pos && Math.hypot(c.pos.x - x, c.pos.z - z) < 13)) continue; at = [x, z]; }
  if (!at) return JSON.stringify(Object.assign(out, { err: "no open ground" })); used.push(at); const [X, Z] = at, y0 = Y(X, Z);
  P.pos.set(X + 9, y0, Z + 11); await step(1.5);
  for (const p of C.cityPeds || []) if (p.pos && !p.dead && !p.inCar && Math.hypot(p.pos.x - X, p.pos.z - Z) < 16) { const a = Math.atan2(p.pos.x - X, p.pos.z - Z); p.pos.x = X + Math.sin(a) * 19; p.pos.z = Z + Math.cos(a) * 19; }
  const put = (name, x, z, h, full) => { const c = full ? C.cityMakeCar(X + x, Z + z, h, false, C.cityEcon.CARS.find((m) => m.name === name), 0.3) : C.cityAddParkedCar(X + x, Z + z, h, typeof name === "string" ? { modelName: name } : { model: name }); if (c) { window.__crcars.push(c); if (C.cityWakeCar) C.cityWakeCar(c); c.ai = false; c.heading = h; c._propParked = !full; c.abandoned = !!full; } return c; };
  const go = (c, vx, vz) => { c.vx = vx; c.vz = vz; c.v = Math.hypot(vx, vz); c._runaway = true; c.wreckT = 9; };
  // a concrete block to hit: drawn, solid, and gone with the scene
  const block = (x, z, w, d, h) => { const T = window.THREE, m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 })); m.position.set(X + x, y0 + h / 2, Z + z); m.castShadow = m.receiveShadow = true; C.city.arena.root.add(m); const col = { minX: X + x - w / 2, maxX: X + x + w / 2, minZ: Z + z - d / 2, maxZ: Z + z + d / 2, y0: y0, y1: y0 + h }; C.colliders.push(col); if (C.markCollidersDirty) C.markCollidersDirty(); window.__crwall = { mesh: m, col }; };
  const cam = (ex, ey, ez, ax, ay, az) => { window.__crcam.on = { eye: [X + ex, y0 + ey, Z + ez], at: [X + ax, y0 + ay, Z + az] }; };
  const crook = (c) => { const h0 = C.hash01; C.hash01 = (x, z, s) => (s >= 960 && s < 1100 ? 0.99 : s >= 601 && s < 640 ? 0.15 : h0 ? h0(x, z, s) : 0.5); return () => { C.hash01 = h0; }; };
  let a, b, T = 2.2; const V = "Bison Vista";
  if (/^wall/.test(scene)) { block(0, 3.6, 6, 0.8, 2.4); a = put(scene === "wall35" ? "Bison Rampart" : V, 0, -3, 0); go(a, 0, +scene.slice(4) * 0.447); cam(3.3, 1.7, 3.0, 0, 0.7, 1.2); if (scene === "wall56") T = 3; }
  else if (scene === "pole") { block(0, 3.2, 0.28, 0.28, 3.6); a = put(V, 0, -3, 0); go(a, 0, 12.5); cam(2.6, 1.8, 4.2, 0, 0.7, 1.2); }
  else if (scene === "corner") { block(0.7, 3.2, 0.3, 0.3, 3.2); a = put(V, 0, -3, 0); go(a, 0, 17); cam(4.4, 1.7, 4.0, 0.6, 0.5, 1.2); }
  else if (scene === "tbone") { a = put(V, 0, 0, Math.PI / 2); b = put("Bison Rampart", -0.4, -7.5, 0); go(b, 0, 18); cam(5.5, 1.9, -3.5, 0.2, 0.7, 1.5); T = 3; }
  else if (scene === "truck") { b = put("Kotori Pip", 0, 0, 0); const v = C.cityBuildPlayerCarVisual("semi", 0x8c1f22); v.position.set(X, y0, Z - 10.5); C.city.arena.root.add(v); a = C.cityRegisterVehicle(v, { body: "semi", style: "semi", heading: 0, persist: true, color: 0x8c1f22, model: { name: "Tractor", value: 90000, rarity: 0.4, body: "semi", s: 1 }, dims: v.userData.vehicleDims }); a.ai = false; a._propParked = true; window.__crcars.push(a); go(a, 0, 14); T = 1.1; }
  else if (scene === "rear") { a = put("Bison Stampede", 0, 0, 0); b = put("Bison Rampart", 0.4, -7.5, 0); go(b, 0, 21); T = 2.6; }
  else if (scene === "roof" || scene === "side" || scene === "out") { const g0 = C.cityBiomeAt; C.cityBiomeAt = () => "farmland"; a = put(scene === "side" ? "Bison Hauler" : "Bison Frontier", -6, 0, 0, scene === "out"); a.road = null; go(a, scene === "side" ? 13 : 11, 0); await step(4.5); C.cityBiomeAt = g0; T = scene === "out" ? 2.6 : 0.5; }
  else if (scene === "police") { const M = C.emergencyKit && C.emergencyKit.models; a = put(M && [].concat(M.interceptor)[0], 0, -4, 0); b = put(V, 0.4, 5.5, Math.PI); go(a, 0, 13); go(b, 0, -12); T = 2.6; }
  else if (/^(lamp|dark)$/.test(scene)) { block(scene === "lamp" ? -1.9 : 0, 3.6, scene === "lamp" ? 3 : 6, 0.6, 1.6); a = put(V, 0, -3, 0); go(a, 0, 9); await step(1.2); const w = window.__crwall; w.mesh.position.y = -50; w.col.minX = w.col.maxX = 1e6; a._propParked = false; a.abandoned = false; a.ai = true; a.road = null; a.pos.z -= 3; await step(0.6); a.ai = true; cam(3.4, 2.4, -7.5, 0.4, 0.2, 7); T = 0.6; }
  else if (scene === "oil") { block(0, -3.4, 5, 0.6, 2); a = put(V, 0, -8.5, 0); go(a, 0, 14); await step(1); const w = window.__crwall; w.mesh.position.y = -50; w.col.minX = w.col.maxX = 1e6; for (let i = 0; i < 4; i++) { const p = C.fuelHazards.spawnOilPuddle(X, Z - 1 + i * 1.6, { radius: 1.1, startR: 1.1 }); if (p) p.slick = "oil"; } b = put("Bison Rampart", 0.2, -1.5, 0); a.pos.x -= 5; b.ai = true; b.v = b.vz = 13; b.road = null; C.cityCarLoose(b, 1.5, 0.5); b.vx = 0; b.vz = 13; cam(6.2, 2.2, 6, 0, 0.3, 2.5); T = 1.6; }
  else if (scene === "fire") { a = put(V, 0, -9, 0); b = put("Bison Rampart", 0, -14.8, 0); go(b, 0, 21); await step(0.5); a._runaway = true; await step(3.5); const L = C.fuelHazards.puddles.filter((p) => p.slick === "fuel"); out.puddles = L.length; if (L.length) C.fuelHazards.igniteAt(L[0].x, L[0].z, 0.6); T = 1.5; }
  else if (scene === "thrown") { const undo = crook(); block(0, 3.6, 7, 0.8, 1.3); a = put(V, 0, -3, 0, true); a.abandoned = false; await step(0.2); go(a, 0, 16); await step(0.7); undo(); cam(5.2, 1.8, 6.5, 0, 0.6, 3.2); T = 1.5; }
  else if (scene === "film-truck") { a = put("Kotori Pip", 0, 0, Math.PI / 2, true); const v = C.cityBuildPlayerCarVisual("semi", 0x8c1f22); v.position.set(X - 0.3, y0, Z - 14); C.city.arena.root.add(v); b = C.cityRegisterVehicle(v, { body: "semi", style: "semi", heading: 0, persist: true, color: 0x8c1f22, model: { name: "Tractor", value: 90000, rarity: 0.4, body: "semi", s: 1 }, dims: v.userData.vehicleDims }); b.ai = false; b._propParked = true; window.__crcars.push(b); a.pos.x = X - 1.6; go(a, 3, 0); go(b, 0, 18); b._runaway = false; /* its brakes are on: 60 km/h where they meet */ cam(9, 2.2, 5.5, 0, 0.9, 1); }
  else if (scene === "film-pole") { block(0.1, 3.6, 0.28, 0.28, 4); a = put(V, 0, -6, 0, true); go(a, 0, 22.2); cam(4.6, 1.8, 5.4, 0, 0.7, 1); }
  else if (scene === "film-roll") { block(0, 1.5, 9, 0.4, 0.32); a = put("Bison Frontier", 0, -12, 1.25, true); go(a, 0, 19); cam(8.5, 2.3, 7.5, 0, 0.9, 0); }
  else if (scene === "film-lamp") { block(1.7, 3.6, 2.2, 0.6, 1.4); a = put(V, 0, -6, 0, true); a.abandoned = false; a.ai = true; a.road = null; go(a, 0, 9.5); cam(-3.6, 3.0, -11.5, 0.6, 0, 7); }
  else if (scene === "film-petrol") { a = put(V, 0, -9, 0, true); b = put("Bison Rampart", 0.5, -18, 0, true); for (const c of [a, b]) { c.abandoned = false; c.ai = true; c.road = null; } a._flats = 12; go(a, 0, 6); go(b, 0, 27); cam(8, 2.4, 6, 0, 0.6, -4); }
  else if (scene === "film-nobelt") { window.__crundo = crook(); block(0, 3.6, 7, 0.55, 0.92); a = put(V, 0, -6, 0, true); a.abandoned = false; await step(0.4); go(a, 0, 16); cam(6.4, 1.9, 6.8, 0, 0.6, 3.6); }
  else if (scene === "hit") { block(0, 3.6, 6, 0.8, 2.4); a = put(V, 0, -3, 0); cam(3.8, 1.6, 3.2, 0, 0.7, 1.4); go(a, 0, 18); T = 0.32; }
  if (!a) return JSON.stringify(Object.assign(out, { err: "no car" }));
  if (!window.__crcam.on) cam(6, 2, 6, 0, 0.6, 0);
  // the tool films it: it steps the world, and turns the camera after the car
  if (window.__crfilm) { window.__crrun = { a, b, X, Z, y0, still: /lamp|nobelt/.test(scene), side: scene === "film-truck", J: null }; }
  else
  await step(T);
  // a crash that travelled: stand by where it ended
  if (/^(truck|rear|roof|side|out|fire|police|tbone)$/.test(scene)) { const f = scene === "truck" ? b : a, h = f.heading || 0, e = scene === "rear" || scene === "truck" ? -1 : 1, r = scene === "fire" ? 1.5 : 1, x = f.pos.x + (Math.cos(h) * 3.4 + Math.sin(h) * 4.2 * e) * r, z = f.pos.z + (-Math.sin(h) * 3.4 + Math.cos(h) * 4.2 * e) * r; window.__crcam.on = { eye: [x, y0 + 1.75, z], at: [f.pos.x, y0 + 0.65, f.pos.z] }; await step(0.25); }
  const J = (c) => (c ? { name: c.model && c.model.name, kg: Math.round(C.carKg(c)), motor: Math.round(c.engineHp == null ? 100 : c.engineHp), at: [+(c.pos.x - X).toFixed(1), +(c.pos.z - Z).toFixed(1)], turned: Math.round(c.heading * 57.3), crash: c._crash && { front: +c._crash.front.toFixed(2), rear: +c._crash.rear.toFixed(2), left: +c._crash.left.toFixed(2), right: +c._crash.right.toFixed(2), pole: +c._crash.postD.toFixed(2), rolled: Math.round(c._crash.a * 57.3) }, parts: c._parts, drive: C.carDrive(c), hood: C.carHoodState(c), people: c.occ && c.occ.seats.map((q) => q.slot + (q.gone ? " out" : q.ped ? (q.ped.dead ? " dead" : " " + Math.round(q.ped.hp)) : "")), lamps: c._lampsOn } : null);
  if (window.__crrun) window.__crrun.J = () => ({ a: J(a), b: J(b), petrol: C.fuelHazards ? C.fuelHazards.puddles.filter((p) => p.slick === "fuel").length : 0, burning: !!a._onFire, fire: a._fluid && a._fluid.fire });
  return JSON.stringify(Object.assign(out, { a: J(a), b: J(b), spot: at.map(Math.round), errors: window.__speed && __speed.errs }));
})()
