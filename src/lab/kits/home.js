/* lab kit "home": one real house with every room fitted out, photographed at eye height.

   lab.html?kit=home&style=queenanne&w=11&d=12&storeys=2&wealth=0.5&at=40,60
     name     a building's name: "Harbour Inn" is planned as an inn (city/house_plan.js useOf)
     style    a facade id (default brickhouse)      w, d, storeys   the shell
     name     the sign: "SEAVIEW INN", "MA'S BOARDING HOUSE", "DOCK ROW FLATS" plan what they name (city/house_plan.js useOf)
     wealth   0..1: poor under 0.36, rich from 0.64 (city/house_plan.js tierOf)
     at       the lot's place: every pick in the house is a hash of it, so another `at` is another house
     hour     day | night: night puts the sky out and the rooms' own light up
     plan     shack | cabin ... a hand-drawn plan is the caller's: `ownPlan` as JS (expr)
     rooms    bookroom,cellar,gym ...: the biggest rooms made these instead (CBZ.houseRooms: a mansion's, the Frontier's)
     what     mansion (id=blackthorn: its main block, city/mansion_designs.js and the Frontier's) | house | penthouse (w=27 d=27, the tower's plate: city/penthouse.js, its rooms by its own names) | storey (w=8 d=12: the
              flats of a small block's first floor, rooms flat and flat#1)

   cams  kit:<room type>[#n][:corner]   stands in that corner (0..3) of the room at 1.62 m and looks across it
         corner 4: just inside the front door, the way one comes in; 5: at the far end, looking back at it
         kit:all is not a cam; probe().data.rooms lists what there is.
   probe  rooms, draws and triangles of the fit-out by floor, ms to build, furniture seats/beds/mismatched */
