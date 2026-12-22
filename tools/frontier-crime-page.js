/* tools/frontier-crime-page.js — FRONTIER'S CRIME, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&frontier=1&seed=90210, after PLAY as the Settler. It
   does what tools/frontier-crime-live.mjs does in Node, and leaves the player
   and the camera where a picture is wanted. Pick a scene first:

     window.__fc = "motel"    the court and the sign, from the road
                   "room"     the let room you have just paid for, from the door
                   "crew"     the crew outside its house
                   "counter"  a customer being served, seen over his shoulder
                   "holdup"   the robber with his gun on the keeper
                   "rounds"   the phone's Rounds screen with three shops on it
                   "steal"    what stands on the shelves, and the safe at 3 a.m.
     (no scene: the numbers only)                                              */
(async () => {
  const C = window.CBZ, F = C.frontier, A = C.city.arena, P = C.player, g = C.game, T = F.towns[window.__fcTown || 8], scene = window.__fc || "", out = { scene, town: T.name };
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.round(s * 60)); else await new Promise((r) => setTimeout(r, s * 1000)); };
  const look = (x, z) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = 0.08; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const go = async (x, z, y, s) => { P.pos.set(x, y || 0, z); await step(s == null ? 5 : s); P.pos.set(x, y || 0, z); };
  const shops = A.shopLots.filter((l) => Math.hypot(l.cx - T.x, l.cz - T.z) < 130), motel = T.motel, mb = motel.building, shop = shops.find((l) => l.kind === "food") || shops[0];
  const sign = (l) => { for (let k = 0; k < 60 && !C.cityRacketMine(l); k++) C.cityRacket.extort(l); g.wanted = 0; const v = l.building.vendor; if (v) { v.rage = null; v.state = "idle"; } return C.cityRacketMine(l); };
  await go(T.x + 6, T.z + 8);
  out.shops = shops.map((l) => l.kind + ":" + ((C.cityRacket.of(l) || {}).gang || "-"));
  out.motels = C.cityMotels().length; out.crews = C.cityGangs.map((x) => [x.name, x.members.filter((m) => !m.dead).length, (x.bench || []).length]);
  if (scene === "motel") { const m = F.motels.find((q) => q.town === T.id); await go(m.x + m.nx * 27, m.z + m.nz * 27); look(m.x, m.z); }
  else if (scene === "room") {
    g.cash = Math.max(g.cash, 200); await go(mb.counterFront.x, mb.counterFront.z, 0.1); out.rented = C.cityMotelRent(motel);
    const L = C.cityLodgingRental(), r = L && mb.motelOf.lets.find((q) => q.label === L.room.n); if (r) { await go(r.walk.x, r.walk.z, 0.12, 1.5); C.cityUnitDoors.setOpen(r.door, true); await step(1); P.pos.set(r.step.x, 0.12, r.step.z); look(r.hide.x, r.hide.z); out.room = r.label; }
  } else if (scene === "crew") { const c = T.crewLot, q = F.crewLots.find((x) => x.town === T.id); await go(c.cx + q.nx * 20, c.cz + q.nz * 20); look(c.cx, c.cz); out.stash = c.building.stash && [c.building.stash.x - c.cx, c.building.stash.z - c.cz]; }
  else if (scene === "counter") {
    const w = C.cityErrand.wayIn(shop); await go(w.inside.x, w.inside.z, 0.1, 3); look(w.counter.x, w.counter.z); const a = C.cityTill.holds(shop, { point: "register" }).amount; out.drawer = [a];
    for (let k = 0; k < 90 && !C.cityCustomers.at(shop).some((c) => c.phase === "pay"); k++) { await step(1); out.drawer.push(C.cityTill.holds(shop, { point: "register" }).amount); }
    out.line = C.cityCustomers.at(shop).map((c) => [c.ped.name, c.phase, c.buy.name, c.buy.amt]);
  } else if (scene === "holdup") {
    out.signed = sign(shop); const w = C.cityErrand.wayIn(shop); await go(w.out.x + w.nz * 8, w.out.z + w.nx * 8, 0, 2); const run = C.cityThief.start(shop); out.thief = run && run.ped.name;
    for (let k = 0; run && k < 160 && run.phase === "case"; k++) await step(0.5); P.pos.set(w.inside.x, 0.1, w.inside.z); look(w.counter.x, w.counter.z); await step(1.2); out.phase = run && run.phase; out.armed = run && run.ped.armed;
  } else if (scene === "rounds") {
    out.signed = shops.filter((l) => l.kind !== "motel").slice(0, 3).map(sign); C.cityRacket.of(shops[0]).owed = 45; const B = C.cityRacketBook(); out.book = B.rows.map((r) => [r.name, r.owner, r.town, r.line]);
    if (C.cityOpenPhone) { C.cityOpenPhone("rounds"); await step(1); out.phone = C._phoneState && C._phoneState().app; }
  } else if (scene === "steal") {
    out.goods = shops.map((l) => { let n = null; try { const q = C.cityGoodsLive && C.cityGoodsLive(l); n = q ? (q.length != null ? q.length : Object.keys(q)) : 0; } catch (e) { n = String(e); } return [l.kind, n]; });
    out.day = shops.map((l) => [l.kind, C.cityShopOpenNow(l), C.cityTill.holds(l, { point: "register" }).amount, C.cityTill.holds(l, { point: "safe" }).amount, !!(l._realSafe || l._safeSite)]);
    out.pawn = A.shopLots.filter((l) => l.kind === "pawn").map((l) => l.town || "Juniper");
  }
  out.at = [P.pos.x, P.pos.z]; out.errors = window.__speed && __speed.errs; return JSON.stringify(out);
})()
