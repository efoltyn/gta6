/* ============================================================
   city/metro_walkin.js — A METRO BUILDING YOU WALK UP TO BECOMES ONE YOU
   CAN GO INTO.

   Kingsport, Karvel, Gang City West and North and the town rings draw their
   ~11,000 buildings as merged meshes per 800 m tile (city/metro_fabric.js):
   painted doors on solid boxes. Only the suburban houses could be entered
   (city/house_metro.js makes the ones round you real). Every other building
   (the terraces, the walk-ups and their corner shops, the offices and
   towers, the schools, churches and civic halls, the strip shops, big boxes
   and the mall pads, the sheds, the car parks) was a wall (metro sweep,
   2026-12). Now the building whose door you walk up to is made real the way
   a downtown lot is, and goes back to the tile when you have left:

     THE SHELL. Built from its plan record (footprint, storeys, storey
       height, wall colour, the facade grammar its style corresponds to) by
       the builder every Gang City lot uses (CBZ.cityMakeBuilding): walls,
       slabs, glass, the street door as a real opening on the face its plan
       fronts a street with, colliders, and the stair core
       (CBZ.cityStairCore) up every storey. Its tile copy is cut out
       (metro_fabric.js cutBuilding) and comes back when it goes.
     THE INSIDE, by what it is (the downtown's own furnishers, so a flat is
       the same flat and a shop the same shop):
         terrace house    a house's plan over its storeys (CBZ.cityHouse)
         corner shop      the shop floor (counter, shelves, stock) under
                          flats (CBZ.cityFurnishInterior + flats)
         walk-up          a hall of flats on every storey (shops on the
                          street floor where its plan has them)
         office, tower    the arrival lobby, desk floors above, the rest
                          lit shells (the interior programs' mix)
         school           classrooms: a room of desks on every storey
         church           the nave: pews either side of the aisle facing
                          the altar on its step, the font by the door
         civic hall       the state hall on the street floor, offices over
                          (government, ministry, museum, hall, theatre,
                          the station's booking hall, the campus halls)
         shop, big box,   the trade's shop floor (food, bank, hardware,
         mall, pad        clothing, electronics ...)
         shed, works      racks (the storage program)
         car park         its decks, lit and empty
       Towers taller than the device can raise in one slice (TALL) stay
       tile: a 70-storey shell is not built in a frame on a phone. The
       tile's street door is drawn behind a locked grille there (sealed).
     THE BUDGET (as house_metro.js): on foot only, nearest door first, one
       build per decision, at most maxLive() at once (2 on a phone, 5 on a
       desktop), each an owner-held stream job (CBZ.streamOwnJob) so all it
       registered leaves with it.

   Exposes CBZ.metroWalkin = { live(), of(b), buildNow(M, i), free(e),
   stats, audit() }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || CBZ.metroWalkin) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.METRO_WALKIN == null) CFG.METRO_WALKIN = true;

  const WI = (CBZ.metroWalkin = {});
  const CELL = 48, SCAN = 0.25;
  const PHONE = !!CBZ.isMobileDevice;
  const TALL = PHONE ? 14 : 80;            // storeys: a taller shell stays tile on this device
  const fhOf = function (b) { return b.fh > 2.4 && b.fh < 8 ? +b.fh : 3.2; };
  const storeysOf = function (b) { return Math.max(1, b.st > 0 ? Math.round(b.st) : Math.round(b.h / fhOf(b))); };
  // one whose street door will never open here: its front is drawn shut (city/metro_fabric.js)
  WI.sealed = function (b) { return storeysOf(b) > TALL; };
  const live = [], byB = new Map(), refused = new WeakSet(), IDX = new WeakMap(), SIDES = new WeakMap(), SH = new WeakMap();
  const DEMOLISHED = new WeakMap();
  const stats = { built: 0, freed: 0, refused: 0, lastMs: 0, maxMs: 0, byType: {} };
  let rootRef = null, scanT = 0, pending = null, downHooked = false;

  function demolishedKeys(P) {
    if (!P) return null;
    let s = DEMOLISHED.get(P);
    if (!s) { s = new Set(); DEMOLISHED.set(P, s); }
    return s;
  }
  function isDemolished(P, i) { const s = P && DEMOLISHED.get(P); return !!(s && s.has(i)); }
  function markDemolished(P, i) { const s = demolishedKeys(P); if (s) s.add(i); }
  function hookBuildingDown() {
    if (downHooked || !CBZ.onBuildingDown) return;
    downHooked = true;
    CBZ.onBuildingDown(function (lot, b) {
      const realB = (b && b.group && b.group.userData && b.group.userData.bld) || null;
      for (const e of live) {
        const match = (b && (e.built === b || e.built === realB)) || (lot && e.lot === lot);
        if (!match) continue;
        markDemolished(e.P, e.i);
        if (e.lot) e.lot.demolished = true;
      }
    });
  }
  hookBuildingDown();
  // what has no inside to walk into (house_metro.js owns the houses).
  // HARNESS TRAP: a multi-storey car park (metro_fabric.js garage(): open
  // decks) has no shell form in buildings.js; raised as an ordinary shell it
  // would swap its decks for windows, so it stays the tile's.
  const SKIP = { house: 1, stadium: 1, tank: 1, silo: 1, pavilion: 1, clocktower: 1, barn: 1, garage: 1 };

  function q(lo, hi) { return CBZ.qScale ? CBZ.qScale(lo, hi) : hi; }
  // A building is raised when you stand at its
  // door (within DOOR_R of the middle of its front face, where the shell's
  // door is) for DWELL seconds, or step right up to it; walking past a row
  // of doors raises nothing (each raise is a slice of a frame, and on a phone
  // a terrace street passed at a run would otherwise cost one every second)
  const DOOR_R = 7, DOOR_NOW = 2.6, DWELL = 0.45, WINDOW_REACH = 1.9;
  function rOut() { return 38; }
  function maxLive() { return Math.round(q(2, 5)); }
  function inCity() { return CBZ.game && CBZ.game.mode === "city"; }
  function arenaRoot() { const a = CBZ.city && CBZ.city.arena; return a ? a.root : null; }
  function h01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    let h = (Math.round(x * 8) * 374761393 + Math.round(z * 8) * 668265263 + (s | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function plans() {
    const out = [];
    for (const M of CBZ.metroCities || []) if (M && M.plan && M.plan.bldgs) out.push(M);
    // (the countryside streams through the same tiles: its diners, shops and sheds too)
    const C = CBZ.metroCountryside;
    if (C && C.plan && C.plan.bldgs) out.push(C);
    return out;
  }

  /* ---- the index: every walk-in building of a plan, by 48 m cell -------- */
  function indexOf(P) {
    let ix = IDX.get(P);
    if (ix && ix.n === P.bldgs.length) return ix;
    ix = { cells: new Map(), n: P.bldgs.length, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    for (let i = 0; i < P.bldgs.length; i++) {
      const b = P.bldgs[i];
      if (!b || SKIP[b.type] || b.kind === "elevator-head") continue;
      const k = Math.floor(b.x / CELL) * 100003 + Math.floor(b.z / CELL);
      let a = ix.cells.get(k); if (!a) ix.cells.set(k, a = []); a.push(i);
      ix.x0 = Math.min(ix.x0, b.x); ix.x1 = Math.max(ix.x1, b.x); ix.z0 = Math.min(ix.z0, b.z); ix.z1 = Math.max(ix.z1, b.z);
    }
    IDX.set(P, ix);
    return ix;
  }
  function eachNear(P, x, z, r, fn) {
    const ix = indexOf(P);
    if (x < ix.x0 - r - 60 || x > ix.x1 + r + 60 || z < ix.z0 - r - 60 || z > ix.z1 + r + 60) return;
    const i0 = Math.floor((x - r - 40) / CELL), i1 = Math.floor((x + r + 40) / CELL), j0 = Math.floor((z - r - 40) / CELL), j1 = Math.floor((z + r + 40) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = ix.cells.get(i * 100003 + j);
      if (a) for (let k = 0; k < a.length; k++) fn(a[k], P.bldgs[a[k]]);
    }
  }
  // the footprint square to the axes ({w, d} as drawn), or null on a diagonal
  function axisFoot(b) {
    const r = +b.rot || 0, k = Math.round(r / (Math.PI / 2));
    if (Math.abs(r - k * Math.PI / 2) > 0.03) return null;
    return (Math.abs(k) % 2) ? { w: b.d, d: b.w } : { w: b.w, d: b.d };
  }

  /* ---- which face is the front: the plan's `face`, or the nearest street */
  function streetHash(P) {
    let H = SH.get(P);
    if (H) return H;
    H = new Map();
    for (const s of P.streets || []) for (let k = 0; k + 1 < s.pts.length; k++) {
      const a = s.pts[k], c = s.pts[k + 1];
      const x0 = Math.min(a.x, c.x) - s.w, x1 = Math.max(a.x, c.x) + s.w, z0 = Math.min(a.z, c.z) - s.w, z1 = Math.max(a.z, c.z) + s.w;
      for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) {
        const key = i * 100003 + j; let l = H.get(key); if (!l) H.set(key, l = []); l.push([s, a, c]);
      }
    }
    SH.set(P, H);
    return H;
  }
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - dx * t, pz - az - dz * t);
  }
  function onStreet(P, x, z) {
    const l = streetHash(P).get(Math.floor(x / 40) * 100003 + Math.floor(z / 40));
    if (l) for (const q2 of l) if (segDist(x, z, q2[1].x, q2[1].z, q2[2].x, q2[2].z) < q2[0].w / 2) return true;
    return false;
  }
  // the plan's face letter ("n" is +z, "s" is -z, "e" +x, "w" -x)
  function frontOf(P, b, foot) {
    if (b.face === "n" || b.face === "s" || b.face === "e" || b.face === "w") return b.face;
    // (the side its street front was drawn with a door on)
    const drawn = CBZ.metroFabric && CBZ.metroFabric.doorFace ? CBZ.metroFabric.doorFace(P, b) : null;
    if (drawn) return drawn;
    let C = SIDES.get(P); if (!C) { C = new Map(); SIDES.set(P, C); }
    if (C.has(b)) return C.get(b);
    let best = "s", bd = 1e9;
    const dirs = { n: [0, 1, foot.d / 2], s: [0, -1, foot.d / 2], e: [1, 0, foot.w / 2], w: [-1, 0, foot.w / 2] };
    for (const k in dirs) {
      const d = dirs[k];
      for (let t = 1; t <= 26; t += 1.5) {
        if (onStreet(P, b.x + d[0] * (d[2] + t), b.z + d[1] * (d[2] + t))) { if (t < bd) { bd = t; best = k; } break; }
      }
    }
    C.set(b, best);
    return best;
  }
  /* HOW MUCH GROUND IS FREE BEHIND a house: metres out from the wall opposite its
     front, inside its own block, to the next building or 5.5 m. */
  function courtBehind(P, b, foot, face) {
    const n = NRM[face], hx = foot.w / 2, hz = foot.d / 2, X = Math.abs(n[0]) > 0.5, half = X ? hz : hx, deep = X ? hx : hz;
    const blk = (P.blocks || []).find(function (q) { return b.x > q.x0 && b.x < q.x1 && b.z > q.z0 && b.z < q.z1; });
    if (!blk) return 0;
    const near = []; eachNear(P, b.x, b.z, deep + 6, function (i, o) { if (o === b) return; const f = axisFoot(o) || { w: Math.hypot(o.w, o.d), d: Math.hypot(o.w, o.d) }; near.push([o.x, o.z, f.w / 2, f.d / 2]); });
    let far = 0;
    for (let a = 0.6; a <= 6.2; a += 0.7) for (let t = -half + 0.3; t <= half; t += Math.max(1, half / 4)) {
      const x = b.x - n[0] * (deep + a) + (X ? 0 : t), z = b.z - n[1] * (deep + a) + (X ? t : 0);
      if (x < blk.x0 + 1 || x > blk.x1 - 1 || z < blk.z0 + 1 || z > blk.z1 - 1 || onStreet(P, x, z) || near.some(function (q) { return Math.abs(x - q[0]) < q[2] + 0.5 && Math.abs(z - q[1]) < q[3] + 0.5; })) return far;
      far = a - 0.7 > 0 ? a - 0.7 : 0;
    }
    return far;
  }
  const SIDE = { s: 0, n: 1, w: 2, e: 3 };      // buildings.js doorSide: 0 -z, 1 +z, 2 -x, 3 +x
  const NRM = { s: [0, -1], n: [0, 1], w: [-1, 0], e: [1, 0] };
  // a building on a diagonal (Kingsport's main-street shops on the radial
  // avenues): its own frame, the street front its local +z (metro_fabric.js rowFrame)
  function turned(b) { const f = axisFoot(b); return !f && b.face === "rot" ? +b.rot || 0 : null; }
  function L2W(b, lx, lz) { const r = +b.rot || 0, c = Math.cos(r), s = Math.sin(r); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; }
  // the middle of its front face (where the shell's door is) and the way out
  function doorOf(P, b) {
    const r = turned(b);
    if (r != null) { const p = L2W(b, 0, b.d / 2); return { x: p[0], z: p[1], nx: Math.sin(r), nz: Math.cos(r) }; }
    const f = axisFoot(b); if (!f) return null;
    const nv = NRM[frontOf(P, b, f)];
    return { x: b.x + nv[0] * f.w / 2, z: b.z + nv[1] * f.d / 2, nx: nv[0], nz: nv[1] };
  }

  function nearHex(hex) {
    if (CBZ.metroNearHex) return CBZ.metroNearHex(hex);
    hex = (hex >>> 0) & 0xffffff;
    const dec = function (c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); };
    const ch = function (c8) {
      const T = dec(c8 / 255);
      let lo = 0, hi = 1;
      for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (0.82 * dec(m) + 0.18 * m < T) lo = m; else hi = m; }
      return Math.round((lo + hi) / 2 * 255);
    };
    return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
  }
  function isRow(b) { return b.type === "row" || ((b.type === "office" || b.type === "apt") && b.style === "row"); }
  function dressFor(P, b, storeys) {
    if (!CBZ.facadeDef) return false;
    const MF = CBZ.metroFabric, wk = MF && MF.worksDress ? MF.worksDress(b) : null;
    if (wk && CBZ.facadeDef(wk.style)) return { style: wk.style, use: wk.use, brick: wk.brick, big: wk.big };
    let id = MF && MF.kitGrammar ? MF.kitGrammar(P, b) : null;
    if (!id) {
      if (b.style === "civic") id = "stone";
      else if (b.type === "ware" && b.style === "brick") id = "brick";
      else if (b.type === "house") id = storeys <= 4 ? "brickhouse" : "brick";
      else if (!MF || !MF.kitGrammar) {
        const d = P && P.districts && P.districts[b.dist];
        const g = d && d.look ? d.look.grammar : "";
        if (isRow(b)) id = (b.v ? b.v.painted : g === "victorian") ? "victorian" : (storeys <= 4 ? "brickhouse" : "brick");
        else if (b.style === "glass") id = storeys >= 4 ? (g === "hightech" ? "hightech" : "intl") : null;
        else if (b.style === "panel") id = storeys >= 6 ? "brutalist" : null;
        else if (b.style === "deco") id = "artdeco";
        else if (b.style === "stone") id = b.roof === "mansard" ? "victorian" : "stone";
        else if (b.style === "brick") id = b.roof === "mansard" ? "victorian" : "brick";
        else if (b.style === "stucco") id = "brick";
        else if (b.style === "concrete") id = "brutalist";
      }
    }
    if (!id) return false;
    const def = CBZ.facadeDef(id);
    const minSt = (b.style === "glass" && id === "intl") ? 4 : (def ? (def.minStoreys || 0) : 0);
    if (!def || storeys < minSt || storeys > (def.maxStoreys || Infinity)) return false;
    return { style: id };
  }

  /* ---- what it is inside ------------------------------------------------- */
  const SHOPS = ["food", "hardware", "clothing", "barber", "electronics", "bar", "food", "clothing"];
  const PAD_TRADE = { restaurant: "food", bank: "bank", autocentre: "hardware", cinema: "bar", office: null, hotel: null };
  function programOf(b) {
    const t = b.type, k = b.kind || "";
    if (t === "row") return b.shop ? "cornershop" : "terrace";
    if (t === "apt") return k === "hotel" ? "flats" : (b.shop ? "shopflats" : "flats");
    if (t === "garage") return "garage";
    if (t === "office" || t === "tower") return (k === "hotel") ? "flats" : (k === "factory" || k === "powerhouse") ? "works" : "office";
    if (t === "civic") {
      if (k === "church") return "church";
      if (k === "school") return "school";
      if (k === "bank") return "shop";
      return "hall";
    }
    if (t === "strip" || t === "mall") return "shop";
    if (t === "ware") return "works";
    return "office";
  }
  function tradeOf(b) {
    if (b.kind && PAD_TRADE[b.kind]) return PAD_TRADE[b.kind];
    if (b.kind === "bigbox") return "hardware";
    if (b.type === "mall") return "clothing";
    return SHOPS[(h01(b.x, b.z, 0x5b0) * SHOPS.length) | 0];
  }

  // a storey's room rect in the shell's local frame, and its floor
  function roomOf(built, k) {
    const y = Array.isArray(built.floorTops) && built.floorTops[k] != null ? built.floorTops[k] : k * (built.FH || 3.2);
    return { x0: -built.w / 2 + 0.5, x1: built.w / 2 - 0.5, z0: -built.d / 2 + 0.5, z1: built.d / 2 - 0.5, y: y };
  }
  function program(built, name, k) {
    if (!CBZ.interiorProgram) return null;
    try { return CBZ.interiorProgram(name, roomOf(built, k), { b: built, opts: { door: built.localDoor || null } }); } catch (err) { return null; }
  }
  function flats(built, k, idx) {
    if (!CBZ.cityFurnishApartment) return;
    try { CBZ.cityFurnishApartment(built, roomOf(built, k).y, idx); } catch (err) {}
  }
  function shopFloor(built, trade, door) {
    if (!CBZ.cityFurnishInterior) return;
    try { CBZ.cityFurnishInterior(built, trade, door); } catch (err) {}
  }
  /* THE NAVE: pews in two banks either side of the aisle from the door to
     the altar on its step at the far end, the altar rail, the font by the
     door. Drawn through the shell's own lbox (the interiors' box), so it is
     cut and freed with the shell. Local frame: IN from the door. */
  function nave(built) {
    const ld = built.localDoor, lb = built.lbox;
    if (!ld || !lb) return;
    const inx = ld.nx, inz = ld.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? built.w : built.d) / 2 - 0.6, halfTan = (along ? built.d : built.w) / 2 - 0.6;
    const y0 = roomOf(built, 0).y;
    const P = function (dep, lat) { return [inx * (-halfIn + dep) + tx * lat, inz * (-halfIn + dep) + tz * lat]; };
    const box = function (dep, lat, w, h, d, y, col) {
      const p = P(dep, lat);
      // w across (tangent), d along IN
      const bw = Math.abs(tx) > 0.5 ? w : d, bd = Math.abs(tx) > 0.5 ? d : w;
      lb(p[0], y + h / 2, p[1], bw, h, bd, col, { solid: h > 0.5 });
    };
    const len = halfIn * 2, wood = 0x5a3a22, stoneC = 0xbdb3a2;
    // the altar step and the altar at the far end, the rail before it
    box(len - 2.2, 0, Math.min(halfTan * 2 - 1, 7), 0.35, 4.0, y0, stoneC);
    box(len - 1.3, 0, 2.2, 1.0, 0.9, y0 + 0.35, 0xd8d0c0);
    // (the rail opens in the middle, where the aisle comes up to it)
    { const rh = Math.min(halfTan * 2 - 1, 7) / 2; for (const s of [-1, 1]) box(len - 4.4, s * (rh + 0.62) / 2, rh - 0.62, 0.9, 0.12, y0, wood); }
    // the pews: two banks, the aisle 1.6 m down the middle, a way along the outer walls and one
    // before the rail (the last pew stood 0.47 m off a rail without a gate: nobody got to the altar,
    // and half of every church was behind it)
    const bank = Math.max(1.2, halfTan - (halfTan > 3.6 ? 1.7 : 1.2)), pitch = 1.05;
    for (let dep = 3.4; dep < len - 5.7; dep += pitch) {
      for (const s of [-1, 1]) {
        const lat = s * (0.8 + bank / 2);
        box(dep, lat, bank, 0.45, 0.42, y0, wood);                   // the seat
        box(dep + 0.24, lat, bank, 0.95, 0.07, y0, wood);            // the back
      }
    }
    // the font by the door
    box(1.6, Math.min(halfTan - 1, 2.5), 0.7, 0.95, 0.7, y0, stoneC);
  }

  function furnish(e, built) {
    const b = e.b, prog = e.prog, n = Math.max(1, built.storeys | 0);
    const ld = built.localDoor;
    const door = ld ? { x: built.ox + ld.x, z: built.oz + ld.z, nx: ld.nx, nz: ld.nz } : null;
    const idx = (e.i * 7) | 0;
    switch (prog) {
      case "terrace": {
        let ok = null;
        try { ok = CBZ.cityHouse && CBZ.cityHouse.furnish ? CBZ.cityHouse.furnish(built, null) : null; } catch (err) { ok = null; }
        if (!ok) for (let k = 0; k < n; k++) flats(built, k, idx + k);
        break;
      }
      case "cornershop":
        if (door) shopFloor(built, tradeOf(b), door);
        for (let k = 1; k < n; k++) flats(built, k, idx + k);
        break;
      case "shopflats":
        if (door && h01(b.x, b.z, 0x5b1) < 0.7) shopFloor(built, tradeOf(b), door); else flats(built, 0, idx);
        for (let k = 1; k < n; k++) flats(built, k, idx + k);
        break;
      case "flats":
        for (let k = 0; k < n; k++) flats(built, k, idx + k);
        break;
      case "office": {
        program(built, "lobby", 0);
        const arch = h01(b.x, b.z, 0x0ff1);
        const name = arch < 0.4 ? "empty" : arch < 0.8 ? "deskfarm" : "meeting";
        for (let k = 1; k < Math.min(n, 9); k++) program(built, name, k);
        break;
      }
      case "garage":
        for (let k = 0; k < n; k++) program(built, "empty", k);
        break;
      case "school":
        for (let k = 0; k < n; k++) program(built, "meeting", k);
        break;
      case "church":
        nave(built);
        break;
      case "hall":
        program(built, "statehall", 0);
        for (let k = 1; k < Math.min(n, 6); k++) program(built, "deskfarm", k);
        break;
      case "shop":
        if (door) shopFloor(built, tradeOf(b), door);
        for (let k = 1; k < Math.min(n, 4); k++) program(built, "storage", k);
        break;
      case "works":
        program(built, "storage", 0);
        for (let k = 1; k < Math.min(n, 4); k++) program(built, "storage", k);
        break;
    }
  }

  /* ---- build one --------------------------------------------------------- */
  function build(M, i) {
    const P = M.plan, b = P.bldgs[i], root = arenaRoot(), MF = CBZ.metroFabric;
    if (!root || !MF || !MF.cutBuilding || !CBZ.cityMakeBuilding || !CBZ.streamOwnJob) return null;
    if (isDemolished(P, i)) return null;
    if (CBZ.metroPromote && ((CBZ.metroPromote.has && CBZ.metroPromote.has(b)) || (CBZ.metroPromote.lotOf && CBZ.metroPromote.lotOf(b)))) return null;
    const tile = MF.tileOfBuilding ? MF.tileOfBuilding(P, i) : null;
    if (!tile || !tile.built) return null;                              // its street is not drawn yet
    const vb = (MF.variants && MF.variants(P)[i]) || b;
    const rTurn = turned(vb), TK = CBZ.metroHomes && CBZ.metroHomes.turnKit;
    // (a turned building is raised square round its own centre, its door to
    // +z, then everything it added is turned onto its avenue: house_metro.js's kit)
    const foot = rTurn != null && TK ? { w: vb.w, d: vb.d } : axisFoot(vb);
    const fh = fhOf(vb), storeys = storeysOf(vb);
    // (a shell is what can be raised: on the lot level, not a tower past TALL)
    if (!foot || Math.abs(+vb.y || 0) > 0.6 || !(vb.h > 2.5) || storeys > TALL || foot.w < 4 || foot.d < 4) { refused.add(b); stats.refused++; return null; }
    const face = rTurn != null ? "n" : frontOf(P, b, foot), side = SIDE[face];
    const prog = programOf(vb);
    const opts = { fh: fh, dress: dressFor(P, vb, storeys) };
    if (opts.dress && opts.dress.style === "walkup" && rTurn == null) opts.dress.court = courtBehind(P, vb, foot, face);
    const paint = P.doorPaint && P.doorPaint[i];
    if (paint && paint[2]) opts.doorWood = paint[0]; else if (paint) opts.doorPaint = [nearHex(paint[0]), nearHex(paint[1])];
    if (vb.roof === "flat") opts.openRoof = true;
    else if (vb.roof === "mansard") opts.openRoof = false;
    if (vb.shop || vb.type === "strip" || vb.type === "mall" || prog === "shop" || prog === "cornershop") opts.retail = true;
    if (prog === "office" || prog === "hall") opts.office = true;
    const wall = vb.wall != null ? nearHex(vb.wall) : nearHex(0x8b8f94);
    const R0 = Math.hypot(foot.w, foot.d) / 2 + 2;
    const e = { M: M, P: P, i: i, b: b, prog: prog, face: face, job: null, built: null, lot: null, t: 0, X: null,
      cx: vb.x, cz: vb.z, rect: rTurn != null ? { minX: vb.x - R0, maxX: vb.x + R0, minZ: vb.z - R0, maxZ: vb.z + R0 }
        : { minX: vb.x - foot.w / 2 - 2, maxX: vb.x + foot.w / 2 + 2, minZ: vb.z - foot.d / 2 - 2, maxZ: vb.z + foot.d / 2 + 2 } };
    if (rTurn != null) e.X = TK.Xform({ x: vb.x, z: vb.z }, rTurn);
    const t0 = performance.now();
    e.job = CBZ.streamOwnJob(e.rect, function () {
      const shells = root.userData && root.userData.shells, n0 = shells ? shells.length : 0;
      const m = e.X ? TK.marks(root) : null;
      let built = null;
      try { built = CBZ.cityMakeBuilding(root, vb.x, vb.z, foot.w, foot.d, storeys, wall, side, opts); }
      catch (err) { if (window.console) console.warn("[metro walk-in] shell", err); built = null; }
      // out of the shell registry: metro.js would give it a second far copy
      if (shells && shells.length > n0) shells.splice(n0, shells.length - n0);
      if (!built || !built.group) return;
      built.metroWalkin = true;
      built.name = b.name || null;
      if (opts.dress && MF.shellSign) MF.shellSign(b, built, opts.dress.style);
      const dr = doorOf(P, b);
      if (dr) built.door = { x: dr.x + dr.nx * 0.6, z: dr.z + dr.nz * 0.6, nx: dr.nx, nz: dr.nz };
      if (e.X) built.frameYaw = rTurn;
      e.built = built;
      e.lot = { cx: b.x, cz: b.z, w: foot.w, d: foot.d, building: built, kind: "metro", metro: M.id, metroIndex: i, district: M.id };
      try { furnish(e, built); } catch (err) { if (window.console) console.warn("[metro walk-in] inside", err); }
      // the stair core up every storey, inside this job so it leaves with it
      // (not where the inside planned its own stair: a house's hall stair
      // lets the core's reservation go, house_plan.js furnish)
      if (storeys >= 2 && built.stairPlan && CBZ.cityStairCore) { try { CBZ.cityStairCore(e.lot); } catch (err) {} }
      if (e.X && m) { try { TK.turnAll(e.X, root, m); } catch (err) { if (window.console) console.warn("[metro walk-in] turn", err); } }
    }, "metro-walkin");
    if (!e.built) {
      if (e.job) CBZ.streamOwnFree(e.job);
      refused.add(b); stats.refused++;
      return null;
    }
    // the tile's copy of it, and that copy's colliders, step aside
    try { if (CBZ.metroCutAcquire) CBZ.metroCutAcquire(P, i, "walkin"); else MF.cutBuilding(P, i, true); } catch (err) {}
    const S = CBZ.structure;
    if (S && S.extraLots) S.extraLots.push(e.lot);
    byB.set(b, e); live.push(e);
    stats.built++; stats.byType[e.prog] = (stats.byType[e.prog] | 0) + 1;
    stats.lastMs = Math.round(performance.now() - t0); stats.maxMs = Math.max(stats.maxMs, stats.lastMs);
    e.ms = stats.lastMs;
    return e;
  }

  /* ---- and let one go ---------------------------------------------------- */
  function free(e, worldGone) {
    const k = live.indexOf(e); if (k >= 0) live.splice(k, 1);
    byB.delete(e.b);
    const S = CBZ.structure;
    if (e.lot) {
      try { if (S && S.forgetLot) S.forgetLot(e.lot); } catch (err) {}
      if (S && S.extraLots) { const j = S.extraLots.indexOf(e.lot); if (j >= 0) S.extraLots.splice(j, 1); }
      e.lot.demolished = true;
    }
    const b = e.built;
    if (b) {
      try { if (CBZ.collapse && CBZ.collapse.forget) CBZ.collapse.forget(b); } catch (err) {}
      try { if (CBZ.fitoutForget) CBZ.fitoutForget(b); } catch (err) {}
      try { if (CBZ.stairs && CBZ.stairs.removeOwner) CBZ.stairs.removeOwner(b); } catch (err) {}
      for (const dr of b.doors || []) dr.demolished = true;
      const all = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : null;
      if (all && b.doors) for (const dr of b.doors) { const j = all.indexOf(dr); if (j >= 0) all.splice(j, 1); }
    }
    if (worldGone) {
      try {
        if (CBZ.metroCutRelease) CBZ.metroCutRelease(e.P, e.i, "walkin", true);
        else if (e.P && e.P.__cut) e.P.__cut.delete(e.i);
      } catch (err) {}
      return;
    }
    try { if (e.job) CBZ.streamOwnFree(e.job); } catch (err) { if (window.console) console.warn("[metro walk-in free]", err); }
    const wasDown = isDemolished(e.P, e.i) || !!(CBZ.isBuildingDown && CBZ.isBuildingDown(e.lot, e.built));
    if (wasDown) {
      markDemolished(e.P, e.i);
    } else {
      try {
        if (CBZ.metroCutRelease) CBZ.metroCutRelease(e.P, e.i, "walkin");
        else if (CBZ.metroFabric && CBZ.metroFabric.cutBuilding) CBZ.metroFabric.cutBuilding(e.P, e.i, false);
      } catch (err) {}
    }
    stats.freed++;
  }
  WI.freeAll = function () { for (let i = live.length - 1; i >= 0; i--) free(live[i]); };

  function turnFitouts() {
    let dirty = false;
    for (const e of live) {
      if (!e.X || !e.built) continue;
      const s2 = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(e.built) : null;
      if (!s2 || !s2.live) continue;
      for (const k in s2.live) { const L = s2.live[k]; if (L && L.cols) for (const c of L.cols) if (!c._hmX) { e.X.col(c); dirty = true; } }
    }
    if (dirty && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }

  /* ---- the decision, four times a second --------------------------------- */
  function inRect(r, x, z, pad) { return x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad; }
  function footDist(b, x, z) {
    const r = turned(b);
    if (r != null) {
      const c = Math.cos(r), s = Math.sin(r), dx0 = x - b.x, dz0 = z - b.z;
      const lx = dx0 * c - dz0 * s, lz = dx0 * s + dz0 * c;
      return Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(lz) - b.d / 2));
    }
    const f = axisFoot(b) || { w: b.w, d: b.d };
    const dx = Math.max(0, Math.abs(x - b.x) - f.w / 2), dz = Math.max(0, Math.abs(z - b.z) - f.d / 2);
    return Math.hypot(dx, dz);
  }
  function tick(dt) {
    hookBuildingDown();
    const root = arenaRoot();
    if (root !== rootRef) { for (let i = live.length - 1; i >= 0; i--) free(live[i], !!rootRef); rootRef = root; }
    if (!root) return;
    if (!inCity() || !CFG.METRO_WALKIN) { if (live.length) WI.freeAll(); return; }
    turnFitouts();
    scanT -= dt;
    if (scanT > 0) return;
    scanT = SCAN;
    const Pl = CBZ.player;
    if (!Pl || !Pl.pos) return;
    const px = Pl.pos.x, pz = Pl.pos.z;
    // the ones the player has left
    for (let i = live.length - 1; i >= 0; i--) {
      const e = live[i];
      if (footDist(e.b, px, pz) > rOut() && !inRect(e.rect, px, pz, 2)) free(e);
    }
    // on foot, on the ground
    const v = Pl._vehicle;
    if (v) { pending = null; return; }
    if (Pl.pos.y > 30) return;
    let best = null, bd = DOOR_R;
    const yaw = CBZ.cam && CBZ.cam.yaw || 0;
    const lookX = px - Math.sin(yaw) * 0.7, lookZ = pz - Math.cos(yaw) * 0.7;
    for (const M of plans()) {
      eachNear(M.plan, px, pz, DOOR_R + 20, function (i, b) {
        if (byB.has(b) || refused.has(b) || isDemolished(M.plan, i)) return;
        if (CBZ.metroPromote && ((CBZ.metroPromote.has && CBZ.metroPromote.has(b)) || (CBZ.metroPromote.lotOf && CBZ.metroPromote.lotOf(b)))) return;   // already real or queued (a hit promoted it)
        const dr = doorOf(M.plan, b); if (!dr) return;
        let d = Math.hypot(px - dr.x, pz - dr.z);
        // The rear and sides of a row house can be a full block from its
        // front door. Approaching a window must replace the painted tile
        // before a strike or vault. Looking along the street costs no build.
        if (d > DOOR_NOW && Math.abs(px - b.x) <= b.w + b.d && Math.abs(pz - b.z) <= b.w + b.d) {
          const edge = footDist(b, px, pz);
          if (edge <= WINDOW_REACH && (edge <= 0.2 || footDist(b, lookX, lookZ) < edge - 0.18)) d = edge;
        }
        if (d < bd) { bd = d; best = { M: M, i: i, b: b }; }
      });
    }
    if (!best) { pending = null; return; }
    if (bd > DOOR_NOW) {
      if (!pending || pending.b !== best.b) { pending = { b: best.b, t: 0 }; return; }
      pending.t += SCAN;
      if (pending.t < DWELL) return;
    }
    pending = null;
    if (live.length >= maxLive()) {
      // room for a nearer one: the farthest goes back first
      let far = null, fd = bd + 10;
      for (const e of live) { const d = footDist(e.b, px, pz); if (d > fd && !inRect(e.rect, px, pz, 2)) { fd = d; far = e; } }
      if (!far) return;
      free(far);
    }
    build(best.M, best.i);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.8, function (dt) { try { tick(dt || 0.016); } catch (e) { if (window.console) console.warn("[metro walk-in]", e); } });

  WI.live = function () { return live.slice(); };
  WI.of = function (b) { return byB.get(b) || null; };
  WI.stats = stats;
  WI.programOf = programOf;
  // (tools and presets) make building i of plan M real now, whoever stands where
  WI.buildNow = function (M, i) {
    const b = M && M.plan && M.plan.bldgs[i]; if (!b || isDemolished(M.plan, i)) return null;
    return byB.get(b) || build(M, i);
  };
  WI.free = function (e) { if (e && live.indexOf(e) >= 0) free(e); };
  WI.audit = function () {
    return { live: live.length, max: maxLive(), tall: TALL, built: stats.built, freed: stats.freed, refused: stats.refused, lastMs: stats.lastMs, maxMs: stats.maxMs,
      byType: Object.assign({}, stats.byType),
      buildings: live.map(function (e) { return { city: e.M.id, i: e.i, type: e.b.type, kind: e.b.kind || null, prog: e.prog, storeys: e.built ? e.built.storeys : 0, face: e.face, ms: e.ms, x: Math.round(e.b.x), z: Math.round(e.b.z) }; }) };
  };
})();
