/* THE NIGHT, BY PLACE (core/lights.js cityNight, systems/nightsight.js,
   city/nighttorches.js, systems/playerflashlight.js).

     ba --preset city-night --before-ref 23a20de6a             Gang City
     ba --preset frontier-night --before-ref 23a20de6a         Frontier

   Every plate is the same spot, hour, moon and lens on both sides, chosen by
   the map both sides share (lots, roads, lamp posts), never by the new code.
   Where your own light is on, the lens is the GAME'S OWN camera (the torch is
   first person, the phone and the car third): a light is aimed by it.
     street       a lamp-lit downtown block
     alley        a passage between buildings, no lamp
     highway      a road between towns
     desert       open sand by the last building before the empty country
     desert-moon  the same under a full moon, half past nine: shadows, the
                  ground pale, the road far off
     torch        there, the Flashlight on, a man at 14 m: a white-hot middle,
                  a wide spill, the ground bright on the way to him
     shadow       the torch on a man 4 m off with a wall behind him: his shape
                  on it, bigger than he is
     phone        only the phone's own light, a man at 5 m
     car, driver  a country road with verges, lamps on (from beside the car,
                  and from the driver's height): the road lit for 40 to
                  60 m, paint and signs flaring, the verges and a man at the
                  roadside in the light
     search       two officers come up a passage at you with torches: glare,
                  their beams on the walls and the ground, your shadow
     out-1, out-8 one second (black) and eight seconds out of a lit shop
     rain         the torch in the rain: streaks alight in the beam only
     rain-street  the lamp-lit block, wet: each lamp, window and signal a long
                  streak in the road, sharp in the puddles
   What to judge: the land darker than the sky, nothing past thirty metres in
   the black but shapes and far windows, your own body and the ground at your
   feet still there after some seconds; no grey wash anywhere; and a light that
   really changes the picture. */
