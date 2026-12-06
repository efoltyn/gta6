/* ============================================================
   world/airbase.js — MILITARY AIRFRAMES FOR PAGES THAT DO NOT LOAD THE CITY.

   `CBZ.airbase.bomber()`, `.fighter()`, `.heli()`, `.tank()`, `.truck()`,
   `.cargo()`: a machine as a THREE.Group at the origin, nose down -Z, +Y up,
   so `group.rotation.y = heading` aims it. Each asks the engine's own model
   first (city/strategic.js's B-2, city/island_military.js's CBZ.milModels)
   and only the bomber and the fighter fall back to a primitive (a planform
   extruded to thickness) when those files are not loaded. `usingReal()`
   says which you got; `group.userData.airframe` carries {kind, span,
   length, name}. core/studio.js hands these out as models; the battle
   pages and bomb-survivor load the pack for them.

   THE BASE IS GONE. This file also used to build a whole portable air base
   (a slab with world/basekit.js's plan raised on it, aircraft on its
   stands). No page, mode or tool ever called it, and when the second wave
   moved the hangar and shed fit-out out of the shared planner into Fort
   Brandt's own file, that base's sheds were left empty. Fort Brandt
   (city/island_military.js) is the one base in the game; the builder was
   deleted rather than kept as a second, emptier copy of it.

   Flag: AIRBASE_V1 (master).
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE) return;

  CBZ.CONFIG = CBZ.CONFIG || {};
  const C = CBZ.CONFIG;
  if (C.AIRBASE_V1 == null) C.AIRBASE_V1 = true;
  if (C.AIRBASE_V1 === false) return;

  function cm(hex, o) { return CBZ.cmat ? CBZ.cmat(hex, o) : new THREE.MeshLambertMaterial({ color: hex }); }
  function bg(w, h, d) { return CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d); }
  function collide(b) { return (CBZ.micro && CBZ.micro.addCollider) ? CBZ.micro.addCollider(b) : b; }

  /* ---- WHEELS ON CONCRETE: MEASURE, DON'T TRUST A HAND-PASSED DROP ------
     Where a parked machine's undercarriage is depends on who modelled it,
     and every scheme that answers that from a number carried alongside the
     model eventually meets a model whose number is missing, stale or — the
     bug this replaces — a legitimate ZERO that a `||` default swallowed.
     The geometry always knows: the lowest point of a parked aeroplane IS
     its wheels. So ask the bounding box, once, at placement time. Right for
     the primitives, right for the shipped gang-city models, and right for
     whatever model gets pointed at this file next with no call site edited. */
  const _bb = new THREE.Box3();
  function boxOf(g) { return _bb.setFromObject(g); }

  const M = {
    concrete: 0x9a978d, runway: 0x33363a, paint: 0xe4e0d2, tarmac: 0x4a4d52,
    olive: 0x4a5238, oliveD: 0x39402e, steel: 0x5c626a, steelD: 0x3d424a,
    grey: 0x6d737b, greyD: 0x474c53, glass: 0x2a3b4d, tire: 0x14161a,
    fence: 0x8f959b, warn: 0xd4a017, red: 0xb43a32, sand: 0xb6a373,
    jet: 0x7a838d, jetD: 0x5b636c, stealth: 0x3a3f45, stealthD: 0x2b2f34,
  };

  // ---------------------------------------------------------------- SHAPES
  // Build a THREE.Shape from a flat list [x0,y0, x1,y1, …] and extrude it to
  // `thick`, then lay it flat: shape +y becomes world −z (nose forward) and
  // the extrusion becomes world +y (thickness). One helper, both airframes.
  function planform(pts, thick) {
    const s = new THREE.Shape();
    s.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 2 });
    g.rotateX(-Math.PI / 2);          // (x,y,z) → (x, z, −y)
    g.translate(0, -thick / 2, 0);    // centre the thickness on y=0
    return g;
  }

  const airbase = (CBZ.airbase = CBZ.airbase || {});

  /* ======================================================================
     REAL HARDWARE FIRST. THE PRIMITIVES ARE THE FALLBACK.

     The engine already owns this hardware and owns it far better than this
     file ever will: `city/strategic.js` lofts the actual B-2 (aerofoil
     thickness law, the double-W trailing edge falling out of the planform,
     a windscreen cut from the hull itself) and `city/island_military.js`
     builds the fighter, the heavy bomber, the transport, the helicopter,
     the tank and the truck. Both were unreachable from a standalone page
     because they were welded to the archipelago — so both now publish
     their model factories (CBZ.strategicModels / CBZ.milModels) and this
     file ASKS FOR THEM BEFORE IT BUILDS ANYTHING.

     The primitives below are not the plan. They are what a page falls back
     to when those files are not loaded, so a slice that wants a runway and
     two shapes on it does not have to pull in 220 kB of city to get one.
     Load the city files and every airframe on the field upgrades in place,
     with no call site changed. `airbase.usingReal()` reports which you got.

     TWO CONVENTIONS TO RECONCILE, both handled in adopt():
       • gang-city models point their nose down +Z; every airframe this file
         hands out points −Z (so `group.rotation.y = heading` just works).
       • some factories return {group, footW, footL, height}, some return a
         bare Group. The adopter takes either.
  ====================================================================== */
  function adopt(made, meta) {
    const raw = (made && made.isObject3D) ? made : (made && made.group);
    if (!raw) return null;
    const g = new THREE.Group();
    raw.rotation.y = Math.PI;                 // nose +Z → nose −Z
    g.add(raw);
    // These models are authored standing on their own wheels at y ≈ 0, so
    // this used to be a flat `= 0`. That literal zero is what floated the
    // whole field: every placement read it as `userData.gearDrop || 3.2`,
    // and a legitimate zero is falsy, so each real airframe took the
    // PRIMITIVE's fallback drop and parked three metres in the air.
    // Publish the MEASURED offset instead — same sign convention as
    // addGear() (how far the lowest point hangs BELOW the group origin, so
    // a model standing proud of its own origin reports a negative), which
    // also stops the field lying about heli skids that sit at +0.145.
    g.userData.gearDrop = -boxOf(g).min.y;
    g.userData.airframe = meta || {};
    g.userData.real = true;
    if (made && made.footW != null) {
      g.userData.footprint = { w: made.footW, l: made.footL, h: made.height };
    }
    return g;
  }
  function realModel(path, meta) {
    const parts = path.split(".");
    const ns = CBZ[parts[0]];
    const fn = ns && ns[parts[1]];
    if (typeof fn !== "function") return null;
    try { return adopt(fn(), meta); }
    catch (e) { console.warn("[airbase] " + path + " present but failed; using primitives", e); return null; }
  }
  airbase.usingReal = function () {
    return {
      b2: !!(CBZ.strategicModels && CBZ.strategicModels.b2),
      mil: !!CBZ.milModels,
      models: CBZ.milModels ? Object.keys(CBZ.milModels) : [],
    };
  };

  // THE FLYING WING. Half the outline is authored; the mirror is generated,
  // so the aeroplane cannot come out asymmetric by a typo.
  airbase.bomber = function (opts) {
    opts = opts || {};
    if (opts.primitive !== true) {
      // the REAL B-2 first; then the base's own heavy bomber; then ours
      const real = realModel("strategicModels.b2", { kind: "bomber", span: 52.4, length: 21, name: "B-2 SPIRIT" }) ||
        realModel("milModels.bomber", { kind: "bomber", span: 48, length: 40, name: "HEAVY BOMBER" });
      if (real) return real;
    }
    const g = new THREE.Group();
    const SPAN = opts.span || 52.4, LEN = opts.length || 21;
    const hx = SPAN / 2, hz = LEN / 2;

    // half planform, nose at +y, trailing edge at −y (shape space)
    const half = [
      0, hz,                       // nose
      hx, -hz * 0.61,              // leading edge, 33° sweep to the tip
      hx * 0.80, -hz,              // sawtooth: aft point
      hx * 0.61, -hz * 0.66,       // sawtooth: forward notch
      hx * 0.40, -hz,              // sawtooth: aft point
      hx * 0.21, -hz * 0.66,       // sawtooth: forward notch
      0, -hz,                      // centreline trailing edge
    ];
    const pts = half.slice();
    for (let i = half.length - 4; i >= 0; i -= 2) { pts.push(-half[i], half[i + 1]); }

    const wing = new THREE.Mesh(planform(pts, 1.5), cm(M.stealth));
    wing.castShadow = true; wing.receiveShadow = true;
    g.add(wing);

    // centre body — the wing is thickest on the centreline and that bulge is
    // the crew compartment and the bomb bay
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), cm(M.stealthD));
    body.scale.set(5.2, 2.1, 9.5);
    body.position.set(0, 0.5, -1);
    body.castShadow = true;
    g.add(body);

    // cockpit glass, set into the leading centre section
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshLambertMaterial({
      color: M.glass, emissive: 0x0e1a26, emissiveIntensity: 0.7,
    }));
    glass.scale.set(2.1, 1.15, 3.0);
    glass.position.set(0, 1.5, -hz * 0.42);
    g.add(glass);

    // engine humps: the engines are INSIDE the wing — that is the airframe's
    // whole argument — so what shows is the intake shoulder, not a nacelle
    for (let s = -1; s <= 1; s += 2) {
      const hump = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cm(M.stealthD));
      hump.scale.set(3.0, 1.15, 5.0);
      hump.position.set(s * 7.2, 0.9, -1.5);
      g.add(hump);
      const intake = new THREE.Mesh(bg(4.4, 0.9, 2.0), cm(0x14171a));
      intake.position.set(s * 7.2, 1.1, -4.6);
      g.add(intake);
      const exhaust = new THREE.Mesh(bg(5.2, 0.5, 1.4), cm(0x101214));
      exhaust.position.set(s * 7.4, 0.55, 3.4);
      g.add(exhaust);
    }

    // bomb bay doors on the belly — the reason this aeroplane is here
    const bay = new THREE.Mesh(bg(4.6, 0.3, 9.0), cm(0x22262b));
    bay.position.set(0, -0.85, 0.5);
    g.add(bay);

    if (opts.gear !== false) addGear(g, [[0, -hz * 0.5], [-6.5, hz * 0.18], [6.5, hz * 0.18]], 2.6);
    g.userData.airframe = { kind: "bomber", span: SPAN, length: LEN, name: opts.name || "STEALTH BOMBER" };
    return g;
  };

  airbase.fighter = function (opts) {
    opts = opts || {};
    if (opts.primitive !== true) {
      const real = realModel("milModels.jet", { kind: "fighter", span: 9, length: 12.5, name: opts.name || "FIGHTER" });
      if (real) return real;
    }
    const g = new THREE.Group();
    const SPAN = opts.span || 11.6, LEN = opts.length || 17;
    const hx = SPAN / 2, hz = LEN / 2;
    const skin = cm(opts.color != null ? opts.color : M.jet);

    // delta planform: sharp nose, straight leading edge, clipped tips
    const half = [
      0, hz,
      hx * 0.30, hz * 0.10,
      hx, -hz * 0.52,
      hx, -hz * 0.72,
      hx * 0.24, -hz * 0.72,
      0, -hz * 0.86,
    ];
    const pts = half.slice();
    for (let i = half.length - 4; i >= 0; i -= 2) pts.push(-half[i], half[i + 1]);
    const wing = new THREE.Mesh(planform(pts, 0.55), skin);
    wing.castShadow = true;
    g.add(wing);

    // fuselage: a tapered spine sitting on the delta
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, LEN * 0.86, 8), skin);
    fus.rotation.x = Math.PI / 2;
    fus.position.set(0, 0.7, -hz * 0.06);
    fus.castShadow = true;
    g.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.4, 8), skin);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.7, -hz * 0.86);
    g.add(nose);

    // bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshLambertMaterial({
      color: M.glass, emissive: 0x122334, emissiveIntensity: 0.8,
    }));
    canopy.scale.set(0.95, 0.8, 2.4);
    canopy.position.set(0, 1.5, -hz * 0.30);
    g.add(canopy);

    // twin canted stabilators + ventral fins — the fighter read at distance
    for (let s = -1; s <= 1; s += 2) {
      const tail = new THREE.Mesh(bg(0.35, 3.6, 3.2), cm(M.jetD));
      tail.position.set(s * 1.9, 2.1, hz * 0.62);
      tail.rotation.z = s * 0.34;
      tail.castShadow = true;
      g.add(tail);
      const rail = new THREE.Mesh(bg(0.4, 0.4, 2.6), cm(M.greyD));
      rail.position.set(s * (hx - 0.5), 0.1, -hz * 0.30);
      g.add(rail);
      const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.0, 6), cm(0xd8d3c6));
      msl.rotation.x = Math.PI / 2;
      msl.position.set(s * (hx - 0.5), -0.25, -hz * 0.34);
      g.add(msl);
    }
    // exhaust cans
    for (let s = -1; s <= 1; s += 2) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 1.6, 8), cm(0x22262b));
      can.rotation.x = Math.PI / 2;
      can.position.set(s * 0.85, 0.7, hz * 0.80);
      g.add(can);
    }

    if (opts.gear !== false) addGear(g, [[0, -hz * 0.52], [-2.6, hz * 0.12], [2.6, hz * 0.12]], 1.5);
    g.userData.airframe = { kind: "fighter", span: SPAN, length: LEN, name: opts.name || "FIGHTER" };
    return g;
  };

  /* ---- THE REST OF THE MOTOR POOL. No primitive fallback, and that is the
     honest answer: this file never modelled a helicopter, a tank, a truck or
     a transport, so it returns null rather than inventing a fifth one. A
     caller checks the result and simply places nothing — which is exactly
     what a base without city/island_military.js loaded should look like. */
  airbase.heli = function (o) { return realModel("milModels.heli", { kind: "heli", name: (o && o.name) || "HELICOPTER" }); };
  airbase.tank = function (o) { return realModel("milModels.tank", { kind: "tank", name: (o && o.name) || "TANK" }); };
  airbase.truck = function (o) { return realModel("milModels.truck", { kind: "truck", name: (o && o.name) || "TRUCK" }); };
  airbase.cargo = function (o) { return realModel("milModels.cargo", { kind: "cargo", name: (o && o.name) || "TRANSPORT" }); };

  // shared undercarriage: strut + wheel at each [x,z], group sits wheels-down
  function addGear(g, legs, drop) {
    const strutM = cm(M.steelD), tireM = cm(M.tire);
    for (let i = 0; i < legs.length; i++) {
      const x = legs[i][0], z = legs[i][1];
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, drop, 6), strutM);
      strut.position.set(x, -drop / 2, z);
      g.add(strut);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 10), tireM);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -drop, z);
      g.add(wheel);
    }
    g.userData.gearDrop = drop + 0.62;
  }
})();
