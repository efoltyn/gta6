/* ============================================================
   city/playercars.js - promoted player-car visuals.

   Ambient traffic stays on the tiny city/vehicles.js box rig. Only the car
   currently controlled by the player gets one richer child visual. This keeps
   traffic simulation and draw cost independent from garage variety.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  /* Where src/ is, derived from this file's own URL (the idiom core/studio.js
     uses) so a page in games/ and a page at the repo root both resolve the
     vendored Draco decoder correctly. Captured at LOAD — document.currentScript
     is null by the time preloadFerrari() runs. */
  const SRC_ROOT = (function () {
    const u = (document.currentScript && document.currentScript.src) || "";
    const cut = u.indexOf("city/playercars.js");
    return cut >= 0 ? u.slice(0, cut) : "src/";
  })();
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  /* CAR_CABIN_V2 — every drivable body style gets ONE real cabin: a sealed
     interior tub (floor pan, door cards, firewall, rear bulkhead, headliner)
     dressed with seats, a console, a dash and a wheel you can read through the
     glass, plus the anchors a seated body and a first-person eye need. OFF →
     the pre-V2 dressing (a seat deck and four slabs on the road cars, NOTHING
     on the SUV, van and cybertruck) and no seat/eye anchors, which is the
     one-line revert. See dressCabin() below for the why. */
  if (CFG.CAR_CABIN_V2 == null) CFG.CAR_CABIN_V2 = true;

  /* ============================================================
     FREIGHT YOU CAN WALK INTO — SEMI_TRUCK_V1 / VAN_HOLD_V1
     ============================================================
     OWNER, verbatim: "a semi truck with a cargo back that you can press on
     ipad or interact with E on desktop to open the back of the truck — and
     like elevators it is a space that can be filled by things. say you rob a
     bank: you bring a van and open the back of it, or bring a truck and open
     the back, and put the money in it... and drive to your warehouse."

     Both flags author ART AND A DECLARATION, nothing else. The room, the door
     arc, the verb, the touch pill, the latch and the audit line all come from
     city/vehicle_hold.js, which was written aircraft-first and says in its own
     adoption contract that a truck adopts "with exactly this and nothing else".
     This file's whole contribution is a `root.userData.holdSpec` — plain
     JSON-safe numbers plus the NAME of the hinged door node — and vehicles.js
     hands it to CBZ.vehicleHold when the record is built. No consumer here
     knows what a moving platform is.

     SEMI_TRUCK_V1 off  → makeSemi is never dispatched and the fleet placer
                          finds no builder, so no semi exists. One line.
     VAN_HOLD_V1  off   → makeVan draws the solid cargo box it always drew and
                          publishes no holdSpec, so the van is byte-identical
                          to the shipped one (the silhouette is identical
                          EITHER way — the shell's outer faces sit exactly
                          where the slab's did; only the inside changes).

     WHY THE SEMI IS RIGID, AND WHY THAT IS THE HONEST CALL. A real tractor and
     trailer articulate about a kingpin. This engine's car sim is a single-body
     bicycle model: ONE `heading`, ONE `pos`, ONE OBB half-extent pair derived
     from `vehicleDims` (vehicles.js collisionSupport), and ONE moving-platform
     rig per hold anchored to ONE group. An articulated trailer needs a second
     body, a hitch constraint, its own collider and its own rig — a parallel
     physics system, which is precisely what the Block Law forbids. So the
     tractor and the trailer are drawn as separate sub-assemblies of ONE group
     with a real fifth-wheel gap between them: the silhouette, the stacks, the
     catwalk and the swing clearance are all there, and it turns like a long
     rigid truck rather than jack-knifing. That is a stated limitation, not an
     accident — and if a kingpin solver is ever written, this art needs no
     change: the trailer sub-group is already its own node. */
  if (CFG.SEMI_TRUCK_V1 == null) CFG.SEMI_TRUCK_V1 = true;
  if (CFG.VAN_HOLD_V1 == null) CFG.VAN_HOLD_V1 = true;

  const STYLE_ORDER = [
    "ferrari", "enzo", "veyron", "aventador", "porsche", "muscle", "lowrider",
    "tesla-s", "tesla-3", "tesla-x", "tesla-y", "hatch", "suv", "van",
    "cybertruck", "motorcycle", "helicopter", "boat",
  ];
  // Fictional-marque labels (the manufacturer universe lives in
  // city/carparts.js + the economy.js catalog; these silhouette KEYS are
  // load-bearing across racing/modshop/net code and never change).
  const STYLE_LABEL = {
    ferrari: "Falcone Rondine",
    enzo: "Falcone Tempesta",
    veyron: "Vitesse Millenne",
    aventador: "Falcone Furia",
    porsche: "Adler 901",
    muscle: "Bison Stampede",
    lowrider: "Bison Eldorado",
    "tesla-s": "Voltra Surge",
    kestrel: "Albion Kestrel", vortice: "Falcone Vortice", aurore: "Vitesse Aurore",
    saetta: "Falcone Saetta", lido: "Falcone Lido", obelisk: "Albion Obelisk", massiv: "Adler Massiv",
    spinnaker: "Albion Spinnaker", schwinge: "Adler Schwinge", menhir: "Albion Menhir",
    couronne: "Vitesse Couronne", artiglio: "Falcone Artiglio", halcyon: "Albion Halcyon",
    vista: "Bison Vista", kanzler: "Adler Kanzler",           // (labelled, not in STYLE_ORDER: saved [C] indices)
    "tesla-3": "Voltra Ion",
    "tesla-x": "Voltra Nova",
    "tesla-y": "Voltra Halo",
    hatch: "Kotori Pip",
    suv: "Bison Frontier",
    van: "Bison Hauler",
    cybertruck: "Voltra Colossus",
    motorcycle: "Superbike",
    helicopter: "Helicopter",
    boat: "Speedboat",
    // DELIBERATELY LABELLED BUT NOT IN STYLE_ORDER. `semi` is a buildable
    // silhouette (makeProcedural dispatches it, feelFor answers for it) and it
    // needs a name for the HUD and the chop shop — but STYLE_ORDER is the [C]
    // style-cycler's ring AND is exported as CBZ.cityPlayerCarStyles, which
    // racing/modshop/net code indexes into. Adding a row would renumber every
    // index in a saved game and would let the cycler turn a hatchback into a
    // 14 m artic in place. A truck is a vehicle you go and find, not a paint
    // job you toggle.
    semi: "Bison Longhauler",
    // same rule as `semi`: a real, buildable body (the Rampart crew-cab
    // pickup) with a name, but NOT a stop on the [C] ring — inserting it into
    // STYLE_ORDER would renumber every saved index after it.
    pickup: "Bison Rampart",
    // THE EMERGENCY FLEET (city/emergencykit.js). Same rule as `semi`: real,
    // buildable bodies with names, never stops on the [C] ring. The two
    // cruisers are loft rows in BODY below; the three heavies are registered
    // builders (CBZ.carStyleBuilders) in emergencykit.js.
    interceptor: "Police Interceptor",
    pursuit: "Police Pursuit",
    ambulance: "Ambulance",
    firetruck: "Fire Engine",
    bearcat: "SWAT Armored Truck",
    towtruck: "Car Carrier",
    // city/armored.js: the cash-in-transit truck (a registered builder; same rule as `semi`)
    armored: "Armored Cash Truck",
    // city/fueltanker.js: 3-axle cylindrical fuel tanker truck
    tanker: "Fuel Tanker",
    // frontier/coach_body.js: the coach between the towns (a registered builder; same rule as `semi`)
    coach: "Rivergate Lines coach",
  };

  // ---- per-style HANDLING FEEL hooks (GTA vehicle-class inspired) ----
  // Multipliers the driving sim can read off car._playerCarFeel. Numbers are
  // tuned from GTA class behaviour: Super/Sports = grippy + fast, Muscle =
  // grunty but loose tail, Lowrider = floaty soft, SUV/Van = heavy & numb with
  // tippy body roll, Motorcycle = razor turn + low grip wheelspin. Helicopter
  // and Boat are flagged aircraft/marine so movement code can branch.
  // dyn: the chassis it stands on, if it is not its class's (cardyn.js CLASS); wb: its wheelbase, m
  const FEEL = {
    ferrari:    { class: "super",  accel: 1.18, top: 1.20, turn: 1.12, grip: 1.16, brake: 1.12, drift: 0.9, roll: 0.4 },
    enzo:       { class: "super",  accel: 1.20, top: 1.22, turn: 1.10, grip: 1.18, brake: 1.12, drift: 0.9, roll: 0.4 },
    veyron:     { class: "super",  accel: 1.24, top: 1.28, turn: 1.04, grip: 1.20, brake: 1.10, drift: 0.85, roll: 0.35 },
    aventador:  { class: "super",  accel: 1.16, top: 1.18, turn: 1.14, grip: 1.16, brake: 1.10, drift: 0.95, roll: 0.4 },
    porsche:    { class: "sports", accel: 1.12, top: 1.12, turn: 1.16, grip: 1.14, brake: 1.10, drift: 0.95, roll: 0.45 },
    muscle:     { class: "muscle", accel: 1.14, top: 1.10, turn: 0.92, grip: 0.88, brake: 0.95, drift: 1.35, roll: 0.7 },
    lowrider:   { class: "lowrider", accel: 0.92, top: 0.96, turn: 0.90, grip: 0.92, brake: 0.92, drift: 1.2, roll: 1.1 },
    "tesla-s":  { class: "sports", accel: 1.20, top: 1.08, turn: 1.04, grip: 1.10, brake: 1.05, drift: 0.9, roll: 0.5 },
    // Kestrel steers on throttle, Vortice brakes late, Aurore pulls hardest in a straight line.
    kestrel:    { class: "super", dyn: "kestrel", wb: 2.88, accel: 1.27, top: 1.34, turn: 1.07, grip: 1.14, brake: 1.14, drift: 1.16, roll: 0.43 },
    vortice:    { class: "super", dyn: "vortice", wb: 2.66, accel: 1.36, top: 1.32, turn: 1.26, grip: 1.30, brake: 1.30, drift: 0.91, roll: 0.28 },
    aurore:     { class: "super", dyn: "aurore", wb: 2.85, accel: 1.44, top: 1.49, turn: 1.09, grip: 1.22, brake: 1.19, drift: 0.78, roll: 0.37 },
    saetta:     { class: "super", dyn: "arrow", wb: 2.72, accel: 1.30, top: 1.30, turn: 1.20, grip: 1.24, brake: 1.20, drift: 0.82, roll: 0.25 },
    // thin tyres, drums behind them, three hundred horses: it is steered with the right foot
    lido:       { class: "sports", dyn: "roadster", wb: 2.40, accel: 0.92, top: 0.86, turn: 1.06, grip: 0.80, brake: 0.76, drift: 1.55, roll: 0.95 },
    // two and three quarter tons on air: it neither hurries nor leans nor lets anybody hear about the road
    obelisk:    { class: "sedan", dyn: "state", wb: 3.66, accel: 0.90, top: 1.12, turn: 0.80, grip: 1.02, brake: 1.06, drift: 0.85, roll: 0.95 },
    // it goes up what others go round, and stands on its outer wheels when asked to hurry through a bend
    massiv:     { class: "suv", dyn: "rover", wb: 2.96, accel: 1.22, top: 1.10, turn: 0.86, grip: 0.98, brake: 1.02, drift: 1.05, roll: 1.05 },
    // three tons of boat: it surges, it does not dart; the nose lifts first and the rest follows
    spinnaker:  { class: "sedan", dyn: "yacht", wb: 3.62, accel: 1.06, top: 0.99, turn: 0.76, grip: 1.06, brake: 1.04, drift: 0.95, roll: 1.05 },
    // eleven hundred kilos, three hundred horses, tyres as wide as a hand and drums: it is balanced on the throttle
    schwinge:   { class: "sports", dyn: "mille", wb: 2.38, accel: 1.08, top: 1.10, turn: 1.10, grip: 0.84, brake: 0.84, drift: 1.48, roll: 0.80 },
    menhir:     { class: "suv", dyn: "lounge", wb: 3.30, accel: 1.20, top: 1.28, turn: 0.82, grip: 1.02, brake: 1.06, drift: 0.90, roll: 0.95 },
    // sixteen cylinders push two tons as if they were one; it is the road that has to hold on
    couronne:   { class: "super", dyn: "couronne", wb: 2.74, accel: 1.56, top: 1.60, turn: 1.04, grip: 1.24, brake: 1.22, drift: 0.74, roll: 0.36 },
    // eleven hundred horses, a third of them electric, on slicks with a tread cut in for the law
    artiglio:   { class: "super", dyn: "artiglio", wb: 2.68, accel: 1.50, top: 1.44, turn: 1.30, grip: 1.36, brake: 1.36, drift: 0.86, roll: 0.20 },
    // a grand duke's idea of speed: it takes a mile to gather it, and keeps it over the next hundred
    halcyon:    { class: "sports", dyn: "halcyon", wb: 3.34, accel: 1.00, top: 1.16, turn: 0.84, grip: 0.92, brake: 0.92, drift: 1.12, roll: 0.86 },
    // the front wheels pull, and there is not much to pull with: it goes where one points it and takes its time
    vista:      { class: "compact", accel: 0.87, top: 1.10, turn: 1.0, grip: 1.0, brake: 1.0, drift: 1.0, roll: 0.80 },
    // two tons and a half: it gathers itself, then nothing passes it; it leans before it turns
    kanzler:    { class: "sedan",  accel: 0.93, top: 1.14, turn: 0.90, grip: 1.08, brake: 1.08, drift: 0.92, roll: 0.85 },
    "tesla-3":  { class: "sedan",  accel: 1.10, top: 1.00, turn: 1.02, grip: 1.04, brake: 1.0, drift: 0.95, roll: 0.6 },
    "tesla-x":  { class: "suv",    accel: 1.02, top: 0.96, turn: 0.86, grip: 0.92, brake: 0.95, drift: 1.0, roll: 1.0 },
    "tesla-y":  { class: "suv",    accel: 1.04, top: 0.98, turn: 0.90, grip: 0.94, brake: 0.96, drift: 1.0, roll: 0.95 },
    hatch:      { class: "compact", accel: 1.0, top: 0.94, turn: 1.10, grip: 1.0, brake: 1.0, drift: 1.0, roll: 0.6 },
    suv:        { class: "suv",    accel: 0.96, top: 0.94, turn: 0.84, grip: 0.86, brake: 0.92, drift: 1.05, roll: 1.15 },
    van:        { class: "van",    accel: 0.86, top: 0.88, turn: 0.78, grip: 0.82, brake: 0.86, drift: 1.1, roll: 1.3 },
    cybertruck: { class: "suv",    accel: 1.06, top: 1.0, turn: 0.82, grip: 0.9, brake: 0.95, drift: 1.0, roll: 1.05 },
    motorcycle: { class: "motorcycle", accel: 1.22, top: 1.14, turn: 1.4, grip: 0.84, brake: 0.9, drift: 1.5, roll: 1.0, twoWheel: true },
    helicopter: { class: "helicopter", accel: 1.0, top: 1.3, turn: 1.0, grip: 1.0, brake: 1.0, drift: 1.0, roll: 0.0, air: true },
    boat:       { class: "boat",   accel: 1.0, top: 1.1, turn: 1.0, grip: 1.0, brake: 0.7, drift: 1.4, roll: 0.6, marine: true },
    // A loaded artic is the heaviest thing on the road and every number says
    // so. `class: "van"` is not laziness — engineFlavor(vehicles.js) reads the
    // FEEL class first and maps van/suv onto the "truck" engine voice, so the
    // motor sounds like a diesel with no audio file and no new voice. The
    // handling multipliers are what make it drive like sixteen metres: it will
    // not stop, it will not turn, and the tail rolls.
    pickup:     { class: "suv",    accel: 0.98, top: 0.94, turn: 0.82, grip: 0.86, brake: 0.90, drift: 1.1, roll: 1.2 },
    semi:       { class: "van",    accel: 0.58, top: 0.74, turn: 0.52, grip: 0.70, brake: 0.62, drift: 1.25, roll: 1.5 },
    // the emergency fleet: police-package cruisers are tuned up from their
    // civilian classes (heavier brakes, stiffer springs); the heavies drive
    // like what they weigh — an 18 t pumper, a 9 t armoured truck
    interceptor: { class: "suv",    accel: 1.10, top: 1.19, turn: 0.94, grip: 1.00, brake: 1.08, drift: 0.95, roll: 0.80 },
    pursuit:     { class: "muscle", accel: 1.16, top: 1.12, turn: 1.00, grip: 1.04, brake: 1.08, drift: 1.10, roll: 0.55 },
    ambulance:   { class: "van",    accel: 0.80, top: 0.86, turn: 0.72, grip: 0.80, brake: 0.82, drift: 1.10, roll: 1.35 },
    firetruck:   { class: "van",    accel: 0.62, top: 0.80, turn: 0.58, grip: 0.74, brake: 0.66, drift: 1.20, roll: 1.45 },
    towtruck:    { class: "van",    accel: 0.62, top: 0.78, turn: 0.58, grip: 0.76, brake: 0.70, drift: 1.10, roll: 1.35 },
    bearcat:     { class: "van",    accel: 0.70, top: 0.84, turn: 0.66, grip: 0.82, brake: 0.72, drift: 1.10, roll: 1.25 },
    // the CIT truck drove on the van silhouette before it had a body: same numbers
    armored:     { class: "van",    accel: 0.86, top: 0.88, turn: 0.78, grip: 0.82, brake: 0.86, drift: 1.1, roll: 1.3 },
    coach:       { class: "truck",  accel: 0.46, top: 0.70, turn: 0.52, grip: 0.72, brake: 0.60, drift: 1.0, roll: 1.5 },
    tanker:      { class: "truck",  accel: 0.52, top: 0.74, turn: 0.48, grip: 0.70, brake: 0.56, drift: 1.05, roll: 1.40 },
  };
  const DEFAULT_FEEL = { class: "sedan", accel: 1.0, top: 1.0, turn: 1.0, grip: 1.0, brake: 1.0, drift: 1.0, roll: 0.6 };
  // (d) THE ONE FEEL LOOKUP. FEEL above covers the road silhouettes; a
  // REGISTERED MARINE HULL (world/water_hulls.js) carries its own feel record
  // — always with marine:true, which is what every downstream branch reads.
  // Degrade-safe: no registry, or an unknown key, and this is byte-identical
  // to the `FEEL[style] || DEFAULT_FEEL` it replaces.
  function feelFor(style) {
    const f = FEEL[style];
    if (f) return f;
    if (CBZ.marineHulls) {
      const mf = CBZ.marineHulls.feel(style);
      if (mf) return mf;
    }
    return DEFAULT_FEEL;
  }
  CBZ.cityFeelFor = feelFor;

  // ---- SHINY MATERIAL API ---------------------------------------------------
  // world/carfx.js (loads BEFORE this file) publishes CBZ.vehicleMat(role,color,
  // opts) — PBR-ish materials carrying a fake-reflection env map so every car
  // reads as polished clearcoat / chromed / glassy instead of flat matte. We
  // route ALL car surfaces through this so the whole fleet uplifts at once.
  // Roles: 'paint','glass','chrome','metal','rim','tire','lightFront',
  // 'lightTail','plastic','interior'. Graceful fallback to flat lambert when
  // carfx isn't loaded (headless / gallery audit) so nothing crashes.
  function vmat(role, color, opts) {
    return (CBZ.vehicleMat) ? CBZ.vehicleMat(role, color, opts)
                            : CBZ.cmat(color == null ? 0x888888 : color, opts);
  }

  // r128 position-attribute SCULPTING (legacy geo.vertices[] is removed). Edits
  // a box's top verts in place to slope a hood / rake a roof / taper a tail so
  // sports cars read sleek instead of brick-shaped. Operates on a CLONED geo
  // (caller passes a fresh BoxGeometry) then recomputes normals so lighting is
  // correct on the new slopes. All offsets are in local mesh space.
  //   noseDrop : push the top FRONT edge (+z) DOWN  (hood slope)
  //   tailDrop : push the top REAR  edge (-z) DOWN  (fastback / decklid drop)
  //   topTaper : pull the WHOLE top inward in X     (greenhouse tumblehome)
  //   frontPinch: pull top FRONT inward in X        (pointed nose)
  //   rearPinch : pull top REAR  inward in X        (coke-bottle tail)
  function slopeBox(geo, o) {
    o = o || {};
    const pos = geo.attributes.position;
    const arr = pos.array;
    // discover bounds so edits are proportional regardless of box size
    let maxY = -Infinity, maxZ = -Infinity, minZ = Infinity, maxX = -Infinity;
    for (let i = 0; i < arr.length; i += 3) {
      if (arr[i + 1] > maxY) maxY = arr[i + 1];
      if (arr[i + 2] > maxZ) maxZ = arr[i + 2];
      if (arr[i + 2] < minZ) minZ = arr[i + 2];
      if (arr[i] > maxX) maxX = arr[i];
    }
    const yTol = Math.max(1e-4, maxY * 0.01);
    const isTop = (y) => y >= maxY - yTol;
    const dz = (maxZ - minZ) || 1;
    for (let i = 0; i < arr.length; i += 3) {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      if (!isTop(y)) continue;
      const front = z > 0, rear = z < 0;
      if (o.noseDrop && front) arr[i + 1] = y - o.noseDrop;
      if (o.tailDrop && rear) arr[i + 1] = y - o.tailDrop;
      // X taper: scale x toward 0. topTaper applies everywhere on the roof,
      // front/rearPinch only at the matching end (lerped along z so it cones).
      let xs = 1;
      if (o.topTaper) xs *= (1 - o.topTaper);
      if (o.frontPinch && front) xs *= (1 - o.frontPinch * ((z) / (maxZ || 1)));
      if (o.rearPinch && rear) xs *= (1 - o.rearPinch * ((z) / (minZ || -1)));
      if (xs !== 1) arr[i] = x * xs;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  const mats = new Map();
  const boxes = new Map();
  const prisms = new Map();
  const spheres = new Map();
  const procTemplates = new Map();
  // every car body built so far (the materials a car you get into will draw with)
  CBZ.cityCarTemplates = function () { return Array.from(procTemplates.values()); };
  // a phone lets a style's raw template go once no look of it is kept
  // (vehicles.js lookSweep); the next car of that style builds it again
  // (idleMs: only a style no car has been made from for that long; vehicles.js
  // passes it on every phone sweep, so a raw template is let go once its looks
  // are finished, not only once every look of its style is)
  const procTemplateAt = new Map();
  CBZ.cityCarTemplateTrim = function (keep, idleMs) {
    let n = 0;
    const now = performance.now();
    procTemplates.forEach(function (t, style) {
      if (keep.has(style)) return;
      if (idleMs > 0 && now - (procTemplateAt.get(style) || 0) < idleMs) return;
      procTemplates.delete(style); procTemplateAt.delete(style); n++;
    });
    return n;
  };
  const tplCtx = new WeakMap();        // template -> its full brand-face context
  let ferrariTemplate = null;
  let ferrariLoading = false;
  let active = null;

  /* A CABIN MATERIAL SHADES BY ITS VERTICES (opts.vcol). Lambert multiplies
     the diffuse by the colour attribute on its own; the emissive lift — which
     is most of what a roofed cabin renders at — does not, so the baked shade
     would only ever darken the ambient half. One line in the fragment shader
     applies the same shade to the lift, and the cabin gets real gradients
     from a flat-lit material. Every mesh drawn with a vcol material MUST
     carry a colour attribute (a missing one reads as black): dressCabin's
     shade bake and buildDoor's card bake are the only writers. */
  function shadeEmissive(shader) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance *= vColor.rgb;\n#endif");
  }
  function sharedMat(key, color, opts) {
    let m = mats.get(key);
    if (m) return m;
    opts = opts || {};
    m = opts.basic
      ? new THREE.MeshBasicMaterial({ color: color })
      : new THREE.MeshLambertMaterial({
        color: color,
        emissive: opts.emissive || 0,
        emissiveIntensity: opts.ei == null ? 1 : opts.ei,
        side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
        vertexColors: !!opts.vcol,
      });
    if (opts.vcol && !opts.basic) { m.onBeforeCompile = shadeEmissive; m.userData.glowByColor = true; }
    m._shared = true;
    mats.set(key, m);
    return m;
  }
  const _dir = new THREE.Vector3(), _zAxis = new THREE.Vector3(0, 0, 1);

  // ---- ROLE materials, cached & SHINY (via carfx vmat) ---------------------
  // Per-STYLE body PAINT: a fresh shiny clearcoat material, tagged _bodyPaint so
  // recolorBody clones+recolours it per car, and _shared so the template copy is
  // never disposed. Keyed by style so each silhouette keeps its showroom default.
  function paintMat(style, color, opts) {
    const key = "paint-" + style;
    let m = mats.get(key);
    if (m) return m;
    m = vmat("paint", color, opts);
    // SMOOTH, not faceted: the body is a lofted shell whose authored normals
    // ARE the curvature (carfx's paint role defaults to flatShading, which
    // would facet every panel back into the low-poly box it replaced).
    if (m.flatShading) { m.flatShading = false; m.needsUpdate = true; }
    m._bodyPaint = true; m._shared = true;
    mats.set(key, m);
    return m;
  }
  // FLEET-shared accent singletons (one each for the whole city). Cached in the
  // same `mats` map and flagged _shared by sharedMat's twin below.
  function roleMat(key, role, color, opts) {
    let m = mats.get(key);
    if (m) return m;
    m = vmat(role, color, opts);
    m._shared = true;
    mats.set(key, m);
    return m;
  }
  // car glass = carfx 'autoGlass' (reflective Physical transmission pane; the
  // tint stays inside crashdeform's frost window). Aircraft keep THE ONE GLASS.
  const glassMat = () => roleMat("glass", "autoGlass", 0x02080f);
  const chromeMat = () => roleMat("chrome", "chrome", 0xc4ccd4, { emissive: 0x262b31, ei: 0.3 });
  const lightFrontMat = () => roleMat("lightFront", "lightFront", 0xeaf8ff, { emissive: 0xc8efff, ei: 0.9 });
  const lightTailMat = () => roleMat("lightTail", "lightTail", 0xff3344, { emissive: 0xff2233, ei: 0.95 });
  // a real plate (carfx atlas: light field, dark registration). Each call
  // takes the next of eight variants, so styles do not all share one number.
  const plateMat = () => (CBZ.carPlateMat ? CBZ.carPlateMat() : roleMat("plate", "plastic", 0xe8edf2));

  function boxGeo(w, h, d) {
    const key = w + "|" + h + "|" + d;
    let geo = boxes.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      geo._shared = true;
      boxes.set(key, geo);
    }
    return geo;
  }

  // profile points are [z, y] OR [z, y, wScale] — an optional per-point WIDTH
  // SCALE (relative to the `width` arg) so the extrusion can bulge/tuck in X as
  // it runs along its length instead of staying a constant-width slab. This is
  // what turns a flat-flanked box into a body with fender bulges over the
  // wheels and a tucked waist between them (real automotive character line),
  // while staying 100% backward compatible: points with no 3rd element behave
  // exactly as before (scale 1 = the old constant-width prism).
  // ---- the hull's WIDTH as a function of (z, y) ----------------------------
  // A profile carries its width scale per POINT; the flank between points is
  // whatever the triangulation makes of it. Anything that has to sit flush on
  // that flank at an arbitrary point — a door aperture's rim, the door skin
  // that fills it — needs one agreed answer, so this is it: the bottom edge's
  // scale interpolated along z, blended toward the top edge's scale with
  // height. Points on the profile itself get exactly their own scale back.
  function hullWidthFn(profile, half) {
    const ws = (p) => (p.length > 2 && p[2] != null ? p[2] : 1);
    let yTop = 0;
    for (let i = 0; i < profile.length; i++) yTop = Math.max(yTop, profile[i][1]);
    const split = yTop * 0.5;
    const bottom = [], top = [];
    for (let i = 0; i < profile.length; i++) (profile[i][1] < split ? bottom : top).push([profile[i][0], ws(profile[i])]);
    bottom.sort((a, b) => a[0] - b[0]); top.sort((a, b) => a[0] - b[0]);
    function interp(list, z) {
      if (!list.length) return 1;
      if (z <= list[0][0]) return list[0][1];
      for (let i = 0; i + 1 < list.length; i++) {
        if (z <= list[i + 1][0]) {
          const span = list[i + 1][0] - list[i][0];
          const u = span > 1e-6 ? (z - list[i][0]) / span : 0;
          return list[i][1] + (list[i + 1][1] - list[i][1]) * u;
        }
      }
      return list[list.length - 1][1];
    }
    return function (z, y) {
      const u = yTop > 1e-6 ? Math.max(0, Math.min(1, y / yTop)) : 0;
      return half * (interp(bottom, z) * (1 - u) + interp(top, z) * u);
    };
  }

  // Triangulate a (z,y) polygon with holes. Answers an index list over the
  // COMBINED vertex list [contour..., hole0..., hole1...] with every triangle
  // wound CLOCKWISE in (z,y) — which faces +x under the [x, y, z] mapping the
  // callers use, so a `side < 0` swap gives each flank an outward face.
  // Ear-clipping, not a fan: a fan assumes the polygon is star-shaped from one
  // corner, and a flank with fender bumps and door holes is nothing of the
  // kind. Earcut's output orientation follows its input and can flip per ear,
  // so the winding is normalised by signed area afterwards.
  function flankTris(contour, holes) {
    const cV = contour.map((p) => new THREE.Vector2(p[0], p[1]));
    const hV = (holes || []).map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
    const tris = THREE.ShapeUtils.triangulateShape(cV, hV);
    const verts = cV.slice();
    for (let h = 0; h < hV.length; h++) for (let k = 0; k < hV[h].length; k++) verts.push(hV[h][k]);
    for (let t = 0; t < tris.length; t++) {
      const A = verts[tris[t][0]], B = verts[tris[t][1]], C = verts[tris[t][2]];
      const area = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      if (area > 0) { const tmp = tris[t][1]; tris[t][1] = tris[t][2]; tris[t][2] = tmp; }
    }
    return { tris: tris, verts: verts };
  }
  // one quad (a,b,c,d), wound so its face normal points toward `toward`
  function quadToward(pos, a, b, c, d, toward) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const dot = nx * (toward[0] - a[0]) + ny * (toward[1] - a[1]) + nz * (toward[2] - a[2]);
    if (dot >= 0) pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    else pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2], a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2]);
  }

  // profile points are [z, y] OR [z, y, wScale] — an optional per-point WIDTH
  // SCALE (relative to the `width` arg) so the extrusion can bulge/tuck in X as
  // it runs along its length instead of staying a constant-width slab. This is
  // what turns a flat-flanked box into a body with fender bulges over the
  // wheels and a tucked waist between them (real automotive character line),
  // while staying 100% backward compatible: points with no 3rd element behave
  // exactly as before (scale 1 = the old constant-width prism).
  //
  // opts.holes     polygons ([[z,y],...]) cut through BOTH flanks — the door
  //                apertures. A car with doors is HOLLOW where its doors are.
  // opts.jamb      how far inboard (m) each aperture's rim walls run, so the
  //                cut has a painted edge and not a paper-thin one.
  // opts.jambFloor profile-local y the aperture's bottom rim drops to on its
  //                inner edge — the rocker's inner face, down to the floor pan.
  // Without holes the geometry is byte-identical to the plain prism.
  function prismGeo(width, profile, opts) {
    const holes = (opts && opts.holes && opts.holes.length) ? opts.holes : null;
    const jamb = holes && opts.jamb ? opts.jamb : 0;
    const jambFloor = holes && opts.jambFloor != null ? opts.jambFloor : null;
    /* opts.deckCut / opts.floorCut  { z0, z1, half }
       THE LID OVER THE SEATS. A closed prism sweeps every profile edge across
       its full width, and a hull's deck edge runs from the tail deck to the
       hood — straight through the cabin at belt height. Measured from the
       driver's seat: a painted plate 8 cm under the eye, hiding the seats,
       the console and the floor of a cabin the dresser had fully built; from
       above, the same plate is why a furnished car read as a filled solid.
       The glass tub had the same fault upside down: its bottom edge was a
       pane of tinted glass lying across the cabin at the sill.
       A cut removes the swept edge at the prism's TOP (deckCut) or BOTTOM
       (floorCut) between z0 and z1, leaving `half`-wide strips only outboard
       of |x| = half (0 = remove it entirely). Everything else is byte-identical. */
    const deckCut = opts && opts.deckCut ? opts.deckCut : null;
    const floorCut = opts && opts.floorCut ? opts.floorCut : null;
    const cutKey = (c) => c ? "$" + c.z0 + "," + c.z1 + "," + c.half : "";
    const key = width + "|" + profile.map((p) => p.join(",")).join("|") +
      (holes ? "#" + holes.map((h) => h.map((p) => p.join(",")).join(";")).join("|") + "#" + jamb + "," + jambFloor : "") +
      cutKey(deckCut) + "^" + cutKey(floorCut);
    let geo = prisms.get(key);
    if (geo) return geo;
    const pos = [];
    const half = width / 2;
    function hw(i) { const p = profile[i]; return half * (p.length > 2 && p[2] != null ? p[2] : 1); }
    function tri(a, b, c) { pos.push(...a, ...b, ...c); }
    const hwAt = hullWidthFn(profile, half);
    // Flank (end-cap) faces: the profile's (z,y) outline, minus the holes.
    const F = flankTris(profile, holes);
    const tris = F.tris, verts = F.verts;
    const xOf = (i) => (i < profile.length ? hw(i) : hwAt(verts[i].x, verts[i].y));
    for (let side = -1; side <= 1; side += 2) {
      for (let t = 0; t < tris.length; t++) {
        const ia = tris[t][0], ib = tris[t][1], ic = tris[t][2];
        const a = [side * xOf(ia), verts[ia].y, verts[ia].x];
        const b = [side * xOf(ib), verts[ib].y, verts[ib].x];
        const c = [side * xOf(ic), verts[ic].y, verts[ic].x];
        if (side < 0) tri(a, c, b); else tri(a, b, c);
      }
    }
    let topY = -Infinity, botY = Infinity;
    for (let i = 0; i < profile.length; i++) { topY = Math.max(topY, profile[i][1]); botY = Math.min(botY, profile[i][1]); }
    // one swept face between z=za (width wa) and z=zb (width wb) at height y;
    // xIn > 0 leaves only the two outboard strips, xIn === 0 the full span
    const sweep = function (za, wa, zb, wb, y, xIn) {
      // (a,c,b)/(a,d,c): the profiles run CLOCKWISE in (z,y), so the old
      // (a,b,c)/(a,c,d) wound every sweep face INWARD — the deck/nose/tail
      // skins were invisible from outside and only the slab bolt-ons hid it
      // (isolated-hull orbit shots + a DoubleSide A/B proved it).
      if (!xIn) {
        const a = [-wa, y[0], za], b = [wa, y[0], za], c = [wb, y[1], zb], d = [-wb, y[1], zb];
        tri(a, c, b); tri(a, d, c);
        return;
      }
      if (xIn >= Math.min(wa, wb)) return;
      const a1 = [xIn, y[0], za], b1 = [wa, y[0], za], c1 = [wb, y[1], zb], d1 = [xIn, y[1], zb];
      tri(a1, c1, b1); tri(a1, d1, c1);
      const a2 = [-wa, y[0], za], b2 = [-xIn, y[0], za], c2 = [-xIn, y[1], zb], d2 = [-wb, y[1], zb];
      tri(a2, c2, b2); tri(a2, d2, c2);
    };
    for (let i = 0; i < profile.length; i++) {
      const j = (i + 1) % profile.length;
      const zi = profile[i][0], zj = profile[j][0], yi = profile[i][1], yj = profile[j][1];
      const wi = hw(i), wj = hw(j);
      const cut = (deckCut && yi === topY && yj === topY) ? deckCut
        : (floorCut && yi === botY && yj === botY) ? floorCut : null;
      const lo = Math.min(zi, zj), hi = Math.max(zi, zj);
      if (!cut || cut.z1 <= lo || cut.z0 >= hi || hi - lo < 1e-6) { sweep(zi, wi, zj, wj, [yi, yj], 0); continue; }
      // split the edge at the cut, walking in the edge's own direction so the
      // winding of every sub-face matches the uncut face
      const wAt = (z) => wi + (wj - wi) * (z - zi) / (zj - zi);
      const c0 = Math.max(lo, cut.z0), c1 = Math.min(hi, cut.z1);
      const segs = zi < zj
        ? [[zi, c0, 0], [c0, c1, cut.half], [c1, zj, 0]]
        : [[zi, c1, 0], [c1, c0, cut.half], [c0, zj, 0]];
      for (let k = 0; k < segs.length; k++) {
        const za = segs[k][0], zb = segs[k][1];
        if (Math.abs(zb - za) < 1e-6) continue;
        if (segs[k][2] === 0 && k === 1) continue;                 // half 0: the span is simply gone
        sweep(za, wAt(za), zb, wAt(zb), [yi, yj], k === 1 ? segs[k][2] : 0);
      }
    }
    // THE APERTURE HAS A RIM. A hole in a shell is a paper edge — from any
    // angle but dead-on you would look straight through the flank's thickness
    // into culled backfaces. Each hole edge gets a wall running `jamb` inboard
    // (facing INTO the hole, which is the only way you ever see it) and the
    // bottom edge drops from there to the floor pan, so looking down through
    // an open door you land on a sill and a floor, not on daylight.
    if (holes) {
      for (let h = 0; h < holes.length; h++) {
        const poly = holes[h];
        let cz = 0, cy = 0, yMin = Infinity;
        for (let i = 0; i < poly.length; i++) { cz += poly[i][0]; cy += poly[i][1]; yMin = Math.min(yMin, poly[i][1]); }
        cz /= poly.length; cy /= poly.length;
        for (let side = -1; side <= 1; side += 2) {
          const centre = [side * (hwAt(cz, cy) - jamb * 0.5), cy, cz];
          for (let i = 0; i < poly.length; i++) {
            const j = (i + 1) % poly.length;
            const zi = poly[i][0], yi = poly[i][1], zj = poly[j][0], yj = poly[j][1];
            const oi = hwAt(zi, yi), oj = hwAt(zj, yj);
            const a = [side * oi, yi, zi], b = [side * oj, yj, zj];
            const c = [side * (oj - jamb), yj, zj], d = [side * (oi - jamb), yi, zi];
            quadToward(pos, a, b, c, d, centre);
            if (jambFloor != null && Math.abs(yi - yMin) < 1e-6 && Math.abs(yj - yMin) < 1e-6 && jambFloor < yi) {
              const e = [side * (oi - jamb), jambFloor, zi], f = [side * (oj - jamb), jambFloor, zj];
              quadToward(pos, d, c, f, e, [side * (oi + 1), (yi + jambFloor) * 0.5, (zi + zj) * 0.5]);
            }
          }
        }
      }
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo._shared = true;
    prisms.set(key, geo);
    return geo;
  }

  // several non-indexed geometries → one (positions + normals), for the
  // three-mesh door below
  function concatGeos(list) {
    const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let n = 0;
    for (let i = 0; i < flat.length; i++) n += flat[i].attributes.position.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let k = 0;
    for (let i = 0; i < flat.length; i++) {
      const g = flat[i];
      if (!g.attributes.normal) g.computeVertexNormals();
      pos.set(g.attributes.position.array, k);
      nrm.set(g.attributes.normal.array, k);
      k += g.attributes.position.array.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  // the door card's own shade (see shadeCabin): dark at the sill, brightest
  // at the belt, an armrest's underside in its own shadow
  function shadeDoorCard(geo, yLow, yHigh) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const n = pos.count, col = new Float32Array(n * 3);
    const span = Math.max(0.2, yHigh - yLow);
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i), ny = nor ? nor.getY(i) : 0;
      let s = 0.50 + 0.65 * Math.max(0, Math.min(1, (y - yLow) / span));
      s += ny > 0 ? 0.15 * ny : -0.25 * -ny;
      s = Math.max(0.25, Math.min(1.3, s));
      col[i * 3] = s; col[i * 3 + 1] = s; col[i * 3 + 2] = s;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }

  // ---- WHEELS live in city/carwheels.js: one lathed tyre + dished rim +
  // spokes + rotor per wheel as ONE mesh (vertex colours + carfx's 'wheel'
  // ramp material), built once per (radius, width, style, rimFrac) and
  // shared by every car. The old CylinderGeometry tyre, box-spoke rim and
  // flat brake disc (three meshes a wheel) are gone. ----

  // Build ONE wheel (tire + bright rim child) at the origin, axle along the
  // mesh's own Y (caller rotates z=PI/2 to lay it on its side like the old rig).
  // The tire mesh is the one tagged playerWheel + kept OUT of the static merge;
  // its rim is a child so it spins/recolours with it as a unit. Shared geos +
  // shared shiny materials → ~2 meshes per wheel, draw-call friendly after merge.
  // a SCULPTED box geometry (BoxGeometry run through slopeBox) cached by its
  // params so abundant clones reuse one shared geo. Used for sloped hood
  // clamshells / raked roof caps on the road cars (the prompt's r128 vertex trick
  // applied where a box reads better sloped than flat).
  const sculptGeos = new Map();
  function sculptGeo(w, h, d, opts) {
    const key = [w, h, d, JSON.stringify(opts)].join("|");
    let geo = sculptGeos.get(key);
    if (geo) return geo;
    geo = new THREE.BoxGeometry(w, h, d);
    slopeBox(geo, opts);
    geo._shared = true;
    sculptGeos.set(key, geo);
    return geo;
  }
  function addSculpt(root, w, h, d, x, y, z, material, opts) {
    const mesh = new THREE.Mesh(sculptGeo(w, h, d, opts), material);
    mesh.position.set(x || 0, y || 0, z || 0);
    mesh.castShadow = false;
    root.add(mesh);
    return mesh;
  }

  // ONE wheel at the origin, axle along the mesh's own Y (+Y = rim face,
  // outboard); the caller lays it on its side with rotation.z = -+PI/2.
  // Tagged playerWheel: spared by the static merge, spun by the drive loops.
  // rotation.order YXZ = Ry(steer) * Rx(spin) * Rz(lay-down): see carwheels.js.
  function makeWheel(radius, width, rimStyle, rimFrac) {
    const W = CBZ.carWheels;
    const wheel = new THREE.Mesh(W.wheelGeo(radius, width, rimStyle || "sport5", rimFrac || 0.66), W.wheelMat());
    wheel.castShadow = false;
    wheel.rotation.order = "YXZ";
    wheel.userData.playerWheel = true;
    return wheel;
  }

  function sphereGeo(radius) {
    let geo = spheres.get(radius);
    if (!geo) {
      geo = new THREE.SphereGeometry(radius, 10, 6);
      geo._shared = true;
      spheres.set(radius, geo);
    }
    return geo;
  }

  function addBox(root, w, h, d, x, y, z, material) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d), material);
    mesh.position.set(x || 0, y || 0, z || 0);
    mesh.castShadow = false;
    root.add(mesh);
    return mesh;
  }

  function addPrism(root, width, profile, y, material, opts) {
    const mesh = new THREE.Mesh(prismGeo(width, profile, opts), material);
    mesh.position.y = y || 0;
    mesh.castShadow = false;
    root.add(mesh);
    return mesh;
  }

  function addSphere(root, radius, x, y, z, material, sx, sy, sz) {
    const mesh = new THREE.Mesh(sphereGeo(radius), material);
    mesh.position.set(x || 0, y || 0, z || 0);
    mesh.scale.set(sx || 1, sy || 1, sz || 1);
    mesh.castShadow = false;
    root.add(mesh);
    return mesh;
  }

  // ---- WHEEL-ARCH LIP: a partial torus (~200° — front-low, over the top, to
  // rear-low; open at the very bottom where the tire meets the ground) hugging
  // each tire so the wheel reads as sitting IN a cut arch instead of parked
  // beside a flat slab. Cached per radius (the torus is pre-rotated at build
  // time so the caller only ever needs one more rotation, keeping it a plain
  // direct child of the car root — that matters because vehicles.js's
  // mergeStaticCarParts only bakes DIRECT children of the root into its
  // per-material buckets, not grandchildren inside a wrapper group). ----
  const archGeos = new Map();
  function archGeo(radius) {
    const key = radius.toFixed(4);
    let geo = archGeos.get(key);
    if (geo) return geo;
    const ARC = Math.PI * 1.15;                 // ~207° of coverage, ~153° gap at the bottom
    geo = new THREE.TorusGeometry(radius * 1.14, radius * 0.11, 6, 14, ARC);
    geo.rotateZ(Math.PI / 2 - ARC / 2);          // center the covered arc at the TOP
    geo._shared = true;
    archGeos.set(key, geo);
    return geo;
  }
  function addWheelArch(root, x, y, z, radius, material) {
    const mesh = new THREE.Mesh(archGeo(radius), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.PI / 2;               // ring plane XY -> ZY (Y stays vertical)
    mesh.castShadow = false;
    root.add(mesh);
    return mesh;
  }

  function addWheels(root, width, length, radius, wheelWidth, archMat, rimStyle, caliperMat, rimFrac) {
    const wz = length * 0.32;
    // Lay each wheel on its side. The rim child sits at local +Y; a z-rotation of
    // +PI/2 sends local +Y to world -X, and -PI/2 sends it to world +X. So +x
    // wheels use -PI/2 (rim faces +x = OUTboard) and -x wheels use +PI/2 — keeping
    // the bright alloy face pointing OUT on both sides.
    [[width / 2, wz, -1], [-width / 2, wz, 1], [width / 2, -wz, -1], [-width / 2, -wz, 1]].forEach(function (p) {
      const wheel = makeWheel(radius, wheelWidth, rimStyle, rimFrac);
      wheel.rotation.z = p[2] * Math.PI / 2;
      wheel.position.set(p[0], radius, p[1]);
      root.add(wheel);
      if (archMat) addWheelArch(root, p[0] + Math.sign(p[0]) * 0.03, radius, p[1], radius, archMat);
      // brake CALIPER: an arc block straddling the rotor edge INSIDE the
      // barrel, behind the spokes, near the top of the wheel. A root child, so
      // it never spins (the rotor does, it is part of the wheel mesh) and the
      // static merge bakes all four into one draw. Default: dark grey.
      const cal = new THREE.Mesh(CBZ.carWheels.caliperGeo(radius, wheelWidth, rimFrac || 0.66, Math.sign(p[0]) || 1, rimStyle || "sport5"),
        caliperMat || sharedMat("caliper-dk", 0x3a3f45));
      cal.position.set(p[0], radius, p[1]);
      cal.castShadow = false;
      cal.userData.noSeal = true;
      root.add(cal);
    });
  }

  function collectWheels(root) {
    const out = [];
    root.traverse(function (o) {
      if ((o.userData && o.userData.playerWheel) || (o.name && /^wheel_(fl|fr|rl|rr)$/.test(o.name))) out.push(o);
    });
    root.userData.playerWheels = out;
    if (CBZ.carWheels) CBZ.carWheels.tagSteer(out);   // front axle yaws (userData.steers)
  }

  // per-style CLEARCOAT tuning fed straight to vmat('paint', color, opts):
  // supercars run higher metalness + lower roughness + a hotter envMapIntensity
  // (wet-look showroom paint), the EV sedans stay a notch back (clean but not
  // showroom-wet), muscle/hatch are the most "factory" matte-ish clearcoat.
  // Undefined styles fall back to carfx's own defaults (0.55/0.38/1.0).
  const PAINT_OPTS = {
    ferrari:    { metalness: 0.62, roughness: 0.22, envMapIntensity: 1.35 },
    enzo:       { metalness: 0.63, roughness: 0.20, envMapIntensity: 1.4 },
    aventador:  { metalness: 0.64, roughness: 0.19, envMapIntensity: 1.4 },
    veyron:     { metalness: 0.66, roughness: 0.16, envMapIntensity: 1.45 },
    porsche:    { metalness: 0.60, roughness: 0.24, envMapIntensity: 1.3 },
    muscle:     { metalness: 0.48, roughness: 0.36, envMapIntensity: 1.0 },
    lowrider:   { metalness: 0.70, roughness: 0.14, envMapIntensity: 1.5 },   // deep wet candy paint
    "tesla-s":  { metalness: 0.56, roughness: 0.30, envMapIntensity: 1.15 },
    "tesla-3":  { metalness: 0.56, roughness: 0.30, envMapIntensity: 1.15 },
    vista:      { metalness: 0.42, roughness: 0.40, envMapIntensity: 0.9 },    // washed on Sundays, some Sundays
    kestrel:    { metalness: 0.49, roughness: 0.21, envMapIntensity: 1.29 },
    vortice:    { metalness: 0.37, roughness: 0.16, envMapIntensity: 1.12 },
    aurore:     { metalness: 0.59, roughness: 0.13, envMapIntensity: 1.44 },
    saetta:     { metalness: 0.68, roughness: 0.12, envMapIntensity: 1.55 },
    lido:       { metalness: 0.44, roughness: 0.12, envMapIntensity: 1.40 },   // cellulose, sprayed and flatted by one man
    obelisk:    { metalness: 0.60, roughness: 0.07, envMapIntensity: 1.65 },   // one looks into it, not at it
    massiv:     { metalness: 0.46, roughness: 0.30, envMapIntensity: 1.05 },
    spinnaker:  { metalness: 0.62, roughness: 0.08, envMapIntensity: 1.60 },
    schwinge:   { metalness: 0.66, roughness: 0.20, envMapIntensity: 1.30 },   // silver bronze over aluminium one can still see the hammer in
    menhir:     { metalness: 0.58, roughness: 0.09, envMapIntensity: 1.60 },
    couronne:   { metalness: 0.60, roughness: 0.09, envMapIntensity: 1.55 },
    artiglio:   { metalness: 0.50, roughness: 0.14, envMapIntensity: 1.30 },
    halcyon:    { metalness: 0.56, roughness: 0.07, envMapIntensity: 1.60 },
    kanzler:    { metalness: 0.58, roughness: 0.10, envMapIntensity: 1.55 },   // twelve coats, rubbed down between each
    "tesla-x":  { metalness: 0.54, roughness: 0.33, envMapIntensity: 1.1 },
    "tesla-y":  { metalness: 0.54, roughness: 0.33, envMapIntensity: 1.1 },
    hatch:      { metalness: 0.48, roughness: 0.38, envMapIntensity: 1.0 },
  };

  /* THE CABIN'S LIGHT, in one paragraph (the long history lives in git).
     This is a Lambert world with no bounce: the sun cannot reach a roofed
     room, so every cabin surface renders at the ambient floor and then passes
     through a 0.35-opacity pane. The fix is an emissive LIFT standing in for
     the bounce light a real cabin gets off its own glass, carried mostly by
     the emissive and little by the diffuse (a pale diffuse clips to white
     where the windscreen lets sun onto the dash). crashdeform.js frosts any
     material whose hue reads as glass, so the cabin material stays warm-grey
     and vertex-coloured (which crashdeform skips). */
  const rings = new Map();
  function ringGeo(r, tube) {
    const key = r.toFixed(3) + "|" + tube.toFixed(3);
    let geo = rings.get(key);
    if (!geo) {
      // a steering-wheel-sized ring at half a metre is the most looked-at
      // object in a first-person cabin; small rings keep the cheap tessellation
      geo = r >= 0.12 ? new THREE.TorusGeometry(r, tube, 9, 30) : new THREE.TorusGeometry(r, tube, 5, 14);
      geo._shared = true;
      rings.set(key, geo);
    }
    return geo;
  }
  /* ============================================================
     THE CABIN, BUILT AS ONE ROOM (car wave 2026-09-27).

     OWNER: "especially the interior and what it looks like for the driver
     and being a passenger or car ride ... with two seats and six seats".

     What the previous cabin was, measured by reading it: ~150 loose BOXES in
     ELEVEN materials (structure, lite, seat, leather, belt, mirror, trim,
     screen, cyan, red, amber) — i.e. up to eleven merged draw calls per car
     for the interior alone — seats that were two slabs and a brick, a
     steering wheel welded into the static merge so it could never turn, a
     cluster made of 40 tick-mark boxes, and exactly two front seats and one
     bench for every body from a Ferrari to a van.

     What it is now:
       • THE SEATS COME FROM city/carseats.js — the ONE seat model the rig,
         the NPC occupancy, boarding and the passenger code all read. A
         coupe gets two buckets, a sedan 2+3, a 2+2 gets its jump seats, the
         six-seat SUV three rows of captain's chairs, a pickup a 3-across
         bench, a van a 3-across cab bench. dressCabin only upholsters what
         that model says is there.
       • ONE GEOMETRY, ONE MATERIAL. Every static piece is baked into a single
         buffer with a per-vertex colour = the room's light (shadeCabin) x the
         piece's own TONE (headliner pale, seats in the class's upholstery,
         trim satin, carpet dark). The material's emissive lift is multiplied
         by that colour (sharedMat vcol), so value AND hue live in the vertex
         and the whole room is one draw call.
       • THE LIT GLASS IS ONE MESH on one shared canvas atlas: a hooded
         cluster (speedo + tach faces, drawn once for the whole fleet) and a
         centre screen. No needle is painted — a gauge that lies is worse than
         none (carcluster.js's rule); the needles are live meshes only in the
         car the player sits in (vehicles.js seatDriver).
       • THE WHEEL IS ITS OWN GROUP ("cabin_steer" > "cabin_steer_spin"), so
         the driven car turns it with the steering input and the driver's
         hands (vehicles.js) hold its rim.
     Net draw cost for a dressed car: 3 (room, glass, wheel), down from ~11.
  ============================================================ */
  const cabinMat = () => sharedMat("interior-v5", 0x0f1114, { emissive: 0x141719, ei: 1.0, vcol: true });
  // the body builders still read these two (roof tumble, pillar trims)
  if (CFG.CAR_CABIN_V3 == null) CFG.CAR_CABIN_V3 = true;
  const cabinV3 = () => CFG.CAR_CABIN_V3 !== false;
  // which style dressCabin is dressing right now (makeProcedural sets it), so
  // a body that does not pass `seatLayout` still gets its class's seats
  let _cabinStyle = null;

  /* TONES — multipliers on the one dark material (base 0x0f1114, lift
     0x141719). sRGB + ACES: a vertex colour of ~2 is the old pale headliner,
     ~1.3 the old seat, 1 the old structure. Nothing here may push a big
     surface past ~2.2 or the sun through the windscreen bleaches it. */
  const TONE = {
    struct: [1, 1, 1], carpet: [0.74, 0.72, 0.7], head: [1.95, 1.9, 1.82],
    trim: [2.15, 2.15, 2.22], chrome: [2.9, 2.9, 3.0], leather: [0.9, 0.88, 0.86],
    belt: [0.84, 0.85, 0.9], mirror: [0.5, 0.58, 0.68], pedal: [1.6, 1.6, 1.62],
    grille: [0.55, 0.55, 0.56], lamp: [2.4, 2.3, 2.1],
  };
  /* A CAR WITH A FILE OF ITS OWN BRINGS ITS OWN ROOM (CBZ.carHero[style].cabin):
       tone   what differs from TONE (a black dash, a cream headliner); also
              `door` (the cards), `frame` (what of a door stands beside its glass), `dash` (the slab under the glass)
       seat insert   its hide
       seam   a thread's colour: round the wheel, along the doors and the dash
       wood   a strip of it across the dash and along the doors
       badge  what sits in the middle of the wheel
       radio  no screen in the middle of the dash
       rim spokes   a thin wheel: what its rim is made of, and three drilled spokes of this
       gate   it has a lever and a gate of its own, and nowhere to put a cup
       low    seats without heads, so high in the back (m)
       gauges it brings its own dials, with their own hands
       spine  its doors take the roof along (gullwings): what stays over the middle is so wide (m) */
  const TONES = TONE, roomOf = (style) => { const H = CBZ.carHero && CBZ.carHero[style]; return (H && H.cabin) || null; };
  // upholstery per seat model: the body, and the centre insert panels
  const THEMES = {
    coupe2: { seat: [1.02, 1.0, 0.99], insert: [1.75, 0.5, 0.42] },     // black hide, red inserts
    coupe4: { seat: [1.62, 1.14, 0.78], insert: [1.42, 0.98, 0.66] },   // tan leather
    sedan5: { seat: [1.24, 1.25, 1.28], insert: [1.04, 1.05, 1.09] },   // grey cloth
    suv6:   { seat: [1.5, 1.1, 0.8], insert: [1.3, 0.94, 0.68] },       // saddle brown
    suv7:   { seat: [1.3, 1.3, 1.32], insert: [1.12, 1.12, 1.16] },
    pickup6: { seat: [1.06, 1.12, 1.22], insert: [0.94, 0.99, 1.08] },  // work vinyl
    van3:   { seat: [1.06, 1.12, 1.22], insert: [0.94, 0.99, 1.08] },
    van6:   { seat: [1.06, 1.12, 1.22], insert: [0.94, 0.99, 1.08] },
    cab2:   { seat: [1.1, 1.1, 1.12], insert: [0.98, 0.98, 1.0] },
  };

  /* A ROUNDED BOX. BoxGeometry with two segments a side, every vertex pulled
     onto a radius-r round of its inner box, normals from the same solve —
     the cheapest shape that reads as upholstery instead of lumber. `crown`
     domes the top face (a cushion, a headrest). Cached; never mutated. */
  const rboxes = new Map();
  function rboxGeo(w, h, d, r, crown) {
    const key = [w, h, d, r, crown || 0].map((v) => (+v).toFixed(3)).join("|");
    let geo = rboxes.get(key);
    if (geo) return geo;
    r = Math.max(0.002, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
    geo = new THREE.BoxGeometry(w, h, d, 2, 2, 2).toNonIndexed();
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const cx = Math.max(-hx, Math.min(hx, x)), cy = Math.max(-hy, Math.min(hy, y)), cz = Math.max(-hz, Math.min(hz, z));
      let nx = x - cx, ny = y - cy, nz = z - cz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      let px = cx + nx * r, py = cy + ny * r, pz = cz + nz * r;
      if (crown && ny > 0.5) py += crown * (1 - (x / (w / 2)) * (x / (w / 2))) * (1 - (z / (d / 2)) * (z / (d / 2)));
      pos.setXYZ(i, px, py, pz);
      nor.setXYZ(i, nx, ny, nz);
    }
    geo._shared = true;
    rboxes.set(key, geo);
    return geo;
  }
  /* ============================================================
     THE SHAPE KIT — curved solids for the bodies that are not a lofted
     road car: the semi tractor, the motorcycle, the cash-in-transit truck
     (city/armored.js, through CBZ.cityCarKit.shape). All cached by their
     numbers and _shared, so a template built once costs nothing per car
     (vehicles.js merges every static part into its per-material buckets):
       seLoftGeo   a smooth solid through superellipse SECTIONS along Z
                   (hoods, tanks, fairings, tail cowls)
       arcBandGeo  a curved slab swept round the X axis (fenders, mudguards)
       rod / bar   a cylinder or a rounded bar from point A to point B
                   (fork legs, frame spars, mirror arms, limbs, pipes)
       RBX / CYLX  a rounded box from its bounds, a cylinder on an axis
     Every mesh is noSeal: authored exact, so vehicles.js's hole-proofing
     never inflates it.
  ============================================================ */
  const shapeGeos = new Map();
  function shapeCached(key, fn) {
    let g = shapeGeos.get(key);
    if (!g) { g = fn(); g._shared = true; shapeGeos.set(key, g); }
    return g;
  }
  const kf = (a) => a.map((v) => (typeof v === "number" ? (+v).toFixed(3) : String(v))).join(",");
  /* a ring: { z, y, hw, hh, p, hwT, hwB, hhB, pt, pb, x }. hw/hh are the half
     width/height, hwT/hwB the half width at the top/bottom (a trapezoid
     section), hhB the half height below the centre line, pt/pb the
     superellipse power over/under it (2 = ellipse, 6+ = a rounded box). */
  function ringPts(r, n) {
    const out = [];
    const hw = r.hw, hwT = r.hwT == null ? hw : r.hwT, hwB = r.hwB == null ? hw : r.hwB;
    const hhT = r.hh, hhB = r.hhB == null ? r.hh : r.hhB;
    const pt = r.pt || r.p || 4, pb = r.pb || r.p || 4, cx = r.x || 0;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const p = s >= 0 ? pt : pb;
      const hwi = hw + (s >= 0 ? (hwT - hw) * s : (hwB - hw) * -s);
      const x = cx + hwi * Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      const y = r.y + (s >= 0 ? hhT : hhB) * Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      out.push([x, y]);
    }
    return out;
  }
  function seLoftGeo(rings, n, noCaps) {
    n = n || 24;
    const key = "lo|" + n + "|" + (noCaps ? 1 : 0) + "|" + rings.map(function (r) {
      return kf([r.z, r.y, r.hw, r.hh, r.p || 0, r.hwT == null ? "" : r.hwT, r.hwB == null ? "" : r.hwB,
        r.hhB == null ? "" : r.hhB, r.pt || 0, r.pb || 0, r.x || 0]);
    }).join(";");
    return shapeCached(key, function () {
      const side = new THREE.BufferGeometry();
      const P = [], I = [];
      rings.forEach(function (r) { ringPts(r, n).forEach(function (q) { P.push(q[0], q[1], r.z); }); });
      for (let j = 0; j < rings.length - 1; j++) {
        for (let i = 0; i < n; i++) {
          const a = j * n + i, b = j * n + (i + 1) % n, c = (j + 1) * n + (i + 1) % n, d = (j + 1) * n + i;
          // ring points run counter-clockwise seen from +Z: (a,b,c) faces out when the next ring is further +Z
          if (rings[j + 1].z > rings[j].z) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
        }
      }
      side.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      side.setIndex(I);
      side.computeVertexNormals();
      const geo = side.toNonIndexed();
      if (noCaps) { geo.computeBoundingSphere(); return geo; }
      const pos = Array.from(geo.attributes.position.array), nor = Array.from(geo.attributes.normal.array);
      [0, rings.length - 1].forEach(function (j) {
        const r = rings[j], pts = ringPts(r, n);
        const other = rings[j === 0 ? 1 : rings.length - 2];
        const nz = r.z >= other.z ? 1 : -1;
        let mx = 0, my = 0;
        pts.forEach(function (q) { mx += q[0]; my += q[1]; });
        mx /= n; my /= n;
        for (let i = 0; i < n; i++) {
          const q0 = pts[i], q1 = pts[(i + 1) % n];
          const tri = nz > 0 ? [[mx, my], q0, q1] : [[mx, my], q1, q0];
          tri.forEach(function (q) { pos.push(q[0], q[1], r.z); nor.push(0, 0, nz); });
        }
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      out.computeBoundingSphere();
      return out;
    });
  }
  /* a curved slab swept round the X axis: inner radius R to R+thick, from
     angle a0 to a1 measured in the ZY plane from +Z toward +Y, `width` along X
     (centred). Normals analytic: radial on the faces, +-X on the sides. */
  function arcBandGeo(R, width, thick, a0, a1, seg) {
    seg = seg || 16;
    return shapeCached("ab|" + kf([R, width, thick, a0, a1, seg]), function () {
      const P = [], N = [];
      const hx = width / 2, R1 = R + thick;
      const at = (r, a, x) => [x, r * Math.sin(a), r * Math.cos(a)];
      const quad = (A, B, C, D, nA, nB, nC, nD) => { P.push(...A, ...B, ...C, ...A, ...C, ...D); N.push(...nA, ...nB, ...nC, ...nA, ...nC, ...nD); };
      for (let i = 0; i < seg; i++) {
        const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg;
        const n0 = [0, Math.sin(t0), Math.cos(t0)], n1 = [0, Math.sin(t1), Math.cos(t1)];
        const m0 = [0, -n0[1], -n0[2]], m1 = [0, -n1[1], -n1[2]];
        quad(at(R1, t0, -hx), at(R1, t0, hx), at(R1, t1, hx), at(R1, t1, -hx), n0, n0, n1, n1);
        quad(at(R, t0, hx), at(R, t0, -hx), at(R, t1, -hx), at(R, t1, hx), m0, m0, m1, m1);
        quad(at(R, t0, hx), at(R, t1, hx), at(R1, t1, hx), at(R1, t0, hx), [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]);
        quad(at(R, t0, -hx), at(R1, t0, -hx), at(R1, t1, -hx), at(R, t1, -hx), [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0]);
      }
      [[a0, -1], [a1, 1]].forEach(function (e) {
        const a = e[0], tn = [0, Math.cos(a) * e[1], -Math.sin(a) * e[1]];
        quad(at(R, a, -hx), at(R, a, hx), at(R1, a, hx), at(R1, a, -hx), tn, tn, tn, tn);
      });
      // winding agrees with the authored normals
      for (let i = 0; i < P.length; i += 9) {
        const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
        const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
        const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
        if (gx * N[i] + gy * N[i + 1] + gz * N[i + 2] < 0) {
          for (let k = 0; k < 3; k++) { let t = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = t; t = N[i + 3 + k]; N[i + 3 + k] = N[i + 6 + k]; N[i + 6 + k] = t; }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
      g.computeBoundingSphere();
      return g;
    });
  }
  function cylGeoK(rt, rb, h, seg, open) {
    return shapeCached("cy|" + kf([rt, rb, h, seg || 16, open ? 1 : 0]), () => new THREE.CylinderGeometry(rt, rb, h, seg || 16, 1, !!open));
  }
  function putMesh(root, geo, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false;
    m.userData.noSeal = true;
    root.add(m);
    return m;
  }
  function RBX(root, mat, x0, x1, y0, y1, z0, z1, r) {
    return putMesh(root, rboxGeo(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), r == null ? 0.02 : r), mat,
      (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }
  /* A DOOR OF PLATE, for the trucks that are built and not lofted (the tractor, the
     armoured truck, the tanker): the same contract as loftDoor's leaf (a group door_<id>
     hinged at its front edge, userData.carDoor), so whatever opens a saloon's opens this.
       side id, x the outer skin, t how thick, z0 z1 its back and front edge, y0 y1, belt
       zu     where the front of its frame is at the top (a raked pillar stands before it)
       extra(g, X, Z)  what is bolted on: X(d) is d metres out of the skin, Z(z) the car's z
     The hole behind it is the builder's: the cab is walls round a room, not a block. */
  function plateDoor(root, o) {
    const s = o.side, t = o.t || 0.06, hz = o.z1, g = new THREE.Group(), Z = (z) => z - hz, X = (d) => s * d, y1 = o.y1, zu = o.zu != null ? o.zu : o.z1 - 0.006, wt = o.win1 != null ? o.win1 : y1 - 0.07, wb = o.win0 != null ? o.win0 : o.belt + 0.012;
    g.name = "door_" + o.id; g.position.set(s * o.x, 0, hz);
    RBX(g, o.paint, X(-t), X(0), o.y0, wb, Z(o.z0 + 0.006), Z(o.z1 - 0.006), 0.014); RBX(g, o.paint, X(-t), X(-0.004), wt, y1, Z(o.z0 + 0.006), Z(zu), 0.014); RBX(g, o.paint, X(-t), X(-0.004), wb - 0.01, y1, Z(o.z0 + 0.006), Z(o.z0 + 0.085), 0.014);
    barBetween(g, o.paint, [X(-t * 0.5), wb - 0.02, Z(o.z1 - 0.045)], [X(-t * 0.5), wt + 0.02, Z(zu - 0.035)], 0.075, Math.max(0.04, t * 0.8));
    // the pane, cut to the pillar's rake, seen from both sides
    { const p = [[o.z0 + 0.07, wb - 0.01], [o.z1 - 0.05, wb - 0.01], [zu - 0.04, wt + 0.01], [o.z0 + 0.07, wt + 0.01]].map((q) => [X(-t * 0.45), q[1], Z(q[0])]), v = [], n = []; for (const T of [[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]]) for (const i of T) v.push(p[i][0], p[i][1], p[i][2]); for (let i = 0; i < 12; i++) n.push(i < 6 ? (s > 0 ? -1 : 1) * -1 : (s > 0 ? -1 : 1), 0, 0); const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); G._shared = true; const m = new THREE.Mesh(G, o.glass); m.castShadow = false; m.userData.carGlass = true; m.userData.carPaneId = "door_" + o.id; g.add(m); }
    // inside: a card, a rest for the arm, a strap; outside: a pull, and what it hangs on
    const ln = o.z1 - o.z0, zc = Z((o.z0 + o.z1) / 2), dk = o.dark; RBX(g, dk, X(-t - 0.022), X(-t + 0.002), o.y0 + 0.05, wb - 0.05, Z(o.z0 + 0.07), Z(o.z1 - 0.07), 0.008); RBX(g, dk, X(-t - 0.075), X(-t - 0.018), wb - 0.27, wb - 0.21, zc - ln * 0.24, zc + ln * 0.20, 0.018); rodBetween(g, o.chrome, [X(-t - 0.05), wb - 0.10, zc + ln * 0.16], [X(-t - 0.05), wb - 0.10, zc + ln * 0.34], 0.010);
    const hy = o.pull != null ? o.pull : wb - 0.14, hq = Z(o.z0 + 0.16); RBX(g, o.chrome, X(0.004), X(0.034), hy - 0.022, hy + 0.022, hq - 0.09, hq + 0.09, 0.010); for (const y of [lerpN(o.y0, wb, 0.18), lerpN(o.y0, wb, 0.82)]) CYLX(g, o.hinge || o.chrome, 0.020, 0.13, X(0.010), y, -0.010, "y", 10);
    if (o.extra) o.extra(g, X, Z);
    g.userData.carDoor = { id: o.id, side: s, row: o.row || 0, z0: o.z0, z1: o.z1, len: ln, hx: s * o.x, hz: hz, y0: o.y0, belt: wb, y1: y1, handle: { x: s * 0.030, y: hy, z: hq, tilt: 0 } };
    for (const m of g.children) { m.castShadow = false; m.userData.noSeal = true; }
    root.add(g); return g;
  }
  // the walls of a cab round the hole a plate door closes: floor, back, front and what is left of the sides
  function cabTub(root, mat, o) {
    const t = o.t || 0.08; RBX(root, mat, -o.x, o.x, o.y0, o.floor, o.zB, o.zF, 0.03); RBX(root, mat, -o.x, o.x, o.floor - 0.04, o.y1, o.zB, o.zB + 0.09, 0.03); RBX(root, mat, -o.x, o.x, o.floor - 0.04, o.y1, o.zF - 0.09, o.zF, 0.03);
    for (const s of [1, -1]) { RBX(root, mat, s * (o.x - t), s * o.x, o.floor - 0.04, o.y1, o.zB, o.z0 - 0.004, 0.02); RBX(root, mat, s * (o.x - t), s * o.x, o.floor - 0.04, o.y1, o.z1 + 0.004, o.zF, 0.02); }
  }
  function CYLX(root, mat, r, len, x, y, z, axis, seg, rb, open) {
    const g = cylGeoK(r, rb == null ? r : rb, len, seg || 16, open);
    if (axis === "x") return putMesh(root, g, mat, x, y, z, 0, 0, -Math.PI / 2);
    if (axis === "z") return putMesh(root, g, mat, x, y, z, Math.PI / 2, 0, 0);
    return putMesh(root, g, mat, x, y, z);
  }
  const _ka = new THREE.Vector3(), _kb = new THREE.Vector3(), _kc = new THREE.Vector3(), _kM = new THREE.Matrix4();
  // orient a Y-long mesh so its +Y runs a->b, its X as near world X as it can
  function orientAB(m, a, b) {
    _ka.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _ka.length() || 1e-6;
    _ka.multiplyScalar(1 / len);
    _kb.set(1, 0, 0);
    if (Math.abs(_kb.dot(_ka)) > 0.95) _kb.set(0, 0, 1);
    _kb.addScaledVector(_ka, -_kb.dot(_ka)).normalize();
    _kc.crossVectors(_kb, _ka);
    _kM.makeBasis(_kb, _ka, _kc);
    m.quaternion.setFromRotationMatrix(_kM);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return len;
  }
  function rodBetween(root, mat, a, b, r0, r1, seg) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = putMesh(root, cylGeoK(r1 == null ? r0 : r1, r0, len, seg || 10), mat);
    orientAB(m, a, b);
    return m;
  }
  // a rounded bar a->b, `w` across (near world X), `d` deep (perpendicular)
  function barBetween(root, mat, a, b, w, d, r) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = putMesh(root, rboxGeo(w, len, d, r == null ? Math.min(w, d) * 0.3 : r), mat);
    orientAB(m, a, b);
    return m;
  }
  function addLoft(root, mat, rings, n, noCaps) { return putMesh(root, seLoftGeo(rings, n, noCaps), mat); }
  function addArc(root, mat, R, width, thick, a0, a1, x, y, z, seg) {
    return putMesh(root, arcBandGeo(R, width, thick, a0, a1, seg), mat, x, y, z);
  }
  const SHAPE = { loftGeo: seLoftGeo, arcBandGeo, cylGeo: cylGeoK, put: putMesh, RBX, CYLX, rod: rodBetween, bar: barBetween, loft: addLoft, arc: addArc };
  const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3();
  function mtx(x, y, z, rx, ry, rz) {
    _ce.set(rx || 0, ry || 0, rz || 0, "XYZ");
    _cq.setFromEuler(_ce);
    _cp.set(x || 0, y || 0, z || 0);
    return new THREE.Matrix4().compose(_cp, _cq, _cs);
  }
  // an accumulator of transformed, toned pieces → one indexed, packed buffer
  function cabinAcc() {
    const list = [];
    const A = {
      list: list,
      put: function (geo, tone, m) {
        const g = geo.clone();
        if (!g.attributes.normal) g.computeVertexNormals();
        if (m) g.applyMatrix4(m);
        list.push({ geo: g, tone: tone || TONE.struct });
        return g;
      },
      box: function (w, h, d, x, y, z, tone, rx, ry, rz) {
        return A.put(boxGeo(w, h, d), tone, mtx(x, y, z, rx, ry, rz));
      },
      rbox: function (w, h, d, r, x, y, z, tone, rx, ry, rz, crown) {
        return A.put(rboxGeo(w, h, d, r, crown), tone, mtx(x, y, z, rx, ry, rz));
      },
      // a box from point a to point b (a strap, a pillar trim, a stalk)
      bar: function (a, b, w, h, tone) {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.max(0.005, Math.hypot(dx, dy, dz));
        _dir.set(dx, dy, dz).normalize();
        _cq.setFromUnitVectors(_zAxis, _dir);
        _cp.set((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
        return A.put(boxGeo(w, h, len), tone, new THREE.Matrix4().compose(_cp, _cq, _cs));
      },
      ring: function (r, tube, m, tone) { return A.put(ringGeo(r, tube), tone, m); },
    };
    return A;
  }
  // indexed pieces (Float32 pos, Int8 normal, Uint8 color, Uint16 index) → one packed geometry
  function* bakeSteps(A, f, shared) {
    let since = 0;                                           // (corners since the last breath)
    for (let i = 0; i < A.list.length; i++) { shadeCabin([A.list[i]], f); if ((since += A.list[i].geo.attributes.position.count) > 1200) { since = 0; yield; } }
    let n = 0, ni = 0;
    for (let i = 0; i < A.list.length; i++) {
      const g = A.list[i].geo, pc = g.attributes.position.count;
      n += pc;
      ni += g.index ? g.index.count : pc;
    }
    const pos = new Float32Array(n * 3);
    const nrm = new Int8Array(n * 3);
    const col = new Uint8Array(n * 3);
    const idx = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (let i = 0; i < A.list.length; i++) {
      const g = A.list[i].geo;
      const pa = g.attributes.position, na = g.attributes.normal, ca = g.attributes.color;
      const pc = pa.count, o3 = vo * 3;
      pos.set(pa.array, o3);
      const ns = na.array, cs = ca.array;
      for (let k = 0; k < pc * 3; k++) {
        const qn = Math.round(ns[k] * 127);
        nrm[o3 + k] = qn < -127 ? -127 : qn > 127 ? 127 : qn;
        const qc = Math.round(cs[k] * 255);
        col[o3 + k] = qc < 0 ? 0 : qc > 255 ? 255 : qc;
      }
      if (g.index) {
        const ia = g.index.array;
        for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo;
        io += ia.length;
      } else {
        for (let k = 0; k < pc; k++) idx[io + k] = vo + k;
        io += pc;
      }
      vo += pc;
      g.dispose();
      if ((since += pc) > 2500) { since = 0; yield; }
    }
    A.list.length = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    if (shared !== false) geo._shared = true;
    // A crash can need these arrays on the same frame. On desktop keep
    // them resident rather than synchronously reading the GPU back.
    if (CBZ.isMobileDevice && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
    return geo;
  }

  /* ---- THE GLASS ATLAS: one canvas for the whole fleet ------------------
     512 x 512. Rows 0..163: the instrument cluster (speedometer left, tach
     right, faces only). Rows 176..486: the centre screen (a map with a
     route). No brand, no clock, no number the game does not know. */
  const ATLAS = { W: 512, H: 512, cl: [0, 0, 512, 163], sc: [0, 176, 512, 310],
    dials: [{ cx: 128, cy: 84, r: 70, kind: "speed", max: 160 }, { cx: 384, cy: 84, r: 70, kind: "tach", max: 8 }],
    a0: Math.PI * 1.25, a1: -Math.PI * 0.25 };
  let _atlasMat = null;
  function drawAtlas(ctx) {
    const W = ATLAS.W;
    ctx.fillStyle = "#020304"; ctx.fillRect(0, 0, W, ATLAS.H);
    // cluster backing: a soft pool of light behind each dial
    ATLAS.dials.forEach(function (d) {
      const gr = ctx.createRadialGradient(d.cx, d.cy, 4, d.cx, d.cy, d.r + 10);
      gr.addColorStop(0, "#0b1a24"); gr.addColorStop(1, "#020304");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r + 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#5c6a74"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r, 0, Math.PI * 2); ctx.stroke();
      const steps = d.kind === "speed" ? 16 : 16, major = d.kind === "speed" ? 2 : 2;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, a = ATLAS.a0 + (ATLAS.a1 - ATLAS.a0) * t;
        const big = i % major === 0;
        const red = d.kind === "tach" && t * d.max >= 6.5;
        ctx.strokeStyle = red ? "#ff4a3a" : big ? "#e8eef2" : "#9aa6ae";
        ctx.lineWidth = big ? 3 : 1.5;
        const r0 = d.r - (big ? 14 : 8), r1 = d.r - 3;
        ctx.beginPath();
        ctx.moveTo(d.cx + Math.cos(a) * r0, d.cy - Math.sin(a) * r0);
        ctx.lineTo(d.cx + Math.cos(a) * r1, d.cy - Math.sin(a) * r1);
        ctx.stroke();
        if (big) {
          const v = d.kind === "speed" ? Math.round(t * d.max) : Math.round(t * d.max);
          ctx.fillStyle = red ? "#ff6a5a" : "#cfd8de";
          ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          const rt = d.r - 26;
          ctx.fillText(String(v), d.cx + Math.cos(a) * rt, d.cy - Math.sin(a) * rt);
        }
      }
      if (d.kind === "tach") {
        ctx.strokeStyle = "#ff3a2a"; ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(d.cx, d.cy, d.r - 2, -(ATLAS.a0 + (ATLAS.a1 - ATLAS.a0) * (6.5 / 8)), -ATLAS.a1);
        ctx.stroke();
      }
      ctx.fillStyle = "#3cd8f8"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(d.kind === "speed" ? "MPH" : "RPM x1000", d.cx, d.cy + d.r * 0.52);
      ctx.fillStyle = "#11181d"; ctx.beginPath(); ctx.arc(d.cx, d.cy, 9, 0, Math.PI * 2); ctx.fill();
    });
    // the strip between the dials: gear letters, a fuel bar outline
    ctx.fillStyle = "#cfd8de"; ctx.font = "bold 22px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("D", 256, 70);
    ctx.fillStyle = "#6c7880"; ctx.font = "bold 11px sans-serif";
    ctx.fillText("P R N", 256, 96);
    ctx.strokeStyle = "#5c6a74"; ctx.lineWidth = 1.5; ctx.strokeRect(222, 124, 68, 9);
    ctx.fillStyle = "#3cd8f8"; ctx.fillRect(224, 126, 44, 5);
    // ---- the centre screen: a street map with a route ------------------
    const S = ATLAS.sc, x0 = S[0], y0 = S[1], w = S[2], h = S[3];
    ctx.fillStyle = "#0a1015"; ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = "#1f2a33"; ctx.lineWidth = 6;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(x0 + i * 82 + 20, y0); ctx.lineTo(x0 + i * 82 - 30, y0 + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0, y0 + i * 52 + 14); ctx.lineTo(x0 + w, y0 + i * 52 + 34); ctx.stroke();
    }
    ctx.fillStyle = "#12301f"; ctx.fillRect(x0 + 300, y0 + 40, 120, 70);        // a park block
    ctx.fillStyle = "#0e2230"; ctx.fillRect(x0 + 40, y0 + 200, 150, 60);         // water
    ctx.strokeStyle = "#3cd8f8"; ctx.lineWidth = 7; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x0 + 250, y0 + h - 40); ctx.lineTo(x0 + 262, y0 + 190); ctx.lineTo(x0 + 350, y0 + 176);
    ctx.lineTo(x0 + 372, y0 + 70); ctx.stroke();
    ctx.fillStyle = "#ffaa24";
    ctx.beginPath(); ctx.moveTo(x0 + 250, y0 + h - 62); ctx.lineTo(x0 + 238, y0 + h - 30); ctx.lineTo(x0 + 262, y0 + h - 30); ctx.fill();
    // bottom bar: fan + seat-heat marks (icons, no values)
    ctx.fillStyle = "#050809"; ctx.fillRect(x0, y0 + h - 22, w, 22);
    ctx.fillStyle = "#9aa6ae";
    for (let i = 0; i < 4; i++) ctx.fillRect(x0 + 200 + i * 10, y0 + h - 8 - i * 3, 6, 4 + i * 3);
    ctx.fillRect(x0 + 30, y0 + h - 14, 22, 5); ctx.fillRect(x0 + w - 52, y0 + h - 14, 22, 5);
  }
  function screenMat() {
    if (_atlasMat) return _atlasMat;
    let tex = null;
    try {
      if (typeof document !== "undefined" && document.createElement) {
        const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
        const dw = phone ? 256 : ATLAS.W, dh = phone ? 256 : ATLAS.H;
        const paint = function (ctx) {
          ctx.save();
          if (phone) ctx.scale(dw / ATLAS.W, dh / ATLAS.H);
          drawAtlas(ctx);
          ctx.restore();
        };
        if (CBZ.lazyCanvasTexture) {
          tex = CBZ.lazyCanvasTexture(dw, dh, paint, { name: "cabin-screens" });
        } else {
          const cv = document.createElement("canvas");
          cv.width = dw; cv.height = dh;
          const ctx = cv.getContext && cv.getContext("2d");
          if (ctx) { paint(ctx); tex = new THREE.CanvasTexture(cv); }
          if (tex && CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(tex);
        }
      }
    } catch (e) { tex = null; }
    if (!tex) { _atlasMat = sharedMat("interior-screen-v5", 0x04060a, { emissive: 0x0c1e2c, ei: 0.9 }); return _atlasMat; }
    if (THREE.SRGBColorSpace != null) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    _atlasMat = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.92 });
    _atlasMat._shared = true;
    mats.set("interior-atlas", _atlasMat);
    return _atlasMat;
  }
  // a quad facing -Z (the occupants), UVs cut from an atlas rect
  function atlasQuad(w, h, rect, m) {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(Math.PI);                       // face the seats: u runs to the driver's right
    const uv = g.attributes.uv;
    const u0 = rect[0] / ATLAS.W, u1 = (rect[0] + rect[2]) / ATLAS.W;
    const v1 = 1 - rect[1] / ATLAS.H, v0 = 1 - (rect[1] + rect[3]) / ATLAS.H;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) < 0.5 ? u0 : u1, uv.getY(i) < 0.5 ? v0 : v1);
    g.applyMatrix4(m);
    return g;
  }

  // atlas quads → one indexed, packed geometry that KEEPS its uvs
  function quadsGeo(list) {
    let n = 0, ni = 0;
    for (let i = 0; i < list.length; i++) {
      const pc = list[i].attributes.position.count;
      n += pc; ni += list[i].index ? list[i].index.count : pc;
    }
    const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 3), uvs = new Float32Array(n * 2);
    const idx = new Uint16Array(ni);
    let vo = 0, io = 0;
    for (let i = 0; i < list.length; i++) {
      const g = list[i], pc = g.attributes.position.count, o3 = vo * 3;
      pos.set(g.attributes.position.array, o3);
      const ns = g.attributes.normal.array;
      for (let k = 0; k < pc * 3; k++) { const q = Math.round(ns[k] * 127); nrm[o3 + k] = q < -127 ? -127 : q > 127 ? 127 : q; }
      uvs.set(g.attributes.uv.array, vo * 2);
      if (g.index) { const ia = g.index.array; for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo; io += ia.length; }
      else { for (let k = 0; k < pc; k++) idx[io + k] = vo + k; io += pc; }
      vo += pc;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    out.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    if (CBZ.isMobileDevice && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(out, ["normal"]);
    return out;
  }

  /* dressCabin(root, o) -> cabinInfo (also written to root.userData.cabinInfo)
       o.cabW    cabin base width (the glass tub's base width)
       o.zR/zF   cabin base rear/front z
       o.zTR/zTF roof rear/front z (optional; defaults to a 20% rake each end)
       o.roofW   roof width (optional)
       o.beltY   beltline: where the glass starts
       o.roofY   headliner height
       o.floorY  cabin floor pan top
       o.rows    1 / 2 / 3 seat rows (optional; a HINT for an unnamed layout)
       o.seatLayout  (optional) a city/carseats.js kind: coupe2 coupe4 sedan5
                 suv6 suv7 pickup6 van3 van6 cab2. Absent: the style's kind
                 (carseats KIND_BY_STYLE), else read off the cabin box.
       o.doorSpans [[z0,z1],...] the real doors (buildCarDoors) — no card there */
  /* THE CABIN HAS A FAR CUT. Past ~120 m nothing inside a car reads through
     its glass at phone resolution, yet every car kept drawing its baked room
     (up to ~17k verts), its lit screens and its wheel. A geometry tagged
     _cbzFar is skipped by the renderer (vendor/three.r187.js projectObject
     calls self.__cbzFar) past `out` from the camera and comes back inside
     `in`: glass and body stay, the margin keeps it from flickering at the
     line. Instanced pools are not judged here (their object sits at the
     origin); carinstances.js drops the cabin from a car's far-tier proxy. */
  const CABIN_FAR = { out: 34, in: 28 };
  CBZ.cabinFar = CABIN_FAR;
  self.__cbzFar = function (o, cam) {
    if (o.isInstancedMesh) return false;
    const f = o.geometry._cbzFar, e = o.matrixWorld.elements, c = cam.matrixWorld.elements;
    const dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14], d2 = dx * dx + dy * dy + dz * dz;
    const off = o._cbzFarOff === true ? d2 > f.in * f.in : d2 > f.out * f.out;
    o._cbzFarOff = off;
    return off;
  };
  function plainCabinOpts(o) {
    const out = {
      cabW: o.cabW, zR: o.zR, zF: o.zF, zTR: o.zTR, zTF: o.zTF, roofW: o.roofW,
      beltY: o.beltY, roofY: o.roofY, floorY: o.floorY, rows: o.rows,
      seatLayout: o.seatLayout || null, openRear: !!o.openRear, open: !!o.open,
    };
    if (o.doorSpans && o.doorSpans.length) out.doorSpans = o.doorSpans.map(function (s) { return [s[0], s[1]]; });
    return out;
  }
  function dressCabin(root, o, opts) {
    const SEATS = CBZ.carSeats;
    if (!SEATS) return null;
    const styleKey = (opts && opts.style) || _cabinStyle || null;
    const kind = o.seatLayout || (SEATS.KIND_BY_STYLE[styleKey] || null);
    const Lay = SEATS.layout({
      cabW: o.cabW, zR: o.zR, zF: o.zF, zTR: o.zTR, zTF: o.zTF, roofW: o.roofW,
      beltY: o.beltY, roofY: o.roofY, floorY: o.floorY, rows: o.rows,
    }, kind);
    const D = Lay.drive;
    const cabW = D.cabW, halfW = D.halfW, zR = D.zR, zF = D.zF, cl = D.cl, cz = D.cz;
    const beltY = D.beltY, roofY = D.roofY, gh = D.gh, zTR = D.zTR, zTF = D.zTF;
    const roofW = D.roofW, floorY = D.floorY, wallH = D.wallH;
    const dashTopY = D.dashTopY, dashZ = D.dashZ, dashD = D.dashD, fz = D.dashFaceZ;
    const wheelX = D.wheelX, wheelY = D.wheelY, wheelZ = D.wheelZ, wheelR = D.wheelR;
    const cushionY = D.cushionY;
    const seats = Lay.seats, driver = seats[0];
    const RAKE = 0.42;
    const clW = Math.min(0.32, cabW * 0.19), clH = clW * 0.32;
    const clY = dashTopY - clH * 0.1 - (((roomOf(styleKey) || {}).gauges || 0) % 1), clZ = fz - 0.04;      // (gauges: a car with dials of its own; 0.07: they sit 7 cm down its dash)
    const dialsOut = ATLAS.dials.map(function (d) {
      // atlas u runs to the driver's RIGHT (-X): the left dial sits at +X
      return {
        kind: d.kind, max: d.max, a0: ATLAS.a0, a1: ATLAS.a1,
        x: wheelX + clW * 0.5 - (d.cx / ATLAS.W) * clW,
        y: clY + clH * 0.5 - (d.cy / ATLAS.cl[3]) * clH,
        z: clZ - 0.016, r: (d.r / ATLAS.W) * clW,
      };
    });
    const rear = seats.find((s) => s.row === 1);
    const info = {
      // legacy four (occupancy has read these for ages)
      baseY: beltY, peakY: gh, cx: cz, w: cabW,
      floorY: floorY, roofY: roofY, beltY: beltY,
      zRear: zR, zFront: zF, rows: Lay.rows, kind: Lay.kind,
      zRoofRear: zTR,
      cushionY: cushionY, seatX: D.seatX, seatZ: D.seatZ, rearSeatZ: rear ? rear.z : null,
      wheel: { x: wheelX, y: wheelY, z: wheelZ, r: wheelR, rake: RAKE },
      steerName: "cabin_steer",
      cluster: { dials: (roomOf(styleKey) || {}).gauges ? [] : dialsOut },
      dashFaceZ: fz, dashTopY: dashTopY,
      eye: { x: driver.eye.x, y: driver.eye.y, z: driver.eye.z },
      doorX: halfW, windowTopY: roofY - 0.05,
      // THE SEAT MODEL (city/carseats.js), plain JSON so a template clone carries it
      seatLayout: { kind: Lay.kind, rows: Lay.rows, seats: seats, doors: Lay.doors },
      dressed: true,
    };
    root.userData.cabinInfo = info;
    root.userData._cabinSpec = { o: plainCabinOpts(o), style: styleKey };
    // On mobile, defer cabin_room / cabin_screens / cabin_steer until the
    // player actually boards/enters this vehicle (ensureCabin). Saves ~10 MB
    // of hidden interior geometry across traffic templates at boot.
    if (CBZ.isMobileDevice && !(opts && opts.force)) {
      root.userData._cabinBuilt = false;
      return info;
    }
    if (opts && opts.soon && CBZ.inPieces) {
      const u = root.userData; u._cabinBuilt = false;
      u._cabinJob = CBZ.inPieces((function* () { yield* cabinSteps(root, o, Lay, D, false); u._cabinBuilt = true; u._cabinJob = null; yield;
        // (and what the card needs for it: the two programs, the picture of the dials, the corners)
        if (CBZ.shaderQueue) { CBZ.shaderQueue(root, {}); yield; } if (CBZ.uploadSteps) yield* CBZ.uploadSteps(root, { bytes: 1e6 }); })(), { name: "a car's cabin" });
      return info;
    }
    buildCabinMeshes(root, o, Lay, D, !(opts && opts.disposable));
    root.userData._cabinBuilt = true;
    return info;
  }
  function buildCabinMeshes(root, o, Lay, D, sharedGeo) { const it = cabinSteps(root, o, Lay, D, sharedGeo); while (!it.next().done) {} }
  // (the same a piece at a time: ahead, for the car he walks up to, cabinSoon below. It was 20 to 60 ms in the frame he got in, on a Mac)
  function* cabinSteps(root, o, Lay, D, sharedGeo) {
    const own = roomOf(root.userData._cabinSpec && root.userData._cabinSpec.style), theme = Object.assign({}, THEMES[Lay.kind] || THEMES.sedan5, own || {}), TONE = own && own.tone ? Object.assign({}, TONES, own.tone) : TONES;
    const A = cabinAcc();
    const cabW = D.cabW, halfW = D.halfW, zR = D.zR, zF = D.zF, cl = D.cl, cz = D.cz;
    const beltY = D.beltY, roofY = D.roofY, gh = D.gh, zTR = D.zTR, zTF = D.zTF;
    const roofW = D.roofW, floorY = D.floorY, wallH = D.wallH;
    const dashTopY = D.dashTopY, dashZ = D.dashZ, dashD = D.dashD, fz = D.dashFaceZ;
    const wheelX = D.wheelX, wheelY = D.wheelY, wheelZ = D.wheelZ, wheelR = D.wheelR;
    const cushionY = D.cushionY;
    const seats = Lay.seats, driver = seats[0];
    const front = seats.filter((s) => s.row === 0);
    const benchFront = front.length === 3;
    const lastZ = seats[seats.length - 1].z;
    // the B-pillar stands behind the front door. Two doors: a slim one, at the shut line, or none where the roof ends before it
    const fd = (o.doors || []).filter((d) => !d.row)[0], two = !!fd && !(o.doors || []).some((d) => d.row), bpD = two ? 0.05 : 0.10;
    const bpZ = fd ? fd.z0 - bpD * 0.5 - 0.004 : (zTR + zTF) * 0.5, post = !two || bpZ - bpD * 0.5 > zTR;
    const RAKE = 0.42;

    // ---- THE BOX. Sealed on five sides; the sixth is the glass. -----------
    // THE SKIN RULE: the loft glass leans inboard and the windscreen curves,
    // so every piece stays inside |x| <= cabW/2 - 0.05 below the belt and
    // roofW/2 - 0.04 at the roof, or it pokes out through the body.
    A.box(cabW - 0.10, 0.06, cl, 0, floorY - 0.03, cz, TONE.carpet);                       // floor pan
    seats.forEach(function (s) {                                                        // a mat in every footwell
      const z1 = s.row === 0 ? zF - 0.10 : s.z + 0.62, z0 = s.z + 0.12;
      if (z1 - z0 > 0.12) A.rbox(Math.min(0.46, s.w * 0.9), 0.014, z1 - z0, 0.006, s.x, floorY + 0.008, (z0 + z1) * 0.5, TONE.carpet.map((v) => v * 0.8));
    });
    const spans = o.doorSpans && o.doorSpans.length ? o.doorSpans.slice().sort((a, b) => a[0] - b[0]) : null;
    [1, -1].forEach(function (s) {
      const segs = [];
      if (!spans) segs.push([zR + cl * 0.02, zF - cl * 0.02]);
      else {
        let z = zR + 0.02;
        for (let i = 0; i < spans.length; i++) {
          if (spans[i][0] - z > 0.04) segs.push([z, spans[i][0]]);
          z = Math.max(z, spans[i][1]);
        }
        if (zF - 0.02 - z > 0.04) segs.push([z, zF - 0.02]);
      }
      segs.forEach(function (sg) {
        const len = sg[1] - sg[0], zc = (sg[0] + sg[1]) * 0.5, xw = s * (halfW - 0.08);
        A.box(0.06, wallH, len, xw, floorY + wallH * 0.5, zc, TONE.door || TONE.struct);             // card
        if (len < 0.35) return;
        A.rbox(0.06, 0.06, len * 0.9, 0.02, xw - s * 0.05, beltY - 0.06, zc, TONE.trim);  // belt ledge
        A.rbox(0.06, 0.07, Math.min(0.42, len * 0.5), 0.025, xw - s * 0.06, beltY - 0.22, zc, TONE.leather);  // armrest
        A.rbox(0.04, 0.03, 0.12, 0.012, xw - s * 0.04, beltY - 0.13, zc + len * 0.22, TONE.chrome);        // handle
        // the speaker: a grille disc low on the card
        A.ring(0.07, 0.012, mtx(xw - s * 0.035, floorY + 0.16, zc - len * 0.18, 0, s * Math.PI / 2, 0), TONE.trim);
        A.put(new THREE.CircleGeometry(0.066, 14), TONE.grille, mtx(xw - s * 0.034, floorY + 0.16, zc - len * 0.18, 0, -s * Math.PI / 2, 0));
      });
    });
    const fwH = Math.max(0.12, dashTopY - 0.05 - floorY);
    A.box(cabW - 0.12, fwH, 0.07, 0, floorY + fwH * 0.5, zF - 0.05, TONE.struct);          // firewall
    // where the box meets the holes of the doors: a wall at each end of the hole and a floor along its sill, from the
    // jamb in to the box. Without them one sees the tyre past the end of the firewall, and the road beside the carpet
    (o.doors || []).forEach(function (d) {
      if (!d.jamb) return;
      const s = d.side, xi = halfW - 0.075, pos = [], nor = [];
      const quad = function (a, b, y0, y1, n) {
        const c = [xi, y1 == null ? b[1] : y1, b[2]], e = [xi, y0 == null ? a[1] : y0, a[2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
        const out = ((u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2]) * s > 0;
        (out ? [a, b, c, a, c, e] : [a, c, b, a, e, c]).forEach(function (q) { pos.push(q[0] * s, q[1], q[2]); nor.push(n[0], n[1], n[2]); });
      };
      // (all of it goes 3 cm on under the shut door, as its rubber does: the bare sill shone there like daylight)
      const lip = 0.030, sillY = (q) => q[1] - floorY < 0.02 ? q[1] + 0.005 : floorY;      // (a higher sill has its own drop: carbody.js)
      [[d.jamb[0], [0, 0, 1]], [d.jamb[1], [0, 0, -1]]].forEach(function (e) { const L = e[0].map((q) => [q[0] + lip, q[1], q[2] + e[1][2] * 0.004]); for (let i = 0; i + 1 < L.length; i++) if (L[i][0] > xi || L[i + 1][0] > xi) quad(L[i], L[i + 1], null, null, e[1]); });
      const rub = d.jamb[2].map((q) => [q[0], q[1] + 0.005, q[2]]);
      for (let i = 0; i + 1 < rub.length; i++) { const a = rub[i], b = rub[i + 1], A2 = [a[0] + lip, a[1], a[2]], B2 = [b[0] + lip, b[1], b[2]]; [[A2, a, b], [A2, b, B2]].forEach(function (t) { (s > 0 ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]]).forEach(function (q) { pos.push(q[0] * s, q[1], q[2]); nor.push(0, 1, 0); }); }); }
      for (let i = 0; i + 1 < d.jamb[2].length; i++) { const a = d.jamb[2][i], b = d.jamb[2][i + 1]; if (a[0] > xi || b[0] > xi) quad([a[0], sillY(a), a[2]], [b[0], sillY(b), b[2]], floorY - 0.012, floorY - 0.012, [0, 1, 0]); }
      if (!pos.length) return;
      const g = new THREE.BufferGeometry(), ix = [];
      for (let i = 0; i < pos.length / 3; i++) ix.push(i);
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix);
      A.put(g, TONE.carpet);
    });
    // a tailgate car's room runs on to the tail (carbody.js cutLid's box is its
    // cargo floor): no wall across it, or the open gate looks at a bulkhead
    if (!o.openRear) A.box(cabW - 0.12, wallH, 0.07, 0, floorY + wallH * 0.5, zR + 0.05, TONE.struct);      // rear bulkhead
    // headliner: PALE — the biggest surface a camera above the belt sees, and a
    // dark one turns the cabin into a hole
    const roofed = !o.open;                       // (an open car has no headliner, no pillars, no visors and no belts)
    const spine = theme.spine;                     // (doors that take the roof along leave a strip this wide in the middle, and no pillar)
    if (roofed) A.rbox(spine || Math.max(0.4, roofW - 0.10), 0.035, Math.max(0.30, (zTF - zTR) * 0.98), 0.012, 0, roofY - 0.028, (zTR + zTF) * 0.5, TONE.head);

    yield;
    // ---- PILLARS, handles, the sill -------------------------------------
    [1, -1].forEach(function (s) {
      const xIn = s * (halfW - 0.11), xTop = s * (roofW * 0.5 - 0.075);
      // no A-pillar trim: pulled inboard of the curved loft windscreen it read,
      // from both front seats, as a second pale pillar floating in the glass a
      // hand's width from the body's own (measured in the car-showcase FP plates)
      if (roofed) A.bar([xIn, beltY - 0.02, zR + 0.05], [xTop, roofY - 0.065, zTR + 0.01], 0.07, 0.04, TONE.head);   // C-pillar
      if (roofed && !spine && post) A.box(0.045, gh - 0.06, bpD, s * ((halfW - 0.09) + (roofW * 0.5 - 0.07)) * 0.5, beltY + gh * 0.5 - 0.03, bpZ, TONE.head, 0, 0, s * Math.atan2((halfW - 0.09) - (roofW * 0.5 - 0.07), gh));   // B-pillar
      // grab handles over every passenger door
      seats.forEach(function (st) {
        if (st.side !== s || st.isDriver || !roofed || spine) return;
        A.rbox(0.03, 0.028, 0.18, 0.01, s * (roofW * 0.5 - 0.08), roofY - 0.07, st.z + 0.05, TONE.struct);
      });
      A.box(0.065, 0.012, Math.min(1.3, cl * 0.7), s * (halfW - 0.09), floorY + 0.008, cz + 0.05, TONE.trim);   // sill scuff
    });

    yield;
    // ---- SEATS: the model's seats, upholstered --------------------------
    const RECL = -0.2;
    function backHeight(s) {
      const want = Math.max(0.30, Math.min(0.72, beltY + gh * 0.06 - s.cushionY)) * (s.row === 0 ? 1 : 0.9);
      // headrest crown must clear the roof over this row
      const room = (s.roofY - 0.05) - s.cushionY - 0.23;
      return Math.max(0.24, Math.min(want, room / Math.cos(RECL), theme.low || 9));
    }
    function bucket(s) {
      const w = s.w, x = s.x, z = s.z, cy = s.cushionY, bh = backHeight(s);
      // rails + pedestal
      const baseH = Math.max(0.04, cy - 0.10 - floorY);
      A.box(w * 0.7, baseH, 0.40, x, floorY + baseH * 0.5, z, TONE.struct);
      // cushion: a crowned insert between two raised bolsters, a front roll
      A.rbox(w * 0.66, 0.1, 0.44, 0.03, x, cy - 0.05, z + 0.01, theme.insert, 0, 0, 0, 0.018);
      [1, -1].forEach(function (b) {
        A.rbox(w * 0.19, 0.14, 0.47, 0.045, x + b * w * 0.40, cy - 0.035, z, theme.seat);
      });
      A.rbox(w * 0.9, 0.09, 0.09, 0.04, x, cy - 0.07, z + 0.215, theme.seat);
      // backrest in its own reclined frame
      const bf = mtx(x, cy, z - 0.22, RECL, 0, 0);
      const at = (lx, ly, lz, rx, ry, rz) => bf.clone().multiply(mtx(lx, ly, lz, rx, ry, rz));
      A.put(rboxGeo(w * 0.64, bh * 0.94, 0.1, 0.03, 0.012), theme.insert, at(0, bh * 0.49, 0));
      [1, -1].forEach(function (b) {
        A.put(rboxGeo(w * 0.2, bh * 0.92, 0.17, 0.05), theme.seat, at(b * w * 0.40, bh * 0.47, 0.035, 0, -b * 0.28, 0));
      });
      A.put(rboxGeo(w * 0.78, 0.08, 0.13, 0.035), theme.seat, at(0, bh - 0.02, -0.005));      // shoulder roll
      if (!theme.low) A.put(rboxGeo(w * 0.52, 0.17, 0.11, 0.045, 0.01), theme.seat, at(0, bh + 0.14, -0.01)); // headrest
      if (!theme.low) [-0.07, 0.07].forEach(function (px) { A.put(boxGeo(0.014, 0.08, 0.014), TONE.chrome, at(px, bh + 0.03, 0)); });
      A.put(rboxGeo(w * 0.7, bh * 0.9, 0.03, 0.012), TONE.struct, at(0, bh * 0.47, -0.065));  // the seat's back shell
    }
    function bench(row) {
      const rs = seats.filter((s) => s.row === row);
      const s0 = rs[0], cy = s0.cushionY, z = s0.z, bh = Math.min.apply(null, rs.map(backHeight));
      const x0 = Math.max.apply(null, rs.map((s) => s.x + s.w * 0.5)), x1 = Math.min.apply(null, rs.map((s) => s.x - s.w * 0.5));
      const W = x0 - x1, xc = (x0 + x1) * 0.5;
      const baseH = Math.max(0.04, cy - 0.10 - floorY);
      A.box(W * 0.9, baseH, 0.40, xc, floorY + baseH * 0.5, z, TONE.struct);
      A.rbox(W, 0.12, 0.48, 0.04, xc, cy - 0.06, z, theme.seat, 0, 0, 0, 0.012);
      A.rbox(W * 0.98, 0.09, 0.09, 0.04, xc, cy - 0.075, z + 0.225, theme.seat);
      const bf = mtx(xc, cy, z - 0.22, RECL * 0.8, 0, 0);
      const at = (lx, ly, lz) => bf.clone().multiply(mtx(lx, ly, lz));
      A.put(rboxGeo(W, bh, 0.12, 0.04, 0.01), theme.seat, at(0, bh * 0.5, 0));
      rs.forEach(function (s) {
        // each place: an insert panel, a headrest, the seam between places
        A.rbox(s.w * 0.62, 0.012, 0.36, 0.005, s.x, cy + 0.003, z + 0.01, theme.insert);
        A.put(rboxGeo(s.w * 0.6, bh * 0.8, 0.02, 0.008), theme.insert, at(s.x - xc, bh * 0.5, 0.062));
        A.put(rboxGeo(Math.min(0.28, s.w * 0.5), 0.15, 0.1, 0.04, 0.008), theme.seat, at(s.x - xc, bh + 0.12, -0.01));
        [-0.06, 0.06].forEach(function (px) { A.put(boxGeo(0.013, 0.07, 0.013), TONE.chrome, at(s.x - xc + px, bh + 0.025, 0)); });
      });
      // a fold-down centre armrest in the middle place's back
      if (rs.length === 3) A.put(rboxGeo(0.2, 0.07, 0.3, 0.03), theme.seat, at(0, 0.24, 0.12));
    }
    const rowsDone = {};
    seats.forEach(function (s) {
      if (s.bench) { if (!rowsDone[s.row]) { rowsDone[s.row] = true; bench(s.row); } }
      else bucket(s);
      // THE BELT: pillar loop over the outboard shoulder, across the chest to
      // the inboard buckle, and the lap strap. The one object that crosses a
      // first-person frame at the shoulder.
      if (s.side && roofed && !spine) {
        const sg = s.side;
        const inX = s.x - sg * s.w * 0.5;
        const loopX = Math.min(Math.abs(s.x) + s.w * 0.42, (halfW + roofW * 0.5) * 0.5 - 0.10);
        const loop = [sg * loopX, Math.min(s.roofY - 0.10, beltY + 0.26), s.z - 0.30];
        A.bar(loop, [inX + sg * 0.02, s.cushionY + 0.115, s.z - 0.06], 0.048, 0.006, TONE.belt);
        A.bar([s.x + sg * s.w * 0.46, s.cushionY + 0.07, s.z - 0.02], [inX, s.cushionY + 0.10, s.z - 0.08], 0.048, 0.006, TONE.belt);
        A.box(0.03, 0.06, 0.03, loop[0], loop[1], loop[2], TONE.trim);
        A.box(0.034, 0.05, 0.034, inX, s.cushionY + 0.07, s.z - 0.10, TONE.struct, 0, 0, -sg * 0.14);   // buckle
      }
    });
    // behind the last row: a parcel shelf (a saloon) or a cargo floor + cover
    const shelfD = (lastZ - 0.30) - (zR + 0.09);
    if (shelfD > 0.12) {
      A.box(cabW * 0.86, 0.05, shelfD, 0, beltY - 0.06, (lastZ - 0.30 + zR + 0.09) * 0.5, TONE.struct);
    }

    yield;
    // ---- DASH: a deep slab to the glass, a sloped padded top, a rolled
    //      leading edge, a knee wall, and a HOOD over the cluster ----------
    const dW = cabW - 0.12;
    const DASH = TONE.dash || TONE.struct;
    A.box(dW, 0.15, dashD, 0, dashTopY - 0.075, dashZ, DASH);
    A.rbox(dW, 0.04, dashD * 0.96, 0.015, 0, dashTopY - 0.008, dashZ + 0.01, DASH, 0.1);     // top pad, falling to the glass
    A.put(new THREE.CylinderGeometry(0.05, 0.05, dW - 0.02, 10), DASH, mtx(0, dashTopY - 0.035, fz + 0.03, 0, 0, Math.PI / 2));   // the roll
    const kneeH = Math.max(0.10, dashTopY - 0.15 - (floorY + 0.28));
    A.rbox(dW, kneeH, 0.12, 0.03, 0, (dashTopY - 0.15 + floorY + 0.28) * 0.5, fz + 0.12, TONE.struct);
    A.box(dW, 0.022, 0.02, 0, dashTopY - 0.085, fz - 0.004, TONE.trim);                         // satin accent strip
    if (theme.wood) { A.rbox(dW, 0.062, 0.022, 0.008, 0, dashTopY - 0.128, fz - 0.010, theme.wood); A.box(dW, 0.004, 0.006, 0, dashTopY - 0.163, fz - 0.018, TONE.chrome); }
    if (theme.seam) A.box(dW - 0.04, 0.0035, 0.004, 0, dashTopY - 0.062, fz - 0.018, theme.seam);       // the hide is sewn along the roll
    // the cluster: a bezel, the atlas face, and a hood that shades it
    const clW = Math.min(0.32, cabW * 0.19), clH = clW * 0.32;
    const clY = dashTopY - clH * 0.1, clZ = fz - 0.04;
    if (!theme.gauges) {
      A.rbox(clW + 0.04, clH + 0.04, 0.06, 0.018, wheelX, clY, clZ + 0.02, TONE.struct);
      const hood = new THREE.CylinderGeometry(1, 1, 0.17, 14, 1, true, Math.PI / 2, Math.PI);
      hood.rotateX(Math.PI / 2);
      hood.scale((clW + 0.06) * 0.5, clH * 0.75, 1);
      A.put(hood, TONE.struct, mtx(wheelX, clY + 0.005, clZ - 0.03));
    }
    // outer round vents at the dash corners, two slot vents over the screen
    [1, -1].forEach(function (s) {
      const vx = s * cabW * 0.40, m = mtx(vx, dashTopY - 0.055, fz - 0.004, 0, Math.PI, 0);
      A.ring(0.042, 0.009, m, TONE.trim);
      A.put(new THREE.CircleGeometry(0.036, 12), TONE.grille, mtx(vx, dashTopY - 0.055, fz - 0.002, 0, Math.PI, 0));
      A.box(0.06, 0.004, 0.012, vx, dashTopY - 0.055, fz - 0.012, TONE.trim);
      A.rbox(0.12, 0.034, 0.02, 0.008, s * 0.075, dashTopY - 0.035, fz - 0.006, TONE.trim);
      A.box(0.1, 0.02, 0.022, s * 0.075, dashTopY - 0.035, fz - 0.008, TONE.grille);
      // tweeter at the A-pillar foot
      A.ring(0.022, 0.006, mtx(s * (halfW - 0.1), dashTopY + 0.004, zF - 0.10, -Math.PI / 2, 0, 0), TONE.trim);
    });
    // glovebox on the side away from the wheel
    const gx = -Math.sign(wheelX || 1) * Math.min(0.42, cabW * 0.24);
    A.box(0.38, 0.012, 0.015, gx, dashTopY - 0.12, fz - 0.004, TONE.grille);
    A.box(0.06, 0.018, 0.022, gx - Math.sign(gx) * 0.12, dashTopY - 0.105, fz - 0.012, TONE.trim);
    yield;
    // ---- CENTRE STACK: screen housing, climate row, down to the console --
    const scW = Math.min(0.28, cabW * 0.16), scH = scW * 0.6;
    const scY = dashTopY - 0.075 - scH * 0.1, scZ = fz - (own ? 0.044 : 0.018);
    // housing and glass share ONE frame, so the tilted glass can never dip into its bezel
    const scF = mtx(0, scY, scZ, -0.12, -0.15 * Math.sign(wheelX || 1), 0);
    if (!theme.radio) A.put(rboxGeo(scW + 0.03, scH + 0.03, 0.035, 0.01), TONE.struct, scF.clone().multiply(mtx(0, 0, 0.012)));
    const stackTop = dashTopY - 0.15, stackBot = benchFront ? floorY + 0.18 : cushionY + 0.02;
    if (stackTop - stackBot > 0.08) {
      A.rbox(0.30, stackTop - stackBot, 0.14, 0.03, 0, (stackTop + stackBot) * 0.5, fz + 0.03, TONE.struct);
      [-0.08, 0, 0.08].forEach(function (kx, i) {
        const ky = stackTop - 0.05;
        if (i === 1) A.box(0.032, 0.025, 0.012, 0, ky, fz - 0.045, [1.8, 0.5, 0.45]);   // hazard
        else A.ring(0.018, 0.007, mtx(kx, ky, fz - 0.045, 0, Math.PI, 0), TONE.trim);
      });
    }
    if (!benchFront) {
      // ---- CONSOLE between two buckets: tunnel, shifter, cups, armrest --
      const cz0 = fz + 0.02, cz1 = driver.z - 0.28;
      const conW = Math.max(0.16, Math.min(0.24, Math.abs(front[0].x - front[front.length - 1].x) - front[0].w - 0.02));
      const conTop = cushionY + 0.07;
      A.rbox(conW, conTop - floorY, cz0 - cz1, 0.02, 0, (conTop + floorY) * 0.5, (cz0 + cz1) * 0.5, TONE.struct);
      const shZ = driver.z + 0.14;
      if (!theme.gate) {                                                                         // (a car with a gate of its own brings its own lever)
      A.rbox(conW * 0.8, 0.012, 0.16, 0.004, 0, conTop + 0.006, shZ, TONE.trim);                 // gate plate
      A.rbox(0.07, 0.05, 0.08, 0.025, 0, conTop + 0.03, shZ, TONE.leather);                      // boot
      A.box(0.018, 0.07, 0.018, 0, conTop + 0.08, shZ, TONE.chrome, -0.15);                       // lever
      A.rbox(0.05, 0.05, 0.06, 0.02, 0, conTop + 0.12, shZ - 0.01, TONE.leather, 0, 0, 0, 0.01);  // knob
      [-0.035, 0.035].forEach(function (dz) {
        A.ring(0.034, 0.006, mtx(0, conTop + 0.004, driver.z + dz - 0.02, -Math.PI / 2, 0, 0), TONE.trim);
        A.put(new THREE.CircleGeometry(0.03, 12), TONE.grille, mtx(0, conTop + 0.002, driver.z + dz - 0.02, -Math.PI / 2, 0, 0));
      });
      }
      A.rbox(conW * 0.95, 0.05, 0.30, 0.022, 0, conTop + 0.03, driver.z - 0.16, theme.seat, 0, 0, 0, 0.01);   // armrest lid
    } else {
      // a bench cab shifts on the column
      A.bar([wheelX - 0.05, wheelY - 0.03, wheelZ + 0.10], [wheelX - 0.20, wheelY - 0.07, wheelZ + 0.02], 0.016, 0.016, TONE.chrome);
      A.rbox(0.03, 0.03, 0.03, 0.012, wheelX - 0.205, wheelY - 0.072, wheelZ + 0.018, TONE.leather);
    }

    yield;
    // ---- THE COLUMN and its stalks (static); the wheel itself is live ------
    const colF = mtx(wheelX, wheelY, wheelZ, RAKE, 0, 0);
    const col = (lx, ly, lz, rx, ry, rz) => colF.clone().multiply(mtx(lx, ly, lz, rx, ry, rz));
    A.put(rboxGeo(0.08, 0.08, 0.30, 0.03), TONE.struct, col(0, 0, 0.19));
    A.put(rboxGeo(0.13, 0.09, 0.08, 0.035), TONE.struct, col(0, -0.005, 0.07));          // shroud
    [1, -1].forEach(function (s) {
      A.put(boxGeo(0.11, 0.016, 0.016), TONE.struct, col(s * 0.10, -0.01, 0.07, 0, 0, s * 0.2));
      A.put(rboxGeo(0.026, 0.022, 0.022, 0.008), TONE.trim, col(s * 0.155, 0.0, 0.07));
    });

    // ---- PEDALS in the driver's well -----------------------------------
    A.box(0.07, 0.08, 0.02, wheelX - 0.05, floorY + 0.11, zF - 0.09, TONE.pedal, 0.22);          // brake
    A.box(0.018, 0.10, 0.03, wheelX - 0.05, floorY + 0.17, zF - 0.07, TONE.struct, 0.22);
    A.box(0.045, 0.12, 0.018, wheelX + 0.07, floorY + 0.095, zF - 0.09, TONE.pedal, 0.22);       // throttle
    A.box(0.016, 0.10, 0.03, wheelX + 0.07, floorY + 0.16, zF - 0.07, TONE.struct, 0.22);
    A.box(0.06, 0.14, 0.02, wheelX + 0.17, floorY + 0.09, zF - 0.11, TONE.struct, 0.25);         // dead pedal

    yield;
    // ---- HEADER: mirror, visors, dome ------------------------------------
    if (roofed) { A.rbox(0.26, 0.075, 0.045, 0.02, 0, roofY - 0.10, zTF - 0.02, TONE.struct);                  // mirror housing
    A.box(0.24, 0.062, 0.008, 0, roofY - 0.10, zTF - 0.045, TONE.mirror);                         // its glass
    A.box(0.03, 0.06, 0.05, 0, roofY - 0.06, zTF + 0.01, TONE.struct);                            // mount stem
    [1, -1].forEach(function (s) {
      A.rbox(roofW * 0.34, 0.025, 0.17, 0.01, s * roofW * 0.24, roofY - 0.062, zTF - 0.05, TONE.head, -0.10);   // stowed visor
      A.box(0.012, 0.02, 0.05, s * roofW * 0.07, roofY - 0.058, zTF - 0.05, TONE.trim);          // its clip
    });
    A.rbox(0.18, 0.022, 0.13, 0.008, 0, roofY - 0.038, zTF - 0.16, TONE.struct);                 // dome console
    [-0.05, 0.05].forEach(function (lx) { A.box(0.038, 0.006, 0.045, lx, roofY - 0.05, zTF - 0.16, TONE.lamp); });
    if (Lay.rows > 1) A.box(0.12, 0.006, 0.08, 0, roofY - 0.035, Lay.seats[Lay.seats.length - 1].z + 0.1, TONE.lamp); }   // rear dome lamp

    yield;
    // ---- BAKE: the room is one mesh ----------------------------------------
    const roomGeo = yield* bakeSteps(A, { floorY: floorY, roofY: roofY, dashTopY: dashTopY, dashFaceZ: fz, cushionY: cushionY, zF: zF, halfW: halfW }, sharedGeo);
    roomGeo._cbzFar = CABIN_FAR;
    const room = new THREE.Mesh(roomGeo, cabinMat());
    room.name = "cabin_room";
    room.castShadow = false;
    room.userData.noSeal = true;
    root.add(room);

    yield;
    // ---- THE LIT GLASS: cluster face + centre screen, one mesh ---------------
    const lit = [
      theme.gauges ? null : atlasQuad(clW, clH, ATLAS.cl, mtx(wheelX, clY, clZ - 0.012)),
      theme.radio ? null : atlasQuad(scW, scH, ATLAS.sc, scF.clone().multiply(mtx(0, 0, -0.008))),    // (an old car has a radio there, not a picture)
    ].filter(Boolean);
    if (lit.length) {
      const glassGeo = quadsGeo(lit);
      if (sharedGeo) glassGeo._shared = true;
      glassGeo._cbzFar = CABIN_FAR;
      const glassM = new THREE.Mesh(glassGeo, screenMat());
      glassM.name = "cabin_screens";
      glassM.castShadow = false;
      glassM.userData.noSeal = true;
      glassM.userData.carScreen = 0.03;
      root.add(glassM);
    }

    yield;
    // ---- THE WHEEL: a live group so it can turn ----------------------------
    const W = cabinAcc();
    if (theme.wheel) theme.wheel(W, { r: wheelR, mtx: mtx, box: boxGeo, TONE: TONE, theme: theme });        // a car that brings its own: hands lie at x = r and -r
    else {
    W.ring(wheelR, theme.rim ? 0.017 : 0.024, null, theme.rim || TONE.leather);                                                // the rim
    if (theme.seam) W.ring(wheelR - 0.0225, 0.0022, null, theme.seam);                         // and its thread, on the inside, where a hand feels it
    if (theme.badge) { W.put(new THREE.CylinderGeometry(0.021, 0.021, 0.006, theme.badge.sides || 6), theme.badge.tone, mtx(0, 0.004, -0.037, Math.PI / 2, 0, 0)); W.ring(0.024, 0.0022, mtx(0, 0.004, -0.037, 0, 0, 0), TONE.chrome); }
    W.rbox(0.12, 0.10, 0.06, 0.03, 0, 0, 0.012, TONE.struct);                                 // hub
    W.rbox(0.09, 0.07, 0.02, 0.012, 0, 0, -0.025, TONE.leather);                              // horn pad
    if (theme.spokes) for (let i = 0; i < 3; i++) { const a = i * 2.0944 - Math.PI / 2, m = (r, w, z, t) => mtx(Math.cos(a) * r, Math.sin(a) * r, z, 0, 0, a); W.put(boxGeo(wheelR * 0.86, 0.036, 0.004), theme.spokes, m(wheelR * 0.54, 0, 0.004)); for (let k = 0; k < 3; k++) W.put(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0062, 8).rotateX(Math.PI / 2), TONE.grille, m(wheelR * (0.40 + k * 0.17), 0, 0.004)); }      // (drilled alloy, three of them)
    else [1, -1].forEach(function (s) {
      W.rbox(wheelR * 0.86, 0.034, 0.022, 0.01, s * wheelR * 0.5, -0.01, 0.004, TONE.struct); // 3 and 9 o'clock spokes
      W.rbox(0.03, 0.03, 0.012, 0.008, s * wheelR * 0.42, -0.005, -0.012, TONE.trim);        // spoke buttons
    });
    if (!theme.spokes) W.rbox(0.035, wheelR * 0.8, 0.02, 0.01, 0, -wheelR * 0.52, 0.006, TONE.struct);          // 6 o'clock spoke
    }
    const wheelGeo2 = yield* bakeSteps(W, { floorY: -0.6, roofY: 0.6, dashTopY: 10, dashFaceZ: 10, cushionY: -10, zF: 10, halfW: 10 }, sharedGeo);
    wheelGeo2._cbzFar = CABIN_FAR;
    const steer = new THREE.Group();
    steer.name = "cabin_steer";
    steer.position.set(wheelX, wheelY, wheelZ);
    steer.rotation.x = RAKE;
    const spin = new THREE.Group();
    spin.name = "cabin_steer_spin";
    steer.add(spin);
    const wheelMesh = new THREE.Mesh(wheelGeo2, cabinMat());
    wheelMesh.castShadow = false;
    wheelMesh.userData.noSeal = true;
    spin.add(wheelMesh);
    root.add(steer);
  }

  // Mobile on-demand cabin build (on board/enter/cockpit) & >30 m exit disposal
  const _mobCabins = [];
  function disposeCabinVis(vis) {
    if (vis && vis.userData && vis.userData._cabinJob) { vis.userData._cabinJob.finish(); }
    if (!vis || !vis.userData || !vis.userData._cabinBuilt) return;
    const names = ["cabin_room", "cabin_screens", "cabin_steer"];
    for (let i = 0; i < names.length; i++) {
      const ch = vis.getObjectByName(names[i]);
      if (!ch) continue;
      if (ch.parent) ch.parent.remove(ch);
      ch.traverse(function (o) {
        if (o.isMesh && o.geometry && !o.geometry._shared) {
          try { o.geometry.dispose(); } catch (e) {}
        }
      });
    }
    vis.userData._cabinBuilt = false;
  }
  function ensureCabin(carOrVis, soon) {
    if (!carOrVis) return false;
    const isObj = !!carOrVis.isObject3D;
    const car = isObj ? null : carOrVis;
    const vis = isObj ? carOrVis : (car._playerCarVisual || (car.group && car.group.userData && car.group.userData.carVisual));
    if (!vis || !vis.userData) return false;
    if (vis.userData._cabinJob) { if (soon) return true; vis.userData._cabinJob.finish(); }        // (begun as he walked up: the rest of it now)
    if (vis.userData._cabinBuilt) return true;
    const spec = vis.userData._cabinSpec;
    if (!spec || !spec.o) return false;
    dressCabin(vis, spec.o, { force: true, style: spec.style, disposable: !!CBZ.isMobileDevice, soon: soon === true });
    if (CBZ.isMobileDevice) {
      let found = false;
      for (let i = 0; i < _mobCabins.length; i++) if (_mobCabins[i].vis === vis) { _mobCabins[i].car = car || _mobCabins[i].car; found = true; break; }
      if (!found) _mobCabins.push({ car: car, vis: vis });
    }
    return true;
  }
  CBZ.ensureCabin = ensureCabin;
  if (CBZ.onUpdate && CBZ.isMobileDevice) {
    let _cabSweepT = 0, _soonT = 0;
    CBZ.onUpdate(42.5, function (dt) {
      const P = CBZ.player;
      if (P && P.driving && P._vehicle) ensureCabin(P._vehicle);
      if (active) ensureCabin(active);
      /* THE CAR HE WALKS UP TO IS READY WHEN HE GETS IN: its cabin, and the sound of its engine, which is laid down pulse by
         pulse. Both were made in the frame he took the wheel: 183 to 311 ms (looks/shopw). */
      if ((_soonT -= dt || 0.016) <= 0) {
        _soonT = 0.3; let c = null, bd = 49;
        if (P && P.pos && !P.driving && !P.dead && !P._aircraft) for (const q of CBZ.cityCars || []) { if (!q || !q.pos || q.dead || q._deferred || !q.group || q.boat) continue; const dx = q.pos.x - P.pos.x, dz = q.pos.z - P.pos.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; c = q; } }
        if (c) { ensureCabin(c, true); if (CBZ.carAudio && CBZ.carAudio.soon && CBZ.carVoice) CBZ.carAudio.soon(CBZ.carVoice(c)); }
      }
      if (!_mobCabins.length) return;
      _cabSweepT += dt || 0.016;
      if (_cabSweepT < 0.75) return;
      _cabSweepT = 0;
      const px = P && P.pos ? P.pos.x : 0, pz = P && P.pos ? P.pos.z : 0;
      const curCar = (P && P.driving && P._vehicle) ? P._vehicle : active;
      for (let i = _mobCabins.length - 1; i >= 0; i--) {
        const it = _mobCabins[i], c = it.car, v = it.vis;
        if (!v || !v.parent) { disposeCabinVis(v); _mobCabins.splice(i, 1); continue; }
        if (c && c === curCar) continue;
        const cp = (c && c.pos) ? c.pos : (v.parent && v.parent.position);
        if (!cp || Math.hypot(px - cp.x, pz - cp.z) > 30) {
          disposeCabinVis(v);
          _mobCabins.splice(i, 1);
        }
      }
    });
  }

  /* LIVE PARTS for the car the player sits in (city/vehicles.js hangs these
     on the cabin while he is in it and takes them off when he leaves):
       needles  two thin lit bars, pivoting on the cluster dials
       hands    systems/fphands.js's hands closed on the rim, parented to the
                wheel's spin group so they turn with it; the ARMS are not —
                they hang off the steer group and are solved every tick from
                the driver's shoulders (the arms of the rig are at the lens in
                first person and have to be hidden, see seatDriver)
     Materials are the rig's OWN (skin, sleeve) passed in, never cloned. */
  // the builder itself, for a body built outside this file and for node checks
  CBZ.carDressCabin = function (root, o, style) {
    const was = _cabinStyle;
    if (style) _cabinStyle = style;
    try { return dressCabin(root, o); } finally { _cabinStyle = was; }
  };
  const needleMat = () => sharedMat("cabin-needle", 0x330c0c, { emissive: 0xff5a3a, ei: 1.0 });
  CBZ.carCabinNeedles = function (ci) {
    if (!ci || !ci.cluster || !ci.cluster.dials) return null;
    const g = new THREE.Group();
    g.name = "cabin_needles";
    ci.cluster.dials.forEach(function (d) {
      const piv = new THREE.Group();
      piv.position.set(d.x, d.y, d.z);
      const len = d.r * 0.86;
      const geo = new THREE.BoxGeometry(len, Math.max(0.002, d.r * 0.07), 0.003);
      geo.translate(len * 0.5, 0, 0);
      const m = new THREE.Mesh(geo, needleMat());
      m.castShadow = false;
      piv.add(m);
      piv.userData.dial = { kind: d.kind, max: d.max, a0: d.a0, a1: d.a1 };
      g.add(piv);
    });
    return g;
  };
  /* THE DRIVER'S HANDS. They used to be a rounded box on the rim with a
     forearm box parented to the SPINNING wheel group, so the whole arm turned
     with the rim like a clock hand — at full lock the right elbow stood up in
     the windscreen. Now: fphands' real hands closed round the rim (they DO
     turn with it), and two arms that do NOT — each is solved every tick from
     the driver's shoulder to the wrist with the elbow down and out on its own
     side, so the forearms follow the hands round the wheel and never cross.
     Returns the hands group (goes on the spin group); `userData.arms` goes on
     the steer group; `userData.tick(spin, shoulders)` poses the arms. */
  const WHEEL_POSE = { wrap: 0.021, thumb: [[-0.34, -0.66, -0.67], [-0.12, -0.96, -0.24], [0.18, -0.62, -0.76]], cup: 0.005, name: "rim" };
  /* WHAT THE DRIVER WEARS. The cabin arms used to borrow the RIG's own
     materials (skinSlots.armsLower / arms / hands). A worn garment there is
     clothes.js's painted ATLAS material — a canvas laid out for the body's
     limb UVs — so on fphands' forearm chart, the upper-arm tube, the elbow
     ball and the UV-less cuff it sampled four unrelated corners of the
     atlas: white and grey patches that broke apart at the elbow. And
     "sleeved" was an atlas's white vs the skin, decided once at build. Now
     the car is what every other first-person arm already is (fpsmode,
     cockpit, the pickup lens): its own flat materials, coloured every tick
     from fphands.dressOf off the live body (gloves, heritage skin, a change
     of clothes at the wheel all come through), sleeved by the same rule. */
  const DRIVER_MATS = { skin: null, fore: null, upper: null, hex: [-1, -1, -1], sleeved: false };
  function driverMats() {
    if (!DRIVER_MATS.skin) ["skin", "fore", "upper"].forEach(function (k) {
      const m = new THREE.MeshLambertMaterial({ color: 0xd6a57e });
      m._shared = true;                     // one set for every car: never disposed
      DRIVER_MATS[k] = m;
    });
    return DRIVER_MATS;
  }
  function dressDriverArms() {
    const FPH = CBZ.fpHands, M = driverMats();
    const d = FPH && FPH.dressOf ? FPH.dressOf(CBZ.playerChar, { skin: 0xd6a57e, sleeve: 0x46503c }) : null;
    if (!d) return M;
    const want = [d.hand, d.fore, d.upper];
    ["skin", "fore", "upper"].forEach(function (k, i) {
      if (M.hex[i] !== want[i]) { M.hex[i] = want[i]; M[k].color.setHex(want[i]); }
    });
    M.sleeved = !!d.sleeved;
    return M;
  }
  CBZ.carCabinHands = function (rimR) {
    const FPH = CBZ.fpHands;
    const g = new THREE.Group();
    g.name = "cabin_hands";
    const arms = new THREE.Group();
    arms.name = "cabin_arms";
    g.userData.arms = arms;
    if (!FPH) return g;
    const R = rimR || 0.18, K = 1.08, TH = 0.22;
    const MT = dressDriverArms(), skin = MT.skin;
    const rig = [];
    [-1, 1].forEach(function (x) {
      // x = car-local side; the driver's RIGHT is -X, so the right hand is on -X
      const side = x < 0 ? 1 : -1;
      const c = Math.cos(TH), s = Math.sin(TH);
      const radial = new THREE.Vector3(x * c, s, 0);
      const tangentUp = new THREE.Vector3(-x * s, c, 0);
      // back of the hand OUTWARD and a touch forward: the fingers then run forward
      // over the rim from the outside and the wrist sits behind it, toward the driver
      const dorsal = radial.clone().add(new THREE.Vector3(0, 0.05, 0.2));
      const hand = FPH.attachGrip(g, {
        side: side, pose: WHEEL_POSE, scale: K,
        center: new THREE.Vector3(x * R * c, R * s, 0), axis: tangentUp, dorsal: dorsal,
      }, skin);
      hand.castShadow = false;
      const arm = FPH.makeArm({ fore: MT.fore, upper: MT.upper }, side);
      arms.add(arm);
      rig.push({ x: x, side: side, hand: hand, arm: arm });
    });
    const W = new THREE.Vector3(), E = new THREE.Vector3(), Q = new THREE.Quaternion();
    const Sa = [0, 0, 0], Wa = [0, 0, 0], pole = [0, -1, -0.3];
    g.userData.tick = function (spin, shoulders) {
      const sleeved = dressDriverArms().sleeved;
      for (let i = 0; i < rig.length; i++) {
        const r = rig[i], S = shoulders[r.x < 0 ? 0 : 1];
        W.copy(r.hand.position).applyQuaternion(spin.quaternion);
        Q.copy(spin.quaternion).multiply(r.hand.quaternion);
        Sa[0] = S.x; Sa[1] = S.y; Sa[2] = S.z; Wa[0] = W.x; Wa[1] = W.y; Wa[2] = W.z;
        pole[0] = r.x * 0.8;
        const e = FPH.math.solveElbow(Sa, Wa, pole, 0.29, 0.27);
        E.set(e[0], e[1], e[2]);
        FPH.poseArm(r.arm, W, E, S, Q, K, sleeved);
      }
    };
    return g;
  };

  /* shadeCabin — the light a cabin has, baked into its vertices.
     This is a LAMBERT world with no bounce and no occlusion budget, and a
     cabin is a roofed room: the sun cannot reach any surface in it, so every
     one of them renders at the ambient floor plus the flat emissive lift the
     cabin material carries. A real interior is read by GRADIENTS: the
     headliner is bright, the footwell is black, an upward face catches the
     sky through the glass, a downward face is in its own shadow, and the well
     under the dash is a cave. Each vertex gets that shade from its height,
     its normal and where it sits, times its piece's TONE (value and hue). */
  const _sv = new THREE.Vector3(), _sn = new THREE.Vector3();
  function shadeCabin(pieces, f) {
    const span = Math.max(0.3, f.roofY - f.floorY);
    for (let p = 0; p < pieces.length; p++) {
      const geo = pieces[p].geo, tone = pieces[p].tone;
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      const n = pos.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        _sv.fromBufferAttribute(pos, i);
        _sn.fromBufferAttribute(nor, i);
        const t = Math.max(0, Math.min(1, (_sv.y - f.floorY) / span));
        let s = 0.42 + 0.80 * t;                                   // floor dark, headliner bright
        if (_sn.y > 0) s += 0.22 * _sn.y;                          // catches the sky
        else s -= 0.28 * -_sn.y;                                   // its own shadow underneath
        s += 0.10 * Math.abs(_sn.x);                               // side glass light
        if (_sv.z > f.dashFaceZ + 0.02 && _sv.y < f.dashTopY - 0.08) s *= 0.68;   // the cave under the dash
        if (_sv.y < f.cushionY - 0.03) s *= 0.72;                                  // the well under a seat
        if (Math.abs(_sv.x) > f.halfW - 0.12 && _sv.y < f.floorY + 0.10) s *= 0.75;
        s = Math.max(0.22, Math.min(1.35, s));
        col[i * 3] = s * tone[0]; col[i * 3 + 1] = s * tone[1]; col[i * 3 + 2] = s * tone[2];
      }
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
  }

  /* ============================================================
     ROAD BODIES — one lofted-shell generator, one spec row per class.

     OWNER: "completely improving car ... it's going to look freaking car."
     The old road car was a flat-sided extruded prism + a trapezoid glass
     tub + ~30 slabs (hood clamshell, roof cap, pillar bars, rocker strips,
     splitter, brows), flat-shaded, with the wheels parked beside the flanks.
     It is gone. Every road body — sedan, hatch, crossover, SUV, pickup,
     sports/super, muscle, lowrider and the van's cab — is ONE sectional
     loft from city/carbody.js (curved hood, crowned roof, tumblehome, raked
     glass that IS the shell, round arches the tyres sit in) and the numbers
     below are the only thing that differs between classes.

     Row fields (metres; car frame +z = nose):
       L W        length, body width at the fenders
       FO WB      front overhang (bumper to front axle), wheelbase
       R WW gap   tyre radius, tyre width, arch clearance
       yB         rocker bottom (ride), nL/tL overhang lift of the valance
       cowl rf rr deck   windshield base / roof front / roof rear / deck
                  line, as z measured from the FRONT AXLE (negative = aft)
       yN yC yD yT      hood leading edge / cowl / deck line / tail edge heights
       roof       roof centre height (= overall height)
       tum        tumblehome (roof rail x / glass base x)
       rcN rcT    bumper plan corner radius
       bulge tuck fender flare / waist
       doors      1 (coupe) or 2 per side;  bp  B-pillar z from the front axle
       sgR        side-glass rear limit (z from front axle; paint behind)
       dp dpW     extra black pillar strips (C-pillars), z from front axle, and how wide
       rwip       a wiper on the tailgate's glass
       rows       seat rows handed to the cabin (3 = six seats)
       roll hoodBow   nose roll-off of the hood edge / hood bow (m)
       fp         fender peak: hood edge rises, centre sinks, over the front wheel
       cl cy      character line: M point proud by cl (m) at cy of the flank height
       shIn shD   shoulder inset / drop (a flatter shelf = a brighter crease)
       bgR        back-glass rear limit (z from front axle): paint behind it —
                  a mid-engine car's sloping engine cover, the wedge truck's sail
       cwD        cowl grille depth (shallow on a low, raked sports hood)
       lid        rear shut line: "boot" | "gate" | "engine"
       ant duct fuel  shark-fin antenna / depth of a mid-engined car's side duct / fuel flap (default on)
       ends           how nose and tail are bowed (carbody.js): { n: { bow, p, prof: [[y, back]..] }, t }
       dish sillH sillOut dome   the hollow of the door / the sill's height and stand / the rise of the hood's middle
  ============================================================ */
  const BODY = {
    // -- sedans (the taxi is a livery on tesla-3; the police cruisers have their own rows below) --
    // Model 3: 4.69 L, 2.875 WB, 1.44 H, overhangs 0.84 / 0.97, a short
    // boot lid, the screen base well forward, small fender humps
    "tesla-3":   { L: 4.69, W: 1.85, FO: 0.84, WB: 2.875, R: 0.335, WW: 0.235, gap: 0.04, yB: 0.15, nL: 0.08, tL: 0.10,
                   cowl: -0.44, rf: -1.38, rr: -2.32, deck: -3.10, yN: 0.68, yC: 0.97, yD: 1.02, yT: 0.96, roof: 1.44,
                   tum: 0.80, rcN: 0.30, rcT: 0.26, bulge: 0.02, tuck: 0.012, doors: 2, bp: -1.55, sgR: -2.55, rows: 2,
                   hoodC: 0.04, roofC: 0.05, winF: 0.25, winR: 0.7, eTN: 0.06, eTT: 0.03, roll: 0.05, fp: 0.02,
                   ends: { n: { bow: 0.17, p: 2.3, prof: [[0.18, 0.07], [0.30, 0.015], [0.44, 0], [0.56, 0.012], [0.65, 0.05], [0.73, 0.13]] }, t: { bow: 0.12, p: 2.6, prof: [[0.22, 0.09], [0.34, 0.02], [0.48, 0], [0.62, 0.02], [0.72, 0.05], [0.86, 0.055], [0.95, 0.035], [1.0, 0.055]] } },
                   lid: "boot", ant: true },
    "tesla-s":   { L: 4.97, W: 1.96, FO: 0.93, WB: 2.96, R: 0.35, WW: 0.245, gap: 0.04, yB: 0.15, nL: 0.08, tL: 0.10,
                   cowl: -0.52, rf: -1.46, rr: -2.35, deck: -3.40, yN: 0.66, yC: 0.97, yD: 1.02, yT: 0.96, roof: 1.44,
                   tum: 0.79, rcN: 0.32, rcT: 0.28, bulge: 0.022, tuck: 0.012, doors: 2, bp: -1.60, sgR: -2.62, rows: 2,
                   hoodC: 0.04, roofC: 0.05, winF: 0.25, winR: 0.9, eTN: 0.06, eTT: 0.03, roll: 0.05, fp: 0.025,
                   ends: { n: { bow: 0.19, p: 2.2, prof: [[0.18, 0.08], [0.30, 0.015], [0.43, 0], [0.54, 0.012], [0.63, 0.055], [0.71, 0.14]] }, t: { bow: 0.13, p: 2.5, prof: [[0.22, 0.09], [0.34, 0.02], [0.48, 0], [0.62, 0.02], [0.72, 0.06], [0.86, 0.065], [0.95, 0.035], [1.0, 0.055]] } },
                   lid: "boot", ant: true },
    // the Vista (city/carvista.js), and the Metro Cab, which is one: 4.68 m, the engine
    // across the front, the roof as long as five people need it, a short high boot
    vista:       { L: 4.68, W: 1.80, FO: 0.93, WB: 2.70, R: 0.318, WW: 0.205, gap: 0.045, yB: 0.16, nL: 0.06, tL: 0.10,
                   cowl: -0.42, rf: -1.32, rr: -2.44, deck: -3.04, yN: 0.735, yC: 0.985, yD: 1.035, yT: 1.00, roof: 1.455,
                   tum: 0.83, rcN: 0.12, rcT: 0.12, bulge: 0.014, tuck: 0.008, doors: 2, bp: -1.44, sgR: -2.52, rows: 2,
                   hoodC: 0.045, roofC: 0.045, winF: 0.25, winR: 0.45, eTN: 0.055, eTT: 0.04, roll: 0.055, fp: 0.010,
                   cl: 0.007, cy: 0.62, lid: "boot", ant: false, fuel: false, seats: "sedan5" },
    // the Kanzler (city/carkanzler.js): 5.36 m, three boxes, the front axle far ahead
    // of the doors, the rear door longer than the front one, a boot with a level lid
    kanzler:     { L: 5.36, W: 1.95, FO: 0.86, WB: 3.24, R: 0.37, WW: 0.255, gap: 0.032, yB: 0.15, nL: 0.05, tL: 0.09,
                   cowl: -0.60, rf: -1.46, rr: -3.02, deck: -3.70, yN: 0.80, yC: 0.985, yD: 1.025, yT: 0.975, roof: 1.49,
                   tum: 0.81, rcN: 0.16, rcT: 0.15, bulge: 0.012, tuck: 0.006, doors: 2, bp: -1.64, sgR: -2.96, rows: 2,
                   hoodC: 0.05, roofC: 0.05, deckC: 0.03, winF: 0.22, winR: 0.32, eTN: 0.05, eTT: 0.045, roll: 0.045, hoodBow: 0.03, fp: 0.012,
                   shIn: 0.062, shD: 0.045, cl: 0.004, cy: 0.72, lid: "boot", ant: false, fuel: false, seats: "salon4" },
    // -- compact hatch (Golf: 4.28 L, 2.64 WB, 1.46 H) --
    hatch:       { lip: { d: 0.17, w: 0.99 }, L: 4.20, W: 1.79, FO: 0.84, WB: 2.62, R: 0.315, WW: 0.215, gap: 0.04, yB: 0.16, nL: 0.08, tL: 0.10,
                   cowl: -0.50, rf: -1.34, rr: -2.66, deck: -3.26, yN: 0.72, yC: 0.99, yD: 1.02, yT: 1.00, roof: 1.47,
                   tum: 0.84, rcN: 0.26, rcT: 0.18, bulge: 0.018, tuck: 0.01, doors: 2, bp: -1.32, sgR: -2.78, rows: 2,
                   hoodC: 0.045, roofC: 0.045, winF: 0.25, winR: 0.2, eTN: 0.05, eTT: 0.02, roll: 0.05, fp: 0.012,
                   ends: { n: { bow: 0.15, p: 2.5, prof: [[0.20, 0.06], [0.32, 0.012], [0.46, 0], [0.58, 0.012], [0.70, 0.04], [0.77, 0.10]] }, t: { bow: 0.07, p: 2.8, prof: [[0.24, 0.06], [0.36, 0.012], [0.50, 0], [0.60, 0.015], [0.68, 0.04], [0.90, 0.07], [1.04, 0.12]] } },
                   lid: "gate", ant: true },
    // -- crossovers / SUVs --
    "tesla-y":   { L: 4.75, W: 1.92, FO: 0.90, WB: 2.89, R: 0.36, WW: 0.255, gap: 0.045, yB: 0.23, nL: 0.08, tL: 0.10,
                   cowl: -0.52, rf: -1.48, rr: -2.62, deck: -3.55, yN: 0.81, yC: 1.07, yD: 1.10, yT: 1.08, roof: 1.62,
                   tum: 0.81, rcN: 0.30, rcT: 0.24, bulge: 0.022, tuck: 0.01, doors: 2, bp: -1.58, sgR: -2.95, rows: 2,
                   hoodC: 0.04, roofC: 0.05, winF: 0.25, winR: 0.8, eTN: 0.05, eTT: 0.03, archTrim: true, roll: 0.05, fp: 0.018,
                   ends: { n: { bow: 0.17, p: 2.3, prof: [[0.26, 0.07], [0.40, 0.015], [0.54, 0], [0.67, 0.012], [0.78, 0.05], [0.86, 0.13]] }, t: { bow: 0.10, p: 2.6, prof: [[0.30, 0.09], [0.42, 0.02], [0.56, 0], [0.70, 0.02], [0.80, 0.05], [0.96, 0.06], [1.05, 0.045], [1.12, 0.07]] } },
                   lid: "gate", ant: true },
    "tesla-x":   { L: 5.04, W: 2.00, FO: 0.98, WB: 2.97, R: 0.375, WW: 0.265, gap: 0.045, yB: 0.24, nL: 0.08, tL: 0.10,
                   cowl: -0.56, rf: -1.58, rr: -3.22, deck: -3.86, yN: 0.82, yC: 1.09, yD: 1.14, yT: 1.10, roof: 1.68,
                   tum: 0.82, rcN: 0.32, rcT: 0.24, bulge: 0.022, tuck: 0.01, doors: 2, bp: -1.62, sgR: -3.44, rows: 3,
                   hoodC: 0.04, roofC: 0.05, winF: 0.25, winR: 0.6, eTN: 0.05, eTT: 0.03, archTrim: true, roll: 0.05, fp: 0.018,
                   ends: { n: { bow: 0.18, p: 2.3, prof: [[0.27, 0.07], [0.41, 0.015], [0.55, 0], [0.68, 0.012], [0.79, 0.05], [0.87, 0.13]] }, t: { bow: 0.10, p: 2.6, prof: [[0.32, 0.09], [0.44, 0.02], [0.58, 0], [0.72, 0.02], [0.82, 0.05], [0.98, 0.06], [1.07, 0.045], [1.16, 0.07]] } },
                   lid: "gate", ant: true },
    // -- full-size SUV (Tahoe 5.35 / Range Rover 5.05 L, WB 3.0-3.07, H 1.87):
    //    a LONG front overhang under a tall, square, nearly flat hood, an
    //    upright screen, the roof carried to a near-vertical tailgate --
    suv:         { lip: { d: 0.10, w: 0.99 }, L: 5.20, W: 2.04, FO: 1.00, WB: 3.05, R: 0.405, WW: 0.275, gap: 0.06, yB: 0.30, nL: 0.10, tL: 0.10,
                   cowl: -0.60, rf: -1.25, rr: -4.00, deck: -4.10, yN: 1.17, yC: 1.22, yD: 1.20, yT: 1.19, roof: 1.88,
                   tum: 0.89, rcN: 0.14, rcT: 0.12, bulge: 0.03, tuck: 0.008, doors: 2, bp: -1.66, sgR: -3.66, dp: [-2.84], dpW: 0.15, rwip: true, rows: 3,
                   hoodC: 0.025, roofC: 0.03, winF: 0.12, winR: 0.05, eTN: 0.025, eTT: 0.01, archTrim: true, roll: 0.012, hoodBow: 0.004,
                   ends: { n: { bow: 0.12, p: 3.0, prof: [[0.38, 0.09], [0.50, 0.015], [0.62, 0], [0.74, 0.010], [0.80, 0.045], [1.06, 0.060], [1.15, 0.075], [1.21, 0.13]] }, t: { bow: 0.05, p: 3.2, prof: [[0.38, 0.07], [0.50, 0.012], [0.62, 0], [0.74, 0.012], [0.80, 0.05], [1.05, 0.065], [1.24, 0.085]] } },
                   lid: "gate", ant: true, shIn: 0.045, shD: 0.03 },
    // -- pickup: crew cab + open bed (F-150 SuperCrew 5.5 ft: 5.89 L, 3.68 WB) --
    pickup:      { L: 5.85, W: 2.03, FO: 1.00, WB: 3.66, R: 0.42, WW: 0.28, gap: 0.07, yB: 0.36, nL: 0.08, tL: 0.04,
                   cowl: -0.62, rf: -1.22, rr: -2.56, deck: -2.64, yN: 1.24, yC: 1.29, yD: 1.28, yT: 1.28, roof: 1.93,
                   tum: 0.90, rcN: 0.14, rcT: 0.07, bulge: 0.03, tuck: 0.006, doors: 2, bp: -1.70, sgR: -2.60, rows: 2,
                   hoodC: 0.03, roofC: 0.03, winF: 0.15, winR: 0.0, eTN: 0.03, eTT: 0.0, archTrim: true, seats: "pickup6", roll: 0.015, hoodBow: 0.006,
                   ends: { n: { bow: 0.11, p: 3.0, prof: [[0.42, 0.08], [0.52, 0.05], [0.80, 0.05], [1.12, 0.062], [1.22, 0.085], [1.29, 0.14]] }, t: { bow: 0.02, p: 3.4, prof: [[0.38, 0.06], [0.60, 0.03], [0.80, 0.02], [1.22, 0.012], [1.30, 0.012]] } },
                   lid: "gate", ant: true, shIn: 0.045, shD: 0.03,
                   bed: { z0: 0.07, z1: -2.70, floor: 0.92 } },
    // -- sports / super: low, wide, one door a side. The MID-ENGINE cars are
    //    NOT fastbacks: the glass stops right behind the seats and a high,
    //    near-flat engine cover runs to a ducktail that sits ABOVE the nose
    //    (the wedge). The nose is low and sharp: small plan radius, a strong
    //    plan taper, almost no roll, the hood sunk between two fender ridges.
    // 911 (992): 4.52 L, 2.45 WB, 1.30 H; rear engine, so it IS a fastback
    porsche:     { L: 4.52, W: 1.90, FO: 0.97, WB: 2.45, R: 0.345, WW: 0.27, gap: 0.03, yB: 0.13, nL: 0.05, tL: 0.10,
                   cowl: -0.62, rf: -1.40, rr: -2.02, deck: -3.10, yN: 0.60, yC: 0.83, yD: 0.92, yT: 0.90, roof: 1.30, cwD: 0.05,
                   tum: 0.78, rcN: 0.32, rcT: 0.30, bulge: 0.05, tuck: 0.02, doors: 1, sgR: -2.20, rows: 2,
                   hoodC: 0.03, roofC: 0.055, winF: 0.35, winR: 1.3, eTN: 0.08, eTT: 0.02, roll: 0.05, fp: 0.06, cl: 0.004,
                   ends: { n: { bow: 0.20, p: 2.1, prof: [[0.16, 0.06], [0.27, 0.012], [0.40, 0], [0.50, 0.02], [0.58, 0.075], [0.65, 0.17]] }, t: { bow: 0.16, p: 2.2, prof: [[0.22, 0.08], [0.34, 0.015], [0.48, 0], [0.62, 0.02], [0.74, 0.07], [0.85, 0.10], [0.97, 0.17]] } },
                   lid: "engine" },
    // F8: 4.61 L, 2.65 WB, 1.21 H, 0.69 m wheels, overhangs ~1.03 / 0.93
    ferrari:     { L: 4.61, W: 1.98, FO: 1.03, WB: 2.65, R: 0.35, WW: 0.285, gap: 0.028, yB: 0.12, nL: 0.03, tL: 0.08,
                   cowl: -0.40, rf: -1.30, rr: -1.78, deck: -2.95, yN: 0.50, yC: 0.85, yD: 0.98, yT: 0.93, bgR: -2.15, roof: 1.21,
                   tum: 0.74, rcN: 0.26, rcT: 0.28, bulge: 0.06, tuck: 0.03, doors: 1, sgR: -1.92, rows: 1, deckC: 0.06,
                   hoodC: 0.03, roofC: 0.05, winF: 0.4, winR: 0.9, eTN: 0.12, eTT: 0.06, roll: 0.02, hoodBow: 0.015, cwD: 0.04,
                   fp: 0.06, cl: 0.008, cy: 0.62, ends: { n: { bow: 0.20, p: 2.0, prof: [[0.13, 0.03], [0.22, 0], [0.32, 0.005], [0.42, 0.035], [0.50, 0.10], [0.57, 0.20]] }, t: { bow: 0.10, p: 2.3, prof: [[0.20, 0.10], [0.36, 0.05], [0.52, 0.03], [0.70, 0.05], [0.84, 0.035], [0.93, 0.0], [1.0, 0.03]] } },
                   lid: "engine", duct: 0.10 },
    enzo:        { L: 4.70, W: 2.03, FO: 1.05, WB: 2.65, R: 0.35, WW: 0.29, gap: 0.028, yB: 0.12, nL: 0.03, tL: 0.08,
                   cowl: -0.36, rf: -1.28, rr: -1.76, deck: -2.95, yN: 0.48, yC: 0.82, yD: 0.97, yT: 0.92, bgR: -2.12, roof: 1.15, deckC: 0.06, cwD: 0.04,
                   tum: 0.72, rcN: 0.34, rcT: 0.26, bulge: 0.07, tuck: 0.03, doors: 1, sgR: -1.90, rows: 1,
                   hoodC: 0.03, roofC: 0.05, winF: 0.45, winR: 0.9, eTN: 0.13, eTT: 0.02, roll: 0.02, hoodBow: 0.015,
                   fp: 0.07, cl: 0.008, cy: 0.60, ends: { n: { bow: 0.17, p: 2.0, prof: [[0.13, 0.02], [0.22, 0], [0.30, 0.005], [0.40, 0.035], [0.48, 0.10], [0.55, 0.20]] }, t: { bow: 0.09, p: 2.3, prof: [[0.20, 0.10], [0.36, 0.05], [0.52, 0.03], [0.68, 0.05], [0.82, 0.03], [0.92, 0.0], [1.0, 0.03]] } },
                   lid: "engine", duct: 0.10 },
    aventador:   { L: 4.78, W: 2.03, FO: 1.10, WB: 2.70, R: 0.355, WW: 0.30, gap: 0.028, yB: 0.11, nL: 0.03, tL: 0.08,
                   cowl: -0.30, rf: -1.40, rr: -1.88, deck: -3.00, yN: 0.49, yC: 0.77, yD: 0.96, yT: 0.93, bgR: -2.25, roof: 1.14, deckC: 0.045, cwD: 0.035,
                   tum: 0.70, rcN: 0.24, rcT: 0.16, bulge: 0.06, tuck: 0.03, doors: 1, sgR: -2.00, rows: 1,
                   hoodC: 0.02, roofC: 0.04, winF: 0.1, winR: 0.2, eTN: 0.13, eTT: 0.03, roll: 0.01, hoodBow: 0.01,
                   fp: 0.04, cl: 0.01, cy: 0.62, lid: "engine", duct: 0.10 },
    veyron:      { L: 4.46, W: 1.99, FO: 0.98, WB: 2.71, R: 0.35, WW: 0.29, gap: 0.03, yB: 0.12, nL: 0.04, tL: 0.08,
                   cowl: -0.40, rf: -1.30, rr: -1.85, deck: -2.85, yN: 0.58, yC: 0.83, yD: 0.97, yT: 0.92, bgR: -2.15, roof: 1.20, deckC: 0.06, cwD: 0.045,
                   tum: 0.76, rcN: 0.40, rcT: 0.30, bulge: 0.05, tuck: 0.02, doors: 1, sgR: -2.00, rows: 1,
                   hoodC: 0.04, roofC: 0.055, winF: 0.45, winR: 0.8, eTN: 0.06, eTT: 0.03, roll: 0.05,
                   fp: 0.04, cl: 0.006, ends: { n: { bow: 0.20, p: 2.2, prof: [[0.15, 0.05], [0.26, 0.01], [0.38, 0], [0.48, 0.015], [0.57, 0.07], [0.65, 0.17]] }, t: { bow: 0.17, p: 2.2, prof: [[0.20, 0.10], [0.34, 0.03], [0.50, 0.0], [0.66, 0.01], [0.80, 0.05], [0.92, 0.10], [1.0, 0.16]] } },
                   lid: "engine" },
    // The front-engined GT sits far back on its wheelbase. The other two need space for engines behind their seats.
    kestrel:     { L: 4.94, W: 1.96, FO: 0.95, WB: 2.88, R: 0.365, WW: 0.29, gap: 0.036, yB: 0.128, nL: 0.05, tL: 0.115,
                   cowl: -1.07, rf: -1.84, rr: -2.40, deck: -3.24, yN: 0.625, yC: 0.865, yD: 0.925, yT: 0.84, roof: 1.285, cwD: 0.046,
                   tum: 0.79, rcN: 0.165, rcT: 0.18, bulge: 0.021, tuck: 0.044, doors: 1, sgR: -2.73, rows: 1,
                   hoodC: 0.065, roofC: 0.064, winF: 0.40, winR: 0.54, eTN: 0.07, eTT: 0.08, roll: 0.075,
                   fp: 0.04, cl: 0.007, lid: "boot", seats: "coupe2" },
    vortice:     { L: 4.66, W: 2.04, FO: 1.01, WB: 2.66, R: 0.36, WW: 0.31, gap: 0.027, yB: 0.097, nL: 0.025, tL: 0.09,
                   cowl: -0.32, rf: -1.16, rr: -1.84, deck: -2.86, yN: 0.41, yC: 0.75, yD: 0.855, yT: 0.805, roof: 1.13, bgR: -2.31, cwD: 0.035,
                   tum: 0.70, rcN: 0.105, rcT: 0.085, bulge: 0.02, tuck: 0.082, doors: 1, sgR: -1.99, rows: 1,
                   hoodC: 0.036, roofC: 0.034, winF: 0.24, winR: 0.56, eTN: 0.09, eTT: 0.045, roll: 0.08,
                   fp: 0.085, cl: 0.012, lid: "engine", seats: "coupe2" },
    aurore:      { L: 5.12, W: 2.08, FO: 1.02, WB: 2.85, R: 0.375, WW: 0.325, gap: 0.032, yB: 0.108, nL: 0.045, tL: 0.09,
                   cowl: -0.54, rf: -1.57, rr: -2.18, deck: -3.50, yN: 0.49, yC: 0.805, yD: 0.88, yT: 0.72, roof: 1.205, bgR: -2.50, cwD: 0.044,
                   tum: 0.735, rcN: 0.205, rcT: 0.23, bulge: 0.026, tuck: 0.094, doors: 1, sgR: -2.42, rows: 1,
                   hoodC: 0.045, roofC: 0.07, winF: 0.50, winR: 0.85, eTN: 0.09, eTT: 0.095, roll: 0.065,
                   fp: 0.063, cl: 0.008, lid: "engine", glassRoof: true, seats: "coupe2" },
    // the Saetta (city/carsaetta.js): the cabin a drop between four wheels, hips over the
    // rear ones, one pane from the brow of the roof to the tail with the engine under it
    saetta:      { L: 4.74, W: 2.05, FO: 1.08, WB: 2.72, R: 0.36, WW: 0.31, gap: 0.026, yB: 0.095, nL: 0.03, tL: 0.10,
                   cowl: -0.22, rf: -1.30, rr: -1.86, deck: -3.42, yN: 0.345, yC: 0.735, yD: 0.80, yT: 0.79, bgR: -2.26, roof: 1.10, deckC: 0.05, cwD: 0.035,
                   tum: 0.74, rcN: 0.20, rcT: 0.14, bulge: 0.02, tuck: 0.0, doors: 1, sgR: -2.02, rows: 1,
                   hoodC: 0.02, roofC: 0.05, winF: 0.30, winR: 0.85, eTN: 0.05, eTT: 0.03, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: "engine", ant: false, fuel: false, seats: "coupe2" },
    // the Lido (city/carlido.js): 4.30 m, a hood half of it, no roof at all
    lido:        { L: 4.32, W: 1.68, FO: 0.86, WB: 2.40, R: 0.325, WW: 0.190, gap: 0.034, yB: 0.155, nL: 0.05, tL: 0.12,
                   cowl: -0.98, rf: -1.26, rr: -2.44, deck: -2.36, yN: 0.60, yC: 0.86, yD: 0.86, yT: 0.66, roof: 1.20, cwD: 0.06,
                   tum: 0.86, rcN: 0.36, rcT: 0.34, bulge: 0.03, tuck: 0.012, doors: 1, sgR: -2.40, rows: 1,
                   hoodC: 0.05, deckC: 0.05, roofC: 0.03, winF: 0.10, winR: 0.3, eTN: 0.10, eTT: 0.10, roll: 0.05, hoodBow: 0.03,
                   fp: 0.03, cl: 0.0, lid: "boot", ant: false, fuel: false, seats: "coupe2" },
    // the Obelisk (city/carobelisk.js): six metres less a hand; the rear doors open towards the tail
    obelisk:     { L: 5.92, W: 2.03, FO: 0.90, WB: 3.66, R: 0.40, WW: 0.265, gap: 0.034, yB: 0.17, nL: 0.04, tL: 0.10,
                   cowl: -0.78, rf: -1.56, rr: -3.52, deck: -4.02, yN: 0.985, yC: 1.10, yD: 1.12, yT: 0.98, roof: 1.655,
                   tum: 0.83, rcN: 0.12, rcT: 0.16, bulge: 0.008, tuck: 0.004, doors: 2, bp: -1.82, sgR: -3.30, rows: 2,
                   hoodC: 0.045, roofC: 0.045, deckC: 0.03, winF: 0.14, winR: 0.30, eTN: 0.045, eTT: 0.06, roll: 0.020, hoodBow: 0.03, fp: 0.0,
                   shIn: 0.055, shD: 0.040, cl: 0.0, cy: 0.74, lid: "boot", ant: false, fuel: false, seats: "state4" },
    // the Massiv (city/carmassiv.js): four walls, a roof, and wheels one has to look up to
    massiv:      { L: 4.92, W: 2.02, FO: 0.84, WB: 2.96, R: 0.435, WW: 0.305, gap: 0.070, yB: 0.40, nL: 0.12, tL: 0.10,
                   cowl: -0.66, rf: -0.98, rr: -3.86, deck: -3.92, yN: 1.235, yC: 1.285, yD: 1.285, yT: 1.28, roof: 2.00,
                   tum: 0.935, rcN: 0.05, rcT: 0.04, bulge: 0.0, tuck: 0.0, doors: 2, bp: -1.66, sgR: -3.88, dp: [-2.72], rows: 2,
                   hoodC: 0.022, roofC: 0.025, winF: 0.04, winR: 0.03, eTN: 0.0, eTT: 0.0, archTrim: true, roll: 0.0, hoodBow: 0.0,
                   lid: "gate", ant: false, fuel: false, shIn: 0.020, shD: 0.018, cl: 0.0, seats: "rover4" },
    // the Spinnaker (city/carspinnaker.js): two metres of hood, no roof, a tail drawn in like a boat's
    spinnaker:   { L: 5.92, W: 2.06, FO: 0.85, WB: 3.62, R: 0.415, WW: 0.260, gap: 0.036, yB: 0.185, nL: 0.05, tL: 0.08,
                   cowl: -1.30, rf: -1.82, rr: -3.60, deck: -3.62, yN: 0.955, yC: 1.040, yD: 0.985, yT: 0.800, roof: 1.440, cwD: 0.06,
                   tum: 0.86, rcN: 0.16, rcT: 0.42, bulge: 0.012, tuck: 0.010, doors: 1, sgR: -3.64, rows: 2,
                   hoodC: 0.045, deckC: 0.040, roofC: 0.030, winF: 0.12, winR: 0.3, eTN: 0.045, eTT: 0.17, roll: 0.02, hoodBow: 0.02,
                   fp: 0.0, shIn: 0.055, shD: 0.045, cl: 0.0, cy: 0.74, lid: "boot", ant: false, fuel: false, seats: "yacht4" },
    // the Schwinge (city/carschwinge.js): 1955, 4.36 m, the engine laid over so the hood could be this low
    schwinge:    { L: 4.36, W: 1.76, FO: 0.80, WB: 2.38, R: 0.345, WW: 0.185, gap: 0.032, yB: 0.165, nL: 0.06, tL: 0.075,
                   cowl: -0.95, rf: -1.36, rr: -1.96, deck: -2.92, yN: 0.60, yC: 0.865, yD: 0.850, yT: 0.60, roof: 1.215, cwD: 0.05,
                   tum: 0.72, rcN: 0.40, rcT: 0.46, bulge: 0.035, tuck: 0.012, doors: 1, sgR: -1.90, rows: 1,
                   hoodC: 0.05, deckC: 0.05, roofC: 0.075, winF: 0.30, winR: 0.42, eTN: 0.08, eTT: 0.13, roll: 0.05, hoodBow: 0.03,
                   fp: 0.03, cl: 0.0, lid: "boot", ant: false, fuel: false, seats: "sport2" },
    // the Menhir (city/carmenhir.js): the Obelisk's house on taller legs; the rear doors open towards the tail
    menhir:      { L: 5.34, W: 2.03, FO: 0.89, WB: 3.30, R: 0.420, WW: 0.280, gap: 0.044, yB: 0.265, nL: 0.06, tL: 0.10,
                   cowl: -0.80, rf: -1.40, rr: -3.92, deck: -4.24, yN: 1.115, yC: 1.200, yD: 1.215, yT: 1.180, roof: 1.840,
                   tum: 0.855, rcN: 0.13, rcT: 0.13, bulge: 0.010, tuck: 0.004, doors: 2, bp: -1.86, sgR: -3.84, dp: [-3.06], rows: 2,
                   hoodC: 0.040, roofC: 0.045, deckC: 0.02, winF: 0.12, winR: 0.10, eTN: 0.035, eTT: 0.030, roll: 0.015, hoodBow: 0.025, fp: 0.0,
                   shIn: 0.050, shD: 0.040, cl: 0.0, cy: 0.74, lid: "gate", ant: false, fuel: false, seats: "lounge4" },
    // the Couronne (city/carcouronne.js): sixteen cylinders behind two chairs, a drop of a cabin between broad hips, a long low tail
    couronne:    { L: 4.84, W: 2.06, FO: 1.00, WB: 2.74, R: 0.365, WW: 0.325, gap: 0.028, yB: 0.112, nL: 0.040, tL: 0.09,
                   cowl: -0.44, rf: -1.22, rr: -1.92, deck: -3.30, yN: 0.605, yC: 0.845, yD: 0.905, yT: 0.835, roof: 1.212, bgR: -2.36, cwD: 0.050,
                   tum: 0.745, rcN: 0.10, rcT: 0.10, bulge: 0.0, tuck: 0.0, doors: 1, sgR: -1.88, rows: 1,
                   hoodC: 0.045, roofC: 0.060, winF: 0.45, winR: 0.55, eTN: 0.0, eTT: 0.0, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: "engine", ant: false, fuel: false, seats: "coupe2" },
    // the Artiglio (city/carartiglio.js): two chairs in a tub, a blade over each wheel, the floor climbing out under the tail
    artiglio:    { L: 4.72, W: 2.06, FO: 1.04, WB: 2.68, R: 0.352, WW: 0.330, gap: 0.026, yB: 0.082, nL: 0.030, tL: 0.24,
                   cowl: -0.36, rf: -1.28, rr: -1.88, deck: -3.32, yN: 0.450, yC: 0.752, yD: 0.795, yT: 0.770, roof: 1.128, bgR: -1.94, cwD: 0.050,
                   tum: 0.72, rcN: 0.08, rcT: 0.08, bulge: 0.0, tuck: 0.0, doors: 1, sgR: -1.80, rows: 1,
                   hoodC: 0.030, roofC: 0.055, winF: 0.42, winR: 0.62, eTN: 0.0, eTT: 0.0, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: "engine", ant: false, fuel: false, seats: "coupe2" },
    // the Halcyon (city/carhalcyon.js): a hull no wider than its two chairs; the wings over the wheels are its own and stand beside it
    halcyon:     { L: 5.30, W: 2.00, FO: 0.95, WB: 3.34, R: 0.370, WW: 0.190, gap: 0.038, yB: 0.175, nL: 0.120, tL: 0.130,
                   cowl: -1.20, rf: -1.66, rr: -2.45, deck: -3.85, yN: 0.360, yC: 0.902, yD: 0.655, yT: 0.375, roof: 1.375, bgR: -2.84, cwD: 0.050,
                   tum: 0.70, rcN: 0.05, rcT: 0.05, bulge: 0.0, tuck: 0.0, doors: 1, sgR: -2.72, rows: 1,
                   hoodC: 0.110, roofC: 0.092, winF: 0.30, winR: 0.55, eTN: 0.0, eTT: 0.0, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: null, ant: false, fuel: false, seats: "coupe2" },
    // -- muscle: long hood, short deck, blunt nose --
    muscle:      { L: 5.02, W: 1.96, FO: 0.95, WB: 2.95, R: 0.36, WW: 0.275, gap: 0.035, yB: 0.15, nL: 0.06, tL: 0.08,
                   cowl: -0.86, rf: -1.66, rr: -2.52, deck: -3.18, yN: 0.88, yC: 0.99, yD: 1.02, yT: 1.00, roof: 1.40,
                   tum: 0.80, rcN: 0.12, rcT: 0.12, bulge: 0.03, tuck: 0.012, doors: 1, sgR: -2.62, rows: 2,
                   hoodC: 0.03, roofC: 0.04, winF: 0.1, winR: 0.3, eTN: 0.02, eTT: 0.01, cl: 0.009,
                   ends: { n: { bow: 0.09, p: 2.6, prof: [[0.18, 0.09], [0.30, 0.03], [0.44, 0.02], [0.56, 0.03], [0.62, 0.05], [0.82, 0.02], [0.88, 0.02], [0.94, 0.06]] }, t: { bow: 0.05, p: 2.8, prof: [[0.22, 0.08], [0.34, 0.02], [0.50, 0], [0.64, 0.02], [0.72, 0.05], [0.90, 0.045], [0.99, 0.0], [1.04, 0.02]] } },
                   lid: "boot", ant: true },
    // -- lowrider: a long, low sixties hardtop --
    lowrider:    { L: 5.40, W: 2.00, FO: 1.05, WB: 3.00, R: 0.33, WW: 0.23, gap: 0.05, yB: 0.13, nL: 0.04, tL: 0.06,
                   cowl: -0.80, rf: -1.62, rr: -2.78, deck: -3.26, yN: 0.84, yC: 0.93, yD: 0.95, yT: 0.92, roof: 1.36,
                   tum: 0.84, rcN: 0.12, rcT: 0.12, bulge: 0.01, tuck: 0.004, doors: 1, sgR: -2.86, rows: 2,
                   hoodC: 0.03, roofC: 0.035, winF: 0.1, winR: 0.3, eTN: 0.02, eTT: 0.01, cl: 0.01, cy: 0.78,
                   ends: { n: { bow: 0.08, p: 2.8, prof: [[0.16, 0.10], [0.28, 0.06], [0.48, 0.05], [0.60, 0.05], [0.76, 0.03], [0.84, 0.0], [0.90, 0.05]] }, t: { bow: 0.05, p: 3.0, prof: [[0.18, 0.12], [0.32, 0.07], [0.50, 0.05], [0.66, 0.05], [0.82, 0.02], [0.91, 0.0], [0.96, 0.03]] } },
                   lid: "boot" },
    // -- the stainless wedge truck: faceted (flat), one straight rake from
    //    the nose over the apex, a long metal sail down to the tail --
    cybertruck:  { L: 5.68, W: 2.03, FO: 1.05, WB: 3.81, R: 0.44, WW: 0.30, gap: 0.09, yB: 0.40, nL: 0.02, tL: 0.02,
                   cowl: -0.30, rf: -1.52, rr: -1.56, deck: -4.62, yN: 1.07, yC: 1.395, yD: 1.34, yT: 1.30, roof: 1.80,
                   tum: 0.78, rcN: 0.05, rcT: 0.03, bulge: 0.0, tuck: 0.0, doors: 2, bp: -1.72, sgR: -2.35, rows: 2,
                   hoodC: 0.012, roofC: 0.0, deckC: 0.02, winF: 0.0, winR: 0.0, eTN: 0.0, eTT: 0.0, archTrim: true,
                   roll: 0, hoodBow: 0.0, flat: true, bgR: -2.05, cl: 0, fuel: false,
                   bed: { z0: 0.10, z1: -2.72, floor: 0.93, sails: true } },
    /* -- THE POLICE PACKAGE. Two real cruisers instead of a livery on a
       Model 3 (the old "police car" was a 4.69 m EV saloon with a bar on it).
       Interceptor = 2020+ Police Interceptor Utility (Explorer): 198.8 in
       (5.05 m) long, 78.9 in (2.00 m) wide, 69.4 in (1.76 m) high, 119.1 in
       (3.025 m) wheelbase, 255/60R18 (0.76 m tyre) on black steelies; a
       tall square nose, a raked tailgate, the D-pillar blacked out.
       Pursuit = Charger Pursuit: 198.4 in (5.04 m) long, 75.0 in (1.905 m)
       wide, 58.4 in (1.48 m) high, 120.2 in (3.05 m) wheelbase, 225/60R18;
       a long low hood, a short boot, four doors. Livery, bar, push bumper,
       spotlight and antennas: city/emergencykit.js (model.livery "police"). */
    interceptor: { lip: { d: 0.10, w: 0.99 }, L: 5.05, W: 2.00, FO: 0.93, WB: 3.025, R: 0.38, WW: 0.255, gap: 0.05, yB: 0.25, nL: 0.08, tL: 0.10,
                   cowl: -0.60, rf: -1.46, rr: -3.55, deck: -4.02, yN: 0.96, yC: 1.10, yD: 1.12, yT: 1.09, roof: 1.76,
                   tum: 0.86, rcN: 0.24, rcT: 0.18, bulge: 0.025, tuck: 0.008, doors: 2, bp: -1.66, sgR: -3.60, dp: [-2.95], rows: 2,
                   hoodC: 0.03, roofC: 0.035, winF: 0.15, winR: 0.35, eTN: 0.04, eTT: 0.02, archTrim: true, roll: 0.03, fp: 0.012, hoodBow: 0.01,
                   ends: { n: { bow: 0.13, p: 2.8, prof: [[0.30, 0.08], [0.42, 0.015], [0.56, 0], [0.66, 0.012], [0.74, 0.045], [0.90, 0.055], [0.98, 0.085], [1.04, 0.14]] }, t: { bow: 0.06, p: 3.0, prof: [[0.32, 0.07], [0.44, 0.012], [0.58, 0], [0.70, 0.015], [0.78, 0.05], [1.0, 0.065], [1.14, 0.10]] } },
                   lid: "gate", ant: true, shIn: 0.04, shD: 0.03, seats: "sedan5" },
    pursuit:     { L: 5.04, W: 1.905, FO: 0.93, WB: 3.05, R: 0.365, WW: 0.235, gap: 0.04, yB: 0.15, nL: 0.07, tL: 0.09,
                   cowl: -0.82, rf: -1.60, rr: -2.68, deck: -3.30, yN: 0.82, yC: 0.98, yD: 1.03, yT: 1.01, roof: 1.48,
                   tum: 0.80, rcN: 0.18, rcT: 0.14, bulge: 0.03, tuck: 0.012, doors: 2, bp: -1.80, sgR: -2.80, rows: 2,
                   hoodC: 0.03, roofC: 0.045, winF: 0.2, winR: 0.55, eTN: 0.03, eTT: 0.02, cl: 0.009, roll: 0.04, fp: 0.015,
                   ends: { n: { bow: 0.12, p: 2.6, prof: [[0.18, 0.09], [0.30, 0.02], [0.44, 0], [0.56, 0.012], [0.62, 0.035], [0.78, 0.035], [0.86, 0.07], [0.92, 0.13]] }, t: { bow: 0.06, p: 2.8, prof: [[0.22, 0.08], [0.34, 0.015], [0.50, 0], [0.64, 0.015], [0.74, 0.05], [0.92, 0.045], [1.0, 0.01], [1.05, 0.03]] } },
                   lid: "boot", ant: true, seats: "sedan5" },
  };
  const BODY_COLOR = {
    "tesla-s": 0xd1262f, "tesla-3": 0x67717b, "tesla-x": 0x185bd6, "tesla-y": 0x1470e3,
    kestrel: 0xcf6734, vortice: 0xc6e726, aurore: 0x059da7,
    saetta: 0x1337c4, lido: 0x6d1016, obelisk: 0x101f1c, massiv: 0x3c4334,
    spinnaker: 0x0b3a48, schwinge: 0xb4b9be, menhir: 0x2a1420,
    couronne: 0x2f6fae, artiglio: 0xd8341a, halcyon: 0x4a0f1c,
    vista: 0x3c6fd6, kanzler: 0x18213c, porsche: 0xf3cf39, aventador: 0xf28c28, ferrari: 0xd1262f, enzo: 0xe02025, veyron: 0x202225,
    muscle: 0x161922, lowrider: 0x7d2bd6, hatch: 0x2ec4d6, suv: 0x2e3a4a, pickup: 0xe24b4b, cybertruck: 0xa8afb2,
    interceptor: 0x111317, pursuit: 0x111317,
  };
  const PAINT_OPTS_EXTRA = { cybertruck: { metalness: 0.86, roughness: 0.32, envMapIntensity: 1.2 }, suv: { metalness: 0.45, roughness: 0.42, envMapIntensity: 0.9 }, pickup: { metalness: 0.46, roughness: 0.40, envMapIntensity: 0.95 } };

  // the full loft spec for a body row (absolute z), doors laid out on it
  function loftSpec(b, style) {
    const zF = b.L / 2 - b.FO, zR = zF - b.WB;
    const Ra = b.R + b.gap;
    const S = {
      L: b.L, W: b.W, axles: [zF, zR], wheelR: b.R, wheelW: b.WW, archGap: b.gap,
      yB: b.yB, noseLift: b.nL, tailLift: b.tL,
      zCowl: zF + b.cowl, zRoofF: zF + b.rf, zRoofR: zF + b.rr, zDeck: zF + b.deck,
      yNose: b.yN, yCowl: b.yC, yDeck: b.yD, yTail: b.yT, yRoof: b.roof,
      hoodCrown: b.hoodC, roofCrown: b.roofC, deckCrown: b.deckC != null ? b.deckC : 0.035,
      tumble: b.tum, rcNose: b.rcN, rcTail: b.rcT, endTaperN: b.eTN, endTaperT: b.eTT,
      bulge: b.bulge, tuck: b.tuck, winF: b.winF, winR: b.winR,
      sideGlassR: b.sgR != null ? zF + b.sgR : null,
      archTrim: !!b.archTrim, blackPillars: !!b.blackPillars, glassRoof: !!b.glassRoof,
      floorY: b.yB + 0.13, flat: !!b.flat,
      backGlassR: b.bgR != null ? zF + b.bgR : null,
      // feature lines + panel detail (carbody.js addDetails)
      fenderPeak: b.fp || 0, charLine: b.cl, charY: b.cy,
      shoulderIn: b.shIn, shoulderDrop: b.shD, cowlDepth: b.cwD,
      rearLid: b.lid || null, rearWiper: !!b.rwip, antenna: !!b.ant, fuelFlap: b.fuel !== false,
    };
    const H = CBZ.carHero && CBZ.carHero[style];
    if (!(H && H.spec)) {
      S.street = true; S.sillPaint = !b.archTrim && !b.flat; S.ends = b.ends || null;
      S.dish = b.dish; S.sillH = b.sillH; S.sillOut = b.sillOut; S.dome = b.dome; S.roofLip = b.lip || null;
    }
    // hood bows up between the leading edge and the cowl; the belt kicks
    // up a touch toward the tail (a real car's wedge)
    const zN = b.L / 2;
    S.hoodKeys = [[lerpN(S.zCowl, zN, 0.55), lerpN(b.yC, b.yN, 0.55) + (b.hoodBow != null ? b.hoodBow : 0.035)]];
    // the NOSE ROLL: the hood edge falls away over the last ~0.25 m, so the
    // top of the fascia rakes back into the hood (where the lamps sit)
    // instead of standing as a flat wall under a lip
    const roll = b.roll != null ? b.roll : 0.08;
    if (roll > 0) S.hoodKeys.push([zN - 0.24, b.yN + roll]);
    S.beltKeys = [[lerpN(S.zDeck, S.zCowl, 0.5), lerpN(b.yD, b.yC, 0.5) + 0.005]];
    // tyre outer face 2 cm inside the fender at the axle
    const sh = CBZ.carBody.makeShape(Object.assign({}, S, { trackHalf: 1 }));
    const hwAx = Math.min(sh.planHalf(zF), sh.planHalf(zR)) + (b.bulge || 0) * 1.0;
    S.trackHalf = hwAx - 0.02 - b.WW / 2;
    // doors: clear of the arches, the front one up to the cowl
    const lead = Math.min(S.zCowl + 0.02, zF - Ra - 0.05);
    const trail = zR + Ra + 0.06;
    const plan = [];
    if (b.doors === 1) plan.push({ row: 0, z0: Math.max(trail, lead - 1.32), z1: lead });
    else {
      // the two doors MEET at the B-pillar: one shut line (two 6 mm leaf
      // insets over a black jamb), not two lines around a 9 cm painted strip.
      // The black pillar in the glass band stays 9 cm (S.pillars): the door
      // frames carry it.
      const bp = zF + b.bp;
      plan.push({ row: 0, z0: bp, z1: lead });
      plan.push({ row: 1, z0: Math.max(trail, S.zDeck + 0.1), z1: bp });
      S.pillars = [bp];
    }
    if (b.dp) { S.pillars = (S.pillars || []).concat(b.dp.map((z) => zF + z)); S.pillarW = b.dpW || 0; }
    S.doors = [];
    plan.filter((d) => d.z1 - d.z0 > 0.45).forEach(function (d) {
      [1, -1].forEach(function (side) {
        S.doors.push({ id: (d.row ? "R" : "F") + (side > 0 ? "L" : "R"), side: side, row: d.row, z0: +d.z0.toFixed(4), z1: +d.z1.toFixed(4) });
      });
    });
    if (b.bed) S.bed = { z0: -b.L / 2 + b.bed.z0, z1: zF + b.bed.z1, floorY: b.bed.floor, sails: !!b.bed.sails };
    if (b.duct && S.street) {
      const d = S.doors[0]; S.duct = { z0: +(zR + Ra + 0.05).toFixed(4), z1: +(d.z0 - 0.025).toFixed(4), depth: b.duct };
      S.holes = [{ side: 0, b0: 5, b1: 5, z0: S.duct.z0, z1: S.duct.z1 }];
    }
    if (H && H.spec) H.spec(S, b);      // a car with a file of its own (city/carfuria.js)
    return S;
  }
  function lerpN(a, b, t) { return a + (b - a) * t; }

  /* ---- the door leaf as a hinged group (the contract boarding.js,
     vehicles.js bakeShutDoors / CBZ.carDoorPose, view.js lean and
     crashdeform's door sag all pose) ---------------------------------- */
  let _loftStyle = null;                 // whose doors are being hung (makeRoadCar)
  function loftDoor(root, D, paint, glass, dark) {
    const d = D.spec, side = d.side;
    const hx = D.hx, hz = d.z1;
    const g = new THREE.Group();
    g.name = "door_" + d.id;
    g.position.set(hx, 0, hz);
    const own = roomOf(_loftStyle), base = own && own.tone ? own.tone.door || own.tone.struct || null : null, tones = new Map();
    const tint = (g, t) => { if (own && t) tones.set(g, t); return g; };
    const darkGeos = D.geos.dark ? [D.geos.dark] : [];
    const len = d.z1 - d.z0, zc = (d.z0 + d.z1) * 0.5;
    const inner = Math.abs(D.hx) - 0.075;          // the card's inner face
    const box = (w, h, dd, x, y, z) => { const b = new THREE.BoxGeometry(w, h, dd).toNonIndexed(); b.translate(x, y, z); return b; };
    darkGeos.push(tint(box(0.05, 0.07, len * 0.42, side * (inner - 0.025), D.belt - 0.13, zc - 0.04), own && own.seat));   // armrest
    if (own && own.wood) darkGeos.push(tint(box(0.012, 0.045, len * 0.74, side * (inner - 0.004), D.belt - 0.062, zc - 0.02), own.wood));
    if (own && own.seam) { darkGeos.push(tint(box(0.005, 0.0045, len * 0.76, side * (inner - 0.002), D.belt - 0.20, zc - 0.02), own.seam)); darkGeos.push(tint(box(0.005, 0.0045, len * 0.40, side * (inner - 0.051), D.belt - 0.112, zc - 0.04), own.seam)); }
    darkGeos.push(box(0.04, 0.16, len * 0.30, side * (inner - 0.02), D.y0 + 0.17, zc + 0.02));      // door pocket
    darkGeos.push(box(0.03, 0.03, 0.09, side * (inner - 0.035), D.belt - 0.10, zc - 0.10));         // window switch pod
    darkGeos.push(box(0.04, 0.03, 0.14, side * (inner - 0.02), D.belt - 0.24, zc + 0.14));          // pull
    /* OUTSIDE HANDLE, lying on the skin (tilted to the panel's lean): a dark
       recess plate flush with the door and a body-colour pull bar standing
       proud of it with rounded-off ends, so it reads as a handle with a
       shadow behind it, not a black tab. */
    const H = D.handle, tilt = (H.tilt || 0) * side;
    const onSkin = (g, out) => { g.rotateZ(tilt); g.translate(H.x + side * out, H.y, H.z); return g; };
    const hero = CBZ.carHero && CBZ.carHero[_loftStyle], ownPull = !!(hero && hero.handles);          // (it brings its own)
    if (!ownPull) darkGeos.push(onSkin(new THREE.BoxGeometry(0.006, 0.046, 0.19).toNonIndexed(), 0.002));            // recess
    const bar = new THREE.CylinderGeometry(0.0125, 0.0125, 0.16, 8, 1).toNonIndexed();
    bar.rotateX(Math.PI / 2); bar.scale(0.9, 1, 1);
    const paintGeos = ownPull ? [D.geos.paint] : [D.geos.paint, onSkin(bar, 0.014)];
    const mk = (geos, mat, shade) => {
      const list = geos.filter(Boolean).map((x) => (x.index ? x.toNonIndexed() : x));
      if (!list.length) return null;
      const geo = concatGeos(list);
      if (shade) {
        shadeDoorCard(geo, D.y0, D.belt);
        if (own) { const c = geo.attributes.color; let o = 0; geos.filter(Boolean).forEach((x, i) => { const n = list[i].attributes.position.count, t0 = tones.get(x) || base, fr = own.tone && own.tone.frame && x === D.geos.dark ? own.tone.frame : null, py = list[i].attributes.position; if (t0 || fr) for (let k = o; k < o + n; k++) { const t = fr && py.getY(k - o) > D.belt + 0.012 ? fr : t0 || fr; c.setXYZ(k, Math.min(1, c.getX(k) * t[0]), Math.min(1, c.getY(k) * t[1]), Math.min(1, c.getZ(k) * t[2])); } o += n; }); }
      }
      geo.translate(-hx, 0, -hz);
      geo._shared = true;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = false;
      m.userData.noSeal = true;
      g.add(m);
      return m;
    };
    const pm = mk(paintGeos, paint);
    if (pm) pm.userData.paintZone = "door";
    mk(darkGeos, dark, true);
    const gm = mk([D.geos.glass], glass);
    if (gm) { gm.userData.carGlass = true; gm.userData.carPaneId = "door_" + d.id; }
    g.userData.carDoor = {
      id: d.id, side: side, row: d.row, z0: d.z0, z1: d.z1, len: len,
      hx: hx, hz: hz, y0: D.y0, belt: D.belt, y1: D.y1, up: d.up, coach: d.coach ? len : 0,
      // the pull bar's axis centre in THIS group's frame (it swings with the
      // leaf), its run (the car's length) and the skin's outward lean there:
      // where a hand closes on it (city/boarding.js, CBZ.verbs.touch "handle")
      handle: { x: H.x + side * 0.014 - hx, y: H.y, z: H.z - hz, tilt: tilt },
    };
    root.add(g);
    return g;
  }

  /* ---- THE BOOT LID / TAILGATE as a hinged group (trunk wave). The leaf is
     the shell cells carbody.js cut out of the deck (and, on a gate, the
     backlight) plus the top of the tail face, with its dark inner panel.
     Origin = the hinge, on the centre line: rotation.x = +openRx * t lifts
     the tail end (CBZ.carLidPose in vehicles.js; city/cartrunk.js poses it).
     userData.carLid is plain JSON (template clones copy userData by JSON):
     the numbers the trunk needs — the cut, the hinge, the box under it. */
  function loftLid(root, L, paint, glass, dark) {
    const g = new THREE.Group();
    g.name = "trunk_lid";
    g.position.set(0, L.hinge.y, L.hinge.z);
    const mk = function (geo, mat, zone) {
      if (!geo) return null;
      geo.translate(0, -L.hinge.y, -L.hinge.z);
      geo._shared = true;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = false;
      m.userData.noSeal = true;
      if (zone) m.userData.paintZone = zone;
      g.add(m);
      return m;
    };
    mk(L.geos.paint, paint, "lid");
    const lgm = mk(L.geos.glass, glass, null);
    if (lgm) { lgm.userData.carGlass = true; lgm.userData.carPaneId = "rear"; }
    mk(L.geos.dark, dark, null);
    const C = L.cavity;
    g.userData.carLid = {
      kind: L.kind, hy: L.hinge.y, hz: L.hinge.z, openRx: L.openRx,
      cutY: L.cutY, halfX: L.halfX, deckHalfX: L.deckHalfX,
      cavity: { z0: C.z0, z1: C.z1, halfX: C.halfX, floorY: C.floorY, topY: C.topY,
        tub: C.tub ? { z0: C.tub.z0, z1: C.tub.z1, x: C.tub.x, y: C.tub.y } : null },
    };
    root.add(g);
    return g;
  }
  /* WHAT RIDES THE LID. The brand face, the model identity and the body's own
     accents (the hatch's roof spoiler, a lip spoiler, deck stripes) are laid on
     the shell as separate meshes; one that sits wholly on the part of the
     shell that is now the lid moves into the lid group, or it would hang in
     the air when the lid lifts. Run per instance, after the face. */
  const _lidBox = new THREE.Box3(), _lidV = new THREE.Vector3();
  function moveToLid(o, lidG) {
    o.position.x -= lidG.position.x; o.position.y -= lidG.position.y; o.position.z -= lidG.position.z;
    lidG.add(o);
  }
  /* A LAMP ACROSS THE SHUT LINE IS TWO LAMPS, the way a real hatchback's are:
     the inner half rides the tailgate, the outer half stays on the body's
     corner post; the plate on a tailgate is the tailgate's. The brand face
     comes MERGED per material (every lens of both ends in one mesh), so the
     face is split triangle by triangle on where each one's middle lies (the
     piece keeps its material, so the bake, the night glow and the brake
     swap treat both halves as the one lamp they were). */
  function splitAcross(o, lidG, test) {
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const P = src.attributes.position;
    if (!P || P.count < 3) return false;
    const names = Object.keys(src.attributes);
    const inner = {}, outer = {};
    names.forEach(function (k) { inner[k] = []; outer[k] = []; });
    let nIn = 0, nOut = 0;
    for (let t = 0; t + 2 < P.count; t += 3) {
      _lidV.set((P.getX(t) + P.getX(t + 1) + P.getX(t + 2)) / 3, (P.getY(t) + P.getY(t + 1) + P.getY(t + 2)) / 3,
        (P.getZ(t) + P.getZ(t + 1) + P.getZ(t + 2)) / 3).applyMatrix4(o.matrix);
      const dst = test(_lidV) ? inner : outer;
      if (dst === inner) nIn++; else nOut++;
      names.forEach(function (k) {
        const A = src.attributes[k], sz = A.itemSize, arr = dst[k];
        for (let v = t; v < t + 3; v++) for (let c = 0; c < sz; c++) arr.push(A.array[v * sz + c]);
      });
    }
    if (!nIn || !nOut) return false;
    const build = function (parts) {
      const g = new THREE.BufferGeometry();
      names.forEach(function (k) { const A = src.attributes[k]; g.setAttribute(k, new THREE.Float32BufferAttribute(parts[k], A.itemSize, A.normalized)); });
      g.computeBoundingSphere();
      return g;
    };
    const m = new THREE.Mesh(build(inner), o.material);
    m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
    m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder;
    m.name = o.name; m.userData = Object.assign({}, o.userData);
    o.geometry = build(outer);
    moveToLid(m, lidG);
    return true;
  }
  function adoptLidParts(root) {
    let lidG = null;
    for (let i = 0; i < root.children.length; i++) {
      const o = root.children[i];
      if (o.userData && o.userData.carLid) { lidG = o; break; }
    }
    if (!lidG) return 0;
    const L = lidG.userData.carLid;
    const zTail = root.userData.partCtx && root.userData.partCtx.rearZ != null ? root.userData.partCtx.rearZ : -9;
    const faceTest = function (c) { return (c.z < zTail + 0.15 || c.z < L.hz && c.y > L.hy - 0.15) && c.y > L.cutY && Math.abs(c.x) <= L.halfX; };
    let n = 0;
    const kids = root.children.slice();
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i];
      if (o === lidG || !o.isMesh || !o.geometry || o.isInstancedMesh || Array.isArray(o.material)) continue;
      const ud = o.userData || {};
      if (ud.paintZone || ud.loftShell || ud.playerWheel || ud.carDoor || ud.carLid || /^cabin/.test(o.name || "")) continue;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const gb = o.geometry.boundingBox;
      if (!gb || !isFinite(gb.min.x)) continue;
      o.updateMatrix();
      _lidBox.copy(gb).applyMatrix4(o.matrix);
      const B = _lidBox;
      const onFace = B.min.z < zTail + 0.15;
      // a face part reaching past the gate (the merged face, a lamp across
      // the line): the triangles on the gate's panel go with it
      if (onFace && B.max.y > L.cutY && splitAcross(o, lidG, faceTest)) { n++; continue; }
      if (B.max.z > L.hz + 0.06 || (B.min.z + B.max.z) / 2 > L.hz - 0.01) continue;   // ahead of the hinge
      const cy = (B.min.y + B.max.y) / 2;
      // on the face: a plate or a badge mostly on the gate rides it whole;
      // anything wholly under the lip is the bumper's
      if (onFace ? (cy < L.cutY || B.min.y < L.cutY - 0.1) : B.min.y < L.cutY - 0.01) continue;
      const ax = Math.max(Math.abs(B.min.x), Math.abs(B.max.x));
      if (ax <= (onFace ? L.halfX + 0.02 : L.deckHalfX + 0.08)) { moveToLid(o, lidG); n++; }
    }
    return n;
  }

  // body mesh from a loft geometry; noSeal because it is authored exact
  function addBody(root, geo, mat, zone) {
    if (!geo) return null;
    geo._shared = true;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.userData.noSeal = true;
    m.userData.loftShell = true;          // the shell itself: never re-homed onto a lid
    if (zone) m.userData.paintZone = zone;
    root.add(m);
    return m;
  }
  // a small shaped part: a box with its top/ends sloped (cached per params)
  function addShaped(root, w, h, d, x, y, z, mat, opts) {
    const m = addSculpt(root, w, h, d, x, y, z, mat, opts);
    m.userData.noSeal = true;
    return m;
  }
  /* WING MIRRORS, at the foot of the A-pillar: a strut out of the belt and a
     housing drawn through six rings, blunt ahead, square behind where the glass
     lies a finger deep in its rim. The upper shell in the car's paint, the lower
     and the rim black, an indicator across its front. */
  const mirrorKit = new Map();
  function mirrorGeos(side) {
    let K = mirrorKit.get(side); if (K) return K;
    const RINGS = [[0.074, 0.030, 0.018, -0.012], [0.066, 0.070, 0.040, -0.005], [0.040, 0.100, 0.058, 0], [0.000, 0.112, 0.066, 0], [-0.034, 0.112, 0.067, 0], [-0.042, 0.106, 0.061, 0], [-0.030, 0.100, 0.055, 0]], N = 16, paintP = [], darkP = [], glassP = [];
    // (x: outboard +; the outer end is the taller and falls back a little)
    const pt = (r, i) => { const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.62, x = Math.sign(c) * Math.pow(Math.abs(c), e) * r[1], y = Math.sign(s) * Math.pow(Math.abs(s), e) * r[2] * (1 + 0.14 * x / 0.11); return [side * (x + r[3]), y, r[0] - 0.10 * Math.max(0, x) * (r[0] > -0.02 ? 1 : 0.35)]; };
    const put = (L, a, b, c) => { if (side < 0) L.push(...a, ...c, ...b); else L.push(...a, ...b, ...c); };
    for (let k = 0; k + 1 < RINGS.length; k++) for (let i = 0; i < N; i++) {
      const a = pt(RINGS[k], i), b = pt(RINGS[k], i + 1), c = pt(RINGS[k + 1], i + 1), d = pt(RINGS[k + 1], i), L = k >= 4 || (i >= N / 2 + 1 && i < N - 1) ? darkP : paintP;
      put(L, a, c, b); put(L, a, d, c);
    }
    const f = [side * RINGS[0][3], 0, RINGS[0][0] + 0.004], g = [0, 0, -0.030];
    for (let i = 0; i < N; i++) { put(paintP, f, pt(RINGS[0], i), pt(RINGS[0], i + 1)); put(glassP, g, pt(RINGS[6], i + 1), pt(RINGS[6], i)); }
    const mk = (L) => {                                    // (smooth across the triangles of one heap)
      let q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(L, 3)); const n = new Map(), p = q.attributes.position, key = (i) => Math.round(p.getX(i) * 1e4) + "|" + Math.round(p.getY(i) * 1e4) + "|" + Math.round(p.getZ(i) * 1e4);
      q.computeVertexNormals(); const nn = q.attributes.normal; for (let i = 0; i < p.count; i++) { const v = n.get(key(i)) || [0, 0, 0]; v[0] += nn.getX(i); v[1] += nn.getY(i); v[2] += nn.getZ(i); n.set(key(i), v); }
      for (let i = 0; i < p.count; i++) { const v = n.get(key(i)), l = Math.hypot(v[0], v[1], v[2]) || 1; nn.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); } q._shared = true; return q; };
    K = { paint: mk(paintP), dark: mk(darkP), glass: mk(glassP) }; mirrorKit.set(side, K); return K;
  }
  function addMirrors(root, sec, zM, paint, trim, k, face) {
    k = k || 1;
    const s = sec(zM), P = CBZ.carBody.P;
    const xg = s.pts[P.G0][0], xs = s.pts[P.S][0], y0 = s.pts[P.G0][1];
    [1, -1].forEach(function (side) {
      const cx = side * (xs + 0.052 + 0.112 * k), cy = y0 + 0.088 * k, G = mirrorGeos(side);
      const arm = addShaped(root, 0.10, 0.028, 0.055, side * (xs + 0.018), y0 + 0.034, zM + 0.002, trim, { noseDrop: 0.010 }); arm.rotation.z = side * 0.42;
      const foot = addShaped(root, 0.05, 0.022, 0.095, side * ((xg + xs) / 2 - 0.004), y0 + 0.010, zM, trim, { noseDrop: 0.008, tailDrop: 0.008 }); foot.rotation.z = side * -0.35;
      [[G.paint, paint], [G.dark, trim], [G.glass, face || chromeMat()]].forEach(function (q) {
        const m = new THREE.Mesh(q[0], q[1]); m.position.set(cx, cy, zM - 0.005); m.scale.setScalar(k); m.rotation.y = side * -0.10; m.castShadow = false; m.userData.noSeal = true; root.add(m);
      });
    });
  }

  function* roadCarSteps(style) {
    const b = BODY[style] || BODY["tesla-3"];
    const root = new THREE.Group();
    const paint = paintMat(style, BODY_COLOR[style] || 0xd1262f, PAINT_OPTS[style] || PAINT_OPTS_EXTRA[style]);
    const glass = glassMat();
    const trim = roleMat("body-trim", "plastic", 0x14171c);
    const under = trim;                        // underbody + wheel-well liner: same black, one bucket
    const S = loftSpec(b, style);
    const B = yield* CBZ.carBody.loftSteps(S), cut = CBZ.carBody.last;
    yield;
    const P = CBZ.carBody.P;
    addBody(root, B.geos.paint, paint, "body");
    addBody(root, B.geos.paintU, paint, "upper");
    addBody(root, B.geos.glass, glass);
    addBody(root, B.geos.trim, trim);
    addBody(root, B.geos.under, under);
    root.userData.loftBody = true;
    // the doors, cut from the shell (see carbody.js pass 4)
    const cabDark = cabinMat();
    for (const D of B.doors) { _loftStyle = style; try { loftDoor(root, D, paint, glass, cabDark); } finally { _loftStyle = null; } yield; }
    // the boot lid / tailgate, cut from the shell too (carbody.js cutLid)
    if (B.lid && CBZ.isMobileDevice && B.lid.geos && B.lid.geos.dark && !B.lid.geos.dark.attributes.color) { const g = B.lid.geos.dark; g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.55), 3)); }
    if (B.lid) loftLid(root, B.lid, paint, glass, CBZ.isMobileDevice ? cabDark : trim);      // (a phone: its inside in the black of the door cards, one draw less for every saloon there is)
    yield; _cabinStyle = style;            // (another body may have been begun meanwhile)
    // the cabin, read off the same shell
    const zF = S.axles[0], zR = S.axles[1];
    const midCab = B.section((S.zRoofF + S.zRoofR) / 2);
    const xG0 = midCab.xG0, xRail = xG0 * S.tumble;
    // the room runs to the backlight base: a saloon's parcel shelf, a hatch's
    // or an SUV's cargo floor (the third row lives there on a six-seater)
    // (a mid-engine car's glass stops at backGlassR: the room ends at the
    // engine bulkhead there, not under the painted cover behind it)
    // the inside of a door's hole, from the sill up to the belt: [x, y, z] at its back edge, at its front edge, and along the sill
    const jambOf = (d) => { const at = (z, i) => { const p = B.section(z).pts[i]; return [p[0] - (S.jamb || 0.09), p[1], z]; }, up = [P.R, P.F, P.M, P.S, P.G0]; return [up.map((i) => at(d.z0, i)), up.map((i) => at(d.z1, i)), [0, 0.25, 0.5, 0.75, 1].map((t) => at(d.z0 + (d.z1 - d.z0) * t, P.R))]; };
    const cabRear = (S.backGlassR != null && !S.flat ? Math.max(S.zDeck, S.backGlassR - 0.1) : S.zDeck) + 0.05;
    const spans = [];
    B.doors.forEach(function (D) { if (D.spec.side > 0) spans.push([D.spec.z0, D.spec.z1]); });
    // THE DASH STAYS UNDER THE GLASS. carseats puts the dash top at
    // belt + 5% of the greenhouse and its front edge 2 cm ahead of the room's
    // zF; under a steeply raked screen (every sports car) a room that starts
    // at the cowl pushed the dash out THROUGH the windscreen base as a black
    // slab across the hood. Walk the room's front back until the glass, at
    // half the cabin width, clears the dash top.
    const roofIn = S.yRoof - S.roofCrown - 0.02;
    const dashTop = midCab.yEdge + Math.max(0.16, roofIn - midCab.yEdge) * 0.05;
    let cabFront = S.zCowl - 0.02;
    for (let z = cabFront; z > S.zRoofF + 0.2; z -= 0.01) {
      const sc = B.section(z + 0.03);
      cabFront = z;
      if (CBZ.carBody.upperY(sc, sc.xG0 * 0.55) > dashTop + 0.01) break;
    }
    // (under an upright tailgate the lining of the last pillar stands in from the glass)
    const lined = Math.max(0, 0.10 - (S.zRoofR - S.zDeck) * 0.2);
    dressCabin(root, {
      cabW: xG0 * 2, zR: cabRear + lined, zF: cabFront,
      zTR: S.zRoofR + lined, zTF: S.zRoofF, roofW: (xRail - 0.05) * 2,
      beltY: midCab.yEdge, roofY: S.open ? midCab.yEdge + 0.52 : S.yRoof - S.roofCrown - 0.02,      // (an open car: the sky is where a head needs it)
      floorY: S.floorY, rows: b.rows, doorSpans: spans, seatLayout: b.seats || undefined,
      doors: S.doors.map((d) => ({ id: d.id, side: d.side, row: d.row, z0: d.z0, z1: d.z1, jamb: jambOf(d) })),
      // a tailgate opens onto the cargo floor (no back wall to the room)
      openRear: !!(B.lid && B.lid.kind === "gate"), open: !!S.open,
    });
    yield;
    // mirrors at the A-pillar base, plates/lamps/grilles come with the brand face
    // on the front door, just behind its leading edge (the A-pillar base)
    const fd = S.doors.filter((d) => d.row === 0)[0];
    if (!(CBZ.carHero && CBZ.carHero[style] && CBZ.carHero[style].dress)) addMirrors(root, B.section, fd ? fd.z1 - 0.1 : S.zCowl - 0.12, paint, trim, 1,
      style === "cybertruck" ? sharedMat("mirror-face", 0x4a5660) : null);      // (the one car with no other chrome on it: a colour, no draw of its own)
    // per-model accents that ride the shell
    const top = (z) => B.section(z).pts[P.RC][1];
    const CP = CBZ.carParts;
    if (CP && CP.deckLip) {
      if (style === "porsche") CP.rearWing(root, S, paint, trim, { w: b.W * 0.40, chord: 0.26, rise: 0.115, z: 0.30, bow: 0.10, feet: [0.62] });
      if (style === "enzo") CP.rearWing(root, S, trim, trim, { w: b.W * 0.40, chord: 0.22, rise: 0.105, z: 0.20, bow: 0.07, feet: [0.70] });
      if (style === "muscle") CP.deckLip(root, S, paint, { h: 0.045, d: 0.20, w: 0.94 });
      if (style === "ferrari") CP.deckLip(root, S, paint, { h: 0.022, d: 0.14, w: 0.88 });
      if (style === "tesla-x") CP.deckLip(root, S, paint, { h: 0.030, d: 0.13, w: 0.90 });
      if (S.roofLip) CP.roofLip(root, S, paint);
      if (style === "suv" || style === "tesla-x") CP.roofRails(root, S, trim);
    }
    if (style === "muscle") {
      const zS = S.zCowl + 0.55;
      addShaped(root, 0.62, 0.075, 0.70, 0, top(zS) + 0.02, zS, trim, { noseDrop: 0.06, topTaper: 0.12 });   // hood scoop
    }
    if (b.bed) makeBedDetails(root, S, B, trim, paint);
    // wheels: tucked into the arches (the tyre's outer face 2 cm inside the fender)
    const rimStyle = CBZ.carParts ? CBZ.carParts.rimStyleFor(style) : "sport5";
    const own = CBZ.carHero && CBZ.carHero[style];
    const calMat = own && own.caliper ? sharedMat("caliper-" + own.caliper.toString(16), own.caliper, { emissive: 0x1a1408, ei: 0.35 }) : /ferrari|enzo|aventador|veyron|porsche|muscle|saetta|massiv|vortice|kestrel|aurore/.test(style)
      ? sharedMat("caliper-red", 0xc23030, { emissive: 0x2a0808, ei: 0.4 })
      : sharedMat("caliper-dk", 0x3a3f45);
    const rf = ({ ferrari: 0.72, enzo: 0.72, aventador: 0.73, veyron: 0.73, porsche: 0.73, muscle: 0.68, lowrider: 0.60,
      hatch: 0.66, suv: 0.65, pickup: 0.61, "tesla-x": 0.68, "tesla-y": 0.68, interceptor: 0.62, pursuit: 0.64, cybertruck: 0.62, kanzler: 0.70, vista: 0.70, vortice: 0.75, aurore: 0.74, kestrel: 0.70, saetta: 0.74, lido: 0.64, obelisk: 0.71, massiv: 0.66,
      spinnaker: 0.70, schwinge: 0.61, menhir: 0.71, couronne: 0.755, artiglio: 0.76, halcyon: 0.62 })[style] || 0.67;
    if (own && own.dress) own.dress(root, S, B, { paint: paint, trim: trim, glass: glass, front: lightFrontMat(), tail: lightTailMat(), chrome: chromeMat() });
    yield;
    placeWheels(root, S, rimStyle, calMat, rf);
    root.userData.vehicleDims = { width: b.W, length: b.L, height: S.yRoof, wheelbase: b.WB };
    yield;
    const grid = {};
    grid.fz = yield* CBZ.carBody.faceGridSteps(B, 1, 25, 19); yield;
    grid.rz = yield* CBZ.carBody.faceGridSteps(B, -1, 25, 19); yield;
    grid.lines = CBZ.carBody.lines(B, 32); yield;
    root.userData.partCtx = loftCtx(style, S, B, b, paint, grid);
    CBZ.carBody.last = cut;                // (templateSteps reads the hood's cut off the last shell made)
    return root;
  }
  // wheels at the real axle positions (addWheels is symmetric about z=0, so
  // the parts it adds are shifted onto the axle midpoint afterwards)
  function placeWheels(root, S, rimStyle, calMat, rf) {
    const zF = S.axles[0], zR = S.axles[1];
    const n0 = root.children.length;
    addWheels(root, S.trackHalf * 2, (zF - zR) / 0.64, S.wheelR, S.wheelW, null, rimStyle, calMat, rf);
    const mid = (zF + zR) / 2;
    for (let i = n0; i < root.children.length; i++) root.children[i].position.z += mid;
  }
  // anchors for the carparts brand face + accessories: the fascia grids let
  // lamps/grilles sit ON the curved skin instead of on a flat plane
  function loftCtx(style, S, B, b, paint, grid) {              // (grid: its fz, rz and lines, when they are made already)
    const P = CBZ.carBody.P;
    const secN = B.section(b.L / 2 - 0.02), secT = B.section(-b.L / 2 + 0.02);
    const noseTop = secN.pts[P.RC][1], tailTop = secT.pts[P.RC][1];
    const faceBot = (s) => s.pts[P.R][1];
    const midCab = B.section((S.zRoofF + S.zRoofR) / 2);
    return {
      w: b.W, len: b.L, style: style, loft: true, noBumpers: true,
      frontZ: b.L / 2, rearZ: -b.L / 2,
      baseY: faceBot(secN) + 0.02,
      headY: lerpN(faceBot(secN), noseTop, 0.72), tailY: lerpN(faceBot(secT), tailTop, 0.68),
      noseTopY: noseTop, tailTopY: tailTop, bodyY: S.yB, baseH: Math.max(noseTop, tailTop) - S.yB,
      roofY: S.yRoof, roofZ: (S.zRoofF + S.zRoofR) / 2, roofW: midCab.xG0 * S.tumble * 2, roofLen: S.zRoofF - S.zRoofR,
      zRoofF: S.zRoofF, zRoofR: S.zRoofR,
      zCowl: S.zCowl, zDeck: S.zDeck, beltY: midCab.yEdge,
      yCowl: +B.section(S.zCowl).pts[P.RC][1].toFixed(3),
      yDeck: +B.section(Math.max(-b.L / 2 + 0.02, Math.min(b.L / 2 - 0.02, S.zDeck))).pts[P.RC][1].toFixed(3),
      // fine grids (4-5 cm): the lamps and intakes are LAID ON these, so a
      // coarse grid's chord error would sink them into the curved corners
      fz: grid ? grid.fz : CBZ.carBody.faceGrid(B, 1, 25, 19), rz: grid ? grid.rz : CBZ.carBody.faceGrid(B, -1, 25, 19),
      sport: /^(porsche|ferrari|enzo|aventador|veyron|saetta|vortice|aurore|kestrel|couronne|artiglio)$/.test(style),
      lines: grid ? grid.lines : CBZ.carBody.lines(B, 32),
      doors: S.doors.map((d) => [d.z0, d.z1, d.side]),
      // the opening lid (carbody.js cutLid): anything laid on the deck or the
      // tail above lidCutY rides the lid (adoptLidParts), so a face part must
      // either sit under it or be happy to lift with it
      lidKind: B.lid ? B.lid.kind : null, lidCutY: B.lid ? B.lid.cutY : null,
      lidHingeZ: B.lid ? B.lid.hinge.z : null, lidHalfX: B.lid ? B.lid.halfX : null,
      // a pickup's open bed (city/cartrunk.js lays a body in it; physics.js makes it jumpable/walkable)
      bed: S.bed ? { z0: S.bed.z0, z1: S.bed.z1, floorY: S.bed.floorY,
        halfX: B.section((S.bed.z0 + S.bed.z1) / 2).pts[S.bed.sails ? P.R1 : P.G0][0] - 0.07,
        wallY: +B.section((S.bed.z0 + S.bed.z1) / 2).yEdge.toFixed(3) } : null,
      paint: paint, open: !!S.open,
    };
  }
  // pickup bed: rail caps, a ribbed floor, tie-down hooks, a tailgate seam
  function makeBedDetails(root, S, B, trim, paint) {
    const bed = S.bed, P = CBZ.carBody.P;
    const mid = B.section((bed.z0 + bed.z1) / 2);
    const sails = !!bed.sails, xw = mid.pts[sails ? P.R1 : P.G0][0];
    const blen = bed.z1 - bed.z0, bz = (bed.z0 + bed.z1) / 2;
    const n = Math.max(4, Math.round(blen / 0.28));
    for (let i = 0; i < n; i++) {
      addShaped(root, xw * 2 - 0.04, 0.018, 0.05, 0, bed.floorY + 0.009, bed.z0 + blen * (i + 0.5) / n, trim);   // floor ribs
    }
    if (!sails) [1, -1].forEach(function (sd) {
      for (let i = 0; i < 4; i++) {                                                                              // rail caps, along the bend of the rail
        const a = B.section(bed.z0 + blen * i / 4), c = B.section(bed.z0 + blen * (i + 1) / 4), xa = a.pts[P.G0][0], xc = c.pts[P.G0][0];
        const m = addShaped(root, 0.075, 0.02, blen / 4 + 0.006, sd * ((xa + xc) / 2 + 0.006), (a.yEdge + c.yEdge) / 2 + 0.008, bed.z0 + blen * (i + 0.5) / 4, trim);
        m.rotation.y = sd * Math.atan2(xc - xa, blen / 4); m.rotation.x = -Math.atan2(c.yEdge - a.yEdge, blen / 4);
      }
    });
    const yh = B.section(-S.L / 2 + 0.03).yEdge - 0.10, zh = -S.L / 2 + (S.sweep ? S.sweep(0.1, -S.L / 2, yh) : 0);
    addShaped(root, 0.34, 0.075, 0.012, 0, yh, zh - 0.002, trim); addShaped(root, 0.24, 0.030, 0.026, 0, yh + 0.004, zh - 0.010, trim);      // the tailgate's handle in its plate
  }

  /* ============================================================
     THE HOLD SHELL — the one primitive both freight bodies are made of.
     ============================================================
     A cargo box the player can stand inside cannot be a solid slab, and it
     cannot be a single box flipped to DoubleSide either: r128 lights a
     back-face with the front face's normal, so an inside-out box is a room lit
     from the wrong side with no thickness at the door reveal. It is FIVE thin
     solid panels — floor, two sides, roof, front bulkhead — whose OUTER faces
     sit exactly where the old slab's faces sat, so the silhouette from thirty
     metres is unchanged and the inside is a room.

     Every panel is marked `noSeal`. vehicles.js's sealSeams inflates thin
     boxes and skirts wide flat ones 0.45 m DOWNWARD to hole-proof exterior
     panel work — correct on a wing mirror, catastrophic on a headliner, which
     is exactly why dressCabin already marks its own pieces. A roof panel
     dragged 0.45 m into the bay would hang through the cargo it is meant to
     cover. (`noSeal` is read by vehicles.js:507.)

     Returns nothing: it draws into `root` and the caller owns the numbers. */
  function addHoldShell(root, o) {
    const t = o.wall == null ? 0.11 : o.wall;              // panel thickness
    const halfW = o.w / 2, zC = (o.zFront + o.zBack) / 2, len = o.zFront - o.zBack;
    const mark = function (m) { m.userData.noSeal = true; m.userData.holdShell = true; return m; };
    // FLOOR — the deck you stand on. Its TOP is the hold's declared floor.
    mark(addBox(root, o.w, t, len, 0, o.floorTop - t / 2, zC, o.deckMat || o.mat));
    // SIDES, inner faces at ±(halfW - t)
    [1, -1].forEach(function (s) {
      mark(addBox(root, t, o.roofY - o.floorTop, len, s * (halfW - t / 2), (o.floorTop + o.roofY) / 2, zC, o.mat));
    });
    // ROOF
    mark(addBox(root, o.w, t, len, 0, o.roofY + t / 2, zC, o.mat));
    // FRONT BULKHEAD — the wall the load stops against under braking.
    mark(addBox(root, o.w, o.roofY - o.floorTop + t * 2, t, 0, (o.floorTop + o.roofY) / 2, o.zFront - t / 2, o.bulkMat || o.mat));
  }

  /* ============================================================
     THE TAILGATE — a bottom-hinged door that IS the ramp.
     ============================================================
     city/vehicle_hold.js's ramp is ONE slab hinged at the sill, rotating about
     local X: standing up it seals the aperture, laid down aft it is a real
     walk surface the ground query (CBZ.mpGroundAt) serves to feet AND to the
     drive sim. So a drop tailgate gives us the door and the ramp for one node
     and one arc — which is also what a moving truck, a step-deck trailer and a
     livestock float actually have. Barn doors would need a second hinge axis,
     a second arc and would still leave nothing to walk up.

     GEOMETRY CONTRACT (the sign convention is vehicle_hold's, not ours): the
     node's ORIGIN is the hinge, on the sill; the leaf hangs from it toward -Z
     and -Y at rotation 0 (lying flat, pointing aft). rotation.x = +closedRx
     stands it up across the opening; rotation.x = openRx lays it down with the
     toe on the ground. The node is a GROUP so vehicles.js's mergeStaticCarParts
     — which only ever bakes direct MESH children of the root — cannot swallow
     it, and it is NAMED because makeProcedural caches one template per style
     and hands out clone(true)s that share userData BY REFERENCE (its own
     comment, line ~1973): the live node is always re-resolved off the instance
     with getObjectByName, exactly as the rotor/prop handles are. */
  function addTailgate(root, name, o) {
    const node = new THREE.Group();
    node.name = name;
    node.position.set(0, o.sillTop, o.sillZ);
    const t = o.leafT == null ? 0.09 : o.leafT, kits = new Map();
    // the outside of the shut leaf: x to the right as you stand behind it, y up it, z out of it
    const face = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)).setPosition(0, -t, 0);
    const on = function (mat, geo, x, y, z, rx, ry, rz) {
      if (!kits.has(mat)) kits.set(mat, []);
      kits.get(mat).push((geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(face, mtx(x, y, z, rx, ry, rz))));
    };
    // its top face at rotation 0 is the sill plane: a flush deck to walk on
    on(o.mat, new THREE.BoxGeometry(o.w, o.len, t), 0, o.len / 2, -t / 2);
    barnDoors(on, o);
    kits.forEach(function (list, mat) {
      const m = new THREE.Mesh(concatGeos(list), mat);
      m.geometry._shared = true;
      m.castShadow = false;
      m.userData.noSeal = true;
      if (mat === o.glass) m.userData.carGlass = true;
      node.add(m);
    });
    node.rotation.x = o.closedRx;                    // shut until somebody opens it
    root.add(node);
    return node;
  }
  /* What that one leaf wears outside: a pair of doors. Skins either side of a shut line
     and black hinges down both edges; then what a van's doors carry (o.glass: dark windows in
     rubber, a pressed panel, a handle, the plate in its tray under a lamp) or a box
     trailer's (o.rods: two lock rods a door in their keepers, a lever across each pair). */
  function barnDoors(on, o) {
    const pad = CBZ.carParts.slabGeo, dw = o.w / 2, H = o.len, T = o.trimMat, SK = 0.014;      // SK: the skins stand this far off the leaf
    on(T, new THREE.BoxGeometry(0.03, H, 0.004), 0, H / 2, 0.002);
    [1, -1].forEach(function (s) {
      on(o.skin || o.mat, pad(dw - 0.010, H - 0.010, SK, 0.012, 0.005), s * dw / 2, H / 2, SK);
      (o.hinges || [0.13, 0.87]).forEach(function (f) {
        on(T, pad(0.13, 0.056, 0.008, 0.012, 0.003), s * (dw - 0.068), H * f, SK + 0.008);
        on(T, cylGeoK(0.013, 0.013, 0.09, 10), s * (dw + 0.001), H * f, SK + 0.004);
      });
      if (o.rods) {
        [0.30, 0.74].forEach(function (k) {
          const x = s * dw * k;
          on(o.rods, cylGeoK(0.016, 0.016, H - 0.05, 10), x, H / 2, SK + 0.034);
          [0.03, 0.36, 0.66, 0.97].forEach((f) => on(T, pad(0.075, 0.06, 0.052, 0.01, 0.006), x, H * f, SK + 0.052));
          on(o.rods, pad(0.34, 0.034, 0.014, 0.012, 0.004), x + (k > 0.5 ? -s : s) * 0.15, H * (k > 0.5 ? 0.46 : 0.51), SK + 0.062);
        });
      }
      if (!o.glass) return;
      const ww = dw * 0.72, wh = H * 0.33, x = s * dw * 0.5;
      on(T, pad(ww, wh, 0.007, 0.055, 0.004), x, H * 0.755, SK + 0.007);
      on(o.glass, pad(ww - 0.044, wh - 0.044, 0.003, 0.038, 0.001), x, H * 0.755, SK + 0.010);
      on(o.mat, pad(ww, H * 0.37, 0.006, 0.035, 0.006), x, H * 0.315, SK + 0.006);
      const F = SK + 0.006;
      if (s > 0) {                                   // the handle: a bar over a dark pocket
        on(T, pad(0.19, 0.07, 0.004, 0.03, 0.002), 0.145, H * 0.545, SK + 0.004);
        on(o.mat, pad(0.155, 0.026, 0.016, 0.012, 0.005), 0.145, H * 0.545, SK + 0.024);
      } else {                                       // the plate: a tray in the pressing, a hooded lamp over it
        const y = H * 0.315;
        on(o.mat, pad(0.63, 0.225, 0.016, 0.03, 0.007, [0.565, 0.165, 0.012]), x, y, F + 0.016);
        on(T, pad(0.565, 0.165, 0.003, 0.004, 0), x, y, F + 0.003);
        on(plateMat(), pad(0.52, 0.115, 0.004, 0.008, 0.001), x, y, F + 0.008);
        on(T, pad(0.30, 0.030, 0.032, 0.010, 0.006), x, y + 0.096, F + 0.040);
        on(plateMat(), pad(0.20, 0.006, 0.020, 0.002, 0), x, y + 0.079, F + 0.034);
      }
    });
  }

  /* Built sheets for the van, on its own section: `B` the loft, x0 y0 the opening its doors
     shut. The frame carries the skin round the corner to the doors' face. */
  function vanFrame(root, B, mat, z0, z1, o) {
    const P = CBZ.carBody.P, sec = B.section(z0), pts = [], add = (g) => putMesh(root, g, mat), sheet = CBZ.carBody.sheet;
    pts.push([CBZ.carBody.sideX(sec, o.y0), o.y0]);
    for (let i = P.R; i <= P.RC; i++) if (sec.pts[i][1] > o.y0 + 0.02) pts.push([sec.pts[i][0], sec.pts[i][1]]);
    const n = pts.map(function (p, i) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return i === pts.length - 1 ? [0, 1] : [dy / l, -dx / l]; });
    const off = (i, d) => [pts[i][0] - n[i][0] * d, pts[i][1] - n[i][1] * d], R = 0.022;
    const inner = pts.map((p) => (p[1] < o.top - 0.02 ? [o.x, p[1]] : [Math.min(p[0], o.x), o.top]));
    [1, -1].forEach(function (s) {
      const v = (q, z) => [s * q[0], q[1], z];
      add(sheet(pts.map((p, i) => [[-0.001, z0 + 0.012], [-0.001, z1 + R], [R * 0.08, z1 + R * 0.6], [R * 0.32, z1 + R * 0.24], [R * 0.75, z1 + 0.001], [R, z1]].map((e) => v(off(i, e[0]), e[1]))), [s, 0, 0]));
      add(sheet(pts.map((p, i) => [v(off(i, R), z1), v(inner[i], z1)]), [0, 0, -1]));
      const k = inner.findIndex((q) => q[1] === o.top), jamb = [inner[0], [o.x, o.top]], head = inner.slice(k);
      if (head[0][0] < o.x - 0.001) head.unshift([o.x, o.top]);
      add(sheet(jamb.map((q) => [v(q, z1), v(q, z0 + 0.01)]), [-s, 0, 0]));
      add(sheet(head.map((q) => [v(q, z1), v(q, z0 + 0.01)]), [0, -1, 0]));
    });
  }
  /* A step bumper in one piece round the tail: a riser, a flat ribbed tread, the bar's face. It
     stays under the leaf when that lies down as a ramp (a drop of tan(openRx) a metre). */
  function vanStep(root, mat, hw, zT, yB, yTop, D) {
    const plan = [], sheet = CBZ.carBody.sheet, out = 0.006, rx = 0.13, rz = D + 0.03;
    [0.30, 0.16, 0.06].forEach((z) => plan.push([hw + out * (z > 0.2 ? 0.1 : 1), zT + z]));
    for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2, e = 0.72; plan.push([hw + out - rx + rx * Math.pow(Math.cos(a), e), zT - D + rz - rz * Math.pow(Math.sin(a), e)]); }
    for (let i = 1; i <= 3; i++) plan.push([(hw + out - rx) * (1 - i / 3), zT - D]);
    const path = plan.concat(plan.slice(0, -1).reverse().map((q) => [-q[0], q[1]]));
    const at = function (q, k, y) { const bx = Math.max(-hw, Math.min(hw, q[0])), bz = Math.max(zT, q[1]); return [bx + (q[0] - bx) * k, y, bz + (q[1] - bz) * k]; };
    const yS = yTop - 0.05;
    [[[[0, yTop], [0.06, yS]], [0, 1, 0]], [[[0.06, yS], [0.90, yS - 0.002]], [0, 1, 0]],
      [[[0.90, yS - 0.002], [0.97, yS - 0.007], [1, yS - 0.020], [1, yB + 0.05], [0.95, yB + 0.018], [0.8, yB], [0, yB]], [0, 0, -1]]].forEach(function (e, i) {
      const rows = path.map((q) => e[0].map((k) => at(q, k[0], k[1])));
      putMesh(root, sheet(i === 0 ? rows.slice(2, -2) : rows, e[1]), mat);
    });
    for (let i = 0; i < 4; i++) RBX(root, mat, -hw * 0.86, hw * 0.86, yS - 0.004, yS + 0.006, zT - D * (0.24 + 0.18 * i), zT - D * (0.16 + 0.18 * i), 0.003);
  }
  // a moulding along the flank at height y: h tall, d proud, its ends run out into the skin
  function flankStrip(root, B, mat, s, z0, z1, y, h, d, dx, dz) {
    const n = Math.max(2, Math.ceil((z1 - z0) / 0.3)), zs = [z0, z0 + 0.015];
    for (let i = 1; i < n; i++) zs.push(z0 + (z1 - z0) * i / n);
    zs.push(z1 - 0.015, z1);
    const rows = zs.map(function (z, i) {
      const e = i === 0 || i === zs.length - 1 ? 0 : 1, sec = B.section(z), X = (v) => CBZ.carBody.sideX(sec, v);
      return [[-0.5, -0.002], [-0.42, d * 0.8 * e], [0, d * e], [0.42, d * 0.8 * e], [0.5, -0.002]].map((q) => [s * (X(y + q[0] * h) + q[1]) - (dx || 0), y + q[0] * h, z - (dz || 0)]);
    });
    return putMesh(root, CBZ.carBody.sheet(rows, [s, 0, 0]), mat);
  }
  // a shut line up the flank at z, lying on the skin from the sill to the rail
  function flankSeam(root, B, mat, s, z, y0, y1, w) {
    const P = CBZ.carBody.P, p = B.section(z).pts, ys = [y0], xs = (y) => { for (let i = P.Lip; i < P.G1; i++) if ((p[i][1] - y) * (p[i + 1][1] - y) <= 0 && p[i][1] !== p[i + 1][1]) return lerpN(p[i][0], p[i + 1][0], (y - p[i][1]) / (p[i + 1][1] - p[i][1])); return p[P.G1][0]; };
    for (let i = P.R; i <= P.G1; i++) if (p[i][1] > y0 + 0.01 && p[i][1] < y1 - 0.01) ys.push(p[i][1]);
    ys.push(y1);
    putMesh(root, CBZ.carBody.sheet(ys.map((y) => [-w / 2, w / 2].map((e) => [s * (xs(y) + 0.0025), y, z + e])), [s, 0, 0]), mat);
  }

  /* ============================================================
     THE SEMI — a day-cab tractor and a step-deck box trailer.
     ============================================================
     BUILT FROM THE INSIDE OUT, the same discipline island_military.js's cargo
     plane was built with, and for the same reason: the point of the object is
     the room, so the room is authored first and the truck is wrapped round it.

     THE BED HEIGHT IS SOLVED, NOT PICKED. The tailgate must reach the ground
     from the sill, and the arc that lays it there is asin(sillTop / leafLen) —
     but the leaf ALSO has to be tall enough to cover the aperture when it
     stands up, so leafLen is pinned by the interior height, not free. A
     standard 1.45 m fifth-wheel deck with a 2.3 m leaf lands the toe 0.4 m in
     the AIR (asin overflows: 1.45 > 2.3·sin is fine, but the slope is 39°, and
     the shipped cargo-plane ramp — the steepest surface the ground sim has
     ever been asked to drive — is 25°). So this is a STEP-DECK: bed at 0.95 m,
     which is the real answer the freight industry reached for exactly this
     problem, and the ramp comes out at 24°. Choose the trailer that fits the
     ramp, do not fight the arithmetic.

     Numbers, once, in metres, local frame, nose at +Z (this engine's forward:
     vehicles.js drives toward +Z at heading 0). */
  const SEMI = (function () {
    const w = 2.50, len = 14.5, wallT = 0.11;
    const noseZ = len / 2, tailZ = -len / 2;              // +7.25 / -7.25
    const cabBackZ = 2.85, gapZ = 2.35;                   // sleeper rear / trailer nose
    const floorTop = 0.95, roofY = 3.20;                  // THE ROOM: 2.25 m of headroom
    const boxTop = roofY + wallT;                         // 3.31 — the trailer's outside
    const holdFrontZ = gapZ - wallT;                      // inner face of the bulkhead
    const holdW = w - wallT * 2;                          // 2.28 clear width
    const leaf = 2.30;                                    // tailgate leaf length
    // asin, not a guess: this is the angle at which the toe touches y = 0.
    const openRx = -Math.asin(Math.min(0.98, floorTop / leaf));
    return {
      w: w, len: len, noseZ: noseZ, tailZ: tailZ, cabBackZ: cabBackZ, gapZ: gapZ,
      wallT: wallT, floorTop: floorTop, roofY: roofY, boxTop: boxTop,
      holdFrontZ: holdFrontZ, holdW: holdW, leaf: leaf, openRx: openRx,
      // 1.53 rad, not π/2: a leaf standing DEAD vertical is coplanar with the
      // trailer's rear face and z-fights it down the whole 2.3 m seam. Three
      // hundredths of a radian leans the top 3 cm proud and the fight is gone.
      closedRx: 1.53,
      cabRoofY: 3.15, wheelR: 0.52,
    };
  })();

  /* THE TRACTOR, rebuilt (2026-10-31, Opus 5.5). A 4x2 long-nose day cab of
     the Peterbilt 389 / Kenworth W900 school, at real metric scale:
       cab 2.16 m wide, 1.55 m deep, roof 3.13 m; hood 1.9 m with the steer
       axle under it (a 3.2 m wheelbase to the drive axle); 1.04 m tyres,
       duals on the drive axle; chrome grille with its bars and badge, the
       crowned hood with its louvres, real arched fenders over the steer
       wheels with the headlamp pods on them, cylinder air cleaners, chrome
       stacks with heat shields, saddle tanks with their straps, steps, grab
       handles, a split raked windscreen in real A-pillars (the dressed cab is
       visible through it), door glass, west-coast mirrors on tube arms, sun
       visor with five cab markers, air horns, the air and electric lines to
       the trailer.
     WHY 4x2 AND NOT A TANDEM: the trailer is a step-deck whose floor sits at
     0.84-0.95 m from the kingpin back (the hold contract: one flat floor, see
     SEMI above), and a 0.52 m drive tyre tops out at 1.04 m. The old rear
     drive axle sat at z 1.30, UNDER the trailer, and its tyres stood 9 cm up
     through the cargo floor — the same fault the comment below fixed for the
     bogie. One drive axle ahead of the trailer nose is a real city day cab
     and needs no wheel in the room.
     THE TRAILER keeps its room, its tailgate-ramp and its hold declaration
     byte for byte; the skin gains what a dry van has: aluminium posts, top
     and bottom rails, corner posts, a rear frame, the red/white conspicuity
     tape, a taped ICC underride guard, a lamp panel with round tails, slider
     rails and hangers over the bogie, crossmembers, landing gear with sand
     shoes and a crank. No partCtx: the tractor's face is authored here, so
     carparts' generic face must not be hung over it. */
  function makeSemi() {
    const S = SEMI;
    const root = new THREE.Group();
    const paint = paintMat("semi", 0xd8dde3, { metalness: 0.46, roughness: 0.42, envMapIntensity: 0.9 });
    const boxPaint = paintMat("semi-box", 0xeceff2, { metalness: 0.30, roughness: 0.60, envMapIntensity: 0.6 });
    const glass = glassMat();
    const trim = roleMat("semi-trim", "plastic", 0x1b1f24);
    const rubber = roleMat("semi-rubber", "plastic", 0x121315);
    const chrome = chromeMat();
    const alu = roleMat("semi-alu", "plastic", 0xb4bbc2);
    const skirtM = roleMat("semi-skirt", "plastic", 0x8e959c);
    // scuffed steel — the bed, and the tailgate. It has to be a DIFFERENT tone
    // from the body: a ramp painted in the trailer's own white vanished on the
    // Freeport's pale concrete. "plastic", not "metal": carfx's metal role
    // carries the fake env reflection and a dark metal renders brighter than
    // the white body it is meant to contrast with.
    const deck = roleMat("semi-deck", "plastic", 0x41474f);
    const head = lightFrontMat(), tail = lightTailMat();
    const marker = sharedMat("semi-marker", 0x7a2c02, { emissive: 0xb83000, ei: 0.9 });
    const tapeR = sharedMat("semi-tapeR", 0xc4202a, { emissive: 0x4a080c, ei: 0.6 });
    const tapeW = sharedMat("semi-tapeW", 0xe9edf0, { emissive: 0x2a2e32, ei: 0.5 });
    const airR = sharedMat("semi-airR", 0xb0222a), airB = sharedMat("semi-airB", 0x2448a8), airY = sharedMat("semi-airY", 0xd8b020);
    const w = S.w, hw = w / 2;
    const sides = (f) => { f(1); f(-1); };

    /* ---- 1. THE ROOM (unchanged contract) ---------------------------------- */
    addHoldShell(root, {
      w: w, zFront: S.gapZ, zBack: S.tailZ, floorTop: S.floorTop, roofY: S.roofY,
      wall: S.wallT, mat: boxPaint, deckMat: deck, bulkMat: paint,
    });

    /* ---- 2. THE TRAILER SKIN ---------------------------------------------- */
    const tL = S.gapZ - S.tailZ, tMid = (S.gapZ + S.tailZ) / 2;
    sides(function (s) {
      // aluminium side posts (a dry van's panels hang between them)
      const posts = 17;
      for (let i = 1; i < posts; i++) {
        const z = S.tailZ + tL * i / posts;
        RBX(root, alu, s * hw, s * (hw + 0.02), S.floorTop + 0.07, S.roofY - 0.05, z - 0.035, z + 0.035, 0.008);
      }
      // top and bottom rails
      RBX(root, alu, s * (hw - 0.02), s * (hw + 0.03), S.roofY - 0.07, S.boxTop + 0.015, S.tailZ - 0.02, S.gapZ + 0.02, 0.015);
      RBX(root, alu, s * (hw - 0.02), s * (hw + 0.03), S.floorTop - 0.17, S.floorTop + 0.08, S.tailZ - 0.02, S.gapZ + 0.02, 0.015);
      // front and rear corner posts
      RBX(root, alu, s * (hw - 0.05), s * (hw + 0.035), S.floorTop - 0.17, S.boxTop + 0.02, S.gapZ - 0.07, S.gapZ + 0.03, 0.02);
      RBX(root, alu, s * (hw - 0.10), s * (hw + 0.035), S.floorTop - 0.17, S.boxTop + 0.025, S.tailZ - 0.07, S.tailZ + 0.10, 0.02);
      // conspicuity tape down the bottom rail: 0.3 m red / 0.3 m white
      const seg = 0.3, n = Math.floor((tL - 0.4) / seg);
      for (let i = 0; i < n; i++) {
        const z0 = S.tailZ + 0.2 + i * seg;
        RBX(root, i % 2 ? tapeW : tapeR, s * (hw + 0.03), s * (hw + 0.036), S.floorTop - 0.10, S.floorTop + 0.0, z0, z0 + seg - 0.004, 0.002);
      }
      // tape up the rear corner posts (the 'L' a trailer wears at night)
      for (let i = 0; i < 4; i++) {
        const y0 = S.floorTop + 0.05 + i * 0.3;
        RBX(root, i % 2 ? tapeW : tapeR, s * (hw - 0.09), s * (hw + 0.025), y0, y0 + 0.29, S.tailZ - 0.076, S.tailZ - 0.07, 0.002);
      }
      RBX(root, tapeR, s * (hw - 0.6), s * (hw - 0.09), S.boxTop - 0.08, S.boxTop - 0.0, S.tailZ - 0.076, S.tailZ - 0.07, 0.002);
      // side skirt (aero), split ahead of the bogie
      RBX(root, skirtM, s * (hw - 0.06), s * (hw - 0.03), S.floorTop - 0.70, S.floorTop - 0.18, S.tailZ + 3.3, S.gapZ - 1.9, 0.01);
      // bogie: slider rails, hangers over each axle, mud flaps
      RBX(root, trim, s * 0.40, s * 0.52, 0.70, 0.84, S.tailZ + 0.6, S.tailZ + 3.1, 0.01);
      [S.tailZ + 1.15, S.tailZ + 2.55].forEach(function (az) {
        RBX(root, trim, s * 0.42, s * 0.54, 0.40, 0.80, az - 0.10, az + 0.10, 0.02);
        CYLX(root, trim, 0.11, 0.18, s * 0.47, 0.74, az - 0.32, "y", 12);     // air spring
      });
      RBX(root, rubber, s * 0.62, s * 1.20, 0.10, 0.62, S.tailZ + 0.56, S.tailZ + 0.59, 0.01);
      // landing gear: square leg, sand shoe, cross brace
      const lz = S.gapZ - 1.35;
      RBX(root, trim, s * 0.66, s * 0.80, 0.16, S.floorTop - 0.12, lz - 0.07, lz + 0.07, 0.01);
      RBX(root, trim, s * 0.60, s * 0.86, 0.0, 0.06, lz - 0.14, lz + 0.14, 0.01);
      barBetween(root, trim, [s * 0.73, 0.45, lz], [s * 0.45, S.floorTop - 0.14, lz + 0.55], 0.05, 0.05);
    });
    // crank on the curb side
    rodBetween(root, chrome, [-0.80, 0.62, S.gapZ - 1.35], [-1.08, 0.62, S.gapZ - 1.35], 0.012);
    rodBetween(root, chrome, [-1.08, 0.62, S.gapZ - 1.35], [-1.08, 0.48, S.gapZ - 1.30], 0.012);
    barBetween(root, trim, [-0.73, 0.45, S.gapZ - 1.35], [0.73, 0.45, S.gapZ - 1.35], 0.05, 0.05);
    // crossmembers under the deck
    for (let z = S.gapZ - 0.9; z > S.tailZ + 3.2; z -= 1.1) RBX(root, trim, -hw + 0.12, hw - 0.12, 0.74, 0.84, z - 0.04, z + 0.04, 0.005);
    // the rear: header, a lamp panel under the sill, round tails, the taped ICC guard
    RBX(root, alu, -hw, hw, S.roofY + 0.005, S.boxTop + 0.03, S.tailZ - 0.07, S.tailZ + 0.05, 0.015);
    RBX(root, trim, -hw + 0.06, hw - 0.06, 0.60, 0.83, S.tailZ - 0.02, S.tailZ + 0.30, 0.01);
    sides(function (s) {
      [1.02, 0.86].forEach(function (x) { CYLX(root, tail, 0.065, 0.03, s * x, 0.715, S.tailZ - 0.03, "z", 16); });
      CYLX(root, marker, 0.05, 0.03, s * 0.70, 0.715, S.tailZ - 0.03, "z", 14);
      RBX(root, trim, s * 0.86, s * 0.96, 0.44, 0.62, S.tailZ - 0.16, S.tailZ + 0.20, 0.01);   // guard struts
    });
    [-0.12, 0, 0.12].forEach(function (x) { CYLX(root, tail, 0.03, 0.03, x, 0.79, S.tailZ - 0.03, "z", 10); });  // ID bar
    RBX(root, trim, -hw * 0.92, hw * 0.92, 0.38, 0.52, S.tailZ - 0.22, S.tailZ - 0.10, 0.015);
    for (let i = 0; i < 8; i++) {
      const x0 = -hw * 0.9 + i * (hw * 1.8 / 8);
      RBX(root, i % 2 ? tapeW : tapeR, x0, x0 + hw * 1.8 / 8 - 0.004, 0.40, 0.50, S.tailZ - 0.226, S.tailZ - 0.22, 0.002);
    }
    // clearance markers across the trailer's leading edge + the glad-hand box
    [-0.34, 0, 0.34].forEach(function (fx) { RBX(root, marker, fx * w - 0.06, fx * w + 0.06, S.boxTop + 0.01, S.boxTop + 0.07, S.gapZ - 0.2, S.gapZ - 0.08, 0.01); });
    RBX(root, trim, -0.24, 0.24, 1.00, 1.24, S.gapZ - 0.01, S.gapZ + 0.05, 0.01);

    /* ---- 3. THE TAILGATE (the door AND the ramp; unchanged contract) ------- */
    addTailgate(root, "semi_tailgate", {
      w: S.holdW, len: S.leaf, sillZ: S.tailZ, sillTop: S.floorTop,
      closedRx: S.closedRx, mat: deck, skin: boxPaint, trimMat: trim, rods: alu, hinges: [0.08, 0.36, 0.64, 0.92], leafT: 0.09,
    });

    /* ---- 4. THE TRACTOR ---------------------------------------------------- */
    const T = {
      cabB: 3.45, cabF: 5.0, cabX: 1.08, floor: 1.02, belt: 2.04, roof: 3.13, roofF: 4.82,
      hoodF: 6.86, steerZ: 6.15, driveZ: 2.95, R: S.wheelR,
    };
    // frame rails + crossmembers (top at 0.80, under the trailer's deck)
    sides(function (s) { RBX(root, trim, s * 0.40, s * 0.50, 0.56, 0.80, 0.6, 6.96, 0.01); });
    [6.6, 5.2, 3.9, 1.2].forEach(function (z) { RBX(root, trim, -0.40, 0.40, 0.60, 0.76, z - 0.05, z + 0.05, 0.005); });
    // the fifth wheel and the deck plate behind the cab
    CYLX(root, trim, 0.42, 0.04, 0, 0.82, 2.0, "y", 24);
    RBX(root, deck, -0.56, 0.56, 0.80, 0.84, 2.42, T.cabB - 0.02, 0.005);
    // bumper, valance, front plate
    RBX(root, chrome, -1.22, 1.22, 0.50, 0.86, 6.98, 7.24, 0.07);
    RBX(root, trim, -0.95, 0.95, 0.46, 0.52, 6.96, 7.16, 0.01);
    putMesh(root, boxGeo(0.31, 0.155, 0.012), plateMat(), 0, 0.67, 7.247);
    RBX(root, trim, -0.58, 0.58, 0.84, 0.96, 6.78, 6.99, 0.01);
    // the grille: chrome surround, dark core, vertical bars, the badge
    RBX(root, chrome, -0.58, 0.58, 0.92, 2.01, 6.80, 7.02, 0.05);
    RBX(root, trim, -0.50, 0.50, 0.99, 1.93, 6.82, 7.03, 0.01);
    for (let i = 0; i < 13; i++) {
      const x = -0.46 + i * (0.92 / 12);
      RBX(root, chrome, x - 0.014, x + 0.014, 1.0, 1.92, 7.0, 7.045, 0.006);
    }
    RBX(root, chrome, -0.50, 0.50, 1.40, 1.44, 7.0, 7.05, 0.01);
    RBX(root, trim, -0.15, 0.15, 1.95, 2.06, 6.98, 7.05, 0.03);
    RBX(root, chrome, -0.12, 0.12, 1.97, 2.04, 7.0, 7.058, 0.02);
    // the hood: crowned, flat-sided, tapering to the grille
    const hoodRing = (z, top, hwh) => ({ z: z, y: (top + 0.92) / 2, hw: hwh, hh: (top - 0.92) / 2, pt: 5, pb: 14 });
    addLoft(root, paint, [hoodRing(T.cabF - 0.04, 2.04, 0.64), hoodRing(5.7, 2.035, 0.635), hoodRing(6.5, 2.02, 0.61), hoodRing(T.hoodF, 2.0, 0.585)], 28);
    sides(function (s) {
      for (let i = 0; i < 5; i++) {                       // hood-side louvres
        const z = 6.0 + i * 0.1;
        RBX(root, trim, s * 0.606, s * 0.625, 1.52, 1.84, z - 0.022, z + 0.022, 0.006);
      }
      RBX(root, chrome, s * 0.60, s * 0.64, 1.10, 1.16, 5.1, 6.7, 0.01);   // hood-side trim strip
    });
    // fenders over the steer wheels, the well liners under them
    sides(function (s) {
      addArc(root, paint, 0.60, 0.62, 0.05, -0.06, Math.PI + 0.26, s * 0.92, T.R, T.steerZ, 24);
      addArc(root, trim, 0.57, 0.50, 0.02, 0.05, Math.PI, s * 0.88, T.R, T.steerZ, 18);
      // headlamp pods on the fender crowns, twin rectangular lenses
      RBX(root, chrome, s * 0.72, s * 1.10, 1.02, 1.25, 6.40, 6.64, 0.04);
      RBX(root, trim, s * 0.75, s * 1.07, 1.05, 1.22, 6.60, 6.655, 0.01);
      [[0.77, 0.90], [0.92, 1.05]].forEach(function (xr) { RBX(root, head, s * xr[0], s * xr[1], 1.07, 1.20, 6.62, 6.67, 0.02); });
      RBX(root, marker, s * 1.10, s * 1.13, 1.06, 1.16, 6.44, 6.60, 0.01);
      // cylinder air cleaner on the cowl, with its band and elbow into the hood
      CYLX(root, chrome, 0.17, 0.86, s * 0.84, 1.48, 5.24, "y", 22);
      CYLX(root, chrome, 0.185, 0.05, s * 0.84, 1.93, 5.24, "y", 22);
      CYLX(root, trim, 0.176, 0.06, s * 0.84, 1.28, 5.24, "y", 22);
      rodBetween(root, chrome, [s * 0.84, 1.76, 5.24], [s * 0.60, 1.76, 5.24], 0.075, 0.075, 14);
      // hood mirror on the fender
      rodBetween(root, chrome, [s * 1.0, 1.15, 5.9], [s * 1.18, 1.52, 5.95], 0.012);
      CYLX(root, chrome, 0.075, 0.04, s * 1.19, 1.58, 5.95, "z", 14);
    });

    // the cab: lower tub, roof, rear wall, pillars, glass
    const DZ0 = 3.712, DZ1 = 4.700; cabTub(root, paint, { x: T.cabX, y0: T.floor, floor: T.floor + 0.24, y1: T.belt, zB: T.cabB, zF: T.cabF, z0: DZ0, z1: DZ1 });
    RBX(root, paint, -T.cabX + 0.01, T.cabX - 0.01, 2.92, T.roof, T.cabB, T.roofF, 0.09);
    RBX(root, paint, -T.cabX, T.cabX, T.belt - 0.04, 2.96, T.cabB, T.cabB + 0.11, 0.03);
    RBX(root, glass, -0.42, 0.42, 2.32, 2.76, T.cabB - 0.012, T.cabB + 0.004, 0.01);
    sides(function (s) {
      RBX(root, paint, s * (T.cabX - 0.08), s * T.cabX, T.belt - 0.04, 2.96, T.cabB, 3.72, 0.02);       // panel behind the door glass
      RBX(root, paint, s * (T.cabX - 0.08), s * T.cabX, 2.86, 2.96, T.cabB, T.roofF, 0.02);            // door header
      RBX(root, paint, s * (T.cabX - 0.08), s * T.cabX, T.belt - 0.04, 2.9, 4.66, 4.72, 0.01);         // vent post
      plateDoor(root, { id: s > 0 ? "FL" : "FR", side: s, x: T.cabX + 0.004, t: 0.075, z0: DZ0, z1: DZ1, zu: 4.655, y0: T.floor + 0.055, y1: 2.862, belt: T.belt - 0.03, paint: paint, glass: glass, dark: trim, chrome: chrome, pull: 1.845 });
      RBX(root, glass, s * (T.cabX - 0.03), s * (T.cabX - 0.012), T.belt + 0.01, 2.78, 4.71, 4.86, 0.01);
      barBetween(root, paint, [s * (T.cabX - 0.05), T.belt - 0.02, T.cabF - 0.02], [s * (T.cabX - 0.05), 2.95, T.roofF - 0.02], 0.10, 0.10);
      // (the door is a door: plateDoor above) grab handles, cab marker
      rodBetween(root, chrome, [s * (T.cabX + 0.05), 1.25, 4.86], [s * (T.cabX + 0.05), 2.45, 4.86], 0.018);
      rodBetween(root, chrome, [s * (T.cabX + 0.05), 1.25, 3.55], [s * (T.cabX + 0.05), 2.30, 3.55], 0.018);
      RBX(root, marker, s * T.cabX, s * (T.cabX + 0.02), 1.90, 1.97, 4.88, 4.97, 0.01);
      // steps ahead of the tank
      RBX(root, deck, s * 0.88, s * 1.12, 0.54, 0.58, 4.54, 4.92, 0.01);
      RBX(root, deck, s * 0.90, s * 1.10, 0.82, 0.86, 4.56, 4.90, 0.01);
      RBX(root, trim, s * 0.86, s * 0.90, 0.52, 1.0, 4.56, 4.90, 0.01);
      // saddle tank with straps, filler cap and a tread plate on top
      CYLX(root, chrome, 0.30, 1.0, s * 0.82, 0.70, 3.98, "z", 26);
      [3.70, 4.26].forEach(function (z) { CYLX(root, trim, 0.313, 0.05, s * 0.82, 0.70, z, "z", 26); });
      CYLX(root, chrome, 0.055, 0.04, s * 0.92, 0.99, 4.36, "y", 12);
      RBX(root, deck, s * 0.66, s * 0.96, 0.985, 1.005, 3.74, 4.20, 0.005);
      // exhaust stack, its heat shield, elbow and the bracket to the cab
      CYLX(root, chrome, 0.075, 2.72, s * 0.97, 2.36, 3.30, "y", 16);
      CYLX(root, trim, 0.082, 0.05, s * 0.97, 3.70, 3.30, "y", 16);
      CYLX(root, alu, 0.095, 0.95, s * 0.97, 1.80, 3.30, "y", 16);
      rodBetween(root, chrome, [s * 0.97, 1.02, 3.30], [s * 0.52, 0.74, 3.30], 0.07, 0.07, 12);
      RBX(root, trim, s * 0.97, s * 1.0, 2.55, 2.62, 3.30, T.cabB + 0.01, 0.01);
      // west-coast mirror on two tube arms, convex spot under it
      rodBetween(root, chrome, [s * T.cabX, 2.62, 4.76], [s * 1.40, 2.62, 4.80], 0.016);
      rodBetween(root, chrome, [s * T.cabX, 2.10, 4.76], [s * 1.40, 2.06, 4.80], 0.016);
      rodBetween(root, chrome, [s * 1.40, 2.0, 4.80], [s * 1.40, 2.68, 4.80], 0.016);
      RBX(root, chrome, s * 1.37, s * 1.47, 2.12, 2.58, 4.74, 4.86, 0.03);
      RBX(root, trim, s * 1.38, s * 1.46, 2.15, 2.55, 4.733, 4.745, 0.004);
      CYLX(root, chrome, 0.08, 0.05, s * 1.43, 1.96, 4.80, "z", 16);
      // air horn on the roof
      CYLX(root, chrome, 0.07, 0.52, s * 0.26, T.roof + 0.07, 4.25, "z", 12, 0.03);
      RBX(root, trim, s * 0.22, s * 0.30, T.roof - 0.01, T.roof + 0.04, 4.10, 4.30, 0.01);
      // drive-axle quarter fender + mud flap
      addArc(root, rubber, 0.60, 0.64, 0.025, Math.PI * 0.42, Math.PI * 1.02, s * 0.92, T.R, T.driveZ, 14);
      RBX(root, rubber, s * 0.62, s * 1.22, 0.14, 0.62, 2.28, 2.31, 0.01);
    });
    // the split raked windscreen and its centre post
    (function () {
      const zb = T.cabF - 0.02, yb = T.belt, zt = T.roofF - 0.02, yt = 2.93;
      const fl = Math.hypot(zt - zb, yt - yb), ang = Math.atan2(zb - zt, yt - yb);
      sides(function (s) {
        const m = putMesh(root, rboxGeo(0.95, fl * 0.97, 0.016, 0.006), glass, s * 0.50, (yb + yt) / 2, (zb + zt) / 2 + 0.004);
        m.rotation.x = -ang;
      });
      barBetween(root, paint, [0, yb, zb], [0, yt, zt], 0.07, 0.05);
    })();
    // sun visor with five cab markers on its lip
    RBX(root, paint, -1.04, 1.04, 2.99, 3.05, T.roofF - 0.04, 5.10, 0.02);
    [-0.6, -0.3, 0, 0.3, 0.6].forEach(function (x) { RBX(root, marker, x - 0.05, x + 0.05, 2.985, 3.035, 5.08, 5.12, 0.01); });
    // air + electrical lines from the back of the cab to the trailer nose
    [[0.12, airR], [0.0, airB], [-0.12, airY]].forEach(function (a) {
      rodBetween(root, a[1], [a[0], 2.45, T.cabB - 0.01], [a[0] * 1.4, 1.65, 2.95], 0.014);
      rodBetween(root, a[1], [a[0] * 1.4, 1.65, 2.95], [a[0] * 1.6, 1.12, S.gapZ + 0.05], 0.014);
    });

    /* ---- 5. THE CABIN, through the ONE shared solver ----------------------
       dressCabin publishes cushionY / seatX / eye / wheel: what puts the
       driver at the wheel and the first-person eye in the cab. */
    dressCabin(root, {
      cabW: (T.cabX - 0.08) * 2, zR: T.cabB + 0.14, zF: T.cabF - 0.10,
      zTR: T.cabB + 0.14, zTF: T.roofF - 0.06, roofW: (T.cabX - 0.1) * 2,
      beltY: T.belt, roofY: 2.90,
      floorY: T.floor + 0.28, rows: 1, seatLayout: "cab2",
      doorSpans: [[DZ0, DZ1]], doors: [1, -1].map((s) => ({ id: s > 0 ? "FL" : "FR", side: s, row: 0, z0: DZ0, z1: DZ1 })),
    });

    /* ---- 6. WHEELS ---------------------------------------------------------
       steer, the drive axle on duals, the trailer bogie on smaller rubber
       (0.40 m tops out at 0.80, under the deck). makeWheel's tyres are tagged
       playerWheel: spared by the merge, spun by the drive loop. */
    const axles = [[T.steerZ, T.R, 1.03, false], [T.driveZ, T.R, 1.08, true], [S.tailZ + 2.55, 0.40, hw - 0.14, true], [S.tailZ + 1.15, 0.40, hw - 0.14, true]];
    axles.forEach(function (ax) {
      const az = ax[0], r = ax[1], outer = ax[2], duals = ax[3];
      sides(function (s) {
        const wheel = makeWheel(r, 0.30, "sixlug", 0.62);
        wheel.rotation.z = -s * Math.PI / 2;
        wheel.position.set(s * outer, r, az);
        root.add(wheel);
        if (duals) {
          const twin = makeWheel(r, 0.28, "sixlug", 0.62);
          twin.rotation.z = -s * Math.PI / 2;
          twin.position.set(s * (outer - 0.32), r, az);
          root.add(twin);
        }
      });
      CYLX(root, trim, 0.06, (outer - 0.3) * 2, 0, r, az, "x", 10);   // the axle
    });

    /* ---- 7. THE DECLARATIONS ---------------------------------------------- */
    root.userData.loftBody = true;           // authored closed: no hole-proofing shell (it would fill the hold)
    // wheelbase stays the number the drive sim has always turned this truck on
    root.userData.vehicleDims = { width: w, length: S.len, height: S.boxTop, wheelbase: S.cabBackZ - S.tailZ - 1.15 };
    /* THE HOLD DECLARATION. Plain numbers plus a NAME — nothing here is a
       THREE object, because makeProcedural's clones share userData by
       reference. Every coordinate is this group's own local frame, which is
       the frame CBZ.vehicleHold's contract asks for. */
    root.userData.holdSpec = {
      id: "semi-trailer", label: "Trailer",
      floor: { x: 0, z: (S.holdFrontZ + S.tailZ) / 2, w: S.holdW, d: S.holdFrontZ - S.tailZ, top: S.floorTop },
      roof: S.roofY,
      walls: [
        { x: -(w / 2 - S.wallT / 2), z: (S.holdFrontZ + S.tailZ) / 2, w: S.wallT, d: S.holdFrontZ - S.tailZ, y0: S.floorTop, y1: S.roofY },
        { x: (w / 2 - S.wallT / 2), z: (S.holdFrontZ + S.tailZ) / 2, w: S.wallT, d: S.holdFrontZ - S.tailZ, y0: S.floorTop, y1: S.roofY },
        { x: 0, z: S.gapZ - S.wallT / 2, w: w, d: S.wallT, y0: S.floorTop, y1: S.roofY },
      ],
      ramp: {
        nodeName: "semi_tailgate", w: S.holdW, len: S.leaf,
        sillZ: S.tailZ, sillTop: S.floorTop,
        closedRx: S.closedRx, openRx: S.openRx, dir: -1, seconds: 2.4,
      },
    };
    return root;
  }

  /* --- THE VAN: a lofted cab-forward body wrapped round a walk-in hold. ---
     The shell is the same loft as every road car (short raked nose, steep
     windscreen, a flat roof running to the tail, real arches) with its TAIL
     LEFT OPEN: the VAN_HOLD_V1 room — floor, sides, roof and bulkhead as
     thick noSeal panels just inside the skin — and the bottom-hinged
     tailgate close it. The hold is carved around the rear wheel tubs (a real
     van's load floor has them too), so the tyres sit in round arches instead
     of inside a painted slab. Contract unchanged: holdSpec + the named
     "van_tailgate" node (city/vehicle_hold.js), dressed cab, two real cab
     doors (boarding.js poses them like a car's). */
  const VAN = { L: 5.60, W: 2.10, FO: 0.92, WB: 3.40, R: 0.36, WW: 0.235, gap: 0.07, yB: 0.25 };
  function* makeVan() {
    const root = new THREE.Group();
    const paint = paintMat("van", 0xe9ebee, { metalness: 0.4, roughness: 0.48, envMapIntensity: 0.8 });
    const glass = glassMat();
    const trim = roleMat("van-trim", "plastic", 0x202428);
    const under = trim;                        // underbody + wheel-well liner: same black, one bucket
    const v = VAN, zN = v.L / 2, zT = -v.L / 2;
    const zF = zN - v.FO, zR = zF - v.WB, Ra = v.R + v.gap;
    const zCowl = zF - 0.18, zRoofF = zCowl - 0.62;
    const yRoof = 2.04, roofC = 0.03;
    const vanHold = CFG.VAN_HOLD_V1 !== false;
    const holdFront = zCowl - 1.36;                 // the bulkhead behind the seats
    const S = {
      L: v.L, W: v.W, axles: [zF, zR], wheelR: v.R, wheelW: v.WW, archGap: v.gap,
      yB: v.yB, noseLift: 0.08, tailLift: 0.0,
      zCowl: zCowl, zRoofF: zRoofF, zRoofR: zT - 0.5, zDeck: zT - 1.0,
      yNose: 0.98, yCowl: 1.16, yDeck: 1.17, yTail: 1.17, yRoof: yRoof,
      hoodKeys: [[zN - 0.22, 1.06], [(zCowl + zN) / 2, 1.12]],
      roofKeys: [[zRoofF, yRoof - 0.03], [zRoofF - 0.5, yRoof], [zT, yRoof]],
      hoodCrown: 0.03, roofCrown: roofC, deckCrown: 0.02,
      tumble: 0.975, beltIn: 0.012, shoulderIn: 0.012, shoulderDrop: 0.02,
      rcNose: 0.26, rcTail: 0.02, endTaperN: 0.04, endTaperT: 0,
      bulge: 0.018, tuck: 0.004, winF: 0.1, winR: 0,
      sideGlassR: holdFront + 0.1, archTrim: true, street: true, charY: 0.80, dish: 0.006,
      ends: { n: { bow: 0.14, p: 2.6, prof: [[0.33, 0.06], [0.46, 0.012], [0.58, 0], [0.70, 0.015], [0.82, 0.05], [0.94, 0.10], [1.02, 0.16]] }, t: { bow: 0, prof: [[0.3, 0], [1.9, 0]] } },      // (its tail is a doorway: flat)
      openTail: vanHold, floorY: v.yB + 0.15,
    };
    const sh0 = CBZ.carBody.makeShape(Object.assign({}, S, { trackHalf: 1 }));
    S.trackHalf = Math.min(sh0.planHalf(zF), sh0.planHalf(zR)) + S.bulge - 0.02 - v.WW / 2;
    const lead = Math.min(zCowl + 0.02, zF - Ra - 0.05);
    S.doors = [];
    [1, -1].forEach(function (side) {
      S.doors.push({ id: "F" + (side > 0 ? "L" : "R"), side: side, row: 0, z0: +(holdFront + 0.14).toFixed(4), z1: +lead.toFixed(4) });
    });
    const B = yield* CBZ.carBody.loftSteps(S);
    yield;
    const P = CBZ.carBody.P;
    addBody(root, B.geos.paint, paint, "body");
    addBody(root, B.geos.paintU, paint, "upper");
    addBody(root, B.geos.glass, glass);
    addBody(root, B.geos.trim, trim);
    addBody(root, B.geos.under, under);
    root.userData.loftBody = true;
    for (const D of B.doors) { loftDoor(root, D, paint, glass, cabinMat()); yield; }
    // ---- THE HOLD, just inside the skin ----
    const tail = B.section(zT + 0.01);
    const railX = tail.pts[P.G1][0];
    const wallT = 0.05;
    const holdHalf = Math.min(railX - 0.012, tail.pts[P.S][0] - 0.02);
    const holdW = holdHalf * 2;
    const floorTop = 0.52;
    const roofY = tail.pts[P.G1][1] - 0.02 - wallT;       // the panel's top stays under the rail
    const boxBack = zT, boxFront = holdFront;
    const vanLeaf = Math.min(1.5, roofY - floorTop + 0.02), doorTop = floorTop + vanLeaf + 0.006, zFace = zT - 0.058;      // the doors' leaf and the frame it shuts in
    const boxD = boxFront - boxBack, boxZ = (boxFront + boxBack) / 2;
    const archTop = v.R + Ra + 0.02;
    const xIn = S.trackHalf - v.WW / 2 - 0.05;
    const a0 = zR - Ra - 0.02, a1 = zR + Ra + 0.02;       // the rear arch's z-span
    const deck = roleMat("van-deck", "metal", 0x4e545c);
    const mark = function (m) { m.userData.noSeal = true; m.userData.holdShell = true; return m; };
    const pbox = (w, h, d, x, y, z, m) => mark(addBox(root, w, h, d, x, y, z, m));
    if (vanHold) {
      const seg = (z0, z1) => [Math.max(boxBack, z0), Math.min(boxFront, z1)];
      // floor: full width fore and aft of the arch, between the tubs over it
      [[boxBack, a0, holdW], [a0, a1, xIn * 2], [a1, boxFront, holdW]].forEach(function (f) {
        const s2 = seg(f[0], f[1]);
        if (s2[1] - s2[0] > 0.02) pbox(f[2], wallT, s2[1] - s2[0], 0, floorTop - wallT / 2, (s2[0] + s2[1]) / 2, deck);
      });
      [1, -1].forEach(function (sd) {
        const x = sd * (holdHalf - wallT / 2);
        [[boxBack, a0, floorTop], [a0, a1, archTop], [a1, boxFront, floorTop]].forEach(function (f) {
          const s2 = seg(f[0], f[1]);
          if (s2[1] - s2[0] > 0.02) pbox(wallT, roofY - f[2], s2[1] - s2[0], x, (f[2] + roofY) / 2, (s2[0] + s2[1]) / 2, paint);
        });
        // the wheel tub: an inverted U over the tyre (a lid at the arch top,
        // an inner wall down to the floor), hollow so the tyre has its well
        const tw = holdHalf - wallT - xIn;
        // (its wall inboard of the body's own black well, or it is what one sees behind the tyre)
        pbox(tw + wallT, wallT, a1 - a0, sd * (xIn + tw / 2 - wallT / 2), archTop + wallT / 2, (a0 + a1) / 2, deck);
        pbox(wallT, archTop - floorTop + wallT, a1 - a0, sd * (xIn - wallT / 2 - 0.002), (floorTop - wallT + archTop) / 2, (a0 + a1) / 2, deck);
      });
      pbox(holdW, wallT, boxD, 0, roofY + wallT / 2, boxZ, paint);                                 // roof lining
      pbox(holdW, roofY - floorTop + wallT * 2, wallT, 0, (floorTop + roofY) / 2, boxFront - wallT / 2, paint);  // bulkhead
      // black stops behind the doors, a sill, and the frame in body colour round them
      [1, -1].forEach((sd) => pbox(wallT + 0.012, roofY - floorTop, 0.05, sd * (holdHalf + 0.006 - wallT / 2), (roofY + floorTop) / 2, zT + 0.027, trim));
      pbox(holdHalf * 2, doorTop - roofY + 0.03, 0.05, 0, (doorTop + roofY + 0.01) / 2, zT + 0.027, trim);
      pbox(holdHalf * 2 + 0.02, 0.075, 0.05, 0, floorTop - 0.042, zT + 0.027, trim);
      vanFrame(root, B, paint, zT, zFace, { x: holdHalf + 0.003, y0: floorTop - 0.08, top: doorTop });
      vanStep(root, trim, tail.hwLow, zT, v.yB, floorTop - 0.070, 0.12);
    }
    yield; _cabinStyle = "van";
    // cab
    const midCab = B.section(zCowl - 0.6);
    dressCabin(root, {
      cabW: midCab.xG0 * 2, zR: holdFront + 0.04, zF: zCowl - 0.02,
      zTR: holdFront + 0.06, zTF: zRoofF, roofW: (midCab.xG0 * S.tumble - 0.05) * 2,
      beltY: midCab.yEdge, roofY: yRoof - roofC - 0.03,
      floorY: S.floorY, rows: 1, seatLayout: "van3",
      doorSpans: S.doors.filter((d) => d.side > 0).map((d) => [d.z0, d.z1]),
      doors: S.doors.map((d) => ({ id: d.id, side: d.side, row: d.row, z0: d.z0, z1: d.z1 })),
    });
    yield;
    addMirrors(root, B.section, lead - 0.1, trim, trim, 1.25);
    // the kerb-side (-x) sliding door: its shut lines, its handle, the roller track behind it
    const sd0 = holdFront + 0.10, sd1 = Math.max(holdFront - 1.12, zR + Ra + 0.10), sSec = B.section(sd1).pts;
    const yLo = sSec[P.R][1] + 0.03, yHi = sSec[P.G1][1] - 0.03;
    flankSeam(root, B, trim, -1, sd1, yLo, yHi, 0.009);
    flankStrip(root, B, trim, -1, sd1 - 1.15, sd1 - 0.03, sSec[P.S][1] - 0.035, 0.026, 0.004);
    flankStrip(root, B, trim, -1, sd0 - 0.30, sd0 - 0.10, 0.93, 0.046, 0.003);
    flankStrip(root, B, paint, -1, sd0 - 0.28, sd0 - 0.12, 0.93, 0.022, 0.018);
    // rub strips at knee height, a length to a panel; the cab doors carry their own
    [1, -1].forEach(function (s) {
      const F = S.doors.find((d) => d.side === s), y = 0.60, h = 0.052, d = 0.013, leaf = root.getObjectByName("door_" + F.id);
      if (leaf) flankStrip(leaf, B, trim, s, F.z0 + 0.02, F.z1 - 0.10, y, h, d, leaf.position.x, leaf.position.z);
      if (s < 0) { flankStrip(root, B, trim, s, sd1 + 0.02, F.z0 - 0.02, y, h, d); if (sd1 - zR - Ra > 0.25) flankStrip(root, B, trim, s, zR + Ra + 0.10, sd1 - 0.02, y, h, d); }
      else flankStrip(root, B, trim, s, zR + Ra + 0.10, F.z0 - 0.02, y, h, d);
    });
    // three amber clearance markers on the cab roof's leading edge
    const marker = sharedMat("van-marker", 0x7a2c02, { emissive: 0xb83000, ei: 0.9 });
    [-0.3, 0, 0.3].forEach(function (f) { addShaped(root, 0.10, 0.04, 0.06, f * v.W, yRoof + 0.005, zRoofF - 0.12, marker); });
    if (vanHold) {
      addTailgate(root, "van_tailgate", {
        w: holdW - 0.01, len: vanLeaf, sillZ: boxBack, sillTop: floorTop,
        closedRx: 1.552, mat: paint, trimMat: trim, glass: glass, leafT: 0.05,
      });
    }
    const rimStyle = CBZ.carParts ? CBZ.carParts.rimStyleFor("van") : "steel";
    placeWheels(root, S, rimStyle, sharedMat("caliper-dk", 0x3a3f45), 0.56);
    root.userData.vehicleDims = { width: v.W, length: v.L, height: yRoof, wheelbase: v.WB };
    yield;
    const grid = {};
    grid.fz = yield* CBZ.carBody.faceGridSteps(B, 1, 25, 19); yield;
    grid.rz = null;                                        // (a doorway in a frame: flat)
    grid.lines = CBZ.carBody.lines(B, 32); yield;
    const ctx = loftCtx("van", S, B, Object.assign({ W: v.W, L: v.L }, v), paint, grid);
    // the tail lamps wrap the rear posts, outside the doors (which carry the plate)
    ctx.tailPost = { x0: holdHalf + 0.006, z: zFace, y0: floorTop + 0.13, y1: floorTop + 0.62, side: 0.085, hiY: (doorTop + tail.pts[P.RC][1]) / 2 - 0.004,
      skin: [P.R, P.F, P.M, P.S, P.G0, P.G1].map((i) => [tail.pts[i][1], tail.pts[i][0]]) };
    ctx.rearZ = zT - 0.12;                                 // (the step bumper's face)
    root.userData.partCtx = ctx;
    if (vanHold) {
      root.userData.holdSpec = {
        id: "van-box", label: "Cargo bay",
        floor: { x: 0, z: boxZ, w: holdW - wallT * 2, d: boxD - wallT * 2, top: floorTop },
        roof: roofY,
        walls: [
          { x: -(holdHalf - wallT / 2), z: boxZ, w: wallT, d: boxD - wallT * 2, y0: floorTop, y1: roofY },
          { x: (holdHalf - wallT / 2), z: boxZ, w: wallT, d: boxD - wallT * 2, y0: floorTop, y1: roofY },
          { x: 0, z: boxFront - wallT / 2, w: holdW, d: wallT, y0: floorTop, y1: roofY },
        ],
        ramp: {
          nodeName: "van_tailgate", w: holdW - 0.01, len: vanLeaf,
          sillZ: boxBack, sillTop: floorTop,
          closedRx: 1.552, openRx: -Math.asin(Math.min(0.98, floorTop / vanLeaf)),
          dir: -1, seconds: 1.5,
        },
      };
    }
    return root;
  }

  // --- superbike (Fable art pass): true sportbike stance — raked twin forks,
  //     wrapping nose fairing + screen, sculpted tank with a rising tail over a
  //     real swingarm, side exhaust can, and a rider folded into the tank.
  //     PROPORTION LAW (real 1000cc sportbike, meters): wheel R≈0.33 (17" rim +
  //     tire), wheelbase 1.42, seat height 0.83, tank peak 0.95, screen 1.13.
  //     The old draft's 0.42m wheels + 1.56m wheelbase read as a cartoon
  //     minibike under a fridge-torso rider; every mass below is placed off
  //     the axle line (y = wheelR) the way the real machine hangs off its
  //     spine: engine slung LOW between the axles, tank ABOVE the frame spine,
  //     tail kicked UP past the rear axle. ---
  /* THE SUPERBIKE, rebuilt (2026-10-31, Opus 5.5). A litre-class sportbike
     (R1 / Panigale school) at its own numbers: 1.42 m wheelbase, 0.66 m
     wheels (120/70 front, 190/55 rear), seat 0.86 m, screen top 1.14 m,
     24-degree rake. What was here was boxes: a slab tank, slab panels, box
     fork legs, a box rider. What is here:
       chassis   twin aluminium beam spars head-to-pivot, a braced swingarm
                 to the rear axle, the chain on its sprockets, the shock
       front     inverted fork (black stanchions, gold lowers) on two triple
                 clamps, twin 320 mm discs with radial calipers, a mudguard
       engine    an inline-four: crankcase, the inclined cylinder block with
                 its fins, the cam cover, clutch and alternator covers, the
                 radiator behind the front wheel, four headers into the
                 collector and a stubby underslung-style side silencer
       bodywork  lofted fairing nose with twin LED slits and the ram intake,
                 smoked double-bubble screen, side fairings, the tank, the
                 seat, the tail cowl kicking up to its LED tail, a hugger
       controls  clip-ons with grips and levers, fairing mirrors, rearsets
       rider     the same contract (a Group named moto_rider, leaned by the
                 drive loop): a tucked rider in leathers built from real
                 limb segments — pelvis, torso with its aero hump, thighs to
                 the tank, shins to the pegs, arms to the bars — wearing the
                 full-face lid from entities/headwear.js.
     Nose +Z; the drive loop spins the two playerWheel tyres. */
  function makeMotorcycle(type) {
    const trail = type === "enduro" || type === "rally";
    const rally = type === "rally";
    const root = new THREE.Group();
    // the body paint: a _bodyPaint material, so recolorBody gives each bike its
    // catalogue colour (the old roleMat was never recoloured: every bike was blue)
    const paint = paintMat("motorcycle", 0x16a0e0, { metalness: 0.4, roughness: 0.35 });
    const black = roleMat("moto-black", "plastic", 0x101317);
    const frameM = roleMat("moto-frame", "plastic", 0x7f878e);
    const engineM = roleMat("moto-engine", "plastic", 0x2a2d31);
    const chrome = chromeMat();
    const gold = roleMat("moto-gold", "plastic", 0xc08624);
    const seatM = roleMat("moto-seat", "interior", 0x18191c);
    const leather = roleMat("moto-rider", "plastic", 0x20242c);
    const accent = roleMat("moto-rider-acc", "plastic", 0xd0d4da);
    const glass = glassMat();
    const red = lightTailMat();
    const white = lightFrontMat();
    const R = 0.33, wb = 0.71;                  // wheel radius, half wheelbase
    const FZ = wb, RZ = -wb, AY = R;            // axles
    // wheels: rear fatter than the front
    [[FZ, trail ? .105 : .13], [RZ, trail ? .14 : .19]].forEach(function (p) {
      const wheel = makeWheel(R,p[1],trail ? "knobby" : "moto");
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, AY, p[0]);
      root.add(wheel);
    });

    /* ---- FRONT END: head at (z .42, y .95), 24 deg rake to the axle ---- */
    const head = [0, 0.95, 0.43];
    const rk = [(FZ - head[2]) / (head[1] - AY), 1];      // dz per unit drop
    const along = (y) => head[2] + (head[1] - y) * rk[0];
    [0.085, -0.085].forEach(function (x) {
      rodBetween(root, black, [x, 1.0, along(1.0)], [x, 0.62, along(0.62)], 0.027, 0.027, 12);   // stanchion
      rodBetween(root, gold, [x, 0.64, along(0.64)], [x, AY + 0.02, along(AY + 0.02)], 0.034, 0.031, 12);  // lower
      // 320 mm disc + radial caliper
      addArc(root,frameM,.16,.007,.032,0,Math.PI*2,x*.82,AY,FZ,28);
      for (let k=0;k<6;k++) {
        const t=k*Math.PI/3;
        rodBetween(root,frameM,[x*.82,AY,FZ],[x*.82,AY+.144*Math.cos(t),FZ+.144*Math.sin(t)],.007);
      }
      barBetween(root, gold, [x * 0.95, AY + 0.06, FZ - 0.15], [x * 0.95, AY + 0.17, FZ - 0.07], 0.03, 0.05, 0.01);
    });
    CYLX(root, chrome, 0.02, 0.24, 0, AY, FZ, "x", 8);                     // axle
    RBX(root, frameM, -0.13, 0.13, 0.98, 1.02, along(1.0) - 0.06, along(1.0) + 0.06, 0.02);   // top clamp
    RBX(root, frameM, -0.13, 0.13, 0.86, 0.90, along(0.88) - 0.06, along(0.88) + 0.06, 0.02); // bottom clamp
    if (!trail) addArc(root, paint, R + 0.03, 0.13, 0.012, 0.35, 1.85, 0, AY, FZ, 14);  // front mudguard

    /* ---- CHASSIS ---- */
    const pivot = [0, 0.44, -0.22];
    [0.15, -0.15].forEach(function (x) {
      barBetween(root, frameM, [x * 0.55, 0.93, 0.40], [x, 0.80, 0.05], 0.05, 0.13, 0.02);      // beam spar (head to tank)
      barBetween(root, frameM, [x, 0.80, 0.05], [x, pivot[1] + 0.02, pivot[2]], 0.05, 0.13, 0.02);   // down to the pivot
      barBetween(root, frameM, [x * 0.92, pivot[1], pivot[2]], [x * 0.85, AY, RZ], 0.045, 0.10, 0.02); // swingarm
    });
    barBetween(root, frameM, [-0.14, 0.40, -0.40], [0.14, 0.40, -0.40], 0.04, 0.05, 0.01);        // swingarm brace
    CYLX(root, chrome, 0.02, 0.30, 0, AY, RZ, "x", 8);
    // Rear subframe carries the seat and silencer. Tie the top of the
    // damper to a crossbar rather than leaving it suspended below the saddle.
    for (const s of [-1,1]) {
      rodBetween(root,frameM,[s*.127,.48,-.23],[s*.12,.82,-.435],.019);
      rodBetween(root,frameM,[s*.12,.82,-.435],[s*.10,.842,-.105],.02);
      rodBetween(root,black,[s*.08,.88,-.645],[s*.042,.72,-.85],.012);
    }
    rodBetween(root,frameM,[-.12,.825,-.167],[.12,.825,-.167],.023);
    rodBetween(root,chrome,[0,.72,-.204],[0,.825,-.167],.019);
    rodBetween(root,black,[.12,.79,-.418],[.221,.46,-.568],.019);
    for(let i=0;i<7;i++) CYLX(root,red,.041,.011,0,.51+.029*i,-.30+.012*i,"y",10).rotation.x=.39;
    // chain run + sprockets (left side), rear disc + caliper (right)
    CYLX(root, engineM, 0.105, 0.012, 0.135, AY, RZ, "x", 22);
    CYLX(root, engineM, 0.045, 0.02, 0.125, 0.42, -0.12, "x", 14);
    barBetween(root, black, [0.13, 0.46, -0.12], [0.135, AY + 0.10, RZ], 0.012, 0.012, 0.004);
    barBetween(root, black, [0.13, 0.38, -0.12], [0.135, AY - 0.10, RZ], 0.012, 0.012, 0.004);
    CYLX(root, chrome, 0.11, 0.006, -0.11, AY, RZ, "x", 22);
    RBX(root, black, -0.13, -0.10, AY + 0.04, AY + 0.12, RZ + 0.06, RZ + 0.14, 0.01);
    rodBetween(root, gold, [0, 0.50, -0.30], [0, 0.78, -0.18], 0.028, 0.028, 10);                  // shock
    CYLX(root, chrome, 0.024, 0.12, 0, 0.62, -0.25, "y", 12).rotation.x=.39;

    /* ---- ENGINE: inline four ---- */
    RBX(root, engineM, -0.17, 0.17, 0.22, 0.50, -0.20, 0.24, 0.05);                               // crankcase
    const blk = putMesh(root, rboxGeo(0.34, 0.26, 0.20, 0.03), engineM, 0, 0.62, 0.20);          // cylinder block, leaning forward
    blk.rotation.x = 0.55;
    for (let i = 0; i < 4; i++) {                                                                   // fins
      const f = putMesh(root, rboxGeo(0.36, 0.012, 0.22, 0.004), black, 0, 0.54 + i * 0.045, 0.24 + i * 0.024);
      f.rotation.x = 0.55;
    }
    const cam = putMesh(root, rboxGeo(0.30, 0.06, 0.18, 0.025), frameM, 0, 0.77, 0.31);           // cam cover
    cam.rotation.x = 0.55;
    CYLX(root, frameM, 0.11, 0.03, -0.185, 0.37, -0.02, "x", 22);                                  // clutch cover
    CYLX(root, frameM, 0.08, 0.03, 0.185, 0.36, 0.06, "x", 20);                                    // alternator cover
    const rad = putMesh(root, rboxGeo(0.40, 0.30, 0.05, 0.015), black, 0, 0.66, 0.36);             // radiator
    rad.rotation.x = -0.35;
    // four headers down and back into the collector, the silencer out the right
    [-0.11, -0.037, 0.037, 0.11].forEach(function (x) {
      rodBetween(root, chrome, [x, 0.56, 0.36], [x * 0.7, 0.24, 0.30], 0.02, 0.02, 8);
      rodBetween(root, chrome, [x * 0.7, 0.24, 0.30], [x * 0.3, 0.19, 0.02], 0.02, 0.02, 8);
    });
    RBX(root, chrome, -0.09, 0.09, 0.14, 0.24, -0.20, 0.06, 0.04);                                  // collector box
    rodBetween(root, chrome, [0.06, 0.20, -0.18], [0.20, 0.36, -0.40], 0.035, 0.035, 10);
    rodBetween(root, chrome, [0.20, 0.38, -0.40], [0.22, 0.52, -0.70], 0.07, 0.06, 18);              // silencer
    rodBetween(root, black, [0.22, 0.52, -0.70], [0.222, 0.53, -0.73], 0.045, 0.045, 14);          // carbon tip

    /* ---- BODYWORK (lofted) ---- */
    if (trail) {
      // High mudguard, fork guards, bolted bash plate and a narrow mask.
      addLoft(root,paint,[
        {z:1.03,y:.85,hw:.05,hh:.012,p:2.2}, {z:.87,y:.86,hw:.078,hh:.022,p:3},
        {z:.64,y:.81,hw:.087,hh:.025,p:3}, {z:.43,y:.84,hw:.085,hh:.035,p:3}],12);
      RBX(root,frameM,-.145,.145,.135,.175,-.125,.225,.012);
      barBetween(root,frameM,[0,.15,.20],[0,.35,.37],.29,.024,.008);
      barBetween(root,paint,[0,.84,.53],[0,1.15,.42],.265,.11,.027);
      RBX(root,black,-.11,.11,.915,1.045,.51,.56,.014);
      RBX(root,white,-.084,.084,.942,1.03,.548,.572,.011);
      for(const s of [-1,1]) {
        barBetween(root,paint,[s*.093,.38,.69],[s*.093,.61,.59],.054,.067,.013);
        barBetween(root,frameM,[s*.163,.22,.26],[s*.195,.78,.225],.03,.038,.01);
        barBetween(root,paint,[s*.17,.72,.06],[s*.187,.87,.31],.052,.245,.013);
        barBetween(root,accent,[s*.20,.75,.077],[s*.216,.87,.29],.012,.046,.006);
        // Bark guards ahead of the grips.
        barBetween(root,paint,[s*.25,1.11,.355],[s*.425,1.098,.31],.024,.072,.009);
        rodBetween(root,frameM,[s*.425,1.098,.31],[s*.405,1.09,.24],.011);
        if(rally) {
          // Frame-mounted hard cases with brushed lids, stays and latches.
          barBetween(root,chrome,[s*.14,.8,-.48],[s*.292,.66,-.55],.024,.024,.004);
          RBX(root,frameM,s*.18,s*.385,.56,.877,-.84,-.41,.035);
          RBX(root,black,s*.17,s*.393,.858,.91,-.845,-.4,.023);
          for(const y of [.59,.825]) RBX(root,black,s*.22,s*.35,y,y+.035,-.855,-.83,.006);
          RBX(root,red,s*.226,s*.343,.693,.733,-.85,-.838,.006);
        }
      }
      if (rally) {
        barBetween(root,glass,[0,1.035,.544],[0,1.355,.411],.296,.016,.007);
        RBX(root,black,-.10,.10,1.07,1.191,.31,.382,.02);
      }
    } else {
    // nose fairing: from the tip back to the tank, wrapping the head
    addLoft(root, paint, [
      { z: 0.84, y: 0.78, hw: 0.05, hh: 0.06, p: 2.4 },
      { z: 0.76, y: 0.80, hw: 0.15, hh: 0.13, p: 2.6 },
      { z: 0.60, y: 0.80, hw: 0.21, hh: 0.20, p: 2.8, hhB: 0.24 },
      { z: 0.42, y: 0.78, hw: 0.22, hh: 0.20, p: 3, hhB: 0.30 },
    ], 22);
    // side fairings over the engine sides, open at the bottom
    [1, -1].forEach(function (s) {
      addLoft(root, paint, [
        { z: 0.44, y: 0.56, hw: 0.025, hh: 0.20, p: 3, x: s * 0.20 },
        { z: 0.20, y: 0.52, hw: 0.025, hh: 0.24, p: 3, x: s * 0.215 },
        { z: -0.06, y: 0.56, hw: 0.02, hh: 0.16, p: 3, x: s * 0.20 },
      ], 12);
      RBX(root, black, s * 0.21, s * 0.235, 0.52, 0.62, 0.06, 0.30, 0.01);     // the vent cut in the panel
    });
    addLoft(root, paint, [                                                     // belly pan
      { z: 0.30, y: 0.22, hw: 0.17, hh: 0.06, p: 3 },
      { z: -0.06, y: 0.22, hw: 0.19, hh: 0.07, p: 3 },
      { z: -0.22, y: 0.28, hw: 0.10, hh: 0.04, p: 3 },
    ], 16);
    // twin LED slits, the ram-air intake between them, number board
    [0.085, -0.085].forEach(function (x) {
      const l = putMesh(root, rboxGeo(0.09, 0.03, 0.03, 0.012), white, x, 0.82, 0.78);
      l.rotation.y = x > 0 ? 0.35 : -0.35;
    });
    RBX(root, black, -0.045, 0.045, 0.70, 0.78, 0.80, 0.85, 0.02);
    // screen
    const scr = putMesh(root, seLoftGeo([
      { z: 0.0, y: 0, hw: 0.15, hh: 0.008, p: 2.2 },
      { z: 0.22, y: 0.02, hw: 0.16, hh: 0.008, p: 2.2 },
      { z: 0.30, y: 0.0, hw: 0.13, hh: 0.008, p: 2.2 },
    ], 16), glass, 0, 0.98, 0.45);
    scr.rotation.x = -0.62;
    RBX(root, black, -0.09, 0.09, 0.95, 1.02, 0.36, 0.42, 0.02);             // clocks
    }
    // tank
    addLoft(root, paint, [
      { z: 0.38, y: 0.95, hw: 0.12, hh: 0.07, p: 2.6, hhB: 0.10 },
      { z: 0.22, y: 0.99, hw: 0.17, hh: 0.10, p: 2.8, hhB: 0.14 },
      { z: 0.0, y: 0.97, hw: 0.17, hh: 0.10, p: 2.8, hhB: 0.14 },
      { z: -0.14, y: 0.90, hw: 0.12, hh: 0.05, p: 2.6, hhB: 0.08 },
    ], 22);
    CYLX(root, chrome, 0.035, 0.012, 0, 1.095, 0.20, "y", 14);                 // filler
    // seat, tail cowl, tail lamp, hugger
    addLoft(root, seatM, [
      { z: -0.10, y: 0.86, hw: 0.13, hh: 0.03, p: 3 },
      { z: -0.40, y: 0.88, hw: 0.12, hh: 0.035, p: 3 },
    ], 16);
    addLoft(root, paint, [
      { z: -0.30, y: 0.80, hw: 0.15, hh: 0.06, p: 3 },
      { z: -0.60, y: 0.88, hw: 0.12, hh: 0.08, p: 3 },
      { z: -0.86, y: 0.98, hw: 0.06, hh: 0.04, p: 3 },
    ], 18);
    RBX(root, red, -0.05, 0.05, 0.96, 1.0, -0.875, -0.86, 0.01);
    addArc(root, black, R + 0.03, 0.20, 0.01, 0.95, 2.0, 0, AY, RZ, 12);      // hugger
    barBetween(root, black, [0, 0.82, -0.78], [0, 0.62, -0.92], 0.05, 0.02, 0.006);   // plate hanger
    putMesh(root, boxGeo(0.17, 0.10, 0.008), plateMat(), 0, 0.60, -0.93, 0.25, 0, 0);
    [1, -1].forEach(function (s) { RBX(root, sharedMat("semi-marker", 0x7a2c02, { emissive: 0xb83000, ei: 0.9 }), s * 0.10, s * 0.14, 0.63, 0.66, -0.92, -0.88, 0.01); });

    /* ---- CONTROLS ---- */
    [1, -1].forEach(function (s) {
      if (trail) {
        barBetween(root,frameM,[0,1.0,.41],[s*.28,1.10,.278],.031,.031,.008);
        rodBetween(root,black,[s*.267,1.1,.28],[s*.407,1.09,.24],.021);
        rodBetween(root,chrome,[s*.239,1.114,.30],[s*.38,1.103,.294],.007);
      } else {
      const c0 = [s * 0.11, 0.92, along(0.92)], c1 = [s * 0.30, 0.90, along(0.92) - 0.08];
      barBetween(root, black, c0, c1, 0.03, 0.03, 0.01);                         // clip-on
      rodBetween(root, black, [s * 0.24, 0.90, c1[2] + 0.015], [s * 0.33, 0.90, c1[2] - 0.01], 0.019, 0.019, 10);  // grip
      barBetween(root, frameM, [s * 0.17, 0.93, c1[2] + 0.06], [s * 0.31, 0.93, c1[2] + 0.08], 0.012, 0.012, 0.004); // lever
      rodBetween(root, black, [s * 0.19, 0.95, 0.56], [s * 0.26, 1.00, 0.54], 0.008);                 // mirror stalk
      const mir = putMesh(root, rboxGeo(0.12, 0.06, 0.05, 0.02), paint, s * 0.29, 1.01, 0.53);
      mir.rotation.y = s * 0.2;
      }
      // rearsets
      rodBetween(root, chrome, [s * 0.15, 0.42, -0.24], [s * 0.20, 0.42, -0.24], 0.012);
      barBetween(root, frameM, [s * 0.15, 0.42, -0.24], [s * 0.15, 0.62, -0.32], 0.02, 0.05, 0.008);
    });

    /* ---- THE RIDER: tucked, in leathers ---- */
    const r = new THREE.Group();
    const lean = function (a, b, r0, r1, m) { rodBetween(r, m || leather, a, b, r0, r1, 12); };
    const joint = function (p, rad, m) { putMesh(r, sphereGeo(rad), m || leather, p[0], p[1], p[2]); };
    const hip = [0, 0.96, -0.30], chest = trail ? [0,1.37,-.15] : [0, 1.20, 0.02];
    // pelvis and torso, with the aero hump on the back
    putMesh(r, rboxGeo(0.33, 0.20, 0.28, 0.08), leather, hip[0], hip[1], hip[2]);
    barBetween(r, leather, [0, 0.98, -0.26], chest, 0.36, 0.22, 0.09);
    // Shoulder girdle joins the sleeves and the neck at the top of the jacket.
    const shY = trail ? 1.355 : 1.205, shZ = trail ? -.141 : .05;
    putMesh(r,rboxGeo(.393,.149,.155,.056),leather,0,shY,shZ);
    for (const side of [-1,1]) {
      putMesh(r,rboxGeo(.113,.055,.147,.022),accent,side*.158,shY+.059,shZ);
      rodBetween(r,leather,[side*.089,shY,shZ],[0,trail?1.46:1.274,trail?-.097:.108],.056);
    }
    if (trail) {
      barBetween(r,accent,[0,1.08,-.337],[0,1.375,-.243],.27,.055,.026);
      for (let i=0;i<5;i++) RBX(r,leather,-.108,.108,1.12+i*.052,1.157+i*.052,-.37+i*.016,-.338+i*.016,.01);
    } else barBetween(r, accent, [0, 1.12, -0.20], [0, 1.24, -0.04], 0.16, 0.06, 0.03);
    joint(trail ? [0,1.42,-.107] : [0, 1.24, 0.08], 0.062);                                               // neck
    [1, -1].forEach(function (s) {
      const sh = trail ? [s*.19,1.36,-.138] : [s * 0.19, 1.22, 0.06];
      const el = trail ? [s*.313,1.19,-.01] : [s * 0.25, 1.06, 0.20];
      const gr = trail ? [s*.34,1.10,.26] : [s * 0.29, 0.92, along(0.92) - 0.10];
      const kn = [s * 0.21, 0.86, 0.05], an = [s * 0.17, 0.48, -0.26];
      joint(sh, 0.065); lean(sh, el, 0.055, 0.048); joint(el, 0.048); lean(el, gr, 0.046, 0.038);
      joint(gr, 0.042, black);                                                   // glove
      lean([s * 0.12, 0.96, -0.28], kn, 0.085, 0.065); joint(kn, 0.066, accent); // thigh to the tank, knee slider
      lean(kn, an, 0.06, 0.045);
      putMesh(r, rboxGeo(0.09, 0.10, 0.24, 0.035), black, an[0], an[1] - 0.02, an[2] + 0.05);   // boot on the peg
    });
    // the helmet: entities/headwear.js's full-face lid, chin down behind the screen
    const lid = CBZ.headwear && CBZ.headwear.build("moto", { color: 0x0d0f12 });
    if (lid) {
      const k = 0.128 / 0.33;
      lid.scale.setScalar(k);
      lid.position.set(0, (trail ? 1.53 : 1.30) - 0.30 * k, trail ? -.085 : .17);
      lid.rotation.x = trail ? .065 : .25;
      if (trail) barBetween(r,leather,[0,1.627,-.039],[0,1.598,.162],.235,.014,.005);
      lid.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
      r.add(lid);
    } else {
      putMesh(r, sphereGeo(0.15), sharedMat("moto-helmet", 0x0d0f12, { emissive: 0x05080a, ei: 0.3 }), 0, 1.33, 0.18).scale.set(1, 0.92, 1.1);
    }
    r.name = "moto_rider";
    r.visible = false;
    root.add(r);
    // The clone resolves the actual group by name. Never serialise an
    // entire Object3D graph in the template's userData.
    root.userData.leanRider = true;
    root.userData.vehicleDims = { width: trail ? .86 : .74, length: wb * 2 + 0.7, height: trail ? 1.72 : 1.55, wheelbase: wb * 2 };
    return root;
  }
  // --- light helicopter (art pass): plan-tapered fuselage pod with a glass
  //     nose bubble, engine cowl + exhaust stub, TAPERED tail boom carrying a
  //     raked fin + stabilizer, 4-blade tapered main rotor on a real hub/mast,
  //     2-blade tapered tail rotor, skid gear with cross-tubes, and a two-tone
  //     accent livery that survives recolor. Ground-driven cosmetic skin by
  //     design for the garage cycler; the campaign also reuses this exact art
  //     asset as its flying prologue transport. Rotor groups keep their names
  //     so every cloned instance resolves and spins its own blades. ---
  // tapered rotor blade: a box along +X (root at the origin) whose chord (z)
  // and thickness (y) shrink toward the tip. Cached + _shared so clone
  // disposal never eats it; pure arithmetic, fully deterministic.
  const bladeGeos = new Map();
  function bladeGeo(len, rootW, tipW, rootT, tipT) {
    const key = [len, rootW, tipW, rootT, tipT].join("|");
    let geo = bladeGeos.get(key);
    if (geo) return geo;
    geo = new THREE.BoxGeometry(len, rootT, rootW);
    geo.translate(len / 2, 0, 0);
    const arr = geo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i] / len;                    // 0 at the root -> 1 at the tip
      arr[i + 1] *= 1 + (tipT / rootT - 1) * t;  // thin toward the tip
      arr[i + 2] *= 1 + (tipW / rootW - 1) * t;  // narrow toward the tip
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo._shared = true;
    bladeGeos.set(key, geo);
    return geo;
  }

  function makeHelicopter() {
    const root = new THREE.Group();
    const body = roleMat("heli-body", "paint", 0x1b2b3c);
    // two-tone accent: a fresh 'paint' material with _bodyPaint STRIPPED so
    // the livery keeps its signal-orange when recolorBody repaints the shell.
    const accent = (function () {
      let m = mats.get("heli-accent"); if (m) return m;
      m = vmat("paint", 0xd14a2a, { metalness: 0.5, roughness: 0.3 });
      m._bodyPaint = false; m._shared = true; mats.set("heli-accent", m); return m;
    })();
    const glass = glassMat();
    const dark = roleMat("heli-dark", "plastic", 0x14171c);
    // blades want DARK metal — vmat('metal') returns the bright chrome
    // singleton (colour ignored), so use a colour-true lambert instead.
    const blade = sharedMat("heli-blade", 0x23272c, { emissive: 0x0a0c0e, ei: 0.3 });
    const groundY = 0.34;   // skid clearance above the ground plane
    // fuselage pod, tapered in PLAN via prismGeo width scales (nose and tail
    // pull in) instead of running as a constant-width slab
    addPrism(root, 1.5, [
      [-1.4, 0, 0.72], [-1.1, 1.0, 0.95], [0.9, 1.0, 1.0], [1.7, 0.55, 0.66], [1.55, 0, 0.66],
    ], groundY, body);
    // canopy: raked glass tub over the front half + a rounded glass NOSE
    // BUBBLE (the light-heli signature). Both use the opaque reflective glass
    // singleton, which satisfies the b-r>0.045 glass value contract.
    addPrism(root, 1.36, [
      [-0.4, 0.08, 1.0], [0.2, 0.92, 0.94], [1.4, 0.5, 0.7], [1.3, 0.1, 0.7],
    ], groundY + 0.02, glass);
    addSphere(root, 0.5, 0, groundY + 0.5, 1.38, glass, 0.92, 0.8, 0.95);   // nose bubble
    // accent cheat-line down both flanks (two-tone livery, recolor-proof)
    [1, -1].forEach(function (side) {
      addBox(root, 0.025, 0.16, 1.7, side * 0.755, groundY + 0.52, 0, accent);
    });
    addBox(root, 0.16, 0.07, 0.07, 0, groundY + 0.16, 1.56, lightFrontMat());   // chin landing light
    // engine cowl on the roof + exhaust stub kicked back
    addBox(root, 0.66, 0.26, 1.15, 0, groundY + 1.1, -0.35, dark);
    const exh = addBox(root, 0.11, 0.11, 0.3, 0.2, groundY + 1.16, -0.98, dark);
    exh.rotation.x = 0.5;
    // TAPERED tail boom: slims in height AND width toward the tail, root
    // buried in the pod's upper rear, tip swept slightly up.
    addPrism(root, 0.4, [
      [-3.8, 0.54, 0.5], [-3.8, 0.78, 0.5], [-1.0, 0.9, 1.0], [-1.0, 0.38, 1.0],
    ], groundY, body);
    addBox(root, 0.36, 0.42, 0.22, 0, groundY + 0.64, -2.5, accent);   // accent band wrapping the boom
    // raked tail fin (accent) + horizontal stabilizer + anti-collision beacon
    addPrism(root, 0.09, [
      [-4.0, 0.30], [-3.86, 1.55], [-3.66, 1.55], [-3.6, 0.55],
    ], groundY, accent);
    addBox(root, 1.0, 0.05, 0.30, 0, groundY + 0.80, -3.0, accent);
    addBox(root, 0.055, 0.05, 0.055, 0, groundY + 1.58, -3.74, lightTailMat());
    // skid gear: tubes with upturned toes, down-struts, cross-tubes under the
    // belly (the old gear had struts floating with no cross members)
    const skidY = 0.06;
    [1, -1].forEach(function (side) {
      addBox(root, 0.07, 0.07, 2.3, side * 0.75, skidY, 0.2, dark);
      const toe = addBox(root, 0.07, 0.07, 0.34, side * 0.75, skidY + 0.09, 1.44, dark);
      toe.rotation.x = -0.55;
      [0.7, -0.3].forEach(function (z) {
        addBox(root, 0.075, 0.30, 0.085, side * 0.72, skidY + 0.16, z, dark);
      });
    });
    [0.7, -0.3].forEach(function (z) {
      addBox(root, 1.44, 0.075, 0.085, 0, skidY + 0.26, z, dark);
    });
    // MAIN ROTOR: cylindrical mast out of the cowl, hub disc + 4 tapered
    // blades with a touch of coning (tips ride up), spins about Y.
    const mastGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.44, 10);
    mastGeo._shared = true;
    const mastMesh = new THREE.Mesh(mastGeo, dark);
    mastMesh.position.set(0, groundY + 1.40, 0.05);
    mastMesh.castShadow = false;
    root.add(mastMesh);
    const rotorY = groundY + 1.58;
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, rotorY, 0.05);
    const hubGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.13, 12);
    hubGeo._shared = true;
    const hub = new THREE.Mesh(hubGeo, dark);
    hub.castShadow = false;
    mainRotor.add(hub);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo(2.95, 0.30, 0.16, 0.055, 0.03), blade);
      b.position.y = 0.03;
      b.rotation.set(0, (i / 4) * Math.PI * 2, 0.028);   // azimuth + coning (XYZ order: Z first)
      b.castShadow = false;
      mainRotor.add(b);
    }
    mainRotor.name = "heli_mainRotor";
    root.add(mainRotor);
    root.userData.mainRotor = mainRotor;
    // TAIL ROTOR: side-mounted hub + 2 tapered blades sweeping the Y-Z plane,
    // spins about X beside the fin. A static gearbox nub bridges the boom
    // face to the hub so the rotor doesn't float beside the fin.
    addBox(root, 0.14, 0.14, 0.14, 0.08, groundY + 1.02, -3.82, dark);
    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.17, groundY + 1.02, -3.82);
    const tHubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.11, 10);
    tHubGeo._shared = true;
    const tHub = new THREE.Mesh(tHubGeo, dark);
    tHub.rotation.z = Math.PI / 2;
    tHub.castShadow = false;
    tailRotor.add(tHub);
    [1, -1].forEach(function (dir) {
      const b = new THREE.Mesh(bladeGeo(0.62, 0.13, 0.08, 0.035, 0.025), blade);
      b.rotation.z = dir * Math.PI / 2;   // blade along ±Y, thickness along the X shaft
      b.castShadow = false;
      tailRotor.add(b);
    });
    tailRotor.name = "heli_tailRotor";
    root.add(tailRotor);
    root.userData.tailRotor = tailRotor;
    root.userData.vehicleDims = { width: 2.1, length: 5.8, height: 2.05, wheelbase: 2.8 };
    return root;
  }

  // --- speedboat: THE GEOMETRY MOVED. It used to be five width-stepped
  //     prisms and a rotated box for a "deep-V keel" right here, and the
  //     marine registry carried `build: null` for key "boat" so that
  //     CBZ.marineHulls.build("boat") bounced back into this file. That split
  //     is why the runabout was the one hull in the fleet nobody could audit.
  //     world/water_hulls.js buildSpeedboat() owns it now — a lofted deep-V
  //     with a hard chine, spray rails, a real three-pane wraparound screen
  //     and a sterndrive — and this is the delegate.
  //
  //     RESOLVED AT CALL TIME, never at parse: index.html parses this file at
  //     :1262 and water_hulls.js at :2158, so CBZ.marineHulls does not exist
  //     while this IIFE runs. It always exists by the time a car is built.
  function makeBoat() {
    const MH = CBZ.marineHulls;
    if (MH && MH.buildable && MH.buildable("boat")) {
      const g = MH.build("boat");
      if (g) return g;
    }
    // No registry at all (water_hulls.js dropped from the build): an empty
    // group is the honest failure. A road car standing in for a boat, or a
    // second copy of the hull maintained here, are both worse.
    console.warn("[playercars] marine registry absent: no hull for style \"boat\"");
    return new THREE.Group();
  }

  // Recolour the body PAINT of a freshly-cloned visual to `color`, leaving every
  // accent material (glass, trim, sills, stripes, chrome, lights) untouched. The
  // template's paint material is tagged `_bodyPaint`; clone(true) shares material
  // refs, so we swap those meshes onto a per-car cloned material (one per unique
  // source paint) and tag it `_playerCarOwned` so detach()/dispose can clean up.
  /* THE PAINT IS REPAINTABLE TWICE, AND THAT USED TO BE THE WHOLE BUG.
     This function used to clear `_bodyPaint` on the clone it minted, on the
     reasoning that a per-car material is no longer "the template's paint".
     But `_bodyPaint` is the only handle anything downstream has for finding a
     car's body, and TWO downstream passes need it after this one runs:

       • race_livery.js `recolorBase()` — the livery's BASE colour. It tests
         `m._bodyPaint`, matched zero materials on every car ever built, and
         silently discarded `livery.base`. Every AI racer on the grid wore its
         catalog paint and the league's team colours never reached the track.
       • CBZ.cityRecolorCar (vehicles.js) — the parked/scenery repaint hook,
         which `cityAddParkedCar(x,z,h,{color})` has always called and which
         had no definition at all.

     So the flag STAYS SET, and a material this instance already owns is
     repainted IN PLACE instead of cloned again — a second pass costs nothing
     and cannot leak. `crashdeform.js:317` already reads the pair as an OR, and
     modshop's respray keys off `_playerCarOwned`, so neither changes meaning.

     AND `STAYS SET` HAS TO BE WRITTEN DOWN, NOT ASSUMED. The block above was
     already correct about WHY the flag must survive — and it still did not,
     because `THREE.Material.clone()` is `new this.constructor().copy(this)`
     and `Material.copy()` only copies the properties three.js itself knows
     about. Every custom tag we hang on a material — `_bodyPaint`, `_shared`,
     `_playerCarOwned` — is dropped on the floor by the clone. The two lines
     below that set `_shared`/`_playerCarOwned` explicitly are why THOSE two
     survived; `_bodyPaint` was left to a comment, so it did not, and the exact
     failure this file predicted happened anyway:

       CBZ.cityRecolorCarBody(car.group, 0x00ff00) on a live race car turned
       ZERO meshes green, and CBZ.carPaintAudit() counted 0 body-paint
       materials on all 391 cars in the world.

     So the tag is re-applied on the clone, in code. A car built through this
     path is paintable for the rest of its life, which is what makes the race
     livery, the parked-car repaint and the respray land at all. */
  function recolorBody(root, color) {
    if (root && root.userData && root.userData.marineLivery) return;
    const c = CBZ.carPaintColor ? CBZ.carPaintColor(color) : new THREE.Color(color);
    const swapped = new Map();
    root.traverse(function (o) {
      // A SHUT DOOR IS NOT IN THE TREE. vehicles.js parks the live door groups
      // off the graph while their baked shut copy draws (bakeShutDoors), so a
      // respray has to reach into the rig or the first door you open comes
      // out in the showroom colour.
      const rig = o._cbzDoorRig;
      // (leaves nobody has asked for yet are not made: they take this paint when they are, vehicles.js lazyDoorRig)
      if (rig && rig._lazy && !rig._made) rig._paint = color;
      else {
        if (rig && rig.doors) for (let i = 0; i < rig.doors.length; i++) if (!rig.doors[i].parent) rig.doors[i].traverse(paintOne);
        if (rig && rig.lid && !rig.lid.parent) rig.lid.traverse(paintOne);
      }
      paintOne(o);
    });
    function paintOne(o) {
      const m = o.material;
      if (!m || Array.isArray(m) || !m._bodyPaint) return;
      if (m._playerCarOwned) {                 // ours already — repaint, don't mint
        if (m.color && m.color.copy) m.color.copy(c);
        if (m.emissive && m.emissive.copy) m.emissive.copy(c).multiplyScalar(0.03);
        if (CBZ.carPaintFinish) CBZ.carPaintFinish(m, color);   // solid or metallic, per colour
        return;
      }
      let nm = swapped.get(m.id);
      if (!nm) {
        nm = m.clone();
        nm.color = c.clone();
        if (nm.emissive) nm.emissive = c.clone().multiplyScalar(0.03);
        nm._shared = false; nm._playerCarOwned = true;
        // RE-APPLIED, NOT INHERITED: Material.clone() does not carry custom
        // props (see the block comment). Without this line the car becomes
        // unpaintable the instant it is first painted.
        nm._bodyPaint = CFG.CAR_PAINT_HANDLE_V2 !== false;
        if (CBZ.carPaintFinish) CBZ.carPaintFinish(nm, color);
        swapped.set(m.id, nm);
      }
      o.material = nm;
    }
  }
  // THE ONE REPAINT VERB. Published so no other file re-implements the
  // `_bodyPaint` traversal (race_livery.js had a byte-copy of it, and that copy
  // is what went dead when this one changed a flag).
  CBZ.cityRecolorCarBody = recolorBody;

  /* THE SEE-INSIDE DISCIPLINE, BORROWED FROM THE BUILDINGS.
     city/buildings.js has one rule that makes a lit office read through a
     curtain wall from the street: interior dressing at renderOrder 0, the
     glass pane at renderOrder 1, the interior glow at -1. Car glass set no
     render order at all — it survived on the sort three.js happens to do
     (transparent after opaque, and CBZ.glass never writes depth), which is
     correct today and is nobody's contract tomorrow. One traverse per STYLE
     TEMPLATE — not per car — states it out loud: every transparent pane on a
     vehicle draws after every opaque thing inside it. Object3D.copy carries
     renderOrder, so all ~N clones of a style inherit it for free. */
  function markGlassOrder(root) {
    if (!root || !root.traverse) return 0;
    let n = 0;
    root.traverse(function (o) {
      const m = o.material;
      if (!m || Array.isArray(m) || !m.transparent) return;
      o.renderOrder = 1;
      if (m._lampGlass) return;                 // (over a lamp: bodywork, it folds with the wing and never takes a window's place)
      o.userData.carGlass = true;
      n++;
    });
    root.userData.glassPanes = n;
    return n;
  }

  /* THE FIRST OF A STYLE, A PIECE AT A TIME (city/vehicles.js lookSteps): its shell, its
     cabin, its wheels, the grids of its face. In one go it was 60 to 600 ms on the Mac
     (own bench of the 26 street models, 2026-12-22), in the step a new model came down
     the street. Whoever wants it at once has it at once (makeProcedural). */
  CBZ.cityCarTemplateSteps = function* (style) { if (!procTemplates.has(style)) yield* templateSteps(style); };
  function* templateSteps(style) {
      let template = null;
      _cabinStyle = style;                 // dressCabin: which seat model to upholster
      const loft0 = CBZ.carBody && CBZ.carBody.last;
      if (style === "van") template = yield* makeVan();
      // SEMI_TRUCK_V1 off → no builder answers, so the fleet placer below finds
      // nothing to place and no semi exists. Deliberately NOT a fallback to a
      // road car: a truck spawn that quietly becomes a hatchback is worse than
      // an empty yard, because it hides the revert.
      else if (style === "semi") { if (CFG.SEMI_TRUCK_V1 === false) return null; template = makeSemi(); }
      else if (style === "motorcycle" || style === "enduro" || style === "rally") template = makeMotorcycle(style);
      else if (style === "helicopter") template = makeHelicopter();
      // REGISTERED BODIES (city/emergencykit.js: ambulance, fire engine, SWAT
      // truck) build themselves from CBZ.cityCarKit — the same materials,
      // wheels, doors and cabin solver as every body in this file.
      else if (CBZ.carStyleBuilders && CBZ.carStyleBuilders[style]) template = CBZ.carStyleBuilders[style]();
      // (c) REGISTERED MARINE HULLS build themselves (world/water_hulls.js).
      // `buildable` is deliberately not `get`: the registry also carries a
      // record for "boat" — the physics spec + price for the runabout below —
      // and that record has NO build(), so the existing makeBoat() art stays
      // the one and only authority on the runabout's geometry.
      else if (CBZ.marineHulls && CBZ.marineHulls.buildable(style)) template = yield* CBZ.stepped(CBZ.marineHulls.build, null, [style]);
      else if (style === "boat") template = makeBoat();
      else template = yield* roadCarSteps(style);
      // where this body's hood is cut (carbody.js hoodCut), for city/enginebay.js.
      // Filed by style: on the template it would be copied for every car.
      if (procTemplates.has(style)) return procTemplates.get(style);         // (somebody could not wait for it)
      const loft1 = CBZ.carBody && CBZ.carBody.last;
      if (loft1 && loft1 !== loft0 && loft1.hood) CBZ.carBody.hoods.set(style, loft1.hood);
      markGlassOrder(template);
      // THE FULL FACE CONTEXT STAYS WITH THE TEMPLATE. Object3D.clone deep-
      // copies userData through JSON, so a partCtx carrying the paint material
      // and the fascia grids was serialised again for EVERY car in the city.
      // The instance keeps a slim, numbers-only copy (same keys, minus the
      // heavy ones); the face builder reads the full one from here.
      const full = template.userData.partCtx;
      if (full) {
        tplCtx.set(template, full);
        const slim = {};
        for (const k in full) if (k !== "paint" && k !== "fz" && k !== "rz" && k !== "lines") slim[k] = full[k];
        template.userData.partCtx = slim;
      }
      procTemplates.set(style, template);
      procTemplateAt.set(style, performance.now());
      return template;
  }
  function makeProcedural(style, color, model) {
    if (style === "motorcycle" && (model?.designStyle === "enduro" || model?.designStyle === "rally")) style = model.designStyle;
    let template = procTemplates.get(style);
    if (!template) { const it = templateSteps(style); let q; do q = it.next(); while (!q.done); template = q.value; if (!template) return null; }
    procTemplateAt.set(style, performance.now());
    const clone = template.clone(true);
    // clone(true) copies userData by reference, so animated-group handles still
    // point at the (hidden) template. Re-resolve them against the clone by name
    // so the per-frame update spins THIS instance's rotors/prop/rider.
    if (template.userData.mainRotor) clone.userData.mainRotor = clone.getObjectByName("heli_mainRotor");
    if (template.userData.tailRotor) clone.userData.tailRotor = clone.getObjectByName("heli_tailRotor");
    if (template.userData.boatProp) clone.userData.boatProp = clone.getObjectByName("boat_prop");
    if (template.userData.leanRider) clone.userData.leanRider = clone.getObjectByName("moto_rider");
    // BRAND FACE (grille/lamps/badge/bumpers/exhaust) + per-model identity are
    // applied to the INSTANCE, not the template: several marques share one
    // silhouette (a Kanzler and a Surge are both "tesla-s"), so the face must
    // follow the catalog model, defaulting to the silhouette's home marque.
    // Applied BEFORE recolorBody so body-colour face panels get the car's paint.
    const ctx = tplCtx.get(template) || template.userData.partCtx;
    if (ctx && CBZ.carParts) {
      const brand = (model && model.brand) || CBZ.carParts.brandForStyle(style);
      CBZ.carParts.applyBrandFace(clone, brand, ctx);
      if (model) CBZ.carParts.applyModelIdentity(clone, model, ctx);
    }
    if (color != null) recolorBody(clone, color);
    adoptLidParts(clone);
    return clone;
  }

  // Pure visual builders for authored scenes. The campaign prologue asks for
  // this instead of maintaining a separate lower-detail helicopter stand-in.
  CBZ.debugBuildPlayerVehicle = CBZ.debugBuildPlayerVehicle || {};
  CBZ.debugBuildPlayerVehicle.helicopter = function () {
    if (CBZ.airframes && CBZ.debugBuildPlayerAir && CBZ.debugBuildPlayerAir.chopper) {
      const g = CBZ.debugBuildPlayerAir.chopper({ body: 0x1b2b3c, accent: 0xd14a2a, belly: 0x111820 });
      g.userData.mainRotor = g.userData.rotor;
      g.userData.tailRotor = g.userData.trotor;
      return g;
    }
    return makeProcedural("helicopter", null, null);
  };

  function markFerrariShared(root) {
    root.traverse(function (o) {
      if (o.geometry) o.geometry._shared = true;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach(function (m) { if (m) m._shared = true; });
    });
  }

  function preloadFerrari() {
    if (ferrariTemplate || ferrariLoading || !THREE.GLTFLoader) return;
    ferrariLoading = true;
    const loader = new THREE.GLTFLoader();
    if (THREE.DRACOLoader) {
      const draco = new THREE.DRACOLoader();
      /* VENDORED, NOT FETCHED. This used to pull the Draco decoder off
         unpkg.com at runtime — a CDN round trip on the critical path of the
         first Ferrari, a hard failure with no network, and code downloaded
         from a third party at run time, which is the one thing an App Store
         build may not do. The decoder now lives in src/vendor/draco/gltf/
         (three r128's own copy, 0.8 MB, still lazy: DRACOLoader fetches it
         only when a Draco-compressed mesh actually arrives). */
      draco.setDecoderPath(SRC_ROOT + "vendor/draco/gltf/");
      loader.setDRACOLoader(draco);
    }
    loader.load("assets/cars/ferrari.glb", function (gltf) {
      ferrariTemplate = gltf.scene.children[0] || gltf.scene;
      markFerrariShared(ferrariTemplate);
      ferrariLoading = false;
      if (active && active.detailStyle === "ferrari") attach(active, "ferrari");
    }, undefined, function (err) {
      ferrariLoading = false;
      console.warn("[player car] Ferrari mesh unavailable; using lightweight sports fallback.", err);
    });
  }

  function importedFerrari(car) {
    if (!ferrariTemplate) return null;
    const root = ferrariTemplate.clone(true);
    const size = new THREE.Vector3();
    const bounds = new THREE.Box3().setFromObject(root);
    bounds.getSize(size);
    const scale = 4.72 / Math.max(size.x, size.z);
    root.scale.setScalar(scale);
    // ORIENT the import so its NOSE points local +z — this engine's forward
    // (procedural cars put the grille at +z, and vehicles.js drives toward +z at
    // heading 0). Derive the nose straight from the wheel nodes (front = wheel_fl/
    // fr, rear = wheel_rl/rr) so it's correct for ANY car GLB, not a guess: yaw the
    // model so the front→rear axis lands on +z. The bundled ferrari.glb is modelled
    // length-along-Z with its nose at -z (front wheels z≈-1.15, rears z≈+1.50,
    // wheelbase 2.65), so this resolves to a 180° spin — the OLD `size.x>size.z ?
    // -π/2` test never fired for this Z-long mesh, so the car drove tail-first.
    let fx = 0, fz = 0, fn = 0, rx = 0, rz = 0, rn = 0;
    const wp = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse(function (o) {
      const m = o.name && /^wheel_(fl|fr|rl|rr)$/.exec(o.name);
      if (!m) return;
      o.getWorldPosition(wp);
      if (m[1].charAt(0) === "f") { fx += wp.x; fz += wp.z; fn++; } else { rx += wp.x; rz += wp.z; rn++; }
    });
    if (fn && rn) {
      const nx = fx / fn - rx / rn, nz = fz / fn - rz / rn;   // nose vector (front − rear)
      root.rotation.y = Math.atan2(-nx, nz);                  // yaw that lands the nose on +z
    } else if (size.x > size.z) {
      root.rotation.y = -Math.PI / 2;                         // fallback: a length-along-X import with no named wheels
    }
    root.position.y = -bounds.min.y * scale;
    root.userData.vehicleDims = { width: Math.min(size.x, size.z) * scale, length: Math.max(size.x, size.z) * scale, height: size.y * scale, wheelbase: 2.65 };
    const body = root.getObjectByName("body");
    if (body && body.material && body.material.clone) {
      body.material = body.material.clone();
      body.material.color.setHex(car.color || 0xd1262f);
      body.material._playerCarOwned = true;
    }
    collectWheels(root);
    return root;
  }

  function placeholder(car, hide) {
    if (!car._cityPlaceholder) car._cityPlaceholder = car.group.children.slice();
    car._cityPlaceholder.forEach(function (child) { child.visible = !hide; });
  }

  function detach(car) {
    if (!car) return;
    if (car._playerCarVisual) {
      car._playerCarVisual.traverse(function (o) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        list.forEach(function (m) { if (m && m._playerCarOwned && m.dispose) m.dispose(); });
      });
      car.group.remove(car._playerCarVisual);
      car._playerCarVisual = null;
    }
    car._visualDims = null;
    placeholder(car, false);
  }

  function attach(car, style) {
    if (!car) return false;
    if (active && active !== car) detach(active);
    detach(car);
    let visual = style === "ferrari" ? importedFerrari(car) : makeProcedural(style);
    if (!visual) visual = makeProcedural("aventador");
    collectWheels(visual);
    visual.name = "player-car-" + style;
    visual.userData.playerCarStyle = style;
    car.group.add(visual);
    car._playerCarVisual = visual;
    car._playerCarActualStyle = style;
    car._visualDims = visual.userData.vehicleDims || car.dims || null;
    // publish the handling-feel hook so the driving sim can read it per style.
    car._playerCarFeel = feelFor(style);
    active = car;
    ensureCabin(car);
    placeholder(car, true);
    return true;
  }

  // Resolve a procedural STYLE for a car or a raw model. Named models carry a
  // valid `detailStyle` (e.g. "suv","muscle","tesla-3"); otherwise fall back to
  // the name, then the body class, then a clean sedan. Used for BOTH the driven
  // car AND every ambient car now (city/vehicles.js builds the same visual).
  function inferStyle(car) {
    const model = car && (car.model || car);   // accept a car OR a model directly
    // (b) a REGISTERED MARINE KEY is as valid a detailStyle as a STYLE_LABEL one.
    if (model && model.detailStyle
        && (STYLE_LABEL[model.detailStyle]
            || (CBZ.marineHulls && CBZ.marineHulls.get(model.detailStyle)))) return model.detailStyle;
    const name = model ? (model.name || "") : "";
    // (a) THE HULL REGISTRY OWNS BOATS (world/water_hulls.js). It resolves a
    // real class — RIB, runabout, sport cruiser, motor yacht — where the
    // regex below could only ever alias every marine name onto the ONE
    // 6.2m runabout mesh. Returns null for anything it doesn't recognise, so
    // the legacy regex stays as the fallback (and as the ratchet:
    // CBZ.marineHullAudit() counts it until it can be deleted).
    if (CBZ.marineHulls) {
      const mk = CBZ.marineHulls.styleFor(name, model);
      if (mk) return mk;
    }
    if (/ferrari/i.test(name)) return "ferrari";
    if (/charger|mustang|camaro|challenger/i.test(name)) return "muscle";
    if (/impala|cadillac|low\s*rider/i.test(name)) return "lowrider";
    if (/corvette|370z/i.test(name)) return "porsche";
    if (/harley|ducati|bike|moto|superbike|chopper/i.test(name)) return "motorcycle";
    if (/heli|chopper|buzzard|maverick/i.test(name)) return "helicopter";
    if (/boat|speedboat|jetmax|yacht|dinghy/i.test(name)) return "boat";
    if (/van|transit|sprinter|cargo/i.test(name)) return "van";
    if (/cybertruck/i.test(name)) return "cybertruck";
    if (/f-150|f150|rampart|silverado|ram 1500|pickup|tacoma|tundra/i.test(name)) return "pickup";
    if (/cherokee|escalade|suburban|tahoe|suv|range/i.test(name)) return "suv";
    if (/mercedes/i.test(name)) return "kanzler";
    if (/prius|civic|golf|hatch/i.test(name)) return "hatch";
    if (/caravan/i.test(name)) return "tesla-y";
    // body-class fallback so generic traffic still gets a fitting silhouette
    const body = model && model.body;
    if (body === "muscle") return "muscle";
    if (body === "suv") return "suv";
    if (body === "van") return "van";
    if (body === "pickup") return "pickup";
    if (body === "coupe") return "porsche";
    if (body === "hatch") return "hatch";
    return "tesla-3";
  }
  CBZ.cityInferCarStyle = inferStyle;

  // Promotion no longer SWAPS the body — every car (city/vehicles.js) is already
  // built with its detailed, per-car-coloured visual. Promotion just registers
  // this car as the active one so the driving sim spins ITS wheels and reads its
  // handling feel. (Legacy fallback: a car built without a unified visual — e.g.
  // the headless box rig — still gets a hero overlay via attach.)
  CBZ.cityPromotePlayerCar = function (car) {
    if (!car) return;
    const grp = car.group, ud = grp && grp.userData;
    const visual = ud && ud.carVisual;
    if (visual) {
      collectWheels(visual);
      car._playerCarVisual = visual;
      if (visual.userData.leanRider) visual.userData.leanRider.visible = true;
      car.detailStyle = ud.carStyle || inferStyle(car);
      car._playerCarFeel = feelFor(car.detailStyle);
      car._visualDims = visual.userData.vehicleDims || car.dims || null;
      active = car;
      ensureCabin(car);
      return;
    }
    car.detailStyle = car.detailStyle || inferStyle(car);
    if (car.detailStyle === "ferrari") preloadFerrari();
    attach(car, car.detailStyle);
  };

  CBZ.cityDemotePlayerCar = function (car) {
    const vis = car?._playerCarVisual;
    if (vis?.userData.leanRider) {
      vis.userData.leanRider.visible = false;
      vis.rotation.z = 0; car._lastHeading = null;
    }
    // Only tear down a LEGACY overlay (one that hid a box rig). The unified
    // visual IS the car's permanent body — leave it in place when you step out.
    if (car && car._cityPlaceholder) detach(car);
    if (active === car) active = null;
  };

  // Rebuild a car's unified visual for a new style, keeping its colour. Used by
  // the [C] style-cycler AND any system that re-skins a car in place.
  function setUnifiedVisual(car, style) {
    const grp = car && car.group; if (!grp) return false;
    /* A BODY WITH A ROOM IN IT CANNOT BE RE-BODIED. This function's whole job
       is `grp.remove(old)` followed by a fresh silhouette — which for a freight
       vehicle destroys the hinged door node city/vehicle_hold.js is holding a
       reference to, and the five shell panels that ARE the room, while leaving
       the hold's rig (anchored to `grp`, which survives) quietly carrying
       whatever was strapped inside a body that no longer exists.
       Every route in — the [C] cycler, the mod shop, the net re-skin — passes
       through here, so the refusal lives here rather than at three call sites.
       It is the same law as "one author per object": the load space is part of
       the vehicle, not a paint job over it. */
    if (grp.userData && grp.userData.holdSpec) return false;
    // a Bullring stock car IS its body (city/speedway_race.js): no restyle
    if (grp.userData && grp.userData.raceCar) return false;
    const ud = grp.userData;
    const old = ud.carVisual;
    if (old) {
      // crash deformation state (vertex rest snapshots, hung panels, dead-lamp
      // swaps) belongs to the OLD body — release it before the swap orphans it.
      if (CBZ.cityCarImpactReset) CBZ.cityCarImpactReset(car);
      old.traverse(function (o) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        list.forEach(function (m) { if (m && m._playerCarOwned && m.dispose) m.dispose(); });
      });
      grp.remove(old);
    }
    if (style === "ferrari") preloadFerrari();
    const visual = makeProcedural(style, car.color, car.model);
    grp.add(visual);
    ud.carVisual = visual; ud.carStyle = style;
    collectWheels(visual);
    car.detailStyle = style;
    car._playerCarVisual = visual;
    car._playerCarFeel = feelFor(style);
    car._visualDims = visual.userData.vehicleDims || car._visualDims || car.dims || null;
    if (car === active) ensureCabin(car);
    return true;
  }
  CBZ.citySetCarVisual = setUnifiedVisual;

  CBZ.cityUpdatePlayerCarVisual = function (car, dt) {
    const visual = car && car._playerCarVisual;
    if (!visual) return;
    const ud = visual.userData;
    const list = ud.playerWheels || [];
    const turn = CBZ.carWheelTurn && list.length ? CBZ.carWheelTurn(visual, list, car.v * dt) : car.v * dt * 3;
    for (let i = 0; i < list.length; i++) list[i].rotation.x -= turn;
    if (CBZ.carWheelSteer) CBZ.carWheelSteer(car, list, dt, visual);
    // motorcycle leans into the turn — read steering from heading change.
    if (ud.leanRider) {
      const dh = car.heading - (car._lastHeading == null ? car.heading : car._lastHeading);
      let d = dh; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      // Positive yaw turns toward +X, negative Z roll brings the rider
      // toward that turn. A walking turn needs little lean, a fast one
      // balances the actual lateral acceleration against gravity.
      const bank = car._offGround ? 0 : -Math.atan2(d * car.v, 9.81 * Math.max(dt,.001));
      visual.rotation.z += (Math.max(-.78, Math.min(.78,bank)) - visual.rotation.z) * (1-Math.exp(-7*dt));
      ud.leanRider.visible = true;
    }
    car._lastHeading = car.heading;
    // spinning rotors/props: faster with throttle, idle when parked. Blade blur
    // sells "running"; we keep the same mesh so draw cost is unchanged.
    const spin = (4 + Math.abs(car.v) * 0.5) * dt;
    if (ud.mainRotor) ud.mainRotor.rotation.y -= spin * 6;
    if (ud.tailRotor) ud.tailRotor.rotation.x -= spin * 10;
    if (ud.boatProp) ud.boatProp.rotation.z -= spin * 8;
  };

  CBZ.cityCyclePlayerCarStyle = function () {
    if (!active) return;
    // setUnifiedVisual refuses a freight body outright (see its note); say so
    // rather than silently doing nothing when somebody presses the key.
    if (active.group && active.group.userData && active.group.userData.holdSpec) {
      if (CBZ.city && CBZ.city.note) CBZ.city.note("The load space is part of this body, no restyle.", 1.4);
      return;
    }
    const at = Math.max(0, STYLE_ORDER.indexOf(active.detailStyle));
    const style = STYLE_ORDER[(at + 1) % STYLE_ORDER.length];
    // unified path when the car carries a permanent visual; else legacy overlay.
    if (active.group && active.group.userData && active.group.userData.carVisual) setUnifiedVisual(active, style);
    else { active.detailStyle = style; if (style === "ferrari") preloadFerrari(); attach(active, style); }
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Car style: " + STYLE_LABEL[style], 1.2);
  };

  CBZ.cityPlayerCarStyles = STYLE_ORDER.slice();
  CBZ.cityPlayerCarStyleLabels = Object.assign({}, STYLE_LABEL);
  CBZ.cityBuildPlayerCarVisual = function (style, color, _unused, model) {
    // The gallery uses the lightweight fallback so auditing all styles never
    // blocks on the optional high-poly GLB/network decoder. `color` (optional)
    // paints THIS instance's body without touching the shared style template.
    // `model` (optional catalog record) selects the BRAND face + model trim —
    // omitted, the silhouette's home marque is used (gallery/style-cycler).
    const v = makeProcedural(style, color, model);
    return v;
  };
  // THE VEHICLE ART KIT. These cached builders — one chrome, one glass, one
  // geometry per size, all routed through carfx's vehicleMat — are what make
  // the whole fleet read as one material family instead of a pile of
  // one-offs. world/water_hulls.js's marine fleet draws from EXACTLY these, so
  // a change to the shine or the glass tint uplifts boats and cars together.
  // Any future vehicle builder that lives outside this file uses this and
  // never invents a parallel material path.
  CBZ.cityCarKit = {
    sharedMat, roleMat, paintMat, vmat,
    glassMat, chromeMat, lightFrontMat, lightTailMat, plateMat, cabinMat,
    boxGeo, prismGeo, rboxGeo, addBox, addPrism, addSphere, addShaped, slopeBox,
    // the body-building verbs a registered builder (CBZ.carStyleBuilders)
    // needs to be a first-class car: lofted shell parts, hinged doors, the
    // ONE cabin solver, mirrors and real wheels
    addBody, loftDoor, dressCabin, ensureCabin, addMirrors, makeWheel, placeWheels, loftCtx,
    BODY: BODY,
    // curved solids for the non-loft bodies (semi, motorcycle, CIT truck)
    shape: SHAPE,
    // and their doors, with the cab they shut (the tractor, the armoured truck, the tanker)
    plateDoor: plateDoor, cabTub: cabTub,
  };
  /* ============================================================
     CBZ.carCabinAudit() — THE RATCHET for this wave.

     `bare` is the number that matters: enclosed body styles whose template
     publishes NO dressed cabin. It read 3 before this change (suv, van,
     cybertruck) plus every road car carrying only loose slabs; it must read 0
     and may only ever go DOWN. Everything else here is evidence, not a
     target: honest counts the orchestrator can photograph against.

     Templates are built lazily by makeProcedural, so this BUILDS the enclosed
     styles it has not seen yet — an audit that only measures what happened to
     be driven this session is the "audit nobody has executed" trap in
     doctrine.md. The cost is a handful of hidden groups, once. */
  const OPEN_FRAME = /^(motorcycle|helicopter|boat)$/;
  CBZ.carCabinAudit = function () {
    const out = {
      styles: 0, dressed: 0, bare: 0, bareStyles: [],
      glassPanes: 0, seatAnchors: 0, eyeAnchors: 0, minScreenGap: null,
    };
    for (let i = 0; i < STYLE_ORDER.length; i++) {
      const style = STYLE_ORDER[i];
      if (OPEN_FRAME.test(style)) continue;               // no cabin by design
      out.styles++;
      let t = procTemplates.get(style);
      if (!t) { try { t = makeProcedural(style, null, null); } catch (e) { t = null; } }
      if (!t) { out.bare++; out.bareStyles.push(style); continue; }
      const ci = t.userData.cabinInfo;
      if (ci && ci.dressed) out.dressed++; else { out.bare++; out.bareStyles.push(style); }
      if (ci && ci.seatX != null) out.seatAnchors++;
      if (ci && ci.eye) out.eyeAnchors++;
      t.traverse(function (o) {
        if (o.userData && o.userData.carGlass) out.glassPanes++;
        const g = o.userData && o.userData.carScreen;
        if (g != null && (out.minScreenGap == null || g < out.minScreenGap)) out.minScreenGap = g;
      });
    }
    // the two live halves of the same wave, folded in so the gate is ONE call
    if (CBZ.carDriverAudit) { const d = CBZ.carDriverAudit(); for (const k in d) out[k] = d[k]; }
    if (CBZ.carFpAudit) { const f = CBZ.carFpAudit(); for (const k in f) out[k] = f[k]; }
    return out;
  };

  // public handling-feel lookup so the driving sim / other systems can branch on
  // vehicle class (e.g. air/marine/twoWheel flags) and apply the multipliers.
  CBZ.cityPlayerCarFeel = function (style) {
    return FEEL[style] || (CBZ.marineHulls && CBZ.marineHulls.feel(style)) || (active && active._playerCarFeel) || DEFAULT_FEEL;
  };
  // A phone loads the Ferrari when one is asked for (the three calls above),
  // not at boot: decoded it is ~14 MB of geometry held for the page's life,
  // and until it arrives the car is the procedural sports body.
  if (!CBZ.isMobileDevice) preloadFerrari();

  addEventListener("keydown", function (e) {
    const g = CBZ.game;
    // Aircraft also set player.driving, but C belongs to their held cinematic
    // camera. A flying B-2 must never cycle a road-car body before strategic.js
    // sees the same keydown.
    if (!g || g.mode !== "city" || g.state !== "playing" || !CBZ.player.driving ||
        CBZ.player._aircraft || e.repeat) return;
    if (e.key.toLowerCase() === "c") {
      e.preventDefault();
      CBZ.cityCyclePlayerCarStyle();
    }
  });
})();
