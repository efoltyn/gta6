/* tools/goods-page.js — THE VAN AT FOUR (city/nightgoods.js). Evaluated in the page: index.html?mode=city&frontier=1&seed=90210, after PLAY. One scene a call, window.__up = the scene. Every call steps the sim itself.
   Set by hand: the hour, and where you stand. The van comes by itself, and what is in the boxes is its own.
     night    four in the morning in Rivergate: the van stands open at a shop, the driver walks to the door with a box; the lens across the street
     box      you stand at the boxes at the shut door: the row is on the screen (goes on from `night`, or fetches a van itself)
     steal    you take the top one; whether he sees it is up to him: `took.how`, `said`
     empty    nine in the morning in that shop: the shelf of that ware is empty; `shelf` says how many stand there of each
     back     the same, at the counter: what the keeper offers for it (`counter`)                                          */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, scene = String(window.__up || "night"), H = Math.hypot, T0 = performance.now(), V = F && F.van, N = C.nightGoods, out = { scene, NOT_REACHED: null }, K = window.__ngK || (window.__ngK = { said: [] });
  if (!K.hook && F) { K.hook = true; const f = F.speak; F.speak = function (p, t) { K.said.push((p && (p.job || p.name)) + ": " + t); return f.apply(this, arguments); }; } K.said.length = 0;
  const step = async (s) => { for (let k = Math.round(s * 20); k > 0; k--) { C.stepSim(1 / 20); if (k % 40 === 0) await new Promise((q) => setTimeout(q, 0)); } }, until = async (s, ok) => { for (let t = 0; t < s; t += 0.25) { if (ok()) return true; await step(0.25); } return !!ok(); };
  const put = (x, z) => { P.pos.set(x, Math.max(0, F.height(x, z)) + 0.05, z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); }, see = (x, z) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = 0.05; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(0.1); };
  if (C.cineCam) C.cineCam.active = false; C.game.wanted = 0; C.game.heat = 0; if (C.setFPS) C.setFPS(false); if (P.driving && C.cityExitVehicle) { C.cityExitVehicle(); await step(0.3); }
  try {
    if (!V || !N) throw new Error("not Frontier"); const X = 0, Z = 600, D = () => N.doors().concat(N.job() ? [N.job().door] : []).filter((d) => d.boxes.length);
    const fetch = async (ok) => { if (!(C.cityHour() >= 4 && C.cityHour() < 5)) { if (V.phase) { V.phase = ""; V.wait = 1e3; } C.cityHour(4.02); put(X + 148, Z - 28); see(X + 148, Z - 60); await step(1.5); } V.wait = 0; await until(20, () => V.phase); if (!V.phase) throw new Error("no van comes"); if (V.job) put(V.job.door.x + V.job.door.nx * 9 + V.job.door.nz * 7, V.job.door.z + V.job.door.nz * 9 - V.job.door.nx * 7); if (!(await until(110, ok))) throw new Error("the van: " + V.phase + ", leg " + V.leg + ", box " + V.trip + " of " + V.trips + (V.why ? ", " + V.why : "")); };
    if (scene === "night") {
      await fetch(() => V.phase === "carry" && V.leg === 1 && V.trip > 0 && H(V.man.pos.x - V.car.pos.x, V.man.pos.z - V.car.pos.z) > 3.2); const j = V.job.door, c = V.car.pos, m = V.man.pos, fx = Math.sin(V.car.heading || 0), fz = Math.cos(V.car.heading || 0);
      await lens({ x: m.x + j.nx * 7.5 - fx * 4.5, y: P.pos.y + 1.9, z: m.z + j.nz * 7.5 - fz * 4.5 }, { x: (m.x + c.x + j.x) / 3, y: P.pos.y + 1.1, z: (m.z + c.z + j.z) / 3 });
    } else if (scene === "box" || scene === "steal") {
      if (!D().length || H(D()[0].boxes[0].position.x - P.pos.x, D()[0].boxes[0].position.z - P.pos.z) > 60) await fetch(() => V.phase === "carry" && V.leg === 0 && V.trip > 1 && H(V.man.pos.x - V.job.door.x, V.man.pos.z - V.job.door.z) > 4); const d = D()[0], b = d.boxes[d.boxes.length - 1].position, j = V.job ? V.job.door : { nx: 0, nz: -1 };
      put(b.x + j.nx * 1.0, b.z + j.nz * 1.0); see(b.x, b.z); await step(0.4); const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.kind;
      if (scene === "steal") { out.driverSees = !!V.man; out.took = N.take(); out.crime = C.game.wanted | 0; put(b.x + j.nx * 6 + 6, b.z + j.nz * 6); if (V.man) see(V.man.pos.x, V.man.pos.z); await until(25, () => K.said.length || !V.phase); await step(0.5); }
    } else if (scene === "empty" || scene === "back") {
      const B = N.short(), shop = Object.keys(B).find((k) => Object.keys(B[k]).length); if (!shop) throw new Error("nothing is missing anywhere: run steal first"); let lot = null; for (const T of F.towns) if (T && T.shops) lot = lot || T.shops.find((l) => l.building && l.building.name === shop); if (!lot) throw new Error("no such shop: " + shop);
      if (!(C.cityHour() > 8 && C.cityHour() < 17)) C.cityHour(9); const d = lot.building.door, ware = Object.keys(B[shop])[0]; put(d.x - (d.nx || 0) * 2.6, d.z - (d.nz || 0) * 2.6); await step(3); out.shop = shop; out.missing = Object.keys(B[shop]); const L = (C.cityStoreGoodsSlots && C.cityStoreGoodsSlots(lot)) || []; out.shelf = {}; for (const q of L) out.shelf[q.name] = (out.shelf[q.name] || 0) + q.left; out.onFloor = L.some((q) => q.name === ware);
      if (scene === "empty") { const q = L.find((o) => o.name === ware); if (q) { const f = Math.atan2(P.pos.x - q.x, P.pos.z - q.z); await lens({ x: q.x + Math.sin(f) * 1.7, y: q.y + 0.35, z: q.z + Math.cos(f) * 1.7 }, q); } else see(lot.cx, lot.cz); }
      else { const v = lot.building.vendor || (C.cityPeds || []).find((p) => p.vendor && p.lot === lot); if (!v) throw new Error("nobody at the counter"); out.counter = C.cityCounterRows ? C.cityCounterRows(v).map((r) => r.label) : []; put(v.pos.x + (P.pos.x - v.pos.x) * 0.35, v.pos.z + (P.pos.z - v.pos.z) * 0.35); see(v.pos.x, v.pos.z); await step(0.6); }
    } else throw new Error("no such scene");
    const J = N.job(); out.van = V.phase ? V.phase + ", box " + V.trip + " of " + V.trips : V.why || "gone"; out.inTheVan = J && J.car._cargo ? J.car._cargo.map((q) => q.q + " " + q.w) : []; out.atTheDoor = D().map((d) => d.shop + ": " + d.boxes.map((b) => b.userData.goods.q + " " + b.userData.goods.w).join(", "));
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { short: JSON.parse(JSON.stringify(N ? N.short() : {})), said: K.said.slice(-4), stars: C.game.wanted | 0, hour: +C.cityHour().toFixed(1), took_s: ((performance.now() - T0) / 1000).toFixed(1) }); return out;
})()
