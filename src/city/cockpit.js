/* ============================================================
   city/cockpit.js — THE COCKPIT GRAMMAR. One vocabulary of eight parts
   that every airframe in the game dresses differently, plus — the part
   that actually matters — THE GENERATOR that writes the dressing for you.

   OWNER ASK: "You Opus subagents need to redraw a lot of shit like water
   and COCKPITS IN PLANES." Flying here already has a real aero core (lift,
   stall, ground effect, ETL, three flight classes). What was missing was
   being INSIDE the aircraft: instruments reading the live flight state the
   physics already computes, a canopy frame you see past, controls that move
   with your hands, an airframe around your shoulders.

   ------------------------------------------------------------------
   WHY THIS IS A GENERATOR AND NOT A FORM  (CLAUDE.md, THE BLOCK LAW)
   ------------------------------------------------------------------
   The predator domain just learned this the hard way and it is now law:
   *shipping the thing that WRITES the config matters more than the
   framework*. Three consumers refused a system whose entry cost was
   hand-writing 25-37 tuning numbers.

   A cockpit needs ~40 numbers (eye point, panel size/tilt/distance,
   glareshield depth, canopy bows, console boxes, stick throw, seat rails,
   palette...). If an airframe had to write them, no airframe ever would.
   So NO AIRFRAME WRITES ANY OF THEM. `CBZ.cockpitSpec(craft)` DERIVES the
   whole spec from things the craft ALREADY has:

     craft.airClass                  → which of the five cockpit costumes
     craft.displayName               → bomber/attack detection
     craft.group bounding box        → length / span / height
     craft.group.userData.pilot      → the EXACT eye point (the cosmetic
                                       pilot silhouette's head mesh — it
                                       has been sitting there all along)
     craft.group.userData.canopy     → fallback eye point + glass extent
     craft.group.userData.belly      → floor reference
     craft.armed / craft.maxAmmo     → whether stores pages exist
     craft.modelYawOffset            → nose-along-+X models (airport meshes)

   ADOPTION COST FOR A NEW AIRFRAME: **zero lines.** It flies, it gets a
   cockpit. An airframe that wants to differ writes a PARTIAL override at
   `craft.group.userData.cockpit = { panel: { dist: 0.8 } }` — one to three
   lines, never forty. Every field is deep-merged over the derived spec,
   and a missing/garbage value falls back to the derived one.

   ------------------------------------------------------------------
   THE EIGHT NOUNS (the grammar — city/cockpit_shapes.js builds them)
   ------------------------------------------------------------------
     1 TUB          floor + sidewalls + rear bulkhead — you sit IN something
     2 GLARESHIELD  the hood over the panel. The single most load-bearing
                    part: a dark horizontal mass across the top of the view
                    is what tells the brain "I am inside an enclosure".
     3 PANEL        the instrument face (a live canvas texture)
     4 CANOPY FRAME bows, rails, windscreen post — the STRUCTURE, not the
                    glass (the aircraft model already owns its glass)
     5 CONSOLES     side consoles / centre pedestal / overhead strip
     6 CONTROLS     stick·yoke·cyclic, throttle·collective·quadrant, pedals
     7 SEAT         pan, headrest, shoulder rails at the vision edge
     8 HUD PANE     combiner glass (fighter/bomber only)

   Five costumes: fighter · heli · airliner · bomber · prop. A sixth costs
   one row in CLASS below plus one layout in cockpit_panel.js — not a system.

   ------------------------------------------------------------------
   WHY THE INSTRUMENTS ARE NOT A HUD DOCTRINE VIOLATION
   ------------------------------------------------------------------
   CLAUDE.md: the only sanctioned screen-space popup is the killfeed. It is
   right. Nothing here is screen-space. These pixels live on a MESH inside
   the aircraft: they tilt away when you look off-axis, the canopy bow
   occludes them, they dim at dusk and light up at night. You read them by
   LOOKING DOWN, exactly like the real thing. That is the distinction —
   diegetic instruments are furniture, not UI.

   ------------------------------------------------------------------
   FILE SPLIT
   ------------------------------------------------------------------
     city/cockpit.js         (this)  spec generator · live flight-state feed
                                     · canvas/texture ownership · control
                                     animation · the per-frame tick
     city/cockpit_shapes.js          pure geometry: spec → THREE.Group
     city/cockpit_panel.js           pure 2D: the instrument faces + layouts
     city/cockpit_view.js            the seat: eye placement, head physics,
                                     the near-plane overlay pass, [V] toggle

   LOAD ORDER: cockpit_panel.js and cockpit_shapes.js must both parse BEFORE
   this file; this file must parse AFTER playeraircraft.js (it reads craft
   shapes and CBZ.aircraftSurfaceY). cockpit_view.js loads last of the four.

   EVERY NUMBER ON THE GLASS COMES FROM THE FLIGHT MODEL. Attitude is read
   off the craft's REAL world matrix (not its intent variables), so the
   artificial horizon can never disagree with the horizon you see out of
   the window — the classic sim bug, designed out rather than tuned out.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // ---- CONFIG ------------------------------------------------------------
  // Self-defaulted here (this file owns them); src/config.js should carry a
  // one-line pointer comment for discoverability. `?cfg_COCKPIT_V1=0` in the
  // URL disables the whole domain before boot, with zero code changes.
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // COCKPIT_V1 (city/cockpit*.js) — the diegetic aircraft interior: instrument
  // panel, canopy frame, seat, moving controls, and the first-person seat view.
  // OFF → nothing is built or ticked and flying is byte-identical to before.
  if (CFG.COCKPIT_V1 == null) CFG.COCKPIT_V1 = true;
  // COCKPIT_PANEL_HZ — instrument repaint rate. The static furniture (bezels,
  // arcs, legends, numerals) is painted ONCE per cockpit class and blitted;
  // only needles/tapes/horizons redraw at this rate. 18Hz reads as continuous
  // on a gauge needle and costs ~1/3 of a per-frame repaint.
  if (CFG.COCKPIT_PANEL_HZ == null) CFG.COCKPIT_PANEL_HZ = 18;
  // COCKPIT_SCALE — this game's people are slightly larger than life
  // (fpsmode eye height 2.05m vs a real 1.7m), so a real-world 0.71m
  // eye-to-panel distance reads cramped. One scalar, applied to every derived
  // length, keeps the whole grammar in the game's proportions.
  if (CFG.COCKPIT_SCALE == null) CFG.COCKPIT_SCALE = 1.15;

  function on() { return CFG.COCKPIT_V1 !== false; }

  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const MPS_KT = 1.94384, M_FT = 3.28084, MPS_FPM = 196.850;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fin(v, d) { const n = +v; return Number.isFinite(n) ? n : d; }

  // ============================================================
  //  COCKPIT CLASSES — the five costumes. Everything here is a RATIO or a
  //  human-scale length, never an airframe-specific number, because the
  //  generator below multiplies them by what it measures off the model.
  //
  //  Real-world anchors these ratios are calibrated to (see the research
  //  notes in the domain report): the 1947 Armed Forces-NRC design-eye
  //  standard puts the pilot's eye ~0.71 m from the main instrument panel
  //  on fixed-wing types; helicopters sit closer (the standard explicitly
  //  exempts rotary-wing); a HUD combiner sits 0.30-0.40 m out; side
  //  consoles land 0.45-0.55 m to each side (arm's reach).
  // ============================================================
  const CLASS = {
    // THE FIGHTER IS THE F-35A (the one fighter in the game: the hangar's,
    // the island runway's, Fort Brandt's). Its cockpit is not a classic
    // one: no HUD glass and no round gauges. One panoramic touchscreen (the
    // 20 x 8 inch PCD) fills the panel under a low coaming, the flight
    // symbology is drawn on the helmet visor (the HMDS: it turns with your
    // head), the stick is a side-stick on the right console and the throttle
    // is on the left one.
    fighter: {
      layout: "fighter",
      // `h` is DERIVED from the layout's canvas aspect (see the generator) —
      // the value here is only a fallback if the layout goes missing.
      panel: { w: 0.88, h: 0.35, dist: 0.66, drop: 0.36, tilt: 0.34 },
      glare: { depth: 0.14, rise: 0.07, w: 0.92 },
      tub: { w: 1.02, h: 1.30, d: 1.70, floorDrop: 1.02 },
      // the one-piece canopy: ONE overhead bow, NO centre post
      frame: { railY: 0.30, railHalfW: 0.50, bows: 1, bowR: 0.035, postW: 0, windscreenTilt: 0.62 },
      consoleL: { w: 0.24, h: 0.20, d: 0.72, x: -0.50, y: -0.44, z: 0.28 },
      consoleR: { w: 0.24, h: 0.20, d: 0.72, x: 0.50, y: -0.44, z: 0.28 },
      pedestal: null,
      overhead: null,
      // side-stick on the right console, throttle on the left (HOTAS)
      stick: { type: "side", x: 0.44, y: -0.42, z: 0.30, len: 0.20, throwDeg: 10 },
      lever: { type: "throttle", x: -0.46, y: -0.36, z: 0.34, len: 0.24, throwDeg: 38 },
      pedals: { x: 0, y: -0.92, z: 0.86, sep: 0.24, travel: 0.075 },
      seat: { w: 0.56, h: 0.72, d: 0.24, backDrop: 0.62, railH: 0.34 },
      // the HMDS: the same symbology, projected on the visor. `hmd` puts the
      // pane in front of the EYE every frame (cockpit_view.js) instead of on a
      // combiner bracket; 0.36 x 0.315 at 0.52 m is ~34 deg tall, the scale
      // the ladder is drawn at, so the horizon line lies on the horizon.
      hud: { hmd: true, w: 0.36, h: 0.315, dist: 0.52, drop: 0 },
      pal: { hull: 0x22262b, trim: 0x14171b, panelTop: 0x1b2027, panelBot: 0x0e1116,
             bezel: 0x2a323c, dialFace: 0x0b0d10, ink: 0xc8d4e0, backlight: 0x2f6b4a },
    },
    heli: {
      layout: "heli",
      // a helicopter panel is LOW and NARROW on purpose — you fly by looking
      // OVER it and down through the chin bubble, which is why a police
      // chopper reads as a helicopter from the seat and nothing else does.
      panel: { w: 1.02, h: 0.34, dist: 0.78, drop: 0.46, tilt: 0.16 },
      glare: { depth: 0.10, rise: 0.05, w: 1.06 },
      tub: { w: 1.36, h: 1.42, d: 1.62, floorDrop: 1.06 },
      // greenhouse: two door pillars at the shoulders, no overhead bow arch
      frame: { railY: 0.44, railHalfW: 0.66, bows: 2, bowR: 0.030, postW: 0.05, windscreenTilt: 0.48 },
      consoleL: { w: 0.20, h: 0.16, d: 0.52, x: -0.58, y: -0.52, z: 0.16 },
      consoleR: { w: 0.20, h: 0.16, d: 0.52, x: 0.58, y: -0.52, z: 0.16 },
      pedestal: { w: 0.23, h: 0.24, d: 0.41, x: 0, y: -0.69, z: 0.38 },
      overhead: { w: 0.86, d: 0.36, drop: 0.06 },
      stick: { type: "cyclic", x: 0, y: -0.73, z: 0.26, len: 0.39, throwDeg: 14 },
      lever: { type: "collective", x: -0.50, y: -0.64, z: 0.02, len: 0.44, throwDeg: 32 },
      pedals: { x: 0, y: -0.96, z: 0.92, sep: 0.26, travel: 0.085 },
      seat: { w: 0.58, h: 0.62, d: 0.22, backDrop: 0.60, railH: 0.24 },
      hud: null,
      pal: { hull: 0x2b2f33, trim: 0x191c20, panelTop: 0x232830, panelBot: 0x12151a,
             bezel: 0x39414b, dialFace: 0x0b0d10, ink: 0xd6dee8, backlight: 0x3a6f8c },
    },
    airliner: {
      layout: "airliner",
      panel: { w: 1.52, h: 0.52, dist: 0.86, drop: 0.44, tilt: 0.22 },
      // the 737-style glareshield is a real physical SHELF carrying the mode
      // control panel — deep, and it casts the shadow line that reads "deck"
      glare: { depth: 0.24, rise: 0.16, w: 1.72 },
      tub: { w: 2.10, h: 1.55, d: 2.05, floorDrop: 1.10 },
      frame: { railY: 0.42, railHalfW: 0.92, bows: 2, bowR: 0.045, postW: 0.11, windscreenTilt: 0.40 },
      consoleL: { w: 0.26, h: 0.22, d: 0.66, x: -0.86, y: -0.48, z: 0.20 },
      consoleR: null,
      pedestal: { w: 0.34, h: 0.33, d: 0.66, x: 0.48, y: -0.63, z: 0.23 },
      overhead: { w: 1.30, d: 0.56, drop: 0.02 },
      stick: { type: "yoke", x: 0, y: -0.55, z: 0.52, len: 0.30, throwDeg: 22 },
      lever: { type: "quadrant", x: 0.48, y: -0.49, z: 0.30, len: 0.21, throwDeg: 40 },
      pedals: { x: 0, y: -1.00, z: 1.00, sep: 0.30, travel: 0.080 },
      seat: { w: 0.62, h: 0.68, d: 0.26, backDrop: 0.64, railH: 0.20 },
      hud: null,
      pal: { hull: 0x4a4c47, trim: 0x2a2c29, panelTop: 0x2b3038, panelBot: 0x14181e,
             bezel: 0x3d444d, dialFace: 0x080b0f, ink: 0xdfe6ee, backlight: 0x6a7a55 },
    },
    bomber: {
      layout: "bomber",
      // heads-down by design and deliberately dark: the B-2's cockpit lighting
      // is kept low so nothing shows from outside. Small faceted windows.
      panel: { w: 1.10, h: 0.46, dist: 0.76, drop: 0.40, tilt: 0.26 },
      glare: { depth: 0.22, rise: 0.14, w: 1.24 },
      tub: { w: 1.80, h: 1.36, d: 1.90, floorDrop: 1.06 },
      frame: { railY: 0.34, railHalfW: 0.80, bows: 3, bowR: 0.050, postW: 0.14, windscreenTilt: 0.72 },
      consoleL: { w: 0.26, h: 0.20, d: 0.70, x: -0.70, y: -0.46, z: 0.24 },
      consoleR: { w: 0.26, h: 0.20, d: 0.70, x: 0.70, y: -0.46, z: 0.24 },
      pedestal: { w: 0.29, h: 0.26, d: 0.50, x: 0, y: -0.68, z: 0.36 },
      overhead: { w: 1.00, d: 0.40, drop: 0.04 },
      stick: { type: "side", x: 0.42, y: -0.44, z: 0.30, len: 0.26, throwDeg: 13 },
      lever: { type: "quadrant", x: -0.42, y: -0.40, z: 0.30, len: 0.24, throwDeg: 36 },
      pedals: { x: 0, y: -0.96, z: 0.94, sep: 0.28, travel: 0.070 },
      seat: { w: 0.60, h: 0.74, d: 0.26, backDrop: 0.62, railH: 0.32 },
      hud: { w: 0.34, h: 0.28, dist: 0.42, drop: 0.10 },
      // PHOSPHOR TEAL, off b2code.html's own stylesheet (--phos #7fe9e1, and
      // --phos-dim #3f7d79 for the backlight that washes the faces). The old
      // ink was a generic CRT green shared with nothing; the reference speaks
      // ALL of its flight symbology in one colour and that single decision is
      // most of why its front office reads as a strategic aircraft rather than
      // a fighter. Nothing else in the costume changes — a palette is a palette.
      pal: { hull: 0x15181b, trim: 0x0a0c0e, panelTop: 0x0e1519, panelBot: 0x06090b,
             bezel: 0x1c2126, dialFace: 0x03080a, ink: 0x7fe9e1, backlight: 0x3f7d79 },
    },
    prop: {
      layout: "prop",
      panel: { w: 1.06, h: 0.58, dist: 0.72, drop: 0.36, tilt: 0.12 },
      glare: { depth: 0.12, rise: 0.06, w: 1.14 },
      tub: { w: 1.24, h: 1.34, d: 1.62, floorDrop: 1.02 },
      frame: { railY: 0.36, railHalfW: 0.60, bows: 2, bowR: 0.038, postW: 0.09, windscreenTilt: 0.52 },
      consoleL: null,
      consoleR: null,
      pedestal: { w: 0.24, h: 0.26, d: 0.40, x: 0, y: -0.66, z: 0.38 },
      overhead: null,
      stick: { type: "yoke", x: -0.20, y: -0.49, z: 0.48, len: 0.26, throwDeg: 24 },
      lever: { type: "knob", x: 0.10, y: -0.40, z: 0.56, len: 0.16, throwDeg: 0 },
      pedals: { x: 0, y: -0.90, z: 0.86, sep: 0.24, travel: 0.070 },
      seat: { w: 0.56, h: 0.58, d: 0.22, backDrop: 0.58, railH: 0.16 },
      hud: null,
      pal: { hull: 0x6d6455, trim: 0x3a352c, panelTop: 0x2e2a22, panelBot: 0x171410,
             bezel: 0x4a453a, dialFace: 0x0b0d10, ink: 0xe6e2d6, backlight: 0x8a6a2f },
    },
  };
  // reference airframe LENGTH (m) each costume was proportioned against —
  // used only for the gentle size ramp below, never as a hard requirement.
  const CLASS_REF_LEN = { fighter: 14, heli: 11, airliner: 37, bomber: 21, prop: 9 };

  // ============================================================
  //  CLASSIFY — which costume does this craft wear?
  //  craft.airClass already exists (playeraircraft.js sets it at spawn:
  //  "heli" | "jet" | "prop" | "airliner"). The one thing it can't tell us
  //  is bomber-vs-fighter, because both are airClass "jet" — so the name
  //  and the presence of a bomb bay break the tie. No new field, no table.
  // ============================================================
  const BOMBER_RE = /\b(B-?2|B2|SPIRIT|BOMBER|LANCER|B-?1|B-?52)\b/i;
  function classOf(craft) {
    if (!craft) return "prop";
    const ud = (craft.group && craft.group.userData) || {};
    if (ud.cockpitClass && CLASS[ud.cockpitClass]) return ud.cockpitClass;   // explicit override, 1 line
    const ac = craft.airClass;
    if (ac === "heli") return "heli";
    const name = String(craft.displayName || ud.milKind || "");
    if (BOMBER_RE.test(name) || (ac === "jet" && (ud.bombBay || ud.bayDoors))) return "bomber";
    if (ac === "airliner" || craft.flightProfile === "bizjet" || craft.flightProfile === "turboprop") return "airliner";
    if (ac === "prop") return "prop";
    return "fighter";                                    // airClass "jet"
  }
  CBZ.cockpitClassOf = classOf;

  // ============================================================
  //  MEASURE — the airframe's own geometry, in MODEL-LOCAL space.
  //  Box3.setFromObject() would give a world AABB of a rotated, flying
  //  object (useless). This walks the meshes and unions their geometry
  //  bounds through each mesh's matrix RELATIVE TO the craft group, so the
  //  numbers are stable whatever attitude the aircraft is in.
  //  Cockpit geometry itself is skipped (userData.cockpit) so a second
  //  measure after attaching can never feed back on itself.
  // ============================================================
  const _mb = new THREE.Box3(), _tb = new THREE.Box3(), _mm = new THREE.Matrix4(), _mi = new THREE.Matrix4();
  // Walk the model, PRUNING whole subtrees rather than filtering leaves. The
  // difference matters now that a real seated body can be parented into the
  // airframe (playeraircraft.js AIR_PILOT_VISIBLE): a character rig is ~40
  // meshes of arms and legs, none of which carry the crew tag themselves, and
  // an aeroplane must not measure its own occupant. (Object3D.traverse cannot
  // prune, which is the only reason this is written out.)
  // NOTE the root is never tested: the craft group's OWN userData is where
  // `pilot` and `canopy` handles live, so testing it would prune the aeroplane.
  function measureWalk(o, visit) {
    const ud = o.userData;
    if (ud && (ud.cockpit === true || ud.pilot === true)) return;
    if (o.isMesh && o.geometry) visit(o);
    const ch = o.children;
    for (let i = 0; i < ch.length; i++) measureWalk(ch[i], visit);
  }
  function measure(grp) {
    _mb.makeEmpty();
    grp.updateWorldMatrix(true, true);
    _mi.copy(grp.matrixWorld).invert();
    const kids = grp.children;
    const visit = function (o) {
      const g2 = o.geometry;
      if (!g2.boundingBox) { try { g2.computeBoundingBox(); } catch (e) { return; } }
      if (!g2.boundingBox) return;
      _tb.copy(g2.boundingBox);
      _mm.copy(_mi).multiply(o.matrixWorld);
      _tb.applyMatrix4(_mm);
      if (Number.isFinite(_tb.min.x) && Number.isFinite(_tb.max.x)) _mb.union(_tb);
    };
    for (let i = 0; i < kids.length; i++) measureWalk(kids[i], visit);
    if (_mb.isEmpty()) return { len: 10, span: 8, hgt: 3, minY: -1, maxY: 2, minZ: -5, maxZ: 5, minX: -4, maxX: 4, ok: false };
    const dx = _mb.max.x - _mb.min.x, dz = _mb.max.z - _mb.min.z;
    return {
      len: Math.max(dx, dz), span: Math.min(dx, dz), hgt: _mb.max.y - _mb.min.y,
      minY: _mb.min.y, maxY: _mb.max.y, maxZ: _mb.max.z, minZ: _mb.min.z,
      maxX: _mb.max.x, minX: _mb.min.x, ok: true,
    };
  }

  // ============================================================
  //  EYE POINT — the one number everything else hangs off, and the one the
  //  repo has quietly been carrying for months without anyone using it.
  //
  //  Every purpose-built craft already has a cosmetic PILOT SILHOUETTE
  //  (playeraircraft.js buildHeli/buildJet: a torso, a head, a stick) that
  //  is shown while you fly so the thing looks crewed from outside. That
  //  head mesh IS the eye point. We read it. No airframe writes a seat
  //  offset; the artist already placed one and didn't know it.
  //
  //  Fallbacks, in order: pilot head → canopy glass centre → bounding box.
  //  Returned in the CANONICAL frame (+Z nose), i.e. after undoing any
  //  modelYawOffset, so every downstream number speaks one language.
  // ============================================================
  const _ev = new THREE.Vector3();
  // HIGHEST-PRIORITY SOURCE: a real modelled crew seat. The airport airliner
  // (island_airport.js buildCabin) already publishes a seat table on
  // `group.userData.cabin.seats` containing `seat-captain` / `seat-firstofficer`
  // with `cockpit: true` — real anchors, at real positions, that the NPC life
  // system already sits pilots in. If an airframe has modelled a captain's
  // chair, the pilot's eye belongs above that chair and nowhere else.
  function eyeFromSeat(grp, off) {
    const cab = grp.userData && grp.userData.cabin;
    const seats = cab && cab.seats;
    if (!seats || !seats.length) return null;
    let best = null;
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      if (!s || !s.cockpit) continue;
      if (!Number.isFinite(+s.x) || !Number.isFinite(+s.y) || !Number.isFinite(+s.z)) continue;
      // the captain's seat is the left-hand one; prefer it, else take any
      // cockpit seat we can find
      if (!best || /captain/i.test(String(s.id || "")) || String(s.role || "") === "pilot") best = s;
      if (/captain/i.test(String(s.id || ""))) break;
    }
    if (!best) return null;
    // the seat anchor sits ON the cushion (cushionH above the deck); a seated
    // human's eyes are about 0.72 m above the cushion at this game's scale.
    // Seat coordinates are already in metres. Scaling the seated pilot
    // with the instrument panel moves their head through compact roofs.
    const c = toCanonical(+best.x, +best.y + .72, +best.z, off);
    c.z += .10;          // eyes sit forward of the spine
    return c;
  }
  function eyeFromPilot(grp, off) {
    const ud = grp.userData || {};
    // THE SILHOUETTE, NEVER THE BODY. playeraircraft.js's AIR_PILOT_VISIBLE
    // seats a real character rig and hangs it on `userData.pilot`, stashing
    // whatever box silhouette was there at `userData.pilotBox`. That rig's
    // seat is SOLVED FROM THIS EYE POINT, so reading the eye back off the rig
    // would be a feedback loop — and a nested rig's `position.y` is
    // parent-relative anyway, so "the highest mesh" below would pick a thigh.
    // Prefer the artist's silhouette; refuse a character rig outright and let
    // the canopy/bbox fallbacks answer, exactly as they did before a body
    // existed.
    const pilot = ud.pilotBox || ud.pilot;
    if (!pilot || (pilot.userData && pilot.userData.charRig)) return null;
    // the head is the highest mesh in the silhouette
    let head = null, bestY = -Infinity;
    pilot.traverse(function (o) {
      if (!o.isMesh) return;
      const y = o.position ? o.position.y : 0;
      if (y > bestY) { bestY = y; head = o; }
    });
    if (!head) return null;
    _ev.set(0, 0, 0);
    head.updateWorldMatrix(true, false);
    _ev.setFromMatrixPosition(head.matrixWorld);
    grp.updateWorldMatrix(true, false);
    grp.worldToLocal(_ev);
    // eyes sit a touch above the head-box centre and forward of it
    return toCanonical(_ev.x, _ev.y + 0.05, _ev.z + 0.09, off);
  }
  function eyeFromCanopy(grp, off) {
    const c = grp.userData && grp.userData.canopy;
    if (!c || !c.position) return null;
    let h = 0.9, d = 1.8;
    if (c.geometry) {
      if (!c.geometry.boundingBox) { try { c.geometry.computeBoundingBox(); } catch (e) {} }
      const bb = c.geometry.boundingBox;
      if (bb) { h = bb.max.y - bb.min.y; d = Math.max(bb.max.z - bb.min.z, bb.max.x - bb.min.x); }
    }
    // the pilot's head sits low in the bubble and slightly aft of its centre
    return toCanonical(c.position.x, c.position.y - h * 0.20, c.position.z - d * 0.14, off);
  }
  // model-local (x,y,z) → canonical (+Z nose). Undoes the model yaw offset
  // exactly the way setCraftRotation() composes it (playeraircraft.js:728).
  function toCanonical(x, y, z, off) {
    if (!off) return { x: x, y: y, z: z };
    const c = Math.cos(-off), s = Math.sin(-off);
    return { x: x * c - z * s, y: y, z: x * s + z * c };
  }

  // ============================================================
  //  THE GENERATOR. Airframes call nothing; this reads them.
  // ============================================================
  function deepMerge(base, over) {
    if (!over || typeof over !== "object") return base;
    for (const k in over) {
      const v = over[k];
      if (v == null) continue;
      if (typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") deepMerge(base[k], v);
      else base[k] = v;
    }
    return base;
  }
  function scaleBlock(b, s) {
    if (!b) return b;
    for (const k in b) if (typeof b[k] === "number" && k !== "tilt" && k !== "throwDeg" && k !== "windscreenTilt" && k !== "bows") b[k] *= s;
    return b;
  }

  CBZ.cockpitSpec = function (craft) {
    const id = classOf(craft);
    const C = CLASS[id];
    const grp = craft && craft.group;
    const off = (craft && craft.modelYawOffset) || 0;
    // No group at all (the audit's synthetic probes, or a craft mid-teardown):
    // fall back to the costume's own reference envelope so the generator still
    // produces a complete, finite spec rather than propagating undefined.
    const refL = CLASS_REF_LEN[id] || 12;
    const dim = grp ? measure(grp) : {
      len: refL, span: refL * 0.75, hgt: refL * 0.26,
      minY: -refL * 0.10, maxY: refL * 0.16,
      minZ: -refL * 0.5, maxZ: refL * 0.5, minX: -refL * 0.5, maxX: refL * 0.5, ok: false,
    };

    // ---- SIZE. A cockpit is human-sized: a 737 flight deck is roomier than
    // an F-16's, but it is NOT four times bigger just because the aeroplane
    // is. So the ramp is a quarter-power of the length ratio and hard-clamped
    // — the difference between airframes shows in CLEARANCE, not in scale.
    const ratio = dim.len / (CLASS_REF_LEN[id] || 12);
    const sc = fin(CFG.COCKPIT_SCALE, 1.15) * clamp(Math.pow(Math.max(0.2, ratio), 0.25), 0.86, 1.32);

    // ---- EYE. Read from what the artist already placed, best source first.
    let eyeSource = "bbox";
    let eye = grp ? eyeFromSeat(grp, off) : null;
    if (eye) eyeSource = "seat";
    if (!eye && grp) { eye = eyeFromPilot(grp, off); if (eye) eyeSource = "pilot"; }
    if (!eye && grp) { eye = eyeFromCanopy(grp, off); if (eye) eyeSource = "canopy"; }
    if (!eye) {
      // last resort: sit high and well forward inside the measured envelope.
      // In canonical space the nose is +Z, so "forward" is toward maxZ — but
      // when the model is nose-along-+X the measured extents are swapped,
      // which is why we ask for the canonical conversion of the raw corner.
      const fwdLocal = off ? { x: dim.maxX, z: 0 } : { x: 0, z: dim.maxZ };
      const c = toCanonical(fwdLocal.x * 0.62, dim.minY + dim.hgt * 0.74, fwdLocal.z * 0.62, off);
      eye = c;
      // helicopters and props sit right up in the nose; jets sit further aft
      eye.z *= (id === "heli" || id === "prop") ? 1.06 : 0.92;
    }

    const spec = {
      id: id, layout: C.layout, cls: id,
      eye: { x: fin(eye.x, 0), y: fin(eye.y, 1), z: fin(eye.z, 1) },
      eyeSource: eyeSource,
      scale: sc,
      airframe: { len: dim.len, span: dim.span, hgt: dim.hgt },
      panel: scaleBlock(Object.assign({}, C.panel), sc),
      glare: scaleBlock(Object.assign({}, C.glare), sc),
      tub: scaleBlock(Object.assign({}, C.tub), sc),
      frame: scaleBlock(Object.assign({}, C.frame), sc),
      consoleL: scaleBlock(C.consoleL && Object.assign({}, C.consoleL), sc),
      consoleR: scaleBlock(C.consoleR && Object.assign({}, C.consoleR), sc),
      pedestal: scaleBlock(C.pedestal && Object.assign({}, C.pedestal), sc),
      overhead: scaleBlock(C.overhead && Object.assign({}, C.overhead), sc),
      stick: scaleBlock(Object.assign({}, C.stick), sc),
      lever: scaleBlock(C.lever && Object.assign({}, C.lever), sc),
      pedals: scaleBlock(C.pedals && Object.assign({}, C.pedals), sc),
      seat: scaleBlock(Object.assign({}, C.seat), sc),
      hud: scaleBlock(C.hud && Object.assign({}, C.hud), sc),
      pal: Object.assign({}, C.pal),
      armed: !!(craft && craft.armed && craft.maxAmmo > 0),
      name: (craft && craft.displayName) || "",
      // MINIMAL DRESSING — don't build a shell inside a shell. The airport
      // airliner already has a REAL cockpit room modelled around that captain's
      // chair: a lined shell, front and side windows, a console block and a
      // bulkhead door (island_airport.js buildCabin). Adding our own tub and
      // canopy frame on top of it would put two floors and two windscreens in
      // the same volume. When the airframe brought its own room we dress only
      // what it is missing — the live instrument panel, the glareshield over
      // it, and the controls — and let the existing geometry be the cockpit.
      // (city/airframes.js marks every airframe that models its own flight
      // deck with cabin.flightDeck; helicopters and light planes carry the
      // same room as `userData.flightDeck`)
      minimal: !!(grp && grp.userData && ((grp.userData.cabin && grp.userData.cabin.flightDeck) || grp.userData.flightDeck)),
    };
    if (spec.minimal) { spec.tub = null; spec.frame = null; spec.overhead = null; spec.seat = null; }
    // `type` strings must survive scaleBlock (it only touches numbers) —
    // re-assert them so a future refactor can't silently mangle a costume.
    spec.stick.type = C.stick.type;
    if (spec.lever) spec.lever.type = C.lever.type;

    // ---- PANEL ASPECT. The instrument face is a bitmap, and a bitmap on a
    // plane of the wrong proportion is a stretched bitmap. The LAYOUT owns
    // its canvas size (cockpit_panel.js declares one per class), so the panel
    // MESH takes its height from that rather than from a second number the
    // costume author would have to keep in sync by hand. Width is authored
    // (it decides how much of your view the panel fills); height follows.
    const psz = CBZ.cockpitLayoutSize ? CBZ.cockpitLayoutSize(spec.layout) : { w: 1024, h: 384 };
    const aspect = (psz.w > 0 && psz.h > 0) ? psz.w / psz.h : 2.667;
    spec.panel.h = spec.panel.w / aspect;
    // same rule for the head-up combiner, against its own fixed canvas
    if (spec.hud) spec.hud.h = spec.hud.w * (HUD_CANVAS.h / HUD_CANVAS.w);

    // ---- HANDEDNESS, resolved once, here.
    // The CLASS table above is authored the way an aviator reads a drawing:
    // +X is the pilot's RIGHT. Geometrically in this scene it is not. An
    // observer facing +Z with +Y up has their right hand at -X (right =
    // forward × up; check it against the stock camera, which looks down -Z
    // and has its right at +X). Rather than make every future costume author
    // hold that in their head — and get it wrong, which is exactly what
    // happened to this repo's own nav lights, where the green starboard lamp
    // sits at +X on a +Z-nose model — the table stays readable and the sign
    // is flipped exactly once, right here.
    // Negating x is the WHOLE fix — do not also swap the two console objects.
    // After the flip, the block authored at x = -0.5 ("left" in the aviator's
    // reading) already sits at +0.5, which IS the pilot's left; swapping the
    // handles on top of that would put it straight back on his right.
    ["stick", "lever", "pedestal", "consoleL", "consoleR"].forEach(function (k) {
      if (spec[k] && Number.isFinite(+spec[k].x)) spec[k].x = -spec[k].x;
    });
    // cockpit_shapes places pedalL at (x - sep/2). A negative separation puts
    // that group on +X, i.e. under the pilot's LEFT foot, so the name stays
    // honest and right rudder still pushes the right pedal forward.
    if (spec.pedals && Number.isFinite(+spec.pedals.sep)) spec.pedals.sep = -Math.abs(spec.pedals.sep);

    // ---- the ONE-TO-THREE-LINE airframe override. A partial object at
    // group.userData.cockpit is deep-merged last, so an airframe that wants a
    // taller glareshield writes `{ glare: { rise: 0.22 } }` and inherits the
    // other thirty-nine numbers. Nothing is required; nothing is validated
    // away — a bad value simply loses to the derived one below.
    const ovr = grp && grp.userData && grp.userData.cockpit;
    if (ovr && typeof ovr === "object") {
      deepMerge(spec, ovr);
      if (ovr.eye && [ovr.eye.x, ovr.eye.y, ovr.eye.z].every(Number.isFinite)) spec.eyeSource = "anchor";
    }

    // ---- final sanity sweep: a NaN anywhere would silently produce an
    // invisible cockpit that is very hard to debug. Fix it here, once.
    sanitize(spec, CLASS[id]);
    return spec;
  };

  function sanitize(spec, C) {
    function fix(o, ref) {
      if (!o || !ref) return;
      for (const k in ref) {
        if (typeof ref[k] === "number" && !Number.isFinite(+o[k])) o[k] = ref[k];
      }
    }
    ["panel", "glare", "tub", "frame", "stick", "lever", "pedals", "seat", "hud",
     "consoleL", "consoleR", "pedestal", "overhead"].forEach(function (k) { fix(spec[k], C[k]); });
    ["x", "y", "z"].forEach(function (k) { if (!Number.isFinite(+spec.eye[k])) spec.eye[k] = 0; });
    if (spec.frame) spec.frame.bows = clamp(Math.round(fin(spec.frame.bows, 2)), 0, 4);
    if (!Number.isFinite(+spec.scale) || spec.scale <= 0) spec.scale = 1;
  }

  // ============================================================
  //  LIVE FLIGHT STATE — the feed. Everything the glass shows is read from
  //  the running simulation; nothing is invented, nothing is decorative.
  //
  //  ATTITUDE IS READ OFF THE WORLD MATRIX, NOT off craft.pitch/craft.roll.
  //  That is deliberate and it is the whole reason the horizon can be
  //  trusted: craft.pitch/roll are the flight model's INTENT variables and
  //  they pass through setCraftRotation(), a model-yaw offset and a
  //  quaternion composition before they become the attitude you actually
  //  see out of the canopy. Deriving the ADI from the same matrix that
  //  positions your eye makes "the instrument disagrees with the window" —
  //  the classic flight-sim bug — structurally impossible rather than
  //  something to be tuned back into agreement later.
  // ============================================================
  const _px = new THREE.Vector3(), _py = new THREE.Vector3(), _pz = new THREE.Vector3();
  const _state = {}, NONE = [], NIL = {};

  CBZ.cockpitFlightState = function (craft, out) {
    const S = out || _state;
    if (!craft) return S;
    const rec = craft._cockpit || null;
    const anchor = rec && rec.anchor;
    const src = anchor || craft.group;

    // ---- attitude from the live matrix ---------------------------------
    let pitchDeg = 0, bankRad = 0, hdgDeg = 0;
    if (src) {
      src.updateWorldMatrix(true, false);
      const e = src.matrixWorld.elements;
      _px.set(e[0], e[1], e[2]).normalize();     // model right  (+X)
      _py.set(e[4], e[5], e[6]).normalize();     // model up     (+Y)
      _pz.set(e[8], e[9], e[10]).normalize();    // model nose   (+Z, canonical via the anchor)
      pitchDeg = Math.asin(clamp(_pz.y, -1, 1)) * R2D;
      // aviation bank: positive = RIGHT wing down. A positive roll about the
      // model's +Z axis lifts the right wing, so the sign flips here once and
      // never again.
      bankRad = -Math.atan2(_px.y, _py.y || 1e-6);
      // compass with -Z = north (the scene convention): nose swinging from
      // -Z toward +X increases the heading, i.e. a right turn counts up.
      hdgDeg = (Math.atan2(_pz.x, -_pz.z) * R2D + 360) % 360;
    }

    // ---- speeds / altitudes --------------------------------------------
    const tas = Math.abs(fin(craft.airspeed, fin(craft.speed, 0)));
    const y = (craft.pos && craft.pos.y) || 0;
    let surf = 0;
    if (CBZ.aircraftSurfaceY && craft.pos) {
      try { surf = fin(CBZ.aircraftSurfaceY(craft.pos.x, craft.pos.z), 0); } catch (e) { surf = 0; }
    }
    const vy = fin(craft.vy, 0);

    // ---- load factor: a level turn pulls 1/cos(bank); vertical acceleration
    // adds the rest. Smoothed, because a raw per-frame difference of vy is
    // pure noise on a gauge the player is trying to read.
    const now = CBZ.now || 0;
    const dtG = rec ? Math.max(0.001, (now - (rec._gT || now)) / 1000) : 0.016;
    let gRaw = 1 / Math.max(0.18, Math.cos(clamp(bankRad, -1.45, 1.45)));
    if (rec) {
      gRaw += (vy - fin(rec._gVy, vy)) / dtG / 9.81;
      rec._gVy = vy; rec._gT = now;
      rec.g = fin(rec.g, 1) + (clamp(gRaw, -3, 11) - fin(rec.g, 1)) * Math.min(1, dtG * 6);
    }

    // ---- slip/skid: a coordinated turn balances the yaw rate against the
    // bank. The ball sits centre when they agree and swings to the low wing
    // when they do not — the same physics the real instrument measures.
    let slip = 0;
    if (rec && tas > 4) {
      let dh = hdgDeg - fin(rec._hPrev, hdgDeg);
      while (dh > 180) dh -= 360;
      while (dh < -180) dh += 360;
      const yawRate = (dh * D2R) / dtG;
      rec.turn = fin(rec.turn, 0) + (clamp(dh / dtG, -40, 40) - fin(rec.turn, 0)) * Math.min(1, dtG * 4);
      slip = clamp((Math.tan(clamp(bankRad, -1.2, 1.2)) - yawRate * tas / 9.81) * 0.6, -1, 1);
      rec._hPrev = hdgDeg;
      rec.slip = fin(rec.slip, 0) + (slip - fin(rec.slip, 0)) * Math.min(1, dtG * 5);
      slip = rec.slip;
    }

    // ---- the rotor turns at craft.rotorRate (radians a second, 30 in flight);
    // the engines are their own (playeraircraft.js enginesStep). When they stop
    // in the air their needle falls away from the rotor's, and that split IS
    // the emergency: nothing here acts it out.
    const rotorRate = clamp(fin(craft.rotorRate, 0) / 30, 0, 1.2);
    const auto = !!craft.autorotating;
    const thr01 = craft.collective != null ? clamp(fin(craft.collective, 0), 0, 1)
      : craft.thr != null ? clamp(fin(craft.thr, 0), 0, 1)
      : clamp((fin(craft.throttle, 0) - 38) / 82, 0, 1);

    S.ias = tas * MPS_KT;
    S.gs = Number.isFinite(craft.vx) && Number.isFinite(craft.vz)
      ? Math.hypot(craft.vx, craft.vz) * MPS_KT : S.ias;
    S.mach = tas / 340.3;
    S.alt = y * M_FT;
    if (craft._roof != null) surf = Math.max(surf, craft._roof);
    S.agl = Math.max(0, y - surf - (craft.groundOffset || 0)) * M_FT;
    S.vsi = vy * MPS_FPM;
    S.hdg = hdgDeg;
    S.pitch = pitchDeg;
    S.roll = bankRad;
    S.aoa = fin(craft.aoa, 0);
    S.slip = slip;
    S.turn = rec && tas > 4 ? fin(rec.turn, 0) : 0;      // degrees a second
    // how far she really goes sideways of her nose (a helicopter does; a plane here does not)
    { const h = craft.heading || 0, vx = fin(craft.vx, 0), vz = fin(craft.vz, 0), f = vx * Math.sin(h) + vz * Math.cos(h), r = -vx * Math.cos(h) + vz * Math.sin(h);
      S.slipDeg = Math.hypot(f, r) > 3 ? Math.atan2(r, f) * R2D : 0; }
    S.g = rec ? fin(rec.g, 1) : 1;
    S.thr = thr01;
    S.rotor = rotorRate;
    // ---- engines and tanks, as they are
    const udE = (craft.group && craft.group.userData) || NIL, E = udE.airEngines || null, W = craft.wnd;
    S.eng = E ? E.list : NONE; S.engType = E ? E.type : "fan";
    let nSum = 0; for (let i = 0; i < S.eng.length; i++) nSum += S.eng[i].n;
    S.ng = S.eng.length ? nSum / S.eng.length : 0;
    S.torque = E ? E.torque : 0;
    // (a fixed propeller is wound up a little by the air it flies into)
    S.rpm = 2700 * S.ng * (0.87 + 0.13 * clamp(tas / 110, 0, 1));
    S.burner = fin(craft.afterburner, 0);
    const F = CBZ.aircraftFuel ? CBZ.aircraftFuel(craft) : null, hour = CBZ.hourSeconds ? CBZ.hourSeconds() : 120;
    S.fuel = F ? F.frac : 0; S.fuelKg = F ? F.litres * F.kg : 0; S.fuelCapKg = F ? F.capacity * F.kg : 0; S.fuelL = F ? F.litres : 0;
    S.flowKg = F ? F.flow * F.kg * hour : 0; S.flowL = F ? F.flow * hour : 0;      // an hour of the clock beside it
    S.left = F ? F.left / hour : 0; S.running = !!(F && F.flow > 0);
    S.kgH = F ? F.kg * hour : 0; S.lowFrac = F ? F.lowFrac : 0;
    S.fuelLow = !!(F && F.low); S.fuelOut = !!(F && F.empty);
    S.fuelLeak = !!(W && W.fuel);
    // ---- the time, the one clock everybody has
    const K = CBZ.clock;
    S.clock = K ? K.text() : ""; S.hands = K ? K.hands() : null;
    S.emptyAt = F && F.flow > 0 && K ? K.textIn(F.left) : "";
    // ---- where she is, and who else
    S.x = craft.pos ? craft.pos.x : 0; S.y = y; S.z = craft.pos ? craft.pos.z : 0;
    S.fire = false; for (let i = 0; i < S.eng.length; i++) if (S.eng[i].fire) S.fire = true;
    S.warn = W && W.word ? W.word : "";
    S.profile = craft.flightProfile || "";
    // ---- what is on board to fire
    S.gun = fin(craft.gun, 0); S.flares = fin(craft.flares, 0); S.maxFlares = craft.armed ? 8 : 0; S.hasGun = craft.airClass === "jet" && craft.armed !== false;
    const row = craft.armed !== false && CBZ.munitionTable ? CBZ.munitionTable.get(craft.kind === "heli" ? "atgm" : "aam") : null;
    S.wpn = row ? row.name : "";
    S.stores = CBZ.strategicStores ? CBZ.strategicStores() || NONE : NONE;
    const T = S.threats = !craft.onGround && craft.armed !== false && CBZ.cityAirThreats ? CBZ.cityAirThreats() : null;
    S.inbound = false; if (T) for (const m of T.missiles) if (m && m.inbound) S.inbound = true;
    S.hp = craft.maxHp > 0 ? clamp(craft.hp / craft.maxHp, 0, 1) : 1;
    S.ammo = fin(craft.ammo, 0);
    S.maxAmmo = fin(craft.maxAmmo, 0);
    S.vne = 999;
    if (craft.perfVmax) S.vne = craft.perfVmax * MPS_KT * 0.97;
    S.stalled = !!craft.stalled;
    S.onGround = !!craft.onGround;
    S.autorotating = auto;
    // Civil gear takes time to deploy. Show locked only at full travel.
    const gearMesh = craft.group && craft.group.userData && craft.group.userData.gear;
    S.gear = craft.gearDown ?? (gearMesh ? !!gearMesh.visible : (Math.max(0, y - surf) < 9));
    const udB = craft.group && craft.group.userData;
    S.bayOpen = !!(udB && (udB.bayOpen || (udB.bay && udB.bay.open) ||
      (udB.rig && udB.rig.state && udB.rig.state.bay > 0.5)));          // a unit's own bays (the F-35)
    // real lock state from the shared lock-on bus (systems/lockon.js) — the
    // same acquisition the missiles actually fly at. A LOCK cue that lights
    // without a lock is exactly the decorative gauge this file forbids.
    S.lock = !!(CBZ.lockonTarget && CBZ.lockonTarget());
    S.name = craft.displayName || "";
    return CBZ.cockpitNormalizeState ? CBZ.cockpitNormalizeState(S) : S;
  };

  // ============================================================
  //  THE GLASS — canvas + texture ownership.
  //  The static furniture (bezels, tick marks, colour arcs, legends) is
  //  painted ONCE PER COCKPIT CLASS into a shared offscreen canvas and
  //  blitted; only the live layer redraws. Two Raptors in the world share
  //  one base bitmap. This is the whole reason a per-frame canvas texture
  //  is affordable here when the repo has never had one before.
  // ============================================================
  const HUD_CANVAS = { w: 512, h: 448 };   // the combiner's bitmap, one size for all
  const baseCache = new Map();          // layoutId -> HTMLCanvasElement
  function hasDom() { return typeof document !== "undefined" && !!document.createElement; }

  function baseCanvasFor(layout, pal) {
    if (!hasDom() || !CBZ.cockpitPaintBase) return null;
    const key = layout;
    let c = baseCache.get(key);
    if (c) return c;
    const size = CBZ.cockpitLayoutSize ? CBZ.cockpitLayoutSize(layout) : { w: 1024, h: 384 };
    c = document.createElement("canvas");
    c.width = size.w; c.height = size.h;
    c._cbzKeepSize = true;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    CBZ.cockpitPaintBase(ctx, size.w, size.h, palFor(pal), layout);
    baseCache.set(key, c);
    return c;
  }
  // the panel kit speaks CSS colour strings; the spec speaks hex numbers
  // (the repo's material convention). One conversion, in one place.
  function hex(n) { return "#" + ("00000" + (n >>> 0).toString(16)).slice(-6); }
  function palFor(pal) {
    return {
      panelTop: hex(pal.panelTop), panelBot: hex(pal.panelBot),
      bezel: hex(pal.bezel), dialFace: hex(pal.dialFace), ink: hex(pal.ink),
    };
  }

  // ============================================================
  //  ATTACH / DETACH
  //  Idempotent: calling attach twice returns the same record. Everything
  //  is built lazily on the first attach for a class, and a detached
  //  cockpit's per-craft canvases are released (the shared base bitmaps and
  //  shared geometry stay — they cost one bitmap per class, forever).
  // ============================================================
  const live = [];                       // every attached cockpit record
  let attachCount = 0;

  CBZ.cockpitAttach = function (craft) {
    if (!on() || !craft || !craft.group) return null;
    if (craft._cockpit) return craft._cockpit;
    // A build that failed once will fail every frame for the same reason, and
    // the tick below retries on every tick — so remember the failure and stop.
    // Without this a single bad spec turns into 60 console.errors a second.
    if (craft._cockpitFailed) return null;
    if (!CBZ.cockpitShapes || !CBZ.cockpitShapes.build) return null;

    const spec = CBZ.cockpitSpec(craft);

    // The ANCHOR is an empty Object3D parented to the craft group, rotated
    // so ITS +Z is the true nose whatever frame the model was built in.
    // Everything downstream (eye placement, attitude read, the overlay
    // camera) speaks through it, so nose-along-+X airport meshes and
    // nose-along-+Z purpose-built rigs need no branching anywhere else.
    const anchor = new THREE.Object3D();
    anchor.name = "cockpit-anchor";
    anchor.rotation.y = -((craft.modelYawOffset || 0));
    anchor.userData.cockpit = true;          // never merged by core/batch.js
    craft.group.add(anchor);

    let built = null;
    try { built = CBZ.cockpitShapes.build(spec, { craft: craft }); } catch (e) {
      console.error("[cockpit] shape build failed", e);
    }
    if (!built || !built.root) { craft.group.remove(anchor); craft._cockpitFailed = true; return null; }

    const rec = {
      craft: craft, spec: spec, anchor: anchor,
      root: built.root, parts: built.parts || {},
      layout: spec.layout,
      canvas: null, ctx: null, tex: null,
      hudCanvas: null, hudCtx: null, hudTex: null,
      base: null,
      acc: 0, S: {}, g: 1, slip: 0,
      // control-animation easing state (never snap a stick — a real one has mass)
      aStick: 0, aRoll: 0, aLever: 0, aPed: 0,
      visible: false, detached: false,
    };
    rec.root.userData.cockpit = true;
    rec.root.visible = false;              // shown only by cockpit_view.js
    anchor.add(rec.root);

    // ---- the live panel bitmap ----
    if (hasDom() && rec.parts.panelMesh) {
      const size = CBZ.cockpitLayoutSize ? CBZ.cockpitLayoutSize(spec.layout) : { w: 1024, h: 384 };
      const c = document.createElement("canvas");
      c.width = size.w; c.height = size.h;
      c._cbzKeepSize = true;
      const ctx = c.getContext("2d");
      if (ctx) {
        rec.canvas = c; rec.ctx = ctx; rec.W = size.w; rec.H = size.h;
        rec.base = baseCanvasFor(spec.layout, spec.pal);
        rec.tex = new THREE.CanvasTexture(c);
        rec.tex.minFilter = THREE.LinearFilter;       // no mipmaps: the panel is
        rec.tex.magFilter = THREE.LinearFilter;       // always near, and mip
        rec.tex.generateMipmaps = false;              // regeneration every repaint
        if (THREE.ClampToEdgeWrapping) rec.tex.wrapS = rec.tex.wrapT = THREE.ClampToEdgeWrapping;
        if (THREE.SRGBColorSpace != null) rec.tex.colorSpace = THREE.SRGBColorSpace;  // match core/renderer.js
        rec.parts.panelMesh.material.map = rec.tex;
        rec.parts.panelMesh.material.needsUpdate = true;
      }
    }
    // ---- the head-up combiner (fighter/bomber) ----
    if (hasDom() && rec.parts.hudMesh && CBZ.cockpitHudDraw) {
      const c = document.createElement("canvas");
      c.width = HUD_CANVAS.w; c.height = HUD_CANVAS.h;
      const ctx = c.getContext("2d");
      if (ctx) {
        rec.hudCanvas = c; rec.hudCtx = ctx;
        rec.hudTex = new THREE.CanvasTexture(c);
        rec.hudTex.minFilter = THREE.LinearFilter;
        rec.hudTex.magFilter = THREE.LinearFilter;
        rec.hudTex.generateMipmaps = false;
        rec.parts.hudMesh.material.map = rec.hudTex;
        rec.parts.hudMesh.material.needsUpdate = true;
      }
    }

    paintPanel(rec, true); // Both the panel and the HUD have textures now.
    try { buildHands(rec); } catch (e) { rec.hands = null; }

    craft._cockpit = rec;
    live.push(rec);
    attachCount++;
    return rec;
  };

  // ============================================================
  //  THE PILOT'S HANDS. The seat view drew the controls moving by
  //  themselves — the stick's fat head stood in for a hand ("on a fighter
  //  this is the whole hand"). Now systems/fphands.js's ONE hand, the same
  //  one that holds every gun and the car's steering rim, GRASPED onto the
  //  real grip the shape builder made (cockpit_shapes parts.handGrips:
  //  curl-until-contact on that grip's own prism) and parented to the part
  //  that moves, so it rides every stick throw, wheel turn and throttle
  //  travel. The forearms are solved every frame from two shoulders below
  //  and behind the eye to those wrists, elbows down and out on their own
  //  side (they never cross), within the wrist's limit off the hand's line.
  //  Which hand goes where follows the costume: a lever takes the hand on
  //  its side, the stick or yoke the other; a yoke with no lever to hold
  //  (the light single's plunger) takes both. Cost: two shared hand
  //  geometries and two arms, three module-shared Lambert materials, no
  //  lights. The hands are the pilot's, not the airframe: tagged seeThrough
  //  so cockpitSightAudit keeps measuring structure.
  // ============================================================
  const HAND_MATS = { skin: null, fore: null, upper: null, hex: [-1, -1, -1] };
  function handMats() {
    if (!HAND_MATS.skin) {
      ["skin", "fore", "upper"].forEach(function (k) {
        const m = new THREE.MeshLambertMaterial({ color: 0xd6a57e });
        m._cockpitShared = true;              // one set for every cockpit: never disposed
        HAND_MATS[k] = m;
      });
    }
    return HAND_MATS;
  }
  function dressHands(rec) {
    const FPH = CBZ.fpHands, M = handMats();
    const d = FPH.dressOf(CBZ.playerChar, { skin: 0xd6a57e, sleeve: 0x46503c });
    const want = [d.hand, d.fore, d.upper];
    ["skin", "fore", "upper"].forEach(function (k, i) {
      if (M.hex[i] !== want[i]) { M.hex[i] = want[i]; M[k].color.setHex(want[i]); }
    });
    rec.handsSleeved = !!d.sleeved;
  }
  const _hv = new THREE.Vector3();
  function buildHands(rec) {
    const FPH = CBZ.fpHands, p = rec.parts, grips = p.handGrips;
    rec.hands = null;
    if (!FPH || !FPH.graspHand || !grips || !grips.length) return;
    const M = handMats();
    const k = +rec.spec.scale > 0 ? +rec.spec.scale : 1;   // the controls are drawn at the cockpit's scale
    // who holds what: +X is the pilot's LEFT
    const lever = grips.filter(function (g) { return g.part === "lever"; })[0] || null;
    const leverSide = lever ? (lever.x > 0.02 ? -1 : 1) : 0;
    const want = [];
    if (lever) want.push({ g: lever, side: leverSide });
    grips.forEach(function (g) {
      if (g.part === "lever") return;
      if (g.kind === "rim") {
        const side = g.x > (+rec.spec.stick.x || 0) ? -1 : 1;
        if (!lever || side !== leverSide) want.push({ g: g, side: side });
      } else want.push({ g: g, side: lever ? -leverSide : 1 });
    });
    const V = function (a) { return new THREE.Vector3(a[0], a[1], a[2]); };
    const hands = [];
    want.forEach(function (w) {
      const g = w.g, part = p[g.part];
      if (!part) return;
      const axis = V(g.axis), u = V(g.u), o = V(g.o);
      const fwd = new THREE.Vector3(0, 0, 1);
      const outward = new THREE.Vector3(w.side > 0 ? -1 : 1, 0, 0);   // the hand's own side
      let n, heading, at, thumbAim;
      if (g.kind === "rim") {
        // a horn: knuckles outward, fingers over the front of the rim
        n = V(g.out).addScaledVector(fwd, -0.15);
        heading = fwd.clone();
        at = o.clone();
        thumbAim = axis.clone().multiplyScalar(axis.y >= 0 ? 1 : -1).addScaledVector(fwd, -0.3);
      } else if (g.kind === "bar") {
        // palm over the thrust levers, fingers curled over their front
        n = new THREE.Vector3(0, 1, -0.25);
        heading = fwd.clone();
        at = o.clone().addScaledVector(axis, (w.side > 0 ? -1 : 1) * 0.02);
        thumbAim = outward.clone().negate().addScaledVector(fwd, 0.5);
      } else {
        // a stick / throttle head: back of the hand outboard, fingers round
        // its front, the thumb up over the top (the hat switch / the button)
        n = outward.clone().addScaledVector(fwd, -0.22);
        heading = fwd.clone().addScaledVector(axis, -0.15);
        at = o.clone().addScaledVector(axis, -g.hl * 0.25);
        thumbAim = axis.clone().addScaledVector(fwd, 0.45).addScaledVector(outward, -0.25);
      }
      let hand = null;
      try {
        hand = FPH.graspHand(part, {
          side: w.side, k: k, name: "cockpit:" + rec.spec.id + ":" + g.part + ":" + w.side,
          prism: { o: o, axis: axis, u: u, hw: g.hw, hh: g.hh, rc: g.rc, hl: g.hl },
          n: n, heading: heading, at: at, thumbAim: thumbAim,
        }, M.skin);
      } catch (e) { hand = null; }
      if (!hand) return;
      hand.castShadow = false;
      hand.userData.seeThrough = true;
      const arm = FPH.makeArm({ fore: M.fore, upper: M.upper });
      arm.userData.side = w.side;              // entities/watch.js: the watch goes on the LEFT arm
      arm.traverse(function (o2) { if (o2.isMesh) { o2.userData.seeThrough = true; o2.castShadow = false; } });
      rec.root.add(arm);
      hands.push({ hand: hand, arm: arm, side: w.side });
    });
    rec.hands = hands.length ? hands : null;
    rec.handK = k;
    if (rec.hands) dressHands(rec);
  }
  // every frame the seat is seen: each arm from its shoulder to its wrist
  const _hW = new THREE.Vector3(), _hE = new THREE.Vector3(), _hS = new THREE.Vector3(), _hQ = new THREE.Quaternion();
  const _hF = new THREE.Vector3(), _hA = [0, 0, 0], _hB = [0, 0, 0], _hC = [0, 0, 0], _hP = [0, 0, 0];
  function poseHands(rec) {
    const FPH = CBZ.fpHands;
    if (!rec.hands || !FPH) return;
    dressHands(rec);
    const eye = rec.spec.eye, k = rec.handK;
    for (let i = 0; i < rec.hands.length; i++) {
      const h = rec.hands[i], hand = h.hand;
      // the wrist and the hand's rotation in the cockpit root's frame
      _hW.set(0, 0, 0); _hQ.identity();
      for (let o = hand; o && o !== rec.root; o = o.parent) {
        o.updateMatrix();
        _hW.applyMatrix4(o.matrix);
        _hQ.premultiply(o.quaternion);
      }
      // shoulder joint: 19 cm out to its side, 26 below and 8 behind the eye,
      // at the body's (the hand's) scale
      _hS.set(eye.x + (h.side > 0 ? -0.19 : 0.19) * k, eye.y - 0.26 * k, eye.z - 0.08 * k);
      _hA[0] = _hS.x; _hA[1] = _hS.y; _hA[2] = _hS.z;
      _hB[0] = _hW.x; _hB[1] = _hW.y; _hB[2] = _hW.z;
      _hP[0] = h.side > 0 ? -0.8 : 0.8; _hP[1] = -1; _hP[2] = -0.3;           // elbow down and out
      let e = FPH.math.solveElbow(_hA, _hB, _hP, 0.30 * k, 0.265 * k);
      // the wrist bends only so far off the hand's own line (its +Z)
      _hF.set(0, 0, 1).applyQuaternion(_hQ);
      _hC[0] = _hF.x; _hC[1] = _hF.y; _hC[2] = _hF.z;
      e = FPH.math.clampFore(_hB, e, _hC, 0.75, 0.265 * k);
      _hE.set(e[0], e[1], e[2]);
      FPH.poseArm(h.arm, _hW, _hE, _hS, _hQ, k, rec.handsSleeved);
    }
  }
  // the same two functions, for tools/fp-hands-check.mjs (plain node, no aircraft)
  CBZ.cockpitHands = { build: buildHands, pose: poseHands };

  CBZ.cockpitOf = function (craft) { return (craft && craft._cockpit) || null; };

  CBZ.cockpitDetach = function (craft) {
    const rec = craft && craft._cockpit;
    if (!rec) return;
    rec.detached = true;
    const i = live.indexOf(rec);
    if (i >= 0) live.splice(i, 1);
    // the root may be living in cockpit_view's overlay scene rather than
    // under the anchor, so detach it from WHEREVER it currently hangs
    if (rec.root && rec.root.parent) rec.root.parent.remove(rec.root);
    if (rec.anchor && rec.anchor.parent) rec.anchor.parent.remove(rec.anchor);
    // per-craft textures/canvases go; the shared base bitmaps and any shared
    // material/geometry caches inside cockpit_shapes stay (one per class).
    if (rec.tex) { try { rec.tex.dispose(); } catch (e) {} }
    if (rec.hudTex) { try { rec.hudTex.dispose(); } catch (e) {} }
    // Teardown goes through the BUILDER, not a local traversal: cockpit_shapes
    // owns which of its materials are module-cached and shared between every
    // cockpit of a class (`_cockpitShared`). A generic sweep here would dispose
    // those and quietly break the NEXT aircraft of the same type.
    if (CBZ.cockpitShapes && CBZ.cockpitShapes.dispose) {
      try { CBZ.cockpitShapes.dispose(rec.root); } catch (e) { disposeTree(rec.root); }
    } else disposeTree(rec.root);
    rec.canvas = rec.ctx = rec.tex = rec.hudCanvas = rec.hudCtx = rec.hudTex = null;
    if (CBZ.airframes && craft.group) { try { CBZ.airframes.hideDeck(craft.group, false); } catch (e) {} }
    craft._cockpit = null;
  };
  function disposeTree(o) {
    if (!o) return;
    o.traverse(function (n) {
      if (n.geometry && !n.geometry._shared) { try { n.geometry.dispose(); } catch (e) {} }
      const m = n.material;
      if (!m) return;
      const arr = Array.isArray(m) ? m : [m];
      arr.forEach(function (mm) { if (mm && !mm._shared) { try { mm.dispose(); } catch (e) {} } });
    });
  }

  // ============================================================
  //  PAINT
  // ============================================================
  function paintPanel(rec, force) {
    if (!rec.ctx) return;
    const S = CBZ.cockpitFlightState(rec.craft, rec.S);
    CBZ.cockpitPaintPanel(rec.ctx, rec.base, rec.W, rec.H, S, palFor(rec.spec.pal), rec.layout);
    if (rec.tex) rec.tex.needsUpdate = true;
    if (rec.hudCtx && CBZ.cockpitHudDraw) {
      // a helmet display draws the aircraft's symbology where the aircraft
      // is pointing: offset by how far the head is turned (cockpit_view.js)
      const hm = rec.spec.hud && rec.spec.hud.hmd ? (rec.hmdLook || null) : null;
      CBZ.cockpitHudDraw(rec.hudCtx, HUD_CANVAS.w, HUD_CANVAS.h, S,
        { mode: S.lock ? "LOCK" : (S.maxAmmo > 0 ? "A/A" : "NAV"), hmd: !!hm, lookYaw: hm ? hm.yaw : 0, lookPitch: hm ? hm.pitch : 0 });
      if (rec.hudTex) rec.hudTex.needsUpdate = true;
    }
    return S;
  }

  // ============================================================
  //  CONTROL ANIMATION — the minimum set that sells "the aircraft is
  //  responding to me", per the sim-modelling convention: the primary
  //  control tracks input 1:1 with no lag, the pedals move opposite each
  //  other, the power lever tracks the actual power setting, and at least
  //  one instrument moves. We have all four.
  //
  //  RUDDER RATIO: real aircraft scale visible rudder/pedal travel DOWN as
  //  airspeed rises (a 737 goes from ±15° on the ground to ~±8° at cruise
  //  through a ratio changer). Copying that is one multiply and it is the
  //  difference between "the pedals are animated" and "the pedals feel
  //  connected to something".
  // ============================================================
  const _inp = { pitch: 0, roll: 0, yaw: 0, pwr: 0 };
  function readInput() {
    const k = CBZ.keys || {};
    const v2 = !CFG || CFG.FLIGHT_CONTROLS_V2 !== false;
    // pitch: V2 puts it on W/S (S pulls back = nose up); legacy on Space/Ctrl
    let pitch = 0, roll = 0, yaw = 0, pwr = 0;
    if (v2) {
      if (k["s"]) pitch += 1;
      if (k["w"]) pitch -= 1;
      if (k[" "] || k["shift"]) pwr += 1;
      if (k["control"]) pwr -= 1;
    } else {
      if (k[" "]) pitch += 1;
      if (k["control"] || k["shift"]) pitch -= 1;
      if (k["w"]) pwr += 1;
      if (k["s"]) pwr -= 1;
    }
    if (k["a"]) roll -= 1;      // A banks LEFT → stick left
    if (k["d"]) roll += 1;
    if (k["q"]) yaw -= 1;       // Q yaws left → left pedal forward
    if (k["e"]) yaw += 1;
    // the touch layer writes the same key table (systems/touch_vehicle.js),
    // so a phone player's stick moves too, for free.
    _inp.pitch = pitch; _inp.roll = roll; _inp.yaw = yaw; _inp.pwr = pwr;
    return _inp;
  }

  function animate(rec, dt) {
    const p = rec.parts, sp = rec.spec, craft = rec.craft;
    const inp = readInput();
    const ease = 1 - Math.exp(-14 * dt);          // ~70ms to settle: mass, not lag

    // --- primary control ------------------------------------------------
    // A cyclic/stick shows the PILOT'S HAND, so it must follow the input,
    // not the resulting attitude — a stick that lags the aeroplane reads as
    // the aeroplane flying the pilot.
    rec.aStick += (inp.pitch - rec.aStick) * ease;
    rec.aRoll += (inp.roll - rec.aRoll) * ease;
    const isYoke = sp.stick.type === "yoke";
    if (p.stick) {
      const th = (sp.stick.throwDeg || 14) * D2R;
      // pull back (pitch +1) tips the stick TOWARD the pilot = -X rotation
      p.stick.rotation.x = -rec.aStick * th;
      // A YOKE splits the two axes across two parts: the COLUMN (parts.stick)
      // only ever moves fore/aft, and the WHEEL (parts.yoke, its child) takes
      // the roll — rolling the column too would swing the whole assembly out
      // of the panel, which is the classic yoke-rigging mistake.
      p.stick.rotation.z = isYoke ? 0 : -rec.aRoll * th;
    }
    // a wheel turns several times further than a stick leans — that ratio is
    // most of what makes a yoke read as a yoke and not a short stick
    if (p.yoke) p.yoke.rotation.z = -rec.aRoll * (sp.stick.throwDeg || 22) * D2R * 2.4;

    // --- power lever ----------------------------------------------------
    if (p.lever && sp.lever) {
      const want = sp.lever.type === "collective"
        ? clamp(fin(craft.collective, 0.5 + inp.pwr * 0.5), 0, 1)
        : clamp(fin(craft.thr, (fin(craft.throttle, 38) - 38) / 82), 0, 1);
      rec.aLever += (want - rec.aLever) * ease;
      const th = (sp.lever.throwDeg || 36) * D2R;
      const a = -rec.aLever * th;
      p.lever.rotation.x = a;
      // a twin quadrant: both levers ride together (no per-engine model yet —
      // when there is one, this is the single line that splits them)
      if (p.lever.children && p.lever.children.length > 1 && sp.lever.type === "quadrant") {
        p.lever.children[0].rotation.x = 0;
        p.lever.children[1].rotation.x = 0;
      }
    }

    // --- rudder pedals, with the real speed-scheduled ratio --------------
    if (p.pedalL && p.pedalR && sp.pedals) {
      rec.aPed += (inp.yaw - rec.aPed) * ease;
      const kt = Math.abs(fin(craft.airspeed, fin(craft.speed, 0))) * MPS_KT;
      const ratio = clamp(1 - (kt - 60) / 420, 0.53, 1);     // ±15° → ±8° with speed
      const t = rec.aPed * (sp.pedals.travel || 0.07) * ratio;
      p.pedalL.position.z = (p.pedalL.userData.z0 || 0) - t;   // yaw right → right pedal forward
      p.pedalR.position.z = (p.pedalR.userData.z0 || 0) + t;
    }

    // --- the pilot's arms follow the hands the controls just moved ---------
    poseHands(rec);

    // --- backlighting ---------------------------------------------------
    // Instrument backlight is a NIGHT instrument: it ramps with the same
    // CBZ.nightAmount that lights the city's windows, so dusk in the cockpit
    // and dusk in the world are literally the same number.
    const night = clamp(fin(CBZ.nightAmount, 0), 0, 1);
    const lamps = p.lampMats;
    if (lamps && lamps.length) {
      const ei = 0.10 + night * 0.85;
      for (let i = 0; i < lamps.length; i++) if (lamps[i]) lamps[i].emissiveIntensity = ei;
    }
    // the panel bitmap itself darkens slightly by day (a lit LCD in sunlight
    // is washed, not glowing) — one material property, no repaint.
    if (p.panelMesh && p.panelMesh.material && p.panelMesh.material.color) {
      const lum = 0.72 + night * 0.28;
      p.panelMesh.material.color.setScalar(lum);
    }
  }

  // ============================================================
  //  TICK. Registered in the VEHICLES band, right after the flight
  //  integrator (playeraircraft.js drives flight at onUpdate(12)) and well
  //  before presentation, so the glass shows THIS frame's state and the
  //  camera in cockpit_view.js reads a settled cockpit.
  //
  //  The expensive half (repainting the canvas) runs ONLY while the player
  //  is actually looking at it — in the chase camera the panel is a texture
  //  nobody can see, so it costs nothing at all.
  // ============================================================
  CBZ.onUpdate(CBZ.PRIO && CBZ.PRIO.VEHICLES != null ? CBZ.PRIO.VEHICLES + 0.3 : 42.3, function (dt) {
    if (!on()) return;
    if (CBZ.game && CBZ.game.mode !== "city") return;
    // BUILD ON BOARDING, not on the first [V]. The door arc has just spent a
    // second and a half opening a canopy and walking you in; building ~25
    // meshes and one bitmap inside that beat is invisible, whereas building
    // them on the view toggle is a hitch exactly when the camera cuts.
    const P = CBZ.player;
    if (P && P._aircraft && !P._aircraft._cockpit && !P._aircraft.destroyed) {
      const craft0 = P._aircraft;
      if (CBZ.deviceClass === "phone" && !CBZ.cockpitViewActive && (craft0._cpDelay || 0) < 24) {
        craft0._cpDelay = (craft0._cpDelay || 0) + 1;
      } else {
        CBZ.cockpitAttach(craft0);
      }
    }
    if (!live.length) return;
    const hz = Math.max(2, fin(CFG.COCKPIT_PANEL_HZ, 18));
    const period = 1 / hz;
    for (let i = live.length - 1; i >= 0; i--) {
      const rec = live[i];
      const craft = rec.craft;
      // a destroyed / released craft takes its cockpit with it
      if (!craft || craft.destroyed || !craft.group || !craft.group.parent) {
        CBZ.cockpitDetach(craft || { _cockpit: rec });
        continue;
      }
      const seen = !!rec.visible;
      if (!seen) { rec.acc = period; continue; }        // primed to repaint on entry
      animate(rec, dt);
      rec.acc += dt;
      if (rec.acc >= period) { rec.acc = 0; paintPanel(rec); }
    }
  });

  // ============================================================
  //  THE RATCHET (CLAUDE.md THE BLOCK LAW, rule 5).
  //  Two numbers the math gate should pin, both of which may only go DOWN:
  //
  //   specFail   — airframe classes whose generated spec contains a
  //                non-finite number. A NaN here produces an invisible or
  //                exploded cockpit that is miserable to diagnose from a
  //                screenshot, so it is pinned at ZERO and proven by
  //                generating all five costumes against a synthetic craft
  //                on every call. No live aircraft required — this runs in
  //                a headless boot with an empty world.
  //   eyeGuessed — live cockpits whose eye point fell all the way through
  //                to the bounding-box estimate because the airframe has
  //                neither a pilot silhouette nor a tagged canopy. Those
  //                are the seats that will feel wrong, and the fix is one
  //                tag on the model. The number should only ever shrink.
  // ============================================================
  const AUDIT_KEYS = ["panel", "glare", "tub", "frame", "stick", "lever", "pedals", "seat", "hud",
                      "consoleL", "consoleR", "pedestal", "overhead"];
  function specIsFinite(spec) {
    if (!spec) return false;
    if (!Number.isFinite(spec.eye.x) || !Number.isFinite(spec.eye.y) || !Number.isFinite(spec.eye.z)) return false;
    if (!Number.isFinite(spec.scale) || spec.scale <= 0) return false;
    for (let i = 0; i < AUDIT_KEYS.length; i++) {
      const b = spec[AUDIT_KEYS[i]];
      if (!b) continue;
      for (const k in b) {
        const v = b[k];
        if (typeof v === "number" && !Number.isFinite(v)) return false;
      }
    }
    return true;
  }
  //  props      — THE OWNER'S NUMBER. "when in first person in cockpit it
  //               looks shit theres too many props": how many separate
  //               objects are built around a seated pilot, per costume and in
  //               total. Measured by building one of each costume off the
  //               synthetic probes and counting the meshes that come back, so
  //               it is the real build and not a table of intentions.
  //               **MAY ONLY GO DOWN.** Baseline before COCKPIT_CLEAN_V2:
  //               fighter 29 · heli 31 · airliner 30 · bomber 37 · prop 26,
  //               total 153. With V2: 16 · 17 · 18 · 18 · 16, total 85.
  //  overBudget — costumes above the V2 prop budget (cockpit_shapes CLEAN_MAX).
  //               Pinned at ZERO: a new costume, or props growing back into an
  //               old one, is what this catches.
  const PROBES = [
    { airClass: "jet", displayName: "PROBE JET" },
    { airClass: "heli", displayName: "PROBE HELI" },
    { airClass: "airliner", displayName: "PROBE LINER", modelYawOffset: -Math.PI / 2 },
    { airClass: "jet", displayName: "B-2 SPIRIT" },
    { airClass: "prop", displayName: "PROBE PROP" },
  ];
  CBZ.cockpitAudit = function () {
    // synthetic proof: every costume must generate cleanly with NO model at
    // all (the hardest case — the generator has nothing to measure).
    let specFail = 0;
    const SH = CBZ.cockpitShapes;
    const budget = (SH && SH.CLEAN_MAX) || 22;
    const props = {};
    let propTotal = 0, overBudget = 0, worstProps = 0, worstId = null;
    for (let i = 0; i < PROBES.length; i++) {
      let s = null;
      try { s = CBZ.cockpitSpec(PROBES[i]); } catch (e) { s = null; }
      if (!specIsFinite(s)) { specFail++; continue; }
      if (!SH || !SH.build) continue;
      // build it, count what came back, bin it. Counting the MESHES rather
      // than trusting userData.cockpitMeshCount means a part added outside
      // the builder's own put() still shows up in the number.
      let built = null;
      try { built = SH.build(s, {}); } catch (e) { built = null; }
      if (!built || !built.root) continue;
      let n = 0;
      built.root.traverse(function (o) { if (o.isMesh) n++; });
      props[s.id] = n;
      propTotal += n;
      if (n > budget) overBudget++;
      if (n > worstProps) { worstProps = n; worstId = s.id; }
      if (SH.dispose) { try { SH.dispose(built.root); } catch (e) {} }
    }
    let eyeGuessed = 0;
    for (let i = 0; i < live.length; i++) if (live[i].spec.eyeSource === "bbox") eyeGuessed++;
    return {
      specFail: specFail,            // MUST stay 0
      eyeGuessed: eyeGuessed,        // may only go DOWN
      attached: live.length,
      built: attachCount,
      classes: Object.keys(CLASS).length,
      baseBitmaps: baseCache.size,
      // the prop census (see above) — propTotal may only go DOWN,
      // overBudget is pinned at 0
      props: props,
      propTotal: propTotal,
      propBudget: budget,
      propWorst: worstId,
      propWorstCount: worstProps,
      overBudget: overBudget,
      cleanV2: CFG.COCKPIT_CLEAN_V2 !== false,
    };
  };

  // ============================================================
  //  THE SIGHTLINE RATCHET — CBZ.cockpitSightAudit()
  //
  //  OWNER: "the controls go too high and the window starts too high, you
  //  can't see in front of you." That complaint took a screenshot to make and
  //  an argument to settle, which is precisely the kind of thing CLAUDE.md
  //  says must become a NUMBER. So it is one.
  //
  //  WHAT IT MEASURES, and why it is not just an echo of the solve:
  //  city/cockpit_shapes.js solves the panel drop, the glareshield rake and
  //  the nose-deck height ANALYTICALLY against a down-vision line. This does
  //  not read any of that back. It sweeps real rays out of the pilot's eye
  //  through the real built triangles — the hood's taper, the coaming roll,
  //  the bezel, the nose deck, the yoke, whatever a future costume adds —
  //  and reports where they actually stop. If the solve and the geometry ever
  //  disagree, THIS is the number that moves, and the gate fails.
  //
  //  THE READING:
  //    downVisionDeg  degrees below the horizon you can see straight ahead
  //                   over the nose. NEGATIVE means you cannot see the
  //                   horizon at all — you have to look UP to find sky, which
  //                   is what the owner's screenshot was. PASS: >= 15.
  //    upVisionDeg    degrees above the horizon before structure cuts in.
  //    eyeY/glareY/sillY   body-local heights, so "is the glareshield below
  //                   the pilot's eye" is answerable without a raycast at
  //                   all. Real cockpits: glareY sits 0.10-0.20 m under eyeY.
  //    panelTopDeg/panelBotDeg   where the instruments are, measured the same
  //                   way. THIS IS THE OTHER HALF OF THE GATE: the cheap way
  //                   to buy down-vision is to delete the panel, and these
  //                   two numbers make that show up instead of pass.
  //    blocked        downVisionDeg < the shared floor (cockpit_shapes SIGHT.MIN).
  //    hostDownDeg    the same measurement taken against the AIRFRAME's own
  //                   forward structure (null when there is no live craft, or
  //                   the craft has none). seatDownDeg is the worse of the two
  //                   — what the pilot can genuinely see. See hostBlockers.
  //
  //  With aircraft in the world it measures THOSE cockpits. With none — the
  //  math gate boots an empty world — it builds one of each costume off the
  //  same synthetic probes cockpitAudit() uses, measures, and disposes them,
  //  so the ratchet is available in a headless boot with no player and no
  //  aeroplane.
  // ============================================================
  const SIGHT_LO = -50, SIGHT_HI = 70;   // sweep bounds, degrees
  const SIGHT_STEP = 1;                  // coarse step, then 7 bisections (~0.008°)
  const SIGHT_MIN_RUN = 4;               // degrees — narrower than this is a slot,
                                         // not a window (see sightSweep)
  const SIGHT_BAND = 0.11;               // half-width (m) of the forward cone we
                                         // call "straight ahead" — a door pillar
                                         // 0.9 m off the centreline is not what
                                         // stops you seeing the runway.
  const _sr = new THREE.Raycaster();
  const _so = new THREE.Vector3(), _sd = new THREE.Vector3();

  // Collect the meshes that can actually STOP light. Glass and the HUD
  // combiner are tagged by the builder and skipped; so is anything whose
  // material is transparent, because the raycaster does not know or care.
  function sightBlockers(root, out) {
    root.updateWorldMatrix(true, true);
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      const ud = o.userData || {};
      if (ud.glass || ud.seeThrough) return;
      const m = o.material;
      const arr = Array.isArray(m) ? m : [m];
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] && arr[i].transparent && arr[i].opacity < 0.9) return;
      }
      out.push(o);
    });
    return out;
  }

  // Is the forward ray at `deg` (negative = down) blocked? Cast three rays
  // across the eye's forward cone rather than one down the exact centreline:
  // a windscreen centre post is a real obstruction that a single axial ray
  // would walk straight through, and on the costumes that have one it is
  // 0.11-0.16 m wide.
  function sightHit(root, list, eye, deg) {
    if (!list.length) return false;
    const a = deg * Math.PI / 180, sy = Math.sin(a), sz = Math.cos(a);
    for (let k = -1; k <= 1; k++) {
      _so.set(eye.x + k * SIGHT_BAND, eye.y, eye.z);
      _so.applyMatrix4(root.matrixWorld);
      _sd.set(0, sy, sz).transformDirection(root.matrixWorld);
      _sr.set(_so, _sd);
      _sr.near = 0; _sr.far = 40;
      let hit = null;
      try { hit = _sr.intersectObjects(list, false); } catch (e) { hit = null; }
      if (hit && hit.length) return true;
    }
    return false;
  }

  // Sweep, then take the CLEAR RUN nearest the horizon and bisect its two
  // edges. Taking the run nearest zero (rather than "sweep down from level")
  // is what lets this report a broken cockpit honestly: when the shelf sits
  // above the eye there is no clear ray at 0° at all, the nearest run starts
  // somewhere above it, and downVisionDeg comes back NEGATIVE — the exact
  // reading the pre-fix airliner gives and a plain "first blocked angle going
  // down" sweep would have reported as 0.
  //
  // SIGHT_MIN_RUN is not fussiness, it is the lesson from the first reading
  // this function ever produced. The pre-fix airliner floats its glareshield
  // 0.18 m ABOVE the panel's top edge, and that gap is a real, open,
  // one-degree-tall LETTERBOX you can see the world through. Scored naively,
  // peering through a slot between the dashboard and the hood counted as 6°
  // of down-vision. A window you cannot fly an approach through is not a
  // window; a run has to be wide enough to be a view before it counts as one.
  function sightSweep(root, list, eye) {
    const n = Math.round((SIGHT_HI - SIGHT_LO) / SIGHT_STEP) + 1;
    const clear = new Array(n);
    for (let i = 0; i < n; i++) clear[i] = !sightHit(root, list, eye, SIGHT_LO + i * SIGHT_STEP);
    // pick the run whose interval is closest to the horizon; longest wins ties.
    // Two passes: real views first, and only if there are none at all do we
    // fall back to reporting whatever slot exists (so a hopeless cockpit gets
    // a number instead of a shrug).
    let bi = -1, bj = -1;
    for (let pass = 0; pass < 2 && bi < 0; pass++) {
      let bDist = Infinity, bLen = -1;
      for (let i = 0; i < n; i++) {
        if (!clear[i]) continue;
        const s = i;
        let j = i; while (j + 1 < n && clear[j + 1]) j++;
        i = j;                                   // the outer loop resumes past this run
        const lo = SIGHT_LO + s * SIGHT_STEP, hi = SIGHT_LO + j * SIGHT_STEP;
        const len = hi - lo;
        if (pass === 0 && len < SIGHT_MIN_RUN) continue;
        const d = (lo <= 0 && hi >= 0) ? 0 : Math.min(Math.abs(lo), Math.abs(hi));
        if (d < bDist - 1e-9 || (Math.abs(d - bDist) < 1e-9 && len > bLen)) { bDist = d; bLen = len; bi = s; bj = j; }
      }
    }
    if (bi < 0) return { down: -90, up: -90, ok: false };
    // bisect each edge into the neighbouring blocked step
    function edge(clearDeg, blockedDeg) {
      let c = clearDeg, b = blockedDeg;
      for (let k = 0; k < 7; k++) {
        const mid = (c + b) / 2;
        if (sightHit(root, list, eye, mid)) b = mid; else c = mid;
      }
      return c;
    }
    const loDeg = SIGHT_LO + bi * SIGHT_STEP, hiDeg = SIGHT_LO + bj * SIGHT_STEP;
    const down = bi > 0 ? edge(loDeg, loDeg - SIGHT_STEP) : loDeg;
    const up = bj < n - 1 ? edge(hiDeg, hiDeg + SIGHT_STEP) : hiDeg;
    return { down: -down, up: up, ok: true };
  }

  // ---- the AIRFRAME's own forward structure ------------------------------
  // A cockpit that measures only ITS OWN furniture is a stat fiction the
  // moment `spec.minimal` is true, because minimal exists precisely for the
  // airframes that brought their own modelled flight deck (the airport
  // airliner: island_airport.js buildCabin puts a console block and a front
  // wall in there). Reporting "17° of down-vision" while the player is
  // looking at somebody else's bulkhead is exactly the kind of number
  // CLAUDE.md bans. So when there is a real craft we sweep its body too and
  // publish hostDownDeg beside ours.
  //
  // It is deliberately NOT folded into `blocked`: these four files cannot fix
  // another builder's geometry, and a ratchet nobody can make pass is a
  // ratchet everybody learns to ignore. hostBlocked is the separate flag, and
  // the two together say WHOSE geometry is in the way.
  const HOST_CAP = 64;          // meshes; the nose box is small, this is slack
  const HOST_FWD = 14;          // m ahead of the eye worth testing
  const HOST_SIDE = 1.8, HOST_VERT = 3.2;
  const _hb = new THREE.Box3(), _hm = new THREE.Matrix4(), _hi = new THREE.Matrix4();
  function litUp(o, stop) {      // visible, and every ancestor up to `stop` too
    let n = o;
    while (n && n !== stop) { if (n.visible === false) return false; n = n.parent; }
    return true;
  }
  // ...and is it OUR furniture or a CREW MEMBER, anywhere up the chain? A
  // seated body (AIR_PILOT_VISIBLE) is ~40 meshes hanging off a tagged node,
  // and none of the leaves carry the tag. A pilot is not "forward structure"
  // — measuring the view through your own shoulder would report an airframe
  // that cannot see the runway because somebody is sitting in it.
  function crewUp(o, stop) {
    let n = o;
    while (n && n !== stop) {
      const ud = n.userData;
      if (ud && (ud.cockpit === true || ud.pilot === true || ud.glass === true || ud.seeThrough === true)) return true;
      n = n.parent;
    }
    return false;
  }
  function hostBlockers(craft, anchor, eye) {
    const out = [];
    const grp = craft && craft.group;
    if (!grp || !anchor) return out;
    grp.updateWorldMatrix(true, true);
    anchor.updateWorldMatrix(true, false);
    _hi.copy(anchor.matrixWorld).invert();
    grp.traverse(function (o) {
      if (out.length >= HOST_CAP) return;
      if (!o.isMesh || !o.geometry) return;
      const ud = o.userData || {};
      // our own furniture (measured separately), real glass, the combiner, and
      // the cosmetic pilot silhouette — which cockpit_view.js hides while you
      // are sitting in his head, and which the raycaster would happily hit
      // anyway because r128's raycast ignores `visible`.
      if (ud.cockpit || ud.glass || ud.seeThrough || ud.pilot) return;
      if (crewUp(o, grp)) return;
      if (!litUp(o, grp)) return;
      const m = o.material, arr = Array.isArray(m) ? m : [m];
      for (let i = 0; i < arr.length; i++) if (arr[i] && arr[i].transparent && arr[i].opacity < 0.9) return;
      if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch (e) { return; } }
      if (!o.geometry.boundingBox) return;
      _hb.copy(o.geometry.boundingBox);
      _hm.copy(_hi).multiply(o.matrixWorld);
      _hb.applyMatrix4(_hm);                       // into the canonical body frame
      if (!Number.isFinite(_hb.max.z)) return;
      if (_hb.max.z < eye.z + 0.05 || _hb.min.z > eye.z + HOST_FWD) return;
      if (_hb.max.x < eye.x - HOST_SIDE || _hb.min.x > eye.x + HOST_SIDE) return;
      if (_hb.max.y < eye.y - HOST_VERT || _hb.min.y > eye.y + HOST_VERT) return;
      out.push(o);
    });
    return out;
  }

  // Highest / lowest body-local Y of a named mesh, within the forward cone.
  // Read off the GEOMETRY (through the mesh's own matrix relative to the
  // cockpit root), never off `position` — a taper and a rotation both move
  // the edge that matters and neither shows up in a position vector.
  const _eb = new THREE.Box3(), _em = new THREE.Matrix4(), _ei = new THREE.Matrix4();
  function partExtent(root, name) {
    let hi = null, lo = null;
    _ei.copy(root.matrixWorld).invert();
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry || o.name !== name) return;
      if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch (e) { return; } }
      if (!o.geometry.boundingBox) return;
      _eb.copy(o.geometry.boundingBox);
      _em.copy(_ei).multiply(o.matrixWorld);
      _eb.applyMatrix4(_em);
      if (!Number.isFinite(_eb.max.y) || !Number.isFinite(_eb.min.y)) return;
      hi = hi == null ? _eb.max.y : Math.max(hi, _eb.max.y);
      lo = lo == null ? _eb.min.y : Math.min(lo, _eb.min.y);
    });
    return { hi: hi, lo: lo };
  }

  function sightOne(id, root, spec, live1) {
    const eye = spec.eye;
    const list = sightBlockers(root, []);
    const sw = sightSweep(root, list, eye);
    const rec = (root.userData && root.userData.sight) || {};
    // the airframe's own forward structure, swept in the ANCHOR's frame — the
    // cockpit root may be living in the overlay scene at identity while the
    // aeroplane is three kilometres away, and the two frames only agree
    // body-locally. Both are the same body-local coordinates, so the two
    // sweeps are directly comparable.
    let hostDeg = null, hostN = 0;
    if (live1 && live1.craft && live1.anchor) {
      try {
        const hl = hostBlockers(live1.craft, live1.anchor, eye);
        hostN = hl.length;
        if (hl.length) hostDeg = +sightSweep(live1.anchor, hl, eye).down.toFixed(2);
      } catch (e) { hostDeg = null; }
    }
    // measured first, solved only as the fallback for a costume that skipped
    // the part entirely (spec.minimal builds no windscreen)
    const gl = partExtent(root, "cockpit-glareshield");
    const ws = partExtent(root, "cockpit-windscreen");
    const pn = partExtent(root, "cockpit-panel");
    const glareY = gl.hi != null ? gl.hi : fin(rec.glareY, eye.y);
    const sillY = ws.lo != null ? ws.lo : fin(rec.sillY, glareY);
    const panelTopDeg = pn.hi != null
      ? -Math.atan2(pn.hi - eye.y, Math.max(0.01, fin(rec.panelCz, eye.z + 0.8) - eye.z)) * R2D : null;
    const panelBotDeg = pn.lo != null
      ? -Math.atan2(pn.lo - eye.y, Math.max(0.01, fin(rec.panelCz, eye.z + 0.8) - eye.z)) * R2D : null;
    return {
      id: id,
      downVisionDeg: +sw.down.toFixed(2),
      upVisionDeg: +sw.up.toFixed(2),
      eyeY: +eye.y.toFixed(4),
      glareY: +glareY.toFixed(4),
      sillY: +sillY.toFixed(4),
      glareBelowEye: +(eye.y - glareY).toFixed(4),   // real cockpits: 0.10-0.20 m
      panelTopDeg: panelTopDeg == null ? null : +panelTopDeg.toFixed(2),
      panelBotDeg: panelBotDeg == null ? null : +panelBotDeg.toFixed(2),
      panelVisible: pn.hi != null && pn.lo != null && (pn.hi - pn.lo) > 0.05,
      wantDownDeg: fin(rec.wantDownDeg, 0),
      solved: !!rec.on,
      blockers: list.length,
      // null = nothing measured (no live craft, or a craft with no forward
      // structure of its own). A NUMBER is what the airframe itself allows.
      hostDownDeg: hostDeg,
      hostBlockers: hostN,
      // what the pilot can ACTUALLY see, which is whichever of the two is worse
      seatDownDeg: hostDeg == null ? +sw.down.toFixed(2) : +Math.min(sw.down, hostDeg).toFixed(2),
    };
  }

  CBZ.cockpitSightAudit = function () {
    const SH = CBZ.cockpitShapes;
    const MIN = (SH && SH.SIGHT && SH.SIGHT.MIN) || 15;
    const per = [];
    let temp = [];
    if (live.length) {
      for (let i = 0; i < live.length; i++) {
        const r = live[i];
        if (r && r.root && r.spec) { try { per.push(sightOne(r.spec.id + ":" + (r.spec.name || "craft"), r.root, r.spec, r)); } catch (e) {} }
      }
    }
    if (!per.length && SH && SH.build) {
      // no aeroplane in the world: build one of each costume, measure, bin it.
      const probes = PROBES;
      for (let i = 0; i < probes.length; i++) {
        let spec = null, built = null;
        try { spec = CBZ.cockpitSpec(probes[i]); built = SH.build(spec, {}); } catch (e) { built = null; }
        if (!built || !built.root) continue;
        try { per.push(sightOne(spec.id, built.root, spec)); } catch (e) {}
        temp.push(built.root);
      }
    }
    for (let i = 0; i < temp.length; i++) {
      if (SH && SH.dispose) { try { SH.dispose(temp[i]); } catch (e) {} }
    }
    temp = null;
    if (!per.length) {
      return { ok: false, measured: 0, blocked: true, minDeg: MIN,
        downVisionDeg: null, upVisionDeg: null, eyeY: null, glareY: null, sillY: null, per: [] };
    }
    // report the WORST cockpit at the top level — a ratchet that averages is a
    // ratchet that hides the one broken costume.
    let w = per[0];
    for (let i = 1; i < per.length; i++) if (per[i].downVisionDeg < w.downVisionDeg) w = per[i];
    return {
      ok: true,
      measured: per.length,
      minDeg: MIN,
      worst: w.id,
      downVisionDeg: w.downVisionDeg,
      upVisionDeg: w.upVisionDeg,
      eyeY: w.eyeY,
      glareY: w.glareY,
      sillY: w.sillY,
      panelTopDeg: w.panelTopDeg,
      panelBotDeg: w.panelBotDeg,
      // THE PASS CONDITION. `blocked` false + downVisionDeg >= 15 is the pin.
      blocked: !(w.downVisionDeg >= MIN),
      // the airframe's half of the answer, reported apart from the pin because
      // it lives in somebody else's builder (see hostBlockers above). null
      // when nothing was measurable.
      hostDownDeg: w.hostDownDeg,
      seatDownDeg: w.seatDownDeg,
      hostBlocked: per.some(function (p) { return p.hostDownDeg != null && p.hostDownDeg < MIN; }),
      // ...and the guard on the cheap fix: every cockpit must still HAVE a
      // readable panel below the sightline. Deleting the panel would take
      // downVisionDeg up and this straight to false.
      panelsIntact: per.every(function (p) { return p.panelVisible; }),
      per: per,
    };
  };

  // exposed for cockpit_view.js and for probes
  CBZ.cockpitLive = function () { return live; };
  CBZ.cockpitClasses = CLASS;
})();
