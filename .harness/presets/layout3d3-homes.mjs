/* layout3d3-homes.mjs — the third wave's homes chapter: the town homes and
   the names they are called by, the desert town's shop-front homes, its
   shacks and the trailers it never had, the street camps' shelters, coats
   and shoes in the small houses, a metro suburb's house, The Isles' hotel
   floors and motel room.

   Gang City pages first; the island pages after them (the mixed stage
   leaves the city for The Isles once, at the first island page).

   THE PLAY CHECKS ride in the views, on the after side only, BEFORE the
   view frames its camera (the stage moves the player and lifts his body
   out of the shot after the view returns): the lots and the traffic, the
   names Pinecrest's and Dry Gulch's homes took, a trailer's front door
   kicked in and walked through, a camp shelter walked into and slept in,
   the Dock Row Flats garage door forced, a metro house's door and rooms,
   the hotel and motel rented, opened with the key, walked into and slept
   in. Their results (window.__l3dChecks) ride along in the run's
   metadata.json (the mixed stage attaches them to every page's result). */
import { layout3dMixedPreset } from "./lib/layout3d-mixed-stage.mjs";

// ---- finding a town lot: go to the town so it streams in, then the lot -----
const GO = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  const lotsOf = () => CBZ.city.arena.lots || [];
  const CK = window.__l3dChecks = window.__l3dChecks || {};
  const built = async (l) => { for (let t = 0; t < 8 && !(l.building && l.building.group && l.building.ox != null); t++) { CBZ.player.pos.set(l.cx, 2, l.cz); step(45); await wait(700); } if (!(l.building && l.building.ox != null)) throw new Error("lot never built at " + Math.round(l.cx) + "," + Math.round(l.cz)); return l; };
  // the home lot on the parcel at (x, z), whatever it is called on this build
  const AT = async (x, z) => {
    CBZ.player.pos.set(x, 2, z); step(45); await wait(1200);
    let l = null, bd = 6;
    for (const q of lotsOf()) { if (!q || !q.building || q.kind !== "home") continue; const d = Math.hypot(q.cx - x, q.cz - z); if (d < bd) { bd = d; l = q; } }
    if (!l) throw new Error("no home lot at " + x + "," + z);
    return built(l);
  };
  /* DRY GULCH'S PARCELS, the same on both builds: its homes nearest one
     point (the town's four guaranteed homes left out: they were "House"
     before), and which of them are trailers (towngen.js: by the lot's own
     hash, so the before build can tell too) */
  const DG = async () => {
    CBZ.player.pos.set(5600, 2, 2540); step(60); await wait(1500);
    const ANCH = [[5660, 2581], [5682, 2581], [5704, 2493], [5704, 2581]];
    const c = lotsOf().filter((l) => l && l.building && l.kind === "home" && /^(HOMESTEAD|SHACK|Trailer)$/.test(String(l.building.name))
      && Math.hypot(l.cx - 5600, l.cz - 2540) < 260 && !ANCH.some((a) => Math.hypot(l.cx - a[0], l.cz - a[1]) < 3));
    c.sort((p, q) => Math.hypot(p.cx - 5560, p.cz - 2560) - Math.hypot(q.cx - 5560, q.cz - 2560) || p.cx - q.cx || p.cz - q.cz);
    const tr = (l) => CBZ.hash01(l.cx, l.cz, 0x7a1e) < 0.4;
    return {
      trailer: c.find(tr) || null,
      shack: c.find((l) => !tr(l) && l.building.name === "SHACK") || null,
      homestead: c.find((l) => !tr(l) && l.building.name === "HOMESTEAD") || null,
      all: c,
    };
  };
  const after = side === "after";`;
// a camera over the parcel (its lot line, the same on both builds), roof cut off at cut m
const LOTTOP = `const F = H.frame(b), fy = F.floorY(0), pw = (l.parcel && l.parcel.w) || 20, pd = (l.parcel && l.parcel.d) || 20, h = Math.max(pw, pd) * 0.78 + 3;
  return { pos: [l.cx - F.nx * h * 0.12, fy + h, l.cz - F.nz * h * 0.12], look: [l.cx, fy, l.cz], up: [F.nx, 0, F.nz], fov: 50, clipY: fy + 2.3, stand: [b.ox, fy + 0.1, b.oz], steps: 90, settleMs: 700 };`;
// from the street in front of the parcel, looking at it
const LOTFRONT = (back) => `const F = H.frame(b), gy = F.gy, pd = (l.parcel ? (Math.abs(F.nx) > 0.5 ? l.parcel.w : l.parcel.d) : 20);
  const ex = l.cx - F.nx * (pd / 2 + ${back}), ez = l.cz - F.nz * (pd / 2 + ${back});
  return { pos: [ex, gy + 1.8, ez], look: [l.cx, gy + 1.7, l.cz], fov: 60, stand: [ex, gy + 0.2, ez], steps: 90, settleMs: 700 };`;
const DGV = (which, make) => `${GO} return (async () => { const P = await DG(); const l = P.${which}; if (!l) throw new Error("no ${which} parcel in Dry Gulch"); await built(l); const b = l.building; ${make} })();`;
// the hall of a one-storey house: from inside, the coat wall by the front door
const COATCAM = `const hp = b._house;
  if (!hp || !hp.g || hp.st !== 1 || hp.kind !== "hall") throw new Error("not a one-storey hall house: " + (hp && hp.kind));
  const F = hp.F, g = hp.g, liv = hp.s > 0 ? g.hHi : g.hLo, kit = hp.s > 0 ? g.hLo : g.hHi, y = H.frame(b).floorY(0);
  const a = F.P(2.45, kit + (liv - kit) * 0.18), q = F.P(0.62, liv);
  return { pos: [b.ox + a.x, y + 1.42, b.oz + a.z], look: [b.ox + q.x, y + 0.98, b.oz + q.z], fov: 66, stand: [b.ox + a.x, y + 0.1, b.oz + a.z], steps: 90, settleMs: 900 };`;
// a street camp: its wall is the building face about a metre behind the anchor
const CAMPF = `const CAMPF = async () => { const c = (CBZ.cityCamps || [])[0]; if (!c) throw new Error("no camp");
  CBZ.player.pos.set(c.x, 2, c.z); step(60); await wait(800);
  let best = null;
  for (const l of lotsOf()) { const b = l.building; if (!b || !isFinite(b.ox)) continue;
    const hx = b.w / 2, hz = b.d / 2;
    for (const f of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const off = f[0] ? (c.x - (b.ox + f[0] * hx)) * f[0] : (c.z - (b.oz + f[1] * hz)) * f[1];
      const along = f[0] ? Math.abs(c.z - b.oz) - hz : Math.abs(c.x - b.ox) - hx;
      if (off > 0.3 && off < 2.2 && along < 0.5 && (!best || Math.abs(off - 1) < Math.abs(best.off - 1))) best = { nx: f[0], nz: f[1], off };
    } }
  if (!best) throw new Error("no wall behind the camp");
  return { c, nx: best.nx, nz: best.nz, tx: Math.abs(best.nz), tz: Math.abs(best.nx) }; };`;

/* ---- THE PLAY CHECKS (after side; each guarded, each writes CK.<name>) ---- */
const ROWS = `
  const I = CBZ.interactions, PL = CBZ.player;
  const rowsHere = (x, y, z) => { const seen = []; for (let k = 0; k < 4; k++) { PL.pos.set(x, y, z); if (PL.vy != null) PL.vy = 0; if (CBZ.cam) CBZ.cam.yaw = k * Math.PI / 2; step(12);
      let cur = null; try { cur = I.currentCand(); } catch (e) {} let rows = []; try { rows = I.rowsFor().map((r) => r.id + ":" + r.label); } catch (e) {}
      seen.push({ k, kind: cur ? cur.kind : null, title: cur ? String(I.titleOf(cur) || "") : null, rows, cand: cur }); } return seen; };
  const strip = (seen) => seen.filter((s) => s.kind).map((s) => ({ k: s.k, kind: s.kind, title: s.title, rows: s.rows }));
  const fire = (cand, id) => { if (!cand) return false; const w = I.wheelOf(cand).find((o) => o.opt && o.opt.id === id); return w ? !!I.fireOn(cand, w.opt) : false; };`;
const CHK_WORLD = `if (after && !CK.world) { try {
    const A = CBZ.city.arena, names = [];
    for (const l of A.lots) if (l && l.building) names.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz));
    const cars = (CBZ.cityCars || []).filter((c) => c && c.pos && !c.parked && !c.dead).slice(0, 60), peds = (CBZ.cityPeds || []).filter((p) => p && p.pos && !p.dead).slice(0, 80);
    const c0 = cars.map((c) => [c.pos.x, c.pos.z]), p0 = peds.map((p) => [p.pos.x, p.pos.z]);
    step(180);
    CK.world = { lots: A.lots.length, names: names.sort(), colliders: (CBZ.colliders || []).length, peds: (CBZ.cityPeds || []).length,
      carsMoved: cars.filter((c, i) => Math.hypot(c.pos.x - c0[i][0], c.pos.z - c0[i][1]) > 4).length + "/" + cars.length,
      pedsMoved: peds.filter((p, i) => Math.hypot(p.pos.x - p0[i][0], p.pos.z - p0[i][1]) > 1).length + "/" + peds.length };
  } catch (e) { CK.world = { err: String(e && e.message || e) }; } }`;
const CHK_PINECREST = `if (after) { try { CK.pinecrest = [[687, -3589], [705, -3589], [723, -3589], [723, -3671]].map((a) => { let l = null, bd = 6; for (const q of lotsOf()) { if (!q || !q.building || q.kind !== "home") continue; const d = Math.hypot(q.cx - a[0], q.cz - a[1]); if (d < bd) { bd = d; l = q; } }
    const hp = l && l.building._house; return { at: a, name: l ? l.building.name : null, plan: hp ? hp.kind : null, rooms: hp ? hp.floors.map((f) => f.rooms.map((r) => r.type).join(",")) : null }; }); } catch (e) { CK.pinecrest = { err: String(e && e.message || e) }; } }`;
const CHK_TRAILER = `if (after && !CK.trailer) { try { ${ROWS}
    const P = await DG(); const l = P.trailer; if (!l) throw new Error("no trailer");
    CK.dryGulch = P.all.map((q) => q.building.name + "@" + Math.round(q.cx) + "," + Math.round(q.cz));
    await built(l); const b = l.building, hp = b._house;
    const r = CK.trailer = { at: [Math.round(l.cx), Math.round(l.cz)], name: b.name, w: +(+b.w).toFixed(1), d: +(+b.d).toFixed(1), storeys: b.storeys, plan: hp ? hp.kind : null,
      rooms: hp ? hp.floors.map((f) => f.rooms.map((q) => q.type).join(",")) : null, dress: b.dressStyle || null };
    r.beds = (CBZ.propBeds || []).filter((q) => q && Math.abs(q.x - b.ox) < b.w / 2 && Math.abs(q.z - b.oz) < b.d / 2).length;
    const dr = (b.doors || []).find((d) => d && d._playerLock) || (b.doors || [])[0];
    if (dr) {
      const ix = dr.inx || 0, iz = dr.inz || 0, gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
      const seen = rowsHere(dr.wx - ix * 1.3, gy + 0.3, dr.wz - iz * 1.3);
      r.door = strip(seen);
      const at = seen.find((s) => s.kind === "homedoor");
      if (at) {
        r.kicked = fire(at.cand, "home-door-kick"); step(30); r.doorOpen = !!dr.open;
        PL.pos.set(dr.wx + ix * 1.6, gy + 0.3, dr.wz + iz * 1.6); if (PL.vy != null) PL.vy = 0; step(45);
        r.walkedIn = Math.abs(PL.pos.x - b.ox) < b.w / 2 && Math.abs(PL.pos.z - b.oz) < b.d / 2;
      }
    }
  } catch (e) { CK.trailer = Object.assign(CK.trailer || {}, { err: String(e && e.message || e) }); } }`;
const CHK_SHELTER = `if (after && !CK.shelter) { try { ${ROWS}
    const sh = (CBZ.city.streetProps || []).find((p) => p.type === "shelter"); if (!sh) throw new Error("no shelter");
    PL.pos.set(sh.x, 2, sh.z); step(40); await wait(400);
    const r = CK.shelter = { at: [Math.round(sh.x), Math.round(sh.z)] };
    const bed = (CBZ.propBeds || []).filter((q) => q && Math.hypot(q.x - sh.x, q.z - sh.z) < 1.6)[0];
    r.bed = !!bed;
    // walk in from each side: small steps toward the middle; the walls push back but at the door
    for (const d of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      PL.pos.set(sh.x + d[0] * 2.3, 0.4, sh.z + d[1] * 2.3); if (PL.vy != null) PL.vy = 0; step(8);
      for (let i = 0; i < 24; i++) { PL.pos.x += (sh.x - PL.pos.x) * 0.12; PL.pos.z += (sh.z - PL.pos.z) * 0.12; step(2); }
      const dIn = Math.hypot(PL.pos.x - sh.x, PL.pos.z - sh.z);
      (r.sides = r.sides || []).push({ from: d, endedAt: +dIn.toFixed(2) });
    }
    r.walkedIn = r.sides.some((s) => s.endedAt < 0.7); r.blockedSides = r.sides.filter((s) => s.endedAt > 1.2).length;
    if (bed) {
      const seen = rowsHere(bed.x, 0.4, bed.z); r.rows = strip(seen);
      const at = seen.find((s) => s.kind === "bed");
      if (at) { const w = I.wheelOf(at.cand); r.bedOptions = w.map((o) => o.opt && o.opt.id);
        const lie = w.find((o) => o.opt && /sleep|lie|bed|crash/i.test(String(o.opt.id))) || w[0];
        if (lie) { I.fireOn(at.cand, lie.opt); step(60); await wait(300); r.used = lie.opt.id; r.inBed = !!PL._propBed; }
        if (PL._propBed && CBZ.seatExit) { try { CBZ.seatExit(); } catch (e) {} step(20); } }
    }
  } catch (e) { CK.shelter = Object.assign(CK.shelter || {}, { err: String(e && e.message || e) }); } }`;
const CHK_GARAGE = `if (after && !CK.garage) { try { ${ROWS}
    const r = CK.garage = {};
    PL.pos.set(490, 2, 3095); step(90); await wait(1500);
    const lots = lotsOf().filter((l) => l && l.building && /Dock Row Flats/.test(String(l.building.name))).sort((a, b) => Math.hypot(a.cx - 490, a.cz - 3095) - Math.hypot(b.cx - 490, b.cz - 3095));
    r.lots = lots.map((l) => [Math.round(l.cx), Math.round(l.cz), l.building.storeys]);
    r.tried = [];
    for (const l of lots) {
      await built(l);
      const n = l.building.door || { nx: 0, nz: 1 };
      PL.pos.set(l.cx + n.nx * 9, 2, l.cz + n.nz * 9); step(60); await wait(600);
      const recs = CBZ.houseLot && CBZ.houseLot.movers ? CBZ.houseLot.movers().filter((q) => q.lot === l) : [];
      const rec = recs.find((q) => q.doors);
      r.tried.push({ at: [Math.round(l.cx), Math.round(l.cz)], recs: recs.length, garage: !!rec });
      if (!rec) continue;
      const seen = rowsHere(rec.gx + n.nx * 1.8, (rec.y0 || 0.2) + 0.25, rec.gz + n.nz * 1.8);
      r.seen = strip(seen);
      const at = seen.find((s) => s.kind === "housegarage");
      if (at) {
        r.offered = I.wheelOf(at.cand).map((o) => o.opt && o.opt.id);
        r.forced = fire(at.cand, "house-garage-force"); step(90);
        r.after = { open: +(rec.open || 0).toFixed(2), forced: !!rec.forced };
      }
      break;
    }
  } catch (e) { CK.garage = Object.assign(CK.garage || {}, { err: String(e && e.message || e) }); } }`;
const CHK_METRO = `if (after && !CK.metro) { try { ${ROWS}
    const b = e.built, hp = b._house;
    const r = CK.metro = { name: pick.M.name, at: [Math.round(pick.b.x), Math.round(pick.b.z)], storeys: b.storeys, plan: hp ? hp.kind : null,
      rooms: hp ? hp.floors.map((f) => f.rooms.map((q) => q.type).join(",")) : null,
      beds: (CBZ.propBeds || []).filter((q) => q && Math.hypot(q.x - (b.ox || pick.b.x), q.z - (b.oz || pick.b.z)) < 12).length };
    const dr = (b.doors || []).find((d) => d && d._playerLock) || (b.doors || [])[0];
    if (dr) { const gy = (b.group && b.group.position ? b.group.position.y : 0) || 0; r.door = strip(rowsHere(dr.wx - (dr.inx || 0) * 1.3, gy + 0.4, dr.wz - (dr.inz || 0) * 1.3)); }
  } catch (err) { CK.metro = Object.assign(CK.metro || {}, { err: String(err && err.message || err) }); } }`;
const CHK_ISLES = `if (side === "after" && !CK.isles) { const CKI = CK.isles = {}; try {
    const L = CBZ.islandLodging, P = CBZ.player, step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const inBox = (B, p) => !!(B && p.x > B.minX && p.x < B.maxX && p.z > B.minZ && p.z < B.maxZ);
    CKI.state = L.state();
    for (const use of ["hotel", "motel"]) {
      const r = CKI[use] = {};
      try {
        const A = CBZ.surv && CBZ.surv.arena;
        const room = L.rooms().find((q) => q.use === use && q.A === A) || L.rooms().find((q) => q.use === use);
        if (!room) { r.err = "no room"; continue; }
        r.floor = room.floor; r.number = room.number; r.beds = room.beds.length; r.door = !!room.door;
        if (room.door) { P.pos.set(room.door.at.x, room.door.at.y - 1.15, room.door.at.z); if (P.vy != null) P.vy = 0; step(15);
          r.noKeyOpens = CBZ.islandLodgeDoor ? !!CBZ.islandLodgeDoor() : null; }
        CBZ.game.cash = Math.max(CBZ.game.cash || 0, 5000);
        let ok = false;
        for (let t = 0; t < 30 && !ok; t++) { P.pos.set(room.front.x, room.front.y + 0.15, room.front.z); if (P.vy != null) P.vy = 0; step(20); await wait(150); ok = !!L.rent(room); }
        r.rented = ok;
        if (room.door) {
          P.pos.set(room.door.at.x, room.door.at.y - 1.15, room.door.at.z); if (P.vy != null) P.vy = 0; step(20);
          r.keyOpens = CBZ.islandLodgeDoor ? !!CBZ.islandLodgeDoor() : null; step(40); r.doorOpen = !!room.door.open;
          const i = room.door.inside; P.pos.set(i.x, i.y - 1.15, i.z); if (P.vy != null) P.vy = 0; step(30);
          r.standsInside = inBox(room.box, P.pos);
        }
        const W = room.wake; if (W) { P.pos.set(W.x, W.y + 0.1, W.z); if (P.vy != null) P.vy = 0; step(20); }
        const t0 = CBZ.dayTime ? CBZ.dayTime() : null;
        r.lie = CBZ.islandBedLie ? !!CBZ.islandBedLie() : null; step(60); await wait(300); step(20);
        r.inBed = !!P._propBed;
        r.sleep = CBZ.islandBedSleep ? !!CBZ.islandBedSleep() : null; await wait(2600);
        r.clock = t0 != null && CBZ.dayTime ? +(CBZ.dayTime() - t0).toFixed(3) : null;
        if (P._propBed && CBZ.seatExit) { try { CBZ.seatExit(); } catch (e) {} } step(30);
        try { L.checkOut(room); } catch (e) {}
      } catch (e) { r.err = String(e && e.message || e).slice(0, 300); }
    }
  } catch (e) { CKI.err = String(e && e.message || e); }
  if (CBZ.dayPhase) CBZ.dayPhase(0.42); for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); }`;

// a metro suburb's house made real: the plan's houses that stand square, nearest
// downtown first, the first one the suburb builds (the stream follows the
// camera: it is moved there and the metro queue pumped)
const METRO = (floor, street, check) => `${GO} return (async () => {
  ${check === "garage" ? CHK_GARAGE : ""}
  const HM = CBZ.metroHomes, MS = CBZ.metroStream, Ms = (CBZ.metroCities || []).filter((M) => M && M.plan && M.plan.bldgs);
  const cands = [];
  for (const M of Ms) M.plan.bldgs.forEach((b, i) => { if (!b || b.type !== "house") return; const r = +b.rot || 0; if (Math.abs(Math.sin(2 * r)) > 0.02) return; cands.push({ M, i, b, d: Math.hypot(b.x, b.z + 700) }); });
  cands.sort((p, q) => p.d - q.d);
  let e = null, pick = null;
  for (const c of cands.slice(0, 10)) {
    for (let t = 0; t < 14 && !(e && e.built); t++) {
      CBZ.player.pos.set(c.b.x + 6, 1.5, c.b.z + 6);
      if (CBZ.camera) CBZ.camera.position.set(c.b.x + 6, 4, c.b.z + 14);
      step(8); await wait(260);
      if (MS && MS.pump) { try { MS.pump(1500); } catch (err) {} }
      step(8);
      e = HM.of(c.b) || HM.buildNow(c.M, c.i);
    }
    if (e && e.built) { pick = c; break; }
  }
  if (!e || !e.built) throw new Error("no metro house was built near downtown");
  step(60);
  ${check === "metro" ? CHK_METRO : ""}
  ${street ? "return Object.assign(H.street(e.built, 14, 0), { steps: 60, settleMs: 900 });" : "return Object.assign(H.plan(e.built, " + floor + ", { tilt: 0.12 }), { steps: 60, settleMs: 900 });"}
})();`;

// ---- The Isles' hotel and motel (the islands' stage H) ----------------------
const HOTEL = `H.bld((b) => b.kind === "hotel" || b.use === "hotel")`;
const LETK = `(() => { const L = CBZ.islandLodging, b = ${HOTEL}; const r = L && L.rooms().find((q) => q.use === "hotel" && q.b === b); return r ? r.floor : 5; })()`;
const ROOMV = (use) => `const L = CBZ.islandLodging; const r = L.rooms().find((q) => q.use === "${use}"${use === "hotel" ? " && q.b === " + HOTEL : ""});
  if (!r || !r.door || !r.box) throw new Error("no let room");
  const a = r.door.at, i = r.door.inside, dx = i.x - a.x, dz = i.z - a.z, n = Math.hypot(dx, dz) || 1;
  const B = r.box, fy = (B.y0 != null ? B.y0 + 0.2 : i.y - 1.2);
  return { pos: [i.x - dx / n * 0.15, fy + 1.62, i.z - dz / n * 0.15], look: [(B.minX + B.maxX) / 2 + dx / n * 0.8, fy + 0.7, (B.minZ + B.maxZ) / 2 + dz / n * 0.8], fov: 84,
    stand: [i.x, fy + 0.1, i.z], steps: 30, settleMs: 500 };`;

export default layout3dMixedPreset({
  id: "layout3d3-homes",
  title: "Homes (third wave)",
  description: "Town homes and their names, desert homes, shacks and trailers, the street camps' shelters, coats and shoes, a metro house, The Isles' hotels and motels",
  subjects: [
    { id: "town-names", kind: "layout",
      label: "Pinecrest, the ski village: three of its first houses, upstairs, roofs off",
      focus: "BEFORE: the houses a town is sure to have were all called House and built as family houses, even in a village whose homes are chalets and a bunk lodge. AFTER: they take the town's own names; the ones that are bunk lodges are built as one: bunk rooms and a washroom.",
      view: `${GO} return (async () => { ${CHK_WORLD}
        const l = await AT(705, -3589); for (const a of [[687, -3589], [723, -3589]]) { try { await AT(a[0], a[1]); } catch (e) {} }
        ${CHK_PINECREST}
        const b = l.building, cy = H.frame(b).floorY(1) + 2.3;
        return { pos: [705, cy + 35, -3589 + 0.5], look: [705, cy, -3589], up: [0, 0, -1], fov: 55, clipY: cy, stand: [705, 1, -3589], steps: 60, settleMs: 1200 }; })();` },
    { id: "desert-front", kind: "fake3d",
      label: "Dry Gulch: a homestead from the street",
      focus: "BEFORE: every home in the desert town was built as a shop: plate-glass shop windows and a glass shop door under a brown fascia. AFTER: a house front, with windows and a front door.",
      view: DGV("homestead", LOTFRONT(4)) },
    { id: "shack", kind: "layout",
      label: "Dry Gulch: a shack, from above with its roof off",
      focus: "BEFORE: a shack was a ten-metre house with a hall, a living room, a kitchen, two bedrooms and a bathroom. AFTER: a one-room shack on its lot: the bed, the kitchen run, a table.",
      view: DGV("shack", LOTTOP) },
    { id: "trailer", kind: "layout",
      label: "Dry Gulch: a trailer home from the street",
      focus: "BEFORE: there was no trailer home anywhere in the game (this lot held a house with a shop window). AFTER: a double-wide on its lot: skirting round its base, siding with a stripe, small windows under awnings, a low roof, a deck with steps at the door, propane by the end wall.",
      view: DGV("trailer", LOTFRONT(5)) },
    { id: "trailer-inside", kind: "play",
      label: "The same trailer, from above with its roof off",
      focus: "CHECKED IN PLAY: its front door is locked like any house's (try it, kick it in, or use its key), and inside it is a home: a hall from the door, the living room and the kitchen, two bedrooms and the bathroom, beds you sleep in.",
      view: DGV("trailer", LOTTOP) },
    { id: "camp", kind: "fake3d",
      label: "A street camp in the projects",
      focus: "BEFORE: the camp's homes were ridge tents a metre high, each a solid block: nobody could get into one. AFTER: its home is a cabin tent a man stands up in, on a steel frame, its door open to the street.",
      view: `${GO} ${CAMPF} return (async () => { ${CHK_TRAILER}
        const C = await CAMPF(), c = C.c;
        return { pos: [c.x + C.nx * 7.5 - C.tx * 1.2, 1.7, c.z + C.nz * 7.5 - C.tz * 1.2], look: [c.x - C.tx * 1.2, 0.95, c.z - C.tz * 1.2], fov: 62, stand: [c.x + C.nx * 7, 0.3, c.z + C.nz * 7], steps: 30, settleMs: 500 }; })();` },
    { id: "camp-inside", kind: "play",
      label: "Inside the camp's shelter, from its door",
      focus: "CHECKED IN PLAY: you walk in through the door (its walls stop you everywhere else) and lie down on the mattress to sleep; a crate for a table with a lantern on it, a chair, a holdall, water.",
      view: `${GO} ${CAMPF} return (async () => { const C = await CAMPF(), c = C.c;
        return { pos: [c.x - C.tx * 2.5 + C.nx * 1.75, 1.5, c.z - C.tz * 2.5 + C.nz * 1.75], look: [c.x - C.tx * 2.5 - C.nx * 1.2, 0.45, c.z - C.tz * 2.5 - C.nz * 1.2], fov: 80, stand: [c.x + C.nx * 4, 0.3, c.z + C.nz * 4], steps: 30, settleMs: 500 }; })();` },
    { id: "coats", kind: "fake3d",
      label: "The hall of a one-storey house, by the front door",
      focus: "BEFORE: the coats on the hook rail were two blocks of colour against the wall, and the shoes two bricks each. AFTER: coats hung by their loops from pegs (shoulders, sleeves, a collar, buttons, pockets) and real pairs of shoes and boots.",
      view: `${GO} return (async () => { ${CHK_SHELTER}
        const P = await DG(); const l = P.homestead; if (!l) throw new Error("no homestead parcel"); await built(l); const b = l.building;
        for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30); ${COATCAM} })();` },
    { id: "metro-house", kind: "play",
      label: "A metro suburb's house, from its street",
      focus: "CHECKED IN PLAY (it had never been photographed): the suburb's house is made real as you walk up its street: its own front, the garage wing, the yard and the drive.",
      view: METRO(0, true, "garage") },
    { id: "metro-ground", kind: "play",
      label: "The same suburb house, downstairs, roof off",
      focus: "CHECKED IN PLAY: inside it is the town house plan: a hall from the front door with the stair, the living room and the kitchen, the rooms at the back.",
      view: METRO(0, false) },
    { id: "metro-upstairs", kind: "play",
      label: "The same suburb house, upstairs, roof off",
      focus: "CHECKED IN PLAY: the bedrooms and the bathroom off the landing, each behind its door; clothes on hangers in the closets.",
      view: METRO(1, false, "metro") },
    { id: "hotel-floor", mode: "archipelago", kind: "layout",
      label: "The Isles: the hotel, the floor of the room you rent",
      focus: "BEFORE: the floor was an empty office floor with one room boxed into a corner. AFTER: a hotel floor: a corridor round the lifts, ten rooms each behind its numbered door, the lift lobby at the front; the room you rent is one of them.",
      view: `const b = ${HOTEL}; const k = ${LETK}; return Object.assign(H.plan(b, k, { tilt: 0.12 }), { steps: 30, settleMs: 500 });` },
    { id: "hotel-lift", mode: "archipelago", kind: "layout",
      label: "The Isles: the hotel corridor on your floor, from the lift lobby",
      focus: "BEFORE: an empty office floor under office light panels, a white box in the far corner. AFTER: the corridor round the lift with the numbered room doors along it, a runner and its own lights.",
      view: `const b = ${HOTEL}; const k = ${LETK}; return Object.assign(H.eye(b, 2.7, 4.3, 14.5, 4.7, { floor: k, fov: 72, aim: 1.2 }), { steps: 30, settleMs: 500 });` },
    { id: "hotel-room", mode: "archipelago", kind: "layout",
      label: "The Isles: the hotel room you rent, from its door",
      focus: "BEFORE: two partitions in the corner of an empty floor. AFTER: a room of its own: the shower room by the door, the bed with its head on the wall, a nightstand and lamp, the TV across from it, a luggage rack, a chair at the window.",
      view: ROOMV("hotel") },
    { id: "hotel-first", mode: "archipelago", kind: "layout",
      label: "The Isles: the hotel's first floor",
      focus: "BEFORE: the first two floors of the hotel were offices: desks along the windows. AFTER: they are hotel floors like the rest.",
      view: `const b = ${HOTEL}; return Object.assign(H.plan(b, 1, { tilt: 0.12 }), { steps: 30, settleMs: 500 });` },
    { id: "motel-room", mode: "archipelago", kind: "play",
      label: "The Isles: the motel room you rent",
      focus: "CHECKED IN PLAY: every island's motel is the motel built as one (rooms off a gallery): you rent at the office, the key opens your room's door, and you sleep in its bed.",
      view: `const CK = window.__l3dChecks = window.__l3dChecks || {}; return (async () => { ${CHK_ISLES} ${ROOMV("motel")} })();` },
  ],
});
