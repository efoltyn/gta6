/* ============================================================
   systems/camera.js — third-person follow camera.
   Techniques (researched): Unity-style critically-damped SmoothDamp
   so the camera lags then settles without overshoot, velocity-based
   look-ahead so you see where you're going, a subtle FOV kick at
   speed, smoothed crouch height, and raycast collision so it never
   clips through walls.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const { camera, canvas, player } = CBZ;
  const SENS = CBZ.TUNE.sens;

  // ---- CAM_TP_V2 (owner: "TP camera zooms in and out on its own — kill
  // that. Behave like Fortnite: FIXED follow distance, locked over-shoulder
  // offset, rigid orbit around a pivot above the character, aim pulls to a
  // slightly tighter FIXED shoulder view"). Under the flag, city on-foot TP:
  //   · distance is a CONSTANT (DIST 4.0 / ADS 2.4) — no wheel-zoom scaling,
  //     no melee zoom; the only distance changes are the fast fixed-target
  //     ADS punch-in and the collision clamp (both snappy, never a drift);
  //   · FOV is a CONSTANT (60 / ADS 50) — the speed kick is off;
  //   · yaw orbit is RIGID 1:1 with the mouse (no smYaw trail) and the
  //     relaxed tier gets the same pitch-true look target as presenting;
  //   · position/look SmoothDamp collapse to near-rigid so the collision
  //     clamp engages/releases instantly (UE spring-arm behavior) instead of
  //     re-zooming gradually.
  // Also under V2: hold [B] on foot to swing the camera around and view your
  // character from the FRONT (outfit check); release to swing back.
  // FIRST PERSON IS UNTOUCHED: every FP path returns before this tier runs.
  if (CBZ.CONFIG.CAM_TP_V2 == null) CBZ.CONFIG.CAM_TP_V2 = true;

  // ---- CAMERA POLISH PASS (2026-07-19) — each item behind its own flag, all
  // one-line reverts. The V2 personality (rigid boom, constant lens, decisive
  // clamp) is PRESERVED; these remove its rough edges, they don't soften it.
  if (CBZ.CONFIG.CAM_TOUCH_PITCH == null) CBZ.CONFIG.CAM_TOUCH_PITCH = true;         // widened touch-look pitch range hook (touch.js consults it)
  if (CBZ.CONFIG.CAM_OCCLUDE_FADE == null) CBZ.CONFIG.CAM_OCCLUDE_FADE = true;       // occlusion: FOLLOW the wall (floor 3.0→1.6) instead of ballooning; true occluder fade deferred (merged-batch materials can't fade per-group)
  if (CBZ.CONFIG.CAM_VEHICLE_FREELOOK == null) CBZ.CONFIG.CAM_VEHICLE_FREELOOK = true; // driving: mouse-look suspends auto-recenter; hold MMB = look back
  if (CBZ.CONFIG.CAM_AIR_BANK == null) CBZ.CONFIG.CAM_AIR_BANK = true;               // chase cam leans into a fraction of aircraft roll (cars stay level)
  if (CBZ.CONFIG.CAM_SPRINT_FOV == null) CBZ.CONFIG.CAM_SPRINT_FOV = false;          // opt-in sprint FOV swell (+7° over 0.4s). SHIPS DARK — owner disliked auto-zoom; one flag flip to try it
  if (CBZ.CONFIG.CAM_SHOULDER_SWAP == null) CBZ.CONFIG.CAM_SHOULDER_SWAP = true;     // MMB click on foot flips the over-shoulder side (smooth ~0.2s through centre)
  if (CBZ.CONFIG.CAM_FACING_BLEND == null) CBZ.CONFIG.CAM_FACING_BLEND = true;       // draw/holster: body-facing ease ramps in over 0.25s instead of whipping to the new target
  if (CBZ.CONFIG.CAM_TP_BREATHE == null) CBZ.CONFIG.CAM_TP_BREATHE = false;          // taste flag: 0.07s TP position smoothing (rigid 0.02s stays default)

  // ---- RDR2 ORBIT PASS (2026-08-03) — three owner complaints, one root ----
  // OWNER: (1) "I can't look all the way to the sky — a helicopter overhead is
  // unfindable"; (2) "looking up also changes the angle" — pitching should be a
  // clean orbit, not a reframing; (3) in a small room the camera should come IN
  // over the shoulder, smoothly, the way RDR2 does when you cross a doorway.
  //
  // (1) and (2) are the SAME arithmetic fault and it is measurable. The look
  // target used to be `LOOK_Y + sin(pitch)*LEAD` while the camera orbits to
  // `HEIGHT + sin(pitch)*DIST` — both move the SAME way, so the view direction
  // barely tilts at all. With the shipped city numbers (HEIGHT 1.7 / DIST 4.35 /
  // LOOK_Y 1.52 / LEAD 4.6) a full -1.0 rad (57°) mouse-up produced a view
  // pitched **4.6° up**: a 12:1 loss. The file's own comment predicted this
  // ("below aimLead·pf = camDist the vertical response INVERTS") and then landed
  // the tier 0.25 m above the inversion point. Meanwhile the camera really DID
  // swing under the pavement, where `dy = max(dy, ground+0.35)` pinned it — so
  // looking up put the lens at your heels, level, staring at your shins. There
  // was no sky in the frame because the frame never pointed at any.
  //
  // The answer is the textbook one and it deletes tuning rather than adding it:
  // a PURE ORBIT. The look target is anchored to the SAME pivot the camera
  // orbits and pushed along the mouse's own direction, so the view direction IS
  // the mouse direction (1:1, no gain, no inversion) and the character's place
  // in frame is INVARIANT to pitch — which is complaint (2) answered exactly.
  // The framing that offset is worth is preserved, not re-tasted: the constant
  // screen tilt is DERIVED each frame from the tier's own resting constants, so
  // at its resting pitch every tier frames identically to today.
  //   CAM_RDR2_ORBIT — the orbit + the widened up-pitch + the floor-aware boom
  //   CAM_ROOM_BOOM  — the interior pull-in (probes + damped boom/pivot)
  // FIRST PERSON IS SACRED: the FP branch returns long before any of this, and
  // pitchLimits() hands FP the untouched legacy envelope.
  if (CBZ.CONFIG.CAM_RDR2_ORBIT == null) CBZ.CONFIG.CAM_RDR2_ORBIT = true;
  if (CBZ.CONFIG.CAM_ROOM_BOOM == null) CBZ.CONFIG.CAM_ROOM_BOOM = true;

  // ---- TOUCH_TP_CAMERA_V2 (owner, 2026-07-28: "iPad needs third person
  // improved"). THE ROOT FINDING, and it is arithmetic rather than taste:
  // CBZ.camZoom has exactly ONE non-desktop caller in the whole repo —
  // touch.js's pinch — and under CAM_TP_V2 (default ON since the Fortnite pass)
  // the city on-foot boom is a CONSTANT (`shoulder ? TP.DIST_AIM : TP.DIST`)
  // that never reads zoomTarget, while the city driving/flying branch returns
  // early on its own fixed `cameraBack`. So **pinch-to-zoom has been a dead
  // gesture in the entire city — on foot AND in every vehicle — since the day
  // the boom was locked.** It still works in survival/jail because those tiers
  // are the only ones that still read zoomTarget.
  //
  // The fix does NOT re-open the wheel-zoom the owner asked to have killed: the
  // constant boom stays the constant boom, and touch gets a separate multiplier
  // (`tpTrim`) that ONLY a real pinch can move, clamped, reset with the zoom,
  // and never applied while ADS (the ADS punch-in is a fixed target by design —
  // a trimmed one would be a different bug of the same family).
  //   CAM_TP_TOUCH_ZOOM    — the pinch trim itself
  //   CAM_TOUCH_PITCH_FULL — the touch TP pitch envelope opens to the desktop
  //                          range now that touch HAS an escape hatch (see
  //                          camTouchPitchRange for the whole argument)
  if (CBZ.CONFIG.TOUCH_TP_CAMERA_V2 == null) CBZ.CONFIG.TOUCH_TP_CAMERA_V2 = true;
  if (CBZ.CONFIG.CAM_TP_TOUCH_ZOOM == null) CBZ.CONFIG.CAM_TP_TOUCH_ZOOM = true;
  if (CBZ.CONFIG.CAM_TOUCH_PITCH_FULL == null) CBZ.CONFIG.CAM_TOUCH_PITCH_FULL = true;
  const tpTouch = () => CBZ.CONFIG.TOUCH_TP_CAMERA_V2 !== false && !!CBZ.touchMode;

  // ---- FIXED ANGLE (2026-08-15) — owner, with a photo of the frame he wants:
  // "when I look around it isn't looking around only, it's also changing my
  // camera angle — make it a FIXED angle like the one I'm showing."
  //
  // ==== DEFAULT OFF as of 2026-08-20. THE PIN WAS TREATING A SYMPTOM. ========
  // Read that complaint again next to the bug found today: `cam.pitch` is
  // DOWN-positive and the mouse handler SUBTRACTED the drag, so third-person
  // vertical look was INVERTED. Dragging down swung the boom UP into a top-down
  // stare; dragging up dropped it to your heels. That is precisely, and only,
  // "it isn't looking around, it's changing my camera angle" — the owner was
  // describing an inverted axis, and the answer shipped here was to stop the
  // camera from pitching at all. It worked the way amputation works.
  //
  // The same owner said it again on 2026-08-20 ("on FPS the way I drag is the
  // way the cam moves, on 3rd person it is opposite ... it changes angle not
  // direction of looking") — a second report of one unfixed sign, and proof the
  // pin never addressed it: under the pin vertical mouse moves NOTHING you can
  // see, which is not "looking around" either. tools/camera-look-check.mjs
  // measures exactly that: pinned, a 0.144 rad drag moves the lens 0.003.
  //
  // With the sign corrected the pure orbit already keeps the promise the pin
  // was reaching for — `camAudit().frameTilt` is CONSTANT across a pitch sweep,
  // so the character does not move in frame; only the view direction changes.
  // That is the Fortnite behaviour the owner keeps citing, and it is what the
  // RDR2 pass was built to deliver before the inversion masked it.
  //
  // The flag stays, whole: `CBZ.CONFIG.CAM_TP_FIXED_ANGLE = true` restores the
  // pinned frame, the aim band, the sliding reticle and camAimDecoupled()
  // exactly as they were. Nothing below this line changed.
  // =========================================================================
  //
  // The RDR2 pass above answered the OTHER half of this. It made the view pitch
  // 1:1 with the mouse and held the character's place in frame — but it did that
  // with a PURE ORBIT, so the lens itself still swings a whole boom's worth: a
  // full look-up drops the camera to your heels (by design — that is how you get
  // sky in frame) and a look-down lifts it over your head into a top-down stare.
  // Framing invariance is not the same promise as a fixed shot, and the shot is
  // what the owner photographed: a lens a little above the shoulder, near level,
  // the street running to the horizon. That frame should be the frame, always.
  //
  // So the city on-foot rig is pinned to its resting angle (CITY_TP.PITCH) and
  // vertical look stops driving the CAMERA at all. It drives the GUN instead:
  //   · cam.pitch still moves 1:1 with the finger/mouse, clamped to an aim band
  //     sized so the impact point stays on screen (FIX_AIM_UP/FIX_AIM_DOWN vs a
  //     60° vertical FOV — see the numbers at the constants);
  //   · systems/fpsmode.js's aimForward() reads that pitch directly instead of
  //     the lens (CBZ.camAimDecoupled below), so rounds, the acquire cone and
  //     the reticle all agree — and the reticle, which is already drawn at the
  //     projected impact point, SLIDES up and down the screen. That slide is the
  //     feedback the camera used to give by tilting.
  // The sky is not lost: pressing AIM releases the pin and the pure orbit is
  // back, whole envelope included, so a helicopter overhead is still reachable
  // exactly as the RDR2 pass made it (CAM_FIXED_ADS_FREE=0 pins that too).
  // FIRST PERSON IS SACRED, as everywhere else in this file: fps.active returns
  // long before the tier runs and tpFixedFrame() refuses outright.
  if (CBZ.CONFIG.CAM_TP_FIXED_ANGLE == null) CBZ.CONFIG.CAM_TP_FIXED_ANGLE = false;
  // ---- YOU CAN SEE THE GUN (2026-08-20) — owner, with a clip of a third-person
  // shooter as the reference: "in our third person when holding gun you can't
  // see the gun. Fix the angle so we can see the gun better when shooting."
  //
  // He is right, and it was measurable rather than a matter of taste: with the
  // shipped framing, ZERO percent of the drawn weapon's barrel reached the lens
  // while firing. tools/tp-gun-view-check.mjs is the number — it boots the real
  // city, walks the drawn gun's own bore in screen space and ray-tests every
  // point against the player's own body, then reports what survives, with the
  // fix on and off, from the same stage.
  //
  // WHY it was zero, and it is not the obvious reason. A 2026-07 Fortnite pass
  // decided that holding a weapon must not move the camera, so armed-at-rest
  // ran the relaxed 4.35 m boom with a 0.68 m shoulder offset and ONLY RMB
  // changed anything. The offset is the part people reach for first and it is
  // the weaker lever: at 4.35 m, 0.68 m is 9° of frame, and doubling it buys
  // about 6 cm of clearance past a torso the firing arm is standing in front of
  // anyway. The lever that actually decides it is the LOOK LEAD. Leading the
  // look target 12 m down-range grows the pure orbit's derived FRAME_TILT to
  // ~0.17 rad, which settles the character low in frame and silhouettes the
  // weapon against the thing it is pointed at. ADS had that lead all along —
  // which is exactly why scoping was the one armed state you could see your own
  // gun in — and firing did not. So "when shooting" looked no different from
  // walking, because for the camera it WAS no different.
  //
  // What this flag turns on, then:
  //   · framing reads a THREE-TIER table (CBZ.tpArmTier → CITY_TP): carry,
  //     present (trigger down / firing / the ~0.9 s post-shot settle), ADS;
  //   · presenting takes ADS's long look lead and shoulder framing, at the
  //     hip-fire lens (the FOV punch stays ADS-only).
  // Measured on the airport apron, carbine, same spot, fix off → on:
  //     firing   0% of the barrel visible  →  77%,  muzzle off the shoulder → on
  //     scoping 81%                        →  77%   (same constants; noise)
  //     carrying 54%                       →  54%   (deliberately unchanged —
  //                                                  see the CARRY note in
  //                                                  src/city/camera.js)
  // Presenting is not a new signal: systems/fpsmode.js has published
  // CBZ.tpPresenting for the yaw and damp switches all along; framing was the
  // one consumer still ignoring it. Flip false for the old hidden-gun framing.
  //
  // MEASURED UNDER THE PIN, AND IT SURVIVES WITHOUT IT (merge note, same day).
  // Those numbers were taken while CAM_TP_FIXED_ANGLE defaulted TRUE. It now
  // defaults FALSE — the inverted-look fix above made the pin unnecessary — so
  // the lens pitches with your mouse again. Two consequences, both checked
  // rather than assumed:
  //   · the FRAMING numbers are unchanged, because they are measured at the
  //     tier's resting pitch and the boom/offset/lead arithmetic never read the
  //     pin;
  //   · the sibling barrel fix in systems/holsterprops.js (aim the gun along
  //     CBZ.playerAimDir, not the lens quaternion) becomes a NO-OP by identity:
  //     with the pin off, camAimDecoupled() is false and playerAimDir returns
  //     the lens direction. It stays because the flag is still there — turn the
  //     pin back on and the barrel must not go back to pointing at the horizon.
  if (CBZ.CONFIG.CAM_TP_GUN_VISIBLE == null) CBZ.CONFIG.CAM_TP_GUN_VISIBLE = true;
  if (CBZ.CONFIG.CAM_FIXED_ADS_FREE == null) CBZ.CONFIG.CAM_FIXED_ADS_FREE = true;
  // The aim band. Vertical half-FOV is 30° (CITY_TP.FOV 60), and the reticle is
  // the PROJECTED impact point, so an aim of θ lands it tan θ / tan 30° of the
  // way to the frame edge. 0.40 rad = 22.9° → 73% of the way up, comfortably on
  // screen with the cone drawn around it; 0.36 rad down is past where the
  // pavement takes the ray anyway. Wider than this and the crosshair leaves the
  // picture, which is a worse bug than the one being fixed.
  const FIX_AIM_UP = -0.40, FIX_AIM_DOWN = 0.36;
  const FIX_BLEND = 7.5;      // 1/s — pin↔free ease when AIM is pressed/released
  let fixedK = 0;             // 0 = free orbit (the RDR2 rig), 1 = pinned frame
  let _rigPitch = 0;          // the angle the boom actually flew at last frame

  // ---- WHICH ARMED TIER IS THE FRAME IN RIGHT NOW? -------------------------
  // ONE definition, shared by this file's guarded fallback and the authoritative
  // CITY_TP in src/city/camera.js, so the two copies can never disagree about
  // what "presenting" means:
  //     0 = CARRY    gun out, not pointed at anything (walking the street)
  //     1 = PRESENT  trigger down, firing, or the ~0.9s post-shot settle
  //     2 = ADS      RMB/scoping
  // Presenting is systems/fpsmode.js's signal (CBZ.tpPresenting), which is the
  // same one the damps already ride on — the framing just stopped ignoring it.
  CBZ.tpArmTier = function () {
    if (CBZ.isADS && CBZ.isADS()) return 2;
    if (CBZ.tpPresenting && CBZ.tpPresenting()) return 1;
    return 0;
  };

  // ---- CITY THIRD-PERSON FRAMING (Fortnite over-shoulder) — guarded FALLBACK ----
  // src/city/camera.js IS loaded by index.html (later than this file) and is the
  // AUTHORITATIVE tuning surface: it re-assigns CBZ.CITY_TP unconditionally, so
  // any edit made to the copy below is silently overwritten at load time. This
  // guarded copy exists only so the TP path never sees CITY_TP undefined if the
  // city file is ever dropped from the page. TUNE IN src/city/camera.js, NOT HERE.
  if (!CBZ.CITY_TP) CBZ.CITY_TP = {
    // (values mirror src/city/camera.js — the authoritative copy; keep in sync)
    HEIGHT: 1.7,       // rig pivot height — a touch above the head
    DIST: 4.35,        // three-pivot follow boom
    SIDE: 0.68,        // explicit right-shoulder offset
    PITCH: 0.10,       // default orbit pitch on city entry — mild down-gaze
    LOOK_Y: 1.52,      // look-target height above feet
    LEAD: 4.6,         // forward look-ahead
    DAMP_POS: 0.18,    // position SmoothDamp time (lazy settle; mirror of city/camera.js)
    DAMP_YAW: 9.0,     // relaxed yaw chase rate
    DAMP_YAW_AIM: 26,  // yaw chase while armed — near-rigid so aiming never feels mushy
    FOV: 60,           // base FOV
    // GUN-VISIBLE armed tiers (CAM_TP_GUN_VISIBLE) — see city/camera.js.
    DIST_CARRY: 4.35, DIST_PRESENT: 2.20, DIST_ADS: 2.65,
    SIDE_CARRY: 0.68, SIDE_PRESENT: 1.50, SIDE_ADS: 1.12,
    HEIGHT_CARRY: 1.70, HEIGHT_PRESENT: 1.55, HEIGHT_ADS: 1.58,
    // LEGACY tier (CAM_TP_GUN_VISIBLE=false): armed-at-rest = the SAME frame as
    // relaxed, only RMB/ADS punched in — the framing that hid the gun.
    DIST_AIM_BASE: 4.35, DIST_AIM_ADS: 2.65,
    SIDE_AIM_BASE: 0.68, SIDE_AIM_ADS: 1.12,
    FOV_AIM_BASE: 60,    FOV_AIM_ADS: 50,
    HEIGHT_AIM_BASE: 1.7, HEIGHT_AIM_ADS: 1.58,
    PITCH_LOOK: 1.0,   // how strongly the armed look target follows player pitch (FIX 1: aim vertically + stable framing)
    _gv() { return CBZ.CONFIG.CAM_TP_GUN_VISIBLE !== false; },
    _tier() { return CBZ.tpArmTier ? CBZ.tpArmTier() : ((CBZ.isADS && CBZ.isADS()) ? 2 : 0); },
    get DIST_AIM() { const t = this._tier(); return this._gv() ? [this.DIST_CARRY, this.DIST_PRESENT, this.DIST_ADS][t] : (t === 2 ? this.DIST_AIM_ADS : this.DIST_AIM_BASE); },
    get SIDE_AIM() { const t = this._tier(); return this._gv() ? [this.SIDE_CARRY, this.SIDE_PRESENT, this.SIDE_ADS][t] : (t === 2 ? this.SIDE_AIM_ADS : this.SIDE_AIM_BASE); },
    get HEIGHT_AIM() { const t = this._tier(); return this._gv() ? [this.HEIGHT_CARRY, this.HEIGHT_PRESENT, this.HEIGHT_ADS][t] : (t === 2 ? this.HEIGHT_AIM_ADS : this.HEIGHT_AIM_BASE); },
    get FOV_AIM()  { return (CBZ.isADS && CBZ.isADS()) ? this.FOV_AIM_ADS  : this.FOV_AIM_BASE; },
  };

  // ---- zoom (scroll wheel / pinch). default sits wide; clamps in [MIN,MAX] ----
  const ZMIN = 5.2, ZMAX = 16, DEF = CBZ.TUNE.camDist;
  let camDist = DEF;        // smoothed actual distance
  let zoomTarget = DEF;     // where zoom wants to be
  function clampZoom(v) { return Math.max(ZMIN, Math.min(ZMAX, v)); }
  // TOUCH BOOM TRIM (CAM_TP_TOUCH_ZOOM) — a MULTIPLIER on the fixed V2 boom,
  // not a second zoom target. The locked-distance personality is preserved
  // exactly: nothing moves it but a pinch, and with no pinch it is 1.0, so
  // every frame is byte-identical to today. Range is deliberately modest —
  // 4.35 m on foot becomes 2.70…8.70 m, 9.5 m behind a car becomes 5.9…19 m —
  // because the point is "let me see past the fuselage / read the street", not
  // "hand the wheel-zoom back".
  const TRIM_MIN = 0.62, TRIM_MAX = 2.0;
  let tpTrim = 1;
  CBZ.camTouchTrim = function () {
    return (CBZ.CONFIG.CAM_TP_TOUCH_ZOOM === false || !tpTouch()) ? 1 : tpTrim;
  };
  // The trim is multiplicative because a pinch is: the same finger travel must
  // pull the same FRACTION of the boom whether you are on foot at 4.35 m or
  // behind an airliner at 30 m. `d` keeps its existing sign convention from the
  // one live caller (touch.js: spread → negative → closer).
  CBZ.camTouchZoom = function (d) {
    if (CBZ.CONFIG.CAM_TP_TOUCH_ZOOM === false) return tpTrim;
    tpTrim = Math.max(TRIM_MIN, Math.min(TRIM_MAX, tpTrim * Math.exp((+d || 0) * 0.06)));
    return tpTrim;
  };
  // ONE entry point, unchanged for desktop. On touch the pinch drives the trim
  // (which is the only thing the city tiers actually read) AND the legacy
  // zoomTarget, so survival / jail — which still run the old wheel-zoom boom —
  // keep pinching exactly as they always did.
  CBZ.camZoom = function (d) {
    zoomTarget = clampZoom(zoomTarget + d);
    if (tpTouch()) CBZ.camTouchZoom(d);
  };
  CBZ.resetZoom = function () { zoomTarget = DEF; camDist = DEF; tpTrim = 1; };

  // Looking UP is the NEGATIVE-pitch direction (boom uses oy = sin(pitch)*camDist,
  // and the look target adds sin(pitch)*aimLead). The old MIN_PITCH = -0.18 capped
  // look-up at only ~-10°, so you could barely tilt the view up. Widen to a
  // generous ~57° up / ~51° down. A hard ±1.45 safety in the mousemove handler
  // keeps |pitch| away from π/2 (gimbal / camera-through-floor).
  const MIN_PITCH = -1.0, MAX_PITCH = 0.9;
  const PITCH_SAFETY = 1.45;
  // CAM_RDR2_ORBIT: third person opens the whole way up. The -1.0 soft clamp
  // was a THIRD of the envelope the hard safety already allowed, and it is what
  // makes a helicopter overhead unfindable. The new ceiling is not a taste
  // number — it is the gimbal safety minus one hair, so the soft clamp is what
  // you feel and the π/2 guard is still the thing that can never be reached.
  // 1.45 - 0.09 = 1.36 rad = 78° above horizontal. Looking DOWN is unchanged:
  // nothing was wrong with it and the floor is in the way at 51° anyway.
  // VIEW_UP_MAX is the cap on the VIEW, which under the pure orbit is no longer
  // the same number as cam.pitch: the view runs at pitch + the frame tilt, and
  // survival's resting tilt alone is 0.46 rad. Capping only the orbit pitch
  // would therefore let the survival view go PAST vertical and roll the world
  // over. The tilt is tapered against this same number where it is solved.
  const PITCH_UP_MARGIN = 0.09;
  const VIEW_UP_MAX = PITCH_SAFETY - PITCH_UP_MARGIN;   // 1.36 rad = 78°
  const MIN_PITCH_TP = -VIEW_UP_MAX;
  // The tilt the pure orbit last solved (see FRAME_TILT below). The up-limit is
  // spent on the VIEW, so a tier that frames its character 7° below the axis
  // must stop its ORBIT 7° earlier — otherwise the very last degrees of travel
  // would have to be paid for by re-centring the character, which is the
  // reframing this whole pass exists to delete. One frame stale by construction
  // and that is harmless: the tilt is a slow function of authored constants.
  // (Present-path only, like everything in this file — no sim state reads it.)
  let _frameTilt = 0;
  // ---- IS THE FRAME PINNED RIGHT NOW? (CAM_TP_FIXED_ANGLE) -----------------
  // Live state only — no cached edge, so every reader (the input clamps, the
  // rig, fpsmode's aim) answers from the same one place and can never disagree
  // by a frame. Deliberately narrow: the CITY on-foot third person is the tier
  // the owner photographed. Driving has its own chase, jail/survival run the
  // legacy boom, a parachute owns its own framing, and FIRST PERSON is sacred.
  function tpFixedFrame() {
    if (CBZ.CONFIG.CAM_TP_FIXED_ANGLE === false) return false;
    if (CBZ.fps && CBZ.fps.active) return false;
    if (!CBZ.game || CBZ.game.mode !== "city") return false;
    const P = CBZ.player;
    if (!P || P.driving || P.dead) return false;
    // AIM releases the pin: the tight ADS frame IS a reframing on purpose, and
    // it is the only way the sky stays reachable (see the flag comment).
    if (CBZ.CONFIG.CAM_FIXED_ADS_FREE !== false && CBZ.isADS && CBZ.isADS()) return false;
    try { if (CBZ.cityChuteState && CBZ.cityChuteState()) return false; } catch (e) {}
    if (CBZ.playerChar && CBZ.playerChar.skydiving) return false;
    return true;
  }
  // PUBLIC: systems/fpsmode.js asks this before it takes the aim direction off
  // the lens. When the frame is pinned the lens is no longer the aim, so a
  // getWorldDirection() there would nail every round to the resting pitch.
  CBZ.camAimDecoupled = tpFixedFrame;

  // CAM_TP_GUN_VISIBLE, read live so a console flip re-frames the next frame.
  function gunVis() { return CBZ.CONFIG.CAM_TP_GUN_VISIBLE !== false; }
  // ---- THE SAME RULE, FOR THE MODES THAT ARE NOT THE CITY ------------------
  // The city tiers spend the flag inside CITY_TP's getters. Jail (escape),
  // the disaster island (survival) and gun game run the OTHER rig — TP === null,
  // its own constants — and they were left out of the first pass entirely, which
  // was wrong: they are where most of the shooting happens. They already lead
  // the look target 12 m while armed, which the city measurements say is the
  // half that matters; they were just standing 7.6 m back to use it.
  //
  // But the gate has to be PRESENTING, not merely-armed, or this would import
  // the city's measured mistake instead of its fix. The city sweep is emphatic:
  // a tighter boom with a wider offset HIDES a carried weapon, because a
  // low-ready long gun hangs flat along the thigh and every centimetre the lens
  // moves that way puts more hip in front of it. Jail runs the same hanging
  // low-ready pose (holsterprops is city+escape), so carrying there keeps the
  // frame it always had, and only the trigger changes the shot.
  // Reasoned across from the city numbers, not measured on their own stages:
  // tp-gun-view-check only boots the city.
  function nonTpPresent() {
    return gunVis() && !!(CBZ.tpPresenting && CBZ.tpPresenting());
  }
  CBZ.camFixedFrameK = function () { return fixedK; };
  function pitchLimits() {
    if (CBZ.CONFIG.CAM_RDR2_ORBIT === false) return [MIN_PITCH, MAX_PITCH];
    // FIRST PERSON IS SACRED (owner mandate) — the eye keeps its shipped
    // envelope exactly; only the third-person boom opens up.
    if (CBZ.fps && CBZ.fps.active) return [MIN_PITCH, MAX_PITCH];
    // Armored ground vehicles (tanks/IFVs/APCs/gun-trucks): full gunner orbit
    // from looking up ~41 deg into the sky for aircraft down to ~33 deg down.
    if (CBZ.cityArmorActive && CBZ.cityArmorActive()) return [-0.72, 0.58];
    // PINNED FRAME: the envelope is the AIM band, not the orbit envelope —
    // every input writer in the repo already routes through here (mouse, touch,
    // gamepad, recoil), so the band lands on all four with nothing to declare.
    if (tpFixedFrame()) return [FIX_AIM_UP, FIX_AIM_DOWN];
    const up = Math.max(0.6, VIEW_UP_MAX - Math.max(0, _frameTilt));
    return [Math.max(MIN_PITCH_TP, -up), MAX_PITCH];
  }
  // Keep mouse, gamepad, touch and recoil on the same pitch envelope.
  CBZ.camPitchRange = pitchLimits;
  const DEFAULT_PITCH = 0.46;   // lower angle — less of a top-down "high" view
  CBZ.CAM_DEFAULT_PITCH = DEFAULT_PITCH;
  // ============================================================
  //  cam.pitch IS DOWN-POSITIVE. READ THIS BEFORE YOU TOUCH IT.
  // ============================================================
  //  +pitch  = lens ABOVE the pivot, view angled DOWN   (CITY_TP.PITCH 0.10 is
  //            described in its own comment as a "mild down-gaze"; every spawn
  //            preset in the repo — 0.12 / 0.28 / 0.34 / 0.4 / 0.52 — is a
  //            camera sitting above the shoulder looking down)
  //  -pitch  = lens BELOW the pivot, view angled UP     (the RDR2 sky look that
  //            drops the boom to your heels)
  //  The orbit IS the definition: `oy = sin(pitch)·dist`, and the view basis
  //  built from it is `vY = -sin(pitch)`.
  //
  //  This is the OPPOSITE of `CBZ.fps.fp`, which is UP-positive (fpsmode's
  //  `forward()` is `y: +sin(fp)`). The two conventions have been mixed for a
  //  long time and every mix was a real bug:
  //    · the three raw input writers (mouse here, touch.js applyLookDelta,
  //      gamepad.js) subtracted the drag like fps.fp does → inverted TP look;
  //    · fpsmode's leave-FP handoff copied fps.fp straight across → flipping
  //      your view vertically the instant you pressed [V];
  //    · city/view.js and city/cockpit_view.js feed cam.pitch to a three.js
  //      Euler X (UP-positive) → inverted look in the driver's seat / cockpit;
  //    · city/combat.js's aimVec used `y: sin(cam.pitch)` → thrown/aimed
  //      trajectories went the opposite way in third person;
  //    · entities/character.js posed the aiming arms off +cam.pitch.
  //  All of those now convert explicitly and cite this note. If you add a
  //  reader, convert here — do NOT add a second convention.
  const cam = { yaw: 0, pitch: DEFAULT_PITCH, locked: false };
  CBZ.cam = cam;

  // ============================================================
  //  CAMERA POLISH state + public hooks (the CAM_* flags above).
  //  touch.js / touch_vehicle.js consume these by feature-detection.
  // ============================================================
  // Touch third-person pitch range: iPad could barely look up (touch.js's old
  // hard [-0.18, 0.60]). It has widened twice — first toward desktop but
  // stopping short, and now (CAM_TOUCH_PITCH_FULL) all the way, because the
  // reason for stopping short was spent; the argument is at the branch itself.
  CBZ.camTouchPitchRange = function () {
    if (CBZ.CONFIG.CAM_TOUCH_PITCH === false) return [-0.18, 0.60];
    // CAM_ADS_PITCH_WIDE: while AIMING on touch, open the envelope toward the
    // desktop range so an iPad can raise/drop the reticle onto high or low
    // targets. Touch-only (this clamp is consumed only by touch.js applyLookDelta).
    if (CBZ.CONFIG.CAM_ADS_PITCH_WIDE !== false && CBZ.isADS && CBZ.isADS()) return pitchLimits();
    // CAM_TOUCH_PITCH_FULL: the remaining gap to desktop existed for ONE stated
    // reason — this file's own comment: "the touch boom at extreme up-pitch near
    // walls is less recoverable WITHOUT A SCROLL-WHEEL ESCAPE HATCH". Touch now
    // has one (the pinch trim above actually reaches the city boom), so the reason is spent and
    // an iPad gets the same envelope a mouse does. Flag off = the old stop-short.
    if (CBZ.CONFIG.CAM_TOUCH_PITCH_FULL !== false && CBZ.CONFIG.TOUCH_TP_CAMERA_V2 !== false) return pitchLimits();
    return [-0.85, 0.75];
  };
  // Vehicle free-look (suspends the behind-the-car auto-recenter) + look-back.
  let flHold = false, flT = 0, lookBackHeld = false, lookBackK = 0, bankK = 0;
  // ---- ROAD-CAR CHASE: how speed reads (city driving branch below) ----
  const CHASE_SPD_V0 = 8, CHASE_SPD_V1 = 42;   // m/s: calm below ~18 mph, full effect by ~95 mph
  const CHASE_BACK_GAIN = 0.12;   // boom stretches 12% at speed — the car shrinks a touch into the road
  const CHASE_DROP = 0.14;        // and drops 14% lower — a lower eye makes the tarmac rush
  const CHASE_LEAD_GAIN = 7;      // m of extra look-ahead: you see the corner coming, not your bonnet
  const CHASE_FOV_GAIN = 8;       // degrees wider at full speed (66 -> 74): peripheral streak without fisheye
  const CHASE_BUZZ = 0.035;       // m of smooth high-speed mount buzz at full speed
  let chaseBuzzT = 0;
  let sideLook = 0, sideX = 0, sideZ = 0;
  CBZ.camFreeLook = function (on) { flHold = !!on; if (on) flT = 0.8; };
  // A DELIBERATE GLANCE with no hold to release. camFreeLook LATCHES (flHold
  // stays true until somebody passes false), which is correct for a finger that
  // owns the look slot and fatal for a gesture that does not — a pinch, a
  // two-finger adjust, a gamepad nudge — because an unmatched true would
  // suspend every vehicle's auto-recenter FOREVER. This is the decay-only half:
  // exactly what the desktop mousemove handler already does inline (flT = 0.8).
  CBZ.camGlance = function () {
    if (CBZ.CONFIG.CAM_VEHICLE_FREELOOK === false) return false;
    flT = 0.8; return true;
  };
  CBZ.camLookBack = function (down) { lookBackHeld = !!down; };
  CBZ.camRecenterSuspended = function () {
    if (CBZ.CONFIG.CAM_VEHICLE_FREELOOK === false) return false;
    return flHold || flT > 0 || lookBackHeld || lookBackK > 0.03;
  };
  // Shoulder swap: MMB on foot (or CBZ.camSetShoulder from touch) flips the
  // over-shoulder side; shoulderK eases through centre so the swap sweeps.
  let shoulderSign = 1, shoulderK = 1;
  CBZ.camSetShoulder = function (v) {
    if (CBZ.CONFIG.CAM_SHOULDER_SWAP === false) return shoulderSign;
    shoulderSign = (v === -1 || v === 1) ? v : -shoulderSign;
    return shoulderSign;
  };
  // Draw/holster body-facing ramp: 0→1 over 0.25s after an armed flip, so the
  // body-yaw ease RATE ramps in instead of whipping to its new owner's target.
  let facingArmedPrev = null, facingT = 1, sprintFovK = 0;
  CBZ.camFacingEase = function () {
    if (CBZ.CONFIG.CAM_FACING_BLEND === false) return 1;
    return Math.min(1, Math.max(0.12, facingT / 0.25));
  };
  // MMB: look-back while driving/flying, shoulder swap on foot.
  // [C] (hold): check-six rear view while flying ANY aircraft (works on trackpads too;
  // replaces the old B-2 bomb-cam hijack that locked onto random ground impacts).
  let lookBackKeyHeld = false;
  addEventListener("mousedown", function (e) {
    if (e.button !== 1 || !cam.locked) return;
    const P = CBZ.player;
    if (P && (P.driving || P._aircraft)) { e.preventDefault(); CBZ.camLookBack(true); }
    else if (CBZ.game && CBZ.game.mode === "city" && CBZ.CONFIG.CAM_SHOULDER_SWAP !== false) { e.preventDefault(); CBZ.camSetShoulder(); }
  });
  addEventListener("mouseup", function (e) { if (e.button === 1) CBZ.camLookBack(false); });
  addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if ((e.key || "").toLowerCase() !== "c") return;
    const P = CBZ.player;
    if (!P || !P._aircraft || P.dead || !CBZ.game || CBZ.game.state !== "playing" || CBZ.cityMenuOpen) return;
    e.preventDefault();
    lookBackKeyHeld = true;
    CBZ.camLookBack(true);
  });
  addEventListener("keyup", function (e) {
    if ((e.key || "").toLowerCase() === "c" && lookBackKeyHeld) {
      lookBackKeyHeld = false;
      CBZ.camLookBack(false);
    }
  });
  addEventListener("blur", function () {
    if (lookBackKeyHeld) { lookBackKeyHeld = false; CBZ.camLookBack(false); }
  });

  // ---- FEEL-CAM (de-lagged, real-time follow) -----------------------------
  // Two coupled feel fixes, both reversible via CBZ.feelCam (default ON):
  //  (A) REAL-TIME SETTLE: every SmoothDamp / exp-chase below integrates with
  //      the wall-clock CBZ.feelDt (graceful: `feelDt != null ? feelDt : dt`)
  //      instead of the world's 0.05-clamped dt. At ~5 FPS the clamped dt makes
  //      the camera settle at ~25% real speed (the slow-mo-under-load follow);
  //      feelDt restores real-time settling WITHOUT changing any smoothTime
  //      constant — the float/lazy character is byte-identical, just paced to
  //      real time. The SMOOTH-TIME tunables (DAMP_POS etc.) are untouched, so
  //      the translation follow stays exactly as floaty as the owner tuned it.
  //  (B) CRISP ROTATION: mouse-look already writes cam.yaw INSTANTLY in the DOM
  //      event — that is the responsive aim. The city rig then RE-smooths it via
  //      smYaw and re-lags the look target, re-adding rotational latency on top
  //      of an already-instant aim (the "view turns a beat after my mouse" feel
  //      research flags as the dizzying over-delay). Under feelCam the VIEW
  //      DIRECTION (look target) uses LIVE cam.yaw 1:1 while the lagged smYaw
  //      still frames the BODY/orbit — so turning is crisp but the body keeps
  //      its cinematic trail. Consensus from research: rotation instant,
  //      translation smoothed.
  // MP-SAFE: this is a pure per-client present-path read of player.pos/cam.yaw;
  // no net hook lives in this file and every client runs identical own-view
  // logic. OFF (CBZ.feelCam === false) → reverts to today's smYaw framing +
  // world-dt settle exactly. The FOV speed-kick is preserved unchanged.
  if (CBZ.feelCam === undefined) CBZ.feelCam = true;
  // look-target smoothTime is multiplied by this when feelCam is on: the look
  // target carries the ROTATIONAL view direction (via the big aimLead term),
  // so tightening it snaps the aim toward live yaw while a small residue keeps
  // player-position noise from jittering the view at low FPS. Position follow
  // SmoothDamp is NOT tightened (translation stays floaty).
  const LOOK_TIGHTEN = 0.28;

  // screen shake — punches/KOs call CBZ.shake(magnitude)
  let shakeAmt = 0;
  /* CLAMPED, AND NON-FINITE IS REFUSED OUTRIGHT. This used to be
     `shakeAmt = Math.max(shakeAmt, m)` — no ceiling, no finite check — while
     core/microboot.js's stand-in for the very same function has always done
     `Math.min(3.5, m || 0)`. Two implementations of one verb disagreeing is
     how this bit: city/crashfx.js's airstrike hands us 13.2, which walks the
     camera thirteen metres per frame in a random direction, and a meteor
     shower fires a lot of airbursts. The camera position degenerates, altY
     goes non-finite, core/sky.js computes a NaN gradient stop, and
     createLinearGradient throws EVERY FRAME for the rest of the match — the
     whole sky stops painting because somebody asked for a big bang.

     A caller cannot be trusted not to hand this a NaN either (any `force`
     that divided by a zero distance arrives here as one), and `Math.max`
     propagates NaN silently and permanently. So: refuse non-finite, and take
     microboot's ceiling as the real one. 3.5 is already a violent shake. */
  CBZ.shake = function (m) {
    if (!Number.isFinite(m)) return;
    shakeAmt = Math.max(shakeAmt, Math.min(3.5, m));
  };
  // Read-only peek at the envelope for a rig that owns the lens outright
  // (city/wildlife_tame.js's shark camera spends it as a smooth sway rather
  // than this file's per-frame white noise, which it would overwrite anyway).
  CBZ.camShakeLevel = function () { return shakeAmt; };
  // ...and whether the arrival cinematic still owns the lens, so that rig
  // stands down for it instead of overriding it.
  CBZ.camIntroActive = function () { return introT > 0; };

  CBZ.requestLock = function () {
    if (CBZ.touchMode) return; // phones drive the camera via on-screen look-pad
    try {
      const req = canvas.requestPointerLock && canvas.requestPointerLock();
      if (req && req.catch) req.catch(() => {});
    } catch (_) {}
  };

  document.addEventListener("pointerlockchange", () => {
    cam.locked = document.pointerLockElement === canvas;
    // don't pause while spectating a death — the cursor is intentionally free
    // so you can click the Play Again / Menu buttons, and the world keeps going
    // CBZ.settingsOpen (src/systems/settings.js): the pause/settings panel
    // calls document.exitPointerLock() itself while open. MP-CRITICAL: this
    // client may be the elected sim-host (see GO-LIVE.md) — setState("paused")
    // freezes core/loop.js's `g.state === "playing"` gate, which stops the
    // WORLD SIM (NPCs/traffic/physics) for every connected guest, not just the
    // local view. The settings panel must never trigger that, so it's added to
    // this exemption list exactly like cityMenuOpen/fullMap.active above.
    // g.busted: the BUSTED cutscene (city/wanted.js bust()) releases the lock
    // itself while mode is still "city"/"playing" — without this exemption the
    // release spuriously paused the world mid-cutscene.
    // CBZ.invOpen (src/systems/inventory.js): the escape/survival stash [I]
    // also calls document.exitPointerLock() itself on open. It is the
    // non-city twin of cityMenuOpen and belongs on this list for the same
    // reason — without it, [I] unlocked the cursor, this handler read that as
    // a bare unlock and paused, and inventory.js's own `!playing && invOpen ->
    // close()` sweep then shut the bag on the next frame. Pressing I flashed
    // the stash and dropped you on the pause card.
    // CBZ.presBookOpen (city/president_book.js): reading the briefing book
    // lets the mouse go so it can point at the page; the world keeps running.
    if (!cam.locked && CBZ.game.state === "playing" && !CBZ.pauseUp && !(CBZ.surv && CBZ.surv.spectating) && !(CBZ.fullMap && CBZ.fullMap.active) && !CBZ.cityMenuOpen && !CBZ.invOpen && !CBZ.settingsOpen && !CBZ.presBookOpen && !CBZ.presFolderOpen && !(CBZ.cityCam && CBZ.cityCam.death) && !CBZ.game.busted && !(CBZ.game.mode === "city" && CBZ.player && CBZ.player.dead)) CBZ.setState("paused");
    else if (cam.locked && CBZ.pauseUp) CBZ.setState("playing");
  });
  document.addEventListener("mousemove", (e) => {
    if (!cam.locked) return;
    // scoped look is proportionally finer (systems/lockon.js real sniper scope)
    const sensMul = CBZ.fpsLookSensMul ? CBZ.fpsLookSensMul() : 1;
    cam.yaw -= e.movementX * SENS * sensMul;
    // ---- SIGN (THE THIRD-PERSON LOOK INVERSION) --------------------------
    // cam.pitch is DOWN-POSITIVE — see the convention note at its declaration.
    // Dragging the mouse DOWN is movementY > 0 and must look DOWN, so it ADDS.
    // This line SUBTRACTED, which is the first-person `fps.fp -= movementY`
    // convention pasted onto the opposite convention: third-person vertical
    // look has been inverted the whole time. It hid for years because the
    // legacy look target was effectively pitch-BLIND (measured gain ~0.03 —
    // see the CORRECTED note at the pure-orbit solve), so all you could see was
    // the boom swinging the wrong way: the owner's "it changes the ANGLE, not
    // the direction of looking". CAM_RDR2_ORBIT made the view pitch 1:1 with
    // cam.pitch and turned that faint wrongness into a flat inversion.
    // Horizontal was never wrong: both tiers share fwd = (-sin yaw, -cos yaw),
    // so `yaw -= movementX` turns the view right in FP and TP alike.
    cam.pitch += e.movementY * SENS * sensMul;
    // driving/flying: a deliberate mouse glance suspends the behind-the-vehicle
    // auto-recenter for a beat (CAM_VEHICLE_FREELOOK), so you can actually look
    // sideways (or scan the sky in a dogfight); flying holds slightly longer (1.8s).
    if (CBZ.CONFIG.CAM_VEHICLE_FREELOOK !== false && CBZ.player && (CBZ.player.driving || CBZ.player._aircraft) &&
        (Math.abs(e.movementX) + Math.abs(e.movementY)) > 1) {
      flT = CBZ.player._aircraft ? 1.8 : 0.8;
    }
    // soft tier clamp, then a hard safety so |pitch| can never reach π/2
    const _pl = pitchLimits();
    cam.pitch = Math.max(_pl[0], Math.min(_pl[1], cam.pitch));
    cam.pitch = Math.max(-PITCH_SAFETY, Math.min(PITCH_SAFETY, cam.pitch));
  });
  // ---- FRONT VIEW (hold [B]): swing the orbit 180° to face your character —
  // outfit/loadout check, Fortnite locker-style. Hold-to-view (release swings
  // back); only reachable in the city on-foot TP tier below, and never while
  // presenting a weapon (aim always wins). Pointer lock gates it so a stray
  // B in menus/typing does nothing. frontK eases 0↔1 and simply ADDS π·frontK
  // to the orbit yaw while collapsing the forward look-lead, so the camera
  // sweeps around and settles looking back at the character.
  let frontHeld = false, frontK = 0;
  document.addEventListener("keydown", (e) => {
    if (e.code === "KeyB" && cam.locked && !e.repeat) frontHeld = true;
  });
  document.addEventListener("keyup", (e) => {
    if (e.code === "KeyB") frontHeld = false;
  });

  // scroll wheel zooms the third-person camera (ignored in first-person)
  addEventListener("wheel", (e) => {
    if (CBZ.fullMap && CBZ.fullMap.active) return; // the map owns the pointer
    if ((CBZ.fps && CBZ.fps.active) || (CBZ.weaponThirdPersonActive && CBZ.weaponThirdPersonActive())) return;
    CBZ.camZoom(e.deltaY * 0.012);
  }, { passive: true });

  // ---- Unity-style SmoothDamp (per scalar) ----
  function smoothDamp(cur, target, vel, smoothTime, dt) {
    smoothTime = Math.max(0.0001, smoothTime);
    const omega = 2 / smoothTime;
    const x = omega * dt;
    const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    let change = cur - target;
    const temp = (vel.v + omega * change) * dt;
    vel.v = (vel.v - omega * temp) * exp;
    return target + (change + temp) * exp;
  }

  // smoothed state
  const camV = { x: { v: 0 }, y: { v: 0 }, z: { v: 0 } };
  const cineV = { x: { v: 0 }, y: { v: 0 }, z: { v: 0 } };            // scripted-scene dolly
  const _cineLook = new THREE.Vector3();                              // scripted-scene look ease
  const airCineV = { x: { v: 0 }, y: { v: 0 }, z: { v: 0 } };         // live aircraft shot dolly
  const _airCineLook = new THREE.Vector3();                            // live aircraft shot look ease
  let airCineOn = false;
  const look = new THREE.Vector3(player.pos.x, player.pos.y + 1.4, player.pos.z);
  const chaseAnchor = new THREE.Vector3();
  let chaseCraft = null;
  const lookV = { x: { v: 0 }, y: { v: 0 }, z: { v: 0 } };
  // THE GROUND WAS RENUMBERED UNDER HIM (frontier/jail.js): the lens and all it trails come along, nothing eases across
  CBZ.cameraShift = function (dx, dz) {
    for (const v of [camera.position, look, prev, chaseAnchor, _cineLook, _airCineLook, fightCam.chase, fightCam.at]) { v.x += dx; v.z += dz; }
    camera.updateMatrixWorld(true);
  };
  let fov = 62, fovV = { v: 0 }, heightV = { v: 0 };
  const fightCam = { on: false, chase: new THREE.Vector3(), at: new THREE.Vector3(), q: new THREE.Quaternion() };      // (a dogfight's view, laid over the chase)
  let height = 1.4;
  const prev = new THREE.Vector3().copy(player.pos);
  const vel = new THREE.Vector3();

  const raycaster = new THREE.Raycaster();
  const _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
  /* ---- THE CAMERA TRAILS THE BODY, ON A SWIMMING ANIMAL ONLY -------------
     OWNER (2026-09-01): "shark cam should follow movement?"

     Yes, and for the same reason every driving camera in the genre does it: a
     shark is STEERED, not walked. Its body turns continuously, and a camera
     that holds a world-fixed bearing means the player spends the whole match
     dragging the view back behind an animal that will not stop turning. On
     foot the opposite is true — you want to walk one way and look another —
     which is why this is gated on an aquatic mount and nothing else.

     WHOSE HAND IS ON THE YAW. Three separate files write `cam.yaw` from player
     input (this file's mousemove, systems/touch.js, systems/gamepad.js), and
     teaching all three to report in would be three places to forget. Instead
     this remembers the value it last wrote and treats any DIFFERENCE as a hand
     — the same foreign-write probe world/water_underwater.js uses to notice
     someone else editing its fog. Look anywhere and the follow stands down
     instantly; let go and it eases back over about a second.

     It only ever writes cam.yaw, never the boom or the pitch, so it composes
     with the ride's stand-off instead of fighting it, and pitch stays entirely
     the player's — looking up at the surface while cruising is a thing you
     should be able to hold. */
  const AQ_FOLLOW_DELAY = 0.65;     // s of no look input before it re-centres
  const AQ_FOLLOW_RATE = 1.7;       // exp rate; ~1.2 s to settle
  let aqFollowLast = null, aqFollowIdle = 0;
  function aquaticFollowYaw(fdt) {
    const a = CBZ.cityMountedAnimal && CBZ.cityMountedAnimal();
    const on = a && a.species && a.species.aquatic && !a.dead &&
      !(CBZ.fps && CBZ.fps.active) && CBZ.game && CBZ.game.state === "playing" &&
      !(CBZ.cineCam && CBZ.cineCam.active) && !(CBZ.cityCam && CBZ.cityCam.death);
    if (!on) { aqFollowLast = null; aqFollowIdle = 0; return; }
    if (aqFollowLast != null && Math.abs(cam.yaw - aqFollowLast) > 1e-6) aqFollowIdle = 0;
    else if (CBZ.keys && (CBZ.keys.a || CBZ.keys.d)) aqFollowIdle = 0;
    else aqFollowIdle += fdt;
    if (aqFollowIdle < AQ_FOLLOW_DELAY) { aqFollowLast = cam.yaw; return; }
    // A shark sitting still has no "behind" worth swinging to: the follow
    // fades in with swimming speed, so a parked animal can be orbited freely
    // and a cruising one is trailed like a chase car.
    const spdK = Math.max(0, Math.min(1, ((CBZ.player && CBZ.player.speed) || 0) / 3));
    // the yaw that looks ALONG a world heading: movement is (-sin, -cos)·yaw
    const h = a.heading || 0;
    const want = Math.atan2(-Math.cos(h), -Math.sin(h));
    let d = want - cam.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    cam.yaw += d * (1 - Math.exp(-AQ_FOLLOW_RATE * spdK * fdt));
    aqFollowLast = cam.yaw;
  }

  // lazy-follow yaw for the city RDR2 cam — trails cam.yaw with exp smoothing
  // (input itself is untouched; only the rig's framing lags)
  let smYaw = 0, smYawOn = false;
  // one-shot: settle the orbit pitch to the CITY_TP near-level default on city entry
  let _cityPitchInit = false;

  // cinematic spawn intro: far reveal -> push in -> 180 orbit handoff
  let introT = 0;
  let introYaw0 = 0;
  const INTRO = 3.55;
  const introLook = new THREE.Vector3();
  const introPos = new THREE.Vector3();
  const introEye = new THREE.Vector3();
  const introAim = new THREE.Vector3();
  // opts.compact (city/origins.js): the two INDOOR origin scenes (a top-floor
  // office, a tiny apartment) spawn the player inside a real room, where the
  // default huge outdoor pull-back (-24,+34,+58 world-space) fights
  // keepIntroCamInRoom through an entire building's walls the whole beat. In
  // compact mode the "far" establishing anchor computed in the per-frame tick
  // below is instead a MODEST, FACING-RELATIVE pull-back (a few metres beyond
  // the front-reveal distance) that's room-clamped just like the reveal shot
  // — same front-reveal -> orbit -> FP push-in shape, scaled for an interior.
  // No-arg / non-compact calls are 100% unchanged.
  const introFarPt = new THREE.Vector3();
  let introOpts = null;
  CBZ.startIntro = function (opts) {
    introT = INTRO;
    /* IT ENDS BEHIND HIM. The opening begins before his face and goes half round him: whoever places a man in the city
       leaves the camera behind his back (mode.js, origins.js: heading + PI), so its first half stood behind him and it
       ended before his face, the street he should look at behind the camera (every story's first minute, r65). */
    introYaw0 = cam.yaw - (CBZ.game && CBZ.game.mode === "city" ? Math.PI : 0);
    introOpts = opts || null;
    // re-arm the once-per-ENTRY city pitch level (below) EVERY run: the latch
    // used to fire once per page, so run 2+ kept mode.js's steep spawn pitch —
    // armed-3PS amplifies pitch by aimLead (~12m), so a stale 0.4 slung the
    // look target metres overhead (ceiling stare, character out of frame).
    _cityPitchInit = false;
    const spawn = CBZ.player ? CBZ.player.pos : CBZ.SPAWN;
    // snap to a much farther establishing shot so frame one feels deliberate
    // (irrelevant for compact mode too — the very next onAlways(50) tick
    // overwrites this before any frame renders; left as the same default
    // snap so the pre-tick camera state is never literally undefined).
    camera.position.set(spawn.x - 24, spawn.y + 34, spawn.z + 58);
    camera.lookAt(spawn.x, spawn.y + 1.18, spawn.z);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function keepIntroCamInRoom(baseX, baseY, baseZ, pos) {
    _ro.set(baseX, baseY, baseZ);
    _rd.copy(pos).sub(_ro);
    const d = _rd.length();
    if (d > 0.001) {
      _rd.normalize();
      raycaster.set(_ro, _rd);
      raycaster.far = d;
      const hit = CBZ.losRaycast ? CBZ.losRaycast(raycaster, CBZ.losBlockers) : raycaster.intersectObjects(CBZ.losBlockers, false);
      if (hit.length > 0 && hit[0].distance < d) {
        pos.copy(_ro).addScaledVector(_rd, Math.max(1.5, hit[0].distance - 0.45));
      }
    }
    pos.y = Math.max(pos.y, 0.8);
    return pos;
  }

  // Swept-sphere (approx boxcast) of the camera arm against every solid
  // collider. Returns the nearest distance along the normalized ray (ox,oy,oz)+
  // t*(dx,dy,dz) at which a collider — expanded by the camera radius — is hit,
  // clamped to `dist`. Colliders carry an optional [y0,y1] vertical span (the
  // survival buildings); prison walls have none and act full-height. Tree
  // trunks opt out via noCam so they don't jostle the camera.
  //
  // NEAR-WALL RULE: if the ray origin is in free air (outside the unexpanded
  // solid) yet within `rad` of a wall face, the expanded box returns t0=0.
  // Skipping t0<=0 blindly used to let the camera fly straight through elevator
  // and tight-room walls whenever the player stood near one. Instead, when the
  // origin sits inside the padding shell, we test the unexpanded solid: rays
  // moving AWAY or PARALLEL pass freely, while any ray heading INTO the wall
  // stops strictly in front of its face (tu - pad), never crossing it.
  // Broadphase (perf): query the collider grid around the arm's midpoint.
  const _sweepNear = [];
  /* THE RAY AND THE BOXES LIE IN TABLES, no number goes along in a call: Chrome's engine puts a fraction that is handed over
     in an object of its own, and twelve of them for every wall near the lens were 200 KB for each picture (24 Dec 2026).
     RAY: from 0 to 2, direction 3 to 5, the lens' radius 6, how far it may go so far 7. BOX: x0 x1, y0 y1, z0 z1. */
  const RAY = new Float64Array(8), TURNED = new Float64Array(6), BOX = new Float64Array(6), RECT = new Float64Array(4);
  function setRay(ox, oy, oz, dx, dy, dz, rad, best) { RAY[0] = ox; RAY[1] = oy; RAY[2] = oz; RAY[3] = dx; RAY[4] = dy; RAY[5] = dz; RAY[6] = rad; RAY[7] = best; }
  // is BOX (wide: grown by the lens' radius) entered along P (a ray's first six numbers) before RAY[7]? HIT[0]: where
  const HIT = new Float64Array(1);
  function slab(P, wide) {
    const grow = wide ? RAY[6] : 0; let t0 = 0, t1 = RAY[7];
    for (let k = 0; k < 3; k++) {
      const o = P[k], d = P[k + 3], lo = BOX[k * 2] - grow, hi = BOX[k * 2 + 1] + grow;
      if (d > -1e-8 && d < 1e-8) { if (o < lo || o > hi) return false; continue; }
      let ta = (lo - o) / d, tb = (hi - o) / d; if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return false;
    }
    HIT[0] = t0; return true;
  }
  function sweepBox(P) {
    if (!slab(P, true)) return;
    if (HIT[0] > 0.001) { if (HIT[0] < RAY[7]) RAY[7] = HIT[0]; return; }
    // Origin is inside the rad-expanded shell (t0 <= 0.001). Ignore only if
    // already embedded inside the real solid; if in free air, block rays that
    // head into the unexpanded wall face.
    const ox = P[0], oy = P[1], oz = P[2]; if (ox > BOX[0] && ox < BOX[1] && oy > BOX[2] && oy < BOX[3] && oz > BOX[4] && oz < BOX[5]) return;
    // (asked that much farther than the lens may go: which wall was asked first moved it by a hand's breadth)
    const far = RAY[7], pad = Math.min(RAY[6], 0.14); RAY[7] = far + pad;
    const safe = slab(P, false) ? Math.max(0, HIT[0] - pad) : far; RAY[7] = safe < far ? safe : far;
  }
  // RAY against one collider: RAY[7] is as far as it lets the lens go
  function sweepCollider(c) {
    BOX[0] = c.minX; BOX[1] = c.maxX; BOX[2] = c.y0 != null ? c.y0 : -1e4; BOX[3] = c.y1 != null ? c.y1 : 1e4; BOX[4] = c.minZ; BOX[5] = c.maxZ;
    if (c.yaw && c.cx != null && c.hw != null && c.hd != null) {
      if (!slab(RAY, true)) return;      // (cheap: the box round it, before it is turned)
      const co = Math.cos(c.yaw), si = Math.sin(c.yaw), rx = RAY[0] - c.cx, rz = RAY[2] - c.cz, dx = RAY[3], dz = RAY[5];
      TURNED[0] = rx * co - rz * si; TURNED[1] = RAY[1]; TURNED[2] = rx * si + rz * co; TURNED[3] = dx * co - dz * si; TURNED[4] = RAY[4]; TURNED[5] = dx * si + dz * co;
      BOX[0] = -c.hw; BOX[1] = c.hw; BOX[4] = -c.hd; BOX[5] = c.hd; sweepBox(TURNED); return;
    }
    sweepBox(RAY);
  }
  function longSweep(c) { if (!c.noCam) sweepCollider(c); return false; }
  function sweepColliders(ox, oy, oz, dx, dy, dz, dist, rad) {
    setRay(ox, oy, oz, dx, dy, dz, rad, dist);
    const cx = ox + dx * dist * 0.5, cz = oz + dz * dist * 0.5, cr = dist * 0.5 + rad + 1;
    let cs = CBZ.colliders, cn = cs.length;
    /* A LONG ARM IS ASKED ALONG ITSELF. The boxes near an arm were those in a circle round its middle: for five metres of boom a
       handful, but when he has been put down somewhere else (he wakes, he is driven off, a story begins) the lens is still a kilometre behind
       him, and the circle held the whole town: 102 ms in one frame of a drive. */
    if (dist > 24 && rad < 0.9 && CBZ.segmentHitsCollider) {
      CBZ.segmentHitsCollider(ox, oz, ox + dx * dist, oz + dz * dist, rad, longSweep);
      cn = 0;
    } else if (CBZ.queryCollidersRect) {
      const ex = ox + dx * dist, ez = oz + dz * dist, m = rad + 0.05;
      RECT[0] = (ox < ex ? ox : ex) - m; RECT[1] = (ox > ex ? ox : ex) + m; RECT[2] = (oz < ez ? oz : ez) - m; RECT[3] = (oz > ez ? oz : ez) + m;
      cn = CBZ.queryCollidersRect(RECT, _sweepNear);
      cs = _sweepNear;
    } else if (CBZ.queryCollidersNear) {
      cs = CBZ.queryCollidersNear(cx, cz, cr, _sweepNear);
      cn = cs.length;
    }
    const sweepCityOn = !CBZ.game || CBZ.game.mode === "city";
    const sweepPrisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    for (let i = 0; i < cn; i++) {
      const c = cs[i];
      if (c.noCam) continue;
      if ((c._city && !sweepCityOn) || (c._prison && !sweepPrisonOn)) continue;   // hidden city geometry never grabs the jail camera
      sweepCollider(c);
    }
    // CAMERA-ONLY BOXES (CBZ.camColliders): surfaces a lens must not pass
    // that are not physics walls — lift car ceilings (city/elevators.js,
    // city/exec_office.js, world/disaster_arena.js). A handful at most, so
    // no grid: the same near-wall-safe sweep test.
    const cc = CBZ.camColliders;
    if (cc && cc.length) {
      for (let i = 0; i < cc.length; i++) {
        const c = cc[i];
        // a box belongs to one world (city, prison and island share coordinates)
        if (!c || c.off || (c.mode && !(CBZ.game && CBZ.game.mode === c.mode))) continue;
        sweepCollider(c);
      }
    }
    return RAY[7];
  }

  /* THE CAMERA RESPECTS PEOPLE TOO (owner: "when the cam gets too close to
     another player it makes their head partially see-through … just make the
     camera respect colliders"). The sweep above only knows the world's
     colliders; a man standing behind you was air to it, so the boom parked
     the lens inside his skull and the near plane opened it. Every standing
     body near the arm is a 0.6 m box, head height, swept exactly like a wall.
     Bodies on the floor (dead, KO'd) are stepped over, as they are for feet. */
  const BODY_HALF = 0.30, BODY_TOP = 1.82;
  function sweepBody(p) {
    if (!p) return;
    const best = RAY[7], rad = RAY[6], far = best + BODY_HALF + rad, x = p.x, z = p.z, y = p.y || 0, ax = x - RAY[0], az = z - RAY[2];
    if (ax > far || ax < -far || az > far || az < -far) return;      // only bodies the arm can reach
    BOX[0] = x - BODY_HALF; BOX[1] = x + BODY_HALF; BOX[2] = y; BOX[3] = y + BODY_TOP; BOX[4] = z - BODY_HALF; BOX[5] = z + BODY_HALF;
    if (slab(RAY, true) && HIT[0] > 0.001 && HIT[0] < best) RAY[7] = HIT[0];
  }
  function standingBody(a) { return a && !a.dead && !(a.ko > 0) && !a.escaped && !(a.group && a.group.visible === false); }
  function sweepActors(ox, oy, oz, dx, dy, dz, dist, rad) {
    setRay(ox, oy, oz, dx, dy, dz, rad, dist);
    const mode = CBZ.game && CBZ.game.mode;
    if (mode === "escape") {
      const G = CBZ.guards || [], N = CBZ.npcs || [];
      for (let i = 0; i < G.length; i++) { const a = G[i]; if (standingBody(a)) sweepBody(a.group.position); }
      for (let i = 0; i < N.length; i++) { const a = N[i]; if (!a._crowd && standingBody(a)) sweepBody(a.group.position); }
    } else if (mode === "city") {
      // (phone pool: the boom is a few metres long; the near list holds everybody it can reach)
      const P = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [], C = CBZ.cityCops || [];
      for (let i = 0; i < P.length; i++) { const a = P[i]; if (!a.dead && !a.culled && !a.inCar && a.pos) sweepBody(a.pos); }
      for (let i = 0; i < C.length; i++) { const a = C[i]; if (!a.dead && !a.inCar && a.pos) sweepBody(a.pos); }
    }
    return RAY[7];
  }

  /* ---- HOW FAR CAN A LENS GO FROM HERE TO THERE ---------------------------
     Free distance along a segment for a camera sphere of radius `rad`: the LOS
     meshes (building shells) and the swept collider grid, the same two tests
     the boom uses. Published for city/camera.js's exterior death shot. */
  const _cdO = new THREE.Vector3(), _cdD = new THREE.Vector3();
  const _cdRay = new THREE.Raycaster();
  function clearDist(ox, oy, oz, px, py, pz, rad) {
    const dx = px - ox, dy = py - oy, dz = pz - oz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-4) return 0;
    _cdD.set(dx / d, dy / d, dz / d);
    let best = d;
    const blk = CBZ.losBlockers;
    if (blk && blk.length) {
      _cdO.set(ox, oy, oz);
      _cdRay.set(_cdO, _cdD); _cdRay.far = d;
      const h = CBZ.losRaycast ? CBZ.losRaycast(_cdRay, blk) : _cdRay.intersectObjects(blk, false);
      // a box the pivot already sits in (a body slumped against a wall) is
      // skipped, exactly as sweepColliders skips one: it would zero every ray
      for (let i = 0; i < h.length; i++) {
        if (h[i].distance <= 0.02 || (h[i].object && h[i].object.userData.noCam)) continue;       // (a wall the lens is let through, as its collider: core/losgrid.js losWalls)
        if (h[i].distance < d) best = Math.max(0, h[i].distance - rad);
        break;
      }
    }
    return Math.min(best, sweepColliders(ox, oy, oz, _cdD.x, _cdD.y, _cdD.z, best, rad));
  }
  CBZ.camClearDist = clearDist;
  // the safety net: pull `pos` (a Vector3) toward the pivot until the lens
  // sphere has a clear line to it. Returns true if it moved the camera.
  function pullback(ox, oy, oz, pos, rad, minD) {
    const dx = pos.x - ox, dy = pos.y - oy, dz = pos.z - oz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-3) return false;
    const free = clearDist(ox, oy, oz, pos.x, pos.y, pos.z, rad || 0.3);
    if (free >= d - 1e-3) return false;
    const floorD = minD != null ? minD : 0.35;
    const k = Math.min(1, Math.max(floorD, free) / d);
    pos.set(ox + dx * k, oy + dy * k, oz + dz * k);
    return true;
  }
  CBZ.camPullback = function (ox, oy, oz, pos, rad, minD) { return pullback(ox, oy, oz, pos, rad, minD); };
  // Seamless mid-ride elevator swap: carry camera + look over by the exact
  // cab-to-cab delta (and cab rotation when two stops face different ways) so
  // the rig never drags 50 floors through the building over SmoothDamp frames.
  CBZ.camTeleportDelta = function (dx, dy, dz, dyaw, nx, ny, nz) {
    camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
    look.x += dx; look.y += dy; look.z += dz;
    prev.x += dx; prev.y += dy; prev.z += dz;
    if (dyaw && Math.abs(dyaw) > 1e-4 && nx != null && nz != null) {
      const c = Math.cos(dyaw), s = Math.sin(dyaw);
      const rx = camera.position.x - nx, rz = camera.position.z - nz;
      camera.position.x = nx + rx * c + rz * s;
      camera.position.z = nz - rx * s + rz * c;
      const lx = look.x - nx, lz = look.z - nz;
      look.x = nx + lx * c + lz * s;
      look.z = nz - lx * s + lz * c;
      if (smYawOn) smYaw += dyaw;
    }
    camV.x.v = camV.y.v = camV.z.v = 0;
    lookV.x.v = lookV.y.v = lookV.z.v = 0;
    roomT = 0;
    pivCap = 1e9;
  };

  /* ---- THE WASTED CAMERA SEES THE BODY -----------------------------------
     Owner (iPad, 2026-10-09): "when it shows WASTED, the camera spins around,
     but often the camera's blocked by buildings, and it looks stupid."

     The old orbit was a blind circle: 5.5 m out, 3 m up, round and round,
     whatever stood there. Against a facade, half of every lap was the inside of
     a wall; in a room, all of it was.

     Now the shot is planned. From the body's chest, DS_N bearings are cast out
     to the orbit point at the normal height and, if that fails, at a crane
     height over cars and low walls; each bearing keeps the fraction of the arm
     that is clear. Then:
       orbit  every bearing is clear far enough: the full circle, as before
       arc    the longest run of clear bearings: swing back and forth inside it
       hold   a short run or a single good bearing: a still shot from there
       top    nothing is far enough (a cell, a closet): a high shot straight
              down from under the ceiling, inside the room
     The plan is re-made when the body (or the spectated killer) moves, and
     every frame the lens is pulled back off anything solid as a safety net. */
  const DS_N = 24, DS_RMIN = 2.6, DS_HOLD_MIN = 1.4;
  const dsFrA = new Float32Array(DS_N), dsFrB = new Float32Array(DS_N);
  let dsFor = null, dsPlan = null, dsT = 0, dsAng = 0, dsDir = 1;
  const dsCur = new THREE.Vector3(), dsTgt = new THREE.Vector3();
  function wrap2pi(a) { a %= Math.PI * 2; return a < 0 ? a + Math.PI * 2 : a; }
  function dsCast(fr, sx, sy, sz, R, hh, pivY) {
    const oy = sy + pivY, len = Math.hypot(R, hh - pivY);
    for (let i = 0; i < DS_N; i++) {
      const a = i / DS_N * Math.PI * 2;
      fr[i] = Math.min(1, clearDist(sx, oy, sz, sx + Math.cos(a) * R, sy + hh, sz + Math.sin(a) * R, 0.34) / len);
    }
  }
  // longest circular run of bearings whose clear arm reaches rMin
  function dsRun(fr, fMin) {
    let n = 0;
    for (let i = 0; i < DS_N; i++) if (fr[i] >= fMin) n++;
    if (n === DS_N) return { s: 0, L: DS_N };
    if (n === 0) return { s: 0, L: 0 };
    let bestS = 0, bestL = 0;
    for (let i = 0; i < DS_N; i++) {
      if (fr[i] < fMin || fr[(i + DS_N - 1) % DS_N] >= fMin) continue;   // run starts only
      let L = 0;
      while (L < DS_N && fr[(i + L) % DS_N] >= fMin) L++;
      if (L > bestL) { bestL = L; bestS = i; }
    }
    return { s: bestS, L: bestL };
  }
  function solveDeathView(sx, sy, sz, R, H, pivY) {
    const fMinA = DS_RMIN / R;
    dsCast(dsFrA, sx, sy, sz, R, H, pivY);
    let run = dsRun(dsFrA, fMinA), fr = dsFrA, hh = H;
    if (run.L < DS_N) {
      // crane up: a parked car or a garden wall stops the low arm, not this one
      const H2 = H + 2.2;
      dsCast(dsFrB, sx, sy, sz, R, H2, pivY);
      const run2 = dsRun(dsFrB, DS_RMIN / R);
      if (run2.L >= run.L + 2) { run = run2; fr = dsFrB; hh = H2; }
    }
    const step = Math.PI * 2 / DS_N;
    const plan = { sx: sx, sy: sy, sz: sz, R: R, hh: hh, pivY: pivY, fr: Float32Array.from(fr), mode: "hold", a0: 0, span: 0, f: 1 };
    if (run.L === DS_N) { plan.mode = "orbit"; return plan; }
    if (run.L >= 3) { plan.mode = "arc"; plan.a0 = run.s * step; plan.span = (run.L - 1) * step; return plan; }
    // nothing to swing through: the best single bearing
    let bi = 0;
    for (let i = 1; i < DS_N; i++) if (fr[i] > fr[bi]) bi = i;
    const len = Math.hypot(R, hh - pivY);
    if (run.L > 0) {
      plan.a0 = (run.s + (run.L - 1) / 2) * step;
      let f = 1; for (let j = 0; j < run.L; j++) f = Math.min(f, fr[(run.s + j) % DS_N]);
      plan.f = f; return plan;
    }
    if (fr[bi] * len >= DS_HOLD_MIN) { plan.a0 = bi * step; plan.f = fr[bi]; return plan; }
    // A TIGHT ROOM: look straight down from under the ceiling
    const up = clearDist(sx, sy + pivY, sz, sx, sy + pivY + 5, sz, 0.3);
    if (up >= 1.0) {
      plan.mode = "top"; plan.a0 = bi * step; plan.topY = sy + pivY + Math.min(up - 0.2, 4.0);
      return plan;
    }
    // no room at all: over the shoulder, as far as the best bearing allows
    plan.a0 = bi * step; plan.f = Math.max(0.45 / len, fr[bi]);
    return plan;
  }
  // per-bearing clear fraction, interpolated between the cast samples
  function dsFrac(plan, a) {
    const u = wrap2pi(a) / (Math.PI * 2) * DS_N;
    const i = Math.floor(u) % DS_N, j = (i + 1) % DS_N, w = u - Math.floor(u);
    return plan.fr[i] + (plan.fr[j] - plan.fr[i]) * w;
  }
  // position + aim the death camera on `subj`; `first` snaps instead of easing
  function deathView(d, subj, watching, dt, pref) {
    const R = watching ? 6.6 : 5.5, H = watching ? 3.4 : 3.0, ly = watching ? 1.1 : 0.7;
    const pivY = watching ? 1.4 : 1.0;           // the chest (a standing killer's is higher)
    const fresh = dsFor !== d;
    if (fresh) { dsFor = d; dsPlan = null; dsAng = pref; dsDir = 1; }
    dsT -= dt;
    const moved = dsPlan ? Math.hypot(subj.x - dsPlan.sx, subj.y - dsPlan.sy, subj.z - dsPlan.sz) : 1e9;
    if (!dsPlan || (moved > 1.0 && dsT <= 0) || (dsPlan.watching !== watching)) {
      dsPlan = solveDeathView(subj.x, subj.y, subj.z, R, H, pivY);
      dsPlan.watching = watching;
      dsT = 0.25;
      if (dsPlan.mode === "arc") {
        const u = wrap2pi(dsAng - dsPlan.a0);
        if (u > dsPlan.span) {
          // outside the clear arc: enter at the nearer end, swinging inward
          const toEnd = u - dsPlan.span, toStart = Math.PI * 2 - u;
          if (toStart <= toEnd) { dsAng = dsPlan.a0; dsDir = 1; } else { dsAng = dsPlan.a0 + dsPlan.span; dsDir = -1; }
        }
      }
    }
    const P = dsPlan, speed = watching ? 0.45 : 0.8;
    const ox = subj.x, oy = subj.y + P.pivY, oz = subj.z;
    if (P.mode === "orbit") dsAng += speed * dt;
    else if (P.mode === "arc") {
      const u = Math.min(P.span, Math.max(0, wrap2pi(dsAng - P.a0)));
      const edge = Math.min(u, P.span - u);
      const ease = Math.max(0.2, Math.min(1, edge / 0.35));       // slow into each end
      let nu = u + dsDir * speed * ease * dt;
      if (nu >= P.span) { nu = P.span; dsDir = -1; } else if (nu <= 0) { nu = 0; dsDir = 1; }
      dsAng = P.a0 + nu;
    } else dsAng = P.a0;
    if (P.mode === "top") {
      dsTgt.set(ox + Math.cos(dsAng) * 0.45, P.topY, oz + Math.sin(dsAng) * 0.45);
    } else {
      const f = P.mode === "hold" ? P.f : Math.min(1, dsFrac(P, dsAng));
      dsTgt.set(ox + Math.cos(dsAng) * P.R * f, oy + (P.hh - P.pivY) * f, oz + Math.sin(dsAng) * P.R * f);
    }
    if (fresh) dsCur.copy(dsTgt);
    else dsCur.lerp(dsTgt, 1 - Math.exp(-6 * dt));
    camera.position.copy(dsCur);
    // THE SAFETY NET, every frame: never a lens inside or behind anything solid
    pullback(ox, oy, oz, camera.position, 0.3, 0.45);
    dsCur.copy(camera.position);
    look.set(subj.x, subj.y + ly, subj.z);
    camera.lookAt(look);
  }

  // …and it never shows the inside of YOUR skull either: an arm shorter than
  // this hides the rig for the frame (the reference shot was exactly that —
  // the prison boom's 0.28 m floor parked the lens in the player's own head).
  /* THE LENS GOES OVER THE HEADS. In a crowd somebody always stood where the lens was, and the picture was the inside of
     his hair. Nobody is hidden for it and nobody makes way: the camera is held higher, as a cameraman does it, for as long
     as somebody is in its place or stands right before it. How much higher, in metres. */
  let over = 0; const overV = { v: 0 };
  function overHeads(x, y, z, bx, bz) {
    const L = CBZ.cityPedsNear && CBZ.cityPedsNear() || CBZ.cityPeds; if (!L || !L.length) return 0;
    const l = Math.hypot(bx - x, bz - z) || 1, ux = (bx - x) / l, uz = (bz - z) / l, reach = Math.min(1.3, l * 0.45); let up = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p || !p.pos || p.dead || p.culled || p.inCar || p._cbzSeat) continue;
      const px = p.pos.x - x, pz = p.pos.z - z; if (px > 2.4 || px < -2.4 || pz > 2.4 || pz < -2.4) continue;
      const t = Math.max(0, Math.min(reach, px * ux + pz * uz)), d = Math.hypot(px - ux * t, pz - uz * t); if (d > 0.85) continue;
      const top = p.pos.y + (p.ko > 0 ? 0.6 : 2.02) * (p.scale > 0 ? p.scale : 1) + 0.2; if (y > top || y < p.pos.y - 0.5) continue;
      up = Math.max(up, (top - y) * Math.min(1, (0.85 - d) / 0.35));
    }
    return Math.min(1.5, up);
  }
  const OWN_HEAD_CLEAR = 0.95;   // pivot is head height; the head box is 0.3 m and the sphere pads 0.34
  let _ownHid = false;

  // The floor-aware boom (CAM_RDR2_ORBIT): CAM_FLOOR_CLEAR is the SAME 0.35 m
  // the last-resort dy clamp has always used, so the radial clamp lands exactly
  // where the old vertical one did instead of introducing a second floor.
  const CAM_FLOOR_CLEAR = 0.35;
  const CAM_ARM_MIN = 0.45;                    // the arm shortens, it never collapses
  let _armDist = 0;                            // last frame's solved arm (audit)

  /* ---- CAM_WATER_FLOOR — THE THIRD-PERSON CAMERA COULD NEVER GO UNDER ----
     MEASURED (tools/visual-compare.mjs, preset underwater-look, seed 90210):
     with the swimmer teleported 420 m offshore over a 32 m water column and
     driven down repeatedly, the third-person camera's depth below the surface
     came back **-1.10 m every single time** — i.e. pinned 1.1 m ABOVE the
     water — and CBZ.cityCameraSubmerged() stayed false. The cause is the
     `absolute 0.6` in camFloorY below: it is a world-Y constant standing in
     for "the pavement", and over the sea the pavement is a fiction (city/
     swim.js's own note: CBZ.floorAt is flat 0 across the whole ocean, which is
     exactly the phantom floor that module exists to stop you standing on).

     The consequence was not subtle: in third person you could dive thirty
     metres and the CAMERA stayed in the air, so every underwater treatment in
     the game — the fog, the tint, the caustics, the muffle — was first-person
     only. Half the owner's brief was unreachable.

     The fix is to ask the ONE bathymetry oracle instead of a constant. Over
     water the camera's floor is the SEA BED (CBZ.citySeaBedYAt, the same
     surface world/terrain_overhaul.js draws and city/swim.js clamps the
     swimmer to), so the boom follows you down and stops on the bottom exactly
     as it stops on a pavement. On land nothing changes: the helper returns
     null and the absolute 0.6 stands, byte for byte.

     `?cfg_CAM_WATER_FLOOR=0` restores the pinned-above-the-water camera. */
  if (CBZ.CONFIG.CAM_WATER_FLOOR == null) CBZ.CONFIG.CAM_WATER_FLOOR = true;
  function waterCamFloor(x, z, py) {
    if (CBZ.CONFIG.CAM_WATER_FLOOR === false) return null;
    if (!CBZ.cityWaterAt || !CBZ.citySeaBedYAt || !CBZ.citySeaHeightAt) return null;
    let wet = false;
    try { wet = !!CBZ.cityWaterAt(x, z); } catch (e) { return null; }
    if (!wet) return null;
    // DELIBERATELY NARROW: only while the BODY is genuinely under the surface.
    // cityWaterAt is also true over a rain-flooded street (city/waterfield.js's
    // ground-water term), and there the bed is the street — relaxing the
    // pavement floor for a puddle would let the boom dip through the road.
    // A swimmer's origin is below the waterline; a wader's is not.
    const surfY = +CBZ.citySeaHeightAt(x, z);
    if (!Number.isFinite(surfY) || !(py < surfY - 0.2)) return null;
    /* HIS HEAD IS OUT, SO THE LENS IS. Under the surface at a flat angle one
       sees the water's own underside: a lens that sank behind a man who only
       swims showed him cut off at the collar. The surface is its floor until
       he dives. */
    const st = CBZ.citySwimState && CBZ.citySwimState();
    if (st && st.swimming && !st.headUnder && surfY - py < 1.9) return surfY + 0.42;
    const bedY = +CBZ.citySeaBedYAt(x, z);
    if (!Number.isFinite(bedY)) return null;
    // Same 0.35 m stand-off the pavement gets: the lens rests just above the
    // bottom rather than inside it.
    return bedY + CAM_FLOOR_CLEAR;
  }

  // ---- ROOM SENSE (CAM_ROOM_BOOM) -----------------------------------------
  // RDR2's interior camera is not a collision snap: crossing a doorway the boom
  // DAMPS in to a close over-the-shoulder and the pivot settles toward shoulder
  // height, and it damps back out on the way through. The signal is geometric
  // and needs two probes, because either one alone lies: an awning has a
  // ceiling and no walls, a street canyon has walls and no ceiling, and only a
  // ROOM has both. (There is a third copy of "am I under a roof" in this repo —
  // city/death.js's isIndoors and systems/weather.js's testIndoors, which are
  // already each other's copy. Both are event/throttled one-shots keyed to the
  // PLAYER; this one is keyed to the camera PIVOT and needs a free DISTANCE,
  // not a boolean. Promoting the trio into one shared query is the migration
  // this file owes — it is named in the report, not smuggled in here, because a
  // block with no migrated consumers is prose.)
  //
  // The probes are AXIS-ALIGNED, never camera-relative, so spinning on the spot
  // can never make the boom breathe; and the whole set re-measures at ROOM_HZ
  // rather than per frame, because it feeds a damp that could not resolve a
  // faster signal anyway. Cost: five swept-AABB queries 12x/s against the same
  // collider grid the boom already queries every frame.
  const ROOM_HZ = 12;
  const CEIL_PROBE = 6.0;                      // how far up we bother to look
  const ROOM_PROBE = 9.0;                      // how far out we bother to look
  const CEIL_TIGHT = 1.25, CEIL_OPEN = 3.6;    // free air above the pivot
  // SPAN, not clearance. Measuring the nearest wall would call a big hall tight
  // the moment you stood against its side; a room's size is wall-to-wall, and
  // wall-to-wall is also what decides whether a boom fits. SPAN_TIGHT is a
  // small room; SPAN_OPEN is derived — twice the exterior boom plus its
  // standoff (2·4.35 + 2·0.55 ≈ 9.8, rounded up), i.e. the span at which the
  // full follow distance simply fits and there is nothing to pull in from.
  const SPAN_TIGHT = 3.5, SPAN_OPEN = 10.0;
  const ROOM_CLEAR = 0.55;                     // camera radius (0.34) + standoff
  const INT_DIST_MIN = 1.5, INT_DIST_MAX = 2.2;// the RDR2 interior boom band
  const INT_MIN_CAM = 0.75;                    // indoor collision floor (see minCam)
  const INT_HEIGHT_DROP = 0.18;                // over-the-head pivot eases to over-the-shoulder
  const ROOM_TAU = 0.30;                       // damp time constant (both directions)
  let roomT = 0, roomCeil = CEIL_PROBE, roomSpan = ROOM_PROBE * 2, encK = 0, roomWant = 0;
  let pivCap = 1e9;                            // the highest the pivot may sit (under the lid over you)
  // Indoor vehicle chase state (first-floor showrooms, garages, Spire parking
  // deck, hangars, underpasses): drops instantly when entering under a ceiling,
  // eases back out smoothly when leaving into open sky.
  let carCeilCap = 1e9, carRoofK = 0;
  const _carCamAudit = { roofK: 0, ceilY: null, clipped: false };
  // where the room probes stand: the rig height, except on the island, whose
  // 2.1-2.4 m outdoor pivot is above a lift car's lid (probe from the head)
  function roomProbeH() { return CBZ.game && CBZ.game.mode === "survival" ? Math.min(height, 1.55) : height; }
  const _upRay = new THREE.Raycaster();
  const _upOrg = new THREE.Vector3(), _upDir = new THREE.Vector3(0, 1, 0);
  function sstep(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  // ONE MEASUREMENT PER FRAME. senseRoom is now called from two places (the
  // tight-space FP check before the first-person hand-off, and the boom in the
  // third-person tail), and its enclosure damp integrates fdt — calling it
  // twice in a frame would double-step that damp and halve ROOM_TAU. The
  // second caller of a frame gets the first one's answer.
  let _camFrame = 0, _roomFrame = -1;
  function senseRoom(px, py, pz, fdt) {
    if (_roomFrame === _camFrame) return encK;
    _roomFrame = _camFrame;
    roomT -= fdt;
    if (roomT <= 0) {
      roomT = 1 / ROOM_HZ;
      // Use clearDist (both colliders/camColliders AND losBlockers) on every
      // probe so building floor slabs, elevator lids, and walls always register
      // even when a higher box sits above a lower LOS ceiling slab.
      roomCeil = clearDist(px, py, pz, px, py + CEIL_PROBE, pz, 0.30);
      // FLOOR PLAN: wall to wall on each world axis, and the NARROWER axis
      // wins — a corridor is as tight as its narrow side, and it is the narrow
      // side the boom has to live inside.
      const xp = clearDist(px, py, pz, px + ROOM_PROBE, py, pz, 0.30);
      const xm = clearDist(px, py, pz, px - ROOM_PROBE, py, pz, 0.30);
      const zp = clearDist(px, py, pz, px, py, pz + ROOM_PROBE, 0.30);
      const zm = clearDist(px, py, pz, px, py, pz - ROOM_PROBE, 0.30);
      roomSpan = Math.min(xp + xm, zp + zm);
    }
    const want = Math.min(1 - sstep(CEIL_TIGHT, CEIL_OPEN, roomCeil),
                          1 - sstep(SPAN_TIGHT, SPAN_OPEN, roomSpan));
    roomWant = want;
    encK += (want - encK) * (1 - Math.exp(-fdt / ROOM_TAU));
    if (encK < 0.002) encK = 0;
    return encK;
  }
  // The interior boom is DERIVED from the room the probes actually found, never
  // typed: a wide lobby keeps more arm than a stairwell does, and the band is
  // the RDR2 reference range.
  function roomBoom() {
    return Math.max(INT_DIST_MIN, Math.min(INT_DIST_MAX, roomSpan * 0.5 - ROOM_CLEAR));
  }

  // the numbers, for a probe: `span`/`ceil` are the live room measurement.
  // 0 in the open .. 1 in a small room (city/mode.js: how near the lens may cut). In first
  // person nothing above asks the room, so whoever wants to know then hands the frame's dt.
  CBZ.camEnclosed = function (dt) {
    if (!dt) return encK;
    senseRoom(player.pos.x, player.pos.y + roomProbeH(), player.pos.z, dt);
    return roomWant;
  };
  CBZ.camRoomAudit = function () {
    return {
      span: roomSpan, ceil: roomCeil, enc: encK, boom: roomBoom(),
      fp: !!(CBZ.fps && CBZ.fps.active),
    };
  };

  // the sleep pose (city/propuse.js, entities/moves_posture.js setLying)
  function lyingInBed() {
    const ch = CBZ.playerChar;
    return !!(ch && ch.lying) || !!(CBZ.player && CBZ.player._propBed);
  }
  function updateCamera(dt) {
    const previousCraft = chaseCraft;
    chaseCraft = null;
    // FEEL-DT: the real-wall-clock present delta for camera settle (graceful —
    // falls back to the passed world dt if loop.js hasn't published feelDt or
    // CBZ.feelMotion is off). Gated by feelCam so the whole feel pass reverts
    // cleanly: when feelCam is off we settle on the world dt exactly as today.
    // Used ONLY for time-integration of the damps/exp-chase below; the velocity
    // calc keeps the world dt so look-ahead/FOV pacing is unchanged.
    const fdt = (CBZ.feelCam && CBZ.feelDt != null) ? CBZ.feelDt : dt;
    /* SHAKE-DT: the shake envelope decays in WALL time, which is what its own
       "real-time under load" comment always claimed and what it never did.
       feelDt is multiplied by loop.js's time dilation, so a hit-stop (x0.06)
       or a slow-mo (x0.32) all but STOPS the decay: a 1.0 jolt fired together
       with doSlowmo(0.42) — which is exactly what Shark Sim's evolution beat
       does — held the lens at near-full amplitude for the whole ceremony
       instead of falling off in its usual ~0.4 s. Screen shake is a lens
       effect, not a world event; slowing the world must not lengthen it. */
    const sdt = Math.max(0.0005, Math.min(0.1, CBZ.wallDt != null ? CBZ.wallDt : fdt));
    _camFrame++;                 // senseRoom answers once per frame (see it)
    // THE DEAD PLAYER'S CAMERA on the disaster island (systems/spectator.js):
    // death orbit, pull-back, then free flight. It writes the lens after this
    // at onAlways(50.5); here we only keep this rig's state quiet so the
    // hand-back on the next round is not a jump, and let the shake decay
    // (spectator.js reads it through CBZ.camShakeLevel).
    if (CBZ.spectator && CBZ.spectator.owns()) {
      introT = 0; prev.copy(player.pos);
      shakeAmt *= Math.pow(0.0006, sdt); if (shakeAmt < 0.01) shakeAmt = 0;
      camV.x.v = camV.y.v = camV.z.v = 0; lookV.x.v = lookV.y.v = lookV.z.v = 0;
      return;
    }
    // ---- CAMERA POLISH per-frame state (cheap, runs in every branch) ----
    if (flT > 0 && !flHold) flT = Math.max(0, flT - fdt);          // free-look decay after the glance
    lookBackK += ((lookBackHeld ? 1 : 0) - lookBackK) * (1 - Math.exp(-11 * fdt));
    if (lookBackK < 0.001) lookBackK = 0;
    shoulderK += ((CBZ.CONFIG.CAM_SHOULDER_SWAP === false ? 1 : shoulderSign) - shoulderK) * (1 - Math.exp(-9 * fdt));
    {  // draw/holster facing ramp: reset on the armed flip, ramp back over 0.25s
      const armedNow = !!(CBZ.weaponThirdPersonActive && CBZ.weaponThirdPersonActive());
      if (facingArmedPrev === null) facingArmedPrev = armedNow;
      else if (armedNow !== facingArmedPrev) { facingArmedPrev = armedNow; facingT = 0; }
      if (facingT < 1) facingT = Math.min(1, facingT + fdt);
    }
    // BIRD'S-EYE SOCIETY VIEW: a strategic camera for the math-only mass
    // simulation. It intentionally bypasses spring-arm collision and close
    // camera effects; the player remains frozen while the prison keeps living.
    // SCRIPTED CINEMATIC (city/cinematics.js): an authored scene owns the lens
    // outright — damped dolly toward the shot's position/look, hard snap on a
    // CUT. Highest priority: a cutscene must win over FP/driving/shoulder.
    const cc0 = CBZ.cineCam;
    if (cc0 && cc0.active) {
      airCineOn = false;
      introT = 0; prev.copy(player.pos); shakeAmt = 0;
      // a RIGID shot rides inside a moving car: read at render time, set outright
      const rs = cc0.rigid ? cc0.rigid() : null;
      if (rs && rs.pos && rs.look) {
        cc0.snap = false;
        camera.position.set(rs.pos.x, rs.pos.y, rs.pos.z);
        cineV.x.v = cineV.y.v = cineV.z.v = 0;
        _cineLook.set(rs.look.x, rs.look.y, rs.look.z);
        camera.lookAt(_cineLook);
        return;
      }
      if (cc0.snap) {
        cc0.snap = false;
        camera.position.set(cc0.x, cc0.y, cc0.z);
        cineV.x.v = cineV.y.v = cineV.z.v = 0;
        _cineLook.set(cc0.lx, cc0.ly, cc0.lz);
      } else {
        camera.position.x = smoothDamp(camera.position.x, cc0.x, cineV.x, 0.34, fdt);
        camera.position.y = smoothDamp(camera.position.y, cc0.y, cineV.y, 0.34, fdt);
        camera.position.z = smoothDamp(camera.position.z, cc0.z, cineV.z, 0.34, fdt);
      }
      _cineLook.x += (cc0.lx - _cineLook.x) * (1 - Math.exp(-6 * fdt));
      _cineLook.y += (cc0.ly - _cineLook.y) * (1 - Math.exp(-6 * fdt));
      _cineLook.z += (cc0.lz - _cineLook.z) * (1 - Math.exp(-6 * fdt));
      camera.lookAt(_cineLook);
      return;
    }
    // LIVE AIRCRAFT SHOT. Disabled by default so no dormant cinematic camera
    // ever hijacks dogfights; only runs when explicitly opted in and not looking back.
    let acv = null;
    if (CBZ.CONFIG.STRAT_BOMB_CINEMATIC === true && !lookBackHeld && typeof CBZ.aircraftCinematicView === "function") {
      try { acv = CBZ.aircraftCinematicView(); } catch (e) { acv = null; }
    }
    if (acv && acv.active && player._aircraft && !player.dead) {
      introT = 0;
      prev.copy(player.pos);
      bankK = 0;
      if (acv.snap || !airCineOn) {
        camera.position.set(acv.x, acv.y, acv.z);
        airCineV.x.v = airCineV.y.v = airCineV.z.v = 0;
        _airCineLook.set(acv.lx, acv.ly, acv.lz);
      } else {
        camera.position.x = smoothDamp(camera.position.x, acv.x, airCineV.x, 0.10, fdt);
        camera.position.y = smoothDamp(camera.position.y, acv.y, airCineV.y, 0.10, fdt);
        camera.position.z = smoothDamp(camera.position.z, acv.z, airCineV.z, 0.10, fdt);
        const lk = 1 - Math.exp(-8 * fdt);
        _airCineLook.x += (acv.lx - _airCineLook.x) * lk;
        _airCineLook.y += (acv.ly - _airCineLook.y) * lk;
        _airCineLook.z += (acv.lz - _airCineLook.z) * lk;
      }
      camera.lookAt(_airCineLook);
      if (shakeAmt > 0.001) {
        camera.position.x += (Math.random() - 0.5) * shakeAmt;
        camera.position.y += (Math.random() - 0.5) * shakeAmt;
        camera.position.z += (Math.random() - 0.5) * shakeAmt;
        shakeAmt *= Math.pow(0.0006, sdt);
        if (shakeAmt < 0.01) shakeAmt = 0;
      }
      fov = smoothDamp(fov, acv.fov || 52, fovV, 0.14, fdt);
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      airCineOn = true;
      return;
    }
    if (airCineOn) {
      airCineOn = false;
      camV.x.v = camV.y.v = camV.z.v = 0;
      lookV.x.v = lookV.y.v = lookV.z.v = 0;
    }
    // FIRST-PERSON (systems/fpsmode.js) fully owns the camera POSITION + LOOK +
    // FOV every frame at onAlways(52) — AFTER this. Bow out entirely while it's
    // active so we never race its lens. The old city `cc.fp` branch above was the
    // intended FP hand-off, but cc.fp is never set true (city FP runs on
    // fps.active), so this function used to fall straight through to the
    // THIRD-PERSON tail and ease camera.fov toward a ~61° chase FOV every frame —
    // while fpsmode eased the SAME fov toward the ADS target (~36° on RMB). Two
    // writers tugging opposite directions = the ADS zoom flickering in/out while
    // holding right-click. One owner = a rock-steady hold. (Keep prev/introT
    // synced so the 3rd-person hand-off on toggle-off doesn't spike velocity or
    // replay the intro.) fpsmode positions the FP camera in ALL modes, so this is
    // safe for jail/escape FP too — they had the identical race.
    if (CBZ.fps && CBZ.fps.active && !player.dead && !player.driving) {
      introT = 0; prev.copy(player.pos);
      return;
    }

    // CITY DRIVING: a high GTA-style chase — well BEHIND and ABOVE the car,
    // looking down the road ahead — so you read the whole car, not the hood.
    // (Yaw is auto-steered behind the car by city/vehicles.js.)
    if ((CBZ.vehicleModeOn ? CBZ.vehicleModeOn() : CBZ.game.mode === "city") && player.driving && !player.dead) {
      introT = 0; prev.copy(player.pos);
      // THE DRIVER'S SEAT (CAR_FP_VIEW, city/view.js). A car's first-person
      // view is a POSITION INSIDE THIS BRANCH, not a competing writer: view.js
      // solves the eye and hands back plain numbers, and this function — still
      // the one and only camera transform writer — applies them. It cannot
      // race the chase below because it RETURNS instead of it, and it cannot
      // race fpsmode/sights because those bow out while player.driving
      // (fpsmode's own guard, three branches up). A fitted optic still wins
      // the lens: view.js resolves fpsScopeFov before it hands the FOV over.
      if (CBZ.carFpPose) {
        const seat = CBZ.carFpPose(fdt);
        if (seat) {
          camera.position.set(seat.px, seat.py, seat.pz);
          camera.quaternion.set(seat.qx, seat.qy, seat.qz, seat.qw);
          if (Math.abs(camera.fov - seat.fov) > 0.01) { camera.fov = seat.fov; camera.updateProjectionMatrix(); }
          fov = seat.fov;                 // so the chase eases OUT of this lens, not into a stale one
          // keep the chase's smoothing state parked on the car so stepping
          // back out dollies from here instead of snapping from a stale target
          look.set(player.pos.x, player.pos.y + 0.6, player.pos.z);
          bankK = 0;
          // a blast still shakes you — harder from inside, if anything. Same
          // decay the chase uses, applied after the seat write so it reads as
          // the car being hit rather than the lens wobbling.
          if (shakeAmt > 0.001) {
            const s = shakeAmt * 0.6;
            camera.position.x += (Math.random() - 0.5) * s;
            camera.position.y += (Math.random() - 0.5) * s;
            camera.position.z += (Math.random() - 0.5) * s;
            shakeAmt *= Math.pow(0.0006, sdt);
            if (shakeAmt < 0.01) shakeAmt = 0;
          }
          return;
        }
      }
      // LOOK-BACK (CAM_VEHICLE_FREELOOK): lookBackK eases 0↔1 and swings the
      // whole chase 180° — hold MMB to check your
      // six, release to whip forward again.
      const vyaw = cam.yaw + Math.PI * lookBackK;
      const cfx = -Math.sin(vyaw), cfz = -Math.cos(vyaw);   // = the chase forward
      // Aircraft publish framing dimensions. A fixed car-sized 9.5m boom sat
      // inside a 30m commercial airliner, so the "third-person" hijack view was
      // mostly tail/fuselage. Cars and older craft keep the exact defaults.
      const craft = player._aircraft;
      // A HULL IS FRAMED BY ITS OWN LENGTH — the same lesson the aircraft
      // comment above already records. The fixed car boom sat INSIDE anything
      // bigger than the runabout: the 34m yacht filled the frame with its own
      // superstructure and the 156m flagship swallowed the camera whole. Boats
      // publish no craft record, but every registered hull carries its spec on
      // the car (water_hulls.js specFor caches `_hullSpec`), so the chase
      // pulls back, up and ahead with LOA. The floors ARE the old constants
      // and the runabout (6.2m) sits under all of them — small boats frame
      // byte-identically to before.
      const hull = !craft && player._vehicle ? player._vehicle._hullSpec : null;
      const hLoa = hull ? (hull.loa || 6) : 0;
      // CAM_TP_TOUCH_ZOOM: a pinch dollies the whole boom IN OR OUT ALONG
      // ITSELF — back and up take the same factor, so the depression angle is
      // untouched and the shot stays the shot the owner framed; only its reach
      // changes. `ahead` is a look-lead, not a boom, so it is deliberately not
      // scaled (trimming it would swing the aim point, not the camera).
      const tzk = CBZ.camTouchTrim();
      /* SPEED SELLS ITSELF (road cars only — craft/hulls frame by their own
         records). The faster you go the more the boom drops and stretches, the
         lens widens a few degrees, the look point runs further down the road,
         and past ~45 mph a small, smooth road buzz comes through the mount.
         `spK` is 0 at a crawl and 1 at ~95 mph, eased so city speeds stay calm.
         The boom's positional lag (SmoothDamp below) already trails the car
         by ~smoothTime x speed, so hard acceleration pulls it back and a
         stop lets it catch up without any extra code. */
      const armorRec = (!craft && !hull && CBZ.cityArmorRec) ? CBZ.cityArmorRec() : null;
      const roadCar = !craft && !hull && !armorRec;
      const spd = roadCar ? Math.abs(player.speed || 0) : 0;
      const spT = Math.max(0, Math.min(1, (spd - CHASE_SPD_V0) / (CHASE_SPD_V1 - CHASE_SPD_V0)));
      const spK = spT * spT * (3 - 2 * spT);
      const back = (craft && craft.cameraBack != null ? craft.cameraBack
        : hull ? Math.max(9.5, hLoa * 1.05 + 2) : 9.5 * (1 + CHASE_BACK_GAIN * spK)) * tzk;
      const up = (craft && craft.cameraUp != null ? craft.cameraUp
        : hull ? Math.max(10.0, hLoa * 0.40 + 3.5) : 10.0 * (1 - CHASE_DROP * spK)) * tzk;
      const ahead = craft && craft.cameraAhead != null ? craft.cameraAhead
        : hull ? Math.max(6.0, hLoa * 0.30) : 6.0 + CHASE_LEAD_GAIN * spK;
      const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
      const gndAtCraft = craft ? (CBZ.aircraftSurfaceY ? CBZ.aircraftSurfaceY(px, pz) : (CBZ.floorAt ? CBZ.floorAt(px, pz) : 0)) : 0;
      // An airborne aircraft (>12 m AGL) is NEVER inside a 1st-floor garage or
      // dealership showroom — bypass the indoor ceiling-cap probe so flying a
      // wide B-2 or fighter past a tower never collapses the boom into the wing.
      const airborneCraft = !!(craft && !craft.onGround && (py - gndAtCraft) > 12);
      // INDOOR / BUILDING-CONTAINED VEHICLE CHASE: the classic outdoor GTA
      // chase sits 9.5m back and 10m up — on the 1st floor of a dealership,
      // garage, or Spire parking deck (3.0m ceiling) that parked the camera
      // three storeys up or outside the building wall. Probe directly above
      // the vehicle for a ceiling, lower + tighten cleanly into a GTA-style
      // garage chase when under a roof, and spring-arm-sweep against every
      // wall, glass pane, and slab so the lens never leaves the building.
      let backEff = back, upEff = up, aheadEff = ahead;
      let lookUp = hull ? Math.max(0.6, (hull.deckY || 0) * 0.8) : 0.6;
      // The B-2 spans 52 m. A 32 m boom leaves both tips off screen on
      // an upright phone. Project the authored wingspan at the settled 66°
      // lens, independent of roll or speed, so a bank never pumps the zoom.
      // Ease the extra clearance in above the runway. Keep pinch trim live.
      if (airborneCraft && craft.kind === "jet" && camera.aspect < 1) {
        const span = craft.group?.userData?.aircraftDims?.span || craft.sourceRec?.footW || 0;
        const portrait = (1 - sstep(.72, 1, camera.aspect)) * sstep(12, 48, py - gndAtCraft);
        const fit = span / (2 * Math.tan(33 * Math.PI / 180) * Math.max(.36, camera.aspect) * .84);
        const extra = Math.max(0, Math.min(158, fit) * tzk - back) * portrait;
        backEff += extra;
        upEff += extra * .23;
        // Leave the low wing clear of Jump and the ordnance row.
        lookUp -= extra * .16;
      }
      // At a stop let both windows fit the frame while the other driver
      // talks. Keep the chase yaw, free look, and the usual wall sweep.
      // The countdown gives the eye time to settle back behind the wheel.
      const conversation = roadCar && CBZ.streetRace?.speaker();
      const glance = conversation && !flHold && flT <= 0 && !lookBackHeld && !lookBackK
        ? Math.max(0, 1 - Math.abs(player._vehicle?.v || 0) / 6) : 0;
      if (!roadCar) sideLook = sideX = sideZ = 0;
      if (glance || sideLook) {
        const a = 1 - Math.exp(-5*fdt);
        sideLook += (glance - sideLook)*a;
        const dx = conversation ? conversation.pos.x-px : 0, dz = conversation ? conversation.pos.z-pz : 0;
        sideX += (.55*glance*dx - sideX)*a;
        sideZ += (.55*glance*dz - sideZ)*a;
        if (!glance && sideLook < .002) sideLook = sideX = sideZ = 0;
        upEff *= 1 - .53*sideLook;
        aheadEff *= 1 - .76*sideLook;
      }
      // AIRCRAFT VERTICAL FREE-LOOK & PITCH FOLLOW: while flying, let vertical
      // mouse look (cam.pitch during free-look) orbit up/down so you can scan
      // the sky for chasing jets above/below, and gently recenter pitch behind
      // the nose when free-look settles. Outside free-look, follow a fraction
      // of craft.pitch so climbs/dives keep the airframe + horizon framed cleanly.
      let airVertOff = 0, airLookVert = 0;
      if (craft) {
        const airFree = (flHold || flT > 0) && !lookBackHeld;
        if (!airFree) {
          cam.pitch += (0.14 - cam.pitch) * (1 - Math.exp(-3.2 * fdt));
        } else {
          cam.pitch = Math.max(-0.72, Math.min(0.68, cam.pitch));
        }
        const pitchDelta = cam.pitch - 0.14;
        const craftP = craft.pitch || 0;
        const boomLen = Math.hypot(backEff, upEff);
        airVertOff = Math.sin(pitchDelta) * boomLen * 0.72 - Math.sin(craftP) * backEff * 0.42 * (1 - lookBackK);
        airLookVert = -Math.sin(pitchDelta) * Math.max(14, aheadEff * 1.4) + Math.sin(craftP) * aheadEff * 0.65 * (1 - lookBackK);
        // Check-six rear view in flight: flatten the look-down angle so holding
        // [C] frames your airframe silhouette AND the sky behind your tail where
        // chasing fighters are closing in, rather than staring down at the street.
        if (airborneCraft && lookBackK > 0.005) {
          upEff *= (1 - 0.54 * lookBackK);
          airLookVert += lookBackK * 3.0;
        }
      }
      // ARMORED VEHICLE GUNNER ORBIT (tanks/IFVs/APCs/gun-trucks): full 360 yaw
      // + 1:1 vertical cam.pitch orbit anchored just above the turret roof so
      // moving the mouse or touch finger moves the center crosshair smoothly
      // from nearby infantry up to rooftops and helicopters.
      let pivY = py + (craft ? 2.0 : armorRec ? 3.95 : 1.42);
      let tx = px - cfx * backEff, ty = py + upEff + airVertOff, tz = pz - cfz * backEff;
      let armorLookX = 0, armorLookY = 0, armorLookZ = 0;
      if (armorRec) {
        const aPitch = Math.max(-0.72, Math.min(0.58, cam.pitch || 0));
        cam.pitch = aPitch;
        const acp = Math.cos(aPitch), asp = Math.sin(aPitch);
        const aDist = Math.max(9.6, Math.min(15.0, (armorRec.footL || 7.5) * 1.42)) * tzk;
        const minCamY = py + 0.95;
        const aEffD = (asp < -1e-4) ? Math.min(aDist, Math.max(6.8, (pivY - minCamY) / -asp)) : aDist;
        tx = px - cfx * acp * aEffD;
        ty = Math.max(minCamY, pivY + asp * aEffD);
        tz = pz - cfz * acp * aEffD;
        const aSpan = 48;
        armorLookX = px + cfx * acp * aSpan;
        armorLookY = pivY - asp * aSpan;
        armorLookZ = pz + cfz * acp * aSpan;
      }
      if (airborneCraft) ty = Math.max(gndAtCraft + 2.5, ty);
      let underRoof = false;
      _carCamAudit.clipped = false;
      if (!hull && !airborneCraft) {
        const probeTop = py + (armorRec ? Math.max(5.5, ty - py + 1.0) : up + 1.0);
        const ceilFree = clearDist(px, pivY, pz, px, probeTop, pz, 0.30);
        const hitCeil = ceilFree < (probeTop - pivY - 0.05);
        const rawCeilY = hitCeil ? (pivY + ceilFree) : 1e9;
        // Drop immediately when entering under a roof (never poke through the
        // ceiling on Frame 1); ease back up smoothly when driving out to open sky.
        if (hitCeil) {
          if (rawCeilY < carCeilCap || rawCeilY - carCeilCap > 4.0) carCeilCap = rawCeilY;
          else carCeilCap += (rawCeilY - carCeilCap) * (1 - Math.exp(-8 * fdt));
        } else if (carCeilCap < 1e8) {
          const skyY = py + up + 0.5;
          carCeilCap += (skyY - carCeilCap) * (1 - Math.exp(-4.5 * fdt));
          if (carCeilCap >= py + up - 0.05) carCeilCap = 1e9;
        }
        underRoof = carCeilCap < py + up - 0.05;
        const availUp = underRoof ? Math.max(1.45, Math.min(up, carCeilCap - py)) : up;
        const wantRoofK = underRoof ? Math.max(0, Math.min(1, (up - availUp) / Math.max(1.0, up - 2.2))) : 0;
        // Snap in quickly when spawning/boarding directly inside a building
        const enteringFresh = hitCeil && carRoofK < 0.05 && Math.hypot(camera.position.x - px, camera.position.z - pz) < 7.0 && camera.position.y < rawCeilY + 0.4;
        if (enteringFresh) carRoofK = wantRoofK;
        else carRoofK += (wantRoofK - carRoofK) * (1 - Math.exp(-(wantRoofK > carRoofK ? 12 : 4.5) * fdt));
        if (carRoofK < 0.002) carRoofK = 0;
        _carCamAudit.roofK = carRoofK;
        _carCamAudit.ceilY = hitCeil ? +rawCeilY.toFixed(2) : null;
        if (!armorRec && (underRoof || carRoofK > 0.002)) {
          const indoorBack = (craft ? Math.min(back, 10.5 * tzk) : Math.min(back, 5.2 * tzk));
          backEff = back + (indoorBack - back) * carRoofK;
          upEff = Math.min(up, availUp);
          aheadEff = ahead + (Math.min(ahead, 4.0) - ahead) * carRoofK;
          if (roadCar) lookUp = 0.6 + (1.05 - 0.6) * carRoofK;
        }
        pivY = Math.min(pivY, carCeilCap - 0.10);
        if (armorRec) {
          ty = Math.min(ty, carCeilCap);
        } else {
          tx = px - cfx * backEff;
          ty = Math.min(py + upEff + airVertOff, carCeilCap);
          tz = pz - cfz * backEff;
        }
        const bdx = tx - px, bdy = ty - pivY, bdz = tz - pz;
        const boomD = Math.sqrt(bdx * bdx + bdy * bdy + bdz * bdz);
        if (boomD > 0.01) {
          const free = clearDist(px, pivY, pz, tx, ty, tz, 0.34);
          if (free < boomD - 1e-3) {
            _carCamAudit.clipped = true;
            const d = Math.max(0.55, free);
            const k = d / boomD;
            tx = px + bdx * k;
            ty = pivY + bdy * k;
            tz = pz + bdz * k;
            // When a rear wall pulls the boom in tight behind a road car, lift
            // the lens toward the ceiling (if clear) so it looks down OVER the
            // car roof instead of clipping into the trunk/cabin, and shorten
            // look-ahead proportionally so the car stays framed.
            if (roadCar && free < boomD * 0.85) {
              aheadEff *= (0.45 + 0.55 * (free / boomD));
              const wantLift = Math.min(py + 2.65, carCeilCap);
              if (wantLift > ty + 0.05) {
                const upFree = clearDist(tx, ty, tz, tx, wantLift, tz, 0.30);
                const liftY = ty + upFree;
                const ld = Math.hypot(tx - px, liftY - pivY, tz - pz);
                if (ld > 0.01 && clearDist(px, pivY, pz, tx, liftY, tz, 0.30) >= ld - 0.05) ty = liftY;
              }
            }
          }
        }
        ty = Math.max(ty, py + 0.85);
        if (carCeilCap < 1e8) ty = Math.min(ty, carCeilCap);
      } else {
        carCeilCap = 1e9; carRoofK = 0; _carCamAudit.roofK = 0; _carCamAudit.ceilY = null;
      }
      // Damp the boom in the vehicle’s translating frame. In world space
      // a missed present made the springs lose several metres of trail and
      // then pull the vehicle back again. Carry the exact displacement first,
      // leaving the springs to handle turns, camera input and acceleration.
      const airSpd = craft ? (craft.speed || 0) : 0;
      const fastAir = craft && (!CBZ.CONFIG || CBZ.CONFIG.FLIGHT_SPEED_V2 !== false);
      const posS = fastAir ? Math.max(0.03, 0.12 - airSpd * 0.00035) : (armorRec ? 0.045 : (underRoof || _carCamAudit.clipped ? 0.06 : 0.12));
      const lookSf = fastAir ? Math.max(0.03, 0.10 - airSpd * 0.00028) : (armorRec ? 0.025 : 0.10);
      if (fightCam.on) { camera.position.copy(fightCam.chase); fightCam.on = false; }      // (the chase goes on from its own place, not from the fight's: below)
      let lag = 0;
      // Carry roads horizontally only. Wheel travel and kerbs must still
      // pass through the vertical spring. Boats and armor have their own rigs.
      const carrier = fastAir ? craft : roadCar ? player._vehicle : null;
      if (carrier) {
        if (previousCraft === carrier) {
          const dx = px - chaseAnchor.x, dy = fastAir ? py - chaseAnchor.y : 0, dz = pz - chaseAnchor.z;
          camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
          look.x += dx; look.y += dy; look.z += dz;
        } else {
          camV.x.v = camV.y.v = camV.z.v = lookV.x.v = lookV.y.v = lookV.z.v = 0;
        }
        chaseAnchor.set(px, py, pz);
        chaseCraft = carrier;
        // Keep the previous 60 Hz framing. The sampled spring's steady
        // trail is its time constant minus half a sample, times velocity.
        const trail = !fastAir && _carCamAudit.clipped ? 0 : posS - 1 / 120;
        tx -= (carrier.vx || 0) * trail;
        if (fastAir) ty -= (craft.vy || 0) * trail;
        tz -= (carrier.vz || 0) * trail;
        lag = lookSf - 1 / 120;
      }
      camera.position.x = smoothDamp(camera.position.x, tx, camV.x, posS, fdt);
      camera.position.y = smoothDamp(camera.position.y, ty, camV.y, posS, fdt);
      camera.position.z = smoothDamp(camera.position.z, tz, camV.z, posS, fdt);
      // Hard post-damp containment: SmoothDamp must never carry the lens across
      // a wall or above the ceiling during a fast turn, boarding, or doorway exit.
      if (!hull && !airborneCraft) {
        if (carCeilCap < 1e8 && camera.position.y > carCeilCap) { camera.position.y = carCeilCap; camV.y.v = 0; }
        // ON FOOT INDOORS the lens stays under the room's ceiling (the floor
        // above is a walk surface, not a collider, so pullback never saw it:
        // a jump off a bank counter showed the storey above)
        const Pl = CBZ.player;
        if (CBZ.ceilingOver && Pl && !Pl.driving) {
          // (the ceiling over the PLAYER's floor, whatever height the lens has drifted to)
          const cy = Math.min(CBZ.ceilingOver(camera.position.x, camera.position.z, Pl.pos.y, Pl.pos.y + 1.0),
                              CBZ.ceilingOver(Pl.pos.x, Pl.pos.z, Pl.pos.y, Pl.pos.y + 1.0)) - 0.12;
          if (camera.position.y > cy) { camera.position.y = cy; if (camV.y.v > 0) camV.y.v = 0; }
        }
        if (pullback(px, pivY, pz, camera.position, 0.28, 0.45)) {
          camV.x.v = camV.y.v = camV.z.v = 0;
          _carCamAudit.clipped = true;
        }
      }
      const wantLookX = armorRec ? armorLookX : (px + cfx * aheadEff + sideX);
      const wantLookY = armorRec ? armorLookY : (py + lookUp + airLookVert);
      const wantLookZ = armorRec ? armorLookZ : (pz + cfz * aheadEff + sideZ);
      look.x = smoothDamp(look.x, wantLookX - lag * (carrier?.vx || 0), lookV.x, lookSf, fdt);
      look.y = smoothDamp(look.y, wantLookY - lag * (craft?.vy || 0), lookV.y, lookSf, fdt);
      look.z = smoothDamp(look.z, wantLookZ - lag * (carrier?.vz || 0), lookV.z, lookSf, fdt);
      camera.lookAt(look);
      if (shakeAmt > 0.001) {
        const s = shakeAmt;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
        if (!hull && !airborneCraft && (underRoof || _carCamAudit.clipped)) pullback(px, pivY, pz, camera.position, 0.24, 0.45);
        shakeAmt *= Math.pow(0.0006, sdt);
        if (shakeAmt < 0.01) shakeAmt = 0;
      }
      // high-speed road buzz: smooth incommensurate sines (never white noise,
      // which reads as a broken camera), applied AFTER lookAt so it rocks the
      // lens a hair rather than dragging the framing around
      if (roadCar && spK > 0.01) {
        chaseBuzzT += sdt;
        const a = CHASE_BUZZ * spK * spK;
        camera.position.y += (Math.sin(chaseBuzzT * 23.1) * 0.6 + Math.sin(chaseBuzzT * 37.7) * 0.4) * a;
        camera.rotateZ((Math.sin(chaseBuzzT * 17.3) * 0.5 + Math.sin(chaseBuzzT * 29.9) * 0.5) * a * 0.12);
      }
      fov = smoothDamp(fov, 66 + (roadCar ? CHASE_FOV_GAIN * spK : 0), fovV, 0.35, fdt); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      // AIRCRAFT BANK (CAM_AIR_BANK): lean the chase camera into a fraction of
      // the craft's roll — you feel the bank without the horizon whipping.
      // Cars publish no roll → bankK eases back to level. rotateZ runs AFTER
      // lookAt, so it tilts about the live view axis.
      if (CBZ.CONFIG.CAM_AIR_BANK !== false) {
        const tBank = craft ? Math.max(-0.35, Math.min(0.35, -(craft.roll || 0) * 0.42)) : 0;   // roll + = right bank; rotateZ + leans the lens LEFT
        bankK += (tBank - bankK) * (1 - Math.exp(-7 * fdt));
        if (Math.abs(bankK) > 0.0006) camera.rotateZ(bankK);
      } else bankK = 0;
      // Hold look-back for a view of the other fighter.
      if (craft && CBZ.airFightView) {
        const fv = CBZ.airFightView(fdt, !lookBackHeld && !!(CBZ.camRecenterSuspended && CBZ.camRecenterSuspended()), lookBackHeld);
        if (fv && fv.k > 0) {
          const F = fightCam, k = fv.k * fv.k * (3 - 2 * fv.k); F.on = true; F.chase.copy(camera.position); F.q.copy(camera.quaternion);
          camera.position.set(fv.x, fv.y, fv.z); camera.up.set(fv.vx, fv.vy, fv.vz); camera.lookAt(fv.x + fv.fx * 50, fv.y + fv.fy * 50, fv.z + fv.fz * 50); camera.up.set(0, 1, 0); camera.rotateZ(bankK * 0.5);
          F.at.copy(camera.position); F.q.slerp(camera.quaternion, k); camera.quaternion.copy(F.q); camera.position.lerpVectors(F.chase, F.at, k);
          camera.fov = fov + (fv.fov - fov) * k; camera.updateProjectionMatrix();
        }
      }
      return;
    }

    // CITY camera: the third-person cinematic orbit on death (the "WASTED"
    // replay). First person is fpsmode's lens (it returned above); which one
    // you are in is decided by what is in your hands (handsFrame, below).
    if (CBZ.game.mode === "city" && CBZ.cityCam) {
      const cc = CBZ.cityCam;
      if (cc.death) {                              // cinematic death replay: orbit your body — or your KILLER while spectating
        introT = 0; shakeAmt = 0; cc.death.t += dt;
        // city/death.js sets cc.death.spectate to the live actor that killed you
        // (Fortnite-style kill-cam). Orbit THEM — a touch wider + slower — else
        // orbit your fallen body exactly as before.
        const spec = cc.death.spectate;
        const subj = (spec && spec.pos && !spec.culled && !spec._parked) ? spec.pos : player.pos;
        const watching = subj !== player.pos;
        // a planned shot that never looks through a wall (deathView, above)
        deathView(cc.death, subj, watching, dt, cc.death.ang0 || 0);
        fov = smoothDamp(fov, 48, fovV, 0.2, fdt); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
        return;
      }
    }

    // SHARK SIM's death-cam (the disaster game's dead player is flown by
    // systems/spectator.js, which returned above). Two beats, same grammar as the city's WASTED replay
    // (owner: the city "goes to third person and shows me my death" — the
    // disaster island now does too). BEAT ONE (surv.deathCam, armed by
    // modes/survival.js on death): the camera leaves the shoulder rig and does
    // the city replay's close slow orbit of your fallen body — swooping in from
    // the exact framing you died with, riding the kill's slow-mo, and terrain-
    // guarded because the island has hills and sinkholes where the city had
    // flat streets. BEAT TWO (the original spectate): the orbit hands its final
    // bearing to the rig and the drift below pulls out to the higher,
    // pulled-back framing so you watch the chaos play out.
    if (CBZ.surv && CBZ.surv.spectating) {
      const sd = CBZ.surv.deathCam;
      if (sd) {
        const p = player.pos;
        if (sd.ang0 == null) {
          // seed the orbit AT the current camera bearing/framing → a swoop, not a cut
          sd.ang0 = Math.atan2(camera.position.z - p.z, camera.position.x - p.x);
          sd.r0 = Math.max(4.0, Math.min(13, Math.hypot(camera.position.x - p.x, camera.position.z - p.z)));
          sd.h0 = Math.max(1.4, Math.min(8, camera.position.y - p.y));
        }
        sd.t += dt;              // world dt: the death slow-mo stretches the first beat, like the city
        if (sd.t < (sd.dur || 5.2)) {
          introT = 0; shakeAmt = 0;   // the replay is steady — same as the city orbit
          prev.copy(p);               // no velocity spike on the hand-off
          const ang = sd.ang0 + sd.t * 0.8;                    // the WASTED orbit rate
          const s = Math.min(1, sd.t / 1.1), e = s * s * (3 - 2 * s);
          const r = sd.r0 + (5.5 - sd.r0) * e, h = sd.h0 + (3.0 - sd.h0) * e;   // ease into the city's close framing
          const cx = p.x + Math.cos(ang) * r, cz = p.z + Math.sin(ang) * r;
          let cy = p.y + h;
          // a body at a sinkhole's rim or on a slope must not put the lens
          // under the island (inside the mouth the floor IS the shaft bottom,
          // so the orbit rides down into the hole with you — correct).
          if (CBZ.surv.floorAt) cy = Math.max(cy, CBZ.surv.floorAt(cx, cz) + 0.55);
          camera.position.set(cx, cy, cz);
          // the island has buildings too: never film the body through one
          pullback(p.x, p.y + 1.0, p.z, camera.position, 0.3, 0.45);
          look.set(p.x, p.y + 0.7, p.z); camera.lookAt(look);
          fov = smoothDamp(fov, 48, fovV, 0.2, fdt);
          if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
          camV.x.v = camV.y.v = camV.z.v = 0; lookV.x.v = lookV.y.v = lookV.z.v = 0;   // damp state stays synced for the hand-off
          return;
        }
        // replay over → seed the rig from the orbit's last frame (the offset
        // below is x=sin(yaw)·…, z=cos(yaw)·…, so yaw = π/2 − ang) and let the
        // drift pull out from it as one continuous move.
        CBZ.surv.deathCam = null;
        cam.yaw = Math.PI / 2 - (sd.ang0 + sd.t * 0.8);
        cam.pitch = 0.4;
        camDist = 6.0; zoomTarget = clampZoom(6.0);
      }
      cam.yaw += fdt * 0.22;
      cam.pitch += (0.52 - cam.pitch) * Math.min(1, fdt * 1.5);
      zoomTarget = clampZoom(zoomTarget + (12.5 - zoomTarget) * Math.min(1, fdt * 1.2));
    }
    {  // same soft envelope the mouse handler applies (FP has already returned)
      const pl = pitchLimits();
      cam.pitch = Math.max(pl[0], Math.min(pl[1], cam.pitch));
    }

    // player velocity (planar) for look-ahead + FOV kick. Reset indoor driving
    // state whenever not in the driving chase branch above, and force a fresh
    // room probe on large teleports so stale outdoor/indoor readings never lag.
    carCeilCap = 1e9; carRoofK = 0; _carCamAudit.roofK = 0; _carCamAudit.ceilY = null; _carCamAudit.clipped = false;
    if (Math.hypot(player.pos.x - prev.x, player.pos.y - prev.y, player.pos.z - prev.z) > 4.0) roomT = 0;
    vel.set((player.pos.x - prev.x) / Math.max(dt, 1e-4), 0, (player.pos.z - prev.z) / Math.max(dt, 1e-4));
    // SET DOWN SOMEWHERE ELSE (out of hospital, a cell, into a mission): the lens is there too. It came after him from the
    // old place, over the roofs, for the better part of ten pictures, and his nine hundred metres in one step were a speed.
    // (a seat that goes ten metres a step, and thirty in a slow one, is a way and not a cut)
    const went = Math.abs(player.pos.x - prev.x) + Math.abs(player.pos.z - prev.z);
    const setDown = went > 25 && !(wentLast > 2 && went < wentLast * 12) && !player._aircraft && !player.driving;
    wentLast = setDown ? 0 : went;
    if (setDown) vel.set(0, 0, 0);
    prev.copy(player.pos);
    const spd = Math.hypot(vel.x, vel.z);

    if ((CBZ.meleeFocusT || 0) > 0) CBZ.meleeFocusT = Math.max(0, CBZ.meleeFocusT - dt);
    const chuteState = (CBZ.cityChuteState && CBZ.cityChuteState()) ||
      (CBZ.playerChar && CBZ.playerChar.skydiving) || null;
    const chuteCanopy = !!(chuteState && (chuteState.phase === "canopy" || chuteState.phase === "opening"));
    const shoulder = !chuteState && !!(CBZ.weaponThirdPersonActive && CBZ.weaponThirdPersonActive());
    const meleeFocus = !chuteState && !shoulder && (CBZ.meleeFocusT || 0) > 0;
    // driving a car in the city → a wider, higher GTA-style chase (yaw is
    // auto-steered behind the car by city/vehicles.js).
    const driving = CBZ.game.mode === "city" && !!player.driving;
    // CITY ON-FOOT (Fortnite over-shoulder feel): tunables in CBZ.CITY_TP (defined
    // at the top of this file) — lower, closer, over-the-right-shoulder, lazy follow.
    const TP = (CBZ.game.mode === "city" && !driving && CBZ.CITY_TP) ? CBZ.CITY_TP : null;
    // On city ENTRY, settle the orbit pitch to the near-level CITY_TP default
    // (horizon high, not a top-down look-down). Done ONCE per entry so the
    // player's own pitch input is never fought. city/camera.js used to own this
    // hook, but it isn't loaded — so this is the broken-link replacement: without
    // it the city started at DEFAULT_PITCH 0.46 (the filmed "too high" tilt).
    if (TP) {
      if (!_cityPitchInit) { cam.pitch = TP.PITCH; _cityPitchInit = true; }
    } else _cityPitchInit = false;

    // ADS-GATED CAMERA TIER (owner: "third person moves too much"): merely
    // OWNING an un-holstered gun used to flip every twitchy armed-tier switch
    // below — yaw snap 9→26, position damp 0.16→0.07, look damp →0.06,
    // pitch-follow 0→1, collision floor 3.0→2.6 — and the default city loadout
    // arms you at spawn, so the relaxed tier effectively never ran. tpPresent
    // narrows those switches to ACTUAL presenting: RMB/ADS, firing, or the
    // short post-shot settle (CBZ.tpPresenting, systems/fpsmode.js — honors
    // CBZ.CONFIG.CITY_TP_ADS_CAMERA; false = old merely-armed gate). Framing
    // (DIST/SIDE/FOV/HEIGHT + their _AIM_BASE twins) already ignores
    // merely-armed by design and keeps reading `shoulder`/`tpADS` unchanged.
    // Non-city shoulder (jail/survival, TP=null) keeps the old gate exactly.
    const tpPresent = shoulder && (!TP || !CBZ.tpPresenting || CBZ.tpPresenting());

    // ---- THE PIN (CAM_TP_FIXED_ANGLE) ---------------------------------------
    // fixedK eases so pressing/releasing AIM is a short swing, not a cut. Only
    // the city on-foot tier can hold it (TP): everywhere else the pin decays to
    // 0 and every line below is the arithmetic it was.
    const wantFixed = (TP && tpFixedFrame()) ? 1 : 0;
    fixedK += (wantFixed - fixedK) * (1 - Math.exp(-FIX_BLEND * fdt));
    if (fixedK < 0.0008) fixedK = 0;
    if (fixedK > 0.9992) fixedK = 1;
    // Coming OUT of an aim that reached for the sky, cam.pitch is outside the
    // aim band and no input writer will re-clamp it until the player touches
    // the stick — so the gun would stay pointed at a helicopter that isn't
    // there. Ease it home instead of snapping (the reticle is visibly riding
    // this number; a snap reads as the gun being yanked out of your hands).
    if (wantFixed) {
      const lo = FIX_AIM_UP, hi = FIX_AIM_DOWN;
      const t = Math.max(lo, Math.min(hi, cam.pitch));
      if (t !== cam.pitch) cam.pitch += (t - cam.pitch) * (1 - Math.exp(-9 * fdt));
    }
    // The angle the rig actually flies at. At fixedK=1 it is the tier's own
    // resting pitch — the owner's photographed frame — no matter where the aim
    // is pointed; at 0 it is cam.pitch and the pure orbit is untouched.
    // (cam.work 0..1: his hands are at something, and the boom comes in and looks down on it, systems/verbs_work.js)
    const workK = driving || chuteState ? 0 : cam.work || 0;
    const flown = TP ? cam.pitch + (((TP.PITCH != null) ? TP.PITCH : cam.pitch) - cam.pitch) * fixedK : cam.pitch;
    const rigPitch = flown + ((cam.workPitch == null ? 0.52 : cam.workPitch) - flown) * workK;
    _rigPitch = rigPitch;        // camAudit reads it; nothing in the sim does

    // ease the zoom distance toward its target. Normal third person is
    // a wider chase camera; armed third person becomes readable over-shoulder.
    // City scales the wheel-zoom around its own (much closer) default.
    // CAM_TP_TOUCH_ZOOM — the trim rides the LOCKED boom on touch and is 1 on
    // desktop and 1 until somebody actually pinches. It stands down entirely
    // while ADS: the punch-in is a FIXED target on purpose, and a trimmed
    // punch-in would re-create the very "the camera zooms on its own" complaint
    // the constant boom was written to answer.
    const tpZoomK = (CBZ.isADS && CBZ.isADS()) ? 1 : CBZ.camTouchTrim();
    const desiredZoom = chuteState
      ? (chuteCanopy ? 10.8 : chuteState.suit ? 3.9 + Math.min(1.1, (chuteState.speed || 0) * 0.018) : 7.2) * tpZoomK
      : TP
      ? (CBZ.CONFIG.CAM_TP_V2
          // FORTNITE LOCK: the boom is a constant — DIST at rest and merely-
          // armed, DIST_AIM_ADS only while scoping (fixed targets; the fast
          // ease below is the whole ADS punch-in). Wheel + melee zoom are out.
          ? (shoulder ? TP.DIST_AIM : TP.DIST) * tpZoomK
          : (shoulder ? TP.DIST_AIM : (meleeFocus ? TP.DIST * 0.85 : TP.DIST * (zoomTarget / DEF))))
      : (driving ? Math.max(zoomTarget, 11) : (shoulder ? Math.min(zoomTarget, nonTpPresent() ? 5.0 : 7.6) : (meleeFocus ? Math.min(zoomTarget, 7.0) : zoomTarget)));
    // ---- ROOM-AWARE BOOM (CAM_ROOM_BOOM). `encK` is the damped enclosure, so
    // the doorway is a ~0.3s blend rather than a step, and the existing collision
    // clamp below stays exactly what it was: the LAST resort, not the mechanism.
    // It may only ever pull the boom IN — a room must never push the camera OUT,
    // which is what a bare lerp would do the moment the ADS punch-in (2.65 m) is
    // already tighter than the room's own derived boom.
    // THE PRISON HAS ROOMS TOO. This was gated on `TP`, which is the CITY
    // on-foot tier and null everywhere else — so the mode with the most and the
    // smallest interiors in the game (cells, the corridor, the gun room) was the
    // one mode the room-aware boom never ran in, and its camera behaved indoors
    // exactly the way the owner describes: messed up. The probes and the damp
    // are the same ones; only who is allowed to ask changed. Chute/driving still
    // opt out, and CAM_ROOM_BOOM=false still reverts the lot.
    const roomK = (!player.driving && !chuteState && CBZ.CONFIG.CAM_ROOM_BOOM !== false &&
        (TP || CBZ.game.mode === "escape" || CBZ.game.mode === "survival"))
      ? senseRoom(player.pos.x, player.pos.y + roomProbeH(), player.pos.z, fdt)
      : (encK = 0);
    // (cam.close: what he is having done to himself is looked at from near by, city/barber.js. In, never out)
    const wantDist = Math.min(cam.close > 0 ? cam.close : 1e9, workK > 0.5 ? cam.workBoom || 2.5 : 1e9, roomK > 0 && !(workK > 0.5)
      ? Math.min(desiredZoom, desiredZoom + (roomBoom() - desiredZoom) * roomK)
      : desiredZoom);
    camDist += (wantDist - camDist) * (1 - Math.pow(0.0015, fdt));

    // smoothed rig height (crouch dips the whole rig). Survival frames the
    // player higher — disasters need you to read the ground around you — and
    // sprinting lifts it a touch more instead of letting it sag low.
    const surv = CBZ.islandModeOn(CBZ.game.mode);
    const sprinting = surv && !!player.sprint;
    // A BODY IN BED is a body on its back. At the standing pivot (1.7 m over
    // a mattress, a 1.7 m room boom) the lens looked level over the sleeper at
    // the wall and the player read as gone ("when I sleep in a bed I become
    // invisible"). A sleeper's pos.y is already the body's own axis on the
    // mattress (moves_posture.js liePlace), not the floor prone measures from,
    // so the pivot sits just over the chest rather than at prone's 0.74.
    const inBed = lyingInBed();
    const flat = player.prone || inBed;
    const baseHeight = chuteState ? (chuteCanopy ? 4.15 : 1.55)
      : inBed ? 0.3 : player.prone ? 0.74 : (player.crouch ? 1.16 : (driving ? 2.35 : (TP ? (shoulder ? (TP.HEIGHT_AIM != null ? TP.HEIGHT_AIM : TP.HEIGHT + 0.1) : TP.HEIGHT) : (shoulder ? 1.64 : (meleeFocus ? 1.44 : (surv ? (sprinting ? 2.28 : 2.08) : 1.82))))));
    // CAM_ROOM_BOOM: indoors the pivot eases from over-the-HEAD (1.7 — right for
    // a 4.35 m boom reading the street ahead) to over-the-SHOULDER, which is
    // where the reference plates put it and what stops a 1.7 m boom from
    // photographing the top of your hat. Crouch/prone already own the pivot.
    const roomHeight = (roomK > 0 && !player.crouch && !flat && !chuteState)
      ? baseHeight - INT_HEIGHT_DROP * roomK : baseHeight;
    const bodyScale = !inBed && !driving && !chuteState && CBZ.game.mode === "city" && CBZ.playerChar?.stature || 1;
    height = smoothDamp(height, (roomHeight + ((cam.workUp || 1.02) - roomHeight) * workK) * bodyScale, heightV, 0.18, fdt);
    const _sunk = player._mountedAnimal && player._mountedAnimal._wade ? player.pos.y - player._mountedAnimal._wade.y : 0;      // (his horse is swimming: the lens goes down with them)
    const tx = player.pos.x, ty = player.pos.y - _sunk + height, tz = player.pos.z;
    // city: the rig yaw lazily chases the input yaw (frame-rate independent),
    // so quick mouse flicks read as a smoothed pan instead of a rigid lock.
    // `yaw` frames the BODY/orbit (lazy trail); `yawView` aims the look target.
    // Under feelCam the look target uses LIVE cam.yaw 1:1 (crisp aim) while the
    // body keeps its smYaw trail (cinematic) — rotation instant, body floaty.
    // smYaw integrates on feel-dt so its trail settles in REAL time (at 5 FPS
    // the world-dt version chased at ~25% speed = the "view drags behind my
    // mouse" lag). Off → identical to today (smYaw frames both, world-dt chase).
    aquaticFollowYaw(fdt);            // before anything reads the yaw
    let yaw = cam.yaw, yawView = cam.yaw;
    if (TP) {
      let campaignTP = false;
      try { campaignTP = !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive()); } catch (e) {}
      if (campaignTP || CBZ.CONFIG.CAM_TP_V2) {
        // Campaign movement is calculated from cam.yaw in physics.js. Framing
        // the visible orbit from a different, delayed smYaw made WASD and the
        // camera disagree about "forward": the body drifted off-axis while the
        // lens swung around it, which read as movement controlling the camera.
        // One yaw now owns input, orbit, look target, and shoulder aim.
        // CAM_TP_V2 adopts the same RIGID orbit everywhere in the city —
        // Fortnite's camera has no yaw trail; the mouse IS the orbit.
        smYaw = cam.yaw; smYawOn = true;
        yaw = yawView = cam.yaw;
      } else {
        if (!smYawOn) { smYaw = cam.yaw; smYawOn = true; }
        const yawDt = CBZ.feelCam ? fdt : dt;
        smYaw += (cam.yaw - smYaw) * (1 - Math.exp(-(tpPresent ? TP.DAMP_YAW_AIM : TP.DAMP_YAW) * yawDt));
        yaw = smYaw;
        yawView = CBZ.feelCam ? cam.yaw : smYaw;   // crisp view dir vs lazy body
      }
    } else smYawOn = false;
    // ---- FRONT VIEW (hold [B], city on-foot TP only): ease frontK 0↔1 and
    // add π·frontK to BOTH yaws — the orbit sweeps smoothly around to the
    // character's face and back. Presenting a weapon vetoes it (aim wins);
    // losing pointer lock releases a stuck key. The look-lead collapse that
    // re-centres the character happens at aimLead/pitchFollow below.
    if (!cam.locked) frontHeld = false;
    const frontWant = (frontHeld && TP && !tpPresent && !player.driving && !player.dead) ? 1 : 0;
    frontK += (frontWant - frontK) * (1 - Math.exp(-9 * fdt));
    if (frontK < 0.0005) frontK = 0;
    if (frontK > 0) { yaw += Math.PI * frontK; yawView += Math.PI * frontK; }
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
    // A narrow phone puts the street camera's shoulder offset directly
    // over the movement stick. Centre the relaxed rig before both sweeps
    // and aim a little lower so the swinging hands clear the thumb.
    // Fade back to the room's own framing at the doorway.
    const portrait = TP && CBZ.touchMode && CBZ.deviceClass === "phone" && camera.aspect < 1 &&
      !tpPresent && !(CBZ.isADS && CBZ.isADS()) && !chuteState && !flat && !player.dead && !cam.close
      ? (1 - sstep(0.72, 1, camera.aspect)) * (1 - sstep(0, 0.5, roomK)) * (1 - frontK) : 0;
    const sK = TP ? shoulderK * (1 - 0.96 * portrait) : 1;
    let baseY = ty + (!TP && shoulder ? 0.08 : 0);
    /* THE PIVOT STAYS IN THE ROOM (owner: "in small rooms like elevators the
       camera can end up outside the room you're in"). The island frames the
       pivot 2.08-2.42 m over your feet (it reads the ground around you
       outdoors), and an island lift car is 2.3 m to its lid. A pivot ABOVE the
       lid starts every boom test on the far side of it: the sweep skips a box
       the origin is already in, so the lens flew out over the car, through the
       shaft, into whatever was there. Now the pivot is held under whatever is
       over your head (colliders, LOS shells and camera-only boxes, one probe a
       frame from chest height), dropping at once and easing back up. */
    if (!player.driving && !chuteState) {
      const chestY = player.pos.y + 1.0;
      const free = clearDist(tx, chestY, tz, tx, chestY + 3.2, tz, 0.22);
      const cap = chestY + Math.max(0.35, free - 0.12);
      // down at once; up eased (a beam overhead is not a strobe), but a jump
      // of more than a storey (a respawn, a teleport) is just taken
      pivCap = (cap < pivCap || cap - pivCap > 2.5) ? cap : pivCap + (cap - pivCap) * (1 - Math.exp(-6 * fdt));
      if (!(pivCap > -1e8)) pivCap = cap;
      if (baseY > pivCap) baseY = Math.max(player.pos.y + 0.9, pivCap);
    } else pivCap = 1e9;

    // orbit offset from yaw/pitch. rigPitch === cam.pitch unless the frame is
    // pinned (CAM_TP_FIXED_ANGLE), in which case the whole boom — arm clamp,
    // shoulder-angle scaling, view basis and tilt taper below, all of which
    // read cp/sp — flies at the tier's resting angle and the aim is carried
    // separately by cam.pitch.
    const cp = Math.cos(rigPitch), sp = Math.sin(rigPitch);
    // ---- FLOOR-AWARE BOOM (CAM_RDR2_ORBIT) ----
    // Looking up swings the arm DOWN (oy = sin(pitch)·dist and up is negative
    // pitch), so a real sky look wants the camera metres UNDER the pavement.
    // The old answer clamped dy, which keeps the arm's LENGTH and therefore
    // breaks the orbit: the lens ends up level with your shins with the boom
    // still 4.35 m long, and the view never points anywhere near the sky. Clamp
    // the ARM instead, radially — the longest boom whose far end still clears
    // the floor. That is what a spring arm does when it drags on the ground, and
    // it is exactly why looking straight up in RDR2 drops the camera to your
    // heels and fills the frame with sky. The dy floor below survives as the
    // last-resort guard it was always meant to be.
    // camFloorY is the SAME floor the last-resort dy clamp uses, absolute 0.6
    // included — solving the arm against `player.pos.y + 0.35` while the clamp
    // then lifted the lens to 0.6 broke the orbit by 0.25 m, which at a 1.4 m
    // arm is 20° of framing error. One floor, both users.
    // CAM_WATER_FLOOR: over the sea the "absolute 0.6" pavement is a fiction
    // and was pinning the third-person lens above the waterline no matter how
    // deep the swimmer went (see the note beside waterCamFloor). Ask the
    // bathymetry there instead; on land this is the same expression it was.
    const _wFloor = waterCamFloor(player.pos.x, player.pos.z, player.pos.y);
    // UNDER THE GROUND (systems/solidground.js: a ramp, a bunker, a shaft) the
    // pavement is over his head: the lens keeps to the floor he walks on.
    const _hole = _wFloor == null && player.pos.y < 0.3 && CBZ.carvingAt ? CBZ.carvingAt(player.pos.x, player.pos.z, player.pos.y + 0.9) : null;
    const camFloorY = _hole ? player.pos.y + CAM_FLOOR_CLEAR : _wFloor != null
      ? Math.max(player.pos.y + CAM_FLOOR_CLEAR, _wFloor)
      : Math.max(player.pos.y + CAM_FLOOR_CLEAR, 0.6);
    const orbitDist = (CBZ.CONFIG.CAM_RDR2_ORBIT !== false && sp < -1e-4)
      ? Math.min(camDist, Math.max(CAM_ARM_MIN, (baseY - camFloorY) / -sp))
      : camDist;
    _armDist = orbitDist;
    // ---- THE SHOULDER OFFSET IS A SCREEN ANGLE TOO ----
    // SIDE is authored in METRES against the full boom: 0.68 m at 4.35 m is 9°
    // of frame. Leave it alone while the floor clamp drags the arm in to 1.5 m
    // and the same 0.68 m becomes 24° — the character slides out of the frame
    // sideways as you pitch up, which is the horizontal half of exactly the
    // reframing complaint the pure orbit fixes vertically. Scaling by how much
    // of the arm survived holds the over-shoulder ANGLE constant instead.
    // Deliberately keyed to the FLOOR clamp only (orbitDist vs camDist): the
    // interior pull-in moves camDist itself, so armK stays 1 in a room and the
    // authored offset lands — which is what puts the character out on the left
    // in the RDR2 interior reference.
    const armK = (CBZ.CONFIG.CAM_RDR2_ORBIT !== false && camDist > 0.01)
      ? Math.min(1, orbitDist / camDist) : 1;
    // SHOULDER SWAP (CAM_SHOULDER_SWAP): shoulderK eases -1↔1 through centre,
    // flipping the whole side-offset family (framing AND aim offsets together
    // so the ADS punch-in lands over whichever shoulder is active).
    // In very tight enclosed spaces (elevators, narrow stairwells: span < 4m),
    // ease the shoulder side-offset gently toward centre so the lens sits
    // cleanly behind the character inside the cab instead of smashing into the
    // right wall. Normal rooms (>= 4m) and streets keep sideRoomK === 1.
    const tightSide = (roomK > 0 && roomSpan < 4.0) ? Math.max(0.15, Math.min(1, (roomSpan - 1.4) / 2.6)) : 1;
    const sideRoomK = (1 - (1 - tightSide) * roomK) * (1 - 0.8 * workK);
    const targetSide = (chuteState ? 0 : (TP ? (shoulder ? TP.SIDE_AIM * 0.22 : TP.SIDE * 0.25) : (shoulder ? (nonTpPresent() ? 0.30 : 0.26) : (meleeFocus ? 0.12 : 0)))) * sK * armK * sideRoomK;
    const camSide = (chuteState ? 0 : (TP ? (shoulder ? TP.SIDE_AIM : TP.SIDE) : (shoulder ? (nonTpPresent() ? 1.05 : 0.86) : (meleeFocus ? 0.32 : 0)))) * sK * armK * sideRoomK;
    // Stage-1 pivot validation: sweep from the player's true spine (tx, baseY,
    // tz) to the shoulder-shifted pivot (baseX, baseY, baseZ) so the boom ray
    // origin can NEVER start inside or past an adjacent wall/elevator skin.
    let baseX = tx + rightX * targetSide;
    let baseZ = tz + rightZ * targetSide;
    {
      const sideD = Math.hypot(baseX - tx, baseZ - tz);
      if (sideD > 0.01) {
        const sideFree = clearDist(tx, baseY, tz, baseX, baseY, baseZ, 0.20);
        if (sideFree < sideD) {
          const sk = Math.max(0, sideFree) / sideD;
          baseX = tx + (baseX - tx) * sk;
          baseZ = tz + (baseZ - tz) * sk;
        }
      }
    }
    const ox = Math.sin(yaw) * cp * orbitDist;
    const oy = sp * orbitDist;
    const oz = Math.cos(yaw) * cp * orbitDist;
    // the non-TP tiers nudge the lens off the pivot; it is part of the PIVOT for
    // orbit purposes, or the pure orbit below would frame against a point the
    // camera is not actually swinging around.
    const dyExtra = TP ? 0 : (shoulder ? -0.05 : (meleeFocus ? 0.02 : (surv ? 0.34 : 0.14)));
    const pivotY = Math.min(baseY + dyExtra, Math.max(baseY, pivCap));
    let dx = baseX + ox + rightX * camSide;
    let dy = pivotY + oy;
    let dz = baseZ + oz + rightZ * camSide;

    // ---- camera collision (spring-arm): pull the camera in to just before
    // the nearest solid between the player and the desired cam position, so a
    // wall or ceiling NEVER sits between the camera and the character.
    // clearDist tests BOTH LOS meshes and swept colliders/camColliders with a
    // consistent sphere radius, and returns the exact free distance before any
    // solid surface. A solid wall is a HARD boundary — we never force a minimum
    // distance past `free` (the old city minCam=1.6 / INT_MIN_CAM=0.75 literally
    // shoved the camera straight through elevator and room walls outside the
    // building whenever the wall behind you was closer than minCam).
    _ro.set(baseX, baseY, baseZ);
    _rd.set(dx - baseX, dy - baseY, dz - baseZ);
    const rayDist = _rd.length();
    let worldOccluded = false;
    if (rayDist > 1e-4) {
      _rd.multiplyScalar(1 / rayDist);
      const freeWorld = clearDist(baseX, baseY, baseZ, dx, dy, dz, 0.26);
      let finalD = rayDist;
      if (freeWorld < rayDist - 1e-3) {
        worldOccluded = true;
        finalD = Math.max(0.0, freeWorld);
      }
      // A PERSON behind you may pull the lens in only to a spot IN FRONT of him
      // (without collapsing into your own head); never overrides a closer wall.
      const occActor = sweepActors(baseX, baseY, baseZ, _rd.x, _rd.y, _rd.z, finalD, 0.30);
      if (occActor < finalD) {
        const floorNow = (CBZ.game.mode === "city" && !player.driving) ? 1.5 : 0.28;
        if (occActor - 0.25 >= floorNow) finalD = occActor - 0.25;
      }
      if (finalD < rayDist) {
        dx = baseX + _rd.x * finalD;
        dy = baseY + _rd.y * finalD;
        dz = baseZ + _rd.z * finalD;
      }
    }
    // never drop below the surface you're standing on (no looking up through
    // floors), and never push back above an overhead ceiling cap.
    dy = Math.max(dy, camFloorY);
    if (pivCap < 1e8) dy = Math.min(dy, pivCap + 0.12);
    if (_hole && CBZ.floorAt && CBZ.ceilAt) {
      // (a ramp climbs behind him, and so do its floor and its roof)
      const fy = CBZ.floorAt(dx, dz, player.pos.y + 2.4), top = CBZ.ceilAt(dx, dz, fy + 0.5);
      dy = Math.min(Math.max(dy, fy + CAM_FLOOR_CLEAR), Math.max(fy + 0.6, top - 0.3));
    }

    // look target leads the player in the direction of travel. In survival we
    // ease the forward lead (a long lead drops the player low in frame when
    // sprinting) and raise the look height so you sit centred, not bottom-third.
    const lead = shoulder ? 0.05 : (meleeFocus ? 0.08 : 0.08);
    // FORTNITE parity (owner reference shots): merely CARRYING a weapon must not
    // reshape the frame — armed-at-rest in the city keeps the relaxed chase's
    // LEAD/LOOK_Y, so equipping a gun leaves the camera where it was. That half
    // stands. What changed on 2026-08-20 is where the line is drawn: it used to
    // sit at SCOPING, which left the frame unchanged while you were actually
    // shooting, and a gun you cannot see is not parity with anything (see
    // CAM_TP_GUN_VISIBLE at the top of this file). Jail/survival shoulder
    // (no TP) keeps the old constants.
    const tpADS = !!(TP && shoulder && CBZ.isADS && CBZ.isADS());
    // ---- THE LEAD IS THE FRAMING (CAM_TP_GUN_VISIBLE) -----------------------
    // Measured, and it is the biggest single lever on whether the weapon is
    // visible at all: with the 12 m aim lead the look target sits far
    // down-range, the pure orbit's derived FRAME_TILT grows to ~0.17 rad, and
    // the character settles low in frame with the gun silhouetted against the
    // world it is pointed at (78-85% of the barrel reaches the lens). With the
    // relaxed 4.6 m LEAD the tilt is ~0.08, the character rides high, and the
    // barrel — which holsterprops locks parallel to the view axis while you
    // present — foreshortens into a stub behind their own shoulder (0%).
    // ADS already had the long lead. Firing did not, which is precisely why
    // "when shooting" looked no different from walking. One boolean.
    const tpLongLead = tpADS || (TP && shoulder && tpPresent && gunVis());
    // front view: the forward look-lead collapses with frontK so the camera
    // settles looking AT the character (LOOK_Y height), not past them.
    const aimLead = (chuteState ? 0.35
      : driving ? 8.5
      : shoulder ? (TP ? (tpLongLead ? 12.0 : TP.LEAD) : 12.0)
      : meleeFocus ? 2.2
      : TP ? TP.LEAD
      : surv ? 2.4 : 3.6) * (1 - frontK);
    // The look target carries the VIEW DIRECTION via the aimLead·forward term.
    // Derive that forward/right from yawView (= live cam.yaw under feelCam) so
    // the aim tracks the mouse 1:1; off (or non-TP) yawView===yaw → identical.
    const rightVX = Math.cos(yawView), rightVZ = -Math.sin(yawView);
    const fwdVX = -Math.sin(yawView), fwdVZ = -Math.cos(yawView);
    // ARMED-3PS PITCH FOLLOW (FIX 1 root cause): the over-shoulder look target now
    // tracks the player's pitch so the camera AIMS where you point and the framing
    // stays a stable behind-the-shoulder shot. The camera position already orbits
    // up/down with sin(pitch)*camDist; pulling the look point up by the SAME
    // sin(pitch)·aimLead (and shortening the horizontal lead by cos(pitch)) makes
    // the view pitch with the mouse instead of ballooning the cam up into a
    // top-down stare. Only the armed city tier opts in (pf>0); the relaxed TP
    // chase, driving, melee and jail/survival paths are byte-identical (pf=0).
    // Only the armed shoulder needs its far aim target to carry pitch. Applying
    // this to relaxed third person as well double-pitched the orbit/look target
    // and made ordinary mouse-look change the character's screen framing.
    // (Gated on tpPresent: merely-armed is the relaxed chase now, so it must
    // stay pitch-blind like unarmed; presenting restores the pitch-true aim.)
    // CAM_TP_V2: the RELAXED tier gets the SAME pitch-true look target — the
    // pitch-blind relaxed math was the "weird" TP feel (mouse-up ballooned the
    // camera into a top-down stare instead of pitching the view).
    // CORRECTED 2026-08-03, and leaving the old text would be exactly the
    // stale-claim problem this repo keeps catching itself in. What stood here
    // was: "with aimLead(4.6) ≈ camDist(4.0) the look target and the orbit rise
    // together, so the view pitches ~1:1". Two errors, and the second is fatal.
    // (a) camDist is 4.35, not 4.0. (b) 1:1 is not what "rising together" gives
    // — it is what CANCELLING gives. Solve it: the view angle is
    //   atan2((LOOK_Y − HEIGHT) + (LEAD − DIST)·sin p, (LEAD + DIST)·cos p),
    // so the numerator's pitch term carries (4.6 − 4.35) = 0.25 against a
    // denominator of 8.95 — a gain of about 0.028, not 1. Measured over the
    // shipped constants, a full 1.0 rad of mouse-up bought 0.08 rad of view,
    // and the constant −0.18 offset flips even that the wrong way at small
    // angles. The comment's own next sentence had the diagnosis right and drew
    // the wrong conclusion from it: aimLead·pf ≈ camDist is not the SAFE point,
    // it is the DEAD point — the inversion boundary the tier was parked on.
    // The pure orbit below removes the whole quantity from the answer; this
    // pitchFollow term now only feeds the tilt solve's resting evaluation.
    const pitchFollow = (!chuteState && TP && (tpPresent || CBZ.CONFIG.CAM_TP_V2))
      ? (TP.PITCH_LOOK != null ? TP.PITCH_LOOK : 1.0) * (1 - frontK)
      : 0;
    // the tier's pitch-BLIND look height — still the authored framing number,
    // now used as the input to the tilt solve rather than as the answer.
    const lookYFlat = player.pos.y - _sunk - 0.42 * portrait + bodyScale * (chuteState ? (chuteCanopy ? 3.45 : 0.92)
      : (inBed ? 0.22 : player.prone ? 0.62 : (player.crouch ? (TP ? 1.18 : 1.24) : (driving ? 1.9 : (shoulder ? (TP ? (tpLongLead ? 1.72 : TP.LOOK_Y) : 1.72) : (meleeFocus ? 1.52 : (TP ? TP.LOOK_Y : (surv ? 2.06 : 1.88))))))));
    let ltx, lty, ltz;
    if (CBZ.CONFIG.CAM_RDR2_ORBIT !== false && !chuteState) {
      // ================= PURE ORBIT (the RDR2 answer) =====================
      // Anchor the look target to the SAME pivot the camera orbits and push it
      // along the mouse's own direction. Then camera→look is V by construction:
      // the view pitch IS cam.pitch (gain exactly 1, no inversion band), and the
      // character's place in the frame cannot move when you pitch — which is the
      // owner's "looking up also changes the angle", deleted rather than tuned.
      //
      // FRAME_TILT is the one thing worth preserving from the old rig: the angle
      // it framed the pivot BELOW the view axis. It is DERIVED, per frame, from
      // whatever constants this tier is actually running, evaluated at that
      // tier's own RESTING pitch — so at rest every tier (relaxed city, ADS,
      // melee, survival, jail) frames EXACTLY as it does today, and only the
      // pitch RESPONSE changes. Tune CITY_TP in city/camera.js and the resting
      // frame still follows; nothing here has to be re-tasted.
      const p0 = (TP && TP.PITCH != null) ? TP.PITCH : DEFAULT_PITCH;
      const s0 = Math.sin(p0), c0 = Math.cos(p0);
      // Solved against camDist, NOT the floor-clamped arm: the arm shortening
      // as you pitch up is the price of not going through the pavement, and it
      // must not also become a framing change — that would smuggle the reframe
      // back in through the vertical. camDist still carries the interior
      // pull-in, so a room DOES get its own tilt; only the sky look is held.
      const dY0 = (lookYFlat + (pitchFollow ? s0 * aimLead * pitchFollow : 0)) - (pivotY + s0 * camDist);
      const dH0 = (pitchFollow ? aimLead * c0 : aimLead) + camDist * c0;
      const tiltRaw = p0 + Math.atan2(dY0, Math.max(0.05, dH0));
      _frameTilt = tiltRaw;             // pitchLimits() spends the rest on the orbit
      // The taper is now a SAFETY NET, not the mechanism: pitchLimits() has
      // already stopped the orbit `tiltRaw` short of the ceiling, so this only
      // catches a frame where the tilt grew under a moving arm. Without either,
      // survival's 0.46 rad resting tilt would carry a full up-pitch past
      // vertical and roll the world over.
      const tilt = rigPitch < 0
        ? Math.min(tiltRaw, Math.max(0, VIEW_UP_MAX + rigPitch))
        : tiltRaw * (1 - workK);
      // view basis: V = the mouse direction; U = the view-plane up, = R × V.
      // (R is the horizontal right vector the side offsets already ride on, so
      // the over-shoulder offset stays pitch-independent for free.)
      const vX = fwdVX * cp, vY = -sp, vZ = fwdVZ * cp;
      const uX = fwdVX * sp, uY = cp, uZ = fwdVZ * sp;
      // rise scales with the camera→look span, so the tilt is a SCREEN angle:
      // it survives the interior pull-in and the sky-look arm clamp unchanged.
      const rise = Math.tan(tilt) * (aimLead + orbitDist);
      ltx = tx + vel.x * lead + rightVX * targetSide + vX * aimLead + uX * rise;
      lty = pivotY + vY * aimLead + uY * rise;
      ltz = tz + vel.z * lead + rightVZ * targetSide + vZ * aimLead + uZ * rise;
    } else {
      // legacy look target (flag off, or under canopy): no tilt is being spent,
      // so hand the whole up-envelope back rather than leaving a stale one.
      _frameTilt = 0;
      const aimLeadH = pitchFollow ? aimLead * Math.cos(rigPitch) : aimLead;
      ltx = tx + vel.x * lead + rightVX * targetSide + fwdVX * aimLeadH;
      ltz = tz + vel.z * lead + rightVZ * targetSide + fwdVZ * aimLeadH;
      lty = lookYFlat + (pitchFollow ? Math.sin(rigPitch) * aimLead * pitchFollow : 0);
    }

    // ---- INTRO: far push-in, then orbit 180 degrees at the final zoom ----
    if (introT > 0) {
      // Cinematic duration is presentation time, not the bounded world clock;
      // a low frame rate must not turn the 3.55s arrival into a 14s lockout.
      introT -= (CBZ.wallDt != null ? CBZ.wallDt : fdt);
      const p = 1 - introT / INTRO;
      const introDist = Math.min(camDist, 7.6);
      const frontPitch = Math.max(cam.pitch, 0.18);
      const frontCp = Math.cos(frontPitch), frontSp = Math.sin(frontPitch);
      if (p < 0.62) {
        const k = p < 0.10 ? 0 : easeInOut((p - 0.10) / 0.52);
        let wx, wy, wz;
        if (introOpts && introOpts.compact) {
          // facing-relative near pull-back (see CBZ.startIntro comment above),
          // clamped inside the room exactly like the front-reveal point below.
          const farDist = introOpts.dist != null ? introOpts.dist : introDist + 1.6;
          introFarPt.set(
            baseX + Math.sin(introYaw0) * frontCp * farDist,
            baseY + frontSp * farDist + 0.85,
            baseZ + Math.cos(introYaw0) * frontCp * farDist
          );
          keepIntroCamInRoom(baseX, baseY, baseZ, introFarPt);
          wx = introFarPt.x; wy = introFarPt.y; wz = introFarPt.z;
        } else {
          wx = player.pos.x - 24; wy = player.pos.y + 34; wz = player.pos.z + 58;
        }
        const frontX = baseX + Math.sin(introYaw0) * frontCp * introDist;
        const frontY = baseY + frontSp * introDist + 0.35;
        const frontZ = baseZ + Math.cos(introYaw0) * frontCp * introDist;
        introPos.set(frontX, frontY, frontZ);
        keepIntroCamInRoom(baseX, baseY, baseZ, introPos);
        camera.position.set(lerp(wx, introPos.x, k), lerp(wy, introPos.y, k), lerp(wz, introPos.z, k));
        look.set(lerp(player.pos.x, ltx, k), lerp(player.pos.y + 1.18, lty, k), lerp(player.pos.z, ltz, k));
      } else {
        const k = easeInOut((p - 0.62) / 0.38);
        const orbitYaw = introYaw0 + Math.PI * k;
        const orbitRightX = Math.cos(orbitYaw), orbitRightZ = -Math.sin(orbitYaw);
        const ocp = Math.cos(frontPitch), osp = Math.sin(frontPitch);
        const oox = Math.sin(orbitYaw) * ocp * introDist;
        const ooy = osp * introDist;
        const ooz = Math.cos(orbitYaw) * ocp * introDist;
        introLook.set(ltx, lty, ltz);
        introPos.set(
          baseX + oox + orbitRightX * camSide,
          baseY + ooy + 0.22 - (shoulder ? 0.34 : (meleeFocus ? 0.16 : 0.06)),
          baseZ + ooz + orbitRightZ * camSide
        );
        keepIntroCamInRoom(baseX, baseY, baseZ, introPos);
        const handoff = easeInOut(Math.max(0, Math.min(1, (k - 0.70) / 0.30)));
        // The arrival ends where the hands say: armed, the orbit pushes all
        // the way into the eyes — fpsmode's eye, at fpsmode's height and
        // pitch — so the hand-over to first person is not a cut; empty-handed
        // (or a scripted keepThirdPerson) it keeps the close orbit.
        const introFP = !(introOpts && introOpts.keepThirdPerson) &&
          (CBZ.handsPick ? CBZ.handsPick() === "fp" : false);
        if (handoff > 0 && introFP) {
          const finalYaw = introYaw0 + Math.PI;
          // the eye is UP-positive, cam.pitch DOWN-positive
          const fpPitch = Math.max(-1.3, Math.min(1.3, -cam.pitch));
          const fcp = Math.cos(fpPitch);
          introEye.set(player.pos.x, player.pos.y + (CBZ.playerEyeHeight ? CBZ.playerEyeHeight() : player.prone ? 0.55 : player.crouch ? 1.18 : 1.65), player.pos.z);
          introAim.set(
            introEye.x - Math.sin(finalYaw) * fcp,
            introEye.y + Math.sin(fpPitch),
            introEye.z - Math.cos(finalYaw) * fcp
          );
          introPos.lerp(introEye, handoff);
          introLook.lerp(introAim, handoff);
        }
        camera.position.copy(introPos);
        look.copy(introLook);
      }
      camera.lookAt(look);
      // keep smoothdamp state synced so the hand-off doesn't jolt
      camV.x.v = camV.y.v = camV.z.v = 0; lookV.x.v = lookV.y.v = lookV.z.v = 0;
      if (introT <= 0) {
        introT = 0;
        cam.yaw = introYaw0 + Math.PI;
        introOpts = null;
        if (CBZ.onIntroComplete) CBZ.onIntroComplete();
      }
      return;
    }

    // SmoothDamp the camera toward the desired position. Prison/survival keep
    // the tight track; the city RDR2 cam runs a lazier settle (DAMP_POS) so the
    // follow breathes — aiming snaps back to a tight 0.07 so guns stay crisp.
    // POSITION smoothTime is UNCHANGED (translation stays floaty); we only swap
    // the integration dt → feel-dt so the floaty follow settles in REAL time
    // instead of the ~25%-speed slow-mo the world-clamped dt produced at 5 FPS.
    // CAM_TP_V2: near-rigid position follow (0.02s) — Fortnite's boom has no
    // positional lag, and the rigidity is ALSO what makes the collision clamp
    // engage/release instantly instead of the old 0.18s drift that read as
    // "the camera zooms in and out on its own" next to every wall.
    // CAM_TP_BREATHE (taste flag, ships dark): 0.07s smoothing gives the rigid
    // V2 boom a slight breath; default stays the decisive 0.02s.
    { const u = TP && !player.driving && !player.dead && !chuteState && !maulCut && !(CBZ.fps && CBZ.fps.active) ? overHeads(dx, dy, dz, baseX, baseZ) : 0;
      over = smoothDamp(over, u, overV, u > over ? 0.16 : 0.5, fdt); if (over > 0.004) { dy += over; lty += over * 0.8; } else over = 0; }
    const breathe = TP && CBZ.CONFIG.CAM_TP_V2 && CBZ.CONFIG.CAM_TP_BREATHE;
    const posS = TP ? (CBZ.CONFIG.CAM_TP_V2 ? (breathe ? 0.07 : 0.02) : (tpPresent ? 0.07 : TP.DAMP_POS)) : 0.085;
    if (maulCut || setDown) {
      camera.position.set(dx, dy, dz);
      look.set(ltx, lty, ltz);
      camV.x.v = camV.y.v = camV.z.v = lookV.x.v = lookV.y.v = lookV.z.v = 0;
    }
    camera.position.x = smoothDamp(camera.position.x, dx, camV.x, posS, fdt);
    camera.position.y = smoothDamp(camera.position.y, dy, camV.y, TP ? (CBZ.CONFIG.CAM_TP_V2 ? (breathe ? 0.075 : 0.025) : (tpPresent ? 0.08 : TP.DAMP_POS * 1.1)) : 0.10, fdt);
    camera.position.z = smoothDamp(camera.position.z, dz, camV.z, posS, fdt);
    // Hard post-damp guard: SmoothDamp moves along a chord and must never park
    // the lens on the far side of an elevator wall, doorway, or ceiling.
    if (!chuteState && pullback(baseX, baseY, baseZ, camera.position, 0.22, 0.0)) {
      camV.x.v = camV.y.v = camV.z.v = 0;
    }
    // the lens is inside your own head: hide the rig rather than open the skull
    {
      const ax = camera.position.x - baseX, ay = camera.position.y - baseY, az = camera.position.z - baseZ;
      const nearOwn = !(CBZ.fps && CBZ.fps.active) && !player.driving && !player.dead &&
        (ax * ax + ay * ay + az * az) < OWN_HEAD_CLEAR * OWN_HEAD_CLEAR;
      const rig = CBZ.playerChar && CBZ.playerChar.group;
      // in first person fpsmode.js owns the rig's visibility — drop any claim,
      // never restore over it (restoring put your own face in the FP lens)
      if (CBZ.fps && CBZ.fps.active) _ownHid = false;
      else if (rig) {
        if (nearOwn) { rig.visible = false; _ownHid = true; }
        else if (_ownHid) { _ownHid = false; rig.visible = true; }
      }
    }

    // The look target carries the view DIRECTION (its target already tracks live
    // yaw via yawView). Under feelCam we additionally TIGHTEN its smoothTime so
    // the aim snaps toward live yaw (crisp rotation) — but only the look target,
    // NOT the position follow, so translation stays floaty. A small residue
    // (LOOK_TIGHTEN, not zero) keeps player-position noise from jittering the
    // view at low FPS. Off → today's lookS settle on world dt exactly.
    let lookS = TP ? (CBZ.CONFIG.CAM_TP_V2 ? 0.02 : (tpPresent ? 0.06 : TP.DAMP_POS * 0.65)) : 0.07;
    if (CBZ.feelCam) lookS *= LOOK_TIGHTEN;
    look.x = smoothDamp(look.x, ltx, lookV.x, lookS, fdt);
    look.y = smoothDamp(look.y, lty, lookV.y, lookS * 1.2, fdt);
    look.z = smoothDamp(look.z, ltz, lookV.z, lookS, fdt);
    camera.lookAt(look); if (chuteState && chuteState.bank) camera.rotateZ(-chuteState.bank * (chuteState.suit ? 0.45 : 0.22));

    // screen shake offset, decaying (applied after positioning). City on-foot
    // TP takes shake at 60% unless actively presenting a weapon — FP never
    // receives CBZ.shake at all, so full-strength TP shake read as a camera
    // that never sits still while just walking around (owner complaint). The
    // decay still runs on the full shakeAmt, so timing is unchanged.
    if (shakeAmt > 0.001) {
      const s = shakeAmt * (TP && !tpPresent ? 0.6 : 1);
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
      if (!chuteState && (worldOccluded || roomK > 0.2)) pullback(baseX, baseY, baseZ, camera.position, 0.18, 0.0);
      shakeAmt *= Math.pow(0.0006, sdt); // fast decay, in REAL time — see sdt
      if (shakeAmt < 0.01) shakeAmt = 0;
    }

    // FOV kick at speed for a sense of pace — wider base + a bigger kick make
    // movement feel quicker without changing the actual move speed.
    // armed-at-rest keeps the default lens + speed kick (Fortnite parity —
    // holding a gun doesn't change the camera); only scoping narrows to FOV_AIM.
    // CAM_TP_V2: the lens is a CONSTANT (60 hip / 50 ADS) — Fortnite never
    // changes FOV with speed, and the ±5° sprint kick was half of the
    // "camera zooms on its own" complaint.
    let targetFov = chuteState ? (chuteState.suit ? 57 + Math.min(20, Math.max(0, (chuteState.speed || 0) - 24) * 0.42) : 66) : TP
      ? (tpADS ? TP.FOV_AIM : (CBZ.CONFIG.CAM_TP_V2 ? TP.FOV : TP.FOV + Math.min(spd / 6, 1) * 5))
      : (shoulder ? 58 + Math.min(spd / 6, 1) * 2.5 : (meleeFocus ? 59 : 61 + Math.min(spd / 6, 1) * 6));
    // CAM_SPRINT_FOV (ships dark — flip to try): the Fortnite-style lens
    // breath — while genuinely sprinting the FOV swells +7° over ~0.4s and
    // eases back on stop. Decoupled from the collision clamp (the coupling was
    // what made the old speed-kick read as "zooms on its own"). Never during ADS.
    if (!chuteState && TP && CBZ.CONFIG.CAM_SPRINT_FOV && !tpADS) {
      const sprintingNow = !!(CBZ.keys && CBZ.keys["shift"]) && spd > 4.2 && !player.crouch;
      sprintFovK += ((sprintingNow ? 1 : 0) - sprintFovK) * (1 - Math.exp(-6 * fdt));
      targetFov += 7 * sprintFovK;
    } else sprintFovK = 0;
    /* A BIG BODY ON A SHORT BOOM WANTS A WIDER LENS, NOT A LONGER ONE.
       city/wildlife_tame.js caps a ridden animal's chase boom at what the
       water's own sighting range can actually carry, so on a megalodon in
       murky water the eye sits closer than the framing law asked for. FOV is
       the lever that buys that framing back for free — it fits more animal in
       the frame without moving the eye one metre deeper into the fog. The
       ride publishes the widened lens it needs (0 in clear water, and 0 when
       it is not driving) and it can only ever OPEN the lens, never close it. */
    const rideF = CBZ.cityRideFov && CBZ.cityRideFov(targetFov);
    if (rideF > 0 && !chuteState && !tpADS) targetFov = Math.max(targetFov, rideF);
    // a LIVE SCOPE overrides the aimed lens with its own magnification while
    // you're holding aim on foot: the factory sniper's real scope (lockon.js,
    // fpsScopeFov — e.g. still engaged after a [V] toggle back to third person)
    // outranks nothing but itself, because it returns null whenever a fitted
    // gunsmith optic (city/gunmods.js + systems/sights.js) owns
    // the weapon — the fitted optic wins its magnification, exactly one is
    // ever non-null (same precedence as fpsmode.js's FP FOV block). This tail
    // honoring only cityScopeFov was the third-person half of the fake-scope
    // bug: overlay up, lens easing back to the 50° ADS chase every frame.
    const scopeF = (CBZ.fpsScopeFov && CBZ.fpsScopeFov()) || (CBZ.cityScopeFov && CBZ.cityScopeFov());
    if (scopeF && !chuteState) targetFov = scopeF;
    // V2: snappier ADS lens punch (~0.12s, Fortnite's targeting transition)
    fov = smoothDamp(fov, targetFov, fovV, TP && CBZ.CONFIG.CAM_TP_V2 ? 0.12 : 0.18, fdt);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  // ---- CBZ.camAudit() — the numbers a gate can pin instead of a screenshot.
  // The three claims this pass makes are all arithmetic, so all three are
  // measurable from live state after any tick:
  //   d(viewPitch)/d(pitch) == 1  — the orbit is PURE. Sweep cam.pitch and the
  //                                 view must track 1:1 (until the last few
  //                                 degrees, where the tilt taper is deliberate).
  //                                 The shipped rig moved the view 0.08 rad for
  //                                 1.0 rad of mouse — and in the wrong sign.
  //   frameTilt                    — the pivot's angle below the view axis. Must
  //                                 be CONSTANT over that same sweep (that IS
  //                                 "pitching no longer reframes") and must equal
  //                                 the legacy value at the tier's resting pitch.
  //   clear >= 0.35                — the boom never goes through the floor, and
  //                                 `arm` (not a clamped dy) is what gave way.
  //   |viewPitch| < 1.45           — the view never reaches π/2 (world roll).
  // Plus the room sense, so "did the doorway actually register" is a number.
  CBZ.camAudit = function () {
    const P = CBZ.player, C = camera.position;
    const lim = pitchLimits();
    const dY = look.y - C.y, dH = Math.hypot(look.x - C.x, look.z - C.z);
    const viewPitch = -Math.atan2(dY, dH);                 // same sign as cam.pitch (down = +)
    const pY = (P ? P.pos.y + height : 0) - C.y;
    const pH = P ? Math.hypot(P.pos.x - C.x, P.pos.z - C.z) : 0;
    const pivotPitch = -Math.atan2(pY, pH);
    return {
      pitch: cam.pitch, pitchMin: lim[0], pitchMax: lim[1], pitchSafety: PITCH_SAFETY,
      viewUpMax: VIEW_UP_MAX, viewPitch: viewPitch, solvedTilt: _frameTilt,
      frameTilt: pivotPitch - viewPitch,
      dist: camDist, arm: _armDist,
      camY: C.y, groundY: P ? P.pos.y : 0, clear: P ? C.y - P.pos.y : 0,
      enclosure: encK, roomCeil: roomCeil, roomSpan: roomSpan, roomBoom: roomBoom(),
      orbit: CBZ.CONFIG.CAM_RDR2_ORBIT !== false,
      roomCam: CBZ.CONFIG.CAM_ROOM_BOOM !== false,
      // CAM_TP_FIXED_ANGLE: the pin, and the split it creates. `aimPitch` is
      // where the GUN points, `rigPitch` is where the BOOM flies. Pinned, the
      // second is constant while the first sweeps — which is the whole claim,
      // as one number a gate can pin instead of a screenshot.
      fixed: fixedK, fixedOn: tpFixedFrame(),
      aimPitch: cam.pitch, rigPitch: _rigPitch,
      aimBandUp: FIX_AIM_UP, aimBandDown: FIX_AIM_DOWN,
      aimDecoupled: CBZ.camAimDecoupled(),
      carRoofK: _carCamAudit.roofK, carCeilY: _carCamAudit.ceilY, carClipped: _carCamAudit.clipped,
    };
  };

  /* ==========================================================================
     WHAT'S IN YOUR HANDS PICKS THE CAMERA — and the switch is one motion.

     The rule itself is systems/fpsmode.js's CBZ.viewForHands() (a firearm, a
     lit torch or binoculars = first person; melee, a grip on a man or empty
     hands = third). This is the half that MOVES: when the gun comes up the
     lens travels from over the shoulder into the head over HANDS_T, eased,
     and only once it is inside does fpsmode take the eye; holstering hands
     the eye back at once and the lens travels out the same way. The body
     hides the moment the lens is within OWN_HEAD_CLEAR of the head and not
     before — you never see the inside of the face — and shows again on the
     way out once the lens has left it.

     HOW IT BLENDS WITHOUT A SECOND RIG. The third-person rig below integrates
     ON camera.position (its smoothDamps read where the lens was last frame),
     so writing the blend straight over it would feed the blend back into the
     rig. The rig's own pose is parked before the blend is laid on and put
     back before the rig runs again, so the rig never sees it.

     NO THRASH. The answer has to hold for HANDS_SETTLE before the lens
     starts to move, so spinning the wheel past an empty slot does nothing,
     and the motion is a single 0..1 value that can turn round mid-flight.
     Gun to gun is first person to first person: nothing moves.

     Another camera's turn (car, aircraft, mount, swim, cinematic, intro,
     death, spectator) is `null`: hands off, and on the way back the view
     lands where the rule says without a fly-in (you step out of a car with
     a gun and you are behind its sights).
     ========================================================================== */
  const HANDS_T = 0.26;        // s: the push in / pull out, about a draw
  const HANDS_SETTLE = 0.08;   // s the answer must hold before the lens moves
  const FP_HIP_FOV = 75;       // fpsmode's first-person hip lens
  const hb = {
    k: 0, target: null, pend: null, pendT: 0, owned: true,
    applied: false, hid: false, fovOut: FP_HIP_FOV, pUp: 0,
    rigPos: new THREE.Vector3(), rigQ: new THREE.Quaternion(),
    eye: new THREE.Vector3(), aim: new THREE.Vector3(), q: new THREE.Quaternion(),
    m: new THREE.Matrix4(), up: new THREE.Vector3(0, 1, 0),
  };
  function fpOn() { return !!(CBZ.fps && CBZ.fps.active); }
  // code set the view directly (CBZ.setFPS): no motion, just be there
  CBZ.camHandsSnap = function () {
    hb.k = fpOn() ? 1 : 0;
    hb.target = fpOn() ? "fp" : "tp";
    hb.pend = null; hb.pendT = 0;
    handsUnhide();
  };
  function handsUnhide() {
    if (!hb.hid) return;
    hb.hid = false;
    const rig = CBZ.playerChar && CBZ.playerChar.group;
    if (rig && !fpOn() && !_ownHid) rig.visible = true;   // (unless the boom is in the head)
  }
  function handsEye(out) {
    const P = player;
    const carEye = CBZ.moves && CBZ.moves.eyeY ? CBZ.moves.eyeY(P) : null;
    const eyeH = CBZ.playerEyeHeight ? CBZ.playerEyeHeight() : P.prone ? 0.55 : P.crouch ? 1.18 : 1.65;     // fpsmode's own eye
    return out.set(P.pos.x, carEye != null ? carEye : P.pos.y + eyeH, P.pos.z);
  }
  // A connected swipe can end without a sustained seize. Show that impact
  // briefly too. Never change viewHold (the player's requested view).
  let maulTime = 0, maulCut = false, mauling = false, wentLast = 0;
  CBZ.cameraMaulHit = function () { maulTime = 0.65; };
  function handsDrive(dt) {
    const attacked = CBZ.game?.mode === "city" && CBZ.game.state === "playing" &&
      (maulTime > 0 || CBZ.predatorSeized?.(player, true));
    // An early attack ends the spawn fly-in on the usual handoff. Leave
    // the death, scripted and vehicle cameras to their own controllers.
    if (attacked && introT > 0 && !player.dead && !player.driving) {
      introT = 0;
      introOpts = null;
      CBZ.onIntroComplete?.();
    }
    const want = CBZ.viewForHands ? CBZ.viewForHands() : null;
    const show = want !== null && attacked;
    maulTime = want === null ? 0 : Math.max(0, maulTime - dt);
    maulCut = show && (!mauling || fpOn() || hb.k > 0);
    mauling = show;
    if (show) {
      if (fpOn()) CBZ.fpsApplyView(false);
      hb.owned = true;
      CBZ.camHandsSnap();
      hb.pUp = 0;
      if (maulCut && CBZ.playerChar?.group) CBZ.playerChar.group.visible = true;
      return;
    }
    if (want === null) {
      // somebody else's lens: keep the motion parked on whatever is live
      hb.owned = false;
      hb.k = fpOn() ? 1 : 0; hb.target = null; hb.pend = null; hb.pendT = 0;
      handsUnhide();
      return;
    }
    if (!hb.owned || hb.target === null) {
      // handed back (or first frame): land on the answer, no fly-in
      hb.owned = true;
      hb.target = want; hb.pend = null; hb.pendT = 0;
      if (CBZ.fpsApplyView) CBZ.fpsApplyView(want === "fp");
      hb.k = want === "fp" ? 1 : 0;
      return;
    }
    if (want !== hb.target) {
      if (hb.pend !== want) { hb.pend = want; hb.pendT = 0; }
      hb.pendT += dt;
      if (hb.pendT >= HANDS_SETTLE) {
        hb.target = want; hb.pend = null; hb.pendT = 0;
        // the eye leaves at once — the third-person body takes the gun to
        // its holster while the lens backs out of the head
        if (want === "tp" && fpOn()) leaveEye();
        else if (want === "fp") { hb.pUp = 0; if (hb.k <= 0) hb.fovOut = FP_HIP_FOV; }
      }
    } else { hb.pend = null; hb.pendT = 0; }
    if (hb.target === "fp") {
      if (!fpOn()) {
        hb.k = Math.min(1, hb.k + dt / HANDS_T);
        if (hb.k >= 1 && CBZ.fpsApplyView) CBZ.fpsApplyView(true);
      } else hb.k = 1;
    } else {
      // (code may have dropped the eye in between: only a live eye is left)
      if (fpOn()) leaveEye();
      hb.k = Math.max(0, hb.k - dt / HANDS_T);
    }
  }
  // out of the head: the orbit's pitch range is narrower than the eye's, so
  // the part of the look it cannot hold (pUp) is kept on the lens and let go
  // of as the lens backs out — no snap on a steep look up or down
  function leaveEye() {
    hb.fovOut = camera.fov;
    const fp0 = CBZ.fps ? CBZ.fps.fp : 0;
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(false);
    hb.pUp = fp0 + (cam.pitch || 0);
  }
  function handsBlend() {
    if (fpOn() || hb.k <= 0 || !hb.owned || player.dead || player.driving) { handsUnhide(); return; }
    const k = hb.k, s = k * k * (3 - 2 * k);
    hb.rigPos.copy(camera.position); hb.rigQ.copy(camera.quaternion); hb.applied = true;
    const eye = handsEye(hb.eye);
    // the eye looks where the orbit aims: cam.pitch is DOWN-positive, the
    // eye's pitch UP-positive (see `const cam` above)
    const p = Math.max(-1.3, Math.min(1.3, -(cam.pitch || 0) + hb.pUp * s)), cp = Math.cos(p);
    hb.aim.set(eye.x - Math.sin(cam.yaw) * cp, eye.y + Math.sin(p), eye.z - Math.cos(cam.yaw) * cp);
    hb.q.setFromRotationMatrix(hb.m.lookAt(eye, hb.aim, hb.up));
    camera.position.lerp(eye, s);
    camera.quaternion.slerp(hb.q, s);
    const f = fov + (hb.fovOut - fov) * s;
    if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
    // the lens is in the head: no body around it
    const rig = CBZ.playerChar && CBZ.playerChar.group;
    if (rig) {
      const near = camera.position.distanceToSquared(eye) < OWN_HEAD_CLEAR * OWN_HEAD_CLEAR;
      if (near) { rig.visible = false; hb.hid = true; }
      else handsUnhide();
    }
  }
  function handsFrame(dt) {
    // give the rig back its own pose before it integrates from it
    if (hb.applied) {
      hb.applied = false;
      if (!fpOn()) { camera.position.copy(hb.rigPos); camera.quaternion.copy(hb.rigQ); }
    }
    const wdt = Math.max(0, Math.min(0.1, CBZ.wallDt != null ? CBZ.wallDt : (dt || 0.016)));
    handsDrive(wdt);
    updateCamera(dt);
    handsBlend();
  }
  CBZ.camHandsAudit = function () {
    return { k: hb.k, target: hb.target, pending: hb.pend, owned: hb.owned, hid: hb.hid,
      fp: fpOn(), want: CBZ.viewForHands ? CBZ.viewForHands() : null };
  };

  CBZ.updateCamera = updateCamera;
  CBZ.onAlways(50, handsFrame);

  camera.position.set(CBZ.SPAWN.x, 3.0, CBZ.SPAWN.z + 7);
  camera.lookAt(CBZ.SPAWN.x, 1.0, CBZ.SPAWN.z);
})();
