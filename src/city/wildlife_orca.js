/* ============================================================
   city/wildlife_orca.js — THE ORCA: markings, the pod, and the blow.

   WHAT THIS FILE IS NOT: a fourth marine AI loop. That is the specific sin
   wildlife_shark.js's header exists to prevent, and by the time this file was
   written the sea already had three owners doing the work properly:

     systems/predator.js      the ONE stalking FSM (predatorHunt/predatorSeize/
                              predatorPack/predatorStagger) — medium-agnostic.
     city/creature_combat.js  the ONE animal-vs-animal strike driver, and the
                              tonic roll-over pose (CBZ.creatureTonicRoll).
     city/marine_predation.js the predation GRAPH — who preys on whom, who MOBS
                              whom, how many it takes (CBZ.marinePodNeeded),
                              the flank ram, and the roll-over finisher.
     city/wildlife_shark.js   the ONE water mover (a._shark.opts.move), which
                              swims through CBZ.waterField and honours the
                              shoreline-clearance law.

   So the megalodon takedown the owner asked for is NOT re-implemented here.
   It is CONSUMED: §7 asks marine_predation what the numbers say and contributes
   the two things that file cannot know — what an orca LOOKS like doing it, and
   a degrade path if that file is ever flagged off or absent. Everything this
   file owns is orca-specific and exists nowhere else:

     §1  THE MODEL. A re-registration of `id:"orca"` (CBZ.defineSpecies is
         last-write-wins, wildlife_species.js:43-51), which takes ownership of
         the animal from city/wildlife/aquatic.js with ZERO edits to that file.
         The old build was a hull with two painted rectangles on it. An orca is
         defined by its MARKINGS and by a dorsal fin that is different on a bull
         and a cow, and neither of those existed.
     §2  THE INDIVIDUAL. Sex, dorsal shape and marking variation, from
         CBZ.hash01 on the spawn point — order-independent, so tomorrow's
         species cannot resize yesterday's pod.
     §3  THE SURFACE READ. A tall black blade, a WHITE SPOUT, and a
         black-and-white body under the water. The most recognisable thing on a
         sea surface, and it draws independently of the body's LOD.
     §4  THE POD. Formation travel, a matriarch, and a calf glued into its
         mother's slipstream. marine_predation owns pod TACTICS (bearings, the
         ram); nobody owned pod TRAVEL, which is what you actually watch.
     §5  THE SURFACE ACTS. The blow, the spy-hop, the breach, the tail-lob and
         porpoising — every one of them visible from a boat, and none of them
         possible for a shark.
     §6  THE GRAB-AND-DRAG. From the owner's photographs: an orca that takes
         something does not bite and let go like a shark. It HOLDS, drags it
         under, thrashes it, and surfaces with it still in its mouth. That is
         predatorSeize's "drag" style plus a depth track this file drives.
     §7  THE MEGALODON TAKEDOWN — the threshold, and a forward sim of the
         fight's own numbers so "one loses, three grind, enough win" is a
         measurement rather than a claim.
     §7b THE MOB — the same fight, driven from here, for every page that does
         not load marine_predation.js. It stands down completely when that file
         IS loaded; see the note in §7 about the eight-orca measurement that
         made this necessary.

   ORCAS ARE NOT SHARKS AND MUST NOT READ LIKE ONE. A shark is a lone stalker
   that commits. A pod is a hunting party that INVESTIGATES: it circles a boat
   and looks at it, it spy-hops to get an eye above water, it coordinates, and
   it breaks off DELIBERATELY rather than losing interest. §6's commit gate is
   the whole of that difference in one expression — an orca will look at you all
   day and only very rarely decide you are food.

   THE SEAM. This file capture-and-wraps CBZ.sharkBrain, the same pattern
   marine_predation.js uses on it one tag later (so the chain that actually
   runs is marine -> orca -> shark, which is the right priority order: a fight
   already in progress outranks pod travel, which outranks the shark's lone
   player hunt). Orcas never fall through to the shark's brain with dt > 0,
   which is deliberate: that is what stops a second, shark-shaped dorsal proxy
   being drawn on top of this file's own.

   ALLOCATION-FREE PER FRAME, distance-gated hard (a pod 8 km away costs two
   Math.hypot calls), and nothing in the world build or the model touches
   Math.random — CBZ.hash01 on the spawn point does every per-individual draw.

   FLAGS (one-line reverts, all default on):
     CBZ.CONFIG.ORCA_V1       the model. off -> aquatic.js's original build.
     CBZ.CONFIG.ORCA_POD      the pod. SHARED WITH marine_predation.js, which
                              declares the same switch for its tactical layer,
                              so one revert takes the whole pod concept out.
     CBZ.CONFIG.ORCA_SURFACE  the fin/spout/silhouette proxy.
     CBZ.CONFIG.ORCA_ACTS     spy-hop, breach, tail-lob, porpoising, the blow.
     CBZ.CONFIG.ORCA_DRAG     the grab-and-drag (off -> an ordinary seize).
     CBZ.CONFIG.ORCA_HUNT     the investigate/commit brain.

   PUBLIC API
     CBZ.orcaBrain(a, dt, P)             the tick (installed on CBZ.sharkBrain,
                                         and self-driven from the 47.2 pass on
                                         any host that has no wildlife.js)
     CBZ.orcaIdentity(a)                 {sex, bull, cow, calf, dorsalSpan, ...}
     CBZ.orcaSurfaceRead(a)              what is above the water, in metres
     CBZ.orcaPodRead(a)                  formation, station, matriarch, calf
     CBZ.orcaTakedown(orca, quarry, n)   {needed, have, verdict, seconds,
                                         killed, casualties, survivors} — the
                                         fight's own numbers run forward
     CBZ.orcaUseLegacyModel(on)          put aquatic.js's original orca back
                                         (the before/after A/B seam)
     CBZ.orcaStage(a, act, arg)          force a sex or an act (staging only)
     CBZ.orcaFinDrop(a)                  tear the surface proxy down
     CBZ.orcaAudit()                     counters (no gameplay reads it)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const T = window.THREE;
  if (!T) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  if (CFG.ORCA_V1 == null) CFG.ORCA_V1 = true;
  if (CFG.ORCA_POD == null) CFG.ORCA_POD = true;
  if (CFG.ORCA_SURFACE == null) CFG.ORCA_SURFACE = true;
  if (CFG.ORCA_ACTS == null) CFG.ORCA_ACTS = true;
  if (CFG.ORCA_DRAG == null) CFG.ORCA_DRAG = true;
  if (CFG.ORCA_HUNT == null) CFG.ORCA_HUNT = true;
  /* ?orca=off — the whole block, from the URL, so the before/after tool (and
     anyone debugging) can revert this file without editing a line. Read at
     LOAD, before the species registration, because a build is baked at
     registration and cannot be flipped later (see CBZ.orcaUseLegacyModel).
     ORCA_POD is shared with city/marine_predation.js's tactical layer on
     purpose: "orca=off" means no orca concept anywhere, not half of one. */
  try {
    if (typeof location !== "undefined" && location.search &&
        /(^|[?&])orca=off(&|$)/.test(location.search)) {
      CFG.ORCA_V1 = false; CFG.ORCA_POD = false; CFG.ORCA_SURFACE = false;
      CFG.ORCA_ACTS = false; CFG.ORCA_DRAG = false; CFG.ORCA_HUNT = false;
    }
  } catch (e) {}

  function MODEL() { return CFG.ORCA_V1 !== false; }
  function POD() { return CFG.ORCA_POD !== false; }
  function SURF() { return CFG.ORCA_SURFACE !== false; }
  function ACTS() { return CFG.ORCA_ACTS !== false; }
  function DRAG() { return CFG.ORCA_DRAG !== false; }
  function HUNT() { return CFG.ORCA_HUNT !== false; }
  /* MARINE_SIT_DEEPER — owner, 2026-08-25: "orcas and sharks are just slightly
     too high up in the water, it's not bad but this out-of-water bit should go
     under water and dive more naturally." Declared in city/wildlife_tame.js
     (the aquatic-ride owner) and read here so the ridden body and the wild pod
     answer to ONE switch: ?cfg_MARINE_SIT_DEEPER=0 restores every number this
     file used to ride at. Deliberately does NOT touch the breach, the spy-hop
     or the tail lob — those are the acts that are SUPPOSED to leave the water,
     and their heights were staged against the owner's reference photographs. */
  if (CFG.MARINE_SIT_DEEPER == null) CFG.MARINE_SIT_DEEPER = true;
  function SITLOW() { return CFG.MARINE_SIT_DEEPER !== false; }

  let FRAME = 0;              // the late pass's own clock; nothing else reads it
  const AUDIT = {
    blows: 0, spyhops: 0, breaches: 0, tailLobs: 0, porpoises: 0,
    grabs: 0, drags: 0, breakoffs: 0, commits: 0, formations: 0, calves: 0,
    rams: 0, rolls: 0, kills: 0,
  };

  // ---- tiny maths (module scope: nothing below allocates per frame) --------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sample(arr, t) {
    if (!arr.length) return 0;
    if (arr.length === 1) return arr[0];
    const f = clamp(t, 0, 1) * (arr.length - 1);
    const i = Math.min(arr.length - 2, Math.floor(f));
    return lerp(arr[i], arr[i + 1], f - i);
  }
  function shortest(a) {
    while (a > Math.PI) a -= 6.283185307;
    while (a < -Math.PI) a += 6.283185307;
    return a;
  }
  function h01(x, z, salt) {
    if (typeof CBZ.hash01 === "function") { try { return CBZ.hash01(x, z, salt | 0); } catch (e) {} }
    let h = (Math.imul((x * 8192) | 0, 2654435761) ^ Math.imul((z * 8192) | 0, 2246822519) ^ ((salt | 0) * 374761393)) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function clock() {
    const t = (typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.001;
    return t % 3600;
  }
  function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function cross3(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  // ============================================================
  //  §1. THE ORCA'S BODY is city/wildlife/aquatic.js's (CBZ.marineOrca): one
  //  skinned mesh, cow and bull variants on one skeleton, markings cut into
  //  the skin. This file reads its measurements to place the acts, the
  //  spout and the surface proxy, and picks the variant per individual (§2).
  // ============================================================
  const OB = CBZ.marineOrca || null;
  const OD = OB ? OB.dims() : {
    x1: 3.25, x0: -2.915, y: 1.05, top: 0.726, len: 6.61, blowX: 2.05, blowY: 1.67,
    dorsalX: 0.32, backY: 1.77, cowSpan: 0.92, bullSpan: 1.43, planBeam: 2.99,
  };
  const HX0 = OD.x0, HX1 = OD.x1, HY = OD.y, HLEN = HX1 - HX0;
  const DORSAL_X = OD.dorsalX, DORSAL_Y = OD.backY;
  const BLOW_X = OD.blowX, BLOW_Y = OD.blowY;
  // the two blades' heights over the back (what §2 and the proxy size by)
  const BULL_DORSAL = { span: OD.bullSpan }, COW_DORSAL = { span: OD.cowSpan };
  void HLEN;
  function build(ctx) {
    if (OB) return OB.build("cow");
    return LEGACY_SPECIES && LEGACY_SPECIES.build ? LEGACY_SPECIES.build(ctx) : new T.Group();
  }
  /* THE RE-REGISTRATION. CBZ.defineSpecies is last-write-wins and this file
     loads after city/wildlife/aquatic.js, so re-declaring id:"orca" adds the
     pod, the acts and the sexes to the same body. 6.6 model units at scale
     0.95 is a 6.3 m cow; a bull (the top fifth of the size draw, see
     identify) is ~7.5 m. The bite interval is k*sqrt(scale) in predator.js,
     so the fight's numbers do not move with the model. */
  const LEGACY_SPECIES = (CBZ.WILDLIFE_SPECIES && CBZ.WILDLIFE_SPECIES.orca) || null;
  const ORCA_SPECIES = {
    id: "orca", name: "Orca", biome: "water", rarity: "rare",
    hp: 620, fur: "Orca Hide", furValue: 520, meat: "Whale Meat", meatValue: 44,
    herd: [3, 8], packs: 3, spd: 3.4, danger: 0.5, bite: 33, aquatic: true,
    scale: 0.95, color: 0x0a0c10, clearance: 110, swimDepth: 2.4,
    build: build,
    /* the swimming ceiling, measured off THIS body (see surfCeil). Read by
       wildlife_shark.js's depth(), which is the depth track whenever
       marine_predation steers an orca through the shark's water mover. */
    surfCeil: function (a, draft) { return surfCeil(a, draft); },
  };
  if (MODEL() && typeof CBZ.defineSpecies === "function") CBZ.defineSpecies(ORCA_SPECIES);

  /* Put aquatic.js's own registration back (or this one): both build the
     same body; the aquatic one has no pod or sexes. Kept for A/B tools. */
  CBZ.orcaUseLegacyModel = function (on) {
    if (typeof CBZ.defineSpecies !== "function") return false;
    const want = on ? LEGACY_SPECIES : ORCA_SPECIES;
    if (!want) return false;
    CBZ.defineSpecies(want);
    return CBZ.WILDLIFE_SPECIES.orca === want;
  };
  CBZ.orcaLegacySpecies = LEGACY_SPECIES;

  // ============================================================
  //  §2. THE INDIVIDUAL. Sex, dorsal shape, and how big this one is, drawn
  //  from CBZ.hash01 ON THE SPAWN POINT — order-independent, so adding a
  //  species tomorrow cannot re-sex the pod that spawned today, and the same
  //  world seed grows the same pod forever. No Math.random anywhere near it.
  //
  //  A pod is a matriline: one big bull, several cows, and calves. The draw is
  //  weighted to that, not to a coin flip, because a sea full of bulls is
  //  exactly as wrong as a sea full of cows.
  // ============================================================
  // The spawn point is the seed for every per-individual draw in this file, so
  // it is resolved ONCE and cached on the actor: podScan asks it for every
  // packmate every sweep, and a fresh {x,z} per ask would be an allocation per
  // orca per orca per second.
  function homeOf(a) {
    const h = a.home;
    if (h && isFinite(h.x)) return h;
    if (a._orcaHome) return a._orcaHome;
    const p = a.pos || (a.group && a.group.position);
    return (a._orcaHome = p ? { x: p.x, z: p.z } : { x: 0, z: 0 });
  }
  function sizeOf(a) {
    if (typeof CBZ.wildlifeSize === "function") {
      try { const s = +CBZ.wildlifeSize(a); if (s > 0 && isFinite(s)) return s; } catch (e) {}
    }
    const s = +(a && a._sizeMul);
    if (s > 0 && isFinite(s)) return s;
    return 1;
  }
  function scaleOf(a) {
    if (typeof CBZ.wildlifeScale === "function") {
      try { const s = +CBZ.wildlifeScale(a); if (s > 0 && isFinite(s)) return s; } catch (e) {}
    }
    const g = a && a.group;
    if (g && g.scale && g.scale.x > 0) return g.scale.x;
    return ((a && a.species && a.species.scale) || 1) * sizeOf(a);
  }

  // THE SIZE DRAW DECIDES THE SEX (see identify). Shared with podScan's
  // look-ahead so a packmate that has not ticked yet answers the same way.
  const CALF_K = 0.80, BULL_K = 1.12;
  function identify(a, s) {
    const h = homeOf(a);
    const r = h01(h.x, h.z, 0x0C4A);
    const k = sizeOf(a);
    // A RUNT IS A CALF. wildlife_traits already draws a per-individual size
    // multiplier off the same spawn point, so "which of these is the baby" is
    // a question the world has ALREADY answered — reading its answer instead of
    // drawing a second one is what keeps the calf small in every other system
    // (hp, speed, clearance, ragdoll mass) as well as in this one.
    s.calf = k < CALF_K;
    /* A BULL IS A BIG ONE. The sex used to be a coin weighted 26/74 and blind
       to size, so the pod's bull was as often its smallest adult as its
       biggest (measured: a 1.11-scale bull beside a 2.02-scale cow). Orcas
       are strongly dimorphic — bulls run 7-8 m against a cow's 5.5-7 — so
       the sex is READ OFF the size draw the world already made: the top of
       the triangular draw (about a fifth of adults) are bulls. `r` is kept
       only so every other per-animal hash below stays where it was. */
    s.bull = !s.calf && k >= BULL_K;
    s.cow = !s.calf && !s.bull;
    void r;
    s.sex = s.bull ? "bull" : (s.calf ? "calf" : "cow");
    s.dorsalSpan = (s.bull ? BULL_DORSAL.span : COW_DORSAL.span) * (s.calf ? 0.72 : 1);
    // marking variation: a real pod is told apart by saddle shape. One
    // deterministic draw scales the saddle mesh a few percent per animal.
    s.markVar = 0.92 + h01(h.x, h.z, 0x0C4B) * 0.16;
    s.breathT = 6 + h01(h.x, h.z, 0x0C4C) * 34;   // spread the pod's breaths out
    s.idleT = 8 + h01(h.x, h.z, 0x0C4D) * 26;
    return s;
  }

  // Pick the right dorsal on this individual's model, ONCE. Both were built.
  function applyIdentity(a, s) {
    const g = a.group;
    if (!g || s.applied) return;
    s.applied = true;
    // a bull wears the bull's blade, paddles and flukes; cows and calves the cow's
    if (OB) OB.retemplate(g, s.bull ? "bull" : "cow");
    if (s.calf) AUDIT.calves++;
  }

  // ============================================================
  //  §3. THE SURFACE READ. "A tall black blade of a dorsal fin, and a white
  //  spout." Four objects in the animal's PARENT (never inside its group, so
  //  the body's LOD cannot take them with it):
  //
  //    1. THE BLADE   — the individual's OWN dorsal shape, bull or cow, in
  //                     black with a paler trailing margin, standing on the
  //                     animal's real back and cut per-pixel by the real swell
  //                     (the sea is opaque and depth-writes, so how much blade
  //                     shows is decided by the animal's live depth — the same
  //                     law wildlife_shark.js established).
  //    2. THE SPOUT   — the thing no shark has. A white column fired from the
  //                     blowhole when the animal vents, rising and spreading
  //                     over ~1.6 s. Visible from far outside the radius at
  //                     which the body draws, which is the point of it.
  //    3. THE BODY    — an orca seen THROUGH the water from a deck. Drawn from
  //                     a plan-view texture that carries the WHITE PATCHES, so
  //                     it is far more legible than a shark's flat grey smudge.
  //    4. THE SHADOW  — the darker mass under it, offset away from the sun by
  //                     depth. The double read is what sells depth from a boat.
  //
  //  Reverts with ORCA_SURFACE=false, which leaves the animal drawing nothing
  //  above the water at all (its authored dorsal still shows when the body is
  //  on screen — that lane is wildlife.js's LOD, not this file's).
  // ============================================================
  let proxAssets = null;
  const SHADOW_DEPTH = 11, SHADOW_ALPHA = 0.36;
  // Can the sea be seen into? world/water_spec.js's SEA_TRANSLUCENT. When it
  // can, items 3 and 4 above (the painted body and its painted shadow) stand
  // down in favour of the real animal — see the note in makeProxy().
  function seaClear() { return !!(CBZ.seaTranslucentOn && CBZ.seaTranslucentOn()); }

  function tintBlade(geo, spanH) {
    // a dorsal goes thin and translucent along its trailing margin and picks
    // up sky at the apex. Vertex colours, computed from the built outline, so
    // there is no texture and no second material.
    const pos = geo.getAttribute("position");
    if (!pos) return geo;
    const col = new Float32Array(pos.count * 3);
    let minX = 1e9, maxX = -1e9;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); if (x < minX) minX = x; if (x > maxX) maxX = x; }
    const span = Math.max(0.001, maxX - minX);
    for (let i = 0; i < pos.count; i++) {
      const hgt = clamp(pos.getY(i) / Math.max(0.001, spanH), 0, 1);
      const chord = clamp((pos.getX(i) - minX) / span, 0, 1);
      let k = 0.62 + 0.46 * hgt;
      k *= 1 + 0.55 * Math.pow(1 - chord, 2.2);        // pale trailing margin
      k *= 0.94 + 0.12 * h01(i, 0, 0x0C55);            // deterministic mottle
      col[i * 3] = k; col[i * 3 + 1] = k * 1.01; col[i * 3 + 2] = k * 1.05;
    }
    geo.setAttribute("color", new T.BufferAttribute(col, 3));
    return geo;
  }

  /* THE PLAN VIEW. What an orca looks like from a boat deck: a black torpedo
     with two broad ROUND paddles, a wide notched fluke, and — the whole reason
     this is not the shark's texture — the white eye patches and the grey
     saddle, which are still visible through a metre or two of water and are
     what let you name the animal from the rail. Drawn twice: once as an alpha
     mask (the shadow) and once in colour (the body). */
  function drawOrcaPlan(ctx, W, H, k, colour) {
    const cx = W * 0.5, cy = H * 0.5, L = W * 0.92 * k, hw = H * 0.44 * k;
    const X = function (f) { return cx + f * L * 0.5; };
    const Y = function (f) { return cy + f * hw; };
    ctx.fillStyle = colour ? "#0a0c10" : "#ffffff";
    ctx.beginPath();
    ctx.moveTo(X(1.00), Y(0));
    ctx.bezierCurveTo(X(0.94), Y(0.16), X(0.80), Y(0.26), X(0.56), Y(0.30));
    ctx.lineTo(X(0.40), Y(0.30));
    // pectoral: a BROAD ROUNDED PADDLE, not a shark's swept blade
    ctx.bezierCurveTo(X(0.36), Y(0.62), X(0.24), Y(0.94), X(0.06), Y(0.96));
    ctx.bezierCurveTo(X(0.10), Y(0.62), X(0.20), Y(0.40), X(0.22), Y(0.31));
    ctx.bezierCurveTo(X(0.02), Y(0.30), X(-0.34), Y(0.26), X(-0.56), Y(0.15));
    ctx.lineTo(X(-0.72), Y(0.07));
    // flukes: wide, horizontal, swept, notched at the midline
    ctx.lineTo(X(-0.80), Y(0.30));
    ctx.quadraticCurveTo(X(-0.96), Y(0.78), X(-1.00), Y(0.96));
    ctx.quadraticCurveTo(X(-0.84), Y(0.44), X(-0.78), Y(0.04));
    ctx.quadraticCurveTo(X(-0.84), Y(-0.44), X(-1.00), Y(-0.96));
    ctx.quadraticCurveTo(X(-0.96), Y(-0.78), X(-0.80), Y(-0.30));
    ctx.lineTo(X(-0.72), Y(-0.07));
    ctx.lineTo(X(-0.56), Y(-0.15));
    ctx.bezierCurveTo(X(-0.34), Y(-0.26), X(0.02), Y(-0.30), X(0.22), Y(-0.31));
    ctx.bezierCurveTo(X(0.20), Y(-0.40), X(0.10), Y(-0.62), X(0.06), Y(-0.96));
    ctx.bezierCurveTo(X(0.24), Y(-0.94), X(0.36), Y(-0.62), X(0.40), Y(-0.30));
    ctx.lineTo(X(0.56), Y(-0.30));
    ctx.bezierCurveTo(X(0.80), Y(-0.26), X(0.94), Y(-0.16), X(1.00), Y(0));
    ctx.closePath();
    ctx.fill();
    if (!colour) return;
    // THE MARKINGS, from above. Eye patches first (they sit on the head, one
    // per flank, angled back) then the saddle behind the dorsal sliver.
    ctx.fillStyle = "#f4f7f5";
    [1, -1].forEach(function (s2) {
      ctx.save();
      ctx.translate(X(0.60), Y(s2 * 0.19));
      ctx.rotate(s2 * -0.30);
      ctx.beginPath(); ctx.ellipse(0, 0, L * 0.075, hw * 0.085, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    ctx.fillStyle = "#93a0a8";
    ctx.beginPath();
    ctx.ellipse(X(-0.06), cy, L * 0.10, hw * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
    // the dorsal from directly overhead is a sliver of almost nothing
    ctx.fillStyle = "#05070a";
    ctx.beginPath();
    ctx.ellipse(X(0.04), cy, L * 0.055, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function makePlanTexture(colour) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const ctx = c.getContext("2d");
    if (!colour) {
      for (let i = 5; i >= 1; i--) { ctx.globalAlpha = 0.13; drawOrcaPlan(ctx, 256, 128, 1 + i * 0.030, false); }
      ctx.globalAlpha = 1;
    }
    drawOrcaPlan(ctx, 256, 128, 1, colour);
    return c;
  }
  function makeSpoutTexture() {
    const S = 96;
    const c = document.createElement("canvas");
    c.width = S; c.height = S * 2;
    const ctx = c.getContext("2d");
    // a bushy column: dense and narrow at the base, spreading and fraying at
    // the top, which is what an orca's blow actually looks like against a sky
    for (let i = 0; i < 42; i++) {
      const t = h01(i, 0, 0x0C61);
      const y = S * 2 * (0.06 + t * 0.92);
      const spread = 0.10 + 0.42 * t;
      const x = S * 0.5 + (h01(i, 1, 0x0C62) - 0.5) * S * spread * 2;
      const r = S * (0.16 - 0.09 * t) * (0.5 + h01(i, 2, 0x0C63));
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(2, r));
      const al = (0.34 - 0.26 * t).toFixed(3);
      g.addColorStop(0, "rgba(255,255,255," + al + ")");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, Math.max(2, r), 0, Math.PI * 2); ctx.fill();
    }
    return c;
  }
  function makeWakeTexture() {
    const W = 192, H = 96;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const apex = [W - 6, H * 0.5];
    for (let arm = -1; arm <= 1; arm += 2) {
      for (let pass = 0; pass < 4; pass++) {
        const spread = 0.28 + pass * 0.06;
        const g = ctx.createLinearGradient(apex[0], 0, 0, 0);
        g.addColorStop(0, "rgba(255,255,255," + (0.40 - pass * 0.08).toFixed(3) + ")");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 2.4 + pass * 2.8;
        ctx.beginPath();
        ctx.moveTo(apex[0], apex[1]);
        ctx.quadraticCurveTo(W * 0.45, apex[1] + arm * H * spread * 0.55, 0, apex[1] + arm * H * spread);
        ctx.stroke();
      }
    }
    return c;
  }
  function canvasTex(c) {
    const t = new T.CanvasTexture(c);
    if (T.SRGBColorSpace != null) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    t._shared = true;
    return t;
  }
  function assets() {
    if (proxAssets) return proxAssets;
    const quad = new T.PlaneGeometry(1, 1);
    // the very blades the bodies carry (aquatic.js builds both), root at 0
    const blade = function (sex, span) {
      const geo = OB ? OB.finGeometry(sex) : null;
      return tintBlade(geo || new T.ConeGeometry(0.3, span, 6).translate(0, span * 0.5, 0), span);
    };
    const bullG = blade("bull", BULL_DORSAL.span);
    const cowG = blade("cow", COW_DORSAL.span);
    const bladeMat = new T.MeshLambertMaterial({ color: 0x0a0c10, vertexColors: true });
    const spoutTex = canvasTex(makeSpoutTexture());
    const spoutMat = new T.MeshBasicMaterial({
      map: spoutTex, color: 0xffffff, transparent: true, opacity: 0.9,
      depthWrite: false, side: T.DoubleSide,
    });
    const wakeMat = new T.MeshBasicMaterial({
      map: canvasTex(makeWakeTexture()), color: 0xe6f1f5, transparent: true,
      opacity: 0.42, depthWrite: false, side: T.DoubleSide,
    });
    const planTex = canvasTex(makePlanTexture(true));
    const maskTex = canvasTex(makePlanTexture(false));
    // EVERY ORCA SHARES THESE. gore.js's rm(), the rig teardowns and every
    // per-group cleaner in the repo skip anything tagged _shared and dispose
    // the rest, so the first sweep that reached one of these would otherwise
    // blank every other orca in the world.
    quad._shared = bullG._shared = cowG._shared = true;
    bladeMat._shared = spoutMat._shared = wakeMat._shared = true;
    proxAssets = {
      quad: quad, bull: bullG, cow: cowG, bladeMat: bladeMat,
      spoutMat: spoutMat, wakeMat: wakeMat, planTex: planTex, maskTex: maskTex,
    };
    return proxAssets;
  }

  function surfaceAt(x, z, t) {
    const wf = CBZ.waterField;
    if (wf && wf.surfaceY) { const s = wf.surfaceY(x, z, t); if (isFinite(s)) return s; }
    if (CBZ.citySeaHeightAt) { const s = CBZ.citySeaHeightAt(x, z); if (isFinite(s)) return s; }
    return CBZ.waterSeaY ? CBZ.waterSeaY() : (CBZ.SEA_Y != null ? CBZ.SEA_Y : 0);
  }
  // where a shadow falls: away from the sun, further the deeper the body.
  // Cached for the whole frame — every orca in the world shares one sun.
  let _sunT = -1, _sunX = 1, _sunZ = 0, _sunLean = 0.35;
  function sunGround(t) {
    if (Math.abs(t - _sunT) < 0.004) return;
    _sunT = t;
    const s = CBZ.sun, tg = CBZ.sunTarget;
    if (!s || !s.position) return;
    const vx = s.position.x - (tg && tg.position ? tg.position.x : 0);
    const vy = s.position.y - (tg && tg.position ? tg.position.y : 0);
    const vz = s.position.z - (tg && tg.position ? tg.position.z : 0);
    const h = Math.hypot(vx, vz);
    if (h < 1e-4) { _sunX = 1; _sunZ = 0; _sunLean = 0; return; }
    _sunX = -vx / h; _sunZ = -vz / h;
    _sunLean = clamp(h / Math.max(0.5, Math.abs(vy)), 0, 1.5);
  }

  function makeProxy(a, s) {
    const A = assets();
    const parent = (a.group && a.group.parent) || CBZ.scene;
    if (!parent) return null;
    const root = new T.Group();
    root.userData.dynamic = true;                    // batcher/freezer: hands off
    const blade = new T.Mesh(s.bull ? A.bull : A.cow, A.bladeMat);
    blade.castShadow = false;
    root.add(blade);

    const wake = new T.Mesh(A.quad, A.wakeMat);
    wake.rotation.x = -Math.PI / 2; wake.renderOrder = 4; wake.castShadow = false;
    root.add(wake);

    /* THE PAINTED PAIR — AND WHY THEY ARE GONE (2026-08-25).
       OWNER: "the shadow left by the orca is dumb and fake, like a fake horizon
       — rather than water being slightly opaque and the shadow being real
       then." These two quads were a top-down PAINTING of an orca and a
       top-down PAINTING of its shadow, laid flat on the waterline because the
       sea was an opaque lid and the real animal could not be seen through it.
       world/water_spec.js's SEA_TRANSLUCENT lifts the lid: the sea now blends
       by view angle and the real body is veiled by the real water column. With
       the actual orca visible underneath, a painted orca lying on the surface
       is a second orca, and a painted shadow riding the waterline is precisely
       the flat sticker the owner was pointing at. So neither is built.
       The DORSAL, the SPOUT and the WAKE stay: those are above the water and
       are not standing in for anything. ?cfg_SEA_TRANSLUCENT=0 brings the pair
       straight back. */
    let shadow = null, body = null;
    if (!seaClear()) {
      s.shadowMat = new T.MeshBasicMaterial({
        color: 0x04101a, map: A.maskTex, transparent: true,
        opacity: SHADOW_ALPHA, depthWrite: false,
      });
      shadow = new T.Mesh(A.quad, s.shadowMat);
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.015;
      shadow.renderOrder = 2; shadow.castShadow = false;
      root.add(shadow);

      // THE BLACK-AND-WHITE BODY. Lifted toward the water the way a mass under
      // a metre of sea actually looks — but only a little, because the whole
      // point of an orca is that its patches survive the wash-out.
      s.bodyMat = new T.MeshBasicMaterial({
        color: 0xc8d8d6, map: A.planTex, transparent: true,
        opacity: SHADOW_ALPHA, depthWrite: false,
      });
      body = new T.Mesh(A.quad, s.bodyMat);
      body.rotation.x = -Math.PI / 2; body.position.y = 0.024;
      body.renderOrder = 3; body.castShadow = false;
      root.add(body);
    }

    parent.add(root);
    s.root = root; s.blade = blade; s.wake = wake; s.shadow = shadow; s.body = body;
    return root;
  }

  // THE SPOUT lives in its own root at the blowhole's world position, because
  // it must survive the animal diving out from under it — a blow hangs in the
  // air for a second after the whale has gone.
  function fireSpout(a, s) {
    const A = assets();
    if (!s.spout) {
      const parent = (a.group && a.group.parent) || CBZ.scene;
      if (!parent) return;
      const g = new T.Group();
      g.userData.dynamic = true;
      for (let i = 0; i < 3; i++) {
        const q = new T.Mesh(A.quad, A.spoutMat);
        q.castShadow = false;
        q.renderOrder = 6;
        g.add(q);
      }
      parent.add(g);
      s.spout = g;
    }
    s.spoutT = 1.7;
    s.spout.visible = true;
    const g = a.group;
    const sc = s.sz = scaleOf(a);
    const ud = g && g.userData && g.userData.orca;
    const bx = ud ? ud.blow.x : BLOW_X, by = ud ? ud.blow.y : BLOW_Y;
    const c = Math.cos(a.heading), sn = Math.sin(a.heading);
    s.spout.position.set(g.position.x + c * bx * sc, g.position.y + by * sc, g.position.z + sn * bx * sc);
    AUDIT.blows++;
    if (CBZ.waterSplashAt) {
      try { CBZ.waterSplashAt(s.spout.position.x, surfaceAt(s.spout.position.x, s.spout.position.z, clock()), s.spout.position.z, 0.8 * sc); } catch (e) {}
    }
  }
  /* A BLOW FOR ANY WHALE OR DOLPHIN. The orca's spout (above) is the one
     spout in the sea; city/wildlife.js's breathing cycle fires it for the
     dolphins and humpbacks too, at the blowhole of the animal's own body
     (spec.blowS along it, the top of the section there), sized by the caller:
     a dolphin's puff, a humpback's bushy column. Blows that outlive the
     animal's dive are stepped here. */
  const BLOWS = [];
  const _bw = T ? new T.Vector3() : null;
  CBZ.marineBlow = function (a, size) {
    const g = a && a.group, mb = g && g.userData && g.userData.marineBody, MB = CBZ.marineBodyKit;
    if (!mb || !MB || !_bw) return false;
    const spec = mb.tpl.spec;
    const PF = mb.tpl._pf || (mb.tpl._pf = MB.makeProfile(spec));
    const R = MB.sectionAt(spec, PF, spec.blowS || 0.15);
    g.updateMatrixWorld(true);
    _bw.set(R.x, R.yc + R.top, 0);
    mb.mesh.localToWorld(_bw);
    const s = a._blowS || (a._blowS = { spout: null, spoutT: 0, sz: 1 });
    const A = assets();
    if (!s.spout) {
      const parent = g.parent || CBZ.scene;
      if (!parent) return false;
      const sg = new T.Group();
      sg.userData.dynamic = true;
      for (let i = 0; i < 3; i++) {
        const q = new T.Mesh(A.quad, A.spoutMat);
        q.castShadow = false; q.renderOrder = 6;
        sg.add(q);
      }
      parent.add(sg);
      s.spout = sg;
    }
    s.spoutT = 1.7; s.sz = size > 0 ? size : 1;
    s.spout.position.copy(_bw);
    s.spout.visible = true;
    if (BLOWS.indexOf(s) < 0) BLOWS.push(s);
    if (CBZ.waterSplashAt) {
      try { CBZ.waterSplashAt(_bw.x, surfaceAt(_bw.x, _bw.z, clock()), _bw.z, Math.max(0.15, 0.6 * s.sz)); } catch (e) {}
    }
    return true;
  };
  if (CBZ.onUpdate) {
    CBZ.onUpdate(47.21, function (dt) {
      for (let i = BLOWS.length - 1; i >= 0; i--) {
        stepSpout(BLOWS[i], dt);
        if (!(BLOWS[i].spoutT > 0)) BLOWS.splice(i, 1);
      }
    });
  }
  function stepSpout(s, dt) {
    if (!s.spout || !(s.spoutT > 0)) {
      if (s.spout && s.spout.visible) s.spout.visible = false;
      return;
    }
    s.spoutT -= dt;
    const k = clamp(1 - s.spoutT / 1.7, 0, 1);        // 0 at the puff, 1 at the end
    const cam = CBZ.camera;
    const h = (1.2 + k * 2.6) * s.sz;
    const w = (0.55 + k * 1.5) * s.sz;
    for (let i = 0; i < s.spout.children.length; i++) {
      const q = s.spout.children[i];
      const off = i * 0.22;
      q.scale.set(w * (1 - off * 0.3), h * (1 - off * 0.35), 1);
      q.position.set((i - 1) * 0.18 * w, h * 0.5 * (1 - off * 0.2), 0);
      if (cam && cam.quaternion) q.quaternion.copy(cam.quaternion);
      q.visible = true;
    }
    s.spout.visible = true;
    // the column is opaque for the first third and then blows away
    const A = assets();
    A.spoutMat.opacity = 0.92 * Math.pow(1 - k, 0.75);
    if (s.spoutT <= 0) s.spout.visible = false;
  }

  function dropProxy(a) {
    const s = a && a._orca;
    if (!s) return;
    if (s.root && s.root.parent) s.root.parent.remove(s.root);
    if (s.spout && s.spout.parent) s.spout.parent.remove(s.spout);
    if (s.shadowMat && s.shadowMat.dispose) { try { s.shadowMat.dispose(); } catch (e) {} }
    if (s.bodyMat && s.bodyMat.dispose) { try { s.bodyMat.dispose(); } catch (e) {} }
    s.root = null; s.blade = null; s.wake = null; s.shadow = null; s.body = null;
    s.shadowMat = null; s.bodyMat = null; s.spout = null; s.spoutT = 0; s.finK = 0; s.shK = 0;
  }

  const PLAN_LEN = OD.len, PLAN_BEAM = OD.planBeam;   // model units, the body's own

  function proxy(a, s, dist, dt) {
    const grp = a.group;
    if (!grp) return;
    if (!SURF()) {
      if (s.root && s.root.visible) s.root.visible = false;
      return;
    }
    const t = clock();
    const surf = surfaceAt(grp.position.x, grp.position.z, t);
    const dep = surf - grp.position.y;
    const sz = scaleOf(a);
    s.sz = sz;

    const dx = s.px == null ? 0 : grp.position.x - s.px;
    const dz = s.pz == null ? 0 : grp.position.z - s.pz;
    s.px = grp.position.x; s.pz = grp.position.z;
    const spd = dt > 0 ? Math.sqrt(dx * dx + dz * dz) / dt : 0;
    s.spd += (spd - s.spd) * Math.min(1, dt * 4);

    const backY = grp.position.y + DORSAL_Y * sz;
    const finH = s.dorsalSpan * sz;
    const exposed = backY + finH - surf;
    // ONE DORSAL, ALWAYS: the stand-in draws only while the real one is not
    // being drawn. wildlife_shark.js learned this the hard way (a fin above the
    // fin); asking the one question that matters cannot disagree with itself.
    const finWant = (!a.dead && dist < PROXY_R && grp.visible === false && exposed > 0.02) ? 1 : 0;
    // The submerged mass has a WIDER envelope than the blade: an orca two
    // metres down shows no fin at all and is still perfectly readable, because
    // of the white.
    let reach = SHADOW_DEPTH * Math.max(1, sz * 0.7);
    const cam = CBZ.camera;
    if (cam && cam.position) {
      const cy = cam.position.y - surf;
      const cd = Math.hypot(cam.position.x - grp.position.x, cam.position.z - grp.position.z);
      reach *= 0.95 + 1.15 * clamp(cy / Math.max(0.5, Math.hypot(cy, cd)), 0, 1);
    }
    const shWant = (!seaClear() && !a.dead && dist < PROXY_R * 1.15 && dep > 0.25)
      ? clamp(1 - dep / reach, 0, 1) : 0;

    if (!finWant && (s.finK || 0) <= 0.02 && !shWant && (s.shK || 0) <= 0.02 && !(s.spoutT > 0)) {
      if (s.root && s.root.visible) s.root.visible = false;
      if (s.spout && s.spout.visible) s.spout.visible = false;
      s.finK = 0; s.shK = 0;
      return;
    }
    if (!s.root && !makeProxy(a, s)) return;
    s.finK = (s.finK || 0) + (finWant - (s.finK || 0)) * Math.min(1, dt * (finWant ? 2.2 : 3.4));
    s.shK = (s.shK || 0) + (shWant - (s.shK || 0)) * Math.min(1, dt * 3);
    s.root.visible = s.finK > 0.02 || s.shK > 0.02;
    stepSpout(s, dt);
    if (!s.root.visible) return;

    // the flat pieces ride the HIGHEST swell they span, so a ten-metre
    // silhouette on a half-metre sea does not spend half its length inside the
    // water it is drawn on and flicker
    const len = PLAN_LEN * sz;
    const hx = Math.cos(a.heading) * len * 0.5, hz = Math.sin(a.heading) * len * 0.5;
    const top = Math.max(surf,
      surfaceAt(grp.position.x + hx, grp.position.z + hz, t),
      surfaceAt(grp.position.x - hx, grp.position.z - hz, t));
    s.root.position.set(grp.position.x, top + 0.04, grp.position.z);
    s.root.rotation.y = -a.heading;

    const wid = PLAN_BEAM * sz;
    if (s.shadow) s.shadow.visible = s.shK > 0.02;
    if (s.shadow && s.shadow.visible) {
      sunGround(t);
      const spread = 1 + dep * 0.08;
      s.shadow.scale.set(len * 1.06 * spread, wid * 1.06 * spread, 1);
      const oX = _sunX * _sunLean * dep, oZ = _sunZ * _sunLean * dep;
      const cs = Math.cos(a.heading), sn2 = Math.sin(a.heading);
      s.shadow.position.x = -0.18 * sz + oX * cs + oZ * sn2;
      s.shadow.position.z = -oX * sn2 + oZ * cs;
      s.shadowMat.opacity = SHADOW_ALPHA * s.shK * 0.9;
      const bk = clamp((s.shK - 0.24) / 0.76, 0, 1);
      s.body.visible = bk > 0.02;
      s.body.scale.set(len * 1.06, wid * 1.06, 1);
      s.body.position.x = -0.18 * sz;
      // THE PATCHES SURVIVE THE WASH-OUT. A shark fades to one grey smudge;
      // an orca keeps reading black-and-white right down to the fade floor,
      // which is why a pod is visible from a boat and a shark is not.
      s.bodyMat.opacity = 0.72 * bk;
    } else if (s.body) s.body.visible = false;

    s.blade.visible = s.finK > 0.02;
    if (s.blade.visible) {
      s.blade.position.set(DORSAL_X * sz, backY - s.root.position.y - finH * (1 - s.finK) * 0.85, 0);
      const k = finH / (s.bull ? BULL_DORSAL.span : COW_DORSAL.span);
      s.blade.scale.set(k, k, k);
      s.blade.rotation.z = 0.025 * Math.sin(t * 1.6 + DORSAL_X * 3.1);
    }
    s.finExposed = Math.max(0, exposed);

    // THE WAKE. A travelling pod pushes real water; a hanging one pushes none.
    const surfaced = exposed > -0.2 * finH;
    s.wake.visible = surfaced && s.spd > 0.7;
    if (s.wake.visible) {
      const boost = (s.act === "porpoise" || s.state === "rush") ? 2.1 : 1;
      const wl = (1.3 + Math.min(3.0, s.spd * 0.42)) * sz * boost;
      const ww = (0.5 + Math.min(0.9, s.spd * 0.08)) * sz * boost;
      s.wake.scale.set(wl, ww, 1);
      s.wake.position.x = DORSAL_X * sz - wl * 0.5;
    }
  }

  // ============================================================
  //  §4. THE POD. marine_predation.js owns pod TACTICS — bearing slots, who
  //  commits, the flank ram — and this file will not write a second copy of
  //  any of it. What nobody owned is pod TRAVEL, which is the thing you
  //  actually spend your time watching: a matriline moving as a unit, abreast
  //  or in line or fanned, with a calf glued into its mother's slipstream.
  //
  //  THE MATRIARCH IS NOT DRAWN, SHE IS MEASURED: the biggest live orca in the
  //  group. Ties break on the spawn hash, so every member of a pod independently
  //  elects the SAME matriarch without any of them talking to each other and
  //  without a leader field that can go stale when she dies.
  //
  //  Throttled: the sweep is O(animals) and a pod does not need to recount
  //  itself sixty times a second. Same discipline as wildlife.js's pickPrey.
  // ============================================================
  const POD_R = 120;          // u — inside this you are travelling together
  const POD_SCAN = 0.9;       // s between sweeps, per actor
  const PROXY_R = 620;        // u — the surface read draws inside this
  const SIM_R = 900;          // u — beyond this an orca does not think at all
  const FIGHT_R = 1500;       // ...unless it is already in a fight (see orcaBrain)

  /* WHERE THE ANIMALS ARE, and it is not always CBZ.cityWildlife. That list is
     city/wildlife.js's, and city/wildlife.js is not in the studio packs the
     smaller pages load — games/battle.html runs `beasts` + `bestiary` and has
     no wildlife engine at all. A pod that can only find its packmates in one
     host's private array is a pod that does not exist on any other page, which
     is exactly how the eight-orca measurement came back with a live megalodon.
     So the roster is resolved: wildlife.js's list first, then the capability
     bus (systems/modecaps.js), which every registered game answers for its own
     cast. Refreshed at most once per frame into ONE array that is never
     reallocated. */
  const _roster = [];
  let _rosterF = -1;
  function actorList() {
    const wl = CBZ.cityWildlife;
    if (wl && wl.length) return wl;
    if (typeof CBZ.worldActors === "function") {
      if (_rosterF !== FRAME) {
        _rosterF = FRAME;
        try { CBZ.worldActors(_roster); } catch (e) { _roster.length = 0; }
      }
      return _roster;
    }
    return wl || null;
  }

  function isOrca(a) {
    return !!(a && a.species && a.species.id === "orca" && a.group && !a.external);
  }
  function liveOrca(a) {
    return isOrca(a) && !a.dead && !a.tamed && !a.ridden;
  }

  /* WHO LEADS. An orca pod is a matriline and its leader is the oldest COW —
     never the bull, who is the biggest animal in it and whom the old "bigger
     wins" election therefore always crowned. Cows outrank bulls outrank
     calves, and inside a class the bigger (older) one wins; the spawn hash
     breaks ties below that. A key rather than a comparison so every member
     computes the same order without talking to the others. */
  function leadKey(o) {
    const k = sizeOf(o), os = o._orca;
    const cls = os ? (os.cow ? 2 : (os.bull ? 1 : 0)) : (k >= BULL_K ? 1 : (k >= CALF_K ? 2 : 0));
    return cls * 10 + k;
  }
  function podScan(a, s, dt) {
    s.podT -= dt;
    if (s.podT > 0) return;
    s.podT = POD_SCAN;
    const list = actorList();
    s.podN = 1; s.matriarch = null; s.mother = null; s.slot = 0;
    if (!list) return;
    const p = a.group.position;
    let n = 0, best = null, bestK = -1, bestR = -1, slot = 0, momD2 = 1e18;
    const myK = leadKey(a), myRank = h01(homeOf(a).x, homeOf(a).z, 0x0C71);
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!liveOrca(o)) continue;
      const q = o.group.position;
      const ddx = q.x - p.x, ddz = q.z - p.z;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 > POD_R * POD_R) continue;
      n++;                                       // counts me too — I am in the pod
      if (o === a) continue;
      const k = leadKey(o);
      const rank = h01(homeOf(o).x, homeOf(o).z, 0x0C71);
      // STABLE ELECTION, and it has to be stable: every member runs this sweep
      // independently and they must all elect the SAME matriarch without ever
      // talking to each other. Bigger wins; the spawn hash breaks the tie, and
      // it is a property of the world rather than of the loop order.
      if (k > bestK + 1e-6 || (Math.abs(k - bestK) <= 1e-6 && rank > bestR)) {
        best = o; bestK = k; bestR = rank;
      }
      // my station index: how many of them outrank me
      if (k > myK + 1e-6 || (Math.abs(k - myK) <= 1e-6 && rank > myRank)) slot++;
      // A CALF SWIMS IN ITS MOTHER'S SLIPSTREAM. Its mother is the nearest
      // adult cow — not the matriarch, and never the bull.
      if (s.calf) {
        const os = o._orca;
        // if she has not ticked yet, size answers the same question: an adult
        // that is not a bull. No ensure() call, so this sweep cannot recurse.
        const ko = sizeOf(o);
        const isCow = os ? os.cow : (ko >= CALF_K && ko < BULL_K);
        if (isCow && d2 < momD2) { momD2 = d2; s.mother = o; }
      }
    }
    s.podN = Math.max(1, n);
    // I lead unless somebody in range beats me
    s.matriarch = (best && (bestK > myK + 1e-6 ||
      (Math.abs(bestK - myK) <= 1e-6 && bestR > myRank))) ? best : null;
    s.slot = slot;
    if (s.podN > 1) AUDIT.formations++;
  }

  /* THE FORMATION. Three, and which one is in force rotates slowly off the
     matriarch's own hash and the clock — so a pod you watch for two minutes
     visibly re-forms, which is exactly what a pod does.

       abreast  a line across the direction of travel: the hunting formation,
                and the one that looks most like a wall coming at you.
       line     nose to tail: travelling, covering distance.
       fan      a spread arc, wings forward: searching.

     Returns the station in the LEADER'S frame (+x ahead, +z to her right). */
  const _st = { x: 0, z: 0 };
  function station(s, leadLen, t) {
    const n = Math.max(1, s.slot);
    const side = (s.slot % 2) ? 1 : -1;
    const rank = Math.ceil(s.slot * 0.5);
    const mode = s.formation;
    if (mode === 1) {                              // line astern
      _st.x = -leadLen * (0.95 + 0.75 * s.slot);
      _st.z = side * leadLen * 0.16;
    } else if (mode === 2) {                       // fan, wings forward
      _st.x = -leadLen * (0.45 + 0.32 * rank);
      _st.z = side * leadLen * (0.55 + 0.62 * rank);
    } else {                                       // abreast
      _st.x = -leadLen * (0.22 + 0.10 * rank);
      _st.z = side * leadLen * (0.72 + 0.66 * rank);
    }
    // a real formation breathes; a rigid one reads as a parade float
    _st.x += Math.sin(t * 0.31 + n * 1.7) * leadLen * 0.10;
    _st.z += Math.cos(t * 0.27 + n * 2.3) * leadLen * 0.09;
    return _st;
  }

  // ============================================================
  //  §5 + §6 SUPPORT — the per-actor scratch. Built once, never per frame.
  // ============================================================
  function ensure(a) {
    if (a._orca) return a._orca;
    const s = a._orca = {
      // identity
      sex: "cow", bull: false, cow: true, calf: false, dorsalSpan: COW_DORSAL.span,
      markVar: 1, applied: false,
      // proxy
      root: null, blade: null, wake: null, shadow: null, body: null,
      shadowMat: null, bodyMat: null, spout: null, spoutT: 0,
      finK: 0, shK: 0, spd: 0, px: null, pz: null, sz: 1, finExposed: 0,
      // pod
      podT: 0, podN: 1, matriarch: null, mother: null, slot: 0, formation: 0, formT: 0,
      // acts
      act: "", actT: 0, idleT: 6, breathT: 12, pitch: 0, roll: 0, lift: 0,
      porp: false, porpPh: 0, airborne: false, blown: false, splashed: false, lobbed: false,
      // hunt
      state: "cruise", owned: false, opts: null, look: 0, interest: 0, bored: 0, cool: 0,
      committed: false, chum: null, tick: 0,
      // the mob (§7b) — only ever used when marine_predation.js is absent
      quarry: null, mobT: 0, rolling: null, retreat: 0, ramOpts: null,
      bodyLen: 0, mobNeed: 0, mobHave: 0,
      dive: a.swimDepth || 2.6, diveWant: (a.swimDepth || 2.6) * (SITLOW() ? 1.61 : 1.4), dragT: 0, dragPh: 0,
      mover: null,
    };
    identify(a, s);
    applyIdentity(a, s);
    s.formation = (h01(homeOf(a).x, homeOf(a).z, 0x0C72) * 3) | 0;
    if (!a._waterMove) a._waterMove = { x: 0, z: 0, heading: 0, blocked: false, shore: -999 };
    /* THE REAL ANIMAL IS THE READ NOW (SEA_TRANSLUCENT). Swap the group's
       materials for their veiled twins so the black and the white fade toward
       the water colour by the real water column between the fragment and the
       eye. Cached per source material, idempotent, no-op with the flag off.
       (wildlife_shark.js's ensure() does the same thing and runs first for an
       orca, because wildlife.js routes every danger>=0.5 aquatic through
       sharkBrain — this line is what makes the veil true of an orca even if
       that routing ever changes.) */
    if (a.group && CBZ.waterVeilApply) { try { CBZ.waterVeilApply(a.group); } catch (e) {} }
    /* CAPTURE THE SHARK'S MOVER NOW, BEFORE optsFor() EVER RUNS, and this is
       not a micro-optimisation — it is a recursion guard. predatorKit caches
       ONE merged opts object per actor (`actor._predOpts`), so if this file
       called predatorKit(a, seams) it would overwrite the very object
       a._shark.opts points at, and moveOf() would then hand back this file's
       own swim() as "the shark's mover" and call itself forever. §6 therefore
       copies the kit's BASE instead of asking it to merge, and the one mover
       there has ever been is grabbed here while it is still the shark's. */
    const sh = a._shark;
    if (sh && sh.opts && typeof sh.opts.move === "function") s.mover = sh.opts.move;
    return s;
  }

  /* THE MOVER IS BORROWED, NOT REWRITTEN. wildlife_shark.js published exactly
     one water mover — a closure over the actor that swims through
     CBZ.waterField, honours the shoreline-clearance law by hunt state and
     drives the depth track — and this file is not going to write a second one.
     marine_predation.js borrows the same one for exactly the same reason.
     If it is ever absent, the fallback is a straight-line integrate, which is
     wrong at a coastline and correct in the 99% of the ocean that is not one. */
  function moveOf(a) {
    const s = a._orca;
    if (s && typeof s.mover === "function") return s.mover;
    const sh = a._shark;
    // never hand back this file's own seam (see the recursion guard in ensure)
    if (sh && sh.opts && typeof sh.opts.move === "function" &&
        !(s && s.opts && sh.opts.move === s.opts.move)) return sh.opts.move;
    return null;
  }
  function swim(a, want, speed, dt) {
    const mv = moveOf(a);
    if (mv) { try { return mv(a, want, speed, dt); } catch (e) {} }
    const g = a.group;
    if (!g) return false;
    const turn = 1.0 * dt;
    let d = shortest((want == null ? a.heading : want) - a.heading);
    if (d > turn) d = turn; else if (d < -turn) d = -turn;
    a.heading += d;
    g.position.x += Math.cos(a.heading) * speed * dt;
    g.position.z += Math.sin(a.heading) * speed * dt;
    return true;
  }

  // ============================================================
  //  §5. THE SURFACE ACTS. Every one of these is visible from a boat, and not
  //  one of them is possible for a shark — which is the whole reason an orca
  //  must not read like one.
  //
  //    blow      it HAS to breathe. The single most legible thing in this file.
  //    spyhop    it rises vertically to get its eye above water and LOOK at
  //              you. The owner's reference photograph, in one act.
  //    breach    the whole animal leaves the water and comes down flat.
  //    taillob   flukes up, slam down. A percussive display.
  //    porpoise  travelling fast, arcing through the surface.
  //
  //  The pose is applied in the 47.2 pass, AFTER wildlife.js's own animateSwim
  //  has written roll and pitch — otherwise the rig would flatten a spy-hop
  //  back down on the frame it started. That ordering is deliberate and is why
  //  none of this needed an edit to wildlife_rig.js.
  // ============================================================
  const SPY_R = 95;           // u — a boat this close is worth looking at
  const ACT_COOL = 14;        // s minimum between acts, per animal

  /* WHEN IS THERE SOMETHING WORTH LOOKING AT. The repo has no one canonical
     "is the player in a boat" predicate — inCar is a ped field and the boat
     lane goes through several owners — so this asks the question it can
     actually answer honestly: is a person close, and are they on top of the
     water rather than in it. Somebody on a deck rates higher than a swimmer
     only because a boat is the thing an orca comes over to inspect; both get
     spy-hopped at, which is exactly what the reference photograph shows. */
  function personNear(a, dist) {
    if (dist > SPY_R) return 0;
    const P = CBZ.player;
    if (!P || P.dead) return 0;
    let swimming = false;
    if (typeof CBZ.citySwimming === "function") { try { swimming = !!CBZ.citySwimming(); } catch (e) {} }
    if (P.inCar || P.vehicle || P.car) return 1.6;      // on/in something
    return swimming ? 1 : 1.4;                          // dry = probably a deck
  }

  function startAct(a, s, act, dur) {
    s.act = act; s.actT = dur; s.blown = false; s.splashed = false; s.lobbed = false;
    s.liftPrev = null;                  // ballistic() differentiates lift; never across acts
    if (act === "spyhop") AUDIT.spyhops++;
    else if (act === "breach") AUDIT.breaches++;
    else if (act === "taillob") AUDIT.tailLobs++;
  }
  function endAct(s) { s.act = ""; s.blown = false; s.splashed = false; s.lobbed = false; s.roll = 0; }

  /* THE NOSE POINTS WHERE THE BODY IS GOING. wildlife_shark.js solves its
     breach arc this way (atan2 of the vertical rate against the horizontal
     one) and audits itself on the result; an orca leaving the water is the
     same problem, so it gets the same answer instead of a hand-drawn cosine
     that was signed backwards. `s.lift` is the height the act has chosen, so
     its own rate of change IS the vertical velocity — no extra state, and the
     pose cannot disagree with the motion because it is made out of it. */
  function ballistic(s, dt, cap) {
    const vy = dt > 0 ? (s.lift - (s.liftPrev == null ? s.lift : s.liftPrev)) / dt : 0;
    s.liftPrev = s.lift;
    const want = Math.atan2(vy, Math.max(1.6, Math.abs(s.spd || 0)));
    const lim = cap == null ? 1.25 : cap;
    s.pitch = Math.max(-lim, Math.min(lim, want));
  }

  /* THE LIFT IS A DEPTH TARGET, NOT A POSITION WRITE, and that distinction is
     load-bearing. An earlier shape of this added the act's lift to
     group.position.y in the late pass — and depth() then read that raised y
     back on the next frame and eased its target from it, so a spy-hop fed its
     own height into the thing that was supposed to be holding it down and the
     animal sank through its own act. Setting `s.diveWant` negative (i.e. "the
     body belongs ABOVE the surface") means exactly one system owns y and there
     is no loop to damp. `s.airborne` is what tells depth() to let go of the
     submersion clamp for the duration.

     ---- A POSE HAS TO BE PAID FOR IN DEPTH ---------------------------------
     OWNER, 2026-09-01: "Orca does this thing occasionally where it looks like
     its head is balancing on water and its tail is in the air ... it's a weird
     look for a second and violates physics."

     He is describing a spy-hop, and the reason it looked like that is that the
     height and the attitude were two unrelated hand-drawn curves. The act
     picked a LIFT ("the body belongs 5.5 m up") and, separately, a PITCH, and
     nothing ever asked whether the two agreed about where the sea was. They
     did not, twice over:

       1. THE SIGN WAS BACKWARDS. `group.rotation.z` on a nose-toward-+X body
          is model-local pitch and POSITIVE IS NOSE UP — wildlife.js:1376,
          predator.js:1705 and creature_combat.js:471 all say so, and it is
          measurable on the live page (at rotation.z +0.03 the nose reads 18 cm
          ABOVE the tail; at -0.05, 35 cm below). All five acts wrote NEGATIVE
          for the thing they labelled nose-up. A spy-hop was 72 degrees of
          nose-DOWN held for two seconds.
       2. NOTHING TIED THE HEIGHT TO THE ANGLE. With the origin 5.5 m over the
          sea and the body at -72 degrees, the head sat 0.7 m above the water
          and the flukes nine metres up. Head on the water, tail in the air —
          the report, arrived at by arithmetic.

     So the acts do not choose a height any more. An ATTITUDE act names the
     angle and WHICH END OF THE ANIMAL is supposed to be out of the water, and
     `seatFor` solves the only depth that puts it there — everything else is
     under, by construction. A BALLISTIC act (a breach, a porpoise) is the
     opposite case: it does choose a height, because it is genuinely leaving
     the water, and its pitch is then DERIVED from how that height is changing,
     the way wildlife_shark.js has always solved its breach arc. Nose-up going
     up, nose-down coming down, with no author in the loop to get it backwards.

     One consequence worth stating: an act can no longer put the body's centre
     in the air unless it is ballistic, so `s.airborne` is now only ever true
     for the two acts that have earned it. */
  const NOSE_X = HX1, TAIL_X = HX0;      // model units, origin -> each end

  /* THE ONLY DEPTH THAT PUTS `end` `out` METRES ABOVE THE SEA at this pitch.
     A point at model-local x rides at `x·sin(pitch)` about the origin (positive
     pitch is nose up, and the nose is at +X), so both ends use the SAME signed
     expression — the tail comes out because TAIL_X is negative, not because the
     formula treats it differently. Returns a DEPTH (positive = below the
     surface), which is the sign s.diveWant carries.

       spy-hop  72 deg nose-up:  nose +3.88 m over the origin -> dive 2.63 m,
                                 rostrum 1.25 m out, the rest of the whale under.
       lobtail  31 deg nose-down: tail +1.54 m over the origin -> dive 0.49 m,
                                 flukes 1.05 m out, the rostrum 2.5 m under. */
  function seatFor(a, pitch, end, out) {
    const sc = scaleOf(a);
    const x = end === "tail" ? TAIL_X * sc : end === "nose" ? NOSE_X * sc : 0;
    return x * Math.sin(pitch || 0) - (out || 0);
  }
  /* THE CEILING FOR A SWIMMING ORCA, measured off the body instead of off
     the draft. The hull rides at y = HY and its back stands OD.top over that
     (aquatic.js's measurement), so the top of the back is HY + OD.top.
     The old ceiling was `0.92 x draft`, and draft only grows as size^0.9
     while the body grows as size — so it put 0.66 m of back in the air on an
     average cow and 0.9 m on a big bull. This is the
     depth that leaves exactly BACK_OUT metres of back (and the whole dorsal)
     over the swell at any size. Returns a DEPTH (positive = below). */
  const BACK_Y = HY + OD.top, BACK_OUT = 0.4;
  const PORP_ROLL = 2.4;                 // s — one breath-roll at speed
  function surfCeil(a, draft) {
    const d = BACK_Y * scaleOf(a) - BACK_OUT;
    return d > 0.3 ? d : (draft || 2.6) * 0.92;
  }
  function actTick(a, s, dt, dist) {
    if (!ACTS()) { if (s.act) endAct(s); s.airborne = false; return false; }
    s.cool -= dt;
    s.breathT -= dt;
    const g = a.group;
    const t = clock();
    const surf = surfaceAt(g.position.x, g.position.z, t);
    const dep = surf - g.position.y;
    const draft = a.swimDepth || 2.6;

    // ---- TRAVELLING FAST. Not a decision — a consequence of speed, so it is a
    // modifier on top of everything else rather than an act that has to start
    // and end. It only runs when no act owns the animal.
    /* OWNER, 2026-09-27: "the orcas sometimes, when they're going fast, they
       are entirely above the water while swimming, which is really dumb."
       This branch WAS that. Above 5.2 m/s it ran a continuous sine, and on the
       positive half of every 4.6 s cycle it asked for `lift = 0.75 x draft`
       ABOVE the surface and set `s.airborne`, which switches depth()'s
       submersion clamp off. 0.75 x 2.6 put the ORIGIN 1.95 m over the sea, and
       the origin is the orca's BELLY line (the hull rides at y = HY, bottom at
       0.13 model units) — so the whole animal, belly included, was in the air
       for ~2 s of every 4.6 s on any fast transit. The negative half pinned it
       at the ceiling, so a fast orca was never once down at swimming depth.

       A real orca at speed runs a metre or three down and surfaces only to
       breathe: a short roll where the blowhole, the back and the dorsal break
       the surface and it goes straight back down. So that is what this is — a
       DEPTH curve, never a height: from its travelling depth up to the one
       depth depth() allows a swimming orca (surfCeil: back and fin out, belly
       under), blow at the top, back down, then run submerged until the next
       breath. `s.airborne` stays false the whole way, so the clamp is never
       lifted; only a deliberate breach (§5, rare) clears the water. The pitch
       still comes off the depth curve (ballistic), capped to a gentle roll. */
    if (!s.act && s.spd > 5.2 && dep < draft * 2.6) {
      const period = 7.5 - clamp((s.spd - 5.2) / 6, 0, 1) * 2.5;   // 7.5 s fast, 5 s flat out
      s.porpPh = (s.porpPh || 0) + dt;
      if (s.porpPh >= period) { s.porpPh -= period; s.blown = false; AUDIT.porpoises++; }
      const deep = draft * 1.35 * 1.15;                              // the pod's travelling depth
      const top = surfCeil(a, draft);
      let rise = 0;
      if (s.porpPh < PORP_ROLL) {
        const k = s.porpPh / PORP_ROLL;
        rise = Math.sin(k * Math.PI);
        if (!s.blown && k > 0.45) {
          s.blown = true; fireSpout(a, s);
          s.breathT = Math.max(s.breathT, 20);                       // that WAS the breath
        }
      }
      s.diveWant = deep + (top - deep) * rise;
      s.lift = -s.diveWant;
      s.airborne = false;
      s.porp = true;
      ballistic(s, dt, 0.16);            // nose up into the roll, down out of it
      return true;
    }
    s.porp = false;

    // ---- BREATHING. Not optional and not decorative: a pod that never breaks
    // the surface to blow is missing its most legible behaviour, and the blow
    // is visible from well outside the radius at which the body draws.
    if (s.breathT <= 0 && !s.act) {
      startAct(a, s, "blow", 4.2);
      s.breathT = 26 + h01(g.position.x, g.position.z, 0x0C81) * 34;
    }
    if (!s.act) {
      s.idleT -= dt;
      /* QUIET means somebody else is steering this animal at something (see
         the surface-layer note in the pose pass). It still breathes — the
         blow above this is not gated — but it does not start a show. */
      if (s.quiet) { /* no new display act while another driver owns the hunt */ }
      else if (s.cool <= 0 && personNear(a, dist) && dist < SPY_R && !s.calf) {
        // SPY-HOP: it rises vertically and LOOKS at you. Its own eye, above the
        // water, pointed at the boat — the moment in the owner's reference.
        startAct(a, s, "spyhop", 4.6); s.cool = ACT_COOL;
      } else if (s.cool <= 0 && s.idleT <= 0) {
        const r = h01(g.position.x * 0.37, g.position.z * 0.41, 0x0C82);
        // A BREACH IS AN EVENT. It was 28% of idle acts — with a pod of
        // five in view, one about every twenty seconds, which made the most
        // spectacular thing an orca does into scenery. One idle act in ten
        // now; the lobtail is the common display, the blow the default.
        if (r > 0.90) startAct(a, s, "breach", 2.9);
        else if (r > 0.62) startAct(a, s, "taillob", 3.1);
        else startAct(a, s, "blow", 3.4);
        s.cool = ACT_COOL * (0.7 + r * 0.9);
        s.idleT = 12 + r * 30;
      }
    }
    if (!s.act) {
      s.lift += (0 - s.lift) * Math.min(1, dt * 3);
      s.pitch += (0 - s.pitch) * Math.min(1, dt * 3);
      s.roll += (0 - s.roll) * Math.min(1, dt * 3);
      s.airborne = false;
      return false;
    }

    s.actT -= dt;
    if (s.act === "blow") {
      // rise until the blowhole clears, vent, sink back
      const k = 1 - clamp(s.actT / 4.2, 0, 1);
      /* BREATHING IS NOT LEVITATION (MARINE_SIT_DEEPER). MEASURED on the live
         island, 60 samples over a pod: during a blow the orca's own
         CBZ.orcaSurfaceRead reported the body **2.10 m ABOVE the surface** at
         its worst and a mean of 4.07 m of dorsal in the air, peaking at 7.15 m.
         That is the owner's "orcas are just slightly too high up in the water …
         this out-of-water bit should go under water", and it is not a tuning
         drift: `lift = 0.85 × draft` is a target ABOVE the waterline, applied
         to the one act every orca in the pod performs on a 26-60 s clock. So a
         breath — the most frequent thing an orca does — was the biggest jump in
         the game.
         The honest shape is a rise to the SURFACE, not through it: aim the same
         eased curve at a shallow DEPTH instead of a height, and let depth()'s
         own submersion clamp (surfCeil: the back and the whole
         dorsal in the air and nothing else) be what stops it. `s.airborne`
         stays false for a blow now, which is what re-arms that clamp — the act
         no longer asks for the exemption a breach legitimately needs. */
      const rise = Math.sin(clamp(k, 0, 1) * Math.PI);
      /* A BREATH IS A BACK BREAKING THE SURFACE, so that is what it asks for:
         the blowhole clears and nothing else does. The tiny pitch is the roll
         of the body through the breath, and it is now the right way up. */
      s.pitch = Math.sin(k * Math.PI * 2) * 0.10;
      /* THE HEIGHT HERE IS NOT CHANGED. A previous wave measured this act at
         4.07 m of dorsal in the air and aimed it at a shallow DEPTH instead;
         that number is settled and the owner signed it off. Only the sign of
         the ten-centimetre pitch was wrong, so only the sign is touched. */
      s.lift = -draft * (1.25 - 1.05 * rise);   // ⇒ diveWant = a depth; depth()'s ceiling stops it
      if (!s.blown && k > 0.42) { s.blown = true; fireSpout(a, s); }
      if (s.actT <= 0) endAct(s);
    } else if (s.act === "spyhop") {
      /* RISE VERTICALLY, HOLD, SINK. The pitch goes to ~72 degrees nose-up and
         the animal turns its head to the boat while it is up there — an orca
         spy-hops in order to SEE, so a spy-hop that does not look at anything
         is a pose, not a behaviour. */
      const T0 = 4.6, e = clamp((T0 - s.actT) / T0, 0, 1);
      const up = e < 0.30 ? e / 0.30 : (e > 0.74 ? 1 - (e - 0.74) / 0.26 : 1);
      /* HEAD OUT, EVERYTHING ELSE UNDER. 72 degrees of nose-UP (positive — see
         the header) and the one depth that puts the rostrum a metre and a bit
         into the air. The body's centre ends up ~2.7 m DOWN, which is what a
         spy-hopping whale actually is: a vertical animal with its face out of
         the water, not a whale hovering over the sea. */
      s.pitch = up * 1.26;                           // ~72 degrees nose-up
      s.diveWant = seatFor(a, s.pitch, "nose", up * 1.25);
      s.lift = -s.diveWant;
      s.airborne = false;
      const P = CBZ.player;
      if (P && P.pos && up > 0.5) {
        // AN ORCA SPY-HOPS IN ORDER TO SEE. One that does not turn its head to
        // the thing it came to look at is a pose, not a behaviour.
        const want = Math.atan2(P.pos.z - g.position.z, P.pos.x - g.position.x);
        a.heading += shortest(want - a.heading) * Math.min(1, dt * 1.6);
      }
      if (s.actT <= 0) endAct(s);
    } else if (s.act === "breach") {
      const T0 = 2.9, e = clamp((T0 - s.actT) / T0, 0, 1);
      const f = clamp(e / 0.72, 0, 1);
      s.lift = Math.sin(f * Math.PI) * draft * 4.2;
      s.diveWant = -s.lift;
      s.roll = Math.sin(e * 4.2) * 0.30;
      ballistic(s, dt, 0.95);            // nose up on the way out, down on the way in
      if (!s.splashed && e > 0.80) {
        s.splashed = true;
        if (CBZ.waterSplashAt) {
          try { CBZ.waterSplashAt(g.position.x, surf, g.position.z, 3.6 * (s.sz || 1)); } catch (e2) {}
        }
      }
      if (s.actT <= 0) endAct(s);
    } else if (s.act === "taillob") {
      const T0 = 3.1, e = clamp((T0 - s.actT) / T0, 0, 1);
      const ph = Math.sin(clamp(e, 0, 1) * Math.PI * 3);
      /* A LOBTAIL IS A HEAD GOING UNDER, not a body coming up. The animal
         pitches nose-DOWN (negative) and levers the tailstock and flukes out
         of the water to slam them back down; the depth is solved so the
         flukes clear by about a metre and the rostrum is two and a half
         metres under, which is where it belongs. The old code did the
         opposite on both counts — it pitched nose-down AND raised the whole
         body, so the head sat on the water with the tail in the air. */
      s.pitch = -Math.abs(ph) * 0.55;
      s.diveWant = seatFor(a, s.pitch, "tail", Math.abs(ph) * 1.35);
      s.lift = -s.diveWant;
      s.airborne = false;
      if (!s.lobbed && ph < -0.9) {
        s.lobbed = true;
        if (CBZ.waterSplashAt) {
          try {
            CBZ.waterSplashAt(g.position.x - Math.cos(a.heading) * 3 * (s.sz || 1), surf,
              g.position.z - Math.sin(a.heading) * 3 * (s.sz || 1), 2.6 * (s.sz || 1));
          } catch (e3) {}
        }
      }
      if (s.actT <= 0) endAct(s);
    }
    s.airborne = s.lift > draft * 0.35;
    s.diveWant = -s.lift;                            // "the body belongs up there"
    return true;
  }

  // The pose is applied AFTER everyone else has written the transform, which is
  // the only ordering that survives wildlife.js's animateSwim, creature_combat's
  // strike poses and marine_predation's roll-over all wanting the same three
  // numbers. Additive on roll, absolute on pitch and lift.
  function applyPose(a, s) {
    const g = a.group;
    if (!g) return;
    // ABSOLUTE on pitch, ADDITIVE on roll. animateSwim assigns rotation.x and
    // rotation.z outright every frame, so neither of these can accumulate; and
    // the HEIGHT is not here at all — it is depth()'s, via s.diveWant. One
    // system owns y, or the act fights the thing holding the animal down.
    if (s.act || s.porp || Math.abs(s.pitch) > 0.001 || Math.abs(s.roll) > 0.001) {
      g.rotation.z = s.pitch;
      g.rotation.x += s.roll;
      // ..and claim the attitude for one frame, so wildlife_rig's animateSwim
      // yields instead of flattening it (see the baton note in that file —
      // this pass does NOT reliably run after wildlife.js's tick).
      a._poseOwn = true;
    }
  }

  // ============================================================
  //  §6. THE HUNT, AND THE GRAB-AND-DRAG.
  //
  //  ORCAS ARE VISIBLY SMARTER THAN SHARKS, and this is where that is cashed
  //  in. A great white's brain in this repo is: smell -> circle -> bump ->
  //  vanish -> rush. It commits. An orca's is the SAME shared driver
  //  (CBZ.predatorHunt — no fourth loop) with a `canReach` that almost always
  //  says no: it comes and looks at you, it circles the boat, it spy-hops, and
  //  then it LEAVES ON PURPOSE (CBZ.predatorDisengage) rather than losing
  //  interest. Only a genuinely hungry animal over a bleeding target ever gets
  //  past the gate. That single expression is the entire difference between an
  //  orca and a shark in this game, and it is the honest one: orcas do not eat
  //  people, and the interesting thing about them is that they are deciding.
  //
  //  When one DOES commit, the seize is style "drag", not "shake". A shark
  //  bites and backs off; an orca HOLDS, drags it under, thrashes it side to
  //  side, and SURFACES WITH IT STILL IN ITS MOUTH. predatorSeize already owns
  //  the hold, the escape QTE, the thrash and the jaw; the depth track that
  //  takes the pair down and brings them back up is what this file adds, and it
  //  is three lines because the driver owns everything else.
  // ============================================================
  function hungerOf(a) {
    if (typeof CBZ.wildlifeHunger === "function") {
      try { const h = +CBZ.wildlifeHunger(a); if (h >= 0 && isFinite(h)) return h; } catch (e) {}
    }
    return 0.5;
  }
  function bleeding(t) {
    if (!t) return false;
    if (t === CBZ.player && typeof CBZ.citySwimBleeding === "function") {
      try { if (CBZ.citySwimBleeding()) return true; } catch (e) {}
    }
    if (t.hp != null && t.maxHp > 0 && t.hp < t.maxHp * 0.55) return true;
    return false;
  }
  function inWater(t) {
    if (!t) return false;
    if (CBZ.player && t === CBZ.player) {
      if (CBZ.citySwimming && CBZ.citySwimming()) return true;
      if (t._swim) return true;
      return false;
    }
    const p = t.pos || (t.group && t.group.position);
    if (!p) return false;
    if (CBZ.predatorMedium) return CBZ.predatorMedium(p.x, p.y, p.z) === "water";
    return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(p.x, p.z));
  }

  function optsFor(a, s) {
    if (s.opts) return s.opts;
    const sp = a.species || {};
    const label = String(sp.name || sp.id || "orca").toLowerCase();
    const SEAMS = {
      move: function (h, want, speed, dt) { return swim(h, want, speed, dt); },
      onState: function (ns) {
        s.state = ns || "cruise";
        const d = a.swimDepth || 2.6;
        // MARINE_SIT_DEEPER trims the RESTING lane only (the trailing 1.4 —
        // "nobody is being hunted right now"). rush/seize/circle are the
        // shallow, deliberate, visible states and keep their own numbers.
        s.diveWant = d * (ns === "rush" ? 1.7 : ns === "seize" ? 0.6 : ns === "circle" ? 0.85
          : (SITLOW() ? 1.61 : 1.4));
        if (CBZ.swimJaw && ns !== "rush" && ns !== "seize") { try { CBZ.swimJaw(a, 0); } catch (e) {} }
        if (ns === "seize") { s.dragT = 0; s.dragPh = 0; AUDIT.grabs++; }
      },
      onHit: function (d) {
        if (CBZ.cityAnimalStrikePlayer) { try { CBZ.cityAnimalStrikePlayer(a, d, "lunge"); } catch (e) {} }
      },
      /* THE GATE. It reaches the target only if the target is in the water AND
         this animal has actually decided. Everything upstream — the approach,
         the circle, the look — runs regardless, which is what produces an orca
         that comes over, inspects you and goes away again. */
      canReach: function (t) {
        if (!inWater(t)) return false;
        if (!HUNT()) return false;
        return s.committed === true;
      },
      seize: {
        // THE GRAB-AND-DRAG. `drag` is predatorSeize's own style: it carries
        // the victim along the attacker's heading with an irregular, working
        // speed instead of dropping it. The hold is long — an orca does not
        // let go — and the escape chance correspondingly small.
        style: DRAG() ? "drag" : "shake",
        cause: "taken by a " + label,
        qteMax: 2,
      },
    };
    /* ASK THE KIT FOR ITS BASE AND COPY IT — never for a merge. predatorKit
       caches one merged object per actor and wildlife_shark.js has already
       claimed it; merging on top would silently rewrite the shark's opts (and,
       through them, the mover marine_predation borrows). marine_predation does
       the same copy for the same reason. */
    let kit = null;
    if (typeof CBZ.predatorKit === "function") {
      let base = null;
      try { base = CBZ.predatorKit(a); } catch (e) { base = null; }
      if (base) {
        kit = {};
        for (const k in base) kit[k] = base[k];
        if (base.seize && typeof base.seize === "object") {
          const sz = kit.seize = {};
          for (const j in base.seize) sz[j] = base.seize[j];
        }
        for (const k in SEAMS) { if (k !== "seize") kit[k] = SEAMS[k]; }
        if (!kit.seize || typeof kit.seize !== "object") {
          kit.seize = {
            jaw: CBZ.creatureJawPoint ? CBZ.creatureJawPoint(a) : { x: 2.8, y: 0.75, z: 0 },
            dps: 14 + (sp.bite || 42) * 0.42, hold: 4.6, escape: 0.16,
            thrash: 1.25, medium: "water", qteMax: 2,
          };
        }
        for (const j in SEAMS.seize) kit.seize[j] = SEAMS.seize[j];
      }
    }
    s.opts = kit || {
      // DEGRADE PATH ONLY (predator.js absent or its kit flagged off). These
      // are an orca's own numbers written out, so a flag-off build cannot
      // silently lose its radii.
      senseR: 150, chumR: 300, circleR: 34, orbitR: 22, circleT: 9,
      cruiseSpeed: (sp.spd || 3.4) * 2.2, rushSpeed: (sp.spd || 3.4) * 8.0,
      bumpDmg: (sp.bite || 42) * 0.18, style: "lunge", medium: "water",
      reach: 2.6 + (sp.scale || 0.95) * 1.7, rate: 1.2, dmg: sp.bite || 33,
      canReach: SEAMS.canReach, move: SEAMS.move, onState: SEAMS.onState, onHit: SEAMS.onHit,
      seize: {
        jaw: CBZ.creatureJawPoint ? CBZ.creatureJawPoint(a) : { x: 2.8, y: 0.75, z: 0 },
        dps: 14 + (sp.bite || 42) * 0.42, hold: 4.6, escape: 0.16,
        thrash: 1.25, medium: "water", style: DRAG() ? "drag" : "shake",
        cause: SEAMS.seize.cause, qteMax: 2,
      },
    };
    if (s.opts.seize && typeof s.opts.seize === "object") {
      // The kit's archetype row is solved for a shark's bite-and-release. An
      // orca does not release: a longer hold, a smaller escape, the drag style.
      if (DRAG()) s.opts.seize.style = "drag";
      s.opts.seize.hold = Math.max(s.opts.seize.hold || 0, 4.2) * (s.bull ? 1.15 : 1);
      s.opts.seize.escape = Math.min(s.opts.seize.escape == null ? 0.16 : s.opts.seize.escape, 0.18);
      s.opts.seize.thrash = 1.25;
      s.opts.seize.cause = SEAMS.seize.cause;
    }
    return s.opts;
  }

  /* THE COMMIT DECISION, taken once every couple of seconds instead of every
     frame. A hungry animal over something already bleeding, or a pod that has
     been circling long enough to have made up its mind. Everything else gets
     looked at and left. */
  function decide(a, s, target, dist, dt) {
    s.look += dt;
    const hun = hungerOf(a);
    const near = dist < (s.opts && s.opts.circleR ? s.opts.circleR * 1.6 : 55);
    if (s.committed) {
      // it committed; it does not un-commit until the hunt itself ends
      return;
    }
    if (!near) { s.interest = Math.max(0, s.interest - dt * 0.5); return; }
    s.interest += dt * (0.35 + hun * 0.5 + (bleeding(target) ? 1.1 : 0));
    // THE BAR IS HIGH ON PURPOSE. Orcas do not eat people, and an orca that
    // grabs every swimmer it meets is a shark with a paint job.
    const bar = bleeding(target) ? 5.5 : 26;
    if (s.interest > bar && hun > 0.68) {
      s.committed = true;
      AUDIT.commits++;
      return;
    }
    // ...and it BREAKS OFF DELIBERATELY. Not "loses interest" — it inspects,
    // it decides you are not food, and it leaves. predatorDisengage is the
    // shared driver's own word for that, and it keeps the menace gauge (i.e.
    // the anti-habituation state) instead of deleting it the way a null would.
    s.bored += dt;
    if (s.bored > 22) {
      s.bored = 0; s.interest = 0; s.look = 0;
      AUDIT.breakoffs++;
      if (CBZ.predatorDisengage) { try { CBZ.predatorDisengage(a, 30); } catch (e) {} }
      s.cool = 0;                                    // and it spy-hops on the way out
    }
  }

  /* THE DRAG ITSELF. predatorSeize already carries the victim, thrashes it and
     runs the escape QTE; the one thing it cannot know is that an ORCA takes it
     UNDER and then comes back UP with it. Three beats, on a clock:

       0.0 - 1.4 s   down, hard, out of the light
       1.4 - 3.6 s   held under, thrashing side to side, blood in the water
       3.6 s +       back to the surface with it still in the mouth

     CBZ.goreChum is another block's API (systems/gore.js, being extended
     concurrently) so it is consumed defensively and the drag degrades to a
     silent one if it never lands. */
  function dragTick(a, s, dt) {
    if (!DRAG()) return;
    s.dragT += dt;
    const d = a.swimDepth || 2.6;
    if (s.dragT < 1.4) s.diveWant = d * (1.4 + s.dragT * 2.6);
    else if (s.dragT < 3.6) s.diveWant = d * 5.0;
    else s.diveWant = d * 0.45;                       // and it surfaces with it
    s.dragPh += dt * 3.1;
    s.roll = Math.sin(s.dragPh) * 0.34;               // the side-to-side thrash
    if (!s.chum && typeof CBZ.goreChum === "function") {
      const g = a.group;
      try { s.chum = CBZ.goreChum(g.position.x, g.position.y, g.position.z, 1.4, 7); AUDIT.drags++; } catch (e) { s.chum = null; }
    }
  }

  // depth track — the shark's mover already drives depth when it owns the
  // frame; this is for the frames when nothing else does (formation travel,
  // an act, the drag) and it uses the same two clamps in the same order:
  // keep the torso under FIRST, never inside the seabed LAST.
  function depth(a, s, dt, t) {
    const g = a.group;
    const surf = surfaceAt(g.position.x, g.position.z, t);
    // an ACT is a fast, deliberate move; ordinary depth is a slow drift
    /* AN ATTITUDE ACT IS TRACKED, NOT DRIFTED TOWARD. 4.5 is a ~0.22 s time
       constant, and a lobtail swings its whole arc in half a second — so the
       body lagged its own pose and the flukes only ever grazed the surface
       instead of clearing it. A ballistic arc keeps the softer number; it is
       already a smooth curve and does not need chasing. */
    /* The breath-roll at speed (s.porp) is tracked like an attitude act: at
       the resting 1.1 a 2.4 s roll lagged so far behind its own curve that the
       back never broke the surface at all. */
    const tracked = (s.act || s.porp) && !s.airborne;
    const seatK = tracked ? 9 : (s.airborne || s.act ? 4.5 : 1.1);
    s.dive += (s.diveWant - s.dive) * Math.min(1, dt * seatK);
    let y = surf - s.dive;
    const draft = a.swimDepth || 2.6;
    // THE SUBMERSION CLAMP IS LIFTED FOR AN ACT. A breach whose body may not
    // leave the water is not a breach, and a spy-hop under the surface is a
    // hovering whale. The seabed clamp below is NOT lifted — the bed always
    // wins, which is wildlife_shark.js's order and its reasoning.
    const ceil = surfCeil(a, draft);
    if (!s.airborne && y > surf - ceil) y = surf - ceil;
    if (CBZ.cityAquaticBedRestY) {
      const lift = CBZ.cityAquaticBedLift ? CBZ.cityAquaticBedLift(a.species) : scaleOf(a) * 0.9;
      const lo = CBZ.cityAquaticBedRestY(g.position.x, g.position.z, draft, lift, t, surf);
      if (y < lo) y = lo;
    }
    g.position.y += (y - g.position.y) * Math.min(1, dt * (tracked ? 13 : (s.airborne || s.act ? 7 : 3.2)));
    /* ONE WRITER OF y. When marine_predation steers an orca it moves it with
       the shark's water mover, whose depth() also eases y — toward the SHARK's
       dive target. On every frame this function ran too (a breath, a breath
       roll at speed, an act, pod travel) the two blended, and the orca's
       breath curve came out as a smear between two depths (measured: backs
       wandering from 2.5 m under to a metre out at a steady 10 m/s). This
       claims y for the next two frames; wildlife_shark.js's depth() stands
       down while the claim holds and resumes the frame it lapses. */
    a._depthClaim = 2;
  }

  // ============================================================
  //  §7. THE MEGALODON TAKEDOWN.
  //
  //  IT USED TO BE CONSUMED AND ONLY CONSUMED, and that was a real bug, found
  //  by measurement rather than by reading: the NPC-war agent staged an
  //  EIGHT-ORCA POD against a megalodon in games/battle.html and at t+52 s the
  //  megalodon was still alive. Eight is double the threshold. The cause was
  //  not the arithmetic — it was that the arithmetic was not there:
  //  games/battle.html loads the `beasts`/`bestiary` studio packs, which carry
  //  creature_combat.js and the bestiary but NOT city/marine_predation.js, so
  //  every consume in this section returned null and the headline feature of
  //  the whole block silently did not exist on that page.
  //
  //  "CONSUME IT IF PRESENT" IS ONLY HONEST IF THE ABSENT CASE ALSO WORKS.
  //  So this section now carries the whole fight itself — pick the quarry,
  //  hold a bearing, ram, stagger, unlock the finisher on the number, roll it
  //  belly-up, hold it under, drown it — and STANDS DOWN COMPLETELY when
  //  city/marine_predation.js is loaded (one check: CBZ.marineRelation). Two
  //  implementations never run at once; the second one only exists so the
  //  feature cannot vanish with a script tag.
  //
  //  THE NUMBERS ARE THE SAME NUMBERS. Both derivations solve time-to-kill
  //  each way off hp/bite/scale with size on both sides, so a monster meg
  //  beats a pod that would kill an average one and a pod of big bulls beats a
  //  meg a small pod could not — and, for the authored rows, both say FOUR.
  //
  //  AND IT HAS TO RESOLVE ON A WATCHABLE TIMESCALE. A player who parks a boat
  //  and watches a pod work a megalodon must see it END — tens of seconds, not
  //  minutes. Two things buy that, and both are corrections of how a naive pod
  //  behaves rather than damage inflation:
  //
  //    1. EVERY MEMBER ATTACKS. A pod that passes one commit token round is a
  //       pod whose eight members do the damage of one; real orcas take turns
  //       committing, but the others are not idling — they are harrying from
  //       their own bearings. So the turn-taking here is a PHASE OFFSET on a
  //       shared cadence, not a queue, and eight orcas genuinely hit eight
  //       times as often as one.
  //    2. THE FINISHER IS ONE-WAY. Once the roll begins it runs to the death;
  //       it cannot re-enter its own first phase, which is the failure mode
  //       that produces exactly the symptom above — constant pressure and no
  //       death. `_orcaRoll` is set once, ticked from one place, and the last
  //       frame of it is lethal.
  //
  //  CBZ.orcaTakedown() is the probe, and it does not assert any of this: it
  //  runs the fight's OWN numbers forward on a fixed step and reports how many
  //  seconds it takes and how many orcas die doing it. That is what the
  //  before/after table prints.
  // ============================================================
  const MOB = {
    SCAN: 1.3,          // s between quarry re-scans, per orca
    R: 300,             // u — a quarry further than this is not our problem
    RAM_EVERY: 2.2,     // s — ONE member's ram cadence (they phase, not queue)
    RAM_K: 2.0,         // ram damage = dpsAgainst x this
    LAND: 0.62,         // fraction of ram attempts that actually connect
    ROLL_HP: 0.35,      // quarry hp fraction that unlocks the finisher
    ROLL_S: 4.6,        // s the roll-over takes, end to end
    BREAK_HP: 0.50,     // below this and short-handed, a member leaves
    MOB_MAX: 3.0,       // a pod's quarry may be at most this x its own scale (a 16 m megalodon over a 6.6 m cow is 2.74)
  };

  function hpOf(a) { return Math.max(1, a.maxHp || (a.species && a.species.hp) || 100); }
  /* WHAT THIS ANIMAL DOES PER SECOND, from the shared kit when predator.js is
     loaded and from the bestiary row when it is not — so the number is the
     same one the strike driver will actually apply either way. */
  function dpsOf(a) {
    const sp = a.species || {};
    if (typeof CBZ.predatorKit === "function") {
      let k = null;
      try { k = CBZ.predatorKit(a); } catch (e) { k = null; }
      if (k && k.dmg > 0 && k.rate > 0) return k.dmg / k.rate;
    }
    return (sp.bite || 10) / 1.4;
  }
  // THE ONE EXPRESSION IN WHICH SIZE MATTERS BOTH WAYS: a bigger attacker hits
  // harder (^1.6, a linear-dimension bite force) and a bigger defender soaks
  // more (^2.2, its mass). Individual size only — the species constant is
  // already inside dpsOf and hpOf, and multiplying it in twice is the classic
  // way this kind of ladder goes quietly wrong.
  function dpsAgainst(att, def) {
    return dpsOf(att) * Math.pow(sizeOf(att), 1.6) / Math.pow(sizeOf(def), 2.2);
  }
  /* HOW MANY DOES IT TAKE — closed form, no actor needed, no species name.
     ratio = ttk(pod member -> quarry) / ttk(quarry -> pod member). One spare
     over the break-even, because a fight is not an average. */
  function neededFallback(orca, quarry) {
    const ttkA = hpOf(quarry) / Math.max(0.01, dpsAgainst(orca, quarry));
    const ttkB = hpOf(orca) / Math.max(0.01, dpsAgainst(quarry, orca));
    const ratio = ttkA / Math.max(0.01, ttkB);
    if (!isFinite(ratio) || ratio <= 0) return 12;
    const n = ratio >= 1 ? Math.ceil(ratio) + 1 : Math.max(1, Math.ceil(ratio));
    return clamp(n, 1, 12);
  }
  function neededFor(orca, quarry) {
    if (typeof CBZ.marinePodNeeded === "function") {
      try { const n = +CBZ.marinePodNeeded(orca, quarry); if (n > 0) return n; } catch (e) {}
    }
    return neededFallback(orca, quarry);
  }

  /* THE FORWARD SIM. Not a model of the fight — the fight's own numbers, on a
     quarter-second step, with the quarry biting back and killing members as it
     goes. It answers the only question that matters about this feature: DOES
     IT END, and how long does the player have to watch. Pure arithmetic, no
     actors moved, no allocation beyond one result object per call. */
  function simulate(orca, quarry, n) {
    const perRam = dpsAgainst(orca, quarry) * MOB.RAM_K;
    const back = dpsAgainst(quarry, orca);
    const floor = hpOf(quarry) * MOB.ROLL_HP;
    const need = neededFor(orca, quarry);
    const n0 = Math.max(1, n | 0);
    let hpQ = hpOf(quarry), alive = n0, lost = 0, left = 0;
    let hpMe = hpOf(orca), t = 0, rolled = false;
    const STEP = 0.25, CAP = 240;
    while (t < CAP) {
      t += STEP;
      let dmg = (alive * perRam * MOB.LAND / MOB.RAM_EVERY) * STEP;
      // THE FLOOR IS THE STALEMATE, and it is what makes "three is a grinding
      // draw" a rule rather than a hope: a pod short of the number can harry an
      // apex, bleed it and hold it down to a third of its health, and can never
      // do the last third — that is the roll-over's job and the roll-over is
      // gated on numbers. Without this a big enough grind wins by attrition and
      // the whole three-step curve collapses into "more is faster".
      if (alive < need) dmg = Math.min(dmg, Math.max(0, hpQ - floor));
      hpQ -= dmg;
      if (hpQ <= floor + 1e-6 && alive >= need) { rolled = true; t += MOB.ROLL_S; hpQ = 0; break; }
      if (hpQ <= 0) break;
      // the quarry works ONE of them at a time
      hpMe -= back * STEP;
      if (hpMe <= 0) {
        // short-handed, a member that is losing BREAKS OFF rather than dying —
        // the owner's "one orca takes a bite, breaks off bleeding and retreats"
        if (alive < need) left++; else lost++;
        alive--; hpMe = hpOf(orca);
      }
      if (alive <= 0) break;
    }
    const killed = hpQ <= 0;
    let verdict;
    if (killed) verdict = "kills";
    else if (n0 < Math.max(2, Math.ceil(need * 0.5))) verdict = "loses";
    else verdict = "stalemate";
    return {
      seconds: Number(t.toFixed(1)), killed: killed, rolled: rolled,
      casualties: lost, withdrew: left, survivors: Math.max(0, alive),
      quarryHpPct: Number((100 * Math.max(0, hpQ) / hpOf(quarry)).toFixed(1)),
      verdict: verdict,
    };
  }

  /* THE PROBE. `podOverride` lets a stager ask "what would N of them do"
     without assembling N animals; everything else is read off the two actors.
     `enabled` is not decoration — with the block reverted this fight does not
     happen at all, and a report that printed the arithmetic anyway would be
     claiming a kill that no player would ever see. */
  function takedown(orca, quarry, podOverride) {
    if (!orca || !quarry) return null;
    const needed = neededFor(orca, quarry);
    const s = orca._orca || ensure(orca);
    const have = Math.max(1, (podOverride | 0) || s.podN || 1);
    const sim = simulate(orca, quarry, have);
    // the STATED curve — one loses, two or three grind, enough kill — and the
    // SIMULATED one, side by side, so a disagreement is visible rather than
    // buried. `verdict` is the sim's, because the sim is what actually happens.
    const stated = have >= needed ? "kills"
      : (have >= Math.max(2, Math.ceil(needed * 0.5)) ? "stalemate" : "loses");
    return {
      needed: needed, have: have, verdict: sim.verdict, stated: stated,
      seconds: sim.seconds, killed: sim.killed, rolled: sim.rolled,
      casualties: sim.casualties, withdrew: sim.withdrew, survivors: sim.survivors,
      quarryHpPct: sim.quarryHpPct,
      enabled: POD(),
      source: typeof CBZ.marinePodNeeded === "function" ? "marine_predation" : "wildlife_orca",
      driver: typeof CBZ.marineRelation === "function" ? "marine_predation" : "wildlife_orca",
      rollOver: typeof CBZ.creatureTonicRoll === "function",
      ram: typeof CBZ.creatureFight === "function",
    };
  }

  // ============================================================
  //  §7b. THE MOB ITSELF — the degrade path, and the reason the feature cannot
  //  vanish with a script tag. Stands down entirely when marine_predation.js
  //  is loaded; there is never a frame in which both drive the same animal.
  // ============================================================
  function mobOwnedElsewhere() { return typeof CBZ.marineRelation === "function"; }

  function hurt(target, dmg, by, cause) {
    if (!target || target.dead || !(dmg > 0)) return;
    if (typeof CBZ.cityWildlifeHit === "function") {
      _hit.head = false; _hit.point = null; _hit.dir = null; _hit.from = by || null;
      try { CBZ.cityWildlifeHit(target, dmg, _hit, cause); return; } catch (e) {}
    }
    if (typeof CBZ.hurtWorldActor === "function") {
      try { CBZ.hurtWorldActor(target, dmg, by); return; } catch (e) {}
    }
    // LAST RESORT, and it is a real one: in a studio page there may be no
    // damage bus at all, and a takedown that cannot kill because nobody
    // published a killer is exactly the failure this section was written for.
    target.hp = (target.hp == null ? hpOf(target) : target.hp) - dmg;
    if (target.hp <= 0 && !target.dead) {
      target.hp = 0; target.dead = true;
      if (typeof CBZ.wildlifeDeathTumble === "function") { try { CBZ.wildlifeDeathTumble(target); } catch (e) {} }
    }
  }
  const _hit = { head: false, point: null, dir: null, from: null };

  function mobbable(a, o) {
    if (!o || o === a || o.dead || o.tamed || o.ridden) return false;
    const sp = o.species;
    if (!sp || !sp.aquatic || sp.id === "orca") return false;
    if (!(sp.danger > 0) || !(sp.bite > 0)) return false;      // no teeth, no fight
    const mine = (a.species && a.species.scale) || 0.95;
    return (sp.scale || 1) <= mine * MOB.MOB_MAX;
  }
  function pickQuarry(a, s, dt) {
    s.mobT -= dt;
    if (s.quarry && !s.quarry.dead && s.quarry.group) {
      const q = s.quarry.group.position, p = a.group.position;
      if (Math.hypot(q.x - p.x, q.z - p.z) < MOB.R * 1.5) return s.quarry;
      // IT GOT AWAY. Dropping the reference matters beyond tidiness: orcaBrain
      // widens its own sim radius to FIGHT_R while a quarry is held, so a stale
      // pointer would keep this animal thinking at 1500 u forever.
      s.quarry = null;
    }
    if (s.mobT > 0) return null;
    s.mobT = MOB.SCAN;
    const list = actorList();
    if (!list) return (s.quarry = null);
    const p = a.group.position;
    let best = null, bd2 = MOB.R * MOB.R;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!mobbable(a, o) || !o.group) continue;
      const dx = o.group.position.x - p.x, dz = o.group.position.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bd2) { bd2 = d2; best = o; }
    }
    return (s.quarry = best);
  }

  function ramOptsFor(a, s) {
    if (s.ramOpts) return s.ramOpts;
    // the pass is a BITE now (creature_combat's bite_flank: jaws on the bite
    // curve, drive capped at the quarry's surface); ?bitepass=off restores
    // the old shut-mouth ram. Same numbers either way — the stagger is the
    // mechanic, the mouth is the read.
    const bite = typeof CBZ.creatureBitePass === "function" ? !!CBZ.creatureBitePass() : true;
    const o = s.ramOpts = {
      style: bite ? "bite_flank" : "ram_flank", seize: false, reach: 0, dmg: 0,
      speed: (s.opts && s.opts.rushSpeed > 0) ? s.opts.rushSpeed * 0.85 : 12,
      rate: MOB.RAM_EVERY,
      onHit: function () {
        const q = s.quarry;
        if (!q || q.dead) return;
        /* THE SAME FLOOR THE FORWARD SIM USES. A pod short of the number can
           bleed an apex down to a third and no further; the last third is the
           roll-over's, and the roll-over is gated on numbers. Two places would
           be two answers, so both read MOB.ROLL_HP and neededFor(). */
        let dmg = dpsAgainst(a, q) * MOB.RAM_K;
        if ((s.mobHave || 1) < (s.mobNeed || 1)) {
          dmg = Math.min(dmg, Math.max(0, (q.hp == null ? hpOf(q) : q.hp) - hpOf(q) * MOB.ROLL_HP));
        }
        hurt(q, dmg, a, (bite ? "bitten" : "rammed") + " by a pod of orcas");
        if (typeof CBZ.predatorStagger === "function") {
          try { CBZ.predatorStagger(q, 1.15); } catch (e) {}
        }
        if (typeof CBZ.creatureFlinch === "function") { try { CBZ.creatureFlinch(q); } catch (e) {} }
        const qp = q.pos || (q.group && q.group.position);
        if (qp) {
          if (CBZ.waterSplashAt) {
            try { CBZ.waterSplashAt(qp.x, surfaceAt(qp.x, qp.z, clock()), qp.z, 1.6 + scaleOf(a) * 0.6); } catch (e) {}
          }
          if (CBZ.goreBloom) { try { CBZ.goreBloom(qp.x, (qp.y || 0) + 0.4, qp.z, { amount: 0.7 }); } catch (e) {} }
        }
        AUDIT.rams = (AUDIT.rams || 0) + 1;
      },
    };
    // creatureFight moves by (actor, dx, dz, step, dt); the shark's water
    // mover takes (actor, heading, speed, dt). Convert (see marine_predation's
    // ramOpts for what handing it straight across did).
    const mv = moveOf(a);
    if (mv) o.move = function (h, dx, dz, step, dt) { return mv(h, Math.atan2(dz, dx), dt > 0 ? step / dt : 0, dt); };
    return o;
  }
  // HOW LONG IS THIS ANIMAL, in world metres, cached on the actor (the quarry
  // has no _orca scratch of its own). Only ever used for spacing — the bearing
  // ring and the ram's contact reach — so a proportional estimate off the
  // species' authored scale is the right cost. An exact bounding-box measure
  // would be a Box3 per actor and this is called from a per-frame path.
  function bodyLenOf(a) {
    if (a._orcaLen > 0) return a._orcaLen;
    const orcaLike = !!(a.species && a.species.id === "orca");
    return (a._orcaLen = (orcaLike ? PLAN_LEN : 4.4) * scaleOf(a));
  }

  /* THE ROLL-OVER. A shark held upside down goes into tonic immobility and
     stops fighting; that is how a pod actually kills one, and it is the
     animation that makes this feature.

     IT IS ONE-WAY. `_orcaRoll` is written once, ticked from exactly one place,
     and its last frame is lethal. A finisher that can re-enter its own first
     phase produces constant pressure and no death — which is the precise
     symptom the eight-orca measurement reported, so the guard is not
     defensive tidiness, it is the bug. */
  const ROLLING = [];
  function beginRoll(a, q) {
    if (q._orcaRoll || q._mpRoll) return false;
    const s = a._orca;
    q._orcaRoll = { by: a, t: 0, dur: MOB.ROLL_S, side: h01(homeOf(a).x, homeOf(a).z, 0x0CA1) > 0.5 ? 1 : -1 };
    s.rolling = q;
    if (ROLLING.indexOf(q) < 0 && ROLLING.length < 8) ROLLING.push(q);
    AUDIT.rolls = (AUDIT.rolls || 0) + 1;
    if (typeof CBZ.predatorStagger === "function") { try { CBZ.predatorStagger(q, MOB.ROLL_S + 1.5); } catch (e) {} }
    if (typeof CBZ.creatureEndAttack === "function") { try { CBZ.creatureEndAttack(q); } catch (e) {} }
    return true;
  }
  function stepRoll(a, s, dt) {
    const q = s.rolling;
    if (!q || q.dead || !q._orcaRoll || q._orcaRoll.by !== a) {
      if (q && q._orcaRoll && q._orcaRoll.by === a) q._orcaRoll = null;
      s.rolling = null;
      return false;
    }
    const R = q._orcaRoll;
    R.t += dt;
    const p = clamp(R.t / R.dur, 0, 1);
    // ride it over from the flank, jaws ON the pectoral: the station is the
    // orca's own bite point plus a slice of the quarry's beam, so the mouth
    // grips the fin line and the two bodies never share the same water
    const hp = a.group.position, tp = q.group && q.group.position;
    if (tp) {
      const face = (q.heading != null) ? q.heading : -q.group.rotation.y;
      const br = face + R.side * 1.35;
      const mouth = a.group.userData && a.group.userData.aquaticMouth;
      const jawFwd = (mouth && mouth.bite && mouth.bite.x > 0)
        ? mouth.bite.x * ((a.group.scale && a.group.scale.x) || 1)
        : bodyLenOf(a) * 0.5;
      const rr = jawFwd + bodyLenOf(q) * 0.09;
      const k = Math.min(1, dt * 3.2);
      hp.x += (tp.x + Math.cos(br) * rr - hp.x) * k;
      hp.z += (tp.z + Math.sin(br) * rr - hp.z) * k;
      hp.y += ((tp.y || 0) + 0.4 - hp.y) * k;
      a.heading = Math.atan2(tp.z - hp.z, tp.x - hp.x);
      if (CBZ.faceAnimalHeading) { try { CBZ.faceAnimalHeading(a.group, a.heading); } catch (e) {} }
      if (CBZ.swimJaw) { try { CBZ.swimJaw(a, 0.7); } catch (e) {} }
    }
    hurt(q, dpsAgainst(a, q) * 2.4 * dt, a, "drowned by a pod of orcas");
    if (p >= 1 || q.dead) {
      // THE LAST FRAME IS LETHAL. Not "a lot of damage" — the kill, so the
      // sequence cannot end with the animal alive and the pod starting over.
      if (!q.dead) hurt(q, hpOf(q) * 2, a, "drowned by a pod of orcas");
      q._orcaRoll = null; s.rolling = null;
      AUDIT.kills = (AUDIT.kills || 0) + 1;
      if (CBZ.swimJaw) { try { CBZ.swimJaw(a, 0); } catch (e) {} }   // let go
      return false;
    }
    return true;
  }
  // the inversion itself, applied LAST (see the 47.2 pass): wildlife.js's
  // animateSwim writes rotation.x every frame and would otherwise undo it on
  // whichever iteration happened to come later.
  function tonicPass(dt) {
    for (let i = ROLLING.length - 1; i >= 0; i--) {
      const q = ROLLING[i];
      const R = q && q._orcaRoll;
      if (!q || !R) {
        // A DEAD ONE KEEPS THE POSE: it died belly-up, and putting it back the
        // right way up on the frame it stops being rolled is the worst read
        // this could produce.
        if (q && !q.dead && typeof CBZ.creatureTonicClear === "function") {
          try { CBZ.creatureTonicClear(q); } catch (e) {}
        }
        ROLLING.splice(i, 1);
        continue;
      }
      if (typeof CBZ.creatureTonicRoll === "function") {
        try { CBZ.creatureTonicRoll(q, clamp(R.t / R.dur, 0, 1), dt); } catch (e) {}
      } else if (q.group) {
        // no animation owner in this page: do the inversion plainly rather
        // than silently not rolling anything over
        q.group.rotation.x = Math.PI * clamp(R.t / R.dur, 0, 1);
      }
    }
  }

  /* ONE MEMBER'S FRAME OF THE MOB. Returns true when it owns the transform. */
  function mobStep(a, s, dt, dist) {
    if (mobOwnedElsewhere() || !POD()) return false;
    if (s.rolling) { if (stepRoll(a, s, dt)) return true; }
    if (a._orcaRoll) return false;                       // I am the one being rolled

    // RETREATING: hurt and short-handed. "One orca loses. It should visibly
    // lose: take a bite, break off bleeding, and retreat."
    if (s.retreat > 0) {
      s.retreat -= dt;
      s.state = "disengage";
      const q = s.quarry;
      if (q && q.group) {
        const away = Math.atan2(a.group.position.z - q.group.position.z,
          a.group.position.x - q.group.position.x);
        swim(a, away, (a._spd0 || a.spd || 3.4) * 2.6, dt);
      } else swim(a, a.heading, (a._spd0 || a.spd || 3.4) * 2.2, dt);
      if (!s.chum && typeof CBZ.goreChum === "function") {
        try { s.chum = CBZ.goreChum(a.group.position.x, a.group.position.y, a.group.position.z, 1.0, 8); } catch (e) {}
      }
      if (s.retreat <= 0) { s.quarry = null; s.mobT = 8; }
      return true;
    }

    const q = pickQuarry(a, s, dt);
    if (!q || !q.group) return false;
    const qp = q.group.position, p = a.group.position;
    const d = Math.hypot(qp.x - p.x, qp.z - p.z);
    if (d > MOB.R) return false;

    const need = neededFor(a, q);
    const have = Math.max(1, s.podN || 1);
    s.mobNeed = need; s.mobHave = have;

    // BREAK OFF DELIBERATELY when it is losing and short-handed.
    if (a.hp != null && a.hp < hpOf(a) * MOB.BREAK_HP && have < need) {
      s.retreat = 9;
      AUDIT.breakoffs++;
      return true;
    }

    // THE FINISHER, gated on the ONE comparison that decides the feature.
    if ((q.hp || hpOf(q)) <= hpOf(q) * MOB.ROLL_HP && have >= need &&
        !q._orcaRoll && !q._mpRoll && d < bodyLenOf(q) * 0.9 + bodyLenOf(a) * 0.6) {
      if (beginRoll(a, s.quarry = q)) return true;
    }

    /* STATION, THEN RAM. The bearing slot comes from the pod sweep, so the
       members genuinely surround it and it cannot face them all; the ram
       cadence is creature_combat's own (opts.rate), phased per member off the
       spawn hash so eight orcas hit eight times as often as one instead of
       queueing behind a single commit token. */
    const slot = s.slot | 0;
    const bearing = (slot / Math.max(1, have)) * Math.PI * 2 +
      h01(homeOf(a).x, homeOf(a).z, 0x0CA2) * 0.9;
    const ring = bodyLenOf(q) * 0.62 + bodyLenOf(a) * 0.42;
    const face = (q.heading != null) ? q.heading : -q.group.rotation.y;
    const bx = qp.x + Math.cos(face + bearing) * ring;
    const bz = qp.z + Math.sin(face + bearing) * ring;

    const toMe = Math.atan2(p.z - qp.z, p.x - qp.x);
    const onFlank = Math.abs(shortest(toMe - face)) > 0.85;
    const inRange = d < ring * 1.9;
    s.state = "mob";

    /* AND THE QUARRY BITES BACK — which it otherwise would not, and that is
       not a detail. In this path city/marine_predation.js is absent by
       definition, so nothing in the game is driving the megalodon against an
       ORCA: it is hunting the player, or it is wandering. A pod attacking a
       punching bag always wins eventually, and the whole three-step curve the
       owner asked for depends on the other side hurting somebody. So the
       animal that is DRIVING this fight also resolves the quarry's answer to
       it, on the quarry itself, focused on ONE member at a time — an apex that
       divides its attention between eight is an apex that kills none of them,
       and taking a bite is precisely how a lone orca is supposed to lose. */
    q._orcaFocusT = (q._orcaFocusT || 0) - dt;
    if (q._orcaFocusT <= 0 || !q._orcaFocus || q._orcaFocus.dead) {
      q._orcaFocus = a; q._orcaFocusT = 2.2;
    }
    if (q._orcaFocus === a && inRange && !q._orcaRoll && !q.dead) {
      hurt(a, dpsAgainst(q, a) * dt, q,
        "killed by a " + String((q.species && (q.species.name || q.species.id)) || "shark").toLowerCase());
      if (a.dead) return false;
    }
    if (typeof CBZ.creatureFight === "function" && onFlank && inRange) {
      const o = ramOptsFor(a, s);
      o.reach = bodyLenOf(q) * 0.55 + bodyLenOf(a) * 0.42;
      o.targetRad = bodyLenOf(q) * 0.095;   // ≈ the hull's half-beam off its length
      o.dmg = dpsAgainst(a, q) * MOB.RAM_K;
      try { CBZ.creatureFight(a, q, dt, o); } catch (e) {}
      if (a._atkAnim >= 0) return true;                  // the swing owns the frame
    }
    // hold the bearing (or close on it)
    const want = Math.atan2(bz - p.z, bx - p.x);
    const gap = Math.hypot(bx - p.x, bz - p.z);
    const cruise = (a._spd0 || a.spd || 3.4) * 2.2;
    swim(a, gap > ring * 0.25 ? want : face, clamp(cruise * (0.6 + gap / (ring * 2)), cruise * 0.5, cruise * 3), dt);
    s.diveWant = Math.max(0.4, (qp.y != null ? surfaceAt(p.x, p.z, clock()) - qp.y : (a.swimDepth || 2.6)));
    return true;
  }

  // ============================================================
  //  §8. THE DRIVE. One function. Returns true when this file owns the actor's
  //  transform for the frame — the same contract CBZ.sharkBrain already has
  //  with wildlife.js, so nothing downstream changes.
  // ============================================================
  function orcaBrain(a, dt, P) {
    if (!a || !(dt > 0) || a.dead || a.tamed || a.ridden) return false;
    if (!isOrca(a)) return false;
    const g = a.group;
    if (!g) return false;

    // ---- THE DISTANCE GATE. Two hypots and out. -----------------------------
    const dist = P ? Math.hypot(g.position.x - P.x, g.position.z - P.z) : 1e9;
    // A FIGHT ALREADY RUNNING KEEPS RUNNING FURTHER OUT. Cutting a takedown
    // off at the ordinary sim radius would leave a half-rolled megalodon
    // frozen belly-up the moment the player's boat drifted 900 u away.
    const busyFar = !!(a._orca && (a._orca.quarry || a._orca.rolling || a._orca.retreat > 0));
    if (dist > (busyFar ? FIGHT_R : SIM_R)) return false;

    const s = ensure(a);
    applyIdentity(a, s);
    s.owned = false;
    s.tick = FRAME;
    const t = clock();

    // A BODY BEING HELD, OR BEING ROLLED BELLY-UP BY marine_predation, IS NOT
    // TRAVELLING AND IS NOT SPY-HOPPING. Drop the act rather than freezing it
    // half-played — a whale stuck at 70 degrees nose-up is the worst read this
    // file could produce.
    if (a._seizedBy || a._mpRoll) {
      if (s.act) endAct(s);
      s.lift = 0; s.pitch = 0; s.roll = 0; s.airborne = false;
      proxy(a, s, dist, dt);
      return false;
    }

    /* WHO IS AROUND ME. Throttled to POD_SCAN, and it has to run BEFORE the
       mob: the finisher is gated on how many of us there are, so a pod that
       has not counted itself yet would report one member and never unlock. */
    if (POD()) podScan(a, s, dt);

    /* THE MOB OUTRANKS EVERYTHING. A pod working a megalodon is the headline
       of this whole feature; nothing about a boat, a breath or a formation is
       allowed to interrupt it. It stands down instantly when
       city/marine_predation.js is loaded — that file owns animal-vs-animal at
       sea and this is only its degrade path (see §7b). */
    if (mobStep(a, s, dt, dist)) {
      if (s.act) endAct(s);
      s.lift = 0; s.airborne = false; s.porp = false;
      depth(a, s, dt, t);
      if (CBZ.faceAnimalHeading) { try { CBZ.faceAnimalHeading(g, a.heading); } catch (e) {} }
      s.owned = true;
      proxy(a, s, dist, dt);
      return true;
    }

    /* THE REST OF THE PRIORITY LADDER, and the order is the whole design.

       A COMMITTED ORCA DOES NOT BREACH. Once it has decided, the hunt owns the
       animal outright — an act firing over a rush would read as the animal
       forgetting what it was doing, which is precisely the "loses interest"
       failure §6 exists to avoid. Everything SHORT of a commit is the opposite:
       the acts run first, because an orca that comes over, spy-hops at your
       boat and leaves is the behaviour, not an interruption of one. */
    const busy = s.committed || s.state === "rush" || s.state === "seize";
    const acting = busy ? false : actTick(a, s, dt, dist);
    if (busy && (s.act || s.porp)) { endAct(s); s.lift = 0; s.airborne = false; s.porp = false; }

    // ---- THE HUNT (shared driver, orca gate) --------------------------------
    let owned = false;
    const hunt = CBZ.predatorHunt, player = CBZ.player;
    if (HUNT() && typeof hunt === "function" && P && player && !player.dead && !s.calf && !acting) {
      const opts = optsFor(a, s);
      decide(a, s, player, dist, dt);
      let st = null;
      try { st = hunt(a, player, dt, opts); } catch (e) { st = null; }
      if (st && st !== "cruise") {
        // predatorHunt calls opts.onState itself on every transition — the
        // SEAMS closure above is that callback, and it is the one place the
        // dive target and the jaw are written. Calling it a second time from
        // here would be the "two mirrored expressions that can disagree" bug
        // wildlife_shark.js's header names.
        s.state = st;
        // MARKERS FOR FREE: systems/markers.js lights the HUD off a.state, and
        // an orca that is only LOOKING at you must not paint a threat blip —
        // that is the difference the whole §6 gate exists to express.
        if (st === "rush" || st === "seize") a.state = "charge";
        else if (s.committed && (st === "circle" || st === "bump")) a.state = "stalk";
        else a.state = "wander";
        if (st === "seize") dragTick(a, s, dt);
        // showing the animal: an orca is not a withheld monster, it is a thing
        // that comes to look at you, so the body draws far more freely than a
        // shark's does.
        g.visible = dist < (opts.senseR || 150) * 1.1 || st === "rush" || st === "seize";
        owned = true;
      } else if (s.state !== "cruise") {
        s.state = "cruise";
        s.committed = false;
        if (s.chum && typeof CBZ.goreChumStop === "function") { try { CBZ.goreChumStop(s.chum); } catch (e) {} }
        s.chum = null;
      }
    }

    // ---- POD TRAVEL (only when nothing more urgent owns the animal) ---------
    if (!owned && POD()) {
      s.formT -= dt;
      if (s.formT <= 0) {
        s.formT = 45 + h01(g.position.x, g.position.z, 0x0C90) * 60;
        s.formation = ((s.formation + 1 + ((h01(g.position.x, g.position.z, 0x0C91) * 2) | 0)) % 3) | 0;
      }
      /* A CALF SWIMS IN ITS MOTHER'S SLIPSTREAM. Just behind and beside her,
         inside the water she has already moved — the single best thing you can
         put in this ocean, and it is one station offset. */
      const lead = s.calf && s.mother ? s.mother : s.matriarch;
      if (lead && lead.group) {
        const ls = ensure(lead);
        const leadLen = PLAN_LEN * scaleOf(lead);
        let ox, oz;
        if (s.calf) {
          ox = -leadLen * 0.62;
          oz = leadLen * (h01(homeOf(a).x, homeOf(a).z, 0x0C92) > 0.5 ? 0.30 : -0.30);
          s.formation = ls.formation;
        } else {
          const st2 = station(s, leadLen, t);
          ox = st2.x; oz = st2.z;
        }
        const lh = lead.heading || 0;
        const cx = Math.cos(lh), cz = Math.sin(lh);
        const wx = lead.group.position.x + ox * cx - oz * cz;
        const wz = lead.group.position.z + ox * cz + oz * cx;
        const ddx = wx - g.position.x, ddz = wz - g.position.z;
        const d = Math.hypot(ddx, ddz);
        /* HER PACE, NOT A CONSTANT. Station-keeping used to run at a fixed
           2 x spd (6.8 m/s) whatever she was doing, so a pod whose matriarch
           had slowed to rest kept surging past her and circling back. The
           pace is her MEASURED speed (proxy() eases it off her real
           displacement); a member off its station adds a closing term that
           grows with the gap and is capped, so a laggard sprints (and, over
           5.2 m/s, porpoises — which is exactly what a travelling orca that
           is catching up does) and one on station simply swims beside her. */
        const pace = Math.max(1.2, ls.spd > 0 ? ls.spd : (a._spd0 || 3.4) * 1.3);
        if (d > leadLen * 0.22) {
          const want = Math.atan2(ddz, ddx);
          const spd = clamp(pace * (0.8 + d / (leadLen * 3)), pace * 0.6, pace + 6);
          swim(a, want, spd, dt);
          owned = true;
        } else {
          swim(a, lh, pace, dt);
          owned = true;
        }
        // MARINE_SIT_DEEPER: the pod's station-keeping depth, one notch lower.
        s.diveWant = (a.swimDepth || 2.6) * (s.calf ? 1.05 : 1.35) * (SITLOW() ? 1.15 : 1);
      }
    }

    if (owned || acting) {
      depth(a, s, dt, t);
      if (CBZ.faceAnimalHeading) { try { CBZ.faceAnimalHeading(g, a.heading); } catch (e) {} }
      s.owned = true;
    }
    proxy(a, s, dist, dt);
    return s.owned;
  }

  // ============================================================
  //  THE WRAP. Capture-and-wrap of CBZ.sharkBrain — the same pattern
  //  marine_predation.js uses on it one script tag later, so the chain that
  //  actually runs is marine -> orca -> shark. Re-armed lazily because script
  //  order is not ours to depend on.
  //
  //  ORCAS NEVER FALL THROUGH TO THE SHARK'S BRAIN WITH dt > 0, and that is
  //  deliberate: sharkBrain draws its own fin/wake/shadow proxy from inside
  //  itself, so letting it run for an orca would put a second, shark-shaped
  //  dorsal on top of this file's own — the exact "another fin above the fin"
  //  bug wildlife_shark.js's header spends a paragraph on. It IS called once
  //  with dt = 0, which is a pure ensure: it builds a._shark (and with it the
  //  ONE water mover this file borrows) and moves nothing.
  // ============================================================
  /* AM I IN THE CHAIN, NOT AM I ON TOP. This test used to be
     `CBZ.sharkBrain === wrapped`, and city/marine_predation.js asks the same
     question from its own per-frame pass at 47.15 — so each file saw the
     other's wrapper on top, concluded it had been displaced, and wrapped
     again. Two closures per frame, forever, until the call stack ran out
     mid-match. See the long note in marine_predation.js:1507. Each link now
     carries its owner and its fall-through, and installWrap walks the chain
     looking for itself; a genuinely new CBZ.sharkBrain (wildlife_shark.js
     re-publishing) still re-arms it exactly once. */
  const BRAIN_LINK = "wildlife_orca";
  let orig = null, wrapped = null;
  function installWrap() {
    for (let f = CBZ.sharkBrain, n = 0; typeof f === "function" && n < 64; f = f._brainNext, n++) {
      if (f._brainLink === BRAIN_LINK) return;
    }
    orig = (typeof CBZ.sharkBrain === "function") ? CBZ.sharkBrain : null;
    wrapped = function (a, dt, P) {
      if (!isOrca(a)) return orig ? orig(a, dt, P) : false;
      if (orig && !a._shark) { try { orig(a, 0, P); } catch (e) {} }
      try { return orcaBrain(a, dt, P); } catch (e) { return false; }
    };
    wrapped._brainLink = BRAIN_LINK;
    wrapped._brainNext = orig;
    CBZ.sharkBrain = wrapped;
  }
  installWrap();

  /* THE PASS. onUpdate(47.2): AFTER wildlife.js's tick (47.1) — which is where
     animateSwim writes roll and pitch — and after marine_predation's own
     47.15, so a pose written here survives every one of them. It also drives
     the surface proxy for orcas this file did NOT own that frame (one being
     rolled by marine_predation still has to keep its dorsal and its spout),
     which is the reason the proxy is not simply called from the brain.

     DISTANCE-GATED HARD: an orca 8 km away costs one species compare and two
     Math.hypot calls. */
  if (CBZ.onUpdate) {
    CBZ.onUpdate(47.2, function (dt) {
      if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
      if (!(dt > 0)) return;
      FRAME++;
      installWrap();
      tonicPass(dt);
      const list = actorList();
      if (!list) return;
      const P = (CBZ.player && CBZ.player.pos) || null;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || !a.species || a.species.id !== "orca" || !a.group) continue;
        const s = a._orca;
        if (a.dead) { if (s && s.root) dropProxy(a); continue; }
        const d = P ? Math.hypot(a.group.position.x - P.x, a.group.position.z - P.z) : 1e9;
        if (d > PROXY_R * 1.2) {
          if (s && s.root && s.root.visible) s.root.visible = false;
          if (s && s.spout && s.spout.visible) s.spout.visible = false;
          continue;
        }
        const st = s || ensure(a);
        /* NOBODY TICKED THIS ORCA THIS FRAME. Two reasons, and they want
           opposite answers:

             marine_predation.js took the actor for a fight  -> stand down, and
                drop any half-played act rather than freezing it (a whale stuck
                at seventy degrees nose-up is the worst read in this file).
             THE HOST HAS NO wildlife.js AT ALL          -> tick it HERE.

           The second case is why the eight-orca pod in games/battle.html did
           nothing: that page loads the bestiary and the combat driver but no
           wildlife engine, so CBZ.sharkBrain — the seam this file wraps — is
           never called by anybody and every behaviour in this file was dead
           code on that page. A block that only works inside one host is a
           block that silently does not ship. */
        if (st.tick !== FRAME - 1 && st.tick !== FRAME) {
          let ticked = false;
          if (!a._mpRoll && !a._seizedBy && typeof CBZ.sharkBrain !== "function") {
            try { ticked = orcaBrain(a, dt, P); } catch (_e) { ticked = false; }
          } else if (!a._mpRoll && !a._seizedBy && !CBZ.cityWildlife) {
            try { ticked = orcaBrain(a, dt, P); } catch (_e2) { ticked = false; }
          }
          /* ---- THE SURFACE LAYER GETS ITS OWN FRAME ----------------------
             THIS BRANCH USED TO BE WHERE EVERY ORCA BEHAVIOUR IN THIS FILE
             WENT TO DIE, on every populated map, silently.

             The brain chain is city/marine_predation.js -> this file ->
             wildlife_shark.js, and marineStep OWNS the actor (returns true,
             never delegating) on any frame it has a target — which, on an
             island with fish and swimmers in the water, is every frame. So
             orcaBrain was never called, `st.tick` never advanced, and this
             branch then wiped act/lift/pitch/roll each frame as a guard
             against a frozen pose. Measured on a live island, seed 90210:
             sharkBrain called 90 times for orcas over 30 frames, orcaBrain
             called ZERO, and the audit counters read blows 0, spy-hops 0,
             breaches 0, tail-lobs 0, porpoises 0 for the whole run. The blow,
             the spy-hop, the breach, the lobtail and the porpoise — the
             entire authored repertoire of this file — was dead code wherever
             marine_predation is loaded, which is everywhere that matters.

             The guard was right that a half-played act must not FREEZE. It
             was wrong that the only way to avoid that is to cancel it. So the
             act layer runs here instead, and the split is the honest one:

               BREATHING AND PORPOISING ARE NOT DECISIONS. An orca that is
               hunting still has to breathe, and porpoising is a consequence
               of travelling fast (this file says so itself). Those run
               whoever owns the movement.
               THE DISPLAY ACTS ARE. A spy-hop, a breach or a lobtail over a
               committed rush would read as the animal forgetting what it was
               doing — the exact failure orcaBrain's own priority ladder
               exists to prevent — so they only start on a frame where nothing
               else has claimed the animal.

             y is still owned by one system: depth() runs here too, off the
             same s.diveWant the acts set, so the pose and the height cannot
             come from two different frames. */
          if (!ticked && st.tick !== FRAME) {
            const held = a._mpRoll || a._seizedBy;
            const m = a._mp;
            const engaged = !!(m && (m.rolling || m.target || m.shipTarget));
            if (held) {
              if (st.act) endAct(st);
              st.lift = 0; st.pitch = 0; st.roll = 0; st.airborne = false; st.porp = false;
            } else {
              st.quiet = engaged;              // read by actTick: no new display acts
              // ..and one already running stops: marine_predation is about to
              // drive this body at a sprint, and a spy-hop carried along at
              // 14 m/s is a whale sliding upright across the sea (measured).
              // The breath is the one act a hunting orca keeps.
              if (engaged && st.act && st.act !== "blow") endAct(st);
              let ran = false;
              try { ran = actTick(a, st, dt, d); } catch (_e3) { ran = false; }
              st.quiet = false;
              if (ran) { try { depth(a, st, dt, clock()); } catch (_e4) {} }
              else { st.lift = 0; st.airborne = false; }
              st.tick = FRAME;
            }
          }
        }
        applyPose(a, st);
        if (!st.owned) proxy(a, st, d, dt);
        st.owned = false;
      }
    });
  }

  // ============================================================
  //  PUBLIC SURFACE
  // ============================================================
  CBZ.orcaBrain = orcaBrain;
  CBZ.orcaFinDrop = dropProxy;
  CBZ.orcaTakedown = takedown;

  CBZ.orcaIdentity = function (a) {
    if (!isOrca(a)) return null;
    const s = ensure(a);
    return {
      sex: s.sex, bull: s.bull, cow: s.cow, calf: s.calf,
      dorsalSpan: s.dorsalSpan, dorsalWorld: s.dorsalSpan * scaleOf(a),
      dorsalShape: s.bull ? "straight-vertical" : "falcate",
      markVar: s.markVar, scale: scaleOf(a),
    };
  };

  CBZ.orcaPodRead = function (a) {
    if (!isOrca(a)) return null;
    const s = ensure(a);
    return {
      podN: s.podN, slot: s.slot,
      formation: ["abreast", "line", "fan"][s.formation | 0] || "abreast",
      matriarch: !s.matriarch,                       // true = this one leads
      mother: !!s.mother, calf: s.calf,
      act: s.act || "", state: s.state, committed: !!s.committed,
      interest: Number((s.interest || 0).toFixed(2)),
    };
  };

  /* THE SURFACE READ, for measurement. tools/visual-presets/orca-pod.mjs asks
     this instead of reaching into the proxy's internals, so the numbers in the
     report cannot drift away from the thing they describe. Everything is metres
     above the LIVE surface at the animal's own position. */
  CBZ.orcaSurfaceRead = function (a) {
    if (!isOrca(a)) return null;
    const s = a._orca, g = a.group;
    if (!s || !g) return null;
    const t = clock();
    const surf = surfaceAt(g.position.x, g.position.z, t);
    const sz = scaleOf(a);
    const authored = (g.position.y + (DORSAL_Y + s.dorsalSpan) * sz) - surf;
    const bodyOn = g.visible !== false;
    const proxyUp = !!(s.root && s.root.visible && s.blade && s.blade.visible && (s.finK || 0) > 0.05);
    return {
      dorsals: (bodyOn && authored > 0.02 ? 1 : 0) + (proxyUp && (s.finExposed || 0) > 0.02 ? 1 : 0),
      finM: Math.max(bodyOn && authored > 0 ? authored : 0, proxyUp ? s.finExposed : 0),
      authoredM: authored, proxyFinM: proxyUp ? s.finExposed : 0,
      dorsalShape: s.bull ? "straight-vertical" : "falcate",
      bodyOnScreen: bodyOn, depthM: surf - g.position.y,
      blowing: (s.spoutT || 0) > 0, spoutM: (s.spoutT || 0) > 0 ? (1.2 + (1 - s.spoutT / 1.7) * 2.6) * sz : 0,
      shadowUp: !!(s.shadow && s.shadow.visible),
      shadowAlpha: s.shadow && s.shadow.visible && s.shadowMat ? s.shadowMat.opacity : 0,
      bodySilUp: !!(s.body && s.body.visible),
      bodyAlpha: s.body && s.body.visible && s.bodyMat ? s.bodyMat.opacity : 0,
      wakeLenM: s.wake && s.wake.visible ? s.wake.scale.x : 0,
      planLenM: PLAN_LEN * sz, planBeamM: PLAN_BEAM * sz,
      meshes: s.root ? s.root.children.length : 0,
      act: s.act || "",
    };
  };

  // Staging / tests only. Never called in play.
  CBZ.orcaStage = function (a, act, arg) {
    if (!isOrca(a)) return false;
    const s = ensure(a);
    if (act === "bull" || act === "cow" || act === "calf") {
      s.bull = act === "bull"; s.cow = act === "cow"; s.calf = act === "calf";
      s.sex = act;
      s.dorsalSpan = (s.bull ? BULL_DORSAL.span : COW_DORSAL.span) * (s.calf ? 0.72 : 1);
      s.applied = false; applyIdentity(a, s);
      if (s.root) { dropProxy(a); }
      return true;
    }
    if (act === "blow") { fireSpout(a, s); startAct(a, s, "blow", 4.2); s.blown = true; return true; }
    if (act === "formation") { s.formation = (arg | 0) % 3; return true; }
    if (act === "commit") { s.committed = arg !== false; return true; }
    if (act === "" || act == null) { s.act = ""; s.lift = 0; s.pitch = 0; s.roll = 0; return true; }
    startAct(a, s, act, arg > 0 ? arg : 4.0);
    return true;
  };

  CBZ.orcaAudit = function () {
    return {
      model: MODEL(), pod: POD(), surface: SURF(), acts: ACTS(),
      drag: DRAG(), hunt: HUNT(),
      wrapped: (function () { for (let f = CBZ.sharkBrain, n = 0; typeof f === "function" && n < 64; f = f._brainNext, n++) if (f._brainLink === BRAIN_LINK) return true; return false; })(),
      brainChain: (function () { let n = 0; for (let f = CBZ.sharkBrain; typeof f === "function" && n < 64; f = f._brainNext) n++; return n; })(),
      consumes: {
        predatorHunt: typeof CBZ.predatorHunt === "function",
        predatorKit: typeof CBZ.predatorKit === "function",
        predatorDisengage: typeof CBZ.predatorDisengage === "function",
        creatureFight: typeof CBZ.creatureFight === "function",
        creatureTonicRoll: typeof CBZ.creatureTonicRoll === "function",
        marinePodNeeded: typeof CBZ.marinePodNeeded === "function",
        wildlifeSize: typeof CBZ.wildlifeSize === "function",
        goreChum: typeof CBZ.goreChum === "function",
        marineOrca: !!CBZ.marineOrca,
        predatorStagger: typeof CBZ.predatorStagger === "function",
      },
      counters: AUDIT,
    };
  };

  // THE RATCHET. This file ticks the shared drivers rather than owning a loop,
  // and says so where the audit can read it — an audit that hides its wins is
  // as useless as one that hides its debt.
  if (typeof CBZ.predatorAdopt === "function") {
    try { CBZ.predatorAdopt("wildlife_orca:hunt"); } catch (e) {}
  } else {
    try { (CBZ._predatorAdopted = CBZ._predatorAdopted || []).push("wildlife_orca:hunt"); } catch (e) {}
  }
})();
