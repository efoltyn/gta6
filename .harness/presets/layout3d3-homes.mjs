/* layout3d3-homes.mjs — the third wave's homes chapter: the town homes and
   the names they are called by, the desert town's shop-front homes, its
   shacks and the trailers it never had, the street camps' shelters, coats
   and shoes in the small houses, a metro suburb's house, The Isles' hotel
   floors and motel room.

   Gang City pages first; the island pages after them (the mixed stage
   leaves the city for The Isles once, at the first island page, so this
   preset boots on its own in a batch: layout3dMixedPreset isolateBatch).

   THE PLAY CHECKS ride in their own pages' views, BEFORE the view frames
   its camera (the stage moves the player and lifts his body out of the
   shot after the view returns): the lots and the traffic and the names
   Pinecrest's homes took (first page), a trailer's front door kicked in
   and walked through, a camp shelter walked into and slept in, the Dock
   Row Flats garage door forced, a metro house made real and its door and
   rooms read, the hotel and motel rented, opened with the key, walked into
   and slept in. All on the after side, but the garage door's, which runs
   on both (the garage code is the same on both trees). What a check found
   goes three ways, so whichever shared stage the merge keeps carries it
   into the run's metadata.json: window.__l3dChecks (the mixed stage
   attaches it to every page's result), window.__l3dData and view.data (the
   page's own numbers) and view.note (a line the page prints). A check that
   breaks the law (a door kicked in, a garage forced) clears the wanted
   level after it, and one that sleeps puts the clock back to the stage's
   noon, so the pages after it are shot in the same world. */
import { layout3dMixedPreset } from "./lib/layout3d-mixed-stage.mjs";

