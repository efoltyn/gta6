/* lab kit "heist": money and locks, handled by a body.

   A little branch, built by the game's own calls: the strongroom
   (CBZ.cityVaultRoom on a 14 x 14 m hall), a safe (CBZ.citySafe), a teller's
   drawer on a counter (CBZ.cityBankDrawerDeclare), a shop till. The player
   does it, or one of his crew, or a member of staff with a gun on him.

   params: beat   vault     the door is opened with the key, then the cart is bagged
                  blast     a charge on the door
                  load      the door already open: bag the cart (and what is next)
                  safe      a safe opened (how=) and emptied
                  drawer    a teller made to empty his drawer (who=player: your
                            own hands in it, from his side; over=1: from the hall)
                  till      a shop till, the same way
                  room      a gun levelled over the counter with customers in the
                            hall: how each of them takes it (off= s: put away; turn= s:
                            the gunman turns his back; n= how many)
                  crew      two of the crew empty the room into bags, and the bags
                            into the car at the door (model= its make; heap= dollars
                            loose on the hall floor too; shot= s: one of them is hit)
                  stow      a bag shouldered, put in the car, taken out again, put
                            down, the lid shut (van=1: the walk-in back of a van)
                  bags      one bag at every fill, open and zipped, in a row
                  safes     every grade of safe, shut and open
                  boxes     the strongroom's deposit boxes, with a bar (side= -1|1)
                  home      your own safe: what he has on him goes in (wallet=),
                            comes out (outAt= s), a bag off the pile beside it
                            (bags= n, bagAt= s) and back onto it (stowAt= s)
                  truck     the armoured truck's back is blown open; what is in it
                            into a bag (goAt= s)
                  dye       bank money on his shoulder (pocket=1: in his jacket) in
                            sight of the police until the dye pack goes off
           who    player | man      who works the door / the safe
           grade  box|wall|floor|office|strong
           how    insider | key | ear | pry | drill | hand | blast   (the safe)
           keeps  a thing of worth in the safe ("Rolex"), which he takes instead
           stop   s: he breaks off then
           tier   branch | reserve
           fp     1: through the player's own eyes (0, room: from behind him with
                  the gun out too, where the game would go to his eyes)
           front  1 | 0: the bag in front of him, or beside him
           liftAt s: he shuts the bag and shoulders it then (load, vault)
           runAt  s: he runs off with it (stow, dye), until stopAt
   probe:  the ledger (what the room held, what is in bags, hands, on the
           floor, in the wallet): ok while the sum has not moved by a dollar. */
