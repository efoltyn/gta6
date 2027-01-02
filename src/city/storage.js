/* ============================================================
   city/storage.js — PROPERTY YOU KEEP THINGS IN. A lock-up is a real unit
   with a roller door you raise: your cars are parked inside it, your crates
   and guns are on the floor and the rack where you put them.

   THE FIVE PROPERTIES
     garage1 / garage2   two lock-up blocks on the nearest clear hardstanding
                         to the car lot (2 bays / 10 bays, a door a bay)
     warehouse           a dockside shed by the beach: 6 bays, 3 wide doors
     freeport            an 8-bay block inside the Freeport's own fence
                         (city/govcomplex.js built the yard; its sign stays
                         at the gate, where the yard is sold)
     hangar              the airfield's own small hangar (city/airport_kit.js
                         built it). Nothing is built here: the sign stands at
                         its doors and the F-35 keep-gate is its floor
                         (CBZ.cityStorageHangarHit, read by playeraircraft.js)

   WHERE A UNIT STANDS is found, not typed: the nearest rectangle to its
   anchor that is dry, flat, off every road, lot, plot, keep-out and collider,
   with a clear forecourt in front of the doors (findSite). The site is saved
   and checked again on every boot, so a unit stays put unless the world under
   it changed.

   WHAT IS IN A UNIT (all of it in the save slot w.storage)
     cars     a record per car: which place, where in it (unit-local metres
              and heading), model, paint, mods, still hot or not. A car you
              leave inside stays exactly there, as a real CBZ.cityCars car;
              its body is put back whenever you are near, after a reload too.
              Taking it out is getting in and driving out: the record goes
              when the car leaves. A stolen car behind a shut door is yours.
              The same rule keeps the cars in a garage you built on your own
              land (city/compoundkit.js lists those as places).
     guns     on the rack on the back wall: the gun in your hands goes up
              (CBZ.lockWeapon), a gun comes down (CBZ.unlockWeapon)
     crates   ammunition is bought by the crate from a gun-shop clerk
              (CBZ.cityCounterAsk), carried as an item, put down on the
              pallet, and rounds are taken out of the box on the floor

   VERBS (city/interactions.js): Buy it $X on the sign · Raise / Lower on a
   door (on foot or from the driver's seat) · Put up / Take on the rack ·
   Stack on the pallet · Take N rounds / Take all on a crate.

   DRAW CALLS: a unit is two merged kits (shell + inside, ~6 meshes), one mesh
   per door, the sign; built when you are within sight and freed past it.

   Exposes: CBZ.cityStorage, CBZ.cityStorageHangarHit, CBZ.cityStorageReset,
   CBZ.storageSign.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  function money(n) { n = Math.round(n || 0); return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString(); }
  function note(m, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s); }
  function big(m) { if (CBZ.city && CBZ.city.big) CBZ.city.big(m); }
  function sfx(n) { if (CBZ.sfx) { try { CBZ.sfx(n); } catch (e) {} } }
  function arena() { return (CBZ.city && CBZ.city.arena) || null; }
  function arenaRoot() { const a = arena(); return a ? a.root : null; }
  function floorY(x, z) { if (CBZ.floorAt) { try { return +CBZ.floorAt(x, z) || 0; } catch (e) {} } return 0; }
  function asIs(s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  // cash first, then the bank
  function canAfford(amt) { return ((g.cash || 0) + (g.cityBank || 0)) >= amt; }
  function charge(amt) {
    amt = Math.round(amt);
    if (!canAfford(amt)) return false;
    let owe = amt; const fromCash = Math.min(g.cash || 0, owe);
    g.cash = (g.cash || 0) - fromCash; owe -= fromCash;
    if (owe > 0) g.cityBank = Math.max(0, (g.cityBank || 0) - owe);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return true;
  }

  // ============================================================
  //  THE CATALOG
  //  unit: bays (cars), perDoor (bays behind one door), depth, h, doorH,
  //        pegs (guns on the rack), crates (boxes on the pallet), colours
  // ============================================================
  const PROPERTIES = [
    { id: "garage1", name: "Two-Bay Garage", kind: "garage", cost: 35000, anchor: "carlot",
      unit: { bays: 2, perDoor: 1, depth: 7.4, h: 3.0, doorH: 2.4, pegs: 4, crates: 2, wall: 0x6f665b, door: 0x163a6e, roof: 0x25272b },
      blurb: "A lock-up off the car lot. Two bays, a roller door each." },
    { id: "garage2", name: "Ten-Car Block", kind: "garage", cost: 140000, anchor: "carlot",
      unit: { bays: 10, perDoor: 1, depth: 7.4, h: 3.0, doorH: 2.4, pegs: 6, crates: 4, wall: 0x6f665b, door: 0x1d4a2c, roof: 0x25272b },
      blurb: "A whole row of lock-ups. Ten bays, ten doors." },
    { id: "warehouse", name: "Dockside Warehouse", kind: "warehouse", cost: 450000, anchor: "beach",
      unit: { bays: 6, perDoor: 2, depth: 11.5, h: 4.6, doorH: 3.4, pegs: 8, crates: 8, wall: 0x596169, door: 0x7c3d10, roof: 0x2a2e33 },
      blurb: "A shed on the water. Six bays behind three wide doors, a rack and a pallet for the armoury." },
    { id: "hangar", name: "Halloran Private Hangar", kind: "hangar", cost: 1200000, anchor: "airport", hangarSlot: "east", cap: 8,
      blurb: "Private arch hangar at Halloran Intl. Park any plane, helicopter, tank, or car inside and it stays." },
    { id: "hangar_west", name: "Halloran West Hangar", kind: "hangar", cost: 1400000, anchor: "airport", hangarSlot: "west", cap: 8,
      blurb: "Second arch hangar at Halloran Intl. Keeps fighters, helicopters, tanks, and vehicles permanently." },
    { id: "hangar_big", name: "Halloran Mega Hangar", kind: "hangar", cost: 3200000, anchor: "airport", hangarSlot: "big", cap: 16,
      blurb: "Massive 90x66m widebody portal hangar at Halloran Intl. Fits airliners, bombers, tanks, and a whole fleet." },
    { id: "hangar_cape", name: "Cape Harbor Hangar", kind: "hangar", cost: 950000, anchor: "airport_cape", hangarSlot: "cape", cap: 8,
      blurb: "Regional airport hangar at Cape Harbor. Park any aircraft, tank, or vehicle inside to keep it." },
    /* THE FREEPORT is city/govcomplex.js's `freeport` yard, and it closes
       through city/cashstore.js (money handed over in bags at the gate sits in
       an escrow that file owns, so the price left to pay is not `cost`). This
       file owns the deed (owns / grant) and the vehicle block in the yard. */
    { id: "freeport", name: "Freeport Compound", kind: "compound", cost: 1750000, anchor: "freeport",
      unit: { bays: 8, perDoor: 2, depth: 8.4, h: 4.0, doorH: 3.0, pegs: 8, crates: 8, wall: 0x4f5961, door: 0x8a5206, roof: 0x272b30 },
      blurb: "A bonded freight yard on its own land: dock, racks, a container yard, a cargo strip and an eight-bay vehicle block." },
  ];
  const PROP_BY_ID = {};
  for (const p of PROPERTIES) { PROP_BY_ID[p.id] = p; p.vehCap = p.unit ? p.unit.bays : (p.cap || 0); }

  // a crate: the item you carry, the rounds in it, how many come out at a time
  const AMMO_CRATES = [
    { id: "sidearm",   label: "9mm crate",    qty: 90,  take: 30, cost: 600,  tone: 0x5d6b3a, size: [0.5, 0.26, 0.34], one: "round", many: "rounds" },
    { id: "shotgun",   label: "12-gauge box", qty: 40,  take: 10, cost: 900,  tone: 0x8a3a2c, size: [0.46, 0.24, 0.32], one: "shell", many: "shells" },
    { id: "carbine",   label: "5.56 crate",   qty: 150, take: 30, cost: 1400, tone: 0x4d5a34, size: [0.58, 0.3, 0.36], one: "round", many: "rounds" },
    { id: "smg",       label: "SMG crate",    qty: 180, take: 30, cost: 1300, tone: 0x55603f, size: [0.56, 0.28, 0.36], one: "round", many: "rounds" },
    { id: "bazooka",   label: "Rocket crate", qty: 6,   take: 1,  cost: 5200, tone: 0x3f4a30, size: [0.74, 0.3, 0.4], one: "rocket", many: "rockets" },
    { id: "glauncher", label: "40mm crate",   qty: 12,  take: 2,  cost: 2600, tone: 0x6a6f3c, size: [0.54, 0.3, 0.36], one: "grenade", many: "grenades" },
  ];
  const CRATE_BY_ID = {}; for (const c of AMMO_CRATES) CRATE_BY_ID[c.id] = c;
  function econ() { return CBZ.cityEcon || null; }
  // the crates are real items in the city's catalog (a thing in your bag)
  function registerItems() {
    const E = econ(), IT = E && E.ITEMS; if (!IT) return;
    for (const c of AMMO_CRATES) if (!IT[c.label]) IT[c.label] = { value: c.cost, tag: "tool", crate: c.id };
  }
  registerItems();

  // ============================================================
  //  STATE (one plain object, mirrored to the save slot w.storage)
  //    owned    { [propId]: true }
  //    vehicles [ { place, name, lx, lz, lh, color?, mods?, hot? } ]
  //    guns     { [propId]: [weaponId, ...] }         the racks
  //    crates   [ { unit, id, n } ]                   boxes on the pallets
  //    sites    { [propId]: { x, z, q } }             where each unit stands
  // ============================================================
  function state() {
    if (!g.cityStorage) g.cityStorage = {};
    const s = g.cityStorage;
    if (!s.owned) s.owned = {};
    if (!Array.isArray(s.vehicles)) s.vehicles = [];
    if (!Array.isArray(s.storedArmor)) s.storedArmor = [];
    if (!Array.isArray(s.storedAir)) s.storedAir = [];
    if (!s.guns || typeof s.guns !== "object") s.guns = {};
    if (!Array.isArray(s.crates)) s.crates = [];
    if (!s.sites || typeof s.sites !== "object") s.sites = {};
    return s;
  }
  function owns(id) { return !!state().owned[id]; }
  function gunsOf(id) { const s = state(); return s.guns[id] || (s.guns[id] = []); }
  function cratesOf(id) { return state().crates.filter(function (c) { return c && c.unit === id; }); }
  function carsOf(key) { return state().vehicles.filter(function (v) { return v && v.place === key; }); }
  function vehCapTotal() {
    let c = 0; for (const p of PROPERTIES) if (owns(p.id)) c += p.vehCap || 0;
    if (CBZ.compoundKit && CBZ.compoundKit.garageBays) { try { c += CBZ.compoundKit.garageBays() | 0; } catch (e) {} }
    if (CBZ.compoundKit && CBZ.compoundKit.hangars) { try { c += (CBZ.compoundKit.hangars().length || 0) * 8; } catch (e) {} }
    return c;
  }
  function storedVehicleCount() {
    const s = state();
    return s.vehicles.length + s.storedArmor.length + s.storedAir.length;
  }

  function persist() {
    if (!CBZ.cityWorldEnsure) return;
    const w = CBZ.cityWorldEnsure(); if (!w) return;
    const s = state();
    w.storage = {
      owned: clone(s.owned), vehicles: clone(s.vehicles),
      storedArmor: clone(s.storedArmor), storedAir: clone(s.storedAir),
      guns: clone(s.guns), crates: clone(s.crates), sites: clone(s.sites),
    };
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
  }
  function hydrate() {
    const s = state();
    if (g._cityStorageHydrated) return;
    g._cityStorageHydrated = true;
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    const src = w && w.storage;
    let oldAmmo = s.ammo || null;
    if (src) {
      if (src.owned) for (const k in src.owned) if (PROP_BY_ID[k] && src.owned[k]) s.owned[k] = true;
      if (Array.isArray(src.vehicles)) s.vehicles = clone(src.vehicles).filter(function (v) { return v && typeof v === "object"; });
      if (Array.isArray(src.storedArmor)) s.storedArmor = clone(src.storedArmor).filter(function (v) { return v && typeof v === "object" && v.unitId; });
      if (Array.isArray(src.storedAir)) s.storedAir = clone(src.storedAir).filter(function (v) { return v && typeof v === "object" && (v.unitId || v.airframeType); });
      if (src.guns && typeof src.guns === "object") s.guns = clone(src.guns);
      if (Array.isArray(src.crates)) s.crates = clone(src.crates).filter(function (c) { return c && CRATE_BY_ID[c.id] && (c.n | 0) > 0; });
      if (src.sites && typeof src.sites === "object") s.sites = clone(src.sites);
      if (src.ammo) oldAmmo = src.ammo;
    }
    // A SAVE FROM BEFORE THE UNITS HAD INSIDES. A stored car was a name in a
    // list: it is given a bay (adoptLegacy, once its place is known). The
    // locker was a count per calibre: each count is a box on the pallet.
    for (let i = s.vehicles.length - 1; i >= 0; i--) {
      const v = s.vehicles[i];
      if (v.place !== undefined && v.name) continue;
      if (v.kind === "jet" || !(v.model || v.name)) { s.vehicles.splice(i, 1); continue; }
      s.vehicles[i] = { place: null, name: v.model || v.name };
    }
    if (oldAmmo) {
      let home = null;
      for (const p of PROPERTIES) if (p.unit && owns(p.id) && (p.kind === "warehouse" || p.kind === "compound")) home = home || p.id;
      for (const p of PROPERTIES) if (p.unit && owns(p.id)) home = home || p.id;
      if (home) for (const id in oldAmmo) { const n = oldAmmo[id] | 0; if (n > 0 && CRATE_BY_ID[id]) s.crates.push({ unit: home, id: id, n: n }); }
    }
    delete s.ammo; delete s.lastRetrieve;
  }

  // ============================================================
  //  THE UNIT'S OWN FRAME. Origin: the middle of the door line, on the
  //  outer face. Local +X runs along the front, local +Z goes IN. A unit
  //  stands square to the world (q quarter turns), so every wall is an AABB.
  // ============================================================
  const BP = 3.7;        // bay pitch
  const WT = 0.3;        // wall thickness
  const EP = 0.6;        // end pad: room to open a car door against the end wall
  const PIER = 0.7;      // masonry between two doors
  const FC = 7;          // clear forecourt in front of the doors
  const CR_P = 0.85;     // crate pitch along the pallet
  const QC = [1, 0, -1, 0], QS = [0, 1, 0, -1];
  function frame(ox, oz, q) {
    const c = QC[q & 3], s = QS[q & 3];
    return {
      ox: ox, oz: oz, q: q & 3, yaw: (q & 3) * Math.PI / 2, c: c, s: s,
      w: function (lx, lz) { return { x: ox + lx * c + lz * s, z: oz - lx * s + lz * c }; },
      l: function (x, z) { const dx = x - ox, dz = z - oz; return { x: dx * c - dz * s, z: dx * s + dz * c }; },
      box: function (x0, x1, z0, z1) {
        const a = this.w(x0, z0), b = this.w(x1, z1);
        return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
      },
    };
  }
  function dimsOf(u) {
    if (u._d) return u._d;
    const W = u.bays * BP + 2 * EP, D = u.depth, nd = Math.ceil(u.bays / u.perDoor), DW = BP * u.perDoor - PIER;
    const doors = [];
    for (let j = 0; j < nd; j++) doors.push(-W / 2 + EP + BP * u.perDoor * (j + 0.5));
    const cols = Math.ceil(u.pegs / 2), boardW = cols * 0.72 + 0.1;
    const rackX = -W / 2 + WT + 0.35 + boardW / 2;
    return (u._d = { W: W, D: D, H: u.h, DH: u.doorH, DW: DW, doors: doors, cols: cols, boardW: boardW,
      rackX: rackX, crateX0: rackX + boardW / 2 + 0.8, x0: -W / 2 + WT, x1: W / 2 - WT, z0: WT, z1: D - WT });
  }
  function bayX(u, i) { return -dimsOf(u).W / 2 + EP + BP * (i + 0.5); }
  // the ground a unit needs: itself, a margin, the forecourt (the sign stands in the margin)
  function footprint(F, d) { return F.box(-d.W / 2 - 1.9, d.W / 2 + 1.2, -FC, d.D + 1.2); }

  // ============================================================
  //  WHERE IT GOES
  // ============================================================
  function carlotAnchor() {
    const A = arena(); if (!A) return null;
    const lots = A.shopLots || (A.lots || []).filter(function (l) { return l.building && l.building.shop; });
    const lot = (lots && lots.find(function (l) { return l.kind === "carlot"; })) || A.chopShop || null;
    return lot && lot.cx != null ? { x: lot.cx, z: lot.cz } : null;
  }
  // the hardstanding beside the beach's far end, between the seawall and the ring road
  function beachAnchor() {
    const A = arena(); const sh = A && A.shore;
    if (!sh || !sh.beach || sh.ES == null) return null;
    const inland = (A.center && A.center.z > sh.ES) ? 1 : -1;
    return { x: sh.beach.x1 + 45, z: sh.ES + inland * 14 };
  }
  function beachRect() {
    const A = arena(); const sh = A && A.shore;
    if (!sh || !sh.beach || sh.ES == null) return null;
    return { minX: sh.beach.x0 - 4, maxX: sh.beach.x1 + 4, minZ: sh.ES - 50, maxZ: sh.ES + 27 };
  }
  function airportRegion() {
    const A = arena(); const regs = (A && A.regions) || [];
    return regs.find(function (r) { return r.biome === "airport" && r.kind === "rect"; })
      || regs.find(function (r) { return /airport/i.test(r.name || "") && r.kind === "rect"; }) || null;
  }
  function airportAnchor(cape) {
    const A = arena(); const regs = (A && A.regions) || [];
    if (cape) {
      const ch = regs.find(function (r) { return r && r.kind === "rect" && /cape|harbor/i.test(r.name || "") && (r.biome === "airport" || /airport/i.test(r.name || "")); });
      if (ch) return { x: (ch.minX + ch.maxX) / 2, z: (ch.minZ + ch.maxZ) / 2 };
      const all = regs.filter(function (r) { return r && r.biome === "airport" && r.kind === "rect"; });
      if (all.length > 1) return { x: (all[1].minX + all[1].maxX) / 2, z: (all[1].minZ + all[1].maxZ) / 2 };
    }
    const air = airportRegion();
    if (air) return { x: (air.minX + air.maxX) / 2, z: (air.minZ + air.maxZ) / 2 };
    if (CBZ.cityMegaTower) { try { const t = CBZ.cityMegaTower(); if (t && t.hangar) return { x: t.hangar.x, z: t.hangar.z }; } catch (e) {} }
    return null;
  }
  function freeportSite() {
    const L = CBZ.govComplexes; if (!L) return null;
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "freeport" && L[i].rect) return L[i];
    return null;
  }
  // the gate and which way is out of it (the yard's record says; never typed)
  function freeportGate() {
    const s = freeportSite(); if (!s) return null;
    const gt = s.gate || { x: s.cx, z: s.rect.maxZ };
    let ox = 0, oz = 0;
    const o = s.warehouse && s.warehouse.out;
    if (o && (o.x || o.z)) { ox = o.x; oz = o.z; }
    else { ox = gt.x - s.cx; oz = gt.z - s.cz; if (Math.abs(ox) > Math.abs(oz)) { ox = Math.sign(ox); oz = 0; } else { oz = Math.sign(oz) || 1; ox = 0; } }
    return { x: gt.x, z: gt.z, ox: ox, oz: oz, site: s };
  }
  // anchor: where the search starts. face: what the doors should look at.
  // NULL when the world has no such place (Frontier's survey has no airport,
  // beach or freight yard): the property then has no sign, no storage and no
  // map spot. It never falls back to the arena's centre, which is a town's
  // main crossroads (the hangar signs that stood in Juniper's Main Street).
  function anchorOf(prop) {
    const A = arena();
    const centre = A && A.center ? { x: A.center.x, z: A.center.z } : { x: 0, z: 0 };
    if (prop.anchor === "carlot") { const a = carlotAnchor(); return a ? { x: a.x, z: a.z, face: a } : null; }
    if (prop.anchor === "beach") { const a = beachAnchor(); return a ? { x: a.x, z: a.z, face: centre } : null; }
    if (prop.anchor === "airport") { const a = airportAnchor(false); return a ? { x: a.x, z: a.z, face: a } : null; }
    if (prop.anchor === "airport_cape") { const a = airportAnchor(true); return a ? { x: a.x, z: a.z, face: a } : null; }
    if (prop.anchor === "freeport") {
      const G = freeportGate(); if (!G) return null;
      const lane = { x: G.x - G.ox * 42, z: G.z - G.oz * 42 };
      const r = G.site.rect, W = G.site.warehouse || {};
      const avoid = [];
      if (W.strip) avoid.push(W.strip.len != null
        ? { minX: W.strip.x - W.strip.len / 2 - 4, maxX: W.strip.x + W.strip.len / 2 + 4, minZ: W.strip.z - (W.strip.w || 26) / 2 - 4, maxZ: W.strip.z + (W.strip.w || 26) / 2 + 4 } : null);
      if (W.apron) avoid.push({ minX: W.apron.x - (W.apron.r || 26) - 6, maxX: W.apron.x + (W.apron.r || 26) + 6, minZ: W.apron.z - (W.apron.r || 26) - 6, maxZ: W.apron.z + (W.apron.r || 26) + 6 });
      if (W.dock) avoid.push({ minX: W.dock.x - 22, maxX: W.dock.x + 22, minZ: W.dock.z - 16, maxZ: W.dock.z + 16 });
      // the lane from the gate to the shed stays a lane
      avoid.push({ minX: Math.min(G.x, lane.x) - 11, maxX: Math.max(G.x, lane.x) + 11, minZ: Math.min(G.z, lane.z) - 11, maxZ: Math.max(G.z, lane.z) + 11 });
      return { x: lane.x + G.oz * 46, z: lane.z - G.ox * 46, face: lane,
        within: { minX: r.minX + 9, maxX: r.maxX - 9, minZ: r.minZ + 9, maxZ: r.maxZ - 9 }, avoid: avoid.filter(Boolean), inYard: true };
    }
    return null;
  }

  const GC = 12;         // the solids' grid cell (metres)
  function hitSolid(ob, r) {
    if (hitAny(ob.wide, r)) return true;
    const x0 = Math.floor(r.minX / GC), x1 = Math.floor(r.maxX / GC), z0 = Math.floor(r.minZ / GC), z1 = Math.floor(r.maxZ / GC);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const a = ob.grid.get(ix * 100003 + iz);
      if (a && hitAny(a, r)) return true;
    }
    return false;
  }
  function hitAny(list, r) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.maxX > r.minX && a.minX < r.maxX && a.maxZ > r.minZ && a.minZ < r.maxZ) return true;
    }
    return false;
  }
  // (the lots and roads round a place are laid beside each other as numbers once, by the first who asks: a search goes through
  // three hundred of them for each of some thousand candidates, 58 ms in one frame, looks/r111/v61)
  function hitRects(ob, r) {
    const L = ob.rects; let B = ob.box;
    if (!B || ob.boxN !== L.length) { B = ob.box = new Float64Array(L.length * 4); ob.boxN = L.length; for (let i = 0, q = 0; i < L.length; i++, q += 4) { const a = L[i]; B[q] = a.minX; B[q + 1] = a.maxX; B[q + 2] = a.minZ; B[q + 3] = a.maxZ; } }
    const x0 = r.minX, x1 = r.maxX, z0 = r.minZ, z1 = r.maxZ;
    for (let q = 0, n = L.length * 4; q < n; q += 4) if (B[q + 1] > x0 && B[q] < x1 && B[q + 3] > z0 && B[q + 2] < z1) return true;
    return false;
  }
  /* WHAT IS ALREADY THERE, within R of a point: every solid the world has
     (CBZ.colliders), every lot, road, narrow region rect (a link road, a
     bridge approach), the beach, the other units, the city's parked
     fixtures. Gathered once per search; a candidate is then a few dozen
     rectangle tests. */
  function gather(cx, cz, R, A0, skipId) {
    const A = arena(), ob = { cols: [], rects: [] };
    const near = function (r) { return !(r.maxX < cx - R || r.minX > cx + R || r.maxZ < cz - R || r.minZ > cz + R); };
    // (the city has tens of thousands of solids: they go in a coarse grid, so
    //  a candidate asks only the cells it covers)
    const C = CBZ.colliders || [];
    ob.grid = new Map(); ob.wide = [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.minX == null || c._lockup || !near(c)) continue;
      ob.cols.push(c);
      const x0 = Math.floor(c.minX / GC), x1 = Math.floor(c.maxX / GC), z0 = Math.floor(c.minZ / GC), z1 = Math.floor(c.maxZ / GC);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) { ob.wide.push(c); continue; }
      for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
        const k = ix * 100003 + iz; let a = ob.grid.get(k);
        if (!a) ob.grid.set(k, a = []);
        a.push(c);
      }
    }
    const lots = (A && A.lots) || [];
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i]; if (!l || l.cx == null) continue;
      const r = { minX: l.cx - (l.w || 0) / 2 - 1, maxX: l.cx + (l.w || 0) / 2 + 1, minZ: l.cz - (l.d || 0) / 2 - 1, maxZ: l.cz + (l.d || 0) / 2 + 1 };
      if (near(r)) ob.rects.push(r);
    }
    const roads = (A && A.roads) || [], RW = (A && A.ROAD) || 18;
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i]; if (!rd || rd.x == null) continue;
      const hw = (rd.w || RW) / 2 + 1.5, hl = (rd.len || 0) / 2;
      const r = rd.vertical ? { minX: rd.x - hw, maxX: rd.x + hw, minZ: rd.z - hl, maxZ: rd.z + hl } : { minX: rd.x - hl, maxX: rd.x + hl, minZ: rd.z - hw, maxZ: rd.z + hw };
      if (near(r)) ob.rects.push(r);
    }
    if (!(A0 && A0.inYard)) {
      const regs = (A && A.regions) || [];
      for (let i = 0; i < regs.length; i++) {
        const rg = regs[i];
        if (!rg || rg.kind !== "rect" || Math.min(rg.maxX - rg.minX, rg.maxZ - rg.minZ) > 40) continue;
        const r = { minX: rg.minX - 1, maxX: rg.maxX + 1, minZ: rg.minZ - 1, maxZ: rg.maxZ + 1 };
        if (near(r)) ob.rects.push(r);
      }
    }
    const br = beachRect(); if (br && near(br)) ob.rects.push(br);
    if (A0 && A0.avoid) for (const r of A0.avoid) ob.rects.push(r);
    for (const U of UNITS) if (U.rect && U.prop.id !== skipId) ob.rects.push(U.rect);
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.pos || !(c._propParked || c._cargoFleet) || c._lockupRec) continue;
      const r = { minX: c.pos.x - 3, maxX: c.pos.x + 3, minZ: c.pos.z - 3, maxZ: c.pos.z + 3 };
      if (near(r)) ob.rects.push(r);
    }
    return ob;
  }
  // dry, level, nobody's land: sampled every few metres across the rectangle
  function groundOk(r) {
    const nx = Math.max(2, Math.ceil((r.maxX - r.minX) / 4)), nz = Math.max(2, Math.ceil((r.maxZ - r.minZ) / 4));
    const PL = CBZ.cityPlots;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = r.minX + (r.maxX - r.minX) * i / nx, z = r.minZ + (r.maxZ - r.minZ) * j / nz;
      try {
        if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return false;
        if (CBZ.cityKeepOutAt && CBZ.cityKeepOutAt(x, z, 0)) return false;
        if (PL && PL.at && PL.at(x, z)) return false;
      } catch (e) {}
      const y = floorY(x, z);
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return hi - lo <= 0.08;
  }
  function siteClear(ob, r, A0, usePlacement) {
    if (A0 && A0.within) { const w = A0.within; if (r.minX < w.minX || r.maxX > w.maxX || r.minZ < w.minZ || r.maxZ > w.maxZ) return false; }
    if (hitRects(ob, r)) return false;
    if (usePlacement && CBZ.placement && CBZ.placement.isFree) { try { if (!CBZ.placement.isFree(r)) return false; } catch (e) {} }
    if (hitSolid(ob, r)) return false;
    return groundOk(r);
  }
  /* THE NEAREST CLEAR GROUND, doors toward `face`. Square rings out from the
     anchor; a candidate's cost is its distance plus what it loses by facing
     the wrong way, and the rings stop once they are further out than the
     best cost found. Deterministic: the same world gives the same site.
     Two milliseconds a frame (core/loop.js inPieces): some thousand candidates were 35 in one. */
  function* findSite(prop, A0) {
    const tired = CBZ.pacer(2);
    const d = dimsOf(prop.unit), R = 240, step = 1.5;
    const ax = Math.round(A0.x * 2) / 2, az = Math.round(A0.z * 2) / 2;
    const ob = gather(ax, az, R + 50, A0, prop.id);
    yield; tired(true);
    const face = A0.face || A0;
    let best = null, bestCost = Infinity;
    const tryAt = function (x, z) {
      const dist = Math.hypot(x - ax, z - az);
      if (dist >= bestCost) return;
      const fx = face.x - x, fz = face.z - z, fl = Math.hypot(fx, fz) || 1;
      for (let q = 0; q < 4; q++) {
        const dot = (-QS[q] * fx - QC[q] * fz) / fl;          // the way out of the doors, against the way to `face`
        const cost = dist + (1 - dot) * 18;
        if (cost >= bestCost) continue;
        const F = frame(x, z, q);
        if (!siteClear(ob, footprint(F, d), A0, !A0.inYard)) continue;   // (a yard's whole rectangle is one reservation: its solids answer instead)
        best = { x: x, z: z, q: q }; bestCost = cost;
      }
    };
    for (let k = 0; k * step <= R; k++) {
      const r = k * step;
      if (r >= bestCost) break;
      if (!k) { tryAt(ax, az); continue; }
      for (let i = -k; i < k; i++) {
        const t = i * step;
        if (tired()) { yield; tired(true); }
        tryAt(ax + t, az - r); tryAt(ax + r, az + t); tryAt(ax - t, az + r); tryAt(ax - r, az - t);
      }
    }
    return best;
  }

  // ============================================================
  //  THE UNITS. One record per property for the life of an arena:
  //    { prop, unit, d, F, y, rect, cols, doors, sign:{x,z,yaw}, keep, grp... }
  // ============================================================
  const UNITS = [];
  const UNIT_BY_ID = {};
  let _unitsRoot = null;
  function unitOf(id) { return UNIT_BY_ID[id] || null; }
  function addCol(c) { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else if (CBZ.colliders) { CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
  function dropCol(c) {
    if (CBZ.colliderRemove) { try { CBZ.colliderRemove(c); } catch (e) {} return; }
    const C = CBZ.colliders; if (!C) return;
    const i = C.indexOf(c); if (i >= 0) { C.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  }
  function ensureUnits() {
    const root = arenaRoot(); if (!root) return false;
    if (_unitsRoot === root) return true;
    dropUnits();
    _unitsRoot = root;
    for (const prop of PROPERTIES) {
      const U = { prop: prop, unit: prop.unit || null, d: prop.unit ? dimsOf(prop.unit) : null, F: null, y: 0, rect: null,
        cols: [], doors: [], sign: null, keep: null, grp: null, own: [], signGrp: null, contents: null, sig: null,
        readyT: 0, failAt: null, resolved: false, tok: null, rackTok: null, floorTok: null };
      U.tok = { prop: prop, U: U, x: 0, z: 0 };
      UNITS.push(U); UNIT_BY_ID[prop.id] = U;
    }
    return true;
  }
  function dropUnits() {
    for (const U of UNITS) {
      free(U);
      for (const c of U.cols) dropCol(c);
      for (const D of U.doors) if (D.solid) dropCol(D.col);
      if (U.lamp) { const A = arena(), L = A && A._lightCandidates; if (L) { const i = L.indexOf(U.lamp); if (i >= 0) L.splice(i, 1); } }
    }
    UNITS.length = 0;
    for (const k in UNIT_BY_ID) delete UNIT_BY_ID[k];
    _unitsRoot = null;
  }

  function mkCol(U, x0, x1, z0, z1, ya, yb) {
    const b = U.F.box(x0, x1, z0, z1);
    b.y0 = U.y + ya; b.y1 = U.y + yb; b._lockup = U.prop.id;
    return b;
  }
  // the unit is THERE from now on: its walls are solid whether or not its
  // meshes are built (they are built long before anyone is close enough to
  // walk into one)
  function settle(U, site) {
    const d = U.d, W = d.W, D = d.D, H = d.H;
    U.F = frame(site.x, site.z, site.q);
    U.y = floorY(site.x, site.z);
    U.rect = footprint(U.F, d);
    U.cols = [
      mkCol(U, -W / 2, W / 2, D - WT, D, 0, H),                      // back
      mkCol(U, -W / 2, -W / 2 + WT, 0, D, 0, H),                     // ends
      mkCol(U, W / 2 - WT, W / 2, 0, D, 0, H),
      mkCol(U, -W / 2, W / 2, 0, WT, d.DH, H),                       // the header over the doors
      mkCol(U, -W / 2 - 0.18, W / 2 + 0.18, -0.18, D + 0.18, H, H + 0.22),   // roof
    ];
    let px = -W / 2;
    for (let j = 0; j <= d.doors.length; j++) {
      const x1 = j < d.doors.length ? d.doors[j] - d.DW / 2 : W / 2;
      U.cols.push(mkCol(U, px, x1, 0, WT, 0, d.DH));                 // piers
      if (j < d.doors.length) px = d.doors[j] + d.DW / 2;
    }
    for (const c of U.cols) addCol(c);
    U.doors = d.doors.map(function (x, j) {
      const p = U.F.w(x, WT / 2);
      const D0 = { U: U, j: j, lx: x, x: p.x, z: p.z, open: 0, want: 0, solid: true, mesh: null, base: null,
        col: mkCol(U, x - d.DW / 2, x + d.DW / 2, 0.03, WT - 0.03, 0, d.DH) };
      D0.pos = { x: p.x, y: U.y + 1.2, z: p.z };
      addCol(D0.col);
      return D0;
    });
    const sp = U.F.w(-W / 2 - 1.0, -0.9);
    U.sign = { x: sp.x, z: sp.z, yaw: U.F.yaw };
    const cp = U.F.w(0, D / 2);
    U.cx = cp.x; U.cz = cp.z;
    const rp = U.F.w(d.rackX, D - WT - 0.7), fp = U.F.w(d.crateX0 + (U.unit.crates - 1) * CR_P / 2, D - WT - 1.0);
    U.rackTok = { U: U, x: rp.x, z: rp.z, pos: { x: rp.x, y: U.y + 1.4, z: rp.z } };
    U.floorTok = { U: U, x: fp.x, z: fp.z, pos: { x: fp.x, y: U.y + 0.5, z: fp.z } };
    // a real lamp inside at night, from the street's own pool of eight
    const A = arena();
    if (A && A._lightCandidates) { U.lamp = { x: cp.x, y: U.y + H - 0.5, z: cp.z, kind: "lamp", ref: { broken: false } }; A._lightCandidates.push(U.lamp); }
    U.place = null;
  }

  /* THE HANGAR IS THE FIELD'S. city/airport_kit.js stands real hangars on the
     apron (groups named "hangar"); the private one is the smallest of them,
     nearest the middle of the field. Nothing is built: its doors are where
     the sign goes and its floor, with the apron before the doors, is where a
     stolen jet is kept. */
  function adoptHangar(U, A0) {
    const root = arenaRoot(); if (!root) return false;
    const found = [];
    const walk = function (o, depth) {
      if (o.name === "hangar") { found.push(o); return; }
      if (o.isMesh || depth > 7) return;
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) walk(ch[i], depth + 1);
    };
    walk(root, 0);
    if (!found.length) return false;
    const b = new THREE.Box3(), v = new THREE.Vector3();
    const list = [];
    for (const o of found) {
      o.updateWorldMatrix(true, true);
      b.setFromObject(o);
      if (!isFinite(b.min.x) || b.max.x - b.min.x < 8) continue;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      const area = (b.max.x - b.min.x) * (b.max.z - b.min.z);
      o.getWorldDirection(v);
      list.push({ o: o, minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z, cx: cx, cz: cz, area: area, fx: v.x, fz: v.z });
    }
    if (!list.length) return false;
    const slot = U.prop.hangarSlot || "east";
    const hall = airportAnchor(false) || A0;
    const nearHall = list.filter(function (h) { return Math.hypot(h.cx - hall.x, h.cz - hall.z) < 700; });
    const farHall = list.filter(function (h) { return Math.hypot(h.cx - hall.x, h.cz - hall.z) >= 700; });
    let best = null;
    if (slot === "cape") {
      if (farHall.length) best = farHall[0];
      else return false;
    } else if (slot === "big") {
      const pool = nearHall.length ? nearHall : list;
      pool.sort(function (a, c) { return c.area - a.area; });
      best = pool[0];
    } else if (slot === "west") {
      const pool = (nearHall.length ? nearHall : list).filter(function (h) { return h.area < 4000; });
      pool.sort(function (a, c) { return a.cx - c.cx; });
      best = pool[0] || (nearHall.length ? nearHall[nearHall.length - 1] : list[0]);
    } else {
      const pool = (nearHall.length ? nearHall : list).filter(function (h) { return h.area < 4000; });
      pool.sort(function (a, c) { return c.cx - a.cx; });
      best = pool[0] || (nearHall.length ? nearHall[0] : list[0]);
    }
    if (!best) return false;
    // which way the doors look, squared to an axis (or kept unit-length for Cape Harbor's rotated airfield)
    const fl = Math.hypot(best.fx, best.fz) || 1;
    let fx = best.fx / fl, fz = best.fz / fl;
    if (slot !== "cape") {
      if (Math.abs(fx) > Math.abs(fz)) { fx = Math.sign(fx); fz = 0; }
      else { fz = Math.sign(fz) || 1; fx = 0; }
    }
    const cx = best.cx, cz = best.cz;
    const hw = Math.max(12, (Math.abs(fx) > Math.abs(fz) ? (best.maxZ - best.minZ) : (best.maxX - best.minX)) / 2);
    const hd = Math.max(12, (Math.abs(fx) > Math.abs(fz) ? (best.maxX - best.minX) : (best.maxZ - best.minZ)) / 2);
    // the sign: outside the doors, off their corner
    U.sign = { x: cx + fx * (hd + 2.2) + fz * (hw - 2), z: cz + fz * (hd + 2.2) - fx * (hw - 2), yaw: Math.atan2(fx, fz) };
    U.keep = { minX: best.minX - 6 - (fx < -0.2 ? 26 : 0), maxX: best.maxX + 6 + (fx > 0.2 ? 26 : 0),
               minZ: best.minZ - 6 - (fz < -0.2 ? 26 : 0), maxZ: best.maxZ + 6 + (fz > 0.2 ? 26 : 0) };
    U.cx = cx; U.cz = cz;
    // Oriented storage place covering the hangar interior (and apron apron threshold)
    const ix = -fx, iz = -fz, ax = -iz, az = ix;
    const cap = U.prop.cap || 8;
    U.hangarPlace = {
      key: U.prop.id, name: U.prop.name, isHangar: true, cap: cap,
      ox: cx, oz: cz, ax: ax, az: az, ix: ix, iz: iz,
      x0: -(hw - 1.5), x1: hw - 1.5, z0: -(hd + 6), z1: hd - 1.5,
      cx: cx, cz: cz, hw: hw, hd: hd,
      bay: function (i) {
        const cols = Math.max(2, Math.floor((hw * 1.6) / 6.5));
        const col = i % cols, row = Math.floor(i / cols);
        const lx = (col - (cols - 1) / 2) * Math.min(8, (hw * 1.5) / cols);
        const lz = -hd * 0.35 + row * Math.min(9, (hd * 1.2) / Math.max(1, Math.ceil(cap / cols)));
        return { lx: lx, lz: lz };
      },
      shutAt: function () { return true; },
    };
    return true;
  }

  function playerPos() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function sightR() {
    let r = 200;
    if (CBZ.carSleepD2) { try { r = Math.sqrt(CBZ.carSleepD2()); } catch (e) {} }
    return Math.max(160, Math.min(700, r));
  }
  /* A UNIT IS PLACED once the ground it needs is built and has been for a
     moment (the streamed city, core/citystream.js, builds what is within the
     keep circle; RESOLVE_R is well inside it). */
  const RESOLVE_R = 320;
  function resolveTick(dt) {
    const P = playerPos(); if (!P) return;
    const S = state();
    for (const U of UNITS) {
      if (U.resolved) continue;
      const prop = U.prop;
      if (prop.after && !(UNIT_BY_ID[prop.after] && UNIT_BY_ID[prop.after].resolved)) continue;
      const A0 = anchorOf(prop);
      if (!A0) { U.readyT = 0; continue; }          // no such place in this world
      const saved = U.unit ? S.sites[prop.id] : null;
      const at = saved || A0;
      if (Math.hypot(P.x - at.x, P.z - at.z) > RESOLVE_R) { U.readyT = 0; continue; }
      if (CBZ.sliceKeeps && !CBZ.sliceKeeps(at.x, at.z, -120)) { U.readyT = 0; continue; }
      U.readyT += dt;
      if (U.readyT < 2) continue;
      if (!U.unit) {
        // (the field's dressing is built a step at a time: asked again every few seconds)
        if ((prop.anchor === "airport" || prop.anchor === "airport_cape") && adoptHangar(U, A0)) { U.resolved = true; continue; }
        if ((prop.anchor === "airport" || prop.anchor === "airport_cape") && airportRegion()) { U.readyT = -2; continue; }
        U.sign = { x: A0.x, z: A0.z, yaw: 0 }; U.cx = A0.x; U.cz = A0.z; U.resolved = true;
        continue;
      }
      let site = null;
      if (saved && saved.x != null) {
        const F = frame(saved.x, saved.z, saved.q | 0);
        const r = footprint(F, U.d);
        const ob = gather((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, 60, A0, prop.id);
        if (siteClear(ob, r, A0, false)) site = { x: saved.x, z: saved.z, q: saved.q | 0 };
      }
      // a search that found nothing is not run again until you have moved
      if (!site && U.failAt && Math.hypot(P.x - U.failAt.x, P.z - U.failAt.z) < 40) { U.readyT = 0; continue; }
      if (!site) {
        const J = U.search || (U.search = CBZ.inPieces(findSite(prop, A0), { name: "storage site" }));
        if (!J.done) continue;
        site = J.value || null; U.search = null;
        // (it took a few frames: is the ground still clear?)
        if (site) { const F = frame(site.x, site.z, site.q), r = footprint(F, U.d); if (!siteClear(gather((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, 60, A0, prop.id), r, A0, !A0.inYard)) { U.readyT = 0; continue; } }
        if (site) { S.sites[prop.id] = { x: site.x, z: site.z, q: site.q }; _dirty = true; }
      }
      if (!site) {
        U.failAt = { x: P.x, z: P.z }; U.readyT = 0;
        if (!U._noSite) { U._noSite = true; console.warn("[storage] no clear ground for the " + prop.name + " near", Math.round(A0.x), Math.round(A0.z)); }
        // the Freeport is still for sale at its gate while its block has nowhere to stand
        if (prop.anchor === "freeport" && freeportGate() && !U.signOnly) { const sp = signPlace(U); U.signOnly = true; U.cx = sp.x; U.cz = sp.z; }
        continue;
      }
      settle(U, site);
      U.signOnly = false;
      if (U.grp) free(U);
      U.resolved = true;
      break; // At most one heavy property build per tick (kills 105 ms spikes)
    }
  }

  // ============================================================
  //  THE PLACE'S OWN SIGN: a printed aluminium panel on two square posts by
  //  the way in, the way a storage yard or a hangar row is signed: what it
  //  is called, what it is, who manages it and their number. It sells
  //  nothing by itself (the verb at it, the phone and the ledger do that);
  //  once the place is yours the strip along the foot says it is private.
  // ============================================================
  const SIGN_W = 1.5, SIGN_H = 0.94, SIGN_Y = 1.42;
  const KIND_BAND = { garage: "#27497a", warehouse: "#6d4522", hangar: "#3f5a2e", compound: "#8a5414" };
  const KIND_WORD = { garage: "LOCK-UP GARAGES", warehouse: "WATERFRONT WAREHOUSE", hangar: "AIRCRAFT HANGAR", compound: "BONDED FREIGHT YARD" };
  function paintSign(x, prop, own) {
    const W = 512, H = 320, band = KIND_BAND[prop.kind] || "#27497a";
    x.fillStyle = "#eef0ec"; x.fillRect(0, 0, W, H);
    x.fillStyle = band; x.fillRect(0, 0, 122, H);
    // the picture for the kind of place it is, in the band
    x.save(); x.translate(61, 104); x.fillStyle = "#eef0ec"; x.strokeStyle = "#eef0ec"; x.lineWidth = 5; x.lineJoin = "round";
    if (prop.kind === "hangar") {
      x.beginPath(); x.moveTo(-42, 34); x.lineTo(-42, 2); x.quadraticCurveTo(0, -46, 42, 2); x.lineTo(42, 34); x.stroke();
      x.beginPath(); x.moveTo(0, -8); x.lineTo(5, 6); x.lineTo(30, 18); x.lineTo(30, 23); x.lineTo(5, 18); x.lineTo(3, 30); x.lineTo(-3, 30); x.lineTo(-5, 18); x.lineTo(-30, 23); x.lineTo(-30, 18); x.lineTo(-5, 6); x.closePath(); x.fill();
    } else {
      x.beginPath(); x.moveTo(-42, 36); x.lineTo(-42, -14); x.lineTo(0, -38); x.lineTo(42, -14); x.lineTo(42, 36); x.stroke();
      for (let i = 0; i < 4; i++) x.fillRect(-28, -4 + i * 11, 56, 6);
    }
    x.restore();
    x.fillStyle = "#eef0ec"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "bold 24px Arial"; x.fillText("MERIDIAN", 61, 186); x.font = "17px Arial"; x.fillText("PROPERTIES", 61, 208);
    const name = String(prop.name || "").toUpperCase().split(" "), L = [""];
    x.fillStyle = "#1d2228"; x.textAlign = "left"; x.font = "bold 46px Arial";
    for (const w of name) { const t = L[L.length - 1] ? L[L.length - 1] + " " + w : w; if (L[L.length - 1] && x.measureText(t).width > 356) L.push(w); else L[L.length - 1] = t; }
    L.slice(0, 2).forEach(function (t, i) { x.fillText(t, 142, (L.length > 1 ? 50 : 72) + i * 50, 356); });
    x.fillStyle = "#4b535c"; x.font = "24px Arial"; x.fillText(KIND_WORD[prop.kind] || "PROPERTY", 142, L.length > 1 ? 150 : 124, 356);
    x.fillStyle = band; x.fillRect(142, 178, 348, 4);
    x.fillStyle = "#1d2228"; x.font = "bold 34px Arial"; x.fillText("555-0142", 142, 212);
    x.fillStyle = own ? "#9c2a22" : band; x.fillRect(0, 252, W, H - 252);
    x.fillStyle = "#eef0ec"; x.textAlign = "center"; x.font = "bold 28px Arial"; x.fillText(own ? "PRIVATE PROPERTY" : "MANAGED PROPERTY", W / 2, 288);
  }
  function makeSign(prop) {
    const grp = new THREE.Group();
    grp.name = "property-sign";
    const K = CBZ.storeFixtureKit;
    if (K) {
      const k = K.create(), top = SIGN_Y + SIGN_H / 2;
      for (const s of [-1, 1]) {
        k.box(s * (SIGN_W / 2 + 0.05), (top + 0.05) / 2, 0, 0.08, top + 0.05, 0.08, 0x6f757c);
        k.box(s * (SIGN_W / 2 + 0.05), top + 0.058, 0, 0.096, 0.016, 0.096, 0x565b61);
        k.box(s * (SIGN_W / 2 + 0.05), 0.02, 0, 0.26, 0.04, 0.26, 0x8d8e8a);
      }
      for (const e of [-1, 1]) k.box(0, SIGN_Y + e * (SIGN_H / 2 + 0.012), 0, SIGN_W + 0.02, 0.024, 0.044, 0x565b61);
      k.box(0, SIGN_Y, 0, SIGN_W + 0.02, SIGN_H, 0.03, 0xc9ccc8);
      for (const m of k.build(grp)) m.castShadow = true;
    }
    const ud = grp.userData;
    ud.own = null;
    const paint = function (x) { paintSign(x, prop, !!ud.own); };
    if (CBZ.lazyCanvasTexture) ud.tex = CBZ.lazyCanvasTexture(512, 320, paint);
    else { const c = document.createElement("canvas"); c.width = 512; c.height = 320; ud.tex = new THREE.CanvasTexture(c); ud.paint = function () { paint(c.getContext("2d")); }; ud.paint(); }
    ud.tex.anisotropy = 2;
    ud.mat = new THREE.MeshLambertMaterial({ map: ud.tex });
    for (const s of [1, -1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, SIGN_H), ud.mat);
      face.position.set(0, SIGN_Y, s * 0.0165); if (s < 0) face.rotation.y = Math.PI;
      grp.add(face);
    }
    grp.traverse(function (o) { if (o.isMesh) o.userData.storageSign = true; });
    return grp;
  }
  function freeSign(grp) {
    if (!grp) return;
    if (grp.parent) grp.parent.remove(grp);
    grp.traverse(function (o) { if (o.isMesh) o.geometry.dispose(); });
    if (grp.userData.tex) grp.userData.tex.dispose();
    if (grp.userData.mat) grp.userData.mat.dispose();
  }
  // the sign says what the ledger says
  function refreshSign(U) {
    const b = U.signGrp; if (!b) return;
    const own = owns(U.prop.id);
    if (b.userData.own === own) return;
    b.userData.own = own;
    if (b.userData.paint) b.userData.paint();
    b.userData.tex.needsUpdate = true;
  }
  CBZ.storageSign = function (id) { return makeSign(PROP_BY_ID[id || "garage1"] || PROPERTIES[0]); };   // the turntable's door: one sign, alone
  // the Freeport is sold at its gate (the yard is the property; the block is inside it)
  function signPlace(U) {
    if (U.prop.anchor === "freeport") {
      const G = freeportGate();
      if (G) return { x: G.x + G.ox * 11 - G.oz * 7.5, z: G.z + G.oz * 11 + G.ox * 7.5, yaw: Math.atan2(G.ox, G.oz) };
    }
    return U.sign;
  }

  // ============================================================
  //  BUILDING IT (when you are within sight) AND FREEING IT (past that)
  // ============================================================
  // (this city's sun and sky put about twice the albedo on a wall and four
  //  times on a floor, so every paint here is mixed dark)
  const LINER = 0xa7a49b, FLOOR = 0x4c4d4a;
  const DOOR_MAT = {};
  function doorMat(hex) {
    if (!DOOR_MAT[hex]) { DOOR_MAT[hex] = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true }); DOOR_MAT[hex]._shared = true; }
    return DOOR_MAT[hex];
  }
  /* THE ROLLER DOOR: a curtain of slats in one geometry. Raising it lifts
     every slat and gathers the ones that pass the head into the roll behind
     the header, so the curtain shortens from the top the way a real one does
     (not a panel that shrinks, and not one that slides up through the roof). */
  function slatGeo(DW, DH) {
    const n = Math.max(8, Math.round(DH / 0.12)), sh = DH / n;
    const one = new THREE.BoxGeometry(DW, sh, 0.05).toNonIndexed();
    const P0 = one.attributes.position.array, N0 = one.attributes.normal.array, vc = P0.length / 3;
    const pos = new Float32Array(n * vc * 3), nor = new Float32Array(n * vc * 3), col = new Float32Array(n * vc * 3);
    for (let i = 0; i < n; i++) {
      const k = i === 0 ? 0.42 : (i % 2 ? 0.86 : 1);                 // the bottom rail is dark rubber; the rest reads as ribs
      for (let v = 0; v < vc; v++) {
        const o = (i * vc + v) * 3;
        pos[o] = P0[v * 3]; pos[o + 1] = P0[v * 3 + 1] + (i + 0.5) * sh; pos[o + 2] = P0[v * 3 + 2];
        nor[o] = N0[v * 3]; nor[o + 1] = N0[v * 3 + 1]; nor[o + 2] = N0[v * 3 + 2];
        col[o] = col[o + 1] = col[o + 2] = k;
      }
    }
    one.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    return geo;
  }
  function doorPose(D) {
    const m = D.mesh; if (!m) return;
    const DH = D.U.d.DH, lift = D.open * (DH - 0.3), top = DH + 0.05;
    const a = m.geometry.attributes.position, arr = a.array, base = D.base;
    for (let i = 1; i < arr.length; i += 3) { const y = base[i] + lift; arr[i] = y > top ? top : y; }
    a.needsUpdate = true;
  }
  function build(U) {
    const root = arenaRoot(); if (!root || U.grp || !(U.resolved || U.signOnly)) return;
    const grp = new THREE.Group();
    grp.name = "lockup:" + U.prop.id;
    grp.userData.transient = true;
    U.grp = grp; U.own = [];
    const sp = signPlace(U);
    // (the Freeport's yard has a sign at its gate already, and is bought at it: city/cashstore.js)
    if (sp && !(U.prop.anchor === "freeport" && CBZ.cashStore)) {
      const sg = makeSign(U.prop);
      sg.position.set(sp.x, floorY(sp.x, sp.z), sp.z);
      sg.rotation.y = sp.yaw || 0;
      grp.add(sg);
      U.signGrp = sg; U.tok.x = sp.x; U.tok.z = sp.z;
      refreshSign(U);
    }
    const K = CBZ.storeFixtureKit;
    if (U.unit && U.F && K && K.create) {
      const u = U.unit, d = U.d, F = U.F, y = U.y, W = d.W, D = d.D, H = d.H, DH = d.DH, DW = d.DW;
      // ---- the shell: block walls, piers between the doors, a flat roof
      const kS = K.create(); kS.frame(F.ox, y, F.oz, F.yaw);
      kS.box(0, H / 2, D - WT / 2, W, H, WT, u.wall, "solid");
      for (const sx of [-1, 1]) kS.box(sx * (W / 2 - WT / 2), H / 2, D / 2, WT, H, D - 0.002, u.wall, "solid");
      kS.box(0, DH + (H - DH) / 2, WT / 2, W - 0.002, H - DH, WT, u.wall, "solid");
      let px = -W / 2;
      for (let j = 0; j <= d.doors.length; j++) {
        const x1 = j < d.doors.length ? d.doors[j] - DW / 2 : W / 2;
        kS.box((px + x1) / 2, DH / 2, WT / 2, x1 - px - 0.002, DH, WT - 0.002, u.wall, "solid");
        if (j < d.doors.length) px = d.doors[j] + DW / 2;
      }
      kS.box(0, H + 0.1, D / 2, W + 0.36, 0.2, D + 0.36, u.roof, "solid");                    // roof slab
      kS.box(0, H + 0.26, D / 2, W + 0.44, 0.12, D + 0.44, 0x1c1e21, "solid");                // coping
      kS.box(0, H - 0.2, -0.035, W + 0.02, 0.34, 0.07, u.door, "solid");                      // the painted fascia over the doors
      for (const sx of [-1, 1]) kS.box(sx * (W / 2 + 0.012), 0.22, D / 2, 0.03, 0.44, D, 0x3a3d41, "solid");   // plinth course
      kS.box(0, 0.22, D + 0.012, W, 0.44, 0.03, 0x3a3d41, "solid");
      for (const m of kS.build(grp)) { m.castShadow = true; U.own.push(m); }
      // ---- the inside: a poured floor, painted block, strip lights, the rack, the pallet
      const kI = K.create(); kI.frame(F.ox, y, F.oz, F.yaw);
      kI.box(0, 0.012, D / 2, W - 2 * WT, 0.024, D - 2 * WT + 0.3, FLOOR, "solid");
      kI.box(0, 0.008, -1.0, W, 0.016, 2.0, 0x454644, "solid");                               // the threshold apron
      kI.box(0, H / 2, D - WT - 0.012, W - 2 * WT, H, 0.024, LINER, "solid");
      for (const sx of [-1, 1]) kI.box(sx * (W / 2 - WT - 0.012), H / 2, D / 2, 0.024, H, D - 2 * WT, LINER, "solid");
      kI.box(0, H - 0.012, D / 2, W - 2 * WT, 0.024, D - 2 * WT, 0x9a978e, "solid");
      kI.box(0, DH + (H - DH) / 2, WT + 0.012, W - 2 * WT, H - DH, 0.024, LINER, "solid");
      px = -W / 2 + WT;
      for (let j = 0; j <= d.doors.length; j++) {
        const x1 = j < d.doors.length ? d.doors[j] - DW / 2 : W / 2 - WT;
        kI.box((px + x1) / 2, DH / 2, WT + 0.012, x1 - px, DH, 0.024, LINER, "solid");
        if (j < d.doors.length) px = d.doors[j] + DW / 2;
      }
      for (let i = 0; i < u.bays; i++) {
        const bx = bayX(u, i);
        kI.box(bx, H - 0.06, D * 0.46, 0.18, 0.07, 1.6, 0x9aa0a6, "metal");                   // a strip light a bay
        kI.box(bx, H - 0.105, D * 0.46, 0.11, 0.03, 1.4, 0xfff3d6, "glow");
        if (i) kI.box(-W / 2 + EP + BP * i, 0.026, 0.5 + (D - 2.6) / 2, 0.09, 0.004, D - 2.6, 0x9a7c10, "solid");   // bay line
      }
      for (const x of d.doors) {
        for (const sx of [-1, 1]) kI.box(x + sx * (DW / 2 + 0.03), DH / 2, WT + 0.06, 0.08, DH, 0.1, 0x6e7378, "metal");   // guides
        kI.cyl(x, DH + 0.27, WT + 0.22, 0.2, 0.2, DW + 0.2, 0x7a8087, "metal", 0, 0, Math.PI / 2, 20);   // the roll in its end plates
        for (const sx of [-1, 1]) kI.box(x + sx * (DW / 2 + 0.11), DH + 0.27, WT + 0.21, 0.012, 0.46, 0.44, 0x5f656b, "metal");
        kI.cyl(x, DH + 0.31, -0.02, 0.115, 0.115, 0.04, 0x2e3237, "metal", Math.PI / 2, 0, 0, 18);     // a bulkhead lamp over the door: base, glass, guard
        kI.cyl(x, DH + 0.31, -0.073, 0.095, 0.06, 0.07, 0xfff0c8, "glow", Math.PI / 2, 0, 0, 18);
        kI.box(x, DH + 0.31, -0.074, 0.2, 0.014, 0.088, 0x2e3237, "metal"); kI.box(x, DH + 0.31, -0.074, 0.014, 0.2, 0.088, 0x2e3237, "metal");
      }
      // the rack: a board on the back wall with two rows of pegs
      const rz = D - WT - 0.024;
      kI.box(d.rackX, 1.36, rz - 0.022, d.boardW, 1.0, 0.04, 0x4a3320, "solid");
      kI.box(d.rackX, 1.9, rz - 0.04, d.boardW + 0.06, 0.06, 0.07, 0x2f2014, "solid");
      for (let i = 0; i < u.pegs; i++) {
        const pxx = d.rackX - (d.cols - 1) * 0.36 + ((i / 2) | 0) * 0.72, py = 1.5 - (i % 2) * 0.34;
        for (const dx of [-0.2, 0.2]) kI.box(pxx + dx, py, rz - 0.1, 0.025, 0.025, 0.12, 0x2b2f35, "metal");
      }
      // the pallet the crates stand on
      if (u.crates) {
        const len = u.crates * CR_P, cxm = d.crateX0 + (u.crates - 1) * CR_P / 2, pz = D - WT - 0.52;
        kI.box(cxm, 0.105, pz, len, 0.03, 0.86, 0x5e4a2e, "solid");
        for (let i = 0; i < 3; i++) kI.box(cxm, 0.057, pz - 0.36 + i * 0.36, len, 0.066, 0.1, 0x4a3820, "solid");
      }
      for (const m of kI.build(grp)) { m.castShadow = false; m.receiveShadow = false; U.own.push(m); }
      // ---- the doors
      const mat = doorMat(u.door);
      for (const Dr of U.doors) {
        const geo = slatGeo(DW, DH);
        const m = new THREE.Mesh(geo, mat);
        m.position.set(Dr.x, y, Dr.z); m.rotation.y = F.yaw;
        m.castShadow = true; m.receiveShadow = true;
        m.updateMatrix(); m.matrixAutoUpdate = false;
        m.frustumCulled = true;
        grp.add(m);
        Dr.mesh = m; Dr.base = new Float32Array(geo.attributes.position.array);
        doorPose(Dr);
        U.own.push(m);
      }
      U.contents = new THREE.Group();
      grp.add(U.contents);
      U.sig = null;
    }
    root.add(grp);
  }
  function free(U) {
    const grp = U.grp; if (!grp) return;
    if (grp.parent) grp.parent.remove(grp);
    for (const m of U.own) if (m.geometry) m.geometry.dispose();
    freeSign(U.signGrp);
    for (const Dr of U.doors) { Dr.mesh = null; Dr.base = null; }
    U.grp = null; U.own = []; U.signGrp = null; U.contents = null; U.sig = null;
  }
  function nearTick() {
    const P = playerPos(); if (!P) return;
    const pl = CBZ.player;
    const fast = !!(pl && pl.driving && Math.abs(pl.speed || 0) > 10);
    // (a small place with no far copy: it stands before the haze lets it be seen, and one whose ground was only laid just now,
    // in front of him, waits till he looks away: core/sight.js)
    const SG = CBZ.sight ? CBZ.sight() : null, R = Math.max(Math.min(sightR(), 360), SG && !SG.airborne ? Math.min(SG.far + 12, 700) : 0);
    let built = 0;
    for (const U of UNITS) {
      if (!U.resolved && !U.signOnly) continue;
      const d = Math.hypot(P.x - U.cx, P.z - U.cz);
      if (!U.grp && d < R && !fast && built < 1) {
        if (d > 30 && !CBZ.unseen({ x: U.cx, z: U.cz, r: 12, h: 5, waited: U.waitT = (U.waitT || 0) + 0.8 })) continue;
        built++; U.waitT = 0;
        try { build(U); } catch (e) { if (!U._warned) { U._warned = true; console.error("[storage] build " + U.prop.id, e); } }
      }
      else if (U.grp && d > R + 60) free(U);
      if (U.grp) { refreshSign(U); refreshContents(U); }
    }
  }

  // ---- the doors -------------------------------------------------------
  // is anything standing in this doorway? (a door does not come down on a car or on you)
  function doorBlocked(Dr) {
    const U = Dr.U, d = U.d, P = CBZ.player;
    const inGap = function (x, z, back, fwd) { const l = U.F.l(x, z); return Math.abs(l.x - Dr.lx) < d.DW / 2 + 0.3 && l.z > -back && l.z < fwd; };
    if (P && P.pos && !P.driving && inGap(P.pos.x, P.pos.z, 0.55, WT + 0.55)) return true;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (!c || !c.pos) continue;
      const half = ((c.dims && c.dims.length) || 4.6) / 2 + 0.2;
      if (inGap(c.pos.x, c.pos.z, half, WT + half)) return true;
    }
    return false;
  }
  function setDoor(Dr, open) {
    if (!Dr) return false;
    if (!open && doorBlocked(Dr)) { note("Something is in the doorway.", 1.6); return false; }
    Dr.want = open ? 1 : 0;
    sfx(open ? "door_open" : "door_close");
    return true;
  }
  function doorsTick(dt) {
    for (const U of UNITS) {
      for (const Dr of U.doors) {
        if (Dr.open === Dr.want) continue;
        if (!Dr.want && Dr.open < 0.75 && doorBlocked(Dr)) { Dr.want = 1; continue; }
        const stp = dt * 0.62;                                        // about a second and a half, end to end
        Dr.open = Dr.want > Dr.open ? Math.min(1, Dr.open + stp) : Math.max(0, Dr.open - stp);
        // the way is clear from the moment it starts up, and shut only once it is down
        if (Dr.open > 0.02 && Dr.solid) { dropCol(Dr.col); Dr.solid = false; }
        if (Dr.open === 0 && !Dr.solid) { addCol(Dr.col); Dr.solid = true; }
        doorPose(Dr);
      }
    }
  }

  // ============================================================
  //  BUY / GRANT
  // ============================================================
  function buy(prop) {
    if (owns(prop.id)) { note("You already own the " + prop.name + ".", 1.6); return; }
    // the Freeport closes through cashstore.js: bags already handed over at the gate count
    if (prop.id === "freeport" && CBZ.cashStore && CBZ.cashStore.buy) { CBZ.cashStore.buy(); return; }
    if (!canAfford(prop.cost)) { note("Need " + money(prop.cost) + " (cash + bank) for the " + prop.name + ".", 2.4); sfx("hit"); return; }
    charge(prop.cost);
    state().owned[prop.id] = true;
    big(prop.name + " is yours.");
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(Math.max(3, Math.round(prop.cost / 12000)));
    sfx("coin");
    persist();
  }
  /* GRANT — mark a property owned WITHOUT charging for it, for a caller that
     has already collected the money its own way (cashstore.js's bag escrow).
     The id must be a real row, and the ledger write is the same as buy()'s. */
  function grant(id) {
    const prop = PROP_BY_ID[id];
    if (!prop || owns(id)) return false;
    state().owned[id] = true;
    persist();
    return true;
  }
  // Is (x,z) inside ANY owned hangar? Checks ALL bought airport hangars
  // (Halloran Private, West, Mega, Cape Harbor) AND ALL player-built compound
  // hangars on owned land! Returns the matching hangar place key (truthy) or false.
  CBZ.cityStorageHangarHit = function (x, z) {
    for (const p of PROPERTIES) {
      if (p.kind !== "hangar" || !owns(p.id)) continue;
      const U = unitOf(p.id);
      if (U && U.keep && x >= U.keep.minX && x <= U.keep.maxX && z >= U.keep.minZ && z <= U.keep.maxZ) return p.id;
      const a = (U && U.sign) || anchorOf(p);
      if (a && Math.abs(x - a.x) <= 22 && Math.abs(z - a.z) <= 22) return p.id;
    }
    const CK = CBZ.compoundKit;
    if (CK && CK.hangars) {
      let H = null; try { H = CK.hangars(); } catch (e) { H = null; }
      if (H) {
        for (let i = 0; i < H.length; i++) {
          const h = H[i];
          const dx = x - h.x, dz = z - h.z;
          const lx = dx * h.ax + dz * h.az, lz = dx * h.ix + dz * h.iz;
          if (Math.abs(lx) <= h.hw + 5 && lz >= -(h.hd + 14) && lz <= h.hd + 5) return h.key;
        }
      }
    }
    return false;
  };

  // ============================================================
  //  THE CARS. A PLACE is somewhere a car you leave stays: a unit of yours
  //  (its inside), a garage you built on your own land. A place has a frame
  //  (origin, the axis along its front, the axis going in) and a rectangle
  //  in that frame; a record keeps the car's spot in the PLACE'S frame, so
  //  the car is where you left it in the unit wherever the unit stands.
  // ============================================================
  const live = new Map();          // record -> the car in the world
  let _dirty = false;
  function unitPlace(U) {
    const F = U.F, d = U.d, u = U.unit;
    return { key: U.prop.id, name: U.prop.name, cap: u.bays, ox: F.ox, oz: F.oz, ax: F.c, az: -F.s, ix: F.s, iz: F.c,
      x0: d.x0, x1: d.x1, z0: 0.35, z1: d.z1, cx: U.cx, cz: U.cz,
      bay: function (i) { return { lx: bayX(u, i), lz: Math.min(3.5, d.D / 2) }; },
      shutAt: function (lx) {
        let best = null, bd = Infinity;
        for (const Dr of U.doors) { const dd = Math.abs(Dr.lx - lx); if (dd < bd) { bd = dd; best = Dr; } }
        return !best || (best.open === 0 && best.want === 0);
      } };
  }
  function ckPlace(G) {
    const n = G.bays || 2;
    return { key: "ck:" + Math.round(G.x) + "," + Math.round(G.z), name: "your garage", cap: n, ox: G.x, oz: G.z, ax: G.ax, az: G.az, ix: G.ix, iz: G.iz,
      x0: -G.hw, x1: G.hw, z0: -G.hd, z1: G.hd, cx: G.x, cz: G.z,
      bay: function (i) { return { lx: (i - (n - 1) / 2) * (2 * G.hw / n), lz: 0.4 }; },
      shutAt: function () { return !!G.shut; } };
  }
  function ckHangarPlace(H) {
    const n = H.bays || 8;
    return {
      key: H.key || ("ckh:" + Math.round(H.x) + "," + Math.round(H.z)),
      name: H.name || "Private Hangar", isHangar: true, cap: n,
      ox: H.x, oz: H.z, ax: H.ax, az: H.az, ix: H.ix, iz: H.iz,
      x0: -H.hw, x1: H.hw, z0: -(H.hd + 4), z1: H.hd,
      cx: H.x, cz: H.z, hw: H.hw, hd: H.hd,
      bay: function (i) {
        const slots = [
          { lx: -3.8, lz: 0.4 },  { lx: 4.2, lz: 0.8 },
          { lx: -4.2, lz: -5.4 }, { lx: 4.2, lz: -5.4 },
          { lx: -4.2, lz: 5.2 },  { lx: 4.2, lz: 5.2 },
          { lx: 0.0, lz: -2.5 },  { lx: 0.0, lz: 4.0 },
        ];
        return slots[i % slots.length];
      },
      shutAt: function () { return true; },
    };
  }
  function spireHangarPlace() {
    if (!g.cityOwnsHangar || !CBZ.cityMegaTower) return null;
    let t = null; try { t = CBZ.cityMegaTower(); } catch (e) { t = null; }
    const h = t && t.hangar;
    if (!h) return null;
    const hw = Math.max(7, (h.w || 14) / 2), hd = Math.max(9, (h.d || 18) / 2);
    return {
      key: "spire_hangar", name: "Spire Deck Hangar", isHangar: true, cap: 6,
      ox: h.x, oz: h.z, ax: 1, az: 0, ix: 0, iz: 1,
      x0: -hw, x1: hw, z0: -hd, z1: hd,
      cx: h.x, cz: h.z, hw: hw, hd: hd,
      bay: function (i) { return { lx: ((i % 2) ? 3.2 : -3.2), lz: -3 + Math.floor(i / 2) * 5 }; },
      shutAt: function () { return true; },
    };
  }
  function places() {
    const out = [];
    for (const U of UNITS) {
      if (!owns(U.prop.id)) continue;
      if (U.unit && U.F) out.push(U.place || (U.place = unitPlace(U)));
      else if (U.prop.kind === "hangar") {
        if (U.hangarPlace) out.push(U.hangarPlace);
        else {
          // Fallback hangar frame even before airport meshes stream in
          const a = (U.sign || anchorOf(U.prop));
          if (a) out.push({
            key: U.prop.id, name: U.prop.name, isHangar: true, cap: U.prop.cap || 8,
            ox: a.x, oz: a.z, ax: 1, az: 0, ix: 0, iz: 1,
            x0: -18, x1: 18, z0: -18, z1: 18, cx: a.x, cz: a.z, hw: 18, hd: 18,
            bay: function (i) { return { lx: ((i % 3) - 1) * 6, lz: Math.floor(i / 3) * 6 - 4 }; },
            shutAt: function () { return true; },
          });
        }
      }
    }
    const CK = CBZ.compoundKit;
    if (CK && CK.garages) { let L = null; try { L = CK.garages(); } catch (e) { L = null; } if (L) for (const G of L) out.push(ckPlace(G)); }
    if (CK && CK.hangars) { let H = null; try { H = CK.hangars(); } catch (e) { H = null; } if (H) for (const G of H) out.push(ckHangarPlace(G)); }
    const sh = spireHangarPlace();
    if (sh) out.push(sh);
    return out;
  }
  function hangarPlaces() { return places().filter(function (p) { return !!p.isHangar; }); }
  function garagePlaces() { return places().filter(function (p) { return !p.isHangar; }); }
  function toLocal(pl, x, z) { const dx = x - pl.ox, dz = z - pl.oz; return { x: dx * pl.ax + dz * pl.az, z: dx * pl.ix + dz * pl.iz }; }
  function toWorld(pl, lx, lz) { return { x: pl.ox + lx * pl.ax + lz * pl.ix, z: pl.oz + lx * pl.az + lz * pl.iz }; }
  function headIn(pl) { return Math.atan2(pl.ix, pl.iz); }
  function insidePlace(pl, x, z) { const l = toLocal(pl, x, z); return l.x > pl.x0 && l.x < pl.x1 && l.z > pl.z0 && l.z < pl.z1; }
  function carGone(c) { return !c || c._scrapped || !CBZ.cityCars || CBZ.cityCars.indexOf(c) < 0; }
  function recOfCar(c) { const r = c && c._lockupRec; return r && live.get(r) === c ? r : null; }
  function carName(c) { return (c && c.model && c.model.name) || "Sedan"; }
  function claimable(c, P) {
    // GTA rule: ANY car, truck, emergency vehicle, showroom car, or stolen car
    // you park inside your owned garage or hangar stays permanently!
    if (!c || c.dead || c.ai || c.player || c === P._vehicle || !c.pos) return false;
    if (c.airClass || c._raceCar || recOfCar(c)) return false;
    // Losing on foot inside a garage cannot undo the title transfer.
    if (c._streetHandover || c._streetOwner && !c.owned && !c.stolen) return false;
    if (CBZ.isMarineHull) { try { if (CBZ.isMarineHull(c)) return false; } catch (e) {} }
    return Math.abs(c.v || 0) < 0.5;
  }
  function dropRec(rec, car) {
    const V = state().vehicles, i = V.indexOf(rec);
    if (i >= 0) V.splice(i, 1);
    live.delete(rec);
    if (car && car._lockupRec === rec) { car._lockupRec = null; car._persist = !!car._lockupWasPersist; }
    _dirty = true;
  }
  /* NOT BEFORE HIS EYES (core/sight.js). The ticks below ask again, every 0.8 s; whoever waits says how long, so that
     in the end it is enough that he looks the other way, in the lock-up with it or not. */
  const waits = new WeakMap();
  function seenAt(rec, w, r, h) {
    if (!CBZ.unseen) return false;
    const t = waits.get(rec) || 0;
    if (CBZ.unseen({ x: w.x, z: w.z, r: r, h: h, waited: t })) { waits.delete(rec); return false; }
    waits.set(rec, t + 0.8); return true;
  }
  // a model that is still to be fetched first: what came when it was there came into being in its bay, looked at or not
  const fetched = {};
  function modelHere(id) {
    const M = CBZ.milModels; if (!id || !M || !M.has || !M.load || M.has(id)) return true;
    const now = CBZ.now || 0; if (fetched[id] != null && now - fetched[id] < 20000) return false;
    fetched[id] = now; try { const q = M.load([id]); if (q && q.catch) q.catch(function () {}); } catch (e) {}
    return false;
  }
  function putBody(rec, pl) {
    if (!CBZ.citySpawnOwnedCar || !CBZ.cityCars) return null;
    const w = toWorld(pl, rec.lx, rec.lz), h = headIn(pl) + (rec.lh || 0);
    for (const c of CBZ.cityCars) if (c && !c.dead && c.pos && Math.hypot(c.pos.x - w.x, c.pos.z - w.z) < 2) return null;   // something stands there
    // (bought over the phone, or you drive up to it: it is in its bay once nobody sees the bay; carTick asks again)
    if (seenAt(rec, w, 2.6, 1.8)) return null;
    /* NOBODY IS SITTING IN IT. vehicles.js decides a crew for every car it
       makes and, when the camera is close, seats real people in it on the
       spot, before the caller can say the car is parked; a body put back
       beside you (a reload inside your own lock-up) came back with a stranger
       pulled off the street into the driver's seat. For the length of this
       one call no crew is decided at all. */
    const CF = CBZ.CONFIG, had = CF ? CF.VEHICLE_REAL_GLASS : undefined;
    let car = null;
    if (CF) CF.VEHICLE_REAL_GLASS = false;
    try { car = CBZ.citySpawnOwnedCar(w.x, w.z, rec.name); } catch (e) { car = null; }
    if (CF) { if (had === undefined) delete CF.VEHICLE_REAL_GLASS; else CF.VEHICLE_REAL_GLASS = had; }
    if (!car) return null;
    car.heading = h; car.v = 0; car.ai = false;
    if (car.pos) { car.pos.x = w.x; car.pos.z = w.z; }
    if (car.group) { car.group.position.x = w.x; car.group.position.z = w.z; car.group.rotation.y = h; }
    if (rec.hot) { car.stolen = true; car.owned = false; }
    car._lockupWasPersist = false; car._persist = true; car._lockupRec = rec;
    if (rec.mods && CBZ.cityRestoreCarMods) { try { CBZ.cityRestoreCarMods(car, rec); } catch (e) {} }
    if (rec.color != null) {
      const paint = function (cc) { if (CBZ.cityRecolorCar) { try { CBZ.cityRecolorCar(cc, rec.color); } catch (e) {} } };
      if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(car, paint); else paint(car);
    }
    if (rec.wreck && CBZ.carWreck) CBZ.carWreck.put(car, rec.wreck);                 // as it was put away, not as it was made
    live.set(rec, car);
    return car;
  }
  function carTick() {
    const P = CBZ.player; if (!P || !P.pos || !CBZ.cityCars) return;
    const S = state(), PL = places(), byKey = {};
    for (const pl of PL) byKey[pl.key] = pl;
    // a car from a save that had no places: the first free bay you own
    for (const rec of S.vehicles) {
      if (rec.place) continue;
      for (const pl of PL) {
        const mine = carsOf(pl.key);
        if (mine.length >= pl.cap) continue;
        for (let i = 0; i < pl.cap; i++) {
          const b = pl.bay(i);
          if (mine.some(function (r) { return Math.hypot(r.lx - b.lx, r.lz - b.lz) < 1.8; })) continue;
          rec.place = pl.key; rec.lx = r2(b.lx); rec.lz = r2(b.lz); rec.lh = 0; _dirty = true;
          break;
        }
        if (rec.place) break;
      }
    }
    // the cars that are here: still here? moved? driven out?
    for (let i = S.vehicles.length - 1; i >= 0; i--) {
      const rec = S.vehicles[i], car = live.get(rec), pl = byKey[rec.place];
      if (!car) continue;
      if (carGone(car)) { live.delete(rec); continue; }               // the world dropped the body: it is put back
      if (car.dead) { dropRec(rec, car); continue; }                  // burnt out: there is no car to keep
      if (!pl) { if (String(rec.place).indexOf("ck:") === 0) dropRec(rec, car); continue; }   // the garage it stood in was taken down
      if (!insidePlace(pl, car.pos.x, car.pos.z)) { dropRec(rec, car); continue; }            // you took it
      if (car.player || Math.abs(car.v || 0) > 0.4) continue;
      const l = toLocal(pl, car.pos.x, car.pos.z), lh = wrap((car.heading || 0) - headIn(pl));
      if (Math.abs(l.x - rec.lx) > 0.05 || Math.abs(l.z - rec.lz) > 0.05 || Math.abs(wrap(lh - (rec.lh || 0))) > 0.02) {
        rec.lx = r2(l.x); rec.lz = r2(l.z); rec.lh = r2(lh); _dirty = true;
      }
      if (car.color != null && rec.color !== car.color) { rec.color = car.color; _dirty = true; }
      if (CBZ.carWreck && CBZ.carWreck.keep(car, rec)) _dirty = true;                // shot at in its bay, or mended there
      // a stolen car behind a shut door is yours
      if (rec.hot && pl.shutAt(rec.lx)) {
        delete rec.hot; car.stolen = false; car.owned = true; car._propParked = false; _dirty = true;
        note("Off the street. The " + rec.name + " is yours.", 2.4);
      }
    }
    for (const pl of PL) {
      const dP = Math.hypot(pl.cx - P.pos.x, pl.cz - P.pos.z);
      // a car you leave inside stays
      if (dP < 90) {
        let n = carsOf(pl.key).length;
        for (const c of CBZ.cityCars) {
          if (!claimable(c, P) || !insidePlace(pl, c.pos.x, c.pos.z)) continue;
          if (n >= pl.cap) { if (!c._lockupFull) { c._lockupFull = true; note("No bay left in " + pl.name + ".", 2); } continue; }
          const l = toLocal(pl, c.pos.x, c.pos.z);
          const rec = { place: pl.key, name: carName(c), lx: r2(l.x), lz: r2(l.z), lh: r2(wrap((c.heading || 0) - headIn(pl))) };
          if (c.color != null) rec.color = c.color;
          if (c.mods) { try { rec.mods = clone(c.mods); } catch (e) {} }
          if (CBZ.carWreck) { c._wreckSig = null; CBZ.carWreck.keep(c, rec); }
          // GTA garage/hangar storage: parking it inside your owned property makes it yours and keeps it!
          c.stolen = false; c.owned = true; c._propParked = false;
          c._lockupWasPersist = !!c._persist; c._persist = true; c._lockupRec = rec; c._lockupFull = false;
          S.vehicles.push(rec); live.set(rec, c); n++; _dirty = true;
          note("Stored " + rec.name + " in " + pl.name + " — it stays here.", 2.2);
        }
      }
      // the bodies of the cars that are kept here
      if (dP < sightR()) {
        for (const rec of S.vehicles) if (rec.place === pl.key && !live.get(rec)) putBody(rec, pl);
      }
    }
  }

  // ============================================================
  //  GTA HANGAR & GARAGE PERSISTENCE FOR ARMOR (TANKS/APCs) & AIRCRAFT
  //  Bringing ANY tank, APC, Humvee, jet, bomber, airliner, bizjet, or
  //  helicopter into ANY owned hangar (or spacious garage for armor) stores
  //  it in w.storage.storedArmor / w.storage.storedAir and respawns it on
  //  every visit & reload until you drive/fly it away!
  // ============================================================
  const liveArmor = new Map();     // entry -> militaryvehicles rec
  const liveAir = new Map();       // entry -> militaryvehicles rec
  const armorSpawning = new Set();
  const airSpawning = new Set();

  function placeByKey(key) {
    const PL = places();
    for (let i = 0; i < PL.length; i++) if (PL[i].key === key) return PL[i];
    return null;
  }
  function findPlaceContaining(x, z, airOnly) {
    const PL = airOnly ? hangarPlaces() : places();
    for (let i = 0; i < PL.length; i++) if (insidePlace(PL[i], x, z)) return PL[i];
    return null;
  }
  function spawnStoredArmor(entry, pl) {
    if (!CBZ.citySpawnMilitaryUnit || !entry || !pl || liveArmor.get(entry) || armorSpawning.has(entry)) return;
    const w = toWorld(pl, entry.lx || 0, entry.lz || 0);
    const h = headIn(pl) + (entry.lh || 0);
    if (!modelHere(entry.unitId) || seenAt(entry, w, 5, 3)) return;          // (heavyTick asks again)
    armorSpawning.add(entry);
    const rec = CBZ.citySpawnMilitaryUnit(entry.unitId, w.x, w.z, h, {
      hot: false, name: entry.name,
      onReady: function (r) {
        armorSpawning.delete(entry);
        if (r) { r._storedArmorEntry = entry; liveArmor.set(entry, r); }
      },
    });
    if (rec) { armorSpawning.delete(entry); rec._storedArmorEntry = entry; liveArmor.set(entry, rec); }
  }
  function spawnStoredAir(entry, pl) {
    if (!CBZ.citySpawnMilitaryUnit || !entry || !pl || liveAir.get(entry) || airSpawning.has(entry)) return;
    const w = toWorld(pl, entry.lx || 0, entry.lz || 0);
    const h = headIn(pl) + (entry.lh || 0);
    if (!entry.airframeType && !modelHere(entry.unitId || "f35") || seenAt(entry, w, 9, 5)) return;          // (heavyTick asks again)
    airSpawning.add(entry);
    const opts = {
      hot: false, name: entry.name,
      civilAirframe: entry.airframeType || null,
      onReady: function (r) {
        airSpawning.delete(entry);
        if (r) { r._storedAirEntry = entry; liveAir.set(entry, r); }
      },
    };
    const rec = CBZ.citySpawnMilitaryUnit(entry.unitId || "f35", w.x, w.z, h, opts);
    if (rec) { airSpawning.delete(entry); rec._storedAirEntry = entry; liveAir.set(entry, rec); }
  }
  function heavyTick() {
    const P = CBZ.player; if (!P || !P.pos) return;
    const S = state(), PL = places(), byKey = {};
    for (const pl of PL) byKey[pl.key] = pl;
    const MVs = CBZ.cityMilitaryVehicles || [];
    const activeArmor = CBZ.cityArmorRec ? CBZ.cityArmorRec() : null;
    // 1) Track already-stored ARMOR (update pose if shifted inside; drop if driven out or destroyed)
    for (let i = S.storedArmor.length - 1; i >= 0; i--) {
      const entry = S.storedArmor[i], rec = liveArmor.get(entry), pl = byKey[entry.place];
      if (!rec) continue;
      if (!rec.group || !rec.group.parent) { liveArmor.delete(entry); continue; }
      if (rec.destroyed) { S.storedArmor.splice(i, 1); liveArmor.delete(entry); _dirty = true; continue; }
      if (!pl) { if (String(entry.place).indexOf("ck") === 0) { S.storedArmor.splice(i, 1); liveArmor.delete(entry); _dirty = true; } continue; }
      if (rec === activeArmor) continue;
      if (!insidePlace(pl, rec.pos.x, rec.pos.z)) {
        S.storedArmor.splice(i, 1); liveArmor.delete(entry); rec._storedArmorEntry = null; _dirty = true; continue;
      }
      const l = toLocal(pl, rec.pos.x, rec.pos.z), lh = wrap((rec.heading || 0) - headIn(pl));
      if (Math.abs(l.x - entry.lx) > 0.1 || Math.abs(l.z - entry.lz) > 0.1 || Math.abs(wrap(lh - (entry.lh || 0))) > 0.04) {
        entry.lx = r2(l.x); entry.lz = r2(l.z); entry.lh = r2(lh); _dirty = true;
      }
    }
    // 2) Capture newly-parked military ground units (tanks/APCs/Humvees/MLRS/Patriot) left in owned hangars or garages
    for (let i = 0; i < MVs.length; i++) {
      const rec = MVs[i];
      if (!rec || rec.destroyed || rec === activeArmor || rec._storedArmorEntry) continue;
      if (rec.kind !== "tank" && rec.kind !== "ground") continue;
      if (!rec.pos || !rec.group || !rec.group.parent) continue;
      for (const pl of PL) {
        if (!insidePlace(pl, rec.pos.x, rec.pos.z)) continue;
        const l = toLocal(pl, rec.pos.x, rec.pos.z);
        const entry = {
          place: pl.key, unitId: rec.unitId || "m1_abrams",
          name: (rec.model && rec.model.name) || rec.unitId || "Armored Vehicle",
          lx: r2(l.x), lz: r2(l.z), lh: r2(wrap((rec.heading || 0) - headIn(pl))),
        };
        rec.hot = false; rec.owned = true; rec.reboard = true; rec._storedArmorEntry = entry;
        S.storedArmor.push(entry); liveArmor.set(entry, rec); _dirty = true;
        note("Stored " + entry.name + " in " + pl.name + " — it stays here.", 2.6);
        break;
      }
    }
    // 3) Track already-stored AIRCRAFT
    for (let i = S.storedAir.length - 1; i >= 0; i--) {
      const entry = S.storedAir[i], rec = liveAir.get(entry), pl = byKey[entry.place];
      if (!rec) continue;
      if (!rec.group || !rec.group.parent) { liveAir.delete(entry); continue; }
      if (rec.destroyed) { S.storedAir.splice(i, 1); liveAir.delete(entry); _dirty = true; continue; }
      if (!pl) { if (String(entry.place).indexOf("ck") === 0) { S.storedAir.splice(i, 1); liveAir.delete(entry); _dirty = true; } continue; }
      if (P._aircraft && P._aircraft.sourceRec === rec) continue;
      if (!insidePlace(pl, rec.pos.x, rec.pos.z)) {
        // Flown away out of its old hangar
        S.storedAir.splice(i, 1); liveAir.delete(entry); rec._storedAirEntry = null; _dirty = true; continue;
      }
      const l = toLocal(pl, rec.pos.x, rec.pos.z), lh = wrap((rec.heading || 0) - headIn(pl));
      if (Math.abs(l.x - entry.lx) > 0.15 || Math.abs(l.z - entry.lz) > 0.15 || Math.abs(wrap(lh - (entry.lh || 0))) > 0.05) {
        entry.lx = r2(l.x); entry.lz = r2(l.z); entry.lh = r2(lh); _dirty = true;
      }
    }
    // 4) Respawn stored armor & aircraft when near their owned hangar/garage
    const sr = sightR();
    for (const pl of PL) {
      const dP = Math.hypot(pl.cx - P.pos.x, pl.cz - P.pos.z);
      if (dP >= sr) continue;
      for (const entry of S.storedArmor) if (entry.place === pl.key && !liveArmor.get(entry)) spawnStoredArmor(entry, pl);
      if (pl.isHangar) {
        for (const entry of S.storedAir) if (entry.place === pl.key && !liveAir.get(entry)) spawnStoredAir(entry, pl);
      }
    }
  }
  // Called by playeraircraft.js when ANY aircraft lands/parks inside ANY owned hangar
  function captureCraft(craft) {
    if (!craft || !craft.pos) return null;
    const pl = findPlaceContaining(craft.pos.x, craft.pos.z, true);
    if (!pl) return null;
    const S = state();
    const rec = craft.sourceRec || null;
    // Update existing stored entry if already stored in this hangar
    if (rec && rec._storedAirEntry) {
      const existing = rec._storedAirEntry;
      const l = toLocal(pl, craft.pos.x, craft.pos.z);
      existing.place = pl.key;
      existing.lx = r2(l.x); existing.lz = r2(l.z);
      existing.lh = r2(wrap((craft.heading || 0) - headIn(pl)));
      liveAir.set(existing, rec);
      _dirty = true; persist();
      return existing;
    }
    const l = toLocal(pl, craft.pos.x, craft.pos.z);
    const entry = {
      place: pl.key,
      unitId: (rec && rec.unitId) || (!craft.civilian && craft.kind === "jet" ? "f35" : (craft.kind === "heli" && !craft.civilian ? "ah64_apache" : null)),
      airframeType: (rec && rec.airframeType) || (craft.civilian ? (craft.kind === "heli" ? "vip" : "bizjet") : null),
      name: (rec && rec.model && rec.model.name) || craft.label || (craft.kind === "heli" ? "Helicopter" : "Aircraft"),
      lx: r2(l.x), lz: r2(l.z), lh: r2(wrap((craft.heading || 0) - headIn(pl))),
    };
    if (!entry.unitId && !entry.airframeType) entry.unitId = craft.kind === "heli" ? "uh60_black_hawk" : "f35";
    S.storedAir.push(entry);
    if (rec) {
      rec._storedAirEntry = entry;
      rec.hot = false; rec.owned = true; rec.reboard = true;
      liveAir.set(entry, rec);
    }
    _dirty = true; persist();
    note("Stored " + entry.name + " in " + pl.name + " — it stays here!", 2.8);
    return entry;
  }
  // the hangar's line for a machine that was out of it when the game was left: what stands there for it, and whose it is now
  function airEntry(at) {
    hydrate();
    const e = state().storedAir.find(function (q) { return q.place === at.place && Math.abs(q.lx - at.lx) < 0.2 && Math.abs(q.lz - at.lz) < 0.2; });
    return e ? { rec: liveAir.get(e) || null, keep: function (rec) { rec._storedAirEntry = e; liveAir.set(e, rec); } } : null;
  }
  // Delivery helpers used by Carvana phone app (deliver straight into an owned garage/hangar)
  function pickFreeBay(pl, minDist) {
    const S = state();
    const all = S.vehicles.concat(S.storedArmor, S.storedAir);
    const cap = Math.max(pl.cap || 4, 8);
    const md = minDist || 2.8;
    for (let i = 0; i < cap; i++) {
      const b = pl.bay ? pl.bay(i) : { lx: ((i % 3) - 1) * 4, lz: Math.floor(i / 3) * 5 };
      if (!all.some(function (r) { return r.place === pl.key && Math.hypot((r.lx || 0) - b.lx, (r.lz || 0) - b.lz) < md; })) {
        return b;
      }
    }
    return { lx: 0, lz: 0 };
  }
  function deliverCar(modelName, opts) {
    opts = opts || {};
    const S = state();
    const pl = opts.placeKey ? placeByKey(opts.placeKey) : (garagePlaces()[0] || hangarPlaces()[0]);
    if (!pl) return { ok: false, reason: "You don't own a garage or hangar yet." };
    const existing = carsOf(pl.key);
    if (existing.length >= (pl.cap || 2)) return { ok: false, reason: pl.name + " is full." };
    const b = pickFreeBay(pl, 2.4);
    const rec = { place: pl.key, name: modelName, lx: r2(b.lx), lz: r2(b.lz), lh: pl.isHangar ? r2(Math.PI) : 0 };
    if (opts.color != null) rec.color = opts.color;
    S.vehicles.push(rec);
    _dirty = true; persist();
    const P = CBZ.player;
    if (P && P.pos && Math.hypot(pl.cx - P.pos.x, pl.cz - P.pos.z) < sightR()) putBody(rec, pl);
    return { ok: true, place: pl, rec: rec };
  }
  function deliverArmor(unitId, opts) {
    opts = opts || {};
    const S = state();
    const pl = opts.placeKey ? placeByKey(opts.placeKey) : (hangarPlaces()[0] || garagePlaces()[0]);
    if (!pl) return { ok: false, reason: "You don't own a hangar or garage yet." };
    const b = pickFreeBay(pl, 3.8);
    const entry = { place: pl.key, unitId: unitId, name: opts.name || unitId, lx: r2(b.lx), lz: r2(b.lz), lh: r2(Math.PI) };
    S.storedArmor.push(entry);
    _dirty = true; persist();
    const P = CBZ.player;
    if (P && P.pos && Math.hypot(pl.cx - P.pos.x, pl.cz - P.pos.z) < sightR()) spawnStoredArmor(entry, pl);
    return { ok: true, place: pl, entry: entry };
  }
  function deliverAir(spec, opts) {
    opts = opts || {};
    const S = state();
    const pl = opts.placeKey ? placeByKey(opts.placeKey) : hangarPlaces()[0];
    if (!pl) return { ok: false, reason: "Buy or build a Hangar first to store aircraft." };
    const b = pickFreeBay(pl, 4.2);
    const entry = {
      place: pl.key, unitId: spec.unitId || null, airframeType: spec.airframeType || null,
      name: spec.name || "Aircraft", lx: r2(b.lx), lz: r2(b.lz), lh: r2(Math.PI),
    };
    S.storedAir.push(entry);
    _dirty = true; persist();
    const P = CBZ.player;
    if (P && P.pos && Math.hypot(pl.cx - P.pos.x, pl.cz - P.pos.z) < sightR()) spawnStoredAir(entry, pl);
    return { ok: true, place: pl, entry: entry };
  }
  function storeVehicleInHangar(placeKey, spec) {
    if (!spec) return { ok: false, reason: "Missing vehicle spec." };
    if (spec.kind === "air") return deliverAir({ unitId: spec.unitId || spec.id, airframeType: spec.airframeType || null, name: spec.name }, { placeKey: placeKey });
    if (spec.kind === "armor") return deliverArmor(spec.unitId || spec.id || "m1_abrams", { placeKey: placeKey, name: spec.name });
    return deliverCar(spec.name || spec.id || "Sedan", { placeKey: placeKey, color: spec.color });
  }
  function storedSummary() {
    const S = state();
    const PL = places(), nameByKey = {};
    for (const p of PL) nameByKey[p.key] = p.name;
    const out = [];
    const at = function (key) { const pl = byKeyPlaces(PL, key); return pl ? { x: pl.cx, z: pl.cz } : null; };
    for (const v of S.vehicles) {
      const c = live.get(v);
      out.push({ kind: "car", name: v.name, placeKey: v.place, placeName: nameByKey[v.place] || v.place || "Garage", rec: v, at: at(v.place),
        car: c && !carGone(c) ? c : null, color: v.color, mods: v.mods, hot: !!v.hot });
    }
    for (const a of S.storedArmor) out.push({ kind: "armor", name: a.name, unitId: a.unitId, placeKey: a.place, placeName: nameByKey[a.place] || a.place || "Hangar", rec: a, at: at(a.place), body: liveArmor.get(a) || null });
    for (const f of S.storedAir) out.push({ kind: "air", name: f.name, unitId: f.unitId, airframeType: f.airframeType, placeKey: f.place, placeName: nameByKey[f.place] || f.place || "Hangar", rec: f, at: at(f.place), body: liveAir.get(f) || null });
    return out;
  }
  function byKeyPlaces(PL, key) { for (let i = 0; i < PL.length; i++) if (PL[i].key === key) return PL[i]; return null; }
  /* A RECORD LEAVES ITS UNIT without anybody driving it out under your eyes
     (city/assistant.js: somebody fetched it for you). The record goes, and
     the body, if one is standing in the unit, is no longer this file's. */
  function release(rec) {
    const S = state();
    for (const list of [S.vehicles, S.storedArmor, S.storedAir]) {
      const i = list.indexOf(rec);
      if (i < 0) continue;
      list.splice(i, 1);
      const c = live.get(rec); if (c) { c._lockupRec = null; live.delete(rec); }
      const a = liveArmor.get(rec); if (a) { a._storedArmorEntry = null; liveArmor.delete(rec); }
      const f = liveAir.get(rec); if (f) { f._storedAirEntry = null; liveAir.delete(rec); }
      _dirty = true; persist();
      return true;
    }
    return false;
  }

  // ============================================================
  //  THE RACK AND THE PALLET
  // ============================================================
  function gunName(id) {
    try { const W = CBZ.WEAPONS || CBZ.weaponData; const w = W && W[id]; if (w && w.name) return w.name; } catch (e) {}
    return String(id || "gun").replace(/^\w/, function (c) { return c.toUpperCase(); });
  }
  // the gun you have out (the test city/inventory.js's chest makes)
  function heldGun() {
    const id = CBZ.currentWeaponId;
    if (!id || !(CBZ.cityHasGun && CBZ.cityHasGun())) return null;
    if ((CBZ.weaponInventory || []).indexOf(id) < 0) return null;
    return id;
  }
  function rackPut(U) {
    const id = heldGun(), L = gunsOf(U.prop.id);
    if (!id || !CBZ.lockWeapon || L.length >= U.unit.pegs) return false;
    if (!CBZ.lockWeapon(id)) return false;
    L.push(id);
    sfx("pickup"); persist();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function rackTake(U, i) {
    const L = gunsOf(U.prop.id);
    if (i == null) i = L.length - 1;
    if (!L[i] || !CBZ.unlockWeapon) return false;
    const id = L.splice(i, 1)[0];
    CBZ.unlockWeapon(id, { select: true });
    sfx("pickup"); persist();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function carried() {
    const E = econ(), out = [];
    if (E) for (const c of AMMO_CRATES) if (E.count(c.label) > 0) out.push(c);
    return out;
  }
  function crateDown(U, def) {
    const E = econ(); if (!E || !def) return false;
    if (cratesOf(U.prop.id).length >= U.unit.crates) { note("The pallet is full.", 1.6); return false; }
    if (!E.take(def.label, 1)) return false;
    state().crates.push({ unit: U.prop.id, id: def.id, n: def.qty });
    sfx("pickup"); persist();
    return true;
  }
  function crateTake(rec, n) {
    const def = CRATE_BY_ID[rec.id]; if (!def || !CBZ.fpsAddAmmo) return false;
    n = Math.min(rec.n | 0, n | 0);
    if (n <= 0) return false;
    try { CBZ.fpsAddAmmo(n, rec.id); } catch (e) { return false; }
    rec.n -= n;
    if (rec.n <= 0) { const C = state().crates, i = C.indexOf(rec); if (i >= 0) C.splice(i, 1); }
    sfx("pickup"); persist();
    return true;
  }
  // a full box goes back in your bag (to carry to another unit)
  function crateUp(rec) {
    const def = CRATE_BY_ID[rec.id], E = econ();
    if (!def || !E || rec.n !== def.qty) return false;
    const C = state().crates, i = C.indexOf(rec); if (i < 0) return false;
    C.splice(i, 1); E.add(def.label, 1);
    sfx("pickup"); persist();
    return true;
  }

  // ---- what is on the rack and the pallet is THERE -----------------------
  const CRATE = { geo: {}, mat: {}, lid: null, rope: null };
  function crateMesh(def) {
    const s = def.size, grp = new THREE.Group();
    const key = s.join("x");
    if (!CRATE.geo[key]) { CRATE.geo[key] = { body: new THREE.BoxGeometry(s[0], s[1], s[2]), lid: new THREE.BoxGeometry(s[0] + 0.03, 0.035, s[2] + 0.03), band: new THREE.BoxGeometry(s[0] * 0.36, s[1] * 0.5, s[2] + 0.006) }; }
    if (!CRATE.mat[def.id]) CRATE.mat[def.id] = new THREE.MeshLambertMaterial({ color: def.tone });
    if (!CRATE.lid) { CRATE.lid = new THREE.MeshLambertMaterial({ color: 0x2f3526 }); CRATE.rope = new THREE.MeshLambertMaterial({ color: 0xd9c98a }); }
    const G = CRATE.geo[key];
    const body = new THREE.Mesh(G.body, CRATE.mat[def.id]); body.position.y = s[1] / 2; grp.add(body);
    const lid = new THREE.Mesh(G.lid, CRATE.lid); lid.position.y = s[1] + 0.0175; grp.add(lid);
    const band = new THREE.Mesh(G.band, CRATE.rope); band.position.y = s[1] * 0.5; grp.add(band);   // the stencilled label panel
    return grp;
  }
  function gunMesh(id) {
    let m = null;
    try { m = CBZ.buildActorWeapon ? CBZ.buildActorWeapon(id) : null; } catch (e) { m = null; }
    if (!m) return new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), new THREE.MeshLambertMaterial({ color: 0x24272c }));
    const sc = (CBZ.weaponWorldScale && CBZ.weaponWorldScale((m.userData && m.userData.weaponId) || id)) || 1;
    m.scale.setScalar(sc);
    return m;
  }
  const crateTok = new WeakMap();   // crate record -> its stable card target
  function crateSpot(U, i) { const p = U.F.w(U.d.crateX0 + i * CR_P, U.d.D - WT - 0.52); return { x: p.x, z: p.z }; }
  function tokensOf(U) {
    const out = [], L = cratesOf(U.prop.id);
    for (let i = 0; i < L.length; i++) {
      let t = crateTok.get(L[i]);
      if (!t) { t = { rec: L[i], U: U, x: 0, y: 0, z: 0 }; crateTok.set(L[i], t); }
      const p = crateSpot(U, i);
      t.U = U; t.x = p.x; t.z = p.z; t.y = U.y + 0.3; t.def = CRATE_BY_ID[L[i].id];
      out.push(t);
    }
    return out;
  }
  function refreshContents(U) {
    if (!U.contents || !U.unit) return;
    const id = U.prop.id, guns = owns(id) ? gunsOf(id) : [], crates = owns(id) ? cratesOf(id) : [];
    const sig = guns.join(",") + "|" + crates.map(function (c) { return c.id; }).join(",");
    if (sig === U.sig) return;
    U.sig = sig;
    const C = U.contents, d = U.d;
    for (let i = C.children.length - 1; i >= 0; i--) C.remove(C.children[i]);
    // the rack faces the room: its own +Z is the way back out to the doors
    const rp = U.F.w(d.rackX, d.D - WT - 0.07);
    const rack = new THREE.Group();
    rack.position.set(rp.x, U.y, rp.z); rack.rotation.y = U.F.yaw + Math.PI;
    for (let i = 0; i < guns.length && i < U.unit.pegs; i++) {
      const m = gunMesh(guns[i]);
      m.position.set(-(d.cols - 1) * 0.36 + ((i / 2) | 0) * 0.72, 1.55 - (i % 2) * 0.34, 0.07);
      m.rotation.set(0, Math.PI / 2, 0);
      rack.add(m);
    }
    C.add(rack);
    for (let i = 0; i < crates.length; i++) {
      const def = CRATE_BY_ID[crates[i].id]; if (!def) continue;
      const m = crateMesh(def), p = crateSpot(U, i);
      m.position.set(p.x, U.y + 0.12, p.z); m.rotation.y = U.F.yaw;
      C.add(m);
    }
  }
  function contentsNote(prop) {
    if (!owns(prop.id)) return prop.blurb || "";
    if (!prop.unit) return "yours";
    const v = carsOf(prop.id), gn = gunsOf(prop.id).length, cr = cratesOf(prop.id).length;
    let s = v.length ? v.length + " of " + prop.unit.bays + " bays: " + v.slice(-3).reverse().map(function (r) { return r.name; }).join(", ") + (v.length > 3 ? " and " + (v.length - 3) + " more" : "") : "bays empty";
    if (gn) s += ". " + gn + (gn === 1 ? " gun" : " guns") + " on the rack";
    if (cr) s += ". " + cr + (cr === 1 ? " crate" : " crates");
    return s;
  }

  // ============================================================
  //  THE VERBS (city/interactions.js)
  // ============================================================
  // the unit of yours this point is inside (its inside, built)
  function unitAround(px, pz) {
    for (const U of UNITS) {
      if (!U.unit || !U.F || !U.grp || !owns(U.prop.id)) continue;
      const l = U.F.l(px, pz);
      if (l.x > U.d.x0 - 0.2 && l.x < U.d.x1 + 0.2 && l.z > -0.6 && l.z < U.d.z1 + 0.2) return U;
    }
    return null;
  }
  function near(t, px, pz, r) { return (t.x - px) * (t.x - px) + (t.z - pz) * (t.z - pz) < r * r; }
  let wired = false;
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.registerZone) return;
    wired = true;
    const owe = function (prop) { return (prop.id === "freeport" && CBZ.cashStore && CBZ.cashStore.remaining) ? CBZ.cashStore.remaining() : prop.cost; };
    const safe = function (fn) { return function (px, pz, ctx) { try { return fn(px, pz, ctx); } catch (e) { return null; } }; };

    // ---- the sign: buy it
    I.registerZone({
      id: "zone-property", thumb: true, near: 3.4, kind: "lockupsign", radius: 5, prio: 7,     // (kind "property" is city/plots.js's lot card)
      find: safe(function (px, pz) {
        const P = CBZ.player; if (!P || P._aircraft) return null;
        let best = null, bd = 25;
        for (const U of UNITS) {
          if (!U.signGrp) continue;
          const dd = (U.tok.x - px) * (U.tok.x - px) + (U.tok.z - pz) * (U.tok.z - pz);
          if (dd < bd) { bd = dd; best = U.tok; }
        }
        return best;
      }),
      options: [
        { id: "property-buy", slot: "e", prio: 5, campaignSafe: true, label: function (t) { return asIs("Buy it " + money(owe(t.prop))); },
          canShow: function (t) { return !owns(t.prop.id); }, onSelect: function (t) { buy(t.prop); refreshSign(t.U); } },
      ],
    });
    I.describe("lockupsign", function (t) { return { label: (t && t.prop && t.prop.name) || "", note: t && t.prop ? contentsNote(t.prop) : "" }; });

    // ---- a roller door: raise it, lower it (from the seat too)
    I.registerZone({
      id: "zone-lockup-door", thumb: "foot seat armed", kind: "lockupdoor", radius: 14, prio: 7,
      find: safe(function (px, pz, ctx) {
        const P = CBZ.player; if (!P || P._aircraft) return null;
        const reach = ctx && ctx.driving ? 9 : 2.7;
        let best = null, bd = reach;
        for (const U of UNITS) {
          if (!U.grp || !U.doors.length || !owns(U.prop.id)) continue;
          if (Math.abs(px - U.cx) > U.d.W / 2 + 12 || Math.abs(pz - U.cz) > U.d.W / 2 + 12) continue;
          const l = U.F.l(px, pz);
          for (const Dr of U.doors) {
            const ex = Math.max(0, Math.abs(l.x - Dr.lx) - U.d.DW / 2), dd = Math.hypot(ex, l.z - WT / 2);
            if (dd < bd) { bd = dd; best = Dr; }
          }
        }
        return best;
      }),
      options: [
        { id: "lockup-raise", slot: "e", prio: 6, campaignSafe: true, label: function () { return asIs("Raise the door"); },
          canShow: function (t) { return t.want === 0; }, onSelect: function (t) { setDoor(t, true); } },
        { id: "lockup-lower", slot: "e", prio: 6, campaignSafe: true, label: function () { return asIs("Lower the door"); },
          canShow: function (t) { return t.want === 1; }, onSelect: function (t) { setDoor(t, false); } },
      ],
    });
    I.describe("lockupdoor", function (t) {
      if (!t || !t.U) return { label: "" };
      const U = t.U, half = U.d.DW / 2 + PIER / 2;
      const inBay = carsOf(U.prop.id).filter(function (r) { return Math.abs(r.lx - t.lx) < half; }).map(function (r) { return r.name; });
      return { label: U.prop.name, note: inBay.length ? inBay.join(", ") + " inside" : "empty" };
    });

    /* ONE WORD LEADS TO THE NEXT: three words at the most, and each says what stands behind it: "Take" leads to the guns that hang
       there, by what they are (Pistols / Automatics / Rifles / Heavy), a kind with one gun is that gun. Four of one kind: the
       newest ones, then "Older" (they hang in the order they went up). */
    const KINDS = { pistol: "Pistols", auto: "Automatics", rifle: "Rifles", long: "Rifles", utility: "Heavy" };
    const gunKind = function (id) { try { const W = CBZ.WEAPONS || CBZ.weaponData; return KINDS[W && W[id] && W[id].slot] || "Guns"; } catch (e) { return "Guns"; } };
    const grouped = function (L, kindOf, rest) {
      if (L.length <= 3) return L.map(function (x) { return x.w; });
      const G = []; L.forEach(function (x) { const k = kindOf(x); let g = G.find(function (y) { return y.k === k; }); if (!g) G.push(g = { k: k, L: [] }); g.L.push(x); });
      if (G.length >= 2 && G.length <= 3) return G.map(function (g) { return g.L.length === 1 ? g.L[0].w : { id: "lockup-kind-" + g.k.toLowerCase(), label: g.k, next: function () { return grouped(g.L, kindOf, rest); } }; });
      return [L[0].w, L[1].w, { id: "lockup-" + rest.toLowerCase(), label: rest, next: function () { return grouped(L.slice(2), kindOf, rest); } }];
    };
    const rackOpts = [
      { id: "lockup-rack-put", slot: "e", prio: 6, campaignSafe: true, label: function () { return asIs("Put up the " + gunName(heldGun())); },
        canShow: function (t) { return !!heldGun() && gunsOf(t.U.prop.id).length < t.U.unit.pegs; }, onSelect: function (t) { rackPut(t.U); } },
      { id: "lockup-rack-take", slot: "e", prio: 5, campaignSafe: true,
        label: function (t) { const L = gunsOf(t.U.prop.id); return L.length === 1 ? asIs("Take the " + gunName(L[0])) : "Take"; },
        canShow: function (t) { return gunsOf(t.U.prop.id).length > 0; },
        onSelect: function (t) { if (gunsOf(t.U.prop.id).length === 1) rackTake(t.U, 0); },
        next: function (t) { const L = gunsOf(t.U.prop.id); if (L.length < 2) return null; return grouped(L.map(function (gn, n) { return { gn: gn, w: { id: "lockup-rack-take-" + n, label: asIs("Take the " + gunName(gn)), fn: function () { rackTake(t.U, n); } } }; }).reverse(), function (x) { return gunKind(x.gn); }, "Older"); } },
    ];
    I.registerZone({
      id: "zone-lockup-rack", thumb: "armed", kind: "lockuprack", radius: 2.6, prio: 9, driving: false,
      find: safe(function (px, pz) { const U = unitAround(px, pz); return U && U.unit.pegs && near(U.rackTok, px, pz, 2.6) ? U.rackTok : null; }),
      options: rackOpts,
    });
    I.describe("lockuprack", function (t) {
      const L = t && t.U ? gunsOf(t.U.prop.id) : [];
      return { label: "Gun rack", note: L.length ? L.map(gunName).join(", ") : "empty" };
    });

    // ---- the pallet: a crate you are carrying goes down on it
    const CRATE_KIND = { sidearm: "Rounds", smg: "Rounds", carbine: "Rounds", shotgun: "Shells", bazooka: "Rockets", glauncher: "Rockets" };
    // (Stack: the crates one carries; one kind is stacked at once)
    const carriedDefs = function () { const E = econ(); return E ? AMMO_CRATES.filter(function (def) { return E.count(def.label) > 0; }) : []; };
    const floorOpts = [{ id: "lockup-crate-down", slot: "e", prio: 6, campaignSafe: true,
      label: function () { const L = carriedDefs(); return asIs(L.length === 1 ? "Stack the " + L[0].label : "Stack"); },
      canShow: function () { return carriedDefs().length > 0; },
      onSelect: function (t) { const L = carriedDefs(); if (L.length === 1) crateDown(t.U, L[0]); },
      next: function (t) { const L = carriedDefs(); return L.length < 2 ? null : grouped(L.map(function (def) { return { def: def, w: { id: "lockup-crate-down-" + def.id, label: asIs("Stack the " + def.label), fn: function () { crateDown(t.U, def); } } }; }), function (x) { return CRATE_KIND[x.def.id] || "Crates"; }, "Heavier"); } }];
    I.registerZone({
      id: "zone-lockup-pallet", thumb: true, kind: "lockuppallet", radius: 3.2, prio: 8, driving: false,
      // (the card hangs where the next box will stand, so looking at a crate
      //  is that crate and looking at the empty boards is the pallet)
      find: safe(function (px, pz) {
        const U = unitAround(px, pz);
        if (!U || !U.unit.crates || !carried().length) return null;
        const n = cratesOf(U.prop.id).length;
        if (n >= U.unit.crates) return null;
        const p = crateSpot(U, n), t = U.floorTok;
        t.x = t.pos.x = p.x; t.z = t.pos.z = p.z;
        return near(t, px, pz, 3.2) ? t : null;
      }),
      options: floorOpts,
    });
    I.describe("lockuppallet", function (t) {
      const n = t && t.U ? cratesOf(t.U.prop.id).length : 0;
      return { label: "Pallet", note: n ? n + " of " + t.U.unit.crates + " crates" : "empty" };
    });

    // ---- a crate on the floor: take rounds out of it
    if (I.registerFixtures) {
      I.registerFixtures({
        id: "lockup-crate", thumb: true, kind: "lockupcrate", prio: 9,
        list: function (ctx, px, pz) { const U = unitAround(px, pz); return U ? tokensOf(U) : null; },
        reach: function () { return 2.3; },
        dot: function () { return 0.5; },
        verbs: [
          { id: "lockup-crate-take", slot: "e", prio: 6,
            label: function (t) { const n = Math.min(t.rec.n, t.def.take); return asIs("Take " + n + " " + (n === 1 ? t.def.one : t.def.many)); },
            canShow: function (t) { return !!t.def && t.rec.n > 0; }, onSelect: function (t) { crateTake(t.rec, t.def.take); } },
          { id: "lockup-crate-all", slot: "e", hold: true, prio: 5,
            label: function (t) { return asIs("Take all " + t.rec.n); },
            canShow: function (t) { return !!t.def && t.rec.n > t.def.take; }, onSelect: function (t) { crateTake(t.rec, t.rec.n); } },
          { id: "lockup-crate-up", wheel: true, prio: 2, label: function () { return asIs("Pick up the crate"); },
            canShow: function (t) { return !!t.def && t.rec.n === t.def.qty; }, onSelect: function (t) { crateUp(t.rec); } },
        ],
      });
      I.describe("lockupcrate", function (t) { return { label: (t && t.def && t.def.label) || "Crate", note: t && t.rec && t.def ? t.rec.n + " " + (t.rec.n === 1 ? t.def.one : t.def.many) : "" }; });
    }
  }

  /* THE CRATES ARE SOLD BY THE GUN-SHOP CLERK (city/shops.js asks every file
     what else its clerks do): he hands one over the counter and it is an item
     in your bag until you put it down on a pallet. He only offers them to
     somebody who has a pallet to put one on. */
  function hasPallet() { for (const p of PROPERTIES) if (p.unit && p.unit.crates && owns(p.id)) return true; return false; }
  function say(v, text) {
    if (v && !v.dead && CBZ.citySay) { try { CBZ.citySay(v, text, null, { secs: 2.6, force: true }); return; } catch (e) {} }
    note(text, 2);
  }
  function sellCrate(v, def) {
    const E = econ(); if (!E) return;
    const paid = CBZ.city && CBZ.city.spend ? CBZ.city.spend(def.cost) : (canAfford(def.cost) && charge(def.cost));
    if (!paid) { say(v, money(def.cost) + ". You're short."); return; }
    sfx("coin");
    if (v) v.cash = (v.cash | 0) + def.cost;
    let done = false;
    const fin = function () {
      if (done) return; done = true;
      registerItems(); E.add(def.label, 1);
      say(v, def.qty + " " + def.many + ". Stack it on your pallet.");
    };
    let S = null;
    const V = CBZ.verbs;
    if (v && V && V.takeFrom) { try { S = V.takeFrom(CBZ.player, v, { at: "wristR", kind: "box", pose: "grip", dur: 0.55, onTaken: fin }); } catch (e) { S = null; } }
    if (!S) fin();
  }
  if (CBZ.cityCounterAsk) CBZ.cityCounterAsk(function (v, lot, kind, add) {
    if (kind !== "guns" || !hasPallet()) return;
    for (const def of AMMO_CRATES) add("crate-" + def.id, def.label + " " + money(def.cost), function (vv) { sellCrate(vv, def); });
  });

  // ============================================================
  //  THE TICK
  // ============================================================
  let slowT = 0, _stPhase = 0, _opened = false;
  CBZ.onUpdate(13.5, function (dt) {
    if (g.mode !== "city" || !arenaRoot()) return;
    dt = dt || 0.016;
    hydrate();
    wire();
    if (!ensureUnits()) return;
    doorsTick(dt);
    // (the first picture after the card: what stands in a garage he begins beside is simply there)
    if (!CBZ.openingShot) _opened = false; else if (!_opened) { _opened = true; carTick(); heavyTick(); }
    slowT -= dt;
    if (slowT > 0) return;
    const step = 0.16 - slowT; slowT = 0.16;
    const P = CBZ.player;
    if (CBZ.aloft && CBZ.aloft(35)) return;
    const _sg = CBZ.sight ? CBZ.sight() : null;
    if (_sg && _sg.speed > 10) return;
    // Phase-stagger the 5 storage tasks across 5 frames (~0.8 s full cycle)
    // instead of spiking 39 ms all on one frame.
    const ph = _stPhase; _stPhase = (_stPhase + 1) % 5;
    if (ph === 0) registerItems();
    else if (ph === 1) resolveTick(step * 5);
    else if (ph === 2) nearTick();
    else if (ph === 3) carTick();
    else { heavyTick(); if (_dirty) { _dirty = false; persist(); } }
  });

  // ============================================================
  //  RESET (new run / mode switch). What you own and what is in it is the
  //  ledger's (hydrate re-reads it); the bodies and the meshes are rebuilt.
  // ============================================================
  function teardown() {
    if (_dirty) { _dirty = false; persist(); }
    g._cityStorageHydrated = false;
    for (const pair of live) { const car = pair[1]; if (car && !carGone(car) && !car.player && CBZ.cityScrapCar) { try { CBZ.cityScrapCar(car); } catch (e) {} } }
    live.clear();
    liveArmor.clear();
    liveAir.clear();
    armorSpawning.clear();
    airSpawning.clear();
    dropUnits();
  }
  CBZ.cityStorageReset = teardown;
  // chained onto the vehicles reset, so a fresh run re-reads the ledger and
  // re-stands the units against the rebuilt arena
  function bindResetChain() {
    if (CBZ.cityVehiclesReset && !CBZ.cityVehiclesReset._storageWrapped) {
      const orig = CBZ.cityVehiclesReset;
      CBZ.cityVehiclesReset = function () { try { teardown(); } catch (e) {} return orig.apply(this, arguments); };
      CBZ.cityVehiclesReset._storageWrapped = true;
      return true;
    }
    return false;
  }
  if (!bindResetChain()) {
    CBZ.onUpdate(14.5, function () {
      if (CBZ.cityVehiclesReset && CBZ.cityVehiclesReset._storageWrapped) return;
      bindResetChain();
    });
  }

  // ============================================================
  //  PUBLIC SURFACE
  // ============================================================
  // where each property is (its sign; before a unit is placed, its anchor)
  function spots() {
    if (!ensureUnits()) return null;
    const out = [];
    for (const U of UNITS) {
      const p = ((U.resolved || U.signOnly) && signPlace(U)) || anchorOf(U.prop);
      if (p) out.push({ prop: U.prop, x: p.x, z: p.z, beacon: U.signGrp || null });
    }
    return out;
  }
  CBZ.cityStorage = {
    PROPERTIES: PROPERTIES, AMMO_CRATES: AMMO_CRATES,
    owns: owns, buy: buy, grant: grant, state: state,
    vehCapTotal: vehCapTotal, storedVehicleCount: storedVehicleCount,
    contentsNote: contentsNote, spots: spots,
    unit: unitOf, setDoor: setDoor, places: places,
    hangarPlaces: hangarPlaces, garagePlaces: garagePlaces,
    captureCraft: captureCraft, airEntry: airEntry, deliverCar: deliverCar,
    deliverArmor: deliverArmor, deliverAir: deliverAir,
    storeVehicleInHangar: storeVehicleInHangar,
    storedSummary: storedSummary, release: release,
  };
})();
