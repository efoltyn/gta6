/* THE NIGHT, BY PLACE (core/lights.js cityNight, systems/nightsight.js,
   city/nighttorches.js, systems/playerflashlight.js).

     ba --preset city-night --before-ref 23a20de6a             Gang City
     ba --preset frontier-night --before-ref 23a20de6a         Frontier

   Every plate is the same spot, hour, moon and lens on both sides, chosen by
   the map both sides share (lots, roads, lamp posts), never by the new code:
     street     the middle of a lamp-lit downtown block
     alley      behind the buildings, the furthest point from any lamp in town
     highway    a road between towns, nothing for a hundred metres
     desert     open country, no moon; desert-moon the same under a full one
     torch      the same black spot, the Flashlight on, a man at 14 m
     phone      the same, only the phone's own light
     car        driving that highway, lamps on
     search     two officers looking for you with their torches
     rain       the torch in the rain
     out-1, out-8   one second and eight seconds after stepping out of a shop
   What to judge: the sky is darker than it was and the land darker than the
   sky; nothing past thirty metres in the black but shapes and far windows;
   your own body and the ground at your feet still there; the light really on
   the man and the road, not a decal on the floor; no grey wash anywhere. */
const S = (id, label, o) => Object.assign({ id, label, focus: label, day: 6 }, o);
const subjects = [
  S("street", "Downtown, midnight: pools with dark between them", { at: "street" }),
  S("alley", "An alley, midnight, no moon", { at: "alley" }),
  S("highway", "The highway between towns, midnight, no moon", { at: "highway" }),
  S("desert", "Open country, midnight, no moon", { at: "open" }),
  S("desert-moon", "The same spot under a full moon", { at: "open", day: 2 }),
  S("torch", "The same spot: your torch, and a man 14 m off", { at: "open", light: "torch", man: 14 }),
  S("phone", "The same spot: only the phone's light", { at: "open", light: "phone", man: 6 }),
  S("car", "Driving the highway, lamps on", { at: "highway", car: true }),
  S("search", "Two officers search the alley with torches", { at: "alley", cops: 2 }),
  S("out-1", "One second out of a lit shop", { at: "alley", from: "room", wait: 1 }),
  S("out-8", "Eight seconds out: the shapes have come up", { at: "alley", from: "room", wait: 8 }),
  S("rain", "The torch in the rain", { at: "highway", light: "torch", rain: true, man: 9 }),
];

