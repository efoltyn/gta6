/* tools/engine-bay-page.js — UNDER THE HOOD, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210 after PLAY. It stands a car on open ground by
   the player, does to it what the scene says, and holds the camera where a man
   beside its front corner would have his eyes. With scenes.mjs:

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/engine-bay-page.js --var __eb \
          --scenes i4,v8,ev,torn,hp30,night,bent,truck,rear,boot,fire,police,wreck,look

     window.__eb = "i4"      a four-cylinder saloon after a wall at 50 km/h, hood up
                   "v8"      the muscle car, the same
                   "v6"      the big SUV, the same
                   "ev"      the electric one, the same: no engine, orange cable
                   "police"  a cruiser, the same
                   "van"     the van, the same
                   "bent"    a knock at 25 km/h: the hood on its catch, a gap to look in by
                   "torn"    a wall at 115 km/h: the hood lies on the road, the bay is open
                   "hp30"    engine at 30 %, hood up: split radiator, oil, steam, a green pool
                   "hp5"     engine at 5 %: burnt out
                   "fire"    the same car alight
                   "night"   a hood up at midnight, by torchlight
                   "truck"   the tractor's hood tipped forward over its bumper
                   "rear"    the exotic's engine behind the seats, cover up
                   "boot"    the same car's front boot
                   "wreck"   burnt out by an explosion: hood gone, bay black
                   "look"    straight down into the V8, close                   */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__eb || "i4"), out = { scene };
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.round(s * 60)); else await new Promise((r) => setTimeout(r, s * 1000)); };
  // the world first: a scene asked for while the city is still being built photographs the loading bar
  const wait = async (f, s) => { for (let i = 0; i < s * 5 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return !!f(); };
  if (!await wait(() => C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena && C.carHoodPose, 240)) return JSON.stringify(Object.assign(out, { err: "the world never came up" }));
  const veil = () => [...document.querySelectorAll("div,section")].some((e) => /BUILDING THE WORLD/i.test(e.textContent || "") && e.offsetParent !== null && getComputedStyle(e).opacity !== "0" && e.children.length < 6);
  await wait(() => !veil(), 120); if (!window.__ebwarm) { window.__ebwarm = 1; await new Promise((r) => setTimeout(r, 4000)); }
  if (!window.__ebcam) { window.__ebcam = { on: null }; C.onAlways(9999, () => { const q = window.__ebcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); }
  if (window.__ebcar && C.cityScrapCar) { try { C.cityScrapCar(window.__ebcar); } catch (e) {} } window.__ebcar = null; window.__ebcam.on = null;
  const night = scene === "night"; if (C.dayPhase) C.dayPhase(night ? 0.75 : 0.22);
  C.game.wanted = 0; if (P.maxHp) P.hp = P.maxHp;
  // open ground: nothing solid within 7 m, dry, level
  const Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), solid = (x, z, r) => (C.colliders || []).some((c) => { const X = c.minX != null ? Math.max(c.minX - x, 0, x - c.maxX) : Math.abs(c.cx - x) - Math.max(c.hw, c.hd), Z = c.minZ != null ? Math.max(c.minZ - z, 0, z - c.maxZ) : Math.abs(c.cz - z) - Math.max(c.hw, c.hd); return Math.hypot(Math.max(0, X), Math.max(0, Z)) < r && !(c.y1 != null && c.y1 < Y(x, z) + 0.1); });
  // (a new spot every time: the last scene's hood, oil and smoke are not this one's)
  { const used = window.__ebused || (window.__ebused = []), home = window.__ebhome || (window.__ebhome = [P.pos.x, P.pos.z]), x0 = home[0], z0 = home[1]; let at = null;
    for (let r = 6; r < 260 && !at; r += 7) for (let i = 0; i < 14 && !at; i++) { const x = x0 + Math.cos(i / 14 * 6.283) * r, z = z0 + Math.sin(i / 14 * 6.283) * r, y = Y(x, z); if (C.cityWaterAt && C.cityWaterAt(x, z)) continue; if (Math.abs(Y(x + 4, z) - y) > 0.12 || Math.abs(Y(x, z + 4) - y) > 0.12 || Math.abs(Y(x - 4, z - 4) - y) > 0.12) continue; if (used.some((q) => Math.hypot(q[0] - x, q[1] - z) < 13)) continue; if (!solid(x, z, 7) && !(C.cityCars || []).some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < 8)) at = [x, z]; }
    window.__ebat = at || [x0 + 6, z0]; used.push(window.__ebat);
  }
  const [X, Z] = window.__ebat, H = 0.6, fx = Math.sin(H), fz = Math.cos(H), sx = Math.cos(H), sz = -Math.sin(H);
  P.pos.set(X - fx * 5, Y(X - fx * 5, Z - fz * 5), Z - fz * 5); await step(2);
  const NAME = { i4: "Bison Vista", v8: "Bison Stampede", v6: "Bison Frontier", ev: "Voltra Surge", van: "Bison Hauler", bent: "Bison Rampart", torn: "Bison Vista", hp30: "Bison Rampart", hp5: "Bison Vista", fire: "Bison Vista", night: "Bison Stampede", rear: "Falcone Rondine", boot: "Falcone Rondine", wreck: "Metro Cab", look: "Bison Stampede" };
  const o = {}; if (scene === "police") { const M = C.emergencyKit && C.emergencyKit.models; o.model = M && [].concat(M.interceptor)[0]; } else if (scene !== "truck") o.modelName = NAME[scene] || NAME.i4;
  let car = null;
  // nobody stands where it is put down (people go round a car that is there; they cannot go round one that lands on them)
  const clear = () => { for (const p of C.cityPeds || []) if (p.pos && !p.dead && !p.inCar && Math.hypot(p.pos.x - X, p.pos.z - Z) < (scene === "truck" ? 12 : 6.5)) { const a = Math.atan2(p.pos.x - X, p.pos.z - Z) || 1, r = scene === "truck" ? 14 : 9; p.pos.x = X + Math.sin(a) * r; p.pos.z = Z + Math.cos(a) * r; if (p.target) { p.target.x = X + Math.sin(a) * 30; p.target.z = Z + Math.cos(a) * 30; } } };
  clear();
  if (scene === "truck") { // its own tractor, off the same builder the yards use
    const v = C.cityBuildPlayerCarVisual("semi", 0x8c1f22), root = C.city.arena.root; v.position.set(X, Y(X, Z), Z); v.rotation.y = H; root.add(v);
    car = C.cityRegisterVehicle(v, { body: "semi", style: "semi", heading: H, persist: true, color: 0x8c1f22, model: { name: "Tractor", value: 90000, rarity: 0.4, body: "semi", s: 1 }, dims: v.userData.vehicleDims }); if (car) { car.ai = false; car._propParked = true; car._arenaRoot = root; }
  } else car = C.cityAddParkedCar(X, Z, H, o);
  if (!car) return JSON.stringify(Object.assign(out, { err: "no car" }));
  window.__ebcar = car; if (C.cityWakeCar) C.cityWakeCar(car); await step(0.5);
  const h = car.heading || 0, Fx = Math.sin(h), Fz = Math.cos(h), Sx = Math.cos(h), Sz = -Math.sin(h), L = (car.dims && car.dims.length) || (car.group.userData.vehicleDims || {}).length || 4.6, yG = car.pos.y || Y(car.pos.x, car.pos.z);
  const pt = (s, y, f) => [car.pos.x + Sx * s + Fx * f, yG + y, car.pos.z + Sz * s + Fz * f];
  const wall = (v) => { const q = pt(0.25, 0.62, L / 2); car.vx = Fx * v; car.vz = Fz * v; C.cityCarImpact(car, { x: q[0], y: q[1], z: q[2] }, { x: -Fx, y: 0, z: -Fz }, v); car.vx = car.vz = car.v = 0; };
  // the picture is taken from here: 1.7 m up, at the front corner
  const S = C.carHoodSpec(car, scene === "rear" ? "rear" : "front"), zm = S ? (S.z0 + S.z1) / 2 : L / 2 - 0.8, hy = S ? S.y : 0.9;
  window.__ebcam.on = scene === "rear" ? { eye: pt(1.5, 1.72, -L / 2 - 1.05), at: pt(0, hy - 0.15, zm + 0.1) } : scene === "truck" ? { eye: pt(2.7, 1.9, L / 2 - 0.9), at: pt(0, 1.35, zm - 0.4) } : scene === "look" ? { eye: pt(0.45, hy + 0.95, L / 2 + 0.05), at: pt(0, hy - 0.3, zm - 0.05) }
    : scene === "torn" ? { eye: pt(2.3, 1.72, L / 2 + 2.6), at: pt(-0.6, 0.55, L / 2 - 1.0) } : scene === "wreck" ? { eye: pt(2.0, 1.72, L / 2 + 1.7), at: pt(0, 0.7, zm) } : { eye: pt(1.45, 1.72, L / 2 + 0.95), at: pt(0, hy - 0.12, zm) };
  await step(0.4);
  if (/^(i4|v8|v6|ev|police|van)$/.test(scene)) { wall(14); car.engineHp = 88; }
  else if (scene === "bent") { wall(6.5); car.engineHp = 92; }
  else if (scene === "torn") { wall(32); car.engineHp = 58; await step(3.5); const K = car._engLeak; if (K && K.pool) K.pool.r = K.pool.max * 0.6; }
  else if (scene === "hp30") { wall(14); car.engineHp = 30; await step(6); clear(); await step(4); const K = car._engLeak; if (K && K.pool) K.pool.r = K.pool.max * 0.85; await step(0.6); }
  else if (scene === "hp5") { car.engineHp = 5; C.carHoodPose(car, 1); }
  else if (scene === "fire") { wall(14); C.cityCarIgnite(car, false, { fuse: 60, fuseOnly: true, burnsOut: true }); await step(2.5); }
  else if (scene === "night") { wall(14); car.engineHp = 88; const T = C.playerFlashlight; P.pos.set(...pt(1.7, 0, L / 2 + 1.6)); if (T && T.set) T.set(true); const y = Math.atan2(car.pos.x - P.pos.x, car.pos.z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = 0.42; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; out.torch = T ? [T.owned && T.owned(), T.on && T.on(), T.kind && T.kind()] : null; C.dayPhase(0.75); }
  else if (scene === "wreck") { C.cityDamageCar(car, 200, { direct: true, blast: true }); await step(6); }
  else C.carHoodPose(car, 1, scene === "rear" ? "rear" : "front");
  clear(); await step(2.6);
  const E = C.carEngine(car); let meshes = 0, tris = 0; car.group.traverse((m) => { if (m.isMesh && m.userData.engineBay) { meshes++; tris += m.geometry.attributes.position.count / 3; } });
  Object.assign(out, { car: car.model && car.model.name, state: C.carHoodState(car), engine: { hp: E.hp, stage: E.stage, kind: E.kind, leak: E.leak }, hood: S, bayAndLid: [meshes, Math.round(tris)], audit: C.engineBay.audit(), at: [Math.round(car.pos.x), Math.round(car.pos.z)], errors: window.__speed && __speed.errs });
  return JSON.stringify(out);
})()
