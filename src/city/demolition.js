/* ============================================================
   city/demolition.js — PERSISTENT BUILDING DESTRUCTION.

   Pound a building with enough ordnance and it comes DOWN — and then the
   city visibly heals: smoking rubble → cleared lot behind barriers →
   scaffolding → rebuilt, advancing on the in-game calendar
   (CBZ.paceTime, core/daynight.js's gameplay pace clock). No popups, no timers on
   the HUD: you learn the state of a lot by looking at it.

   Architecture (mirrors city/fracture.js, its wall-scale ancestor):
   - HP accumulates per building from every blast that funnels through
     CBZ.cityExplosion / cityAirstrikeExplosion (RPG, C4, grenades,
     cooking cars, helicopter crashes, airstrikes — one chokepoint,
     wrapped here exactly like buildings.js/armored.js already wrap it).
   - Collapse uses the U1 groundwork: CBZ.batchHideGroup zeroes the
     building's slices inside the shared merged buffers, the live group
     hides, colliders/platforms/LOS/doors/glass all unregister through
     the per-building mirrors makeBuilding now returns. Fully reversible.
   - Rubble is the building's own material (CBZ.debris.pile of its wall,
     floor plates and glass). The RECORD is still just {x, z, atDay}, and
     everything that matters to play (phase, calendar, the mound collider)
     is a pure function of it; the exact seating of the pieces is cosmetic
     and may differ between clients. Barriers/scaffold stay seeded by the
     lot's coordinates (CBZ.hashN).
   - Ledger records are coordinate-keyed (never array indices), serialize
     into the world save next to cityFracture's holes (net/netpersist.js
     already carries blob.demo), and expose onEvent/applyOne for the
     host-authoritative net relay (networld hooks in, frx-style).
   - CBZ.CONFIG.CITY_DEMOLITION gates everything; flip false and blasts
     behave exactly as before this file existed.

   EVERYTHING IS DESTRUCTIBLE, including the flagship mega-tower. Both of
   the old exemptions have been lifted: the hardcoded 11-storey ceiling
   (now CBZ.CONFIG.DEMO_MAX_STOREYS, 64) and the helipad/hangar refusal
   (now CBZ.CONFIG.DEMO_LANDMARKS — the tags are SUSPENDED while the lot
   is rubble and restored by the rebuild calendar, so losing your hangar
   is a consequence with an end date rather than a permanent broken
   state). Only `lot.kind === "park"` is still refused, because there is
   no building there to fell.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CITY_DEMOLITION == null) CBZ.CONFIG.CITY_DEMOLITION = true;
  // Smooth the phase changes instead of snapping intact→rubble→cleared→
  // scaffold→rebuilt. Default ON; false = the byte-identical snap behaviour
  // that predates this feature (one-line revert, owner rule). See the
  // "transition FX" block below for WHY this is animated object-transform
  // interpolation and NOT r128 morph targets.
  if (CBZ.CONFIG.DEMO_MORPH_V1 == null) CBZ.CONFIG.DEMO_MORPH_V1 = true;

  // ---- tuning ------------------------------------------------------------
  // phases in in-game DAYS since collapse (PACE days: 150 real s each, CBZ.paceTime — the sky day is 48 min now)
  const T_CLEARED = 2.2;    // rubble sits smoking this long
  const T_SCAFFOLD = 4.2;   // then a cleared, barriered lot
  const T_REBUILT = 7.0;    // then scaffolding, then the building returns
  /* AN OWNER'S TEARDOWN IS NOT A WOUND. When the player's contractor knocks a
     building down on a lot he owns (city/plots.js), the city does not heal it:
     the rubble is carted off in a fraction of a day and the lot is left as a
     bare poured pad, HELD, for as long as he owns it. Selling the lot releases
     the hold and the ordinary calendar (cleared -> scaffold -> rebuilt) takes
     the parcel back. 0.12 day = 18 s real, enough to see the pile. */
  const T_HELD_CLEAR = 0.12;
  // Storey ceiling above which a building is immune to collapse. This used to
  // be a hardcoded 11, which made the city's TALLEST buildings — the ones you
  // actually want to fly a plane into — the only ones that could never fall.
  // That was a proxy for "landmark", but landmarks are already identified
  // explicitly by the helipad/hangar test below, so the proxy only cost us the
  // spectacle. Default is now effectively "no storey ceiling"; set
  // ?cfg_DEMO_MAX_STOREYS=11 to restore the old behaviour in one line.
  // NOTE: this makes tall buildings ELIGIBLE, not easy — the structural capacity scales
  // with storeys, so a 12-storey block needs ~18 damage (an airliner crash
  // currently delivers ~3.2). Kinetic impact damage is the other half.
  if (CBZ.CONFIG.DEMO_MAX_STOREYS == null) CBZ.CONFIG.DEMO_MAX_STOREYS = 64;
  /* READ LIVE, NOT LATCHED — this used to be `const MAX_STOREYS =
     CBZ.CONFIG.DEMO_MAX_STOREYS`, a LOAD-TIME COPY, while city/structural.js's
     mirror of this very gate (its `maxCollapseStoreys()`, structural.js:318-324)
     reads the config on every call and its comment states the contract as a
     fact: "Read the SAME config value, live, every call — not a load-time copy
     ... so the two can never drift again". Half of that mirror was a lie.
     Raise DEMO_MAX_STOREYS at runtime (a debug poke, a mission script, a
     `?cfg_` applied after this file parsed) and structural.js would start
     condemning towers this file still refuses: structural batch-hides the
     building, hands the lot to destroy(), destroy() returns false at
     eligible() — and the block is left as a permanently INVISIBLE, NON-SOLID
     hole with no rubble pile and no rebuild calendar. That is the exact
     failure the mirror exists to prevent, so this reader is now shaped
     identically to structural.js's, down to the 64 fallback. No flag: this
     aligns the code to its own already-documented invariant. */
  function maxStoreys() {
    const v = CBZ.CONFIG.DEMO_MAX_STOREYS;
    return (typeof v === "number" && v > 0) ? v : 64;
  }
  /* DEMO_FAST_PURGE — unregister a building's members from the city-sized
     shared arrays in ONE compaction pass instead of indexOf+splice per member.
     Measured at seed 90210 (329 lots, CBZ.colliders.length = 123,332): ONE
     destroy() of the 52-storey flagship (831 colliders + 2,152 window panes)
     took 432.9 ms; destroying all 328 lots took 5,679 ms — and a nuke pays it
     PER CONDEMNED BUILDING PER FRAME through structural.js's finishCollapse,
     at the worst possible case, because structural.js's hideReal() has already
     purged those colliders so every indexOf runs the full 123k length and
     misses. The one-pass primitive already exists in the sibling file
     (structural.js's `purge`, written for this exact case and measured at
     6.2 ms vs 36.9 ms on 3,000 removals); it is published as
     CBZ.structuralPurge and REUSED here, never copied (Block Law).
     false = the byte-identical indexOf/splice loops that predate this, kept
     verbatim below (one-line revert, owner rule). The fast path also degrades
     to them automatically whenever CBZ.structuralPurge is absent — index.html
     loads THIS file (862) before structural.js (1133), so the primitive is
     resolved lazily INSIDE each function, never captured at module scope. */
  if (CBZ.CONFIG.DEMO_FAST_PURGE == null) CBZ.CONFIG.DEMO_FAST_PURGE = true;
  /* DEMO_LOAD_V1 — the load path. D.apply() ran a full destroy() per row
     synchronously: measured 2,063 ms for a 328-row blob, no budget, no
     yielding, inside net/netpersist.js's applyWorld. Three fixes ride this
     flag: (a) ONE purge pass per shared array for the WHOLE blob instead of
     one per row, (b) the healed-check now reads the RESTORED clock (see
     netpersist.js's own comment at the w.demo line), and (c) single-player
     saves carry the ledger at all — see the SP PERSISTENCE block at the foot
     of this file. false = the old per-row path, verbatim, and no SP section.  */
  if (CBZ.CONFIG.DEMO_LOAD_V1 == null) CBZ.CONFIG.DEMO_LOAD_V1 = true;
  // ~3 rockets for a small shop, ~5-6 for a fat 4-storey block (RPG power 1.9)

  /* The shared one-pass compaction, resolved AT CALL TIME (see DEMO_FAST_PURGE
     above for why it can never be captured at module scope). Returns null when
     the flag is off or structural.js is not loaded — every caller treats null
     as "take the legacy loop", which is the degrade-safe contract. */
  function fastPurge() {
    return CBZ.CONFIG.DEMO_FAST_PURGE ? (CBZ.structuralPurge || null) : null;
  }

  const ledger = new Map();      // key "x,z" -> rec
  const D = CBZ.cityDemolition = { onEvent: null };

  function keyOf(lot) { return Math.round(lot.cx) + "," + Math.round(lot.cz); }
  function arena() { return CBZ.city && (CBZ.city.arena || CBZ.city); }
  function allLots() {
    const A = arena();
    return CBZ.structure?.allLots?.() || (A?.lots || []).concat(A?.annex?.lots || []);
  }

  /* DEMO_LANDMARKS — "planes affecting buildings correctly when hitting them".
     The storey ceiling was raised to 64 so tall buildings could come down, and
     the very next line still refused anything with a helipad or a hangar. That
     is not an edge case: `buildings.js` stamps BOTH tags on the 52-storey
     mega-tower (`makeMegaTower` sets `hangar`, the worldgen post-pass adds
     `helipad`), so the single most conspicuous building in the game — the one
     a player flies at precisely because it is the tallest thing on the skyline
     — was still exempt. The headline read backwards: the low-rises around it
     would pancake and the tower he aimed at would burn forever.

     WHY THE EXEMPTION EXISTED, and why it is safe to lift: those tags are the
     player's own aviation infrastructure. `playeraircraft.js` and `phone.js`
     resolve "where does my jet/helicopter appear" through
     `CBZ.cityMegaTower()` and read `t.hangar` / `t.helipad`. Deleting the
     building without touching them would spawn an F-22 in mid-air over a
     rubble pile. But every one of those readers ALREADY guards on the tag
     being present (`if (!s || !s.hangar) …`), so the correct move is not to
     protect the building — it is to SUSPEND the tags while it is rubble and
     restore them when demolition's own rebuild calendar puts it back. Flying
     a plane into your own hangar should cost you the hangar, and then, a few
     in-game days later, give it back. That is a consequence, which is the
     whole point of the feature.

     Flip false (or `?cfg_DEMO_LANDMARKS=0`) to restore the old exemption. */
  if (CBZ.CONFIG.DEMO_LANDMARKS == null) CBZ.CONFIG.DEMO_LANDMARKS = true;

  /* A HOUSE THAT IS STILL A RECORD comes down as one (city/structural.js boxOf
     says why, and what these three are): its heap lies there, and its parcel
     never raises it until the calendar has built it again. */
  const ST = function () { return CBZ.structure || null; };
  function boxOf(lot) { const S = ST(); return S && S.boxOf && S.boxOf(lot) || lot.building; }
  function hasShell(lot) { const S = ST(); return S && S.hasShell ? S.hasShell(lot) : !!(lot && lot.building && lot.building.group); }
  function raising(lot) { const S = ST(); return !!(S && S.raising && S.raising(lot)); }

  function eligible(lot) {
    const b = lot && lot.building;
    if (!b || !(hasShell(lot) ? b.colliders && b.colliders.length : lot.job && ST() && ST().boxOf(lot)) || raising(lot)) return false;
    if (b.storeys > maxStoreys()) return false;              // landmark tier (live read — see maxStoreys)
    if (!CBZ.CONFIG.DEMO_LANDMARKS && (b.helipad || b.hangar)) return false;
    if (lot.kind === "park") return false;
    return true;
  }

  /* Suspend / restore the aviation tags across a teardown. Stashed on the
     building itself so a save/load or a net replay that recreates the ledger
     rec cannot lose them, and idempotent in both directions so a double
     destroy or a double rebuild is harmless. */
  function suspendAir(b) {
    if (!b || b._demoAir) return;
    if (!b.helipad && !b.hangar) return;
    b._demoAir = { helipad: b.helipad || null, hangar: b.hangar || null };
    b.helipad = null; b.hangar = null;
  }
  function restoreAir(b) {
    if (!b || !b._demoAir) return;
    if (b._demoAir.helipad) b.helipad = b._demoAir.helipad;
    if (b._demoAir.hangar) b.hangar = b._demoAir.hangar;
    b._demoAir = null;
  }

  // ---- deterministic rubble / phase prop builders --------------------------
  // All geometry derives from CBZ.hashN(lotX, lotZ, salt) — same pile on every
  // client, every reload, from a ledger record that is only {x, z, at}.
  function lotRng(lot, salt) {
    let s = CBZ.hashN ? CBZ.hashN(Math.round(lot.cx), Math.round(lot.cz), salt) : ((lot.cx * 73856093) ^ (lot.cz * 19349663)) >>> 0;
    return function () {              // mulberry32, seeded off the position hash
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mat = (col) => (CBZ.cmat ? CBZ.cmat(col) : new THREE.MeshLambertMaterial({ color: col }));
  // Detailed rubble is deliberately scarce. A nuclear collapse can put every
  // lot in the city on this ledger. The first RUBBLE_DETAIL_CAP piles
  // (structural.js drains nearest-first) are full mounds; the rest are a low
  // scatter of the same stuff. Either way the pieces are CBZ.debris rubble:
  // frozen into one merged draw per material per 16 m cell, not a mesh each.
  const RUBBLE_DETAIL_CAP = CBZ.deviceClass === "phone" ? 8 : 32;
  function box(g, x, y, z, w, h, d, col, ry) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(col));
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = true;
    g.add(m);
    return m;
  }

  /* THE PILE IS THE BUILDING. This used to be 14-21 `new THREE.BoxGeometry`
     slabs in four concrete greys and two leaning grey "wall shards" — a
     quarry of cubes that had never looked at the building it replaced.
     Now it is CBZ.debris.pile of the building's OWN materials (its wall, its
     floor plates, its glass, read off its solids by collapse.materialsOf):
     blocks of that stuff fractured exactly the way a shatter cuts, seated
     biggest-first on the ground and on the pieces the collapse already
     threw, and frozen solid (you climb it). Owned by the lot key, which is
     also the key the collapse's own pieces carry: leaving the rubble phase
     carts both off together (see disposeGroup / clearPhaseProps). */
  function rubbleMats(b) {
    let r = null;
    try { r = CBZ.collapse && CBZ.collapse.materialsOf ? CBZ.collapse.materialsOf(b) : null; } catch (e) {}
    const wall = (r && r.wall) || mat(b.wallColor != null ? b.wallColor : 0x8b8f94);
    const list = [{ material: wall, weight: 3 }];
    if (r && r.slab && r.slab !== wall) list.push({ material: r.slab, kind: "concrete", weight: 2 });
    if (r && r.glass) list.push({ material: r.glass, kind: "glass", weight: 0.6 });
    return list;
  }
  /* ============================================================
     THE HEAP. What the falling pieces leave is a floor of blocks: a house is
     nine tenths air, and the tenth that is not lay about a hand deep. A fifth
     of its height, over its plot and a stride beyond, is what is left of one:
     so every fallen lot has a mound of broken wall, slab and dust in its own
     colour, under and between the real pieces that came down on it. It grows
     inside the dust while they land. One climbs it (steps a man takes, and a
     tank); the ground round it is grey.
     It is also the ruin itself: it lies there however far he goes and however
     often the pieces are given back, it is what a street away or an aircraft
     sees, and a saved or a bombed-out city has it on every lot. All of them
     are three draws: the near kind, the plain kind past the first forty, and
     the dust on the ground.
     ============================================================ */
  const HEAPS = new Map(), HEAP_MAX = 640, HEAP_FINE = CBZ.deviceClass === "phone" ? 14 : 40;
  let fines = 0;
  let HM = null;
  const heapProf = function (u, v) { const r = Math.hypot(u, v) , q = Math.max(Math.abs(u), Math.abs(v)), k = Math.min(1, 0.55 * r + 0.45 * q); return Math.pow(Math.max(0, 1 - Math.pow(k, 2.1)), 0.85); };
  function heapGeo(fine) {
    let s = 9176; const R = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const P = [], K = [], N = fine ? 20 : 9, H = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const u = i / N * 2 - 1, v = j / N * 2 - 1, e = i === 0 || j === 0 || i === N || j === N;
      H.push([u + (e ? 0 : (R() - 0.5) * 1.1 / N), e ? -0.04 : heapProf(u, v) * (0.8 + 0.2 * Math.sin(u * 5.3 + 1.1) * Math.cos(v * 4.7) + 0.13 * Math.sin(u * 11 + v * 9)) * (0.84 + 0.24 * R()), v + (e ? 0 : (R() - 0.5) * 1.1 / N)]);
    }
    const tri = function (a, b, c, k) { for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); K.push(k[0], k[1], k[2]); } };
    const tone = function () { const t = R(), q = 0.72 + 0.4 * R(); return t < 0.1 ? [q * 1.0, q * 0.8, q * 0.72] : t < 0.4 ? [q * 0.8, q * 0.82, q * 0.84] : [q, q, q]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = H[i * (N + 1) + j], b = H[i * (N + 1) + j + 1], c = H[(i + 1) * (N + 1) + j + 1], d = H[(i + 1) * (N + 1) + j];
      if (R() < 0.5) { tri(a, b, c, tone()); tri(a, c, d, tone()); } else { tri(a, b, d, tone()); tri(b, c, d, tone()); }
    }
    // the blocks in it: broken stones of every size, slabs on edge, a few bars
    const D = CBZ.debris, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S3 = new THREE.Vector3(), V = new THREE.Vector3();
    for (let n = fine ? (CBZ.deviceClass === "phone" ? 80 : 190) : 14; n-- > 0;) {
      const a = R() * 6.2832, r = Math.sqrt(R()) * 0.93, u = Math.cos(a) * r, v = Math.sin(a) * r, big = R(), m = big < 0.07 ? 0.15 : 0.028 + 0.07 * R() * R(), slab = R() < 0.35;
      let g = D && D.chunkGeo ? D.chunkGeo(n) : new THREE.BoxGeometry(1, 1, 1); if (g.index) g = g.toNonIndexed();
      S3.set(m * (slab ? 1.7 : 1), m * (slab ? 1.6 : 4.2), m * (slab ? 1.2 : 1));
      M.compose(V.set(u, heapProf(u, v) * 0.86, v), Q.setFromEuler(E.set((R() - 0.5) * (slab ? 1.2 : 0.7), R() * 6.28, (R() - 0.5) * (slab ? 1.2 : 0.7))), S3);
      const p = g.attributes.position, k = tone();
      for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(M); P.push(V.x, V.y, V.z); K.push(k[0] * 1.12, k[1] * 1.12, k[2] * 1.12); }
    }
    // and what rolled off it, small, all round
    for (let n = fine ? (CBZ.deviceClass === "phone" ? 40 : 110) : 0; n-- > 0;) {
      const a = R() * 6.2832, r = 0.9 + 0.5 * R() * R(), m = 0.012 + 0.03 * R() * R(); let g = D && D.chunkGeo ? D.chunkGeo(n) : new THREE.BoxGeometry(1, 1, 1); if (g.index) g = g.toNonIndexed();
      M.compose(V.set(Math.cos(a) * r, m * 1.2, Math.sin(a) * r), Q.setFromEuler(E.set(R() - 0.5, R() * 6.28, R() - 0.5)), S3.set(m, m * 3.4, m));
      const p = g.attributes.position, k = tone();
      for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(M); P.push(V.x, V.y, V.z); K.push(k[0], k[1], k[2]); }
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); G.computeVertexNormals();      // (no shared corners: every face its own)
    G._shared = true;
    return G;
  }
  function heapMeshes() {
    const A = arena(), root = A && A.root;
    if (!root || !window.THREE) return null;
    if (HM && HM.root === root) return HM;
    if (HM) for (const im of HM.L) if (im.parent) im.parent.remove(im);
    const m = HM ? HM.L[0].material : new THREE.MeshLambertMaterial({ vertexColors: true, name: "ruin-heap" });
    let gm = HM && HM.L[2].material;
    if (!gm) {
      const n = 64, cv = document.createElement("canvas"); cv.width = cv.height = n;
      const c = cv.getContext("2d"), I = c.createImageData(n, n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4, r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2), w = 0.12 * Math.sin(x * 0.9 + Math.sin(y * 0.6) * 2) * Math.sin(y * 0.7), e = x && y && x < n - 1 && y < n - 1; I.data[k] = I.data[k + 1] = I.data[k + 2] = 255; I.data[k + 3] = e ? 235 * Math.min(1, Math.max(0, (1 - r + w) * 1.7)) : 0; }
      c.putImageData(I, 0, 0);
      gm = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, name: "ruin-dust" });
    }
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); flat._shared = true;
    const L = [[HM ? HM.L[0].geometry : heapGeo(true), m, HEAP_FINE], [HM ? HM.L[1].geometry : heapGeo(false), m, HEAP_MAX], [flat, gm, HEAP_MAX]].map(function (q, i) {
      const im = new THREE.InstancedMesh(q[0], q[1], q[2]);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(q[2] * 3), 3);
      im.name = ["ruins", "ruins far", "ruin dust"][i]; im.count = 0; im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = false; im.receiveShadow = true; im.raycast = CBZ.noRay;
      im.userData.dynamic = im.userData.cullLocked = true; if (i === 2) im.renderOrder = 1;
      root.add(im); return im;
    });
    return (HM = { root: root, L: L });
  }
  const _hm = window.THREE ? new THREE.Matrix4() : null, _hq = window.THREE ? new THREE.Quaternion() : null, _hp = window.THREE ? new THREE.Vector3() : null, _hs = window.THREE ? new THREE.Vector3() : null, _hc = window.THREE ? new THREE.Color() : null, _hy = window.THREE ? new THREE.Vector3(0, 1, 0) : null;
  function scrap(h) { if (!h.mesh) return; if (h.mesh.parent) h.mesh.parent.remove(h.mesh); h.mesh.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); h.mesh = null; }
  CBZ.ruinProfile = heapProf;
  const ruinSeen = function (h) { return !CBZ.sightCanSee || CBZ.sightCanSee(h.x, h.y + h.h, h.z, Math.max(h.w, h.d) + 3); };
  function heapDraw() {
    const M = heapMeshes(); if (!M) return;
    let f = 0, p = 0, d = 0, own = 0;
    HEAPS.forEach(function (h) { if (h.lumpy) own++; });      // (which of the two heaps one is, it stays: it was whoever stood first in the list, and changed with every one that left it)
    HEAPS.forEach(function (h) {
      // the nearest are ruins, each its own (city/ruin.js); the rest are heaps
      if (CBZ.ruinMesh && h.fine) {
        // (made in steps, stepHeaps below; at once where one would see it come up without. One that lies there as a heap
        // stays a heap for as long as it is looked at)
        if (h.mesh && h.mesh.parent && h.mesh.parent !== M.root) scrap(h);
        if (!h.mesh && !h.plain && h.k > 0.12 && ruinSeen(h)) h.mesh = CBZ.ruinMesh(h);
        if (!h.mesh) { if (h.to) OWED.add(h); } else { h.plain = false; h.lumpy = null; OWED.delete(h); if (h.mesh.parent !== M.root) M.root.add(h.mesh); }
      }
      if (CBZ.ruinMesh && h.fine && (h.mesh || (h.k <= 0.12 && !h.plain))) {
        if (!h.mesh) return;
        const e = h.k * h.k * (3 - 2 * h.k); h.mesh.scale.set(0.8 + 0.2 * e, Math.max(0.02, e), 0.8 + 0.2 * e); h.mesh.updateMatrixWorld(true);
        if (d < HEAP_MAX) { M.L[2].setMatrixAt(d, _hm.compose(_hp.set(h.x, h.y + 0.022 + (d % 7) * 0.002, h.z), _hq.setFromAxisAngle(_hy, h.yaw), _hs.set(h.w * 2 * 2.1 * (0.55 + 0.45 * e), 1, h.d * 2 * 2.1 * (0.55 + 0.45 * e)))); M.L[2].setColorAt(d++, _hc.setHex(0x6f6a62).lerp(h.col, 0.2)); }
        return;
      }
      if (h.lumpy == null && (h.lumpy = own < HEAP_FINE)) own++;
      const im = h.lumpy ? M.L[0] : M.L[1], i = h.lumpy ? f++ : p++;
      if (i >= HEAP_MAX || d >= HEAP_MAX) return;
      h.plain = true;
      const k = h.k, e = k * k * (3 - 2 * k);
      _hq.setFromAxisAngle(_hy, h.yaw + h.turn);
      im.setMatrixAt(i, _hm.compose(_hp.set(h.x, h.y, h.z), _hq, _hs.set(h.w * (0.72 + 0.28 * e), Math.max(0.02, h.h * e), h.d * (0.72 + 0.28 * e))));
      im.setColorAt(i, h.col);
      M.L[2].setMatrixAt(d, _hm.compose(_hp.set(h.x, h.y + 0.022 + (d % 7) * 0.002, h.z), _hq, _hs.set(h.w * 2 * 2.1 * (0.55 + 0.45 * e), 1, h.d * 2 * 2.1 * (0.55 + 0.45 * e))));
      M.L[2].setColorAt(d++, _hc.setHex(0x8f8a82).lerp(h.col, 0.3));
    });
    M.L[0].count = f; M.L[1].count = p; M.L[2].count = d;
    for (const im of M.L) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.visible = im.count > 0; }
  }
  function heapSteps(h, on) {
    const A = CBZ.platforms; if (!A) return;
    if (!on) { if (h.plats && h.plats.length) { if (CBZ.platformRemoveMany) CBZ.platformRemoveMany(new Set(h.plats)); else { for (const p of h.plats) { const i = A.indexOf(p); if (i >= 0) A.splice(i, 1); } if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); } } h.plats = null; return; }
    if (h.plats) return;
    h.plats = [];
    // (a man steps up 0.45)
    for (let y = 0.34; y < h.h * 0.84; y += 0.4) {
      const r = Math.pow(1 - Math.pow(Math.min(1, y / h.h), 1 / 0.85), 1 / 2.1) * 0.86, c = Math.abs(Math.cos(h.yaw)), s = Math.abs(Math.sin(h.yaw)), hx = (h.w * c + h.d * s) * r, hz = (h.w * s + h.d * c) * r;
      if (hx < 0.5 || hz < 0.5) break;
      h.plats.push({ minX: h.x - hx, maxX: h.x + hx, minZ: h.z - hz, maxZ: h.z + hz, top: h.y + y, heap: true });
    }
    if (CBZ.platformAddMany) CBZ.platformAddMany(h.plats); else { for (const p of h.plats) A.push(p); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); }
  }
  const heapsMoving = new Set(), OWED = new Set();      // (OWED: ruins that have no walls yet)
  let heapDirty = false;
  CBZ.ruins = {
    /* b came down: its heap, growing (slow) or there (a save, a lot nobody saw fall) */
    add: function (key, b, slow) {
      let h = HEAPS.get(key);
      if (h) { h.to = 1; if (!slow) h.k = 1; heapsMoving.add(h); heapDirty = true; return h; }
      if (!window.THREE || HEAPS.size >= HEAP_MAX || !(b.w > 0 && b.d > 0)) return null;
      const st = Math.max(1, b.storeys || 1), H = b.h > 0 ? +b.h : st * (b.FH || 3.2), hash = CBZ.hash01 ? CBZ.hash01(b.ox, b.oz, 31) : 0.5;
      // (the colour that was on screen: a white house leaves white stones)
      let wall = b.skin && b.skin.hex != null ? b.skin.hex : b.wallColor != null ? b.wallColor : 0x8b8f94;
      try { const m = rubbleMats(b)[0].material; if (m && m.color && !(b.skin && b.skin.hex != null) && !m.map) wall = m.color.getHex(); } catch (e) {}
      h = { x: b.ox, z: b.oz, y: b.gy || b.oy || (CBZ.floorAt ? (+CBZ.floorAt(b.ox + b.w * 0.75, b.oz, 2) || 0) : 0), w: b.w * 0.5 + 1.6 + Math.min(4, H * 0.05), d: b.d * 0.5 + 1.6 + Math.min(4, H * 0.05),
        h: Math.max(0.7, Math.min(7.5, (0.19 * H + 0.45) * (0.9 + 0.25 * hash))), yaw: b.yaw || (b.group && b.group.rotation ? b.group.rotation.y : 0) || 0, turn: hash < 0.5 ? 0 : Math.PI, k: slow ? 0 : 1, to: 1, key: key, b: b, fine: fines < HEAP_FINE,
        col: new THREE.Color(typeof wall === "number" ? wall : 0x8b8f94).lerp(new THREE.Color(0x9a958c), 0.22), plats: null,
        // what city/ruin.js builds from. (What came down in front of him has its own pieces and its own stump: no walls out of nothing)
        wall: new THREE.Color(typeof wall === "number" ? wall : 0x8b8f94), bw: b.w * 0.5, bd: b.d * 0.5, st: st, fh: b.FH || H / st, seed: CBZ.hashN ? CBZ.hashN(Math.round(b.ox), Math.round(b.oz), 77) : 77, stood: slow ? 0.16 : 1 };
      if (h.fine) fines++;
      HEAPS.set(key, h); heapsMoving.add(h); heapDirty = true;
      return h;
    },
    drop: function (key, slow) {
      const h = HEAPS.get(key); if (!h) return;
      heapSteps(h, false);
      if (slow) { h.to = 0; heapsMoving.add(h); } else { scrap(h); if (h.fine) fines--; HEAPS.delete(key); heapsMoving.delete(h); }
      heapDirty = true;
    },
    at: function (x, z) { let r = null; HEAPS.forEach(function (h) { if (Math.abs(x - h.x) < h.w && Math.abs(z - h.z) < h.d) r = h; }); return r; },
    get: function (key) { return HEAPS.get(key) || null; },
    list: function () { return Array.from(HEAPS.values()); },
  };
  function stepHeaps(dt) {
    if (HM && HM.root !== (arena() || {}).root && HEAPS.size) heapDirty = true;
    if (OWED.size) for (const h of OWED) {
      if (!h.fine || h.mesh || !h.to || HEAPS.get(h.key) !== h) { OWED.delete(h); continue; }
      if (h.plain && ruinSeen(h)) continue;
      const m = CBZ.ruinStep(h, 1); if (m) { h.mesh = m; heapDirty = true; }
      break;
    }
    if (!heapsMoving.size && !heapDirty) return;
    heapsMoving.forEach(function (h) {
      const lim = h.to && h.k < 1 && CBZ.collapse && CBZ.collapse.left ? 1 - CBZ.collapse.left(h.b.group) : 1;
      if (h.to && h.k >= lim && lim < 1) return;
      h.k += Math.sign(h.to - h.k) * dt / (h.to ? 5 : 3);
      if (h.to ? h.k >= 1 : h.k <= 0) { h.k = h.to; heapsMoving.delete(h); if (h.to) heapSteps(h, true); else { scrap(h); if (h.fine) fines--; HEAPS.delete(h.key); } }
    });
    heapDirty = false;
    heapDraw();
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "ruins", order: 43,
    ready: function () { return !!(CBZ.scene && arena() && arena().root && CBZ.game && CBZ.game.mode === "city"); },
    make: function () { const M = heapMeshes(); if (!M) return []; return CBZ.ruinMats ? M.L.concat(CBZ.ruinMats().map(function (m) { const o = new THREE.Mesh(M.L[0].geometry, m); o.visible = false; return o; })) : M.L; } });

  /* A TOWN THE STREAMER LET GO AND BUILT AGAIN (core/citystream.js) had its
     fallen houses back, whole, on their own rubble. The record knows the place:
     the new house on it comes down again before anyone is near. */
  let relinkT = 0, relinkOf = null;
  const late = [], again = new Set();
  function relink(dt) {
    if ((relinkT -= dt) > 0) return; relinkT = 1;
    // (a saved or a told ruin whose house was half up when the word came)
    for (let i = late.length - 1; i >= 0; i--) { const q = late[i]; if (raising(q.lot)) continue; late.splice(i, 1); D.applyOne(q.row, q.lot); }
    again.forEach(function (j) { if (j.state !== "building") { again.delete(j); CBZ.streamAgain && CBZ.streamAgain(j); } });
    let L = null, n = 0;
    const all = allLots(), same = all === relinkOf; relinkOf = all;
    ledger.forEach(function (rec) {
      const b = rec.lot && rec.lot.building;
      // (a house of a parcel: its lot stays the same lot for as long as the list does, and the parcel asks whether it is down)
      if (n > 3 || !b || hasShell(rec.lot) || (same && rec.lot.job)) return;
      if (!L) {
        L = new Map();
        for (const l of all) if (!l.demolished && eligible(l)) L.set(keyOf(l), l);
      }
      const l = L.get(rec.k); if (!l || l === rec.lot && l.building === b) return;
      n++;
      ledger.delete(rec.k);
      if (rec.propGroup) clearPhaseProps(rec);
      destroy(l, { quiet: true, silent: true, at: rec.at, held: rec.held });
    });
    if (n > 3) relinkOf = null;
    clearOut(); nearRuins();
  }
  /* WHAT IS LEFT OF A FALLEN HOUSE IS ITS HEAP. The house itself, every wall,
     door, pane and chair of it, lay hidden in its parcel beside the heap until
     the day it is built again, a quarter of an hour on: a town that was bombed
     with somebody in it weighed what it had weighed whole, and its rubble on
     top. A parcel whose houses are all down is let go of, as soon as nobody has
     it in the picture and nothing cut from it stands or falls there any more;
     raised again it leaves them out, and on their day they are built new. */
  function clearOut() {
    const C = CBZ.collapse; let n = 0;
    ledger.forEach(function (rec) {
      const j = rec.lot && rec.lot.job;
      if (n > 1 || !j || !j.lots || !hasShell(rec.lot) || !CBZ.streamAgain || !unseen(j)) return;
      for (const l of j.lots) {
        const r = l.demolished && ledger.get(keyOf(l)); if (!r || r.held || r._tw) return;
        if (C && C.holds && l.building.group && C.holds(l.building.group)) return;
      }
      if (CBZ.streamAgain(j)) n++;
    });
  }
  /* THE RUINS NEAREST TO HIM ARE THE RUINS. So many have their own walls,
     floors and joists (city/ruin.js), the rest are heaps; it was the first that
     fell, wherever, and when one of them was cleared away the next in the list
     turned from a heap into a ruin before his eyes. One a second changes
     places, and both out of the picture. */
  function nearRuins() {
    const P = CBZ.camera && CBZ.camera.position; if (!P || !CBZ.ruinMesh || HEAPS.size <= fines && fines <= HEAP_FINE) return;
    let a = null, da = 280, z = null, dz = 0;
    HEAPS.forEach(function (h) {
      const d = Math.hypot(h.x - P.x, h.z - P.z);
      if (h.fine ? d > dz && !ruinSeen(h) : d < da && h.to && h.k >= 1 && !ruinSeen(h)) { if (h.fine) { z = h; dz = d; } else { a = h; da = d; } }
    });
    if (!a || fines >= HEAP_FINE && (!z || dz < da * 1.3 + 15)) return;
    if (fines >= HEAP_FINE) { scrap(z); z.fine = false; fines--; }
    a.fine = true; fines++; heapDirty = true;
  }

  function buildRubble(rec) {
    const lot = rec.lot, b = boxOf(lot), g = new THREE.Group();
    const W = Math.max(2, b.w - 1.2), Dp = Math.max(2, b.d - 1.2);
    const peak = Math.min(3.6, 1.0 + b.storeys * 0.35);
    // The tier LATCHES here, at build time, and is deliberately never
    // retrofitted: rebuilding a pile under the player to chase a budget is a
    // worse bug than an under-detailed one.
    const detailed = ledger.size <= RUBBLE_DETAIL_CAP;
    rec.rubbleDetailed = detailed;
    // a building that came down through city/collapse.js is ALREADY lying on
    // its lot as its own chunks (kept under this same lot key): no stand-in
    // mound on top of it. The mound is for a lot that never fell on screen
    // (a save, a net replay, a collapse over the concurrency cap).
    const fell = !!(CBZ.collapse && CBZ.collapse.leftRubble && CBZ.collapse.leftRubble(rec.k));
    CBZ.ruins.add(rec.k, b, fell && liveCity());
    if (CBZ.debris && !fell && CBZ.deviceClass !== "phone" && detailed) {
      try {
        CBZ.debris.pile({
          x: b.ox, z: b.oz, w: W + 5, d: Dp + 5, h: peak,
          materials: rubbleMats(b), owner: rec.k, solid: true,
          count: Math.round(Math.min(60, 12 + W * Dp * 0.1)),
        });
      } catch (e) {}
    }
    g.userData.debrisOwner = rec.k;
    g.userData.debrisLot = { x: b.ox, z: b.oz, r: Math.max(b.w, b.d) * 0.6 };
    // Settled debris pieces (both collapse.js kept chunks and CBZ.debris.pile
    // solid blocks) already register exact per-piece colliders — never add a
    // fake invisible central box over gaps in the rubble mound.
    return { group: g, cols: [] };
  }

  /* THE SITE BARRIER (2026-10-31). The cleared lot was fenced with 0.14 m
     orange and white BOXES — plywood-thin slabs standing on edge. What a
     demolition contractor actually rings a site with is the water-filled
     plastic road barrier: 2.0 m long, 1.0 m tall, a 0.5 m foot narrowing to
     a 0.2 m crown with a waist, rounded ends, a fill cap on top, two fork
     slots through the foot and a lug/socket at each end so the run links.
     One shared geometry per colour (orange, white alternate), built once
     and kept (_shared: the phase group's dispose pass skips it). */
  const BAR_L = 2.0, BAR_H = 1.0;
  let _barGeo = null;
  function barrierGeo() {
    if (_barGeo) return _barGeo;
    // the section (y up, z across), extruded along x with a soft bevel
    const sh = new THREE.Shape();
    const P = [[-0.25, 0], [0.25, 0], [0.25, 0.08], [0.17, 0.2], [0.15, 0.52], [0.13, 0.62], [0.1, BAR_H],
      [-0.1, BAR_H], [-0.13, 0.62], [-0.15, 0.52], [-0.17, 0.2], [-0.25, 0.08]];
    sh.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length; i++) sh.lineTo(P[i][0], P[i][1]);
    sh.closePath();
    const bev = 0.035;
    const body = new THREE.ExtrudeGeometry(sh, { depth: BAR_L - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.7, bevelSegments: 2, curveSegments: 2 });
    // extrude runs along +z of the shape plane: turn it so the length is x
    body.rotateY(Math.PI / 2);
    body.translate(-(BAR_L - bev * 2) / 2, 0, 0);
    const parts = [body.index ? body.toNonIndexed() : body];
    const cap = new THREE.CylinderGeometry(0.06, 0.065, 0.04, 10); cap.translate(0.45, BAR_H + 0.02, 0);
    const lug = new THREE.BoxGeometry(0.1, 0.26, 0.12); lug.translate(BAR_L / 2 + 0.03, 0.62, 0);
    const lug2 = new THREE.BoxGeometry(0.1, 0.26, 0.12); lug2.translate(-BAR_L / 2 - 0.03, 0.3, 0);
    // the moulded top handle groove: a raised rib along the crown
    const rib = new THREE.BoxGeometry(BAR_L * 0.7, 0.03, 0.06); rib.translate(-0.15, BAR_H + 0.015, 0);
    for (const g of [cap, lug, lug2, rib]) parts.push(g.index ? g.toNonIndexed() : g);
    const BGU = THREE.BufferGeometryUtils;
    let geo = null;
    if (BGU && BGU.mergeBufferGeometries) {
      for (const g of parts) { for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k); }
      geo = BGU.mergeBufferGeometries(parts, false);
    }
    if (!geo) geo = parts[0];
    geo.computeVertexNormals();
    geo._shared = true;
    _barGeo = geo;
    return geo;
  }
  // dark slot recesses, shared; drawn as two thin boxes against each face
  let _slotGeo = null;
  function slotGeo() {
    if (_slotGeo) return _slotGeo;
    const a = new THREE.BoxGeometry(0.4, 0.1, 0.565); a.translate(-0.5, 0.07, 0);
    const b2 = new THREE.BoxGeometry(0.4, 0.1, 0.565); b2.translate(0.5, 0.07, 0);
    const BGU = THREE.BufferGeometryUtils;
    _slotGeo = (BGU && BGU.mergeBufferGeometries) ? BGU.mergeBufferGeometries([a, b2], false) : a;
    _slotGeo._shared = true;
    return _slotGeo;
  }
  function barrier(g, x, z, along, col) {
    const m = new THREE.Mesh(barrierGeo(), mat(col));
    m.position.set(x, 0, z);
    m.rotation.y = along ? 0 : Math.PI / 2;
    m.castShadow = false; m.receiveShadow = true;
    g.add(m);
    const sl = new THREE.Mesh(slotGeo(), mat(0x1c1a18));
    m.add(sl);
    return m;
  }
  // the site barrier on its own (the lab's turntable, any other site dresser)
  CBZ.siteBarrier = function (col) { const g = new THREE.Group(); barrier(g, 0, 0, true, col != null ? col : 0xd9480f); return g; };

  function buildCleared(rec) {
    const lot = rec.lot, b = boxOf(lot), g = new THREE.Group();
    const rng = lotRng(lot, 0xc1ea);
    // graded gravel pad where the pile was
    box(g, b.ox, 0.06, b.oz, b.w - 0.8, 0.12, b.d - 0.8, 0x54585c);
    // orange/white construction barriers around the perimeter
    // water-filled site barriers, linked end to end round the lot (one gap
    // per side where the run doesn't divide evenly, as a real crew leaves it)
    const solids = [], hw = b.w / 2 - 0.6, hd = b.d / 2 - 0.6;
    for (let s = 0; s < 4; s++) {
      const horiz = s < 2, sign = s % 2 ? 1 : -1;
      const span = (horiz ? b.w : b.d) - 1.2;
      const nSeg = Math.max(1, Math.floor(span / (BAR_L + 0.08)));
      const run = nSeg * (BAR_L + 0.08);
      const gate = s === 0 && nSeg > 2 ? nSeg >> 1 : -1, cut = -run / 2 + gate * (BAR_L + 0.08);     // the way in: one barrier left out of one side
      for (const [t0, t1] of gate < 0 ? [[-run / 2, run / 2]] : [[-run / 2, cut], [cut + BAR_L + 0.08, run / 2]]) {
        const u = (t0 + t1) / 2, x = horiz ? b.ox + u : b.ox + sign * hw, z = horiz ? b.oz + sign * hd : b.oz + u, L = (t1 - t0) / 2;
        solids.push({ minX: x - (horiz ? L : 0.22), maxX: x + (horiz ? L : 0.22), minZ: z - (horiz ? 0.22 : L), maxZ: z + (horiz ? 0.22 : L), y0: 0, y1: BAR_H });
      }
      for (let i = 0; i < nSeg; i++) {
        if (i === gate) { rng(); rng(); continue; }
        const t = -run / 2 + (i + 0.5) * (BAR_L + 0.08) + (rng() - 0.5) * 0.06;
        const x = horiz ? b.ox + t : b.ox + sign * hw;
        const z = horiz ? b.oz + sign * hd : b.oz + t;
        const m = barrier(g, x, z, horiz, i % 2 ? 0xd9480f : 0xe8e4da);
        m.rotation.y += (rng() - 0.5) * 0.05;
      }
    }
    // what the next trade has had delivered, on the pad, clear of the way in (not when half a city is down at once)
    if (CBZ.propBatch && ledger.size <= RUBBLE_DETAIL_CAP && b.w > 9 && b.d > 9) {
      const L = [], M4 = THREE.Matrix4, put = function (name, o, u, v, turn, hx, hz, h) {
        const x = b.ox + u * (b.w / 2 - 2.6), z = b.oz + v * (b.d / 2 - 2.6); L.push([CBZ.propModel(name, o), new M4().makeRotationY(turn).setPosition(x, 0.12, z)]);
        solids.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: 0, y1: h });
      };
      put("heap", { rx: 1.6, h: 0.9, hex: 0x8f7a52, shovel: 1 }, -0.8, 0.7, 0.4, 0.9, 0.9, 0.7); put("mixer", {}, -0.15, 0.75, 2.6, 0.55, 0.55, 1.4); put("brickStack", { w: 1.1, h: 0.9, d: 1.1, pallet: 1 }, 0.55, 0.8, 0.1, 0.6, 0.6, 1);
      put("brickStack", { w: 1.1, h: 0.9, d: 1.1, pallet: 1, n: 2 }, 0.95, 0.35, 1.5, 0.6, 0.6, 1); put("siteLoo", {}, 1, -0.6, -Math.PI / 2, 0.6, 0.6, 2.4); put("rebar", { l: 5 }, -1, -0.2, Math.PI / 2, 0.45, 2.5, 0.25); put("barrow", {}, -0.5, 0.25, 1.9, 0.4, 0.4, 0.6);
      CBZ.propBatch(g, "site gear", L);
    }
    return { group: g, cols: [], solids: solids };
  }

  /* PHASE 4, THE HELD PAD: the rubble is gone and what is left is the lot an
     owner builds on. Poured concrete over the whole footprint, saw-cut control
     joints on a 3 m module (the same module the build grid snaps to, so a
     foundation or a wall reads as SET on the slab), a darker cure stain at the
     edges. No colliders: it is ground, and the build gate reads live
     colliders, so nothing here may block a piece. */
  let _padMat = null;
  function padMaterial() {
    if (_padMat) return _padMat;
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g2 = c.getContext("2d");
    g2.fillStyle = "#9a9d9f"; g2.fillRect(0, 0, 256, 256);
    // aggregate speckle + trowel mottling (deterministic arithmetic, no rng)
    for (let i = 0; i < 2600; i++) {
      const x = (i * 97) % 256, y = (i * 61 + ((i * 13) % 17)) % 256;
      const v = 128 + ((i * 53) % 60) - 30;
      g2.fillStyle = "rgba(" + v + "," + v + "," + (v + 2) + ",0.22)";
      g2.fillRect(x, y, 1 + (i % 3 === 0 ? 1 : 0), 1);
    }
    for (let i = 0; i < 26; i++) {
      const x = (i * 71) % 256, y = (i * 113) % 256, r = 18 + (i * 7) % 30;
      const gr = g2.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, i % 2 ? "rgba(70,72,74,0.10)" : "rgba(200,200,196,0.08)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g2.fillStyle = gr; g2.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // one saw-cut joint at the tile edge: the tile repeats every 3 m
    g2.fillStyle = "rgba(58,60,62,0.75)"; g2.fillRect(0, 0, 256, 2); g2.fillRect(0, 0, 2, 256);
    g2.fillStyle = "rgba(210,210,206,0.35)"; g2.fillRect(0, 2, 256, 1); g2.fillRect(2, 0, 1, 256);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    _padMat = new THREE.MeshLambertMaterial({ map: t });
    _padMat._shared = true;
    return _padMat;
  }
  function buildPad(rec) {
    const lot = rec.lot, b = boxOf(lot), g = new THREE.Group();
    const W = Math.max(2, b.w + 0.6), Dd = Math.max(2, b.d + 0.6);
    const geo = new THREE.BoxGeometry(W, 0.1, Dd);
    // UVs in metres / 3 so one joint tile == one 3 m build cell on the top face
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + b.ox) / 3, (pos.getZ(i) + b.oz) / 3);
    uv.needsUpdate = true;
    const m = new THREE.Mesh(geo, padMaterial());
    m.position.set(b.ox, 0.075, b.oz);
    m.receiveShadow = true; m.castShadow = false;
    g.add(m);
    // a thin darker curb band where the slab meets the yard, so the pad reads as poured, not painted
    const edge = mat(0x6f7274);
    box(g, b.ox, 0.06, b.oz - Dd / 2, W + 0.2, 0.12, 0.18, edge);
    box(g, b.ox, 0.06, b.oz + Dd / 2, W + 0.2, 0.12, 0.18, edge);
    box(g, b.ox - W / 2, 0.06, b.oz, 0.18, 0.12, Dd, edge);
    box(g, b.ox + W / 2, 0.06, b.oz, 0.18, 0.12, Dd, edge);
    return { group: g, cols: [] };
  }

  /* The building going up again: tube scaffold round all four sides, green net on some of its bays, and inside it the first storey poured
     with the columns of the next standing out of its slab. The scaffold is one to four bays of one size to a piece, so that a street of
     sites is a handful of geometries; from far off, or with half a city down, each piece is its plain form, posts to the ground. */
  function buildScaffold(rec) {
    const lot = rec.lot, b = boxOf(lot), g = new THREE.Group(), BAY = 2.4, LIFT = 2, DEEP = 1.2;
    const lifts = Math.max(1, Math.min(5, Math.floor((Math.min(b.h * 0.75, b.FH * 3.2) - 0.6) / LIFT))), whole = ledger.size <= RUBBLE_DETAIL_CAP;
    if (CBZ.propLOD) for (let s = 0; s < 4; s++) {
      const horiz = s < 2, sign = s % 2 ? 1 : -1, off = (horiz ? b.d : b.w) / 2 - 0.5, turn = horiz ? (sign > 0 ? 0 : Math.PI) : sign * Math.PI / 2;
      let bays = Math.max(1, Math.round(((horiz ? b.w : b.d - 2 * DEEP) - 0.4) / BAY)), t = -bays * BAY / 2;
      for (let k = 0; bays > 0; k++) {
        const n = Math.min(4, bays), u = t + n * BAY / 2, x = horiz ? b.ox + u : b.ox + sign * off, z = horiz ? b.oz + sign * off : b.oz + u; bays -= n; t += n * BAY;
        const o = { bays: n, bay: BAY, lifts: lifts, lift: LIFT, d: DEEP, net: [0x5b36d, 0x36da9][(k + s) & 1] & ((1 << (n * lifts)) - 1), n: (k + s) & 1 };
        if (whole) CBZ.propLOD(g, "scaffold", o, x, 0, z, turn, 90);
        else { const m = new THREE.Mesh(CBZ.propModel("scaffold", Object.assign({ far: 1 }, o)), CBZ.propMaterial()); m.position.set(x, 0, z); m.rotation.y = turn; m.castShadow = m.receiveShadow = true; g.add(m); }
      }
    }
    const cw = b.w - 2.6, cd = b.d - 2.6;
    box(g, b.ox, b.FH * 0.5 - 0.15, b.oz, cw, b.FH - 0.3, cd, 0x4d4f50); box(g, b.ox, b.FH - 0.15, b.oz, cw + 0.3, 0.3, cd + 0.3, 0x5a5c5c);
    if (whole && CBZ.propPool) {
      const at = [], nx = Math.max(1, Math.round(cw / 5)), nz = Math.max(1, Math.round(cd / 5));
      for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) at.push([b.ox + (i / nx - 0.5) * (cw - 0.6), b.FH, b.oz + (k / nz - 0.5) * (cd - 0.6)]);
      CBZ.propPool(g, "columnStub", {}, at, { cast: true });
    }
    const cols = [{ minX: b.ox - cw / 2, maxX: b.ox + cw / 2, minZ: b.oz - cd / 2, maxZ: b.oz + cd / 2, y0: 0, y1: b.FH }];
    return { group: g, cols: [], solids: cols };
  }

  // ---- phase transitions ---------------------------------------------------
  // The rubble phase's pieces live in CBZ.debris under the lot key; the
  // group that stood for them carries that key, so whenever that group goes
  // (snap, exit tween, rebuild, reset) the pile goes with it.
  function cartOff(g) {
    const k = g && g.userData && g.userData.debrisOwner;
    if (k == null || !CBZ.debris) return;
    try { CBZ.debris.clear(k); } catch (e) {}
    // the footprint too (clearNear also lowers the rubble height-field, so the
    // next pile on this lot starts from the ground, not from phantom rubble)
    const L = g.userData.debrisLot;
    if (L && CBZ.debris.clearNear) { try { CBZ.debris.clearNear(L.x, L.z, L.r); } catch (e) {} }
  }
  function clearPhaseProps(rec) {
    if (rec.propGroup) {
      cartOff(rec.propGroup);
      const A = arena();
      if (A && A.root) A.root.remove(rec.propGroup);
      rec.propGroup.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); });
      rec.propGroup = null;
    }
    releasePropCols(rec);
  }
  // colliders only (leave rec.propGroup ALIVE — the animated path keeps the
  // retiring group in the scene for its exit tween while its physics is already
  // gone: a lot that's mid-clear no longer blocks you).
  function releasePropCols(rec) {
    if (rec.propCols && rec.propCols.length) {
      // Same disease, same cure as destroy() (DEMO_FAST_PURGE). A phase group
      // only ever registers 0-2 colliders, so the win per call is small — but
      // this runs on EVERY phase change of EVERY record, i.e. ~4 times per lot
      // over a 328-lot nuke's rebuild arc, each one previously a full 123k
      // indexOf + a 123k memmove. One compaction pass replaces both, and the
      // shape is now identical to destroy()'s so there is one idiom to read.
      // In place (systems/physics.js): a compaction + markCollidersDirty made
      // the next query rebuild the whole ~142k-box grid for 0-2 boxes.
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(rec.propCols);
      else {
        const purge = fastPurge();
        if (purge) purge(CBZ.colliders, new Set(rec.propCols));
        else for (const c of rec.propCols) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
      rec.propCols = [];
    }
  }

  // ========================================================================
  //  TRANSITION FX (CBZ.CONFIG.DEMO_MORPH_V1) — smooth the phase changes.
  //
  //  Technique = ANIMATED OBJECT-TRANSFORM interpolation (the mission's
  //  "dissolve": scale/position tween of the whole phase group), NOT r128
  //  morph targets. That choice is grounded in what this file/engine really do:
  //   • phase boxes render through CBZ.cmat SHARED cached Lambert materials —
  //     flipping material.morphTargets=true (r128 needs the flag) mutates a
  //     material other city meshes share (shader recompile + look bleed); the
  //     reference "one merged geometry per state" also needs morph-enabled mats.
  //   • the FLOATING-GEOMETRY gate asserts support PER MESH
  //     (g.traverse(o=>o.isMesh) → Box3 each). One merged morph mesh = ONE Box3
  //     = the whole footprint = trivially "grounded" → the invariant is gutted
  //     though its code is untouched. Per-box meshes keep it meaningful.
  //   • r128 Box3.expandByObject reads geometry.boundingBox (the BASE position
  //     attribute) and applies matrixWorld — it NEVER applies morph deformation
  //     (no `precise` path in r128). So a morph-grown member is INVISIBLE to that
  //     very invariant, but a scale/position tween IS baked through matrixWorld —
  //     settled states are judged on exactly what renders.
  //   • the three phases have different topology AND box counts (rubble ~16-24
  //     tilted slabs / cleared ~9-17 pad+barriers / scaffold ~40-60 members) —
  //     no honest vertex correspondence to morph across.
  //  Every transform is GROUND-ANCHORED (pivot y=0) so a box BOTTOM never lifts
  //  off the ground mid-grow, and every settled state is reset to identity →
  //  byte-identical to the snap build. The tween is pure local FX: no seeded
  //  draws, nothing networked (world state — ledger/colliders/visibility —
  //  still changes at transition START exactly as before).
  const DUR = 1.2;                 // seconds per phase change (real wall-clock)
  const tweens = [];
  let _paused = false, _lastNow = 0;
  function liveCity() {
    return !!CBZ.CONFIG.DEMO_MORPH_V1 && CBZ.game && CBZ.game.mode === "city" && CBZ.game.state === "playing";
  }
  function ease(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function disposeGroup(g) {
    if (!g) return;
    cartOff(g);
    if (g.parent) g.parent.remove(g);
    g.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); });
  }
  // presence p∈[0,1]: 1 = fully built at rest, 0 = gone. "flat" is the rubble
  // read (sink flat + shrink footprint toward the lot centre); "v" is the plain
  // ground-anchored vertical grow/retract everything else uses.
  function applyPresence(group, mode, p, pivot) {
    const sy = p < 1e-3 ? 1e-3 : p;               // never a zero-scale matrix (NaN normals)
    if (mode === "flat") {
      const s = 0.4 + 0.6 * p;
      group.scale.set(s, sy, s);
      group.position.set(pivot.x * (1 - s), 0, pivot.z * (1 - s));
    } else {
      group.scale.set(1, sy, 1);
      group.position.set(0, 0, 0);
    }
  }
  function applyTween(tw) {
    const e = ease(tw.t);
    if (tw.inGroup) applyPresence(tw.inGroup, tw.inMode, e, tw.pivot);
    if (tw.outGroup) applyPresence(tw.outGroup, tw.outMode, 1 - e, tw.pivot);
  }
  function finalizeTween(tw) {
    if (tw.inGroup) { tw.inGroup.scale.set(1, 1, 1); tw.inGroup.position.set(0, 0, 0); }  // exact identity → settled == snap build
    if (tw.outGroup) disposeGroup(tw.outGroup);
    if (tw.rec && tw.rec._tw === tw) tw.rec._tw = null;
  }
  function finishTweenFor(rec) {                  // settle a rec's in-flight tween NOW (re-entrancy / skip-ahead)
    const tw = rec && rec._tw;
    if (!tw) return;
    const i = tweens.indexOf(tw); if (i >= 0) tweens.splice(i, 1);
    finalizeTween(tw);
  }
  function killAllTweens() {
    for (const tw of tweens) finalizeTween(tw);
    tweens.length = 0; _lastNow = 0;
  }
  // Advance by REAL wall-clock (CBZ.now = performance.now, set each frame in
  // core/loop.js) so a 1.2s tween finishes in 1.2s of real time even when the
  // headless world dt is clamped/slowed — the gate's real-time sleeps settle it.
  // dtOverride lets the check step deterministically.
  function stepTweens(dtOverride) {
    if (!tweens.length) return;
    let dt;
    if (dtOverride != null) dt = dtOverride;
    else {
      if (_paused) return;
      const now = CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : Date.now());
      if (!_lastNow) _lastNow = now;
      dt = (now - _lastNow) / 1000; _lastNow = now;
      dt = dt < 0 ? 0 : dt > 0.25 ? 0.25 : dt;    // spike-cap
    }
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt / tw.dur;
      if (tw.t >= 1) { tw.t = 1; finalizeTween(tw); tweens.splice(i, 1); }
      else applyTween(tw);
    }
  }
  function startTween(o) {
    const outGroup = o.outGroup || null, inGroup = o.inGroup || null;
    if (!outGroup && !inGroup) return;
    const b = o.building;                         // pivot the horizontal scale on the lot centre, not the world origin
    if (!tweens.length) _lastNow = 0;             // fresh clock for a fresh run
    const tw = { rec: o.rec || null, t: 0, dur: DUR, from: o.from, to: o.to,
      inGroup: inGroup, outGroup: outGroup, inMode: "v", outMode: o.outMode || "v",
      pivot: { x: b.ox, z: b.oz } };
    if (tw.rec) tw.rec._tw = tw;
    tweens.push(tw);
    applyTween(tw);                               // stamp the t=0 pose
  }

  // phase-pair choreography (which group animates how) — see the report:
  //   1→2 rubble→cleared : rubble sinks flat + shrinks away, cleared rises
  //   2→3 cleared→scaffold: barriers retract, scaffold frame+core rise
  //   3→rebuilt          : scaffold retracts, revealing the finished building
  //   0→x  (collapse / save-load): SNAP — the explosion FX sells the collapse,
  //        and a load must not animate.
  function setPhase(rec, phase) {
    if (rec.phase === phase) return;
    if (rec.phase === 1) CBZ.ruins.drop(rec.k, liveCity());
    const anim = liveCity() && rec.phase !== 0;
    if (anim) finishTweenFor(rec);                // settle any in-flight tween → propGroup is the current settled group
    const fromPhase = rec.phase;
    const oldGroup = rec.propGroup;
    if (anim) { releasePropCols(rec); rec.propGroup = null; }  // keep oldGroup alive for its exit tween
    else clearPhaseProps(rec);
    rec.phase = phase;
    const A = arena();
    if (!A || !A.root) { if (anim && oldGroup) disposeGroup(oldGroup); return; }
    if (phase === 4 && CBZ.collapse && CBZ.collapse.clearNear) {
      const bb = boxOf(rec.lot);
      try { CBZ.collapse.clearNear(bb.ox, bb.oz, Math.max(bb.w, bb.d) * 0.72); } catch (e) {}
    }
    const built = phase === 1 ? buildRubble(rec) : phase === 2 ? buildCleared(rec) : phase === 3 ? buildScaffold(rec) : phase === 4 ? buildPad(rec) : null;
    if (built) {
      A.root.add(built.group);
      rec.propGroup = built.group;
      rec.propCols = built.cols.concat(built.solids || []);
      if (CBZ.colliderAddMany) CBZ.colliderAddMany(rec.propCols);   // indexed in place
      else {
        for (const c of rec.propCols) CBZ.colliders.push(c);
        if (rec.propCols.length && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    if (anim && (oldGroup || built)) {
      startTween({
        rec: rec, building: boxOf(rec.lot), from: fromPhase, to: phase,
        outGroup: oldGroup, inGroup: built ? built.group : null,
        outMode: fromPhase === 1 ? "flat" : "v",    // rubble is the only pile-shaped phase
      });
    }
  }

  // ========================================================================
  //  SHARED-ARRAY BOOKKEEPING (DEMO_FAST_PURGE / DEMO_LOAD_V1).
  //
  //  Both directions of a teardown touch the three city-sized arrays every
  //  system on the map holds a reference to — CBZ.colliders (123,332 entries
  //  at seed 90210), CBZ.platforms, CBZ.losBlockers — and both used to do it
  //  one member at a time with indexOf. Two spans exist so the O(city) cost is
  //  paid ONCE per event instead of once per member and once per lot:
  //
  //    _dbatch   REMOVAL span. destroy() collects into shared Sets and the
  //              span owner runs one purge per array at the end. Opened by
  //              D.apply() so loading a 328-row save blob costs
  //              O(colliders + members), not O(rows x colliders).
  //    _reSets   RE-SEAT span. rebuild()'s "is this already registered?" test
  //              was `indexOf(...) === -1`; it is now a membership Set built
  //              once. A BULK rebuild (D.reset(), or a whole healed district
  //              draining in one tick) shares one set of Sets across every
  //              record, so the Set construction is paid once too.
  //
  //  Both are plain module state, both are opened and closed synchronously by
  //  the function that owns the span, and both degrade to nothing: with the
  //  flag off — or with structural.js simply not loaded, so CBZ.structuralPurge
  //  is undefined — every caller falls through to its original loop verbatim.
  // ========================================================================
  let _dbatch = null;                 // {cols,plats,los} Sets — open removal span
  let _reSets = null;                 // {cols,plats,los} Sets — open re-seat span
  function reSetsBegin() {
    if (_reSets) return false;        // already inside somebody else's span
    _reSets = {
      cols: new Set(CBZ.colliders || []),
      plats: new Set(CBZ.platforms || []),
      los: new Set(CBZ.losBlockers || []),
    };
    return true;                      // caller owns this span and must end it
  }
  function reSetsEnd(owned) { if (owned) _reSets = null; }
  // Push `v` onto `arr` unless it is already there. Inside a span the answer
  // comes from the Set (O(1)); outside one it is the original indexOf scan.
  // NOTE the deliberate staleness allowance: releasePropCols() removes phase-
  // prop colliders from CBZ.colliders during a bulk rebuild, leaving those
  // objects present-but-gone in `_reSets.cols`. Harmless by construction —
  // nothing ever re-seats a phase-prop collider through this helper, and the
  // ARRAY, never the Set, is the truth.
  function seat(arr, set, v) {
    if (!arr || v == null) return;
    if (set) { if (!set.has(v)) { arr.push(v); set.add(v); } return; }
    if (arr.indexOf(v) === -1) arr.push(v);
  }

  // ---- collapse / rebuild --------------------------------------------------
  // the shell that stands on it goes: out of the picture, out of the collision, out of the way of eyes
  function takeDown(b) {
    // 1) the batched shell: merged copies off, shared-buffer slices zeroed,
    //    and world-space pools (facade-trim window frames/sills, masonry veneer,
    //    interior glow, glass teeth, rooftop billboards) cleared cleanly
    if (CBZ.batchHideGroup) CBZ.batchHideGroup(b.group);
    if (CBZ.hideBuildingWorldPools) CBZ.hideBuildingWorldPools(b);
    b.group.visible = false;
    const purge = fastPurge();
    if (purge) {
      /* ---- FAST PATH (DEMO_FAST_PURGE) --------------------------------------
         Collect EVERY member this building is giving up into three Sets first,
         then compact each shared array exactly once. This is the same code
         structural.js's hideReal() already runs — deliberately, so the two
         teardown paths a nuke alternates between behave identically.
         Inside an open removal span (_dbatch, opened by D.apply for a whole
         save blob) we contribute to the span's Sets and let the SPAN OWNER do
         the compaction, which is what turns a 328-row load from
         O(rows x colliders) into O(colliders + members). */
      const bt = _dbatch;
      const deadCols = bt ? bt.cols : new Set();
      const deadPlats = bt ? bt.plats : new Set();
      const deadLos = bt ? bt.los : new Set();
      // structural.js hideReal() already took this building out (the animated
      // collapse's swap, or finishCollapse's snap one call ago): its lists hold
      // nothing that is still registered, so walking the city's arrays again
      // to remove nothing is skipped.
      if (!b._tornDown) {
      for (const gp of b.windows || []) {
        // a pane broken before the building came down: its teeth and its
        // window's room were standing in the facade that is now gone
        if (gp.shattered) { if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp); continue; }
        gp.shattered = true;
        if (gp.mesh) gp.mesh.visible = false;
        else if (CBZ._paneShow) CBZ._paneShow(gp, false);
        if (gp.col) deadCols.add(gp.col);
      }
      for (const c of b.colliders) deadCols.add(c);
      for (const p of b.platforms || []) deadPlats.add(p);
      for (const m of b.losMeshes || []) deadLos.add(m);
      for (const m of (b.group && b.group._losWalls) || []) deadLos.add(m);
      for (const dr of b.doors || []) {
        dr.demolished = true;
        if (dr.colIn) { deadCols.add(dr.col); dr.colIn = false; }
      }
      }
      if (!bt) {
        // in place: no city-wide grid rebuild (structural.js takeOut)
        if (CBZ.structuralTakeOut) CBZ.structuralTakeOut(deadCols, deadPlats, deadLos);
        else {
          purge(CBZ.colliders, deadCols);
          purge(CBZ.platforms, deadPlats);
          purge(CBZ.losBlockers, deadLos);
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
      }
    } else {
      // ---- LEGACY PATH (flag off, or structural.js not loaded) — verbatim ----
      // 2) glass out of the instanced pools (+ solid panes' meshes/colliders)
      for (const gp of b.windows || []) {
        if (gp.shattered) { if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp); continue; }
        gp.shattered = true;
        if (gp.mesh) gp.mesh.visible = false;
        else if (CBZ._paneShow) CBZ._paneShow(gp, false);
        if (gp.col) { const i = CBZ.colliders.indexOf(gp.col); if (i >= 0) CBZ.colliders.splice(i, 1); }
      }
      // 3) physics + vision: this building no longer blocks anything
      for (const c of b.colliders) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
      for (const p of b.platforms || []) { const i = CBZ.platforms.indexOf(p); if (i >= 0) CBZ.platforms.splice(i, 1); }
      for (const m of b.losMeshes || []) { const i = CBZ.losBlockers.indexOf(m); if (i >= 0) CBZ.losBlockers.splice(i, 1); }
      if (CBZ.losWallsDrop && b.group) CBZ.losWallsDrop(b.group);
      for (const dr of b.doors || []) {
        dr.demolished = true;
        if (dr.colIn) { const i = CBZ.colliders.indexOf(dr.col); if (i >= 0) CBZ.colliders.splice(i, 1); dr.colIn = false; }
      }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }
  function destroy(lot, opts) {
    opts = opts || {};
    if (!CBZ.CONFIG.CITY_DEMOLITION) return false;
    if (!eligible(lot) || ledger.has(keyOf(lot))) return false;
    const b = lot.building;
    if (hasShell(lot)) takeDown(b);
    // 4) the lot's obligations pause while it's a hole in the ground
    lot.demolished = true;
    b._tornDown = true;
    const realB = b.group && b.group.userData && b.group.userData.bld;
    if (realB && realB !== b) realB._tornDown = true;
    if (CBZ.markBuildingDown) {
      CBZ.markBuildingDown(lot, b);
      if (realB && realB !== b) CBZ.markBuildingDown(lot, realB);
    }
    if (CBZ.stairs) CBZ.stairs.setOwnerActive(b, false);   // no AI routes up a building that is rubble
    suspendAir(b);             // the pad/hangar go with the building (see DEMO_LANDMARKS)
    if (b.home) { b.home._demoListed = b.home.listed; b.home.listed = false; }

    const rec = {
      k: keyOf(lot), lot, at: opts.at != null ? opts.at : (CBZ.paceTime ? CBZ.paceTime() : 0),
      phase: 0, propGroup: null, propCols: [], rubbleDetailed: false,
      held: !!(opts.held || lot._plotHold),
    };
    if (rec.held) lot._plotHold = true;
    ledger.set(rec.k, rec);
    setPhase(rec, phaseFor(rec));

    // 5) collapse FX at the moment it happens (skipped for save/net replays)
    if (!opts.quiet) {
      const b = boxOf(lot);
      try {
        if (CBZ.cityScorch) CBZ.cityScorch(b.ox, b.oz, Math.max(b.w, b.d) * 0.55);
        if (CBZ.cityChunk) {
          // chips of THIS building's wall, in its colour
          const wm = rubbleMats(b)[0].material;
          if (CBZ.deviceClass === "phone" && ledger.size > 6) {
            CBZ.cityChunk(b.ox, 1.2, b.oz, { count: 8, force: 9, material: wm });
          } else {
            CBZ.cityChunk(b.ox, 1.2, b.oz, { count: 26, force: 9, material: wm });
            CBZ.cityChunk(b.ox - b.w * 0.3, b.h * 0.4, b.oz, { count: 12, force: 7, material: wm });
            CBZ.cityChunk(b.ox + b.w * 0.3, b.h * 0.4, b.oz, { count: 12, force: 7, material: wm });
          }
        }
        // "boom" is NOT in systems/audio.js's BANK — it silently no-ops with a
        // console warning. The bank has the exact cue this beat wants.
        if (CBZ.sfx) CBZ.sfx("collapse");
      } catch (e) {}
    }
    if (typeof D.onEvent === "function" && !opts.silent) try { D.onEvent({ t: "destroy", x: Math.round(lot.cx), z: Math.round(lot.cz), at: rec.at, h: rec.held ? 1 : undefined }); } catch (e) {}
    return true;
  }

  /* WHERE ITS TOWN IS WHEN ITS DAY COMES. Let go (core/citystream.js freed it):
     the next one built there is whole anyway, the record ends. Put away: it is
     whole to whoever looks from afar (its heap goes, its far form stands
     again: healed), and the house itself is put back when the town is. Both
     used to be put back at once, and a dozen boxes of a house that was not
     there stood on the lot.
       Bare: its parcel was raised while the house was down, and left it out.
     The parcel is raised once more, with it: when nobody is looking, and its
     scaffold stands until then. */
  function townOf(rec) {
    const lot = rec.lot, g = lot && lot.building && lot.building.group, A = arena(), root = A && A.root;
    if (!g || (g.userData && g.userData._cbzFreed)) return lot && lot.job && lot.job.state !== "queued" ? "bare" : "gone";
    if (!root) return "here";
    for (let p = g, n = 0; p && n < 16; p = p.parent, n++) if (p === root) return "here";
    return "away";
  }
  // is there still a ruin to be seen on it (city/metro.js, frontier/far_forms.js ask for the far form)
  D.ruined = function (lot) { const r = lot && ledger.get(keyOf(lot)); return !!r && !r.healed; };
  D.healed = function (lot) { const r = lot && ledger.get(keyOf(lot)); return !!r && !!r.healed; };
  // does nobody see this lot? (rays are cast: the calendar asks about every thirtieth frame, not every one)
  function unwatched(rec) {
    if (!CBZ.unseen) return true;
    if ((rec.askIn = (rec.askIn || 0) - 1) > 0) return false;
    rec.askIn = 24 + (ledger.size > 1 ? Math.abs(Math.round(rec.lot.cx + rec.lot.cz)) % 13 : 0);      // (a whole district is not asked in one frame)
    const b = boxOf(rec.lot);
    return CBZ.unseen({ x: b.ox, z: b.oz, r: Math.hypot(b.w, b.d) / 2, h: b.h });
  }
  function raiseAgain(lot) {
    const j = lot.job; if (!j) return false; if (j.state === "queued") return true;
    if (j.state === "building") { again.add(j); return true; }
    return !!CBZ.streamAgain && CBZ.streamAgain(j);
  }
  D.raise = raiseAgain;
  // (one parcel after the other: a whole town has one birthday)
  let coming = null, comingAt = 0;
  const waits = function (j) { return !!coming && coming !== j && coming.state !== "queued" && (coming.freed | 0) === comingAt; };
  // may a parcel be let go of and raised again now: nobody is in it, or by it, or has it in the picture
  function unseen(j) {
    if (j.state === "parked") return true;
    const r = j.rect, P = CBZ.player && CBZ.player.pos; if (j.state !== "built" || !r || !P) return false;
    if (Math.hypot(Math.max(r.minX - P.x, 0, P.x - r.maxX), Math.max(r.minZ - P.z, 0, P.z - r.maxZ)) < 30) return false;
    // (the whole of it: a wide house whose middle lay beyond the edge of the picture stood there again in one frame)
    return !CBZ.unseen || CBZ.unseen({ x: (r.minX + r.maxX) / 2, y: 0, z: (r.minZ + r.maxZ) / 2, r: Math.hypot(r.maxX - r.minX, r.maxZ - r.minZ) / 2, h: 14 });
  }
  function rebuild(rec, opts) {
    opts = opts || {};
    const lot = rec.lot, b = lot.building;
    // A natural rebuild (ticker at T_REBUILT) reveals the finished building at
    // once via batchShowGroup and lets the scaffold RETRACT into the ground over
    // DUR, uncovering it. Save/net/reset rebuilds (silent/quiet) stay instant.
    const anim = liveCity() && !opts.silent && !opts.quiet;
    if (rec._tw) finishTweenFor(rec);
    let retire = null;
    if (anim && rec.propGroup) { retire = rec.propGroup; releasePropCols(rec); rec.propGroup = null; }
    else clearPhaseProps(rec);
    ledger.delete(rec.k);
    CBZ.ruins.drop(rec.k, false);
    // any piece of the old building still lying on the lot goes before it stands again
    if (CBZ.debris) { try { CBZ.debris.clear(rec.k); } catch (e) {} }
    lot.demolished = false;
    b._tornDown = false;             // its colliders/platforms/LOS are re-seated below
    const realB = b.group && b.group.userData && b.group.userData.bld;
    if (realB && realB !== b) realB._tornDown = false;
    if (CBZ.clearBuildingDown) {
      CBZ.clearBuildingDown(lot, b);
      if (realB && realB !== b) CBZ.clearBuildingDown(lot, realB);
    }
    if (CBZ.stairs) CBZ.stairs.setOwnerActive(b, true);
    restoreAir(b);             // the rebuild calendar gives the pad/hangar back
    // whatever of the cut building still stood goes, and the pooled trim and
    // veneer the cut took over come back with the shell
    if (CBZ.collapse && CBZ.collapse.forget) { try { CBZ.collapse.forget(b); } catch (e) {} }
    if (hasShell(lot)) putBack(b); else raiseAgain(lot);
    if (b.home && b.home._demoListed != null) { b.home.listed = b.home._demoListed; b.home._demoListed = null; }
    if (retire) startTween({ rec: null, building: boxOf(lot), from: 3, to: -1, outGroup: retire, inGroup: null, outMode: "v" });
    if (typeof D.onEvent === "function" && !opts.silent) try { D.onEvent({ t: "rebuild", x: Math.round(lot.cx), z: Math.round(lot.cz) }); } catch (e) {}
  }
  // ... and stands there again
  function putBack(b) {
    if (CBZ.batchShowGroup) CBZ.batchShowGroup(b.group);
    if (CBZ.showBuildingWorldPools) CBZ.showBuildingWorldPools(b);
    b.group.visible = true;
    /* RE-SEAT (DEMO_FAST_PURGE). The mirror of destroy()'s disease: this used
       to answer "already registered?" with `indexOf(...) === -1` per pane, per
       collider, per platform, per LOS mesh — the 52-storey flagship alone is
       2,152 panes x a 123k scan. One membership Set answers all of them in
       O(1); reSetsBegin() builds it, or joins the bulk span an outer caller
       (D.reset, the phase ticker's healed-rows drain) already opened so a
       whole-city heal pays the O(city) construction ONCE rather than per lot.
       Flag off / structural.js absent => `sets` is null and seat() falls back
       to the original indexOf test, verbatim. */
    const fast = !!fastPurge();
    const owned = fast ? reSetsBegin() : false;
    const sets = fast ? _reSets : null;
    try {
      for (const gp of b.windows || []) {
        if (!gp.shattered) continue;
        gp.shattered = false; gp.cracked = false;
        if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp);
        if (gp.mesh) gp.mesh.visible = true;
        else if (CBZ._paneShow) CBZ._paneShow(gp, true);
        if (gp.col) seat(CBZ.colliders, sets && sets.cols, gp.col);
      }
      for (const c of b.colliders) seat(CBZ.colliders, sets && sets.cols, c);
      for (const p of b.platforms || []) seat(CBZ.platforms, sets && sets.plats, p);
      for (const m of b.losMeshes || []) seat(CBZ.losBlockers, sets && sets.los, m);
      for (const dr of b.doors || []) {
        dr.demolished = false;
        dr.open = false; dr.hold = 0; dr.t = 0; dr.pivot.rotation.y = 0;
        if (!dr.colIn) { seat(CBZ.colliders, sets && sets.cols, dr.col); dr.colIn = true; }
      }
    } finally { reSetsEnd(owned); }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }

  // (in Frontier any war of the sixteen will do: src/frontier/town_arms.js)
  function atWar() { const W = CBZ.polwar; if (!W || !W.activeWarFor) return false; if (CBZ.frontier && CBZ.frontier.on && CBZ.frontier.realm && W.allWars) return W.allWars().length > 0; return !!W.activeWarFor("republic"); }
  function phaseFor(rec) {
    const now = CBZ.paceTime ? CBZ.paceTime() : 0;
    // (nobody builds while the country is at war: the lot is cleared and waits behind its fence for the peace)
    if (!rec.held && now - rec.at > T_CLEARED + 0.02 && now - rec.at < T_SCAFFOLD && atWar()) rec.at = now - T_CLEARED - 0.01;
    const el = now - rec.at;
    if (rec.held) return el >= T_HELD_CLEAR ? 4 : 1;
    return el >= T_SCAFFOLD ? 3 : el >= T_CLEARED ? 2 : 1;
  }

  // ========================================================================
  //  STRUCTURAL DAMAGE IS NOT THIS FILE'S. city/structural.js owns the ledger
  //  (fed by the charge law for every blast, through the ordnance bus and
  //  buildings.js blastBuildings) and calls destroy() below when a building
  //  comes down. This file owns the AFTERMATH only: the rubble pile, the
  //  rebuild calendar, the save blob and the net relay. (It used to also wrap
  //  every explosion and keep its own hp Map as a "fallback" ledger; that was
  //  a second accumulator nobody needed — deleted.)
  // ========================================================================

  // ---- ticking: phase advancement (cheap — ledger is tiny, early-out when 0) --
  const _tickRecs = [];
  CBZ.onUpdate(34.5, function (dt) {
    if (CBZ.game && CBZ.game.mode === "city") { stepHeaps(Math.min(0.1, +dt || 0.016)); if (ledger.size || late.length || again.size) relink(+dt || 0.016); }
    if (!CBZ.game || CBZ.game.mode !== "city") {
      /* MODE-EXIT SEAM — the tween leak. rebuild() at the `retire` line starts
         an exit tween for the scaffold, and setPhase() starts one on every
         phase change, but stepTweens() only ever ran BEHIND this early return.
         Leave the city mid-tween (die into the menu, jump to another mode) and
         the retiring group was STRANDED in the arena at whatever partial scale
         it happened to hold — a half-sunk scaffold frozen in the world until
         something called D.reset(). This is the smallest honest fix: the
         mode-exit boundary already exists right here, and the file already
         owns the primitive for settling everything at once. killAllTweens()
         finalises each one exactly as a completed tween would — incoming
         groups snap to identity (the file's own rule: "settled == the snap
         build"), outgoing groups are disposed — so re-entering the city finds
         precisely the state a load would have produced. No flag: this is a
         leak, and leaving it is not a behaviour anyone can want. */
      if (tweens.length) killAllTweens();
      return;
    }
    // Single-player save wiring — the same lazy, idempotent, marker-guarded
    // install idiom, for the same reason (worldstate.js
    // may or may not have mounted yet). Both are a handful of comparisons per
    // frame once installed; see the SP PERSISTENCE block below.
    spWrapSaves();
    spHydrate();
    stepTweens();                    // advance transition FX (a final rebuild's scaffold retracts even after the ledger empties)
    if (!ledger.size) return;
    const now = CBZ.paceTime ? CBZ.paceTime() : 0;
    _tickRecs.length = 0;
    ledger.forEach(function (r) { _tickRecs.push(r); });
    // A whole district heals in ONE tick after a load (or after a day-jump), and
    // each rebuild() otherwise builds its own O(city) membership Set. Count the
    // healed rows first — the ledger is at most a few hundred entries — and open
    // the shared re-seat span only when more than one record will actually use
    // it. A frame of pure phase ticking must not pay an O(colliders) Set build,
    // and this ticker runs every frame for as long as any rubble exists.
    let healed = 0;
    // what the calendar changes (heap, cleared lot, scaffold, the house again) changes only where nobody looks
    for (let i = 0; i < _tickRecs.length; i++) {
      const rec = _tickRecs[i], due = !rec.held && now - rec.at >= T_REBUILT;
      // (healed: from afar it is whole already, and the house itself comes at once with its town, or there is a hole where it was seen)
      const change = due ? !rec.healed : rec.phase !== 0 && phaseFor(rec) !== rec.phase;
      rec.waits = change && !unwatched(rec);
      if (due && !rec.waits) healed++;
    }
    const owned = (healed > 1 && fastPurge()) ? reSetsBegin() : false;
    try {
      for (let i = 0; i < _tickRecs.length; i++) {
        const rec = _tickRecs[i];
        if (rec.waits) continue;
        if (!rec.held && now - rec.at >= T_REBUILT) {
          let w = townOf(rec);
          if (w === "bare") {
            const j = rec.lot.job;
            if (waits(j) || !unseen(j) || !raiseAgain(rec.lot)) { if (!rec.healed) setPhase(rec, phaseFor(rec)); continue; }
            coming = j; comingAt = j.freed | 0; w = "gone";
          }
          if (w === "here") rebuild(rec);
          else if (w === "gone") {
            // (its town is built anew: the house on it is raised whole, and is for sale again if it was)
            clearPhaseProps(rec); CBZ.ruins.drop(rec.k, false); ledger.delete(rec.k);
            const l = rec.lot, b = l && l.building, h = b && b.home; if (l) l.demolished = false;
            if (b && CBZ.clearBuildingDown) CBZ.clearBuildingDown(l, b);
            if (h && h._demoListed != null) { h.listed = h._demoListed; h._demoListed = null; }
          }
          else if (!rec.healed) { rec.healed = true; clearPhaseProps(rec); CBZ.ruins.drop(rec.k, false); }
        }
        else setPhase(rec, phaseFor(rec));
      }
    } finally { reSetsEnd(owned); }
  });

  // ---- public surface --------------------------------------------------------
  D.destroy = function (lot, opts) { return destroy(lot, opts); };
  D.has = function (lot) { return ledger.has(keyOf(lot)); };
  D.count = function () { return ledger.size; };
  D.rubbleBudget = function () {
    let detailed = 0, light = 0;
    ledger.forEach(function (r) {
      if (r.phase !== 1) return;
      if (r.rubbleDetailed) detailed++; else light++;
    });
    return { detailed: detailed, light: light, detailCap: RUBBLE_DETAIL_CAP };
  };
  // how hurt is it — read from the one ledger (city/structural.js)
  D.hp = function (lot) { const st = lot && lot.building && CBZ.structure ? CBZ.structure.state(lot) : null; return st ? { cur: st.dmg, max: st.cap } : null; };
  D.list = function () { return Array.from(ledger.values()).map((r) => ({ k: r.k, at: r.at, phase: r.phase })); };
  // tooling accessor (tools/demolition-check.mjs floating-geometry invariant)
  D.propGroup = function (lot) { const rec = ledger.get(keyOf(lot)); return rec ? rec.propGroup : null; };
  // save / late-join snapshot (netpersist worldBlob.demo — see fracture's twin)
  D.serialize = function () {
    return { v: 1, list: Array.from(ledger.values()).map((r) => {
      const row = { x: Math.round(r.lot.cx), z: Math.round(r.lot.cz), at: +r.at.toFixed(3) };
      if (r.held) row.h = 1;                 // an owner's pad: never healed by the calendar
      return row;
    }) };
  };
  D.expired = function (row) {
    return !row.h && row.at != null && (CBZ.paceTime ? CBZ.paceTime() : 0) - row.at >= T_REBUILT;
  };
  D.applyOne = function (row, lot) {
    if (!row || D.expired(row)) return false;
    if (lot) {
      if (keyOf(lot) !== Math.round(row.x) + "," + Math.round(row.z)) return false;
    } else {
      // Older saves use a small tolerance around the original address.
      let bd = 3;
      for (const l of allLots()) {
        if (!raising(l) && !eligible(l)) continue;
        const d = Math.hypot(l.cx - row.x, l.cz - row.z);
        if (d <= bd) { bd = d; lot = l; }
      }
      if (raising(lot)) { late.push({ row: row, lot: lot }); return true; }      // (half up at this moment: as soon as it stands)
    }
    return !!lot && destroy(lot, { quiet: true, silent: true, at: row.at, held: !!row.h });
  };
  /* THE HOLD (city/plots.js). hold(lot, true) marks a lot's teardown as the
     owner's: a record that already exists stops its calendar and settles to
     the pad; a lot that is still standing is stamped so the NEXT destroy()
     (the contractor's collapse) opens held. hold(lot, false) hands the parcel
     back to the city: the pad becomes the barriered cleared lot and the normal
     rebuild arc resumes from there. */
  D.hold = function (lot, on) {
    if (!lot) return false;
    const rec = ledger.get(keyOf(lot));
    if (on) {
      lot._plotHold = true;
      if (rec && !rec.held) { rec.held = true; setPhase(rec, phaseFor(rec)); }
      return true;
    }
    lot._plotHold = false;
    if (rec && rec.held) {
      rec.held = false;
      const now = CBZ.paceTime ? CBZ.paceTime() : 0;
      rec.at = now - T_CLEARED;
      setPhase(rec, phaseFor(rec));
    }
    return true;
  };
  D.held = function (lot) { const rec = lot && ledger.get(keyOf(lot)); return !!(rec && rec.held); };
  D.phaseOf = function (lot) { const rec = lot && ledger.get(keyOf(lot)); return rec ? rec.phase : 0; };
  /* THE LOAD PATH (DEMO_LOAD_V1). This ran a full destroy() per row,
     synchronously, inside net/netpersist.js's applyWorld: measured 2,063 ms
     for a 328-row blob, because every row paid its own indexOf storm against
     the 123,332-entry collider array. Batching the REMOVALS turns the whole
     blob into O(colliders + members): each destroy() contributes to the shared
     Sets (see the _dbatch span above) and the compaction runs once, here, at
     the end.
     Per-row isolation is preserved EXACTLY — the try/catch is still per row, so
     one unresolvable address still cannot kill the rest of the load — and the
     outer try/finally guarantees the span closes and the arrays are compacted
     even if the loop itself throws. With the flag off, or DEMO_FAST_PURGE off,
     or structural.js not loaded, this is the original loop, verbatim. */
  D.apply = function (blob) {
    if (!blob || blob.v !== 1 || !Array.isArray(blob.list)) return;
    const purge = CBZ.CONFIG.DEMO_LOAD_V1 ? fastPurge() : null;
    if (!purge || _dbatch) {                       // legacy path, or already inside a span
      for (const row of blob.list) try { D.applyOne(row); } catch (e) {}
      return;
    }
    _dbatch = { cols: new Set(), plats: new Set(), los: new Set() };
    try {
      for (const row of blob.list) try { D.applyOne(row); } catch (e) {}
    } finally {
      const bt = _dbatch; _dbatch = null;
      // Phase-prop colliders pushed by each row's setPhase() are NOT in these
      // Sets, so the single compaction below keeps every one of them.
      purge(CBZ.colliders, bt.cols);
      purge(CBZ.platforms, bt.plats);
      purge(CBZ.losBlockers, bt.los);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  };
  // net-relay surface (networld): a guest applies the host's rebuild event by
  // address; the host applies a guest's forwarded blast without re-running FX.
  D.rebuildAt = function (row) {
    if (!row) return false;
    const rec = ledger.get(Math.round(row.x) + "," + Math.round(row.z));
    if (!rec) return false;
    // A remote rebuild can precede the return of the town. Let the normal
    // calendar re-seat parked colliders only once the house is present.
    const w = townOf(rec);
    if (w !== "here") {
      rec.held = false;
      rec.at = (CBZ.paceTime ? CBZ.paceTime() : 0) - T_REBUILT - 0.01;
      if (w === "bare") return true;      // (its parcel stands here without it: the calendar has it raised when nobody is looking)
      rec.healed = true;
      clearPhaseProps(rec);
      CBZ.ruins.drop(rec.k, false);
      return true;
    }
    rebuild(rec, { silent: true });
    return true;
  };
  // nothing of it is left and nothing comes back: its ground is somebody's to build on again (city/homes.js)
  D.forget = function (lot) {
    const rec = lot && ledger.get(keyOf(lot)); if (!rec) return false;
    finishTweenFor(rec); clearPhaseProps(rec); if (rec.phase === 1) CBZ.ruins.drop(rec.k, liveCity());
    ledger.delete(rec.k); lot._plotHold = false;
    return true;
  };
  // full restore for a new run (called from cityGlassReset)
  D.reset = function () {
    killAllTweens();
    // One shared re-seat span for the whole ledger: a post-nuke reset re-seats
    // 328 buildings at once, and without this each of them rebuilt its own
    // membership Set over the 123k collider array.
    const recs = Array.from(ledger.values());
    const owned = (recs.length > 1 && fastPurge()) ? reSetsBegin() : false;
    try { for (const rec of recs) rebuild(rec, { silent: true }); }
    finally { reSetsEnd(owned); }
  };

  /* ========================================================================
     SP PERSISTENCE (DEMO_LOAD_V1) — "it must stay loadable".

     D.serialize() had exactly ONE caller in the whole repo: net/netpersist.js's
     worldBlob (its line 137, the MULTIPLAYER HOST path). Single-player saves
     carried no demolition at all, so a player could level the skyline, watch
     the autosave tick, reload — and find the city pristine. The consequence
     with an end date, which is this file's entire thesis (see the
     DEMO_LANDMARKS block up top), evaporated on reload.

     WHAT THE SP LEDGER ACTUALLY OFFERS, having read city/worldstate.js:
     • There is NO existing world-DAMAGE seam to ride. city/fracture.js is in
       the same position this file was — `cityFracture.serialize` is likewise
       called only from netpersist.js:136 — so "ride where fracture reapplies"
       does not exist in single-player. Nothing to copy, nothing to share.
     • There IS a clean, established SECTION pattern, and a structurally
       identical consumer already using it: city/construction.js:1106-1134
       stamps `led.wall` through lazy idempotent wraps of cityWorldCommit /
       cityWorldCollect, then hydrates once per ledger identity off a tick.
       worldstate.js's own comments call this the "stamp before commit"
       pattern. That is what is used below, unchanged in shape.
     • Version safety is BY CONSTRUCTION and needs no new guard: worldstate's
       load() admits only `version === 2`, and a v2 save written before this
       change simply has no `demo` key, which reads as undefined and skips.
       That is exactly how `cashStore`, `identities` and `cityContacts` were
       each added to this record after the fact.

     THE ONE REAL BLOCKER, AND ITS FIX: the SP ledger does NOT persist the
     calendar. CBZ.dayCount/dayPhase ride only the MP world blob
     (netpersist.js:140-141). Our rows are stamped in ABSOLUTE CBZ.paceTime()
     units, so a `at: 12.4` from a save made on day 12 is meaningless against a
     fresh-boot clock sitting at ~0 — phaseFor() would read el = -12 and freeze
     every pile at phase 1 for twelve in-game days before the arc even started.
     So the section stores the clock reading it was TAKEN at (`now`) and
     hydrate REBASES: age = savedNow - row.at is preserved exactly, and the
     rebuild calendar resumes from where it actually stood. No change to
     daynight.js, no change to the wire format netpersist already sends
     (D.serialize() is untouched; `now` is added by the stamp, and D.apply
     ignores keys it does not know).
  ======================================================================== */
  function spLedger() { const g = CBZ.game; return (g && g.cityWorld && typeof g.cityWorld === "object") ? g.cityWorld : null; }
  let _spHydrated = null;                      // the ledger object we have already adopted
  function spStamp() {
    if (!CBZ.CONFIG.DEMO_LOAD_V1) return;
    // MULTIPLAYER keeps its existing, host-authoritative path: worldBlob.demo.
    // Stamping the same state into the CHARACTER ledger too would give a guest
    // a second, stale copy of world truth it has no authority over.
    if (CBZ.net && CBZ.net.active) return;
    const led = spLedger();
    if (!led) return;
    // NEVER overwrite a blob we have not adopted yet. worldstate.js autosaves
    // every 5 s; without this, a reload's first autosave would fire while the
    // ledger is still empty (the run reset re-glazes the city) and erase the
    // very rows we are about to hydrate from.
    if (_spHydrated !== led) return;
    if (!ledger.size) { if (led.demo) led.demo = null; return; }   // a fully healed city stops carrying rows
    const blob = D.serialize();
    blob.now = +(CBZ.paceTime ? CBZ.paceTime() : 0).toFixed(3);      // the clock these `at`s are relative to
    led.demo = blob;
  }
  let _spWrapped = false;
  function spWrapSaves() {
    if (_spWrapped) return;
    const c = CBZ.cityWorldCommit;
    if (typeof c !== "function") return;       // worldstate.js not up yet — retry next tick
    _spWrapped = true;
    if (!c._demoSaveWrap) {
      const w = function () { try { spStamp(); } catch (e) {} return c.apply(this, arguments); };
      w._demoSaveWrap = true; CBZ.cityWorldCommit = w;
    }
    const cc = CBZ.cityWorldCollect;
    if (typeof cc === "function" && !cc._demoSaveWrap) {
      const w2 = function () { try { spStamp(); } catch (e) {} return cc.apply(this, arguments); };
      w2._demoSaveWrap = true; CBZ.cityWorldCollect = w2;
    }
  }
  function spHydrate() {
    if (!CBZ.CONFIG.DEMO_LOAD_V1 || !CBZ.CONFIG.CITY_DEMOLITION) return;
    const led = spLedger();
    if (!led || led === _spHydrated) return;
    // AFTER THE CITY IS BUILT, AND AFTER THE RUN RESET HAS FINISHED.
    // systems/state.js runs `resetGame(); setState("playing")` in that order,
    // and city/mode.js's reset() calls cityGlassReset() -> D.reset(), which
    // rebuilds every record it can see. Waiting for state === "playing" puts
    // us strictly after that teardown, so nothing we admit is undone.
    const A = arena();
    if (!A || !A.lots || !A.lots.length) return;
    if (!CBZ.game || CBZ.game.state !== "playing") return;
    _spHydrated = led;                          // claim it either way — one attempt per ledger
    // MP takes the netpersist worldBlob path; never self-apply a char blob.
    if (CBZ.net && CBZ.net.active) return;
    const blob = led.demo;
    if (!blob || blob.v !== 1 || !Array.isArray(blob.list) || !blob.list.length) return;
    const now = CBZ.paceTime ? CBZ.paceTime() : 0;
    const base = (typeof blob.now === "number" && isFinite(blob.now)) ? blob.now : null;
    // REBASE (see the block comment): preserve each row's AGE, not its absolute
    // timestamp, because the SP ledger carries no clock. Without `blob.now` —
    // a section written by an older build of this file — fall through to the
    // raw rows rather than inventing an age.
    const rows = base == null ? blob.list : blob.list.map(function (r) {
      return { x: r.x, z: r.z, at: now - Math.max(0, base - r.at), h: r.h };
    });
    try { D.apply({ v: 1, list: rows }); } catch (e) {}
  }
  /* NOT re-hydrated on a fresh run inside the same page session: the identity
     check above fires once per g.cityWorld object, and starting a new life
     runs the whole mode.js reset block (gangs, families, real estate, glass —
     line 580-610 there) whose declared job is to hand you a clean city. A page
     RELOAD always mints a new ledger object out of load(), which is the case
     the owner's "must stay loadable" actually names. */

  // ---- transition tooling (tools/demolition-check.mjs interpolation assert) ---
  // Prove a phase change actually INTERPOLATES rather than snaps, deterministically
  // and independent of headless frame timing: pause the auto-stepper, force the
  // next phase, step the tween by an explicit dt, and read the live scale.
  D._tweenState = function (lot) {
    const rec = ledger.get(keyOf(lot));
    const tw = rec && rec._tw;
    if (!tw) return { active: false };
    return {
      active: true, from: tw.from, to: tw.to, t: +tw.t.toFixed(4),
      inScaleY: tw.inGroup ? +tw.inGroup.scale.y.toFixed(4) : null,
      outScaleY: tw.outGroup ? +tw.outGroup.scale.y.toFixed(4) : null,
    };
  };
  D._tweenCount = function () { return tweens.length; };
  D._tweenPause = function (v) { _paused = !!v; _lastNow = 0; };
  D._tweenStep = function (dt) { stepTweens(dt == null ? 0 : dt); return tweens.length; };
  D._forcePhase = function (lot, phase) { const rec = ledger.get(keyOf(lot)); if (rec) setPhase(rec, phase); return rec ? rec.phase : -1; };
})();