CBZ.lab.kit("home", {
  about: "a whole house fitted out: shots of any room at eye height, draws and triangles of the fit-out",
  uses: ["street"],
  files: ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js",
    "src/city/furniture.js", "src/city/propuse.js", "src/systems/pushables.js", "src/city/interior_programs.js", "src/city/fitout.js", "src/city/fitout_plans.js",
    "src/city/house_plan.js", "src/city/fitout_house.js", "src/city/penthouse.js", "src/city/television.js", "src/systems/stairs.js",
    "src/core/texfree.js", "src/city/screens.js", "src/city/office_kit.js", "src/city/rec_kit.js", "src/city/mansion_rooms.js", "src/frontier/estate_rooms.js", "src/frontier/vane_rooms.js", "src/city/outskirts_kit.js", "src/city/mansions.js", "src/city/mansion_designs.js", "src/frontier/mansion_designs.js"],
  params: { style: "brickhouse", w: "11", d: "12", storeys: "2", wealth: "0.5", at: "40,60" },
  duration: 0.1,
  setup: function (W, P) {
    const THREE = window.THREE, at = String(P.at || "40,60").split(",").map(Number), w = +P.w || 11, d = +P.d || 12, st = +P.storeys || 2;
    CBZ.game = CBZ.game || {}; CBZ.game.mode = "city";
    const root = new THREE.Group(); root.name = "labHome"; W.scene.add(root);
    const list = CBZ.facadeList ? CBZ.facadeList().map(function (f) { return f.id; }) : [];
    if (P.style && !(CBZ.facadeDef && CBZ.facadeDef(P.style))) throw new Error("no facade '" + P.style + "'; known: " + list.join(", "));
    if (P.what === "mansion") {
      const M = CBZ.mansions, D = (M.city || []).concat(M.frontier || []).filter(function (q) { return q.id === P.id; })[0]; if (!D) throw new Error("no mansion '" + P.id + "'");
      const shown = M.show(D), E = shown.userData.E, b = E.blocks.main.b; W.scene.add(shown); W._home = { b: b, root: shown, pick: 0, plan: CBZ.cityHouse.furnish(b, E.rec.lot) }; at[0] = b.ox; at[1] = b.oz;
    }
    if (P.what === "penthouse" || P.what === "storey") {
      const pent = P.what === "penthouse", y = pent ? 6.4 : 3.2, b = CBZ.cityMakeBuilding(root, at[0], at[1], w, d, 3, 0xcfc4b0, 1, { facade: "office", dress: P.style === "brickhouse" ? false : { style: P.style }, stairs: pent ? false : undefined }), rooms = []; let F;
      if (pent) { if (!CBZ.cityLiftPick) CBZ.cityLiftPick = function (q) { return { f: { nx: -1, nz: 0, px: -q.w / 2, pz: 0, tx: 0, tz: 1, span: q.d }, lat: -7 }; };      // (city/elevators.js stands the tower's lift off its middle)
        const Q = CBZ.cityPenthouse.furnish(b, y); F = { P: function (v, u) { return Q.F.pt(u, v); } }; for (const n in Q.rooms) { const q = Q.rooms[n]; if (q) rooms.push({ type: n, d0: q[2], d1: q[3], t0: q[0], t1: q[1] }); } }
      else { CBZ.cityFurnishApartment(b, y, 1); F = { P: function (x, z) { return { x: x, z: z }; } }; const s = CBZ.fitoutSiteOf(b).floors[1]; s.info.vacant = false; (b._small && b._small[1] ? b._small[1].units : s.info.units || []).forEach(function (U) { rooms.push({ type: "flat", d0: U.x0, d1: U.x1, t0: U.z0, t1: U.z1 }); }); const q = b._small && b._small[1] && b._small[1].box(b._small[1].hall); if (q) rooms.push({ type: "hall", d0: q.x0, d1: q.x1, t0: q.z0, t1: q.z1 }); }
      W._home = { b: b, root: root, pick: pent ? 2 : 1, plan: { F: F, floors: [{ y: y, rooms: rooms }] } };
    }
    const lot = { cx: at[0], cz: at[1], w: w + 10, d: d + 12, wealth: +P.wealth, kind: "home", i: 1, j: 1, name: P.name };
    if (P.ownPlan) lot.ownPlan = (new Function("CBZ", "return (" + P.ownPlan + ");"))(CBZ);
    const own = W._home, backDoor = own ? null : CBZ.cityHouse.backDoor ? CBZ.cityHouse.backDoor(w, d, st, 1, at[0], at[1], null, lot) : null;
    const b = own ? own.b : CBZ.cityMakeBuilding(root, at[0], at[1], w, d, st, 0xcfc4b0, 1, { facade: "office", dress: { style: P.style }, stairs: false, house: true, backDoor: backDoor });
    lot.building = b; if (P.name) b.name = P.name; else b.home = { id: "lab", name: "Lab house", price: 1, tier: 3 };
    const plan = own ? own.plan : CBZ.cityHouse.furnish(b, lot);
    if (!plan) throw new Error("no plan for this shell");
    if (P.rooms) { const of = P.rooms.split(","), L = []; plan.floors.forEach(function (fl) { fl.rooms.forEach(function (r) { if (!/hall|landing/.test(r.type)) L.push(r); }); }); L.sort(function (a, c) { return (c.d1 - c.d0) * (c.t1 - c.t0) - (a.d1 - a.d0) * (a.t1 - a.t0); }); of.forEach(function (n, i) { if (L[i]) L[i].type = n; }); }
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    const t0 = performance.now(), live = [];
    for (let k = 0; k < plan.floors.length; k++) { const L = CBZ.fitoutBuildNow(b, own && own.pick ? own.pick : k); if (L && L.group) L.group.visible = true; live.push(L); }
    W._home = { b: b, plan: plan, root: root, live: live, ms: Math.round(performance.now() - t0) };
    root.traverse(function (o) { o.updateMatrixWorld(true); });
    /* The game's own daylight (core/lights.js KEY.day, core/gfx.js exposure), round this house: the stage's is paler, and its
       sun is aimed at the origin. Night: that sky, and the share of their own light the rooms give off (city/fitout.js FIT_LIT). */
    const night = P.hour === "night", S = night ? { si: 0.2, hi: 0.34, sky: 0x2c3c62, gnd: 0x161c2c, sun: 0x6f86c0 } : { si: 1.18, hi: 0.72, sky: 0xdcecff, gnd: 0x8b8a72, sun: 0xfff4e0 };
    W.scene.traverse(function (o) {
      if (o.isHemisphereLight) { o.intensity = S.hi; o.color.setHex(S.sky); o.groundColor.setHex(S.gnd); }
      if (o.isDirectionalLight) {
        o.intensity = S.si; o.color.setHex(S.sun); o.position.set(at[0] + 34, 62, at[1] + 30); if (o.target) { o.target.position.set(at[0], 0, at[1]); W.scene.add(o.target); o.target.updateMatrixWorld(true); }
        if (o.shadow) { const c = o.shadow.camera; c.left = c.bottom = -22; c.right = c.top = 22; c.near = 1; c.far = 160; c.updateProjectionMatrix(); o.shadow.bias = -0.00015; o.shadow.normalBias = 0.022; o.shadow.mapSize.set(2048, 2048); }
      }
    });
    if (!night) { const f = new THREE.DirectionalLight(0x8a7f68, 0.34); f.position.set(at[0] - 30, -34, at[1] - 22); f.target.position.set(at[0], 6, at[1]); W.scene.add(f, f.target); f.target.updateMatrixWorld(true); }
    CBZ.nightAmount = night ? 1 : 0;
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(at[0] + (/penthouse|storey/.test(P.what) ? 0 : b.w / 2 + 2), plan.floors[0].y, at[1]);      // (the fit-out frees a house nobody is near)
    if (CBZ.camera) { CBZ.camera.position.set(at[0], plan.floors[0].y + 1.6, at[1]); CBZ.camera.updateMatrixWorld(true); }      // (and loose chairs are not drawn 65 m from the eye: the stage's stands at the origin)
    W.scene.background = new THREE.Color(night ? 0x0b0f1a : 0xb9cfe2);
    if (CBZ.renderer) CBZ.renderer.toneMappingExposure = 1.16 * (night ? 0.7 : 0.94);
  },
  frame: function (W) { return [W._home.root]; },
  cam: function (W, spec) {
    const m = /^([a-zA-Z]+\d*)(?:#(\d+))?(?::(\d))?$/.exec(spec), H = W._home, P = H.plan, F = P.F; if (!m) return null;
    const hits = [];
    P.floors.forEach(function (fl, k) { fl.rooms.forEach(function (r) { if (r.type === m[1]) hits.push({ r: r, fl: fl, k: k }); }); });
    const q = hits[+m[2] || 0]; if (!q) return null;
    const r = q.r, c = +m[3] || 0, e = 0.42, sd = c & 1, st = c & 2;
    const d0 = r.d0 + e, d1 = r.d1 - e, t0 = r.t0 + e, t1 = r.t1 - e;
    if (c > 3) { const a = F.P(c === 4 ? r.d0 + 0.5 : r.d1 - 0.7, 0), z = F.P(c === 4 ? r.d1 : r.d0, c === 4 ? (r.t0 + r.t1) / 2 : 0), y = q.fl.y; return { pos: [H.b.ox + a.x, y + 1.62, H.b.oz + a.z], look: [H.b.ox + z.x, y + 1.15, H.b.oz + z.z], fov: 78 }; }
    const a = F.P(sd ? d1 : d0, st ? t1 : t0), z = F.P(sd ? d0 : d1, st ? t0 : t1), y = q.fl.y;
    return { pos: [H.b.ox + a.x, y + 1.62, H.b.oz + a.z], look: [H.b.ox + a.x * 0.35 + z.x * 0.65, y + 1.0, H.b.oz + a.z * 0.35 + z.z * 0.65], fov: 72 };
  },
  probe: function (W) {
    const H = W._home, P = H.plan; let draws = 0, tris = 0; const by = {};
    H.live.forEach(function (L) { if (L && L.group) L.group.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      draws++; tris += n; const k = o.material && o.material.name || o.name || "?"; by[k] = (by[k] || 0) + Math.round(n);
    }); });
    const A = CBZ.furnishAudit ? CBZ.furnishAudit() : {}, S = CBZ.fitoutStats ? CBZ.fitoutStats() : null;
    const rooms = P.floors.map(function (fl, k) { return fl.rooms.map(function (r) { return r.type + " " + (r.d1 - r.d0).toFixed(1) + "x" + (r.t1 - r.t0).toFixed(1); }); });
    const au = CBZ.fitoutAudit ? CBZ.fitoutAudit() : null;
    return { ok: !!H.live.length && !(A.mismatched) && !(au && au.errors), summary: P.tier + " " + rooms.map(function (r, k) { return k + ": " + r.join(", "); }).join(" | ") + "; " + draws + " draws, " + Math.round(tris) + " tris, " + H.ms + " ms; " + A.pieces + " pieces, " + A.seats + " seats, " + A.beds + " beds, " + A.mismatched + " mismatched" + (au && au.lastError ? " ERR " + String(au.lastError).slice(0, 300) : ""),
      data: { rooms: rooms, draws: draws, tris: tris, by: by, audit: A, stats: S } };
  },
});