async function stage(input) {
  const C = window.CBZ, T = window.THREE, s = input.subject;
  const wait = (n) => new Promise((r) => setTimeout(r, n));
  let M = window.__cityNight;
  if (!M) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false; C.CONFIG.GANG_PERSIST = false;
    for (let i = 0; i < 900 && !C.bootComplete; i++) await wait(200);
    if (C.game.state !== "playing") C.startRun();
    for (let i = 0; i < 600 && C.game.state !== "playing"; i++) await wait(200);
    if (!C.city || !C.city.arena) return { ok: false, err: "the city did not load" };
    window.requestAnimationFrame = () => 0;
    await wait(300);
    const A = C.city.arena, lots = (A.lots || []).filter((l) => l && l.building && !l.building.park), roads = A.roads || [];
    // every lamp head there is, from the placement both sides make
    const lamps = (A.streetProps || []).filter((p) => p && p.type === "lamp").map((p) => [p.x, p.z]).concat((A._townLampHeads || []).map((t) => [t.x, t.z]));
    const lampD = (x, z) => { let d = 1e9; for (const p of lamps) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); return d; };
    const inLot = (x, z, pad) => lots.some((l) => { const b = l.building; return Math.abs(x - (isFinite(b.ox) ? b.ox : l.cx)) < (b.w || 10) / 2 + pad && Math.abs(z - (isFinite(b.oz) ? b.oz : l.cz)) < (b.d || 10) / 2 + pad; });
    const dry = (x, z) => { const y = A.groundHeightAt ? A.groundHeightAt(x, z) : 0; return y > -0.2; };
    const c = lots.length ? { x: lots.reduce((q, l) => q + l.cx, 0) / lots.length, z: lots.reduce((q, l) => q + l.cz, 0) / lots.length } : A.center;
    const near = lots.slice().sort((a, b) => Math.hypot(a.cx - c.x, a.cz - c.z) - Math.hypot(b.cx - c.x, b.cz - c.z)).slice(0, 60);
    const lit = roads.filter((r) => r.len > 60 && lampD(r.x, r.z) < 16).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0] || roads[0];
    let alley = null, ad = 0;
    for (const l of near) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = l.cx + i * (l.w || 30) / 6, z = l.cz + j * (l.d || 30) / 6; if (inLot(x, z, 1.6)) continue;
      const d = lampD(x, z); if (d > ad) { ad = d; alley = { x, z, yaw: 0 }; }
    }
    const far = roads.filter((r) => r.len > 300 && lampD(r.x, r.z) > 100 && !r.elevated).sort((a, b) => b.len - a.len)[0] || roads.slice().sort((a, b) => lampD(b.x, b.z) - lampD(a.x, a.z))[0];
    let open = null, od = 0;
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = far.x + i * 45, z = far.z + j * 45; if (!dry(x, z) || inLot(x, z, 12)) continue; const d = Math.min(lampD(x, z), 400) - Math.hypot(i, j) * 6; if (d > od) { od = d; open = { x, z, yaw: far.vertical ? 0 : Math.PI / 2 }; } }
    const shop = near.map((l) => l.building).find((b) => b && b.door && b.door.nx != null) || near[0].building;
    M = window.__cityNight = { A, spots: { street: { x: lit.x, z: lit.z, yaw: lit.vertical ? 0 : Math.PI / 2 }, alley, highway: { x: far.x, z: far.z, yaw: far.vertical ? 0 : Math.PI / 2 }, open: open || { x: far.x + 60, z: far.z + 60, yaw: 0 } },
      room: { x: isFinite(shop.ox) ? shop.ox : near[0].cx, z: isFinite(shop.oz) ? shop.oz : near[0].cz }, cast: [] };
    const canvas = C.renderer.domElement;
    M.hide = () => { for (const el of document.body.children) if (el !== canvas && !el.contains(canvas)) el.style.visibility = "hidden"; };
  }
  const A = M.A, P = C.player, at = M.spots[s.at], g = C.game;
  const ground = (x, z) => (A.groundHeightAt ? A.groundHeightAt(x, z) : 0);
  const clock = () => { C.dayCount(s.day); C.dayPhase(0.75); };           // midnight, day 6 = no moon, day 2 = a full one
  const fx = Math.sin(at.yaw), fz = Math.cos(at.yaw);
  const step = (sec) => { for (let i = 0; i < sec * 30; i++) { P.hp = 100; P.dead = false; g.wanted = 0; clock(); try { C.stepSim(1 / 30); } catch (e) {} pose(); } };
  // the lens: behind and a little over the shoulder, looking down the way you face
  const lens = () => { const y = ground(P.pos.x, P.pos.z); C.camera.position.set(P.pos.x - fx * 5.2 - fz * 0.8, y + 2.25, P.pos.z - fz * 5.2 + fx * 0.8); C.camera.lookAt(P.pos.x + fx * 9, y + 1.0, P.pos.z + fz * 9); C.camera.updateMatrixWorld(true); };
  function pose() {
    if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = at.yaw;
    M.cast.forEach((k) => { k.p.pos.set(k.x, ground(k.x, k.z), k.z); k.p.group.rotation.y = k.yaw; k.p.group.visible = true; if (k.search) k.p.searchT = 5; });
    lens();
  }
  // whoever stood in the last plate goes home
  M.cast.forEach((k) => { k.p.pos.set(k.home.x, k.home.y, k.home.z); }); M.cast = [];
  if (P.driving && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} }
  if (s.rain && C.weatherDrive) C.weatherDrive({ rain: 0.8 }, 90);          // (last of the list: it takes half a minute to clear)
  if (s.from === "room") { P.pos.set(M.room.x, ground(M.room.x, M.room.z) + 0.2, M.room.z); step(6); }
  P.pos.set(at.x, ground(at.x, at.z) + 0.1, at.z);
  g.cityInv = g.cityInv || {}; if (s.light === "torch") g.cityInv.Flashlight = 1; else delete g.cityInv.Flashlight;
  if (C.cityHolster) { try { C.cityHolster(true); } catch (e) {} }
  if (C.playerFlashlight) C.playerFlashlight.set(false);
  const borrow = (list, n, d, o) => { const pick = (list || []).filter((p) => p && !p.dead && p.group && p.char && !M.cast.some((k) => k.p === p)).slice(0, n); pick.forEach((p, i) => { const off = (i - (n - 1) / 2) * 3.4; M.cast.push(Object.assign({ p, home: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, x: at.x + fx * d + fz * off, z: at.z + fz * d - fx * off, yaw: at.yaw + Math.PI }, o)); }); };
  if (s.man) borrow(C.cityPeds, 1, s.man);
  if (s.cops) borrow(C.cityCops, s.cops, 11, { search: true });
  let hero = null;
  if (s.car && C.cityAddParkedCar && C.cityEnterVehicle) {
    hero = M.car || (M.car = C.cityAddParkedCar(at.x, at.z, at.yaw, { modelName: "Bison Vista", color: 0x285aa8 }));
    try { C.cityEnterVehicle(hero); } catch (e) {}
  }
  clock();
  step(s.wait || 0.5);
  if (s.light && C.playerFlashlight) C.playerFlashlight.set(true);
  if (!s.wait) step(9);
  M.hide();
  const camera = C.camera; camera.aspect = input.width / input.height; camera.fov = 58; camera.updateProjectionMatrix(); pose();
  if (C.skySync) C.skySync();
  for (let i = 0; i < 3; i++) C.renderer.render(C.scene, camera);
  let mean = 0, black = 0, white = 0;
  try {
    const gl = C.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4) { const l = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722; mean += l; if (l < 6) black++; if (l > 235) white++; }
    mean /= W * H; black *= 100 / (W * H); white *= 100 / (W * H);
  } catch (e) {}
  const r = (v) => Math.round(v * 100) / 100, pin = C.lightPinAudit ? C.lightPinAudit() : null;
  return { ok: true, at: at, lit: C.lightAt ? C.lightAt(P.pos.x, P.pos.z, P.pos.y) : null, torches: C.nightTorches ? C.nightTorches.state() : null,
    metrics: { mean: r(mean), black: r(black), white: r(white), exposure: r(C.renderer.toneMappingExposure), spots: pin ? pin.spot.shaderOn + pin.spot.dummies : 0, points: pin ? pin.point.shaderOn + pin.point.dummies : 0, drawCalls: C.renderer.info.render.calls } };
}

export default {
  id: "city-night", title: "The night: dark where nothing burns", description: "The same spots, hours and lens, before and after.",
  beforeLabel: "BEFORE", afterLabel: "AFTER", viewport: { width: 1180, height: 664 }, readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG && CBZ.game",
  urlParams: { seed: 90210, mode: "city" }, stageTimeoutMs: 600000,
  metrics: {
    mean: { label: "Mean luminance", unit: "0-255" }, black: { label: "Pixels under 6", unit: "%" }, white: { label: "Pixels over 235", unit: "%" }, exposure: { label: "Lens" },
    spots: { label: "Spot lights in the shader" }, points: { label: "Point lights in the shader" }, drawCalls: { label: "Draw calls" },
  },
  subjects, stage,
};