// ---- finding a town lot: go to the town so it streams in, then the lot -----
const GO = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  const lotsOf = () => CBZ.city.arena.lots || [];
  const CK = window.__l3dChecks = window.__l3dChecks || {};
  const built = async (l) => { for (let t = 0; t < 8 && !(l.building && l.building.group && l.building.ox != null); t++) { CBZ.player.pos.set(l.cx, 2, l.cz); step(45); await wait(700); } if (!(l.building && l.building.ox != null)) throw new Error("lot never built at " + Math.round(l.cx) + "," + Math.round(l.cz)); return l; };
  // the home lot on the parcel at (x, z), whatever it is called on this build
  // (a tree whose towns another lane re-planned has no parcel there: the
  // nearest home of the town that matches re, else the nearest home, within
  // 220 m; the page then centres on the lot it found)
  const AT = async (x, z, re) => {
    CBZ.player.pos.set(x, 2, z); step(45); await wait(1200);
    let l = null, bd = 6;
    for (const q of lotsOf()) { if (!q || !q.building || q.kind !== "home") continue; const d = Math.hypot(q.cx - x, q.cz - z); if (d < bd) { bd = d; l = q; } }
    for (const pass of re ? [re, null] : [null]) {
      if (l) break;
      bd = 220;
      for (const q of lotsOf()) { if (!q || !q.building || q.kind !== "home" || (pass && !pass.test(String(q.building.name)))) continue; const d = Math.hypot(q.cx - x, q.cz - z); if (d < bd) { bd = d; l = q; } }
    }
    if (!l) throw new Error("no home lot near " + x + "," + z);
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
  const after = side === "after";
  // what a play page found: its numbers (view.data, window.__l3dData) and a
  // line it prints (view.note), on whichever stage the merge keeps
  const say = (v, data, note) => { window.__l3dData = data || null; return Object.assign(v, data ? { data: data } : {}, note ? { note: note } : {}); };
  // a check that broke the law leaves no police behind it for the next page
  const lawful = () => { try { if (CBZ.cityWantedReset) CBZ.cityWantedReset(); } catch (e) {} };
  const yes = (v) => v ? "yes" : "no";`;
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
// every home Pinecrest has (its lots carry the town's name): what it is
// called, and the plan of those built so far
const CHK_PINECREST = `if (after) { try { CK.pinecrest = lotsOf().filter((q) => q && q.building && q.kind === "home" && q.town === "Pinecrest")
    .sort((p, q) => Math.hypot(p.cx - 705, p.cz + 3589) - Math.hypot(q.cx - 705, q.cz + 3589)).map((l) => {
    const hp = l.building._house; return { at: [Math.round(l.cx), Math.round(l.cz)], name: l.building.name || null, plan: hp ? hp.kind : null, rooms: hp ? hp.floors.map((f) => f.rooms.map((r) => r.type).join(",")) : null }; }); } catch (e) { CK.pinecrest = { err: String(e && e.message || e) }; } }`;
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
      // (the card in front may be something else in reach: the locked door is
      // still a candidate, found by its own target, realestate.js _lockTgt)
      let at = seen.find((s) => s.kind === "homedoor") || null;
      if (!at && dr._lockTgt && I.candidateFor) { const cd = I.candidateFor(dr._lockTgt); if (cd) at = { cand: cd }; }
      if (at) {
        r.offered = I.wheelOf(at.cand).map((o) => String(o.label || (o.opt && o.opt.id) || ""));
        r.kicked = fire(at.cand, "home-door-kick"); step(30); r.doorOpen = !!dr.open;
        lawful();
        PL.pos.set(dr.wx + ix * 1.6, gy + 0.3, dr.wz + iz * 1.6); if (PL.vy != null) PL.vy = 0; step(45);
        r.walkedIn = Math.abs(PL.pos.x - b.ox) < b.w / 2 && Math.abs(PL.pos.z - b.oz) < b.d / 2;
      }
    }
  } catch (e) { CK.trailer = Object.assign(CK.trailer || {}, { err: String(e && e.message || e) }); } }`;
const NOTE_TRAILER = `(() => { const r = CK.trailer; if (!r) return null; if (r.err && !r.door) return "Check failed: " + r.err;
    return "At its front door: " + (r.offered && r.offered.length ? r.offered.join(", ") : "nothing offered") + ". Kicked in: " + yes(r.kicked) + "; walked in: " + yes(r.walkedIn) + ".\\n"
      + "Inside: " + (r.rooms ? r.rooms.join(" / ") : "no plan") + "; beds: " + (r.beds | 0) + "."; })()`;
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
  } catch (e) { CK.shelter = Object.assign(CK.shelter || {}, { err: String(e && e.message || e) }); }
  // a night slept: the clock back to the stage's noon for the pages after
  if (CBZ.dayPhase) CBZ.dayPhase(0.42); step(10); }`;
const NOTE_SHELTER = `(() => { const r = CK.shelter; if (!r) return null; if (r.err && !r.sides) return "Check failed: " + r.err;
    return "Walked at it from four sides: in through the door " + yes(r.walkedIn) + ", stopped by its walls on " + (r.blockedSides | 0) + " sides.\\n"
      + "Its mattress offers: " + (r.bedOptions ? r.bedOptions.join(", ") : "nothing") + "; lay down in it: " + yes(r.inBed) + "."; })()`;
/* THE DOCK ROW FLATS GARAGE DOOR, forced in play (its own page, BOTH sides:
   the garage is city/house_yard.js's on both trees). The second wave's probe
   never saw "Force" offered here; it sampled from inside the house. Here the
   player stands on the drive in front of the door, the way you would walk up
   to it: the garage is a moving part of the house's lot (CBZ.houseLot.movers:
   rec.lot is the town lot, rec.gx/gz a point 0.6 m out from the door, rec.nx/nz
   the lot's normal OUT toward the street, so the drive runs that way). The
   door is read through the game's own rows, forced through its own row, the
   sim stepped while it rolls up, and the camera stands on the drive. */
const GARAGE = `${GO} return (async () => { ${ROWS}
  const r = CK.garage = {};
  PL.pos.set(490, 2, 3095); step(90); await wait(1500);
  const lots = lotsOf().filter((l) => l && l.building && /Dock Row Flats/.test(String(l.building.name)))
    .sort((a, b) => Math.hypot(a.cx - 490, a.cz - 3095) - Math.hypot(b.cx - 490, b.cz - 3095));
  r.lots = lots.map((l) => [Math.round(l.cx), Math.round(l.cz), l.building.storeys]);
  if (!lots.length) throw new Error("no Dock Row Flats near 490,3095");
  let rec = null, lot = null;
  r.tried = [];
  for (const l of lots) {
    await built(l);
    for (let t = 0; t < 3 && !rec; t++) {
      if (t) { PL.pos.set(l.cx, 2, l.cz); step(30); await wait(400); }
      rec = (CBZ.houseLot && CBZ.houseLot.movers ? CBZ.houseLot.movers() : []).find((q) => q && q.lot === l && q.doors && q.doors.length && q.gx != null) || null;
    }
    r.tried.push({ at: [Math.round(l.cx), Math.round(l.cz)], garage: !!rec });
    if (rec) { lot = l; break; }
  }
  if (!rec) throw new Error("no garage on a Dock Row Flats lot (" + JSON.stringify(r.tried) + ")");
  const nx = rec.nx, nz = rec.nz, tx = -nz, tz = nx, gy = rec.y0 || 0;
  // the door's middle (a double garage hangs two doors)
  let dx = 0, dz = 0; for (const d of rec.doors) { dx += d.x; dz += d.z; } dx /= rec.doors.length; dz /= rec.doors.length;
  r.at = [Math.round(dx), Math.round(dz)]; r.doors = rec.doors.length; r.open0 = +(rec.open || 0).toFixed(2);
  // on the drive, a stride out from the door, facing it
  const seen = rowsHere(rec.gx + nx * 1.2, gy + 0.3, rec.gz + nz * 1.2);
  r.seen = strip(seen);
  let cand = (seen.find((s) => s.kind === "housegarage") || {}).cand || null;
  // (the card may be showing the car on the drive or the gate: the door is
  // still a candidate in reach, found by its own target)
  if (!cand && rec._garTgt && I.candidateFor) { try { cand = I.candidateFor(rec._garTgt); } catch (e) { cand = null; } }
  r.found = !!cand;
  if (cand) {
    const W = I.wheelOf(cand);
    r.title = String(I.titleOf(cand) || "");
    r.offered = W.map((o) => String(o.label || (o.opt && o.opt.id) || ""));
    r.forceOffered = W.some((o) => o.opt && o.opt.id === "house-garage-force");
    r.forced = fire(cand, "house-garage-force");
    r.stars = CBZ.cityStars ? CBZ.cityStars() : null;
    step(75);                                    // it rolls up in 1.6 s
    r.open = +(rec.open || 0).toFixed(2); r.isForced = !!rec.forced;
    lawful();
  }
  // the camera on the drive, a little off its middle, high enough to see the
  // door over a car parked nose to it (the resident's: house_yard.js stand)
  const off = ((rec.gx - rec.cx) * tx + (rec.gz - rec.cz) * tz) >= 0 ? 1 : -1;
  const cx = dx + nx * 9 + tx * off * 1.6, cz = dz + nz * 9 + tz * off * 1.6;
  const v = { pos: [cx, gy + 3.0, cz], look: [dx + nx * 0.2, gy + 1.1, dz + nz * 0.2], fov: 58,
    stand: [dx + nx * 6.5 + tx * off * 1.6, gy + 0.3, dz + nz * 6.5 + tz * off * 1.6], steps: 30, settleMs: 500 };
  // the check is the page: a door that was not offered or did not open
  // fails it, with what was found (the numbers stay in the run either way)
  window.__l3dData = r;
  if (!cand) throw new Error("no garage door card in reach on its drive (seen: " + (r.seen.map((s) => s.kind).join(", ") || "nothing") + ")");
  if (!r.forced || !(r.open > 0.9)) throw new Error("forcing the garage door did not open it (" + JSON.stringify({ offered: r.offered, forced: r.forced, open: r.open }) + ")");
  return say(v, r, "At the garage door: " + r.offered.join(", ") + ". Forced: yes; the door rolled up (" + Math.round(r.open * 100) + "% open).");
})();`;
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

const NOTE_METRO = `(() => { const r = CK.metro; if (!r) return null; if (r.err && !r.rooms) return "Check failed: " + r.err;
    return "Its front door: " + ((r.door || []).map((s) => s.title || s.kind).filter(Boolean).join(", ") || "no card") + ". Plan: " + (r.plan || "none") + " (" + (r.rooms ? r.rooms.join(" / ") : "") + "); beds: " + (r.beds | 0) + "."; })()`;

/* A METRO SUBURB'S HOUSE MADE REAL (city/house_metro.js: the suburb builds
   the house you walk up to; HM.buildNow is its own tools hook). The plan's
   houses that stand square, nearest downtown first, the countryside's last.
   The suburb turns many down for good (a front yard under 2.6 m, ground off
   the pad, no lot to read): on the old tree's survey every house near
   downtown was turned down and the view gave up, so a house is dropped the
   moment its street is drawn and it is still not a house, and one whose lot
   the suburb's ground has already refused is skipped without going there.
   (lotLocal is asked only once that ground exists: before it, its answer
   would be kept without the lawn test.) The stream follows the camera, so
   the camera is moved there and the metro queue pumped. The first metro page
   keeps its pick; the others find the same house again. */
const METRO = (floor, street, check) => `${GO} return (async () => {
  const HM = CBZ.metroHomes, MS = CBZ.metroStream, MF = CBZ.metroFabric;
  if (!HM || !HM.buildNow || !HM.of) throw new Error("this build has no metro houses to make real");
  let pick = window.__l3dMetroPick || null, e = pick ? HM.of(pick.b) : null;
  if (!(e && e.built)) {
    const cands = [];
    // (a house with an upstairs first: the third page is its upper floor)
    const add = (M, k) => M.plan.bldgs.forEach((b, i) => { if (!b || b.type !== "house") return; const r = +b.rot || 0; if (Math.abs(Math.sin(2 * r)) > 0.02) return; cands.push({ M, i, b, d: Math.hypot(b.x, b.z + 700) + k + ((+b.st || 1) >= 2 ? 0 : 5000) }); });
    for (const M of CBZ.metroCities || []) if (M && M.plan && M.plan.bldgs) add(M, 0);
    const MC = CBZ.metroCountryside; if (MC && MC.plan && MC.plan.bldgs) add(MC, 1e6);
    cands.sort((p, q) => p.d - q.d);
    const D = CK.metroSearch = { houses: cands.length, tried: 0, turnedDown: 0, skipped: 0 };
    const t0 = Date.now();
    e = null; pick = null;
    for (const c of cands) {
      if (D.tried >= 40 || Date.now() - t0 > 150000) break;
      const S = c.M.ground && c.M.ground.solve;
      if (S && S.kindAt && HM.lotLocal && !HM.lotLocal(c.M, c.i)) { D.skipped++; continue; }
      D.tried++;
      let got = null;
      for (let t = 0; t < 14 && !(got && got.built); t++) {
        CBZ.player.pos.set(c.b.x + 6, 1.5, c.b.z + 6);
        if (CBZ.camera) CBZ.camera.position.set(c.b.x + 6, 4, c.b.z + 14);
        step(8); await wait(260);
        if (MS && MS.pump) { try { MS.pump(1500); } catch (err) {} }
        step(8);
        got = HM.of(c.b) || HM.buildNow(c.M, c.i);
        const tile = MF && MF.tileOfBuilding ? MF.tileOfBuilding(c.M.plan, c.i) : null;
        if (!(got && got.built) && tile && tile.built) { D.turnedDown++; break; }
      }
      if (got && got.built) { e = got; pick = c; break; }
    }
    D.secs = Math.round((Date.now() - t0) / 1000);
    if (!(e && e.built)) throw new Error("no metro house was made real: " + JSON.stringify(D));
    window.__l3dMetroPick = pick;
    D.picked = { city: pick.M.name, at: [Math.round(pick.b.x), Math.round(pick.b.z)] };
  }
  step(60);
  ${check === "metro" ? CHK_METRO : ""}
  if (${floor | 0} >= (e.built.storeys | 0)) throw new Error("the house made real has no floor ${floor | 0} (" + e.built.storeys + " storeys)");
  const v = ${street ? "Object.assign(H.street(e.built, 14, 0), { steps: 60, settleMs: 900 })" : "Object.assign(H.plan(e.built, " + floor + ", { tilt: 0.12 }), { steps: 60, settleMs: 900 })"};
  const where = "A house in " + pick.M.name + " at " + Math.round(pick.b.x) + ", " + Math.round(pick.b.z) + ", made real by the suburb (" + e.built.storeys + " storeys).";
  const extra = ${check === "metro" ? NOTE_METRO : "null"};
  return say(v, { metro: CK.metro || null, search: CK.metroSearch || null }, where + (extra ? "\\n" + extra : ""));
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
        const l = await AT(705, -3589, after ? /Bunk Lodge/ : null);
        for (const a of [[-18, 0], [18, 0]]) { try { await AT(l.cx + a[0], l.cz + a[1]); } catch (e) {} }
        ${CHK_PINECREST}
        const b = l.building, cy = H.frame(b).floorY(1) + 2.3;
        const v = { pos: [l.cx, cy + 35, l.cz + 0.5], look: [l.cx, cy, l.cz], up: [0, 0, -1], fov: 55, clipY: cy, stand: [l.cx, 1, l.cz], steps: 60, settleMs: 1200 };
        const pc = Array.isArray(CK.pinecrest) && CK.pinecrest.length ? CK.pinecrest : null;
        return pc ? say(v, { pinecrest: pc, world: CK.world || null }, "Pinecrest's homes, nearest first: " + pc.slice(0, 6).map((q) => (q.name || "?") + (q.plan ? " (" + q.plan + ")" : "")).join(", ") + ".") : v; })();` },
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
      focus: "CHECKED IN PLAY (after side): its front door is locked like any house's (try it, kick it in, or use its key), and inside it is a home: a hall from the door, the living room and the kitchen, two bedrooms and the bathroom, beds you sleep in. BEFORE: this lot held a house with a shop window.",
      view: `${GO} return (async () => { ${CHK_TRAILER}
        const P = await DG(); const l = P.trailer; if (!l) throw new Error("no trailer parcel in Dry Gulch"); await built(l); const b = l.building;
        const v = (() => { ${LOTTOP} })();
        return CK.trailer ? say(v, CK.trailer, ${NOTE_TRAILER}) : v; })();` },
    { id: "camp", kind: "fake3d",
      label: "A street camp in the projects",
      focus: "BEFORE: the camp's homes were ridge tents a metre high, each a solid block: nobody could get into one. AFTER: its home is a cabin tent a man stands up in, on a steel frame, its door open to the street.",
      view: `${GO} ${CAMPF} return (async () => { const C = await CAMPF(), c = C.c;
        return { pos: [c.x + C.nx * 7.5 - C.tx * 1.2, 1.7, c.z + C.nz * 7.5 - C.tz * 1.2], look: [c.x - C.tx * 1.2, 0.95, c.z - C.tz * 1.2], fov: 62, stand: [c.x + C.nx * 7, 0.3, c.z + C.nz * 7], steps: 30, settleMs: 500 }; })();` },
    { id: "camp-inside", kind: "play",
      label: "Inside the camp's shelter, from its door",
      focus: "CHECKED IN PLAY (after side): you walk in through the door (its walls stop you everywhere else) and lie down on the mattress to sleep; a crate for a table with a lantern on it, a chair, a holdall, water. BEFORE: a ridge tent stood here, a solid block.",
      view: `${GO} ${CAMPF} return (async () => { ${CHK_SHELTER}
        const C = await CAMPF(), c = C.c;
        const v = { pos: [c.x - C.tx * 2.5 + C.nx * 1.75, 1.5, c.z - C.tz * 2.5 + C.nz * 1.75], look: [c.x - C.tx * 2.5 - C.nx * 1.2, 0.45, c.z - C.tz * 2.5 - C.nz * 1.2], fov: 80, stand: [c.x + C.nx * 4, 0.3, c.z + C.nz * 4], steps: 30, settleMs: 500 };
        return CK.shelter ? say(v, CK.shelter, ${NOTE_SHELTER}) : v; })();` },
    { id: "coats", kind: "fake3d",
      label: "The hall of a one-storey house, by the front door",
      focus: "BEFORE: the coats on the hook rail were two blocks of colour against the wall, and the shoes two bricks each. AFTER: coats hung by their loops from pegs (shoulders, sleeves, a collar, buttons, pockets) and real pairs of shoes and boots.",
      view: `${GO} return (async () => {
        const P = await DG(); const l = P.homestead; if (!l) throw new Error("no homestead parcel"); await built(l); const b = l.building;
        for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30); ${COATCAM} })();` },
    { id: "dockrow-garage", kind: "play",
      label: "Dock Row Flats: the garage door, forced from the drive",
      focus: "CHECKED IN PLAY, on both sides: the second wave's check never saw the garage door offered here. Standing on the drive at the door, the game offers \"Force the garage door\"; forcing it rolls the door up and opens the garage. (The garage is the same code on both trees: this page is the check, not a change.)",
      view: GARAGE },
    { id: "metro-house", kind: "play",
      label: "A metro suburb's house, from its street",
      focus: "CHECKED IN PLAY (it had never been photographed): the suburb's house is made real as you walk up its street: its own front, the garage wing, the yard and the drive.",
      view: METRO(0, true) },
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
      view: `const CK = window.__l3dChecks = window.__l3dChecks || {}; return (async () => { ${CHK_ISLES}
        const v = (() => { ${ROOMV("motel")} })();
        const I = CK.isles || {}, yes = (q) => q ? "yes" : "no";
        const line = (k, r) => !r ? "" : r.err ? k + ": failed (" + r.err + ")" : k + " room " + r.number + ": rented " + yes(r.rented) + "; its door opens without the key " + yes(r.noKeyOpens) + ", with it " + yes(r.keyOpens) + "; walked in " + yes(r.standsInside) + "; in bed " + yes(r.inBed) + "; slept " + yes(r.sleep) + ".";
        if (side === "after") { window.__l3dData = I; v.data = I; v.note = [line("Hotel", I.hotel), line("Motel", I.motel)].filter(Boolean).join("\\n") || null; }
        return v; })();` },
  ],
});