const S = (id, label, o) => Object.assign({ id, label, focus: label, day: 6, hour: 0 }, o);
const subjects = [
  S("street", "Downtown, midnight: pools with dark between them", { at: "street" }),
  S("alley", "A passage between buildings, midnight, no moon", { at: "alley" }),
  S("highway", "The road between towns, midnight, no moon", { at: "highway" }),
  S("desert", "Open sand, midnight, no moon", { at: "open" }),
  S("desert-moon", "The same spot under a full moon, 21:30", { at: "open", day: 2, hour: 21.5 }),
  S("torch", "The same spot: your torch, and a man 14 m off", { at: "open", light: "torch", man: 14 }),
  S("shadow", "A torch on a man with a wall behind him", { at: "wall", light: "torch", man: 4 }),
  S("phone", "Only the phone's light", { at: "open", light: "phone", man: 5 }),
  S("search", "Two officers come up the passage with torches", { at: "alley", cops: 2 }),
  S("out-1", "One second out of a lit shop", { at: "alley", from: "room", wait: 1 }),
  S("out-8", "Eight seconds out: the shapes have come up", { at: "alley", from: "room", wait: 8 }),
  S("car", "Driving a country road, lamps on", { at: "lane", car: true, lens: "low", man: 24, side: 6.5 }),
  S("driver", "The same road from the driver's height", { at: "lane", car: true, lens: "driver", man: 24, side: 5 }),
  S("rain", "The torch in the rain", { at: "alley", light: "torch", rain: true, man: 9 }),
  S("rain-street", "Downtown in the rain: the lamps and windows lie in the road", { at: "street", rain: true }),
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
    const post = (A.streetProps || []).filter((p) => p && p.type === "lamp"), postD = (x, z) => { let d = 1e9; for (const p of post) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
    const gx = A.xLines && A.xLines.length ? A.xLines[A.xLines.length >> 1] : c.x, gz = A.zLines && A.zLines.length ? A.zLines[A.zLines.length >> 1] : c.z;
    const lit = roads.filter((r) => r.grid && r.len > 60 && postD(r.x + (r.vertical ? 0 : r.len * 0.2), r.z + (r.vertical ? r.len * 0.2 : 0)) < 16).sort((a, b) => Math.hypot(a.x - gx, a.z - gz) - Math.hypot(b.x - gx, b.z - gz))[0] || roads.filter((r) => r.len > 60 && lampD(r.x, r.z) < 16 && near.some((l) => Math.hypot(l.cx - r.x, l.cz - r.z) < 45 && l.building.shop)).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0] || roads[0];
    // the passage: walls both sides, long, as far from a lamp as the town has
    let alley = null, ad = -1;
    const gap = C.alleyGapAt || (() => ({ w: 99, ax: 99, az: 99, inside: false }));
    for (const l of near) for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const x = l.cx + i * (l.w || 30) / 14, z = l.cz + j * (l.d || 30) / 14, q = gap(x, z);
      if (q.inside || q.w < 3.2 || q.w > 9 || inLot(x, z, 1.2)) continue;
      const alongZ = q.ax <= q.az; let run = 0;
      for (const k of [-16, -12, -8, -4, 4, 8, 12, 16]) { const g2 = gap(x + (alongZ ? 0 : k), z + (alongZ ? k : 0)); if (!g2.inside && g2.w < 11) run++; }
      const d = Math.min(lampD(x, z), 40) + run * 6; if (run >= 5 && d > ad) { ad = d; alley = { x, z, yaw: alongZ ? 0 : Math.PI / 2 }; }
    }
    if (!alley) for (const l of near) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = l.cx + i * (l.w || 30) / 6, z = l.cz + j * (l.d || 30) / 6; if (inLot(x, z, 1.6)) continue;
      const d = lampD(x, z); if (d > ad) { ad = d; alley = { x, z, yaw: 0 }; }
    }
    const H = (x, z) => (A.groundHeightAt ? A.groundHeightAt(x, z) : 0);
    // a road with verges: level ground both sides of it, not a cutting, not a bank
    const verge = (r) => { let w = 0; for (const t of [-0.25, 0, 0.25]) for (const o of [-22, -14, 14, 22]) { const x = r.vertical ? r.x + o : r.x + t * r.len, z = r.vertical ? r.z + t * r.len : r.z + o, cx = r.vertical ? r.x : x, cz = r.vertical ? z : r.z; w = Math.max(w, Math.abs(H(x, z) - H(cx, cz))); } return w; };
    const open0 = roads.filter((r) => r.len > 220 && !r.elevated && !r.track && lampD(r.x, r.z) > 60 && !inLot(r.x, r.z, 10));
    const flat = open0.map((r) => ({ r, v: verge(r) })).filter((q) => q.v < 2.5 && dry(q.r.x, q.r.z));
    const far = (flat.sort((a, b) => b.r.len - a.r.len)[0] || {}).r || open0[0] || roads[0];
    const spine = roads.filter((r) => r.owner === "desert" && !r.track && !r.lane && r.len > 200)[0];
    const lane = spine || (flat.filter((q) => q.r.rural || q.r.w < 14).sort((a, b) => a.v - b.v)[0] || {}).r || far;
    const mid = (r, t) => ({ x: r.vertical ? r.x : r.x + (t || 0) * r.len, z: r.vertical ? r.z + (t || 0) * r.len : r.z, yaw: r.vertical ? 0 : Math.PI / 2 });
    // the stretch of it furthest from a lamp, in the lane, off the centre line
    const best = (r) => { let b = null, d = -1; for (let t = -0.42; t <= 0.42; t += 0.04) { const q = mid(r, t), e = Math.min(lampD(q.x, q.z), 160) + (inLot(q.x, q.z, 8) ? -200 : 0); if (e > d) { d = e; b = q; } } if (r.vertical) b.x -= 1.9; else b.z += 1.9; return b; };
    // open sand: near a building of the desert, looking past it
    const sandy = lots.concat(A.shopLots || []).filter((l) => l && l.building && /salt|dune|desert|mesa/i.test((l.building.name || "") + (l.name || "")));
    let open = null;
    for (const l of sandy) for (let k = 0; k < 16 && !open; k++) {
      const a = k * Math.PI / 8, x = l.cx + Math.sin(a) * 38, z = l.cz + Math.cos(a) * 38;
      if (inLot(x, z, 6) || !dry(x, z) || lampD(x, z) < 45 || roads.some((r) => (r.vertical ? Math.abs(x - r.x) < (r.w || 12) / 2 + 3 && Math.abs(z - r.z) < r.len / 2 : Math.abs(z - r.z) < (r.w || 12) / 2 + 3 && Math.abs(x - r.x) < r.len / 2))) continue;
      open = { x, z, yaw: Math.atan2(l.cx - x, l.cz - z) + 0.35 };
    }
    // Frontier's own country, off its survey (src/frontier/world.js F.routes)
    if (C.frontier) { open = { x: 1985, z: -770, yaw: 1.2 }; }
    if (!open) open = { x: far.x + (far.vertical ? 40 : 0), z: far.z + (far.vertical ? 0 : 40), yaw: 0.4 };
    // a blank wall ten metres off, in the dark
    let wall = null, wd = -1;
    for (const l of near) { const b = l.building, ox = isFinite(b.ox) ? b.ox : l.cx, oz = isFinite(b.oz) ? b.oz : l.cz; for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = (nx ? (b.w || 10) : (b.d || 10)) / 2 + 9, x = ox + nx * r, z = oz + nz * r; if (inLot(x, z, 1) || inLot(x - nx * 4.5, z - nz * 4.5, 0.5)) continue; const d = lampD(x, z); if (d > wd) { wd = d; wall = { x, z, yaw: Math.atan2(-nx, -nz) }; } } }
    const shop = near.map((l) => l.building).find((b) => b && b.door && b.door.nx != null) || near[0].building;
    M = window.__cityNight = { A, spots: { street: { x: lit.x + (lit.vertical ? 0 : lit.len * 0.2), z: lit.z + (lit.vertical ? lit.len * 0.2 : 0), yaw: lit.vertical ? 0 : Math.PI / 2 }, alley, wall: wall || alley, highway: mid(far), lane: C.frontier ? { x: 900, z: -700 - 3.6, yaw: Math.PI / 2 } : best(lane), open },
      room: { x: isFinite(shop.ox) ? shop.ox : near[0].cx, z: isFinite(shop.oz) ? shop.oz : near[0].cz }, cast: [] };
    const canvas = C.renderer.domElement;
    M.hide = () => { for (const el of document.body.children) if (el !== canvas && !el.contains(canvas)) el.style.visibility = "hidden"; };
  }
  const A = M.A, P = C.player, at = M.spots[s.at], g = C.game;
  const ground = (x, z) => (A.groundHeightAt ? A.groundHeightAt(x, z) : 0);
  const clock = () => { C.dayCount(s.day); C.dayPhase((((s.hour - 6) / 24) % 1 + 1) % 1); };           // day 6 = no moon, day 2 = a full one
  const own = !!(s.light) || s.lens === "driver";                // the game's own lens: it is what aims the light; the driver's is the seat's
  const fx = Math.sin(at.yaw), fz = Math.cos(at.yaw);
  const step = (sec) => { for (let i = 0; i < sec * 30; i++) { P.hp = 100; P.dead = false; g.wanted = 0; clock(); try { C.stepSim(1 / 30); } catch (e) {} pose(); } };
  // the lens: behind and a little over the shoulder, looking down the way you face
  const lens = () => { if (own) return;
    if (s.lens) {
      const y = ground(P.pos.x, P.pos.z), k = [-6.4, 2.9, 1.55, 14, 0.7];      // ahead, to the left, up; looks at (ahead, height)
      C.camera.position.set(P.pos.x + fx * k[0] + fz * k[1], y + k[2], P.pos.z + fz * k[0] - fx * k[1]);
      C.camera.lookAt(P.pos.x + fx * k[3], y + k[4], P.pos.z + fz * k[3]); C.camera.updateMatrixWorld(true); return;
    }
    const y = ground(P.pos.x, P.pos.z); C.camera.position.set(P.pos.x - fx * 5.2 - fz * 0.8, y + 2.25, P.pos.z - fz * 5.2 + fx * 0.8); C.camera.lookAt(P.pos.x + fx * 9, y + 1.0, P.pos.z + fz * 9); C.camera.updateMatrixWorld(true); };
  function pose() {
    if (C.playerChar && C.playerChar.group && !s.car) { C.playerChar.group.rotation.y = at.yaw; if (M.placed) { P.pos.x = at.x; P.pos.z = at.z; } }
    if (C.cam) { C.cam.yaw = at.yaw + Math.PI; C.cam.pitch = s.car ? 0.10 : 0.05; if (C.fps) C.fps.fp = -0.05; }
    if (s.car && M.car && M.placed) { M.car.pos.set(at.x, M.car.pos.y, at.z); M.car.heading = at.yaw; M.car.speed = M.car.v = 0; if (M.car.group) { M.car.group.position.x = at.x; M.car.group.position.z = at.z; M.car.group.rotation.y = at.yaw; } }
    M.cast.forEach((k) => { k.p.pos.set(k.x, ground(k.x, k.z), k.z); k.p.group.rotation.y = k.yaw; k.p.group.visible = true; if (k.search) { k.p.searchT = 5; k.p.npcSearch = true; k.p.speed = 0.8; } });
    lens();
  }
  M.placed = false;
  // whoever stood in the last plate goes home
  M.cast.forEach((k) => { k.p.pos.set(k.home.x, k.home.y, k.home.z); }); M.cast = [];
  if (C.carFpSetView) C.carFpSetView(false);
  if (P.driving && !s.car && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} }          // (car to car: he stays in his seat)
  if (s.rain && C.weatherDrive) C.weatherDrive({ rain: 0.8 }, 90);          // (last of the list: it takes half a minute to clear)
  if (s.from === "room") { P.pos.set(M.room.x, ground(M.room.x, M.room.z) + 0.2, M.room.z); step(6); }
  P.pos.set(at.x, ground(at.x, at.z) + 0.1, at.z); M.placed = true;
  g.cityInv = g.cityInv || {}; if (s.light === "torch") g.cityInv.Flashlight = 1; else delete g.cityInv.Flashlight;
  if (C.cityHolster) { try { C.cityHolster(true); } catch (e) {} }
  if (C.playerFlashlight) C.playerFlashlight.set(false);
  const borrow = (list, n, d, o) => { const pick = (list || []).filter((p) => p && !p.dead && p.group && p.char && !M.cast.some((k) => k.p === p)).slice(0, n); pick.forEach((p, i) => { const off = s.side || (n > 1 ? (i - (n - 1) / 2) * 2.4 : 0.9); M.cast.push(Object.assign({ p, home: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, x: at.x + fx * d + fz * off, z: at.z + fz * d - fx * off, yaw: at.yaw + Math.PI }, o)); }); };
  if (s.man) borrow(C.cityPeds, 1, s.man);
  if (s.cops) {
    while (C.citySpawnCop && (C.cityCops || []).filter((c) => c && !c.dead && !c.swat).length < s.cops) if (!C.citySpawnCop(at.x + fx * 11, at.z + fz * 11, false)) break;
    borrow((C.cityCops || []).filter((c) => !c.swat), s.cops, 10, { search: true });
  }
  let hero = null;
  if (!s.car && M.car && M.car.pos) { M.car.pos.set(M.room.x, -60, M.room.z); if (M.car.group) M.car.group.visible = false; }
  if (s.car && C.cityAddParkedCar && C.cityEnterVehicle) {
    hero = M.car || (M.car = C.cityAddParkedCar(at.x, at.z, at.yaw, { modelName: "Bison Vista", color: 0x285aa8 }));
    if (hero.group) hero.group.visible = true;
    if (!P.driving) { try { C.cityEnterVehicle(hero, { instant: true }); } catch (e) {} }
    if (s.lens === "driver" && C.carFpSetView) C.carFpSetView(true);          // what [V] does: his own seat, the wheel and the bonnet in front of him
  }
  clock();
  step(s.wait || 0.5);
  if (s.light && C.playerFlashlight) C.playerFlashlight.set(true);
  if (!s.wait) step(9);
  M.hide();
  const camera = C.camera; camera.aspect = input.width / input.height; if (!own) camera.fov = 58; camera.updateProjectionMatrix(); pose();
  if (C.skySync) C.skySync();
  // a photograph waits for every program (the game's own frames leave out what the driver is still linking: the wet ground was simply not in the last picture)
  for (let i = 0; i < 3; i++) C.renderFrame();
  let mean = 0, black = 0, white = 0;
  try {
    const gl = C.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4) { const l = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722; mean += l; if (l < 6) black++; if (l > 235) white++; }
    mean /= W * H; black *= 100 / (W * H); white *= 100 / (W * H);
  } catch (e) {}
  const r = (v) => Math.round(v * 100) / 100, pin = C.lightPinAudit ? C.lightPinAudit() : null;
  return { ok: true, at: at, lit: C.lightAt ? C.lightAt(P.pos.x, P.pos.z, P.pos.y) : null, torches: C.nightTorches ? C.nightTorches.state() : null, beam: C.playerFlashlightAudit ? C.playerFlashlightAudit() : null, shadows: C.beamShadows ? C.beamShadows.state() : null, mirror: C.wetMirror ? C.wetMirror.state() : null, driving: !!P.driving, seat: C.carFpAudit ? C.carFpAudit() : null, spots: M.spots,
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
