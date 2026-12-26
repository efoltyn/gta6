/* ============================================================
   net/networld.js — the shared LIVING CITY. FiveM-style split:
   the elected sim-host's browser runs the real NPC/traffic/cop
   simulation (all 400 Math.randoms stay right where they are)
   and broadcasts:
     - meta  (reliable, on join + as entities appear): who each
       ped IS — name, outfit colors, cop-ness; which car model
     - world (10Hz): positions/heading/speed/hp/flags for every
       ped, cop and car — on servers with the targeted relay
       (feat "to") each guest gets only the world NEAR them
       (180u in / 210u out + grace), FiveM-style scoping
   Guests never simulate: they render interpolated PUPPETS that
   are still real hitscan targets — a guest's shot is routed to
   the host ("hit" event) and applied to the authoritative ped.
   Cars use ownership transfer: a guest who enters a car asks the
   host for it ("carReq"); the host removes it from its sim and
   grants it ("carGrant"); the guest then simulates that one car
   locally (full drive feel) and returns it on exit ("carRel").
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net) return;
  const CBZ = window.CBZ;
  const net = CBZ.net;
  const g = CBZ.game;

  const SNAP_HZ = 10;

  // ============================ HOST SIDE ==================================
  let nextNid = 1;
  let metaSentTo = new Set(); // player ids that have full meta
  let snapAcc = 0, metaAcc = 0;
  const knownGone = [];

  function tagNew(list, isCop, freshPeds, freshCars) {
    for (const e of list) {
      if (e.nid) continue;
      e.nid = nextNid++;
      if (freshCars && e.group && e.heading != null && e.v != null) freshCars.push(e);
      else if (freshPeds) freshPeds.push(e);
    }
  }

  /* WHO HE IS TO LOOK AT: what his rig was built from and the clothes he has on now
     (city/peds.js _made, outfits.js), so that he is the same person on both machines.
     A shirt and a skin were all that went over, and everybody was a man in jeans. */
  function lookOf(p) {
    const L = p._made; if (!L) return null;
    const o = {}; for (const k in L.look) { const v = L.look[k]; if (v != null && v !== false && typeof v !== "object") o[k] = v; }
    // the clothes: by their name in the wardrobe, or, cut for him alone, as they are
    const ch = p.char, W = ch && ch._wears, all = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : {};
    if (ch) p._netDress = ch._dressN;
    return { l: o, s: L.seed, f: W ? W.id && all[W.id] === W ? W.id : bare(W, 0) : 0, c: !W && ch && ch._wearsIn ? bare(ch._wearsIn, 0) : undefined };
  }
  // the plain values of a record, three deep
  function bare(r, d) {
    if (Array.isArray(r)) return d > 2 ? undefined : r.slice(0, 24).map(function (v) { return v && typeof v === "object" ? bare(v, d + 1) : typeof v === "function" ? undefined : v; });
    const o = {}; for (const k in r) { const v = r[k], t = typeof v; if (v == null || t === "function" || k.charAt(0) === "_") continue; if (t !== "object") o[k] = v; else if (d < 3 && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)) o[k] = bare(v, d + 1); }
    return o;
  }
  function pedMeta(p, isCop) {
    return {
      l: lookOf(p) || undefined, g: p.weapon || undefined, mb: p._mob && CBZ.mobNet ? CBZ.mobNet.tag(p) : undefined,      // (one of a crowd: which, and which one of it)
      i: p.nid, nm: isCop ? (p.swat ? "SWAT" : "Officer") : (p.name || "Citizen"),
      o: p.outfit != null ? p.outfit : 0x555a66, s: p.skin != null ? p.skin : 0xc68642,
      c: isCop ? 1 : 0, sw: p.swat ? 1 : 0,
    };
  }
  /* WHICH CAR: its name in the catalogue, and its paint. One that is in no catalogue (a
     cruiser, an ambulance) comes with its whole record; by its name alone it was some
     sedan or other. And how it has been knocked about, for whoever comes later. */
  net.carModel = function (model) {
    if (!model) return 0;
    if (CBZ.cityEcon && CBZ.cityEcon.carByName && CBZ.cityEcon.carByName(model.name) === model) return model.name;
    const o = {}; for (const k in model) { const v = model[k], t = typeof v; if (t === "number" || t === "string" || t === "boolean") o[k] = v; }
    return o;
  };
  // (its colour as it goes: the body may have been painted again since it was built, city/vehicles.js streetPaint)
  net.carPaint = function (c) { return c.color; };
  function carMeta(c) { const m = { i: c.nid, m: net.carModel(c.model), p: net.carPaint(c) }; if (c._dents) m.d = c._dents; return m; }

  function fullMeta() {
    const m = { e: "meta", peds: [], cars: [], gone: [] };
    for (const p of CBZ.cityPeds || []) if (p.nid) m.peds.push(pedMeta(p, false));
    for (const c of CBZ.cityCops || []) if (c.nid) m.peds.push(pedMeta(c, true));
    for (const c of CBZ.cityCars || []) if (c.nid) m.cars.push(carMeta(c));
    return m;
  }

  // one packer fills nid->row Maps (rows are the unchanged wire format); the
  // legacy broadcast dumps every row, the scoped path picks per guest
  const _rowsPed = new Map(), _rowsCop = new Map(), _rowsCar = new Map();
  const _ents = new Map(); // nid -> live entity this tick (meta on scope-enter)

  function packInto(list, rows) {
    for (const p of list || []) {
      if (!p.nid || !p.group) continue;
      let fl = 0;
      if (p.dead) fl |= 1;
      if (p.char && p.char.handsUp) fl |= 2;
      if (p.ko > 0) fl |= 4;
      if (p.armed && !p._holstered && !p.dead) fl |= 8;
      rows.set(p.nid, [
        p.nid,
        Math.round(p.pos.x * 10) / 10, Math.round(p.pos.z * 10) / 10,
        Math.round((p.group.rotation.y || 0) * 100) / 100,
        Math.round((p.speed || 0) * 10) / 10,
        fl, Math.round(p.hp || 0),
      ]);
      const y = p.group.position.y || 0; if (Math.abs(y) > 0.04) rows.get(p.nid).push(Math.round(y * 20) / 20);      // (a hill, a roof, a stair)
      _ents.set(p.nid, p);
      if (p.char && p._netDress !== undefined && p.char._dressN !== p._netDress) { p._netDress = p.char._dressN; changed.push(p); }
    }
  }
  const changed = [];                       // who wears something else than when he was last told of

  function packCarsInto(rows) {
    for (const c of CBZ.cityCars || []) {
      if (!c.nid || c.dead) continue;
      if (c.player) continue; // the host's own driven car rides its state stream
      rows.set(c.nid, [
        c.nid,
        Math.round(c.pos.x * 10) / 10, Math.round(c.pos.z * 10) / 10,
        Math.round((c.heading || 0) * 100) / 100, Math.round((c.v || 0) * 10) / 10,
      ]);
      const y = c.group ? c.group.position.y || 0 : 0; if (Math.abs(y) > 0.04) rows.get(c.nid).push(Math.round(y * 20) / 20);
      _ents.set(c.nid, c);
    }
  }

  function vals(m) { const a = []; for (const r of m.values()) a.push(r); return a; }

  // ---- interest management ------------------------------------------------
  // Each guest only receives the world NEAR them (FiveM-style scoping): enter
  // 180u / leave 210u hysteresis + 1.5s grace so bodies on the edge don't
  // flicker. The host still SIMULATES everything — this only trims the wire,
  // so 8 spread-out guests don't each pay for all ~160 synced entities.
  const SCOPE_ENTER2 = 180 * 180, SCOPE_LEAVE2 = 210 * 210, SCOPE_GRACE = 1500;
  const scope = new Map();   // guest id -> Map(nid -> 0 (in) | grace-start ms)
  const _forced = new Set(); // nids pinned in scope for the guest being served

  // ---- DELTA SNAPSHOTS (CBZ.netDelta, default ON; set false to revert) --------
  // On a RELIABLE transport the delta baseline is simply "the last row I sent this
  // guest" — no acks/ring-buffers. We send a per-guest in-scope row only when it
  // CHANGED, or every HEAL_MS as a refresh. HEAL_MS < the guest's 4000ms absence-
  // drop, so an omitted (unchanged) entity is ALWAYS re-sent before it would time
  // out — and the guest already tolerates omissions (that is exactly how scoping
  // works), so NO apply-side change is needed. A standing crowd — which dominates a
  // packed plaza — collapses from 10Hz to ~0.5Hz per body. OFF → full rows = today.
  const SENT = new Map();    // guest id -> Map(nid -> { k:rowKey, t:lastSentMs })
  const HEAL_MS = 2000;
  if (CBZ.netDelta === undefined) CBZ.netDelta = true;
  function rowKey(r) { return r.join(","); }   // rows are already quantized → a stable change key
  function deltaRows(rows, sm, now) {
    if (CBZ.netDelta === false) return rows;
    const out = [];
    for (const r of rows) {
      const nid = r[0], k = rowKey(r), s = sm.get(nid);
      // (what has changed is said for a quarter of a second longer: by the quick line one of them may be lost, and it was the last)
      if (!s) { out.push(r); sm.set(nid, { k, t: now, c: now }); }
      else if (s.k !== k) { out.push(r); s.k = k; s.t = now; s.c = now; }
      else if (now - s.t > HEAL_MS || now - s.c < 260) { out.push(r); s.t = now; }
    }
    return out;
  }
  CBZ._netDeltaRows = deltaRows;   // test hook (tools/test-net-delta.js)

  function metaCiv(p) { return pedMeta(p, false); }
  function metaCop(p) { return pedMeta(p, true); }

  function scopePass(rows, ents, gx, gz, now, outRows, metaOut, metaFn, gone, forced) {
    for (const [nid, row] of rows) {
      const dx = row[1] - gx, dz = row[2] - gz;
      const d2 = dx * dx + dz * dz;
      const st = ents.get(nid);
      if (d2 <= SCOPE_ENTER2 || (forced && forced.has(nid))) {
        if (st === undefined) metaOut.push(metaFn(_ents.get(nid))); // entering: puppet needs its meta first
        if (st !== 0) ents.set(nid, 0);
        outRows.push(row);
      } else if (st !== undefined) {
        if (d2 <= SCOPE_LEAVE2) {                    // inside the keep band: (re)anchor
          if (st !== 0) ents.set(nid, 0);
          outRows.push(row);
        } else if (st === 0) { ents.set(nid, now); outRows.push(row); } // left the band: grace starts, still sent
        else if (now - st > SCOPE_GRACE) { ents.delete(nid); gone.push(nid); }
        else outRows.push(row);
      }
    }
  }

  const _remotes = [];
  function scopedSnapshots(now) {
    const sky = net.sky ? net.sky() : null;
    for (const [gid] of net.players) {
      const R = CBZ.netRemoteActor ? CBZ.netRemoteActor(gid) : null;
      if (!R) continue; // no state from them yet (loading/title) — nothing to scope around
      let gx, gz;
      const at = R.driving && R.carWay.last() || R.way.last();
      if (!at) continue;
      gx = at.x; gz = at.z;
      let ents = scope.get(gid);
      if (!ents) { ents = new Map(); scope.set(gid, ents); }
      // cops actively hunting THIS guest stay in their world at any distance
      _forced.clear();
      for (const c of CBZ.cityCops || []) if (c.nid && (c.curTarget === R || c.npcTarget === R)) {
        _forced.add(c.nid);
        if (c.chaseCar && c.chaseCar.nid) _forced.add(c.chaseCar.nid); // the cruiser under him too
      }
      const mp = [], mc = [], gone = [];
      const pd = [], cp = [], cr = [];
      for (const p of changed) if (ents.has(p.nid)) mp.push(pedMeta(p, p.kind === "cop"));
      scopePass(_rowsPed, ents, gx, gz, now, pd, mp, metaCiv, gone, null);
      scopePass(_rowsCop, ents, gx, gz, now, cp, mp, metaCop, gone, _forced);
      scopePass(_rowsCar, ents, gx, gz, now, cr, mc, carMeta, gone, _forced); // pinned cruisers ride with their cops
      // scoped entities the sim deleted outright (granted car, culled body)
      for (const nid of ents.keys())
        if (!_rowsPed.has(nid) && !_rowsCop.has(nid) && !_rowsCar.has(nid)) { ents.delete(nid); gone.push(nid); }
      // DELTA: send only changed (or HEAL_MS-stale) rows; a gone/left entity drops
      // its baseline so a re-entry re-sends a full row. Per-guest baseline = SENT[gid].
      let sm = SENT.get(gid); if (!sm) { sm = new Map(); SENT.set(gid, sm); }
      for (const nid of gone) sm.delete(nid);
      const pdD = deltaRows(pd, sm, now), cpD = deltaRows(cp, sm, now), crD = deltaRows(cr, sm, now);
      // meta first so a fresh puppet spawns dressed, then the (delta'd) rows
      if (mp.length || mc.length || gone.length) net.sendTo(gid, { t: "ev", e: "meta", peds: mp, cars: mc, gone });
      net.sendTo(gid, Object.assign({ t: "world", n: Math.round(now), pd: pdD, cp: cpD, cr: crD, w: g.wanted | 0 }, sky));
    }
  }

  if (CBZ.onAlways) CBZ.onAlways(61, function (dt) {
    if (!net.isHost() || g.mode !== "city" || g.state === "title") return;
    snapAcc += dt;
    if (snapAcc < 1 / (net.tune ? net.tune.world : SNAP_HZ)) return;
    snapAcc = 0;
    hookFracture();
    hookDemolition();

    const freshPeds = [], freshCars = [];
    tagNew(CBZ.cityPeds || [], false, freshPeds, null);
    tagNew(CBZ.cityCops || [], true, freshPeds, null);
    for (const c of CBZ.cityCars || []) if (!c.nid) { c.nid = nextNid++; freshCars.push(c); }

    changed.length = 0;
    _ents.clear(); _rowsPed.clear(); _rowsCop.clear(); _rowsCar.clear();
    packInto(CBZ.cityPeds, _rowsPed);
    packInto(CBZ.cityCops, _rowsCop);
    packCarsInto(_rowsCar);

    if (net.hasFeat("to")) {
      // per-guest scoped snapshots; scope-exit gone lists replace knownGone
      scopedSnapshots(performance.now());
      knownGone.length = 0;
    } else {
      // legacy server: full broadcast, incremental meta for fresh entities
      if (freshPeds.length || freshCars.length || knownGone.length) {
        net.sendEv({
          e: "meta",
          peds: freshPeds.map(function (p) { return pedMeta(p, (CBZ.cityCops || []).indexOf(p) >= 0); }),
          cars: freshCars.map(carMeta),
          gone: knownGone.splice(0),
        });
      }
      net.send({ t: "world", n: Math.round(performance.now()), pd: vals(_rowsPed), cp: vals(_rowsCop), cr: vals(_rowsCar), w: g.wanted | 0 });
    }

    hostRemoteInteractions();
  });

  // The host makes remote players REAL to the NPC world beyond bullets:
  //  - a remote driver's car mows down peds in its path (their car isn't in
  //    our collision sim, so do the one check that matters: fast car vs body)
  //  - a remote player holding a gun out makes nearby unarmed peds surrender
  //    (the same hands-up read the local player gets)
  function hostRemoteInteractions() {
    if (!CBZ.netRemoteList) return;
    _remotes.length = 0;
    const remotes = CBZ.netRemoteList(_remotes);
    for (const R of remotes) {
      if (R.dead) continue;
      // ---- mow-down ----
      if (R.driving && R.carWay.last()) {
        const c = R.carWay.last();
        const v = Math.abs(c.v || 0);
        if (v > 7) {
          const dirx = -Math.sin(c.h), dirz = -Math.cos(c.h);
          for (const p of CBZ.cityPeds || []) {
            if (p.dead || p.ko > 0) continue;
            const dx = p.pos.x - c.x, dz = p.pos.z - c.z;
            if (dx * dx + dz * dz > 6.5) continue;
            if (CBZ.cityKillPed) CBZ.cityKillPed(p, { fromX: c.x - dirx * 2, fromZ: c.z - dirz * 2, force: Math.min(11, v * 0.55), fling: 4 }, "run down");
            if (CBZ.cityCrime) CBZ.cityCrime(70, { x: c.x, z: c.z, type: "hit-and-run" });
          }
          for (const cop of CBZ.cityCops || []) {
            if (cop.dead) continue;
            const dx = cop.pos.x - c.x, dz = cop.pos.z - c.z;
            if (dx * dx + dz * dz > 6.5) continue;
            if (CBZ.cityHurtCop) CBZ.cityHurtCop(cop, Math.min(160, v * 7), { fromX: c.x, fromZ: c.z });
            if (CBZ.cityCrime) CBZ.cityCrime(110, { x: c.x, z: c.z, type: "hit-and-run" });
          }
        }
      }
      // ---- gunpoint: hands up for a remote's drawn gun ----
      if (!R.driving && R.aim && R.armed && R.group && CBZ.cityMarkGunpoint) {
        const h = R.group.rotation.y;
        const fx = -Math.sin(h), fz = -Math.cos(h);
        for (const p of CBZ.cityPeds || []) {
          if (p.dead || p.vendor) continue;
          const dx = p.pos.x - R.pos.x, dz = p.pos.z - R.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 7 || d < 0.4) continue;
          if ((dx / d) * fx + (dz / d) * fz > 0.6) CBZ.cityMarkGunpoint(p, 1.0);
        }
      }
    }
  }

  // full meta for late joiners (legacy servers only — with feat "to" the
  // scoped pass hands them meta entity-by-entity as things enter their world)
  net.on("join", function (m) {
    if (!net.isHost()) return;
    // the town as it has become: its holes, and what has fallen down (city/fracture.js, demolition.js: what a save keeps)
    const T = { e: "town", to: m.id, p: CBZ.paceTime ? CBZ.paceTime() : undefined };
    try { T.f = CBZ.cityFracture && CBZ.cityFracture.serialize ? CBZ.cityFracture.serialize() : null; } catch (e) {}
    try { T.d = CBZ.cityDemolition && CBZ.cityDemolition.serialize ? CBZ.cityDemolition.serialize() : null; } catch (e) {}
    try { T.s = CBZ.structure && CBZ.structure.serialize ? CBZ.structure.serialize() : null; } catch (e) {}
    T.b = net.houseBlows ? net.houseBlows() : null;
    net.sendEv(T);
    if (net.hasFeat("to")) return;
    const full = fullMeta();
    full.to = m.id;
    net.sendEv(full);
  });
  net.on("welcome", function () {
    // if WE join as host (first player), nothing to do — entities tag lazily
    metaSentTo.clear();
    scope.clear();
  });
  net.on("leave", function (m) { scope.delete(m.id); });
  net.on("host", function () { scope.clear(); });
  net.on("_offline", function () { scope.clear(); });

  // a guest's bullet arrives: apply it to the authoritative ped/cop
  net.onEv("hit", function (m) {
    if (!net.isHost()) return;
    const R = CBZ.netRemoteActor ? CBZ.netRemoteActor(m.id) : null;
    const fx = R ? R.pos.x : CBZ.player.pos.x, fz = R ? R.pos.z : CBZ.player.pos.z;
    const list = m.k === "cop" ? CBZ.cityCops : CBZ.cityPeds;
    let a = null;
    for (const e of list || []) if (e.nid === m.nid) { a = e; break; }
    if (!a || a.dead) return;
    if (!m.melee && !m.nl && Array.isArray(m.p) && a.group && CBZ.bodyWound) try { net.woundFrom = m.id; CBZ.bodyWound(a, net.offBody(a, m.p), { cal: m.c, head: !!m.head, wkey: m.k, fromX: fx, fromZ: fz, exact: true }); } catch (e) {} finally { net.woundFrom = 0; }
    if (m.k === "cop") {
      if (CBZ.cityHurtCop) CBZ.cityHurtCop(a, m.dmg, { fromX: fx, fromZ: fz });
    } else if (m.nl) {
      if (CBZ.cityKOPed) CBZ.cityKOPed(a, fx, fz);
    } else {
      if (a.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(a.gang, 0.4);
      if (m.melee && CBZ.vitals) {
        // a guest's fist is a daze like anybody's (systems/vitals.js): it can
        // knock him out, and only a long beating of a man already out kills
        a.hp = Math.max(1, a.hp - m.dmg);
        const r = CBZ.vitals.blunt(a, { zone: m.head ? "jaw" : "head", power: 0.7, weapon: "fist", by: R || null,
          dirX: a.pos.x - fx, dirZ: a.pos.z - fz, fromX: fx, fromZ: fz });
        if (!a.dead && r !== "ko" && r !== "dead") {
          if (r === "knockdown" && CBZ.body && CBZ.body.hit) CBZ.body.hit(a, { fromX: fx, fromZ: fz, force: 5, knockdown: 1 });
          if (!a.rage && R) { a.rage = R; a.state = "fight"; a.alarmed = Math.max(a.alarmed || 0, 6); }
        }
      } else if ((a.hp -= m.dmg) <= 0) {
        CBZ.cityKillPed && CBZ.cityKillPed(a, { fromX: fx, fromZ: fz, force: m.melee ? 7 : 6, fling: m.melee ? 4 : 3 }, m.melee ? "beaten to death" : (m.head ? "headshot" : "shot"));
      } else {
        CBZ.body && CBZ.body.hit && CBZ.body.hit(a, { fromX: fx, fromZ: fz, force: m.melee ? 5 : (m.head ? 6.5 : 4.5), knockdown: m.melee && Math.random() < 0.3 ? 1 : 0 });
        const B = (CBZ.CITY && CBZ.CITY.aggro) || {};
        if (!a.rage && R) {
          if (a.armed || a.aggr >= (B.bold || 0.5)) { a.rage = R; a.state = "fight"; a.alarmed = Math.max(a.alarmed || 0, 6); }
          else { a.state = "flee"; a.alarmed = Math.max(a.alarmed || 0, 6); }
        }
      }
    }
    // violence near witnesses raises the SHARED heat, attributed at the attacker's spot
    if (CBZ.cityCrime) CBZ.cityCrime(m.k === "cop" ? 110 : (m.melee ? 22 : 45), { x: fx, z: fz, type: m.melee ? "assault" : "shots-fired" });
    if (CBZ.cityAlarm && R && !m.melee) CBZ.cityAlarm(a.pos.x, a.pos.z, 16, 1, R);
  });

  // car ownership requests
  net.onEv("carReq", function (m) {
    if (!net.isHost()) return;
    const cars = CBZ.cityCars || [];
    let car = null;
    for (const c of cars) if (c.nid === m.nid) { car = c; break; }
    if (!car || car.player || car.npcDriver || car.dead) {
      net.sendEv({ e: "carDeny", to: m.id, nid: m.nid });
      return;
    }
    if (!m.have) net.sendEv({
      e: "carGrant", to: m.id, nid: car.nid,
      m: net.carModel(car.model), p: net.carPaint(car),
      x: car.pos.x, z: car.pos.z, h: car.heading || 0,
    });
    knownGone.push(car.nid);
    const idx = cars.indexOf(car);
    if (idx >= 0) cars.splice(idx, 1);
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
  });

  net.carModelOf = modelOf; net.carLook = function (nid) { return carInfo.get(nid) || null; };
  function modelOf(m) { return m && typeof m === "object" ? m : m && CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName(m) : null; }
  net.onEv("carRel", function (m) {
    if (!net.isHost() || !CBZ.cityMakeCar) return;
    try {
      const car = CBZ.cityMakeCar(m.x, m.z, m.h || 0, false, modelOf(m.m), 0.3, m.p);
      car.ai = false; car.v = 0; car.vx = car.vz = 0; car.stolen = true;
    } catch (e) { console.error("[net] carRel", e); }
  });

  // ---- physics events out to guests ----------------------------------------
  // A body going ragdoll on the host is broadcast so every screen sees the
  // same launch (ragdoll.js calls this); nid rides in BOTH id and nid — the
  // relay stamps the sender into id on broadcast evs.
  const _rp = [0, 0, 0], _rd = [0, 0, 0];
  function pack3(v, out) {
    if (!v) { out[0] = out[1] = out[2] = 0; return out; }
    if (v.x !== undefined) { out[0] = r2(v.x); out[1] = r2(v.y); out[2] = r2(v.z); }
    else { out[0] = r2(v[0]); out[1] = r2(v[1]); out[2] = r2(v[2]); }
    return out;
  }
  function r2(n) { return Math.round((n || 0) * 100) / 100; }
  CBZ.netRagEmit = function (a, p, d, imp) {
    if (!net.isHost() || !a || !a.nid) return;
    net.sendEv({ e: "rag", id: a.nid, nid: a.nid, p: pack3(p, _rp), d: pack3(d, _rd), imp: r2(imp) });
  };

  // every fresh wall hole on the host replicates (cityFracture lands in
  // parallel — poll-assign its onHole from the snapshot tick until it exists)
  let frxHooked = false;
  function hookFracture() {
    if (frxHooked || !CBZ.cityFracture) return;
    frxHooked = true;
    const prev = CBZ.cityFracture.onHole;
    CBZ.cityFracture.onHole = function (hole) {
      if (typeof prev === "function") try { prev(hole); } catch (e) {}
      if (net.isHost()) net.sendEv({ e: "frx", hole });
    };
  }

  // every building collapse/rebuild on the host replicates (same lazy-poll
  // wrap as hookFracture above — cityDemolition lands in parallel)
  let demoHooked = false;
  function hookDemolition() {
    if (demoHooked || !CBZ.cityDemolition) return;
    demoHooked = true;
    const prev = CBZ.cityDemolition.onEvent;
    CBZ.cityDemolition.onEvent = function (ev) {
      if (typeof prev === "function") try { prev(ev); } catch (e) {}
      if (!net.isHost()) return;
      if (ev.t === "destroy") net.sendEv({ e: "bldx", x: ev.x, z: ev.z, at: ev.at });
      else if (ev.t === "rebuild") net.sendEv({ e: "bldr", x: ev.x, z: ev.z });
    };
  }

  // ============================ GUEST SIDE =================================
  /* A GUEST CASTS NOBODY. The host's people stand on every street of the room, near each
     guest too (city/peds.js keeps them awake round him), and are drawn here from his word.
     The city's later casts (mayors, families, the police at their desks, the Secret
     Service) did not know of that: each made its own hundred people here, in the
     seconds of the join, and every one of them stood in the room twice. */
  if (CBZ.cityMakePed) { const make = CBZ.cityMakePed; CBZ.cityMakePed = function () { return net.noSim() ? null : make.apply(this, arguments); }; }
  const pup = { peds: new Map(), cars: new Map() }; // nid -> puppet
  const pedInfo = new Map(); // nid -> meta {nm,o,s,c,sw}
  const carInfo = new Map(); // nid -> {m: model, p: paint, d: dents}

  function dress(ch, look) {
    if (!look || !CBZ.cityRecolorRig) return;
    const fit = !look.f ? null : typeof look.f === "object" ? look.f : CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog()[look.f] : null, c = fit && fit.colors || look.c;
    if (c) try { CBZ.cityRecolorRig(ch, c, fit); } catch (e) { console.error("[net] clothes", e); }
  }
  function makePedPuppet(nid) {
    const info = pedInfo.get(nid) || { nm: "Someone", o: 0x555a66, s: 0xc68642, c: 0 };
    const cop = !!info.c, look = info.l;
    const torso = cop ? (info.sw ? 0x18181f : 0x1d2e55) : info.o;
    const legs = cop ? 0x16213d : 0x2a2e38;
    const plain = { legs, torso, collar: torso, arms: torso, skin: info.s, hair: 0x222222, shoes: 0x2b2b2b };
    const ch = look && look.l && CBZ.cityRigOf ? CBZ.cityRigOf(look.l, look.s) : CBZ.makeCharacter(plain);
    dress(ch, look);
    const P = {
      nid, netKind: cop ? "cop" : "ped", kind: cop ? "cop" : "civilian", swat: !!(cop && info.sw),
      name: info.nm, char: ch, ch, group: ch.group, pos: ch.group.position,
      hp: 100, dead: false, ko: 0, way: net.track(), _deadPosed: false, weapon: info.g || null, armed: false,
    };
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root) root.add(ch.group);
    if (info.mb && CBZ.mobNet) { P.mb = info.mb; P.mbOn = CBZ.mobNet.body(P.mb, P); }
    pup.peds.set(nid, P);
    return P;
  }

  function makeCarPuppet(nid) {
    let vis = null;
    const I = carInfo.get(nid) || {};
    try { vis = CBZ.cityBuildAmbientCarVisual ? CBZ.cityBuildAmbientCarVisual(I.m || undefined, I.p) : null; } catch (e) {}
    if (!vis) return null;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root) root.add(vis);
    const C = { nid, group: vis, way: net.track(), lastSeen: performance.now() };
    pup.cars.set(nid, C);
    return C;
  }

  /* A PARKED CAR IS PARKED ON BOTH MACHINES. The town puts the same cars at the same kerbs
     everywhere, and the host tells of his as well: each stood twice in one place, a hundred
     and twenty of them round a guest. The guest's own is the host's from now on. Who gets
     into it takes it out of the host's street (carReq, have), and gives it back as any other. */
  function adoptCar(nid, r) {
    const I = carInfo.get(nid) || {}, name = I.m && I.m.name || I.m || 0;
    for (const c of CBZ.cityCars || []) {
      if (c._netNid || c.player || c.dead || !c.group || c._netOwned) continue;
      const dx = c.pos.x - r[1], dz = c.pos.z - r[2];
      if (dx * dx + dz * dz > 2.2 || name && c.model && c.model.name !== name) continue;
      c._netNid = nid;
      const C = { nid, group: c.group, car: c, way: net.track(), lastSeen: performance.now() };
      pup.cars.set(nid, C);
      return C;
    }
    return null;
  }
  CBZ.netPuppetCar = function (nid) { return pup.cars.get(nid) || null; };

  net.crowdBodies = function () { for (const P of pup.peds.values()) if (P.mb && !P.mbOn) P.mbOn = CBZ.mobNet.body(P.mb, P); };      // (their crowd has come after them)
  function dropPedPuppet(nid) {
    const P = pup.peds.get(nid);
    if (P && P.mb) CBZ.mobNet.unbody(P.mb, P);
    if (P && P.group && P.group.parent) P.group.parent.remove(P.group);
    pup.peds.delete(nid);
  }
  function dropCarPuppet(nid) {
    const C = pup.cars.get(nid);
    pup.cars.delete(nid);
    if (C && C.car) {
      C.car._netNid = 0;
      if (C.car.player || C.car._netOwned) return;             // (I sit in it)
      const i = (CBZ.cityCars || []).indexOf(C.car); if (i >= 0) CBZ.cityCars.splice(i, 1);
    }
    if (C && C.group && C.group.parent) C.group.parent.remove(C.group);
  }
  function clearAllPuppets() {
    for (const nid of [...pup.peds.keys()]) dropPedPuppet(nid);
    for (const nid of [...pup.cars.keys()]) dropCarPuppet(nid);
    pedInfo.clear(); carInfo.clear(); waiting.clear();
  }
  net.on("_clearPuppets", clearAllPuppets);
  net.on("_offline", clearAllPuppets);

  net.onEv("meta", function (m) {
    if (!net.guest()) return;
    for (const p of m.peds || []) {
      pedInfo.set(p.i, p);
      const P = pup.peds.get(p.i);
      if (P) { if (!P.dead) dress(P.ch, p.l); P.weapon = p.g || null; }        // (he has changed his clothes)
    }
    for (const c of m.cars || []) carInfo.set(c.i, c);
    for (const nid of m.gone || []) { waiting.delete(nid); dropPedPuppet(nid); dropCarPuppet(nid); }
  });

  // hitscan targets for the guest's gun (shootable puppets)
  CBZ.netPuppetTargets = function (out) {
    if (!net.guest()) return out;
    for (const P of pup.peds.values()) if (!P.dead && P.group) out.push(P);
    return out;
  };
  // puppet lookup for net-driven physics (ragdoll.js maps a rag event's id to
  // a rig: puppets expose the same ch/char/group/pos surface as a real ped)
  CBZ.netPuppetByNid = function (nid) { return pup.peds.get(nid) || null; };

  // host ragdolled a ped: launch the same puppet here instead of letting it
  // glide on interp — the kill should look as violent on every screen
  const _rv1 = new THREE.Vector3(), _rv2 = new THREE.Vector3();
  net.onEv("rag", function (m) {
    if (!net.guest() || g.mode !== "city") return;
    const nid = m.nid != null ? m.nid : m.id;
    const P = pup.peds.get(nid);
    if (!P) return;
    P.dead = true;      // the rag ev outruns the snapshot row that flips the flag
    P.netRag = true;    // physics owns the body now — interp lets go
    let ok = false;
    if (CBZ.cityRagdollNet) try { ok = !!CBZ.cityRagdollNet(P, m.p, m.d, m.imp || 0); } catch (e) {}
    if (!ok && P.ch && CBZ.cityRagdoll && m.p && m.d) {
      _rv1.set(m.p[0] || 0, m.p[1] || 0, m.p[2] || 0);
      _rv2.set(m.d[0] || 0, m.d[1] || 0, m.d[2] || 0);
      try { ok = !!CBZ.cityRagdoll(P, _rv1, _rv2, m.imp || 0); } catch (e) {}
    }
    if (!ok) P.netRag = false; // no ragdoll took the body — interp + deathPose keep it
  });

  // (it comes while my own town is still being built)
  let town = null;
  net.onEv("town", function (m) { town = m; });
  if (CBZ.onAlways) CBZ.onAlways(46.31, function () {
    if (!town || !net.guest() || g.mode !== "city" || g.state !== "playing") return;
    const T = town; town = null;
    if (T.p != null && CBZ.paceTime) CBZ.paceTime(T.p);          // (what has fallen is rebuilt by this clock)
    try { if (T.f && CBZ.cityFracture.apply) CBZ.cityFracture.apply(T.f); } catch (e) { console.error("[net] town", e); }
    try { if (T.b && T.b.length) net.houseStrike(T.b); if (T.s && CBZ.structure.apply) CBZ.structure.apply(T.s); } catch (e) { console.error("[net] town", e); }
    try { if (T.d && CBZ.cityDemolition.apply) CBZ.cityDemolition.apply(T.d); } catch (e) { console.error("[net] town", e); }
  });

  // host blew a hole in a wall: stamp the same hole here
  net.onEv("frx", function (m) {
    if (!net.guest() || !m.hole) return;
    if (CBZ.cityFracture && CBZ.cityFracture.applyOne) try { CBZ.cityFracture.applyOne(m.hole); } catch (e) {}
  });

  // host collapsed/rebuilt a building: mirror it here (silent — ledger.has
  // inside demolition.js already makes both idempotent, no extra state needed)
  net.onEv("bldx", function (m) {
    if (!net.guest() || !CBZ.cityDemolition) return;
    try { CBZ.cityDemolition.applyOne({ x: m.x, z: m.z, at: m.at }); } catch (e) {}
  });
  net.onEv("bldr", function (m) {
    if (!net.guest() || !CBZ.cityDemolition) return;
    try { CBZ.cityDemolition.rebuildAt({ x: m.x, z: m.z }); } catch (e) {}
  });

  // what a row says of him
  function tell(P, r, n) {
    P.way.push(n, { x: r[1], y: r[7] || 0, z: r[2], h: r[3], s: r[4] });
    const fl = r[5] | 0;
    P.hp = r[6];
    P.ko = (fl & 4) ? 1 : 0;
    if (P.armed !== !!(fl & 8)) { P.armed = !!(fl & 8); if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(P); } catch (e) {} }      // (the gun in his hand)
    if (P.ch) P.ch.handsUp = !!(fl & 2);
    // (how he fell comes in its own word, net/netseen.js "down" and "rag"; who was dead before I came lies there)
    if (fl & 1) { P.dead = true; if (!P.deadAt) P.deadAt = performance.now() - (P.way.length() > 1 ? 0 : 1e4); }
    else if (P.lies && !P.ko && !P.dead) { P.lies = false; if (CBZ.bodyFall) CBZ.bodyFall.getUp(P); P.rises = true; }
  }
  /* A BODY IS SOME MILLISECONDS OF WORK, and a street of them comes in one word. Behind the
     loading card they are made as fast as it goes, in play one a picture, the nearest first. */
  const waiting = new Map();                  // nid -> his latest row
  const SPAWN_MAX_D2 = 125 * 125;
  const PUP_HIDE_D2 = 121 * 121, PUP_SHOW_D2 = 103 * 103;
  const PUP_BACK_D2 = 18 * 18, PUP_KO_SETTLED_D2 = 58 * 58, PUP_SHARE_D2 = 16 * 16;
  const CAR_HIDE_D2 = 220 * 220, CAR_SHOW_D2 = 200 * 200;
  const _camFwd = new THREE.Vector3();
  let _seenSeq = 0, _puppetFrame = 0;
  function bringPeople() {
    if (!waiting.size || !CBZ.makeCharacter) return;
    const cardUp = !!CBZ.cardUp;
    if (!cardUp && CBZ.frameWorkMs > 24) return;
    const P0 = CBZ.player.pos, t0 = performance.now();
    do {
      let near = null, nd = 1e18;
      for (const r of waiting.values()) {
        const dx = r[1] - P0.x, dz = r[2] - P0.z, d = dx * dx + dz * dz;
        if (d < nd) { nd = d; near = r; }
      }
      if (!near || (!cardUp && nd > SPAWN_MAX_D2)) break;
      waiting.delete(near[0]);
      const P = makePedPuppet(near[0]);
      P.group.position.set(near[1], near[7] || 0, near[2]); P.group.rotation.y = near[3] || 0; P._lastSeen = t0;
      tell(P, near, near.n);
    } while (waiting.size && cardUp && performance.now() - t0 < 1500);
  }

  function eatWorldRows(rows, stamp, n) {
    for (const r of rows || []) {
      const nid = r[0];
      const P = pup.peds.get(nid);
      if (!P) { r.n = n; waiting.set(nid, r); continue; }           // (made in the next pictures, the nearest first)
      P._seenSeq = stamp;
      tell(P, r, n);
    }
  }

  let worldClock = null, worldOf = 0;
  net.on("world", function (m) {
    if (!net.guest() || g.mode !== "city") return;
    const now = performance.now();
    if (!worldClock || worldOf !== net.hostId) { worldClock = net.clock(0.6); worldOf = net.hostId; }      // (another host, another clock)
    worldClock.heard(m.n);
    const stamp = ++_seenSeq;
    eatWorldRows(m.pd, stamp, m.n);
    eatWorldRows(m.cp, stamp, m.n);
    for (const r of m.cr || []) {
      const nid = r[0];
      let C = pup.cars.get(nid);
      if (!C) {
        C = adoptCar(nid, r) || makeCarPuppet(nid);
        if (!C) continue;
        if (!C.car) { C.group.position.set(r[1], r[5] || 0, r[2]); C.group.rotation.y = r[3] || 0; }
        if (net.dentsOf) net.dentsOf(C, (carInfo.get(nid) || {}).d);
      }
      C._seenSeq = stamp;
      C.lastSeen = now;
      C.way.push(m.n, { x: r[1], y: r[5] || 0, z: r[2], h: r[3], v: r[4] });
    }
    // anything the host stopped reporting for a while is gone (despawn/grant)
    for (const [nid, P] of pup.peds) {
      if (P._seenSeq === stamp) P._lastSeen = now;
      else if (now - (P._lastSeen || (P._lastSeen = now)) > 4000) dropPedPuppet(nid);
    }
    for (const [nid, C] of pup.cars) {
      if (C._seenSeq !== stamp && now - C.lastSeen > 4000) dropCarPuppet(nid);
    }
    // shared heat: stars shown on the guest HUD mirror the host's world
    g.wanted = m.w | 0;
  });

  // where the host's people and cars are drawn (net.js clock and track)
  if (CBZ.onAlways) CBZ.onAlways(46.3, function (dt) {
    if (!net.guest() || g.mode !== "city" || !worldClock) return;
    const t = worldClock.time();
    bringPeople();
    const cam = CBZ.camera;
    const pp = CBZ.player && CBZ.player.pos;
    const cx = cam ? cam.position.x : (pp ? pp.x : 0);
    const cz = cam ? cam.position.z : (pp ? pp.z : 0);
    let cfx = 0, cfz = -1, hasFwd = false;
    if (cam && cam.getWorldDirection) {
      cam.getWorldDirection(_camFwd);
      const fl = Math.hypot(_camFwd.x, _camFwd.z);
      if (fl > 0.05) { cfx = _camFwd.x / fl; cfz = _camFwd.z / fl; hasFwd = true; }
    }
    const now = performance.now();
    const idleSlot = (_puppetFrame++ & 3);
    const shareGait = CBZ.gait && CBZ.gait.share;
    for (const P of pup.peds.values()) {
      if (P.netRag) continue; // ragdoll physics owns this body now
      if (P.dead && !P.lies && CBZ.bodyFall && now - P.deadAt > 350) { const q = P.way.last(); P.group.position.set(q.x, q.y || 0, q.z); P.lies = !!CBZ.bodyFall.start(P, { dead: true, hold: true, force: 0, alreadyLying: now - P.deadAt > 5000 }); }
      if ((P.lies || P.rises) && CBZ.bodyFall) { if (CBZ.bodyFall.active(P)) { CBZ.bodyFall.tick(P, dt); continue; } P.rises = false; if (P.dead) continue; }
      const s = P.way.at(t, dt);
      if (!s) continue;
      P.group.position.set(s.x, s.y, s.z);
      const dx = s.x - cx, dz = s.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > PUP_HIDE_D2) P.group.visible = false;
      else if (d2 < PUP_SHOW_D2) P.group.visible = true;
      if (!P.dead) {
        P.group.rotation.y = s.h;
        if (!P.group.visible) continue;
        const firing = !!(P.armed && P.firedAt && now - P.firedAt < 1600);
        if (CBZ.animChar || shareGait) {
          const outCulled = P._outN > 8 && !firing;
          const behind = hasFwd && !firing && d2 > PUP_BACK_D2 && (dx * cfx + dz * cfz) < -0.55 * Math.sqrt(d2);
          const koSettled = P.ko > 0 && d2 > PUP_KO_SETTLED_D2;
          if (!outCulled && !behind && !koSettled) {
            const spd = s.s || 0;
            if (spd > 0.05) {
              P._idleDt = 0;
              P._idleX = s.x; P._idleZ = s.z; P._idleH = s.h;
              if (d2 > PUP_SHARE_D2 && !firing && shareGait) shareGait(P.ch, spd, dt, true);
              else if (CBZ.animChar) CBZ.animChar(P.ch, spd, dt);
            } else {
              const hu = !!(P.ch && P.ch.handsUp);
              const moved = P._idleX === undefined ||
                Math.abs(s.x - P._idleX) > 0.004 ||
                Math.abs(s.z - P._idleZ) > 0.004 ||
                Math.abs(s.h - P._idleH) > 0.01 ||
                P._idleHU !== hu;
              if (moved || firing) {
                P._idleDt = 0;
                P._idleX = s.x; P._idleZ = s.z; P._idleH = s.h; P._idleHU = hu;
                if (CBZ.animChar) CBZ.animChar(P.ch, spd, dt);
              } else {
                P._idleDt = (P._idleDt || 0) + dt;
                if ((P.nid & 3) === idleSlot && CBZ.animChar) {
                  const banked = Math.min(0.25, P._idleDt);
                  P._idleDt = 0;
                  CBZ.animChar(P.ch, 0, banked);
                }
              }
            }
          }
        }
        if (firing && CBZ.actorReadyPose) CBZ.actorReadyPose(P, dt);      // (he is shooting)
      }
    }
    for (const C of pup.cars.values()) {
      const s = C.way.at(t, dt);
      if (!s) continue;
      if (C.car) {                       // (it stands here as it stands there: only when somebody drives it off does it move)
        if (C.car.player || Math.hypot(s.x - C.car.pos.x, s.z - C.car.pos.z) < 0.35) continue;
        C.car.pos.x = s.x; C.car.pos.z = s.z; C.car.heading = s.h;
      }
      C.group.position.set(s.x, s.y, s.z);
      C.group.rotation.y = s.h; if (C._body) C._body.v = s.v || 0;
      if (!C.car) {
        const dx = s.x - cx, dz = s.z - cz, d2 = dx * dx + dz * dz;
        if (d2 > CAR_HIDE_D2) C.group.visible = false;
        else if (d2 < CAR_SHOW_D2) C.group.visible = true;
      }
    }
  });

  // ---- guest car entry: ownership request ---------------------------------
  let pendingCar = 0;
  function nearestPuppetCar(x, z, maxd) {
    let best = null, bd = maxd * maxd;
    for (const C of pup.cars.values()) {
      if (C.car) continue;                                      // (a car of mine as well: the city's own hand on its door)
      const dx = C.group.position.x - x, dz = C.group.position.z - z;
      const dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = C; }
    }
    return best;
  }

  addEventListener("keydown", function (e) {
    if (!net.guest() || g.mode !== "city" || g.state !== "playing") return;
    if (e.key.toLowerCase() !== "f" || e.repeat || CBZ.player.driving || pendingCar) return;
    const C = nearestPuppetCar(CBZ.player.pos.x, CBZ.player.pos.z, 4.0);
    if (!C) return;
    pendingCar = C.nid;
    net.sendEv({ e: "carReq", to: net.hostId, nid: C.nid });
    setTimeout(function () { pendingCar = 0; }, 1500);
  });

  net.onEv("carGrant", function (m) {
    pendingCar = 0;
    if (!net.guest() || !CBZ.cityMakeCar) return;
    dropCarPuppet(m.nid);
    try {
      const car = CBZ.cityMakeCar(m.x, m.z, m.h || 0, false, modelOf(m.m), 0, m.p);
      car.ai = false; car._netOwned = true; car.stolen = true;
      if (CBZ.cityEnterVehicle) CBZ.cityEnterVehicle(car);
    } catch (e) { console.error("[net] carGrant", e); }
  });
  net.onEv("carDeny", function () {
    pendingCar = 0;
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Someone beat you to that car", 1.4);
  });

  // I have got into one that stands in both streets: it is out of the host's now
  if (CBZ.onAlways) CBZ.onAlways(46.32, function () {
    const c = net.guest() && CBZ.player.driving ? CBZ.player._vehicle : null;
    if (!c || !c._netNid) return;
    net.sendEv({ e: "carReq", to: net.hostId, nid: c._netNid, have: 1 });
    pup.cars.delete(c._netNid); c._netNid = 0; c._netOwned = true; c.stolen = true;
  });

  // returning the car to the host sim on exit. The car you step out of stays
  // VISIBLE as a local "ghost" until the host's re-created car shows up in the
  // snapshot stream (or 2.5s passes) — no blink-out-of-existence.
  let ghost = null; // {group, x, z, until}
  function hookExit() {
    if (!CBZ.cityExitVehicle || CBZ.cityExitVehicle._netWrapped) return;
    const orig = CBZ.cityExitVehicle;
    const wrapped = function () {
      const car = CBZ.player._vehicle;
      orig();
      if (net.guest() && car && car._netOwned) {
        net.sendEv({ e: "carRel", to: net.hostId, m: net.carModel(car.model), p: net.carPaint(car), x: car.pos.x, z: car.pos.z, h: car.heading || 0 });
        const idx = (CBZ.cityCars || []).indexOf(car);
        if (idx >= 0) CBZ.cityCars.splice(idx, 1);
        if (car.group) {
          if (ghost && ghost.group && ghost.group.parent) ghost.group.parent.remove(ghost.group);
          ghost = { group: car.group, x: car.pos.x, z: car.pos.z, until: performance.now() + 2500 };
        }
      }
    };
    wrapped._netWrapped = true;
    CBZ.cityExitVehicle = wrapped;
  }
  if (typeof addEventListener === "function") addEventListener("load", hookExit);
  setTimeout(hookExit, 0);

  function dropGhostIfCovered(now) {
    if (!ghost) return;
    let covered = now > ghost.until;
    if (!covered) {
      for (const C of pup.cars.values()) {
        const dx = C.group.position.x - ghost.x, dz = C.group.position.z - ghost.z;
        if (dx * dx + dz * dz < 16) { covered = true; break; }
      }
    }
    if (covered) {
      if (ghost.group && ghost.group.parent) ghost.group.parent.remove(ghost.group);
      ghost = null;
    }
  }

  // ---- COLLISIONS: networked bodies are SOLID -------------------------------
  // The local sim never sees puppet cars / remote players, so without this you
  // phase through your friend and through every host-synced car — the #1
  // "feels glitchy" read. Cheap push-outs after movement resolves:
  //   on foot: circle-vs-remote-player + circle-vs-oriented-car-box (puppet
  //   cars on guests, every remote driver's car everywhere) — and a FAST car
  //   that catches you runs you down for real.
  let runOverCD = 0;
  function pushOutOfCar(P, cx, cz, h, dims, v) {
    const hw = ((dims && dims.width) || 2.0) * 0.5 + 0.42;   // + player radius
    const hl = ((dims && dims.length) || 4.4) * 0.5 + 0.42;
    const s = Math.sin(h), c = Math.cos(h);
    const dx = P.pos.x - cx, dz = P.pos.z - cz;
    // world -> car-local frame (inverse of a Three.js rotation.y by h)
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return false;
    // push along the axis of least penetration, rotated back to world
    const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
    if (px < pz) {
      const d = lx >= 0 ? px : -px;
      P.pos.x += d * c;
      P.pos.z += -d * s;
    } else {
      const d = lz >= 0 ? pz : -pz;
      P.pos.x += d * s;
      P.pos.z += d * c;
    }
    // a fast car that reaches you = run down
    if (Math.abs(v || 0) > 7 && runOverCD <= 0) {
      runOverCD = 0.9;
      const vmag = Math.abs(v);
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(Math.min(150, 10 + vmag * 4.5), cx, cz, "run over", false, null, vmag < 16);
      if (CBZ.body && CBZ.body.knockdown && CBZ.city && CBZ.city.playerActor && !CBZ.body.busy(CBZ.city.playerActor)) {
        CBZ.body.knockdown(CBZ.city.playerActor, { fromX: cx, fromZ: cz, force: Math.min(10, vmag * 0.5), t: 1.1 });
      }
    }
    return true;
  }

  if (CBZ.onUpdate) CBZ.onUpdate(45.6, function (dt) {
    if (!net.active || g.mode !== "city") return;
    runOverCD -= dt;
    dropGhostIfCovered(performance.now());
    const P = CBZ.player;
    if (P.dead || P.driving) return;
    // remote players are solid
    if (CBZ.netRemoteList) {
      _remotes.length = 0;
      const remotes = CBZ.netRemoteList(_remotes);
      for (const R of remotes) {
        if (R.dead || R.driving || !R.group) continue;
        const dx = P.pos.x - R.group.position.x, dz = P.pos.z - R.group.position.z;
        const d2 = dx * dx + dz * dz;
        const min = 0.8;
        if (d2 > 0.0001 && d2 < min * min) {
          const d = Math.sqrt(d2), push = (min - d);
          P.pos.x += (dx / d) * push;
          P.pos.z += (dz / d) * push;
        }
      }
      // a remote driver's car is solid AND dangerous
      for (const R of remotes) {
        if (!R.driving || !R.carVis) continue;
        const dims = R.carVis.userData && R.carVis.userData.vehicleDims;
        const last = R.carWay.last();
        pushOutOfCar(P, R.carVis.position.x, R.carVis.position.z, R.carVis.rotation.y, dims, last ? last.v : 0);
      }
    }
    // puppet traffic is solid (guests; the host's real cars already collide)
    if (net.guest()) {
      for (const C of pup.cars.values()) {
        if (C.car) continue;
        const dims = C.group.userData && C.group.userData.vehicleDims;
        const last = C.way.last();
        pushOutOfCar(P, C.group.position.x, C.group.position.z, C.group.rotation.y, dims, last ? last.v : 0);
      }
    }
  });
})();
