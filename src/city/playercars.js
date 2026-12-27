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
    maratona: "Falcone Maratona", meridian: "Adler Meridian",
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
    // nine hundred and sixty kilos and three hundred horses on tyres of 1962: it slides early and tells one so
    maratona:   { class: "sports", dyn: "maratona", wb: 2.50, accel: 1.12, top: 1.18, turn: 1.12, grip: 0.90, brake: 0.88, drift: 1.44, roll: 0.62 },
    // six hundred miles before dinner: the engine behind its own axle, the gearbox at the back, nothing in a hurry
    meridian:   { class: "super", dyn: "meridian", wb: 2.90, accel: 1.34, top: 1.42, turn: 1.00, grip: 1.16, brake: 1.18, drift: 0.90, roll: 0.46 },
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
      });
    m._shared = true;
    mats.set(key, m);
    return m;
  }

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
    maratona:   { metalness: 0.46, roughness: 0.065, envMapIntensity: 1.25 },   // plain racing enamel, waxed since
    meridian:   { metalness: 0.62, roughness: 0.08, envMapIntensity: 1.60 },
    kanzler:    { metalness: 0.58, roughness: 0.10, envMapIntensity: 1.55 },   // twelve coats, rubbed down between each
    "tesla-x":  { metalness: 0.54, roughness: 0.33, envMapIntensity: 1.1 },
    "tesla-y":  { metalness: 0.54, roughness: 0.33, envMapIntensity: 1.1 },
    hatch:      { metalness: 0.48, roughness: 0.38, envMapIntensity: 1.0 },
  };

  /* ============================================================
     THE CABIN.

     One generator, drawn at one of three finenesses (A.q): 0 the LIGHT room, one mesh, about a thousand triangles, that
     every car wears at every distance; 1 the whole room as a phone has it; 2 as a desk has it. All three are the same
     shapes in the same places, colours and light, so nothing is seen to change when one takes over from the other
     (__cbzFar below; city/carinstances.js for what stands in the pools). No car is an empty shell, however far off.

     THE SEATS COME FROM city/carseats.js (where a person sits, and round what the upholstery is built). WHAT A ROOM IS
     LIKE comes from ROOMS: a row a style, or the `cabin` of a car with a file of its own (CBZ.carHero[style].cabin).

     COLOURS are written the way one sees them (sRGB). They are kept in the corners as they are written, times the root
     of the light that falls there, and squared in the shader: eight bits hold a black hide and a cream one alike.

     THE LIGHT. A roofed room has none of its own here: Lambert has no bounce and the sun does not know there is a roof.
     So a cabin carries a LIFT in its own colour, standing for the daylight its glass lets in, with the shade of the room
     baked into the corners (cabinLight), and the lift goes down with the sun: nothing in a parked car glows at night
     but its instruments and what stands close to them (uv.y).

     WHAT A THING IS MADE OF rides in uv.x (code * 16 + how much light reaches it): the shader gives hide its grain and
     soft shine, varnish the bright band of the windows, metal a reflection of the same, cloth none, and a thread its
     stitches. One material and one program for every cabin and every door card there is.
  ============================================================ */
  const PLASTIC = 0, HIDE = 1, CLOTH = 2, GLOSS = 3, WOOD = 4, METAL = 5, CARBON = 6, THREAD = 7, LIT = 8, STRIP = 9, PLAID = 10, DECK = 11, QUILT = 12, STARS = 13, FLUTE = 14, FLUTE2 = 15;      // (FLUTE of hide, FLUTE2 of cloth; along: up and down instead of across)
  const stuff = (hex, k) => ({ r: (hex >> 16 & 255) / 255, g: (hex >> 8 & 255) / 255, b: (hex & 255) / 255, k: k || 0 });
  const CAB_DAY = { value: 1 }, CAB_NIGHT = { value: 0 };
  CBZ.cabinDay = CAB_DAY;                          // (city/carbench.js: the hide of a hero car's own pieces goes dark with it)
  if (CBZ.onAlways) CBZ.onAlways(95.3, function () { const n = Math.max(0, Math.min(1, CBZ.nightAmount || 0)); CAB_NIGHT.value = n; CAB_DAY.value = 1 - 0.94 * n; });
  function cabinHook(sh) {
    sh.uniforms.cabDay = CAB_DAY; sh.uniforms.cabNight = CAB_NIGHT; sh.uniforms.cabPics = { value: cabinPictures() };
    sh.vertexShader = "varying vec2 vCab;\nvarying vec3 vCabP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCab = uv; vCabP = position;");
    sh.fragmentShader = "varying vec2 vCab;\nvarying vec3 vCabP;\nuniform float cabDay;\nuniform float cabNight;\nuniform sampler2D cabPics;\n" + `
// a cloth or a seam laid flat on what it covers: along the car and up on a door, across and up elsewhere
vec2 cabFlat() { vec3 n = cross( dFdx( vCabP ), dFdy( vCabP ) ); return abs( n.x ) > 0.75 * length( n ) ? vCabP.zy : vec2( vCabP.x, vCabP.y - vCabP.z ); }
` + sh.fragmentShader
      .replace("#include <color_fragment>", `
	vec3 cabA = vec3( 0.05 );
	#ifdef USE_COLOR
		cabA = vColor.rgb * ( vColor.rgb * 0.88 + 0.12 );
	#endif
	float cabU = vCab.x * 255.0 + 0.25, cabK = floor( cabU / 16.0 ), cabO = ( cabU - cabK * 16.0 ) / 15.0;
	float cabPx = length( fwidth( vCabP ) ), cabFine = 1.0 - smoothstep( 0.0007, 0.0024, cabPx );
	vec3 cabS = vec3( 0.018, 0.13, 0.25 ), cabStar = vec3( 0.0 );
	vec3 cabQ = vCabP;
	if ( cabK >= 14.0 ) {
		// sewn in flutes: a roll of stuffing, and the furrow it is stitched down in
		if ( cabK == 14.0 ) cabS = vec3( 0.026, 0.26, 0.35 ); else { cabS = vec3( 0.0, 0.05, 0.0 ); cabA *= 1.0 + 0.30 * cabFine * sin( ( cabQ.x + cabQ.z ) * 2300.0 ) * sin( ( cabQ.y + cabQ.z ) * 2100.0 ); }
		vec2 cabFd = cabFlat(); float cabPd = vCab.y > 0.5 ? 0.041 : 0.054, cabFl = fract( ( vCab.y > 0.5 ? cabFd.x : cabFd.y ) / cabPd ) - 0.5, cabFm = ( 0.5 - abs( cabFl ) ) * cabPd;
		cabA *= 1.0 + ( 1.0 - smoothstep( 0.004, 0.016, cabPx ) ) * ( 0.30 * cabFl + 0.08 - 0.66 * ( 1.0 - smoothstep( 0.0006, 0.0095, cabFm ) ) );
	} else if ( cabK == 1.0 || cabK == 12.0 ) {
		cabS = vec3( 0.026, 0.26, 0.35 );
		if ( cabK == 12.0 ) {
			// sewn in diamonds, straight across a seat or a door: each a small pillow, light above and dark below, and a thread in the furrow
			vec2 cabD = cabFlat(), cabF2 = fract( vec2( cabD.x + cabD.y, cabD.x - cabD.y ) / 0.072 ) - 0.5;
			vec2 cabL = ( 0.5 - abs( cabF2 ) ) * 0.051; float cabM = min( cabL.x, cabL.y ), cabWd = 1.0 - smoothstep( 0.004, 0.016, cabPx );
			cabA *= 1.0 + cabWd * ( 0.30 * ( cabF2.x - cabF2.y ) + 0.10 - 0.62 * ( 1.0 - smoothstep( 0.0008, 0.0085, cabM ) ) );
			cabA = mix( cabA, cabA * 2.6 + 0.05 * cabO, cabFine * ( 1.0 - smoothstep( 0.0006, 0.0011, cabM ) ) * step( 0.3, fract( ( cabD.x + 2.0 * cabD.y ) * 170.0 ) ) );
		}
		cabA *= 1.0 + 0.16 * cabFine * sin( cabQ.x * 1500.0 + 2.0 * sin( cabQ.y * 910.0 ) ) * sin( cabQ.y * 1430.0 + 2.0 * sin( cabQ.z * 1010.0 ) ) * sin( cabQ.z * 1370.0 + 2.0 * sin( cabQ.x * 870.0 ) );
	} else if ( cabK == 2.0 ) {
		cabS = vec3( 0.0, 0.05, 0.0 );
		cabA *= 1.0 + 0.30 * cabFine * sin( ( cabQ.x + cabQ.z ) * 2300.0 ) * sin( ( cabQ.y + cabQ.z ) * 2100.0 );
	} else if ( cabK == 3.0 ) cabS = vec3( 0.055, 0.60, 1.0 );
	else if ( cabK == 4.0 ) {
		cabS = vec3( 0.050, 0.55, 1.0 );
		float cabW = cabQ.y * 330.0 + 5.0 * sin( cabQ.x * 5.3 + cabQ.z * 7.1 ) + 1.6 * sin( cabQ.x * 23.0 - cabQ.z * 17.0 );
		cabA *= 0.86 + 0.20 * sin( cabW ) * ( 1.0 - smoothstep( 0.003, 0.009, cabPx ) ) + 0.14 * cabFine * sin( cabW * 5.0 + sin( cabQ.x * 61.0 ) );
	} else if ( cabK == 5.0 ) cabS = vec3( 0.0, 0.0, 0.9 );
	else if ( cabK == 6.0 ) {
		cabS = vec3( 0.055, 0.60, 1.0 );
		cabA *= 1.0 + 0.75 * ( 1.0 - smoothstep( 0.0012, 0.0036, cabPx ) ) * sign( sin( ( cabQ.x + cabQ.y ) * 900.0 ) * sin( ( cabQ.x - cabQ.y + cabQ.z ) * 900.0 ) );
	} else if ( cabK == 7.0 ) {
		cabS = vec3( 0.0, 0.05, 0.0 );
		cabA *= mix( 0.72, 0.30 + 0.90 * smoothstep( 0.30, 0.42, abs( fract( ( cabQ.x + cabQ.y + cabQ.z ) * 95.0 ) - 0.5 ) * 2.0 ), cabFine );
	} else if ( cabK == 10.0 ) {
		// a tartan: warp and weft, each its ground, a paler band, a thread of cream, a thread of red
		cabS = vec3( 0.0, 0.05, 0.0 );
		vec2 cabT = abs( fract( cabFlat() / 0.104 ) - 0.5 ) * 0.208;
		vec2 cabE = vec2( max( cabPx, 0.0006 ) ), cabBand = smoothstep( 0.052 - cabE, 0.052 + cabE, cabT ), cabCream = 1.0 - smoothstep( 0.0055 - cabE, 0.0055 + cabE, abs( cabT - 0.030 ) ), cabRed = smoothstep( 0.0965 - cabE, 0.0965 + cabE, cabT );
		vec3 cabG0 = cabA * ( 1.0 + 0.55 * ( cabBand.x + cabBand.y ) );
		cabA = mix( cabG0, vec3( 0.46, 0.44, 0.38 ) * cabO, 0.5 * ( cabCream.x + cabCream.y ) );
		cabA = mix( cabA, vec3( 0.42, 0.040, 0.035 ) * cabO, 0.5 * ( cabRed.x + cabRed.y ) );
		cabA *= 1.0 + 0.22 * cabFine * sin( ( cabQ.x + cabQ.y - cabQ.z ) * 2100.0 );
	} else if ( cabK == 11.0 ) {
		// boards from the front to the back, pitch between them
		cabS = vec3( 0.030, 0.34, 0.6 );
		float cabB0 = cabQ.x / 0.062, cabN0 = floor( cabB0 ), cabG1 = sin( cabQ.x * 410.0 + 3.0 * sin( cabQ.z * 4.7 + cabN0 * 2.4 ) + 1.2 * sin( cabQ.z * 19.0 ) );
		cabA *= ( 0.84 + 0.30 * fract( sin( cabN0 * 12.99 ) * 43.7 ) ) * ( 1.0 + 0.16 * cabG1 * ( 1.0 - smoothstep( 0.003, 0.009, cabPx ) ) );
		cabA *= mix( 0.12, 1.0, smoothstep( 0.0018, 0.0018 + max( cabPx, 0.0006 ), 0.031 - abs( fract( cabB0 ) - 0.5 ) * 0.062 ) );
	} else if ( cabK == 13.0 ) {
		// a night sky let into cloth: one small lamp in most squares of four centimetres, of three strengths, some warmer, some colder
		cabS = vec3( 0.0, 0.05, 0.0 );
		vec2 cabC = floor( cabQ.xz / 0.040 ), cabH = fract( sin( vec2( dot( cabC, vec2( 127.1, 311.7 ) ), dot( cabC, vec2( 269.5, 183.3 ) ) ) ) * 43758.5 ); float cabI = fract( cabH.x * 7.0 + cabH.y * 13.0 );
		float cabR0 = cabI > 0.93 ? 0.0021 : cabI > 0.70 ? 0.0015 : 0.0010, cabE1 = max( cabPx * 0.7, 0.0003 );
		cabStar = mix( vec3( 1.0, 0.82, 0.58 ), vec3( 0.72, 0.84, 1.0 ), step( 0.35, cabH.y ) ) * step( 0.22, cabI ) * ( cabI > 0.93 ? 1.5 : cabI > 0.70 ? 0.9 : 0.5 ) * min( 1.0, cabR0 * cabR0 / ( cabE1 * cabE1 ) * 1.5 ) * ( 1.0 - smoothstep( cabR0, cabR0 + cabE1, length( fract( cabQ.xz / 0.040 ) - 0.15 - 0.7 * cabH ) * 0.040 ) );
	}
	diffuseColor.rgb *= cabA * ( cabK == 5.0 ? 0.35 : cabK == 8.0 ? 0.0 : 1.0 );`)
      .replace("#include <emissivemap_fragment>", `
	{
		vec3 cabV = normalize( vViewPosition );
		float cabN = dot( normal, cabV ), cabY = ( vec4( reflect( - cabV, normal ), 0.0 ) * viewMatrix ).y;
		float cabF = pow( 1.0 - clamp( cabN, 0.0, 1.0 ), 5.0 );
		float cabB = smoothstep( - 0.32, 0.06, cabY ) * ( 1.0 - 0.84 * smoothstep( 0.26, 0.60, cabY ) );
		float cabR = mix( 0.34 + 0.40 * smoothstep( - 0.8, 0.5, cabY ), cabB * 1.25, cabS.z );
		vec3 cabSky = ( vec3( 0.80, 0.90, 1.0 ) * ( 0.85 * cabDay + 0.012 ) + vec3( 1.0, 0.60, 0.28 ) * 0.045 * cabNight ) * cabR * ( 0.25 + 0.75 * cabO );
		vec3 cabG = vec3( 1.0, 0.56, 0.24 ) * ( cabK < 14.0 ? vCab.y : 0.0 ) * cabNight * 0.72;
		if ( cabK == 8.0 ) totalEmissiveRadiance = cabO > 0.5 ? texture2D( cabPics, vColor.rg * 0.99609375 ).rgb * 0.92 : cabA * 0.95;      // (a picture: where in the sheet is its colour)
		else if ( cabK == 9.0 ) totalEmissiveRadiance = cabA * ( emissive * cabDay + 0.85 * cabNight );
		else if ( cabK == 5.0 ) totalEmissiveRadiance = cabA * ( emissive * cabDay * 0.35 + cabG + cabSky * 1.15 );
		else totalEmissiveRadiance = cabA * ( emissive * cabDay + cabG ) + cabSky * ( cabS.x + cabS.y * cabF ) + cabStar;
	}`);
  }
  const cabinMat = () => {
    let m = mats.get("interior-v7");
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: 0x383838, emissive: 0x4d4f54, vertexColors: true });
      m.onBeforeCompile = cabinHook; m.name = "cabin"; m._shared = true;
      m.userData.glowByColor = m.userData.cabinCodes = true;       // (cabinCodes: city/carinstances.js sends the corners' uv along, though there is no picture)
      mats.set("interior-v7", m);
    }
    return m;
  };
  // which style dressCabin is dressing right now (makeProcedural sets it), so
  // a body that does not pass `seatLayout` still gets its class's seats
  let _cabinStyle = null;

  /* ---- THE ROOMS -------------------------------------------------------------
       chair   shell (one piece, head and all) | sport | soft | lounge | flat | bench cars take the bench by themselves
       fill    how its middle is sewn (by the shader): plain | pleat (flutes up and down) | rib (across) | quilt
       hide insert back thread pipe     the seat, its middle, its shell behind, the sewing, a cord along its edge
       top low    the dash above and below its band; band the band itself; line a slot of air the whole width of it
       gauge   pod (two dials under one hood) | sport (one large one in the middle) | twin (two round tubes) | none
               | own: the car's file draws them. clocks: [[what turns on it, metres left of the wheel, above the dash, radius], ...]:
               speed and tach get the game's needles, "" has hands of its own; face: their colour from afar
       lip     a rim of another stuff round the mouth of the hood
       vent    round | slot | box
       mid     stack (a screen in the dash, the climate under it) | tablet (a large one standing free) | radio | bare
       con     bridge (high, buttons) | tunnel | tray (open, a pad and two cups) | manual (a stick and its boot)
       wheel   sport (flat below, paddles) | three | two | four | thin (two spokes and a ring to sound the horn) | wood (drilled alloy)
               | a function (A, r, R, kit): the car's file draws it with the same pen; hands lie at x = r and -r
       rim rimTop   what one holds, and another stuff over the top and the bottom of it
       door doorTop doorMid   the cards: below, along the glass, the panel in the middle
       carpet head belt metal badge
       shelf   how high over the cushion the floor behind the seats lies (else a shelf at the belt)   harness  straps of a racing car
       short   seats without heads, so high   gate  the car's file brings the lever and what lies round it
       panel   the top of the console, if not as the band   conTop  how high over the cushion it runs
       spine   gullwing doors take the roof along: a strip so wide is what stays, and no post, no visor, no belt on it
     Whatever a row leaves out comes from DEFAULT. */
  const DEFAULT = {
    chair: "soft", fill: "plain", hide: stuff(0x3a3b3e, CLOTH), insert: stuff(0x4b4d52, CLOTH), back: stuff(0x222326), thread: stuff(0x5a5c60, THREAD),
    top: stuff(0x232427), low: stuff(0x35363a), band: stuff(0x9a9da3, METAL), gauge: "pod", vent: "slot", mid: "stack", con: "tunnel", wheel: "three",
    rim: stuff(0x1b1b1d, HIDE), door: stuff(0x35363a), doorTop: stuff(0x232427), carpet: stuff(0x26272a, CLOTH), head: stuff(0xb9b6ae, CLOTH), belt: stuff(0x1c1d20, CLOTH),
    metal: stuff(0xb8bcc2, METAL), badge: { sides: 14, tone: stuff(0xc4c8ce, METAL) }, glow: 0x1c3f4c,
  };
  const hideOf = (h) => stuff(h, HIDE), clothOf = (h) => stuff(h, CLOTH);
  const ROOMS = {
    // tan hide under a black dash, plain aluminium between them, a great round rev counter
    ferrari: { chair: "shell", fill: "rib", hide: hideOf(0xb06a34), insert: hideOf(0xa86230), back: stuff(0x1b1b1d, CARBON), thread: stuff(0xe0b98a, THREAD), top: hideOf(0x1f1e1f), low: hideOf(0xa05c2d), band: stuff(0xb6babf, METAL),
      gauge: "sport", vent: "round", mid: "bare", con: "bridge", wheel: "sport", rim: hideOf(0x1c1b1c), door: hideOf(0xa05c2d), doorTop: hideOf(0x1f1e1f), doorMid: stuff(0xb6babf, METAL), carpet: clothOf(0x1c1b1c), head: clothOf(0x2a2829), belt: clothOf(0x1a1a1c), badge: { sides: 18, tone: stuff(0xe2b522, GLOSS) } },
    // red shells in bare carbon
    enzo: { chair: "shell", fill: "plain", hide: hideOf(0xa81a1c), insert: clothOf(0x8f1618), back: stuff(0x202124, CARBON), thread: stuff(0xe9e4dc, THREAD), top: stuff(0x1e1f22, CARBON), low: stuff(0x1a1b1d, CARBON), band: stuff(0x26272b, CARBON),
      gauge: "sport", vent: "round", mid: "bare", con: "bridge", wheel: "sport", rim: clothOf(0x1a191b), rimTop: stuff(0x1e1f22, CARBON), door: stuff(0x1c1d20, CARBON), doorTop: stuff(0x1c1d20, CARBON), doorMid: hideOf(0xa81a1c), carpet: clothOf(0x161617), head: clothOf(0x1d1c1e), belt: clothOf(0xa81a1c), badge: { sides: 18, tone: stuff(0xe2b522, GLOSS) } },
    // two tones of a cigar box, engine-turned metal down the middle
    veyron: { chair: "lounge", fill: "quilt", hide: hideOf(0x8e4b22), insert: hideOf(0x9a562a), back: hideOf(0x7c3f1b), thread: stuff(0xe8cfa6, THREAD), pipe: hideOf(0xe3d3b6), top: hideOf(0x6d3817), low: hideOf(0xe0d0b2), band: stuff(0xcdd0d3, METAL),
      gauge: "pod", vent: "round", mid: "radio", con: "bridge", wheel: "sport", rim: hideOf(0x6d3817), door: hideOf(0xe0d0b2), doorTop: hideOf(0x6d3817), doorMid: hideOf(0x8e4b22), carpet: clothOf(0x5b3018), head: clothOf(0xd8c8aa), belt: clothOf(0x5b3018) },
    // bordeaux and black, silver thread
    porsche: { chair: "sport", fill: "rib", hide: hideOf(0x6a1520), insert: hideOf(0x7a1a27), back: stuff(0x1c1c1e), thread: stuff(0xb9a7a2, THREAD), top: hideOf(0x1e1d1f), low: hideOf(0x64141e), band: stuff(0xa9adb3, METAL),
      gauge: "pod", vent: "slot", mid: "stack", con: "bridge", wheel: "three", rim: hideOf(0x1b1a1c), door: hideOf(0x64141e), doorTop: hideOf(0x1e1d1f), doorMid: stuff(0x202124, CARBON), carpet: clothOf(0x1c1a1c), head: clothOf(0x242224), belt: clothOf(0x6a1520), badge: { sides: 5, tone: stuff(0xd8b24a, GLOSS) } },
    // black vinyl, ivory in the middle, brushed metal and two deep tubes
    muscle: { chair: "sport", fill: "pleat", hide: hideOf(0x1d1c1d), insert: hideOf(0xdfd5bd), back: hideOf(0x1a191a), thread: stuff(0xdfd5bd, THREAD), pipe: hideOf(0xdfd5bd), top: hideOf(0x1b1a1b), low: stuff(0x1f1e1f), band: stuff(0xb4b7ba, METAL),
      gauge: "twin", vent: "round", mid: "radio", con: "manual", wheel: "wood", rim: stuff(0x7a3f1c, WOOD), spokes: stuff(0xc9cdd1, METAL), door: hideOf(0x1d1c1d), doorTop: hideOf(0x1b1a1b), doorMid: hideOf(0xdfd5bd), carpet: clothOf(0x1a1919), head: clothOf(0x232223), belt: clothOf(0x191919) },
    // tuck and roll, white on blue, burr walnut, a ring to sound the horn
    lowrider: { chair: "flat", fill: "pleat", hide: hideOf(0xe6e3dc), insert: hideOf(0x2d62b0), back: hideOf(0xe6e3dc), thread: stuff(0xf4f2ec, THREAD), pipe: hideOf(0x2d62b0), top: hideOf(0x254f92), low: hideOf(0xdcd8cf), band: stuff(0x8a4a20, WOOD),
      gauge: "twin", vent: "round", mid: "radio", con: "tunnel", wheel: "thin", rim: stuff(0xf0ede4, GLOSS), door: hideOf(0xe6e3dc), doorTop: hideOf(0x254f92), doorMid: hideOf(0x2d62b0), carpet: clothOf(0x24467c), head: clothOf(0xe9e5da), belt: clothOf(0x24467c), glow: 0x4a3a18 },
    // white, and one long board of open walnut
    "tesla-s": { chair: "sport", fill: "plain", hide: hideOf(0xe4e2dd), insert: hideOf(0xdad7d1), back: stuff(0xcfccc6), thread: stuff(0xb9b5ad, THREAD), top: hideOf(0x202124), low: hideOf(0xd8d5cf), band: stuff(0x7c5333, WOOD),
      line: true, gauge: "pod", vent: "none", mid: "tablet", con: "tray", wheel: "two", rim: hideOf(0x202022), door: hideOf(0xe0ddd7), doorTop: hideOf(0x202124), doorMid: stuff(0x7c5333, WOOD), carpet: clothOf(0x2a2a2d), head: clothOf(0xcfcbc3), belt: clothOf(0x26272a) },
    "tesla-3": { chair: "sport", fill: "plain", hide: hideOf(0x1f2023), insert: hideOf(0x27282c), back: stuff(0x1c1d1f), thread: stuff(0x54565c, THREAD), top: hideOf(0x242528), low: stuff(0x303136), band: stuff(0xa98a66, WOOD),
      line: true, gauge: "none", vent: "none", mid: "tablet", con: "tray", wheel: "two", rim: hideOf(0x1d1e20), door: hideOf(0x25262a), doorTop: hideOf(0x202124), doorMid: stuff(0xa98a66, WOOD), carpet: clothOf(0x232428), head: clothOf(0xb7b4ad), belt: clothOf(0x1e1f22) },
    "tesla-x": { chair: "lounge", fill: "plain", hide: hideOf(0xd9c9ac), insert: hideOf(0xd0bfa1), back: stuff(0x2b2a2b, GLOSS), thread: stuff(0xb09c7a, THREAD), top: hideOf(0x2a2523), low: hideOf(0xcdbc9d), band: stuff(0x6b4a30, WOOD),
      line: true, gauge: "pod", vent: "none", mid: "tablet", con: "tray", wheel: "two", rim: hideOf(0x2a2523), door: hideOf(0xd2c1a3), doorTop: hideOf(0x2a2523), doorMid: stuff(0x6b4a30, WOOD), carpet: clothOf(0x4a4138), head: clothOf(0xd6ccba), belt: clothOf(0x3a332c) },
    "tesla-y": { chair: "sport", fill: "plain", hide: hideOf(0x74777c), insert: hideOf(0x808389), back: stuff(0x313337), thread: stuff(0x9da1a7, THREAD), top: hideOf(0x2a2c30), low: hideOf(0x64676c), band: stuff(0xb4b8be, METAL),
      line: true, gauge: "none", vent: "none", mid: "tablet", con: "tray", wheel: "two", rim: hideOf(0x222326), door: hideOf(0x6a6d72), doorTop: hideOf(0x2a2c30), doorMid: stuff(0xb4b8be, METAL), carpet: clothOf(0x2a2c30), head: clothOf(0xbfbdb8), belt: clothOf(0x232427) },
    // dark cloth, a blue one let into it, hard black plastic, a stick
    hatch: { chair: "soft", fill: "pleat", hide: clothOf(0x2b2d32), insert: clothOf(0x2f5c96), back: clothOf(0x26282c), thread: stuff(0x4d86c8, THREAD), top: stuff(0x222326), low: stuff(0x2c2e33), band: stuff(0x15161a, GLOSS),
      gauge: "pod", vent: "round", mid: "stack", con: "manual", wheel: "three", rim: hideOf(0x1b1c1f), door: stuff(0x2a2c30), doorTop: stuff(0x222326), doorMid: clothOf(0x2f5c96), carpet: clothOf(0x25272b), head: clothOf(0xaeada8), belt: clothOf(0x1c1d20) },
    // saddle brown, ash wood, a grab handle and square vents
    suv: { chair: "lounge", fill: "rib", hide: hideOf(0x8a5630), insert: hideOf(0x7c4c2a), back: stuff(0x2b2624), thread: stuff(0xd3ab7c, THREAD), top: hideOf(0x2c2522), low: hideOf(0x70452a), band: stuff(0x5c3c24, WOOD),
      gauge: "pod", vent: "box", mid: "stack", con: "tunnel", wheel: "four", rim: hideOf(0x261f1c), door: hideOf(0x7a4b2a), doorTop: hideOf(0x2c2522), doorMid: stuff(0x5c3c24, WOOD), carpet: clothOf(0x352a24), head: clothOf(0xc9bca8), belt: clothOf(0x2c2522) },
    // cloth over the benches, a square dash with work to do
    pickup: { chair: "soft", fill: "rib", hide: clothOf(0x5f6063), insert: clothOf(0x4a4c50), back: stuff(0x2c2d30), thread: stuff(0x8d9096, THREAD), top: stuff(0x2a2b2e), low: stuff(0x57585c), band: stuff(0x8e9297, METAL),
      gauge: "pod", vent: "box", mid: "stack", con: "tunnel", wheel: "four", rim: hideOf(0x202123), door: stuff(0x56575b), doorTop: stuff(0x2a2b2e), doorMid: clothOf(0x4a4c50), carpet: stuff(0x242527), head: clothOf(0xaaa8a2), belt: clothOf(0x1c1d20) },
    van: { chair: "flat", fill: "plain", hide: hideOf(0x4c545c), insert: hideOf(0x3f474f), back: stuff(0x2b2d30), thread: stuff(0x79828a, THREAD), top: stuff(0x2f3134), low: stuff(0x5a5f63), band: stuff(0x3c3f42),
      gauge: "pod", vent: "box", mid: "radio", con: "tunnel", wheel: "four", rim: stuff(0x202224), door: stuff(0x5a5f63), doorTop: stuff(0x3a3d40), carpet: stuff(0x26282a), head: stuff(0xb4b4ae), belt: clothOf(0x1c1d20) },
    // pale boards, white and grey, nothing on them
    cybertruck: { chair: "sport", fill: "plain", hide: hideOf(0xcfd0d0), insert: hideOf(0x9da0a3), back: stuff(0x3a3c3f), thread: stuff(0x7e8286, THREAD), top: hideOf(0x3b3d41), low: hideOf(0xb9babb), band: stuff(0xd9dadb, STRIP),
      line: true, gauge: "none", vent: "none", mid: "tablet", con: "tray", wheel: "two", rim: hideOf(0x2a2b2d), door: hideOf(0xb4b6b7), doorTop: hideOf(0x3b3d41), doorMid: hideOf(0x8d9093), carpet: clothOf(0x36383b), head: clothOf(0x6e7073), belt: clothOf(0x232427) },
    // the watch: black, grey, wiped down once a shift
    interceptor: { chair: "soft", fill: "plain", hide: clothOf(0x2a2b2e), insert: clothOf(0x3c3e42), back: stuff(0x1d1e20), thread: stuff(0x55585e, THREAD), top: stuff(0x1f2022), low: stuff(0x2e2f33), band: stuff(0x3a3c40),
      gauge: "pod", vent: "box", mid: "radio", con: "tunnel", wheel: "four", rim: hideOf(0x1b1c1e), door: stuff(0x2c2d31), doorTop: stuff(0x1f2022), carpet: stuff(0x1c1d1f), head: clothOf(0x9a9994), belt: clothOf(0x1a1b1d), duty: true, cage: true, rearVinyl: hideOf(0x2b2d31) },
    // a truck's cab: grey vinyl, a tall square dash
    semi: { chair: "lounge", fill: "quilt", hide: hideOf(0x5a2b24), insert: hideOf(0x6a332a), back: stuff(0x2c2a2a), thread: stuff(0xc09a78, THREAD), top: hideOf(0x292626), low: hideOf(0x57504a), band: stuff(0x6f4425, WOOD),
      gauge: "twin", vent: "round", mid: "radio", con: "tray", wheel: "four", rim: stuff(0x6f4425, WOOD), door: hideOf(0x57504a), doorTop: hideOf(0x292626), carpet: stuff(0x262424), head: hideOf(0xa79b8b), belt: clothOf(0x1c1c1d) },
    ambulance: { chair: "soft", fill: "plain", hide: hideOf(0x37414f), insert: hideOf(0x455163), back: stuff(0x2b2d30), thread: stuff(0x7b8798, THREAD), top: stuff(0x2f3134), low: stuff(0x6a6f73), band: stuff(0x3c3f42),
      gauge: "pod", vent: "box", mid: "radio", con: "tunnel", wheel: "four", rim: stuff(0x202224), door: stuff(0x6a6f73), doorTop: stuff(0x3a3d40), carpet: stuff(0x292b2d), head: stuff(0xc2c4c2), belt: clothOf(0x9c3a1c), duty: true },
    armored: { chair: "soft", fill: "plain", hide: hideOf(0x2c2e2c), insert: hideOf(0x363936), back: stuff(0x232524), thread: stuff(0x5f635e, THREAD), top: stuff(0x262827), low: stuff(0x474b48), band: stuff(0x7c8084, METAL),
      gauge: "pod", vent: "box", mid: "radio", con: "tunnel", wheel: "four", rim: stuff(0x1f2120), door: stuff(0x474b48), doorTop: stuff(0x2d302e), carpet: stuff(0x232524), head: stuff(0x8b8e89), belt: clothOf(0x1c1d1c), duty: true },
  };
  ROOMS.pursuit = ROOMS.interceptor; ROOMS.towtruck = ROOMS.van; ROOMS.tanker = ROOMS.semi; ROOMS.bearcat = ROOMS.armored;
  ROOMS.firetruck = Object.assign({}, ROOMS.ambulance, { hide: hideOf(0x28292c), insert: hideOf(0x32343a), low: stuff(0x4a4c4f), door: stuff(0x4a4c4f), head: stuff(0x8d8f8f), belt: clothOf(0xb23a18) });
  const KINDS_OF_STUFF = { plastic: PLASTIC, hide: HIDE, cloth: CLOTH, gloss: GLOSS, wood: WOOD, metal: METAL, carbon: CARBON, thread: THREAD, lit: LIT, strip: STRIP, plaid: PLAID, deck: DECK, quilt: QUILT, stars: STARS };
  const sewn = (s, fill) => (fill === "quilt" ? Object.assign({}, s, { k: QUILT }) : fill === "rib" || fill === "pleat" ? Object.assign({}, s, { k: s.k === CLOTH ? FLUTE2 : FLUTE, along: fill === "pleat" }) : s);
  const roomCache = new Map();
  // (a car with a file of its own is read before this one: it writes its stuffs as [colour, name])
  const roomOf = (style) => {
    let R = roomCache.get(style); if (R) return R;
    const H = CBZ.carHero && CBZ.carHero[style], own = (H && H.cabin) || ROOMS[style] || {}, real = (v) => Array.isArray(v) && KINDS_OF_STUFF[v[1]] !== undefined ? stuff(v[0], KINDS_OF_STUFF[v[1]]) : v;
    R = Object.assign({}, DEFAULT, { own: !!(H && H.cabin) }); for (const k in own) R[k] = real(own[k]); if (R.badge) R.badge = { sides: R.badge.sides, tone: real(R.badge.tone) }; R.insert = sewn(R.insert, R.fill);
    roomCache.set(style, R); return R;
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
    const ln = o.z1 - o.z0; g.add(plateCard({ side: s, row: o.row, xi: o.x - t, z0: o.z0 + 0.05, z1: o.z1 - 0.05, y0: o.y0 + 0.03, y1: wb - 0.012, hx: s * o.x, hz: hz }));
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
  const _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3();
  function mtx(x, y, z, rx, ry, rz) {
    _ce.set(rx || 0, ry || 0, rz || 0, "XYZ");
    _cq.setFromEuler(_ce);
    _cp.set(x || 0, y || 0, z || 0);
    return new THREE.Matrix4().compose(_cp, _cq, _cs);
  }
  // ---- the pen a room is drawn with: corners with their light already on them
  /* the light of a place in a room: bright under the roof, dark on the floor, a cave under the dash and under a seat; what
     looks up catches the sky, what looks down stands in its own shade. f: the room (dressCabin, cabinDoor) */
  function cabinLight(f, x, y, z, nx, ny, nz) {
    let s = 0.34 + 0.72 * Math.max(0, Math.min(1, (y - f.floorY) / Math.max(0.3, f.roofY - f.floorY)));
    s += ny > 0 ? 0.26 * ny : 0.30 * ny; s += 0.10 * Math.abs(nx) - 0.05 * Math.max(0, nz);
    if (y < f.dashTopY - 0.10 && z > f.dashFaceZ) s *= 0.60;
    if (y < f.cushionY - 0.02) s *= 0.55 + 0.45 * Math.max(0, Math.min(1, (y - f.floorY + 0.10) / Math.max(0.05, f.cushionY - f.floorY + 0.08)));
    return Math.max(0.10, Math.min(1.25, s));
  }
  /* WHAT AN EYE CANNOT TELL IS NOT MADE. bend: a row, a side or a ring that moves an outline by less is left out (the light keeps
     the fine shape: normals are taken before); speck: a piece smaller than this is left out whole. [light room, phone, desk] */
  const BEND = [0.030, 0.011, 0.0065], SPECK = [0.13, 0.022, 0.008], TURN = 0.22;
  // the rows (or columns) of a surface worth keeping: 0 and n, those where must(k), and what lies off the straight between two kept ones
  function worth(n, off, must, tol) {
    const keep = [0]; let a = 0;
    const cut = (a, b) => { let at = -1, w = tol; for (let k = a + 1; k < b; k++) { const e = off(k, a, b); if (e > w) { w = e; at = k; } } if (at > 0) { cut(a, at); keep.push(at); cut(at, b); } };
    for (let k = 1; k <= n; k++) if (k === n || must(k)) { cut(a, k); keep.push(k); a = k; }
    return keep;
  }
  function cabinAcc(f, q) {
    const P = [], N = [], C = [], U = [], I = [], G = f.glow || [], _p = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
    const vert = function (x, y, z, nx, ny, nz, m, ao) {
      const L = cabinLight(f, x, y, z, nx, ny, nz) * (ao == null ? 1 : ao), s = Math.sqrt(L); let w = 0;
      for (const g of G) { const dx = g[0] - x, dy = g[1] - y, dz = g[2] - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3, k = Math.max(0, 1 - d / g[3]); w += k * k * (0.35 + 0.65 * Math.max(0, (nx * dx + ny * dy + nz * dz) / d)); }
      P.push(x, y, z); N.push(nx, ny, nz); C.push(m.r * s, m.g * s, m.b * s); U.push(m.k * 16 + (m.k === LIT ? 0 : Math.max(0, Math.min(15, Math.round(L * 13)))), (m.k >= FLUTE ? (m.along ? 1 : 0) : Math.min(1, w)) * 255);
      return P.length / 3 - 1;
    };
    // corners a shape has twice are written once (rboxGeo is a soup of triangles)
    const weld = function (geo) {
      if (geo._cabWeld) return geo._cabWeld; const p = geo.attributes.position, n = geo.attributes.normal, ix = geo.index, seen = new Map(), at = [], idx = [], c = ix ? ix.count : p.count;
      for (let i = 0; i < c; i++) { const v = ix ? ix.getX(i) : i, k = [p.getX(v), p.getY(v), p.getZ(v), n.getX(v), n.getY(v), n.getZ(v)].map((e) => Math.round(e * 5e3)).join(); let j = seen.get(k); if (j === undefined) { j = at.length; at.push(v); seen.set(k, j); } idx.push(j); }
      return (geo._cabWeld = { at: at, idx: idx });
    };
    const A = {
      q: q, bend: BEND[q], speck: SPECK[q], base: null, on: null, P: P, N: N, C: C, U: U, I: I, f: f, vert: vert, pick: function (a, b, c) { return q === 0 ? a : q === 1 ? b : c; },
      put: function (geo, m, M, ao) {
        if (!geo.boundingSphere) geo.computeBoundingSphere(); if (geo.boundingSphere.radius * 2 < A.speck) return;
        const W = weld(geo), p = geo.attributes.position, n = geo.attributes.normal, base = P.length / 3; if (A.base) M = M ? A.base.clone().multiply(M) : A.base; if (M) _nm.getNormalMatrix(M);
        for (const v of W.at) { _p.fromBufferAttribute(p, v); _n.fromBufferAttribute(n, v); if (M) { _p.applyMatrix4(M); _n.applyMatrix3(_nm).normalize(); } vert(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, typeof m === "function" ? m(_p) : m, ao); }
        const D = A.on; for (let i = 0; i < W.idx.length; i += 3) { const a = base + W.idx[i], b = base + W.idx[i + 1], c = base + W.idx[i + 2]; if (!D || N[a * 3] * D[0] + N[a * 3 + 1] * D[1] + N[a * 3 + 2] * D[2] + N[b * 3] * D[0] + N[b * 3 + 1] * D[1] + N[b * 3 + 2] * D[2] > -1.2) I.push(a, b, c); }
      },
      box: function (w, h, d, x, y, z, m, rx, ry, rz, ao) { A.put(boxGeo(w, h, d), m, mtx(x, y, z, rx, ry, rz), ao); },
      rbox: function (w, h, d, r, x, y, z, m, rx, ry, rz, crown) { A.put(r * 0.41 > A.bend ? rboxGeo(w, h, d, r, crown) : boxGeo(w, h, d), m, mtx(x, y, z, rx, ry, rz)); },
      /* ONE SURFACE over nu x nv cells. at(i, j) -> [x, y, z, shade]; m: a stuff, or (i, j) -> the stuff of a cell (null: a hole).
         Its light runs on over the whole of it, whatever its cells are made of. o: wrap (the last column is the first),
         mid(j) (what it bulges away from) or face (which way it looks), M (a matrix), cap0 cap1 (a stuff: the end closed) */
      grid: function (nu, nv, at, m, o) {
        o = o || {}; const OM = A.base ? (o.M ? A.base.clone().multiply(o.M) : A.base) : o.M, W = o.wrap ? nu : nu + 1, n = W * (nv + 1), p = new Float64Array(n * 3), nr = new Float64Array(n * 3), sh = new Float32Array(n);
        for (let j = 0; j <= nv; j++) for (let i = 0; i < W; i++) { const v = at(i, j), k = (j * W + i) * 3; if (OM) { _p.set(v[0], v[1], v[2]).applyMatrix4(OM); p[k] = _p.x; p[k + 1] = _p.y; p[k + 2] = _p.z; } else { p[k] = v[0]; p[k + 1] = v[1]; p[k + 2] = v[2]; } sh[k / 3] = v[3] == null ? 1 : v[3]; }
        const cell = (i, j) => { const i1 = o.wrap ? (i + 1) % W : i + 1; return [j * W + i, j * W + i1, (j + 1) * W + i1, (j + 1) * W + i]; };
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
          const c = cell(i, j), a = c[0] * 3, b = c[1] * 3, d = c[2] * 3, e = c[3] * 3, ux = p[d] - p[a], uy = p[d + 1] - p[a + 1], uz = p[d + 2] - p[a + 2], vx = p[e] - p[b], vy = p[e + 1] - p[b + 1], vz = p[e + 2] - p[b + 2];
          const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, d, e]) { nr[k] += x; nr[k + 1] += y; nr[k + 2] += z; }
        }
        let side = 0; const mids = []; if (!o.face) for (let j = 0; j <= nv; j++) { let c = o.mid ? o.mid(j) : null; if (c && OM) { _p.set(c[0], c[1], c[2]).applyMatrix4(OM); c = [_p.x, _p.y, _p.z]; } if (!c) { c = [0, 0, 0]; for (let i = 0; i < W; i++) for (let k = 0; k < 3; k++) c[k] += p[(j * W + i) * 3 + k] / W; } mids.push(c); }
        for (let v = 0; v < n; v++) { const k = v * 3, c = o.face ? null : mids[Math.floor(v / W)]; side += o.face ? nr[k] * o.face[0] + nr[k + 1] * o.face[1] + nr[k + 2] * o.face[2] : nr[k] * (p[k] - c[0]) + nr[k + 1] * (p[k + 1] - c[1]) + nr[k + 2] * (p[k + 2] - c[2]); }
        const flip = side < 0, sg = flip ? -1 : 1; for (let k = 0; k < n * 3; k += 3) { const l = Math.sqrt(nr[k] * nr[k] + nr[k + 1] * nr[k + 1] + nr[k + 2] * nr[k + 2]) || 1; nr[k] *= sg / l; nr[k + 1] *= sg / l; nr[k + 2] *= sg / l; }
        const of = new Map(), id = (v, s) => { let L = of.get(s); if (!L) of.set(s, L = new Int32Array(n).fill(-1)); if (L[v] < 0) { const k = v * 3; L[v] = vert(p[k], p[k + 1], p[k + 2], nr[k], nr[k + 1], nr[k + 2], s, sh[v]); } return L[v]; };
        const same = (a, b) => Math.abs(p[a * 3] - p[b * 3]) + Math.abs(p[a * 3 + 1] - p[b * 3 + 1]) + Math.abs(p[a * 3 + 2] - p[b * 3 + 2]) < 1e-6, D = A.on, away = (a, b, c) => { a *= 3; b *= 3; c *= 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; return (x * D[0] + y * D[1] + z * D[2]) * sg < -0.2 * Math.hypot(x, y, z); };
        const tri = (a, b, c, s) => { if (same(a, b) || same(b, c) || same(a, c) || D && away(a, b, c)) return; if (flip) I.push(id(a, s), id(c, s), id(b, s)); else I.push(id(a, s), id(b, s), id(c, s)); };
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < n * 3; k++) { const a = k % 3; if (p[k] < lo[a]) lo[a] = p[k]; if (p[k] > hi[a]) hi[a] = p[k]; } if (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < A.speck) return;
        // (how far corner v lies off the straight from a to b; its shade counts too, as a depth, and how far the light turns there)
        const off = (v, a, b) => { v *= 3; a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], u = p[v] - p[a], w = p[v + 1] - p[a + 1], t = p[v + 2] - p[a + 2], l = x * x + y * y + z * z, k = l > 1e-12 ? Math.max(0, Math.min(1, (u * x + w * y + t * z) / l)) : 0, d = Math.hypot(u - x * k, w - y * k, t - z * k); if (!q || d > A.bend) return d;
          const e = Math.hypot(nr[v] - nr[a] - (nr[b] - nr[a]) * k, nr[v + 1] - nr[a + 1] - (nr[b + 1] - nr[a + 1]) * k, nr[v + 2] - nr[a + 2] - (nr[b + 2] - nr[a + 2]) * k); return Math.max(d, 0.016 * Math.abs(sh[v / 3] - sh[a / 3] - (sh[b / 3] - sh[a / 3]) * k), TURN * e * Math.sqrt(l) * Math.min(k, 1 - k)); };
        const stuffs = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) stuffs.push(typeof m === "function" ? m(i, j) : m);
        const rows = worth(nv, (k, a, b) => { let w = 0; for (let i = 0; i < W; i++) w = Math.max(w, off(k * W + i, a * W + i, b * W + i)); return w; }, (k) => { for (let i = 0; i < nu; i++) if (stuffs[k * nu + i] !== stuffs[(k - 1) * nu + i]) return true; return false; }, A.bend);
        const most = (k, a, b) => { let w = 0; for (const j of rows) w = Math.max(w, off(j * W + k % W, j * W + a % W, j * W + b % W)); return w; }; let far = -1; if (o.wrap) { let w = -1; for (let k = 1; k < W; k++) { const e = most(k, 0, 0); if (e > w + 1e-6) { w = e; far = k; } } }
        const cols = worth(nu, most, (k) => { if (k === far) return true; for (let j = 0; j < nv; j++) if (stuffs[j * nu + k] !== stuffs[j * nu + k - 1]) return true; return false; }, A.bend);
        if (o.wrap && cols.length === 3) { let w = 0, at = 0; for (let k = 1; k < W; k++) if (k !== far) { const e = most(k, 0, far); if (e > w) { w = e; at = k; } } if (w > 0.25 * most(far, 0, 0)) { cols.push(at); cols.sort((a, b) => a - b); } }      // (a rod too thin to have sides has three; a strap has two)
        for (let b = 1; b < rows.length; b++) for (let a = 1; a < cols.length; a++) { const s = stuffs[rows[b - 1] * nu + cols[a - 1]]; if (!s) continue; const j = rows[b - 1] * W, k = rows[b] * W, i = cols[a - 1], l = cols[a] % W; tri(j + i, j + l, k + l, s); tri(j + i, k + l, k + i, s); }
        for (const [s, j, j1] of [[o.cap0, 0, 1], [o.cap1, nv, nv - 1]]) {
          if (!s) continue; const c = [0, 0, 0], d = [0, 0, 0]; let wide = 0; for (let i = 0; i < W; i++) { for (let k = 0; k < 3; k++) { c[k] += p[(j * W + i) * 3 + k] / W; d[k] += p[(j1 * W + i) * 3 + k] / W; } wide = Math.max(wide, off(j * W + i, j * W, j * W)); } if (wide < A.bend * 3) continue;
          let x = c[0] - d[0], y = c[1] - d[1], z = c[2] - d[2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const rim = []; for (const i of cols) if (i < W) { const k = (j * W + i) * 3; rim.push(vert(p[k], p[k + 1], p[k + 2], x, y, z, s, sh[k / 3])); }
          const h = rim[0] * 3; for (let i = 2; i < rim.length; i++) { const a = rim[i - 1], b = rim[i], e = a * 3, g = b * 3, t = ((P[e + 1] - P[h + 1]) * (P[g + 2] - P[h + 2]) - (P[e + 2] - P[h + 2]) * (P[g + 1] - P[h + 1])) * x + ((P[e + 2] - P[h + 2]) * (P[g] - P[h]) - (P[e] - P[h]) * (P[g + 2] - P[h + 2])) * y + ((P[e] - P[h]) * (P[g + 1] - P[h + 1]) - (P[e + 1] - P[h + 1]) * (P[g] - P[h])) * z; if (t > 0) I.push(rim[0], a, b); else I.push(rim[0], b, a); }
        }
      },
      /* a section drawn along a line. path: points; sec: [[across, up], ...] or (j) -> such; o.side: which way "across" is
         (else level, from o.up); o.close: the line runs into its own beginning; o.cap: a stuff for its ends; m: (i, j) or a stuff */
      sweep: function (path, sec, m, o) {
        o = o || {}; const n = path.length, nv = o.close ? n : n - 1, S = typeof sec === "function" ? sec : () => sec, nu = S(0).length, fr = [];
        for (let j = 0; j < n; j++) {
          const a = path[o.close ? (j + n - 1) % n : Math.max(0, j - 1)], b = path[o.close ? (j + 1) % n : Math.min(n - 1, j + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(t[0], t[1], t[2]) || 1; for (let k = 0; k < 3; k++) t[k] /= l;
          let s = typeof o.side === "function" ? o.side(j) : o.side; if (!s) { const u = o.up || [0, 1, 0]; s = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const q1 = Math.hypot(s[0], s[1], s[2]); s = q1 > 1e-4 ? s.map((v) => v / q1) : [1, 0, 0]; }
          fr.push([s, [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]]);
        }
        A.grid(nu, nv, function (i, j) { j %= n; const c = S(j)[i], F = fr[j], p = path[j]; return [p[0] + F[0][0] * c[0] + F[1][0] * c[1], p[1] + F[0][1] * c[0] + F[1][1] * c[1], p[2] + F[0][2] * c[0] + F[1][2] * c[1], c[2]]; }, m, { wrap: true, mid: (j) => { if (!o.off) return path[j % n]; const F = fr[j % n], p = path[j % n]; return [0, 1, 2].map((k) => p[k] + F[0][k] * o.off[0] + F[1][k] * o.off[1]); }, M: o.M, cap0: o.cap, cap1: o.cap });
      },
      // a cell of the picture sheet, w by h, facing the seats (its left is the driver's left: +x). Its place in the sheet rides in its colour
      picture: function (w, h, c, M, round) {
        const n = round ? 14 : 4, b = P.length / 3, e = M.elements, v = _p; for (let i = 0; i < n; i++) {
          const a = (i + (round ? 0 : 0.5)) / n * Math.PI * 2, x = round ? Math.cos(a) * 0.5 : Math.sign(Math.cos(a)) * 0.5, y = round ? Math.sin(a) * 0.5 : Math.sign(Math.sin(a)) * 0.5; v.set(x * w, y * h, 0).applyMatrix4(M);
          P.push(v.x, v.y, v.z); N.push(-e[8], -e[9], -e[10]); C.push((c[0] + (0.5 - x) * c[2]) / ATLAS.W * 256 / 255, (1 - (c[1] + (0.5 - y) * c[3]) / ATLAS.H) * 256 / 255, 0); U.push(LIT * 16 + 15, 0); if (i > 1) I.push(b, b + i, b + i - 1);
        }
      },
      // a round thing of that radius: its corners must not show, however small a step they are
      round: function (r, fn) { const was = A.bend; if (q) A.bend = Math.min(was, Math.max(0.0012 * (3 - q), r * (q > 1 ? 0.05 : 0.11))); fn(); A.bend = was; },
      // what lies ON something is drawn without the side it lies on. d: which way it looks
      onto: function (d, fn) { const was = A.on; A.on = A.base ? new THREE.Vector3(d[0], d[1], d[2]).transformDirection(A.base).toArray() : d; fn(); A.on = was; },
      // a cushion: a ball squared off by e (1: a ball, 0.25: a slab with soft edges, its rows near them: the top stays flat). A key, a buckle: a box with its corners taken off
      pillow: function (w, h, d, e, m, M, nu, nv) {
        if (!q || e < 0.75 && Math.max(w, h, d) < 0.062) { nu = 4; nv = 3; } nu = nu || A.pick(6, 10, 14); nv = nv || A.pick(3, 5, 7); const s = (v) => Math.sign(v) * Math.pow(Math.abs(v), e);
        A.round(e > 0.75 ? Math.max(w, h, d) / 2 : 1, () => A.grid(nu, nv, function (i, j) { const a = ((i + 0.5) / nu) * Math.PI * 2, t = j / nv * 2 - 1, b = Math.sign(t) * Math.pow(Math.abs(t), e < 0.5 ? 0.55 : 1) * Math.PI / 2, c = s(Math.cos(b)); return [w / 2 * s(Math.cos(a)) * c, h / 2 * s(Math.sin(b)), d / 2 * s(Math.sin(a)) * c]; }, m, { wrap: true, M: M, mid: () => [0, 0, 0] }));
      },
      // a tube, a bar: round or flat
      tube: function (path, r, m, o) { const n = (o && o.n) || A.pick(4, 6, 8), sec = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; sec.push([Math.cos(a) * r, Math.sin(a) * ((o && o.r2) || r)]); } A.sweep(path, sec, m, Object.assign({ cap: q ? (typeof m === "function" ? m(0, 0) : m) : null }, o)); },
      strap: function (path, w, m, o) { A.sweep(path, [[-w / 2, -0.0015], [w / 2, -0.0015], [w / 2, 0.0015], [-w / 2, 0.0015]], m, o); },
      // a ring (r, thick) and a disc in the frame M, axis z
      ring: function (r, t, m, M, n) { n = n || A.pick(8, 14, 22); const S = [[-t, 0], [0, t * 0.9], [t, 0]]; A.round(r, () => A.grid(n, 2, (i, j) => { const a = i / n * Math.PI * 2, d = r + S[j][0]; return [Math.cos(a) * d, Math.sin(a) * d, S[j][1]]; }, m, { wrap: true, face: M ? dirOf(M) : [0, 0, 1], M: M })); },      // (z of M: the way it looks)
      hoop: function (r, t, m, M) { const n = A.pick(10, 18, 32), k = A.pick(3, 5, 8), path = [], sec = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; path.push([Math.cos(a) * r, Math.sin(a) * r, 0]); } for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2; sec.push([Math.cos(a) * t, Math.sin(a) * t]); } A.sweep(path, sec, m, { close: true, side: (j) => { const a = j / n * Math.PI * 2; return [Math.cos(a), Math.sin(a), 0]; }, M: M }); },
      disc: function (rx, ry, m, M, n, p) { n = n || A.pick(8, 12, 20); const e = 2 / (p || 2), s = (v) => Math.sign(v) * Math.pow(Math.abs(v), e); A.round(Math.max(rx, ry), () => A.grid(n, 1, (i, j) => { const a = i / n * Math.PI * 2; return j ? [rx * s(Math.cos(a)), ry * s(Math.sin(a)), 0] : [0, 0, 0]; }, m, { wrap: true, face: M ? dirOf(M) : [0, 0, 1], M: M })); },
    };
    return A;
  }
  function dirOf(M) { const e = M.elements; return [e[8], e[9], e[10]]; }
  /* THE BACKS OF THINGS. A face is dropped when it looks away from every eye there can be: over the belt inside (r.y0 up), or
     beside the car on his feet; and when it stands in the dark before the dash or under the shelf, looking further in. */
  function dropUnseen(A, r) {
    const P = A.P, I = A.I, keep = [], X = r.x, boxes = [[-X, X, r.y0, r.y1, r.z0, r.z1], [X, X + 2.5, 1.0, 2.6, r.z0 - 1, r.z1 + 1], [-X - 2.5, -X, 1.0, 2.6, r.z0 - 1, r.z1 + 1]];
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (l < 1e-9) continue;
      const w = x * P[a] + y * P[a + 1] + z * P[a + 2]; let seen = false; for (const e of boxes) if (x * (x > 0 ? e[1] : e[0]) + y * (y > 0 ? e[3] : e[2]) + z * (z > 0 ? e[5] : e[4]) > w) { seen = true; break; } if (!seen) continue;
      const my = Math.max(P[a + 1], P[b + 1], P[c + 1]), z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]), z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]);
      if (z > 0.3 * l && z0 > r.dash && my < r.dashY || z < -0.3 * l && z1 < r.back && my < r.backY) continue;
      keep.push(I[k], I[k + 1], I[k + 2]);
    }
    I.length = 0; for (const k of keep) I.push(k);
  }
  // all of it -> one packed geometry, of the corners a triangle still uses
  function bakeCabin(A) {
    { const n = A.P.length / 3, to = new Int32Array(n).fill(-1), P = [], N = [], C = [], U = []; let m = 0; for (let k = 0; k < A.I.length; k++) { const v = A.I[k]; if (to[v] < 0) { to[v] = m++; for (let e = 0; e < 3; e++) { P.push(A.P[v * 3 + e]); N.push(A.N[v * 3 + e]); C.push(A.C[v * 3 + e]); } U.push(A.U[v * 2], A.U[v * 2 + 1]); } A.I[k] = to[v]; } A.P = P; A.N = N; A.C = C; A.U = U; }
    const n = A.P.length / 3, geo = new THREE.BufferGeometry(), q8 = (v) => v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255), col = new Uint8Array(n * 3), nrm = new Int8Array(n * 3);
    for (let i = 0; i < n * 3; i++) { col[i] = q8(A.C[i]); nrm[i] = Math.max(-127, Math.min(127, Math.round(A.N[i] * 127))); }
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(A.P), 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    geo.setAttribute("uv", new THREE.BufferAttribute(Uint8Array.from(A.U), 2, true)); geo.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(A.I) : new Uint16Array(A.I), 1)); geo.computeBoundingSphere(); geo._shared = true;
    // A crash can need these arrays on the same frame. On desktop keep them resident rather than synchronously reading the GPU back.
    if (CBZ.isMobileDevice && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color", "uv"]);
    return geo;
  }

  // ---- A CHAIR. The cushion one surface, the back another, sewn where they are sewn.
  const RECL = -0.2;
  /* HOW FAR A BACK LEANS, and how thick it may be, with `room` metres between its hinge and the wall behind: in a truck's
     cab the seat stands upright against the wall, and is thinner for it. */
  function leanOf(room, bh) { const k = Math.max(0.35, Math.min(1, room / 0.105)); return { k: k, r: -Math.min(-RECL, Math.asin(Math.max(0, Math.min(0.5, (room - 0.095 * k) / bh)))) }; }
  /* where the columns of a seat lie, across half of it: [place 0..1, how much of the bolster, how far dropped, shade, stuff between
     it and the next]. i: the middle, s: a seam, h: hide, b: the side of it */
  function chairCols(A, R) {
    const half = [], iw = R.chair === "flat" ? 0.70 : 0.57;
    if (!A.q) return [[-1, 0.12, 0, 0.9, "h"], [-iw, 0.08, 0, 1, "i"], [iw, 0.08, 0, 1, "h"], [1, 0.12, 0, 0.9, "b"]];
    half.push([0, 0, 0, 1, "i"]); 
    half.push([iw, 0.05, 0.004, 0.62, "s"]); half.push([iw + 0.022, 0.10, 0.004, 0.62, "h"]);
    for (const c of [[0.72, 0.8], [0.88, 1]]) half.push([c[0], c[1], 0, 1, "h"]);
    half.push([1.0, 0.12, 0.004, 0.9, "b"]);
    const all = []; for (let k = half.length - 1; k > 0; k--) all.push([-half[k][0], half[k][1], half[k][2], half[k][3], half[k - 1][4]]); for (const h of half) all.push(h);
    return all;
  }
  function chair(A, s, R, o) {
    const w = s.w, hw = w / 2, cy = s.cushionY, floorY = A.f.floorY, bh = o.bh, shell = R.chair === "shell", bol = R.chair === "flat" ? 0.012 : shell ? 0.062 : R.chair === "sport" ? 0.052 : R.chair === "lounge" ? 0.036 : 0.040;
    const cols = chairCols(A, R), nc = cols.length, nCu = nc + 1, stuffOf = { i: R.insert, s: R.thread, h: R.hide, b: o.side || R.hide };
    // THE CUSHION: [z, height, bolster, width]
    let st = A.pick([[-0.24, -0.01, 0.7, 0.96], [0.14, 0.004, 0.8, 1], [0.255, -0.02, 0.2, 0.95], [0.25, -0.11, 0, 0.92]], [[-0.25, -0.012, 0.6, 0.95], [-0.05, -0.005, 1, 1], [0.15, 0.006, 0.75, 0.99], [0.225, 0.002, 0.45, 0.97], [0.256, -0.035, 0.12, 0.94], [0.25, -0.11, 0, 0.92]],
      [[-0.25, -0.012, 0.6, 0.95], [-0.05, -0.005, 1, 1], [0.15, 0.006, 0.78, 0.99], [0.22, 0.003, 0.46, 0.97], [0.25, -0.016, 0.24, 0.95], [0.257, -0.05, 0.08, 0.935], [0.25, -0.11, 0, 0.92]]);
    const foot = cy - 0.125;
    A.grid(nCu, st.length - 1, function (i, j) {
      const S = st[j], e = i === 0 || i === nc + 1; const c = cols[Math.max(0, Math.min(nc - 1, i - 1))];
      if (e) return [s.x + Math.sign(i - 1) * hw * S[3] * 0.97, foot, s.z + S[0] * 0.985, 0.55];
      return [s.x + c[0] * hw * S[3], Math.max(foot, cy + S[1] + bol * S[2] * c[1] - c[2]), s.z + S[0], c[3]];
    }, (i, j) => (i === 0 || i > nc - 1 ? stuffOf.b : j >= st.length - 2 ? R.hide : stuffOf[cols[i - 1][4]]), { mid: () => [s.x, foot - 0.02, s.z] });
    // THE BACK, in the frame it leans in: [height / bh, forward, bolster, width, how thick]
    const lean = leanOf(o.room, bh), bf = mtx(s.x, cy, s.z - 0.22, lean.r, 0, 0), D = 0.05;
    let bk = shell ? A.pick([[-0.08, -0.01, 0.4, 0.92, 1], [0.35, 0.012, 1, 1, 1], [0.84, -0.002, 0.5, 0.95, 0.9], [1.0, -0.004, 0.2, 0.60, 0.8], [1.30, 0.0, 0.1, 0.50, 0.6], [1.36, -0.04, 0, 0.30, 0.3]],
        [[-0.08, -0.01, 0.4, 0.92, 1], [0.12, 0.010, 0.9, 0.98, 1], [0.38, 0.016, 1, 1.01, 1], [0.66, 0.004, 0.85, 1.02, 1], [0.84, -0.002, 0.5, 0.95, 0.9], [0.95, -0.006, 0.25, 0.70, 0.85], [1.05, -0.002, 0.16, 0.57, 0.8], [1.22, 0.006, 0.14, 0.56, 0.7], [1.33, -0.010, 0.05, 0.44, 0.5], [1.36, -0.04, 0, 0.30, 0.3]],
        [[-0.08, -0.01, 0.4, 0.92, 1], [0.06, 0.004, 0.75, 0.96, 1], [0.20, 0.014, 1, 0.99, 1], [0.38, 0.018, 1, 1.01, 1], [0.56, 0.010, 0.95, 1.02, 1], [0.74, 0.002, 0.74, 1.02, 0.96], [0.85, -0.002, 0.46, 0.94, 0.9], [0.93, -0.006, 0.28, 0.76, 0.86], [1.0, -0.005, 0.18, 0.61, 0.82], [1.08, 0.0, 0.15, 0.555, 0.78], [1.20, 0.007, 0.14, 0.56, 0.7], [1.29, 0.001, 0.09, 0.51, 0.6], [1.34, -0.014, 0.04, 0.42, 0.45], [1.365, -0.04, 0, 0.29, 0.25]])
      : A.pick([[-0.08, -0.01, 0.4, 0.93, 1], [0.35, 0.014, 1, 1, 1], [0.86, -0.004, 0.4, 0.95, 0.95], [1.0, -0.03, 0.05, 0.72, 0.6]], [[-0.08, -0.01, 0.4, 0.93, 1], [0.12, 0.010, 0.85, 0.99, 1], [0.38, 0.018, 1, 1.01, 1], [0.66, 0.003, 0.7, 1.0, 1], [0.86, -0.004, 0.36, 0.94, 0.95], [0.97, -0.014, 0.12, 0.82, 0.8], [1.02, -0.045, 0, 0.62, 0.45]],
        [[-0.08, -0.01, 0.4, 0.93, 1], [0.12, 0.010, 0.85, 0.99, 1], [0.38, 0.018, 1, 1.01, 1], [0.66, 0.003, 0.7, 1.0, 1], [0.86, -0.004, 0.36, 0.94, 0.95], [0.955, -0.011, 0.19, 0.84, 0.84], [1.005, -0.027, 0.06, 0.73, 0.62], [1.028, -0.050, 0, 0.59, 0.36]]);
    if (R.chair === "lounge") bk = bk.map((b) => [b[0], b[1], b[2], b[3] + (b[0] > 0.6 ? 0.05 : 0), b[4]]);
    const B = A.pick([[1, -0.075]], [[0.96, -0.075], [0.5, -0.10]], [[0.975, -0.068], [0.55, -0.102]]), loop = nc + B.length * 2, tw = 0.03 + 0.004;
    const topI = 0.86, back = R.back;
    A.grid(loop, bk.length - 1, function (i, j) {
      const S = bk[j], y = S[0] * bh, f = D + S[1];
      if (i < nc) { const c = cols[i]; return [c[0] * hw * S[3], y, f + bol * 1.25 * S[2] * c[1] - c[2] - (1 - S[4]) * 0.02, c[3]]; }
      const r = i - nc < B.length, b = B[r ? i - nc : B.length * 2 - 1 - (i - nc)]; return [(r ? 1 : -1) * b[0] * hw * S[3], y, (S[4] < 1 ? f : D) - (D - b[1] * lean.k) * S[4], 0.8];      // (it thins toward its own front: toward a fixed plane the top would fold through itself)
    }, (i, j) => { const t = (bk[j][0] + bk[j + 1][0]) / 2; if (i >= nc - 1) return i === nc - 1 || i === loop - 1 ? stuffOf.b : back; const k = cols[i][4]; return t > topI && !(shell && t > 1.04 && t < 1.30) ? R.hide : k === "b" ? R.hide : stuffOf[k]; }, { wrap: true, M: bf, mid: (j) => [0, bk[j][0] * bh, 0], cap1: R.hide });
    const at = (x, y, z, rx, ry, rz) => bf.clone().multiply(mtx(x, y, z, rx, ry, rz));
    if (R.pipe && A.q) for (const e of [1, -1]) { const L = bk.filter((b) => b[0] >= 0.02).map((b) => { return [e * 0.955 * hw * b[3], b[0] * bh, D + b[1] + bol * 1.25 * b[2] * 0.74 + 0.002 - (1 - b[4]) * 0.02]; }); A.tube(L, 0.0035, R.pipe, { M: bf, n: 4 }); A.tube(st.slice(0, -1).map((b) => [s.x + e * 0.955 * hw * b[3], cy + b[1] + bol * b[2] * 0.74 + 0.002, s.z + b[0]]), 0.0035, R.pipe, { n: 4 }); }
    // THE HEAD: a cushion on two rods (a shell has its own, and a pad on it)
    if (!shell && !R.short) {
      const hy = bh + 0.128, big = R.chair === "lounge" ? 1.12 : 1; A.pillow(Math.min(0.27, w * 0.56) * big, 0.17 * big, 0.10, 0.52, R.hide, at(0, hy, -0.006, 0.10), A.pick(4, 8, 10), A.pick(3, 4, 5));
      if (A.q) for (const e of [-0.052, 0.052]) A.tube([[e, bh - 0.02, -0.022], [e, hy - 0.05, -0.014]], 0.0055, R.metal, { M: bf, n: 5, cap: null });
    } else if (shell && A.q) A.pillow(w * 0.40, 0.085, 0.035, 0.6, R.insert, at(0, bh * 1.19, D + 0.012));
    if (shell && A.q) for (const e of [1, -1]) A.pillow(0.075, 0.034, 0.02, 0.7, stuff(0x0b0b0c), at(e * w * 0.17, bh * 0.93, D + 0.004, 0, 0, e * 0.35), 10, 4);     // where a harness goes through
    if (R.harness) {   // four straps to a turning lock
      const at2 = (t) => { let i = 1; while (i < bk.length - 1 && bk[i][0] < t) i++; const a = bk[i - 1], b = bk[i], k = (t - a[0]) / (b[0] - a[0]); return D + a[1] + (b[1] - a[1]) * k; }, T = A.pick([0.93, 0.5, 0.16], [0.93, 0.66, 0.4, 0.15], [0.93, 0.78, 0.6, 0.42, 0.26, 0.14]);
      for (const e of [1, -1]) { A.strap(T.map((t) => [e * w * (0.075 + 0.095 * (t - 0.14) / 0.79), bh * t, at2(t) + 0.007]), 0.042, R.harness, { M: bf, side: [1, 0, 0] }); A.strap([[s.x + e * w * 0.04, cy + 0.048, s.z - 0.112], [s.x + e * w * 0.20, cy + 0.032, s.z - 0.104], [s.x + e * w * 0.33, cy + 0.050, s.z - 0.106], [s.x + e * w * 0.42, cy + 0.078, s.z - 0.112], [s.x + e * w * 0.50, cy + 0.036, s.z - 0.120], [s.x + e * w * 0.515, cy - 0.085, s.z - 0.135]], 0.042, R.harness, { side: [0, 0, 1] }); }
      if (A.q) A.tube([[0, bh * 0.13, at2(0.13) + 0.004], [0, bh * 0.13, at2(0.13) + 0.024]], 0.028, R.metal, { M: bf, n: A.pick(6, 8, 14), side: [1, 0, 0] });
    }
    // what it stands on
    if (A.q) A.box(w * 0.62, Math.max(0.03, foot - floorY + 0.02), 0.36, s.x, (foot + floorY) / 2 + 0.005, s.z, stuff(0x18191b));
    if (A.q) for (const e of [1, -1]) A.box(0.035, 0.022, 0.50, s.x + e * w * 0.34, floorY + 0.012, s.z + 0.01, stuff(0x6a6d72, METAL));
    if (A.q > 1 && s.side) {      // on its outer side: what moves it
      const X = s.x + s.side * hw * 0.99; A.pillow(0.022, 0.05, 0.34, 0.3, stuff(0x1d1e20), mtx(X, cy - 0.085, s.z), 8, 3); A.pillow(0.014, 0.012, 0.075, 0.5, R.metal, mtx(X + s.side * 0.014, cy - 0.075, s.z + 0.06), 8, 4); A.pillow(0.014, 0.034, 0.014, 0.5, R.metal, mtx(X + s.side * 0.014, cy - 0.072, s.z - 0.01, 0.2), 8, 4);
      if (s.row === 0 && !R.own && lean.k === 1) A.sweep([[-w * 0.30, bh * 0.12, -0.108], [0, bh * 0.10, -0.128], [w * 0.30, bh * 0.12, -0.108]], [[0, -0.01], [0.012, 0], [0.012, bh * 0.36], [0, bh * 0.36]], R.back, { M: bf, side: [0, 0, -1], cap: R.back });      // the pocket behind it
    }
  }
  // A BENCH: one cushion and one back for all who sit on it, a place pressed into them for each
  function bench(A, rs, R, bhOf, room) {
    const s0 = rs[0], cy = s0.cushionY, z = s0.z, bh = Math.min.apply(null, rs.map(bhOf)), floorY = A.f.floorY, foot = cy - 0.125, X0 = Math.min.apply(null, rs.map((s) => s.x - s.w / 2)), X1 = Math.max.apply(null, rs.map((s) => s.x + s.w / 2));
    const cols = [], order = rs.slice().sort((a, b) => a.x - b.x);
    order.forEach(function (s, n) {
      const h = s.w / 2, iw = 0.72, mid = s.side === 0, e = R.chair === "flat" || mid ? 0.010 : 0.022;
      cols.push([s.x - h, n ? (mid || order[n - 1].side === 0 ? 0.008 : 0.016) : e * 1.3, n ? 0.6 : 0.9, "h"]); if (A.q) cols.push([s.x - h * 0.88, e, 1, "h"]); cols.push([s.x - h * iw, 0, 0.62, "s"]); cols.push([s.x - h * iw + 0.006, 0, 0.62, "i"]);
      if (A.q) cols.push([s.x, -0.006, 1, "i"]);
      cols.push([s.x + h * iw - 0.006, 0, 0.62, "s"]); cols.push([s.x + h * iw, 0, 0.62, "h"]); if (A.q) cols.push([s.x + h * 0.88, e, 1, "h"]);
    });
    cols.push([X1, 0.028, 0.9, "h"]); cols.sort((a, b) => a[0] - b[0]);
    const M = { i: R.insert, s: R.thread, h: R.hide }, nc = cols.length - 1, xc = (X0 + X1) / 2;
    // the cushion: [z, y, is it sat on]
    const cu = A.pick([[-0.25, -0.01, 1], [0.16, 0.002, 1], [0.245, -0.03, 0]], [[-0.25, -0.012, 1], [-0.05, -0.008, 1], [0.15, 0.002, 1], [0.215, -0.002, 1], [0.25, -0.035, 0]], [[-0.25, -0.012, 1], [-0.12, -0.012, 1], [0.02, -0.006, 1], [0.13, 0.002, 1], [0.195, 0.002, 1], [0.232, -0.012, 0], [0.252, -0.05, 0]]).concat([[0.24, foot - cy, 0]]);
    A.grid(nc, cu.length - 1, (i, j) => { const c = cols[i], q = cu[j]; return [c[0], j === cu.length - 1 ? foot : cy + q[1] + c[1] * (q[2] ? 1 : 0.4), z + q[0], c[2]]; }, (i, j) => (cu[j + 1][2] ? M[cols[i][3]] : R.hide), { mid: () => [xc, foot - 0.05, z] });
    if (A.q) A.box(X1 - X0 - 0.03, Math.max(0.03, foot - floorY + 0.02), 0.42, xc, (foot + floorY) / 2 + 0.005, z - 0.01, stuff(0x18191b));
    if (A.q) for (const e of [X0, X1]) A.box(0.006, 0.10, 0.47, e + (e < xc ? 0.004 : -0.004), cy - 0.075, z - 0.01, R.hide, 0, 0, 0, 0.7);
    // the back: [height / bh, forward, is it leant on]
    const lean = leanOf(room, bh), M4 = mtx(0, cy, z - 0.22, lean.r * 0.8, 0, 0), bk = A.pick([[-0.06, 0.045, 1], [0.45, 0.064, 1], [0.92, 0.044, 1], [1.0, 0.0, 0]], [[-0.06, 0.045, 1], [0.18, 0.064, 1], [0.55, 0.062, 1], [0.86, 0.052, 1], [0.97, 0.034, 0], [1.0, 0.0, 0]], [[-0.06, 0.045, 1], [0.12, 0.062, 1], [0.35, 0.068, 1], [0.6, 0.060, 1], [0.82, 0.053, 1], [0.92, 0.046, 0], [0.98, 0.028, 0], [1.0, 0.0, 0]]).concat([[0.985, -0.045 * lean.k, 0], [0.9, -0.065 * lean.k, 0], [0.62, -0.067 * lean.k, 0], [0.48, -0.068 * lean.k, 0], [-0.06, -0.07 * lean.k, 0]]);      // (the two rows in the middle: below them it gives way to the wheel's house, dressCabin)
    A.grid(nc, bk.length - 1, (i, j) => { const c = cols[i], q = bk[j], fr = q[1] > 0; return [c[0], q[0] * bh, q[1] + (fr ? c[1] * (q[2] ? 1.1 : 0.4) : 0), fr ? c[2] : 0.7]; }, (i, j) => (j >= bk.length - 5 ? R.back : bk[j + 1][2] ? M[cols[i][3]] : R.hide), { M: M4, mid: () => [xc, bh * 0.4, -0.02] });
    if (A.q) for (const e of [X0, X1]) for (const k of [0.23, 0.71]) A.put(boxGeo(0.006, bh * (k < 0.5 ? 0.54 : 0.42), 0.10), R.hide, M4.clone().multiply(mtx(e + (e < xc ? 0.004 : -0.004), bh * k, 0)), 0.8);
    for (const s of rs) { if (R.short) break; const mid = s.side === 0; A.pillow(Math.min(0.26, s.w * 0.5), mid ? 0.10 : 0.155, 0.09, 0.52, R.hide, M4.clone().multiply(mtx(s.x, bh + (mid ? 0.075 : 0.11), -0.006, 0.08)), A.pick(4, 8, 10), A.pick(3, 4, 5)); if (A.q) for (const e of [-0.05, 0.05]) A.tube([[s.x + e, bh - 0.02, -0.02], [s.x + e, bh + (mid ? 0.05 : 0.07), -0.014]], 0.0055, R.metal, { M: M4, n: 5, cap: null }); }
    if (rs.length === 3 && A.q > 1) { const c = rs.find((s) => s.side === 0); A.pillow(0.19, 0.30, 0.05, 0.3, R.hide, M4.clone().multiply(mtx(c.x, bh * 0.52, 0.055))); A.put(boxGeo(0.05, 0.006, 0.006), R.metal, M4.clone().multiply(mtx(c.x, bh * 0.52 + 0.142, 0.082))); }
  }
  // ---- THE DASH. One surface from the glass to the knees, its ends swept into the doors.
  const DARK = stuff(0x0c0d0e), RUBBER = stuff(0x151617), RED = stuff(0xb5231c, GLOSS);
  function dashBoard(A, R, F) {
    const T = F.dashTopY, fz = F.fz, zF = F.zF, hw = F.dW / 2, line = !!R.line, bh = F.bandH, floorY = F.floorY, airy = line ? 0.05 : 0, y1 = T - 0.066 - bh, kn = Math.max(floorY + 0.24, y1 - 0.26);
    // [how far behind the glass, z, y, the stuff between it and the next]
    const full = [[1, zF - 0.012, T - 0.016, "t"], [1, zF - 0.09, T - 0.002, "t"], [0, fz + 0.10, T + 0.007, "t"], [0, fz + 0.045, T + 0.009, "t"], [0, fz + 0.016, T + 0.004, "t"], [0, fz + 0.002, T - 0.006, "t"], [0, fz - 0.006, T - 0.019, "t"], [0, fz - 0.0062, T - 0.030, "s"], [0, fz - 0.0060, T - 0.0345, "t"], [0, fz + 0.001, T - 0.046, "t"],
      [0, fz + 0.014, T - 0.053, "d"], [0, fz + 0.015, T - (line ? 0.074 : 0.059), "d"], [0, fz + 0.002, T - (line ? 0.076 : 0.061), "b"], [0, fz - 0.003, y1 + bh * 0.5, "b"], [0, fz + 0.000, y1, "d"], [0, fz + 0.010, y1 - 0.004, "l"], [0, fz + 0.004, y1 - 0.014, "l"], [0, fz + 0.002 + airy * 0.4, y1 - 0.05, "l"], [0, fz + 0.022 + airy, (y1 + kn) / 2 - 0.02, "l"], [0, fz + 0.06 + airy, kn + 0.02, "l"], [0, fz + 0.10 + airy, kn - 0.005, "d"], [0, fz + 0.18, kn + 0.03, "d"]];
    const L = A.pick(full.filter((q, i) => [0, 4, 6, 10, 12, 14, 18, 20].indexOf(i) >= 0), full.filter((q, i) => [1, 3, 9, 13, 16].indexOf(i) < 0), full), of = { t: R.top, s: R.thread, d: DARK, b: R.band, l: R.low }, nx = A.pick(4, 8, 14);
    if (!A.q) L[2][3] = "t";
    A.grid(nx, L.length - 1, function (i, j) { const u = i / nx * 2 - 1, q = L[j], e = Math.pow(Math.abs(u), 5) * 0.045; return [u * hw, q[2] - (q[0] ? 0.010 * u * u : 0), q[1] + (q[0] ? 0 : e), q[3] === "d" ? 0.55 : 1]; }, (i, j) => of[L[j][3]], { face: [0, 0.6, -1] });
    // a drawer on the side away from the wheel
    if (A.q) { const gx = -Math.sign(F.wheelX || 1) * hw * 0.52, gy = (y1 + kn) / 2 + 0.03, gw = Math.min(0.40, hw * 0.52); for (const [w, h, x, y] of [[gw, 0.0035, 0, 0.055], [gw, 0.0035, 0, -0.06], [0.0035, 0.115, gw / 2, -0.0025], [0.0035, 0.115, -gw / 2, -0.0025]]) A.box(w, h, 0.012, gx + x, gy + y, fz + 0.011 + airy * 0.7 + (y < 0 ? 0.008 : 0), DARK, 0.1); A.pillow(0.075, 0.016, 0.014, 0.4, R.metal, mtx(gx, gy + 0.038, fz + 0.002 + airy * 0.6)); }
  }
  // A HOOD over dials: a tube squared off, open toward the driver. Its back lies in the dash.
  function pod(A, x, y, w, h, zb, zl, zf, m, p, lip) {
    const n = A.pick(8, 14, 24), e = 2 / (p || 3), s = (v) => Math.sign(v) * Math.pow(Math.abs(v), e), L = A.pick([[zb, 0.86, 1, 0], [zl, 1, 1, 0], [zl + 0.004, 0.94, 0.7, 0], [zf, 0.90, 0.35, 0]], [[zb, 0.84, 1, 0], [zl + 0.05, 0.985, 1, 0], [zl + 0.004, 1, 1, 0], [zl, 0.965, 0.9, 0], [zl + 0.004, 0.935, 0.6, 0], [zf, 0.90, 0.35, 0]], [[zb, 0.84, 1, 0], [zl + 0.09, 0.95, 1, 0], [zl + 0.04, 0.99, 1, 0], [zl + 0.006, 1, 1, 0], [zl + 0.0008, 0.985, 1, 0], [zl, 0.96, 0.9, 0], [zl + 0.004, 0.938, 0.6, 0], [zf, 0.90, 0.35, 0]]);
    A.round(w / 2, () => A.grid(n, L.length - 1, (i, j) => { const a = (i + 0.5) / n * Math.PI * 2, q = L[j]; return [x + w / 2 * q[1] * s(Math.cos(a)), y + h / 2 * q[1] * s(Math.sin(a)), q[0], q[2]]; }, (i, j) => (j >= L.length - 2 ? DARK : lip && A.q && L[j + 1][0] < zl + 0.005 ? lip : m), { wrap: true, mid: (j) => [x, y, L[j][0]] }));
    A.disc(w / 2 * 0.91, h / 2 * 0.91, DARK, mtx(x, y, zf, 0, Math.PI, 0), n, p || 3);
  }
  // where the air comes out
  function vent(A, R, kind, x, y, z, w) {
    const M = (dx, dy, dz) => mtx(x + dx, y + dy, z + dz, 0, Math.PI, 0), blade = (w, dy, dz) => A.put(quadGeo(w, 0.0058), stuff(0x2a2b2e), mtx(x, y + dy, z + dz, -0.5, 0, 0));      // (a blade: its face, no box)
    A.onto([0, 0, -1], () => {
    if (kind === "round") { const r = w || 0.036; A.ring(r, 0.0075, R.metal, M(0, 0, -0.004), A.pick(8, 12, 16)); A.disc(r, r, DARK, M(0, 0, 0.001), A.pick(6, 8, 12)); if (A.q) { for (const k of A.q > 1 ? [-0.5, 0, 0.5] : [0]) blade(2 * r * Math.sqrt(1 - k * k) * 0.96, k * r, -0.005); A.pillow(0.012, 0.012, 0.010, 1, R.metal, mtx(x, y, z - 0.008), 6, 4); } return; }
    const W = w || (kind === "box" ? 0.115 : 0.15), H = kind === "box" ? 0.062 : 0.030; if (A.q) { A.rbox(W, H, 0.018, 0.007, x, y, z, kind === "box" ? RUBBER : R.metal); A.box(W - 0.012, H - 0.011, 0.006, x, y, z - 0.0075, DARK); const n = kind === "box" ? 4 : 2; for (let k = 0; k < n; k++) blade(W - 0.014, (k - (n - 1) / 2) * (H - 0.014) / n, -0.0125); A.box(0.010, 0.010, 0.012, x + W * 0.16, y, z - 0.011, R.metal); } else A.box(W, H, 0.016, x, y, z - 0.002, DARK);
    });
  }
  // what lies between two chairs, and climbs to the dash: one line, a section along it
  function console_(A, R, F) {
    const con = R.con, floorY = F.floorY, T = F.dashTopY, fz = F.fz, w = F.conW, top = F.conTop, z1 = F.driver.z - 0.30, sh = F.driver.z + 0.13, high = con === "bridge", yT = T - 0.075 - F.bandH - (R.mid === "stack" && !R.own ? 0.150 : 0);
    const path = con === "tray" ? [[0, top - 0.005, fz + 0.06], [0, top, fz - 0.06], [0, top, sh], [0, top + 0.004, z1]] : A.pick([[0, yT, fz + 0.022], [0, top + (yT - top) * 0.3, fz - 0.03], [0, top, fz - 0.14], [0, top, z1]], [[0, yT, fz + 0.022], [0, lerpN(top, yT, 0.55), fz + 0.004], [0, lerpN(top, yT, 0.18), fz - 0.055], [0, top + 0.004, fz - 0.15], [0, top, sh - 0.06], [0, top, z1]], [[0, yT, fz + 0.022], [0, lerpN(top, yT, 0.72), fz + 0.014], [0, lerpN(top, yT, 0.42), fz - 0.008], [0, lerpN(top, yT, 0.16), fz - 0.052], [0, top + 0.010, fz - 0.115], [0, top, fz - 0.19], [0, top, sh - 0.06], [0, top, z1]]);
    const n = path.length, deep = (j) => (con !== "tray" && j < n - A.pick(2, 3, 4) ? 0.10 : path[j][1] - floorY), wd = (j) => w * (high && j < n - 2 ? 1.18 : 1), side = R.low, panel = R.panel ? R.panel : con === "tray" ? stuff(0x17181a, GLOSS) : R.band.k === METAL && !high ? stuff(0x18191b, GLOSS) : R.band;
    A.sweep(path, function (j) { const h = deep(j), a = wd(j) / 2; return A.pick([[-a, -h], [-a, 0], [a, 0], [a, -h]], [[-a, -h], [-a, -0.016], [-a + 0.012, 0], [-a * 0.70, 0.002], [a * 0.70, 0.002], [a - 0.012, 0], [a, -0.016], [a, -h]], [[-a, -h], [-a, -0.018], [-a + 0.005, -0.005], [-a + 0.018, 0.001], [-a * 0.70, 0.002], [-a * 0.68, -0.002], [a * 0.68, -0.002], [a * 0.70, 0.002], [a - 0.018, 0.001], [a - 0.005, -0.005], [a, -0.018], [a, -h]]); },
      A.pick((i) => (i === 1 ? panel : side), (i) => (i === 3 ? panel : side), (i) => (i === 5 ? panel : i === 4 || i === 6 ? R.metal : side)), { side: [-1, 0, 0], cap: side });
    if (!A.q) return;
    const cup = (x, z) => { A.ring(0.036, 0.0045, R.metal, mtx(x, top + 0.004, z, -Math.PI / 2, 0, 0), A.pick(8, 12, 16)); A.disc(0.034, 0.034, DARK, mtx(x, top + 0.003, z, -Math.PI / 2, 0, 0), A.pick(6, 8, 12)); };
    const lidZ0 = z1 + 0.004, lidZ1 = F.driver.z - 0.05;
    // the lid one rests an arm on, its thread along both sides
    A.pillow(w * 0.96, 0.052, lidZ1 - lidZ0, 0.28, R.hide, mtx(0, top + 0.026, (lidZ0 + lidZ1) / 2), A.pick(6, 12, 20), A.pick(3, 4, 6));
    if (A.q > 1) for (const e of [1, -1]) A.strap([[e * w * 0.36, top + 0.0515, lidZ0 + 0.03], [e * w * 0.36, top + 0.0525, (lidZ0 + lidZ1) / 2], [e * w * 0.36, top + 0.0515, lidZ1 - 0.03]], 0.004, R.thread);
    if (con === "tray") {
      A.box(w * 0.56, 0.004, 0.17, 0, top + 0.003, sh + 0.12, stuff(0x26272a, CLOTH)); A.box(0.004, 0.012, 0.17, 0, top + 0.006, sh + 0.12, R.band); cup(-0.040, sh - 0.045); cup(0.040, sh - 0.045); return;
    }
    if (R.gate) return;
    const two = w > 0.19 && con !== "manual"; if (two) { cup(-0.040, F.driver.z + 0.005); cup(0.040, F.driver.z + 0.005); } else cup(con === "manual" ? -w * 0.16 : 0, F.driver.z + 0.005);
    if (con === "manual") {      // a stick in its boot
      A.sweep([[0, top, sh + 0.02], [0, top + 0.035, sh + 0.014], [0, top + 0.075, sh + 0.006]], (j) => { const n = A.pick(4, 8, 12), r = [0.052, 0.036, 0.011][j], o = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832; o.push([Math.cos(a) * r * (1 + (i & 1 ? 0.10 : 0)), Math.sin(a) * r]); } return o; }, stuff(0x1a1a1c, HIDE), { side: [1, 0, 0] });
      A.ring(0.052, 0.005, R.metal, mtx(0, top + 0.004, sh + 0.02, -Math.PI / 2, 0, 0)); A.tube([[0, top + 0.06, sh + 0.009], [0, top + 0.135, sh - 0.006]], 0.0055, R.metal); A.pillow(0.046, 0.050, 0.046, 0.95, R.wheel === "wood" ? R.rim : stuff(0x161617, GLOSS), mtx(0, top + 0.152, sh - 0.010), A.pick(6, 8, 10), A.pick(3, 4, 6));
      A.tube([[w * 0.30, top + 0.012, F.driver.z + 0.03], [w * 0.30, top + 0.035, F.driver.z + 0.10], [w * 0.30, top + 0.052, F.driver.z + 0.16]], 0.011, R.rim);       // the brake for the hand
    } else if (high) {           // a row of keys, and the gears under three of them; a tray for what one carries
      { const a = fz - 0.10, b = sh + 0.125, d = a - b; if (d > 0.05) { A.rbox(w * 0.60, 0.012, d, 0.005, 0, top + 0.003, (a + b) / 2, R.metal); A.box(w * 0.55, 0.004, d - 0.012, 0, top + 0.0085, (a + b) / 2, RUBBER); } }
      for (let k = 0; k < 3; k++) A.pillow(0.030, 0.010, 0.022, 0.45, R.metal, mtx((k - 1) * 0.040, top + 0.006, sh + 0.03), 8, 4); A.pillow(0.028, 0.014, 0.028, 0.5, RED, mtx(0, top + 0.008, sh + 0.085), 10, 4);
      for (let k = 0; k < 4; k++) A.pillow(0.020, 0.008, 0.014, 0.45, stuff(0x1a1b1d, GLOSS), mtx((k - 1.5) * 0.028, top + 0.006, sh - 0.015), 8, 4);
    } else {                     // a lever for an automatic
      A.box(0.030, 0.004, 0.13, 0, top + 0.004, sh + 0.02, DARK); A.tube([[0, top, sh + 0.015], [0, top + 0.055, sh + 0.004]], 0.007, R.metal); A.pillow(0.046, 0.046, 0.062, 0.6, R.rim, mtx(0, top + 0.078, sh, -0.2)); A.pillow(0.012, 0.018, 0.012, 0.6, R.metal, mtx(0.024, top + 0.080, sh + 0.006), 6, 4);
    }
  }
  // the middle of the dash: gives the picture that stands there back, or null
  function dashMiddle(A, R, F, pic) {
    const T = F.dashTopY, fz = F.fz, bh = F.bandH, y1 = T - 0.066 - bh;
    if (R.mid === "tablet") {      // a sheet of glass on a foot, free of the dash
      const w = Math.min(0.36, F.cabW * 0.225), h = w * 0.62, y = T + 0.052 - h / 2 + 0.028, z = fz - 0.052, M = mtx(0, y, z, -0.10, 0, 0);
      A.pillow(w + 0.016, h + 0.016, 0.014, 0.14, stuff(0x0d0e10, GLOSS), M, A.pick(8, 16, 24), A.pick(3, 4, 6)); if (A.q) A.box(0.10, 0.05, 0.05, 0, y - 0.02, z + 0.03, DARK); else A.put(quadGeo(w, h), stuff(R.glow, LIT), M.clone().multiply(mtx(0, 0, -0.009)));
      pic.push([w, h, ATLAS.wide, M.clone().multiply(mtx(0, 0, -0.0088))]); return { w: w, h: h, M: M };
    }
    const own = R.own, sw = own ? Math.min(0.28, F.cabW * 0.16) : Math.min(0.235, F.cabW * 0.14);      // (a hero car's own pieces stand round the place the screen always had)
    if (R.mid === "stack") {
      const h = sw * 0.6, y = own ? T - 0.075 - h * 0.1 : T - 0.064 - h / 2, z = fz - (own ? 0.044 : 0.020), M = mtx(0, y, z, -0.12, own ? -0.15 : 0, 0); A.pillow(sw + 0.026, h + 0.022, 0.05, 0.16, stuff(0x0f1012, GLOSS), M.clone().multiply(mtx(0, 0, 0.018)), A.pick(8, 16, 24), A.pick(3, 4, 6));
      if (!A.q) A.put(quadGeo(sw, h), stuff(R.glow, LIT), M.clone().multiply(mtx(0, 0, -0.0095))); pic.push([sw, h, ATLAS.map, M.clone().multiply(mtx(0, 0, -0.0092))]);
      if (A.q) { const ky = Math.min(y1 - 0.012, y - h / 2 - 0.036); A.pillow(sw * 0.98, 0.046, 0.018, 0.2, stuff(0x141517, GLOSS), mtx(0, ky, fz - 0.006, -0.1), 16, 4); for (const e of [-1, 1]) { A.tube([[e * sw * 0.36, ky, fz - 0.012], [e * sw * 0.36, ky - 0.001, fz - 0.028]], 0.015, R.metal, { n: A.pick(4, 10, 16) }); } if (A.q > 1) for (let k = -2; k <= 2; k++) A.pillow(0.018, 0.014, 0.008, 0.4, k ? stuff(0x2a2b2e) : RED, mtx(k * 0.022, ky, fz - 0.017), 8, 4); }
      return null;
    }
    if (R.mid === "radio") {
      const w = 0.190, h = 0.058, y = T - 0.066 - bh * 0.5 - (bh > 0.05 ? 0 : 0.052), z = fz - 0.009; A.rbox(w + 0.014, h + 0.012, 0.016, 0.005, 0, y, z + 0.004, R.metal); pic.push([w, h, ATLAS.radio, mtx(0, y, z - 0.0052)]);
      if (A.q) { for (const e of [-1, 1]) A.tube([[e * (w / 2 + 0.028), y, fz - 0.002], [e * (w / 2 + 0.028), y, fz - 0.026]], 0.013, R.metal, { n: A.pick(4, 10, 16) }); if (A.q > 1) for (let k = 0; k < 3; k++) { A.box(0.13, 0.004, 0.004, 0, y - 0.052 - k * 0.015, fz + 0.001, DARK); A.box(0.012, 0.011, 0.010, -0.035 + k * 0.032, y - 0.052 - k * 0.015, fz - 0.004, R.metal); } }
      else A.box(w, h, 0.004, 0, y, z - 0.004, stuff(R.glow, LIT));
    }
    return null;
  }
  const quadGeo = (w, h) => shapeCached("cabq|" + kf([w, h]), () => new THREE.PlaneGeometry(w, h).rotateY(Math.PI));

  // ---- THE WHEEL, in its own frame: the driver looks along +z at it
  function steeringWheel(A, R, r) {
    if (typeof R.wheel === "function") { R.wheel(A, r, R, { mtx: mtx, stuff: (hex, name) => stuff(hex, KINDS_OF_STUFF[name]) }); return; }
    const kind = R.wheel, thin = kind === "wood" || kind === "thin", t = thin ? 0.0135 : 0.0175, flat = kind === "sport" ? 0.80 : 9, n = A.pick(10, 18, 28), k = A.pick(3, 5, 7), sec = [], hub = stuff(0x1a1b1d);
    for (let i = 0; i < k; i++) { const a = k === 7 ? (i < 4 ? i : i - 7) * 0.99 : i / k * Math.PI * 2; sec.push([Math.cos(a) * t, Math.sin(a) * t * (thin ? 1 : 1.10)]); }      // (the seam's own side is a narrow one)
    const pt = (a) => { const y = Math.sin(a) * r, m = -flat * r; return [Math.cos(a) * r, y < m ? m + (y - m) * 0.25 : y, 0]; }, path = []; for (let j = 0; j < n; j++) path.push(pt(j / n * Math.PI * 2));
    const seamAt = Math.floor(k / 2);      // (the inside of the rim, where the hide is sewn)
    const bend = A.bend; A.bend = A.q ? 0.0006 : bend;
    A.sweep(path, sec, (i, j) => { const a = (j + 0.5) / n * Math.PI * 2; if (R.rimTop && Math.abs(Math.sin(a)) > 0.74) return R.rimTop; return A.q > 1 && !thin && i === seamAt && R.rim.k !== PLASTIC ? R.thread : R.rim; }, { close: true, side: (j) => { const a = j / n * Math.PI * 2; return [Math.cos(a), Math.sin(a), 0]; } });
    A.bend = bend;
    // thumbs rest at ten and at two
    if (A.q > 1 && !thin) for (const e of [0.52, Math.PI - 0.52]) A.pillow(0.036, 0.050, 0.036, 0.9, R.rim, mtx(Math.cos(e) * (r - 0.004), Math.sin(e) * (r - 0.004), -0.001, 0, 0, e), 10, 6);
    const spoke = (a, w0, w1, m, th, dz) => { const c = Math.cos(a), s = Math.sin(a), e = pt(a), l = Math.hypot(e[0], e[1]) - t * 0.4; A.sweep([[c * 0.030, s * 0.030, 0.014 + (dz || 0)], [c * l * 0.55, s * l * 0.55, 0.008 + (dz || 0) * 0.5], [c * l, s * l, 0.001]], (j) => { const w = [w0, (w0 + w1) / 2, w1][j] / 2, h = (th || 0.012) / 2; return [[-w, -h], [w, -h], [w * 0.8, h], [-w * 0.8, h]]; }, m, { side: [-s, c, 0] }); };
    const button = (x, y, z, w, h, m) => A.onto([0, 0, -1], () => A.pillow(w, h, 0.008, 0.4, m, mtx(x, y, z), 8, 4)), big = kind === "four" ? 1.25 : 1;
    if (kind === "wood") {
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2.0944; spoke(a, 0.030, 0.034, R.spokes || R.metal, 0.005); if (A.q) for (let q = 0; q < 3; q++) { const d = r * (0.38 + q * 0.17), z = 0.0105 - d / r * 0.006; A.disc(0.0088, 0.0088, DARK, mtx(Math.cos(a) * d, Math.sin(a) * d, z - 0.0032, 0, Math.PI, 0), A.pick(6, 8, 12)); } }
      A.pillow(0.088, 0.088, 0.040, 0.85, hub, mtx(0, 0, 0.004)); if (A.q) A.ring(0.044, 0.003, R.metal, mtx(0, 0, -0.006, 0, Math.PI, 0));
    } else if (kind === "thin") {
      for (const a of [0, Math.PI]) spoke(a, 0.034, 0.020, R.metal, 0.010); A.pillow(0.100, 0.100, 0.045, 0.8, R.hide, mtx(0, 0, 0.004)); if (A.q) { const L = []; for (let i = 0; i <= 10; i++) { const a = Math.PI + 0.25 + i / 10 * (Math.PI - 0.5); L.push([Math.cos(a) * r * 0.70, Math.sin(a) * r * 0.70, -0.004]); } A.tube(L, 0.0042, R.metal, { n: 6 }); }
    } else {
      const m = kind === "sport" ? R.rimTop || stuff(0x1f2023, HIDE) : hub, two = kind === "two", ax = kind === "four" ? [0.14, Math.PI - 0.14, -0.72, Math.PI + 0.72] : [-0.04, Math.PI + 0.04]; for (const a of ax) spoke(a, 0.050 * big, 0.034, m, 0.016);
      if (kind === "three") spoke(-Math.PI / 2, 0.044, 0.034, R.metal, 0.010); if (kind === "sport") for (const e of [-0.20, 0.20]) spoke(-Math.PI / 2 + e, 0.020, 0.018, R.metal, 0.008); if (two) spoke(-Math.PI / 2, 0.030, 0.050, m, 0.012);
      A.onto([0, 0, -1], () => A.pillow(0.125 * big, 0.100 * big, 0.048, 0.55, R.rim.k === HIDE ? stuff(0x202124, HIDE) : hub, mtx(0, -0.004, 0.004), A.pick(6, 10, 14), A.pick(3, 4, 6)));
      if (A.q) for (const e of [1, -1]) { if (two) { A.tube([[e * 0.090 - 0.006, -0.004, -0.004], [e * 0.090 + 0.006, -0.004, -0.004]], 0.0095, R.metal, { n: 8 }); } else { A.onto([0, 0, -1], () => A.pillow(0.042, 0.030, 0.012, 0.35, stuff(0x111214, GLOSS), mtx(e * 0.094, -0.003, -0.001), 8, 4)); if (A.q > 1) for (const q of [-0.012, 0, 0.012]) button(e * 0.094 + q, -0.003, -0.008, 0.0095, 0.016, q ? stuff(0x3a3c40) : R.metal); } }
      if (A.q && kind === "sport") for (const e of [1, -1]) A.sweep([[e * 0.080, 0.020, 0.030], [e * 0.118, 0.040, 0.028], [e * 0.138, 0.085, 0.026]], [[-0.016, -0.002], [0.016, -0.002], [0.016, 0.002], [-0.016, 0.002]], R.metal, { up: [0, 0, 1], cap: R.metal });     // the paddles behind it
    }
    if (A.q) { const z = kind === "wood" || kind === "thin" ? -0.017 : -0.0215, b = R.badge; A.tube([[0, 0, z], [0, 0, z - 0.006]], 0.0165, b.tone, { n: b.sides || 14, cap: b.tone }); A.ring(0.0185, 0.0022, R.metal, mtx(0, 0, z - 0.002, 0, Math.PI, 0), A.pick(8, 12, 18)); }
  }
  /* ---- A CARD: the inside of a door, or of the wall where there is none. One surface pressed out of a sheet: a roll along the glass,
     a band, a rest for the arm, a pocket, the mesh of a loudspeaker. skin(z, y): where the metal behind it stands. */
  function cardOf(A, R, side, z0, z1, y0, y1, skin, o) {
    o = o || {}; const L = z1 - z0, H = y1 - y0, arm = 0.62 - 0.02, a0 = o.a0 == null ? 0.14 : o.a0, a1 = o.a1 == null ? 0.70 : o.a1, p0 = 0.12, p1 = 0.60, mid = R.doorMid || R.door, sm = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
    const V = A.pick([0, 0.30, 0.60, 0.64, 0.80, 1], [0, 0.06, 0.27, 0.30, 0.42, 0.53, arm, 0.625, 0.77, 0.80, 0.93, 1], [0, 0.06, 0.262, 0.292, 0.42, 0.53, arm, 0.625, 0.765, 0.775, 0.80, 0.94, 1]);
    const Uq = A.pick([0, 0.2, 0.6, 1], [0, 0.03, a0, a0 + 0.10, p1 - 0.02, a1 + 0.05, 1], [0, 0.03, a0 - 0.02, a0 + 0.09, p1 - 0.02, p1 + 0.02, a1 + 0.05, 0.97, 1]), U = Uq.filter((u, i) => !i || u > Uq[i - 1]);
    const out = (u, v) => {
      let r = 0.008 + 0.014 * sm(0.785, 0.82, v) * (1 - 0.7 * sm(0.94, 1, v)) + 0.004 * sm(0.30, 0.45, v) * (1 - sm(0.76, 0.78, v));
      const inA = sm(a0 - 0.03, a0 + 0.09, u) * (1 - sm(a1 - 0.06, a1 + 0.06, u)); if (!o.bare) r += (o.rest || 0.046) * inA * sm(0.42, 0.55, v) * (1 - sm(0.605, 0.628, v));
      const inP = sm(p0 - 0.03, p0 + 0.03, u) * (1 - sm(p1 - 0.02, p1 + 0.02, u)); if (!o.bare) r += inP * (0.030 * sm(0.03, 0.08, v) + 0.010 * sm(0.10, 0.26, v)) * (1 - sm(0.272, 0.292, v));
      return r * (1 - 0.75 * Math.max(1 - sm(0, 0.03, u), sm(0.97, 1, u)));
    };
    A.grid(U.length - 1, V.length - 1, function (i, j) { const u = U[i], v = V[j], z = z0 + L * u, y = y0 + H * v, x = Math.min(o.max || 9, skin(z, y)) - out(u, v), slot = !o.bare && Math.abs(v - 0.292) < 0.01 && u > p0 && u < p1; return [side * x, y, z, slot ? 0.35 : v < 0.05 ? 0.8 : !o.bare && v > 0.36 && v < 0.5 && u > a0 && u < a1 ? 0.72 : 1]; },
      (i, j) => { const u = (U[i] + U[i + 1]) / 2, v = (V[j] + V[j + 1]) / 2; if (v > 0.785) return R.doorTop; if (v > 0.765 && v < 0.777 && A.q > 1) return R.thread; if (v > 0.62) return mid; if (!o.bare && v > 0.50 && u > a0 && u < a1 + 0.04) return R.hide; return R.door; }, { face: [-side, 0, 0] });
    if (!A.q || o.bare) return;
    const at = (u, v) => { const z = z0 + L * u, y = y0 + H * v; return [side * (Math.min(o.max || 9, skin(z, y)) - out(u, v)), y, z]; }, turn = -side * Math.PI / 2;
    // the voice of it: a ring, a mesh
    A.onto([-side, 0, 0], () => {
    { const r = Math.min(0.074, L * 0.13), p = at(0.80, 0.235); for (let k = 0; k < 8; k++) { const c = at(0.80 + Math.cos(k * 0.785) * r / L, 0.235 + Math.sin(k * 0.785) * r / H); if (Math.abs(c[0]) < Math.abs(p[0])) p[0] = c[0]; } const mesh = stuff(0x1a1b1d, CLOTH), n = A.pick(8, 10, 16); A.round(r, () => A.grid(n, 2, (i, j) => { const a = i / n * Math.PI * 2, d = [0, r - 0.004, r + 0.005][j]; return [Math.cos(a) * d, Math.sin(a) * d, [0.001, 0.003, 0][j]]; }, (i, j) => (j ? R.metal : mesh), { wrap: true, face: [-side, 0, 0], M: mtx(p[0] - side * 0.002, p[1], p[2], 0, turn, 0) })); }
    // what opens it, in its cup; what one pulls it shut by
    { const p = at(Math.min(0.88, a1 + 0.12), 0.70); A.pillow(0.012, 0.050, 0.120, 0.4, DARK, mtx(p[0], p[1], p[2]), 8, 4); A.sweep([[p[0] - side * 0.006, p[1] + 0.004, p[2] + 0.050], [p[0] - side * 0.020, p[1] + 0.004, p[2] + 0.020], [p[0] - side * 0.018, p[1] + 0.002, p[2] - 0.045]], [[-0.009, -0.0025], [0.009, -0.0025], [0.009, 0.0025], [-0.009, 0.0025]], R.metal, { side: [0, 1, 0], cap: R.metal }); }
    if (A.q > 1) { const p = at(a1 - 0.10, 0.60), n = o.row ? 1 : 4; A.pillow(0.042, 0.010, 0.10, 0.3, stuff(0x121315, GLOSS), mtx(p[0] + side * 0.018, y0 + H * 0.612 + 0.003, p[2]), 8, 3); for (let i = 0; i < n; i++) A.pillow(0.014, 0.008, 0.018, 0.4, stuff(0x34363a), mtx(p[0] + side * (n > 1 ? (i & 1 ? 0.028 : 0.009) : 0.018), y0 + H * 0.612 + 0.009, p[2] + (n > 1 ? (i > 1 ? 0.022 : -0.014) : 0)), 8, 4); }
    });
  }
  // the inside of a real door (loftDoor hangs it on the leaf): its card, and the metal round it in the colour of the room
  function cabinDoor(D, style, more) {
    const d = D.spec, side = d.side, R = roomOf(style), A = cabinAcc({ floorY: D.y0 - 0.02, roofY: Math.max(D.y1, D.belt + 0.3), dashTopY: 9, dashFaceZ: 9, cushionY: -9, glow: null }, CBZ.isMobileDevice ? 1 : 2), dk = D.geos.dark, lim = Math.abs(D.hx) - 0.135;
    /* where the leaf's inner panel stands at (z, y): the triangle of it a line across the car meets, or the nearest it has */
    const P = dk.attributes.position, N = dk.attributes.normal, X = dk.index, tris = [], n = X ? X.count : P.count; for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((k) => { const v = X ? X.getX(i + k) : i + k; return [P.getZ(v), P.getY(v), Math.abs(P.getX(v)), N.getX(v) * side]; }); if (t[0][3] < -0.5) tris.push(t); }
    const skin = function (z, y) {
      let best = 9, bd = 1e9, bx = Math.abs(D.hx) - 0.075;
      for (const t of tris) { const [a, b, c] = t, q = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(q) > 1e-9) { const u = ((b[1] - c[1]) * (z - c[0]) + (c[0] - b[0]) * (y - c[1])) / q, v = ((c[1] - a[1]) * (z - c[0]) + (a[0] - c[0]) * (y - c[1])) / q, w = 1 - u - v; if (u > -0.01 && v > -0.01 && w > -0.01) best = Math.min(best, u * a[2] + v * b[2] + w * c[2]); } if (best === 9) for (const p of t) { const e = (p[0] - z) * (p[0] - z) + (p[1] - y) * (p[1] - y); if (e < bd) { bd = e; bx = p[2]; } } }
      return best < 9 ? best : bx;
    };
    const z0 = d.z0 + 0.026, z1 = d.z1 - 0.030;
    cardOf(A, R, side, z0, z1, D.y0 + 0.035, D.belt - 0.006, (z, y) => Math.max(lim + 0.062, skin(z, y) - 0.001), { row: d.row, rest: 0.046, a0: d.row ? 0.20 : 0.10, a1: d.row ? 0.72 : 0.62 });
    /* the leaf's own sheet: its edges black, they are what a shut line shows. Behind the card nobody sees it: there it is left out, and
       where one of its triangles runs in under the card it goes back a finger's breadth, or it would come through */
    { const NY = dk.attributes.normal, V = [], K = [], under = (z, y) => z > z0 + 0.012 && z < z1 - 0.012 && y > D.y0 + 0.047 && y < D.belt - 0.018;
      for (let i = 0; i < n; i += 3) { const v = [0, 1, 2].map((k) => (X ? X.getX(i + k) : i + k)), inw = N.getX(v[0]) * side < -0.5, u = v.map((k) => inw && under(P.getZ(k), P.getY(k))); if (u[0] && u[1] && u[2]) continue; v.forEach((k, e) => { V.push(P.getX(k) + (u[e] ? side * 0.014 : 0), P.getY(k), P.getZ(k)); K.push(N.getX(k), NY.getY(k), NY.getZ(k)); }); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(V), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(K), 3));
      if (V.length) A.put(g, (p) => (p.z < z0 - 0.004 || p.z > z1 + 0.004 || p.y < D.y0 + 0.02 ? DARK : p.y > D.belt - 0.01 ? R.doorTop : R.door)); }
    for (const g of more || []) A.put(g, DARK);
    for (let i = 0; i < A.P.length; i += 3) { A.P[i] -= D.hx; A.P[i + 2] -= d.z1; }
    return bakeCabin(A);
  }
  // the same card on a flat leaf (plateDoor, city/emergencykit.js boxDoor), in the leaf's own frame: xi is its inner face
  function plateCard(o) {
    const A = cabinAcc({ floorY: o.y0 - 0.02, roofY: o.y1 + 0.5, dashTopY: 9, dashFaceZ: 9, cushionY: -9, glow: null }, CBZ.isMobileDevice ? 1 : 2), R = roomOf(_cabinStyle);
    cardOf(A, R, o.side, o.z0, o.z1, o.y0, o.y1, () => o.xi - 0.004, { row: o.row || 0, a0: 0.12, a1: 0.64 });
    for (let i = 0; i < A.P.length; i += 3) { A.P[i] -= o.hx; A.P[i + 2] -= o.hz; }
    const m = new THREE.Mesh(bakeCabin(A), cabinMat()); m.castShadow = false; m.userData.noSeal = true; return m;
  }
  /* ---- THE PICTURES: one canvas for the whole fleet, 1024 x 512 (a phone: half as wide and high).
     Two clusters (a quiet one, and a sporting one with the rev counter in the middle), the faces of two loose dials, a map,
     the wide sheet of a car that has no dials, a radio, a call box. No brand, no clock, no number the game does not know: the
     needles are live meshes, in the car he sits in (vehicles.js seatDriver). */
  const A0 = Math.PI * 1.25, A1 = -Math.PI * 0.25;
  const ATLAS = { W: 1024, H: 512, quiet: [0, 0, 512, 163], sport: [512, 0, 512, 163], map: [0, 168, 400, 240], wide: [404, 168, 440, 275], speedo: [848, 168, 172, 172], tach: [848, 340, 172, 172], radio: [0, 412, 200, 100], box: [204, 412, 196, 100], keys: [404, 446, 440, 66],
    dials: { quiet: [{ cx: 128, cy: 84, r: 70, kind: "speed", max: 160 }, { cx: 384, cy: 84, r: 70, kind: "tach", max: 8 }], sport: [{ cx: 256, cy: 82, r: 76, kind: "tach", max: 8 }, { cx: 82, cy: 92, r: 58, kind: "speed", max: 160 }],
      wide: [{ cx: 76, cy: 84, r: 58, kind: "speed", max: 160 }], speedo: [{ cx: 86, cy: 86, r: 78, kind: "speed", max: 160 }], tach: [{ cx: 86, cy: 86, r: 78, kind: "tach", max: 8 }] } };
  let _atlasMat = null;
  function drawAtlas(ctx) {
    const at = (cell, fn) => { const r = ATLAS[cell]; ctx.save(); ctx.beginPath(); ctx.rect(r[0], r[1], r[2], r[3]); ctx.clip(); ctx.translate(r[0], r[1]); fn(r[2], r[3]); ctx.restore(); }, text = (s, x, y, px, col, w, al) => { ctx.fillStyle = col; ctx.font = (w || "bold") + " " + px + "px sans-serif"; ctx.textAlign = al || "center"; ctx.textBaseline = "middle"; ctx.fillText(s, x, y); };
    const fill = (col, x, y, w, h) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }, line = (col, w, pts) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = ctx.lineCap = "round"; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); };
    // ink: face, ring, marks, numbers, red, word
    const dial = function (d, ink, light) {
      ctx.fillStyle = ink[0]; ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r + 2, 0, 7); ctx.fill(); if (light) { const g = ctx.createRadialGradient(d.cx, d.cy, d.r * 0.2, d.cx, d.cy, d.r); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, light); ctx.fillStyle = g; ctx.fill(); }
      ctx.strokeStyle = ink[1]; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r, 0, 7); ctx.stroke();
      const n = d.kind === "speed" ? 32 : 32, big = d.kind === "speed" ? 4 : 4;
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = A0 + (A1 - A0) * t, c = Math.cos(a), s = Math.sin(a), b = i % big === 0, red = d.kind === "tach" && t * d.max >= 6.5, l = b ? 0.17 : 0.09; ctx.strokeStyle = red ? ink[4] : ink[2]; ctx.lineWidth = (b ? 3.2 : 1.4) * d.r / 70; ctx.beginPath(); ctx.moveTo(d.cx + c * d.r * (0.94 - l), d.cy - s * d.r * (0.94 - l)); ctx.lineTo(d.cx + c * d.r * 0.94, d.cy - s * d.r * 0.94); ctx.stroke();
        if (b) text(String(Math.round(t * d.max)), d.cx + c * d.r * 0.61, d.cy - s * d.r * 0.61, Math.round(d.r * (d.kind === "tach" ? 0.21 : 0.165)), red ? ink[4] : ink[3]);
      }
      if (d.kind === "tach") { ctx.strokeStyle = ink[4]; ctx.lineWidth = d.r * 0.05; ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r * 0.955, -(A0 + (A1 - A0) * (6.5 / 8)), -A1); ctx.stroke(); }
      text(d.kind === "speed" ? "MPH" : "RPM x1000", d.cx, d.cy + d.r * 0.52, Math.round(d.r * 0.14), ink[5]); ctx.fillStyle = "#101214"; ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r * 0.12, 0, 7); ctx.fill();
    };
    const streets = function (x0, y0, w, h, ground, road, wide_, green, sea) {
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip(); fill(ground, x0, y0, w, h); fill(sea, x0 - 10, y0 + h * 0.74, w * 0.5, h * 0.4); fill(green, x0 + w * 0.60, y0 + h * 0.12, w * 0.24, h * 0.22);
      for (let i = 0; i < 9; i++) { line(road, i % 3 ? 3 : wide_, [[x0 + (i / 7.5) * w, y0 - 5], [x0 + (i / 7.5) * w - w * 0.12, y0 + h + 5]]); line(road, i % 3 === 1 ? wide_ : 3, [[x0 - 5, y0 + (i / 6.5) * h], [x0 + w + 5, y0 + (i / 6.5) * h + h * 0.06]]); }
      line("#2f8fff", 7, [[x0 + w * 0.46, y0 + h * 0.86], [x0 + w * 0.51, y0 + h * 0.58], [x0 + w * 0.76, y0 + h * 0.62], [x0 + w * 0.84, y0 + h * 0.20]]); ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(x0 + w * 0.46, y0 + h * 0.80); ctx.lineTo(x0 + w * 0.435, y0 + h * 0.90); ctx.lineTo(x0 + w * 0.485, y0 + h * 0.90); ctx.fill(); ctx.restore();
    };
    fill("#030405", 0, 0, ATLAS.W, ATLAS.H);
    const cool = ["#070a0d", "#66727c", "#c9d2d9", "#e9eef2", "#ff4a3a", "#7d8a94"], warm = ["#0b0a09", "#a79b86", "#efe3c6", "#f6ecd4", "#ff4a2a", "#b7a888"];
    at("quiet", function () { fill("#040608", 0, 0, 512, 163); for (const d of ATLAS.dials.quiet) dial(d, cool, "rgba(40,96,130,0.35)"); text("D", 256, 66, 30, "#f0f4f6"); text("P  R  N", 256, 96, 11, "#6c7880"); ctx.strokeStyle = "#5c6a74"; ctx.lineWidth = 1.5; ctx.strokeRect(222, 124, 68, 9); fill("#dfe7ec", 224, 126, 44, 5); });
    at("sport", function () { fill("#050505", 0, 0, 512, 163); dial(ATLAS.dials.sport[1], cool); dial(ATLAS.dials.sport[0], ["#d9a713", "#f1e9d2", "#141210", "#141210", "#c01810", "#3a2c06"]); ctx.strokeStyle = "#6e767c"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(430, 92, 58, 0, 7); ctx.stroke(); line("#3a4249", 1.5, [[380, 92], [480, 92]]); line("#3a4249", 1.5, [[430, 42], [430, 142]]); ctx.strokeStyle = "#3a4249"; ctx.beginPath(); ctx.arc(430, 92, 30, 0, 7); ctx.stroke(); ctx.fillStyle = "#e6463a"; ctx.beginPath(); ctx.arc(441, 84, 6, 0, 7); ctx.fill(); });
    at("map", function (w, h) { streets(0, 0, w, h - 34, "#11161b", "#2b353e", 8, "#173223", "#10293c"); fill("#07090b", 0, h - 34, w, 34); for (let i = 0; i < 5; i++) { ctx.fillStyle = i === 1 ? "#2f8fff" : "#87929b"; ctx.beginPath(); ctx.arc(w * (0.14 + i * 0.18), h - 17, 7, 0, 7); ctx.fill(); } fill("rgba(8,11,14,0.86)", 12, 12, 130, 42); line("#e8edf1", 5, [[30, 44], [30, 26], [48, 26]]); line("#e8edf1", 5, [[42, 19], [50, 26], [42, 33]]); fill("#c6ced5", 64, 22, 62, 7); fill("#6d7882", 64, 36, 44, 6); });
    at("wide", function (w, h) { fill("#0e1114", 0, 0, w, h); streets(156, 0, w - 156, h - 30, "#191e23", "#38424b", 9, "#1c3d2a", "#143247"); dial(ATLAS.dials.wide[0], ["#0e1114", "#39434c", "#aab4bc", "#dfe6eb", "#ff5a48", "#7c8790"]); text("P   R   N   D", 76, 160, 13, "#8b96a0"); fill("#dfe6eb", 97, 170, 14, 3); /* the car, seen from behind, and its lane */ line("#2f8fff", 3, [[48, 238], [62, 184]]); line("#2f8fff", 3, [[104, 238], [90, 184]]); ctx.fillStyle = "#c9d0d6"; ctx.beginPath(); ctx.moveTo(58, 226); ctx.lineTo(94, 226); ctx.lineTo(91, 206); ctx.lineTo(61, 206); ctx.fill(); fill("#b2261d", 60, 215, 7, 4); fill("#b2261d", 85, 215, 7, 4); fill("#050607", 0, h - 30, w, 30); for (let i = 0; i < 7; i++) { ctx.fillStyle = ["#59c063", "#2f8fff", "#d6dce1", "#87929b", "#d99a2b", "#87929b", "#87929b"][i]; ctx.beginPath(); ctx.arc(w * (0.2 + i * 0.1), h - 15, 7.5, 0, 7); ctx.fill(); } });
    at("speedo", function () { fill("#050505", 0, 0, 172, 172); dial(ATLAS.dials.speedo[0], warm, "rgba(120,84,30,0.25)"); }); at("tach", function () { fill("#050505", 0, 0, 172, 172); dial(ATLAS.dials.tach[0], warm, "rgba(120,84,30,0.25)"); });
    at("radio", function (w, h) { fill("#121314", 0, 0, w, h); fill("#2a1d08", 14, 12, w - 28, 40); fill("#d9a24a", 14, 33, w - 28, 1.5); for (let i = 0; i <= 22; i++) fill("#e6b765", 20 + i * 7.2, i % 5 ? 28 : 22, 1.6, i % 5 ? 6 : 12); text("55  60  70  80  100  120  140  160", w / 2, 44, 9, "#f0cf90"); fill("#ff5a2a", 118, 14, 2.5, 36); for (let i = 0; i < 5; i++) { fill("#3a3d40", 18 + i * 34, 64, 28, 22); fill("#8d9296", 18 + i * 34, 64, 28, 2); } });
    at("keys", function (w, h) { fill("#0b0c0d", 0, 0, w, h); for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) { if (r === 3 && k > 3 && k < 9) { if (k === 4) fill("#4d5258", 4 + 4 * 33.4, 2 + r * 16, 5 * 33.4 - 5, 12); continue; } fill("#33373b", 4 + k * 33.4, 2 + r * 16, 28, 12); fill("#8f979e", 14 + k * 33.4, 6 + r * 16, 6, 4); } });
    at("box", function (w, h) { fill("#0a0f0c", 0, 0, w, h); for (let i = 0; i < 6; i++) { fill("#1f5a34", 10, 12 + i * 14, 28, 6); fill(i === 1 ? "#d9a24a" : "#2f8a52", 46, 12 + i * 14, 60 + ((i * 37) % 70), 6); } });
  }
  let _pics = null;
  function cabinPictures() {
    if (_pics) return _pics;
    try {
      if (typeof document !== "undefined" && document.createElement) {
        const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone"), dw = phone ? ATLAS.W / 2 : ATLAS.W, dh = phone ? ATLAS.H / 2 : ATLAS.H;
        const paint = function (ctx) { ctx.save(); if (phone) ctx.scale(0.5, 0.5); drawAtlas(ctx); ctx.restore(); };
        if (CBZ.lazyCanvasTexture) _pics = CBZ.lazyCanvasTexture(dw, dh, paint, { name: "cabin-screens" });
        else {
          const cv = document.createElement("canvas"); cv.width = dw; cv.height = dh;
          const ctx = cv.getContext && cv.getContext("2d"); if (ctx) { paint(ctx); _pics = new THREE.CanvasTexture(cv); }
          if (_pics && CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(_pics);
        }
      }
    } catch (e) { _pics = null; }
    if (!_pics) { _pics = new THREE.DataTexture(new Uint8Array([10, 26, 38, 255]), 1, 1); _pics.needsUpdate = true; }
    if (THREE.SRGBColorSpace != null) _pics.colorSpace = THREE.SRGBColorSpace;
    _pics.anisotropy = 4; _pics._shared = true; return _pics;
  }

  /* ---- WHOLE OR LIGHT ----------------------------------------------------------
     The renderer asks __cbzFar for every mesh whose geometry carries _cbzFar (vendor/three.r187.js projectObject). A whole
     piece ({ up: how many parents to the car's body }) is drawn inside CABIN_FAR, the light room ({ lite, up }) whenever
     the whole one is not. Distances are those of a lens of sixty degrees: through a scope the car is as near as it looks.
     What stands in an instanced pool is not judged here (its object sits at the origin): carinstances.js takes one or
     the other when it takes the car, by the same rule (CBZ.cabinFar.whole). */
  const CABIN_FAR = CBZ.deviceClass === "phone" ? { out: 14, in: 11 } : { out: 26, in: 22 };
  CABIN_FAR.whole = function (d2, was, cam) { if (CABIN_FAR.force != null) return CABIN_FAR.force; const e = cam && cam.projectionMatrix.elements, k = e && e[15] === 0 ? Math.max(1, e[5] / 1.7321) : 1, r = (was ? CABIN_FAR.out : CABIN_FAR.in) * k; return d2 < r * r; };
  CBZ.cabinFar = CABIN_FAR;
  self.__cbzFar = function (o, cam) {
    if (o.isInstancedMesh) return false;
    const f = o.geometry._cbzFar; let v = o; for (let i = 0; i < f.up && v.parent; i++) v = v.parent;
    const e = v.matrixWorld.elements, c = cam.matrixWorld.elements, dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14], u = v.userData;
    const near = v._cabNear = !!u._cabinBuilt && CABIN_FAR.whole(dx * dx + dy * dy + dz * dz, v._cabNear === true, cam);
    return f.lite ? near : !near;
  };
  function plainCabinOpts(o) {
    const out = { cabW: o.cabW, zR: o.zR, zF: o.zF, zTR: o.zTR, zTF: o.zTF, roofW: o.roofW, beltY: o.beltY, roofY: o.roofY, floorY: o.floorY, rows: o.rows, seatLayout: o.seatLayout || null, openRear: !!o.openRear, open: !!o.open };
    if (o.doorSpans && o.doorSpans.length) out.doorSpans = o.doorSpans.map((s) => [s[0], s[1]]); if (o.hull) out.hull = o.hull;
    return out;
  }
  /* WHERE THE SKIN STANDS round a room cut out of a lofted body: a skin has no inside, and past the end of the dash or under
     the glass one would see the tyres and the road. S its shape, sec(z) a section, spans the doors of one side.
       z ring   the wall ahead of the feet, behind the tyre and the body's own black plate under the glass: its outline from the sill up over the hood, half of it
       pan      [z, x]: how far out the floor runs, to the sill
       z0 back  the same at the back edge of the doors: [x, y] from the sill to the belt
       edge     [z, x, y]: the foot of the glass, from the back wall to the back edge of the doors
       wells    [x, y, radius, z, z]: the two wheel houses: nothing of the room stands further out than x in them
       skin     every dz from z0 on: [x, y] of the glass and the roof from the belt up, half of it
       arch     [x, y, z]: the rear wheel's house, how far in, how high, how far forward, where it stands in the room */
  function hullOf(S, sec, spans, zR) {
    const P = CBZ.carBody.P, r = (v) => Math.round(v * 1e3) / 1e3, J = (S.jamb || 0.09) - 0.012; if (!spans.length) return null;
    const z0 = Math.min.apply(null, spans.map((s) => s[0])), z1 = Math.max.apply(null, spans.map((s) => s[1])), z = Math.min(S.zCowl - 0.002, S.axles[0] - S.wheelR - (S.archGap || 0.05) - 0.012), dk = z < z1 + 0.004 ? J : 0.03, p = sec(z).pts, q = sec(z0).pts, ring = [], back = [], pan = [];
    for (let i = P.R; i <= P.RC; i++) ring.push([r(Math.max(0, p[i][0] - (i < P.R1 ? dk : 0))), r(p[i][1] - (i < P.G0 ? 0 : 0.014))]); for (let i = P.R; i <= P.G0; i++) back.push([r(q[i][0] - J), r(q[i][1] - (i < P.G0 ? 0 : 0.012))]);
    for (let i = 0; i < 5; i++) { const t = lerpN(z0, z, i / 4); pan.push([r(t), r(sec(t).pts[P.R][0] - J)]); }
    const edge = []; for (let i = 0; i < 5; i++) { const t = lerpN(zR, z0, i / 4), g = sec(t).pts[P.G0]; edge.push([r(t), r(g[0] - 0.010), r(g[1] - 0.030)]); }
    const R = S.wheelR + (S.archGap || 0.05), at = sec(S.zCowl - 0.002).pts, H = { z: r(z), ring: ring, cowl: { z: r(S.zCowl - 0.002), top: at.slice(P.RC - 4, P.RC + 1).map((g) => [r(Math.max(0, g[0])), r(g[1] - 0.014)]) }, z0: r(z0), back: back, pan: pan, edge: edge, arch: [r(S.trackHalf - S.wheelW / 2 - 0.062), r(S.wheelR + R + 0.022), r(S.axles[1] + R + 0.012)], wells: [r(S.trackHalf - S.wheelW / 2 - 0.054), S.wheelR, R, S.axles[0], S.axles[1]], skin: S.open ? null : { z0: r(zR), dz: (S.zCowl - zR) / 12, at: Array.from({ length: 13 }, (_, i) => sec(lerpN(zR, S.zCowl, i / 12)).pts.slice(P.G0, P.RC + 1).map((g) => [r(g[0]), r(g[1])])) } };
    if (!(H.arch[2] > zR + 0.08)) H.arch = null; return H;
  }
  // where the dials are and which cell shows them, from the room's own numbers alone (the needles stand on them)
  function gaugesOf(R, D) {
    const T = D.dashTopY, fz = D.dashFaceZ, list = [], dials = [];
    const add = function (cell, w, h, x, y, z, M, round) { const c = ATLAS[cell]; for (const d of ATLAS.dials[cell]) { const p = new THREE.Vector3((0.5 - d.cx / c[2]) * w, (0.5 - d.cy / c[3]) * h, -0.004); if (M) p.applyMatrix4(M); else p.add(new THREE.Vector3(x, y, z)); dials.push({ kind: d.kind, max: d.max, a0: A0, a1: A1, x: p.x, y: p.y, z: p.z, r: d.r / c[2] * w }); } list.push([w, h, c, M || mtx(x, y, z), round]); };
    if (R.gauge === "twin") { const r = Math.min(0.062, D.cabW * 0.034); for (const [cell, e] of [["speedo", 1], ["tach", -1]]) add(cell, r * 2, r * 2, D.wheelX + e * (r + 0.016), T - 0.004, fz - 0.030, null, true); return { list, dials, r, w: r * 4 + 0.032, h: r * 2, y: T - 0.004, z: fz - 0.030 }; }
    if (R.gauge === "own") { for (const [kind, dx, dy, r] of R.clocks || []) if (kind) dials.push({ kind: kind, max: kind === "speed" ? 160 : 8, a0: A0, a1: A1, x: D.wheelX + dx, y: T + dy, z: fz - 0.0495, r: r }); return { list, dials, own: true, w: 0.3, h: 0, y: T - 0.03, z: fz - 0.04 }; }
    if (R.gauge === "none") { const w = Math.min(0.36, D.cabW * 0.225), h = w * 0.62, M = mtx(0, T + 0.080 - h / 2, fz - 0.052, -0.10, 0, 0), c = ATLAS.wide; for (const d of ATLAS.dials.wide) { const p = new THREE.Vector3((0.5 - d.cx / c[2]) * w, (0.5 - d.cy / c[3]) * h, -0.0125).applyMatrix4(M); dials.push({ kind: d.kind, max: d.max, a0: A0, a1: A1, x: p.x, y: p.y, z: p.z, r: d.r / c[2] * w }); } return { list, dials, w: 0, h: 0, y: T, z: fz }; }
    const w = Math.min(0.32, D.cabW * 0.19), h = w * 0.32, y = T - h * 0.1, z = fz - 0.052; add(R.gauge === "sport" ? "sport" : "quiet", w, h, D.wheelX, y, z); return { list, dials, w, h, y, z };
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
       o.seatLayout  (optional) a city/carseats.js kind; absent: the style's kind, else read off the cabin box
       o.doorSpans [[z0,z1],...] the real doors (they bring their own cards: cabinDoor)
       o.openRear a tailgate car: no wall behind. o.open: no roof. */
  function dressCabin(root, o, opts) {
    const SEATS = CBZ.carSeats;
    if (!SEATS) return null;
    const style = (opts && opts.style) || _cabinStyle || null, R = roomOf(style);
    const Lay = SEATS.layout({ cabW: o.cabW, zR: o.zR, zF: o.zF, zTR: o.zTR, zTF: o.zTF, roofW: o.roofW, beltY: o.beltY, roofY: o.roofY, floorY: o.floorY, rows: o.rows }, o.seatLayout || (SEATS.KIND_BY_STYLE[style] || null));
    const D = Lay.drive, seats = Lay.seats, driver = seats[0], rear = seats.find((s) => s.row === 1), u = root.userData;
    const info = u.cabinInfo = {
      // legacy four (occupancy has read these for ages)
      baseY: D.beltY, peakY: D.gh, cx: D.cz, w: D.cabW,
      floorY: D.floorY, roofY: D.roofY, beltY: D.beltY,
      zRear: D.zR, zFront: D.zF, rows: Lay.rows, kind: Lay.kind, zRoofRear: D.zTR,
      cushionY: D.cushionY, seatX: D.seatX, seatZ: D.seatZ, rearSeatZ: rear ? rear.z : null,
      wheel: { x: D.wheelX, y: D.wheelY, z: D.wheelZ, r: D.wheelR, rake: RAKE },
      steerName: "cabin_steer", cluster: { dials: gaugesOf(R, D).dials },
      dashFaceZ: D.dashFaceZ, dashTopY: D.dashTopY,
      eye: { x: driver.eye.x, y: driver.eye.y, z: driver.eye.z },
      doorX: D.halfW, windowTopY: D.roofY - 0.05,
      mirror: { x: 0, y: D.roofY - 0.085, z: D.zTF - 0.010 },      // (its stalk: things hang there)
      // THE SEAT MODEL (city/carseats.js), plain JSON so a template clone carries it
      seatLayout: { kind: Lay.kind, rows: Lay.rows, seats: seats, doors: Lay.doors },
      dressed: true,
    };
    u._cabinSpec = { o: plainCabinOpts(o), style: style, key: style + "|" + JSON.stringify(plainCabinOpts(o)) };
    const lite = new THREE.Mesh(roomGeos(u._cabinSpec, 0).room, cabinMat()); lite.name = "cabin_lite"; lite.castShadow = false; lite.userData.noSeal = true; root.add(lite);
    // (a phone builds the whole of it for the cars he comes near: ensureCabin)
    u._cabinBuilt = false; if (!CBZ.isMobileDevice) hangCabin(root, roomGeos(u._cabinSpec, 2));
    return info;
  }
  const RAKE = 0.42, cabCache = new Map();          // key|fineness -> { room, wheel, refs, job }
  function cabEntry(spec, q) { const k = spec.key + "|" + q; let E = cabCache.get(k); if (!E) cabCache.set(k, E = { key: k, room: null, wheel: null, refs: 0, job: null }); return E; }
  function roomGeos(spec, q) { const E = cabEntry(spec, q); if (E.job) { E.job.finish(); E.job = null; } if (!E.room) { const it = cabinSteps(E, spec, q); while (!it.next().done) {} } return E; }
  // the whole room on a body: two meshes, the shapes everybody's
  function hangCabin(root, E) {
    const D = root.userData.cabinInfo.wheel, mesh = (g, m, name) => { const o = new THREE.Mesh(g, m); o.castShadow = false; o.userData.noSeal = true; if (name) o.name = name; return o; };
    root.add(mesh(E.room, cabinMat(), "cabin_room"));
    const steer = new THREE.Group(), spin = new THREE.Group(); steer.name = "cabin_steer"; steer.position.set(D.x, D.y, D.z); steer.rotation.x = D.rake; spin.name = "cabin_steer_spin"; spin.add(mesh(E.wheel, cabinMat())); steer.add(spin); root.add(steer);
    E.refs++; root.userData._cabinBuilt = true;
  }
  // (a piece at a time: ahead, for the car he walks up to. It was 20 to 60 ms in the frame he got in)
  function* cabinSteps(E, spec, q) {
    const o = spec.o, R = roomOf(spec.style), SEATS = CBZ.carSeats, Lay = SEATS.layout(o, o.seatLayout || (SEATS.KIND_BY_STYLE[spec.style] || null)), D = Lay.drive;
    const { cabW, halfW, zR, zF, cl, cz, beltY, roofY, gh, zTR, zTF, roofW, floorY, wallH, wheelX, wheelY, wheelZ, wheelR, cushionY } = D, T = D.dashTopY, fz = D.dashFaceZ, seats = Lay.seats, driver = seats[0], front = seats.filter((s) => s.row === 0), roofed = !o.open;
    const fd = (o.doorSpans || []).reduce((m, d) => (!m || d[1] > m[1] ? d : m), null), two = !fd || o.doorSpans.length < 2, bpW = two ? 0.028 : 0.05, bpZ = fd ? fd[0] - bpW - 0.004 : (zTR + zTF) / 2;
    // (it stands behind the front door. Two doors: a slim one at the shut line, or none where the roof ends before it)
    const bPost = !o.open && !R.spine && (Lay.rows > 1 || !two) && bpZ - bpW > zTR ? bpZ : null, G = gaugesOf(R, D), f = { floorY: floorY, roofY: roofY, dashTopY: T, dashFaceZ: fz, cushionY: cushionY, glow: [[G.w ? wheelX : 0, G.y + 0.02, G.z - 0.05, 0.62], [0, T - 0.06, fz - 0.06, 0.50]] }, A = cabinAcc(f, q), pic = G.list.slice(); let behindZ = -99, behindY = -99;      // (what stands under the shelf)
    // THE SKIN RULE: the loft glass leans inboard and the windscreen curves, so every piece stays inside
    // |x| <= cabW/2 - 0.05 below the belt and roofW/2 - 0.04 at the roof, or it pokes out through the body.
    A.box(cabW - 0.10, 0.06, cl, 0, floorY - 0.03, cz, R.carpet);
    if (q && R.carpet.k !== DECK) seats.forEach(function (s) { const z1 = s.row === 0 ? zF - 0.12 : s.z + 0.60, z0 = s.z + 0.14, w = Math.min(0.44, s.w * 0.88); if (z1 - z0 > 0.12) { A.onto([0, 1, 0], () => A.box(w, 0.016, z1 - z0, s.x, floorY + 0.009, (z0 + z1) / 2, R.carpet)); if (q > 1) for (const e of [1, -1]) A.grid(1, 1, (i, j) => [s.x + e * (w / 2 - i * 0.008), floorY + 0.0185, j ? z1 - 0.005 : z0 + 0.005], R.thread, { face: [0, 1, 0] }); } });
    const spans = (o.doorSpans || []).slice().sort((a, b) => a[0] - b[0]);
    if (!q) for (const s of [1, -1]) A.grid(1, 2, (i, j) => [s * (halfW - 0.055), [floorY, lerpN(floorY, beltY, 0.76), beltY - 0.012][j], i ? zF - 0.02 : zR + 0.02, [0.8, 1, 1][j]], (i, j) => (j ? R.doorTop : R.door), { face: [-s, 0, 0] });
    else for (const s of [1, -1]) {
      const segs = []; let z = zR + 0.02; for (const d of spans) { if (d[0] - z > 0.04) segs.push([z, d[0]]); z = Math.max(z, d[1]); } if (zF - 0.02 - z > 0.04) segs.push([z, zF - 0.02]);
      /* (where the wheel's house comes into the room the wall stands before it, up to its top: a ledge to lay an arm on. The tyre
         goes before the hip: a seat wider than the room between the wheels disappears into the wall) */
      for (const g of segs) {
        const ar = o.hull && o.hull.arch, xw = halfW - 0.055, xa = ar && g[0] < ar[2] - 0.04 ? Math.min(xw, ar[0] + 0.040, Math.max(ar[0], ...seats.filter((t) => t.side === s && t.z + 0.27 > g[0] && t.z - 0.38 < g[1]).map((t) => Math.abs(t.x) + t.w / 2 + 0.012))) : xw, in_ = xa < xw - 0.015, zf = in_ ? (g[1] - ar[2] < 0.3 ? 9 : ar[2]) : 0, yt = beltY - 0.012;
        cardOf(A, R, s, g[0], g[1], floorY, yt, in_ ? (z, y) => (y < ar[1] ? lerpN(xw, xa, Math.max(0, Math.min(1, (zf - z) / 0.04))) : xw) : () => xw, { bare: g[1] - g[0] < 0.5, rest: in_ ? 0.010 : 0.046, a0: 0.12, a1: 0.7, row: 1 });
        if (o.hull && g[0] < o.hull.z0) { const E = o.hull.edge; A.grid(1, E.length - 1, (i, j) => { const e = E[j]; return [s * (i ? Math.max(xw - 0.024, e[1]) : xw - 0.024), i ? Math.min(yt - 0.004, e[2]) : yt, Math.max(g[0], Math.min(g[1], e[0])), i ? 0.6 : 1]; }, R.doorTop, { face: [0, 1, 0] }); }      // from the top of it out to the skin
      }
      if (q) for (const d of spans) A.box(0.060, 0.010, d[1] - d[0] - 0.05, s * (halfW - 0.085), floorY + 0.008, (d[0] + d[1]) / 2, R.metal);       // the sill one steps over
      // the post a door shuts on, and its rubber: without it daylight stood in the gap
      for (const d of spans) for (const e of [-1, 1]) { const H = o.hull, z = (e < 0 ? d[0] : d[1]) + e * 0.010, a = z - 0.046, b = H ? Math.min(z + 0.046, H.z) : z + 0.046, y0 = H && H.arch && a < H.arch[2] && halfW - 0.080 > H.arch[0] ? Math.max(floorY, H.arch[1]) : floorY; if (z > zR + 0.05 && z < zF - 0.05 && b - a > 0.01 && beltY - y0 > 0.02) A.box(0.012, beltY - y0 + 0.01, b - a, s * (halfW - 0.080), (beltY + y0) / 2, (a + b) / 2, R.doorTop); }      // (a door cut round a wheel: no post stands in the wheel's house)
    }
    const fwH = Math.max(0.12, T - 0.05 - floorY); A.box(cabW - 0.12, fwH, 0.07, 0, floorY + fwH / 2, zF - 0.05, R.carpet);
    if (o.hull) {      // the room ends where the skin stands: floor out to the sill, a wall before the wheel, one behind the door
      const H = o.hull, xi = cabW / 2 - 0.06, ring = H.cowl.z > H.z + 0.01 ? H.ring.map((p) => [p[0], Math.min(p[1], T - 0.03)]) : H.ring, half = ring.concat(ring.slice(0, -1).reverse().map((p) => [-p[0], p[1]])), foot = [[H.ring[0][0], floorY - 0.02]], L = foot.concat(half, [[-H.ring[0][0], floorY - 0.02]]), ym = lerpN(floorY, beltY, 0.6);
      A.grid(L.length - 1, 1, (i, j) => (j ? [L[i][0], L[i][1], H.z, 0.7] : [L[i][0] * 0.4, i && i < L.length - 1 ? ym : floorY - 0.02, H.z, 0.9]), R.carpet, { face: [0, 0, -1] }); A.grid(1, 1, (i, j) => [(i * 2 - 1) * L[0][0] * 0.4, j ? ym : floorY - 0.02, H.z], R.carpet, { face: [0, 0, -1] });
      for (const s of [1, -1]) { A.grid(1, H.pan.length - 1, (i, j) => [s * (i ? Math.max(xi + 0.01, H.pan[j][1]) : xi), floorY - 0.003, H.pan[j][0], i ? 0.6 : 0.9], R.carpet, { face: [0, 1, 0] }); A.grid(1, H.back.length, (i, j) => { const b = H.back[Math.max(0, j - 1)]; return [s * (i ? Math.max(b[0], xi) : xi), j ? b[1] : floorY - 0.02, H.z0 - 0.004, 0.7]; }, R.door, { face: [0, 0, 1] }); }
      // from the dash to the foot of the glass (which can lie far before the wall: the wall ends under it)
      const top = H.cowl.top, zc = H.cowl.z, xe = top[0][0] - 0.01, yAt = (x) => { for (let i = 1; i < top.length; i++) if (x >= top[i][0]) { const a = top[i], b = top[i - 1], t = (x - a[0]) / Math.max(1e-4, b[0] - a[0]); return lerpN(a[1], b[1], Math.min(1, t)); } return top[top.length - 1][1]; }, nx = A.pick(4, 8, 14);
      if (zc > zF) A.grid(nx, 1, (i, j) => { const u = i / nx * 2 - 1, x = u * (j ? xe : (cabW - 0.12) / 2); return j ? [x, yAt(Math.abs(x)) - 0.002, zc, 0.55] : [x, T - 0.016 - 0.010 * u * u, zF - 0.013, 0.9]; }, R.top, { face: [0, 1, 0] });
    }
    // a tailgate car's room runs on to the tail (carbody.js cutLid's box is its cargo floor): no wall across it, or the open gate looks at a bulkhead
    if (!o.openRear) A.box(cabW - 0.12, wallH, 0.025, 0, floorY + wallH / 2, zR + 0.0275, R.carpet);
    yield;
    // ---- THE ROOF from inside: a cloth that falls away to its rails, and what hangs on it
    if (roofed) {
      const hx = R.spine ? R.spine / 2 : roofW / 2 - 0.045, z0 = zTR + 0.01, z1 = zTF - 0.01, nx = A.pick(4, 6, 10); A.grid(nx, A.pick(1, 3, 5), (i, j) => { const u = i / nx * 2 - 1, v = j / A.pick(1, 3, 5), e = Math.pow(Math.abs(u), 4); return [u * hx, roofY - 0.016 - 0.036 * e - 0.012 * Math.pow(Math.abs(v * 2 - 1), 4), lerpN(z0, z1, v)]; }, R.head, { face: [0, -1, 0] });
      for (const s of [1, -1]) {
        const xb = s * (halfW - 0.095), xt = s * (roofW / 2 - 0.066), bp = bPost, post = [[-0.045, -0.016], [0.045, -0.016], [0.036, 0.014], [-0.036, 0.014]];
        A.sweep([[xb, beltY - 0.03, zR + 0.075], [(xb + xt) / 2 + s * 0.012, beltY + gh * 0.5, (zR + zTR) / 2 + 0.05], [xt, roofY - 0.06, zTR + 0.05]], post, R.head, { side: [0, 0, 1], cap: null });
        if (bp != null) A.sweep([[xb, beltY - 0.04, bp], [(xb + xt) / 2 + s * 0.010, beltY + gh * 0.5, bp], [xt, roofY - 0.05, bp]], [[-bpW, -0.014], [bpW, -0.014], [bpW - 0.010, 0.012], [0.010 - bpW, 0.012]], R.head, { side: [0, 0, 1] });
        if (R.spine) continue;
        // a sun visor folded up, its mirror's edge, its hinge
        A.pillow(roofW * 0.33, 0.020, 0.160, 0.28, R.head, mtx(s * roofW * 0.235, roofY - 0.056, zTF - 0.07, -0.12), A.pick(6, 12, 18), A.pick(2, 4, 4)); if (q > 1) { A.tube([[s * roofW * 0.07, roofY - 0.050, zTF - 0.004], [s * roofW * 0.40, roofY - 0.056, zTF - 0.004]], 0.0045, RUBBER, { n: 5 }); }
        if (q) for (const st of seats) if (st.side === s && !st.isDriver && st.row < 2 && st.z - 0.06 > zTR) { const x = s * (roofW / 2 - 0.085), y = roofY - 0.062; A.tube([[x + s * 0.012, y + 0.010, st.z - 0.04], [x, y - 0.014, st.z - 0.015], [x, y - 0.016, st.z + 0.075], [x + s * 0.012, y + 0.010, st.z + 0.10]], 0.0085, stuff(0x2a2b2e), { n: 6 }); }
      }
      // the mirror, the lamps over it
      A.pillow(0.235, 0.066, 0.032, 0.42, stuff(0x141517, GLOSS), mtx(0, roofY - 0.100, zTF - 0.028, 0.10), A.pick(8, 14, 20), A.pick(3, 4, 6)); if (q) { A.disc(0.108, 0.026, stuff(0x9aa6b2, METAL), mtx(0, roofY - 0.1005, zTF - 0.0455, -0.10, Math.PI, 0), 16, 4); A.tube([[0, roofY - 0.090, zTF - 0.015], [0, roofY - 0.040, zTF + 0.008]], 0.010, RUBBER, { n: 6 }); }
      if (q) { A.pillow(0.150, 0.026, 0.115, 0.3, stuff(0x3a3b3e), mtx(0, roofY - 0.034, zTF - 0.17), 14, 4); for (const e of [-0.038, 0.038]) A.pillow(0.040, 0.008, 0.052, 0.4, stuff(0xf4e6c8, STRIP), mtx(e, roofY - 0.047, zTF - 0.17), 8, 3); if (Lay.rows > 1) A.pillow(0.10, 0.010, 0.060, 0.4, stuff(0xf4e6c8, STRIP), mtx(0, roofY - 0.028, seats[seats.length - 1].z + 0.12), 10, 3); }
    }
    yield;
    // ---- THE CHAIRS, and the belts across them (who sits behind sits on the plainer cut of the same shape)
    const B1 = q > 1 ? Object.assign(Object.create(A), { q: 1, pick: (a, b) => b }) : A;
    const backOf = function (s) { const want = Math.max(0.30, Math.min(0.66, beltY + gh * 0.06 - s.cushionY)) * (s.row === 0 ? 1 : 0.92), crown = R.chair === "shell" ? s.cushionY + 0.02 : 0, room = (s.roofY - 0.05) - s.cushionY - 0.21; return Math.max(0.24, crown ? Math.min(want, room / 1.10) : Math.min(want, room / Math.cos(RECL), R.short || 9)); }, done = {}, lap = q ? R.belt : null, behind = (s) => (o.openRear ? 1 : s.z - 0.22 - zR - 0.045);
    for (const s of seats) {
      const RR = s.row && R.rearVinyl ? Object.assign({}, R, { hide: R.rearVinyl, insert: R.rearVinyl, fill: "plain" }) : s.row && R.chair === "shell" ? Object.assign({}, R, { chair: "sport" }) : R;
      if (s.bench) { if (!done[s.row]) { done[s.row] = true; bench(s.row ? B1 : A, seats.filter((t) => t.row === s.row), RR, backOf, behind(s)); yield; } } else { chair(s.row ? B1 : A, s, RR, { bh: backOf(s), room: behind(s) }); if (q) yield; }
      if (s.side && roofed && !R.spine && !R.harness) {
        const e = s.side, bx = s.x - e * s.w * 0.52, cy = s.cushionY;
        if (q && s.row === 0) {      // it hangs down the post, as it does when nobody sits there (no post: out of the wall at his shoulder)
          const on = bPost != null && Math.abs(bPost - (s.z - 0.31)) < 0.34, k = on ? 0.56 : 0.05, z = on ? bPost + 0.058 : s.z - 0.31, lx = lerpN(halfW - 0.095, roofW / 2 - 0.066, k) - (on ? 0.012 : 0.03), ly = beltY + gh * k;
          A.strap([[e * lx, ly, z], [e * (halfW - 0.118), beltY - 0.02, z - 0.004], [e * (halfW - 0.135), cy + 0.02, z - 0.02]], 0.044, R.belt, { side: [0, 0, 1] });
          if (lap) { A.pillow(0.022, 0.052, 0.050, 0.5, stuff(0x1b1c1e), mtx(e * lx, ly, z), 8, 4); A.pillow(0.012, 0.050, 0.048, 0.5, R.metal, mtx(e * (halfW - 0.124), beltY - 0.10, z - 0.006), 8, 4); }
        }
        if (lap) { A.pillow(0.030, 0.075, 0.022, 0.35, stuff(0x1b1c1e), mtx(bx, cy + 0.010, s.z - 0.13, 0.15, 0, e * 0.10), 8, 4); A.box(0.018, 0.010, 0.012, bx, cy + 0.050, s.z - 0.127, RED); }
      }
    }
    /* BEHIND THE LAST ROW a shelf with two loudspeakers in it (a saloon), a cover over the load (a tailgate), a floor (R.shelf).
       It begins where the backs end at its height, rolls over there, and if no bench closes it below a wall goes down to the floor. */
    {
      const s = seats[seats.length - 1], bh = backOf(s), l = leanOf(behind(s), bh), sy = R.shelf != null ? cushionY + R.shelf : beltY - 0.045, up = Math.min(bh, Math.max(0, sy - s.cushionY)), ze = zR + 0.04, zs = s.z - 0.222 - up * Math.tan(-l.r) - 0.105 * l.k / Math.cos(l.r) - 0.022, d = zs - ze, xs = cabW / 2 - 0.064;
      if (d > 0.10 && !o.openRear) { behindZ = zs - 0.02; behindY = sy - 0.02; }
      if (d > 0.10) {
        const L = [[sy, ze], [sy + 0.006, (ze + zs) / 2], [sy + 0.002, zs - 0.020], [sy - 0.006, zs - 0.004], [sy - 0.020, zs]]; if (s.bench || o.openRear) L.push([sy - 0.075, zs - 0.004]); else L.push([floorY - 0.01, zs]);
        A.grid(2, L.length - 1, (i, j) => [(i - 1) * xs, L[j][0], L[j][1], j > 4 ? 0.6 : 1], (i, j) => (j < 4 ? (o.openRear ? R.carpet : R.doorTop) : R.low), { face: [0, 1, 1] });
        if (q && !o.openRear && R.shelf == null) for (const e of [1, -1]) { const M = mtx(e * cabW * 0.26, sy + 0.009, (ze + zs) / 2, -Math.PI / 2, 0, 0), r = Math.min(0.075, d * 0.34); A.ring(r, 0.005, R.metal, M); A.disc(r, r, stuff(0x1a1b1d, CLOTH), M); }
      }
    }
    yield;
    // ---- THE FRONT of the room
    const F = { dashTopY: T, fz: fz, zF: zF, dW: cabW - 0.12, bandH: R.line ? 0.030 : R.bandH || 0.052, floorY: floorY, wheelX: wheelX, cabW: cabW, driver: driver }, benchFront = front.length === 3;
    A.onto([0, 0.3, -1], () => dashBoard(A, R, F));
    if (R.gauge === "twin") for (const e of [1, -1]) { const x = wheelX + e * (G.r + 0.016), w = G.r * 2 + 0.030; pod(A, x, G.y, w, w, fz + 0.07, fz - 0.056, G.z + 0.002, R.top, 2); if (q) A.ring(G.r + 0.004, 0.004, R.metal, mtx(x, G.y, G.z - 0.003, 0, Math.PI, 0), A.pick(8, 16, 26)); }
    else if (G.own) { if (!q) for (const c of R.clocks || []) { A.ring(c[3] * 1.06, c[3] * 0.10, R.metal, mtx(wheelX + c[1], T + c[2], fz - 0.012, 0, Math.PI, 0)); A.disc(c[3], c[3], R.face || DARK, mtx(wheelX + c[1], T + c[2], fz - 0.014, 0, Math.PI, 0)); } }
    else if (R.gauge !== "none") { pod(A, wheelX, G.y + 0.003, G.w + 0.062, G.h + 0.052, fz + 0.10, G.z - 0.030, G.z + 0.003, R.top, R.gauge === "sport" ? 2.6 : 3.2, R.lip); }
    if (!q) { for (const g of G.list) A.put(quadGeo(g[0] * 0.8, g[1] * 0.8), stuff(R.glow, LIT), mtx(0, 0, -0.004).premultiply(g[3])); }
    const by = T - 0.066 - F.bandH / 2, vz = fz - 0.004;
    if (q && R.vent !== "none") { const n = R.vent === "round" ? 0.036 : 0; for (const s of [1, -1]) vent(A, R, R.vent, s * (cabW / 2 - 0.145), by, vz + 0.006, n || 0.115); if (R.vent !== "round") for (const s of [1, -1]) vent(A, R, R.vent, s * (R.vent === "box" ? 0.070 : 0.085), R.mid === "stack" ? T - 0.036 : by, R.mid === "stack" ? fz - 0.001 : vz, R.vent === "box" ? 0.115 : 0.13); else for (const x of R.gauge === "sport" ? [-0.09, 0, 0.09] : [-0.055, 0.055]) vent(A, R, "round", x, R.mid === "radio" ? T - 0.022 : by, vz - (R.mid === "radio" ? 0.002 : 0), R.mid === "radio" ? 0.024 : 0.033); }
    if (R.line && q) for (const s of [1, -1]) for (let k = 0; k < A.pick(0, 3, 6); k++) A.box(0.003, 0.018, 0.012, s * (0.24 + k * (cabW * 0.5 - 0.36) / 5), T - 0.064, fz + 0.012, RUBBER);
    A.onto([0, 0, -1], () => dashMiddle(A, R, F, pic));
    if (!benchFront) { F.conW = Math.max(0.15, Math.min(0.25, Math.abs(front[0].x - front[front.length - 1].x) - front[0].w - 0.02)); F.conTop = cushionY + (R.conTop || (R.own ? 0.07 : R.con === "bridge" ? 0.10 : 0.075)); console_(A, R, F); }
    else {
      if (q) { const x = wheelX - 0.05, y = wheelY - 0.03, z = wheelZ + 0.10; A.tube([[x, y, z], [x - 0.09, y - 0.02, z - 0.04], [x - 0.155, y - 0.045, z - 0.075]], 0.006, R.metal, { n: 6 }); A.pillow(0.024, 0.024, 0.045, 0.7, R.rim, mtx(x - 0.165, y - 0.049, z - 0.080, 0.4), 8, 5); }        // a bench cab shifts on the column
      if (R.mid !== "tablet") {      // what hangs under the middle of the dash: the heat, a shelf
        const y = T - 0.075 - F.bandH - (R.mid === "stack" ? 0.150 : 0.045), zz = fz + 0.010; A.sweep([[0, y, zz + 0.012], [0, y - 0.018, zz - 0.012], [0, y - 0.085, zz - 0.010], [0, y - 0.115, zz + 0.030], [0, y - 0.150, zz + 0.090]], [[-0.150, -0.10], [-0.150, -0.012], [-0.138, 0], [0.138, 0], [0.150, -0.012], [0.150, -0.10]], R.top, { side: [-1, 0, 0], cap: R.top });
        if (q) for (const e of [-0.085, 0, 0.085]) { A.tube([[e, y - 0.052, zz - 0.010], [e, y - 0.052, zz - 0.030]], 0.0165, stuff(0x1c1d1f), { n: A.pick(4, 8, 14) }); A.ring(0.021, 0.0022, R.metal, mtx(e, y - 0.052, zz - 0.013, 0, Math.PI, 0)); }
      }
    }
    if (R.cage && Lay.rows > 1) {      // between who drives and who is driven: a frame, bars, a sheet of steel below
      const z = seats[0].z - 0.40, xb = halfW - 0.13, xt = roofW / 2 - 0.10, y0 = cushionY + 0.24, y1 = roofY - 0.075, ym = lerpN(y0, y1, 0.36), xm = lerpN(xb, xt, 0.36), bar = stuff(0x202225, GLOSS);
      A.box(xb * 2, ym - y0, 0.012, 0, (y0 + ym) / 2, z, stuff(0x2a2c2f)); for (const [y, x] of [[ym, xm], [y1, xt]]) A.tube([[-x, y, z], [x, y, z]], 0.011, bar); for (const s of [1, -1]) A.tube([[s * xm, ym, z], [s * xt, y1, z]], 0.011, bar); const n = A.pick(6, 9, 13); for (let k = 1; k < n; k++) { const t = k / n * 2 - 1; A.tube([[t * xm, ym, z], [t * xt, y1, z]], 0.0045, bar, { n: 4, cap: null }); }
    }
    if (R.duty) {      // who drives for a living has a computer: its screen before the dash, a board of keys under it, on an arm as thick as a wrist out of the console
      const w = 0.21, h = 0.107, yaw = -0.35, M = mtx(-0.02, T - 0.040, fz - 0.080, -0.18, yaw, 0), K = mtx(-0.025, T - 0.122, fz - 0.122, 0.10, yaw, 0), arm = stuff(0x232427);
      A.pillow(w + 0.02, h + 0.02, 0.022, 0.18, stuff(0x17181a), M, A.pick(8, 14, 18), A.pick(3, 4, 5)); pic.push([w, h, ATLAS.box, M.clone().multiply(mtx(0, 0, -0.0125))]);
      if (q) {
        A.pillow(w + 0.02, 0.016, 0.105, 0.2, stuff(0x1d1e20), K, 14, 4); pic.push([0.200, 0.084, ATLAS.keys, K.clone().multiply(mtx(0, 0.0092, 0, Math.PI / 2, 0, 0))]);
        A.tube([[-0.005, cushionY + 0.02, fz - 0.045], [-0.008, T - 0.175, fz - 0.052]], 0.019, arm, { n: A.pick(5, 8, 12) }); A.pillow(0.050, 0.050, 0.050, 0.9, arm, mtx(-0.008, T - 0.170, fz - 0.054), 10, 6); A.tube([[-0.008, T - 0.170, fz - 0.054], [-0.022, T - 0.128, fz - 0.100]], 0.014, arm, { n: 8 }); A.tube([[-0.010, T - 0.160, fz - 0.050], [-0.018, T - 0.050, fz - 0.062]], 0.012, arm, { n: 8 });
      }
    }
    yield;
    // ---- COLUMN, stalks, pedals
    const colF = mtx(wheelX, wheelY, wheelZ, RAKE, 0, 0), col = (x, y, z, rx, ry, rz) => colF.clone().multiply(mtx(x, y, z, rx, ry, rz));
    A.pillow(0.088, 0.088, 0.24, 0.35, RUBBER, col(0, -0.004, 0.15), A.pick(6, 10, 16), A.pick(3, 4, 6));
    if (q) for (const s of [1, -1]) { A.tube([[s * 0.035, -0.004, 0.062], [s * 0.095, 0.006, 0.058], [s * 0.145, 0.018, 0.050]], 0.0062, RUBBER, { M: colF, n: 6 }); A.pillow(0.030, 0.016, 0.014, 0.6, stuff(0x2b2c2f), col(s * 0.148, 0.019, 0.050, 0, 0, s * 0.2), 8, 4); }
    if (q) { const pz = zF - 0.11, ped = (x, y, w, h) => { A.rbox(w, h, 0.014, 0.005, wheelX + x, floorY + y, pz, R.metal, 0.30); if (q > 1) for (let k = -1; k <= 1; k++) A.box(w - 0.010, 0.006, 0.004, wheelX + x, floorY + y + k * h * 0.27, pz - 0.008 - k * h * 0.08, RUBBER, 0.30); A.tube([[wheelX + x, floorY + y + h * 0.4, pz + 0.012], [wheelX + x, floorY + y + 0.15, pz + 0.035]], 0.007, RUBBER, { n: 5 }); }; ped(-0.055, 0.125, 0.074, 0.058); ped(0.055 * -1 - 0.10, 0.105, 0.046, 0.125); if (R.con === "manual") ped(0.055, 0.125, 0.056, 0.058); A.rbox(0.062, 0.15, 0.020, 0.008, wheelX + 0.15, floorY + 0.085, pz + 0.01, RUBBER, 0.45); }
    if (!q) { A.base = colF; steeringWheel(A, R, wheelR); A.base = null; }      // (the light room's wheel is a part of it, and stands straight)
    yield;
    // (a wide dash on a narrow nose, a chair between the wheels: what would stand out of the car lies flat against it)
    if (o.hull) {
      const w = o.hull.wells, K = o.hull.skin, p = A.P;
      const wide = (L, y) => { if (y < L[0][1] - 0.012) return 9; for (let k = 1; k < L.length; k++) if (y <= L[k][1]) return lerpN(L[k - 1][0], L[k][0], Math.max(0, (y - L[k - 1][1]) / Math.max(1e-4, L[k][1] - L[k - 1][1]))); return 9; };
      const high = (L, x) => { for (let k = 1; k < L.length; k++) if (x >= L[k][0]) return lerpN(L[k][1], L[k - 1][1], Math.min(1, (x - L[k][0]) / Math.max(1e-4, L[k - 1][0] - L[k][0]))); return 9; };
      for (let i = 0; i < p.length; i += 3) {
        const x = Math.abs(p[i]), y = p[i + 1], z = p[i + 2]; let m = x;
        if (x > w[0]) for (const a of [w[3], w[4]]) { const e = Math.max(0, y - w[1] - 0.09), r = w[2] + 0.13; if ((z - a) * (z - a) + e * e < r * r) m = Math.min(m, w[0]); }      // (a hand's width more than the arch: a long triangle would cut across it)
        const t = K ? (z - K.z0) / K.dz : -1;
        if (t > 0 && t < 12 && x > 0.3) { const k = Math.floor(t), a = wide(K.at[k], y), b = wide(K.at[k + 1], y), e = lerpN(a, b, t - k) - 0.014; if (a < 9 && b < 9 && e < m && e > m - 0.15) m = e;
          const h = lerpN(high(K.at[k], m), high(K.at[k + 1], m), t - k) - 0.003; if (y > h && y < h + 0.08) p[i + 1] = h; }
        if (m < x) p[i] = p[i] < 0 ? -m : m;
      }
    }
    dropUnseen(A, { x: halfW, y0: beltY, y1: roofY, z0: zR, z1: zF, dash: fz + 0.05, dashY: T - 0.05, back: behindZ, backY: behindY }); if (q) for (const g of pic) A.picture(g[0], g[1], g[2], g[3], g[4]);
    const room = bakeCabin(A); room._cbzFar = q ? { up: 1 } : { up: 1, lite: true }; yield;
    if (q) {
      const W = cabinAcc({ floorY: -0.7, roofY: 0.55, dashTopY: 9, dashFaceZ: 9, cushionY: -9, glow: [[0, 0.10, 0.12, 0.40]] }, q); W.bend *= 0.45; steeringWheel(W, R, wheelR); E.wheel = bakeCabin(W); E.wheel._cbzFar = { up: 3 };
    }
    E.room = room;
  }

  // ---- WHO HAS THE WHOLE OF IT. A desk: every body, once for its kind. A phone: the cars near him, and gives it back.
  const _mobCabins = [];
  function disposeCabinVis(vis) {
    const u = vis && vis.userData; if (!u || !u._cabinBuilt) return;
    for (const n of ["cabin_room", "cabin_steer"]) { const ch = vis.getObjectByName(n); if (ch && ch.parent) ch.parent.remove(ch); }
    u._cabinBuilt = false; const E = u._cabinSpec && cabCache.get(u._cabinSpec.key + "|1"); if (E && --E.refs <= 0) { E.refs = 0; E.idle = CBZ.now || 0; }
  }
  // (the shapes of a kind go when no car near him has worn them for a while: the next one of the kind is likely round the corner)
  function sweepRooms() { const now = CBZ.now || 0; cabCache.forEach(function (E, k) { if (!/\|1$/.test(k) || E.refs || E.job || !E.room || now - (E.idle || 0) < 12) return; for (const g of [E.room, E.wheel]) if (g) { try { g.dispose(); } catch (e) {} } cabCache.delete(k); }); }
  const visOf = (c) => (c.isObject3D ? c : c._playerCarVisual || (c.group && c.group.userData && c.group.userData.carVisual));
  // soon: it may take some frames. true: it stands, or will
  function ensureCabin(carOrVis, soon) {
    if (!carOrVis) return false;
    const vis = visOf(carOrVis), u = vis && vis.userData; if (!u) return false; if (u._cabinBuilt) return true; const spec = u._cabinSpec; if (!spec || !spec.o) return false;
    const q = CBZ.isMobileDevice ? 1 : 2, E = cabEntry(spec, q); if (E.job && E.job.done) E.job = null;
    if (!E.room && soon && CBZ.inPieces) {
      if (!E.job) E.job = CBZ.inPieces((function* () { yield* cabinSteps(E, spec, q); E.job = null; yield; if (CBZ.shaderQueue || CBZ.uploadSteps) { const g = new THREE.Group(); g.userData = { cabinInfo: u.cabinInfo, _cabinSpec: spec }; hangCabin(g, E); E.refs--; if (CBZ.shaderQueue) { CBZ.shaderQueue(g, {}); yield; } if (CBZ.uploadSteps) yield* CBZ.uploadSteps(g, { bytes: 1e6 }); } })(), { name: "a car's cabin" });
      return true;
    }
    if (E.job && soon) return true;
    hangCabin(vis, roomGeos(spec, q));
    if (CBZ.isMobileDevice && !_mobCabins.some((m) => m.vis === vis)) _mobCabins.push({ car: carOrVis.isObject3D ? null : carOrVis, vis: vis });
    return true;
  }
  CBZ.ensureCabin = ensureCabin;
  if (CBZ.onUpdate && CBZ.isMobileDevice) {
    const NEAR = CABIN_FAR.out + 5, GONE = NEAR + 12; let sweepT = 0, soonT = 0; const near = [];
    CBZ.onUpdate(42.5, function (dt) {
      const P = CBZ.player;
      if (P && P.driving && P._vehicle) ensureCabin(P._vehicle);
      if (active) ensureCabin(active);
      /* A CAR HAS ITS WHOLE CABIN BEFORE HE CAN TELL IT FROM THE LIGHT ONE: whatever comes within NEAR, the nearest first, a kind at
         a time. And the sound of the engine of the one he walks up to, which is laid down pulse by pulse: made in the frame he took
         the wheel it was 183 to 311 ms (looks/shopw). */
      if ((soonT -= dt || 0.016) <= 0 && P && P.pos) {
        soonT = 0.25; near.length = 0; const cp = CBZ.camera ? CBZ.camera.position : P.pos;
        for (const c of CBZ.cityCars || []) { if (!c || !c.pos || c.dead || c._deferred || !c.group || c.boat) continue; const d = Math.min((c.pos.x - P.pos.x) ** 2 + (c.pos.z - P.pos.z) ** 2, (c.pos.x - cp.x) ** 2 + (c.pos.z - cp.z) ** 2); if (d < NEAR * NEAR) { c._cabD = d; near.push(c); } }
        near.sort((a, b) => a._cabD - b._cabD); let made = 0; for (const c of near) { const v = visOf(c); if (!v || v.userData._cabinBuilt) continue; ensureCabin(c, true); if (!v.userData._cabinBuilt && ++made > 1) break; }
        const c = near[0]; if (c && c._cabD < 49 && !P.driving && !P.dead && !P._aircraft && CBZ.carAudio && CBZ.carAudio.soon && CBZ.carVoice) CBZ.carAudio.soon(CBZ.carVoice(c));
      }
      if ((sweepT += dt || 0.016) < 0.75) return; sweepT = 0;
      const px = P && P.pos ? P.pos.x : 0, pz = P && P.pos ? P.pos.z : 0, cam = CBZ.camera && CBZ.camera.position, cur = P && P.driving && P._vehicle ? P._vehicle : active;
      for (let i = _mobCabins.length - 1; i >= 0; i--) {
        const it = _mobCabins[i], c = it.car, v = it.vis; if (v && v.parent && c && c === cur) continue; const p = v && v.parent && ((c && c.pos) || v.parent.position);
        if (!p || Math.hypot(px - p.x, pz - p.z) > GONE && (!cam || Math.hypot(cam.x - p.x, cam.z - p.z) > GONE)) { disposeCabinVis(v); _mobCabins.splice(i, 1); }
      }
      sweepRooms();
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
    // the Maratona (city/carmaratona.js): a long nose, two chairs, one line from the roof to a tail cut off flat
    maratona:    { L: 4.46, W: 1.74, FO: 0.92, WB: 2.50, R: 0.335, WW: 0.205, gap: 0.032, yB: 0.140, nL: 0.075, tL: 0.110,
                   cowl: -0.85, rf: -1.33, rr: -1.99, deck: -3.16, yN: 0.468, yC: 0.832, yD: 0.795, yT: 0.735, roof: 1.190, bgR: -2.90, cwD: 0.050,
                   tum: 0.70, rcN: 0.05, rcT: 0.05, bulge: 0.0, tuck: 0.0, doors: 1, sgR: -2.10, rows: 1,
                   hoodC: 0.040, roofC: 0.075, winF: 0.30, winR: 0.55, eTN: 0.0, eTT: 0.0, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: "boot", ant: false, fuel: false, seats: "coupe2" },
    // the Meridian (city/carmeridian.js): open above two chairs; its hoop, the glass behind it and the panel before it are its own
    meridian:    { L: 4.86, W: 2.00, FO: 0.95, WB: 2.90, R: 0.365, WW: 0.285, gap: 0.028, yB: 0.130, nL: 0.050, tL: 0.145,
                   cowl: -1.10, rf: -1.72, rr: -3.44, deck: -3.38, bgR: -2.48, yN: 0.625, yC: 0.905, yD: 0.925, yT: 0.865, roof: 1.285, cwD: 0.050,
                   tum: 0.76, rcN: 0.05, rcT: 0.05, bulge: 0.0, tuck: 0.0, doors: 1, sgR: -3.42, rows: 1,
                   hoodC: 0.045, deckC: 0.040, roofC: 0.030, winF: 0.34, winR: 0.3, eTN: 0.0, eTT: 0.0, roll: 0.0, hoodBow: 0.0,
                   fp: 0, cl: 0.0, lid: "boot", ant: false, fuel: false, seats: "coupe2" },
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
    couronne: 0x2f6fae, artiglio: 0xd8341a, halcyon: 0x4a0f1c, maratona: 0xa3141a, meridian: 0x0f3d2c,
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
    const len = d.z1 - d.z0, more = [];
    /* OUTSIDE HANDLE, lying on the skin (tilted to the panel's lean): a dark
       recess plate flush with the door and a body-colour pull bar standing
       proud of it with rounded-off ends, so it reads as a handle with a
       shadow behind it, not a black tab. */
    const H = D.handle, tilt = (H.tilt || 0) * side;
    const onSkin = (g, out) => { g.rotateZ(tilt); g.translate(H.x + side * out, H.y, H.z); return g; };
    const hero = CBZ.carHero && CBZ.carHero[_loftStyle], ownPull = !!(hero && hero.handles);          // (it brings its own)
    if (!ownPull) more.push(onSkin(new THREE.BoxGeometry(0.006, 0.046, 0.19), 0.002));            // recess
    const bar = new THREE.CylinderGeometry(0.0125, 0.0125, 0.16, 8, 1).toNonIndexed();
    bar.rotateX(Math.PI / 2); bar.scale(0.9, 1, 1);
    const paintGeos = ownPull ? [D.geos.paint] : [D.geos.paint, onSkin(bar, 0.014)];
    const mk = (geos, mat) => {
      const list = geos.filter(Boolean);
      if (!list.length) return null;
      const geo = concatGeos(list);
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
    const card = new THREE.Mesh(cabinDoor(D, _loftStyle, more), dark); card.castShadow = false; card.userData.noSeal = true; g.add(card);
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
    if (B.lid && CBZ.isMobileDevice && B.lid.geos && B.lid.geos.dark && !B.lid.geos.dark.attributes.color) { const g = B.lid.geos.dark; g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.17), 3)); }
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
      floorY: S.floorY, rows: b.rows, doorSpans: spans, seatLayout: b.seats || undefined, hull: hullOf(S, B.section, spans, cabRear),
      doors: S.doors.map((d) => ({ id: d.id, side: d.side, row: d.row, z0: d.z0, z1: d.z1 })),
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
    const own = CBZ.carHero && CBZ.carHero[style], rimStyle = (own && (own.rim || (own.wheel && own.wheel.name))) || (CBZ.carParts ? CBZ.carParts.rimStyleFor(style) : "sport5");
    const calMat = own && own.caliper ? sharedMat("caliper-" + own.caliper.toString(16), own.caliper, { emissive: 0x1a1408, ei: 0.35 }) : /ferrari|enzo|aventador|veyron|porsche|muscle|saetta|massiv|vortice|kestrel|aurore/.test(style)
      ? sharedMat("caliper-red", 0xc23030, { emissive: 0x2a0808, ei: 0.4 })
      : sharedMat("caliper-dk", 0x3a3f45);
    const rf = ({ ferrari: 0.72, enzo: 0.72, aventador: 0.73, veyron: 0.73, porsche: 0.73, muscle: 0.68, lowrider: 0.60,
      hatch: 0.66, suv: 0.65, pickup: 0.61, "tesla-x": 0.68, "tesla-y": 0.68, interceptor: 0.62, pursuit: 0.64, cybertruck: 0.62, kanzler: 0.70, vista: 0.70, vortice: 0.75, aurore: 0.74, kestrel: 0.70, saetta: 0.74, lido: 0.64, obelisk: 0.71, massiv: 0.66,
      spinnaker: 0.70, schwinge: 0.61, menhir: 0.71, couronne: 0.755, artiglio: 0.76, halcyon: 0.62, maratona: 0.63, meridian: 0.745 })[style] || 0.67;
    if (CBZ.carAtelier && !S.flat) CBZ.carAtelier.polish(root, S, B.section);      // (the loft weighs its corners by triangles, and long panels mirror that as pleats)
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
      sport: /^(porsche|ferrari|enzo|aventador|veyron|saetta|vortice|aurore|kestrel|couronne|artiglio|meridian)$/.test(style),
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
    const spans = S.doors.filter((d) => d.side > 0).map((d) => [d.z0, d.z1]);
    dressCabin(root, {
      cabW: midCab.xG0 * 2, zR: holdFront + 0.04, zF: zCowl - 0.02,
      zTR: holdFront + 0.06, zTF: zRoofF, roofW: (midCab.xG0 * S.tumble - 0.05) * 2,
      beltY: midCab.yEdge, roofY: yRoof - roofC - 0.03,
      floorY: S.floorY, rows: 1, seatLayout: "van3",
      doorSpans: spans, hull: hullOf(S, B.section, spans, holdFront),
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
    addBody, loftDoor, dressCabin, hullOf, ensureCabin, addMirrors, makeWheel, placeWheels, loftCtx,
    BODY: BODY,
    // curved solids for the non-loft bodies (semi, motorcycle, CIT truck)
    shape: SHAPE,
    // and their doors, with the cab they shut (the tractor, the armoured truck, the tanker)
    plateDoor: plateDoor, plateCard: plateCard, cabTub: cabTub,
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
