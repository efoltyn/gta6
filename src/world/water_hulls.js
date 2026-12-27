/* ============================================================
   src/world/water_hulls.js — THE MARINE HULL REGISTRY + the fleet.

   THE PROBLEM THIS FILE EXISTS TO KILL
   ------------------------------------------------------------
   There was exactly ONE boat hull in this game: makeBoat() (city/playercars.js
   :1409), a 6.2m runabout. And inferStyle() mapped
   /boat|speedboat|jetmax|yacht|dinghy/i ALL onto that same mesh — so a "Yacht"
   and a "Dinghy" were name-regex ALIASES of a runabout, not boats. That is a
   stat fiction with a hull attached to the wrong thing (CLAUDE.md's BLOCK LAW
   bans the flavour where the hull is missing entirely; this was the flavour
   where the hull is a lie).

   THE BLOCK (one line to adopt, degrade-safe, zero ceremony)
   ------------------------------------------------------------
     CBZ.marineHulls.register(key, {label, marque, model, build, hull, feel,
                                    price, deck})
     CBZ.marineHulls.get(key)        -> record | null
     CBZ.marineHulls.buildable(key)  -> true iff the record owns a build()
     CBZ.marineHulls.build(key)      -> THREE.Group (a fresh visual)
     CBZ.marineHulls.feel(key)       -> the _playerCarFeel record (marine:true)
     CBZ.marineHulls.spec(key)       -> the frozen physics record (car._hullSpec)
     CBZ.marineHulls.styleFor(name, model) -> key | null   <-- REPLACES the
                                     name-regex aliasing in inferStyle()
     CBZ.marineHulls.keys() / .list()
     CBZ.isMarineHull(car)           -> the ONE "is this a boat" predicate
     CBZ.marineHullAudit()           -> ratchet: remaining name-regex resolvers

   CONSUMERS MIGRATED IN THIS SAME CHANGE (the BLOCK LAW's >= 3):
     1. city/playercars.js inferStyle()  — styleFor() runs BEFORE the regex.
     2. city/playercars.js makeProcedural() — builds registered hulls.
     3. city/playercars.js FEEL lookup   — falls back to marineHulls.feel().
     4. world/water_buoyancy.js          — reads car._hullSpec for len/beam/
                                           ride/plane/wave-gain, and its private
                                           isMarine() now calls CBZ.isMarineHull.
     5. world/water_helm.js              — the whole physics model is the spec.
     6. the ECONOMY — three new hulls pushed onto cityEcon.SPECIAL_VEHICLES, so
        they are buyable/garageable/net-worth-bearing with zero new save code.

   THE FLEET (research numbers, not vibes — 1 kn = 0.514444 m/s)
     dinghy   Calanque Tender 15   4.5m  2.0m  0.4m draft   0.7t   35kn
     boat     Speedboat (EXISTING) 6.2m  2.1m  0.5m draft   1.6t   45kn
     cruiser  Bellamar Corsa 46   14.0m  4.2m  1.1m draft  16.0t   32kn
     yacht    Nordholm Aurelia 112 34.0m 7.6m  2.2m draft 260.0t   16kn  <-- SLOW
     sup      Paddleboard          3.35m 0.81m 0.05m draft  12kg    4kn  (2026-09-27)
     diveboat Reefline 40 Dive    12.0m 4.0m  0.85m draft  11.0t   24kn  (2026-09-27)
     freighter Coastal Freighter 140.0m 22.0m 8.0m draft 14000t   16kn  SCENERY: not
                                                     sold, not berthed (list() skips it)

   ART RULES OBSERVED
   - Every surface routes through playercars.js's OWN material helpers
     (CBZ.cityCarKit: roleMat/sharedMat/glassMat/chromeMat, all on carfx's
     vehicleMat) so the whole fleet uplifts together. There is a self-contained
     fallback kit here ONLY so this file cannot break if that export is absent.
   - Nav lights copy makeBoat()'s EXACT colour/emissive constraints (port red
     r<0.78, starboard green b<0.6 and body b-r<0.045) — those numbers keep the
     lamps outside three separate detector contracts. Do not "clean them up".
   - Every hull's meshes live in a NESTED group, and this file merges them by
     material itself. That is deliberate: city/vehicles.js's buildUnifiedCar
     runs sealSeams() + addInteriorShell() on any style whose name doesn't match
     /motorcycle|helicopter|boat/, and an interior shell inside a 34m yacht
     would be a 6x3x26m black box sitting in the middle of the sun deck. Both
     of those passes only look at root.children, so one level of nesting is the
     whole fix — and doing our own merge keeps the draw-call budget.
   - Determinism: the fleet is fully AUTHORED. No Math.random, no rng draws, no
     hash — a build path with no random numbers is trivially byte-identical.

   FLAGS
     CBZ.CONFIG.WATER_HULLS   (default true)  registry live; false -> styleFor()
                                              returns null and the old regex owns
                                              boats again, nothing is registered
                                              into the economy, no deck rigs.
     CBZ.CONFIG.BOAT_DECKS    (default true)  walkable decks via CBZ.movingPlatform
     CBZ.CONFIG.BOAT_ECONOMY  (default true)  push hulls into SPECIAL_VEHICLES
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.WATER_HULLS == null) CFG.WATER_HULLS = true;
  if (CFG.BOAT_DECKS == null) CFG.BOAT_DECKS = true;
  if (CFG.BOAT_ECONOMY == null) CFG.BOAT_ECONOMY = true;

  const KN = 0.514444;                 // knots -> m/s
  const G = 9.81;

  // ============================================================
  //  0. THE MATERIAL / GEOMETRY KIT
  // ============================================================
  // playercars.js publishes its private builders as CBZ.cityCarKit so the
  // marine fleet draws from the SAME cached materials and geometry as every
  // road car (one chrome, one glass, one cached box per size). The local
  // fallback below exists only so this file degrades instead of throwing if
  // that export is ever missing — it is never the intended path.
  const _mats = new Map(), _boxes = new Map(), _cyls = new Map();
  function K() { return CBZ.cityCarKit || null; }
  function vmat(role, color, opts) {
    if (CBZ.vehicleMat) return CBZ.vehicleMat(role, color, opts);
    if (CBZ.cmat) return CBZ.cmat(color == null ? 0x888888 : color, opts);
    return new THREE.MeshLambertMaterial({ color: color == null ? 0x888888 : color });
  }
  function roleMat(key, role, color, opts) {
    const k = K(); if (k && k.roleMat) return k.roleMat(key, role, color, opts);
    let m = _mats.get(key); if (m) return m;
    m = vmat(role, color, opts); m._shared = true; _mats.set(key, m); return m;
  }
  function sharedMat(key, color, opts) {
    const k = K(); if (k && k.sharedMat) return k.sharedMat(key, color, opts);
    let m = _mats.get(key); if (m) return m;
    opts = opts || {};
    m = new THREE.MeshLambertMaterial({
      color: color,
      emissive: opts.emissive || 0,
      emissiveIntensity: opts.ei == null ? 1 : opts.ei,
      side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
    });
    m._shared = true; _mats.set(key, m); return m;
  }
  function glassMat() {
    const k = K(); if (k && k.glassMat) return k.glassMat();
    return roleMat("mh-glass", "glass", 0x16242e, { emissive: 0x070f15, ei: 0.25, double: true });
  }
  function chromeMat() {
    const k = K(); if (k && k.chromeMat) return k.chromeMat();
    return roleMat("mh-chrome", "chrome", 0xc4ccd4, { emissive: 0x262b31, ei: 0.3 });
  }
  function boxGeo(w, h, d) {
    const k = K(); if (k && k.boxGeo) return k.boxGeo(w, h, d);
    const key = w + "|" + h + "|" + d;
    let g = _boxes.get(key);
    if (!g) { g = new THREE.BoxGeometry(w, h, d); g._shared = true; _boxes.set(key, g); }
    return g;
  }
  // profile points are [z, y] (+ optional per-point width scale) wound
  // CLOCKWISE in (z,y) — the same convention makeBoat()'s prisms use.
  function prismGeo(width, profile) {
    const k = K(); if (k && k.prismGeo) return k.prismGeo(width, profile);
    // Degenerate fallback: a plain box spanning the profile's bounds. Only
    // reachable if playercars.js never loaded, in which case there is no fleet
    // to match anyway.
    let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of profile) {
      if (p[0] < z0) z0 = p[0]; if (p[0] > z1) z1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    const g = new THREE.BoxGeometry(width, Math.max(0.02, y1 - y0), Math.max(0.02, z1 - z0));
    g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2);
    g._shared = true;
    return g;
  }
  function cylGeo(rt, rb, h, seg) {
    const key = rt + "|" + rb + "|" + h + "|" + seg;
    let g = _cyls.get(key);
    if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); g._shared = true; _cyls.set(key, g); }
    return g;
  }

  function addBox(root, w, h, d, x, y, z, material) {
    const m = new THREE.Mesh(boxGeo(w, h, d), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = false;
    root.add(m);
    return m;
  }
  // A slab with a STAIRWELL cut out of it (hole = {x0,x1,z0,z1}, local). A
  // staircase that climbs through a solid slab is a head in the floor above.
  function addSlab(root, w, h, d, x, y, z, material, hole) {
    if (!hole) return addBox(root, w, h, d, x, y, z, material);
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2;
    const hz0 = Math.max(Z0, hole.z0), hz1 = Math.min(Z1, hole.z1);
    const hx0 = Math.max(X0, hole.x0), hx1 = Math.min(X1, hole.x1);
    if (hz1 <= hz0 || hx1 <= hx0) return addBox(root, w, h, d, x, y, z, material);
    const put = function (a0, a1, b0, b1) {
      if (a1 - a0 > 0.01 && b1 - b0 > 0.01) addBox(root, a1 - a0, h, b1 - b0, (a0 + a1) / 2, y, (b0 + b1) / 2, material);
    };
    put(X0, X1, Z0, hz0);
    put(X0, X1, hz1, Z1);
    put(X0, hx0, hz0, hz1);
    put(hx1, X1, hz0, hz1);
    return null;
  }
  // the same cut on a moving-platform deck record {x,z,w,d,top}
  function deckWithHole(out, dk, hole) {
    const X0 = dk.x - dk.w / 2, X1 = dk.x + dk.w / 2, Z0 = dk.z - dk.d / 2, Z1 = dk.z + dk.d / 2;
    const hz0 = Math.max(Z0, hole.z0), hz1 = Math.min(Z1, hole.z1);
    const hx0 = Math.max(X0, hole.x0), hx1 = Math.min(X1, hole.x1);
    const put = function (a0, a1, b0, b1) {
      if (a1 - a0 > 0.01 && b1 - b0 > 0.01) out.push({ x: (a0 + a1) / 2, z: (b0 + b1) / 2, w: a1 - a0, d: b1 - b0, top: dk.top });
    };
    if (hz1 <= hz0 || hx1 <= hx0) { out.push(dk); return; }
    put(X0, X1, Z0, hz0); put(X0, X1, hz1, Z1); put(X0, hx0, hz0, hz1); put(hx1, X1, hz0, hz1);
  }
  // Opposite stair flights leave a full landing and a central passage to
  // the bridge. Both roof cutouts and walkable surfaces use the same wells.
  const YACHT_WELL_1 = { x0: -2.11, x1: -0.61, z0: -6.84, z1: -3.96 };
  const YACHT_WELL_2 = { x0: 0.62, x1: 2.02, z0: -5.25, z1: -2.37 };
  function addPrism(root, width, profile, y, material) {
    const m = new THREE.Mesh(prismGeo(width, profile), material);
    m.position.y = y || 0;
    m.castShadow = false;
    root.add(m);
    return m;
  }
  function addCyl(root, r, h, x, y, z, material, seg) {
    const m = new THREE.Mesh(cylGeo(r, r, h, seg || 10), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = false;
    root.add(m);
    return m;
  }
  // Rigging authored as "a long box near the mast, then rotate until it looks
  // close" is how a stay or outrigger winds up floating at both ends. This is
  // the marine primitive instead: two real attachment points are the input and
  // the cylinder is solved between them. The audit lives on the unmerged body
  // because finish() deliberately batches same-material meshes afterwards.
  function addTubeBetween(root, a, b, r, material, seg) {
    const p0 = Array.isArray(a) ? new THREE.Vector3(a[0], a[1], a[2]) : new THREE.Vector3(a.x, a.y, a.z);
    const p1 = Array.isArray(b) ? new THREE.Vector3(b[0], b[1], b[2]) : new THREE.Vector3(b.x, b.y, b.z);
    const delta = p1.clone().sub(p0), len = delta.length();
    const audit = root.userData.marineRigAudit || (root.userData.marineRigAudit = { anchors: 0, segments: 0, gaps: 0 });
    if (!(len > 0.001)) { audit.gaps++; return null; }
    const m = new THREE.Mesh(cylGeo(r, r, len, seg || 8), material);
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    m.castShadow = false;
    m.userData.marineRigSegment = true;
    root.add(m);
    audit.anchors += 2;
    audit.segments++;
    return m;
  }

  function declareRoom(root, id, label) {
    const rooms = root.userData.marineRooms || (root.userData.marineRooms = []);
    if (!rooms.some(function (r) { return r.id === id; })) rooms.push({ id: id, label: label || id });
  }
  function markFixture(root, mesh, kind) {
    root.userData.marineFixtureCount = (root.userData.marineFixtureCount || 0) + 1;
    if (mesh) mesh.userData.marineFixture = kind || true;
    return mesh;
  }
  function addFixtureBox(root, kind, w, h, d, x, y, z, material) {
    return markFixture(root, addBox(root, w, h, d, x, y, z, material), kind);
  }
  function addFixtureCyl(root, kind, r, h, x, y, z, material, seg) {
    return markFixture(root, addCyl(root, r, h, x, y, z, material, seg), kind);
  }
  // A STEERING WHEEL: rim, spokes, hub and (n > 0) the turned handles past the
  // rim. Every helm used to be a solid disc (a cylinder 6-7 cm thick). Built
  // with its axle on Y, like the disc it replaces, so the callers' quarter
  // turn (rotation.x = PI/2) stands it up the same way.
  function addWheel(root, kind, r, x, y, z, material, spokes, handles) {
    // one mesh: the parts are baked into a single geometry (a helm is one draw)
    const parts = [];
    const bake = function (g, px, py, pz, rx, ry, rz) {
      if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry);
      g.translate(px, py, pz);
      parts.push(g.index ? g.toNonIndexed() : g);
    };
    bake(new THREE.TorusGeometry(r, Math.max(0.014, r * 0.07), 6, 20), 0, 0, 0, Math.PI / 2);
    bake(new THREE.CylinderGeometry(r * 0.18, r * 0.18, r * 0.34, 10), 0, 0, 0);
    const n = spokes || 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI / 2;
      bake(new THREE.BoxGeometry(r * 0.96, r * 0.07, r * 0.09), Math.cos(a) * r * 0.52, 0, Math.sin(a) * r * 0.52, 0, -a);
    }
    for (let i = 0; i < (handles || 0); i++) {
      const a = (i / handles) * Math.PI * 2 + Math.PI / 2;
      bake(new THREE.CylinderGeometry(r * 0.045, r * 0.06, r * 0.32, 6), Math.cos(a) * r * 1.14, 0, Math.sin(a) * r * 1.14, 0, -a, Math.PI / 2);
    }
    for (const g of parts) for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    const m = new THREE.Mesh(concatGeos(parts), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = false;
    // it turns (world/water_dash.js), so it is a mesh of its own, and not drawn from where nobody could tell
    m.name = "helm_wheel"; m.userData.noMerge = true; m.geometry._cbzFar = { out: 70, in: 60 };
    root.add(m);
    return markFixture(root, m, kind || "helm-wheel");
  }
  // Compact, human-scale furniture shared by every enclosed boat. These are
  // intentionally low-poly, but their anatomy is explicit: bases meet floors,
  // backs meet seats, tables have pedestals, and screens sit on consoles.
  function addSeat(root, x, y, z, yaw, pad, frame) {
    // Bake upholstery directly into the hull's material batches. Nested seat
    // groups used to cost three draws each, even when they shared a material.
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    function part(w, h, d, px, py, pz, m, recline) {
      const o = addBox(root, w, h, d, x + c * px + s * pz, y + py, z + c * pz - s * px, m);
      o.rotation.set(recline || 0, yaw || 0, 0, "YXZ");
      return o;
    }
    const seat = part(0.56, 0.14, 0.56, 0, 0.47, 0, pad);
    part(0.53, 0.55, 0.12, 0, 0.77, -0.255, pad, -0.14);
    part(0.50, 0.055, 0.46, 0, 0.39, 0, frame);
    part(0.10, 0.37, 0.10, 0, 0.185, 0, frame);
    part(0.31, 0.04, 0.31, 0, 0.02, 0, frame);
    return markFixture(root, seat, "seat");
  }
  function addTable(root, x, y, z, w, d, top, frame) {
    addBox(root, w, 0.085, d, x, y + 0.75, z, top);
    const leg = addBox(root, 0.13, 0.72, 0.13, x, y + 0.36, z, frame);
    addBox(root, Math.min(w * 0.8, 0.47), 0.045, Math.min(0.44, d * 0.8), x, y + 0.022, z, frame);
    return markFixture(root, leg, "table");
  }
  function addCabinet(root, x, y, z, w, h, d, material) {
    const cabinet = addFixtureBox(root, "cabinet", w, h, d, x, y + h * 0.5, z, material);
    const side = x < 0 ? 1 : -1, face = x + side * w * 0.5;
    const count = Math.max(1, Math.round(d / 0.68));
    for (let i = 0; i < count; i++) {
      const cz = z - d * 0.5 + d * (i + 0.5) / count;
      addBox(root, 0.025, h * 0.79, d / count - 0.035, face, y + h * 0.52, cz, M.wood());
      addBox(root, 0.035, 0.035, 0.16, face + side * 0.025, y + h * 0.81, cz, M.chrome());
    }
    return cabinet;
  }
  /* A SCREEN IS DARK GLASS IN A BEZEL, and the hull keeps a list of them
     (userData.helmGlass): world/water_dash.js puts live ones over those round
     the station somebody is at. It looks aft (-z), turned by yaw, and `pitch`
     leans it back to look up at whoever stands over it. */
  function addScreen(root, x, y, z, w, h, yaw, material, pitch) {
    const m = addFixtureBox(root, "display", w, h, 0.035, x, y, z, material);
    m.rotation.set(pitch || 0, yaw || 0, 0, "YXZ");
    const b = addBox(root, w + 0.05, h + 0.05, 0.055, 0, 0, 0.025, M.dark()); b.position.applyEuler(m.rotation).add(m.position); b.rotation.copy(m.rotation);
    (root.userData.helmGlass || (root.userData.helmGlass = [])).push({ x: x, y: y, z: z, w: w, h: h, yaw: yaw || 0, pitch: pitch || 0 });
    return m;
  }
  // a steering compass: a dark bowl, and its card (which is alive whether or not she has power)
  function addCompass(root, x, y, z, r, tilt) {
    const t = tilt || 0, c = Math.cos(t), s = Math.sin(t), at = (k) => [x, y + c * r * k, z - s * r * k], put = (R, h, k, m) => { const q = at(k), o = addCyl(root, r * R, r * h, q[0], q[1], q[2], m, 18); o.rotation.x = -t; return o; };
    const bowl = put(1.18, 0.9, -0.47, M.dark()); put(1.27, 0.12, -0.09, M.chrome()); const q = at(0.03);
    (root.userData.helmCards || (root.userData.helmCards = [])).push({ x: q[0], y: q[1], z: q[2], r: r, tilt: t });
    return bowl;
  }
  // Thin sea-glass, one visible face in either direction. A solid box of
  // double-sided car glass applied its transmission twice per pane, and two
  // overlapping windscreens made an almost-black wall from the helm.
  function cabinGlass() {
    const g = sharedMat("mh-cabin-glass", 0x214257, { emissive: 0x0b202d, ei: 0.38 });
    g.transparent = true; g.opacity = 0.28; g.depthWrite = false;
    return g;
  }
  function addCabinShell(root, o) {
    const w = o.width, hb = w * 0.5, z0 = o.z0, z1 = o.z1;
    const y0 = o.y0, y1 = o.y1, h = y1 - y0, span = z1 - z0, mid = (z0 + z1) * 0.5;
    const body = o.body, liner = o.liner || o.body, glass = cabinGlass(), seal = M.dark();
    const doorW = Math.min(o.doorW || 1.10, w * 0.48);
    const lowerH = Math.min(0.90, h * 0.30), upperH = Math.min(0.44, h * 0.14);
    const winH = h - lowerH - upperH, winY = y0 + lowerH + winH * 0.5;
    const headH = Math.min(0.32, Math.max(0.14, h - 2.06));
    addSlab(root, w, 0.16, span, 0, y1 - 0.08, mid, body, o.roofHole);
    for (const side of [1, -1]) {
      addBox(root, 0.14, lowerH, span, side * hb, y0 + lowerH * 0.5, mid, liner);
      addBox(root, 0.14, upperH, span, side * hb, y1 - upperH * 0.5, mid, liner);
      addBox(root, 0.04, winH, span - 0.16, side * hb, winY, mid, glass);
      addBox(root, 0.20, 0.045, span, side * hb, y0 + lowerH, mid, M.wood());
      addBox(root, 0.10, 0.05, span, side * hb, y1 - upperH, mid, seal);
      const bays = Math.max(2, Math.min(20, Math.round(span / 2.9)));
      for (let i = 0; i <= bays; i++) {
        addBox(root, 0.12, winH, 0.095, side * hb, winY, z0 + 0.05 + (span - 0.10) * i / bays, seal);
      }
      // The sliders stack OUTSIDE the passage. Fixed sidelights replace the
      // opaque backing behind the parked glass. Include jambs and grab pulls.
      const sideW = (w - doorW) * 0.5, sx = side * (doorW + sideW) * 0.5;
      addBox(root, sideW, h - headH, 0.05, sx, y0 + (h - headH) * 0.5, z0, glass);
      addBox(root, sideW, 0.16, 0.14, sx, y0 + 0.08, z0, body);
      addBox(root, 0.09, h - headH, 0.14, side * (doorW * 0.5 + 0.045), y0 + (h - headH) * 0.5, z0, seal);
      addBox(root, 0.06, 0.42, 0.06, side * (doorW * 0.5 + 0.16), y0 + 1.05, z0 - 0.055, M.chrome());
      addBox(root, 0.16, winH, 0.15, side * (hb - 0.08), winY, z1, body);
    }
    addBox(root, w, headH, 0.14, 0, y1 - headH * 0.5, z0, liner);
    addBox(root, w, lowerH, 0.14, 0, y0 + lowerH * 0.5, z1, body);
    addBox(root, w - 0.30, winH, 0.045, 0, winY, z1, glass);
    addBox(root, w, upperH, 0.14, 0, y1 - upperH * 0.5, z1, liner);
    for (const side of [-1, 1]) addBox(root, 0.055, winH, 0.11, side * w * 0.26, winY, z1, seal);
    return { width: w, z0: z0, z1: z1, y0: y0, y1: y1, doorW: doorW };
  }
  // A railed run of stanchions + a top rail along one side, z0..z1 at x.
  function addRail(root, x, z0, z1, y, mat, spacing) {
    const len = Math.abs(z1 - z0), mid = (z0 + z1) * 0.5;
    addBox(root, 0.05, 0.05, len, x, y + 0.92, mid, mat);          // top rail
    addBox(root, 0.04, 0.04, len, x, y + 0.50, mid, mat);          // intermediate
    const step = spacing || 1.6;
    const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      addBox(root, 0.05, 0.92, 0.05, x, y + 0.46, z0 + (z1 - z0) * (i / n), mat);
    }
  }
  // A flight of steps as VISUAL boxes. The matching walkable decks are authored
  // separately in the deck spec (same numbers) so the geometry and the physics
  // are read off one place in this file.
  function addStairs(root, x, w, zBase, dir, y0, y1, steps, mat, rails) {
    const rise = (y1 - y0) / steps, run = 0.36;
    if (rails) {
      for (const side of [-1, 1]) {
        const sx = x + side * (w * 0.5 - 0.045), zEnd = zBase + dir * run * steps;
        const a = zBase + dir * 0.18, z = zEnd - dir * 0.18;
        addTubeBetween(root, [sx, y0 + 0.03, zBase], [sx, y1 - 0.09, z], 0.065, mat, 6);
        addTubeBetween(root, [sx, y0 + rise + 0.88, a], [sx, y1 + 0.88, z], 0.037, M.teakDk(), 6);
        for (let n = 0; n < 3; n++) {
          const f = n / 2;
          addBox(root, 0.042, 0.90, 0.042, sx, y0 + rise + 0.435 + f * (y1 - y0 - rise), a + f * (z - a), M.grey());
        }
      }
    }
    for (let i = 0; i < steps; i++) {
      addBox(root, w, 0.08, run, x, y0 + rise * (i + 1) - 0.04, zBase + dir * (run * (i + 0.5)), mat);
    }
  }
  // The same flight expressed as movingPlatform decks.
  function stairDecks(out, x, w, zBase, dir, y0, y1, steps) {
    const rise = (y1 - y0) / steps, run = 0.36;
    for (let i = 0; i < steps; i++) {
      out.push({ x: x, z: zBase + dir * (run * (i + 0.5)), w: w, d: run, top: y0 + rise * (i + 1) });
    }
  }

  // ---- OUR OWN MERGE PASS (see the header note) ----------------------------
  function concatGeos(geos) {
    let n = 0;
    for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let at = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, at);
      if (g.attributes.normal) nrm.set(g.attributes.normal.array, at);
      at += g.attributes.position.array.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    // UVs ride along when every member has them (a textured material such as
    // the freighter's corrugated containers keeps its map after the merge)
    if (geos.length && geos.every(function (g) { return g.attributes.uv; })) {
      const uv = new Float32Array(n * 2);
      let au = 0;
      for (const g of geos) { uv.set(g.attributes.uv.array, au); au += g.attributes.uv.array.length; }
      out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    out.computeBoundingSphere();
    return out;
  }
  // what computeBoundingSphere() gives, off the bare numbers: by its own way, a call a corner, it was half of the batching
  function ballOf(p) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
    for (let i = 0; i < p.length; i += 3) { const x = cx - p[i], y = cy - p[i + 1], z = cz - p[i + 2], d = x * x + y * y + z * z; if (d > r) r = d; }
    return new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r));
  }
  /* Straight into the merged arrays: a copy of every box, unrolled, turned and thrown away again was 123 of the 133 ms
     of a yacht's batching (looks/tour/bl4, 24 Dec 2026). And with pauses, for whoever builds a hull a piece at a time
     (CBZ.steps): nobody sees the half of it. */
  const _mv = new THREE.Vector3(), _mn = new THREE.Matrix3(), AT_ONCE = 1500;      // corners between two pauses
  const mergeByMaterial = CBZ.steps(function* (grp) {
    const isMesh = (o) => !!(o && o.geometry && o.material && !Array.isArray(o.material));
    const buckets = new Map();
    for (const m of grp.children) {
      if (!isMesh(m) || (m.userData && m.userData.noMerge)) continue;
      const geo = m.geometry;
      // Lightweight/test renderers don't implement geometry baking — skip the
      // whole pass rather than half-merge.
      if (!geo.attributes || !geo.attributes.position || !geo.clone || !geo.applyMatrix4) return;
      const key = m.material.id;
      let list = buckets.get(key);
      if (!list) { list = []; buckets.set(key, list); }
      list.push(m);
    }
    let done = 0;
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      // Keep shared vertices on cabinet panels, fittings and hull sections.
      // A mixed bucket still needs one index for every unindexed triangle
      // corner, so use it only if the complete buffer will be smaller.
      let vertices = 0, corners = 0, uvs = true;
      for (const m of list) {
        const g = m.geometry, count = g.attributes.position.count;
        vertices += count;
        corners += g.index ? g.index.count : count;
        if (!g.attributes.uv) uvs = false;
      }
      const Index = vertices <= 0xffff ? Uint16Array : Uint32Array;
      const savings = (corners - vertices) * (uvs ? 32 : 24);
      const index = savings > corners * Index.BYTES_PER_ELEMENT ? new Index(corners) : null;
      const n = index ? vertices : corners;
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = uvs ? new Float32Array(n * 2) : null;
      let at = 0, next = 0;
      for (const m of list) {
        m.updateMatrix();
        const M = m.matrix, g = m.geometry, I = g.index, P = g.attributes.position, N = g.attributes.normal, U = uv && g.attributes.uv;
        const count = I ? I.count : P.count;
        if (index) {
          for (let i = 0; i < count; i++) index[next++] = at + (I ? I.getX(i) : i);
        }
        _mn.getNormalMatrix(M);
        const c = index ? P.count : count;
        for (let i = 0; i < c; i++, at++) {
          const k = !index && I ? I.getX(i) : i;
          _mv.fromBufferAttribute(P, k).applyMatrix4(M).toArray(pos, at * 3);
          if (N) _mv.fromBufferAttribute(N, k).applyNormalMatrix(_mn).toArray(nrm, at * 3);
          if (U) { uv[at * 2] = U.getX(k); uv[at * 2 + 1] = U.getY(k); }
          if (++done >= AT_ONCE) { done = 0; yield; _mn.getNormalMatrix(M); }
        }
      }
      const out = new THREE.BufferGeometry();
      if (index) out.setIndex(new THREE.BufferAttribute(index, 1));
      out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      if (uv) out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      yield;
      out.boundingSphere = ballOf(pos);
      const merged = new THREE.Mesh(out, list[0].material);
      merged.castShadow = false;
      merged.matrixAutoUpdate = false;
      grp.add(merged);
      for (let i = list.length - 1; i >= 0; i--) { grp.remove(list[i]); if ((i & 127) === 127) yield; }
    }
  });
  // Every builder ends here: nest + merge + stamp dims.
  const finish = CBZ.steps(function* (body, dims) {
    yield; yield* mergeByMaterial.steps(body);
    const root = new THREE.Group();
    root.add(body);
    root.userData.vehicleDims = dims;
    // Fleet liveries are authored identity (working-blue trawler, cream yacht,
    // white sportfisher), not random car paint. playercars.js respects this on
    // procedural clones instead of turning every Captain trawler black.
    root.userData.marineLivery = true;
    root.userData.marineRooms = (body.userData.marineRooms || []).slice();
    if (body.userData.helmGlass) root.userData.helmGlass = body.userData.helmGlass;
    if (body.userData.helmCards) root.userData.helmCards = body.userData.helmCards;
    root.userData.marineFixtureCount = body.userData.marineFixtureCount || 0;
    root.userData.marineRigAudit = Object.assign({ anchors: 0, segments: 0, gaps: 0 }, body.userData.marineRigAudit || {});
    const prop = body.getObjectByName("boat_prop");
    if (prop) root.userData.boatProp = prop;
    return root;
  });

  // ============================================================
  //  1. THE PHYSICS SPEC — derived, not typed twice
  // ============================================================
  // A hull author writes the REAL numbers (LOA, beam, draft, tonnes, top speed
  // in knots) and this derives every coefficient the helm integrates, so
  // nobody ever hand-tunes a drag constant against a top speed again.
  //
  // The drag law (research §A):
  //     R(v) = dragL*v + dragQ*v^2*(1 - 0.55*plane) + waveK*v^2*wf(Fn)
  //     wf(Fn) = exp(-((Fn - 0.5)/0.15)^2)        <- the wave-making HUMP
  //     Fn = v / sqrt(g * Lwl)
  //
  // THE INVERSION THAT MAKES THIS TUNABLE: an author writes two numbers they
  // can actually feel — `accel0` (standstill acceleration at full throttle,
  // m/s^2) and `topKts` — and every coefficient is solved from them:
  //
  //     thrust = accel0                                (drag is 0 at v = 0)
  //     waveK  = humpFrac * thrust / vHump^2           <- "the hump costs you
  //                                                       humpFrac of your
  //                                                       thrust, right AT the
  //                                                       hump"
  //     dragL + dragQ absorb whatever thrust is LEFT at topMs
  //
  // so R(topMs) == thrust identically. A hull's equilibrium speed IS its spec
  // sheet number and nothing can ever run away, while `accel0` alone controls
  // how long it takes to get there. That is why a 260-tonne yacht takes ~27s
  // to work up to 16 knots and a RIB is there in 8 — mass expressed as a
  // number a human can reason about, not as a drag constant nobody can tune.
  //
  // The yacht is the case that proves the model, and it falls out for free:
  // its hump sits at Fn 0.5 -> 8.76 m/s (17.0 kn) and its top speed is 8.23
  // m/s (16.0 kn), so it lives PERMANENTLY on the near side of the hump,
  // paying ~60% of its thrust in wave-making at full power and never planing.
  // No special case anywhere — just its own length and its own spec sheet.
  // ---- THE STABILITY BLOCK -------------------------------------------------
  // world/water_stability.js integrates a real roll ODE and it needs four
  // numbers per hull that nobody was writing down: metacentric height (how
  // stiff she is), the angle of vanishing stability (past which she stays
  // over), how many seconds of green water over the sheer fills her, and how
  // many people she carries. They belong HERE, beside LOA and draft, because
  // they are spec-sheet facts about the hull, not physics-engine tuning.
  //
  // A row may author `hull.stab`. Everything it leaves out comes from this
  // table by key, and a key nobody listed is interpolated off LOA — so a hull
  // added tomorrow still capsizes like something its own size instead of
  // reading zeros.
  const STAB = {
    kayak: { gm: 0.05, phiV: 0.70, swampT: 2, crew: 1 },
    jetski: { gm: 0.25, phiV: 1.00, swampT: 4, crew: 2 },
    skiff: { gm: 0.35, phiV: 0.95, swampT: 5, crew: 3 },
    dinghy: { gm: 0.60, phiV: 1.15, swampT: 20, crew: 4 },
    boat: { gm: 0.90, phiV: 1.25, swampT: 14, crew: 5 },
    console: { gm: 0.90, phiV: 1.20, swampT: 18, crew: 4 },
    pirate_skiff: { gm: 0.50, phiV: 1.05, swampT: 8, crew: 6 },
    sloop: { gm: 0.80, phiV: 2.10, swampT: 40, crew: 4 },   // ballast keel: she comes back
    sportfish: { gm: 1.20, phiV: 1.40, swampT: 50, crew: 6 },
    cruiser: { gm: 1.40, phiV: 1.45, swampT: 60, crew: 8 },
    trawler: { gm: 1.00, phiV: 1.30, swampT: 90, crew: 6 },
    yacht: { gm: 2.40, phiV: 1.90, swampT: 999, crew: 14 },
    yacht46: { gm: 3.00, phiV: 2.00, swampT: 999, crew: 16 },
    yacht88: { gm: 3.00, phiV: 2.00, swampT: 999, crew: 26 },
    yacht156: { gm: 3.00, phiV: 2.00, swampT: 999, crew: 42 },
  };
  // A hull's freeboard is the sheer above the waterline amidships. Authored
  // where the builder knows it; otherwise this curve, which was fitted to the
  // fleet's own drawn sheer heights (RIB 0.49, cruiser 1.16, yacht 2.26).
  function freeboardFor(h) {
    if (h.stab && isFinite(h.stab.freeboard)) return h.stab.freeboard;
    if (isFinite(h.freeboard)) return h.freeboard;
    return Math.max(0.24, Math.min(4.2, 0.16 * Math.pow(h.loa, 0.75)));
  }
  // Seats a row did not author. One at the helm, the rest in pairs working
  // aft down the centre of the boat. y is the PELVIS, which is a seated eye
  // (deckY + 1.24 on a planing hull) less the 0.80 m from hip to eye.
  function deriveSeats(h, spec, crew) {
    const sole = isFinite(h.deckY) ? h.deckY : 0;
    const y = sole + 0.44;
    const helm = spec.helm || { x: 0, y: y + 0.80, z: spec.loa * 0.13 };
    const seats = [{ x: helm.x, y: y, z: helm.z, yaw: 0 }];
    const halfX = Math.max(0.28, spec.beam * 0.22);
    const back = spec.loa * 0.40;
    for (let i = 1; i < crew; i++) {
      const rank = Math.floor((i - 1) / 2) + 1;
      const side = (i % 2) ? 1 : -1;
      const z = Math.max(-back, helm.z - 0.95 - (rank - 1) * 0.85);
      // pairs to port and starboard, and a lone last man on the centreline
      const lone = (i === crew - 1) && (crew % 2 === 0);
      seats.push({ x: lone ? 0 : side * halfX, y: y, z: z, yaw: 0 });
    }
    return seats;
  }
  function deriveStab(key, h, spec) {
    const a = h.stab || {};
    const t = STAB[key] || null;
    const loa = spec.loa;
    const gm = a.gm != null ? a.gm : (t ? t.gm : Math.max(0.05, Math.min(3.2, 0.10 + 0.062 * loa)));
    const phiV = a.phiV != null ? a.phiV : (t ? t.phiV : Math.max(0.70, Math.min(2.0, 0.85 + 0.032 * loa)));
    const swampT = a.swampT != null ? a.swampT : (t ? t.swampT : Math.max(2, Math.min(999, 2 + 3.2 * loa)));
    const crew = Math.max(1, Math.round(a.crew != null ? a.crew : (t ? t.crew : 1 + 0.38 * loa)));
    const seats = (Array.isArray(a.seats) && a.seats.length) ? a.seats.map(function (s) {
      const o = { x: +s.x || 0, y: +s.y || 0, z: +s.z || 0, yaw: +s.yaw || 0 };
      // `floor` is the sole under a berth that is NOT on the main deck (a
      // wheelhouse up a step, a ship's bridge). sea_craft.js reads it; without
      // it the feet go to deckY and a skipper stands in the wheelhouse floor.
      if (isFinite(s.floor)) o.floor = +s.floor;
      return o;
    }) : deriveSeats(h, spec, crew);
    return { gm: gm, phiV: phiV, freeboard: freeboardFor(h), swampT: swampT, crew: crew, seats: seats };
  }

  function deriveSpec(key, h) {
    const loa = h.loa, Lwl = loa * 0.92;
    const topMs = h.topKts * KN;
    const planeMs = h.planeKts != null ? h.planeKts * KN : 0;
    const canPlane = !!h.canPlane;
    const root = Math.sqrt(G * Lwl);
    const vHump = 0.5 * root;
    const fnTop = topMs / root;
    const wfTop = Math.exp(-Math.pow((fnTop - 0.5) / 0.15, 2));
    const planeTop = canPlane ? 1 : 0;

    const thrust = h.accel0;
    const humpFrac = h.humpFrac != null ? h.humpFrac : 0.55;
    const waveK = humpFrac * thrust / (vHump * vHump);
    const waveAtTop = waveK * topMs * topMs * wfTop;
    // Floor at 8%: if an author asks for a hump so big it eats the whole
    // budget, the hull simply tops out a little under its stated speed rather
    // than producing a negative drag coefficient and launching.
    const rest = Math.max(thrust * 0.08, thrust - waveAtTop);
    const linShare = h.linShare != null ? h.linShare : 0.25;
    const dragL = rest * linShare / topMs;
    const dragQ = rest * (1 - linShare) / (topMs * topMs * (1 - 0.55 * planeTop));

    const spec = {
      key: key,
      loa: loa, Lwl: Lwl, beam: h.beam, draft: h.draft, massT: h.massT,
      topMs: topMs, cruiseMs: (h.cruiseKts != null ? h.cruiseKts : h.topKts * 0.8) * KN,
      planeMs: planeMs, canPlane: canPlane,
      reverseMs: topMs * (h.reverseFrac != null ? h.reverseFrac : 0.16),
      vHump: vHump,
      thrust: thrust, dragL: dragL, dragQ: dragQ, waveK: waveK,
      // sway (lateral) damping — Fossen: ~3x surge's linear term, higher
      // quadratic. FINITE: the hull must visibly slip sideways of its heading
      // and recover. That drift IS the boat feel.
      swayL: h.swayL != null ? h.swayL : 1.9,
      swayQ: h.swayQ != null ? h.swayQ : 0.30,
      steerKind: h.steerKind,                    // "thrust" | "rudder"
      steerLock: h.steerLock != null ? h.steerLock : 0.52,
      steerRate: h.steerRate != null ? h.steerRate : 4.5,
      // Class inertia: "big things commit to a turn" is a cap on yaw
      // ACCELERATION (~1/(length^2 * mass)), not just a lower yaw rate.
      yawRate: h.yawRate, yawAccel: h.yawAccel,
      yawDamp: h.yawDamp != null ? h.yawDamp : 1.6,
      // Bow/stern thruster: the yaw rate available BELOW manoeuvring speed,
      // where a rudder has no authority at all. Outboard hulls have none —
      // they pivot by blipping the throttle against the helm, which is exactly
      // how you turn a RIB in a slip.
      thrusterYaw: h.thrusterYaw != null ? h.thrusterYaw : 0,
      // The pivot point is AFT: yaw is applied about a point astern of the CG
      // so the BOW sweeps the wide arc and the stern is the fulcrum.
      pivotAft: h.pivotAft != null ? h.pivotAft : loa * 0.26,
      // trim curve, radians, bow-up positive (research §A: 2.5 -> 7.0 -> 3.0 deg)
      trimRest: (h.trimRestDeg != null ? h.trimRestDeg : 2.5) * Math.PI / 180,
      trimHump: (h.trimHumpDeg != null ? h.trimHumpDeg : 7.0) * Math.PI / 180,
      trimPlane: (h.trimPlaneDeg != null ? h.trimPlaneDeg : 3.0) * Math.PI / 180,
      // Heel: planing powerboats heel INTO the turn (dynamic lift asymmetry
      // loads the inside chine), displacement hulls heel OUT.
      heelSign: h.heelSign, heelGain: h.heelGain != null ? h.heelGain : 0.012,
      maxHeel: h.maxHeel != null ? h.maxHeel : 0.22,
      // Seakeeping (read by water_buoyancy.js): wave-slope-following gain is
      // HIGH for slow/heavy hulls (they sit IN the water and follow the normal)
      // and LOW for fast planing hulls (stiff, they PLOUGH and SLAM).
      rideAbove: h.rideAbove != null ? h.rideAbove : 0.06,
      waveGain: h.waveGain != null ? h.waveGain : 1.0,
      slamV: h.slamV != null ? h.slamV : 3.5,
      // Geometry the boarding / marina / wake layers read.
      deckY: h.deckY, boardY: h.boardY,
      sternOffset: h.sternOffset != null ? h.sternOffset : loa * 0.5,
      // THE HELM STATION, hull-local: where a body drives her from, and the
      // first-person eye (city/view.js) / the take-the-helm walk-up point
      // (city/boatwalk.js). Authored per hull wherever the wheelhouse is
      // somewhere no ratio can know (a flybridge, an upper-deck bridge);
      // derived otherwise from the trawler proportions captain.js already
      // proves reproduce a real wheelhouse (helmZ = loa*0.13 + 0.70). Planing
      // hulls are driven SEATED at a console, displacement hulls STANDING at
      // a wheel — that difference is the eye height.
      helm: h.helm || {
        x: 0,
        y: (h.deckY != null ? h.deckY : 0.8) + (canPlane ? 1.24 : 1.58),
        z: Math.min(loa * 0.130, 6) + 0.70,
      },
      wakeScale: h.wakeScale != null ? h.wakeScale : 1,
      audio: h.audio || "truck",
      topKts: h.topKts, cruiseKts: h.cruiseKts, planeKts: h.planeKts,
      // Paddled/pedalled craft have no engine at all. Consumers that assume
      // one (the boatyard catalog, engine audio, the wake) read this instead
      // of inferring "boat therefore motor".
      engine: h.engine !== false,
    };
    // stab last: it reads the helm station and the beam this object just fixed.
    spec.stab = deriveStab(key, h, spec);
    return spec;
  }

  // ============================================================
  //  2. THE REGISTRY
  // ============================================================
  const REG = new Map();
  const NAME_INDEX = new Map();        // lowercased catalog/label name -> key
  const templates = new Map();

  // The small craft have real soles too. The pilot and passengers keep
  // their separate seat anchors. Only surfaces that can support a foot
  // belong here, so leaving a narrow board's edge puts you back in water.
  function openDeck(key) {
    const decks=[], walls=[];
    const floor=(x,w,from,to,top)=>decks.push({x,w,z:(from+to)/2,d:to-from,top});
    const solid=(x,w,from,to,y0,y1)=>walls.push({x,w,z:(from+to)/2,d:to-from,y0,y1});
    switch (key) {
      case "sup":
        floor(0,.67,-1.49,1.28,.105);
        break;
      case "kayak":
        floor(0,.54,-1.64,-.48,.36);
        floor(0,.63,-.48,.71,.255);
        floor(0,.44,.71,1.45,.37);
        break;
      case "jetski":
        floor(0,.92,-1.59,-1.27,.45);
        for (const s of [-1,1]) floor(s*.376,.34,-1.31,.55,.38);
        floor(0,.41,-1.31,.3,.855);
        break;
      case "dinghy":
        floor(0,1.22,-1.74,.95,.15);
        for (const s of [-1,1]) floor(s*.77,.39,-2.06,1.02,.56);
        solid(0,.42,-.63,.42,.15,1.02);
        break;
      case "boat":
        floor(0,1.85,-3.05,-2.22,.845);
        floor(0,1.42,-2.22,-1.63,.76);
        floor(0,1.72,-1.63,1.05,.27);
        for(const s of [-1,1]) floor(s*.746,.29,-2.22,-1.47,.51);
        floor(0,1.48,.43,.95,.705);
        break;
      case "console":
        floor(0,2.08,-3.44,1.27,.29);
        floor(0,1.8,1.19,1.55,.63);
        floor(0,1.64,1.55,2.53,.96);
        solid(0,.76,-.89,.51,.29,1.68);
        break;
      case "skiff":
        floor(0,1.39,-2.31,1.75,.15);
        for (const z of [-1.55,.18,1.53]) floor(0,1.46,z-.135,z+.135,.44);
        break;
      case "pirate_skiff":
        floor(0,1.73,-3.36,2.34,.31);
        for (const z of [-2.61,-.23,1.19]) floor(0,1.78,z-.15,z+.15,.63);
        break;
      case "freighter":
        // The house and hatch covers leave an open afterdeck and two
        // narrow side lanes. Climb the pilot ladder at either side of it.
        floor(0,16.1,-66.4,-57.7,10.6);
        floor(0,20.54,-57.7,-44.74,10.42);
        floor(0,19.98,-44.74,24.1,10.28);
        solid(0,15.4,-58.6,-46.5,10,26.18);
        solid(0,16.4,-44.74,24.1,10,23);
        floor(0,16.9,-51.2,-46,26.4);
        solid(0,16.4,-51.2,-51,26.4,29.52);
        solid(0,16.9,-46.5,-46,26.4,29.52);
        for (const s of [-1,1]) floor(s*10,3.12,-49.6,-46.2,26.4);
        freightStairs(null,decks);
        break;
      default: return null;
    }
    return {id:key+"-sole",decks,walls};
  }

  // Five return flights outside the deckhouse. The same flight layout
  // generates the visible treads, rails, landings and collision surfaces.
  function freightStairs(root,decks) {
    for(let i=0;i<5;i++){
      const direction=i%2?-1:1, z=direction===1?-52:-48.4;
      const x=direction===1?-8.6:-9.91;
      const y0=10.42+i*3.196,y1=y0+3.196, landing=z+direction*4.25;
      if(root){
        addStairs(root,x,1.21,z,direction,y0,y1,10,M.grey(),true);
        addBox(root,2.94,.14,1.31,-9.08,y1-.07,landing,M.grey());
      }else{
        stairDecks(decks,x,1.21,z,direction,y0,y1,10);
        decks.push({x:-9.08,w:2.94,z:landing,d:1.31,top:y1});
      }
    }
  }

  function register(key, rec) {
    if (!key || !rec) return null;
    rec.key = key;
    rec.spec = deriveSpec(key, rec.hull);
    if (!rec.deck) rec.deck = openDeck(key);
    // the _playerCarFeel record: marine:true is what every downstream branch
    // (vehicles.js isMarineCar, water_buoyancy, this file) reads.
    rec.feel = Object.assign(
      { class: "boat", accel: 1, top: 1, turn: 1, grip: 1, brake: 0.7, drift: 1.4, roll: 0.6 },
      rec.feel || {},
      { marine: true, hull: key }
    );
    REG.set(key, rec);
    NAME_INDEX.set(String(rec.label || key).toLowerCase(), key);
    if (rec.model) NAME_INDEX.set(String(rec.model).toLowerCase(), key);
    return rec;
  }

  function get(key) { return (key && REG.get(key)) || null; }
  function buildable(key) { const r = get(key); return !!(r && r.build); }
  const build = CBZ.steps(function* (key) {
    const r = get(key);
    if (!r) return null;
    if (!r.build) {
      // Registered for its SPEC only (the existing runabout keeps its own
      // authored builder in playercars.js — see the `boat` record below).
      return CBZ.cityBuildPlayerCarVisual ? CBZ.cityBuildPlayerCarVisual(key) : null;
    }
    /* A HULL NOBODY SAILS IS NOT KEPT (phone). The template is only cloned;
       every clone shares its geometry (7 MB of hulls at the downtown spawn
       for boats long gone). On a phone the cache holds it WEAKLY and each
       clone holds it strongly, so it lives exactly as long as some boat (or
       playercars.js's style template, itself a clone) does, and is built
       again on the next need. ?cfg_PHONE_HULL_WEAK=0 keeps them all. */
    const weak = !!CBZ.isMobileDevice && typeof WeakRef === "function" && !(CFG && CFG.PHONE_HULL_WEAK === false);
    let t = templates.get(key);
    if (t && typeof t.deref === "function") t = t.deref();
    if (!t) { t = yield* CBZ.stepped(r.build, r); templates.set(key, weak ? new WeakRef(t) : t); }
    const clone = t.clone(true);
    if (weak) clone._cbzHullTpl = t;
    // clone(true) copies userData by reference, so animated handles still point
    // at the template — re-resolve against THIS instance (same contract
    // makeProcedural uses for the runabout's prop).
    if (t.userData.boatProp) clone.userData.boatProp = clone.getObjectByName("boat_prop");
    if (key === "landing") Object.defineProperty(clone.userData, "ramp", { value:clone.getObjectByName("landing_ramp") });
    clone.userData.vehicleDims = t.userData.vehicleDims;
    return clone;
  });

  // ---- styleFor: what REPLACES the name-regex aliasing ----------------------
  // Resolution order: an explicitly registered detailStyle, then an exact
  // catalog/label name, then class keywords. The keyword tier is split into
  // STRONG words (self-identifying — "yacht" is never a car) and WEAK words
  // that need corroboration from model.body === "boat".
  //
  // THIS SPLIT IS NOT COSMETIC. police.js:2068 registers a vehicle literally
  // named "Police Cruiser" with body:"sedan". A single flat /cruiser/ regex
  // here would turn every squad car in the city into a 14-metre motor yacht.
  // "cruiser" and "boat" are therefore WEAK; only words that cannot name a
  // road car are STRONG. Anything unmatched returns null and playercars.js's
  // legacy regex still owns it — that is the ratchet.
  const PATTERNS = [
    { key: "yacht", strong: /\b(yacht|superyacht|megayacht|motoryacht)\b/i },
    { key: "cruiser", strong: /\b(flybridge|sport\s*cruiser|sportcruiser)\b/i, weak: /\bcruiser\b/i },
    { key: "dinghy", strong: /\b(dinghy|inflatable|rib|tender)\b/i, weak: /\b(skiff|jolly)\b/i },
    { key: "boat", strong: /\b(speedboat|runabout|bowrider|powerboat)\b/i, weak: /\bboat\b/i },
  ];
  function styleFor(name, model) {
    if (CFG.WATER_HULLS === false) return null;
    const ds = model && model.detailStyle;
    if (ds && REG.has(ds)) return ds;
    let n = name;
    if (n == null) n = model && model.name;
    n = String(n || "");
    if (!n) return null;
    const exact = NAME_INDEX.get(n.toLowerCase());
    if (exact) return exact;
    const marine = !!(model && model.body === "boat");
    for (let i = 0; i < PATTERNS.length; i++) {
      const p = PATTERNS[i];
      if (p.strong.test(n)) return p.key;
      if (marine && p.weak && p.weak.test(n)) return p.key;
    }
    return null;
  }

  // ---- CBZ.isMarineHull — the ONE "is this a boat" predicate ---------------
  // Was hand-copied in city/vehicles.js:104 (isMarineCar), water_buoyancy.js:74
  // (isMarine) and about to be a fourth in city/swim.js. Same three-line body
  // every time. This is that body ONCE, plus the registry so a cruiser or a
  // yacht whose _playerCarFeel hasn't been promoted yet still reads marine.
  CBZ.isMarineHull = function (car) {
    if (!car) return false;
    const feel = car._playerCarFeel;
    if (feel) return !!feel.marine;
    if (car._hullSpec) return true;
    const m = car.model;
    if (m) {
      if (m.body === "boat") return true;
      if (m.detailStyle && REG.has(m.detailStyle)) return true;
    }
    return !!(car.detailStyle && REG.has(car.detailStyle));
  };

  // The physics record for a car, resolved and cached on first ask. This is
  // what water_helm.js integrates and water_buoyancy.js reads.
  // Deliberately re-resolved rather than trusting the cached `_hullSpec`: the
  // [C] style-cycler can turn a boat into a road car mid-drive, and a stale
  // marine spec left hanging on a car is exactly the kind of ghost state that
  // makes another package (swim.js reads _hullSpec.loa) do something absurd.
  // Resolution is two map lookups; it is called at most a handful of times a
  // frame. The field is still written so consumers can read it directly.
  function specFor(car) {
    if (!car) return null;
    if (CFG.WATER_HULLS === false) { if (car._hullSpec) car._hullSpec = null; return null; }
    const key = (car.detailStyle && REG.has(car.detailStyle)) ? car.detailStyle
      : (car._playerCarFeel && car._playerCarFeel.hull) ? car._playerCarFeel.hull
      : styleFor(null, car.model);
    const rec = get(key);
    if (!rec) { if (car._hullSpec) car._hullSpec = null; return null; }
    if (car._hullSpec !== rec.spec) car._hullSpec = rec.spec;
    return rec.spec;
  }

  CBZ.marineHulls = {
    register: register,
    get: get,
    buildable: buildable,
    build: build,
    spec: function (key) { const r = get(key); return r ? r.spec : null; },
    // The stability block, by key. Every registered hull has one — authored
    // where a row knows its own numbers, table/LOA-derived otherwise — so a
    // caller never has to carry "if the hull has no stab" defaults of its own.
    stab: function (key) { const r = get(key); return r && r.spec ? r.spec.stab : null; },
    feel: function (key) { const r = get(key); return r ? r.feel : null; },
    label: function (key) { const r = get(key); return r ? r.label : null; },
    styleFor: styleFor,
    specFor: specFor,
    keys: function () { return Array.from(REG.keys()); },
    // list() is what the boatyard, the marina berth ladder and the origin
    // picker walk: things you can own and moor. A SCENERY hull (the horizon
    // freighter) is registered so seaCraft can spawn and wreck it by key, but
    // nobody sells you a 140 m container ship or sizes a berth for it.
    list: function () { return Array.from(REG.values()).filter(function (r) { return !r.scenery; }); },
    listAll: function () { return Array.from(REG.values()); },
  };

  // ============================================================
  //  3. THE FLEET
  // ============================================================
  // Shared palette. Keys are namespaced "mh-" so they never collide with the
  // road fleet's cached singletons, EXCEPT glass/chrome which deliberately
  // reuse the fleet's own (a boat's windscreen is the same glass as a car's).
  const M = {
    hull: () => roleMat("mh-hull", "paint", 0xf1f4f7),        // gelcoat white
    hullDark: () => roleMat("mh-hulldark", "paint", 0x1d2b3a), // navy topsides
    boot: () => sharedMat("mh-boot", 0x14181d),                 // boot stripe / antifoul
    stripe: () => roleMat("mh-stripe", "paint", 0x1574d6),
    // carfx's generic plastic/interior roles intentionally collapse to one
    // dark cabin material. Marine teak, vinyl and headliners need their actual
    // authored colours, so these use the shared Lambert pool directly.
    teak: () => sharedMat("mh-teak", 0xb4885c, { emissive: 0x2b1a0d, ei: 0.20 }),
    teakDk: () => sharedMat("mh-teakdk", 0x8c6743, { emissive: 0x241408, ei: 0.18 }),
    pad: () => sharedMat("mh-pad", 0xd8dde4, { emissive: 0x363b42, ei: 0.30 }),
    liner: () => sharedMat("mh-liner", 0xe7e0d2, { emissive: 0x4a4336, ei: 0.34, double: true }),
    wood: () => sharedMat("mh-wood", 0x6f4b30, { emissive: 0x24150b, ei: 0.22 }),
    screen: () => sharedMat("mh-screen", 0x05080b, { emissive: 0x05090c, ei: 1 }),      // (off. What a live one says is world/water_dash.js)
    warm: () => sharedMat("mh-warm", 0xe8c889, { emissive: 0x9a6830, ei: 0.28 }),
    dark: () => sharedMat("mh-dark", 0x101317),
    grey: () => sharedMat("mh-grey", 0x6d757e, { emissive: 0x121519, ei: 0.18 }),
    tube: () => sharedMat("mh-tube", 0x2b3138),                 // hypalon collar
    glass: glassMat,
    chrome: chromeMat,
    // NAV LIGHTS — colours/emissives copied verbatim from makeBoat():1483-1484.
    // red emissive r < 0.78; green emissive b < 0.6; green BODY colour keeps
    // b-r < 0.045 so it cannot read as glass. Three detector contracts depend
    // on these exact values.
    navPort: () => sharedMat("mh-port", 0x8e1c24, { emissive: 0xb02030, ei: 0.8 }),
    navStbd: () => sharedMat("mh-stbd", 0x28642c, { emissive: 0x1f9e4b, ei: 0.8 }),
    // White stern / masthead lights: deliberately DIM. makeBoat() used plain
    // chrome for its stem light rather than risk a bright white emissive
    // tripping a headlight detector; this keeps that caution while still
    // reading as a lit lamp at night.
    navWhite: () => sharedMat("mh-white", 0xdfe8ee, { emissive: 0x9fb4c0, ei: 0.55 }),
    // LOFTED SHELLS get their own material each, and that is on purpose:
    // mergeByMaterial() only batches meshes that share one, so a unique
    // material keeps the hull surface a single addressable mesh that
    // boat-fleet.mjs can audit. `double` is not decoration either — an OPEN
    // boat is seen from inside, and a FrontSide hull is a hull you can see
    // the sea through from the helm.
    kayakHull: () => sharedMat("mh-kayak", 0xf2761b, { emissive: 0x3a1a04, ei: 0.22 }),
    kayakDeck: () => sharedMat("mh-kayakdk", 0xf9a13c, { emissive: 0x3d2408, ei: 0.20 }),
    pwcHull: () => sharedMat("mh-pwc", 0xf4f7fa, { emissive: 0x3a4148, ei: 0.20 }),
    pwcTrim: () => sharedMat("mh-pwctrim", 0x1a3f8c, { emissive: 0x081733, ei: 0.26 }),
    pwcAccent: () => sharedMat("mh-pwcacc", 0xd8352c, { emissive: 0x3a0b08, ei: 0.24 }),
    alu: () => sharedMat("mh-alu", 0xb9c2c9, { emissive: 0x22272c, ei: 0.20, double: true }),
    pangaHull: () => sharedMat("mh-panga", 0x9fb0b8, { emissive: 0x1b2126, ei: 0.18, double: true }),
    ribHull: () => sharedMat("mh-rib", 0xeef2f6, { emissive: 0x363c42, ei: 0.20, double: true }),
    sbHull: () => sharedMat("mh-speedboat", 0xeceff2, { emissive: 0x343a40, ei: 0.20, double: true }),
    ccHull: () => sharedMat("mh-console", 0xf3f6f8, { emissive: 0x383e44, ei: 0.20, double: true }),
    // running gear: nibral bronze screws, and rudders/struts in the same
    // tired antifouling the bottom wears
    bronze: () => sharedMat("mh-bronze", 0xb08a4a, { emissive: 0x2a1c08, ei: 0.25 }),
    foil: () => sharedMat("mh-foil", 0x4a2622, { emissive: 0x120806, ei: 0.15 }),
    board: () => sharedMat("mh-sup", 0x2fb5c4, { emissive: 0x0a2c30, ei: 0.22 }),
    boardPad: () => sharedMat("mh-suppad", 0x2c3238, { emissive: 0x0b0d0f, ei: 0.15 }),
    alloy: () => sharedMat("mh-divehull", 0xd9dfe4, { emissive: 0x30363b, ei: 0.20, double: true }),
    ship: () => sharedMat("mh-ship", 0x243447, { emissive: 0x070b10, ei: 0.18 }),
    shipRed: () => sharedMat("mh-shipred", 0x8e2b22, { emissive: 0x1c0806, ei: 0.16 }),
    flag: () => sharedMat("mh-flag", 0xc8231d, { emissive: 0x3a0806, ei: 0.35, double: true }),
  };

  // THE SCREW. Was three BARS through the hub per prop, each its own mesh —
  // six blade tips on a "three-blade" screw, and three draw calls per prop on
  // a part nobody could see was wrong until the camera went under the boat.
  // Now: a hub with a tail cone and three pitched blades, and EVERY prop of
  // the group baked into ONE mesh named "boat_prop" (one draw call, and
  // cityUpdatePlayerCarVisual() still finds it by name and spins it).
  const _propGeo = new Map();
  function propGeometry(scale, offsets) {
    const key = scale + "|" + offsets.map(function (o) { return o.join(","); }).join(";");
    let g = _propGeo.get(key);
    if (g) return g;
    const parts = [];
    const R = 0.24 * scale, hubR = 0.055 * scale;
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const put = function (geo, x, y, z, rx, ry, rz, sx, sy, sz) {
      const c = geo.index ? geo.toNonIndexed() : geo.clone();
      e.set(rx || 0, ry || 0, rz || 0, "ZXY");
      q.setFromEuler(e);
      mtx.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx || 1, sy || 1, sz || 1));
      c.applyMatrix4(mtx);
      parts.push(c);
    };
    for (const o of offsets) {
      // hub along the shaft (z), with a tail cone astern of it
      put(new THREE.CylinderGeometry(hubR, hubR * 0.9, 0.17 * scale, 10), o[0], o[1], o[2], Math.PI / 2, 0, 0);
      put(new THREE.ConeGeometry(hubR * 0.9, 0.12 * scale, 10), o[0], o[1], o[2] - 0.145 * scale, -Math.PI / 2, 0, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const r = hubR + (R - hubR) * 0.5;
        // a blade is wide and thin, set at ~35 degrees of pitch about its own
        // radial axis, and rounded at the tip by being a squashed cylinder
        const blade = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
        blade.scale(0.16 * scale, R - hubR, 0.020 * scale);
        const c = blade.toNonIndexed();
        // (r128 BufferGeometry has no applyQuaternion — rotate by matrix)
        e.set(0, 0.62, 0, "XYZ"); c.applyMatrix4(mtx.makeRotationFromEuler(e));   // pitch
        c.translate(0, r, 0);
        e.set(0, 0, a, "XYZ"); c.applyMatrix4(mtx.makeRotationFromEuler(e));      // clock round the hub
        c.translate(o[0], o[1], o[2]);
        parts.push(c);
      }
    }
    g = concatGeos(parts);
    parts.forEach(function (p) { p.dispose(); });
    g._shared = true;
    _propGeo.set(key, g);
    return g;
  }
  function propGroup(scale, offsets) {
    const m = new THREE.Mesh(propGeometry(scale, offsets), M.bronze());
    m.name = "boat_prop";
    m.castShadow = false;
    m.userData.noMerge = true;
    return m;
  }

  // ---- UNDER THE BOAT: shafts, P-brackets, spade rudders, trim tabs --------
  // Every inboard hull in the fleet had a pair of screws hanging in the water
  // under the transom with nothing holding them: no shaft, no strut, no
  // rudder. From the beach that was invisible. From a shark it was a propeller
  // levitating under a boat. These are the running gear, read off the lofted
  // skin so every part lands on the plating it is bolted to.
  //
  // bottomYAt(stations, x, z): the height of the hull SKIN at half-breadth |x|
  // — the lowest y whose section is at least that wide.
  function bottomYAt(stations, x, z) {
    // on the centreline the keel point itself is the skin; a hair off it the
    // bisection lands just above the keel instead of returning "below keel"
    const ax = Math.max(0.03, Math.abs(x));
    let lo = -40, hi = 40;
    // bracket: keel .. sheer at this station
    let st = stations[0];
    for (let i = 0; i < stations.length; i++) { if (stations[i].z <= z) st = stations[i]; }
    lo = st.pts[0][0] - 0.5; hi = st.pts[st.pts.length - 1][0];
    if (hullSectionX(stations, z, lo) >= ax) return lo;
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) * 0.5;
      if (hullSectionX(stations, z, mid) >= ax) hi = mid; else lo = mid;
    }
    return hi;
  }
  // gear: { props: [[x, z]], r: prop radius (m), shaft: m of shaft forward
  //         of the hub, rudder: true|false, drop: extra hub depth }
  // Returns the prop hub points, already handed to ONE propGroup.
  function inboardGear(root, stations, gear) {
    const g = gear || {};
    const R0 = g.r || 0.3;
    const steel = M.chrome(), cast = M.bronze(), foil = M.foil();
    // THE DRAFT IS THE LOWEST POINT. A spec sheet's draft includes the
    // running gear, and water_float / the shallows read that number, so the
    // screws and rudders are fitted INSIDE it: the prop shrinks (to no less
    // than 60% of the asked size) before it is allowed to hang below the keel.
    let floor = Infinity;
    for (const st of stations) floor = Math.min(floor, st.pts[0][0]);
    const hubs = [];
    let r = R0;
    for (const p of g.props || []) {
      const room = bottomYAt(stations, p[0], p[1]) - floor;
      r = Math.min(r, clampN(room / 1.7, R0 * 0.8, R0));
    }
    const scale = r / 0.24;
    for (const p of g.props || []) {
      const x = p[0], zP = p[1];
      const hullAtProp = bottomYAt(stations, x, zP);
      const yP = hullAtProp - r * 1.12 - (g.drop || 0);
      const zS = zP + (g.shaft || r * 6);
      const yS = bottomYAt(stations, x, zS) + 0.03;
      // the shaft: from where it leaves the hull, down its rake to the hub
      addTubeBetween(root, [x, yS, zS], [x, yP, zP + 0.10 * scale], Math.max(0.025, r * 0.13), steel, 8);
      // the shaft log: a fairing where the shaft leaves the plating
      const log = addCyl(root, Math.max(0.05, r * 0.26), r * 1.4, x, yS - 0.02, zS - r * 0.5, cast, 8);
      log.rotation.x = Math.PI / 2 - Math.atan2(yS - yP, zS - zP);
      // THE P-BRACKET: a boss on the shaft just ahead of the screw, and two
      // struts splayed up to the bottom — the V you see under every twin.
      const zB = zP + r * 0.95;
      const f = (zB - zP) / Math.max(0.01, zS - zP);
      const yB = yP + (yS - yP) * f;
      const boss = addCyl(root, r * 0.20, r * 0.62, x, yB, zB, cast, 8);
      boss.rotation.x = Math.PI / 2;
      [1, -1].forEach(function (side) {
        const xt = x + side * r * 0.55;
        addTubeBetween(root, [x + side * r * 0.08, yB, zB], [xt, bottomYAt(stations, xt, zB) + 0.02, zB + r * 0.25], Math.max(0.02, r * 0.07), cast, 6);
      });
      // THE SPADE RUDDER astern of the screw: a stock out of the bottom and a
      // tapered blade that hangs a little deeper than the prop tip.
      if (g.rudder !== false) {
        const zR = zP - r * 1.55;
        const yTop = bottomYAt(stations, x, zR);
        const yBot = Math.max(yP - r * 1.05, floor - 0.05);
        const chord = r * 1.25;
        addPrism(root, Math.max(0.035, r * 0.12),
          [[zR - chord * 0.55, yBot - yTop + 0.00], [zR - chord * 0.65, -0.04], [zR + chord * 0.45, -0.04], [zR + chord * 0.30, yBot - yTop]].map(function (q2) { return [q2[0], q2[1]]; }),
          yTop, foil).position.x = x;
        addCyl(root, Math.max(0.02, r * 0.08), 0.24, x, yTop + 0.05, zR, steel, 6);
      }
      hubs.push([x, yP, zP]);
    }
    if (hubs.length) root.add(propGroup(scale, hubs));
    return hubs;
  }
  // Two stainless plates on the transom bottom, hinged at the hull and
  // cocked down a few degrees, each with its ram. Every planing hull has them.
  function trimTabs(root, stations, halfSpread, w, chord) {
    const z0 = stations[0].z;
    const steel = M.chrome(), ram = M.grey();
    [1, -1].forEach(function (side) {
      const x = side * halfSpread;
      const y = bottomYAt(stations, x, z0 + 0.05);
      const tab = addBox(root, w, 0.02, chord, x, y - 0.02, z0 - chord * 0.5, steel);
      tab.rotation.x = 0.10;
      addTubeBetween(root, [x, y + 0.34, z0 - 0.03], [x, y - 0.01, z0 - chord * 0.8], 0.028, ram, 6);
    });
  }

  // Port red / starboard green at the bow, white astern, white masthead.
  // COLREGs: red to port (+x here), green to starboard (-x) — the same sign
  // convention makeBoat() established.
  function navLights(root, halfBeam, y, zBow, zStern, mastY) {
    const s = Math.max(0.05, halfBeam * 0.024);
    addBox(root, s, s * 0.9, s * 1.4, halfBeam * 0.97, y, zBow, M.navPort());
    addBox(root, s, s * 0.9, s * 1.4, -halfBeam * 0.97, y, zBow, M.navStbd());
    addBox(root, s, s * 0.9, s, 0, y, zStern, M.navWhite());
    if (mastY != null) addBox(root, s, s * 1.2, s, 0, mastY, zBow * 0.35, M.navWhite());
  }

  // ---- THE LOFT BRIDGE -----------------------------------------------------
  // world/hull_loft.js parses immediately before this file and owns the ONE
  // primitive that draws a hull as a surface instead of a stack of prisms.
  // Read lazily and feature-detected at CALL time so a build that drops
  // hull_loft.js still boots (it just gets no lofted hulls).
  function LOFT() { return CBZ.hullLoft || null; }
  // The hull SHELL: one lofted mesh, its own material, its own draw call.
  // Named so tools/visual-presets/boat-fleet.mjs can find the surface it is
  // auditing rather than guessing which merged bucket is the hull.
  // ---- HULL PAINT: antifouling, boot top, and a boat that has been in the sea
  // Every shell used to be ONE colour from the sheer to the keel: a white
  // bathtub, which is exactly what a hull bottom never is. From a shark's eye
  // the bottom is the whole boat, so the shell now carries its real paint
  // scheme as a function of HULL-LOCAL HEIGHT (the waterline is y = 0 across
  // the fleet): antifouling below the boot top, a boot stripe on the
  // waterline, gelcoat above — plus fouling. Slime in the top band under the
  // waterline, blotchy ablative wear, barnacle speckle, and a grime line on
  // the gelcoat just above the boot.
  //
  // WHY A SHADER AND NOT A SECOND MESH OR VERTEX COLOURS. A second mesh is a
  // second draw call per boat. Vertex colours break every consumer that
  // builds geometry of its own with the hull's material: sea_craft.js's bite
  // dices a chunk off the hull with cityShedSolid(box, hull.material), and a
  // box with no colour attribute under a vertexColors material renders BLACK
  // in r128. Painting off object-space position needs no attribute at all.
  // It paints FRONT faces only: an open boat's shell is double-sided and its
  // inside (below the sole of a skiff, say) is the liner, not the bottom.
  const _paintCache = new Map();
  const PAINT_VERT_HEAD = "varying vec3 vMhP;\n";
  const PAINT_FRAG_HEAD = [
    "varying vec3 vMhP;",
    "uniform vec3 uMhBottom; uniform vec3 uMhBoot; uniform vec4 uMhBand; uniform vec2 uMhDirt;",
    "float mhH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
    "float mhN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(mhH(i), mhH(i + vec2(1.0, 0.0)), f.x), mix(mhH(i + vec2(0.0, 1.0)), mhH(i + vec2(1.0, 1.0)), f.x), f.y); }",
    "",
  ].join("\n");
  // uMhBand = (boot bottom = top of the antifouling, boot top, slime depth, boot on)
  // uMhDirt = (fouling 0..1, feature scale: 1 for a runabout, larger for a ship)
  const PAINT_FRAG_BODY = [
    "if (gl_FrontFacing) {",
    "  vec3 P = vMhP / uMhDirt.y;",
    "  float wl = uMhBand.x / uMhDirt.y, bt = uMhBand.y / uMhDirt.y, sd = uMhBand.z / uMhDirt.y;",
    "  float e = 0.012;",
    "  float n1 = mhN(P.xz * vec2(1.7, 0.55) + P.y * 2.0);",
    "  float n2 = mhN(vec2(P.z * 0.35, P.y * 9.0 + P.x * 0.7));",
    "  float below = 1.0 - smoothstep(wl - e, wl + e, P.y);",
    "  vec3 bot = uMhBottom * (0.80 + 0.32 * n1);",
    "  float slime = (1.0 - smoothstep(0.0, sd, wl - P.y)) * uMhDirt.x;",
    "  bot = mix(bot, vec3(0.19, 0.22, 0.11), slime * (0.40 + 0.45 * n2));",
    // barnacles: sparse ROUND dots jittered in 11 cm cells, not a grid of squares
    "  vec2 cc = P.xz * 9.0 + vec2(P.y * 5.0, 0.0); vec2 ci = floor(cc);",
    "  vec2 cf = fract(cc) - 0.5 - (vec2(mhH(ci), mhH(ci + 7.1)) - 0.5) * 0.6;",
    "  float spk = step(0.82, mhH(ci + 3.3)) * (1.0 - smoothstep(0.10, 0.17, length(cf))) * uMhDirt.x * 0.32;",
    "  bot = mix(bot, vec3(0.58, 0.57, 0.50), spk);",
    "  float boot = smoothstep(wl - e, wl + e, P.y) * (1.0 - smoothstep(bt - e, bt + e, P.y)) * uMhBand.w;",
    "  vec3 c = diffuseColor.rgb;",
    "  float grime = (1.0 - smoothstep(0.0, 0.16, P.y - bt)) * step(bt, P.y) * uMhDirt.x * 0.24 * n2;",
    "  c *= 1.0 - grime;",
    "  c = mix(c, uMhBoot, boot);",
    "  diffuseColor.rgb = mix(c, bot, below);",
    "}",
  ].join("\n");
  // The program cache key carries a hash of the shader text, so an edited
  // paint shader can never be served from a program compiled off the old one.
  const PAINT_KEY = (function () {
    let h = 2166136261;
    const t = PAINT_FRAG_HEAD + PAINT_FRAG_BODY;
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return "mh-hullpaint-" + (h >>> 0).toString(36);
  })();
  // paint: { bottom: hex, boot: hex|null, bootH: m, bootY: m (top of the
  //          antifouling, default 0), slime: m, dirt: 0..1, scale: m }
  // Omitted -> a fouled, darkened version of the gelcoat and no boot stripe:
  // any shell anybody lofts has been in the water, even one nobody painted.
  function paintedHullMat(src, paint) {
    if (!src || paint === false) return src;
    const p = paint || {};
    const base = src.color ? src.color.clone() : new THREE.Color(0xdddddd);
    const bottom = p.bottom != null ? new THREE.Color(p.bottom)
      : new THREE.Color(base.r * 0.52, base.g * 0.55, base.b * 0.48);
    const bootOn = p.boot != null;
    const boot = new THREE.Color(bootOn ? p.boot : 0x000000);
    const scale = p.scale != null ? p.scale : 1;
    const y0 = p.bootY != null ? p.bootY : 0;
    const band = new THREE.Vector4(y0, y0 + (bootOn ? (p.bootH != null ? p.bootH : 0.07 * scale) : 0),
      p.slime != null ? p.slime : 0.28 * scale, bootOn ? 1 : 0);
    const dirt = new THREE.Vector2(p.dirt != null ? p.dirt : 0.8, scale);
    const key = src.uuid + "|" + bottom.getHex() + "|" + boot.getHex() + "|" + band.toArray().join(",") + "|" + dirt.toArray().join(",");
    let m = _paintCache.get(key);
    if (m) return m;
    m = src.clone();
    m._shared = true;
    m.userData = Object.assign({}, src.userData, { hullPaint: true, baseMat: src });
    const prev = src.onBeforeCompile;
    const prevKey = src.customProgramCacheKey ? src.customProgramCacheKey() : "";
    m.onBeforeCompile = function (shader, renderer) {
      if (typeof prev === "function") prev.call(this, shader, renderer);
      shader.uniforms.uMhBottom = { value: bottom };
      shader.uniforms.uMhBoot = { value: boot };
      shader.uniforms.uMhBand = { value: band };
      shader.uniforms.uMhDirt = { value: dirt };
      shader.vertexShader = PAINT_VERT_HEAD + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\n  vMhP = position;");
      shader.fragmentShader = PAINT_FRAG_HEAD + shader.fragmentShader.replace(
        "#include <color_fragment>", "#include <color_fragment>\n" + PAINT_FRAG_BODY);
    };
    // One program for every painted shell of a material type: the scheme is
    // uniforms, not code, so twenty hulls do not compile twenty shaders.
    m.customProgramCacheKey = function () { return PAINT_KEY + "|" + prevKey; };
    _paintCache.set(key, m);
    return m;
  }

  // The fleet's paint schemes, named so a builder's STRAKES and appendages
  // can wear exactly the shell's paint (a spray rail below the waterline is
  // antifouled like the plating it is moulded into, not bare white gelcoat).
  const SB_PAINT = { bottom: 0x1f3552, boot: 0x1574d6, bootH: 0.06, dirt: 0.55, slime: 0.16, scale: 0.8 };
  const CC_PAINT = { bottom: 0x6f2a22, boot: 0x16191d, bootH: 0.07, dirt: 0.8, slime: 0.20, scale: 0.9 };
  const CR_PAINT = { bottom: 0x25282c, boot: 0x1d2b3a, bootH: 0.13, dirt: 0.75, slime: 0.30, scale: 1.2 };
  const DV_PAINT = { bottom: 0x243f63, boot: 0x14181d, bootH: 0.10, dirt: 0.85, slime: 0.28, scale: 1.1 };
  const YT_PAINT = { bottom: 0x5d2320, boot: 0x1d2b3a, bootH: 0.24, bootY: 0.02, dirt: 0.55, slime: 0.45, scale: 2.0 };
  function loftHull(root, stations, material, o) {
    const L = LOFT();
    if (!L) return null;
    const m = L.mesh(stations, paintedHullMat(material, o && o.paint), o);
    if (!m) return null;
    m.name = "hull_surface";
    m.castShadow = false;
    m.userData.hullSurface = true;
    // NEVER merged. mergeByMaterial() batches by material id, so the moment a
    // fitting shares the hull's paint the shell stops being an addressable
    // mesh and a tool's `faceted` audit (CBZ.hullLoft.audit, half of what the
    // shell cost while every hull took it) starts measuring boxes bolted to it.
    m.userData.noMerge = true;
    root.add(m);
    return m;
  }

  // ---- FITTINGS ON A LOFTED SKIN -------------------------------------------
  // outline() answers "where is the SHEER". Everything below the sheer — a
  // boot stripe, a rubbing strake, a hull window, a bow-thruster tunnel, a
  // spray rail — needs "where is the skin at THIS height", and guessing that
  // is how a window ends up floating 8 cm off a hull that got narrower toward
  // the bow. These read it off the same stations the shell was lofted from, so
  // a fitting cannot disagree with the surface it is bolted to.
  function nz(v) { return (typeof v === "number" && isFinite(v)) ? v : 0; }
  function stationX(st, y) {
    const p = st.pts;
    if (y <= p[0][0]) return Math.abs(p[0][1]);
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], c = p[i + 1];
      if (y <= c[0]) {
        const d = c[0] - a[0];
        const f = Math.abs(d) > 1e-6 ? (y - a[0]) / d : 0;
        return Math.abs(a[1]) + (Math.abs(c[1]) - Math.abs(a[1])) * f;
      }
    }
    return Math.abs(p[p.length - 1][1]);
  }
  // Half-width of the lofted skin at (z, y). Clamps to the ends of a section.
  function hullSectionX(stations, z, y) {
    if (!Array.isArray(stations) || !stations.length) return 0;
    const N = stations.length;
    if (N === 1 || z <= stations[0].z) return stationX(stations[0], y);
    if (z >= stations[N - 1].z) return stationX(stations[N - 1], y);
    for (let i = 0; i < N - 1; i++) {
      if (z <= stations[i + 1].z) {
        const dz = stations[i + 1].z - stations[i].z;
        const f = Math.abs(dz) > 1e-6 ? (z - stations[i].z) / dz : 0;
        return stationX(stations[i], y) * (1 - f) + stationX(stations[i + 1], y) * f;
      }
    }
    return stationX(stations[N - 1], y);
  }
  // A run of points ON the skin, z0 -> z1. `y` is a height or a function of z;
  // `outset` pushes the run proud of the plating (a strake stands off, a boot
  // stripe is painted flush). Feed it to CBZ.hullLoft.strip().
  function skinRun(stations, side, z0, z1, y, outset, step) {
    const pts = [];
    const n = Math.max(2, Math.round(Math.abs(z1 - z0) / Math.max(0.05, step || 0.6)));
    for (let i = 0; i <= n; i++) {
      const z = z0 + (z1 - z0) * (i / n);
      const yy = (typeof y === "function") ? y(z) : y;
      pts.push([side * (hullSectionX(stations, z, yy) + (outset || 0)), yy, z]);
    }
    return pts;
  }
  // The CHINE — or, on a round hull, the turn of the bilge: the point each
  // station itself calls the corner. A spray rail goes here and nowhere else.
  function chineRun(stations, side, outset, dy) {
    const pts = [];
    for (const st of stations) {
      const i = (typeof st.chine === "number") ? st.chine : 0;
      const p = st.pts[Math.min(Math.max(0, i), st.pts.length - 1)];
      const x = Math.abs(p[1]);
      if (x < 1e-3) continue;
      pts.push([side * (x + (outset || 0)), p[0] + (dy || 0), st.z + nz(p[2])]);
    }
    return pts;
  }
  function skinNormal(stations, side, z, y) {
    const d = 0.28;
    const Xz = (hullSectionX(stations, z + d, y) - hullSectionX(stations, z - d, y)) / (2 * d);
    const Xy = (hullSectionX(stations, z, y + d) - hullSectionX(stations, z, y - d)) / (2 * d);
    const v = new THREE.Vector3(side, -Xy, -Xz);
    return v.lengthSq() > 1e-9 ? v.normalize() : new THREE.Vector3(side, 0, 0);
  }
  // Face a mesh's local +X along the skin normal while its local +Z keeps
  // running fore-and-aft. setFromUnitVectors on its own is DEGENERATE on the
  // port side — a 180-degree turn has no preferred axis — and stands the panel
  // on end, which is how you get a hull window mounted vertically.
  function orientToSkin(m, n) {
    const X = n.clone().normalize();
    const Z = new THREE.Vector3(0, 0, 1);
    Z.addScaledVector(X, -Z.dot(X));
    if (Z.lengthSq() < 1e-8) { Z.set(0, 1, 0); Z.addScaledVector(X, -X.y); }
    Z.normalize();
    const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  }
  // A flat fitting ON the topsides: a hull window, a dark inset panel, a name
  // board. `len` runs fore/aft, `h` is vertical, the face is the skin normal.
  function hullPanel(root, stations, side, z, y, len, h, material, o) {
    o = o || {};
    const x = hullSectionX(stations, z, y) + (o.outset == null ? 0.012 : o.outset);
    const m = addBox(root, o.thick || 0.05, h, len, side * x, y, z, material);
    orientToSkin(m, skinNormal(stations, side, z, y));
    return m;
  }
  // A round fitting ON the topsides: a bow-thruster tunnel, a porthole, an
  // anchor pocket. Its axis is the skin normal, which a bare cylinder cannot
  // be given without composing two rotations by hand and getting one wrong.
  const _axisZ = new THREE.Vector3(0, 0, 1);
  function hullDisc(root, stations, side, z, y, r, material, o) {
    o = o || {};
    const x = hullSectionX(stations, z, y) + (o.outset == null ? 0.01 : o.outset);
    const m = new THREE.Mesh(cylGeo(r, r, o.thick || 0.06, o.seg || 14), material);
    m.position.set(side * x, y, z);
    m.castShadow = false;
    // A cylinder's axis is its local +Y, so the skin basis is composed with a
    // quarter turn that sends +Y to +X FIRST. Parenting it inside a rotated
    // Group would work too and would cost a draw call per porthole, because
    // mergeByMaterial() only ever batches a group's direct mesh children.
    orientToSkin(m, skinNormal(stations, side, z, y));
    m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(_axisZ, -Math.PI / 2));
    root.add(m);
    return m;
  }
  // A quad-grid SURFACE from rows of points: a bulwark, a side deck that
  // follows the deck edge, a whaleback, a coaming. Every one of those is a
  // ribbon in the real world and a row of stepped boxes in this game, and the
  // stepping is the artefact. rows[i][k] = [x, y, z]; all rows the same length.
  function sheet(root, rows, material, o) {
    o = o || {};
    if (!Array.isArray(rows) || rows.length < 2) return null;
    const cols = rows[0].length;
    if (cols < 2) return null;
    for (const r of rows) if (!r || r.length !== cols) return null;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < rows.length; i++) {
      for (let k = 0; k < cols; k++) {
        const p = rows[i][k];
        pos.push(p[0], p[1], p[2]);
        uv.push(k / (cols - 1), i / (rows.length - 1));
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let k = 0; k < cols - 1; k++) {
        const A = i * cols + k, B = A + 1, C = A + cols, D = C + 1;
        if (o.flip) idx.push(A, B, C, B, D, C);
        else idx.push(A, C, B, B, C, D);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, material);
    m.castShadow = false;
    root.add(m);
    return m;
  }
  function ribbon(root, lower, upper, material, o) { return sheet(root, [lower, upper], material, o); }
  // A BULWARK: the outboard plate, the inboard liner and the capping, all
  // following the sheer. Two ribbons wound opposite ways is what makes it
  // solid from the deck AND from the water without a double-sided material.
  function bulwark(root, out, side, z0, z1, h, thick, outMat, inMat, capMat, step) {
    const lowO = [], upO = [], lowI = [], upI = [];
    const n = Math.max(3, Math.round(Math.abs(z1 - z0) / Math.max(0.2, step || 0.8)));
    for (let i = 0; i <= n; i++) {
      const z = z0 + (z1 - z0) * (i / n);
      const y = out.sheerYAt(z), hb = out.halfBeamAt(z);
      const xo = side * Math.max(0.05, hb - 0.02), xi = side * Math.max(0.04, hb - 0.02 - thick);
      lowO.push([xo, y - 0.06, z]); upO.push([xo, y + h, z]);
      lowI.push([xi, y - 0.06, z]); upI.push([xi, y + h, z]);
    }
    ribbon(root, lowO, upO, outMat, { flip: side < 0 });
    ribbon(root, lowI, upI, inMat || outMat, { flip: side > 0 });
    ribbon(root, upI, upO, capMat || outMat, { flip: side < 0 });
    return { top: upO };
  }
  // A rail that FOLLOWS the sheer. addRail() draws a straight run at one
  // height: right on a flat sheer, floating at both ends of a real one.
  function sheerRail(root, out, side, z0, z1, dy, material, o) {
    o = o || {};
    const L = LOFT();
    const h = o.height == null ? 0.92 : o.height;
    const inset = o.inset == null ? 0.10 : o.inset;
    const n = Math.max(2, Math.round(Math.abs(z1 - z0) / (o.spacing || 1.7)));
    const top = [], mid = [];
    for (let i = 0; i <= n; i++) {
      const z = z0 + (z1 - z0) * (i / n);
      const x = side * Math.max(0.05, out.halfBeamAt(z) - inset);
      const y = out.sheerYAt(z) + (dy || 0);
      addBox(root, 0.05, h, 0.05, x, y + h * 0.5, z, material);
      top.push([x, y + h, z]);
      mid.push([x, y + h * 0.52, z]);
    }
    if (L) {
      [[top, 0.028], [mid, 0.022]].forEach(function (r) {
        const s = L.strip(r[0], r[1], material, { segments: Math.max(8, n * 4), radial: 5 });
        if (s) { s.castShadow = false; root.add(s); }
      });
    }
    return top;
  }
  // A RAKED STEM, expressed the way the loft already expresses a raked
  // transom: a per-point z offset on the forward stations. Positive `rake`
  // leans the top of the stem AFT — the reverse/plumb-negative stem every
  // modern sport cruiser wears; negative leans it forward.
  function rakeStem(stations, rake, reach) {
    const N = stations.length;
    if (N < 2 || !(Math.abs(rake) > 1e-4)) return stations;
    const z1 = stations[N - 1].z, z0 = stations[0].z;
    const span = Math.max(0.001, Math.abs(z1 - z0) * (reach == null ? 0.28 : reach));
    const t = Math.tan(rake);
    for (const st of stations) {
      const f = clampN((st.z - (z1 - span)) / span, 0, 1);
      if (f <= 0) continue;
      const yk = st.pts[0][0];
      for (const p of st.pts) p[2] = nz(p[2]) - (p[0] - yk) * t * f * f;
    }
    return stations;
  }
  // ROUND FORWARD, HARD-CHINED AFT — every semi-displacement hull ever drawn.
  // stationsFromLines() takes ONE bilge exponent for the whole boat, so this
  // re-solves each station's bilge curve with its own exponent, blended along
  // the length. The point COUNT and the chine index are untouched, so the
  // loft's quad grid survives; only the shape of the turn changes.
  function warpBilge(stations, nAft, nFwd, t0, t1) {
    const N = stations.length;
    for (let i = 0; i < N; i++) {
      const st = stations[i], p = st.pts;
      if (typeof st.chine !== "number" || st.chine < 2) continue;
      const t = N > 1 ? i / (N - 1) : 0;
      const u = clampN((t - t0) / Math.max(1e-3, t1 - t0), 0, 1);
      const nb = Math.max(1.2, nAft + (nFwd - nAft) * (u * u * (3 - 2 * u)));
      const c = st.chine, ym = p[c][0], xm = Math.abs(p[c][1]), yk = p[0][0];
      if (!(xm > 1e-4) || !(ym - yk > 1e-4)) continue;
      for (let k = 0; k <= c; k++) {
        const fr = k / c;
        p[k][1] = xm * fr;
        p[k][0] = ym - (ym - yk) * Math.pow(Math.max(0, 1 - Math.pow(fr, nb)), 1 / nb);
      }
    }
    return stations;
  }

  // ---- THE OUTBOARD --------------------------------------------------------
  // Every open boat in the fleet had its own four-boxes-on-the-transom motor,
  // and every one of them was a different shape. An outboard is a real object:
  // a cowl, a mid-section, a gearcase with a torpedo bullet, an anti-
  // ventilation plate, a skeg and a tilt bracket bolted to the transom. This
  // is that object once, sized off horsepower.
  //
  // It deliberately does NOT add the screw: propGroup() names its group
  // "boat_prop" and cityUpdatePlayerCarVisual resolves that name ONCE, so a
  // twin-engine boat must build ONE prop group with two offsets. outboard()
  // therefore returns where its screw goes and the caller collects them.
  // `y` IS THE ANTI-VENTILATION PLATE, and that is the whole point of the
  // signature: on a real boat that plate sits level with the hull's bottom at
  // the transom, and the shaft length is chosen to put it there. Pass the
  // hull's KEEL height at the stern (outline().keelYAt) and the motor mounts
  // itself correctly on any transom instead of being nudged until it looks
  // right — which is how the fleet ended up with props spinning in mid-air
  // half a metre above the water.
  function outboard(root, x, y, z, hp) {
    // TWO SCALES, and conflating them is what buried the last motor inside the
    // transom: an outboard's POWERHEAD grows with horsepower, but its SHAFT
    // does not — 15", 20" and 25" are the only lengths there are, and a 40 hp
    // and a 300 hp on the same transom put their cavitation plates in exactly
    // the same place. So girth scales with hp^(1/3) and the leg is a constant
    // 0.72 m from the plate up to the mounting bracket.
    const s = clampN(Math.pow(Math.max(2, hp || 90) / 90, 1 / 3), 0.6, 1.5);
    const SHAFT = 0.72;
    const cowl = M.dark(), leg = M.grey(), plate = M.chrome();
    const g = new THREE.Group();
    g.position.set(x || 0, y || 0, z || 0);
    // gearcase: a torpedo with a skeg, not a slab
    const bullet = addCyl(g, 0.072 * s, 0.50 * s, 0, -0.12 * s, -0.06 * s, leg, 10);
    bullet.rotation.x = Math.PI / 2;
    addBox(g, 0.11 * s, 0.24 * s, 0.30 * s, 0, 0.02 * s, -0.02 * s, leg);
    addBox(g, 0.28 * s, 0.022 * s, 0.32 * s, 0, 0, -0.06 * s, plate);            // anti-vent plate
    addBox(g, 0.042 * s, 0.19 * s, 0.20 * s, 0, -0.25 * s, 0.02 * s, leg);       // skeg
    // the leg: a fixed-length column from the plate up to the transom bracket
    addBox(g, 0.15 * s, SHAFT - 0.08, 0.22 * s, 0, 0.06 + (SHAFT - 0.08) * 0.5, -0.02 * s, leg);
    addBox(g, 0.30 * s, 0.34, 0.10, 0, SHAFT - 0.04, 0.15 * s, plate);           // transom bracket
    addCyl(g, 0.035, 0.30 * s, 0, SHAFT - 0.04, 0.15 * s, plate, 8).rotation.z = Math.PI / 2;
    // powerhead
    addBox(g, 0.42 * s, 0.09, 0.56 * s, 0, SHAFT + 0.10, -0.06 * s, leg);        // lower pan
    addBox(g, 0.40 * s, 0.42 * s, 0.54 * s, 0, SHAFT + 0.16 + 0.21 * s, -0.06 * s, cowl);
    root.add(g);
    return {
      group: g, scale: s,
      propAt: [x || 0, (y || 0) - 0.12 * s, (z || 0) - 0.34 * s],
      top: (y || 0) + SHAFT + 0.16 + 0.42 * s,
    };
  }
  function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Open working boats share construction details. Take every width from
  // the section at its actual height so ribs, thwarts and lights stay on
  // the boat as the flare changes. Fixture coordinates are in hull space.
  function* workboat(b,st,o,m) {
    const H=LOFT(), out=H.outline(st), z0=-o.l*.5, z1=-z0, y=o.floor;
    const sheer=z=>out.sheerYAt(z), hb=z=>out.halfBeamAt(z);
    const half=(z,h)=>hullSectionX(st,z,h), dark=M.dark(), chrome=M.chrome();
    const rim=Math.max(o.l*.285,o.seats[o.seats.length-1][0]+.632), stern=z0+.036;
    const sole=[];
    for(let i=0;i<=15;i++){
      const z=stern+(rim-stern)*i/15, x=half(z,y);
      sole.push([[-x,y,z],[x,y,z]]);
    }
    markFixture(b,sheet(b,sole,m.liner),"sole");
    const deck=[];
    for(let i=0;i<=9;i++){
      const z=rim+(z1-rim)*i/9, x=hb(z);
      deck.push([[-x,sheer(z)-.048,z],[0,sheer(z)-.022,z],[x,sheer(z)-.048,z]]);
    }
    markFixture(b,sheet(b,deck,m.liner),"foredeck");
    const xend=hb(rim);
    addBox(b,2*xend,sheer(rim)-y-.034,.044,0,(sheer(rim)+y-.034)/2,rim,m.liner);
    for(let i=-3;i<=3;i++){
      const x=i*o.w*.088, k=rim-(Math.abs(i)*.087+.23);
      addBox(b,.02,.011,k-stern,x,y+.005,(k+stern)*.5,m.frame);
    }
    addBox(b,hb(stern)*1.98,.071,.088,0,sheer(stern)-.033,stern,m.frame);
    const frames=o.seats.map(a=>a[0]).concat([z0+.32,rim-.18]);
    for(const side of [-1,1]){
      for(const z of frames) {
        const bot=side*(half(z,y)-.024), top=side*(hb(z)-.027);
        addTubeBetween(b,[bot,y,z],[top,sheer(z),z],.035,m.frame,5);
      }
      // A faded boot stripe, coating chipped through to primer. The
      // chips are short ribbons in the same batched paint as the deck.
      const path=(d,pad)=>skinRun(st,side,stern,z1-.012,z=>sheer(z)-d,pad,.185);
      ribbon(b,path(.213,.013),path(.083,.013),m.stripe,{flip:side<0});
      ribbon(b,path(.248,.011),path(.222,.011),m.light,{flip:side<0});
      for(let i=0;i<11;i++){
        const z=(i-5)*o.l*.078, h=sheer(z)-.147+.056*Math.sin(11*i+side);
        const dx=.042+.088*(1+Math.sin(7*i));
        const line=(p,t)=>[side*(half(p,t)+.022),t,p];
        ribbon(b,[line(z-dx,h),line(z+.035,h-.014),line(z+dx,h)],
          [line(z-dx,h+.006),line(z,h+.017),line(z+dx,h+.001)],i%3?m.liner:m.frame,{flip:side<0});
      }
      const rub=H.strip(path(.049,.012),.031,dark,{segments:27,radial:5});
      const cap=H.strip(path(-.006,-.018),.034,m.frame,{segments:27,radial:5});
      for(const rail of [rub,cap]) if(rail){rail.castShadow=false;b.add(rail);}
      const z=rim+.057, x=side*(hb(z)-.06);
      addBox(b,.094,.066,.182,x,sheer(z)-.006,z,dark);
      addBox(b,.081,.061,.122,x,sheer(z)+.051,z,side>0?M.navPort():M.navStbd());
      yield;
    }
    // Splits down the centre of the planks, knees over frames and
    // visible bolts. The seat tops are the registry's authored heights.
    for(const [z,h] of o.seats) {
      const hw=Math.min(half(z-.18,h),half(z+.18,h))-.021;
      addFixtureBox(b,"thwart",hw*2,.045,.35,0,h-.0225,z,m.wood);
      addBox(b,hw*2,.002,.009,0,h,z+.033,dark);
      for(const s of [-1,1]){
        addBox(b,.073,h-y-.045,.245,s*(hw-.071),y+(h-y-.045)*.5,z,m.frame);
        addCyl(b,.018,.012,s*(hw-.071),h,z+.082,chrome,6);
      }
    }
    const cz=z1-o.l*.116, cy=sheer(cz)-.017;
    for(const s of [-1,1])addBox(b,.031,.062,.04,s*.051,cy+.025,cz,chrome);
    addFixtureBox(b,"bow-cleat",.196,.032,.042,0,cy+.061,cz,chrome);
    addTubeBetween(b,[0,sheer(stern),stern],[0,sheer(stern)+.201,stern],.019,chrome,6);
    addBox(b,.066,.07,.066,0,sheer(stern)+.212,stern,M.navWhite());
    yield;
    const props=[];
    for(const x of o.engines){
      const ob=outboard(b,x,out.keelYAt(z0)+.04,z0-.197,o.hp);
      // Fixed parts have no separate transform after the build. Feed
      // them into the hull's batches. Only the screw handle must move.
      for(const child of ob.group.children.slice()){
        child.position.add(ob.group.position);b.add(child);
      }
      b.remove(ob.group);
      props.push(ob.propAt);
      const a=ob.group.position, w=ob.scale;
      addBox(b,.414*w,.054,.556*w,x,ob.top-.132,a.z-.06*w,m.stripe);
      for(let k=0;k<3;k++)addBox(b,.241*w,.018,.021,x,ob.top-.193-.036*k,a.z-.334*w,m.frame);
      addBox(b,.262,.318,.149,x,sheer(stern)-.165,z0-.045,m.frame);
      const grip=[x===0?.20:x,Math.max(sheer(stern),ob.top)+.053,o.seats[0][0]-.176];
      const joint=[x,grip[1],stern+.097];
      addTubeBetween(b,[x,ob.top-.068,a.z],joint,.037,dark,6);
      markFixture(b,addTubeBetween(b,joint,grip,.021,m.frame,7),"tiller");
      addTubeBetween(b,[grip[0],grip[1],grip[2]-.194],grip,.034,dark,6);
    }
    b.add(propGroup(o.hp>40?.62:.55,props));
    return {sheer,hb,half,rim};
  }

  // ============================================================
  //  3b. THE KIT — the drawing surface every OTHER hull author uses
  // ============================================================
  // BLOCK LAW. city/yachts.js needs exactly the helpers above: the same cached
  // materials (or it becomes raw-material construction #567), the same cached
  // box/prism/cylinder geometry, the same rail/stair grammar, the same
  // merge-by-material pass that keeps a whole vessel inside a handful of draw
  // calls, and the same `finish()` nesting that stops city/vehicles.js's
  // buildUnifiedCar dropping a black interior shell inside a superyacht.
  //
  // Publishing it is what makes a new hull a ROW rather than a second copy of
  // this file. It is deliberately the PRIVATE surface verbatim — no wrapper, no
  // adapter — so a consumer that draws through it draws exactly what the fleet
  // below draws.
  //
  // LOAD ORDER, and it is the whole reason this is a lazy read: city/yachts.js
  // parses at index.html:969 and this file at :1333, so `CBZ.marineHulls.kit`
  // does not exist when yachts.js runs its IIFE. Every consumer therefore reads
  // it INSIDE its build() — which is only ever called when a hull is actually
  // spawned, long after boot.
  const KIT = {
    THREE: THREE,
    roleMat: roleMat, sharedMat: sharedMat, glassMat: glassMat, chromeMat: chromeMat,
    boxGeo: boxGeo, prismGeo: prismGeo, cylGeo: cylGeo,
    addBox: addBox, addPrism: addPrism, addCyl: addCyl,
    addTubeBetween: addTubeBetween,
    declareRoom: declareRoom, markFixture: markFixture,
    addFixtureBox: addFixtureBox, addFixtureCyl: addFixtureCyl, addWheel: addWheel,
    addSeat: addSeat, addTable: addTable, addCabinet: addCabinet, addScreen: addScreen, addCompass: addCompass,
    addCabinShell: addCabinShell,
    addRail: addRail, addStairs: addStairs, stairDecks: stairDecks, addSlab: addSlab,
    mergeByMaterial: mergeByMaterial, finish: finish,
    M: M, propGroup: propGroup, navLights: navLights,
    // THE LOFT. Every hull author reaches the surface primitive through here
    // (or through window.CBZ.hullLoft directly — same object, read lazily).
    loft: LOFT, loftHull: loftHull, outboard: outboard, workboat: workboat,
    // FITTINGS ON THE SKIN. A hull author who lofts a shell and then bolts
    // boxes on at guessed offsets has drawn half a boat; these are how the
    // other half stays attached to it.
    hullSectionX: hullSectionX, skinRun: skinRun, chineRun: chineRun,
    hullPanel: hullPanel, hullDisc: hullDisc,
    sheet: sheet, ribbon: ribbon, bulwark: bulwark, sheerRail: sheerRail,
    rakeStem: rakeStem, warpBilge: warpBilge,
    // UNDER THE BOAT (2026-09-27): the paint and the running gear a shark sees.
    paintedHullMat: paintedHullMat, bottomYAt: bottomYAt,
    inboardGear: inboardGear, trimTabs: trimTabs,
  };
  CBZ.marineHulls.kit = KIT;
  // The named parts a hull author reuses verbatim. Same surface as KIT, split
  // out because "give me the outboard" should not require knowing that the
  // whole drawing kit exists.
  CBZ.marineHulls.parts = {
    outboard: outboard, propGroup: propGroup, navLights: navLights,
    loftHull: loftHull, loft: LOFT,
  };

  // ---- THE DEFERRED REGISTRATION QUEUE -------------------------------------
  // Same load-order fact, the other way round: a file that parses BEFORE this
  // one cannot call register(). It pushes a register-shaped record onto
  // CBZ.marineHullPending instead and this drains it in section 4, so the hull
  // is derived, registered, priced and pushed into the economy by exactly the
  // code path the authored fleet uses. Nothing gets a second registration
  // function. A file that parses AFTER us simply calls register() directly and
  // then CBZ.marineHulls.pushEconomy() to catch the catalog up.
  if (!Array.isArray(CBZ.marineHullPending)) CBZ.marineHullPending = [];
  function drainPending() {
    const q = CBZ.marineHullPending;
    if (!Array.isArray(q)) return 0;
    let n = 0;
    while (q.length) {
      const e = q.shift();
      if (!e || !e.key || REG.has(e.key)) continue;
      try { if (register(e.key, e)) n++; } catch (err) { /* one bad row must never cost the fleet */ }
    }
    return n;
  }

  // ---- KAYAK — Sandbar 14 (4.2 m sit-on-top sea kayak) ---------------------
  // The smallest hull in the game and the one that proves the primitive: a
  // kayak is ALL surface. Round bilge, no chine anywhere, a cambered deck
  // welded to the sheer, a rockered keel and ends that sweep up out of the
  // water. There is nothing on it a box could have drawn.
  //
  // It is PADDLED. No engine, no prop, rudder-style steering — the registry
  // carries craft, not just motorboats.
  const buildKayak = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 4.2, W = 0.72, FB = 0.28;
    const hull = M.kayakHull(), deck = M.kayakDeck(), dark = M.dark();
    const grey = M.grey(), pad = M.pad(), chrome = M.chrome();
    declareRoom(b, "kayak-well", "Seat well");
    const HL = LOFT();
    const lines = {
      loa: L, beam: W, draft: 0.12, freeboard: FB,
      sheerBow: 0.20, sheerStern: 0.14,          // upswept ends
      roundBilge: true, bilgeN: 2.6, tumblehome: 18, flareBow: 0,
      transomRake: 0, maxBeamHeight: 0.62,
      midBody0: 0.30, midBody1: 0.62, transomBeamFrac: 0.62,
      entryPow: 1.35, rockerAft: 0.42, tKeel: 0.46, n: 21,
    };
    const CK = { z0: -0.34, z1: 0.62, halfW: 0.185 };
    let out = null;
    if (HL) {
      const st = HL.stationsFromLines(lines);
      loftHull(b, st, hull, { rings: 11, transom: "none", deck: true, deckCamber: 0.045, deckCols: 9, cockpit: CK,
        paint: { bottom: 0xb9520f, dirt: 0.18, slime: 0.05, scale: 0.5 } });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : W * 0.5);

    // THE SEAT WELL. A sit-on-top's well is a moulded tray a hand's width
    // below the deck, not a hole into the hull — so the hole in the deck gets
    // a floor, or you would be looking at the inside of the bottom.
    const wy = sheerAt(0.1) - 0.085;
    addBox(b, CK.halfW * 2 - 0.02, 0.035, CK.z1 - CK.z0 - 0.04, 0, wy, (CK.z0 + CK.z1) * 0.5, deck);
    for (const side of [1, -1]) {
      addBox(b, 0.03, 0.11, CK.z1 - CK.z0 - 0.04, side * (CK.halfW - 0.012), wy + 0.06, (CK.z0 + CK.z1) * 0.5, deck);
      yield;
    }
    addBox(b, CK.halfW * 2 - 0.02, 0.11, 0.03, 0, wy + 0.06, CK.z0 + 0.02, deck);
    addBox(b, CK.halfW * 2 - 0.02, 0.11, 0.03, 0, wy + 0.06, CK.z1 - 0.02, deck);
    // seat pad + backrest, thigh braces, moulded footwells
    addBox(b, 0.30, 0.05, 0.36, 0, wy + 0.05, -0.02, pad);
    const back = addBox(b, 0.30, 0.28, 0.05, 0, wy + 0.20, -0.26, pad);
    back.rotation.x = 0.22;
    markFixture(b, back, "seat-back");
    for (const side of [1, -1]) {
      addBox(b, 0.05, 0.07, 0.22, side * 0.16, wy + 0.10, 0.24, deck);   // thigh brace
      addBox(b, 0.11, 0.03, 0.13, side * 0.10, wy + 0.02, 0.50, grey);   // footwell pad
      yield;
    }
    yield;
    // SCUPPERS — the holes that make it a sit-on-top. Dark discs, not holes:
    // a real hole would be a 3 cm tube through a 1 cm shell nobody can see.
    [-0.20, 0.18, 0.44].forEach(function (z) {
      [1, -1].forEach(function (side) {
        const d = addCyl(b, 0.026, 0.012, side * 0.10, sheerAt(z) - 0.004, z, dark, 8);
        d.userData.marineFixture = "scupper";
      });
    });
    yield;
    // HATCHES fore and aft: a rim and a lid, both round.
    [[1.36, 0.115], [-1.05, 0.095]].forEach(function (h) {
      const z = h[0], r = h[1], y = sheerAt(z);
      addCyl(b, r + 0.018, 0.014, 0, y + 0.005, z, deck, 14);
      addCyl(b, r, 0.020, 0, y + 0.016, z, dark, 14);
      markFixture(b, addCyl(b, 0.020, 0.030, 0, y + 0.030, z + r * 0.55, grey, 8), "hatch-catch");
    });
    yield;
    // DECK LINES. Bungee cross-lacing on the foredeck and a perimeter line
    // aft, run through real pad-eyes and drawn with the loft's own strip().
    if (HL) {
      const lace = [];
      for (let i = 0; i < 5; i++) {
        const z = 0.86 + i * 0.20, s = i % 2 ? -1 : 1;
        lace.push([s * (hbAt(z) - 0.055), sheerAt(z) + 0.012, z]);
      }
      const l1 = HL.strip(lace, 0.008, dark, { segments: 40, radial: 5 });
      if (l1) { l1.castShadow = false; b.add(l1); }
      [1, -1].forEach(function (side) {
        const run = [];
        for (let i = 0; i <= 6; i++) {
          const z = -1.55 + i * 0.32;
          run.push([side * (hbAt(z) - 0.030), sheerAt(z) + 0.010, z]);
        }
        const l2 = HL.strip(run, 0.007, grey, { segments: 42, radial: 5 });
        if (l2) { l2.castShadow = false; b.add(l2); }
      });
      // carry toggles at both ends
      [L * 0.47, -L * 0.47].forEach(function (z) {
        const t = HL.strip([[0, sheerAt(z) + 0.02, z], [0, sheerAt(z) - 0.02, z + (z > 0 ? 0.10 : -0.10)]], 0.010, dark, { segments: 6, radial: 5 });
        if (t) { t.castShadow = false; b.add(t); }
      });
    }
    yield;
    // THE PADDLE, laid across the well the way it is actually carried: one
    // shaft athwartships, two feathered blades over the water either side.
    const paddle = new THREE.Group();
    paddle.position.set(0, sheerAt(0.72) + 0.055, 0.72);
    const shaft = addCyl(paddle, 0.017, 1.30, 0, 0, 0, dark, 8);
    shaft.rotation.z = Math.PI / 2;
    for (const side of [1, -1]) {
      const blade = addBox(paddle, 0.15, 0.015, 0.42, side * 0.78, -0.005, 0, M.pwcAccent());
      blade.rotation.z = side * 0.10;
      blade.rotation.y = side * 0.42;                       // feathered
      addBox(paddle, 0.045, 0.014, 0.14, side * 0.60, -0.002, 0, dark);
      yield;
    }
    markFixture(b, paddle, "paddle");
    b.add(paddle);
    addBox(b, 0.05, 0.03, 0.05, 0, sheerAt(-1.86) + 0.02, -1.86, chrome);   // stern grab
    navLights(b, W * 0.5, FB + 0.02, L * 0.40, -L * 0.44, null);
    b.userData.marineFixtureCount += 2;                                      // seat + well
    return yield* finish.steps(b, { width: W, length: L, height: 0.46, wheelbase: L * 0.6 });
  });

  // ---- JETSKI — Vareo GT (3.3 m personal watercraft) -----------------------
  // A PWC IS MOULDINGS ALL THE WAY UP. The first pass got the hull right and
  // then bolted BOXES to it — a flat-topped box saddle, a box dash, a box
  // step — and it read as a small boat with crates on it. There is not a flat
  // top or a square corner anywhere on a real ski: the hood is a sculpted
  // volume that rises out of the bow and swells into the handlebar pod, the
  // saddle is a rounded ridge tapering to the rear between two footwell
  // troughs, and the sponsons blend into the deck.
  //
  // So EVERY shape above the sheer is its own loft. pod() is that idea: a
  // closed round-bilge body whose TOP LINE is authored as a function of
  // station, and whose flat underside is deliberately BURIED in the deck —
  // because a moulding is not a thing that sits on a boat, it is a thing the
  // boat's own surface swells into.
  const buildJetski = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 3.3, W = 1.2, FB = 0.30, HW = W * 0.5;
    const hull = M.pwcHull(), trim = M.pwcTrim(), acc = M.pwcAccent();
    const dark = M.dark(), grey = M.grey(), chrome = M.chrome();
    const glass = M.glass(), screen = M.screen();
    const seat = sharedMat("mh-pwcseat", 0x191c20, { emissive: 0x0a0c0e, ei: 0.16 });
    declareRoom(b, "jetski-saddle", "Saddle");
    const HL = LOFT();
    // The lower hull. Its deck is the FOOTWELL FLOOR — a gentle crown and
    // nothing more, because on a ski every bit of height above it belongs to
    // a moulding, not to the deck.
    const CAMBER = 0.13;
    const lines = {
      loa: L, beam: W, draft: 0.30, freeboard: FB,
      sheerBow: 0.22, sheerStern: 0.02,
      deadrise: 21, deadriseBow: 46, flareBow: 6, tumblehome: 13,
      transomRake: 4, chineBeamFrac: 1,          // the SPONSON is the widest point
      midBody0: 0.20, midBody1: 0.62, transomBeamFrac: 0.90,
      entryPow: 1.5, rockerAft: 1, tKeel: 0.30, n: 17,
    };
    let out = null;
    if (HL) {
      const st = HL.stationsFromLines(lines);
      loftHull(b, st, hull, { rings: 9, chine: "auto", transom: "flat", deck: true, deckCamber: CAMBER, deckCols: 9,
        paint: { bottom: 0x1a3f8c, boot: 0xd8352c, bootH: 0.035, dirt: 0.2, slime: 0.06, scale: 0.5 } });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : HW);
    const deckAt = (z) => sheerAt(z) + CAMBER;            // the footwell floor

    yield;
    // ---- pod(): one moulded volume ---------------------------------------
    // THREE authored lines, and all three matter:
    //   top(t)    the crown, so a moulding FOLLOWS the deck it grows out of
    //             instead of being a slab parked at one height
    //   bottom(t) the underside, likewise — a hood buried at a constant depth
    //             stands a foot proud of a deck that has risen underneath it
    //   plan(t)   the half-breadth, read off the HULL. A moulding wider than
    //             the hull it sits on is the one thing that made the previous
    //             attempt look like a blue wall with a boat behind it.
    function pod(o, material) {
      if (!HL) return null;
      const st = HL.stationsFromLines({
        loa: o.len, beam: o.plan ? 2 : o.wide, freeboard: 0.1,
        draft: o.bottom ? 1 : o.deep,
        planHalfBeam: o.plan,
        roundBilge: true, bilgeN: o.bilge == null ? 2.6 : o.bilge,
        maxBeamHeight: o.shoulder == null ? 0.60 : o.shoulder,
        tumblehome: o.tumble == null ? 8 : o.tumble, flareBow: 0, transomRake: 0,
        midBody0: o.mid0 == null ? 0.06 : o.mid0,
        midBody1: o.mid1 == null ? 0.50 : o.mid1,
        transomBeamFrac: o.tail == null ? 0.86 : o.tail,
        entryPow: o.entry == null ? 1.5 : o.entry,
        keelProfile: o.bottom ? function (t) { return -o.bottom(t); }
                              : function () { return 1; },   // flat and BURIED
        sheerProfile: o.top,
        n: o.n == null ? 13 : o.n,
      });
      const m = HL.mesh(st, material, {
        rings: o.rings == null ? 9 : o.rings, transom: "flat",
        deck: true, deckCamber: o.camber == null ? 0.05 : o.camber, deckCols: 7,
        stemRound: o.nose || 0, castShadow: false,
      });
      if (!m) return null;
      m.castShadow = false;
      m.position.set(o.x || 0, o.y || 0, o.z || 0);
      if (o.yaw) m.rotation.y = o.yaw;
      if (o.roll) m.rotation.z = o.roll;
      b.add(m);
      return { mesh: m, out: HL.outline(st), x: o.x || 0, y: o.y || 0, z: o.z || 0 };
    }

    yield;
    // ---- THE HOOD: bow tip -> handlebar pod ------------------------------
    // Widest and tallest at its AFT end (where your hands go), tapering to a
    // rounded point at the stem. Its crown is the deck plus a swell that dies
    // out forward — that curve IS the shape people recognise as a ski.
    const HZ0 = 0.30, HZ1 = 1.62, HC = (HZ0 + HZ1) * 0.5;
    const hoodTopAt = function (t) {
      const wz = HZ0 + (HZ1 - HZ0) * t;
      return deckAt(wz) + 0.05 + 0.20 * Math.pow(1 - t, 1.15);
    };
    const hoodZ = function (t) { return HZ0 + (HZ1 - HZ0) * t; };
    const hood = pod({
      len: HZ1 - HZ0, z: HC, y: 0, top: hoodTopAt,
      bottom: function (t) { return deckAt(hoodZ(t)) - 0.09; },
      plan: function (t) { return Math.min(hbAt(hoodZ(t)) * 0.86, 0.30); },
      nose: 0.04, camber: 0.11, tumble: 6, shoulder: 0.58, n: 13,
    }, trim);
    // the graphic flash, laid ON the hood's own shoulder line
    if (hood && HL) {
      [1, -1].forEach(function (side) {
        const run = [];
        for (let i = 0; i <= 6; i++) {
          const wz = 0.44 + i * 0.175, lz = wz - hood.z;
          run.push([side * hood.out.halfBeamAt(lz) * 0.94, hood.out.sheerYAt(lz) + hood.y - 0.015, wz]);
        }
        const f = HL.strip(run, 0.022, acc, { segments: 20, radial: 4 });
        if (f) { f.castShadow = false; b.add(f); }
      });
    }

    yield;
    // ---- THE SADDLE: a rounded ridge that tapers to the rear -------------
    // Built BACKWARDS and turned round, because stationsFromLines always
    // tapers toward its own bow: the pod's bow becomes the ski's stern, which
    // is the end a seat actually tapers to. Its transom butts the hood.
    const SZ0 = 0.45, SZ1 = -1.35, SC = (SZ0 + SZ1) * 0.5;
    const saddleTopAt = function (t) {
      const wz = SZ0 + (SZ1 - SZ0) * t;
      return deckAt(wz) + 0.30 + 0.06 * Math.pow(t, 1.4);   // steps up for the pillion
    };
    const saddleZ = function (t) { return SZ0 + (SZ1 - SZ0) * t; };
    const saddleW = function (t, k, cap) {
      return Math.min(hbAt(saddleZ(t)) * k, cap) * (1 - Math.pow(t, 2.6) * 0.92);
    };
    pod({                                                      // the seat base skirt
      len: Math.abs(SZ1 - SZ0) + 0.08, z: SC, y: 0, yaw: Math.PI,
      top: function (t) { return saddleTopAt(t) - 0.20; },
      bottom: function (t) { return deckAt(saddleZ(t)) - 0.06; },
      plan: function (t) { return saddleW(t, 0.82, 0.255); },
      nose: 0.04, camber: 0.03, tumble: 2, shoulder: 0.5, n: 11, rings: 5,
    }, trim);
    const saddle = pod({
      len: Math.abs(SZ1 - SZ0), z: SC, y: 0, yaw: Math.PI, top: saddleTopAt,
      bottom: function (t) { return deckAt(saddleZ(t)) + 0.02; },
      plan: function (t) { return saddleW(t, 0.72, 0.235); },
      nose: 0.035, camber: 0.09, tumble: 5, shoulder: 0.55, n: 13,
    }, seat);
    if (saddle) markFixture(b, saddle.mesh, "saddle");

    yield;
    // ---- THE FOOTWELL TROUGHS -------------------------------------------
    // The floor is the deck, the inboard wall is the saddle skirt, and this
    // rounded lip along the sheer is the outboard one. Three surfaces, no box.
    if (HL) {
      [1, -1].forEach(function (side) {
        const run = [];
        for (let i = 0; i <= 7; i++) {
          const z = -1.32 + i * 0.27;
          run.push([side * (hbAt(z) - 0.020), deckAt(z) - 0.010, z]);
        }
        const lip = HL.strip(run, 0.026, hull, { segments: 26, radial: 5 });
        if (lip) { lip.castShadow = false; b.add(lip); }
      });
    }

    yield;
    // ---- SPONSONS: rounded blades that blend into the chine --------------
    [1, -1].forEach(function (side) {
      const sp = pod({
        len: 0.84, wide: 0.15, deep: 0.10, n: 7, rings: 5, nose: 0.02,
        x: side * (hbAt(-0.95) + 0.010), y: 0.02, z: -0.95, roll: side * 0.34,
        top: function () { return 0.075; }, camber: 0.02,
        mid0: 0.10, mid1: 0.55, tail: 0.70, entry: 1.3, tumble: 0, shoulder: 0.5,
      }, acc);
      if (sp) markFixture(b, sp.mesh, "sponson");
    });

    yield;
    // ---- TWO-TONE TOPSIDES ----------------------------------------------
    // A broad coloured band under the sheer with a thin accent over it: the
    // shape only reads if the light has something to break across.
    if (HL) {
      [1, -1].forEach(function (side) {
        const band = [];
        for (let i = 0; i <= 8; i++) {
          const z = -1.55 + i * 0.40;
          band.push([side * (hbAt(z) + 0.010), sheerAt(z) - 0.105 - i * 0.012, z]);
        }
        const g1 = HL.strip(band, 0.052, trim, { segments: 28, radial: 5 });
        if (g1) { g1.castShadow = false; b.add(g1); }
      });
    }

    yield;
    // ---- HANDLEBAR POD, BARS, MIRRORS ------------------------------------
    // The pod is a small dome growing out of the top of the hood; the mirrors
    // are discs on short stalks. Nothing here is a slab.
    const podY = hoodTopAt(0.06) - 0.10;
    const dash = pod({
      len: 0.38, wide: 0.32, deep: 0.10, n: 7, rings: 6, nose: 0.03,
      x: 0, y: podY, z: HZ0 + 0.06, top: function () { return 0.16; }, camber: 0.05,
      mid0: 0.10, mid1: 0.55, tail: 0.80, entry: 1.4, tumble: 6, shoulder: 0.55,
    }, dark);
    if (dash) markFixture(b, dash.mesh, "dash");
    addScreen(b, 0, podY + 0.12, HZ0 + 0.205, 0.15, 0.065, 0, screen);
    const barY = podY + 0.20, barZ = HZ0 - 0.08;
    const bar = addCyl(b, 0.018, 0.56, 0, barY, barZ, dark, 10);
    bar.rotation.z = Math.PI / 2;
    markFixture(b, bar, "handlebar");
    for (const side of [1, -1]) {
      addCyl(b, 0.024, 0.13, side * 0.22, barY, barZ, seat, 10).rotation.z = Math.PI / 2;
      addTubeBetween(b, [side * 0.185, barY + 0.01, barZ], [side * 0.225, barY + 0.11, barZ - 0.03], 0.010, grey, 6);
      const mir = addCyl(b, 0.048, 0.014, side * 0.228, barY + 0.135, barZ - 0.035, glass, 12);
      mir.rotation.x = Math.PI / 2 - 0.35;
      mir.rotation.z = side * 0.5;
      markFixture(b, mir, "mirror");
      yield;
    }

    yield;
    // ---- THE REAR PLATFORM ----------------------------------------------
    // A rounded pad, not a plank: you climb onto it out of the water.
    pod({
      len: 0.40, wide: 0.46, deep: 0.06, n: 7, rings: 5, nose: 0.05,
      x: 0, y: deckAt(-1.50) - 0.020, z: -1.50,
      top: function () { return 0.030; }, camber: 0.012,
      mid0: 0.05, mid1: 0.70, tail: 0.96, entry: 1.2, tumble: 0, shoulder: 0.5,
    }, seat);
    markFixture(b, addCyl(b, 0.016, 0.26, 0, deckAt(-1.34) + 0.055, -1.34, chrome, 8), "boarding-handle").rotation.z = Math.PI / 2;
    // JET PUMP. A ski has no propeller — that is the point of it — so this
    // hull deliberately never calls propGroup().
    const nozzle = addCyl(b, 0.085, 0.24, 0, -0.05, -L * 0.5 - 0.06, grey, 14);
    nozzle.rotation.x = Math.PI / 2;
    addCyl(b, 0.062, 0.12, 0, -0.05, -L * 0.5 - 0.20, dark, 14).rotation.x = Math.PI / 2;
    addCyl(b, 0.075, 0.06, 0, -0.05, -L * 0.5 - 0.27, dark, 14).rotation.x = Math.PI / 2;   // steering vane
    // front hatch and tow eye
    addCyl(b, 0.095, 0.016, 0, hoodTopAt(0.52) - 0.008, HZ0 + (HZ1 - HZ0) * 0.52, dark, 16);
    addBox(b, 0.05, 0.05, 0.07, 0, 0.16, L * 0.5 - 0.04, chrome);
    navLights(b, HW, FB + 0.14, L * 0.36, -L * 0.44, null);
    b.userData.marineFixtureCount += 3;
    return yield* finish.steps(b, { width: W, length: L, height: 1.05, wheelbase: L * 0.6 });
  });

  // ---- THE STERNDRIVE ------------------------------------------------------
  // An outboard carries its engine on the transom; a STERNDRIVE leaves the
  // engine inboard under the sun pad and puts only the leg outside. So it has
  // no cowl at all — a transom shield, a short upper housing, the gearcase
  // torpedo with its anti-ventilation plate and skeg, and the trim rams that
  // tilt it. Drawing an outboard here (which is what the runabout did) is the
  // difference between a 6 m bowrider and a fishing skiff.
  // `y` is the anti-ventilation plate, same contract as outboard().
  function sterndrive(root, x, y, z, hp) {
    const s = clampN(Math.pow(Math.max(40, hp || 260) / 260, 1 / 3), 0.7, 1.6);
    const leg = M.grey(), plate = M.chrome(), dark = M.dark();
    const g = new THREE.Group();
    g.position.set(x || 0, y || 0, z || 0);
    // transom shield: the plate the whole drive hangs off, bolted to the hull
    addBox(g, 0.46 * s, 0.60 * s, 0.10, 0, 0.30 * s, 0.12 * s, plate);
    addBox(g, 0.30 * s, 0.46 * s, 0.26 * s, 0, 0.30 * s, -0.02 * s, leg);   // upper housing
    addBox(g, 0.17 * s, 0.34 * s, 0.24 * s, 0, 0.05 * s, -0.02 * s, leg);   // vertical leg
    addBox(g, 0.44 * s, 0.024 * s, 0.40 * s, 0, 0, -0.06 * s, plate);       // anti-vent plate
    const bullet = addCyl(g, 0.085 * s, 0.56 * s, 0, -0.13 * s, -0.06 * s, leg, 10);
    bullet.rotation.x = Math.PI / 2;
    addBox(g, 0.05 * s, 0.22 * s, 0.22 * s, 0, -0.27 * s, 0.02 * s, leg);   // skeg
    // trim rams: two short chrome cylinders from the shield to the housing
    [1, -1].forEach(function (side) {
      const ram = addCyl(g, 0.028 * s, 0.30 * s, side * 0.20 * s, 0.34 * s, 0.05 * s, plate, 8);
      ram.rotation.x = Math.PI / 2 - 0.5;
    });
    addBox(g, 0.30 * s, 0.10 * s, 0.06, 0, 0.62 * s, 0.10 * s, dark);       // bellows boot
    root.add(g);
    return {
      group: g, scale: s,
      propAt: [x || 0, (y || 0) - 0.13 * s, (z || 0) - 0.40 * s],
      top: (y || 0) + 0.68 * s,
    };
  }

  // ---- THE RIB COLLAR ------------------------------------------------------
  // A rigid inflatable's tube is ONE object: it starts at the port transom,
  // runs the length of the gunwale, wraps round the stem and comes back to
  // starboard. The old build drew it as four straight cylinders, which is why
  // it crossed the topsides wherever the sheer rose — a straight cylinder
  // cannot follow a curve. Swept along the sheer the loft reports, it cannot
  // do anything else. Returns the collar's own half-beam function so the
  // fittings (grab lines, cleats, nav lights) land ON the tube.
  function ribCollar(root, out, r, material, o) {
    const HL = LOFT();
    if (!HL || !out) return null;
    o = o || {};
    const lift = num2(o.lift, 0.06), inset = num2(o.inset, r - 0.02);
    const z0 = out.z0 + num2(o.aftTrim, 0.10);
    const xAt = function (z) { return Math.max(0, out.halfBeamAt(z) - inset); };
    const yAt = function (z) { return out.sheerYAt(z) + lift; };
    // where the two runs meet on the centreline: the bow cone is not a
    // separate part, it is the same tube with its half-beam gone to zero.
    let zNose = out.z1;
    for (let z = out.z1; z > z0; z -= 0.01) { if (xAt(z) > 0.012) { zNose = z; break; } }
    const port = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const z = z0 + (zNose - z0) * (i / steps);
      port.push([xAt(z), yAt(z), z]);
    }
    const apexZ = Math.min(out.z1 - 0.02, zNose + r * 0.75);
    const path = port.concat([[0, yAt(apexZ), apexZ]],
      port.slice().reverse().map(function (p) { return [-p[0], p[1], p[2]]; }));
    const tube = HL.strip(path, r, material, { segments: 120, radial: 9 });
    if (tube) { tube.castShadow = false; tube.name = "rib_collar"; root.add(tube); }
    // The aft ends are CONES, which is what closes a real tube, and they are
    // the reason a RIB's stern looks like a RIB's stern.
    [1, -1].forEach(function (side) {
      const cone = new THREE.Mesh(cylGeo(0.05, r, 0.34, 10), material);
      cone.position.set(side * xAt(z0), yAt(z0), z0 - 0.17);
      cone.rotation.x = -Math.PI / 2;
      cone.castShadow = false;
      root.add(cone);
    });
    return { tube: tube, xAt: xAt, yAt: yAt, r: r, zNose: zNose, z0: z0 };
  }
  function num2(v, d) { return (typeof v === "number" && isFinite(v)) ? v : d; }

  // ---- DINGHY — Calanque Tender 15 (4.5 m RIB) -----------------------------
  // Rigid-hull inflatable. The pan is a lofted deep-V with a hard chine (20°
  // of deadrise at the transom warping to a fine entry) and the collar is one
  // swept tube along the sheer — because on a RIB the collar IS the
  // silhouette. It was three stepped prisms and four straight cylinders.
  //
  // THE BEAM: on a RIB the rigid pan carries the full beam at the chine and
  // the tubes are bonded inboard with their outer faces flush, which is why
  // the overall beam and the hull beam are the same 2.0 m while the INSIDE
  // beam is only 1.06 m. Drawing a narrow pan with the tubes hung outboard of
  // it is the mistake that makes a RIB read as a rowboat wearing a life ring.
  const buildDinghy = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 4.5, W = 2.0, hw = W * 0.5, FB = 0.32, TR = 0.24;
    const hull = M.ribHull(), tube = M.tube(), dark = M.dark(), grey = M.grey();
    const chrome = M.chrome(), pad = M.pad(), teak = M.teakDk(), screen = M.screen();
    const glass = M.glass();
    declareRoom(b, "dinghy-helm", "Open helm");
    const HL = LOFT();
    const lines = {
      loa: L, beam: W, draft: 0.34, freeboard: FB,
      sheerBow: 0.26, sheerStern: 0.03,
      deadrise: 20, deadriseBow: 46,          // deep-V aft, warping to a fine entry
      flareBow: 10, tumblehome: 7,            // the gunwale tucks in aft, under the tube
      transomRake: 8,
      midBody0: 0.16, midBody1: 0.68, transomBeamFrac: 0.94,
      entryPow: 1.5, rockerAft: 1.0, tKeel: 0.34, n: 15,
    };
    let out = null;
    if (HL) {
      const st = HL.stationsFromLines(lines);
      // a RIB's pan is grey moulding, scuffed on the beach, never antifouled
      loftHull(b, st, hull, { rings: 9, chine: "auto", transom: "flat",
        paint: { bottom: 0x4a5058, dirt: 0.35, slime: 0.10, scale: 0.6 } });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : -0.34);
    const collar = ribCollar(b, out, TR, tube, { lift: 0.06, inset: TR - 0.02, aftTrim: 0.10 });
    const tubeX = collar ? collar.xAt : hbAt;
    const tubeY = collar ? collar.yAt : sheerAt;

    // THE SOLE. Self-bailing means the floor is ABOVE the waterline and the
    // water that comes over the tube runs aft and out through the transom
    // scuppers. Draw the floor where it drains from, not at y = 0.
    // Its width is the INSIDE beam (the tubes' inner faces), not the hull's.
    const SOLE = 0.10, INSIDE = (hbAt(0) - TR * 2 + 0.02) * 2;
    addBox(b, INSIDE, 0.05, 2.40, 0, SOLE, -0.35, teak);
    for (let i = 0; i < 5; i++) {                                   // deck slats
      addBox(b, INSIDE - 0.06, 0.012, 0.05, 0, SOLE + 0.032, -1.35 + i * 0.52, dark);
    }
    for (const side of [1, -1]) {                               // transom scuppers
      const sc = addCyl(b, 0.035, 0.05, side * 0.30, SOLE - 0.01, -L * 0.5 + 0.10, dark, 8);
      sc.rotation.x = Math.PI / 2;
      yield;
    }
    yield;
    // stringers under the sole, so it is a floor on frames rather than a slab
    for (const side of [1, -1]) {
      addBox(b, 0.05, 0.10, 2.30, side * 0.42, SOLE - 0.07, -0.35, hull);
      yield;
    }

    // THE CONSOLE + JOCKEY SEAT. A 4.5 m RIB is driven standing at a small
    // moulded pod with a straddle seat right behind it.
    const cz = 0.34;
    addPrism(b, 0.52, [[cz - 0.26, 0], [cz - 0.22, 0.68], [cz + 0.18, 0.72], [cz + 0.24, 0]], SOLE, dark);
    const scr = addBox(b, 0.46, 0.26, 0.03, 0, SOLE + 0.90, cz + 0.20, glass);
    scr.rotation.x = -0.35;
    markFixture(b, scr, "windscreen");
    addWheel(b, "wheel", 0.135, -0.11, SOLE + 0.70, cz - 0.30, dark, 3).rotation.x = Math.PI / 2 - 0.35;
    addCyl(b, 0.022, 0.16, -0.11, SOLE + 0.68, cz - 0.23, dark, 8).rotation.x = Math.PI / 2 - 0.35;
    addScreen(b, 0.07, SOLE + 0.785, cz - 0.08, 0.20, 0.13, 0, screen, 0.55);
    addFixtureBox(b, "throttle", 0.06, 0.24, 0.06, 0.30, SOLE + 0.62, cz - 0.05, chrome);
    addBox(b, 0.50, 0.04, 0.04, 0, SOLE + 0.78, cz + 0.28, chrome);          // console grab rail
    const jockey = addBox(b, 0.44, 0.16, 0.58, 0, SOLE + 0.42, -0.42, pad);   // straddle seat
    markFixture(b, jockey, "jockey-seat");
    addBox(b, 0.44, 0.34, 0.10, 0, SOLE + 0.66, -0.74, pad);                  // backrest
    addBox(b, 0.20, 0.36, 0.34, 0, SOLE + 0.20, -0.42, hull);                 // seat pedestal
    addFixtureBox(b, "fuel-locker", 0.46, 0.24, 0.40, 0, SOLE + 0.14, -1.32, hull);

    // GRAB LINES along the tubes, run through real pad-eyes — a RIB's rope is
    // the thing you actually hold, and it is laid ON the tube the loft drew.
    if (HL && collar) {
      [1, -1].forEach(function (side) {
        const run = [], eyes = [];
        for (let i = 0; i <= 7; i++) {
          const z = -L * 0.44 + (L * 0.80) * (i / 7);
          const x = side * (tubeX(z) + TR * 0.80), y = tubeY(z) + TR * 0.42;
          run.push([x, y, z]);
          if (i % 2 === 1) eyes.push([x, y, z]);
        }
        const rope = HL.strip(run, 0.011, dark, { segments: 44, radial: 5 });
        if (rope) { rope.castShadow = false; b.add(rope); }
        for (const e of eyes) addBox(b, 0.05, 0.05, 0.05, e[0] * 0.94, e[1], e[2], grey);
      });
    }
    yield;
    // TOWING EYE on the stem, cleats ON TOP OF THE TUBE (which is the only
    // thing at gunwale height on a RIB — a cleat at the hull's own sheer would
    // be buried inside the collar).
    markFixture(b, addBox(b, 0.07, 0.07, 0.13, 0, keelAt(2.07) + 0.24, 2.18, chrome), "tow-eye");
    [-1.90, 1.20].forEach(function (z) {
      [1, -1].forEach(function (side) {
        markFixture(b, addBox(b, 0.15, 0.05, 0.06, side * tubeX(z), tubeY(z) + TR + 0.02, z, chrome), "cleat");
      });
    });

    // THE OUTBOARD — the fleet's shared part. `y` is the anti-ventilation
    // plate and on a real boat that plate is level with the bottom AT THE
    // TRANSOM, so it is read off the keel line rather than guessed.
    const props = [];
    const ob = outboard(b, 0, keelAt(-L * 0.5) + 0.03, -L * 0.5 - 0.16, 60);
    props.push(ob.propAt);
    if (props.length) b.add(propGroup(0.7, props));
    // The lamps sit on the TUBE's outer shoulder near the bow, because that is
    // the widest thing at eye height on a boat with a collar.
    const nz = 1.30;
    navLights(b, (tubeX(nz) + TR * 0.72) / 0.97, tubeY(nz) + TR * 0.72, nz, -L * 0.46, null);
    return yield* finish.steps(b, { width: W, length: L, height: 1.05, wheelbase: L * 0.6 });
  });

  // ---- BOAT — Bellamar Speedboat (6.2 m bowrider runabout) ------------------
  // THIS GEOMETRY USED TO LIVE IN city/playercars.js makeBoat(): five
  // width-stepped prisms with a rotated box for a "deep-V keel" and flat glass
  // panels rotated until they looked close. It was the last hull in the fleet
  // outside the registry and the only one whose art nobody could audit,
  // because build() for key "boat" bounced back into playercars. Now it is a
  // lofted deep-V with a hard chine and playercars.js's makeBoat() is a
  // four-line delegate to this.
  const buildSpeedboat = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 6.2, W = 2.1, hw = W * 0.5, FB = 0.62;
    const hull = M.sbHull(), dark = M.dark(), grey = M.grey(), chrome = M.chrome();
    const pad = M.pad(), teak = M.teakDk(), glass = M.glass(), screen = M.screen();
    const stripe = M.stripe();
    declareRoom(b, "speedboat-cockpit", "Open runabout cockpit");
    const HL = LOFT();
    const CK = { z0: -2.30, z1: 1.16, halfW: 0.74 };
    const lines = {
      loa: L, beam: W, draft: 0.40, freeboard: FB,
      sheerBow: 0.30, sheerStern: 0.02,
      deadrise: 18, deadriseBow: 44,          // the warped deep-V of a runabout
      flareBow: 16, tumblehome: 0,            // FLARE forward: it throws spray down
      transomRake: 13,                        // a raked transom and a raked stem
      midBody0: 0.17, midBody1: 0.64, transomBeamFrac: 0.93,
      entryPow: 1.55, rockerAft: 1.0, tKeel: 0.32, n: 17,
    };
    let out = null, ST = null;
    if (HL) {
      ST = HL.stationsFromLines(lines);
      loftHull(b, ST, hull, {
        rings: 9, chine: "auto", transom: "flat",
        deck: true, deckCamber: 0.05, deckCols: 9, cockpit: CK,
        paint: SB_PAINT,
      });
      out = HL.outline(ST);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : -0.40);

    // SPRAY RAILS on the bottom panel and the gelcoat stripe on the topsides.
    // EVERY ONE OF THESE IS READ OFF THE SKIN (skinRun -> hullSectionX), and
    // the first render of this hull is why: laid at a FRACTION OF THE MAX
    // HALF-BEAM they floated in mid-air, because on a deep-V the widest point
    // of the section is the chine, more than half way up — so a rail "at 30%
    // of the depth" was drawn at nearly twice the width the hull has down
    // there. It read as two black whiskers sticking out of the bow.
    if (HL && ST) {
      [1, -1].forEach(function (side) {
        [0.26, 0.44].forEach(function (up, k) {
          const yOf = (z) => keelAt(z) + (sheerAt(z) - keelAt(z)) * up;
          const rail = HL.strip(skinRun(ST, side, -L * 0.44, L * 0.44, yOf, 0.012, 0.34),
            0.026 - k * 0.006, paintedHullMat(hull, SB_PAINT), { segments: 46, radial: 5 });
          if (rail) { rail.castShadow = false; b.add(rail); }
        });
        const line = HL.strip(skinRun(ST, side, -L * 0.42, L * 0.44, (z) => sheerAt(z) - 0.13, 0.012, 0.34),
          0.032, stripe, { segments: 46, radial: 4 });
        if (line) { line.castShadow = false; b.add(line); }
        // a chrome rubbing strake ON the chine — chineRun reads the corner the
        // stations themselves name, so it cannot wander off it.
        const rub = HL.strip(chineRun(ST, side, 0.014, 0.0), 0.020, chrome, { segments: 44, radial: 5 });
        if (rub) { rub.castShadow = false; b.add(rub); }
      });
    }

    // COCKPIT SOLE, above the waterline, with a bow pad on the foredeck and a
    // sun pad over the engine box aft — a bowrider's whole layout.
    const SOLE = 0.24;
    // The moulded DECK the loft already drew is the bow deck and the aft engine
    // hatch; everything below just fills the well the cockpit hole opened.
    const deckY = (z) => sheerAt(z) + 0.05;
    addBox(b, CK.halfW * 2 - 0.06, 0.06, CK.z1 - CK.z0 - 0.10, 0, SOLE, (CK.z0 + CK.z1) * 0.5, teak);
    addBox(b, CK.halfW * 2 - 0.04, deckY(CK.z1) - SOLE, 0.12, 0, (deckY(CK.z1) + SOLE) * 0.5, CK.z1 - 0.05, hull);
    addBox(b, W * 0.62, 0.16, 0.80, 0, deckY(-2.62) + 0.09, -2.62, pad);              // stern sun pad
    addBox(b, W * 0.58, 0.32, 0.62, 0, SOLE + 0.24, -1.98, hull);                     // engine box
    addBox(b, W * 0.58, 0.14, 0.42, 0, SOLE + 0.47, -1.86, pad);                      // stern bench
    addBox(b, W * 0.58, 0.34, 0.12, 0, SOLE + 0.68, -2.12, pad);                      // its back
    addBox(b, W * 0.44, 0.06, 0.86, 0, deckY(1.55) + 0.04, 1.55, pad);                // bow sun pad
    // two buckets at the console, helm to starboard (-x; navLights puts port
    // red at +x, and this fleet keeps that sign convention everywhere)
    [-0.42, 0.42].forEach(function (x) {
      addBox(b, 0.44, 0.14, 0.46, x, SOLE + 0.40, -0.18, pad);
      addBox(b, 0.44, 0.36, 0.11, x, SOLE + 0.62, -0.41, pad);
      addBox(b, 0.16, 0.32, 0.16, x, SOLE + 0.17, -0.18, grey);
    });
    yield;
    // CONSOLE + a wraparound windscreen made of THREE REAL PANES: a centre
    // pane over the dash and a wing each side raked and swept back to the
    // gunwale, with a chrome header capping the centre.
    addPrism(b, W * 0.62, [[0.26, 0], [0.32, 0.56], [0.46, 0.70], [0.74, 0.72], [0.80, 0]], SOLE, dark);
    addWheel(b, "wheel", 0.17, -0.42, SOLE + 0.70, 0.21, dark, 3).rotation.x = Math.PI / 2 - 0.42;
    addCyl(b, 0.026, 0.20, -0.42, SOLE + 0.66, 0.30, dark, 8).rotation.x = Math.PI / 2 - 0.42;
    addScreen(b, -0.42, SOLE + 0.805, 0.49, 0.36, 0.19, 0, screen, 0.34);
    addCompass(b, -0.08, SOLE + 0.745, 0.52, 0.045, 0.25);
    addFixtureBox(b, "throttle", 0.06, 0.26, 0.06, 0.02, SOLE + 0.54, 0.28, chrome);
    const wsY = SOLE + 0.62, wsZ = 0.78;
    const mid = addBox(b, W * 0.56, 0.34, 0.03, 0, wsY + 0.14, wsZ, glass);
    mid.rotation.x = -0.42;
    markFixture(b, mid, "windscreen");
    for (const side of [1, -1]) {
      const wing = addBox(b, 0.36, 0.30, 0.03, side * (W * 0.30), wsY + 0.10, wsZ - 0.08, glass);
      wing.rotation.x = -0.42;
      wing.rotation.y = side * 0.55;
      yield;
    }
    const cap = addBox(b, W * 0.58, 0.035, 0.035, 0, wsY + 0.30, wsZ - 0.065, chrome);
    cap.rotation.x = -0.42;

    // THE BOW RAIL, laid on the sheer the loft reports rather than at a
    // guessed offset — the whole reason outline() exists.
    if (HL) {
      const rail = [];
      for (let i = 0; i <= 6; i++) {
        const z = 1.05 + (2.72 - 1.05) * (i / 6);
        // clamped OFF the centreline: at the stem the half-beam is 1 cm and an
        // unclamped inset walks the rail through the boat and out the far side.
        rail.push([Math.max(0.05, hbAt(z) - 0.09), sheerAt(z) + 0.22, z]);
      }
      const nose = [[0, sheerAt(2.95) + 0.20, 2.98]];
      const path = rail.concat(nose, rail.slice().reverse().map(function (p) { return [-p[0], p[1], p[2]]; }));
      const r = HL.strip(path, 0.019, chrome, { segments: 60, radial: 6 });
      if (r) { r.castShadow = false; b.add(r); }
      for (const p of rail) {
        [1, -1].forEach(function (side) {
          addBox(b, 0.03, 0.22, 0.03, side * p[0], p[1] - 0.11, p[2], chrome);
        });
      }
    }
    yield;
    // SWIM PLATFORM, integrated into the transom the way a sterndrive boat
    // has it: a moulded step each side of the drive with a boarding handle.
    for (const side of [1, -1]) {
      addBox(b, 0.52, 0.07, 0.56, side * 0.56, 0.14, -L * 0.5 - 0.20, teak);
      addBox(b, 0.52, 0.20, 0.06, side * 0.56, 0.25, -L * 0.5 - 0.46, hull);
      markFixture(b, addBox(b, 0.05, 0.05, 0.22, side * 0.56, 0.40, -L * 0.5 - 0.10, chrome), "boarding-handle");
      markFixture(b, addBox(b, 0.16, 0.05, 0.06, side * (hbAt(-L * 0.44) - 0.12), sheerAt(-L * 0.44) + 0.04, -L * 0.44, chrome), "cleat");
      markFixture(b, addBox(b, 0.14, 0.05, 0.06, side * (hbAt(1.55) - 0.12), sheerAt(1.55) + 0.06, 1.55, chrome), "cleat");
      yield;
    }
    yield;
    // THE STERNDRIVE. The engine is inboard under that sun pad, so what hangs
    // on the transom is a leg, not an outboard with a cowl on it.
    const dr = sterndrive(b, 0, keelAt(-L * 0.5) + 0.02, -L * 0.5 - 0.06, 300);
    b.add(propGroup(0.8, [dr.propAt]));
    const nz = L * 0.30;
    navLights(b, (hbAt(nz) + 0.01) / 0.97, sheerAt(nz) + 0.06, nz, -L * 0.46, null);
    return yield* finish.steps(b, { width: W, length: L, height: 1.35, wheelbase: L * 0.6 });
  });

  // ---- CONSOLE — Baymaster 25 (7.5 m centre console) -----------------------
  // The boat the sea is actually full of, and the fleet did not have one: a
  // deep-V centre console with a T-top, twin outboards, rod holders down both
  // gunwales, a bow casting deck and a livewell. It is also the hull the shark
  // rules need in the middle of the ladder — big enough that a great white
  // cannot swallow it and small enough that a megalodon can.
  const buildConsole = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 7.5, W = 2.6, hw = W * 0.5, FB = 0.72;
    const hull = M.ccHull(), dark = M.dark(), grey = M.grey(), chrome = M.chrome();
    const pad = M.pad(), teak = M.teakDk(), glass = M.glass(), screen = M.screen();
    const liner = M.liner();
    declareRoom(b, "console-helm", "Centre console");
    const HL = LOFT();
    const CK = { z0: -3.35, z1: 1.55, halfW: 0.95 };
    const lines = {
      loa: L, beam: W, draft: 0.42, freeboard: FB,
      sheerBow: 0.42, sheerStern: 0.02,
      deadrise: 22, deadriseBow: 50,          // a real offshore V, warping hard forward
      flareBow: 18, tumblehome: 0,
      transomRake: 9,
      midBody0: 0.16, midBody1: 0.66, transomBeamFrac: 0.92,
      entryPow: 1.7, rockerAft: 1.0, tKeel: 0.34, n: 17,
    };
    let out = null, ST = null;
    if (HL) {
      ST = HL.stationsFromLines(lines);
      loftHull(b, ST, hull, {
        rings: 9, chine: "auto", transom: "flat",
        deck: true, deckCamber: 0.06, deckCols: 9, cockpit: CK,
        paint: CC_PAINT,
      });
      out = HL.outline(ST);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : -0.42);

    // spray rails on the bottom panel, a strake on the chine and the black
    // rubbing band under the gunwale — all three read off the skin.
    if (HL && ST) {
      [1, -1].forEach(function (side) {
        [0.24, 0.42].forEach(function (up, k) {
          const yOf = (z) => keelAt(z) + (sheerAt(z) - keelAt(z)) * up;
          const rail = HL.strip(skinRun(ST, side, -L * 0.45, L * 0.45, yOf, 0.014, 0.36),
            0.030 - k * 0.007, paintedHullMat(hull, CC_PAINT), { segments: 48, radial: 5 });
          if (rail) { rail.castShadow = false; b.add(rail); }
        });
        const ch = HL.strip(chineRun(ST, side, 0.016, 0.0), 0.024, paintedHullMat(hull, CC_PAINT), { segments: 46, radial: 5 });
        if (ch) { ch.castShadow = false; b.add(ch); }
        const r = HL.strip(skinRun(ST, side, -L * 0.46, L * 0.45, (z) => sheerAt(z) - 0.05, 0.016, 0.36),
          0.038, dark, { segments: 48, radial: 5 });
        if (r) { r.castShadow = false; b.add(r); }
      });
    }
    yield;
    // COCKPIT SOLE + BOW CASTING DECK. A centre console is a walk-around: a
    // low self-bailing sole aft and a raised casting platform forward with a
    // step up to it and stowage underneath.
    // THE CASTING DECK IS THE LOFT'S OWN DECK LID. Forward of the cockpit hole
    // the moulded deck already runs the full beam at sheer height, so a
    // "raised platform" box laid on top of it would be a second floor 6 cm
    // above the first — and it would overhang the sheer wherever the hull
    // narrows faster than the box does. What is missing is the bulkhead that
    // makes it a step, and the step itself.
    const SOLE = 0.26, deckY = (z) => sheerAt(z) + 0.06;
    const CAST = deckY(1.90);
    addBox(b, CK.halfW * 2 - 0.06, 0.06, CK.z1 - CK.z0 - 0.10, 0, SOLE, (CK.z0 + CK.z1) * 0.5, teak);
    addBox(b, CK.halfW * 2 - 0.04, deckY(CK.z1) - SOLE, 0.12, 0, (deckY(CK.z1) + SOLE) * 0.5, CK.z1 - 0.05, liner);
    addBox(b, 0.96, 0.06, 0.36, 0, (deckY(CK.z1) + SOLE) * 0.5 + 0.04, CK.z1 - 0.34, teak);   // the step up
    addBox(b, hbAt(1.90) * 1.70, 0.03, 1.10, 0, CAST + 0.045, 1.90, teak);                    // non-skid
    addFixtureBox(b, "anchor-locker", 0.44, 0.05, 0.42, 0, deckY(2.55) + 0.035, 2.55, liner);
    // THE CONSOLE + LEANING POST. A centre console is exactly that: a box on
    // the centreline you stand behind, and a padded post you lean against.
    const cz = -0.15;
    addPrism(b, 0.78, [[cz - 0.42, 0], [cz - 0.38, 1.02], [cz + 0.34, 1.08], [cz + 0.42, 0]], SOLE, liner);
    addBox(b, 0.72, 0.10, 0.62, 0, SOLE + 1.10, cz, dark);                        // dash top
    addWheel(b, "wheel", 0.185, 0, SOLE + 0.90, cz - 0.50, chrome, 3).rotation.x = Math.PI / 2 - 0.25;
    addCyl(b, 0.026, 0.14, 0, SOLE + 0.885, cz - 0.44, dark, 8).rotation.x = Math.PI / 2 - 0.25;
    addPrism(b, 0.70, [[cz - 0.24, 0], [cz - 0.10, 0.28], [cz + 0.10, 0.30], [cz + 0.20, 0]], SOLE + 1.13, dark);
    addScreen(b, -0.165, SOLE + 1.285, cz - 0.185, 0.30, 0.20, 0, screen, 0.42);
    addScreen(b, 0.165, SOLE + 1.285, cz - 0.185, 0.30, 0.20, 0, screen, 0.42);
    addCompass(b, 0, SOLE + 1.47, cz + 0.02, 0.05, 0.2);
    addFixtureBox(b, "throttle", 0.05, 0.22, 0.05, 0.30, SOLE + 1.10, cz - 0.42, chrome);
    const wsc = addBox(b, 0.66, 0.28, 0.03, 0, SOLE + 1.24, cz + 0.24, glass);
    wsc.rotation.x = -0.38;
    markFixture(b, wsc, "windscreen");
    addFixtureBox(b, "console-door", 0.40, 0.66, 0.04, 0, SOLE + 0.42, cz - 0.44, dark);
    // leaning post: a padded backrest on a frame with a cooler slid under it
    addBox(b, 0.82, 0.14, 0.34, 0, SOLE + 0.78, cz - 0.86, pad);
    addBox(b, 0.82, 0.42, 0.12, 0, SOLE + 1.02, cz - 1.02, pad);
    for (const side of [1, -1]) {
      addBox(b, 0.07, 0.76, 0.07, side * 0.34, SOLE + 0.38, cz - 0.86, grey);
      yield;
    }
    addFixtureBox(b, "cooler", 0.68, 0.42, 0.50, 0, SOLE + 0.21, cz - 0.86, M.pwcHull());
    addFixtureBox(b, "livewell", 0.86, 0.52, 0.46, 0, SOLE + 0.26, -2.62, liner);
    addFixtureBox(b, "transom-door", 0.46, 0.56, 0.05, 0.62, SOLE + 0.28, -3.30, liner);

    // THE T-TOP: four raked tubes off the sole, a hardtop with an overhang,
    // and a rocket launcher of rod holders across its aft edge.
    const TOP = SOLE + 2.06;
    if (HL) {
      [[0.40, cz + 0.46], [-0.40, cz + 0.46], [0.40, cz - 0.72], [-0.40, cz - 0.72]].forEach(function (p) {
        const legPath = [
          [p[0], SOLE + 0.02, p[1]],
          [p[0] * 1.06, SOLE + 1.00, p[1] + (p[1] > cz ? 0.06 : -0.06)],
          [p[0] * 1.02, TOP - 0.03, p[1] + (p[1] > cz ? 0.10 : -0.10)],
        ];
        const leg = HL.strip(legPath, 0.032, grey, { segments: 14, radial: 7 });
        if (leg) { leg.castShadow = false; b.add(leg); }
      });
    }
    const hard = addBox(b, 1.44, 0.09, 1.90, 0, TOP, cz - 0.10, liner);
    markFixture(b, hard, "hardtop");
    addBox(b, 1.30, 0.05, 1.76, 0, TOP - 0.075, cz - 0.10, dark);                 // its underside
    [-0.46, -0.16, 0.16, 0.46].forEach(function (x) {                             // rocket launcher
      const rh = addCyl(b, 0.026, 0.34, x, TOP + 0.15, cz - 0.98, chrome, 8);
      rh.rotation.x = 0.42;
      markFixture(b, rh, "rod-holder");
    });
    for (const side of [1, -1]) {                                             // spreader lights
      addBox(b, 0.10, 0.05, 0.08, side * 0.62, TOP - 0.04, cz + 0.82, M.navWhite());
      yield;
    }
    yield;
    // ROD HOLDERS bored through the gunwale capping, angled outboard — solved
    // from the capping down to where the tube actually lands inside the boat.
    for (const side of [1, -1]) {
      [-2.40, -1.85, -1.30, 0.40].forEach(function (z) {
        addTubeBetween(b,
          [side * (hbAt(z) - 0.09), sheerAt(z) + 0.05, z],
          [side * (hbAt(z) - 0.20), sheerAt(z) - 0.34, z - 0.10], 0.028, dark, 8);
      });
      // grab rail on the console side and a cleat at each quarter
      markFixture(b, addBox(b, 0.16, 0.05, 0.06, side * (hbAt(-L * 0.44) - 0.12), sheerAt(-L * 0.44) + 0.04, -L * 0.44, chrome), "cleat");
      markFixture(b, addBox(b, 0.15, 0.05, 0.06, side * (hbAt(0.6) - 0.10), sheerAt(0.6) + 0.04, 0.6, chrome), "cleat");
      yield;
    }
    yield;
    // BOW RAIL on the sheer, meeting at the stem.
    if (HL) {
      const rail = [];
      for (let i = 0; i <= 6; i++) {
        const z = 1.35 + (3.30 - 1.35) * (i / 6);
        // clamped OFF the centreline for the same reason the speedboat's is.
        rail.push([Math.max(0.06, hbAt(z) - 0.10), sheerAt(z) + 0.28, z]);
      }
      const path = rail.concat([[0, sheerAt(3.55) + 0.24, 3.58]],
        rail.slice().reverse().map(function (p) { return [-p[0], p[1], p[2]]; }));
      const r = HL.strip(path, 0.022, chrome, { segments: 64, radial: 6 });
      if (r) { r.castShadow = false; b.add(r); }
      for (const p of rail) {
        [1, -1].forEach(function (side) {
          addBox(b, 0.035, 0.28, 0.035, side * p[0], p[1] - 0.14, p[2], chrome);
        });
      }
      markFixture(b, addBox(b, 0.20, 0.10, 0.26, 0, deckY(2.95) + 0.09, 2.95, chrome), "windlass");
    }
    yield;
    // TWIN OUTBOARDS on a bracket. 150 hp each, and their plates are read off
    // the keel line at the transom rather than nudged until they looked right.
    const props = [];
    [0.42, -0.42].forEach(function (x) {
      const ob = outboard(b, x, keelAt(-L * 0.5) + 0.03, -L * 0.5 - 0.18, 150);
      props.push(ob.propAt);
    });
    b.add(propGroup(0.85, props));
    const nz = L * 0.32;
    navLights(b, (hbAt(nz) + 0.01) / 0.97, sheerAt(nz) + 0.08, nz, -L * 0.46, TOP + 0.30);
    return yield* finish.steps(b, { width: W, length: L, height: TOP + 0.5, wheelbase: L * 0.6 });
  });

  // ---- CRUISER — Bellamar Corsa 46 (14m sport cruiser) ---------------------
  // Two levels plus a flybridge. Swim platform and cockpit aft, saloon
  // amidships, side decks to the foredeck, EXTERNAL ladder up to the flybridge
  // helm (research §F: under 20m the helm IS on the flybridge).
  const buildCruiser = CBZ.steps(function* () {
    const b = new THREE.Group();
    const len = 14, w = 4.2, hw = w * 0.5;
    const hull = M.hull(), topside = M.hullDark(), boot = M.boot(), teak = M.teak();
    const dark = M.dark(), glass = M.glass(), chrome = M.chrome(), pad = M.pad();
    const liner = M.liner(), wood = M.wood(), screen = M.screen(), warm = M.warm();
    const SHEER = 1.30, KEEL = -1.10;
    declareRoom(b, "cruiser-cockpit", "Aft cockpit");
    declareRoom(b, "cruiser-saloon", "Main saloon and lower helm");
    declareRoom(b, "cruiser-flybridge", "Flybridge");
    yield;
    // ---- THE HULL: ONE LOFTED SHELL -----------------------------------------
    // Was four width-stepped prisms — vertical sides, a flat bottom and a plan
    // that changed in three visible jumps. A 14 m sport cruiser is a planing
    // deep-V: a hard chine that is the widest point of every section and
    // exits the water forward, deadrise warping from 18 degrees at the transom
    // to 52 at the entry, a flared bow, and a REVERSE-RAKED stem (the top of
    // the stem aft of the forefoot — the one line that dates a modern hull).
    const HL = LOFT();
    let st = null, out = null;
    if (HL) {
      st = HL.stationsFromLines({
        loa: len, beam: w, draft: -KEEL, freeboard: SHEER,
        sheerBow: 0.55, sheerStern: 0.06,
        deadrise: 18, deadriseBow: 52, flareBow: 16, tumblehome: 0,
        transomRake: 6, midBody0: 0.15, midBody1: 0.70, transomBeamFrac: 0.97,
        // entryPow is a TAPER RATE, not a "fineness" dial: above 1 the plan
        // collapses the instant the midbody ends and the forebody becomes a
        // needle with a 3 m foredeck balanced on it. 1.15 reproduces the beam
        // the stepped prisms actually carried at 84% of the length (1.05 m
        // half-beam) while still coming to a real point at the stem.
        entryPow: 1.15, rockerAft: 0.94, tKeel: 0.42, n: 19,
        // THE CHINE, authored. Solved from the deadrise it folds: the plan
        // narrows forward faster than the flare pushes the corner out, so the
        // corner CLIMBED to 0.83 above the waterline at z 2.8 and then dived
        // back to -0.09 by z 5.4 — a crease that ran uphill and then downhill
        // on a planing hull, which is the one thing a chine never does. It
        // is deepest aft, exits the water at about 70% of the length, and
        // sweeps up to the stem from there.
        chineY: function (t) { return 0.34 - 1.55 * Math.pow(Math.max(0, t - 0.34), 1.35); },
      });
      rakeStem(st, 15 * Math.PI / 180, 0.26);
      // The deck lid IS the deck: the cockpit sole, side decks and foredeck
      // all land on the sheer, so the shell closes at the sheer with a crown
      // instead of leaving the hull an open trough seen from the flybridge.
      loftHull(b, st, hull, {
        rings: 11, chine: "auto", transom: "flat",
        deck: true, deckCamber: 0.10, deckCols: 9,
        paint: CR_PAINT,
      });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : SHEER);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : KEEL);
    if (HL && st) {
      [1, -1].forEach(function (side) {
        // The BOOT STRIPE is the shell's own paint now (paintedHullMat); the
        // dark topside band under the sheer is still a strip laid ON the skin.
        const band = HL.strip(skinRun(st, side, -6.7, 6.0, (z) => sheerAt(z) - 0.34, 0.010, 0.55), 0.14, topside, { segments: 56, radial: 5 });
        if (band) { band.castShadow = false; b.add(band); }
        // SPRAY RAIL on the chine itself — the corner the loft reports, not a
        // height somebody guessed. This is the strake that throws the sheet of
        // water down and outboard and keeps the topsides dry.
        const rail = HL.strip(chineRun(st, side, 0.035, 0.01).filter((p) => p[2] > -6.6), 0.055, paintedHullMat(hull, CR_PAINT), { segments: 48, radial: 4 });
        if (rail) { rail.castShadow = false; b.add(rail); }
        // LIFTING STRAKES: two per side on the bottom panel, running aft from
        // the entry. They are the lines a shark sees on every planing hull.
        [0.30, 0.62].forEach(function (up, k) {
          const yOf = (z) => keelAt(z) + (Math.min(0.2, sheerAt(z)) - keelAt(z)) * up * 0.8;
          const sk = HL.strip(skinRun(st, side, -6.8, 4.6 - k * 1.2, yOf, 0.018, 0.5), 0.034, paintedHullMat(hull, CR_PAINT), { segments: 40, radial: 4 });
          if (sk) { sk.castShadow = false; b.add(sk); }
        });
        // HULL WINDOWS: dark panels INSET into the topsides, each one turned to
        // the surface normal at its own station, so they lie on the hull the
        // way glass in a moulding does instead of hovering beside it.
        [[-0.5, 2.4], [2.6, 1.5]].forEach(function (win) {
          const z = win[0], y = sheerAt(z) - 0.62;
          hullPanel(b, st, side, z, y, win[1] + 0.16, 0.44, topside, { thick: 0.05, outset: 0.016 });
          hullPanel(b, st, side, z, y, win[1], 0.30, glass, { thick: 0.05, outset: 0.004 });
        });
      });
    }
    yield;
    // INTEGRATED SWIM PLATFORM: it is the moulding the transom ends in, so its
    // width is the hull's own width at the transom, not a number.
    const platW = Math.max(2.2, hbAt(-6.95) * 1.72);
    addBox(b, platW, 0.14, 1.82, 0, 0.24, -7.91, teak);
    // the fillet that ties it to the raked transom instead of leaving a step
    addBox(b, platW * 0.94, 0.42, 0.28, 0, 0.42, -7.02, hull);
    addBox(b, 0.34, 0.60, 0.14, -1.20, -0.05, -8.76, chrome);                 // ladder into the water
    addBox(b, 0.34, 0.60, 0.14, -1.20, -0.55, -8.76, chrome);
    // TRANSOM STEPS, platform -> cockpit. Without these the swim platform is a
    // DEAD END: 1.04m in one go is past physics.js's 0.45m STEP_UP, so anyone
    // who climbed aboard from the water could never get into the boat.
    // Climb outside the raked transom and step across its crown.
    addStairs(b, 1.20, 0.74, -7.98, 1, 0.31, 1.49, 3, teak, true);
    addBox(b, 0.74, 0.08, 0.54, 1.20, 1.45, -6.63, teak);
    // COCKPIT: teak sole aft with an L-settee and a wet bar against the saloon.
    addBox(b, 3.6, 0.10, 4.4, 0, SHEER, -4.4, teak);
    addBox(b, 2.3, 0.42, 0.55, -0.52, SHEER + 0.26, -6.29, pad);                 // transom settee
    addBox(b, 0.55, 0.42, 2.0, -1.45, SHEER + 0.26, -5.02, pad);              // side settee
    addBox(b, 1.2, 0.85, 0.5, -1.0, SHEER + 0.47, -2.5, dark);              // wet bar
    // SALOON / superstructure. Half-width 1.40 so the side decks (1.40..2.10)
    // stay clear — that gap IS the circulation loop.
    const SUP = 3.60;
    addCabinShell(b, { width: 2.80, z0: -2.20, z1: 2.85, y0: SHEER, y1: SUP,
      doorW: 1.05, body: hull, liner: liner, glass: glass });
    for (const side of [1, -1]) {
      // SIDE DECK: a ribbon between the deck edge and the saloon side, so it
      // follows the sheer up toward the bow and narrows with the hull instead
      // of being a 7.2 m box that stands proud of the topsides forward.
      const inner = [], outer = [];
      for (let i = 0; i <= 12; i++) {
        const z = -2.2 + (8.4 * i) / 12;
        const y = sheerAt(z) + 0.05;
        outer.push([side * Math.max(0.30, hbAt(z) - 0.10), y, z]);
        inner.push([side * Math.max(0.20, Math.min(1.40, hbAt(z) - 0.78)), y, z]);
      }
      sheet(b, [inner, outer], teak, { flip: side > 0 });
      // BULWARK + capping along the same deck edge, as a wall rather than a
      // straight slab: the toe rail a person's foot actually meets.
      yield;
      bulwark(b, out || { sheerYAt: () => SHEER, halfBeamAt: () => hw },
        side, -2.2, 6.1, 0.52, 0.09, hull, liner, chrome, 0.7);
      yield;
      sheerRail(b, out || { sheerYAt: () => SHEER, halfBeamAt: () => hw },
        side, -2.0, 6.0, 0.52, chrome, { spacing: 1.7, inset: 0.16, height: 0.80 });
      yield;
    }
    yield;
    // A real saloon inside the shell: warm sole and headliner, a clear central
    // aisle from the sliding door, lounge/dinette, compact galley and a lower
    // helm. Keeping furniture to the sides makes the room traversable.
    addBox(b, 2.66, 0.08, 5.05, 0, SHEER + 0.08, 0.325, wood);
    addBox(b, 2.54, 0.06, 4.55, 0, SUP - 0.20, 0.22, liner);
    addFixtureBox(b, "settee", 0.58, 0.52, 2.10, 0.98, SHEER + 0.36, -0.55, pad);
    addFixtureBox(b, "settee-back", 0.12, 0.74, 2.10, 1.23, SHEER + 0.73, -0.55, pad);
    addTable(b, 0.55, SHEER + 0.08, -0.55, 0.51, 1.05, wood, chrome);
    addCabinet(b, -1.02, SHEER + 0.08, 0.25, 0.46, 0.88, 1.35, liner);
    addFixtureBox(b, "galley-counter", 0.52, 0.10, 1.42, -0.98, SHEER + 1.00, 0.25, wood);
    addFixtureBox(b, "helm-console", 2.10, 0.72, 0.55, 0, SHEER + 0.48, 2.20, dark);
    addScreen(b, -0.48, SHEER + 1.03, 1.91, 0.48, 0.27, 0, screen);
    addScreen(b, 0.10, SHEER + 1.03, 1.91, 0.48, 0.27, 0, screen);
    addSeat(b, 0.62, SHEER + 0.08, 1.25, 0, pad, chrome);
    addFixtureBox(b, "saloon-light", 0.75, 0.04, 0.28, 0, SUP - 0.25, 0.0, warm);
    // FOREDECK: the deck BETWEEN the coachroof and the stem, so it is the
    // shape of the deck edge there — narrowing, rising with the sheer — not a
    // 3 x 3 m slab that hung a metre outboard of a hull this fine forward.
    (function () {
      const fwd = [], mid = [], cl = [];
      for (let i = 0; i <= 10; i++) {
        const z = 3.1 + (3.5 * i) / 10;
        const y = sheerAt(z) + 0.04, x = Math.max(0.05, hbAt(z) - 0.08);
        fwd.push([x, y, z]); mid.push([0, y + 0.03, z]); cl.push([-x, y, z]);
      }
      sheet(b, [fwd, mid, cl], teak, {});
    })();
    addBox(b, 1.9, 0.16, 1.7, 0, sheerAt(4.4) + 0.16, 4.4, pad);            // sunpad
    addBox(b, 0.40, 0.24, 0.40, 0, sheerAt(6.1) + 0.20, 6.1, chrome);       // windlass
    // EXTERNAL LADDER to the flybridge, on the starboard side aft of the saloon
    // (it was drawn at z -2.05..0.11 — BESIDE the saloon, through its side
    // wall, climbing to a spot behind the flybridge's own rail: a dead end.
    // Now it rises from the cockpit sole to the flybridge's aft edge.)
    addStairs(b, 1.34, 0.79, -4.56, 1, SHEER + 0.05, 3.81, 6, chrome, true);
    // FLYBRIDGE: sole, helm console, twin seats, radar arch.
    addBox(b, 3.0, 0.12, 5.05, 0, 3.75, 0.075, teak);   // sole reaches the saloon aft face (the ladder head)
    addPrism(b, 2.0, [[1.6, 0], [1.7, 0.95], [2.4, 1.0], [2.5, 0]], 3.81, dark);   // helm console
    const fbGlass = addBox(b, 2.3, 0.60, 0.06, 0, 4.95, 2.55, cabinGlass());
    fbGlass.rotation.x = -0.45;
    addWheel(b, "helm-wheel", 0.20, 0, 4.60, 1.49, chrome, 3).rotation.x = Math.PI / 2 - 0.2;
    addCyl(b, 0.028, 0.20, 0, 4.58, 1.60, dark, 8).rotation.x = Math.PI / 2 - 0.2;
    addPrism(b, 1.5, [[1.72, 0], [1.86, 0.24], [2.10, 0.26], [2.24, 0]], 4.77, dark);
    addScreen(b, -0.30, 4.895, 1.765, 0.46, 0.25, 0, screen, 0.5);
    addScreen(b, 0.30, 4.895, 1.765, 0.46, 0.25, 0, screen, 0.5);
    addCompass(b, 0, 5.07, 1.98, 0.06, 0.1);
    [0.65, -0.65].forEach(function (x) {
      addBox(b, 0.52, 0.16, 0.52, x, 3.97, 1.15, pad);
      addBox(b, 0.52, 0.42, 0.12, x, 4.26, 0.90, pad);
    });
    addBox(b, 2.6, 0.14, 1.4, 0, 3.90, -1.1, pad);                          // aft sunpad
    addRail(b, 1.48, -1.1, 2.4, 3.81, chrome, 1.4);    // opens at the ladder head
    addRail(b, -1.48, -1.5, 2.4, 3.81, chrome, 1.4);
    // radar arch over the flybridge aft edge, solved from deck sockets to the
    // cross member so neither leg can float after a proportion change.
    for (const side of [1, -1]) {
      addTubeBetween(b, [side * 1.30, 3.82, -1.35], [side * 1.10, 5.28, -1.60], 0.075, M.grey(), 8);
      yield;
    }
    addTubeBetween(b, [-1.10, 5.28, -1.60], [1.10, 5.28, -1.60], 0.09, M.grey(), 8);
    addCyl(b, 0.30, 0.10, 0, 5.42, -1.6, M.grey(), 10);                     // radome
    b.userData.marineFixtureCount += 8;                                      // cockpit + flybridge authored fittings
    // twin sterndrives under the transom
    // sterndrives hung off the transom at the KEEL the loft drew, not at a
    // depth typed in beside a prism that no longer exists
    // Twin shafts under the bottom, each on a P-bracket with a spade rudder
    // astern of the screw, and trim tabs on the transom (they used to be two
    // screws hanging in the water under the platform with nothing holding them).
    if (st) {
      inboardGear(b, st, { props: [[0.88, -6.05], [-0.88, -6.05]], r: 0.30, shaft: 2.4 });
      trimTabs(b, st, 1.25, 0.62, 0.30);
    } else {
      b.add(propGroup(1.5, [[0.85, keelAt(-6.9) + 0.10, -7.15], [-0.85, keelAt(-6.9) + 0.10, -7.15]]));
    }
    yield;
    // nav lights on the DECK EDGE where they belong: the hull is 1.0 m wide at
    // z 5.6, so the old hw (2.1) put both lamps in mid-air off the bow.
    navLights(b, hbAt(5.6), sheerAt(5.6) + 0.10, 5.6, -6.9, 5.42);
    return yield* finish.steps(b, { width: w, length: len, height: 5.6, wheelbase: len * 0.6 });
  });

  // ---- YACHT — Nordholm Aurelia 112 (34m motor yacht) ----------------------
  // Research §F's deck stack, stern to bow / bottom to top. This hull is SLOW
  // (16 kn top, 13 kn cruise) and never planes — that is the whole character.
  // Four levels connected by ONE central staircase per level, and side decks
  // running the full length both sides: for a game, that loop is the anatomy
  // that matters, because it is the only fore/aft route that isn't interior.
  const Y = {
    LEN: 34, BEAM: 7.6, HB: 3.8,
    KEEL: -2.20,          // moulded depth below the waterline
    MAIN: 2.30,           // main-deck sole
    SUP1: 5.10,           // main-deck superstructure top / upper-deck underside
    UPPER: 5.30,          // upper-deck sole
    SUP2: 7.95,           // upper superstructure top
    SUN: 8.20,            // sun-deck sole
    PLAT: 0.35,           // swim platform (the boarding point) — at water level
    GAR: 1.05,            // tender-garage floor
  };
  const buildYacht = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = Y.LEN, hw = Y.HB;
    const hull = M.hull(), topside = M.hullDark(), boot = M.boot(), teak = M.teak();
    const dark = M.dark(), glass = M.glass(), chrome = M.chrome(), pad = M.pad();
    const grey = M.grey(), liner = M.liner(), wood = M.wood(), screen = M.screen(), warm = M.warm();
    const FB = Y.MAIN;    // freeboard: main deck sits 2.30 above the waterline
    declareRoom(b, "yacht34-saloon", "Main saloon and dining room");
    declareRoom(b, "yacht34-skylounge", "Upper skylounge");
    declareRoom(b, "yacht34-wheelhouse", "Wheelhouse");
    declareRoom(b, "yacht34-garage", "Tender garage");
    declareRoom(b, "yacht34-sundeck", "Sun deck");

    yield;
    // ---- THE HULL: ONE LOFTED SHELL -----------------------------------------
    // Was FIVE width-stepped prisms — three visible plan jumps and a vertical
    // side. A 34 m semi-displacement motor yacht is round-bilged forward
    // (which is why she is quiet at 13 knots) and hard-chined aft (which is
    // why she can be pushed to 16), carries a pronounced sheer, and closes on
    // a broad low transom. warpBilge() is what makes ONE loft do both ends:
    // stationsFromLines takes a single bilge exponent, so the aft sections get
    // their turn re-solved almost square while the forebody stays round.
    const HL = LOFT();
    let st = null, out = null;
    if (HL) {
      st = HL.stationsFromLines({
        loa: L, beam: Y.BEAM, draft: -Y.KEEL, freeboard: FB,
        sheerBow: 0.80, sheerStern: 0,
        roundBilge: true, bilgeN: 2.2, maxBeamHeight: 0.72,
        flareBow: 22, tumblehome: 4, transomRake: 4,
        tKeel: 0.42, rockerAft: 0.97, n: 21,
        // THE PLAN. The default taper is a power of the REMAINING length, so
        // it starts shedding beam the instant the midbody ends and the
        // forebody becomes a spike. A ship holds her beam and then loses it
        // fast at the very end — the `1 - u^1.75` curve yachts.js proved.
        // It must reach EXACTLY zero at the stem. A plan that floors at 0.02
        // leaves the bow station 7.6 cm wide, which is wider than the loft's
        // collapse threshold — so the two halves never meet and the ship ends
        // in an open rectangular hole you can see the inside of the hull
        // through. THE STEM IS WHERE THE HULL CLOSES.
        planHalfBeam: function (t) {
          if (t < 0.16) return 0.94 + 0.06 * Math.pow(t / 0.16, 0.75);
          if (t <= 0.62) return 1;
          const u = clampN((t - 0.62) / 0.38, 0, 1);
          return Math.max(0, 1 - Math.pow(u, 1.75));
        },
      });
      warpBilge(st, 5.0, 1.9, 0.26, 0.60);
      loftHull(b, st, hull, { rings: 13, transom: "flat",
        paint: YT_PAINT });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : Y.KEEL);
    if (HL && st) {
      [1, -1].forEach(function (side) {
        // Boot stripe, topside band and the AFT CHINE STRAKE, all read off the
        // skin so they stay on it as the hull narrows.
        const band = HL.strip(skinRun(st, side, -16.6, 14.6, (z) => sheerAt(z) - 0.62, 0.02, 1.1), 0.22, topside, { segments: 70, radial: 5 });
        if (band) { band.castShadow = false; b.add(band); }
        const chine = HL.strip(chineRun(st, side, 0.05, 0).filter((p) => p[2] < 3.0), 0.10, paintedHullMat(hull, YT_PAINT), { segments: 40, radial: 4 });
        if (chine) { chine.castShadow = false; b.add(chine); }
        // BOW THRUSTER TUNNEL — a real ship has one and you can see it: a dark
        // disc a third of the way down the stem, one each side of the same
        // athwartships tube.
        hullDisc(b, st, side, 13.2, keelAt(13.2) * 0.52, 0.46, dark, { thick: 0.10, seg: 16 });
        // ANCHOR POCKET: the recess the hook sits in, and the pipe above it.
        // Proud by 8 mm, not sunk: a panel pushed INTO the skin grazes it and
        // z-fights, which reads as a dithered black rectangle bolted to the bow.
        hullPanel(b, st, side, 15.1, FB - 0.35, 0.90, 0.62, dark, { thick: 0.05, outset: 0.008 });
        // HULL PORTLIGHTS: the lower-deck cabin row, on the skin, each turned
        // to the surface normal at its own station.
        [-7.6, -5.4, -3.2, -1.0, 1.2, 3.4, 5.6].forEach(function (z) {
          hullDisc(b, st, side, z, FB - 1.35, 0.20, glass, { thick: 0.07, seg: 12, outset: 0.005 });
        });
      });
    }
    yield;
    // BULBOUS BOW, seated on the forefoot the loft actually drew.
    const bulbZ = 15.2;
    addCyl(b, 0.55, 2.4, 0, keelAt(bulbZ) - 0.30, bulbZ, hull, 10).rotation.x = Math.PI / 2;
    addCyl(b, 0.40, 0.40, 0, keelAt(bulbZ) - 0.30, bulbZ + 1.15, hull, 10).rotation.x = Math.PI / 2;

    yield;
    // ---- SWIM PLATFORM / TRANSOM (water level) — THE boarding point.
    addBox(b, 5.95, 0.18, 1.8, 0, Y.PLAT, -17.4, teak);
    addBox(b, 1.0, 0.10, 0.30, 2.0, Y.PLAT - 0.45, -17.2, chrome);   // boarding steps
    addBox(b, 1.0, 0.10, 0.30, 2.0, Y.PLAT - 0.90, -17.2, chrome);
    // fresh-water shower post + a pair of cleats
    addBox(b, 0.10, 0.85, 0.10, -2.2, Y.PLAT + 0.45, -17.1, chrome);
    yield;
    // ---- TENDER GARAGE just forward of it, hinged transom door.
    addBox(b, 4.6, 0.14, 2.4, 0, Y.GAR, -15.4, grey);
    addBox(b, 4.14, 1.30, 0.12, 0, Y.GAR + 0.75, -16.55, topside);    // transom door
    // The tender is the actual registry RIB builder, stowed athwartships—not a
    // blue box labelled "RIB". Rename its prop so the yacht's own screws remain
    // the animated boatProp selected by finish().
    const storedTender = buildDinghy();
    storedTender.name = "yacht34_stowed_tender";
    // The tender is a REGISTRY BUILD, so it arrives carrying its own
    // `hull_surface` mesh and its own hullSurface flag. Anything that asks
    // "which mesh is this vessel's shell" then finds the RIB's 3.9 m loft
    // inside a 34 m yacht and reports the yacht's beam as 3.9 m out. Same
    // reason its prop is renamed two lines down.
    storedTender.traverse(function (o) {
      if (o.name === "hull_surface") o.name = "yacht34_stowed_hull";
      if (o.userData && o.userData.hullSurface) delete o.userData.hullSurface;
    });
    storedTender.position.set(0, Y.GAR + 0.30, -15.20);
    storedTender.rotation.y = Math.PI / 2;
    storedTender.scale.setScalar(0.86);
    const storedProp = storedTender.getObjectByName("boat_prop");
    if (storedProp) storedProp.name = "yacht34_stowed_prop";
    delete storedTender.userData.boatProp;
    b.add(storedTender);
    addFixtureBox(b, "tender-cradle", 0.18, 0.28, 1.80, 0.86, Y.GAR + 0.17, -15.2, chrome);
    addFixtureBox(b, "tender-cradle", 0.18, 0.28, 1.80, -0.86, Y.GAR + 0.17, -15.2, chrome);
    addCabinet(b, -1.80, Y.GAR + 0.07, -14.65, 0.48, 0.82, 1.25, liner);
    addFixtureBox(b, "garage-light", 1.25, 0.05, 0.24, 0, Y.GAR + 2.05, -15.25, warm);
    // TRANSOM STAIRS, swim platform -> beach club, one flight each side of the
    // garage door. 1.93m in one step is far past physics.js's 0.45m STEP_UP:
    // without these the boarding point is a dead end and a swimmer who hauls
    // out onto the platform can never reach the rest of the boat.
    for (const side of [1, -1]) {
      addStairs(b, side * 2.55, 0.80, -16.5, 1, Y.PLAT + 0.09, Y.MAIN + 0.07, 6, teak, true);
      yield;
    }
    yield;
    // ---- AFT DECK / "BEACH CLUB": the social hub, day beds and a bar.
    // Leave both stairwells open down to the platform. A continuous slab
    // covered three treads and made the first downward step almost a metre.
    addBox(b, 6.8, 0.14, 3.24, 0, Y.MAIN, -12.72, teak);
    addBox(b, 4.28, 0.14, 1.36, 0, Y.MAIN, -15.02, teak);
    addBox(b, 3.95, 0.42, 0.55, 0, Y.MAIN + 0.28, -15.4, pad);        // aft day bed
    for (const side of [1, -1]) {
      addBox(b, 0.55, 0.42, 1.65, side * 2.98, Y.MAIN + 0.28, -12.42, pad);
      addRail(b, side * 3.35, -16.0, -11.6, Y.MAIN + 0.07, chrome, 1.7);
      yield;
    }
    addBox(b, 3.0, 0.95, 0.60, 0, Y.MAIN + 0.55, -11.5, dark);       // bar

    yield;
    // ---- MAIN DECK: alfresco dining cockpit, then the saloon behind sliding
    // glass. Superstructure half-width 2.60 so the side decks (2.60..3.50,
    // 0.90m wide) run clear the full length. That is the critical loop.
    addBox(b, 6.4, 0.14, 3.0, 0, Y.MAIN, -10.0, teak);               // cockpit sole
    // dining table 0.3 m further aft, clear of the foot of the main stair
    addTable(b, -1.81, Y.MAIN + 0.07, -10.45, 1.50, 1.0, teak, chrome);
    addCabinShell(b, { width: 5.20, z0: -8.60, z1: 9.40, y0: Y.MAIN, y1: Y.SUP1,
      doorW: 1.65, body: hull, liner: liner, glass: glass, roofHole: YACHT_WELL_1 });
    for (const side of [1, -1]) {
      // SIDE DECKS both sides, railed — as a ribbon on the deck EDGE. The
      // 20 m box they used to be ran at a constant 3.50 m half-width through a
      // bow that is 2.78 m wide at z 10, so the last four metres of each side
      // deck hung in the air outboard of the ship.
      const inner = [], outer = [];
      for (let i = 0; i <= 16; i++) {
        const z = -9.6 + (16.0 * i) / 16;
        const y = sheerAt(z) + 0.08;
        outer.push([side * Math.max(0.4, hbAt(z) - 0.16), y, z]);
        inner.push([side * Math.max(0.3, Math.min(2.60, hbAt(z) - 1.02)), y, z]);
      }
      sheet(b, [inner, outer], teak, { flip: side > 0 });
      yield;
      bulwark(b, out || { sheerYAt: () => FB, halfBeamAt: () => hw },
        side, -9.6, 12.4, 0.78, 0.14, hull, liner, chrome, 1.1);
      yield;
      sheerRail(b, out || { sheerYAt: () => FB, halfBeamAt: () => hw },
        side, -9.4, 11.6, 0.78, chrome, { spacing: 2.0, inset: 0.24, height: 0.85 });
      yield;
    }
    yield;
    // Main saloon: the shell now contains a deliberate room with an open
    // centre aisle. The long lounge, dining zone and galley each occupy a side
    // instead of being one giant console-shaped obstruction.
    addBox(b, 5.1, 0.08, 18.0, 0, Y.MAIN + 0.08, 0.4, wood);
    addSlab(b, 4.84, 0.06, 16.3, 0, Y.SUP1 - 0.20, 0.15, liner, YACHT_WELL_1);
    addFixtureBox(b, "saloon-settee", 0.68, 0.50, 4.1, 1.88, Y.MAIN + 0.35, -4.4, pad);
    addFixtureBox(b, "saloon-settee-back", 0.14, 0.78, 4.1, 2.18, Y.MAIN + 0.72, -4.4, pad);
    addTable(b, 0.72, Y.MAIN + 0.08, -4.4, 1.35, 1.25, wood, chrome);
    addTable(b, 0, Y.MAIN + 0.08, 1.25, 2.1, 1.25, wood, chrome);
    [[-0.72, 0.25], [0.72, 0.25], [-0.72, 2.25], [0.72, 2.25]].forEach(function (p) {
      addSeat(b, p[0], Y.MAIN + 0.08, p[1], p[1] < 1 ? 0 : Math.PI, pad, chrome);
    });
    addCabinet(b, -2.05, Y.MAIN + 0.08, 4.05, 0.62, 0.94, 3.0, liner);
    addFixtureBox(b, "galley-counter", 0.72, 0.10, 3.0, -2.00, Y.MAIN + 1.07, 4.05, wood);
    addScreen(b, 2.28, Y.MAIN + 1.45, -1.5, 1.15, 0.72, Math.PI / 2, screen);
    [-5.0, 0.0, 5.0].forEach(function (z) {
      addFixtureBox(b, "ceiling-light", 0.95, 0.04, 0.28, 0, Y.SUP1 - 0.25, z, warm);
    });
    yield;
    // ---- FOREDECK: windlass, anchor locker, forward sunpad. The deck is the
    // shape of the DECK EDGE — it narrows to the stem and climbs with the
    // sheer, which a 5 x 4.4 m slab at one height cannot do on a bow that
    // loses 2 m of half-beam over its own length.
    (function () {
      const p = [], m = [], s = [];
      for (let i = 0; i <= 12; i++) {
        const z = 9.6 + (7.0 * i) / 12;
        const y = sheerAt(z) + 0.08, x = Math.max(0.06, hbAt(z) - 0.16);
        p.push([x, y, z]); m.push([0, y + 0.05, z]); s.push([-x, y, z]);
      }
      sheet(b, [p, m, s], teak, {});
    })();
    addBox(b, 2.9, 0.20, 2.6, 0, sheerAt(12.0) + 0.22, 12.0, pad);   // forward sunpad
    addBox(b, 0.70, 0.36, 0.70, 0, sheerAt(14.9) + 0.28, 14.9, chrome);  // windlass
    addBox(b, 0.30, 0.50, 0.70, 0, sheerAt(16.2) - 0.15, 16.2, chrome);  // anchor in the pocket

    yield;
    // The first flight rises inside the saloon, clear of the sliding doors.
    addStairs(b, -1.36, 1.40, YACHT_WELL_1.z0, 1, Y.MAIN + 0.12, Y.UPPER + 0.08, 8, teak, true);
    yield;
    // ---- UPPER DECK: skylounge aft, WHEELHOUSE FORWARD ON THIS DECK (§F: not
    // at the very top on a hull this size).
    addSlab(b, 5.6, 0.16, 17.6, 0, Y.UPPER, 0.2, teak, YACHT_WELL_1);
    addCabinShell(b, { width: 4.60, z0: -6.60, z1: 7.40, y0: Y.UPPER, y1: Y.SUP2,
      doorW: 1.45, body: hull, liner: liner, glass: glass, roofHole: YACHT_WELL_2 });
    for (const side of [1, -1]) {
      // upper side decks
      addBox(b, 0.80, 0.12, 12.0, side * 2.65, Y.UPPER + 0.16, 1.0, teak);
      addRail(b, side * 3.00, -6.0, 8.0, Y.UPPER + 0.22, chrome, 2.0);
      yield;
    }
    yield;
    // Skylounge aft of the bridge, distinct in palette and arrangement from
    // the main saloon below.
    addSlab(b, 4.30, 0.06, 12.8, 0, Y.SUP2 - 0.20, 0.15, liner, YACHT_WELL_2);
    addFixtureBox(b, "skylounge-settee", 0.75, 0.48, 2.20, -1.65, Y.UPPER + 0.34, -1.58, pad);
    addFixtureBox(b, "skylounge-settee-back", 0.14, 0.78, 2.20, -1.98, Y.UPPER + 0.72, -1.58, M.teakDk());
    addTable(b, -0.85, Y.UPPER + 0.08, -1.58, 0.63, 1.1, wood, chrome);
    addCabinet(b, 1.88, Y.UPPER + 0.08, 0.74, 0.54, 0.92, 2.6, liner);
    addFixtureBox(b, "skylounge-bar", 0.65, 0.10, 2.6, 1.85, Y.UPPER + 1.08, 0.74, wood);
    // wheelhouse: raked screen, console, two helm chairs
    addPrism(b, 3.60, [[5.2, Y.UPPER + 0.16], [5.3, Y.UPPER + 1.05], [6.6, Y.UPPER + 1.10], [6.8, Y.UPPER + 0.16]], 0, dark);
    addWheel(b, "helm-wheel", 0.20, -0.85, Y.UPPER + 0.98, 5.19, chrome, 3).rotation.x = Math.PI / 2;
    [-1.10, 0, 1.10].forEach(function (x) {
      addScreen(b, x, Y.UPPER + 1.16, 5.63, 0.75, 0.29, 0, screen);
    });
    [0.85, -0.85].forEach(function (x) {
      addBox(b, 0.56, 0.18, 0.56, x, Y.UPPER + 0.55, 4.9, pad);
      addBox(b, 0.56, 0.50, 0.14, x, Y.UPPER + 0.90, 4.62, pad);
    });
    addTable(b, 1.65, Y.UPPER + 0.08, 3.55, 0.90, 1.20, wood, chrome);     // chart table
    addCabinet(b, -1.92, Y.UPPER + 0.08, 3.45, 0.46, 0.88, 1.55, liner);

    yield;
    // ---- SECOND STAIRCASE, upper -> sun deck.
    addStairs(b, 1.32, 1.30, YACHT_WELL_2.z0, 1, Y.UPPER + 0.08, Y.SUN + 0.08, 8, teak, true);

    yield;
    // ---- SUN DECK (top): sunpads, jacuzzi, bar, davit. No helipad — research
    // §F is explicit that nothing under ~65m carries one.
    addSlab(b, 4.8, 0.16, 11.0, 0, Y.SUN, -0.6, teak, YACHT_WELL_2);
    for (const side of [1, -1]) {                                 // sunpads, either side of the stair head
      addBox(b, 0.96, 0.22, 2.8, -0.82 + side * 0.545, Y.SUN + 0.19, -4.0, pad);
      yield;
    }
    addBox(b, 2.4, 0.16, 2.4, 0, Y.SUN + 0.16, 1.2, M.grey());
    for (const side of [-1, 1]) {
      addBox(b, 2.4, 0.50, 0.18, 0, Y.SUN + 0.49, 1.2 + side * 1.11, liner);
      addBox(b, 0.18, 0.50, 2.04, side * 1.11, Y.SUN + 0.49, 1.2, liner);
    }
    addBox(b, 2.04, 0.06, 2.04, 0, Y.SUN + 0.62, 1.2, cabinGlass());
    addBox(b, 2.6, 0.95, 0.60, 0, Y.SUN + 0.48, 3.6, dark);          // bar
    for (const side of [1, -1]) {
      addRail(b, side * 2.30, -5.6, 4.4, Y.SUN + 0.08, chrome, 1.8);
      yield;
    }
    yield;
    // mast / radar arch: sockets on the sun deck, exact crossbar endpoints.
    for (const side of [1, -1]) {
      addTubeBetween(b, [side * 1.20, Y.SUN + 0.08, 4.28], [side * 1.02, Y.SUN + 2.05, 4.60], 0.085, grey, 8);
      yield;
    }
    addTubeBetween(b, [-1.02, Y.SUN + 2.05, 4.60], [1.02, Y.SUN + 2.05, 4.60], 0.10, grey, 8);
    addCyl(b, 0.34, 0.14, 0, Y.SUN + 2.22, 4.6, grey, 10);
    addTubeBetween(b, [0, Y.SUN + 2.05, 4.60], [0, Y.SUN + 3.40, 4.60], 0.055, grey, 8);
    b.userData.marineFixtureCount += 9;                               // exterior social/helm fittings

    // twin shafts + screws well under the counter
    // On shafts with P-brackets and rudders now, not hanging in the sea.
    if (st) {
      inboardGear(b, st, { props: [[1.55, -13.2], [-1.55, -13.2]], r: 0.62, shaft: 5.0 });
    } else {
      b.add(propGroup(2.6, [[1.55, Y.KEEL * 0.72, -15.6], [-1.55, Y.KEEL * 0.72, -15.6]]));
    }
    yield;
    // lamps on the DECK EDGE at z 13.8, where the hull is 1.5 m wide — not at
    // the maximum half-beam, which floated them 2.3 m off the bow.
    navLights(b, hbAt(13.8), sheerAt(13.8) + 0.20, 13.8, -16.6, Y.SUN + 3.30);
    return yield* finish.steps(b, { width: Y.BEAM, length: Y.LEN, height: 11.4, wheelbase: Y.LEN * 0.6 });
  });

  // ---- DECK SPECS (LOCAL space, consumed by CBZ.movingPlatform) ------------
  function cruiserDeck() {
    const SHEER = 1.30;
    const decks = [
      { x: 0, z: -7.91, w: 3.0, d: 1.82, top: 0.24 + 0.07 },        // swim platform
      { x: 0, z: -4.4, w: 3.6, d: 4.4, top: SHEER + 0.05 },       // cockpit sole
      // the side decks are a ribbon on the sheer now, so their sole is the
      // sheer + 0.06 rather than a hand-typed SHEER + 0.20
      { x: 1.70, z: 1.4, w: 0.66, d: 7.2, top: SHEER + 0.09 },    // side deck port
      { x: -1.70, z: 1.4, w: 0.66, d: 7.2, top: SHEER + 0.09 },   // side deck stbd
      { x: 0, z: 0.325, w: 2.66, d: 5.05, top: SHEER + 0.12 },      // enterable saloon sole
      { x: 0, z: 4.6, w: 2.0, d: 2.8, top: SHEER + 0.29 },        // foredeck
      { x: 0, z: 0.075, w: 3.0, d: 5.05, top: 3.81 },                // flybridge (aft edge -2.45: the ladder head)
    ];
    decks.push({ x: 1.20, z: -6.63, w: 0.74, d: 0.54, top: 1.49 });
    stairDecks(decks, 1.20, 0.74, -7.98, 1, 0.31, 1.49, 3);        // transom -> cockpit
    stairDecks(decks, 1.34, 0.79, -4.56, 1, SHEER + 0.05, 3.81, 6);   // cockpit -> flybridge
    return {
      decks: decks,
      walls: [
        // Saloon perimeter, not one solid blocker. The 1.0 m opening in the
        // aft face matches the sliding door and makes the authored room real.
        { x: 1.40, z: 0.2, w: 0.10, d: 4.8, y0: SHEER + 0.12, y1: 3.60 },
        { x: -1.40, z: 0.2, w: 0.10, d: 4.8, y0: SHEER + 0.12, y1: 3.60 },
        { x: 0.92, z: -2.18, w: 0.84, d: 0.10, y0: SHEER + 0.12, y1: 3.60 },
        { x: -0.92, z: -2.18, w: 0.84, d: 0.10, y0: SHEER + 0.12, y1: 3.60 },
        { x: 0, z: 2.82, w: 2.70, d: 0.10, y0: SHEER + 0.12, y1: 3.60 },
        { x: 2.03, z: 1.4, w: 0.10, d: 7.2, y0: SHEER + 0.09, y1: SHEER + 1.10 },
        { x: -2.03, z: 1.4, w: 0.10, d: 7.2, y0: SHEER + 0.09, y1: SHEER + 1.10 },
        // starboard rail starts 0.4 m further forward: the ladder lands at
        // the flybridge's aft starboard corner and you step on past it
        { x: 1.48, z: 0.65, w: 0.08, d: 3.5, y0: 3.81, y1: 4.75 },  // flybridge rails
        { x: -1.48, z: 0.45, w: 0.08, d: 3.9, y0: 3.81, y1: 4.75 },
      ],
      riders: true, yaw: true, camYaw: false, bodyYaw: true, tilt: true,
      onLeave: "upward", id: "cruiser-decks",
    };
  }
  function yachtDeck() {
    const decks = [
      { x: 0, z: -17.4, w: 5.95, d: 1.8, top: Y.PLAT + 0.09 },       // swim platform
      { x: 0, z: -15.4, w: 4.6, d: 2.4, top: Y.GAR + 0.07 },        // tender garage
      { x: 0, z: -12.72, w: 6.8, d: 3.24, top: Y.MAIN + 0.07 },      // beach club
      { x: 0, z: -15.02, w: 4.28, d: 1.36, top: Y.MAIN + 0.07 },
      { x: 0, z: -10.0, w: 6.4, d: 3.0, top: Y.MAIN + 0.07 },       // dining cockpit
      // the side decks follow the deck edge now: 16 m of run, inside the
      // half-beam at BOTH ends (they used to be 20 m boxes at a constant 3.50
      // through a bow 2.78 m wide)
      { x: 3.02, z: -1.6, w: 0.86, d: 16.0, top: Y.MAIN + 0.14 },   // side deck port
      { x: -3.02, z: -1.6, w: 0.86, d: 16.0, top: Y.MAIN + 0.14 },  // side deck stbd
      { x: 0, z: 0.4, w: 5.1, d: 18.0, top: Y.MAIN + 0.12 },      // enterable main saloon
      { x: 0, z: 11.6, w: 3.6, d: 3.6, top: Y.MAIN + 0.42 },        // foredeck
      { x: 2.65, z: 1.0, w: 0.80, d: 12.0, top: Y.UPPER + 0.22 },   // upper side deck
      { x: -2.65, z: 1.0, w: 0.80, d: 12.0, top: Y.UPPER + 0.22 },
    ];
    // upper deck and sun deck, each with its stairwell cut out
    deckWithHole(decks, { x: 0, z: 0.2, w: 5.6, d: 17.6, top: Y.UPPER + 0.08 }, YACHT_WELL_1);
    deckWithHole(decks, { x: 0, z: -0.6, w: 4.8, d: 11.0, top: Y.SUN + 0.08 }, YACHT_WELL_2);
    // transom -> beach club, both sides (the boarding route off the platform)
    stairDecks(decks, 2.55, 0.80, -16.5, 1, Y.PLAT + 0.09, Y.MAIN + 0.07, 6);
    stairDecks(decks, -2.55, 0.80, -16.5, 1, Y.PLAT + 0.09, Y.MAIN + 0.07, 6);
    stairDecks(decks, -1.36, 1.40, YACHT_WELL_1.z0, 1, Y.MAIN + 0.12, Y.UPPER + 0.08, 8);   // main -> upper
    stairDecks(decks, 1.32, 1.30, YACHT_WELL_2.z0, 1, Y.UPPER + 0.08, Y.SUN + 0.08, 8);    // upper -> sun
    return {
      decks: decks,
      walls: [
        { x: 0, z: -16.55, w: 4.14, d: 0.12, y0: Y.GAR, y1: Y.MAIN + 0.07 },
        // Main saloon perimeter with an aft double-door opening.
        { x: 2.60, z: 0.4, w: 0.12, d: 18.0, y0: Y.MAIN + 0.12, y1: Y.SUP1 },
        { x: -2.60, z: 0.4, w: 0.12, d: 18.0, y0: Y.MAIN + 0.12, y1: Y.SUP1 },
        { x: 1.75, z: -8.56, w: 1.70, d: 0.12, y0: Y.MAIN + 0.12, y1: Y.SUP1 },
        { x: -1.75, z: -8.56, w: 1.70, d: 0.12, y0: Y.MAIN + 0.12, y1: Y.SUP1 },
        { x: 0, z: 9.38, w: 5.10, d: 0.12, y0: Y.MAIN + 0.12, y1: Y.SUP1 },
        // Upper skylounge / wheelhouse perimeter, also entered at the aft glass.
        { x: 2.30, z: 0.4, w: 0.12, d: 14.0, y0: Y.UPPER + 0.12, y1: Y.SUP2 },
        { x: -2.30, z: 0.4, w: 0.12, d: 14.0, y0: Y.UPPER + 0.12, y1: Y.SUP2 },
        { x: 1.55, z: -6.56, w: 1.45, d: 0.12, y0: Y.UPPER + 0.12, y1: Y.SUP2 },
        { x: -1.55, z: -6.56, w: 1.45, d: 0.12, y0: Y.UPPER + 0.12, y1: Y.SUP2 },
        { x: 0, z: 7.38, w: 4.50, d: 0.12, y0: Y.UPPER + 0.12, y1: Y.SUP2 },
        { x: 3.52, z: -1.6, w: 0.14, d: 16.0, y0: Y.MAIN + 0.14, y1: Y.MAIN + 1.30 },
        { x: -3.52, z: -1.6, w: 0.14, d: 16.0, y0: Y.MAIN + 0.14, y1: Y.MAIN + 1.30 },
        { x: 3.00, z: 1.0, w: 0.10, d: 12.0, y0: Y.UPPER + 0.22, y1: Y.UPPER + 1.20 },
        { x: -3.00, z: 1.0, w: 0.10, d: 12.0, y0: Y.UPPER + 0.22, y1: Y.UPPER + 1.20 },
        { x: 2.30, z: -0.6, w: 0.10, d: 10.0, y0: Y.SUN + 0.08, y1: Y.SUN + 1.05 },
        { x: -2.30, z: -0.6, w: 0.10, d: 10.0, y0: Y.SUN + 0.08, y1: Y.SUN + 1.05 },
      ],
      riders: true, yaw: true, camYaw: false, bodyYaw: true,
      // tilt: the rig reads the hull's live pitch/roll, so a pitching deck
      // raises and lowers a standing rider correctly at the bow. On a 34m hull
      // in a swell that is the difference between a deck and a floor.
      tilt: true, onLeave: "upward", id: "yacht-decks",
    };
  }

  // ============================================================
  //  3c. THE SHARK SEA'S MISSING CRAFT (2026-09-27)
  // ============================================================
  // The beach fleet ran kayak -> cruiser. A real warm-water beach has three
  // more things on it that a shark game in particular needs: the paddleboard
  // (the classic silhouette-from-below, and the smallest meal on the surface),
  // the dive boat (a working boat that PUTS PEOPLE IN THE WATER), and a ship
  // on the horizon so the sea has a far edge with scale in it.

  // ---- PADDLEBOARD — 11' all-round SUP (3.35 m x 0.81 m) -------------------
  // A foam plank: a rockered nose, a squared tail, rails rolled in, a deck pad
  // and ONE fin. From below it is the silhouette every shark documentary
  // opens on, so the bottom is white and the fin is the whole underside.
  const buildSup = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 3.35, W = 0.81;
    const board = M.board(), pad = M.boardPad(), dark = M.dark(), grey = M.grey();
    declareRoom(b, "sup-deck", "Deck pad");
    const HL = LOFT();
    let out = null, st = null;
    if (HL) {
      st = HL.stationsFromLines({
        loa: L, beam: W, draft: 0.05, freeboard: 0.075,
        sheerBow: 0.10, sheerStern: 0.02,
        roundBilge: true, bilgeN: 3.4, maxBeamHeight: 0.55, tumblehome: 40, flareBow: 0,
        transomRake: 0, midBody0: 0.30, midBody1: 0.56, transomBeamFrac: 0.50,
        entryPow: 1.15, rockerAft: 0.55, tKeel: 0.45, n: 17,
        // A board's outline is ONE smooth curve (wide point just aft of the
        // middle, a round nose, a squared tail) — the midbody/entry plan put
        // shoulders on it.
        planHalfBeam: function (t) {
          if (t < 0.46) return 0.50 + 0.50 * Math.pow(Math.sin((t / 0.46) * Math.PI * 0.5), 0.8);
          return Math.pow(Math.max(0, Math.cos(((t - 0.46) / 0.54) * Math.PI * 0.5)), 0.75);
        },
        // NOSE ROCKER is the BOTTOM rising, not the deck: the keel climbs to
        // within 4 cm of the deck at the nose (a depth fraction below zero is
        // a height above the waterline), and kicks up a little at the tail.
        keelProfile: function (t) {
          if (t < 0.2) return 1 - 0.3 * (0.2 - t) / 0.2;
          if (t < 0.62) return 1;
          return 1 - 3.8 * Math.pow((t - 0.62) / 0.38, 2);
        },
      });
      loftHull(b, st, board, {
        rings: 9, transom: "flat", deck: true, deckCamber: 0.012, deckCols: 7,
        paint: { bottom: 0xe9edf0, dirt: 0.10, slime: 0.03, scale: 0.4 },
      });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : 0.075);
    // traction pad over the standing area, a kick-pad at the tail
    // (the deck is crowned 1.2 cm over the rails: the pad sits on the crown)
    addBox(b, 0.62, 0.012, 1.25, 0, sheerAt(-0.15) + 0.019, -0.15, pad);
    addBox(b, 0.46, 0.035, 0.24, 0, sheerAt(-1.30) + 0.030, -1.30, pad);
    markFixture(b, addBox(b, 0.14, 0.012, 0.06, 0, sheerAt(0.2) + 0.026, 0.2, dark), "carry-handle");
    markFixture(b, addCyl(b, 0.018, 0.02, 0, sheerAt(-1.60) + 0.01, -1.60, grey, 8), "leash-plug");
    // THE FIN: a raked US-box fin under the tail
    const fin = addPrism(b, 0.012, [[-1.60, -0.23], [-1.53, 0.0], [-1.30, 0.0], [-1.48, -0.23]], -0.045, dark);
    markFixture(b, fin, "fin");
    // the paddle, laid along the deck beside the pad
    const paddle = new THREE.Group();
    paddle.position.set(0.25, sheerAt(0.3) + 0.045, 0.3);
    const shaft = addCyl(paddle, 0.015, 1.90, 0, 0, 0, dark, 7);
    shaft.rotation.x = Math.PI / 2;
    addBox(paddle, 0.20, 0.014, 0.44, 0, 0, -1.12, M.pwcAccent());
    addBox(paddle, 0.13, 0.03, 0.04, 0, 0.01, 0.96, dark);
    markFixture(b, paddle, "paddle");
    b.add(paddle);
    return yield* finish.steps(b, { width: W, length: L, height: 0.22, wheelbase: L * 0.6 });
  });

  // ---- DIVE BOAT — 12 m day dive boat ---------------------------------------
  // Wheelhouse forward, a big open dive deck aft under a hardtop, tank racks
  // down both sides with the divers sat in front of them, a wide dive platform
  // and two ladders into the water, the diver-down flag up. Twin inboards on
  // shafts with rudders. This is the boat that puts bodies into a shark's sea.
  // The tank room has a raised wheelhouse and a low dive gate. Keep the
  // loft opening, physical soles and the two short flights on one datum.
  const DIVE = { sole: 0.585, platform: 0.28, house: 1.24, z0: 1.10, z1: 4.10 };
  function diveDeck() {
    const F = DIVE;
    const decks = [
      { x: 0, z: -6.46, w: 3.50, d: 0.95, top: F.platform },
      { x: 0, z: -5.88, w: 2.94, d: 0.48, top: F.sole },
      { x: 0, z: -2.31, w: 3.18, d: 6.82, top: F.sole },
      { x: 0, z: 2.60, w: 2.76, d: 3.0, top: F.house },
      { x: 0, z: -1.95, w: 3.30, d: 5.9, top: F.house + 2.25 },
      { x: 0, z: 2.60, w: 2.8, d: 3.0, top: F.house + 2.18 },
    ];
    stairDecks(decks, 0, 1.04, F.z0 - 1.08, 1, F.sole, F.house, 3);
    const walls = [
      { x: 0, z: F.z1, w: 2.80, d: 0.14, y0: F.house, y1: F.house + 2.18 },
      { x: 0, z: 3.72, w: 2.40, d: 0.50, y0: F.house, y1: F.house + 0.77 },
    ];
    for (const side of [-1, 1]) {
      walls.push({ x: side * 1.40, z: 2.60, w: 0.14, d: 3.0, y0: F.house, y1: F.house + 2.18 },
        { x: side * 0.96, z: F.z0, w: 0.88, d: 0.14, y0: F.house, y1: F.house + 2.18 },
        { x: side * 1.30, z: -2.45, w: 0.54, d: 5.2, y0: F.sole, y1: F.sole + 1.2 });
    }
    return { decks, walls, riders: true, yaw: true, camYaw: false, bodyYaw: true, tilt: true,
      onLeave: "upward", id: "dive-decks" };
  }
  const buildDiveboat = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 12, W = 4.0, hw = W * 0.5, FB = 1.10, KEEL = -0.85;
    const hull = M.alloy(), topside = M.hullDark(), dark = M.dark(), grey = M.grey();
    const chrome = M.chrome(), glass = M.glass(), pad = M.pad(), liner = M.liner();
    const teak = M.teakDk(), screen = M.screen();
    const deckPaint = sharedMat("mh-divedeck", 0x8d969d, { emissive: 0x15191c, ei: 0.16 });
    const tankY = sharedMat("mh-tank", 0xe2b21c, { emissive: 0x3a2a04, ei: 0.22 });
    const tankS = sharedMat("mh-tank2", 0xb8c0c6, { emissive: 0x23282c, ei: 0.2 });
    declareRoom(b, "dive-deck", "Dive deck");
    declareRoom(b, "dive-wheelhouse", "Wheelhouse");
    const HL = LOFT();
    const CK = { z0: -6.0, z1: DIVE.z1, halfW: 1.62 };
    let st = null, out = null;
    if (HL) {
      st = HL.stationsFromLines({
        loa: L, beam: W, draft: -KEEL, freeboard: FB,
        sheerBow: 0.55, sheerStern: 0.04,
        deadrise: 14, deadriseBow: 46, flareBow: 18, tumblehome: 0,
        transomRake: 5, midBody0: 0.14, midBody1: 0.70, transomBeamFrac: 0.95,
        entryPow: 1.15, rockerAft: 0.95, tKeel: 0.40, n: 17,
        chineY: function (t) { return 0.26 - 1.30 * Math.pow(Math.max(0, t - 0.36), 1.35); },
      });
      loftHull(b, st, hull, {
        rings: 9, chine: "auto", transom: "flat",
        deck: true, deckCamber: 0.06, deckCols: 9, cockpit: CK,
        paint: DV_PAINT,
      });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : hw);
    const keelAt = (z) => (out ? out.keelYAt(z) : KEEL);
    if (HL && st) {
      [1, -1].forEach(function (side) {
        const band = HL.strip(skinRun(st, side, -5.9, 5.2, (z) => sheerAt(z) - 0.26, 0.012, 0.5), 0.11, topside, { segments: 46, radial: 5 });
        if (band) { band.castShadow = false; b.add(band); }
        const rub = HL.strip(skinRun(st, side, -5.95, 5.4, (z) => sheerAt(z) - 0.04, 0.02, 0.5), 0.045, dark, { segments: 46, radial: 5 });
        if (rub) { rub.castShadow = false; b.add(rub); }
        const rail = HL.strip(chineRun(st, side, 0.03, 0.01).filter((p) => p[2] > -5.9), 0.045, paintedHullMat(hull, DV_PAINT), { segments: 40, radial: 4 });
        if (rail) { rail.castShadow = false; b.add(rail); }
        [0.34, 0.66].forEach(function (up, k) {
          const yOf = (z) => keelAt(z) + (Math.min(0.15, sheerAt(z)) - keelAt(z)) * up * 0.8;
          const sk = HL.strip(skinRun(st, side, -5.85, 3.6 - k * 1.1, yOf, 0.016, 0.5), 0.03, paintedHullMat(hull, DV_PAINT), { segments: 36, radial: 4 });
          if (sk) { sk.castShadow = false; b.add(sk); }
        });
      });
    }
    yield;
    // THE DIVE DECK: a non-skid sole the whole cockpit, benches outboard with
    // the tanks racked behind them, a rinse tank on the centreline.
    const SOLE = DIVE.sole - 0.035;
    addBox(b, CK.halfW * 2 - 0.06, 0.07, DIVE.z0 - CK.z0, 0, SOLE, (CK.z0 + DIVE.z0) * 0.5, deckPaint);
    for (const side of [1, -1]) {
      const x = side * 1.26;
      addFixtureBox(b, "dive-bench", 0.46, 0.08, 5.2, x, SOLE + 0.45, -2.45, pad);
      addBox(b, 0.40, 0.42, 5.2, x, SOLE + 0.22, -2.45, liner);
      addBox(b, 0.08, 0.42, 5.2, side * 1.52, SOLE + 0.72, -2.45, liner);           // the rack backboard
      for (let i = 0; i < 8; i++) {
        const z = -4.75 + i * 0.66;
        markFixture(b, addCyl(b, 0.090, 0.66, side * 1.46, SOLE + 0.86, z, i % 3 ? tankY : tankS, 8), "tank");
        addCyl(b, 0.035, 0.08, side * 1.46, SOLE + 1.22, z, chrome, 6);               // the valve
      }
      yield;
    }
    // Move the rinse tank to the forward end of the port rack. The gate,
    // companionway and centre aisle remain clear even with all benches full.
    addFixtureBox(b, "rinse-tank", 0.61, 0.62, 0.80, 1.11, DIVE.sole + 0.31, 0.62, M.pwcTrim());
    // THE DIVE PLATFORM and two ladders into the water
    addBox(b, 3.5, 0.12, 0.95, 0, 0.22, -L * 0.5 - 0.46, teak);
    addBox(b, 3.3, 0.36, 0.22, 0, 0.36, -L * 0.5 - 0.02, hull);
    for (const side of [1, -1]) {
      const x = side * 1.05;
      addTubeBetween(b, [x - 0.20, 0.28, -L * 0.5 - 0.88], [x - 0.20, -1.05, -L * 0.5 - 1.02], 0.022, chrome, 6);
      addTubeBetween(b, [x + 0.20, 0.28, -L * 0.5 - 0.88], [x + 0.20, -1.05, -L * 0.5 - 1.02], 0.022, chrome, 6);
      for (let k = 0; k < 4; k++) {
        const y = 0.05 - k * 0.30;
        addBox(b, 0.40, 0.04, 0.08, x, y, -L * 0.5 - 0.90 - k * 0.03, chrome);
      }
      markFixture(b, null, "dive-ladder");
      // transom gate to the platform
      addFixtureBox(b, "transom-gate", 0.86, 0.62, 0.05, side * 1.08, SOLE + 0.32, CK.z0 + 0.04, liner);
      yield;
    }
    yield;
    // THE WHEELHOUSE forward, enterable from the dive deck
    const WH0 = DIVE.z0, WH1 = DIVE.z1, WY0 = DIVE.house - 0.07, WY1 = DIVE.house + 2.18;
    addStairs(b, 0, 1.04, WH0 - 1.08, 1, DIVE.sole, DIVE.house, 3, teak);
    addBox(b, 3.24, 0.66, 3.0, 0, DIVE.house - 0.34, 2.6, liner);
    addCabinShell(b, { width: 2.80, z0: WH0, z1: WH1, y0: WY0, y1: WY1, doorW: 1.04, body: hull, liner: liner, glass: glass });
    addBox(b, 2.76, 0.06, WH1 - WH0, 0, WY0 + 0.04, (WH0 + WH1) * 0.5, teak);
    addWheel(b, "helm-wheel", 0.20, -0.62, DIVE.house + 0.90, 3.39, chrome, 3).rotation.x = Math.PI / 2;
    addCabinet(b, 1.02, DIVE.house, 2.10, 0.50, 0.90, 1.60, liner);
    addBox(b, 0.54, 0.05, 1.65, 1.02, DIVE.house + 0.925, 2.10, teak);
    addScreen(b, 0.30, WY0 + 1.06, WH1 - 0.63, 0.62, 0.31, 0, screen, 0.3);
    addBox(b, 0.06, 0.22, 0.08, 0.34, WY0 + 0.85, WH1 - 0.60, dark);
    addFixtureBox(b, "task-light", 0.78, 0.05, 0.18, 0, WY1 - 0.18, 2.40, M.warm());
    addFixtureBox(b, "helm-console", 2.4, 0.78, 0.50, 0, WY0 + 0.43, WH1 - 0.38, dark);
    addScreen(b, -0.62, WY0 + 1.06, WH1 - 0.63, 0.50, 0.28, 0, screen, 0.3);
    addSeat(b, -0.62, WY0 + 0.06, 2.46, 0, pad, chrome);
    // THE HARDTOP over the dive deck, joined to the wheelhouse roof, on posts
    const TOP = WY1 + 0.02;
    addBox(b, 3.30, 0.10, 5.9, 0, TOP, -1.95, liner);
    markFixture(b, null, "hardtop");
    for (const side of [1, -1]) {
      [-4.7, -2.4].forEach(function (z) {
        addTubeBetween(b, [side * 1.55, SOLE + 0.04, z], [side * 1.55, TOP - 0.05, z], 0.045, chrome, 7);
      });
      yield;
    }
    yield;
    // radar arch mast, dome and the DIVER-DOWN FLAG (red, white diagonal)
    addTubeBetween(b, [0, TOP + 0.05, 1.6], [0, TOP + 1.9, 1.6], 0.035, grey, 6);
    addCyl(b, 0.34, 0.14, 0, TOP + 0.14, 2.6, M.pwcHull(), 12);
    const flag = addBox(b, 0.02, 0.44, 0.62, 0, TOP + 1.62, 1.28, M.flag());
    markFixture(b, flag, "dive-flag");
    const bar = addBox(b, 0.026, 0.09, 0.74, 0, TOP + 1.62, 1.28, M.pwcHull());
    bar.rotation.x = -Math.atan2(0.44, 0.62);
    // bow rail, cleats, the anchor
    if (out) {
      [1, -1].forEach(function (side) {
        sheerRail(b, out, side, 1.4, 5.2, 0.02, chrome, { height: 0.72, inset: 0.12, spacing: 1.25 });
        markFixture(b, addBox(b, 0.18, 0.05, 0.07, side * (hbAt(-5.4) - 0.16), sheerAt(-5.4) + 0.04, -5.4, chrome), "cleat");
        markFixture(b, addBox(b, 0.18, 0.05, 0.07, side * (hbAt(4.2) - 0.16), sheerAt(4.2) + 0.04, 4.2, chrome), "cleat");
      });
    }
    addBox(b, 0.22, 0.30, 0.40, 0, sheerAt(5.6) + 0.06, 5.6, chrome);
    // FENDERS hung over the side, two a side: a boat that ties up to divers
    for (const side of [1, -1]) {
      [-3.4, -0.4].forEach(function (z) {
        const x = side * (hbAt(z) + 0.14);
        markFixture(b, addCyl(b, 0.12, 0.62, x, sheerAt(z) - 0.52, z, M.pwcTrim(), 8), "fender");
      });
      yield;
    }
    yield;
    // RUNNING GEAR
    if (st) {
      inboardGear(b, st, { props: [[0.80, -4.95], [-0.80, -4.95]], r: 0.27, shaft: 2.1 });
      trimTabs(b, st, 1.15, 0.55, 0.28);
    }
    navLights(b, hbAt(4.4), sheerAt(4.4) + 0.08, 4.4, -5.9, TOP + 1.95);
    b.userData.marineFixtureCount += 3;
    return yield* finish.steps(b, { width: W, length: L, height: TOP + 2.0, wheelbase: L * 0.6 });
  });

  // ---- COASTAL FREIGHTER — 140 m geared container feeder -----------------
  // The sea's big ship, seen from a kilometre off and from a shark's eye
  // alongside, so it is drawn for both. What makes a feeder read as one:
  //   HULL   a fine loft (25 stations) with a long parallel midbody, a raked
  //          stem with flare over a BULBOUS BOW faired into the forefoot, a
  //          wide transom, dark topsides, a white sheer line, red antifouling.
  //   CARGO  individual 20 ft and 40 ft boxes in bays on hatch covers,
  //          rows across the beam that thin out as the bow narrows, stacked
  //          deeper amidships, lashing bridges between bays, corrugated sides.
  //   GEAR   two deck cranes to port (pedestal, cab, boom in its rest), a
  //          forecastle with bulwark, breakwater, windlasses and anchors in
  //          their pockets, mooring winches and bollards aft.
  //   HOUSE  five storeys of accommodation aft with window bands and deck
  //          lips, the bridge with a raked wraparound window and open wings
  //          out to the ship's side, the mast with radar scanners, the funnel
  //          in company colours, and a free-fall lifeboat on its stern ramp.
  // Physics contract unchanged: LOA 140, beam 22, draft 8, freeboard 10, the
  // helm on the bridge at (0, 27.6, -47.5) and its seat floor at 26.4.
  // Single draw for all the boxes on a ship. A packed set of UVs gives
  // different presses to roof, long side and doors, even after batching.
  let freightMaterial;
  function stowFreight(root,loads) {
    if(!freightMaterial){
      let atlas=null;
      if(typeof document!=="undefined" && document.createElement) {
        const cv=document.createElement("canvas");cv.width=512;cv.height=256;
        const c=cv.getContext?.("2d");
        if(c){
          function gray(v,x,y,w,h){
            c.fillStyle="rgb("+v+","+v+","+v+")";c.fillRect(x,y,w,h);
          }
          gray(107,0,0,512,256);
          for(const y of [0,128]){
            gray(215,4,y+4,376,120);
            // Corrugations with rolled lips, a darker lower sill and
            // grime streaks below both top corner castings.
            for(let i=12;i<372;i+=12){
              const a=(i*17)%43;
              gray(174+a,i,y+8,7,111);gray(138,i+6,y+8,2,111);
              gray(254,i+8,y+8,2,111);gray(161,i+3,y+7,2,a);
            }
            gray(135,5,y+115,374,5);gray(251,5,y+119,374,3);
            gray(238,5,y+5,374,3);
            for(const x of [4,369])for(const v of [5,112]){
              gray(95,x,y+v,11,11);gray(43,x+3,y+v+3,5,5);
            }
          }
          // Twin recessed doors, hinges, locking bars and seal plates.
          for(const x of [390,448]){
            gray(208,x,5,56,118);
            for(let j=0;j<5;j++){
              gray(158,x+3,10+j*22,50,15);gray(246,x+3,25+j*22,50,3);
            }
            for(const p of [x+11,x+42]){
              gray(83,p-1,7,5,114);gray(246,p,8,2,112);
              for(const a of [9,50,112])gray(107,p-2,a,7,4);
              gray(235,p-6,85,16,3);
            }
          }
          gray(255,464,16,18,13);gray(75,465,20,15,2);
          atlas=new THREE.CanvasTexture(cv);atlas.anisotropy=2;atlas._shared=true;
        }
      }
      freightMaterial=new THREE.MeshLambertMaterial({map:atlas,vertexColors:true});
      freightMaterial._shared=true;
    }
    const unit=boxGeo(1,1,1), attr=unit.attributes, count=attr.position.count,
      n=loads.length*count, xyz=new Float32Array(n*3), normals=new Float32Array(n*3),
      uv=new Float32Array(n*2), colors=new Uint8Array(n*3), idx=new Uint16Array(loads.length*unit.index.count);
    const col=new THREE.Color();
    for(let i=0;i<loads.length;i++){
      const [x,y,z,w,h,d,tint]=loads[i];
      col.setHex(tint);
      for(let j=0;j<count;j++){
        const k=i*count+j, r=attr.normal, door=Math.abs(r.getZ(j))>.5, roof=Math.abs(r.getY(j))>.5;
        xyz[k*3]=x+attr.position.getX(j)*w;
        xyz[k*3+1]=y+attr.position.getY(j)*h;
        xyz[k*3+2]=z+attr.position.getZ(j)*d;
        normals[k*3]=r.getX(j);normals[k*3+1]=r.getY(j);normals[k*3+2]=r.getZ(j);
        const v=roof?attr.uv.getX(j):attr.uv.getY(j),u=roof?attr.uv.getY(j):attr.uv.getX(j);
        uv[k*2]=((door?386:1)+(door?123:381)*u)/512;
        uv[k*2+1]=((roof?1:129)+125*v)/256;
        const shade=.79+.17*v+.04*Math.sin(11*i);
        colors[k*3]=Math.round(col.r*shade*255);colors[k*3+1]=Math.round(col.g*shade*255);colors[k*3+2]=Math.round(col.b*shade*255);
      }
      for(let j=0;j<unit.index.count;j++)idx[i*unit.index.count+j]=i*count+unit.index.getX(j);
    }
    const geometry=new THREE.BufferGeometry();
    for(const [key,array,size] of [["position",xyz,3],["normal",normals,3],["uv",uv,2],["color",colors,3]])
      geometry.setAttribute(key,new THREE.BufferAttribute(array,size,key==="color"));
    geometry.setIndex(new THREE.BufferAttribute(idx,1));
    const cargo=new THREE.Mesh(geometry,freightMaterial);
    cargo.name="cargo_stacks";cargo.userData.noMerge=true;cargo.userData.containers=loads.length;
    root.add(cargo);
  }
  const buildFreighter = CBZ.steps(function* () {
    const b = new THREE.Group();
    const L = 140, W = 22, FB = 10, T = 8;
    const hull = M.ship(), red = M.shipRed(), dark = M.dark(), grey = M.grey(), glass = M.glass();
    const white = sharedMat("mh-shipwhite", 0xeceff0, { emissive: 0x2c3034, ei: 0.22 });
    const deckPaint = sharedMat("mh-shipdeck", 0x5a6b5e, { emissive: 0x10140f, ei: 0.16 });
    const hatchMat = sharedMat("mh-hatch", 0x3f5566, { emissive: 0x0b1015, ei: 0.16 });
    const steel = sharedMat("mh-shipsteel", 0x8b949b, { emissive: 0x1a1d20, ei: 0.18 });
    const crane = sharedMat("mh-crane", 0xd9a321, { emissive: 0x2c2005, ei: 0.2 });
    const lifeboat = sharedMat("mh-lifeboat", 0xf06a12, { emissive: 0x3a1604, ei: 0.25 });
    const funnelBand = sharedMat("mh-funnelband", 0x1f5f9e, { emissive: 0x06182a, ei: 0.2 });
    const HL = LOFT();
    let st = null, out = null, shell = null;
    if (HL) {
      st = HL.stationsFromLines({
        loa: L, beam: W, draft: T, freeboard: FB,
        sheerBow: 2.6, sheerStern: 0.6,
        roundBilge: true, bilgeN: 7, maxBeamHeight: 0.5,
        flareBow: 22, tumblehome: 0, transomRake: 14,
        tKeel: 0.5, n: 25,
        planHalfBeam: function (t) {
          if (t < 0.16) return 0.70 + 0.30 * Math.pow(t / 0.16, 0.55);
          if (t <= 0.68) return 1;
          const u = clampN((t - 0.68) / 0.32, 0, 1);
          return Math.max(0, 1 - Math.pow(u, 1.75));
        },
        // flat keel nearly to the bow, a short run up aft to the skeg, and the
        // forefoot rising only in the last tenth (the bulb sits there)
        keelProfile: function (t) {
          if (t < 0.10) return 0.80 + 0.20 * Math.pow(t / 0.10, 0.7);
          if (t <= 0.88) return 1;
          return 1 - Math.pow((t - 0.88) / 0.12, 1.5) * 0.62;
        },
      });
      rakeStem(st, -14 * Math.PI / 180, 0.10);
      shell = loftHull(b, st, hull, {
        rings: 10, transom: "flat", deck: true, deckCamber: 0.25, deckCols: 7,
        paint: { bottom: 0x8e2b22, boot: 0x221e20, bootH: .36, dirt: 0.87, slime: 1.2, scale: 8 },
      });
      out = HL.outline(st);
    }
    const sheerAt = (z) => (out ? out.sheerYAt(z) : FB);
    const hbAt = (z) => (out ? out.halfBeamAt(z) : W / 2);
    const hash = (a, c) => { const v = Math.sin(a * 127.1 + c * 311.7) * 43758.5453; return v - Math.floor(v); };

    yield;
    // ---- the hull's furniture --------------------------------------------
    // white sheer line along both sides, the length of the ship
    if (out) {
      const rust=sharedMat("mh-oxidised",0x794f3b,{double:true});
      for (const side of [-1,1]) {
        const line=h=>skinRun(st,side,-69,66.5,z=>sheerAt(z)-h,.046,1.53);
        ribbon(b,line(.75),line(.25),white,{flip:side<0});
        // Drain scuppers with tapering rust stains on the shell. Their
        // projection follows the flare down to the worn paint below.
        for(let i=0;i<15;i++){
          const z=-55+i*7.62, y=sheerAt(z)-1.011;
          const reach=1.435+4.37*hash(i,side);
          const p=(u,h)=>[side*(hullSectionX(st,u,h)+.047),h,u];
          const patch=[[p(z-.21,y),p(z+.187,y)],
            [p(z-.143,y-.55),p(z+.121,y-.55)],
            [p(z-.065,y-reach*.62),p(z+.061,y-reach*.62)],
            [p(z+.021,y-reach),p(z+.036,y-reach)]];
          sheet(b,patch,rust);
          hullPanel(b,st,side,z,y,.566,.209,dark,{thick:.102,outset:.031});
        }
        // A physical load line, draught bars, and a small pilot
        // embarkation ladder over the parallel portion of the hull.
        for(const z of [-40,24])for(let j=0;j<9;j++){
          hullPanel(b,st,side,z,.55+j*.397,j%2?.362:.574,.067,white,{thick:.046,outset:.037});
        }
        const z=-20.753, cord=side*11.198;
        const rail=new THREE.Mesh(new THREE.TorusGeometry(.367,.037,4,16),white);
        rail.rotation.y=Math.PI/2;rail.position.set(side*11.053,1.255,z);b.add(rail);
        addBox(b,.103,.074,1.572,side*11.061,1.256,z,white);
        for(const dz of [-.443,.443]){
          addBox(b,.072,10.52,.072,cord,5.52,-45.3+dz,steel);
          addBox(b,.897,.079,.077,side*10.784,10.795,-45.3+dz,steel);
        }
        for(let j=0;j<23;j++)
          addBox(b,.149,.076,j%6===3?1.48:.99,cord,.545+j*.452,-45.3,crane);
        yield;
      }
    }
    yield;
    // THE BULBOUS BOW: an ellipsoid faired into the forefoot, its nose ~4 m
    // past the stem at the waterline, wholly below it
    const zStem = L * 0.5;
    // (baked into hull space, so the painted shell material reads it as bottom)
    const bulbGeo = new THREE.SphereGeometry(1, 18, 12);
    bulbGeo.scale(2.0, 2.6, 7.0);
    bulbGeo.translate(0, -T * 0.55, zStem - 4.6);
    const bulb = new THREE.Mesh(bulbGeo, (shell && shell.material) || red);
    bulb.userData.noMerge = true;
    b.add(bulb);
    // the fairing: a taller, finer lens behind the bulb that carries its
    // section up into the forefoot so the bulb grows out of the stem
    const fairGeo = new THREE.SphereGeometry(1, 16, 10);
    fairGeo.scale(1.7, 3.4, 8.0);
    fairGeo.translate(0, -T * 0.47, zStem - 9.0);
    const fair = new THREE.Mesh(fairGeo, bulb.material);
    fair.userData.noMerge = true;
    b.add(fair);
    // anchors stowed in their pockets either side of the stem, hawse pipes
    for (const side of [1, -1]) {
      if(!st)continue;
      const za=zStem-7.5, ya=sheerAt(za)-2.6;
      hullPanel(b,st,side,za,ya,2.57,2.33,dark,{outset:.106,thick:.31});
      hullDisc(b,st,side,za,ya+.65,.484,steel,{outset:.275,thick:.137});
      hullPanel(b,st,side,za,ya-.1,.344,2.189,steel,{outset:.335,thick:.26});
      hullPanel(b,st,side,za,ya-1.08,1.98,.365,steel,{outset:.427,thick:.268});
      for(const s of [-1,1])hullPanel(b,st,side,za+s*.773,ya-.742,.371,.919,steel,{outset:.408,thick:.266}).rotateX(-.444*s);
      yield;
    }

    yield;
    // ---- forecastle: bulwark, breakwater, windlasses, foremast ----------
    if (out) {
      bulwark(b, out, 1, 50, zStem - 0.6, 1.5, 0.15, hull, white, white, 1.2);
      bulwark(b, out, -1, 50, zStem - 0.6, 1.5, 0.15, hull, white, white, 1.2);
      bulwark(b, out, 1, -L * 0.5 + 1.2, -56, 1.3, 0.15, hull, white, white, 1.2);
      bulwark(b, out, -1, -L * 0.5 + 1.2, -56, 1.3, 0.15, hull, white, white, 1.2);
    }
    const yF = sheerAt(56);
    // breakwater: a V of plate that shields the first bay from green water
    for (const side of [1, -1]) {
      const pl = addBox(b, 9.2, 3.0, 0.25, side * 4.2, yF + 1.3, 50.6, white);
      pl.rotation.y = side * -0.32;
      yield;
    }
    yield;
    // windlasses with their chain pipes, and bollards along the bulwarks
    for (const side of [1, -1]) {
      const zW = 61, yW = sheerAt(zW);
      addBox(b, 2.2, 1.2, 2.0, side * 2.6, yW + 0.6, zW, grey);
      const drum = addCyl(b, 0.75, 1.1, side * 2.6, yW + 1.5, zW, steel, 14); drum.rotation.z = Math.PI / 2;
      addTubeBetween(b, [side * 2.6, yW + 1.1, zW + 1.0], [side * 3.6, yW + 0.2, zStem - 7.4], 0.22, dark, 6);
      for (const zb of [54, 66, -60, -66]) {
        const yb = sheerAt(zb), xb = side * (hbAt(zb) - 1.3);
        addCyl(b, 0.28, 0.75, xb, yb + 0.38, zb - 0.4, steel, 10);
        addCyl(b, 0.28, 0.75, xb, yb + 0.38, zb + 0.4, steel, 10);
      }
      yield;
    }
    addTubeBetween(b, [0, yF, 58], [0, yF + 12, 58], 0.32, white, 8);              // foremast
    addBox(b, 3.4, 0.18, 0.18, 0, yF + 9.5, 58, white);                             // its yard

    yield;
    // ---- THE CARGO --------------------------------------------------------
    const CTR = [0x1d5c8f, 0xa23a26, 0x2f6b45, 0xd07a1f, 0x8a8f94, 0xe8e4da, 0x6b2f5c, 0x2a3946, 0xb8a133];
    const CL = 12.19, CW = 2.44, CH = 2.59, PITCH = 13.0;
    const BAYS = 7, z0Bay = -38.5, cargo = [];
    for (let bay = 0; bay < BAYS; bay++) {
      const zc = z0Bay + bay * PITCH;
      const narrow = Math.min(hbAt(zc - CL * 0.5), hbAt(zc + CL * 0.5));
      const rows = Math.max(2, Math.min(8, Math.floor((narrow * 2 - 2.0) / (CW + 0.05))));
      const span = rows * (CW + 0.05);
      const yDeck = Math.max(sheerAt(zc - 6), sheerAt(zc + 6));
      // hatch coaming + the cover panels (two per bay, a seam between)
      const yHatch = yDeck + 1.5;
      addBox(b, span + 0.8, 2.25, CL + 0.6, 0, yDeck + 0.375, zc, deckPaint);
      for (const dz of [-1, 1]) addBox(b, span + 0.6, 0.35, CL * 0.5 - 0.08, 0, yHatch + 0.17, zc + dz * (CL * 0.25 + 0.02), hatchMat);
      const yBase = yHatch + 0.35;
      const deep = bay >= 1 && bay <= 5 ? 4 : 3;
      for (let r = 0; r < rows; r++) {
        const x = -span * 0.5 + (CW + 0.05) * (r + 0.5);
        const edge = r === 0 || r === rows - 1;
        let tiers = deep - (edge ? 1 : 0) - (hash(bay, r) < 0.28 ? 1 : 0);
        if (bay === 0 && hash(r, 9) < 0.3) tiers = 0;                         // an empty slot shows the cover
        for (let k = 0; k < tiers; k++) {
          const col = CTR[Math.floor(hash(bay * 13 + r, k * 7 + 3) * CTR.length)];
          // A half-bay beside the crane leaves a real well for the
          // pedestal. Elsewhere break selected stacks into paired 20s.
          const nearCrane=(bay===1||bay===2||bay===4||bay===5) && x+CW/2>=6.83;
          const yc=yBase+CH*(k+.5)+k*.02;
          if(nearCrane||hash(r*12+k,bay+5)<.285){
            for(const dir of [-1,1]){
              if(nearCrane && (dir===1)===(bay===1||bay===4))continue;
              cargo.push([x,yc,zc+dir*3.061,CW,CH,6.058,dir===1?col:CTR[(r+2*k+bay)%CTR.length]]);
            }
          } else cargo.push([x,yc,zc,CW,CH,CL,col]);
        }
      }
      // the lashing bridge aft of each bay: posts, a walkway, a handrail
      if (bay > 0) {
        const zl = zc - PITCH * 0.5;
        addBox(b, span + 0.4, 0.15, 0.9, 0, yHatch + 2.9, zl, steel);
        addBox(b, span + 0.4, 0.06, 0.06, 0, yHatch + 3.9, zl - 0.4, steel);
        for (let r = 0; r <= rows; r += 2) {
          const x = -span * 0.5 + (CW + 0.05) * r;
          addBox(b, 0.14, 2.9, 0.14, x, yDeck + 1.5 + 1.45, zl, steel);
          addBox(b, .064, 1.016, .064, x, yHatch+3.4, zl-.4, steel);
        }
      }
    }

    yield;
    stowFreight(b,cargo);
    yield;
    // ---- two deck cranes to port, booms down in their rests --------------
    for (const zc of [z0Bay + PITCH * 1.5, z0Bay + PITCH * 4.5]) {
      const x = 8.2, yD = sheerAt(zc);
      addCyl(b, 1.25, 13.0, x, yD + 6.5, zc, crane, 14);                         // pedestal
      addBox(b, 3.2, 3.4, 3.6, x, yD + 14.6, zc, crane);                         // slewing house
      addBox(b, 1.4, 1.2, 0.08, x - 0.6, yD + 15.1, zc + 1.82, glass);           // cab window
      addTubeBetween(b, [x, yD + 13.6, zc + 1.2], [1.4, yD + 18.2, zc + 23.0], 0.45, crane, 8);   // boom
      addTubeBetween(b, [x, yD + 16.2, zc], [1.4, yD + 18.4, zc + 23.0], 0.06, dark, 4);          // luffing wire
      addTubeBetween(b, [1.4, yD + 18.2, zc + 23.0], [1.4, yD + 14.6, zc + 23.0], 0.04, dark, 4);  // hoist wire
      addBox(b, 0.7, 0.9, 0.5, 1.4, yD + 14.2, zc + 23.0, crane);                // hook block
      addCyl(b,1.52,.411,x,yD+12.75,zc,dark,12);
      // The cradle braces the extended boom. Two sheaves turn the
      // cable at its head. A gangway and caged ladder serve the cab.
      for(const s of [-1,1]){
        addTubeBetween(b,[x+s*.446,yD+15.96,zc-1.34],
          [x+s*.446,yD+18.633,zc-1.12],.106,crane,6);
        addTubeBetween(b,[x+s*.446,yD+18.591,zc-1.12],
          [1.4+s*.336,yD+18.346,zc+23],.049,dark,5);
        addCyl(b,.376,.153,1.4+s*.348,yD+18.218,zc+23,steel,8).rotation.z=Math.PI/2;
        addBox(b,.069,12.765,.069,x+1.425,yD+6.51,zc+s*.363,steel);
      }
      addBox(b,3.891,.15,3.93,x,yD+12.923,zc,steel);
      for(let j=0;j<24;j++) addBox(b,.066,.071,.795,x+1.425,yD+.78+j*.49,zc,steel);
      addBox(b,.19,1.162,2.426,x+1.601,yD+15.109,zc,hatchMat);
      addBox(b,.14,.639,2.916,x+1.6,yD+13.84,zc,dark);
      for(let i=0;i<7;i++){
        const f=.08+i*.136;
        const xB=x+(1.4-x)*f, yB=yD+13.6+4.6*f, zB=zc+1.2+21.8*f;
        addTubeBetween(b,[xB+.042,yB-.028,zB-.137],[xB-.042,yB+.028,zB+.137],.509,steel,8);
      }
      yield;
    }

    yield;
    // ---- THE HOUSE aft -----------------------------------------------------
    const yD0 = sheerAt(-52) + 0.1;
    const ZF = -46.4, ZA = -58.6;                  // front and aft faces
    const levels = 5, LH = (26.2 - yD0) / levels;  // the bridge floor lands at 26.4
    for (let i = 0; i < levels; i++) {
      const y0 = yD0 + i * LH, w = 15.2 - (i >= 3 ? 1.0 : 0);
      const zf = ZF - 0.2 - (i < 2 ? 0.4 : 0), za = ZA + (i >= 3 ? 1.2 : 0);
      const d = zf - za, zm = (zf + za) * 0.5;
      addBox(b, w, LH - 0.25, d, 0, y0 + (LH - 0.25) * 0.5, zm, white);
      addBox(b, w + 0.6, 0.25, d + 0.6, 0, y0 + LH - 0.125, zm, white);      // deck lip
      // window bands: front face and both sides
      if (i > 0) {
        const yw = y0 + LH * 0.55;
        addBox(b, w - 2.4, 0.95, 0.06, 0, yw, zf + 0.03, glass);
        addBox(b, 0.06, 0.95, d - 2.6, w * 0.5 + 0.03, yw, zm, glass);
        addBox(b, 0.06, 0.95, d - 2.6, -w * 0.5 - 0.03, yw, zm, glass);
      }
      // railings on the open deck edge in front of the next storey
      const yr = y0 + LH + 0.55;
      addBox(b, w + 0.6, 0.05, 0.05, 0, yr + 0.5, zf + 0.25, steel);
      for(let j=-3;j<=3;j++)addBox(b,.066,1.051,.066,j*(w+.52)/6,yr-.025,zf+.25,steel);
      if(i)for(const side of [-1,1]) {
        for(let j=-2;j<=2;j++)addBox(b,.14,.972,.227,side*w*.5,y0+LH*.55,zm+j*1.46,white);
        for(let j=0;j<3;j++) addBox(b,.138,.95,.088,side*(1.1+2.1*j),y0+LH*.55,zf+.03,white);
      }
      yield;
    }
    yield;
    // the bridge: floor 26.4, a raked wraparound window, wings to the side
    freightStairs(b);
    const yB = 26.4, BW = 17.0, BZF = -46.0, BZA = -51.2;
    addBox(b, BW, 0.25, BZF - BZA, 0, yB - 0.125, (BZF + BZA) * 0.5, white);   // bridge deck
    declareRoom(b,"wheelhouse","Bridge");
    // The route officer stands on the bridge floor at (0,26.4,-48).
    // The old block under the glass went through him up to the waist.
    const pane=cabinGlass();
    for(const side of [-1,1]){
      // Leave a door out to each bridge wing. The port ladder lands here.
      for(const [a,z] of [[BZA,-48.52],[-47.02,BZF]]) {
        addBox(b,.12,.96,z-a,side*(BW*.5-.06),yB+.48,(a+z)*.5,white);
        addBox(b,.04,1.79,z-a-.08,side*(BW*.5-.06),yB+1.82,(a+z)*.5,pane);
      }
      for(const z of [-51.02,-49.38,-48.52,-47.02,-46.13])
        addBox(b,.155,1.84,.147,side*(BW*.5-.06),yB+1.82,z,steel);
      addSeat(b,side*3.65,yB,-48.083,0,hatchMat,steel);
      addCabinet(b,side*7.83,yB,-49.41,.73,.86,2.43,steel);
      addBox(b,2.6,.064,.302,side*4.01,yB+2.606,-48.51,white);
    }
    addBox(b,BW,.96,.139,0,yB+.48,BZF-.13,white);
    const win=addBox(b,BW-.235,1.805,.043,0,yB+1.822,BZF-.03,pane);
    win.rotation.x=.129;
    for(let i=-5;i<=5;i++) {
      const x=i*1.677;
      if(i)addBox(b,.128,1.825,.156,x,yB+1.821,BZF-.03,white).rotation.x=.129;
    }
    addBox(b,BW,.776,.575,0,yB+3.081,BZF-.089,white);
    addFixtureBox(b,"console",10.483,.757,.695,0,yB+.384,-46.845,hatchMat);
    addBox(b,10.57,.086,.764,0,yB+.797,-46.845,dark);
    const screen=M.screen();
    for(const x of [-4.194,-3.23,-1.082,1.082,3.23,4.194]){
      addScreen(b,x,yB+.971,-46.837,.777,.296,0,screen);
      addBox(b,.831,.07,.369,x,yB+.862,-46.956,steel);
    }
    for(const x of [-.28,.28]){
      addTubeBetween(b,[x,yB+.824,-46.96],[x,yB+1.046,-46.859],.029,steel,5);
      addBox(b,.087,.072,.166,x,yB+1.05,-46.86,dark);
    }
    addWheel(b,"helm-wheel",.178,0,yB+.871,-47.253,dark,4).rotation.x=1.41;
    addCyl(b,.069,.456,0,yB+.86,-47.043,steel,8).rotation.x=1.57;
    addBox(b, BW, 0.8, BZF - BZA - 1.0, 0, yB + 3.1, (BZF + BZA) * 0.5 - 0.5, white);       // wall above the glass
    addBox(b, BW + 1.0, 0.25, BZF - BZA + 0.6, 0, yB + 3.55, (BZF + BZA) * 0.5, white);    // roof with its visor
    addBox(b, BW - 0.6, 3.2, 0.2, 0, yB + 1.6, BZA + 0.1, white);                            // back wall
    // the wings out to the ship's side, with their bulwarks
    for (const side of [1, -1]) {
      const x0 = BW * 0.5, x1 = W * 0.5 + 0.6, wx = (x0 + x1) * 0.5, ww = x1 - x0;
      addBox(b, ww, 0.25, 3.4, side * wx, yB - 0.125, BZF - 1.9, white);
      addBox(b, ww, 1.1, 0.12, side * wx, yB + 0.55, BZF - 0.26, white);
      addBox(b, 0.12, 1.1, 3.4, side * (x1 - 0.06), yB + 0.55, BZF - 1.9, white);
      addBox(b, 0.5, 1.2, 0.5, side * (x1 - 0.5), yB + 0.6, BZF - 1.0, grey);   // wing console
      addScreen(b, side * (x1 - 0.5), yB + 1.24, BZF - 1.02, 0.40, 0.25, 0, screen, 0.95);
      yield;
    }
    yield;
    // the mast on the wheelhouse roof: a tapered pole, a platform, two
    // scanners, the domes and whips
    const yR = yB + 3.68, zM = -49.0;
    addTubeBetween(b, [0, yR, zM], [0, yR + 7.0, zM], 0.28, white, 8);
    addBox(b, 4.2, 0.18, 1.4, 0, yR + 3.4, zM, white);
    addBox(b, 4.6, 0.22, 0.32, 0, yR + 3.75, zM, dark);                        // X-band scanner
    addBox(b, 3.4, 0.2, 0.28, 0, yR + 5.6, zM, dark);                          // S-band scanner
    for (const sx of [1.6, -1.6]) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), white);
      dome.position.set(sx, yR + 0.45, zM - 1.6); b.add(dome);
    }
    addTubeBetween(b, [2.2, yR, zM + 0.8], [2.2, yR + 4.5, zM + 0.8], 0.03, dark, 4);
    addTubeBetween(b, [-2.2, yR, zM + 0.8], [-2.2, yR + 4.5, zM + 0.8], 0.03, dark, 4);
    // THE FUNNEL behind the mast: a raked casing in company colours, black
    // top, two uptakes
    const fz = -55.6, fy = yD0 + levels * LH;
    const fun = new THREE.Group(); fun.position.set(0, fy, fz); fun.rotation.x = -0.10; b.add(fun);
    addBox(fun, 4.6, 7.6, 6.2, 0, 3.8, 0, white);
    addBox(fun, 4.7, 1.8, 6.3, 0, 5.0, 0, funnelBand);
    addBox(fun, 4.7, 0.9, 6.3, 0, 7.5, 0, dark);
    addCyl(fun, 0.42, 1.4, 0.9, 8.4, -0.8, dark, 10);
    addCyl(fun, 0.32, 1.2, -0.9, 8.3, -0.8, dark, 10);
    mergeByMaterial(fun);

    yield;
    // ---- the stern: free-fall lifeboat on its ramp, mooring winches ------
    const zR = -62.6, yRmp = yD0 + LH * 1.6;
    const ramp = addBox(b, 3.6, 0.3, 7.0, 0, yRmp, zR, steel); ramp.rotation.x = 0.6;
    addBox(b, 0.25, yRmp - yD0, 0.25, 1.6, (yRmp + yD0) * 0.5, zR + 2.2, steel);
    addBox(b, 0.25, yRmp - yD0, 0.25, -1.6, (yRmp + yD0) * 0.5, zR + 2.2, steel);
    const boat = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), lifeboat);
    boat.scale.set(1.45, 1.35, 4.1); boat.position.set(0, yRmp + 1.25, zR); boat.rotation.x = 0.6; b.add(boat);
    const canopy = addBox(b, 1.6, 0.5, 2.2, 0, yRmp + 2.3, zR + 0.4, white); canopy.rotation.x = 0.6;
    for (const side of [1, -1]) {
      const zW = -64.5, yW = sheerAt(zW);
      addBox(b, 1.8, 1.0, 1.6, side * 5.5, yW + 0.5, zW, grey);
      const d2 = addCyl(b, 0.6, 1.2, side * 5.5, yW + 1.3, zW, steel, 12); d2.rotation.z = Math.PI / 2;
      yield;
    }

    // one big slow screw, a rudder behind it
    if (st) inboardGear(b, st, { props: [[0, -62.5]], r: 2.2, shaft: 7 });
    // sidelights on the bridge wings (where a ship carries them), masthead
    // lights on the foremast and the radar mast
    navLights(b, W * 0.5 + 0.6, yB + 1.2, BZF - 1.9, -L * 0.49, null);
    addBox(b, 0.6, 0.6, 0.6, 0, yF + 12.2, 58, M.navWhite());
    addBox(b, 0.6, 0.6, 0.6, 0, yR + 7.2, zM, M.navWhite());
    return yield* finish.steps(b, { width: W, length: L, height: FB + 25, wheelbase: L * 0.6 });
  });

  // ---- NAVAL CRAFT ---------------------------------------------------------
  // The registration records below own displacement, helm and seats. These
  // lines also define the moving-platform floors and gates. +Z is the bow.
  const naval = {
    landing: { l:24, w:8, draft:1.2, deck:.95, bridge:3.70, roof:5.95, helm:-6.86,
      house:[4.32,-9.12,-5.61], cabin:[4.26,-9.12,-5.61], stair:[2.94,1.25,-4.8,-1,12],
      upper:[7.3,-11.4,-9.12], gun:[5.95,-7.5], mast:[-8.63,2.59] },
    patrol: { l:14, w:3.6, draft:.8, deck:1.1, bridge:1.1, roof:3.44, helm:.95,
      house:[1.71,-.93,2.26], gun:[1.3,4.3], mast:[-.41,1.84] },
    cutter: { l:42, w:8.5, draft:2.2, deck:2.0, bridge:4.65, roof:7.24, helm:5.2,
      house:[5.34,-1.64,6.92], cabin:[5.01,-6.57,7.47], stair:[2.57,1.32,-11.48,1,12],
      upper:[6.78,-7.16,7.64], gun:[2.5,12], mast:[-.57,4.58] }
  };
  function navalBeam(t, landing) {
    if(landing)return 1-.06*Math.pow(2*t-1,6);
    return 1-.105*Math.pow(Math.max(0,1-t/.13),2)-Math.pow(Math.max(0,(t-.70)/.3),1.68);
  }
  function militaryDeck(key) {
    const v=naval[key], y=v.deck, decks=[], walls=[];
    const floor=(w,z0,z1,h)=>decks.push({x:0,z:(z1+z0)/2,w,d:z1-z0,top:h});
    const wall=(x,z,w,d,y0,y1)=>walls.push({x,z,w,d,y0,y1});
    function partition([w,z0,z1],h,top) {
      const opening=Math.min(1.24,w*.48), side=(w-opening)/2;
      for (const s of [-1,1]) {
        wall(w*s/2,(z1+z0)/2,.12,z1-z0,h,top);
        wall((opening+side)*s/2,z0,side,.105,h,top);
      }
      wall(0,z1,w,.105,h,top);
    }
    if (key==="landing") {
      floor(7.28,-12,11.8,y);
      for(const s of [-1,1]) wall(3.31*s,4.16,.74,15.28,y,2.43);
      decks.push({id:"landing_ramp",off:true,x:0,z:14,w:5.7,d:4.4,top:y,ramp:{axis:"z",z0:11.8,y0:y,z1:16.2,y1:0}});
      walls.push({id:"landing_gate",x:0,z:11.8,w:5.7,d:.12,y0:y,y1:5.35});
    } else {
      // Successively narrower bow surfaces stay inside the lofted skin.
      const small=key==="patrol";
      const cuts=small ? [-7,-5.25,2.8,3.9,4.8,5.45,6.37] :
        [-21,-16,8.4,11.2,13.35,15.4,16.71,17.9,18.74,19.5];
      const span=z=>v.w*navalBeam(.5+z/v.l,false);
      for(let i=1;i<cuts.length;i++) {
        const a=cuts[i-1], f=cuts[i];
        floor(Math.min(span(a),span(f))-.105,a,f,y);
      }
      if(!small) {
        for(const s of [-1,1]) wall(s*2.35,-4.29,.91,1.69,v.bridge,v.bridge+3.48);
        floor(2.64,-23.5,-22.08,1.1);
        stairDecks(decks,0,2.48,-22.08,1,1.1,y,3);
      }
      const r=small?.50:.825;
      wall(0,v.gun[1],2*r,2*r,y,v.gun[0]+.68);
    }
    partition(v.house,v.bridge,v.roof);
    if (v.upper) {
      partition(v.cabin,y,v.bridge);
      floor(...v.upper,v.bridge);
      if(key==="landing") floor(v.house[0],v.house[1],v.house[2],v.bridge);
      const [x,w,z,dir,n]=v.stair;
      for(const s of [-1,1]){
        stairDecks(decks,s*x,w,z,dir,y,v.bridge,n);
        // Keep the gap open where the last tread touches the walkway.
        const edge=s*(v.upper[0]/2-.08);
        wall(edge,(v.upper[1]+v.upper[2])/2,.07,v.upper[2]-v.upper[1],v.bridge,v.bridge+.89);
      }
    }
    return {decks,walls,riders:true,yaw:true,camYaw:false,bodyYaw:true,tilt:true,onLeave:"upward",id:key+"-decks"};
  }

  // The base stays with the deck, the upper mount slews, and pitch
  // carries both the sight and the world-space muzzle. Look these up on
  // the live clone so two players cannot aim one another's guns.
  function navalGun(b,v,m,large) {
    const [y,z]=v.gun, s=large?1.65:1;
    const mount=new THREE.Group(), barrel=new THREE.Group(), tip=new THREE.Group();
    mount.name="deck_gun"; barrel.name="deck_gun_elevation"; tip.name="deck_gun_muzzle";
    mount.position.set(0,y,z); barrel.position.set(0,.58*s,.22*s);
    tip.position.set(0,0,1.73*s);
    b.add(mount); mount.add(barrel); barrel.add(tip);
    if(y>v.deck&&v.gun[1]>0)addCyl(b,.50*s,y-v.deck,0,(y+v.deck)/2,z,m.steel,14);
    addFixtureCyl(b,"deck-gun",.45*s,.13*s,0,y+.065*s,z,m.dark,16);
    addCyl(mount,.354*s,.29*s,0,.246*s,0,m.grey,12);
    for(const side of [-1,1]){
      addBox(mount,.144*s,.38*s,.649*s,side*.288*s,.508*s,.037*s,m.skin).rotation.x=-.19;
      addCyl(mount,.132*s,.071*s,side*.367*s,.58*s,.21*s,m.dark,10).rotation.z=Math.PI/2;
    }
    addBox(barrel,.418*s,.35*s,.789*s,0,0,-.226*s,m.steel);
    addBox(barrel,.314*s,.172*s,.305*s,0,.254*s,-.126*s,m.dark);
    addBox(barrel,.218*s,.102*s,.011*s,0,.255*s,.031*s,m.screen);
    function tube(r,l,at,mat){ addCyl(barrel,r*s,l*s,0,0,at*s,mat,10).rotation.x=Math.PI/2; }
    tube(.1,.52,.39,m.grey); tube(.052,1.17,1.113,m.dark); tube(.085,.178,1.642,m.steel);
    tube(.047,.006,1.734,m.dark);
    mergeByMaterial(barrel); mergeByMaterial(mount);
  }

  function landingGate(b,m) {
    // The driving surface is local y=0. As the gate closes, the ribs
    // turn towards the sea and the two tracks face the cargo well.
    const gate=new THREE.Group();
    gate.name="landing_ramp"; gate.position.set(0,.95,11.8);
    gate.rotation.x=-Math.PI*.5;
    b.add(gate);
    addBox(gate,5.7,.154,3.29,0,-.077,1.645,m.grey);
    for(const s of [-1,1]) {
      addBox(gate,1.87,.154,1.11,s*1.915,-.077,3.845,m.grey);
      addBox(gate,.127,.156,4.38,s*2.77,.045,2.19,m.yellow);
      addBox(gate,.90,.014,4.35,s*1.61,.007,2.18,m.dark);
      addBox(gate,.075,.016,4.32,s*2.172,.008,2.16,m.snow);
      for(let j=0;j<16;j++) addBox(gate,.89,.02,.054,s*1.61,.018,.082+j*.272,m.steel);
      for(let j=0;j<3;j++)addBox(gate,.128,.096,4.19,s*(1.22+j*.65),-.195,2.135,m.skin);
      addCyl(gate,.131,.64,s*2.398,0,0,m.dark,10).rotation.z=Math.PI*.5;
      addBox(gate,.168,.072,3.63,s*1.47,-.235,1.826,m.skin).rotation.y=s*.772;
    }
    // A grated centre at the toe keeps the helmsman's line of sight
    // through the raised gate. Both wheel tracks remain continuous.
    for(let i=-4;i<4;i++)addBox(gate,.052,.096,1.09,(i+.5)*.231,-.047,3.83,m.steel);
    for(const z of [3.399,3.857,4.338])addBox(gate,1.96,.084,.068,0,-.048,z,m.dark);
    addBox(gate,5.68,.126,.136,0,-.191,3.165,m.skin);
    addBox(gate,5.68,.126,.136,0,-.191,.322,m.skin);
    mergeByMaterial(gate);
  }

  function navalBridge(b,v,m,key) {
    const [w,z0,z1]=v.house, y=v.bridge, helm=v.helm, roof=v.roof;
    const small=key==="patrol", large=key==="cutter", mid=(z0+z1)/2;
    declareRoom(b,"bridge","Wheelhouse");
    addCabinShell(b,{width:w,z0,z1,y0:y,y1:roof,doorW:1.24,body:m.skin,liner:m.skin});
    addBox(b,w+.35,.134,z1-z0+.40,0,roof-.044,mid,m.steel);
    addFixtureBox(b,"task-light",w*.62,.051,.164,0,roof-.184,helm-.9,m.warm);
    const consoleW=small?1.445:w*.786;
    addFixtureBox(b,"helm-console",consoleW,.793,.612,0,y+.415,helm+.88,m.steel);
    addBox(b,consoleW+.04,.053,.68,0,y+.819,helm+.88,m.dark);
    addBox(b,consoleW,.29,.32,0,y+.948,helm+.909,m.grey);
    for(const s of [-1,1]) {
      addScreen(b,s*(small?.26:.46),y+.98,helm+.731,small?.384:.575,.235,0,m.screen);
      for(let i=0;i<4;i++)addBox(b,.041,.042,.066,s*(.279+.062*i),y+.866,helm+.642,i===1?m.yellow:m.steel);
      const gx=s*(w*.5-.24);
      addBox(b,.132,.093,.215,gx,roof+.065,z1-.211,s>0?M.navPort():M.navStbd());
      addTubeBetween(b,[gx,y+.806,z1+.126],[gx*.46,y+1.585,z1+.126],.016,m.dark,5);
    }
    addCyl(b,.04,.34,0,y+.928,helm+.575,m.steel,8).rotation.x=Math.PI/2;
    addWheel(b,"helm-wheel",.188,0,y+.928,helm+.416,m.dark,3).rotation.x=1.47;
    addBox(b,.38,.092,.38,0,y+.046,helm,m.steel);
    addSeat(b,0,y+.081,helm,0,m.pad,m.steel);
    if (large) {
      for(const side of [-1,1]) {
        for(const z of [2.50,4])addSeat(b,side*1.65,y,z,0,m.pad,m.steel);
        addScreen(b,side*1.31,y+1.019,helm+.718,.721,.325,0,m.screen);
        addCabinet(b,side*2.26,y,-.31,.62,.93,1.38,m.steel);
        addBox(b,.54,.044,1.19,side*2.26,y+.956,-.31,m.snow);
      }
    }
    // Paired braced mast legs and a radar scanner on a pedestal.
    const [z,h]=v.mast, k=small?.63:1;
    for(const s of [-1,1]) {
      addTubeBetween(b,[s*.577*k,roof,z],[s*.12*k,roof+h*.76,z],.068*k,m.grey,7);
      addTubeBetween(b,[s*.529*k,roof,z+.49],[s*.14*k,roof+h*.69,z],.042*k,m.grey,6);
    }
    addCyl(b,.085*k,h,0,roof+h*.5,z,m.dark,9);
    addBox(b,1.55*k,.115,.14,0,roof+h*.49,z,m.steel);
    addBox(b,.14,.115,.74,0,roof+h*.49,z+.357,m.steel);
    addFixtureCyl(b,"radar",.142*k,.192,0,roof+h*.49+.14,z+.604,m.grey,12);
    addBox(b,1.69*k,.18*k,.237*k,0,roof+h*.49+.29,z+.604,m.snow).rotation.y=.18;
    for(const s of [-1,1]) {
      addCyl(b,.022*k,h*.482,s*.706*k,roof+h*.728,z,m.steel,6);
      addBox(b,.065,.109,.069,s*.706*k,roof+h*.965,z,m.snow);
    }
    addBox(b,.138,.18,.145,0,roof+h,z,M.navWhite());
    addBox(b,.134,.092,.127,0,roof+.062,z0+.056,M.navWhite());
  }

  function navalQuarters(b,v,m,large) {
    const [w,a,f]=v.cabin, [uw,ua,uf]=v.upper, y=v.deck;
    declareRoom(b,"mess",large?"Crew mess":"Ready room");
    addCabinShell(b,{width:w,z0:a,z1:f,y0:y,y1:v.bridge-(large?.14:0),doorW:1.24,body:m.skin});
    addBox(b,uw,.14,uf-ua,0,v.bridge-.07,(ua+uf)/2,m.skin);
    const [x,sw,z,dir,n]=v.stair;
    for(const s of [-1,1]) {
      addStairs(b,s*x,sw,z,dir,y,v.bridge,n,m.grey,true);
      addRail(b,s*(uw*.5-.08),ua,uf,v.bridge,m.steel,1.58);
      addCabinet(b,s*(w*.5-.444),y,f-1.09,.72,.796,1.77,m.grey);
      addFixtureBox(b,"task-light",.831,.046,.14,s*(w*.5-.77),v.bridge-(large?.32:.18),f-1.06,m.warm);
      if(large) {
        for(const dz of [-3.7,.63]){
          addTable(b,s*1.625,y,dz,1.24,1.021,m.snow,m.steel);
          for(const d of [-1,1]) for(const i of [-1,1])
            addSeat(b,s*(1.625+.323*i),y,dz+d*.98,d<0?0:Math.PI,m.pad,m.steel);
        }
        addScreen(b,s*2.41,y+1.586,4.32,1.83,.911,s*Math.PI/2,m.screen);
        addCabinet(b,s*2.016,y,3.91,.78,.837,2.6,m.steel);
        // Exhaust stacks stand outside the bridge, clear of the stairs.
        addBox(b,.91,3.48,1.69,s*2.35,v.bridge+1.74,-4.29,m.skin);
        addBox(b,.96,.65,1.77,s*2.35,v.bridge+3.29,-4.29,m.steel);
        for(const k of [-1,1])addCyl(b,.296,.43,s*2.35,v.bridge+3.713,-4.29+k*.39,m.dark,10);
        for(let i=0;i<6;i++)addBox(b,.056,.08,1.33,s*2.824,v.bridge+1.81+.157*i,-4.29,m.steel);
      } else {
        addSeat(b,s*1.487,y,a+.671,-s*Math.PI/2,m.pad,m.steel);
      }
    }
  }

  function troopDeck(b,v,m,landing) {
    const y=v.deck;
    for(const s of [-1,1]){
      if (landing) {
        addBox(b,.762,1.417,15.28,s*3.34,y+.7085,4.16,m.skin);
        addBox(b,.816,.081,15.34,s*3.34,y+1.454,4.16,m.steel);
        addBox(b,.021,.195,15.19,s*3.724,y+1.222,4.16,m.grey);
        addBox(b,.974,.014,16.26,s*1.61,y+.007,3.64,m.steel);
        addBox(b,.073,.014,16.26,s*2.172,y+.007,3.64,m.yellow);
        for(let i=0;i<10;i++){
          const z=-3.29+i*1.655;
          addBox(b,.129,1.34,.129,s*2.9,y+.672,z,m.grey);
          addBox(b,.117,1.384,.228,s*3.761,y+.693,z,m.steel);
          addBox(b,.148,.035,.26,s*.823,y+.0175,z,m.steel);
        }
        for(let i=0;i<9;i++)addBox(b,.14,.018,.79,s*.29,y+.009,7.432+i*.48,m.snow).rotation.y=-s*.83;
        addRail(b,s*3.644,-11.36,-5.41,y,m.steel);
      } else {
        addBox(b,.61,.454,1.26,s*1.121,y+.227,-5.46,m.steel);
        addBox(b,.66,.064,1.34,s*1.121,y+.486,-5.46,m.grey);
        for(const t of [-1,1])addBox(b,.666,.084,.074,s*1.121,y+.491,-5.46+t*.426,m.dark);
        addRail(b,s*1.51,-5.74,-1.812,y,m.steel,1.36);
      }
      const x=landing?2.5:.82;
      for(const z of (landing?[-1,1,3,5]:[-2.45,-3.60])){
        addBox(b,.427,.341,.47,s*x,y+.17,z,m.steel);
        addFixtureBox(b,"seat",.533,.13,.59,s*x,y+.385,z,m.pad);
        addBox(b,.105,.636,.57,s*(x+.247),y+.704,z,m.pad).rotation.z=-s*.104;
        addBox(b,.112,.183,.364,s*(x+.297),y+1.076,z,m.steel);
      }
    }
    if(landing) landingGate(b,m);
  }

  function cutterDeck(b,v,m,st,out) {
    // Transom stair lands on an over-water rescue platform. Its outer
    // edge is low enough for a swimmer to get a hand onto it.
    const y=v.deck;
    addBox(b,2.64,.19,1.42,0,1.005,-22.79,m.grey);
    addStairs(b,0,2.48,-22.08,1,1.1,y,3,m.steel,true);
    addBox(b,2.612,.033,.09,0,1.107,-23.413,m.yellow);
    const pad=-15.87;
    addCyl(b,3.591,.019,0,y+.0095,pad,m.steel,40);
    const ring=new THREE.Mesh(new THREE.RingGeometry(3.21,3.389,40),m.snow);
    ring.rotation.x=-Math.PI/2;ring.position.set(0,y+.023,pad);b.add(ring);
    addBox(b,1.462,.008,.366,0,y+.024,pad,m.snow);
    const red=sharedMat("mh-livery",0xc13327);
    for(const s of [-1,1]) {
      addBox(b,.334,.008,3.153,s*.888,y+.024,pad,m.snow);
      addTubeBetween(b,[s*1.208,.939,-23.284],[s*1.208,.014,-20.615],.086,m.steel,6);
      if(!st)continue;
      // Two rescue stripes lean forward, with the border wrapped onto
      // the same topside normal as each porthole.
      for(const [z,len,mat] of [[6.57,1.661,red],[5.17,.426,m.steel]])
        hullPanel(b,st,s,z,1.07,len,1.361,mat,{thick:.091}).rotateX(.373);
      for(let i=0;i<10;i++){
        const z=-14.71+i*1.887;
        hullDisc(b,st,s,z,1.304,.209,m.grey,{seg:10});
        hullDisc(b,st,s,z,1.304,.155,m.dark,{seg:10,outset:.051,thick:.024});
      }
      let prev;
      for(let i=0;i<22;i++){
        const z=-20.69+i*1.923, x=s*(out.halfBeamAt(z)-.129);
        addBox(b,.052,.91,.052,x,y+.455,z,m.grey);
        if(prev)for(const h of [.51,.91])addTubeBetween(b,[prev.x,y+h,prev.z],[x,y+h,z],.024,m.grey,5);
        prev={x,z};
      }
      const buoy=new THREE.Mesh(new THREE.TorusGeometry(.343,.089,6,18),red);
      buoy.rotation.y=Math.PI/2;buoy.position.set(s*3.424,v.bridge+.606,-2.619);b.add(buoy);
      for(const d of [-1,1]) {
        addBox(b,.19,.181,.133,s*3.424,v.bridge+.606+d*.34,-2.619,m.snow);
        addBox(b,.19,.133,.181,s*3.424,v.bridge+.606,-2.619+d*.34,m.snow);
      }
    }
  }

  function navalBuilder(key) {
    const v=naval[key], landing=key==="landing", large=key==="cutter", small=key==="patrol";
    return CBZ.steps(function* () {
      const b=new THREE.Group(), HL=LOFT(), y=v.deck;
      const m={
        skin:sharedMat("mh-"+key,large?0xdddeda:landing?0x68776a:0x415160,{double:true}),
        grey:M.grey(), dark:M.dark(), screen:M.screen(), snow:M.pad(), warm:M.warm(),
        pad:M.tube(), steel:sharedMat("mh-steel",0x364249), yellow:sharedMat("mh-safety",0xe7b63c)
      };
      let st=null,out=null;
      if(HL){
        // Parallel sides on the tank well, a high-deadrise narrow entry
        // on the interceptor, and a long displacement bow on the cutter.
        st=HL.stationsFromLines({
          loa:v.l, beam:v.w, draft:v.draft, freeboard:y, sheerBow:0,sheerStern:0,
          deadrise:landing?4:small?18:9, deadriseBow:landing?7:small?44:22,
          flareBow:landing?0:large?4:13, transomRake:0, midBody0:.12,midBody1:.70,n:large?23:17,
          planHalfBeam:t=>navalBeam(t,landing),
          keelProfile:t=>landing ? 1-.54*Math.pow(Math.max(0,1-t/.28),1.05)-.34*Math.pow(t,10) :
            1-(large?.36:.085)*Math.max(0,1-t/.31)-.98*Math.pow(Math.max(0,(t-.41)/.59),3.3)
        });
        loftHull(b,st,m.skin,{rings:9,chine:"auto",transom:"flat",stemRound:landing?.001:0,
          deck:true,deckCamber:0,deckCols:9,paint:large?YT_PAINT:CR_PAINT});
        out=HL.outline(st);
        yield;
        const [x,z,r,shaft]=large?[1.64,-18,.55,4.5]:landing?[1.6,-10,.35,2.6]:[.67,-5.96,.19,1.4];
        inboardGear(b,st,{props:[[x,z],[-x,z]],r,shaft});
        for(const s of [-1,1]) {
          const rub=HL.strip(skinRun(st,s,-v.l*.496,v.l*(landing?.484:.463),()=>y-(small?.189:.113),.018,large?1:.48),
            small?.169:.064,m.pad,{segments:large?36:25,radial:small?7:5});
          if(rub){rub.castShadow=false;b.add(rub);}
          if(landing)for(let i=0;i<8;i++)
            hullPanel(b,st,s,-10.45+2.899*i,.49,.343,.798,m.pad,{thick:.18});
          if(small){
            for(const at of [-4.39,-2.13,.122,2.37,4.63])
              hullPanel(b,st,s,at,y-.211,.158,.34,m.grey,{outset:.107,thick:.182});
            hullPanel(b,st,s,.24,.571,3.972,.081,m.yellow);
          }
        }
      } else addBox(b,v.w,y+v.draft,v.l,0,(y-v.draft)/2,0,m.skin);
      yield;
      if(large)cutterDeck(b,v,m,st,out);
      else troopDeck(b,v,m,landing);
      yield;
      if(v.cabin){navalQuarters(b,v,m,large);yield;}
      navalBridge(b,v,m,key);yield;
      navalGun(b,v,m,large);yield;
      return yield* finish.steps(b,{width:v.w,length:v.l,height:v.roof+v.mast[1]+.11,wheelbase:v.l*.6});
    });
  }
  const buildLanding=navalBuilder("landing"), buildPatrol=navalBuilder("patrol"), buildCutter=navalBuilder("cutter");

  // ============================================================
  //  4. REGISTRATION
  // ============================================================
  // kayak — 4.2 m sit-on-top. PADDLED: no engine, no prop, no audio. It is
  // here because the sea should have things on it small enough to be eaten
  // whole, and because a hull with no motor proves the registry carries
  // CRAFT rather than just motorboats.
  register("kayak", {
    label: "Sandbar 14", marque: "Sandbar", model: "Sandbar 14",
    price: 900, build: buildKayak,
    hull: {
      loa: 4.2, beam: 0.72, draft: 0.12, massT: 0.03, freeboard: 0.28,
      topKts: 5, cruiseKts: 3.2, planeKts: 0, canPlane: false,
      engine: false,
      // A paddler makes ~60 W of useful thrust against 30 kg of boat and 80 kg
      // of body: quick off the mark for a second and then that is all there is.
      accel0: 0.55, humpFrac: 0.30,
      // A kayak turns on a stroke and a hip, not on thrust vectoring.
      steerKind: "rudder", steerLock: 0.75, steerRate: 6.0,
      yawRate: 1.90, yawAccel: 6.5, yawDamp: 3.4, pivotAft: 0.35,
      swayL: 3.4, swayQ: 0.60,
      trimRestDeg: 0.4, trimHumpDeg: 1.0, trimPlaneDeg: 0.4,
      heelSign: 1, heelGain: 0.090, maxHeel: 0.40,     // tippy, and it should feel it
      rideAbove: 0.02, waveGain: 1.25, slamV: 1.6,     // every ripple moves it
      deckY: 0.24, boardY: 0.26, sternOffset: 2.10,
      helm: { x: 0, y: 1.02, z: 0.10 },                // a seated paddler's eye
      wakeScale: 0.18, audio: "none",
      stab: {
        gm: 0.05, phiV: 0.70, freeboard: 0.28, swampT: 2, crew: 1,
        seats: [{ x: 0, y: 0.20, z: 0.05, yaw: 0 }],
      },
    },
    feel: { accel: 0.30, top: 0.12, turn: 1.9, drift: 1.8, roll: 1.4 },
  });

  // jetski — 3.3 m PWC. Nothing else in the fleet accelerates like this, and
  // nothing else in the fleet has no propeller.
  register("jetski", {
    label: "Vareo GT", marque: "Vareo", model: "Vareo GT",
    price: 14000, build: buildJetski,
    hull: {
      loa: 3.3, beam: 1.2, draft: 0.30, massT: 0.38, freeboard: 0.30,
      topKts: 55, cruiseKts: 38, planeKts: 6, canPlane: true,
      // 380 kg on a 160 hp pump: on the plane in under two seconds, and its
      // hump (Fn 0.5 = 2.7 m/s) is behind it before you finish squeezing.
      accel0: 6.2, humpFrac: 0.30,
      // A JET has no rudder: no throttle, no steering. steerKind "thrust" is
      // exactly that contract in water_helm.js.
      steerKind: "thrust", steerLock: 0.80, steerRate: 11.0,
      yawRate: 3.10, yawAccel: 12.0, yawDamp: 3.6, pivotAft: 0.90,
      swayL: 3.0, swayQ: 0.52,
      trimRestDeg: 2.0, trimHumpDeg: 9.0, trimPlaneDeg: 4.2,
      heelSign: -1, heelGain: 0.055, maxHeel: 0.42,    // leans hard into a turn
      rideAbove: 0.03, waveGain: 1.15, slamV: 2.2,
      deckY: 0.42, boardY: 0.26, sternOffset: 1.65,
      helm: { x: 0, y: 1.32, z: -0.08 },               // seated at the bars
      wakeScale: 0.55, audio: "bike",
      stab: {
        gm: 0.25, phiV: 1.00, freeboard: 0.30, swampT: 4, crew: 2,
        seats: [{ x: 0, y: 0.78, z: 0.12, yaw: 0 }, { x: 0, y: 0.84, z: -0.84, yaw: 0 }],
      },
    },
    feel: { accel: 1.9, top: 1.25, turn: 2.1, drift: 1.7, roll: 1.1 },
  });

  // dinghy — RIB tender. Planes almost instantly, turns in 1-2 boat lengths.
  register("dinghy", {
    label: "Calanque Tender 15", marque: "Calanque", model: "Calanque Tender 15",
    price: 46000, build: buildDinghy,
    hull: {
      loa: 4.5, beam: 2.0, draft: 0.4, massT: 0.7,
      topKts: 35, cruiseKts: 25, planeKts: 7, canPlane: true,
      // 0 -> 35 kn in ~8s; barely notices the hump (Fn 0.5 is only 3.2 m/s
      // for a 4.5m hull, so it is over it almost the instant you open up).
      accel0: 4.2, humpFrac: 0.42,
      steerKind: "thrust", steerLock: 0.62, steerRate: 8.0,
      // 18.0/2.35 = 7.7m turning radius = 1.7 boat lengths (research §E).
      yawRate: 2.35, yawAccel: 7.0, yawDamp: 3.0, pivotAft: 1.15,
      swayL: 2.7, swayQ: 0.42,
      trimRestDeg: 2.0, trimHumpDeg: 8.0, trimPlaneDeg: 3.4,
      heelSign: -1, heelGain: 0.030, maxHeel: 0.26,     // planing: heels INTO the turn
      rideAbove: 0.04, waveGain: 1.0, slamV: 2.8,       // thrown around by everything
      deckY: 0.15, boardY: 0.30, sternOffset: 2.25,
      // driven STANDING at the little console, one hand on the grab rail
      helm: { x: 0, y: 1.58, z: -0.30 },
      wakeScale: 0.6, audio: "bike",                    // small outboard buzz
      // A RIB's freeboard is the TOP OF THE TUBE, not the sheer: the collar is
      // what green water has to get over, and it is 0.24 m of it above a
      // gunwale that is already 0.38 up at the bow. She is also self-bailing,
      // which is the whole reason swampT is 20 s on a boat this small.
      stab: {
        gm: 0.60, phiV: 1.15, freeboard: 0.55, swampT: 20, crew: 4,
        seats: [
          { x: 0, y: 0.58, z: -0.42, yaw: 0 },          // the jockey seat: the helm
          { x: 0.60, y: 0.64, z: -1.25, yaw: 0 },       // two aft, sitting on the tubes
          { x: -0.60, y: 0.64, z: -1.25, yaw: 0 },
          { x: 0, y: 0.56, z: 0.95, yaw: 0 },           // one forward of the console
        ],
      },
    },
    feel: { accel: 1.25, top: 0.80, turn: 1.5, drift: 1.5, roll: 0.9 },
  });

  // boat — the 6.2 m runabout. Its geometry USED to live in playercars.js
  // makeBoat() and this row carried `build: null` so the registry bounced back
  // there. That split is gone: buildSpeedboat() above owns the art like every
  // other hull in the fleet, and makeBoat() is now a delegate to this row.
  register("boat", {
    label: "Speedboat", marque: "Bellamar", model: "Speedboat",
    price: 15000, build: buildSpeedboat,
    hull: {
      loa: 6.2, beam: 2.1, draft: 0.5, massT: 1.6,
      topKts: 45, cruiseKts: 30, planeKts: 12, canPlane: true,
      // The hump at 3.74 m/s (7.3 kn) eats 58% of the thrust — this is the
      // hull where "wall, then it lets go and surges" is most obvious.
      accel0: 3.6, humpFrac: 0.58,
      steerKind: "thrust", steerLock: 0.55, steerRate: 6.0,
      // 23.1/1.45 = 16m radius = 2.6 boat lengths ("tens of metres", §E).
      yawRate: 1.45, yawAccel: 3.6, yawDamp: 2.2, pivotAft: 1.62,
      swayL: 2.0, swayQ: 0.32,
      trimRestDeg: 2.5, trimHumpDeg: 7.0, trimPlaneDeg: 3.0,
      heelSign: -1, heelGain: 0.022, maxHeel: 0.22,
      // rideAbove WAS 0.36 because the old playercars art was modelled with
      // its keel 0.36 above the group origin and the number was the offset
      // that cancelled it. The lofted hull uses the fleet convention —
      // waterline at local y = 0 — so this is now the same small ride-high
      // every other planing hull in the registry carries.
      rideAbove: 0.05, waveGain: 1.0, slamV: 3.5,
      deckY: 0.24, boardY: 0.14, sternOffset: 3.10,     // sole 0.24, swim step 0.14
      // seated at the console, helm to STARBOARD (-x; navLights puts port red
      // at +x and the whole fleet keeps that sign)
      helm: { x: -0.42, y: 1.48, z: -0.18 },
      wakeScale: 1.0, audio: "sports",                  // big V8 sterndrive
      stab: {
        gm: 0.90, phiV: 1.25, freeboard: 0.62, swampT: 14, crew: 5,
        seats: [
          { x: -0.42, y: 0.70, z: -0.18, yaw: 0 },      // helm bucket
          { x: 0.42, y: 0.70, z: -0.18, yaw: 0 },       // companion bucket
          { x: 0.52, y: 0.62, z: -1.70, yaw: 0 },       // the stern bench, three up
          { x: 0, y: 0.62, z: -1.70, yaw: 0 },
          { x: -0.52, y: 0.62, z: -1.70, yaw: 0 },
        ],
      },
    },
    feel: { accel: 1.0, top: 1.1, turn: 1.0, drift: 1.4, roll: 0.6 },
  });

  // console — Baymaster 25. The middle of the ladder, and the boat the sea is
  // actually full of: a 7.5 m centre console on twin 150s. It is also the hull
  // the shark rules need between the RIB and the sport cruiser — too big for a
  // great white to swallow, exactly the right size for a megalodon.
  register("console", {
    label: "Baymaster 25", marque: "Baymaster", model: "Baymaster 25",
    price: 68000, build: buildConsole,
    hull: {
      loa: 7.5, beam: 2.6, draft: 0.55, massT: 2.2,
      topKts: 42, cruiseKts: 28, planeKts: 11, canPlane: true,
      // 2.2 t on twin 150s: onto the plane in about four seconds, and the
      // hump (Fn 0.5 = 3.8 m/s) is gone almost as soon as she trims out.
      accel0: 3.4, humpFrac: 0.55,
      steerKind: "thrust", steerLock: 0.56, steerRate: 6.4,
      // 21.6/1.35 = 16 m radius = 2.1 boat lengths.
      yawRate: 1.35, yawAccel: 3.4, yawDamp: 2.2, pivotAft: 1.95,
      swayL: 2.1, swayQ: 0.34,
      trimRestDeg: 2.4, trimHumpDeg: 7.4, trimPlaneDeg: 3.2,
      heelSign: -1, heelGain: 0.022, maxHeel: 0.22,
      rideAbove: 0.05, waveGain: 0.90, slamV: 3.6,
      deckY: 0.26, boardY: 0.26, sternOffset: 3.75,
      // driven STANDING against the leaning post behind the console
      helm: { x: 0, y: 1.92, z: -0.98 },
      wakeScale: 1.1, audio: "sports",
      stab: {
        gm: 0.90, phiV: 1.20, freeboard: 0.72, swampT: 18, crew: 4,
        seats: [
          { x: 0, y: 1.05, z: -1.01, yaw: 0 },          // the leaning post: the helm
          { x: 0.62, y: 0.73, z: -2.10, yaw: 0 },       // two working the gunwales aft
          { x: -0.62, y: 0.73, z: -2.10, yaw: 0 },
          { x: 0, y: 0.89, z: 1.95, yaw: 0 },           // one on the casting deck
        ],
      },
    },
    feel: { accel: 0.95, top: 1.0, turn: 1.1, drift: 1.35, roll: 0.7 },
  });

  // cruiser — sport cruiser. The turn takes a beat to develop.
  register("cruiser", {
    label: "Bellamar Corsa 46", marque: "Bellamar", model: "Bellamar Corsa 46",
    price: 2400000, build: buildCruiser, deck: cruiserDeck(),
    hull: {
      loa: 14, beam: 4.2, draft: 1.1, massT: 16,
      topKts: 32, cruiseKts: 26, planeKts: 17, canPlane: true,
      // 16 tonnes: ~20s to work up to 32 kn, and a long grind through the
      // hump at 5.6 m/s before it climbs onto its own bow wave.
      accel0: 1.5, humpFrac: 0.55,
      steerKind: "rudder", steerLock: 0.42, steerRate: 3.2,
      // 16.5/0.58 = 28m radius = 2.0 boat lengths; 0.76s to answer the helm.
      yawRate: 0.58, yawAccel: 0.75, yawDamp: 1.15, pivotAft: 3.9,
      thrusterYaw: 0.35,                                // 20 deg/s in a slip
      swayL: 1.15, swayQ: 0.20,
      trimRestDeg: 2.2, trimHumpDeg: 6.0, trimPlaneDeg: 2.6,
      heelSign: -1, heelGain: 0.020, maxHeel: 0.16,
      rideAbove: 0.05, waveGain: 0.55, slamV: 4.2,
      deckY: 1.35, boardY: 0.31, sternOffset: 7.50,
      // driven from the FLYBRIDGE (research §F: under 20m the helm IS the
      // flybridge) — sole 3.81, seated eye behind the console at z 1.6-2.5.
      // The derived formula would seat you inside the saloon below it.
      helm: { x: 0, y: 5.11, z: 1.0 },
      wakeScale: 2.2, audio: "truck",                   // diesels
    },
    feel: { accel: 0.55, top: 0.78, turn: 0.45, drift: 1.1, roll: 0.5 },
  });

  // yacht — 34m motor yacht. SLOW. Seconds of lag between helm and heading.
  // Permanently below the wave-making hump: it can never plane and its top
  // speed is set by hull speed, not by power.
  register("yacht", {
    label: "Nordholm Aurelia 112", marque: "Nordholm", model: "Nordholm Aurelia 112",
    price: 24000000, build: buildYacht, deck: yachtDeck(),
    hull: {
      loa: 34, beam: 7.6, draft: 2.2, massT: 260,
      topKts: 16, cruiseKts: 13, planeKts: 0, canPlane: false,
      // 260 tonnes on ~2 MW: 0.55 m/s^2 from rest, ~27s to reach 16 kn. Its
      // hump is at 8.76 m/s and its top speed is 8.23 — it spends 61% of full
      // power on wave-making at the top end and can never get over.
      accel0: 0.55, humpFrac: 0.72,
      steerKind: "rudder", steerLock: 0.30, steerRate: 1.5,
      // 8.2/0.11 = 75m radius = 2.2 hull lengths, and 2.4s of yaw-accel lag
      // before the hull even begins to answer. Plan your turns.
      yawRate: 0.11, yawAccel: 0.045, yawDamp: 0.55, pivotAft: 9.2,
      thrusterYaw: 0.10,                                // 5.7 deg/s on the thrusters alone
      swayL: 0.50, swayQ: 0.09,
      trimRestDeg: 1.2, trimHumpDeg: 2.6, trimPlaneDeg: 1.2,
      heelSign: 1, heelGain: 0.030, maxHeel: 0.075,     // displacement: heels OUT
      // A 34m 260-tonne hull in a 0.4m swell should BARELY move.
      rideAbove: 0.05, waveGain: 0.22, slamV: 6.0,
      deckY: 2.37, boardY: 0.44, sternOffset: 17.40,
      // the WHEELHOUSE is forward on the upper deck (buildYacht §F): helm
      // chairs at z 4.9 on the Y.UPPER (5.30) sole, console at z 5.2-6.8.
      // Seated eye in the starboard chair, screens on the crosshair.
      helm: { x: -0.85, y: 6.86, z: 4.82 },
      wakeScale: 5.0, audio: "truck",
    },
    feel: { accel: 0.22, top: 0.40, turn: 0.16, drift: 0.7, roll: 0.35 },
  });

  // ---- 2026-09-27: the shark sea's missing craft ---------------------------
  // sup — 11' paddleboard. PADDLED and STOOD ON: the rider is one standing
  // berth 0.9 m over the deck. It cannot swamp (it is foam), it can only be
  // knocked out from under you, so phiV is tiny and swampT is never.
  register("sup", {
    label: "Paddleboard", marque: "Sandbar", model: "Sandbar 11 SUP",
    price: 1100, build: buildSup,
    hull: {
      loa: 3.35, beam: 0.81, draft: 0.05, massT: 0.012, freeboard: 0.09,
      topKts: 4, cruiseKts: 2.6, planeKts: 0, canPlane: false,
      engine: false,
      accel0: 0.45, humpFrac: 0.30,
      steerKind: "rudder", steerLock: 0.80, steerRate: 6.0,
      yawRate: 1.60, yawAccel: 5.5, yawDamp: 3.4, pivotAft: 0.30,
      swayL: 3.6, swayQ: 0.60,
      trimRestDeg: 0.3, trimHumpDeg: 0.8, trimPlaneDeg: 0.3,
      heelSign: 1, heelGain: 0.10, maxHeel: 0.45,
      rideAbove: 0.01, waveGain: 1.30, slamV: 1.4,
      deckY: 0.09, boardY: 0.09, sternOffset: 1.68,
      helm: { x: 0, y: 1.72, z: -0.05 },               // a standing paddler's eye
      wakeScale: 0.12, audio: "none",
      stab: {
        gm: 0.04, phiV: 0.55, freeboard: 0.09, swampT: 999, crew: 1,
        seats: [{ x: 0, y: 0.99, z: -0.10, yaw: 0, floor: 0.09 }],
      },
    },
    feel: { accel: 0.25, top: 0.10, turn: 1.7, drift: 1.9, roll: 1.5 },
  });

  // diveboat — 12 m day dive boat. Eight aboard: the skipper in the
  // wheelhouse, six divers on the tank benches, one dive master standing at
  // the gate. Too long for a megalodon to swallow (0.62 x 18 m = 11.2 m), not
  // too heavy for one to roll.
  register("diveboat", {
    label: "Dive Boat", marque: "Reefline", model: "Reefline 40 Dive",
    price: 520000, build: buildDiveboat, deck: diveDeck(),
    hull: {
      loa: 12, beam: 4.0, draft: 0.85, massT: 11,
      topKts: 24, cruiseKts: 18, planeKts: 14, canPlane: true,
      accel0: 1.8, humpFrac: 0.55,
      steerKind: "rudder", steerLock: 0.45, steerRate: 3.4,
      yawRate: 0.70, yawAccel: 1.0, yawDamp: 1.3, pivotAft: 3.1,
      thrusterYaw: 0.25,
      swayL: 1.3, swayQ: 0.22,
      trimRestDeg: 2.2, trimHumpDeg: 6.2, trimPlaneDeg: 2.8,
      heelSign: -1, heelGain: 0.020, maxHeel: 0.16,
      rideAbove: 0.05, waveGain: 0.65, slamV: 4.0,
      deckY: 0.59, boardY: 0.28, sternOffset: 6.0,
      helm: { x: -0.62, y: DIVE.house + 1.50, z: 2.66 },              // stood at the wheel, clear of the chair
      wakeScale: 1.8, audio: "truck",
      stab: {
        gm: 1.10, phiV: 1.35, freeboard: 1.10, swampT: 45, crew: 8,
        seats: [
          { x: -0.62, y: DIVE.house + 0.52, z: 2.46, yaw: 0, floor: DIVE.house },   // skipper
          { x: 1.20, y: 1.04, z: -4.2, yaw: -Math.PI / 2, floor: 0.59 },
          { x: -1.20, y: 1.04, z: -4.2, yaw: Math.PI / 2, floor: 0.59 },
          { x: 1.20, y: 1.04, z: -2.9, yaw: -Math.PI / 2, floor: 0.59 },
          { x: -1.20, y: 1.04, z: -2.9, yaw: Math.PI / 2, floor: 0.59 },
          { x: 1.20, y: 1.04, z: -1.6, yaw: -Math.PI / 2, floor: 0.59 },
          { x: -1.20, y: 1.04, z: -1.6, yaw: Math.PI / 2, floor: 0.59 },
          { x: 0, y: 1.49, z: -5.2, yaw: Math.PI, floor: 0.59 }, // dive master at the gate
        ],
      },
    },
    feel: { accel: 0.62, top: 0.62, turn: 0.55, drift: 1.15, roll: 0.55 },
  });

  // freighter — 140 m container feeder. SCENERY: registered so the sea can
  // spawn it by key and a megalodon can ram it, never sold or berthed. It is
  // an iron wall to anything in this sea: 14,000 t and a metacentric height
  // of 1.8 m means no animal alive rolls her.
  register("freighter", {
    label: "Coastal Freighter", scenery: true, build: buildFreighter,
    hull: {
      loa: 140, beam: 22, draft: 8, massT: 14000, freeboard: 10,
      topKts: 16, cruiseKts: 13, planeKts: 0, canPlane: false,
      accel0: 0.10, humpFrac: 0.75,
      steerKind: "rudder", steerLock: 0.35, steerRate: 1.0,
      yawRate: 0.030, yawAccel: 0.004, yawDamp: 0.40, pivotAft: 36,
      thrusterYaw: 0.01,
      swayL: 0.30, swayQ: 0.05,
      trimRestDeg: 0.2, trimHumpDeg: 0.5, trimPlaneDeg: 0.2,
      heelSign: 1, heelGain: 0.004, maxHeel: 0.03,
      rideAbove: 0.05, waveGain: 0.05, slamV: 9.0,
      deckY: 10, boardY: 10, sternOffset: 70,
      helm: { x: 0, y: 27.6, z: -47.5 },
      wakeScale: 10, audio: "truck",
      stab: {
        gm: 1.8, phiV: 1.2, freeboard: 10, swampT: 999, crew: 1,
        seats: [{ x: 0, y: 26.8, z: -48.0, yaw: 0, floor: 26.4 }],
      },
    },
    feel: { accel: 0.05, top: 0.35, turn: 0.05, drift: 0.4, roll: 0.1 },
  });

  // Every hull queued by an earlier-parsing file joins the fleet HERE — after
  // the authored four, before the economy push, so a queued hull is indexed,
  // priced, buyable and berth-sizable exactly like an authored one.
  drainPending();

  // Shared deck plan and physics for the fleet. The seated eye drives the
  // camera. Passengers and crew use seat height and the actual floor beneath it.
  function navalSeats(helm, floor, side, rows, benchY, main, inward) {
    const seats = [{ x: 0, y: helm.y - 0.80, z: helm.z, floor }];
    for (const z of rows) for (const s of [-1, 1]) {
      seats.push({ x: side * s, y: benchY, z, floor: main, yaw: inward ? -s * Math.PI / 2 : 0 });
    }
    return seats;
  }
  const patrolHelm = { x: 0, y: 2.52, z: 0.95 }, landingHelm = { x: 0, y: 5.12, z: -6.86 }, cutterHelm = { x: 0, y: 6.09, z: 5.2 };
  register("patrol", {
    label: "Kestrel 14 Interceptor", marque: "Kestrel", model: "Kestrel 14 Interceptor",
    price: 1850000, military: true, armor: 0.42, build: buildPatrol, deck: militaryDeck("patrol"),
    hull: {
      loa: 14, beam: 3.6, draft: 0.8, massT: 12.5,
      topKts: 52, cruiseKts: 36, planeKts: 15, canPlane: true,
      accel0: 3.1, humpFrac: 0.46, steerKind: "thrust", steerLock: 0.49, steerRate: 5.6,
      yawRate: 0.92, yawAccel: 1.68, yawDamp: 2.1, pivotAft: 3.5, reverseFrac: 0.23,
      swayL: 1.65, swayQ: 0.29, trimRestDeg: 1.3, trimHumpDeg: 5.2, trimPlaneDeg: 2.1,
      heelSign: -1, heelGain: 0.012, maxHeel: 0.22, rideAbove: 0.03, waveGain: 0.53, slamV: 4.6,
      deckY: 1.1, boardY: 1.1, sternOffset: 7, helm: patrolHelm, wakeScale: 2.3, audio: "sports",
      stab: { gm: 1.02, phiV: 1.45, swampT: 33, crew: 5, seats: navalSeats(patrolHelm, 1.1, 0.82, [-2.45, -3.6], 1.55, 1.1, true) },
    },
    feel: { accel: 0.94, top: 1.2, turn: 0.8, drift: 1.2, roll: 0.56 },
  });
  register("landing", {
    label: "Bulwark 24 Landing Craft", marque: "Bulwark", model: "Bulwark 24 Landing Craft",
    price: 3600000, military: true, armor: 0.65, build: buildLanding, deck: militaryDeck("landing"),
    hull: {
      loa: 24, beam: 8, draft: 1.2, massT: 83,
      topKts: 16, cruiseKts: 12, planeKts: 0, canPlane: false,
      accel0: 0.78, humpFrac: 0.37, steerKind: "rudder", steerLock: 0.42, steerRate: 2.8,
      yawRate: 0.245, yawAccel: 0.19, yawDamp: 0.95, pivotAft: 5.1, thrusterYaw: 0.235, reverseFrac: 0.38,
      swayL: 1.18, swayQ: 0.23, trimRestDeg: 0.25, trimHumpDeg: 1.4, trimPlaneDeg: 0.5,
      heelSign: 1, heelGain: 0.016, maxHeel: 0.075, rideAbove: 0.02, waveGain: 0.31, slamV: 5.6,
      deckY: 0.95, boardY: 0.95, sternOffset: 12, helm: landingHelm, wakeScale: 3.4, audio: "truck",
      stab: { gm: 2.7, phiV: 1.17, swampT: 58, crew: 9, seats: navalSeats(landingHelm, 3.7, 2.5, [-1, 1, 3, 5], 1.4, 0.95, true) },
    },
    feel: { accel: 0.38, top: 0.4, turn: 0.31, drift: 0.74, roll: 0.3 },
  });
  register("cutter", {
    label: "Sentinel 42 Cutter", marque: "Sentinel", model: "Sentinel 42 Cutter",
    price: 27500000, military: true, armor: 0.78, build: buildCutter, deck: militaryDeck("cutter"),
    hull: {
      loa: 42, beam: 8.5, draft: 2.2, massT: 318,
      topKts: 29, cruiseKts: 19, planeKts: 0, canPlane: false,
      accel0: 0.72, humpFrac: 0.32, steerKind: "rudder", steerLock: 0.34, steerRate: 1.8,
      yawRate: 0.16, yawAccel: 0.061, yawDamp: 0.63, pivotAft: 10, thrusterYaw: 0.095, reverseFrac: 0.22,
      swayL: 0.63, swayQ: 0.12, trimRestDeg: 0.75, trimHumpDeg: 2.35, trimPlaneDeg: 1.2,
      heelSign: 1, heelGain: 0.023, maxHeel: 0.09, rideAbove: 0.03, waveGain: 0.185, slamV: 6.5,
      deckY: 2.0, boardY: 1.1, sternOffset: 23.5, helm: cutterHelm, wakeScale: 5.9, audio: "truck",
      stab: { gm: 1.85, phiV: 1.55, swampT: 125, crew: 5, seats: navalSeats(cutterHelm, 4.65, 1.65, [2.5, 4.0], 5.19, 4.65, false) },
    },
    feel: { accel: 0.3, top: 0.71, turn: 0.2, drift: 0.65, roll: 0.31 },
  });

  // ============================================================
  //  5. THE ECONOMY — push, never edit economy.js
  // ============================================================
  // cityEcon.SPECIAL_VEHICLES is the LIVE array carByName() closes over, and
  // nothing random ever draws from it (pickCar/traffic/the flip market are all
  // CARS-only), so appending is determinism-safe. A hull that lands here is
  // buyable, garageable and counted in net worth (economy.js holdingsWorth()
  // resolves g.cityGarage through carByName) with ZERO new save code.
  let econPushed = 0;
  function pushEconomy() {
    if (CFG.WATER_HULLS === false || CFG.BOAT_ECONOMY === false) return 0;
    const econ = CBZ.cityEcon;
    const list = econ && econ.SPECIAL_VEHICLES;
    if (!list || !Array.isArray(list)) return 0;
    let n = 0;
    REG.forEach(function (rec, key) {
      if (!rec.model || key === "boat" || rec.scenery) return;   // "Speedboat" is already in the catalog
      if (list.some(function (c) { return c.name === rec.model; })) return;
      list.push({
        name: rec.model,
        value: rec.price,
        rarity: Math.min(0.99, 0.4 + Math.log10(Math.max(1, rec.price / 10000)) * 0.16),
        color: 0xf1f4f7,
        s: 1,
        body: "boat",
        detailStyle: key,
        designStyle: key,
        marine: true,
        loa: rec.spec.loa,
        beam: rec.spec.beam,
        ...(rec.military ? { naval: key, armor: rec.armor } : {}),
      });
      n++;
    });
    econPushed = n;
    return n;
  }
  if (!pushEconomy()) {
    // economy.js parses long before this file, so the guard above should always
    // succeed. This retry exists only so a load-order surprise degrades into a
    // one-frame delay instead of a missing fleet.
    if (CBZ.onUpdate) {
      let tries = 0, done = false;
      CBZ.onUpdate(99.9, function () {
        if (done) return CBZ.UNHOOK;
        if (pushEconomy() || ++tries > 240) { done = true; return CBZ.UNHOOK; }
      });
    }
  }

  // ============================================================
  //  6. WALKABLE DECKS — CBZ.movingPlatform, feature-detected
  // ============================================================
  // Use a shared registration path both during the normal scan and on the
  // first interaction with a newly streamed boat. Only allocate open craft
  // around the player. The platform pool is shared with every moving rig.
  let deckScanT = 0, deckSeen = -1, deckScan = 0;
  const managed = new Map();
  function releaseDeck(car, entry) {
    entry.rig.release();
    if(car._deckRig===entry.rig) car._deckRig=null;
    managed.delete(car);
  }
  function afloat(car) {
    return car && !car.dead && !car._sinking && !car._reap && !car._hidden &&
      !car._stab?.capsized && !car._stab?.flooded && car.group && car.pos;
  }
  function ensureDeck(car) {
    if(!afloat(car) || CFG.WATER_HULLS===false || CFG.BOAT_DECKS===false || !CBZ.movingPlatform) return null;
    const old=managed.get(car);
    if(old && (old.group!==car.group || old.rig!==car._deckRig || !old.rig.active)) releaseDeck(car,old);
    if(car._deckRig?.active) return car._deckRig;
    const key=car._hullSpec?.key || (REG.has(car.detailStyle)?car.detailStyle:styleFor(null,car.model));
    const deck=get(key)?.deck;
    if(!deck) return null;
    const rig=CBZ.movingPlatform(car.group,{...deck,marine:true});
    if(!rig || rig.inert) return null;
    managed.set(car,{rig,group:car.group,scan:deckScan,localOnly:car._seaCraft || get(key).spec.loa<10});
    return car._deckRig=rig;
  }
  CBZ.marineHulls.ensureDeck=ensureDeck;
  CBZ.onUpdate(9.4, function (dt) {
    if(!CBZ.movingPlatform) return;
    const g=CBZ.game;
    const live=g && CFG.WATER_HULLS!==false && CFG.BOAT_DECKS!==false &&
      (CBZ.modeHas ? CBZ.modeHas("decks") : g.mode==="city" || g.mode==="archipelago");
    const cars=CBZ.cityCars, p=CBZ.player?.pos, others=CBZ.seaCraft?.list?.();
    const count=(cars?.length||0)+(others?.length||0);
    deckScanT+=dt;
    if(deckScanT<.5 && deckSeen===count) return;
    deckScanT=0;deckSeen=count;
    ++deckScan;
    // Mark in one pass. Avoid searching the entire traffic array per hull.
    if(live) for(const list of [cars,others]) if(list) for(const b of list) {
      if(!b || !afloat(b))continue;
      const e=managed.get(b);
      if(e && e.group===b.group && b._deckRig===e.rig && e.rig.active){
        if (!e.localOnly || b.player || !p || (p.x-b.pos.x)**2+(p.z-b.pos.z)**2<=180**2) e.scan=deckScan;
        continue;
      }
      if(b._deckRig?.active || (!b._seaCraft && !CBZ.isMarineHull(b))) continue;
      if(!b.player && p && (p.x-b.pos.x)**2+(p.z-b.pos.z)**2>125**2 &&
         (b._seaCraft || (b._hullSpec || specFor(b))?.loa<10))continue;
      ensureDeck(b);
    }
    for(const [b,e] of managed) if(e.scan!==deckScan)releaseDeck(b,e);
  });

  // ============================================================
  //  7. THE RATCHET
  // ============================================================
  // Counts the sites that still resolve a boat by NAME REGEX rather than
  // through the registry. This is a LIVE probe, not a hardcoded number: it
  // feeds inferStyle() a name only the legacy regex can resolve ("Jetmax" is a
  // GTA-ism that is deliberately absent from PATTERNS above) and checks
  // whether anything still turns it into a hull. Deleting playercars.js:1697's
  // /boat|speedboat|jetmax|yacht|dinghy/i takes this to 0.
  // MAY ONLY EVER GO DOWN.
  CBZ.marineHullAudit = function () {
    let legacy = 0;
    try {
      if (CBZ.cityInferCarStyle) {
        const probe = { name: "Jetmax", body: "coupe" };
        if (!styleFor("Jetmax", probe) && CBZ.cityInferCarStyle(probe) === "boat") legacy++;
      }
    } catch (e) { /* an audit must never throw */ }
    return legacy;
  };

  // Late registrants (a file parsing after us) get the same catalog treatment
  // with one call instead of a copy of pushEconomy's body.
  CBZ.marineHulls.pushEconomy = function () { return pushEconomy(); };
  CBZ.marineHulls.drainPending = drainPending;

  // Diagnostics for the marina / dealer packages.
  CBZ.marineHullReport = function () {
    const out = [];
    REG.forEach(function (r, k) {
      out.push({
        key: k, label: r.label, price: r.price, loa: r.spec.loa, beam: r.spec.beam,
        topKts: r.spec.topKts, massT: r.spec.massT, model: r.model,
        walkable: !!r.deck, built: !!r.build,
      });
    });
    return { hulls: out, economy: econPushed, legacy: CBZ.marineHullAudit() };
  };
})();
