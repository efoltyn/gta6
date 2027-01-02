/* ============================================================
   net/networld.js — the shared LIVING CITY. FiveM-style split:
   the elected sim-host's browser runs the real NPC/traffic/cop
   simulation (all 400 Math.randoms stay right where they are)
   and broadcasts:
     - meta  (reliable, on join + as entities appear): who each
       ped IS — name, outfit colors, cop-ness; which car model
     - world (10Hz, and at once when somebody near a guest does
       other than he was doing): positions/heading/speed/hp/flags for every
       ped, cop and car — on servers with the targeted relay
       (feat "to") each guest gets only the world NEAR them
       (180u in / 210u out + grace), FiveM-style scoping
   Guests never simulate: they render predicted PUPPETS (net.js track) that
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
  let snapAcc = 0, quickAcc = 0;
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
    // (a body made up as somebody, city/streetlife.js: as whom; and the clothes that go with that look are the same everywhere)
    const k = ch && ch._paint || undefined, by = k && ch._lookOn && String(W && W.id).startsWith("look");
    return { l: o, s: L.seed, k: k, f: by ? 1 : W ? W.id && all[W.id] === W ? W.id : bare(W, 0) : 0, c: !W && ch && ch._wearsIn ? bare(ch._wearsIn, 0) : undefined };
  }
  // the plain values of a record, three deep
  function bare(r, d) {
    if (Array.isArray(r)) return d > 2 ? undefined : r.slice(0, 24).map(function (v) { return v && typeof v === "object" ? bare(v, d + 1) : typeof v === "function" ? undefined : v; });
    const o = {}; for (const k in r) { const v = r[k], t = typeof v; if (v == null || t === "function" || k.charAt(0) === "_") continue; if (t !== "object") o[k] = v; else if (d < 3 && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)) o[k] = bare(v, d + 1); }
    return o;
  }
  function inPlayerCar(c) {
    return c.player || (CBZ.player?.driving && CBZ.player._vehicle === c);
  }
  // Publish the chair on the reliable appearance channel. A chauffeured
  // player's car already travels with their state, even as a passenger.
  function updateRide(p) {
    const c = p.inCar, slot = c && p._npcAttached && (p._npcAttached.anchor?.carSeat || p._mcSlot);
    const id = slot && c.nid && !c.dead ? (inPlayerCar(c) ? 0 : c.nid) : null;
    const prev = p._netRide;
    if (id == null ? !prev : prev?.[0] === id && prev[1] === slot) return false;
    p._netRide = id == null ? undefined : [id, slot];
    return true;
  }
  function pedMeta(p, isCop) {
    p._netGun = p.weapon || null; p._netKit = p._armorKit || null;
    return {
      ak: p._armorKit && p._armorKit.length ? p._armorKit : undefined,      // (the vest and the helmet he has on)
      l: lookOf(p) || undefined, g: p.weapon || undefined, mb: p._mob && CBZ.mobNet ? CBZ.mobNet.tag(p) : undefined,      // (one of a crowd: which, and which one of it)
      ride: p._netRide, gg: p.gang || undefined,
      rs: CBZ.riotShield && CBZ.riotShield.of(p) ? CBZ.riotShield.of(p).S.kind : undefined,
      i: p.nid, nm: isCop ? (CBZ.cityBadgeName && CBZ.cityBadgeName(p) || p.name || "Officer") : (p.name || "Citizen"),
      o: p.outfit != null ? p.outfit : 0x555a66, s: p.skin != null ? p.skin : 0xba8b6f,
      c: isCop ? 1 : 0, sw: p.swat ? 1 : 0,
      nw: p._cameAt && CBZ.now - p._cameAt < 4000 ? 1 : undefined,      // (he has just been given a body in the street: nobody may see him come)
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
  // While the cab itself draws the seated guards, do not also stream their
  // seat-local transforms as people standing on the road.
  function armoredSeats(c) {
    let mask = 0;
    for (const p of c.armoredGuards || []) {
      if (!p || p.inCar !== c) continue;
      mask |= p._occSeat?.slot === "driver" || c.npcDriver === p ? 1 : 2;
    }
    return mask;
  }
  function carMeta(c) { const m = { i: c.nid, m: net.carModel(c.model), p: net.carPaint(c) }; if (c._dents) m.d = c._dents; if (c._carBomb) m.b=1; if (c._netDriven) m.a=1; if (c._netGone) m.g=c._netGone; if (c.armoredTruck) m.cab = armoredSeats(c); const w = net.wearNow && net.wearNow(c); if (w) m.w = w; return m; }      // (a: somebody drives it)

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
  const _rowPool = new Map(); // nid -> reusable row array (zero per-tick array alloc)
  const _ents = new Map(); // nid -> live entity this tick (meta on scope-enter)

  const cm = function (v) { return Math.round(v * 100) / 100; };
  // (its height too, when it is not on the flat)
  function rowUp(row, len, y) { if (Math.abs(y) > 0.015) row[len] = Math.round(y * 50) / 50; else if (row.length !== len) row.length = len; return row; }
  /* Whoever is stepped only every few pictures is said to be where he has got to since, not where he was
     last set down: told as he stands, he stood and leapt, and everybody who heard it saw him do it. */
  let _px = 0, _pz = 0;
  function placeOf(p) {
    _px = p.pos.x; _pz = p.pos.z; const M = p._mv, age = M && M.gs > 0.2 && !p.dead && !(p.ko > 0) ? CBZ.now - p._stepT : 0;
    if (age > 1 && age < 500) { const k = age / 1000 * Math.min(1, M.gs / (M.speed || M.gs)); _px += M.vx * k; _pz += M.vz * k; }
  }
  function rowPed(p) {
    let fl = 0, row = _rowPool.get(p.nid);
    if (p.dead) fl |= 1;
    if (p.char && p.char.handsUp) fl |= 2;
    if (p.ko > 0) fl |= 4;
    if (p.armed && !p._holstered && !p.dead) { fl |= 8; if (CBZ.gunDiscipline && CBZ.gunDiscipline.drawn(p)) fl |= 16; }      // (16: and it is in his hand)
    if (!row) { row = [p.nid, 0, 0, 0, 0, 0, 0]; _rowPool.set(p.nid, row); }
    placeOf(p); row[1] = cm(_px); row[2] = cm(_pz); row[3] = cm(p.group.rotation.y || 0); row[4] = Math.round((p.speed || 0) * 10) / 10; row[5] = fl; row[6] = Math.round(p.hp || 0);
    return rowUp(row, 7, (p._netRide ? p.pos.y : p.group.position.y) || 0);
  }
  function rowCar(c) {
    let row = _rowPool.get(c.nid);
    if (!row) { row = [c.nid, 0, 0, 0, 0]; _rowPool.set(c.nid, row); }
    row[1] = cm(c.pos.x); row[2] = cm(c.pos.z); row[3] = cm(c.heading || 0); row[4] = Math.round((c.v || 0) * 10) / 10;
    return rowUp(row, 5, c.group ? c.group.position.y || 0 : 0);
  }
  function packInto(list, rows) {
    for (const p of list || []) {
      if (!p.nid || !p.group || (p.armoredGuard && p.inCar?.armoredTruck)) continue;
      // SWAT and carjackers can be represented solely by the cab until
      // they step out. Never show the hidden actor standing in the cab.
      if (p.inCar && !p.group.visible && !p._npcAttached &&
          (p._swatPassenger || p.inCar.npcDriver === p)) continue;
      const movedSeat = updateRide(p);
      rows.set(p.nid, rowPed(p));
      _ents.set(p.nid, p);
      // (another gun in his hand, or a vest put on since they were told of him: they saw the one he had before, or none)
      const other = p._netGun !== undefined && ((p.weapon || null) !== p._netGun || (p._armorKit || null) !== p._netKit);
      if (other) { p._netGun = p.weapon || null; p._netKit = p._armorKit || null; }
      if (movedSeat || other || (p.char && p._netDress !== undefined && p.char._dressN !== p._netDress)) {
        p._netDress = p.char?._dressN; changed.push(p);
      }
    }
  }
  const changedCars = [];                   // whose driver has got in or out
  const changed = [];                       // who wears something else than when he was last told of

  // its painted people are in it: it drives, or its crew stands by in it (a patrol at the kerb), or they have not got out of the wreck yet
  function manned(c) {
    return !c._drvOut && (!!(c.ai && (c.road || c._routeDrive) && !c.abandoned) ||
      !!(c._crewIn || c._leaving) && c._left !== "all" && (!c.occ || c.occ.seats.some(function (s) { return !s.gone; })));
  }
  function packCarsInto(rows) {
    for (const c of CBZ.cityCars || []) {
      if (!c.nid || c.dead || inPlayerCar(c)) continue;                  // (the host's own driven car rides its state stream)
      const cab = c.armoredTruck ? armoredSeats(c) : undefined;
      const a = cab == null ? manned(c) : !!cab;
      let gone = ""; if (a && c.occ) for (const s of c.occ.seats) if (s.gone) gone += (gone ? "," : "") + s.slot;      // (who has got out of it: there he sat again)
      if (a !== !!c._netDriven || cab !== c._netSentCab || gone !== (c._netGone || "")) {
        c._netDriven = a; c._netGone = gone;
        if (cab !== c._netSentCab) c._netSentCab = cab;
        changedCars.push(c);
      }
      rows.set(c.nid, rowCar(c));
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
  /* WHAT HE CAN SEE. A guest says which way he looks and how far off a body is drawn on his screen (a phone held
     sideways: a hundred metres; a desktop: two hundred). People go out to him from twenty-five metres further than that,
     not to all alike from a hundred and eighty; and nobody is put on the street, or taken off it, before his eyes. */
  // (a car is four and a half metres long: at a hundred and eighty it came out of nowhere eight points across, before his eyes)
  const CAR_SEE = 320;
  const eyes = new Map();    // guest id -> { x, z: which way, v: how far }
  net.onEv("eye", function (m) { if (net.isHost() && Number.isFinite(m.h)) eyes.set(m.id, { x: Math.sin(m.h), z: Math.cos(m.h), v: Math.max(95, Math.min(200, +m.v || 155)) }); });
  net.on("leave", function (m) { eyes.delete(m.id); });
  // (a crowd's people are whole as far as whoever sees furthest: city/mob.js)
  net.guestsSee = function () { let v = 0; if (net.isHost()) eyes.forEach(function (E) { if (E.v > v) v = E.v; }); return v; };
  const _seers = [], _eyeAt = { matrixWorld: new THREE.Matrix4() };
  // does a guest within `r` metres stand there, or one look that way (the edge of his picture and a good turn of the head), as far as `far`
  CBZ.netFaces = function (x, z, r, far) {
    if (!net.isHost() || !net.players.size || !CBZ.netRemoteList) return false; _seers.length = 0; CBZ.netRemoteList(_seers);
    for (const Q of _seers) { const at = Q.pos; if (!at) continue; const E = eyes.get(Q.id), dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz); if (d < r || d < (far || (E ? E.v : 155) + 40) && (!E || dx * E.x + dz * E.z > d * 0.2)) return true; }
    return false;
  };
  // (a thing that is no person, core/sight.js unseen: `far` how far off it is drawn, hides(x, y, z) is it behind a wall for an eye there)
  CBZ.netSees = function (x, z, near, y, far, hides) {
    if (!net.isHost() || !net.players.size || !CBZ.netRemoteList) return false;
    _seers.length = 0; CBZ.netRemoteList(_seers);
    for (const Q of _seers) {
      const at = Q.pos; if (!at || Q.loading) continue;
      const E = eyes.get(Q.id), dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz);
      if (d < Math.max(6, near || 0)) return true;
      if (d > (far || (E ? E.v : 155) + 25) || E && dx * E.x + dz * E.z < d * 0.3 && d > 9) continue;
      const e = _eyeAt.matrixWorld.elements; e[12] = at.x - (E ? E.x * 3 : 0); e[13] = (at.y || 0) + 2.3; e[14] = at.z - (E ? E.z * 3 : 0);
      if (hides) { if (hides(e[12], e[13], e[14])) continue; }
      else if (CBZ.npcOccluded) {
        if (CBZ.npcOccluded(x, y != null ? y : CBZ.floorAt ? CBZ.floorAt(x, z) || 0 : at.y || 0, z, _eyeAt)) continue;
      }
      return true;
    }
    return false;
  };
  const scope = new Map();   // guest id -> Map(nid -> 0 (in) | grace-start ms)
  /* WHAT BECOMES OF ONE OF MINE goes to those who have him on their street. Who comes on him later has it with
     his looks ("meta") and his row. (A war three kilometres off was told to every telephone, fall by fall.) */
  net.sees = function (gid, nid) { const ents = scope.get(gid); return !!ents && ents.has(nid); };
  net.toSeers = function (nid, m) {
    if (!net.hasFeat("to")) { net.sendEv(m); return; }
    for (const [gid, ents] of scope) if (ents.has(nid) && net.players.has(gid)) net.sendEv(Object.assign({}, m, { to: gid }));
  };
  const _forced = new Set(); // nids pinned in scope for the guest being served

  // ---- DELTA SNAPSHOTS (CBZ.netDelta, default ON; set false to revert) --------
  // On a RELIABLE transport the delta baseline is simply "the last row I sent this
  // guest" — no acks/ring-buffers. We send a per-guest in-scope row only when it
  // CHANGED, or every HEAL_MS as a refresh. HEAL_MS < the guest's 4000ms absence-
  // drop, so an omitted (unchanged) entity is ALWAYS re-sent before it would time
  // out — and the guest already tolerates omissions (that is exactly how scoping
  // works), so NO apply-side change is needed. A standing crowd — which dominates a
  // packed plaza — collapses from 10Hz to ~0.5Hz per body. OFF → full rows = today.
  const SENT = new Map();    // guest id -> Map(nid -> { len, v, heal, c })
  const HEAL_MS = 2000;
  const RESEND_MS = 170;     // 2 redundant sends at 10 Hz after a change
  if (CBZ.netDelta === undefined) CBZ.netDelta = true;
  function rowDiff(prev, r) {
    const len = r.length;
    if (prev.len !== len) return true;
    const v = prev.v;
    for (let i = 1; i < len; i++) if (v[i] !== r[i]) return true;
    return false;
  }
  // (and the pace the guest takes from this row and the one before it, as net.track does)
  function copyRow(prev, r, now) {
    const len = r.length, v = prev.v;
    let ms = prev.len ? now - prev.n : 0; if (ms > 260 && Math.abs(v[4]) < 0.15) ms = 100;
    prev.vx = ms > 0 ? (r[1] - v[1]) / ms : 0; prev.vz = ms > 0 ? (r[2] - v[2]) / ms : 0; prev.n = now;
    prev.len = len;
    for (let i = 0; i < len; i++) v[i] = r[i];
  }
  // Hundreds of parked cars used to refresh together, briefly blocking
  // hits behind one large snapshot. Pull each first *unchanged* refresh
  // forward by up to 360 ms in groups of 16 consecutive ids. Neighbors
  // stay compact on the wire. This never holds a change or its resend.
  function firstHeal(nid, now) {
    return now + HEAL_MS - ((nid >>> 4) & 3) * 120;
  }
  function deltaRows(rows, sm, now) {
    if (CBZ.netDelta === false) return rows;
    const out = [];
    for (let j = 0; j < rows.length; j++) {
      const r = rows[j], nid = r[0], s = sm.get(nid);
      // (what has changed is said for 170 ms longer: 2 redundant sends at 10 Hz on the quick line)
      if (!s) {
        const ns = { len: 0, v: new Array(r.length), heal: firstHeal(nid, now), c: now, n: now, vx: 0, vz: 0 };
        copyRow(ns, r, now);
        sm.set(nid, ns);
        out.push(r);
      } else if (rowDiff(s, r)) {
        copyRow(s, r, now);
        s.heal = firstHeal(nid, now); s.c = now;
        out.push(r);
      } else if (now - s.c < RESEND_MS) {
        copyRow(s, r, now);
        out.push(r);
      } else if (now >= s.heal) {
        copyRow(s, r, now);
        s.heal = now + HEAL_MS;
        out.push(r);
      }
    }
    return out;
  }
  CBZ._netDeltaRows = deltaRows;   // test hook (tools/test-net-delta.js)
  // His line was full and the picture was thrown away (rooms.js sendWorld): what it said is said with the next
  // one. (It counted as told: who had stopped or died in it did so two seconds later.)
  function tellRows(gid, sm, m) {
    const line = net.ws && net.ws._relay, n = line && line.dropped ? line.dropped() : 0;
    net.sendTo(gid, m);
    if (line && line.dropped && line.dropped() !== n) for (const l of [m.pd, m.cp, m.cr]) for (const r of l) { const s = sm.get(r[0]); if (s) s.len = 0; }
  }

  function metaCiv(p) { return pedMeta(p, false); }
  function metaCop(p) { return pedMeta(p, true); }

  // At speed over a city, reserve the full stream for the chase. Only
  // ordinary ground motion is staggered and the delta baseline is updated
  // only when a row actually goes out. A flight never changes who is in scope.
  let worldBeat = 0;
  const chaseCars = new Set();
  function waitForPass(row, car, pilot, now) {
    const nid = row[0], last = pilot.sent.get(nid);
    if (!last || pilot.y - (row[car ? 5 : 7] || 0) < 80) return false;
    // Immediately repeat a new body and any stop or combat transition.
    const p = _ents.get(nid);
    const change = Math.sign(row[4]) !== Math.sign(last.v[4]) ||
      (!car && (row[5] !== last.v[5] || row[6] !== last.v[6]));
    const retry = last.airRetry !== false;  // also the first snapshot after entry
    last.airRetry = change;
    if (retry || change || now >= last.heal) return false;
    if (car) {
      if (chaseCars.has(nid) || p.police || p.siren || p._emergency || p._unitResp ||
          p._patrolCar || p._swatVan || p._pursuit || p._roadblock || p._arrestRide ||
          p._carBomb || p._onFire || p.player || p.stolen || p.owned ||
          p.model?.livery === "police" || p.model?.detailStyle === "ambulance" ||
          p.model?.detailStyle === "firetruck") return false;
    } else if (row[5] || p.isPlayer || p.isCop || p.kind === "cop" || p.kind === "guard" ||
               p.kind === "security" || p.milRank || p.armed || p.rage || p.curTarget ||
               p.npcTarget || p.attackCD > 0 || p.state === "fight" || p.companion) return false;
    // Cars get a shorter interval to stay within the guest's 250 ms
    // coasting window plus its interpolation delay at the usual 10 Hz.
    return (worldBeat + nid) % (car ? 3 : 4) !== 0;
  }
  function scopePass(rows, ents, gx, gz, now, outRows, metaOut, metaFn, gone, forced, pilot, v) {
    const IN2 = v ? (v + 25) * (v + 25) : SCOPE_ENTER2, OUT2 = v ? (v + 50) * (v + 50) : SCOPE_LEAVE2;
    for (const [nid, row] of rows) {
      const dx = row[1] - gx, dz = row[2] - gz;
      const d2 = dx * dx + dz * dz;
      const st = ents.get(nid), pinned = forced && forced.has(nid);
      if (d2 <= IN2 || pinned) {
        if (st === undefined) metaOut.push(metaFn(_ents.get(nid)));
        if (st !== 0) ents.set(nid, 0);
      } else if (st === undefined) continue;
      else if (d2 <= OUT2) {
        if (st !== 0) ents.set(nid, 0);
      } else if (st === 0) ents.set(nid, now);
      else if (now - st > SCOPE_GRACE) { ents.delete(nid); gone.push(nid); continue; }
      if (pilot && !pinned && st !== undefined && waitForPass(row, rows === _rowsCar, pilot, now)) continue;
      outRows.push(row);
    }
  }

  /* BETWEEN TWO SNAPSHOTS: whoever near a guest is no longer where the last two rows put him
     (he bolts, turns, stops, is hit, throws his hands up) is told of at once. The guest
     carries everybody on by himself, so there is nothing to say of the rest. */
  const QUICK_D2 = 70 * 70;
  function quickRows(now) {
    const n = Math.round(now);
    for (const [gid] of net.players) {
      const R = CBZ.netRemoteActor ? CBZ.netRemoteActor(gid) : null, sm = SENT.get(gid), ents = scope.get(gid), at = R && (R.driving && R.carWay.last() || R.way.last());
      if (!at || !sm || !ents || R.fly) continue;
      let m = null;
      for (const [nid, s] of sm) {
        const v = s.v, gx = v[1] - at.x, gz = v[2] - at.z; if (gx * gx + gz * gz > QUICK_D2 || ents.get(nid) !== 0) continue;
        const e = _ents.get(nid); if (!e || e.player || !e.group || (_rowsCar.has(nid) && inPlayerCar(e))) continue;
        const car = _rowsCar.has(nid), ms = now - s.n, k = car ? 0.08 : 0.025;
        placeOf(e); const dx = _px - v[1] - s.vx * ms, dz = _pz - v[2] - s.vz * ms;
        if (dx * dx + dz * dz < k * k && (car || (!!e.dead === !!(v[5] & 1) && !!(e.ko > 0) === !!(v[5] & 4) && !!(e.char && e.char.handsUp) === !!(v[5] & 2) && Math.round(e.hp || 0) === v[6]))) continue;
        const row = car ? rowCar(e) : rowPed(e); if (!rowDiff(s, row)) continue;
        copyRow(s, row, now); s.c = now; s.heal = firstHeal(nid, now);
        if (!m) m = { t: "world", n, pd: [], cp: [], cr: [], w: g.wanted | 0 };
        (car ? m.cr : _rowsCop.has(nid) ? m.cp : m.pd).push(row);
      }
      if (m) net.sendTo(gid, m);
    }
  }

  const _remotes = [];
  function scopedSnapshots(now) {
    worldBeat++;
    const sky = net.sky ? net.sky() : null;
    for (const [gid] of net.players) {
      const R = CBZ.netRemoteActor ? CBZ.netRemoteActor(gid) : null;
      if (!R) continue; // no state from them yet (loading/title) — nothing to scope around
      // (his phone is asleep: who came and went in his street meanwhile is settled when he wakes, not kept for him name by name)
      if (R.heardAt && performance.now() - R.heardAt > 2500) continue;
      let gx, gz;
      const at = R.driving && R.carWay.last() || R.way.last();
      if (!at) continue;
      gx = at.x; gz = at.z;
      let ents = scope.get(gid);
      if (!ents) { ents = new Map(); scope.set(gid, ents); }
      let sm = SENT.get(gid); if (!sm) { sm = new Map(); SENT.set(gid, sm); }
      const high = CBZ.netDelta !== false && R.fly && R.driving && at.v >= 65 && at.y >= 80 &&
        at.y - (CBZ.aircraftSurfaceY?.(gx, gz) ?? CBZ.floorAt?.(gx, gz) ?? 0) >= 80;
      const pilot = high ? { y: at.y, sent: sm } : null;
      // All pursuits stay on the normal cadence. Cops hunting THIS
      // guest and their cruisers also stay in scope at any distance.
      _forced.clear();
      if (pilot) chaseCars.clear();
      for (const c of CBZ.cityCops || []) {
        if (pilot && c.chaseCar?.nid) chaseCars.add(c.chaseCar.nid);
        if (!c.nid || (c.curTarget !== R && c.npcTarget !== R)) continue;
        _forced.add(c.nid);
        if (c.chaseCar && c.chaseCar.nid) _forced.add(c.chaseCar.nid); // the cruiser under him too
      }
      const mp = [], mc = [], gone = [];
      const pd = [], cp = [], cr = [];
      for (const p of changed) if (ents.has(p.nid)) mp.push(pedMeta(p, p.kind === "cop"));
      for (const c of changedCars) if (ents.has(c.nid)) mc.push(carMeta(c));
      const v = eyes.has(gid) ? eyes.get(gid).v : 0;
      scopePass(_rowsPed, ents, gx, gz, now, pd, mp, metaCiv, gone, null, pilot, v);
      scopePass(_rowsCop, ents, gx, gz, now, cp, mp, metaCop, gone, _forced, null, v);
      scopePass(_rowsCar, ents, gx, gz, now, cr, mc, carMeta, gone, _forced, pilot, CAR_SEE); // pinned cruisers ride with their cops
      // scoped entities the sim deleted outright (granted car, culled body)
      for (const nid of ents.keys())
        if (!_rowsPed.has(nid) && !_rowsCop.has(nid) && !_rowsCar.has(nid)) { ents.delete(nid); gone.push(nid); }
      // DELTA: send only changed (or HEAL_MS-stale) rows; a gone/left entity drops
      // its baseline so a re-entry re-sends a full row. Per-guest baseline = SENT[gid].
      for (const nid of gone) sm.delete(nid);
      const pdD = deltaRows(pd, sm, now), cpD = deltaRows(cp, sm, now), crD = deltaRows(cr, sm, now);
      // meta first so a fresh puppet spawns dressed, then the (delta'd) rows
      if (mp.length || mc.length || gone.length) net.sendTo(gid, { t: "ev", e: "meta", peds: mp, cars: mc, gone });
      tellRows(gid, sm, Object.assign({ t: "world", n: Math.round(now), pd: pdD, cp: cpD, cr: crD, w: g.wanted | 0 }, sky));
    }
  }

  if (CBZ.onAlways) CBZ.onAlways(61, function (dt) {
    if (!net.isHost() || g.mode !== "city" || g.state === "title") return;
    const wdt = CBZ.wallDt == null ? dt : CBZ.wallDt;
    snapAcc += wdt;
    // Preserve frame overshoot. Resetting to zero turns 10 Hz into 8 Hz at
    // 24 fps and even 60 fps can miss the sixth frame by a floating point ulp.
    // A long stall sends one fresh world, never a burst of overdue snapshots.
    const interval = 1 / (net.tune ? net.tune.world : SNAP_HZ);
    const relay = net.ws && net.ws._relay;
    const compact = relay && relay.compactRoom && relay.compactRoom();
    if (snapAcc + 1e-8 < interval) {
      quickAcc += wdt;
      if (compact && quickAcc > 0.03 && net.hasFeat("to") && CBZ.netDelta !== false && net.tune.quickRows !== 0) { quickAcc = 0; quickRows(net.frameTime()); }
      return;
    }
    quickAcc = 0;
    if (!compact && snapAcc < interval) return;
    snapAcc = !compact || wdt >= interval ? 0 : Math.min(interval * 0.5, Math.max(0, snapAcc - interval));
    hookFracture();
    hookDemolition();

    const freshPeds = [], freshCops = [], freshCars = [];
    tagNew(CBZ.cityPeds || [], false, freshPeds, null);
    tagNew(CBZ.cityCops || [], true, freshCops, null);
    for (const c of CBZ.cityCars || []) if (!c.nid) { c.nid = nextNid++; freshCars.push(c); }

    changed.length = changedCars.length = 0;
    _ents.clear(); _rowsPed.clear(); _rowsCop.clear(); _rowsCar.clear();
    packInto(CBZ.cityPeds, _rowsPed);
    packInto(CBZ.cityCops, _rowsCop);
    packCarsInto(_rowsCar);
    if (_rowPool.size > _ents.size * 2 + 64) {
      for (const nid of _rowPool.keys()) if (!_ents.has(nid)) _rowPool.delete(nid);
    }

    if (net.hasFeat("to")) {
      // per-guest scoped snapshots; scope-exit gone lists replace knownGone
      scopedSnapshots(net.frameTime());                 // (they stand where this picture has them, whenever in it the word goes out)
      knownGone.length = 0;
    } else {
      // legacy server: full broadcast, incremental meta for fresh entities
      for (const c of changedCars) if (!freshCars.includes(c)) freshCars.push(c);
      for (const p of changed) {
        const fresh = p.kind === "cop" ? freshCops : freshPeds;
        if (!fresh.includes(p)) fresh.push(p);
      }
      if (freshPeds.length || freshCops.length || freshCars.length || knownGone.length) {
        const peds = [];
        for (let i = 0; i < freshPeds.length; i++) peds.push(pedMeta(freshPeds[i], false));
        for (let i = 0; i < freshCops.length; i++) peds.push(pedMeta(freshCops[i], true));
        net.sendEv({
          e: "meta",
          peds,
          cars: freshCars.map(carMeta),
          gone: knownGone.splice(0),
        });
      }
      net.send({ t: "world", n: Math.round(net.frameTime()), pd: vals(_rowsPed), cp: vals(_rowsCop), cr: vals(_rowsCar), w: g.wanted | 0 });
    }

    hostRemoteInteractions();
  });

  // The host makes remote players REAL to the NPC world beyond bullets:
  //  - a remote player holding someone in their sights can make them surrender
  //    (the same hands-up read the local player gets)
  function hostRemoteInteractions() {
    if (!CBZ.netRemoteList) return;
    _remotes.length = 0;
    const remotes = CBZ.netRemoteList(_remotes);
    for (const R of remotes) {
      if (R.dead) continue;
      // As with local aim, the muzzle covers one visible person, after a dwell.
      if (R.aim || R._gunpointFocus) CBZ.cityRemoteGunpoint?.(R);
    }
  }

  /* WHO IS HIT BY MY CAR I SEE MYSELF. The host looked, ten times a second, who stood within two and a half metres of the
     last place he had heard of: somebody on the pavement beside the car was killed, at any speed over 25 km/h always, and
     the one before the bumper stood in the bonnet until word came back. Now the driver's machine holds the car's own shape
     against everybody in his sight, in every picture; he goes down at once, and the host, who is told, says what it cost him. */
  if (CBZ.onAlways) CBZ.onAlways(46.32, function () {
    const Pl = CBZ.player, car = Pl && Pl.driving && Pl._vehicle, CS = CBZ.carStrike;
    if (!net.guest() || g.mode !== "city" || !car || !CS || CBZ.cityPaxAboard && CBZ.cityPaxAboard(car)) return;
    const v = Math.abs(car.v || 0), now = performance.now(); if (v < 2.8) return;
    for (const [nid, P] of pup.peds) {
      if (P.dead || P.ko || P.netRag || P.ride || !P.group.visible || P.hitAt > now - 850) continue;
      const dx = P.pos.x - car.pos.x, dz = P.pos.z - car.pos.z; if (dx * dx + dz * dz > 81) continue;
      const hit = CS.hit(car, P, v); if (!hit) continue;
      P.hitAt = now; net.sendEv({ e: "ran", to: net.hostId, nid: nid, k: P.netKind === "cop" ? "cop" : undefined, v: r2(v) });
      P.ko = 1; P.koAt = now;
      if (CS.strike(P, car, hit, v)) P.netRag = true;
      else { CS.cheapLoss(car); P.lies = !!(CBZ.bodyFall && CBZ.bodyFall.start(P, { dirX: Math.sin(car.heading || 0), dirZ: Math.cos(car.heading || 0), ko: true, hold: true, force: v })); }
    }
  });
  net.onEv("ran", function (m) {
    const R = net.isHost() && CBZ.netRemoteActor ? CBZ.netRemoteActor(m.id) : null, car = R && R.driving && R._carProxy; if (!car || R.dead || !CBZ.cityCarStruck) return;
    const a = (m.k === "cop" ? CBZ.cityCops : CBZ.cityPeds || []).find(function (q) { return q.nid === m.nid; }); if (!a || a.dead || a.ko > 0) return;
    const last = R.carWay.last(), v = Math.min(+m.v || 0, Math.abs(last ? last.v : 0) + 12), dx = a.pos.x - car.pos.x, dz = a.pos.z - car.pos.z; if (!(v > 2) || dx * dx + dz * dz > 400) return;
    const dead = CBZ.cityCarStruck(car, a, v, R);
    if (m.k === "cop") CBZ.netOffense?.(R, 110, dead ? "_copkill" : "assault-officer", a.pos.x, a.pos.z, !dead);
    else CBZ.netOffense?.(R, dead ? 70 : 28, dead ? "hit-and-run" : "vehicular-assault", a.pos.x, a.pos.z);
  });

  // The reliable town packet brings the host's names and flags to a late
  // joiner. Further edits are separate reliable events, never world rows.
  let sentCountries, visiting = false;
  net.syncCountries = function () {
    if (!net.isHost() || g.mode !== "city" || !net.players.size || !CBZ.countrySetup?.snapshot) return;
    const countries = CBZ.countrySetup.snapshot(), key = JSON.stringify(countries);
    if (sentCountries === key) return;
    sentCountries = key;
    net.sendEv({ e: "countries", countries });
  };
  function receiveCountries(m) {
    if (!net.guest() || g.mode !== "city" || m.id !== net.hostId || !CBZ.countrySetup?.receive) return;
    const data = m.countries;
    // A null snapshot means the host uses defaults. Only leaving the world
    // restores the local ledger. Older hosts omit the field altogether.
    if (data !== null && (!data || typeof data !== "object" || Array.isArray(data))) return;
    CBZ.countrySetup.receive(data ?? { names: {}, flags: {} });
    visiting = true;
  }
  function leaveCountries() {
    sentCountries = undefined;
    town = null;
    clearLots();
    if (visiting) CBZ.countrySetup?.receive(null);
    visiting = false;
  }
  net.onEv("countries", receiveCountries);
  net.on("welcome", leaveCountries);
  net.on("_offline", leaveCountries);
  net.on("host", function () {
    leaveCountries();
    if (net.isHost()) net.syncCountries();
  });

  // full meta for late joiners (legacy servers only — with feat "to" the
  // scoped pass hands them meta entity-by-entity as things enter their world)
  // the town as it has become: its holes, and what has fallen down (city/fracture.js, demolition.js: what a save keeps)
  function townNow() {
    const T = {};
    try { T.f = CBZ.cityFracture && CBZ.cityFracture.serialize ? CBZ.cityFracture.serialize() : null; } catch (e) {}
    try { T.d = CBZ.cityDemolition && CBZ.cityDemolition.serialize ? CBZ.cityDemolition.serialize() : null; } catch (e) {}
    if (T.d) for (const q of waitingLots.values()) if (Number.isFinite(q.at)) T.d.list.push({ x: q.x, z: q.z, at: q.at, h: q.h ? 1 : undefined });       // (a ruin where I have no street myself)
    try { T.s = CBZ.structure && CBZ.structure.serialize ? CBZ.structure.serialize() : null; } catch (e) {}
    T.b = net.houseBlows ? net.houseBlows() : null;
    return T;
  }
  /* He is told at the door, so that his houses are right before his first picture, and once more
     when his card is gone, if anything fell or was hit while his own town was being raised. */
  const toldTown = new Map();              // id -> what he was told at the door
  net.came = function (id) {
    const was = toldTown.get(id); if (!net.isHost() || was === undefined) return;
    toldTown.delete(id); const T = townNow(); if (JSON.stringify(T) === was) return;
    T.e = "town"; T.to = id; T.p = CBZ.paceTime ? CBZ.paceTime() : undefined; net.sendEv(T);
  };
  for (const w of ["leave", "welcome", "_offline"]) net.on(w, function (m) { if (w === "leave") toldTown.delete(m.id); else toldTown.clear(); });
  net.on("join", function (m) {
    if (!net.isHost()) return;
    const T = townNow(); toldTown.set(m.id, JSON.stringify(T));
    T.e = "town"; T.to = m.id; T.p = CBZ.paceTime ? CBZ.paceTime() : undefined;
    if (CBZ.countrySetup?.snapshot && g.mode === "city") {
      T.countries = CBZ.countrySetup.snapshot();
      if (net.players.size === 1) sentCountries = JSON.stringify(T.countries);
    }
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
    _rowPool.clear();
  });
  net.on("leave", function (m) { scope.delete(m.id); SENT.delete(m.id); });
  net.on("host", function () { scope.clear(); SENT.clear(); _rowPool.clear(); });
  net.on("_offline", function () { scope.clear(); SENT.clear(); _rowPool.clear(); });

  // a guest's bullet arrives: apply it to the authoritative ped/cop
  net.onEv("hit", function (m) {
    if (!net.isHost()) return;
    let a = null;
    for (const e of (m.k === "cop" ? CBZ.cityCops : CBZ.cityPeds) || []) if (e.nid === m.nid) { a = e; break; }
    net.struck(a, m);
  });
  net.struck = function (a, m) {
    const R = CBZ.netRemoteActor ? CBZ.netRemoteActor(m.id) : null;
    const fx = R ? R.pos.x : CBZ.player.pos.x, fz = R ? R.pos.z : CBZ.player.pos.z;
    if (!a || a.dead) return;
    if (a.armoredGuard && R && !R.dead && !R.loading && m.dmg > 0) {
      const truck = CBZ.cityArmored?.trucks?.().find(t => t.armoredGuards?.includes(a));
      if (truck) CBZ.cityArmored.attacked(truck, R);
    }
    if (R && !m.melee) R._gunfireUntil = (CBZ.now || 0) + 600;
    if (!m.melee && !m.nl && Array.isArray(m.p) && a.group && CBZ.bodyWound) try { net.woundFrom = m.id; CBZ.bodyWound(a, net.offBody(a, m.p), { cal: m.c, head: !!m.head, wkey: m.gun || m.k, fromX: fx, fromZ: fz, exact: true }); } catch (e) {} finally { net.woundFrom = 0; }
    if (m.k === "cop") {
      if (CBZ.cityHurtCop) CBZ.cityHurtCop(a, m.dmg, { byPlayer:false, attacker:R, fromX: fx, fromZ: fz, sheet: true });      // (his own machine met the shield)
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
        CBZ.cityKillPed && CBZ.cityKillPed(a, { byPlayer:false, fromX: fx, fromZ: fz, force: m.melee ? 7 : 6, fling: m.melee ? 4 : 3 }, m.melee ? "beaten to death" : (m.head ? "headshot" : "shot"));
      } else {
        CBZ.body && CBZ.body.hit && CBZ.body.hit(a, { fromX: fx, fromZ: fz, force: m.melee ? 5 : (m.head ? 6.5 : 4.5), knockdown: m.melee && Math.random() < 0.3 ? 1 : 0 });
        const B = (CBZ.CITY && CBZ.CITY.aggro) || {};
        if ((m.melee || !CBZ.cityShotBack(a, R) && !CBZ.citySurvivedShot?.(a, fx, fz)) && !a.rage && R) {
          if (a.armed || a._holster || a.aggr >= (B.bold || 0.5)) { a.rage = R; a.state = "fight"; a.alarmed = Math.max(a.alarmed || 0, 6); }
          else { a.state = "flee"; a.alarmed = Math.max(a.alarmed || 0, 6); }
        }
      }
    }
    const type=m.k==="cop"?(a.dead?"_copkill":"assault-officer"):a.dead?"murder":m.melee?"assault":"shots-fired";
    CBZ.netOffense?.(R,m.k==="cop"?110:m.melee?22:45,type,fx,fz,m.k==="cop"&&!a.dead);
    if (CBZ.cityAlarm && R && !m.melee) CBZ.cityAlarm(a.pos.x, a.pos.z, 16, 1, R);
  };

  // Keep the vault record on its host while the guest drives. A guest
  // returns a position, never an amount of money or a replacement crew.
  const cashLoans = new Map();
  function returnTruck(id, m) {
    const loan = cashLoans.get(id);
    if (!loan || !CBZ.cityMakeCar) return;
    cashLoans.delete(id);
    if (g.mode !== "city" || loan.root !== CBZ.city?.arena?.root) return;
    const p = Number.isFinite(m?.x) && Number.isFinite(m?.z) ? m : loan;
    const car = CBZ.cityMakeCar(p.x, p.z, Number.isFinite(p.h) ? p.h : loan.h, false, loan.model, 0, loan.color);
    car.ai = false; car.v = car.vx = car.vz = 0; car.stolen = true;
    CBZ.cityArmored.restore(car, loan.record);
  }
  // A car he took from this street does not go out of the world with him: it stands where he left it.
  const lent = new Map();
  function returnCar(id, m) {
    const c = lent.get(id);
    if (!c || !lent.delete(id) || !m || !Number.isFinite(m.x + m.z)) return;
    if (net.isHost() && g.mode === "city" && c.root === CBZ.city?.arena?.root) { const left = standCar(m, c.model, c.color); if (net.lastWear) net.lastWear(left, id); }
  }
  function standCar(m, model, color) {
    if (!CBZ.cityMakeCar) return;
    try {
      const car = CBZ.cityMakeCar(m.x, m.z, m.h || 0, false, model, 0.3, color);
      car.ai = false; car.v = 0; car.vx = car.vz = 0; car.stolen = true;
      net.carWorn?.(car, m.w); return car;
    } catch (e) { console.error("[net] carRel", e); }
  }
  net.on("leave", m => { returnTruck(m.id, m.way); returnCar(m.id, m.way); });
  net.on("_offline", () => { for (const id of cashLoans.keys()) returnTruck(id); lent.clear(); });
  net.on("host", () => { cashLoans.clear(); lent.clear(); });

  // car ownership requests
  net.onEv("carReq", function (m) {
    if (!net.isHost()) return;
    const cars = CBZ.cityCars || [];
    let car = null;
    for (const c of cars) if (c.nid === m.nid) { car = c; break; }
    if (car?.armoredTruck) {
      const R = CBZ.netRemoteActor?.(m.id), p = R?.way?.last() || R?.pos;
      const near = !car.dead && !car.player && !m.have && R && !R.dead && !R.driving && !R.loading && p &&
        Math.hypot(car.pos.x - p.x, car.pos.z - p.z) <= 4.5 && Math.abs((p.y || 0) - (car.pos.y || 0)) < 2.5;
      // An attempt on the occupied cab brings out the crew first. Once
      // clear, a second attempt takes the truck on the usual carGrant path.
      if (!near || cashLoans.has(m.id) || !car.armoredGuardsOut || armoredSeats(car)) {
        if (near && !car.armoredGuardsOut && !CBZ.pullOut?.busy?.(car)) {
          CBZ.cityArmored.attacked(car, R);
          CBZ.netOffense?.(R, 140, "armed-robbery", car.pos.x, car.pos.z, true);
        }
        net.sendEv({e:"carDeny",to:m.id,nid:m.nid,disabled:true});
        return;
      }
    }
    // The driver can be outside while the new driver is still stepping in.
    // Do not send the car to a different client between those two frames.
    const S = CBZ.carSeats, inIt = () => !!car && (!!car.npcDriver || !!S && (S.of(car)?.seats || []).some((s) => S.sitter(car, s.id)));      // (alive or dead: whoever is seen in it)
    if (!car || car.player || m.have && (car.npcDriver || S?.sitter(car, "driver")) || car.dead || CBZ.boarding?.playerCar?.() === car || CBZ.pullOut?.busy?.(car)) {
      net.sendEv({ e: "carDeny", to: m.id, nid: m.nid });
      return;
    }
    if(CBZ.carBomb?.armed(car)){
      const guest=CBZ.netRemoteActor?.(m.id),p=guest?.way?.last()||guest?.pos;
      if(p && Math.hypot(car.pos.x-p.x,car.pos.z-p.z)<5 && Math.abs((p.y||0)-(car.pos.y||0))<2.5)
        CBZ.carBomb.start(car);
      net.sendEv({e:"carDeny",to:m.id,nid:m.nid,disabled:true});
      return;
    }
    // Somebody sits in it: he is pulled out at his own door, as by anybody but the player here, and does what he would do.
    // (With a man at the wheel it was "Someone beat you to that car"; with one behind the glass he was gone with the car.)
    if (inIt()) {
      const R = CBZ.netRemoteActor?.(m.id), out = R && !m.have && CBZ.cityPullOccupant ? CBZ.cityPullOccupant(car, "driver", R, { all: true }) : [];
      if (R) for (const s of S?.of(car)?.seats || []) CBZ.carSeatEmpty?.(car, s.id);                // (the dead too: with one of them in it, he went with the car)
      if (inIt()) { net.sendEv({ e: "carDeny", to: m.id, nid: m.nid, disabled: true }); return; }
      if (out.length) CBZ.netOffense?.(R, 120, "carjacking", car.pos.x, car.pos.z, true);
    }
    if (car.armoredTruck) {
      const record = CBZ.cityArmored.snapshot(car);
      if (record) cashLoans.set(m.id, { record, root: CBZ.city?.arena?.root, model: car.model, color: car.color, x: car.pos.x, z: car.pos.z, h: car.heading || 0 });
    } else lent.set(m.id, { root: CBZ.city?.arena?.root, model: car.model, color: car.color });
    if (!m.have) net.sendEv({
      e: "carGrant", to: m.id, nid: car.nid,
      m: net.carModel(car.model), p: net.carPaint(car),
      x: car.pos.x, z: car.pos.z, h: car.heading || 0, w: net.carWear?.(car),
    });
    knownGone.push(car.nid);
    const idx = cars.indexOf(car);
    if (idx >= 0) cars.splice(idx, 1);
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
  });

  net.carModelOf = modelOf; net.carLook = function (nid) { return carInfo.get(nid) || null; };
  function modelOf(m) { return m && typeof m === "object" ? m : m && CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName(m) : null; }
  net.onEv("carRel", function (m) {
    if (!net.isHost()) return;
    lent.delete(m.id);
    if (m.m?.armoredTruck && cashLoans.has(m.id)) { returnTruck(m.id, m); return; }
    standCar(m, modelOf(m.m), m.p);
  });

  // ---- physics events out to guests ----------------------------------------
  // A body going ragdoll on the host is broadcast so every screen sees the
  // same launch (ragdoll.js calls this); nid rides in BOTH id and nid — the
  // relay stamps the sender into id on broadcast evs. How he falls is dice (his
  // own seed), where he stood, which way he faced and where it hit him: all of
  // it goes along, or he falls on his back here and on his face there, and
  // nothing ever puts that right. p, d: 0 where there was no point or line.
  const _rp = [0, 0, 0], _rd = [0, 0, 0];
  function pack3(v, out) {
    if (!v) { out[0] = out[1] = out[2] = 0; return out; }
    if (v.x !== undefined) { out[0] = r2(v.x); out[1] = r2(v.y); out[2] = r2(v.z); }
    else { out[0] = r2(v[0]); out[1] = r2(v[1]); out[2] = r2(v[2]); }
    return out;
  }
  function r2(n) { return Math.round((n || 0) * 100) / 100; }
  CBZ.netRagEmit = function (a, p, d, imp, zone) {
    if (!net.isHost() || !a || !a.nid) return;
    const g0 = a.group && a.group.position;
    net.toSeers(a.nid, { e: "rag", nid: a.nid, p: p ? pack3(p, _rp) : 0, d: d ? pack3(d, _rd) : 0, imp: r2(imp), sd: a._deathSeed, h: a.group ? r2(a.group.rotation.y) : null, at: g0 ? [r2(g0.x), r2(g0.y), r2(g0.z)] : 0, z: zone || 0 });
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
      if (ev.t === "destroy") net.sendEv({ e: "bldx", x: ev.x, z: ev.z, at: ev.at, h: ev.h });
      else if (ev.t === "rebuild") {
        net.clearHouseDamage?.(ev.x,ev.z);
        net.sendEv({ e: "bldr", x: ev.x, z: ev.z });
      }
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
  const carInfo = new Map(); // nid -> {m: model, p: paint, d: dents, w: wear}
  const carRows = new Map(); // nid -> the last place of a car I have not been told the looks of

  function* dressSteps(ch, look) {
    if (!look || !CBZ.cityRecolorRig) return;
    if (look.k && CBZ.paintPerson && CBZ.crowdGPU && !same(ch._paint, look.k)) { try { CBZ.paintPerson({ char: ch, nameKnown: true }, CBZ.crowdGPU.look(look.k), null, 0, look.k.n); } catch (e) { console.error("[net] paint", e); } ch._paint = look.k; yield; }
    const fit = !look.f ? null : look.f === 1 ? CBZ.cityLookFit(ch._lookOn || look.k, !!(ch.profile && ch.profile.fem)) : typeof look.f === "object" ? look.f : CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog()[look.f] : null, c = fit && fit.colors || look.c;
    if (c) try { if (CBZ.cityDressSteps) yield* CBZ.cityDressSteps(ch, c, fit); else CBZ.cityRecolorRig(ch, c, fit); } catch (e) { console.error("[net] clothes", e); }
  }
  const whole = function (it) { let q; do q = it.next(); while (!q.done); return q.value; };
  function dress(ch, look) { whole(dressSteps(ch, look)); }
  const same = function (a, b) { return a === b || JSON.stringify(a) === JSON.stringify(b); };
  const NOBODY = { nm: "Someone", o: 0x555a66, s: 0xba8b6f, c: 0 };
  /* THE STREET CHANGES HANDS ALL DAY: who walks out of my sight there is another when he comes back (city/streetlife.js), in the
     same body. So here: whoever has gone leaves his to the next of his build, who is painted and dressed and no more. */
  const SPARE = [];
  const kindOf = function (l) { return (l.build === "f" ? "f" : "m") + (l.age != null && l.age < 18 ? "k" : ""); };
  function spareFor(look) {
    if (!look || !look.k || !look.l) return null;
    const want = kindOf(look.l), tall = look.l.stature || 1; let best = -1, off = 0.045;
    for (let i = 0; i < SPARE.length; i++) { const d = Math.abs(SPARE[i].tall - tall); if (SPARE[i].kind === want && d < off) { best = i; off = d; } }
    return best < 0 ? null : SPARE.splice(best, 1)[0].ch;
  }
  function toSpare(P) {
    const l = P.look && P.look.k && P.look.l; if (!l || !P.ch || P.dead || P.netRag || P.lies || P.rises || P.ko || P.armed || P._wounds || SPARE.length >= 60) return;
    kitOn(P, null); P.group.visible = false; P.ch.handsUp = false; if (CBZ.woundsForget) CBZ.woundsForget(P); if (CBZ.setCharPose) CBZ.setCharPose(P.ch, "stand");
    SPARE.push({ ch: P.ch, kind: kindOf(l), tall: l.stature || 1 });
  }
  /* HIS BODY, IN PIECES. The first of a face, of a cut of hair or of a coat is made from nothing. Each was made whole in the
     picture he came into, so every new street a guest came to stood still for 40 to 190 ms a person, one person a picture. */
  function* bodySteps(info) {
    const cop = !!info.c, look = info.l;
    const torso = cop ? (info.sw ? 0x18181f : 0x1d2e55) : info.o;
    const legs = cop ? 0x16213d : 0x2a2e38;
    const plain = { legs, torso, collar: torso, arms: torso, skin: info.s, hair: 0x222222, shoes: 0x2b2b2b };
    const own = look && look.l && CBZ.cityRigSteps, ch = spareFor(look) || (own ? yield* CBZ.cityRigSteps(look.l, look.s) : CBZ.makeCharacter(plain));
    yield; yield* dressSteps(ch, look);
    if (info.ak && CBZ.cityArmorSteps) yield* CBZ.cityArmorSteps(ch, info.ak);
    if (CBZ.gait && CBZ.gait.expect) CBZ.gait.expect(ch);
    return ch;
  }
  // (two and a half thousandths of a second at a time: most of its pauses come after nothing at all, all of it made before)
  function* parcels(it) { let t = performance.now(); for (;;) { const q = it.next(); if (q.done) return q.value; if (performance.now() - t > 2.5) { yield; t = performance.now(); } } }
  function makePedPuppet(nid, info, ch) {
    const cop = !!info.c;
    const P = {
      nid, gangNet: info.gg || null, unseen: !!info.nw && !CBZ.cardUp, ride: info.ride, netKind: cop ? "cop" : "ped", kind: cop ? "cop" : "civilian", swat: !!(cop && info.sw),
      name: info.nm, char: ch, ch, group: ch.group, pos: ch.group.position,
      hp: 100, dead: false, ko: 0, way: net.track("body"), look: info.l, _deadPosed: false, weapon: info.g || null, armed: false,
    };
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root) root.add(ch.group);
    if (info.mb && CBZ.mobNet) { P.mb = info.mb; P.mbOn = CBZ.mobNet.body(P.mb, P); }
    if (info.rs && CBZ.riotShield && CBZ.riotShield.take(P, info.rs, { up: true, seed: 5 + nid * 7919 })) CBZ.riotShield.guard(P, true);
    pup.peds.set(nid, P); kitOn(P, info.ak);
    return P;
  }
  // the vest and the helmet of somebody the host moves: to look at, and no more
  function kitOn(P, ids) {
    if (same(P.kit || [], ids || []) || !CBZ.cityArmorDressPed) return;
    P.kit = ids || []; CBZ.cityArmorDressPed(P.kitForm = P.kitForm || { char: P.ch }, P.kit);
  }

  /* THE HOST'S CARS ARE KEPT AS THE HOST KEEPS THEM. Each had its whole body the moment it was told of, three hundred
     metres off: two hundred and fifty of them on a full highway, some five thousand pieces on a telephone, and nobody at
     the wheel. Now it is a line in the book that its far form draws (frontier/far_forms.js); its body, driver and all, is
     built a second before it is seen, the nearest first, one a picture, and goes when it is far off again. */
  const carNotes = CBZ.netCarNotes = [];
  let carsBuilt = 0;
  // which of its painted people are not in it (vehicles.js materializeCar)
  const leftOf = function (I) { return !I.a ? "all" : I.g ? I.g.split(",") : null; };
  function makeCarPuppet(nid) {
    const I = carInfo.get(nid) || {}, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!root || !CBZ.cityMaterializeCar) return null;
    const model = net.carModelOf ? net.carModelOf(I.m) : I.m || null, grp = new THREE.Group();
    grp.visible = false; if (I.p != null) grp.userData.paintHex = I.p; root.add(grp);
    const C = {
      nid, group: grp, pos: grp.position, heading: 0, v: 0, model: model || null, color: I.p, ai: !!I.a, _left: leftOf(I), _netGone: I.g,
      _netArmoredSeats: I.cab,
      _rush: true, _deferred: true, _patrolCar: !!model && model.livery === "police", _emergency: !!model && /ambulance|firetruck/.test(model.detailStyle || ""),
      _proxy: false, _proxyRec: null, way: net.track("car"), lastSeen: performance.now(), _netCar: { n: nid },
    };
    pup.cars.set(nid, C);
    return C;
  }
  function bodyCar(C) {
    CBZ.cityMaterializeCar(C);
    // (what it had when I first saw it; built again it has that already, and lacks only what came since: netseen.js "dent")
    const d = C._late || !C._laid && (carInfo.get(C.nid) || {}).d; C._laid = true; C._late = null; if (d && net.dentsOf) net.dentsOf(C, d);
  }
  function awayCar(C) { if (C._proxy && CBZ.carInstances) CBZ.carInstances.release(C); CBZ.cityShedCar(C); }
  // one body a picture at the most, and one put away
  function bringCars(want, wantD, spare, spareD, due2) {
    const FF = CBZ.farForms, most = CBZ.deviceClass === "phone" ? 28 : 120, form = !!want && !!(FF && FF.can && FF.can(want));
    if (spare && (spareD > due2 * 1.5 || (want && carsBuilt >= most && spareD > wantD))) { awayCar(spare); carsBuilt--; }
    if (want && (carsBuilt < most || !form || wantD < 28 * 28) && (!form || wantD < 28 * 28 || !CBZ.cityCarLookReady || CBZ.cityCarLookReady(want.model))) bodyCar(want);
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
      const C = { nid, group: c.group, car: c, way: net.track("car"), lastSeen: performance.now() };
      pup.cars.set(nid, C);
      return C;
    }
    return null;
  }
  CBZ.netPuppetCar = function (nid) { return pup.cars.get(nid) || null; };
  // (for a round: the ones that are not in my own list, net/netcars.js)
  CBZ.netPuppetCars = function (out) { for (const C of pup.cars.values()) if (!C.car && !C.dead) out.push(C); return out; };

  net.crowdBodies = function () { for (const P of pup.peds.values()) if (P.mb && !P.mbOn) P.mbOn = CBZ.mobNet.body(P.mb, P); };      // (their crowd has come after them)
  // Keep the real rig on the suspension, using the same fit as the host.
  // A parked car adopted locally may already have a rider. Do not replace
  // that body or show a second one if the two updates arrive out of order.
  function leaveCab(P) {
    const c = P.inCar;
    if (!c) return;
    if (P._npcAttached) CBZ.npcLife.detach(P);
    P.inCar = P._cabSlot = null; CBZ.carSeats.releaseRef(c, P); CBZ.carSeatsShow?.(c);
  }
  function rideCab(P) {
    const id = P.ride[0], slot = P.ride[1];
    const unit = id ? pup.cars.get(id) : CBZ.netRemoteActor?.(net.hostId)?._carProxy;
    const c = unit?.car || unit;
    if (c && P.inCar === c && P._cabSlot === slot && P._npcAttached &&
        P.group.parent === (c.group.userData.carVisual || c.group)) return;
    leaveCab(P);
    // The chair has not streamed yet. Its world coordinates are for
    // interest and hits only. They must never generate a standing pose.
    P.group.visible = false;
    if (!c || c._deferred || c.player || !CBZ.carSeats || !CBZ.npcLife) return;
    const at = CBZ.carSeatPlacement?.(c, slot);
    if (!at || at.anchor.carSeat !== slot) return;
    const sits = CBZ.carSeats.sitter(c, slot);
    if (sits && sits !== "ambient" && sits !== P) return;
    if (!CBZ.npcLife.attach(P, at.parent, at.anchor)) return;
    P.inCar = c; P._cabSlot = slot; CBZ.carSeatsShow?.(c);
  }
  function dropPedPuppet(nid) {
    const P = pup.peds.get(nid);
    if (P?.inCar) leaveCab(P);
    if (P && P.mb) CBZ.mobNet.unbody(P.mb, P);
    if (P && P.group && P.group.parent) P.group.parent.remove(P.group);
    if (P) toSpare(P);
    pup.peds.delete(nid);
  }
  function dropCarPuppet(nid) {
    const C = pup.cars.get(nid);
    pup.cars.delete(nid);
    if (C && C._proxy && CBZ.carInstances) CBZ.carInstances.release(C);
    if (C && C.car) {
      C.car._netNid = 0;
      if (C.car.player || C.car._netOwned) return;             // (I sit in it)
      if (C.car._proxy && CBZ.carInstances) CBZ.carInstances.release(C.car);
      const i = (CBZ.cityCars || []).indexOf(C.car); if (i >= 0) CBZ.cityCars.splice(i, 1);
    }
    if (C && !C.car && !C._deferred) { C._proxy = false; CBZ.cityShedCar(C); }
    if (C && C.group && C.group.parent) C.group.parent.remove(C.group);
  }
  /* THE STREET STAYS WHEN ITS HOLDER GOES. The town was made anew when it changed hands, every time his telephone
     had been in his pocket for three seconds: everybody in the street was gone in one picture and the cars with
     them. Whoever is in my sight or round me is mine from now on, as he is: his body, his clothes, his gun, his
     way; who lies dead lies there until nobody sees it. The cars at the kerb were mine all along. */
  const KEPT = { people: [], cars: [] }, LYING = [];
  const inView = function (q, by, far) {
    const P0 = CBZ.player.pos, d2 = (q.x - P0.x) * (q.x - P0.x) + (q.z - P0.z) * (q.z - P0.z);
    return d2 < by * by || d2 < far * far && !!CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(q.x, q.z, { minDistance: by, maxDistance: far, y: (q.y || 0) + 1.05, own: true });
  };
  function keepStreet() {
    for (const [nid, P] of pup.peds) {
      if (!P.group.visible || P.ride || P.mb || !inView(P.pos, 30, 130)) continue;
      if (P.dead || P.ko || P.lies || P.netRag) LYING.push(P);
      else if (P.netKind === "cop" || !P.look || !P.look.l) continue;
      else KEPT.people.push(P);
      pup.peds.delete(nid);
    }
    for (const [nid, C] of pup.cars) {
      if (C.car) { C.car._netNid = 0; pup.cars.delete(nid); }
      else if (!C.dead && CBZ.cityTakeCar && inView(C.pos, 60, 380)) { KEPT.cars.push(C); pup.cars.delete(nid); }
    }
  }
  net.streetKept = function () { return { people: KEPT.people.length, cars: KEPT.cars.length }; };
  net.takeStreet = function () {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root, at = new THREE.Vector3();
    for (const C of KEPT.cars.splice(0)) {
      delete C.nid; delete C._netCar; delete C.way; delete C.lastSeen; delete C._farBody;
      try { CBZ.cityTakeCar(C); } catch (e) { console.error("[net] car kept", e); if (C.group.parent) C.group.parent.remove(C.group); }
    }
    for (const P of KEPT.people.splice(0)) {
      const L = P.look, h = P.group.rotation.y; at.copy(P.pos); let p = null;
      try {
        p = CBZ.cityMakePed(at.x, at.z, CBZ.seedStream("kept" + P.nid + P.name), {
          _postRig: { body: P.ch, seed: L.s != null ? L.s : undefined }, asHeIs: true, allowVisibleSpawn: true, name: P.name, gender: L.l.build === "f" ? "f" : "m",
          age: L.l.age, hp: P.hp > 0 ? P.hp : 100, armed: P.armed, weapon: P.weapon || undefined, skin: L.l.skin, outfit: L.l.torso,
        });
      } catch (e) { console.error("[net] kept", e); }
      if (!p) { if (P.group.parent) P.group.parent.remove(P.group); continue; }
      if (p.hp < 100) p.maxHp = 100;
      p._made = { look: L.l, seed: L.s }; p._weaponProp = P._weaponProp; p._weaponPropId = P._weaponPropId;
      if (P.kit && P.kit.length) { const kit = P.kit; kitOn(P, null); CBZ.cityArmorDressPed(p, kit); }
      p.pos.copy(at); p.group.rotation.y = h; p.speed = P.pace || 0; p.target.set(at.x + Math.sin(h) * 14, 0, at.z + Math.cos(h) * 14);
      if (root && p.group.parent !== root) root.add(p.group);
      CBZ.cityPeds.push(p);
    }
  };
  if (CBZ.onAlways) CBZ.onAlways(46.2, function (dt) {
    for (let i = LYING.length - 1; i >= 0; i--) {
      const P = LYING[i];
      if (P.netRag && P._ragSlot != null) continue;
      if (CBZ.bodyFall && CBZ.bodyFall.active(P)) CBZ.bodyFall.tick(P, dt);
      if (g.mode === "city" && inView(P.pos, 24, 130)) continue;
      LYING.splice(i, 1); if (CBZ.woundsForget) CBZ.woundsForget(P); if (P.group.parent) P.group.parent.remove(P.group);
    }
  });
  function clearAllPuppets(m) {
    if (m && m.mine && g.mode === "city" && g.state !== "title") keepStreet();
    for (const nid of [...pup.peds.keys()]) dropPedPuppet(nid);
    for (const nid of [...pup.cars.keys()]) dropCarPuppet(nid);
    pedInfo.clear(); carInfo.clear(); carRows.clear(); waiting.clear(); SPARE.length = 0; if (making) { making.job.drop(); making = null; }
    lastReap = resumeUntil = lastArrival = 0; worldClock = null; newest = -Infinity;
    earlyFalls.clear();
  }
  net.on("_clearPuppets", clearAllPuppets);
  net.on("_offline", clearAllPuppets);

  net.onEv("meta", function (m) {
    if (!net.guest()) return;
    for (const p of m.peds || []) {
      const was = pedInfo.get(p.i), P = pup.peds.get(p.i); pedInfo.set(p.i, p);
      if (P && (P.ride?.[0] !== p.ride?.[0] || P.ride?.[1] !== p.ride?.[1])) {
        leaveCab(P); P.ride = p.ride;
      }
      if (P) { if (!P.dead && !(was && same(was.l, p.l))) dress(P.ch, p.l); P.look = p.l; if (!P.dead) kitOn(P, p.ak); const gun = p.g || null; if (gun !== P.weapon) { P.weapon = gun; if (P.armed && CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(P); } catch (e) {} } }        // (he has changed his clothes)
    }
    for (const c of m.cars || []) {
      carInfo.set(c.i, c); if (net.carWorse) net.carWorse(c.i, c.w);
      const r = carRows.get(c.i); if (r) { carRows.delete(c.i); if (performance.now() - r.since < 5000) receiveWorld({ n: r.n, cr: [r] }, false, true); }
      const C = pup.cars.get(c.i); if (!C || C.car) continue;
      if (C._netGone !== c.g) {
        C._netGone = c.g; C._left = leftOf(c);
        if (c.g && C.occ) { for (const s of C.occ.seats) if (C._left.indexOf(s.slot) >= 0) s.gone = true; CBZ.carSeatsShow?.(C); }
      }
      const reseat = C._netArmoredSeats !== c.cab;
      if (reseat) C._netArmoredSeats = c.cab;
      if (C.ai === !!c.a && !reseat) continue;
      C.ai = !!c.a; C._left = leftOf(c);
      if (!C._deferred) {
        if (!c.a) CBZ.carOccupancyClear(C);
        else if (!reseat || !CBZ.carOccupancyReseat(C)) awayCar(C);
      }
    }
    // (and who he was goes with him: the host says it again when he comes back. Kept, it was every face and every car of an evening)
    for (const nid of m.gone || []) {
      waiting.delete(nid); earlyFalls.delete(nid); dropPedPuppet(nid); dropCarPuppet(nid);
      pedInfo.delete(nid); carInfo.delete(nid); carRows.delete(nid); if (net.carWorse) net.carWorse(nid, null, true);
    }
  });

  // all puppets with a live group (alive + dead) for instanced rendering
  CBZ.netPuppetList = function (out) {
    if (!net.guest()) return out;
    for (const P of pup.peds.values()) if (P.group) out.push(P);
    return out;
  };
  // hitscan targets for the guest's gun (shootable alive puppets only)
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
  // Reliable falls can outrun the quick row or the sliced rig builder.
  // Only replay a recent launch once. The dead row poses older casualties.
  const earlyFalls = new Map();
  net.onEv("rag", function (m) {
    if (!net.guest() || g.mode !== "city") return;
    const nid = m.nid != null ? m.nid : m.id;
    const P = pup.peds.get(nid);
    if (!P) {
      if (!Number.isSafeInteger(nid) || (m.nid != null && m.id != null && m.id !== net.hostId)) return;
      earlyFalls.delete(nid);
      if (earlyFalls.size >= 64) earlyFalls.delete(earlyFalls.keys().next().value);
      earlyFalls.set(nid, {m, until: performance.now() + 900});
      return;
    }
    if (P.netRag && P._ragSlot != null && P.hitAt > performance.now() - 2000) { P.dead = true; if (m.sd != null) P._deathSeed = m.sd; return; }      // (he is down already, off my own bumper)
    playFall(P, m);
  });
  function playFall(P, m) {
    P.dead = true;      // the rag ev outruns the snapshot row that flips the flag
    P.netRag = true;    // physics owns the body now — interp lets go
    if (m.at && P.group) { P.group.position.set(m.at[0], m.at[1], m.at[2]); if (m.h != null) P.group.rotation.y = m.h; }
    if (m.sd != null) P._deathSeed = m.sd;
    let ok = false;
    if (CBZ.cityRagdollNet) try { ok = !!CBZ.cityRagdollNet(P, m.p, m.d, m.imp || 0, m.z); } catch (e) {}
    if (!ok && P.ch && CBZ.cityRagdoll && m.p && m.d) {
      _rv1.set(m.p[0] || 0, m.p[1] || 0, m.p[2] || 0);
      _rv2.set(m.d[0] || 0, m.d[1] || 0, m.d[2] || 0);
      try { ok = !!CBZ.cityRagdoll(P, _rv1, _rv2, m.imp || 0); } catch (e) {}
    }
    if (!ok) P.netRag = false; // no ragdoll took the body — interp + deathPose keep it
  }

  // A reliable town or teardown can arrive before the guest has a shell.
  // Coalesce by the host ledger key. A later rebuild cancels an unseen hit.
  const waitingLots = new Map(), MAX_WAITING_LOTS = 2048;
  let town = null, entering = false, lotArena, lotWorld, nextLots = 0, lotsOf = null, byLot = null;
  function clearLots() {
    waitingLots.clear();
    lotArena = lotWorld = lotsOf = byLot = null;
    nextLots = 0;
  }
  function address(m) {
    return Number.isFinite(m?.x) && Number.isFinite(m?.z) ? Math.round(m.x) + "," + Math.round(m.z) : null;
  }
  function waitForLot(key, row) {
    if (!key) return;
    waitingLots.delete(key);
    if (waitingLots.size >= MAX_WAITING_LOTS) waitingLots.delete(waitingLots.keys().next().value);
    waitingLots.set(key, row); nextLots = 0;
  }
  function waitForRuin(m) {
    if (Number.isFinite(m?.at)) waitForLot(address(m), { x: m.x, z: m.z, at: m.at, h: m.h === 1, t: performance.now() });
  }
  // a ruin in a far quarter that is put back into its tile because I have gone: it is a ruin again when I am back
  net.ruinAway = function (lot) {
    const D = CBZ.cityDemolition; if (!net.active || !D?.serialize) return; const key = address({ x: lot.cx, z: lot.cz });
    for (const r of D.serialize().list) if (address(r) === key) waitForRuin(r);
  };
  function lotBy(key) {
    const L = CBZ.structure.allLots();
    if (L !== lotsOf) { lotsOf = L; byLot = new Map(); for (const l of L) byLot.set(Math.round(l.cx) + "," + Math.round(l.cz), l); }
    return byLot.get(key);
  }
  /* A house of the far quarters is drawn with its whole tile until something happens to it
     (city/metro_promote.js): it is made one of its own first, when he is near enough to see it. */
  function ofTile(row) {
    const M = CBZ.metroPromote, P = CBZ.player?.pos; if (row.asked || !M?.at || !P || Math.hypot(row.x - P.x, row.z - P.z) > 1800) return;
    row.asked = true; const r = M.at(row.x, 2, row.z, 1); if (r) M.request(r);
  }
  function lotTakes(lot, row) {
    const S = CBZ.structure, D = CBZ.cityDemolition;
    if (D.has(lot)) return true;
    if (row.k) return lot.demolished || S.applyRow(row, lot);
    if (row.falls) { if (row.h) D.hold?.(lot, true); S.fall(lot, row.f, row.nx, row.nz, row.c); return true; }
    // (he sees it come down still: its heap is laid when it lies)
    if (S.falling?.(lot) && performance.now() - row.t < 30000) return false;
    return D.expired(row) || D.applyOne(row, lot);
  }
  function applyLots() {
    if (!waitingLots.size || performance.now() < nextLots) return;
    const A = CBZ.city?.arena, S = CBZ.structure, D = CBZ.cityDemolition;
    if ((lotArena && lotArena !== A) || (lotWorld && lotWorld !== g.townRun)) { clearLots(); return; }
    if (!A || !D || !S?.allLots) return;
    lotArena = A; lotWorld = g.townRun;
    let budget = 4;                        // (a fallen town over some frames, not in one)
    for (const [key, row] of waitingLots) {
      const lot = lotBy(key);
      if (!lot) { if (!row.k) ofTile(row); continue; }
      // (a house that is still a record falls as one; one going up waits until it stands: city/structural.js boxOf)
      if (!lot.building || !(S.hasShell(lot) || lot.job) || S.raising(lot)) continue;
      try { if (!lotTakes(lot, row)) continue; } catch (e) { console.error("[net] lot", e); }
      waitingLots.delete(key);
      if (!--budget) return;
    }
    if (!waitingLots.size) clearLots(); else nextLots = performance.now() + 500;
  }
  /* A HOUSE THAT GOES, GOES FOR EVERYBODY. Each page weighs the blows it hears of by itself, and a
     fire or a storm besides; the first to find that a house cannot stand says so as it begins to
     fall, and it falls on all of them, from the same floor and the same way. (Only the host said so,
     and only when it lay: what a guest brought down stood on for the host, and a guest saw a house
     there in one picture and a heap in the next.) That it is a ruin, and since when, and when it
     stands again is the host's word still: "bldx", "bldr".
       a row: x z of the lot, the floor, the way of the blow nx nz, 1 its owner's | 2 a contractor's */
  let falls = [];
  function hookFalls() {
    const S = CBZ.structure; if (!S || S.onFall) return;
    S.onFall = function (lot, fl, w, tight) {
      if (!net.active || !net.players.size || g.mode !== "city") return;
      falls.push([Math.round(lot.cx), Math.round(lot.cz), fl | 0, w ? r2(w.nx) : 0, w ? r2(w.nz) : 0, (lot._plotHold ? 1 : 0) | (tight ? 2 : 0)]);
    };
  }
  net.onEv("falls", function (m) {
    if (!net.active || g.mode !== "city" || !Array.isArray(m.l) || m.id !== net.hostId && !net.players.has(m.id)) return;
    for (const q of m.l.slice(0, 600)) if (Array.isArray(q) && q.length === 6 && q.every(Number.isFinite)) {
      const row = { x: q[0], z: q[1], falls: true, f: q[2], nx: q[3], nz: q[4], h: q[5] & 1, c: q[5] & 2, t: performance.now() };
      waitForLot(address(row), row);
    }
  });
  net.onEv("town", function (m) {
    if (!net.guest() || m.id !== net.hostId) return;
    clearLots();
    town = m;
    if (entering) { entering = false; m.whole = true; }
    if (Array.isArray(m.s?.r)) for (const row of m.s.r) {
      if (typeof row?.k === "string") waitForLot(row.k, row);
    }
    if (m.d?.v === 1 && Array.isArray(m.d.list)) for (const row of m.d.list) waitForRuin(row);
    receiveCountries(m);
  });
  net.on("welcome", function () { entering = net.guest(); falls.length = 0; });
  // (what I had brought down in my own town stands in his)
  function standsHere(T) {
    const D = CBZ.cityDemolition, his = new Set(); if (!D?.serialize || T.d?.v !== 1 || !Array.isArray(T.d.list)) return;
    for (const r of T.d.list) his.add(address(r));
    for (const r of D.serialize().list) if (!r.h && !his.has(address(r))) D.rebuildAt(r);
  }
  if (CBZ.onAlways) CBZ.onAlways(46.31, function () {
    hookFalls();
    if (falls.length && net.active) net.sendEv({ e: "falls", l: falls.splice(0, 600) });
    if (!(town || waitingLots.size) || !net.active || g.mode !== "city" || g.state !== "playing" && (town || g.state !== "paused")) return;
    if (town) {
      const T = town; town = null;
      if (T.p != null && CBZ.paceTime) CBZ.paceTime(T.p);
      if (T.whole) try { standsHere(T); } catch (e) { console.error("[net] town", e); }
      try { if (T.f && CBZ.cityFracture) CBZ.cityFracture.apply(T.f); } catch (e) { console.error("[net] town", e); }
      try { if (T.b && T.b.length) net.houseStrike(T.b); } catch (e) { console.error("[net] town", e); }
    }
    applyLots();
  });

  net.onEv("frx", function (m) {
    if (!net.guest() || m.id !== net.hostId || !m.hole) return;
    if (CBZ.cityFracture && CBZ.cityFracture.applyOne) try { CBZ.cityFracture.applyOne(m.hole); } catch (e) {}
  });
  net.onEv("bldx", function (m) {
    if (net.guest() && m.id === net.hostId) waitForRuin(m);
  });
  net.onEv("bldr", function (m) {
    if (!net.guest() || m.id !== net.hostId || !address(m)) return;
    waitingLots.delete(address(m));
    net.clearHouseDamage?.(m.x,m.z);
    try { CBZ.cityDemolition?.rebuildAt(m); } catch (e) {}
  });

  // what a row says of him
  function tell(P, r, n) {
    P.way.pushScalar(n, r[1], r[7] || 0, r[2], r[3], r[4], 0, false);
    const fl = r[5] | 0;
    P.hp = r[6];
    P.ko = (fl & 4) ? 1 : 0;
    P.koAt = P.ko ? P.koAt || performance.now() : 0;
    if (P.armed !== !!(fl & 8)) { P.armed = !!(fl & 8); if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(P); } catch (e) {} }      // (he has a gun)
    if (!!P._netOut !== !!(fl & 16)) { P._netOut = !!(fl & 16); if (!P._netOut && CBZ.gunDiscipline) CBZ.gunDiscipline.rec(P).holdUntil = 0; }      // (he has drawn it; he puts it away)
    if (P.ch) P.ch.handsUp = !!(fl & 2);
    // (how he fell comes in its own word, net/netseen.js "down" and "rag"; who was dead before I came lies there)
    if (fl & 1) { P.dead = true; if (!P.deadAt) P.deadAt = performance.now() - (P.way.length() > 1 ? 0 : 1e4); }
    else if (P.lies && !P.ko && !P.dead) { P.lies = false; P._fallTried = false; P.deadT = 0; if (CBZ.bodyFall) CBZ.bodyFall.getUp(P); P.rises = true; }
  }
  /* A BODY IS SOME MILLISECONDS OF WORK, and a street of them comes in one word. Behind the
     loading card they are made as fast as it goes; in play one after the other, the nearest first,
     in pieces between two pictures (core/loop.js CBZ.inPieces). He is in the street when he is
     whole and dressed, not before, and where the host's last word has him. */
  let making = null;                          // { nid, info, job }
  const waiting = new Map();                  // nid -> his latest row
  // (a body is drawn as far off as when one plays alone: city/peds.js seeFar)
  let SPAWN_MAX_D2 = 125 * 125, PUP_HIDE_D2 = 121 * 121, PUP_SHOW_D2 = 103 * 103, eyeH = 9, eyeV = 0, eyeT = 0;
  function eyeOut() {
    const v = Math.min(200, CBZ.pedVis ? CBZ.pedVis() : 100), cam = CBZ.camera, e = cam && cam.matrixWorld && cam.matrixWorld.elements;
    PUP_SHOW_D2 = v * v; PUP_HIDE_D2 = (v + 16) * (v + 16); SPAWN_MAX_D2 = (v + 24) * (v + 24);
    const now = performance.now(), h = e ? Math.atan2(-e[8], -e[10]) : 0, by = Math.abs(Math.atan2(Math.sin(h - eyeH), Math.cos(h - eyeH)));
    if (now - eyeT < (by > 0.3 || v !== eyeV ? 200 : 5000) || by < 0.02 && v === eyeV && now - eyeT < 20000) return;
    eyeT = now; eyeH = h; eyeV = v; net.sendEv({ e: "eye", to: net.hostId, h: Math.round(h * 100) / 100, v: v });
  }
  net.on("host", function () { eyeT = -1e9; });
  const PUP_BACK_D2 = 18 * 18, PUP_KO_SETTLED_D2 = 58 * 58, PUP_SHARE_D2 = 12 * 12;
  const CAR_HIDE_D2 = 400 * 400, CAR_SHOW_D2 = 380 * 380;      // (past what the host tells of: whoever is told of is drawn)
  // (whoever walks off while I look after him stays until I look away, or until the host speaks of him no more: city/peds.js `held`)
  const watched = function (P, q, now) { if (!(now < P.heldT)) { if (!inView(q, 0, 260)) return false; P.heldT = now + 250; } return true; };
  const _camFwd = new THREE.Vector3();
  let _puppetFrame = 0, lastReap = 0;
  function nearestWaiting() {
    // (his place comes by the quick line, who he is by the sure one: nobody is made before that is known, or he
    //  would have a stranger's body for good)
    const now = performance.now(), P0 = CBZ.player.pos; let near = null, nd = 1e18;
    for (const r of waiting.values()) {
      if (!pedInfo.has(r[0]) && now - r.since < 5000) continue;
      const dx = r[1] - P0.x, dz = r[2] - P0.z, d = dx * dx + dz * dz;
      if (d < nd) { nd = d; near = r; }
    }
    return near && (CBZ.cardUp || nd <= SPAWN_MAX_D2) ? near : null;
  }
  function comesIn(r, info, ch) {
    waiting.delete(r[0]); if (!ch) return;
    const now = pedInfo.get(r[0]) || info, P = makePedPuppet(r[0], now, ch);
    if (!same(now.l, info.l)) dress(ch, now.l);                          // (he has changed his clothes meanwhile)
    P.group.position.set(r[1], r[7] || 0, r[2]); P.group.rotation.y = r[3] || 0; P._lastSeen = performance.now();
    tell(P, r, r.n);
    const fall = earlyFalls.get(r[0]);
    if (fall) {
      earlyFalls.delete(r[0]);
      if (P._lastSeen <= fall.until) playFall(P, fall.m);
    }
  }
  function bringPeople() {
    if (making) {
      const M = making, r = waiting.get(M.nid), w = (pedInfo.get(M.nid) || NOBODY).l || 0, was = M.info.l || 0;
      // (gone before he came; or who he is was told only now: begun again)
      if (!r || !same(w.l, was.l) || w.s !== was.s) { M.job.drop(); making = null; }
      else if (CBZ.cardUp || M.job.done) { making = null; comesIn(r, M.info, CBZ.cardUp ? M.job.finish() : M.job.value); }
      else return;
    }
    if (!waiting.size || !CBZ.makeCharacter) return;
    const t0 = performance.now();
    do {
      const r = nearestWaiting(); if (!r) return;
      const info = pedInfo.get(r[0]) || NOBODY;
      if (CBZ.cardUp || !CBZ.inPieces) comesIn(r, info, whole(bodySteps(info)));
      else { making = { nid: r[0], info: info, job: CBZ.inPieces(parcels(bodySteps(info)), { name: "somebody of the host's", soon: true }) }; return; }
    } while (waiting.size && CBZ.cardUp && performance.now() - t0 < 1500);
  }

  // A world is a sparse delta, so an older datagram can still carry
  // our newest sample for a different person. Match net.track's clock
  // reset rule for flags, pending rigs, and absence timers as well.
  function superseded(prev, n) {
    return prev && n <= prev.n && n > prev.n - 5000;
  }
  function eatWorldRows(rows, n, now, late) {
    for (const r of rows || []) {
      const nid = r[0];
      const P = pup.peds.get(nid);
      if (!P) {
        const prev = waiting.get(nid);
        if ((!late || prev) && !superseded(prev, n)) { r.n = n; r.since = prev ? prev.since : now; waiting.set(nid, r); }
        continue;
      }
      if (superseded(P.way.last(), n)) continue;
      P._lastSeen = now;
      tell(P, r, n);
    }
  }

  let worldClock = null, worldOf = 0, newest = -Infinity, lastArrival = 0, resumeUntil = 0;
  net.on("world", receiveWorld);
  net.on("_lateWorld", function (m) {
    // A reliable scope exit may already have removed a missing actor.
    if (m.t === "world" && worldClock && worldOf === net.hostId) receiveWorld(m, true);
  });
  // (held: a car's row that waited for its looks: no word of its own)
  function receiveWorld(m, late, held) {
    if (!net.guest() || g.mode !== "city") return;
    const now = performance.now();
    if (!worldClock || worldOf !== net.hostId) {
      if (worldClock) earlyFalls.clear();
      worldClock = net.clock(); worldOf = net.hostId; newest = -Infinity; lastArrival = resumeUntil = 0;
    }
    const fresh = !late && !held && (m.n > newest || m.n <= newest - 5000);
    if (fresh) {
      worldClock.heard(m.n); newest = m.n;
      // A stalled phone resumes with a backlog of disjoint deltas. Give
      // parked and idle entities one refresh before the absence sweep.
      // A reliable gone still removes the entity immediately. Frequent
      // gaps cannot keep extending an existing grace period.
      if (lastArrival && now - lastArrival > 300 && !resumeUntil) resumeUntil = now + HEAL_MS;
      lastArrival = now;
    }
    eatWorldRows(m.pd, m.n, now, late);
    eatWorldRows(m.cp, m.n, now, late);
    for (const r of m.cr || []) {
      const nid = r[0];
      let C = pup.cars.get(nid);
      if (!C) {
        if (late) continue;
        if (!carInfo.has(nid)) { r.n = m.n; r.since = carRows.get(nid)?.since || now; carRows.set(nid, r); if (now - r.since < 5000) continue; }      // (which car it is comes by the sure line)
        carRows.delete(nid);
        C = adoptCar(nid, r) || makeCarPuppet(nid);
        if (!C) continue;
        if (!C.car) { C.group.position.set(r[1], r[5] || 0, r[2]); C.group.rotation.y = r[3] || 0; C.heading = r[3] || 0; C.v = r[4] || 0; }
        if (carInfo.get(nid)?.b) (C.car||C)._netArmed=true;
        if (C.car && net.dentsOf) net.dentsOf(C, (carInfo.get(nid) || {}).d);      // (another has them with its body: bodyCar)
      }
      if (superseded(C.way.last(), m.n)) continue;
      C.lastSeen = now;
      C.way.pushScalar(m.n, r[1], r[5] || 0, r[2], r[3], 0, r[4], false);
    }
    // anything the host stopped reporting for a while is gone (despawn/grant)
    if (fresh && now - lastReap > 1000 && now >= resumeUntil) {
      lastReap = now; resumeUntil = 0;
      for (const [nid, fall] of earlyFalls) if (now > fall.until) earlyFalls.delete(nid);
      for (const [nid, P] of pup.peds) {
        if (now - (P._lastSeen || (P._lastSeen = now)) > 4000) dropPedPuppet(nid);
      }
      for (const [nid, C] of pup.cars) {
        if (now - C.lastSeen > 4000) dropCarPuppet(nid);
      }
    }
    // Only old hosts have one shared case.
    if (fresh && !net.individualHeat) g.wanted = m.w | 0;
  }

  // where the host's people and cars are drawn (net.js clock and track)
  if (CBZ.onAlways) CBZ.onAlways(46.3, function (dt) {
    if (!net.guest() || g.mode !== "city" || !worldClock) return;
    const t = worldClock.time(), H = CBZ.netRemoteActor && CBZ.netRemoteActor(net.hostId), way = H ? H.clock.trip() : 0,
      trip = way && Math.max(0, way + worldClock.baseline() - H.clock.baseline());      // (his own place leaves at the beginning of his picture, his people's at its end)
    eyeOut(); bringPeople();
    const cam = CBZ.camera;
    const pp = CBZ.player && CBZ.player.pos;
    const cx = cam ? cam.position.x : (pp ? pp.x : 0);
    const cy = cam ? cam.position.y : (pp ? (pp.y || 0) : 0);
    const cz = cam ? cam.position.z : (pp ? pp.z : 0);
    let cfx = 0, cfz = -1, hasFwd = false;
    if (cam && cam.getWorldDirection) {
      cam.getWorldDirection(_camFwd);
      const fl = Math.hypot(_camFwd.x, _camFwd.z);
      if (fl > 0.05) { cfx = _camFwd.x / fl; cfz = _camFwd.z / fl; hasFwd = true; }
    }
    const now = performance.now();
    const pf = _puppetFrame++;
    const shareGait = CBZ.gait && CBZ.gait.share;
    const wdt = CBZ.wallDt == null ? dt : Math.min(0.1, CBZ.wallDt);        // (a hit-stop here is none where they walk)
    let fallStarts = 0;
    for (const P of pup.peds.values()) {
      if (P.ride) { rideCab(P); continue; }
      // ragdoll physics owns this body now, for as long as it has a place for it (a phone has three: whoever lost his
      // falls the plain way from there, or he stood frozen half way down)
      if (P.netRag) { if (P._ragSlot != null) continue; P.netRag = false; P.lies = !!(CBZ.bodyFall && CBZ.bodyFall.active(P)); }
      const q = P.way.last();
      if (!q) continue;
      const qdx = q.x - cx, qdz = q.z - cz, qd2 = qdx * qdx + qdz * qdz;
      if (!P.group.visible) {
        if (qd2 >= PUP_SHOW_D2) { P.unseen = false; continue; }      // (he walks in from out there)
        if (P.unseen && !P.dead && !P.firedAt && !CBZ.cardUp && CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(q.x, q.z, { minDistance: 0, maxDistance: 1e9, y: (q.y || 0) + 1.05, occlusion: qd2 > 1600 })) continue;
        P.unseen = false; P.group.visible = true;
      } else if (qd2 > PUP_HIDE_D2 && !watched(P, q, now)) {
        P.group.visible = false;
        continue;
      }
      const downAt = P.dead ? P.deadAt : P.koAt;                      // (dead, or shot down and alive: either way he lies there)
      if (downAt && !P.lies && CBZ.bodyFall && now - downAt > 350) {
        if ((!P._fallTried || now >= P._fallRetryAt) && fallStarts < 1) {
          fallStarts++;
          P.group.position.set(q.x, q.y || 0, q.z);
          const started = !!CBZ.bodyFall.start(P, { dead: !!P.dead, ko: !P.dead, hold: true, force: 0, alreadyLying: now - downAt > 5000 });
          P.lies = started;
          if (!started) { P._fallTried = true; P._fallRetryAt = now + 1000; }
          else { P._fallTried = false; }
        }
      }
      if ((P.lies || P.rises) && CBZ.bodyFall) {
        if (CBZ.bodyFall.active(P)) { CBZ.bodyFall.tick(P, dt); continue; }
        P.rises = false;
        if (P.dead) { if (!P.deadT) P.deadT = 5; continue; }
      }
      const s = P.way.at(t, wdt, trip);
      if (!s) continue;
      P.group.position.set(s.x, s.y, s.z);
      const dx = s.x - cx, dz = s.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > PUP_HIDE_D2 && !watched(P, s, now)) { P.group.visible = false; continue; }
      if (!P.dead) {
        P.group.rotation.y = s.h;
        const firing = !!(P.armed && P.firedAt && now - P.firedAt < 1600);
        if (CBZ.animChar || shareGait) {
          const outCulled = P._outN > 8 && !firing;
          const dot = dx * cfx + dz * cfz;
          const behind = hasFwd && !firing && d2 > PUP_BACK_D2 && dot < 0 && dot * dot > 0.3025 * d2;
          const koSettled = P.ko > 0 && d2 > PUP_KO_SETTLED_D2;
          // His legs keep to the ground he covers on this screen, not to the pace he had when
          // the host last spoke of him: a foot on the ground stays where it was put.
          P.pace = P.pace === undefined ? s.go : P.pace + (s.go - P.pace) * (1 - Math.exp(-14 * wdt));
          if (!outCulled && !behind && !koSettled) {
            const spd = s.s < 0.05 && P.pace < 0.25 ? 0 : P.pace;
            // Give back a shared stride even on the first stopped frame,
            // before idle animation starts skipping frames.
            if (spd > 0.05 || P._borrowedStride) {
              P._idleDt = 0;
              P._idleX = s.x; P._idleZ = s.z; P._idleH = s.h;
              const far = d2 > PUP_SHARE_D2;
              if (shareGait) P._borrowedStride = shareGait(P.ch, spd, wdt, far && !firing);
              else if (CBZ.animChar) CBZ.animChar(P.ch, spd, wdt);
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
                // (he only breathes: near you in every picture, across the street in every second, further off in every fourth)
                if (CBZ.animChar && ((pf + P.nid) & (d2 < 14 * 14 ? 0 : d2 < 26 * 26 ? 1 : 3)) === 0) {
                  const banked = Math.min(0.25, P._idleDt);
                  P._idleDt = 0;
                  CBZ.animChar(P.ch, 0, banked);
                }
              }
            }
          }
        }
        if (P.armed && CBZ.poseGun) { if (firing) CBZ.gunDiscipline.trigger(P, "fired"); CBZ.poseGun(P, dt); }      // (in his hand when he has drawn it, up when he shoots: the same hands as on the host's page)
      }
    }
    const ci = CBZ.carInstances, FF = CBZ.farForms, due2 = CBZ.carDueD2 ? CBZ.carDueD2() : CAR_SHOW_D2;
    let want = null, wantD = 1e18, spare = null, spareD = 0; carNotes.length = carsBuilt = 0;
    for (const C of pup.cars.values()) {
      if (!C.car && !C._proxy && !C.group.visible) {
        const q = C.way.last();
        if (!q) continue;
        const qdx = q.x - cx, qdz = q.z - cz;
        if (qdx * qdx + qdz * qdz >= CAR_SHOW_D2) continue;
      }
      const s = C.way.at(t, wdt, trip);
      if (!s) continue;
      if (C.car) {                       // (it stands here as it stands there: only when somebody drives it off does it move)
        if (C.car.player) continue;
        const mdx = s.x - C.car.pos.x, mdz = s.z - C.car.pos.z;
        if (mdx * mdx + mdz * mdz < 0.1225) continue;
        const wasParkedProxy = !!(C.car._proxy && C.car._proxyRec && !C.car._proxyRec.mover);
        const wasAsleep = !!C.car._sleep;
        if (wasAsleep) C.car._sleep = false;
        C.car.pos.x = s.x; C.car.pos.z = s.z; C.car.heading = s.h; C.car.v = s.v || 0;
        C.group.position.set(s.x, s.y, s.z);
        C.group.rotation.y = s.h;
        if (wasParkedProxy && ci) {
          ci.release(C.car);
          C.car._proxyRetry = 0;
          ci.acquire(C.car, true);
        } else if (wasAsleep && C.car.group) {
          C.car.group.visible = true;
        }
        continue;
      }
      C.group.position.set(s.x, s.y, s.z);
      C.group.rotation.y = s.h;
      C.heading = s.h; C.v = s.v || 0;
      const dx = s.x - cx, dy = s.y - cy, dz = s.z - cz, d2 = dx * dx + dz * dz, d3 = d2 + dy * dy;
      carNotes.push(C); if (!C.ai && C.v > 1) { C.ai = true; }
      if (C._deferred) {                 // (his far form draws him, and whoever has none, a light bar on his roof, gets his body as soon as he is told of)
        if (d3 < wantD && d3 < (FF && FF.can && FF.can(C) ? due2 : CAR_SHOW_D2)) { want = C; wantD = d3; }
        continue;
      }
      carsBuilt++;
      if (d2 > CAR_HIDE_D2) { if (C._proxy && ci) ci.release(C); C.group.visible = false; C._farBody = true; }
      else CBZ.carMoverVis(C, d2);
      if (C._farBody && d3 > spareD) { spare = C; spareD = d3; }
    }
    if (want || spare) bringCars(want, wantD, spare, spareD, due2);
  });

  // ---- guest car entry: ownership request ---------------------------------
  const nearbyCars=[];
  CBZ.netBombTargets = function (x,z) {
    nearbyCars.length=0;
    for (const v of pup.cars.values()) {
      const c=v.car||v;
      if(c.pos&&Math.abs(x-c.pos.x)<3.5&&Math.abs(z-c.pos.z)<3.5)nearbyCars.push(c);
    }
    return nearbyCars;
  };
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

  /* ONE OF THE HOST'S CARS: he is asked for it, he has whoever sits in it out of it, and gives it. The door's own word (city/boarding.js:
     Drive, Pull out) does it, and F beside it. A car that stands in both streets with somebody in it is his to empty as well. */
  CBZ.netTakeCar = function (c) {
    const nid = c && (c._netCar ? c.nid : c._netNid);
    if (!nid || !net.guest() || g.mode !== "city" || g.state !== "playing" || CBZ.player.driving || CBZ.player._doorArc) return false;
    if (pendingCar) return true;
    const request = pendingCar = { nid: nid };
    net.sendEv({ e: "carReq", to: net.hostId, nid: nid });
    setTimeout(function () { if (pendingCar === request) pendingCar = 0; }, 1500);
    return true;
  };
  addEventListener("keydown", function (e) {
    if (e.key.toLowerCase() === "f" && !e.repeat && net.guest()) CBZ.netTakeCar(nearestPuppetCar(CBZ.player.pos.x, CBZ.player.pos.z, 4.0));
  });

  net.onEv("carGrant", function (m) {
    if (!net.guest()) return;
    const other = pendingCar && pendingCar.nid !== m.nid;
    if (!other) pendingCar = 0;
    dropCarPuppet(m.nid);
    const P = CBZ.player;
    if (other || !CBZ.cityMakeCar || !P || P._doorArc || P.driving || P.dead || P._pulledOut ||
        g.mode !== "city" || Math.hypot(P.pos.x - m.x, P.pos.z - m.z) > 6) {
      // A late grant already removed this car from the host's street.
      // Return it through the normal exit protocol instead of taking the player.
      net.sendEv({ e: "carRel", to: net.hostId, m: m.m, p: m.p, x: m.x, z: m.z, h: m.h || 0, w: m.w });
      return;
    }
    try {
      const car = CBZ.cityMakeCar(m.x, m.z, m.h || 0, false, modelOf(m.m), 0, m.p);
      car.ai = false; car._netOwned = true; car.stolen = true; net.carWorn?.(car, m.w);
      CBZ.cityEnterVehicle?.(car, { seat: "driver" });
    } catch (e) { console.error("[net] carGrant", e); }
  });
  net.onEv("carDeny", function (m) {
    // Two got into it at the same moment, each on his own screen. The host says whose it is; the other gets out.
    if (mine && mine.nid === m.nid) {
      const c = mine.car; mine = null;
      if (CBZ.player._vehicle === c) { c._netOwned = false; CBZ.cityExitVehicle?.(); }
      const i = (CBZ.cityCars || []).indexOf(c); if (i >= 0) CBZ.cityCars.splice(i, 1);
      if (c.group?.parent) c.group.parent.remove(c.group);
    }
    if (pendingCar && pendingCar.nid !== m.nid) return;
    pendingCar = 0;
    if(m.disabled)return;
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Someone beat you to that car", 1.4);
  });

  let mine = null;                                             // {nid, car}: said to be mine, and it can still be denied
  // I have got into one that stands in both streets: it is out of the host's now
  if (CBZ.onAlways) CBZ.onAlways(46.32, function () {
    const c = net.guest() && CBZ.player.driving ? CBZ.player._vehicle : null;
    if (!c || !c._netNid) return;
    net.sendEv({ e: "carReq", to: net.hostId, nid: c._netNid, have: 1 });
    mine = { nid: c._netNid, car: c };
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
        net.sendEv({ e: "carRel", to: net.hostId, m: net.carModel(car.model), p: net.carPaint(car), x: car.pos.x, z: car.pos.z, h: car.heading || 0 , w: net.carWear?.(car) });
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
  // (one that comes fast is kept for the replay, should it end badly: city/kill_replay.js)
  function keepCar(P, group, last) {
    if (!last || !(Math.abs(last.v) > 4) || !CBZ.killReplay) return;
    const x = group.position.x - P.pos.x, z = group.position.z - P.pos.z; if (x * x + z * z < 900) CBZ.killReplay.watch(group, true, 0.5);
  }
  function pushOutOfCar(P, cx, cz, h, dims, v, group, driver) {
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
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(Math.min(150, 10 + vmag * 4.5), cx, cz, "run over", false, driver || null, vmag < 16, { car: { group: group, pos: group.position }, speed: vmag });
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
        if (!R.driving || R.fly || !R.carVis) continue;
        const dims = R.carVis.userData && R.carVis.userData.vehicleDims;
        const last = R.carWay.last();
        keepCar(P, R.carVis, last);
        pushOutOfCar(P, R.carVis.position.x, R.carVis.position.z, R.carVis.rotation.y, dims, last ? last.v : 0, R.carVis, R);
      }
    }
    // puppet traffic is solid (guests; the host's real cars already collide)
    if (net.guest()) {
      for (const C of pup.cars.values()) {
        if (C.car) continue;
        const dx = P.pos.x - C.group.position.x, dz = P.pos.z - C.group.position.z;
        if (dx * dx + dz * dz > 900) continue;
        const last = C.way.last();
        keepCar(P, C.group, last);
        if (dx * dx + dz * dz > 25) continue;
        const dims = C.group.userData && C.group.userData.vehicleDims;
        pushOutOfCar(P, C.group.position.x, C.group.position.z, C.group.rotation.y, dims, last ? last.v : 0, C.group, null);
      }
    }
  });
})();
