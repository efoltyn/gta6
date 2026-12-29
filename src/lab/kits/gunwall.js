/* lab kit "gunwall": A GUN SHOP'S WALL, AND YOUR PEOPLE AT IT. The real shell, room
   plan and shop (city/buildings.js, city/gunstore.js), nobody at the till, two men
   told to see to it (city/crewbags.js): what is under glass, what hangs on the wall,
   the bag it goes into, and what each of them walks out with.

     lab.html?kit=gunwall&men=2&beat=clear
       beat   clear   they take the wall down into bags (default)
              safe    a shut safe of $1,400,000 by the wall: they crack it and empty it
              arm     a bag of guns lies open, six people round it, "Arm my people"
       only   a name that a piece must have in it (only=Pistol: the glass)
     probe():  every piece that left the wall is in a bag or on a man, none twice.
     Cameras: at:x,y,z:lx,ly,lz (the shell stands on the origin, its door on +z). */
(function () {
CBZ.lab.kit("gunwall", {
  about: "a gun shop's wall emptied by two of the crew: glass, hooks, bags, and who keeps what",
  uses: ["person", "player", "gun", "car"],
  files: ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js", "src/systems/spatialgrid.js", "src/city/economy.js", "src/city/trades.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/storegoods.js",
    "src/city/interior_programs.js", "src/city/furniture.js", "src/city/propuse.js", "src/city/shops.js", "src/city/bank.js", "src/city/boltwork.js", "src/city/tillwork.js", "src/city/inventory.js", "src/city/carryitems.js", "src/city/keepers.js", "src/city/keys.js",
    "src/systems/interactions.js", "src/city/interactions.js", "src/systems/fphands.js", "src/systems/verbs.js", "src/systems/verbs_pickup.js", "src/systems/verbs_work.js", "src/city/moneywork.js", "src/city/crewbags.js", "src/city/armored.js", "src/city/carseats.js", "src/city/enginebay.js", "src/city/cartrunk.js", "src/city/vehicle_hold.js", "src/systems/platforms_moving.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/city/shopplans.js",
    "src/entities/poses.js", "src/entities/carry.js", "src/entities/wornkit.js", "src/entities/npclife.js", "src/entities/footwear.js", "src/systems/breach.js", "src/systems/volfx.js"],
  mode: "city", depth: 0, duration: 30,
  params: { beat: "clear", men: 2, size: "16.7x14.1", doort: 4.24 },
  setup: function (W, P) {
    const THREE = window.THREE, g = CBZ.game, city = CBZ.city || (CBZ.city = {});
    city.playerActor = city.playerActor || { isPlayer: true, get pos() { return CBZ.player.pos; }, get group() { return CBZ.playerChar ? CBZ.playerChar.group : null; }, get char() { return CBZ.playerChar; } };
    const root = W.root || (W.root = new THREE.Group()); if (!root.parent) W.scene.add(root);
    city.arena = city.arena || { root: root, roads: [], lots: [], shopLots: [], lab: true };
    ["big", "note", "addRespect", "addCash"].forEach(function (k) { if (typeof city[k] !== "function") city[k] = function () {}; });
    if (!CBZ.aloft) CBZ.aloft = function () { return false; };
    CBZ.cityPeds = CBZ.cityPeds || []; CBZ.cityCops = CBZ.cityCops || []; CBZ.cityCars = CBZ.cityCars || []; CBZ.cityDrops = CBZ.cityDrops || [];
    const m = /^([\d.]+)x([\d.]+)$/.exec(P.size), w = +m[1], d = +m[2];
    const b = CBZ.cityMakeBuilding(root, 0, 0, w, d, 1, 0x8a5a48, 1, { retail: true, storefront: true, facade: "shop", district: "commercial", doorT: +P.doort || 0 });
    b.townShop = true; const RP = CBZ.shopRoomPlan(b, "guns"); if (!RP) throw new Error("no room plan");
    CBZ.shopPlans.backOfHouse(b, RP);
    const lot = W.lot = { cx: 0, cz: 0, w: w, d: d, kind: "guns", town: "Lab", name: "ANVIL ARMS" };
    lot.building = Object.assign({}, b, { shop: { kind: "guns", name: "ANVIL ARMS" }, name: "ANVIL ARMS", gunstore: RP.descriptor(0, 0, "ANVIL ARMS"), shopPlan: RP });
    city.arena.lots.push(lot); city.arena.shopLots.push(lot); W.plan = RP;
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    CBZ.gunWall.free(lot); if (CBZ.cityGunstoreArmoury) CBZ.cityGunstoreArmoury();
    const q = RP.w(RP.doorU, 1.6), c = RP.w((RP.ua + RP.ub) / 2, RP.cv - 1.6);
    W.add("player", { name: "player", at: [q.x, q.z], yaw: 180 }); CBZ.player.floorY = CBZ.player.pos.y = 0.14; CBZ.player.grounded = true;
    W.men = []; const n = P.beat === "arm" ? 6 : +P.men || 2;
    for (let i = 0; i < n; i++) {
      const a = P.beat === "arm" ? [c.x - 2.2 + (i % 3) * 2.0, c.z + 0.2 + (i > 2 ? 2.4 : 0)] : [c.x + i * 1.1 - 0.5, c.z];
      const h = W.add("person", { name: "man" + (i || ""), at: a, yaw: 180, role: "crew", brain: false, cityPed: true, weapon: "none" }), p = h.actor;
      p.kind = "crew"; p.hp = 100; p.name = ["Marcus", "Dee", "Ray", "Lou", "Sal", "Vic"][i]; p.companion = true; p.sid = 3 + i; p.target = new THREE.Vector3(); p.pos.y = CBZ.player.floorY; p.group.position.y = p.pos.y; CBZ.cityPeds.push(p); W.men.push(p);
    }
    if (P.beat === "arm") W.bag = CBZ.cashBags.spawn(c.x, CBZ.player.floorY, c.z + 1.3, 0, { empty: true, open: true, rot: 0.4, arms: ["AK-47", "Shotgun", "SMG", "Pistol", "AK-47", "Revolver"].map(function (n) { return { n: n, a: 24 }; }) });
    if (P.beat === "safe") { const a = RP.w(RP.ua + 1.6, 3.2); W.box = CBZ.citySafe({ parent: root, lx: a.x, ly: 0.14, lz: a.z, yaw: RP.yaw(1, 0), gy: 0, floorY: 0.14, grade: P.grade || "office", of: +P.of || 1400000, refillDays: 1e9, name: "the safe", id: "lab" }); W.box.lot = lot; W.sum0 = +P.of || 1400000; }
    CBZ.onUpdate(34, function (dt) {
      for (const p of CBZ.cityPeds) {
        if (!p.char || p.dead) continue; let v = 0;
        if (p.state === "walk" && p.target && !p.controlled) {
          const tx = p.target.x - p.pos.x, tz = p.target.z - p.pos.z, r = Math.hypot(tx, tz);
          if (r > 0.05) { v = Math.min(p._boardRun ? 3.4 : 1.7, r * 4); p.pos.x += tx / r * v * dt; p.pos.z += tz / r * v * dt; if (CBZ.collideSlide) CBZ.collideSlide(p.pos, 0.3, 0.45, 1.5);
            const e = Math.atan2(tx, tz) - p.group.rotation.y; p.group.rotation.y += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 8); if (p.group.position !== p.pos) { p.group.position.x = p.pos.x; p.group.position.z = p.pos.z; } }
        } else if (CBZ.now - (p.char._verbWalk || -1e9) < 120) v = 0.9;
        CBZ.animChar(p.char, v, dt);
      }
    });
  },
  script: function (W, P) {
    const s = [];
    s.push([0.2, function () {
      const S = CBZ.gunWall.free(W.lot); W.n0 = S.length; W.free = CBZ.gunWall.free; W.event("wall", W.n0 + " pieces on it: " + S.map(function (q) { return q.name; }).join(", ").slice(0, 300));
      if (P.only) { const f = CBZ.gunWall.free; CBZ.gunWall.free = function (l) { return f(l).filter(function (q) { return q.name.indexOf(P.only) >= 0; }); }; }
      if (P.beat === "arm") { W.event("bag", CBZ.crewBags.arm(W.bag) + " of them go for one"); W.every(function (dt) { W.men.forEach(function (m) { if (m._cbzBag && !CBZ.crewBags.tick(m, m._cbzBag, dt)) { m._cbzBag = null; W.event(m.name, "has " + (m.armed ? m.weapon : "nothing")); } }); }); return; }
      W.men.forEach(function (m) { m._cbzBag = { job: "seek", lot: W.lot }; });
      W.every(function (dt) {
        W.men.forEach(function (m) {
          if (!m._cbzBag) return; const G = m._cbzBag.goal; if (G && G !== m._goal) W.event(m.name, "goes for " + (G.ref.name || G.kind)); m._goal = G;
          const h = m._gunInHand; if (h !== m._had) W.event(m.name, h ? "has the " + h.n : m.armed && m.weapon !== m._w ? "keeps the " + (m._w = m.weapon) : "put it in"); m._had = h;
          const t = Math.floor(W.t() * 2); if (P.trace && t !== m._tt) { m._tt = t; const a = W.plan.plan(m.pos.x, m.pos.z), q = W.plan.plan(m.target.x, m.target.z); W.event(m.name, "at " + a.u.toFixed(2) + "," + a.v.toFixed(2) + " to " + q.u.toFixed(2) + "," + q.v.toFixed(2) + " " + m.state); }
          if (!CBZ.crewBags.tick(m, m._cbzBag, dt)) { m._cbzBag = null; W.event(m.name, "is done"); }
        });
      });
    }, "told to see to it"]);
    return s;
  },
  frame: function (W) { return W.subjects(); },
  probe: function (W, P) {
    const L = CBZ.cashBags.list(), inBags = L.reduce(function (n, b) { return n + (b.arms ? b.arms.length : 0); }, 0), on = W.men.filter(function (m) { return m.armed; }).length, hands = W.men.filter(function (m) { return m._gunInHand; }).length, floor = CBZ.cityDrops.length;
    if (W.sum0) { const inS = W.box ? CBZ.cityTill.holds(W.box, {}).amount : 0, b = L.reduce(function (n, q) { return n + (q.amount || 0); }, 0); let h = 0; for (const J of CBZ.verbs.works || []) if (J.money) h += J.money.dollars || 0;
      return { ok: b > 0 && inS + b + h === W.sum0, summary: "$" + W.sum0.toLocaleString() + " at the start: $" + inS.toLocaleString() + " left, $" + b.toLocaleString() + " in " + L.length + " bags, $" + h.toLocaleString() + " in hands", data: L.map(function (q) { return q.amount; }) }; }
    const gone = W.n0 - (W.free || CBZ.gunWall.free)(W.lot).length, all = P.beat === "arm" ? 6 : gone, sum = inBags + on + hands + floor;
    return { ok: sum === all && all > 0, summary: gone + " off the wall: " + inBags + " in " + L.length + " bag(s), " + on + " kept (" + W.men.map(function (m) { return m.armed ? m.weapon : "-"; }).join(", ") + "), " + hands + " in hand, " + floor + " on the floor", data: L.map(function (b) { return b.arms; }) };
  },
});
})();