CBZ.lab.kit("heist", {
  about: "vault door, safe, teller drawer, bags being loaded: by the player or a crewman; the probe counts every dollar",
  uses: ["person", "player", "gun", "car"],
  files: ["src/city/economy.js", "src/city/shops.js", "src/city/bank.js", "src/city/bank_fitout.js", "src/city/boltwork.js", "src/city/boxwork.js", "src/city/tillwork.js", "src/city/inventory.js",
    "src/city/itemicons.js", "src/city/itemassets.js", "src/city/keepers.js", "src/city/keys.js", "src/city/stickup.js", "src/systems/interactions.js", "src/city/interactions.js",
    "src/systems/fphands.js", "src/systems/verbs.js", "src/systems/verbs_pickup.js", "src/systems/verbs_work.js", "src/city/moneywork.js", "src/city/heldroom.js", "src/city/crewbags.js", "src/city/armored.js", "src/city/roomsafe.js", "src/city/cashstore.js", "src/city/carseats.js", "src/city/cardash.js", "src/city/enginebay.js", "src/city/cartrunk.js", "src/systems/platforms_moving.js", "src/city/vehicle_hold.js", "src/systems/spatialgrid.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/entities/poses.js", "src/entities/carry.js", "src/entities/wornkit.js", "src/city/carryitems.js", "src/entities/npclife.js", "src/entities/footwear.js",
    "src/systems/smokeair.js", "src/systems/smokebodies.js", "src/systems/volfx.js", "src/systems/breach.js", "src/systems/fpsmode.js", "src/systems/camera.js"],
  mode: "city",
  depth: 0,
  params: { beat: "vault", who: "player", grade: "floor", tier: "branch" },
  duration: 14,
  setup: function (W, P) {
    const THREE = window.THREE, g = CBZ.game;
    const city = CBZ.city || (CBZ.city = {});
    city.playerActor = city.playerActor || {
      isPlayer: true,
      get pos() { return CBZ.player.pos; },
      get group() { return CBZ.playerChar ? CBZ.playerChar.group : null; },
      get char() { return CBZ.playerChar; },
      get hp() { return CBZ.player.hp; }, set hp(v) { CBZ.player.hp = v; },
      get dead() { return !!CBZ.player.dead; },
    };
    const root = W.root || (W.root = new THREE.Group());
    if (!root.parent) W.scene.add(root);
    city.arena = city.arena || { root: root, roads: [], lots: [], shopLots: [], lab: true };
    city.addCash = function (n) { g.cash = (g.cash || 0) + n; };
    ["big", "note", "addRespect"].forEach(function (k) { if (typeof city[k] !== "function") city[k] = function () {}; });
    CBZ.cityPeds = CBZ.cityPeds || []; CBZ.cityCops = CBZ.cityCops || []; CBZ.cityCars = CBZ.cityCars || [];
    g.cash = 0;
    const beat = P.beat || "vault";

    // the hall: 14 x 14, its street door on -z
    const HW = 14, FH = 3.4;
    const hall = new THREE.Group(); root.add(hall);
    const box = function (x, y, z, w, h, d, c, o) {
      o = o || {};
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), CBZ.cmat ? CBZ.cmat(c, o.emissive != null ? { emissive: o.emissive, ei: o.ei || 1 } : undefined) : new THREE.MeshLambertMaterial({ color: c }));
      m.position.set(x, y, z); m.receiveShadow = true;
      hall.add(m);
      if (o.solid) CBZ.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: y - h / 2, y1: y + h / 2 });
      return m;
    };
    W.box = box;
    const counter = beat === "drawer" || beat === "till" || beat === "room";
    const bankish = beat === "drawer" || beat === "room";
    const lot = W.lot = { kind: /^(vault|blast|load|crew|boxes|dye)$/.test(beat) ? "bank" : beat === "till" ? "store" : "office", cx: 0, cz: 0, building: { w: HW, d: HW, wt: 0.3, FH: FH, ox: 0, oz: 0, name: "Harbour Trust", group: hall, floorTops: [0], door: { x: 0, z: -HW / 2, nx: 0, nz: 1 }, lbox: box } };
    city.arena.lots.push(lot); city.arena.shopLots.push(lot);
    box(0, -0.047, 0, HW, 0.1, HW, 0x8d877c);
    if (beat !== "bags" && beat !== "makes" && beat !== "safes") {
      box(0, FH / 2, HW / 2, HW, FH, 0.3, 0xb9b2a4, { solid: true });
      for (const s of [-1, 1]) box(s * HW / 2, FH / 2, 0, 0.3, FH, HW, 0xb9b2a4, { solid: true });
    }
    W.sum0 = +P.amount || (P.tier === "reserve" ? 4200000 : 640000);
    W.ledger = W.sum0;
    const vaultBeat = /^(vault|blast|load|crew|boxes)$/.test(beat);
    if (vaultBeat) {
      CBZ.cityTill.declare(lot, { kind: "bank", point: "vault", name: "Harbour Trust", amount: function () { return W.ledger; }, drain: function (n) { W.ledger -= n; } });
      W.vault = CBZ.cityVaultRoom(lot, { kind: "bank", tier: P.tier || "branch", name: "Harbour Trust" });
      if (!W.vault) throw new Error("no strongroom");
    }
    if (beat === "safe") {
      const sg = W.safeAt = { x: 0, z: 3.2 };
      box(0, 1.2, 4.0, 5, 2.4, 0.2, 0xa9a294);
      W.safe = CBZ.citySafe({ parent: root, lx: sg.x, ly: P.grade === "wall" ? 1.05 : P.grade === "box" ? 0.76 : 0, lz: sg.z, yaw: Math.PI, grade: P.grade || "floor", keeps: P.keeps, of: +P.amount || 46000, refillDays: 1e9, name: "Office safe", id: "labsafe" });
      if (P.grade === "box") box(0, 0.38, 3.2, 1.2, 0.76, 0.6, 0x6a4a30, { solid: true });
      W.sum0 = CBZ.cityTill.holds(W.safe, {}).amount;
    }
    if (beat === "home") {
      box(0, 1.2, 3.62, 5, 2.4, 0.2, 0xa9a294); box(0, 0.004, 1.6, 3.2, 0.008, 2.6, 0x7a4a3a);
      const book = W.book = { cash: P.amount != null ? +P.amount : 46000, guns: [] }, h = { id: "labhome", lot: lot, x: 0, z: 0, cx: 0, cz: 3 };
      CBZ.cityHomeSpot = function () { return { x: 0, y: 0, z: 3.21, fx: 0, fz: 1 }; };
      CBZ.cityHome = Object.assign(CBZ.cityHome || {}, { stash: function () { return book; }, all: function () { return [h]; } });
      CBZ.cityRealtyOwnedHomes = function () { return [h]; }; CBZ.cityWorldEnsure = null; CBZ.cityWorldCommit = null;
      CBZ.colliders.push({ minX: -0.32, maxX: 0.32, minZ: 2.92, maxZ: 3.52, y0: 0, y1: 0.82 });
      city.spend = function (n) { if ((g.cash || 0) < n) return false; g.cash -= n; return true; };
      g.cash = P.wallet != null ? +P.wallet : 64000;
      g.cityCashStore = Object.assign(g.cityCashStore || {}, { homes: { labhome: [] } });
      W.home = h; W.homeBags = []; for (let i = 0; i < (+P.bags || 0); i++) W.homeBags.push({ a: [260000, 90000, 420000, 180000][i % 4], dyed: false });
      W.sum0 = book.cash + g.cash + W.homeBags.reduce(function (n, b) { return n + b.a; }, 0);
      W.holds = function () { return book.cash + CBZ.cashStore.homeStored("labhome").value; };
    }
    if (counter) {
      // the counter across the hall, its customers on -z
      const zc = 1.6, D = 0.7, L = 4.2, top = bankish ? 1.155 : 1.02, K = CBZ.storeFixtureKit;
      CBZ.colliders.push({ minX: -L / 2, maxX: L / 2, minZ: zc - D / 2, maxZ: zc + D / 2, y0: 0, y1: top });
      if (bankish) {
        const c = CBZ.bankFixture("teller", { len: L, d: D, windows: 3 }); c.position.set(0, 0, zc); c.rotation.y = Math.PI; root.add(c);
        const dr = CBZ.cityBankDrawerDeclare(lot, 0, 0, zc - D / 2 - 0.4, +P.amount || 9400);
        dr.y = 0; dr.lot = lot; dr.drawerPos = { x: 0, y: 0.70, z: zc + D / 2 + 0.01, outX: 0, outZ: 1 }; dr.spotAt = { x: 0, y: 1.163, z: zc - 0.12 };
        W.till = dr; W.site = CBZ.cityRegisters.forBankDrawer(dr); W.holds = function () { return CBZ.cityTill.holds(dr, {}).amount; };
      } else {
        const k = K.create(); k.frame(0, 0, zc, Math.PI);
        k.box(0, top / 2 - 0.02, 0, L, top - 0.04, D, 0x5a4a3a); k.box(0, top - 0.02, 0.02, L + 0.06, 0.04, D + 0.06, 0xd9d4ca, "gloss");
        K.till(k, -0.1, top, D); const c = new THREE.Group(); k.build(c); root.add(c);
        W.site = CBZ.cityRegisters.forLot(lot); W.holds = function () { return CBZ.cityTill.holds(lot, { point: "register" }).amount; };
      }
      if (!W.site) throw new Error("no drawer");
      CBZ.tillWork.show(W.site, root);
      W.sum0 = W.holds();
      CBZ.cityHasGun = function () { return P.who === "man"; };
    }
    const at = beat === "safe" || beat === "home" ? [0.1, 1.9] : beat === "room" ? [0.2, -0.35] : counter ? [W.site.x, P.who === "man" || +P.over ? 0.55 : 2.55] : vaultBeat ? [0.2, beat === "load" || beat === "crew" || beat === "boxes" ? W.vault.z + 1.0 : W.vault.z - 1.6] : beat === "truck" ? [2.4, -8.4] : beat === "stow" ? [1.0, -7.3] : beat === "dye" ? [0, -5.2] : [0, 1.0];
    W.add("player", { name: "player", at: P.px != null ? [+P.px, +P.pz] : beat === "crew" ? [-1.0, W.vault.z - 2.1] : counter ? [at[0] + (P.who === "man" ? 0.35 : 0), at[1] - (P.who === "man" ? 0.25 : 0)] : P.who === "man" ? [at[0] - 2.4, at[1] - 1.4] : at, yaw: counter && beat !== "room" && P.who !== "man" && !+P.over ? 180 : 0 });
    CBZ.player.floorY = 0; CBZ.player.grounded = true;
    if (beat === "stow" || beat === "truck") CBZ.playerChar.group.rotation.y = Math.PI;
    if (CBZ.cam) { CBZ.cam.yaw = (beat === "stow" || beat === "truck" ? -Math.PI : 0) + (counter && beat !== "room" && P.who !== "man" && !+P.over ? 0 : Math.PI) + (+P.yaw || 0); CBZ.cam.pitch = P.pitch != null ? +P.pitch : 0.35; }      // behind him, looking the way he stands
    if (+P.fp && CBZ.setFPS) CBZ.setFPS(true);
    if (beat === "truck") {
      const AR = CBZ.cityArmored; W.car = null;
      if (AR.make) W.car = AR.make(0.6, -14, Math.PI, false);
      else { city.arena.roads = [{ x: 0.6, z: -14, len: 0.01, w: 0, vertical: true, lanes: 1 }]; CBZ.roadLanesPerDir = function () { return 1; }; CBZ.roadLaneCenter = function () { return 0; }; CBZ.player.pos.z = 200; AR.spawn(); W.car = AR.truck(); }
      W.car.v = W.car.baseV = 0; W.car.ai = false; W.sum0 = CBZ.cityTill.holds(W.car, {}).amount; W.holds = function () { return CBZ.cityTill.holds(W.car, {}).amount; };
    }
    if (beat === "crew" || beat === "stow") {
      const c = W.add("car", { name: "car", at: [+P.carX || 0.6, +P.van ? -13.2 : -11.2], heading: P.carH != null ? +P.carH : 180, model: P.model || (+P.van ? "Bison Hauler" : "Bison Vista") });
      c.car.owned = true; W.car = c.car;
      if (beat === "stow") { W.sum0 = +P.amount || 260000; W.holds = function () { return 0; }; W.bag = CBZ.cashBags.spawn(0.95, 0, -7.75, W.sum0, { src: "lab", srcName: "Harbour Trust", rot: 1.5 }); }
      if (P.heap) CBZ.moneyWork.spill(-3.2, 0.4, -1.5, +P.heap, { srcName: "Harbour Trust" });
      W.heap0 = +P.heap || 0; W.sum0 += W.heap0;
    }
    if (P.who === "man" || beat === "crew") {
      const n = beat === "crew" ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const m = W.add("person", { name: "man" + (i || ""), at: counter ? [at[0], 2.42] : [at[0] + (i ? 1.0 : 0), at[1]], yaw: counter ? 180 : 0, role: beat === "drawer" ? "exec" : counter ? "worker" : "crew", brain: false, cityPed: true, weapon: "none" });
        if (counter) { m.actor.sid = +P.sid || 5; m.actor.nerve = 0.4; if (beat === "till") { lot.building.vendor = m.actor; m.actor.vendor = lot; } else { m.actor._venueStaff = "bank"; m.actor.job = "bank teller"; } }
        m.actor.kind = "civ"; m.actor.hp = 100; m.actor.name = i ? "Dee" : "Marcus";
        CBZ.cityPeds.push(m.actor);
      }
    }
    if (beat === "room") {
      W.add("gun", { name: "pistol", holder: "player", weapon: P.weapon || "Pistol" });
      if (CBZ.unlockWeapon) { try { CBZ.unlockWeapon("sidearm", { select: true }); g.cityHolstered = g.prisonHolstered = false; } catch (e) {} }
      CBZ.cityHasGun = function () { return !W.put; };
      const spots = [[0, 2.42, 180], [-1.9, 0.35, 10], [2.3, 0.15, -20], [-3.6, -1.9, 60], [3.7, -1.5, -70], [1.5, -2.7, 0], [-1.3, -3.2, 20], [0.7, -5.4, 0], [-5.0, 0.4, 90], [5.1, 0.7, -100], [-2.7, -4.6, 40], [3.0, -4.3, -30]];
      const roles = ["exec", "civilian", "worker", "civilian", "exec", "civilian", "civilian", "worker", "civilian", "civilian", "exec", "civilian"];
      W.people = spots.slice(0, 1 + (+P.n || 9)).map(function (q, i) {
        const m = W.add("person", { name: i ? "customer" + i : "teller", at: [q[0], q[1]], yaw: q[2], role: roles[i], brain: false, cityPed: true, weapon: "none", seed: 11 + i * 7 + (+P.sid || 0) });
        const a = m.actor; a.kind = "civilian"; a.hp = 100; a.sid = i * 13 + (+P.sid || 0); a.nerve = CBZ.hash01(q[0], q[1], 5 + (+P.sid || 0)) * 0.9;
        if (!i) { a._venueStaff = "bank"; a.job = "bank teller"; }
        CBZ.cityPeds.push(a);
        return a;
      });
    }
    // the three things money is carried in: shut, and open with what is in them (city/inventory.js MAKES)
    if (P.wear && beat !== "makes") CBZ.cashBags.wear(P.wear, { amount: +P.wearing || 0, unit: 10000 });
    if (beat === "makes") {
      ["briefcase", "backpack", "duffel"].forEach(function (mk, i) {
        const x = (i - 1) * 1.05, full = CBZ.cashBags.MAKES[mk].straps * 10000;
        [[1, 0, 0.9], [0.35, 1, 0], [1, 1, -1.0]].forEach(function (q) {
          const b = CBZ.cashBags.spawn(x, 0, q[2], full * q[0], { make: mk, unit: 10000, note: 0, empty: true, rot: mk === "briefcase" ? -Math.PI / 2 : mk === "backpack" ? -Math.PI / 2 : Math.PI / 2 + 0.1, src: "lab" });
          if (q[1]) { CBZ.cashBags.open(b, true); CBZ.moneyWork.openBag(b); }
        });
      });
      if (P.wear) CBZ.cashBags.wear(P.wear, { amount: CBZ.cashBags.MAKES[P.wear].straps * 8000, unit: 10000 });
    }
    if (beat === "bags") {
      const A = [0, 8000, 40000, 120000, 260000, 500000];
      W.row = A.map(function (a, i) {
        const x = (i - (A.length - 1) / 2) * 0.95;
        for (const zipped of [0, 1]) {
          const m = CBZ.cashBags.mesh ? CBZ.cashBags.mesh(a, { zipped: !!zipped }) : CBZ.itemAssetBaked(null, null, null, { kind: "moneybag" });
          m.position.set(x, 0, zipped ? 0.62 : 0); m.rotation.y = Math.PI / 2 + 0.08 * (i % 3 - 1);
          root.add(m);
        }
        return x;
      });
    }
    if (beat === "safes") {
      W.safes = ["box", "wall", "floor", "office", "strong"].map(function (gr, i) {
        const sf = CBZ.citySafe({ parent: root, lx: (i - 2) * 1.7, ly: gr === "wall" ? 0.9 : gr === "box" ? 0.7 : 0, lz: 0, yaw: 0, grade: gr, of: [2400, 12000, 46000, 140000, 420000][i], refillDays: 1e9, name: gr + " safe", id: "lab" + gr });
        return sf;
      });
    }
    // the option a person would press, by id, on this very thing
    W.press = function (kind, target, id) {
      const rows = CBZ.interactions.listOf({ t: target, d: 0.6, layers: [kind], kind: kind });
      const r = rows.find(function (q) { return q.opt.id === id; });
      W.event("player", "presses " + id + (r ? "" : " (NOT OFFERED: " + rows.map(function (q) { return q.opt.id; }).join(",") + ")"));
      return r ? r.opt.onSelect(target) : null;
    };
    if (P.front != null && CBZ.moneyWork) { const load = CBZ.moneyWork.load; CBZ.moneyWork.load = function (a, S, o) { return load(a, S, Object.assign({ front: !!+P.front }, o)); }; }
    // who is at what, and what broke it off
    if (CBZ.verbs && CBZ.verbs.work && !W._worked) {
      W._worked = true;
      const work = CBZ.verbs.work;
      CBZ.verbs.work = function (a, sp) {
        const who = !a || a === CBZ.player || a.isPlayer ? "player" : (a.name || "man"), end = sp.end;
        const J = work(a, Object.assign({}, sp, { end: function (J, cut) { W.event(who, sp.key + (cut ? " broken off: " + cut : " done")); if (end) end(J, cut); } }));
        W.event(who, sp.key + (J ? "" : " NOT STARTED"));
        return J;
      };
    }
    W.faceTo = function (x, z) { const pp = CBZ.player.pos; CBZ.playerChar.group.rotation.y = Math.atan2(x - pp.x, z - pp.z); };
  },
  script: function (W, P) {
    const beat = P.beat || "vault", v = W.vault, s = [];
    // a hand that is at its work and a quarter of a second later still not on the thing: which, by how much, when
    const far = W.far = {};
    W.every(function (dt) {
      for (const J of CBZ.verbs && CBZ.verbs.works || []) if (J.near && !J.leaving && J.there) for (const h of [J.l, J.r]) {
        h._far = h.w > 0.98 && !h.own && h.miss > 0.03 ? (h._far || 0) + dt : 0;
        const k = J.key + " " + h.side; if (h._far > 0.25 && !(far[k] && far[k][0] >= h.miss)) far[k] = [h.miss, W.t()];
      }
    });
    // (city/peds.js is not in the lab: its people breathe, stand and run by this)
    if (!CBZ._heistPeds) {
      CBZ._heistPeds = true;
      CBZ.onUpdate(34, function (dt) {
        for (const p of CBZ.cityPeds) {
          if (!p.char || p.dead || (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p))) continue;
          let v = 0;
          if (p.state === "flee") { const tx = 0 - p.pos.x, tz = -9 - p.pos.z, d = Math.hypot(tx, tz); if (d > 0.5) { v = 3.6; p.pos.x += tx / d * v * dt; p.pos.z += tz / d * v * dt; p.group.rotation.y += Math.atan2(Math.sin(Math.atan2(tx, tz) - p.group.rotation.y), Math.cos(Math.atan2(tx, tz) - p.group.rotation.y)) * Math.min(1, dt * 8); } }
          else if (p.state === "walk" && p.target && !p.controlled) {
            // (by the strongroom's door, not through its wall)
            const v0 = W.vault, s0 = v0 && p.pos.z < v0.z ? -1 : 1, s1 = v0 && p.target.z < v0.z ? -1 : 1, thru = v0 && (s0 !== s1 || Math.abs(p.pos.z - v0.z) < 0.6);
            const gx = thru ? v0.x : p.target.x, gz = thru ? v0.z + 0.95 * (Math.abs(p.pos.x - v0.x) > 0.16 ? s0 : s1) : p.target.z;
            const tx = gx - p.pos.x, tz = gz - p.pos.z, d = Math.hypot(tx, tz);
            if (d > 0.05) {
              v = Math.min(p._boardRun ? 3.4 : 1.7, d * 4); p.pos.x += tx / d * v * dt; p.pos.z += tz / d * v * dt;
              if (CBZ.collideSlide) CBZ.collideSlide(p.pos, 0.3, 0.45, 1.5);
              p.group.rotation.y += Math.atan2(Math.sin(Math.atan2(tx, tz) - p.group.rotation.y), Math.cos(Math.atan2(tx, tz) - p.group.rotation.y)) * Math.min(1, dt * 8);
              if (p.group.position !== p.pos) { p.group.position.x = p.pos.x; p.group.position.z = p.pos.z; }
            }
          }
          else if (CBZ.now - (p.char._verbWalk || -1e9) < 120) v = 0.9;
          CBZ.animChar(p.char, v, dt);
        }
      });
    }
    if (beat === "room" && !CBZ.cityFleeFrom) CBZ.cityFleeFrom = function (p) { p.state = "flee"; W.event(p.name || "customer", "gets out of there"); };
    const stand = function (t) { return function () { const n = v.inz; CBZ.player.pos.set(t.x, v.y, t.z - n * 0.72); W.faceTo(t.x, t.z); }; };
    const nextTray = function () { return (v.trays || []).find(function (t) { return v.stock && v.stock.cash[t.id] > 0 && !v.trays.some(function (p) { return p.id < t.id && p.lat === t.lat && p.deep === t.deep && v.stock.cash[p.id]; }); }); };
    if (beat === "home") {
      const CS = CBZ.cashStore, g = CBZ.game, S = function () { return CS.homeSafe && CS.homeSafe(W.lot); };
      if (W.homeBags.length) s.push([0.05, function () { const st = CS.homeList ? CS.homeList("labhome") : (g.cityCashStore && g.cityCashStore.homes.labhome); W.homeBags.forEach(function (b) { st.push(b); }); }, null]);
      if (!P.bagAt && !P.stowAt) s.push([+P.inAt || 1.0, function () { const n = Math.floor(g.cash); if (S()) S().put(n); else { g.cash = 0; W.book.cash += n; } }, "puts in what he has on him"]);
      if (P.outAt) s.push([+P.outAt, function () { if (S()) S().take(); else { g.cash += W.book.cash; W.book.cash = 0; } }, "takes it all out"]);
      if (P.bagAt) s.push([+P.bagAt, function () { CS.homePull(W.home); }, "takes a bag off the pile"]);
      if (P.stowAt) s.push([+P.stowAt, function () { CS.stow(); }, "puts it on the pile"]);
    }
    if (beat === "boxes") {
      s.push([0.1, function () { CBZ.cityEcon.add("Crowbar", 1); }, "he has a bar with him"]);
      s.push([1.0, function () {
        const sd = +P.side || 1, half = v.rw / 2 - 0.15 - 1.25, dx = -v.inz * sd * half, dz = v.inx * sd * half, deep = +P.deep || (v.rd - 0.15) / 2;
        CBZ.player.pos.set(v.x + v.inx * deep + dx, v.y, v.z + v.inz * deep + dz); W.faceTo(CBZ.player.pos.x + dx, CBZ.player.pos.z + dz);
      }, "steps up to the boxes"]);
      s.push([1.3, function () { const pp = CBZ.player.pos, t = (v.walls || []).filter(function (w) { return CBZ.boxWork.next(w, pp) >= 0; })[0]; if (!t) { W.event("player", "nothing can be done with them"); return; } CBZ.boxWork.at(t, CBZ.boxWork.next(t, pp), t); W.press("deposit-box", t, "box-force"); }, "forces a box"]);
    }
    if (beat === "vault" || beat === "load" || beat === "crew" || beat === "boxes") {
      if (P.who !== "man") s.push([0.1, function () { CBZ.cityKeys.grant(v.id, "Vault Key"); }, "the key is in his pocket"]);
      s.push([beat === "vault" ? 0.4 : 0.12, function () {
        if (beat === "vault" && P.who === "man") { CBZ.boltwork.vault(W.get("man").actor, v, { how: "dial", open: function () { CBZ.boltwork.vault = function () { return null; }; CBZ.cityKeys.grant(v.id, "Vault Key"); CBZ.cityVaultTry(v); } }); return; }
        const by = CBZ.boltwork && CBZ.boltwork.vault;
        if (by && beat !== "vault") CBZ.boltwork.vault = function () { return null; };      // (open already, as far as this beat goes)
        CBZ.cityVaultTry(v); if (by) CBZ.boltwork.vault = by;
      }, "the vault door"]);
    }
    if (P.stop) s.push([+P.stop, function () { const J = CBZ.verbs.workOf(P.who === "man" ? W.get("man").actor : CBZ.player); if (J) J.stop("moved"); }, "breaks off"]);
    if (beat === "blast") s.push([0.5, function () { CBZ.cityExplosion ? CBZ.cityExplosion(v.x, v.z - 0.6, { power: 4, byPlayer: true, y: 1.2 }) : v._breachReg.defeat(); if (!v.open) v._breachReg.defeat(); }, "the charge"]);
    if (beat === "vault" || beat === "load") {
      const t0 = +P.loadAt || (beat === "vault" ? 11 : 5);
      s.push([t0 - 0.2, function () { W.tray = nextTray(); if (W.tray) stand(W.tray)(); }, "steps up to the cart"]);
      s.push([t0, function () { if (W.tray) W.press("vault-cash", W.tray, "vault-pack"); }, "bags it"]);
      if (P.nextAt) s.push([+P.nextAt, function () { W.tray = nextTray(); if (W.tray) { stand(W.tray)(); W.press("vault-cash", W.tray, "vault-pack"); } }, "and the next tray, with the same bag"]);
      if (P.liftAt) s.push([+P.liftAt, function () { const b = CBZ.cashBags.list()[0]; if (b) CBZ.cashBags.pickup(b); }, "takes the bag"]);
    }
    if (beat === "drawer" || beat === "till") {
      s.push([0.4, function () {
        if (P.who === "man") { const m = W.get("man").actor; m.surrender = m.poseHandsUp = true; m.surrenderT = 9; m.char.surrender = m.char.handsUp = true; if (beat === "drawer") CBZ.cityKeeper.emptyDrawer(m, W.till); else CBZ.cityKeeper.handOver(m, W.site); }
        else CBZ.cityRegisters.grab(W.site);
      }, P.who === "man" ? "he is told to empty it" : "his own hands in it"]);
      if (P.sweepAt) s.push([+P.sweepAt, function () { const b = CBZ.cashBags.list().find(function (q) { return q.style === "loose" && !!q.on; }); if (b) CBZ.cashBags.pickup(b); }, "sweeps it off the counter"]);
    }
    if (beat === "room") {
      const off = +P.off || 9, T = W.people[0], pp = CBZ.player.pos;
      s.push([0.5, function () { W.get("pistol").aimAt(W.get("teller")); }, "levels it at the teller"]);
      if (P.fp != null) s.push([0.06, function () { CBZ.setFPS(!!+P.fp); }, null], [0.56, function () { CBZ.setFPS(!!+P.fp); }, null]);
      for (let t = 0.5; t < off; t += 0.25) s.push([t, function () {
        T._covered = true; T.surrender = T.poseHandsUp = true; T.surrenderT = 0.6; T.state = "surrender"; T.char.handsUp = true;
        if (CBZ.heldRoom) W.people.forEach(function (p) { CBZ.heldRoom.hear(p, { x: pp.x, z: pp.z, door: { x: 0, z: -7 } }, 0.9); });
        else W.people.forEach(function (p, i) { if (i) { p.surrender = p.poseHandsUp = true; p.char.handsUp = true; } });
      }, null]);
      if (P.turn) s.push([+P.turn, function () { CBZ.cam.yaw += Math.PI; W.get("pistol").lower(); }, "turns his back on them"]);
      s.push([off, function () { W.put = true; W.get("pistol").lower(); T._covered = false; T.surrender = T.poseHandsUp = false; T.surrenderT = 0; T.state = "idle"; T.char.handsUp = false; }, "puts it away"]);
    }
    if (beat === "stow" && +P.van) {
      const at = function (k, d) { return P[k] != null ? +P[k] : d; };
      let hold = null;
      s.push([0.1, function () { hold = CBZ.cityVehicleHoldAdopt && CBZ.cityVehicleHoldAdopt(W.car); if (!hold) { W.event("player", "the van has no hold"); return; } CBZ.cityVehicleHoldAdopt = function () { return hold; }; hold.openRamp(); }, "the back of the van opens"]);
      s.push([at("upAt", 1.2), function () { CBZ.cashBags.pickup(W.bag); }, "takes it up"]);
      s.push([at("inAt", 3.6), function () { if (hold) { if (CBZ.cashBags.sling) CBZ.cashBags.sling(hold); else CBZ.vehicleHoldPut(hold, CBZ.cashBags.stow()); } }, "into the van"]);
      s.push([at("outAt", 8), function () { CBZ.cashBags.pickup(W.bag); }, "out of it again"]);
      return s;
    }
    if (beat === "stow") {
      const at = function (k, d) { return P[k] != null ? +P[k] : d; };
      s.push([at("upAt", 0.4), function () { CBZ.cashBags.pickup(W.bag); }, "takes it up"]);
      s.push([at("inAt", 2.4), function () { const r = CBZ.cashBags.load(W.car, "trunk"); if (r !== true) W.event("player", "cannot: " + r); }, "into the car"]);
      s.push([at("outAt", 6.0), function () { CBZ.cashBags.pickup(W.bag); }, "out of it again"]);
      s.push([at("downAt", 8.6), function () { CBZ.cashBags.drop(); }, "puts it down"]);
      s.push([at("lidAt", 11), function () { if (!CBZ.moneyWork.lid(CBZ.player, W.car, false)) W.event("player", "no lid in reach"); }, "shuts the lid"]);
    }
    // (stow, dye) off with it: the way he faces, at the pace a man runs with that much on him
    if (P.runAt) { s.push([+P.runAt, function () { CBZ.keys.w = true; CBZ.keys.shift = true; }, "runs"]); if (P.stopAt) s.push([+P.stopAt, function () { CBZ.keys.w = CBZ.keys.shift = false; }, "stops"]); }
    if (beat === "truck") {
      const AR = CBZ.cityArmored;
      s.push([0.6, function () { if (AR.open) AR.open(W.car, true); else AR.crack(); }, "its back is blown open"]);
      if (P.who === "man") s.push([+P.goAt || 2.0, function () {                 // (one of the crew sees to it)
        const m = W.handles.find(function (h) { return h.name === "man"; }).actor; m.target = m.target || new window.THREE.Vector3(); m.companion = true; m._cbzBag = { job: "seek" };
        W.every(function (dt) { if (!m._cbzBag) return; const G = m._cbzBag.goal; if (G && G !== m._goal) W.event(m.name, "goes for the " + G.kind); m._goal = G; if (!CBZ.crewBags.tick(m, m._cbzBag, dt)) { m._cbzBag = null; m.state = "idle"; W.event(m.name, "has nothing left to do"); } });
      }, "the crew goes to work"]);
      else s.push([+P.goAt || 3.0, function () { if (AR.take) AR.take(AR.back()); else { const b = CBZ.cashBags.nearest && CBZ.cashBags.nearest(CBZ.player.pos.x, CBZ.player.pos.z, 4); if (b) CBZ.cashBags.pickup(b); } }, "at it"]);
    }
    if (beat === "dye") {
      s.push([0.2, function () {
        const pp = CBZ.player.pos; CBZ.game.wanted = 2; CBZ.cityStickup.took(W.lot, W.sum0, "vault");
        const dye = CBZ.cashBags.dye; let ruined = 0; if (dye) CBZ.cashBags.dye = function (b, f) { const n = dye(b, f); ruined += n || 0; return n; }; W.holds = function () { return ruined; };
        if (P.pocket) CBZ.game.cash = W.sum0; else W.bag = CBZ.cashBags.spawn(pp.x - 0.1, 0, pp.z + 0.62, W.sum0, { src: "lab", srcName: "Harbour Trust", rot: 1.5 });
      }, "bank money"]);
      if (!P.pocket) s.push([0.8, function () { CBZ.cashBags.pickup(W.bag); }, "takes it up"]);
      s.push([2.0, function () { CBZ.cityCops.push({ pos: { x: 0, y: 0, z: -6 }, dead: false }); }, "a policeman can see him"]);
    }
    if (beat === "crew") {
      const men = W.handles.filter(function (h) { return /^man/.test(h.name); }).map(function (h) { return h.actor; });
      s.push([+P.goAt || 5, function () {
        men.forEach(function (m) { m.target = m.target || new window.THREE.Vector3(); m._cbzBag = { job: "seek", to: W.car, lot: W.lot }; });
        W.every(function (dt) { men.forEach(function (m) { if (m.dead || !m._cbzBag) return; const G = m._cbzBag.goal; if (G && G !== m._goal) W.event(m.name, "goes for the " + G.kind + (G.ref.id != null ? " " + G.ref.id : "") + " at " + G.x.toFixed(2) + ", " + G.z.toFixed(2) + " from " + m.pos.x.toFixed(2) + ", " + m.pos.z.toFixed(2)); m._goal = G; if (!CBZ.crewBags || !CBZ.crewBags.tick(m, m._cbzBag, dt)) { m._cbzBag = null; m.state = "idle"; W.event(m.name, "has nothing left to do"); } }); });
      }, "the crew goes to work"]);
      if (P.shot) s.push([+P.shot, function () { const m = men.find(function (q) { return q._cbzHeldBag || q._cbzTaking; }) || men[0]; m.hp = 0; m.dead = true; if (CBZ.bodyFall && CBZ.bodyFall.start) { try { CBZ.bodyFall.start(m); } catch (e) {} } }, "one of them is shot"]);
    }
    if (beat === "safe") {
      const how = P.how || (P.grade === "box" ? "hand" : "key");
      s.push([0.4, function () {
        const who = P.who === "man" ? W.get("man").actor : CBZ.player;
        if (how === "blast") CBZ.contactBreach ? CBZ.contactBreach(W.safe.x, W.safe.y + W.safe.h * 0.6, W.safe.z - 0.4, { lb: 5, contact: true, byPlayer: true }) : W.safe._breachReg.defeat();
        else if (CBZ.citySafeWork) CBZ.citySafeWork(who, W.safe, how, function (cut) { if (!cut) { if (P.keeps) W.press("safe", W.safe, "safe-thing"); else CBZ.citySafeEmpty(W.safe, who); } });
        else CBZ.citySafeOpen(W.safe, how);
        if (how === "blast" && !W.safe.open) W.safe._breachReg.defeat();
      }, "the safe: " + how]);
      if (how === "blast") s.push([4.5, function () { CBZ.citySafeEmpty(W.safe, P.who === "man" ? W.get("man").actor : null); }, "takes what is in it"]);
    }
    if (beat === "safes") s.push([0.3, function () { W.safes.forEach(function (sf) { if (CBZ.boltwork) { CBZ.citySafeOpen(sf, "key"); } else { if (sf.pivot) sf.pivot.rotation.y = -1.9; sf.open = true; } }); }, "every door open"]);
    return s;
  },
  frame: function (W) { return W.subjects(); },
  probe: function (W) {
    const B = CBZ.cashBags, L = B && B.list ? B.list() : [];
    const inBags = L.reduce(function (n, b) { return n + (b.amount || 0); }, 0);
    const hands = CBZ.moneyWork && CBZ.moneyWork.held ? CBZ.moneyWork.held() : 0;
    const still = W.holds ? W.holds() : W.safe ? CBZ.cityTill.holds(W.safe, {}).amount : W.vault ? W.ledger : W.sum0;
    const sum = still + inBags + hands + (CBZ.game.cash || 0);
    const st = W.vault && W.vault.stock ? W.vault.stock.cash.reduce(function (a, b) { return a + b; }, 0) : null;
    return {
      ok: sum === W.sum0 && (st == null || st === W.ledger),
      summary: "$" + W.sum0 + " at the start; now $" + still + " where it was, $" + inBags + " in " + L.length + " bag(s), $" + hands + " in hands, $" + (CBZ.game.cash || 0) + " in the wallet: " + (sum === W.sum0 ? "every dollar" : "OFF BY " + (sum - W.sum0)) + Object.keys(W.far || {}).map(function (k) { return "; " + k + " short by " + Math.round(W.far[k][0] * 100) + " cm at " + W.far[k][1].toFixed(1) + " s"; }).join("") + (st == null ? "" : "; shelves say $" + st),
      data: { bags: L.map(function (b) { return { amount: b.amount, state: b.state || null, x: +b.x.toFixed(2), z: +b.z.toFixed(2) }; }), door: W.vault ? { open: W.vault.open, swing: W.vault.swing, x: W.vault.x, z: W.vault.z, inz: W.vault.inz, dw: W.vault.dw, dh: W.vault.dh } : null,
        trays: W.vault ? (W.vault.trays || []).map(function (t) { return [t.id, +t.x.toFixed(2), +t.ay.toFixed(2), +t.z.toFixed(2), t.cart ? "cart" : "shelf", t.cols]; }) : null,
        trunk: W.car && CBZ.carTrunk ? (function (T) { return T && { kind: T.kind, floorY: T.floorY, topY: T.topY, z0: T.z0, z1: T.z1, halfX: T.halfX, holds: CBZ.cashBags.inVehicle(W.car).map(function (b) { return [b.where, b.slot, +b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), b.mesh.visible, +b.mesh.scale.x.toFixed(2)]; }) }; })(CBZ.carTrunk.of(W.car)) : null,
        at: [+CBZ.player.pos.x.toFixed(2), +CBZ.player.pos.z.toFixed(2)] },
    };
  },
});
