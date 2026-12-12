/* ============================================================
   src/world/water_underwater.js — BEING IN THE WATER, not on it.

   The engine had NO underwater state at all: camera.js has never known the
   player is swimming, and nothing anywhere changed when your eyes went below
   the surface. Combined with a sea you could only ever see from above, a
   swimming character read as someone standing inside a blue plane.

   This module is a read-only observer of the camera. Every frame it asks the
   ONE water oracle (CBZ.citySeaHeightAt / CBZ.cityWaterAt — the same functions
   the swimmer and the boats use, so the transition happens at the crest you
   can actually see) whether the eye is below the surface, and if so it dresses
   the whole experience. There is no post-processing stack in this engine (a
   forward WebGL1 r128 renderer, no depth pass), so every effect below is
   chosen to be affordable WITHOUT one:

   1. THE WATER COLUMN'S COLOUR, through THREE.Fog. (REBUILT 2026-08-03 — see
      "THE COLOUR OF WATER" below.) The old model was pure Beer-Lambert
      extinction of one fixed surface light by the EYE's depth, and it had two
      faults the owner's reference photographs make obvious. First, it knew
      nothing about the water COLUMN: a metre under the surface over white sand
      and a metre under the surface over a 60 m abyss came out the same colour,
      when in life they are turquoise and near-black respectively. Second, its
      murk term made SHALLOW water the murkiest ("shallow coastal water carries
      more suspended sand"), so the one place you are supposed to see furthest
      was the one place the fog closed in. Both are inverted now: the colour is
      a ramp over the LOCAL SEABED DEPTH blended with the eye's own depth, and
      visibility runs long in the shallows and short in the deep. Beer-Lambert
      survives as a gentle spectral trim on top, because "red dies first" is
      still what makes 4 m of water look like water.
      WHY LINEAR THREE.Fog AND NOT THREE.FogExp2: exponential falloff would be
      the better curve, but the save/restore machinery below is expressed in
      near/far — core/quality.js's tier change and city/mode.js's per-frame
      `scene.fog.near/far` write are BOTH adopted through those two fields
      while we are submerged, and that adoption is what makes surfacing restore
      the CURRENT view distance instead of a stale one. Swapping to FogExp2
      would silently break both. We get the exponential *colour* (which is the
      part you see) and keep the linear *range* (which is the part the rest of
      the engine talks to us in).

   2. CAUSTICS on the underside of the surface. The industry-standard cheap
      fake: one tileable caustic texture sampled TWICE at different scale,
      rotation and drift speed and multiplied, which turns a periodic pattern
      into a non-repeating one. It is applied as a single additive
      camera-following plane 6cm under the waterline — i.e. the dancing light
      you actually see on the ceiling of the water when you look up, which
      complements the Snell's-window underside branch world/waterfx.js already
      renders. (The old note here said seabed caustics were deferred "because
      the deep sea has no floor geometry to receive them". There is a floor
      now — see THE FLOOR LAW — but the caustic ceiling still only paints the
      surface: light that has travelled 20 m of water no longer dances.)

   3. GOD RAYS as one merged mesh of light shafts (REBUILT 2026-10-31). True
      volumetrics are far out of budget. The first cut was seven upright
      MeshBasic quads with a canvas gradient: from a few metres under it read
      as exactly that, a glowing rectangle standing on the sand with a ruler
      edge where it met the surface. Now 12-32 shafts (by quality tier) are
      ribbons in ONE geometry and ONE draw call, placed and shaped entirely in
      the vertex shader: rooted on the surface at world spots that torus-wrap
      around the swimmer (parallax), slanted down the REFRACTED sun direction
      (Snell, n = 1.333, so a low sun gives raking shafts and a high one
      vertical ones), each turned about its own axis to face the eye, widening
      as it goes down. The fragment feathers both sides, fades the root in so
      it never draws a line along the surface, decays down the shaft, flickers
      on its own slow beat (the swell focusing and losing the light), and
      fades out near the lens, edge-on, and into the fog. They fade with
      depth and daylight and vanish below ~30 m.

   4. THE WATERLINE. A true per-pixel half-in-half-out split needs a depth
      pass. The affordable version: project a point on the live surface a few
      metres ahead through the live camera, read its NDC y, and place the tint
      and a thin bright meniscus band at exactly that screen row. Straddling
      the surface therefore gives you a clear top half, a bright band, and the
      murk below — and when you are fully under, the line projects off-screen
      and the tint covers everything with no special case.

   5. AUDIO. systems/audio.js has no global lowpass bus and we may not edit it
      — but it already builds a far-field muffle bus (820Hz lowpass + slap
      delay) for any sfx call whose `opts.dist` exceeds 60. So we WRAP CBZ.sfx
      and, while the head is under, hand every diegetic sound a distance past
      that trip point plus a volume trim. That is a genuine lowpass over the
      whole mix with zero new audio infrastructure — reusing a shared
      capability instead of adding a parallel one.
      (2026-10-20: audio.js now has that bus, CBZ.audioUnderwater, a lowpass
      over the whole mix including the loops; the wrap stays for the
      distance-trip slap. The flood's own roar is CBZ.torrentVoice.)

   6. THE CAMERA. Registered at order 50.5, i.e. AFTER systems/camera.js's one
      and only writer (onAlways(50)), so we always see its final result and can
      never be clobbered mid-frame. Water refracts, which magnifies: the lens
      pinches a few degrees under, and a slow sway drifts the eye. The FOV
      write YIELDS to the scope precedence rule (fpsScopeFov > cityScopeFov >
      everything) — a scope-blind FOV writer is exactly what re-creates the
      known "fake scope" bug.

   7. BREATH. city/swim.js owns the air model and publishes it through
      CBZ.citySwimState(). All the HUD does here is
      the eyes closing (systems/eyes.js) as the tank empties — no
      floating card, no toast, per the HUD doctrine (the killfeed owns the one
      sanctioned popup). A proper slim breath meter belongs next to the
      stamina sliver in city/hud.js, which this file does not own.

   WHY A DOM OVERLAY AND NOT A SCREEN QUAD: a mesh parented to the camera would
   also be rendered into the planar-mirror target and every CCTV feed. A fixed
   div over the canvas costs nothing, cannot leak into another render pass, and
   composites in exactly the right place. The in-WORLD meshes above sit on
   render layer 2 for the same reason — the mirror and CCTV cameras keep the
   default layer mask, so they never see the caustics or the shafts.

   FOG RESTORATION: the original THREE.Fog object is swapped back out on
   surfacing, so core/quality.js's per-tier fog range and core/daynight.js's
   per-frame fog colour keep owning the above-water look. If a quality change
   lands WHILE submerged, quality.js writes the new range onto our stand-in
   fog; we notice the foreign write (it never matches what we last wrote) and
   adopt it, so surfacing restores the CURRENT tier's range, not a stale one.

   FLAGS (declared here, all default ON, each a one-line revert):
     WATER_UNDERWATER — the whole submerged state (declared in water_spec.js).
     WATER_CAUSTICS   — the caustic ceiling plane.
     WATER_GODRAYS    — the in-world shafts (OFF falls back to the old CSS rays).
     WATER_MUFFLE     — the CBZ.sfx muffle wrap.
     WATER_CAM_UW     — the underwater lens pinch + sway.
     WATER_BREATH_HUD — the low-air vignette.
     WATER_UW_SKY_SEAM — repaint core/sky.js's dome with the SUBMERGED fog
                       colour, so a hole in the geometry falls back to water
                       instead of sky. See the seam-law note by exitFog().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.WATER_UNDERWATER == null) CFG.WATER_UNDERWATER = true;
  // WATER_CAUSTICS — the additive caustic ceiling under the surface.
  // Flip false (or ?cfg_WATER_CAUSTICS=0) and no caustic mesh is ever built.
  if (CFG.WATER_CAUSTICS == null) CFG.WATER_CAUSTICS = true;
  // WATER_GODRAYS — in-world light shafts with real parallax.
  // OFF (?cfg_WATER_GODRAYS=0) → the previous CSS drifting-ray gradient.
  if (CFG.WATER_GODRAYS == null) CFG.WATER_GODRAYS = true;
  // WATER_MUFFLE — route every diegetic sfx through audio.js's existing
  // far-field 820Hz lowpass bus while the head is under.
  // OFF (?cfg_WATER_MUFFLE=0) → sound is dry and unchanged underwater.
  if (CFG.WATER_MUFFLE == null) CFG.WATER_MUFFLE = true;
  // WATER_CAM_UW — refraction lens pinch + slow eye sway while submerged.
  // OFF (?cfg_WATER_CAM_UW=0) → camera.js's result is left completely alone.
  if (CFG.WATER_CAM_UW == null) CFG.WATER_CAM_UW = true;
  // WATER_BREATH_HUD — the low-air edge vignette (reads city/swim.js's meter).
  // OFF (?cfg_WATER_BREATH_HUD=0) → no visual air warning at all.
  if (CFG.WATER_BREATH_HUD == null) CFG.WATER_BREATH_HUD = true;
  // WATER_UW_SKY_SEAM — repaint core/sky.js's dome with the SUBMERGED fog
  // colour, so the background behind a hole in the geometry is water and not
  // sky. See "THE SEAM LAW IS ALSO A SUBMERGED LAW" below.
  // OFF (?cfg_WATER_UW_SKY_SEAM=0) → the exact prior look, white line and all.
  if (CFG.WATER_UW_SKY_SEAM == null) CFG.WATER_UW_SKY_SEAM = true;

  function off() {
    return CFG.WATER_UNDERWATER === false || CFG.WATER_V2 === false;
  }

  /* ============================================================
     THE COLOUR OF WATER — anchors read off the owner's reference photographs.

     ref 3 — SHALLOW (a diver kneeling on white sand, maybe 5 m down). The
       bottom is a bright near-white shell floor, the water above it is a LIGHT
       cyan-turquoise, brightest toward the surface, and the visibility is long:
       thirty metres away the sand is still readable, just hazed toward blue.
       Sampled: near water 0x7EC7D6, mid distance 0x4E8FAE, the top of frame
       0x86B3C6, the sand itself 0xD9D4C2.
     ref 4 — MID-DEPTH (a freediver and a shark, no bottom in frame). One
       continuous gradient: a pale glow where the surface is, saturating down
       through 0x3F8BAD into 0x1A5580 and 0x123F5E at the bottom of frame. No
       floor, but the column itself is depth-graded, and that grading is the
       only depth cue in the picture.
     ref 5 — DEEP (open blue water). Rich, dark, desaturating navy — 0x0A2A5E
       in the body, 0x04143A in the corners — under a BRIGHT rippling ceiling
       around 0x2F79C4 with near-white highlights where the sun comes through.
       Everything loses contrast with distance rather than getting foggier.

     So the ramp below is the picture set, in order. `k` — how deep is this
     water — is driven mostly by the LOCAL SEABED DEPTH (which is what makes a
     shallow bay light and an offshore trench dark at the same eye depth) and
     partly by the eye's own depth under the surface.
  ============================================================ */
  const RAMP = [
    // SHALLOW STOPS RE-READ off ref 3 (2026-08-03, second pass). The first
    // pass sampled the photo's NEAR water, which is pale because the sand
    // behind it dominates — so the medium came out a desaturated grey-cyan and
    // composed with the bed into exactly the washed sheet the owner rejected.
    // What the medium must actually be is the colour the sand HAZES INTO: ref
    // 3's far bottom (~30 m out) reads 0x93B5A8 and its mid water 0x2E6A94,
    // both clearly GREEN-leaning teal, not blue-grey. So both shallow stops
    // move to G >= B turquoise and gain ~40% saturation. Stops 2-5 (mid and
    // deep, sampled from k >= 0.4) are untouched — the deep is approved.
    { r: 0.435, g: 0.808, b: 0.788 },   // 0x6FCEC9 — ref 3, shallow over sand
    { r: 0.180, g: 0.576, b: 0.659 },   // 0x2E93A8 — ref 3, hazing out
    { r: 0.247, g: 0.545, b: 0.678 },   // 0x3F8BAD — ref 4, upper column
    { r: 0.102, g: 0.333, b: 0.502 },   // 0x1A5580 — ref 4, body
    { r: 0.039, g: 0.165, b: 0.369 },   // 0x0A2A5E — ref 5, deep body
    { r: 0.016, g: 0.078, b: 0.227 },   // 0x04143A — ref 5, the dark corners
  ];
  // The bright ceiling toward the sun, seen from below (ref 5's surface).
  // DELIBERATELY A SATURATED BLUE, not the pale cyan-white of the ripple
  // highlights: those highlights are a few percent of ref 5's ceiling, and
  // mixing a near-white into a navy medium turns the whole frame slate grey —
  // measured, on the first pass of this file, as a #29456e wash where the
  // reference is #2F79C4 over #0A2A5E.
  const SURFACE_GLOW = { r: 0.306, g: 0.604, b: 0.878 };   // 0x4E9AE0
  // An inland lake is a different liquid: green, and genuinely murkier.
  const LAKE_LIGHT = { r: 0.306, g: 0.561, b: 0.416 };     // 0x4E8F6A
  const MURK_LAKE = 2.15;      // an inland body is this much murkier than open sea

  // Depth (metres below the surface) at which the eye's own descent has taken
  // the colour as far as it goes. BLACKOUT normalises the EYE for the glow and
  // ray fades; DIVE_DARK is the shorter scale the COLOUR ramp uses — see the
  // note on medium() for why they are two numbers and not one.
  const BLACKOUT = 26;
  const DIVE_DARK = 16;
  // Where the SEABED-depth half of `k` runs from and to. 2 m of water is a
  // sandbar; 18 m is already open blue.
  //
  // BASIN_DARK WAS 40, and that is not what the reference photographs say.
  // The shark refs are shot over 15-25 m of water and that water is ALREADY a
  // saturated blue, while smoothstep(2, 40) called 17 m "a third of the way to
  // open ocean" and handed it a Bahamas turquoise. Measured on the island at
  // 3.4 m over a 17.5 m column, the old window produced a #327ea5 medium that
  // renders (through ACES and the sRGB encode, which lift a linear fog colour
  // a very long way) as a (148,205,215) pale sheet — the exact frame the owner
  // rejected.
  //
  // NEITHER APPROVED ANCHOR MOVES. Both worlds' deep frames are shot over a
  // 62 m column and the city's own shallow preset is 95 m offshore over its
  // 62 m cap, so every frame this ramp was tuned on sits at basin = 1 under
  // both windows. What changes is genuinely near-shore water — under 18 m —
  // which gets bluer sooner, which is what the photographs show.
  const BASIN_LIGHT = 2, BASIN_DARK = 18;
  /* ============================================================
     HOW FAR YOU CAN SEE — Duntley, not a ramp. (2026-08-29.)

     THE COMPLAINT. Owner: "when my shark dives and goes underwater, it's
     seeing other sharks and fish distance is small af ... I feel like oh wow a
     shark is at sea level and then I dive and I can't see the shark any more
     when it's decently close."

     THE BUG IS ONE CONFUSION: THIS FILE MADE DEEP WATER MURKY. `farK` used to
     be driven by `k`, the COLOUR grade — and `k` is 72% the eye's own depth
     (see medium()). So swimming down did not merely darken the picture, it
     shortened the sighting range from 40 m to 16 m, as though the water
     thickened as you descended. It does not. It is the same water. What
     changes with depth is the LIGHT, not the CLARITY, and this file already
     models the light three separate ways (the RAMP, driveLight, the day
     factor). Grading the range off the same number counted it a fourth time
     and turned every dive into a fog bank.

     WHAT ACTUALLY SETS A SIGHTING RANGE. You do not detect an animal by its
     brightness, you detect it by its CONTRAST against the water directly
     behind it, and Duntley (1963, "Light in the Sea", JOSA 53:214) gives the
     law that contrast obeys along a path of sight:

         C(r) = C0 * exp( -( c - K * u ) * r )

       c  the BEAM attenuation coefficient of the water (absorption plus
          scattering) — the rate at which the animal's own radiance difference
          is stripped out of the beam. THIS is the clarity of the water, and it
          is a property of the WATER, not of how deep you are in it.
       K  the DIFFUSE attenuation coefficient of the ambient field — the rate
          at which daylight dies with depth.
       u  the upward component of the unit line of sight: +1 straight up, 0
          level, -1 straight down.

     The K*u term is the whole answer to the owner's sentence. Looking UP, the
     water behind the animal is shallower than the water at your own eye, so
     the background it is silhouetted against is BRIGHTER than the background
     your eye is adapted to, and the contrast GROWS with every metre of that
     difference. Looking DOWN, the background is darker than your reference and
     the animal washes into the abyss. A shark at the surface seen from 20 m
     down is the single most visible thing in the ocean; the old model made it
     the least.

     Detection at threshold contrast eps gives the sighting range:

         R(u) = ln( |C0(u)| / eps ) / ( c - K*u )

     and |C0| is ITSELF a function of direction, because a body seen from below
     is a silhouette whatever colour its belly is while a body seen from above
     is genuinely camouflaged. R(0) is written into fog.far here; the shape of
     R around it goes to the shader as two coefficients through
     CBZ.setFogAniso (core/renderer.js), which scales the PATH LENGTH per
     fragment — algebraically the same thing as scaling the range, and the only
     way one scalar THREE.Fog can be anisotropic at all. See sightRange().

     WHY THE DEEP IS NOT MURKY AND THE SHALLOWS ARE NOT CLEAR. The clearest
     water on earth is open oligotrophic ocean; a sand flat is clear because it
     is a sand flat, not because it is shallow. The one thing that genuinely
     dirties water in this world is (a) being an inland lake and (b) being in
     the surf, where breaking waves hold sand in suspension. So `c` is set by
     those two and by nothing else, and the abyss is the clearest water in the
     game — which is what ref 5, an open-blue-water photograph you can see
     thirty metres through, actually shows.
  ============================================================ */
  /* THE CONTRAST THRESHOLD, eps. Blackwell's 90,000-observation study (1946,
     JOSA 36:624), refitted by Crumey (2014, MNRAS 442:2600), puts the large-
     target photopic asymptote at C = 2.72e-3 for 50% forced-choice detection,
     and x2.4 for what Blackwell called "common-sense seeing" — call it 0.0065.
     The number used here is 0.0082, because that is the one that reproduces
     the EMPIRICALLY VALIDATED sighting range: Zaneveld & Pegau (2003, Opt.
     Express 11:2997) found "visibility is equal to 4.8 divided by the photopic
     beam attenuation coefficient ... accurate with an average error of less
     than 10% in a wide variety of coastal and inland waters", and
     ln(1/0.0082) = 4.80. Duntley's own bracket is 4/c to 5/c.
     NOT 0.02. That is the Koschmieder atmospheric convention (3.9/c) and it is
     also the right value for a SMALL target — Duntley's own observer
     calibration measures ~0.02 at 5 arcmin. A 3 m shark at 40 m subtends 258
     arcmin. It is a large target, and the large-target threshold applies. */
  const EPS_DAY = 0.0082;
  // ...and in the dark, from the same Crumey fit's scotopic branch:
  //   C = 7.633e-3 * L^-0.25 - 7.174e-3    (L = adaptation luminance, cd/m^2)
  // valid below the Weber knee at L = 0.354 cd/m^2, then the same x2.4 for
  // seeing rather than guessing. Capped, because a pitch-dark sea should be
  // short-sighted, not blind.
  const EPS_KNEE = 0.354, EPS_SCOTO_A = 7.633e-3, EPS_SCOTO_B = 7.174e-3;
  const EPS_SEE = 2.4, EPS_MAX = 0.45;
  /* NO SHARK BONUS, and that is a measurement, not an oversight. A tapetum
     lucidum buys a shark roughly a log unit of sensitivity — but the contrast
     thresholds actually measured on sharks are 1.3%, 1.6% and 2.9% (Ryan et
     al. 2016 J Exp Biol 219:3971; 2017 J Comp Physiol A 203:197), i.e. two to
     four times WORSE than the human large-target figure above. The two effects
     very nearly cancel, and the player is looking at a screen with human eyes
     anyway. */

  /* THE INHERENT CONTRAST OF A BODY, BY DIRECTION — and this is the half of
     the asymmetry that is NOT about the water.

     A body seen FROM BELOW is a silhouette against downwelling light, and it
     is a silhouette no matter what colour its belly is: Johnsen (2002, Proc R
     Soc B 269:243) computes the reflectance an animal would need to disappear
     when viewed from below and gets 1e8 to 1e16 — physically impossible.
     Confirmed on the animal in question (Ryan et al. 2024, Curr Biol 34:5789):
     "any object, even if its ventral surface is white due to countershading,
     will appear as a dark silhouette when viewed from below." So C0 = 1.0
     looking up, and countershading buys the shark NOTHING there.

     Horizontally a pale flank buys about 20% (sighting distance 80% of a black
     target's). From ABOVE, against the upwelling gloom, countershading finally
     works properly and a dark dorsal surface is worth roughly C0 = 0.2.

     An EARLIER DRAFT OF THIS FILE HAD THIS BACKWARDS — it argued that
     countershading is evolved to cancel the up/down asymmetry, so C0 could be
     left flat. It does not: it cancels the DOWNWARD half and cannot touch the
     upward half. Getting it right roughly doubles the total asymmetry, from
     1.5x to about 3x, which is why "the one that gets you is the one from
     below" is a real sentence and not a saying. */
  const C0_UP = 1.00, C0_LEVEL = 0.80, C0_DOWN = 0.20;

  /* THE WATER TYPES. c (beam attenuation) and Kd (diffuse attenuation), m^-1,
     at ~490 nm — the band that survives furthest in sea water and therefore
     the one that sets the range. Kd values are Jerlov's, as retabulated with
     ranges by Aas, Hojerslev, Hokedal & Sorensen (2013, Oceanologia 55:471).

       SEA   Jerlov oceanic IB (Kd 0.031-0.048): the clear tropical water every
             reference photograph in this file was shot in. 4.8/c = 38 m, which
             is what a diver means by "a really good day".
       SURF  the breaking zone, milky with its own sand — Jerlov coastal 5-9,
             where visibility is measured in single metres, not tens.
       LAKE  an inland body. These two numbers are almost exactly two MEASURED
             lakes: Tyler's Lake Pend Oreille (alpha 0.40-0.46, K 0.178-0.22 at
             480 nm) and Duntley's Diamond Island (alpha 0.585, K 0.350
             photopic, 14 determinations each).
     Kd/c lands in 0.30-0.45 for all three, which is where every certified
     measured pair sits. */
  const C_SEA = 0.127, KD_SEA = 0.042;    // Jerlov IB   — level ~36 m
  const C_SURF = 1.60, KD_SURF = 0.600;   // true surf   — level ~2.9 m
  const C_LAKE = 0.55, KD_LAKE = 0.220;   // inland lake — level ~8.3 m
  /* ============================================================
     THE CLARITY GAIN — the one number in this block that is a GAME DECISION
     and says so. (2026-08-30.)

     Owner, after the Duntley rework above shipped: "when I'm underwater I want
     to be able to see way fucking farther straight ahead, rn I see like 5 feet
     ahead of me."

     MEASURED FIRST, because the last wave's whole point was that guessing is
     how this file got a 16 m fog bank. In the shark sim, offshore, at noon,
     the model above solves 33.4 m level / 52.3 m up / 17.5 m down, and that is
     the number he is calling five feet. It is not a bug: 33 m IS Jerlov IB, it
     IS "a really good day" on a reef, and the physics is right. It is simply
     not the picture this game wants — a shark is a thing that crosses a
     hundred metres of open water at speed, and a sighting range of a third of
     that means the sea in front of you is always a wall you are about to hit.

     So rather than quietly bending c, Kd, eps or the ramp — which is exactly
     how the four separate depth terms this file just untangled got tangled in
     the first place — the concession is ONE named multiplier on the CLARITY of
     the medium, applied to c and Kd together. Together, because:
       • dividing both leaves Kd/c untouched, and Kd/c is the entire shape of
         the up/down asymmetry (see sightRange) — so the "the one that gets you
         is the one from below" grammar survives the change exactly;
       • dividing Kd alone would also brighten the deep, and the RAMP already
         owns how dark deep water looks;
       • dividing the solved range instead of the coefficients would leave the
         shader's per-fragment path length disagreeing with the JS model, which
         is the one thing tools/shark-sight-check.mjs exists to catch.

     It is honestly a gain on the WATER, not on the eye: the sea in this game
     is clearer than the sea outside it. At 3.0 the clear-sea numbers become
     100 m level, 157 m up, 52 m down — which is the top of the physically
     observed range for real ocean (the Weddell Sea Secchi record is ~80 m) and
     the picture the owner asked for.

     THE SURF AND THE LAKE GET A SMALLER GAIN ON PURPOSE. Those two exist to
     say "you cannot see in here" — the wash is milk and a lake is soup — and
     handing them a 3x would delete the only two places in the game where the
     water itself is an obstacle. They get enough to stop being blindfolds
     (2.9 -> 5.3 m in the wash, 8.3 -> 14 m in a lake) and no more.

     No flag: GAIN_SEA = 1 is the pure Jerlov build to the metre. */
  const GAIN_SEA = 3.0, GAIN_SURF = 1.8, GAIN_LAKE = 1.7;
  /* The surf band, by the seabed depth under the eye, and it is DELIBERATELY
     NARROW. Shallow is not the same as turbid — a Bahamas sand flat in 5 m of
     water is the clearest thing in this game, and ref 3 reads its bottom
     thirty metres out. Only the actual wash, where waves are breaking and
     holding sand up, is milk. Past 3 m of water this term is zero. */
  const SURF_STIR = 0.6, SURF_CLEAR = 3.0;
  // Surface illuminance, lux, for the ambient-luminance term. Sun at 65 deg is
  // 107,600 lx and at 16.8 deg is 21,500 lx (BuShips Natural Illumination
  // Charts, via Preisendorfer, Hydrologic Optics I sec 1.9); a full moon is
  // about 0.27 lx. CBZ.dayness is a 0..1 cosmetic curve, so it is shaped by an
  // exponent to span that six-decade range instead of a linear sixth of noon.
  const E_NOON = 110000, E_NIGHT = 0.3, E_SHAPE = 2.2;
  // Preisendorfer's measured rule for optically deep water: about 50x more
  // illuminance reaches a horizontal plane from above than from below, so the
  // irradiance reflectance R_inf is 0.02. Nadir luminance = 0.02 * E / pi.
  const R_INF = 0.02;
  // Beer-Lambert extinction per metre of EYE depth, R/G/B. Much gentler than
  // the old (0.45, 0.09, 0.045) because the ramp above already carries the
  // hue; this is only the trim that keeps red dying first.
  // (EXT_R eased 0.075 -> 0.062 on the shallow pass: at 4 m the old value had
  // already taken a quarter of the red out of the medium, and a medium with a
  // 2.7:1 green-to-red ratio turns warm sand grey no matter how warm it is.
  // At the deep eye depths this moves the red channel by under 1/255.)
  const EXT_R = 0.062, EXT_G = 0.028, EXT_B = 0.013;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smoothstep(e0, e1, x) {
    const t = clamp01((x - e0) / (e1 - e0 || 1));
    return t * t * (3 - 2 * t);
  }

  const _fogC = new THREE.Color();
  const _eye = new THREE.Vector3();
  const _wsa = { y: 0, depth: 0, vx: 0, vz: 0, wet: 0 };
  const _probe = new THREE.Vector3();

  let overlay = null, rays = null, meniscus = null;
  let myFog = null, savedFog = null;
  let lastNear = -1, lastFar = -1;      // what WE last wrote (foreign-write probe)
  let savedNear = 0, savedFar = 0;
  let submerged = false, shown = 0;
  let muffle = 0;                        // 0..1 eased muffle amount
  let lastBg = "", lastLine = -99;
  let kDepth = 0;      // 0..1 "how deep is this water" — the one grading number
  let glow = 0;        // 0..1 how much of the bright surface ceiling is in view

  /* ============================================================
     THE FLOOD IS NOT THE SEA (2026-10-20)

     Owner: "being underwater during a tsunami doesn't feel like being under
     normal water." It did not, because nothing here knew there was anything
     in the water: under the flood you got the clear sea's blue-green, its
     forty metres of sight and its sunlit column. Water that has run over a
     town is a suspension. Divers in flood water report visibility of an arm's
     length or less, brown-grey, and DARK a metre down because the load eats
     the light; it is full of grit and shreds of whatever it went through, and
     it moves you.

     So the medium reads the local turbidity (CBZ.waterTurbidAt, world/
     tsunami_silt.js: the silt field over the sea, the run-up's water on the
     land, a flash flood's water) and the current there, and:
       - the colour goes to a lit grey-brown that darkens within a metre or
         two, the sighting range to 2 m in a thin plume and 0.5 m in the
         thick of it, the directional terms (which need clear water) to none;
       - the light dies on a ~1 m scale instead of 5 m, caustics and shafts
         go (there is no sun in it to make them);
       - the snow becomes a dense cloud of grit in a 7 m box, streaming with
         the current, with darker tumbling flecks of debris in it;
       - in fast water (city/swim.js does the shoving) the eye is thrown
         about, and the ear gets a muffled roar and the grinding of what is
         being dragged along the bed (systems/audio.js torrentVoice) while the
         rest of the mix goes low-passed (audioUnderwater).
     Clear water anywhere else stays exactly what it was: every term below is
     multiplied by murkK, which is 0 there.
     ============================================================ */
  const MURK_C = { r: 0.20, g: 0.175, b: 0.115 };   // LINEAR: lit flood water a hand under
  const MURK_R_THIN = 2.2, MURK_R_THICK = 0.5;      // m of sight: a plume, the full load
  const MURK_BOX = 7;                               // m: the grit cloud's wrap box
  let murk = 0, murkK = 0, flowU = 0, flowV = 0, flowSpd = 0, torrent = 0;
  const _turbQ = {};
  function readMurk(depth, dt) {
    let tw = 0, u = 0, v = 0;
    if (depth > -0.3 && CBZ.waterTurbidAt) {
      const q = CBZ.waterTurbidAt(_eye.x, _eye.z, _turbQ);
      tw = q.turb || 0; u = q.u || 0; v = q.v || 0;
    }
    const e = Math.min(1, (dt || 0.016) * 2.2);
    murk += (tw - murk) * e; if (murk < 0.002) murk = 0;
    flowU += (u - flowU) * e; flowV += (v - flowV) * e;
    flowSpd = Math.hypot(flowU, flowV);
    murkK = smoothstep(0.04, 0.5, murk);
  }

  // ============================================================
  //  DOM
  // ============================================================
  function ensureDom() {
    if (overlay || typeof document === "undefined" || !document.body) return;
    overlay = document.createElement("div");
    overlay.id = "cbzUnderwater";
    // z-index 12 sits over the canvas but under the HUD chrome (14+), so the
    // map, ammo and killfeed stay legible while you are under.
    overlay.style.cssText = [
      "position:fixed", "inset:0", "pointer-events:none", "z-index:12",
      "opacity:0", "display:none", "transition:opacity .22s linear",
      "will-change:opacity", "mix-blend-mode:normal",
    ].join(";");

    // The CSS ray gradient is now only the FALLBACK for WATER_GODRAYS=0 — the
    // real shafts below have parallax, which a screen-space gradient cannot.
    if (CFG.WATER_GODRAYS === false) {
      rays = document.createElement("div");
      rays.style.cssText = [
        "position:absolute", "inset:-20% -30%", "pointer-events:none",
        "opacity:.30", "transform-origin:50% 0%",
        "background:repeating-linear-gradient(101deg, rgba(190,240,250,0.00) 0px, rgba(190,240,250,0.10) 26px, rgba(190,240,250,0.00) 74px, rgba(190,240,250,0.00) 150px)",
        "animation:cbzUwDrift 17s linear infinite",
        "filter:blur(3px)",
      ].join(";");
      overlay.appendChild(rays);
    }

    // The waterline meniscus: a thin bright band placed at the projected
    // screen row of the real surface. Only visible while the eye straddles it.
    meniscus = document.createElement("div");
    meniscus.style.cssText = [
      "position:absolute", "left:-2%", "right:-2%", "height:26px",
      "pointer-events:none", "opacity:0", "transform:translateY(-50%)",
      "background:linear-gradient(to bottom, rgba(210,245,255,0.00) 0%, rgba(215,248,255,0.42) 42%, rgba(160,225,240,0.30) 58%, rgba(60,140,170,0.00) 100%)",
      "filter:blur(2px)",
    ].join(";");
    overlay.appendChild(meniscus);

    // The keyframes live here rather than in a stylesheet so this file stays a
    // single self-contained drop-in (nothing else owns css/ for water).
    if (!document.getElementById("cbzUnderwaterCss")) {
      const st = document.createElement("style");
      st.id = "cbzUnderwaterCss";
      st.textContent =
        "@keyframes cbzUwDrift{0%{transform:translate3d(-4%,0,0) rotate(-1.2deg);}" +
        "50%{transform:translate3d(4%,0,0) rotate(1.2deg);}" +
        "100%{transform:translate3d(-4%,0,0) rotate(-1.2deg);}}";
      document.head.appendChild(st);
    }
    document.body.appendChild(overlay);

  }

  // ============================================================
  //  TEXTURES (deterministic — fixed arithmetic, never Math.random)
  // ============================================================
  let causticTex = null;
  function causticTexture() {
    // Prefer the shared one if a neighbour published it; never hard-depend.
    if (CBZ.waterCausticTexture) {
      try {
        const t = CBZ.waterCausticTexture();
        if (t) return t;
      } catch (e) {}
    }
    if (causticTex) return causticTex;
    // A tileable caustic field: the classic "distance to the nearest cell
    // centre of a warped periodic lattice", which produces the bright
    // interlocking web sunlight makes on a pool floor. Integer frequencies
    // keep every edge seamless under RepeatWrapping.
    const N = 128;
    const data = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      const v = (y / N) * Math.PI * 2;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * Math.PI * 2;
        // three warped standing waves; the abs() ridges are the caustic lines
        const a = Math.sin(u + Math.sin(v * 2.0) * 0.9);
        const b = Math.sin(v + Math.sin(u * 3.0) * 0.7);
        const c = Math.sin((u + v) * 1.5 + Math.sin(u - v) * 0.8);
        let n = 1 - Math.min(1, (Math.abs(a) + Math.abs(b) + Math.abs(c)) * 0.42);
        n = n * n * n;                       // sharpen into thin bright veins
        const q = (y * N + x) * 4;
        const p = Math.round(Math.max(0, Math.min(1, n)) * 255);
        data[q] = p; data[q + 1] = p; data[q + 2] = p; data[q + 3] = 255;
      }
    }
    causticTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    causticTex.wrapS = causticTex.wrapT = THREE.RepeatWrapping;
    causticTex.magFilter = THREE.LinearFilter;
    causticTex.minFilter = THREE.LinearMipmapLinearFilter;
    causticTex.generateMipmaps = true;
    causticTex.name = "cbz-uw-caustic";
    causticTex.needsUpdate = true;
    return causticTex;
  }


  // ============================================================
  //  IN-WORLD FX (built lazily on the first dive)
  // ============================================================
  // simulation.js owns render layer 1 (its exclusive overview mask). Layer 2
  // is ours: the planar mirror and every CCTV camera keep the default mask, so
  // none of this can leak into another render pass.
  const FX_LAYER = 2;
  const SHAFTS_MAX = 32;     // geometry is built for this many; the tier draws fewer
  const SHAFT_R = 26;        // torus-wrap radius around the swimmer
  const SHAFT_H = 22;        // shaft length along the refracted ray, metres
  function shaftBudget() {
    const n = CBZ.qScale ? CBZ.qScale(12, SHAFTS_MAX) : 20;
    return Math.max(4, Math.min(SHAFTS_MAX, Math.round(n)));
  }

  // The backdrop shell (see THE EMPTY PIXEL, below). Radius only has to clear
  // the longest EFFECTIVE fog range this file can produce by a wide margin at
  // the frustum corners, and stay well inside every camera's far plane. That
  // ceiling is R0 at its clearest (~110 m since THE CLARITY GAIN tripled the
  // sea's clarity) divided by the anisotropy's steepest look-up multiplier
  // (clamped at 0.30), i.e. under ~370 m in the worst case and ~160 m in the
  // sea you actually swim in. 600 clears both and stays inside the camera's
  // 1000 m far plane. If you raise the clarity again, raise this too — a
  // backdrop inside the fog range stops saturating and becomes a visible dark
  // sphere around the eye.
  const BACKDROP_R = 600;

  let fxRoot = null, ceiling = null, ceilU = null, shafts = null, shaftMat = null, shaftU = null;
  const _ray = new THREE.Vector3(), _sunL = new THREE.Vector3();
  let backdrop = null;

  /* ============================================================
     MARINE SNOW — the water column is not empty (2026-09-27).

     An underwater frame with nothing IN the water reads as a shark floating in
     a blue void: fog gives distance, but nothing gives MOTION. Real water is
     full of suspended particulate (plankton, silt, organic flakes), and the
     near field of it is the one cue that tells your eye the camera moved.

     One THREE.Points cloud, one draw call. The buffer is written ONCE at build
     (unit-cube seeds) and never touched again: the vertex shader lays the
     seeds out on a world-anchored lattice of SNOW_BOX cells and wraps each one
     into the box around `cameraPosition` with mod(). So the flakes hold still
     in the world while you swim through them (real parallax), and recycle to
     the far side silently once they leave the box. A time drift (slow current
     plus a gentle sink) and a per-flake wobble keep them alive when you stop.

     fog:false with its OWN fade from view distance: gone before the box edge
     (so the wrap never pops) and before the medium's own range (so far flakes
     dissolve into the water rather than float over it). Brightness follows
     the downwelling light (eye depth, the column's k, daylight); the count
     follows it too, through drawRange — shallow sunlit water is full of lit
     specks, the deep at night has a few dim ones.
  ============================================================ */
  const SNOW_N = 3200;          // points in the buffer (drawRange draws a prefix)
  const SNOW_BOX = 28;          // metres: the wrap cube around the eye
  const SNOW_SIZE = 0.058;      // metres: mean flake diameter
  const SNOW_ALPHA = 0.95;      // peak alpha in shallow daylight
  const SNOW_DRIFT_X = 0.045, SNOW_DRIFT_Z = 0.028, SNOW_SINK = 0.035;   // m/s
  let snow = null, snowU = null;
  let snowT = -1;
  const snowOff = { x: 0, y: 0, z: 0 };

  function buildSnow() {
    const pos = new Float32Array(SNOW_N * 3);
    const rnd = new Float32Array(SNOW_N);
    // Local LCG, fixed seed: deterministic, and it never draws from the seeded
    // world stream.
    let s = 0x5eed1234 >>> 0;
    const next = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < SNOW_N; i++) {
      pos[i * 3] = next(); pos[i * 3 + 1] = next(); pos[i * 3 + 2] = next();
      rnd[i] = next();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
    // The shader moves every vertex, so the computed bounds would be a lie; a
    // huge sphere keeps any probe or raycast from culling it by accident.
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    snowU = {
      uBox: { value: SNOW_BOX },
      uDrift: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uSize: { value: SNOW_SIZE },
      uScale: { value: 500 },          // drawing-buffer px per metre at 1 m
      uFadeFar: { value: 13 },
      uSurfY: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xf2eedd) },
      // the flood's load: 0 clear .. 1 a full suspension (grit + debris flecks)
      uMurk: { value: 0 },
      uNear: { value: 1.1 },
      uJit: { value: 0.22 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: snowU,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
      vertexShader: [
        "attribute float aRand;",
        "uniform float uBox;",
        "uniform vec3 uDrift;",
        "uniform float uTime;",
        "uniform float uSize;",
        "uniform float uScale;",
        "uniform float uFadeFar;",
        "uniform float uSurfY;",
        "uniform float uMurk;",
        "uniform float uNear;",
        "uniform float uJit;",
        "varying float vAlpha;",
        "varying float vDeb;",
        "varying float vSpin;",
        "void main() {",
        // world-anchored lattice + current, wrapped into the box around the eye
        "  vec3 p = position * uBox + uDrift;",
        "  float ph = aRand * 6.2831853;",
        // turbulence: slow sway in clear water, a churn in the flood
        "  float tf = 1.0 + 3.0 * uMurk;",
        "  p += vec3(sin(uTime * 0.37 * tf + ph * 3.0), sin(uTime * 0.29 * tf + ph * 5.0) * 0.6, cos(uTime * 0.31 * tf + ph * 7.0)) * uJit;",
        // one fleck in fourteen is a shred of something (bark, plaster, cloth)
        "  vDeb = step(0.93, fract(aRand * 7.31)) * uMurk;",
        "  vSpin = mod(ph + uTime * (1.5 + 4.0 * fract(aRand * 3.7)) * uMurk, 6.2831853);",
        "  vec3 rel = mod(p - cameraPosition, uBox) - 0.5 * uBox;",
        "  vec3 w = cameraPosition + rel;",
        "  vec4 mv = viewMatrix * vec4(w, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float dist = length(rel);",
        "  float zv = max(0.05, -mv.z);",
        // never above the water: straddling the surface, the top half is air
        "  float wet = step(w.y, uSurfY - 0.12);",
        "  vAlpha = wet * smoothstep(uNear * 0.27, uNear, dist) * (1.0 - smoothstep(uFadeFar * 0.45, uFadeFar, dist))",
        "         * (0.45 + 0.55 * fract(aRand * 13.37));",
        "  vAlpha = mix(vAlpha, min(1.0, vAlpha * 1.6), vDeb);",
        "  gl_PointSize = clamp(uSize * (0.55 + 0.9 * aRand) * (1.0 + 4.0 * vDeb) * uScale / zv, 1.0, mix(26.0, 44.0, vDeb)) * wet;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uColor;",
        "uniform float uOpacity;",
        "varying float vAlpha;",
        "varying float vDeb;",
        "varying float vSpin;",
        "void main() {",
        "  vec2 q = gl_PointCoord - 0.5;",
        "  float d = length(q) * 2.0;",
        // a debris fleck is a tumbling torn sliver, not a mote
        "  if (vDeb > 0.01) {",
        "    float cs = cos(vSpin), sn = sin(vSpin);",
        "    vec2 r = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);",
        "    float sl = max(abs(r.x) * 2.0, abs(r.y) * (3.2 + 2.0 * sin(vSpin + r.x * 9.0)));",
        "    d = mix(d, sl, vDeb);",
        "  }",
        "  if (d > 1.0) discard;",
        "  float a = mix(pow(1.0 - d, 1.6), 0.9, vDeb) * vAlpha * uOpacity;",
        "  if (a < 0.003) discard;",
        "  gl_FragColor = vec4(uColor * (1.0 - 0.6 * vDeb), a);",
        "}",
      ].join("\n"),
    });
    mat.name = "cbz-uw-snow";           // never water/ocean/sea (gate matches names)
    snow = new THREE.Points(geo, mat);
    snow.name = "cbz-uw-snow";
    snow.frustumCulled = false;
    snow.renderOrder = 5;
    snow.userData.uwFx = true;
    snow.layers.set(FX_LAYER);
    snow.visible = false;
    return snow;
  }

  function driveSnow(t, surfY, depth, day, tint) {
    if (!snow || !snowU) return;
    // Downwelling light on the flakes: strongest in the first metres, and in a
    // shallow column (low k) where the sand throws light back up.
    const mk = murkK;
    let lit = (0.30 + 0.70 * Math.exp(-depth / 18)) * (1 - 0.45 * kDepth);
    // in the mud the grit is lit by what little light gets in, but there is
    // a LOT of it: dense, close, and never sparse
    lit += ((0.22 + 0.78 * Math.exp(-depth / 1.5)) - lit) * mk;
    const op = (SNOW_ALPHA * lit + (0.85 - SNOW_ALPHA * lit) * mk * (0.4 + 0.6 * lit)) * day * shown;
    snowU.uOpacity.value = op;
    snow.visible = op > 0.004;
    if (!snow.visible) return;
    // Sparser in the deep: draw a prefix of the (uniformly random) buffer.
    snow.geometry.setDrawRange(0, Math.floor(SNOW_N * Math.min(1, 0.35 + 0.65 * lit + mk)));
    const B = SNOW_BOX + (MURK_BOX - SNOW_BOX) * mk;
    snowU.uBox.value = B;
    snowU.uMurk.value = mk;
    snowU.uNear.value = 1.1 - 0.85 * mk;
    snowU.uJit.value = 0.22 + 0.30 * mk;
    // The drift integrates: the slow clear-water fall, plus the flood's own
    // current streaming the grit past (the swimmer is carried more slowly
    // than the water, so the load goes by). Wrapped on the CPU so the shader
    // never sees a large float.
    const sdt = snowT >= 0 ? Math.max(0, Math.min(0.1, t - snowT)) : 0;
    snowT = t;
    snowOff.x = (snowOff.x + (SNOW_DRIFT_X + flowU * 0.55 * mk) * sdt) % 1000;
    snowOff.y = (snowOff.y - SNOW_SINK * (1 - mk) * sdt + Math.sin(t * 0.9) * 0.25 * mk * sdt) % 1000;
    snowOff.z = (snowOff.z + (SNOW_DRIFT_Z + flowV * 0.55 * mk) * sdt) % 1000;
    snowU.uDrift.value.set(snowOff.x % B, snowOff.y % B, snowOff.z % B);
    snowU.uTime.value = t % 6283.1853;
    snowU.uSurfY.value = surfY;
    // Fade inside both the box (no wrap pop) and the medium's own range.
    snowU.uFadeFar.value = Math.min(B * 0.5 - 0.6 + 0.3 * mk, Math.max(5 - 3.2 * mk, _sight.r0 * (0.55 + 2.0 * mk)));
    const cam = CBZ.camera, cvs = CBZ.renderer && CBZ.renderer.domElement;
    if (cam && cvs && cvs.height > 0) {
      snowU.uScale.value = cvs.height / (2 * Math.tan((cam.fov || 60) * Math.PI / 360));
    }
    // Pale warm white pulled 35% toward the water's HUE (normalised, so a dark
    // navy tint colours the flakes without darkening them), then dimmed by the
    // light that reaches them. The DOM veil over the canvas grades it further.
    const mx = Math.max(tint.r, tint.g, tint.b, 1e-3);
    const bright = 0.55 + 0.45 * lit;
    // the flood's grit is its own colour: tan-grey silt, dimmed by the light
    const gb = (0.30 + 0.70 * lit) * mk;
    snowU.uColor.value.setRGB(
      (0.96 * 0.65 + (tint.r / mx) * 0.35) * bright * (1 - mk) + 0.46 * gb,
      (0.94 * 0.65 + (tint.g / mx) * 0.35) * bright * (1 - mk) + 0.41 * gb,
      (0.86 * 0.65 + (tint.b / mx) * 0.35) * bright * (1 - mk) + 0.32 * gb);
  }

  function buildFx() {
    if (fxRoot || typeof document === "undefined") return;
    fxRoot = new THREE.Group();
    fxRoot.name = "cbz-underwater-fx";
    fxRoot.userData.dynamic = true;      // batch.js + farcull.js must never touch it
    fxRoot.userData.uwFx = true;
    fxRoot.visible = false;
    fxRoot.matrixAutoUpdate = true;

    /* ============================================================
       THE EMPTY PIXEL WAS THE ONE THING NOT GRADED (2026-08-25)

       Owner, from his phone: "the dark blue band, it looks dumb". Across the
       middle of every underwater frame sat a hard-edged, NEAR-BLACK horizontal
       stripe with his graded blue above it and lighter blue below. MEASURED
       off his screenshot: the water either side of it is (39,71,87) and the
       stripe is (10,19,24) — the same hue at a quarter of the value.

       That ratio is the whole diagnosis. Both are the SAME linear fog colour;
       one has been through the output transform and the other has not.

         * A fogged fragment gets core/renderer.js's patched fog_fragment
           (renderer.js:356-366), which deliberately runs fogColor through
           toneMapping() and linearToOutputTexel() before mixing, so the sky/
           fog seam law stays exact under ACES.
         * scene.background = a THREE.Color goes to gl.clearColor RAW. r128's
           WebGLBackground does not tone map it and outputColorSpace does not
           touch it. So the takeover below was clearing the buffer to the
           LINEAR value while every fogged pixel around it showed the graded
           one. Reconstructed for the deep medium: raw (10,19,24) against a
           graded (42,76,90). That is the band, to within 3/255.

       And the band is a BAND because of where the empty pixels are: looking
       level, the sea surface sheet covers the frame above the horizon and the
       bed covers it below, and neither reaches the horizon row itself. The
       stripe is exactly the wedge where nothing is drawn.

       THE FIX IS NOT TO RE-DERIVE THE GRADE ON THE CPU. Duplicating ACES plus
       core/renderer.js's film grade in JS would be a second copy of a look
       that is allowed to change. Instead the empty pixel stops being empty:
       one black shell around the eye, `fog: true`, sitting 260 m out — far
       past any fog range this file writes, so its fog factor saturates at 1
       and the fragment IS cbzFogCol, produced by the identical shader code
       that produced the water beside it. Exact by construction, and it stays
       exact if anyone re-tunes the grade.

       Black + saturated fog also means the shell contributes nothing of its
       own: `mix(black, cbzFogCol, 1.0)`. depthTest off and renderOrder -9000
       make it a background rather than an occluder, and layer 2 keeps it out
       of the planar mirror and every CCTV feed like the rest of this file's
       meshes. Cost: one untextured fullscreen fill, only while submerged —
       the same fill the buffer clear was already doing. */
    if (CFG.WATER_UW_SKY_SEAM !== false) {
      const bgMat = new THREE.MeshBasicMaterial({
        color: 0x000000, fog: true, side: THREE.BackSide,
        depthWrite: false, depthTest: false,
      });
      bgMat.name = "cbz-uw-backdrop";   // never water/ocean/sea — gate matches names
      backdrop = new THREE.Mesh(new THREE.SphereGeometry(BACKDROP_R, 16, 12), bgMat);
      backdrop.name = "cbz-uw-backdrop";
      backdrop.frustumCulled = false;
      backdrop.renderOrder = -9000;     // after the dome (-10000), before everything real
      backdrop.userData.uwFx = true;
      backdrop.userData.underlay = true;
      backdrop.layers.set(FX_LAYER);
      backdrop.visible = false;
      fxRoot.add(backdrop);
    }

    if (CFG.WATER_CAUSTICS !== false) {
      // The caustic ceiling: one additive plane 6cm under the waterline,
      // following the camera. Two texture lookups at different scale, drift
      // and rotation, MULTIPLIED — the standard trick that turns a tiling
      // pattern into something that never visibly repeats.
      const geo = new THREE.PlaneGeometry(190, 190, 1, 1);
      geo.rotateX(-Math.PI / 2);
      ceilU = {
        uTex: { value: causticTexture() },
        uTime: { value: 0 },
        uStrength: { value: 0 },
        uColor: { value: new THREE.Color(0xbdf0ff) },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: ceilU,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: [
          "varying vec2 vUv;",
          "void main() {",
          "  vUv = uv;",
          "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform sampler2D uTex;",
          "uniform float uTime;",
          "uniform float uStrength;",
          "uniform vec3 uColor;",
          "varying vec2 vUv;",
          "void main() {",
          "  if (uStrength <= 0.001) discard;",
          "  vec2 p = vUv * 30.0;",
          "  float a = texture2D(uTex, p + vec2(uTime * 0.021, uTime * 0.014)).r;",
          // second lookup: different scale, opposite drift, rotated 37 degrees
          "  mat2 rot = mat2(0.7986, -0.6018, 0.6018, 0.7986);",
          "  vec2 q = rot * (vUv * 21.0) + vec2(uTime * -0.013, uTime * 0.019);",
          "  float b = texture2D(uTex, q).r;",
          "  float c = pow(a * b, 0.85);",
          // THE CEILING IS A DISC, NOT A SHEET. The plane follows the camera,
          // so `r` is horizontal distance from the swimmer: 0.35..0.98 meant
          // full strength out to 33 m and something out to 93 m, i.e. an
          // ADDITIVE, FOG-FREE layer over the entire upper half of every
          // underwater frame. Measured at 3.4 m under the shark island, that
          // lifted a #327fa5 medium to a (100,182,201) wash — the pale sheet
          // the whole brief is about, and it was coming from the one effect
          // nothing could fog. Tightened to a bright patch overhead falling
          // off by ~28 m, which is both what a diver sees (the light that
          // dances on the ceiling is the light near you) and inside the
          // medium's own view distance, so the far water is the water again.
          "  float r = length(vUv - 0.5) * 2.0;",
          "  float edge = 1.0 - smoothstep(0.055, 0.30, r);",
          "  float v = c * edge * uStrength;",
          // The plane is 190m across but `edge` has already killed everything
          // past ~35% of the half-width, so most of that area blends pure
          // zero. Discard it: on a tier-0 machine looking up is otherwise a
          // full-screen additive pass with two texture fetches per pixel.
          "  if (v < 0.004) discard;",
          "  gl_FragColor = vec4(uColor * v, v);",
          "}",
        ].join("\n"),
      });
      mat.name = "cbz-uw-ceiling";      // NEVER "water"/"ocean"/"sea": the
      // terrain-water gate asserts exactly one water-surface mesh and matches
      // on material name.
      ceiling = new THREE.Mesh(geo, mat);
      ceiling.name = "cbz-uw-ceiling";
      ceiling.frustumCulled = false;
      ceiling.renderOrder = 6;
      ceiling.userData.uwFx = true;     // non-empty userData = batch/farcull exempt
      // 190x190 with zero height puts this squarely in tools/test-terrain-
      // water-browser.mjs's audited surface set (area > 2800 && h < 0.75) any
      // time the probe happens to run while submerged. `underlay` is the
      // exemption that audit already honours for surfaces that deliberately
      // sit under another one — which is literally what this is.
      ceiling.userData.underlay = true;
      ceiling.layers.set(FX_LAYER);
      fxRoot.add(ceiling);
    }

    if (CFG.WATER_GODRAYS !== false) {
      // ONE ribbon per shaft, 2 x 6 vertices (6 rows down the shaft, so the
      // widening and the decay are smooth), all in one geometry. Every vertex
      // carries its shaft's seed (world offset, width, phase) and its own
      // (side, along) corner; the vertex shader does the rest.
      const ROWS = 6, VPS = ROWS * 2;
      const nV = SHAFTS_MAX * VPS;
      const aSeed = new Float32Array(nV * 4);
      const aCorner = new Float32Array(nV * 3);
      const pos = new Float32Array(nV * 3);       // unused by the shader; bounds only
      const idx = new Uint16Array(SHAFTS_MAX * (ROWS - 1) * 6);
      let w = 0;
      for (let i = 0; i < SHAFTS_MAX; i++) {
        // Golden-angle spiral: an even, deterministic spread with no rng.
        const a = i * 2.39996, rr = 4 + Math.sqrt((i + 0.5) / SHAFTS_MAX) * (SHAFT_R - 4);
        const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr;
        // widths: mostly slim, a few broad, so the set never looks stamped
        const h1 = ((i * 0.7548777) % 1), h2 = ((i * 0.5698403 + 0.3) % 1);
        const wid = (i % 5) === 2 ? 3.0 + h2 * 2.2 : 0.4 + h1 * h1 * 1.8;
        const ph = (i * 0.6180339) % 1 * 6.2832;
        for (let r = 0; r < ROWS; r++) {
          for (let sd = 0; sd < 2; sd++) {
            const v = i * VPS + r * 2 + sd;
            aSeed[v * 4] = ox; aSeed[v * 4 + 1] = oz; aSeed[v * 4 + 2] = wid; aSeed[v * 4 + 3] = ph;
            aCorner[v * 3] = sd ? 1 : -1;
            aCorner[v * 3 + 1] = r / (ROWS - 1);
            aCorner[v * 3 + 2] = i;               // the shaft's index (WebGL1 has no gl_VertexID)
          }
        }
        for (let r = 0; r < ROWS - 1; r++) {
          const a0 = i * VPS + r * 2, a1 = a0 + 1, b0 = a0 + 2, b1 = a0 + 3;
          idx[w++] = a0; idx[w++] = b0; idx[w++] = a1;
          idx[w++] = a1; idx[w++] = b0; idx[w++] = b1;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 4));
      geo.setAttribute("aCorner", new THREE.BufferAttribute(aCorner, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      shaftU = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
        uEye: { value: new THREE.Vector3() },       // swimmer xz + surface y
        uRay: { value: new THREE.Vector3(0, -1, 0) }, // refracted sun, pointing down
        uColor: { value: new THREE.Color(0xcdf2ff) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uCount: { value: SHAFTS_MAX },
      });
      shaftMat = new THREE.ShaderMaterial({
        name: "cbz-uw-shaft",
        uniforms: shaftU,
        fog: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: [
          "attribute vec4 aSeed;",
          "attribute vec3 aCorner;",
          "uniform vec3 uEye;",
          "uniform vec3 uRay;",
          "uniform float uTime;",
          "uniform float uCount;",
          "varying vec2 vC;",
          "varying float vK;",       // this shaft's intensity (flicker x near/edge-on fades)
          "varying float vDepthV;",
          "const float R = " + SHAFT_R.toFixed(1) + ";",
          "const float H = " + SHAFT_H.toFixed(1) + ";",
          "void main() {",
          "  vC = aCorner.xy;",
          // world-anchored root, torus-wrapped around the swimmer, drifting
          // slowly as the swell that focuses it moves on
          "  vec2 seed = aSeed.xy + vec2(sin(uTime * 0.043 + aSeed.w), cos(uTime * 0.037 + aSeed.w * 1.7)) * 2.2;",
          "  vec2 rel = mod(seed - uEye.xz + R, 2.0 * R) - R;",
          "  vec3 root = vec3(uEye.x + rel.x, uEye.y - 0.12, uEye.z + rel.y);",
          "  vec3 P = root + uRay * (aCorner.y * H);",
          // turn the ribbon about its own axis to face the eye
          "  vec3 toEye = cameraPosition - P;",
          "  vec3 S = cross(uRay, toEye);",
          "  float sl = length(S);",
          "  S = sl > 1e-4 ? S / sl : vec3(1.0, 0.0, 0.0);",
          "  float wid = aSeed.z * (1.0 + 0.85 * aCorner.y);",
          "  P += S * aCorner.x * wid * 0.5;",
          // a shaft you are standing in, or looking straight down, is not a
          // shaft: fade it near the lens and edge-on
          "  float dEye = length(rel);",
          "  float near = smoothstep(2.0, 7.0, dEye);",
          "  float edge = 1.0 - pow(abs(dot(normalize(toEye), uRay)), 6.0);",
          // its own slow beat: two incommensurate sines, never fully dark
          "  float fl = 0.55 + 0.30 * sin(uTime * 0.71 + aSeed.w * 3.1) + 0.15 * sin(uTime * 1.93 + aSeed.w * 7.7);",
          // a broad shaft is the same light spread wider: dimmer per pixel
          "  vK = near * edge * fl * clamp(1.5 / (0.5 + aSeed.z), 0.3, 1.0);",
          "  vec4 mv = modelViewMatrix * vec4(P, 1.0);",
          "  vDepthV = -mv.z;",
          "  gl_Position = projectionMatrix * mv;",
          // shafts past the tier's budget collapse to nothing
          "  if (aCorner.z >= uCount) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform vec3 uColor;",
          "uniform float uOpacity;",
          "uniform vec3 fogColor;",
          "uniform float fogNear;",
          "uniform float fogFar;",
          "varying vec2 vC;",
          "varying float vK;",
          "varying float vDepthV;",
          "void main() {",
          "  float side = 1.0 - abs(vC.x);",
          "  float feather = side * side * (3.0 - 2.0 * side);",
          "  feather *= feather;",
          // the root fades in over the first half metre: no ruler line along
          // the underside of the surface
          "  float top = smoothstep(0.0, 0.035, vC.y);",
          "  float decay = exp(-2.6 * vC.y) * (1.0 - smoothstep(0.7, 1.0, vC.y));",
          // additive light cannot be fogged toward a colour, only extinguished
          "  float ext = 1.0 - smoothstep(fogNear, fogFar * 1.5, vDepthV);",
          "  float a = uOpacity * vK * feather * top * decay * ext;",
          "  if (a < 0.002) discard;",
          "  gl_FragColor = vec4(uColor * a, 1.0);",
          "}",
        ].join("\n"),
      });
      shafts = new THREE.Mesh(geo, shaftMat);
      shafts.name = "cbz-uw-shafts";
      shafts.frustumCulled = false;
      shafts.renderOrder = 7;
      shafts.userData.uwFx = true;
      shafts.layers.set(FX_LAYER);
      fxRoot.add(shafts);
    }

    fxRoot.add(buildSnow());

    if (CBZ.scene) CBZ.scene.add(fxRoot);
  }

  // World positions with a torus wrap around the swimmer: the shafts stay put
  // while you move (real parallax) and silently recycle once they fall behind.
  function driveFx(camX, camZ, surfY, depth, day, tint) {
    if (!fxRoot) return;
    const t = CBZ.waterClock ? CBZ.waterClock() : (performance.now() * 0.001);
    if (backdrop) {
      // Same 0.9 m gate as the sky takeover: straddling the waterline the top
      // of the frame is genuinely air, and painting it water is the bug the
      // meniscus exists to avoid.
      backdrop.visible = depth >= 0.9;
      if (backdrop.visible) backdrop.position.copy(_eye);
    }
    if (ceiling && ceilU) {
      ceiling.position.set(camX, surfY - 0.06, camZ);
      ceilU.uTime.value = t;
      // Caustics come from sunlight refracting THROUGH the surface, so they
      // die with depth and with the day. Strongest in the first few metres.
      // 16 m was too short a reach, and for the wrong reason: what depth does
      // to a caustic pattern is BLUR it, not delete it — and the one view that
      // wants the ceiling most is looking UP from the deep, where ref 5's whole
      // subject is a bright rippling surface over a dark column. At 12 m the
      // old constant left 5% of it, i.e. nothing.
      const dfade = Math.max(0, 1 - depth / 26);
      // 0.85 OF A NEAR-WHITE was too much light to hang over the whole upper
      // hemisphere. This plane is 190 m across and ADDITIVE, so its average
      // contribution — not its peak — is what the eye reads, and measured at
      // 2.6 m under it was lifting a #3383a8 medium to (90,155,178): a pale
      // grey-teal wash exactly like the one the owner rejected. Halved, and
      // the colour pulled off white toward the medium's own blue, so what is
      // left is a rippling pattern rather than a sheet of daylight.
      // TRIED AND REVERTED (2026-08-25): 0.60, to lift the ceiling above the
      // horizon in the owner's chase framing. It bought 5 luminance points at
      // the top of that frame and lifted the two DEEP frames by 6 and 11 FLAT,
      // top to bottom — this plane is additive and fog:false, so what it adds
      // is a sheet, not a shape, which is the exact pale wash the note above
      // is about. The angle-shaped half of that experiment (the Snell window
      // in water_spec.js) kept the gain and cost nothing; this half did not.
      ceilU.uStrength.value = 0.45 * dfade * dfade * day * (1 - murkK);
      ceilU.uColor.value.setRGB(
        Math.min(1, 0.32 + tint.r * 1.0),
        Math.min(1, 0.54 + tint.g * 0.7),
        Math.min(1, 0.76 + tint.b * 0.45));
    }
    if (shafts && shaftU) {
      const gfade = Math.max(0, 1 - depth / 30);
      // additive, so the per-pixel sum of several overlapping ribbons is what
      // the eye reads: lower per-shaft gain than the seven quads had
      const op = 0.30 * gfade * gfade * day * (1 - murkK);
      shaftU.uOpacity.value = op;
      shafts.visible = op > 0.004;
      if (shafts.visible) {
        shaftU.uTime.value = t;
        shaftU.uEye.value.set(camX, surfY, camZ);
        shaftU.uCount.value = shaftBudget();
        // THE REFRACTED SUN (Snell, water n = 1.333). Light travels -L; a
        // flat surface bends it toward the vertical, so the steepest a shaft
        // can lean is ~48.6 deg however low the sun is.
        const sunT = CBZ.sunTarget || (CBZ.sun && CBZ.sun.target) || null;
        if (CBZ.sun && sunT) _sunL.copy(CBZ.sun.position).sub(sunT.position);
        else _sunL.set(-0.34, 0.84, 0.42);
        if (_sunL.y < 0.05) _sunL.y = 0.05;            // moon / dusk: keep it down-going
        _sunL.normalize();
        const eta = 1 / 1.333, cosI = _sunL.y;
        const k = 1 - eta * eta * (1 - cosI * cosI);
        _ray.set(-_sunL.x * eta, 0, -_sunL.z * eta);
        _ray.y = -Math.sqrt(Math.max(0, k));
        _ray.normalize();
        shaftU.uRay.value.copy(_ray);
        shaftU.uColor.value.setRGB(
          Math.min(1, 0.55 + tint.r * 0.9),
          Math.min(1, 0.78 + tint.g * 0.5),
          Math.min(1, 0.86 + tint.b * 0.35));
      }
    }
    driveSnow(t, surfY, depth, day, tint);
  }

  function hideFx() {
    if (fxRoot) fxRoot.visible = false;
    // Belt and braces: the group flag already stops it drawing, but leaving
    // the backdrop's own flag true makes every probe that asks "is the water
    // background up?" answer yes on a dry beach.
    if (backdrop) backdrop.visible = false;
    if (snow) snow.visible = false;
  }

  /* ============================================================
     THE FLOOR LAW — "there should ALWAYS be a bottom of water, even the
     deepest part of the ocean" (owner, 2026-08-03).

     MEASURED BEFORE (tools/probe.mjs, seed 90210, rays straight down through
     the live scene from the coast at x=7159, z=-300):

         200 m offshore   swimmable to 16 m   drawn floor  -1.86
        1000 m offshore   swimmable to 62 m   drawn floor  -1.86
        4000 m offshore   swimmable to 62 m   drawn floor -26.06
        6000 m offshore   swimmable to 62 m   NO FLOOR — zero ray hits
        8000 m offshore   swimmable to 62 m   NO FLOOR — zero ray hits

     Two separate failures. The near/mid sea's only floor was the terrain
     backdrop shelf sitting 1.4 m under the surface while the swimmer could
     descend sixty; that one belongs to the surface that draws it and is fixed
     there (world/terrain_overhaul.js, TERRAIN_SEABED_BATHY — the shelf now
     follows the same bathymetry the swimmer is clamped to). The OPEN OCEAN
     had no geometry at all: those tiles only span the live world plus a couple
     of kilometres, and the sea is sixteen kilometres across.

     This is that missing ground — one abyssal plain under the whole published
     sea footprint, sitting just below the shelf's own clamp so the two never
     fight for a pixel, with a long deterministic swell in it so it is a sea
     floor and not a card. It is NOT decoration and it holds no props: it is
     the bottom of the water, dark because it is 63 m down, and the thing that
     makes a dive in open water end on ground instead of in nothing.

     Cost: one Lambert draw call, ~4.2k triangles, built once inside the world
     build. Deterministic (analytic sums, no rng draw), so the seeded stream is
     untouched. WATER_SEABED=0 reverts to the void.
  ============================================================ */
  if (CFG.WATER_SEABED == null) CFG.WATER_SEABED = true;
  const ABYSS_DROP = 63.2;     // metres below mean sea — under SHELF_MIN (62.5)
  const ABYSS_RINGS = 44, ABYSS_SECT = 96;
  let abyss = null;

  function buildSeabed(city) {
    // Deliberately NOT gated on WATER_UNDERWATER: the bottom of the sea is
    // world geometry, not a camera effect, and turning off the submerged view
    // must not delete the ground a diver lands on.
    if (CFG.WATER_SEABED === false) return;
    const root = city && city.root;
    if (!root) return;
    // A rebuilt city root orphans the old plain (waterfx.js's `!reflect.parent`
    // test, same reason): keeping the stale reference would ship a world with
    // no bottom and no error to say so.
    if (abyss && abyss.parent === root) return;
    if (abyss) {
      if (abyss.parent) abyss.parent.remove(abyss);
      try { abyss.geometry.dispose(); abyss.material.dispose(); } catch (e) {}
      abyss = null;
    }
    const B = CBZ.SEA_WORLD_BOUNDS;
    const seaY = CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48;
    const cx = B && Number.isFinite(B.minX) ? (B.minX + B.maxX) / 2 : 310;
    const cz = B && Number.isFinite(B.minZ) ? (B.minZ + B.maxZ) / 2 : -750;
    // Reach the published sea's corners: half-span * sqrt(2), plus slack.
    const half = B && Number.isFinite(B.minX) ? Math.max(B.maxX - B.minX, B.maxZ - B.minZ) / 2 : 8000;
    const R = half * 1.5;

    const verts = (ABYSS_RINGS + 1) * (ABYSS_SECT + 1);
    const pos = new Float32Array(verts * 3);
    const col = new Float32Array(verts * 3);
    const idx = [];
    // Sediment albedo. Dark, and slightly warmer in the shallower undulations
    // so the relief reads at all once a diver's light-adapted eye reaches it.
    const sedHi = { r: 0.086, g: 0.114, b: 0.145 };   // 0x161D25
    const sedLo = { r: 0.027, g: 0.043, b: 0.078 };   // 0x070B14
    let v = 0;
    for (let i = 0; i <= ABYSS_RINGS; i++) {
      // squared ring distribution: fine near the middle of the sea where a
      // swimmer can actually get to it, coarse out at the horizon.
      const rr = R * Math.pow(i / ABYSS_RINGS, 1.7);
      for (let j = 0; j <= ABYSS_SECT; j++) {
        const a = (j / ABYSS_SECT) * Math.PI * 2;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        // Long deterministic swell, DOWNWARD only — the plain may never rise
        // above the shelf clamp or it would punch through the shelf tiles.
        const dip = (Math.sin(x * 0.00062 + z * 0.00041) * 0.5 + 0.5) * 0.6 +
                    (Math.sin(x * -0.00027 + z * 0.00089 + 1.7) * 0.5 + 0.5) * 0.4;
        const y = seaY - ABYSS_DROP - dip * 9;
        pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
        const t = 1 - dip;                     // 1 on the rises, 0 in the holes
        col[v * 3] = sedLo.r + (sedHi.r - sedLo.r) * t;
        col[v * 3 + 1] = sedLo.g + (sedHi.g - sedLo.g) * t;
        col[v * 3 + 2] = sedLo.b + (sedHi.b - sedLo.b) * t;
        v++;
      }
    }
    const stride = ABYSS_SECT + 1;
    for (let i = 0; i < ABYSS_RINGS; i++) {
      for (let j = 0; j < ABYSS_SECT; j++) {
        const a = i * stride + j, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);           // upward-facing winding
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff, vertexColors: true, fog: true,
      side: THREE.FrontSide, depthWrite: true,
    });
    // NEVER "water"/"ocean"/"sea" in the material name: the terrain-water gate
    // asserts exactly one water SURFACE and matches on that name.
    mat.name = "cbz-uw-bed";
    abyss = new THREE.Mesh(geo, mat);
    abyss.name = "cbz-uw-bed";
    abyss.receiveShadow = false;
    abyss.castShadow = false;
    abyss.frustumCulled = true;
    abyss.matrixAutoUpdate = false;
    abyss.updateMatrix();
    // terrain: batch.js + farcull.js exempt. underlay: the world-surface audit
    // already honours it for a big flat surface that deliberately sits UNDER
    // another one, which is exactly what the bottom of the sea is.
    abyss.userData.terrain = true;
    abyss.userData.underlay = true;
    abyss.userData.seaFloor = true;
    // the sun's caustic web on the floor, seen from above and below alike
    if (CBZ.waterCausticsApply) CBZ.waterCausticsApply(abyss);
    root.add(abyss);
  }
  // Registered the way world/terrain_overhaul.js registers its own tiles:
  // straight onto the array, because city/worldmap.js (which publishes
  // CBZ.addLandmass) may not have parsed yet. Order 98.5 = after the terrain
  // shelf (98), before wildnature (99).
  CBZ._landmassBuilders = CBZ._landmassBuilders || [];
  CBZ._landmassBuilders.push({ fn: buildSeabed, order: 98.5 });
  // A rebuilt city root orphans the old plain; forget it so the next build
  // makes a fresh one instead of silently shipping a world with no bottom.
  CBZ.waterSeabedForget = function () { abyss = null; };
  CBZ.waterSeabedMesh = function () { return abyss; };

  // ============================================================
  //  FOG
  // ============================================================
  function enterFog(scene) {
    if (myFog || !scene || !scene.fog) return;
    savedFog = scene.fog;
    savedNear = savedFog.near; savedFar = savedFog.far;
    myFog = new THREE.Fog(savedFog.color.getHex(), 0.6, _sight.r0);
    lastNear = myFog.near; lastFar = myFog.far;
    scene.fog = myFog;
  }

  function exitFog(scene) {
    if (!myFog || !scene) return;
    if (scene.fog === myFog) scene.fog = savedFog;
    savedFog.near = savedNear;
    savedFog.far = savedFar;
    myFog = null; savedFog = null;
    lastNear = lastFar = -1;
    // The medium is gone; so is its anisotropy. Belt and braces with the dry
    // early-return in the main pass — surfacing must not leave a sphere of
    // water bent around a dry camera.
    if (CBZ.setFogAniso) CBZ.setFogAniso(0, 0);
    driveLight(0, 0);              // give the world its daylight back at once
    releaseSky(scene);
    // Stop re-asserting a water colour onto a Fog we no longer own. sky.js
    // repaints itself from here: daynight writes the day colour to the
    // restored Fog and its moved-test sees the jump.
    fogCReady = false;
  }

  /* ============================================================
     HALF THE FRAME WAS STILL SKY (2026-08-25)

     The seam note below fixed the colour core/sky.js paints BELOW its horizon
     row. It could not fix the half above it, because that half is a sky
     gradient by construction: core/sky.js:653 fills SKY_H/2 downward with
     scene.fog.color and everything above stays daylight blue. Above water that
     is exactly right — the dome IS the sky. Eleven metres under it means that
     any pixel with no geometry in it, looking level or up, is painted a bright
     daylight blue on top of a dark navy medium. Measured on the shark island
     at 1.6 m: a #2a8ba5 fog, and a frame reading about (128,180,186).

     There is no repaint to win here — the dome is a BACKGROUND (fog:false,
     depthTest:false, renderOrder -10000) and its job is to be what an empty
     pixel falls back to. So while the eye is properly under, the empty pixel
     falls back to the WATER instead: the dome is hidden and scene.background
     is taken over by the live medium colour, which is what r128's
     WebGLBackground clears the buffer to. Both are restored on surfacing.

     THE 0.9 m THRESHOLD IS NOT A FUDGE. Straddling the waterline, the top of
     the frame is genuinely above the surface and genuinely sky — that is the
     whole point of the meniscus band and the clipped tint gradient. So the
     takeover waits until the eye is a clear metre under, where there is no
     above-water half left to protect. */
  let savedBg, bgHave = false, domeWas = -1;
  const _bgC = new THREE.Color();
  function holdSky(scene) {
    if (bgHave || !scene) return;
    savedBg = scene.background;
    scene.background = _bgC;
    bgHave = true;
    const dome = CBZ.skyDome;
    if (dome) { domeWas = dome.visible ? 1 : 0; dome.visible = false; }
  }
  function releaseSky(scene) {
    if (!bgHave) return;
    if (scene && scene.background === _bgC) scene.background = savedBg;
    savedBg = undefined; bgHave = false;
    const dome = CBZ.skyDome;
    if (dome && domeWas >= 0) dome.visible = !!domeWas;
    domeWas = -1;
  }

  /* ============================================================
     THE SUN DOES NOT GO UNDERWATER WITH YOU (2026-08-25)

     Nothing in this engine has ever read CBZ.cityCameraSubmerged, which meant
     the LIGHTS never changed when your eyes went under. modes/survival.js
     (onAlways 93) writes sun 1.08 / hemi 0.98 every single frame, and
     core/gfx.js re-applies the tone-map gain on top at 94.5 — so a seabed nine
     metres down was being lit exactly as hard as the beach, and a pale sand
     albedo under that much light CLIPS. That is most of what made the owner's
     underwater frames read as a shark floating on a sheet of paper: the fog
     was already grading, and the floor underneath it was still at full noon.

     Sunlight does not survive water. Ten metres of clear sea takes roughly
     two thirds of it, and by twenty-five there is barely a tenth left; what
     remains is what makes a deep shark a SILHOUETTE rather than a lit object.
     So: one exponential, applied to the sun, the hemisphere and the bounce
     fill, eased on the same 0.22 s ramp as the tint.

     WHY THIS CANNOT COMPOUND. Every mode rewrites these intensities from
     scratch before we run (survival.js @93, city/mode.js @94, core/gfx.js
     @94.5), so we are always scaling a FRESH number. The `lit*` fields are the
     same foreign-write probe the fog uses above: if what we find is not what
     we last wrote, someone else authored it and that is the new base. If
     nobody rewrote it (a mode with no light writer), we still hold the base we
     adopted and the multiply stays idempotent. Surfacing writes the base back.
     ============================================================ */
  /* THE DIVER DIMMED THE WRONG HALF (2026-08-25). The first cut of this took
     the KEY down hardest (floor 0.13, e-fold 4.6 m) and let the scattered
     ambient outlive it (floor 0.22, e-fold 7.4 m). At twelve metres that left
     sun 0.19 against ambient 0.37 — nearly two parts flat fill to one part
     directional — and a Lambert body under two parts fill has no form at all.
     That is the second half of the owner's "the shark is BLUE": even once the
     veil bug above stopped painting it flat, the light had nothing left to
     model it with.

     It is also backwards. Direct sunlight takes the SHORT path — straight
     down, roughly depth/cos — while skylight arrives over every longer slant
     there is, so what actually survives a dive is the directional half. Every
     one of the owner's reference photographs shows it: a shark at depth is
     top-lit, bright along the back with the underside in shadow, against a
     medium that has gone dark. So the key now outlives the ambient, not the
     other way round.

     THE TOTAL MUST GO DOWN, NOT UP — this may not lighten the deep he
     approved, and the first pass of this rebalance did: floors of 0.30/0.10
     over a 6 m key e-fold doubled the sun at twelve metres (0.19 -> 0.43) and
     the captured frame went from a saturated blue to a grey-blue, because a
     harder key on the sea's own underside and on the shelf puts luminance back
     into the two surfaces that fill most of a deep frame. The reference
     photographs are the check: their RED channel sits between 0 and 13 at
     every depth, and lifting the key is the fastest way to break that.
     So the key is nudged and the fill is halved:
       at  3.4 m  key 0.545 -> 0.586,  fill 0.638 -> 0.500  (total  -8%)
       at  6.0 m  key 0.395 -> 0.413,  fill 0.541 -> 0.316  (total -22%)
       at 12.0 m  key 0.194 -> 0.236,  fill 0.372 -> 0.161  (total -30%)
     Darker at every depth than what shipped, and the key:fill ratio at twelve
     metres goes from 0.52:1 to 1.47:1 — which is the part that decides whether
     a body has a lit side. */
  const LIGHT_FLOOR = 0.16;     // fraction of the KEY light left in the deep
  const AMB_FLOOR = 0.10;       // ...and of the scattered ambient
  const LIGHT_SCALE = 5.0;      // e-folding depth of the KEY, metres
  const AMB_SCALE = 4.2;        // the fill dies FASTER than the key (short path)
  let litSun = -1, litHemi = -1, litBounce = -1;
  let baseSun = 0, baseHemi = 0, baseBounce = 0;
  function driveLight(depth, amount) {
    const sun = CBZ.sun, hemi = CBZ.hemi, bounce = CBZ.bounce;
    if (!sun) return;
    if (sun.intensity !== litSun) baseSun = sun.intensity;
    if (hemi && hemi.intensity !== litHemi) baseHemi = hemi.intensity;
    if (bounce && bounce.intensity !== litBounce) baseBounce = bounce.intensity;
    if (!(amount > 0.002)) {
      if (litSun >= 0) {
        sun.intensity = baseSun;
        if (hemi) hemi.intensity = baseHemi;
        if (bounce) bounce.intensity = baseBounce;
        litSun = litHemi = litBounce = -1;
      }
      return;
    }
    // a suspension eats the light: the e-folding falls to ~1 m and the floor
    // (what the scattered light keeps of a shadow side) most of the way to black
    const mk = murkK;
    const d = Math.max(0, depth) + 0.6 * mk;
    const lf = LIGHT_FLOOR * (1 - 0.6 * mk), af = AMB_FLOOR * (1 - 0.5 * mk);
    const lit = lf + (1 - lf) * Math.exp(-d / (LIGHT_SCALE / (1 + 5 * mk)));
    // The scattered half arrives over every longer slant there is, so it is
    // the one the water eats first. Its floor is what keeps a shadow side
    // dark-blue rather than black.
    const litA = af + (1 - af) * Math.exp(-d / (AMB_SCALE / (1 + 5 * mk)));
    const f = 1 - amount * (1 - lit);
    sun.intensity = baseSun * f; litSun = sun.intensity;
    if (hemi) { hemi.intensity = baseHemi * (1 - amount * (1 - litA)); litHemi = hemi.intensity; }
    if (bounce) { bounce.intensity = baseBounce * f; litBounce = bounce.intensity; }
  }

  /* ---- THE SEAM LAW IS ALSO A SUBMERGED LAW -------------------------------
     core/sky.js paints the dome so that everything below its horizon row IS
     scene.fog.color exactly (paintSky's final fillRect) — that is the law that
     makes the sky/fog join invisible above water. The dome is the BACKGROUND:
     fog:false, depthTest:false, depthWrite:false, renderOrder -10000, drawn
     first and expected to be overwritten by every real surface. So the law is
     not decoration; it is what a pixel with NOTHING in it falls back to.

     Underwater that fallback was still the sky. Two facts collide:

       1. sky.js reads the fog at ORDER 99. This module installs myFog at
          ORDER 99.6 — deliberately last, so nothing overwrites the range we
          just wrote. The sky therefore reads the fog we are about to replace,
          and its repaint gate (a colour-moved test against what it last
          painted) never re-fires on a value it never saw move.
       2. fog:false means the water column cannot reach the dome at all, and
          depthTest:false means a hole in the geometry is a BRIGHT seam rather
          than a dark one.

     MEASURED (eye 11.6 m under, fp-deep-horizon, seed 90210): the sky canvas
     below its horizon row sat at (187,201,207) — #bac8ce, the ABOVE-water fog
     colour — while scene.fog was #041e50 at far 17.3 m. Looking up toward the
     shore, where the ocean shader and terrain_overhaul's shelf cutout BOTH
     discard over dry land, that left a 9-row hole through which the dome drew
     (239,240,239) across a water column reading (6,112,190): the owner's
     "fake horizon" line, tracing the coastline. One CBZ.skySync() moved the
     canvas to (5,31,81) and those rows to (6,113,190) — the water, to within
     4/255.

     WHAT THE SKY READS IS NOT WHAT WE WROTE, AND THAT IS THE WHOLE BUG. The
     first cut of this fix forced a repaint from the main pass (CBZ.skySync at
     order 99.6). It did not hold, for a reason worth writing down:
     core/daynight.js runs at ORDER 2 and its last act is
     `scene.fog.color.copy(fogC)` (daynight.js:161) — the DAY colour, copied
     onto whatever Fog object is installed, which while you are under is OURS.
     So the real per-frame order is:

        order  2   daynight   myFog.color := the above-water day colour
        order 99   sky.js     reads THAT, repaints the dome above-water
        order 99.6 us         myFog.color := the water colour (too late)

     The fog the WORLD renders with is correct, because we get the last word
     before the frame is drawn. The fog the SKY was painted from is wrong every
     single frame, because it reads in the gap between daynight's write and
     ours. A forced repaint at 99.6 only papers over that, and it must be
     throttled or it refills a 1024x512 canvas at 60Hz — so it loses the race
     roughly five frames in six. MEASURED, and it is why this is the second
     cut: one tick put the canvas at (5,31,81), and twenty ticks later it was
     back at (186,200,207) with the line intact.

     SO DO NOT FIGHT THE SKY — GIVE IT THE RIGHT VALUE TO READ. One tiny pass
     at order 98.9 re-asserts the colour we computed last frame, immediately
     BEFORE sky.js looks at it. sky.js then paints the water colour through its
     OWN moved-test and its OWN 100 ms throttle; we force nothing, so there is
     no repaint storm to guard against and no second throttle to tune. It is
     one Color.copy per frame while submerged and nothing at all otherwise.

     Surfacing needs no help: exitFog puts the real Fog back, daynight writes
     the day colour to it, and sky.js's own moved-test sees a large jump and
     repaints on its next tick. */
  let fogCReady = false;
  CBZ.onAlways(98.9, function () {
    if (CFG.WATER_UW_SKY_SEAM === false || !myFog || !fogCReady) return;
    myFog.color.copy(_fogC);
  });

  // How deep is the camera below the live water surface? <= 0 means above it.
  function eyeDepth() {
    const cam = CBZ.camera;
    if (!cam) return -1;
    cam.getWorldPosition(_eye);
    if (CBZ.cityPools) {
      const depth=CBZ.cityPools.eyeDepth(_eye);
      if (depth>0) return depth;
    }
    // the true surface at the eye's own x,z (world/water_spec.js's one query:
    // the drawn crest, the flood, the drawdown), and whether there is water there
    if (CBZ.waterSurfaceAt) {
      const s = CBZ.waterSurfaceAt(_eye.x, _eye.z, _wsa);
      if (!s.wet) return -1;
      return s.y - _eye.y;
    }
    if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(_eye.x, _eye.z)) return -1;
    const surf = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(_eye.x, _eye.z)
      : (CBZ.waterSeaY ? CBZ.waterSeaY() : (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48));
    return surf - _eye.y;
  }

  // Sample the reference ramp at 0..1. Allocation-free.
  function rampAt(k, out) {
    const t = clamp01(k) * (RAMP.length - 1);
    const i = Math.min(RAMP.length - 2, Math.floor(t));
    const f = t - i, a = RAMP[i], b = RAMP[i + 1];
    out.r = a.r + (b.r - a.r) * f;
    out.g = a.g + (b.g - a.g) * f;
    out.b = a.b + (b.b - a.b) * f;
    return out;
  }

  /* THE MEDIUM. `k` is the one number the whole look hangs off, and it was
     WEIGHTED THE WRONG WAY ROUND (2026-08-25).

     It used to be `0.66 * basin + 0.34 * dive` over a 26 m eye scale, i.e. the
     colour was almost entirely a function of how deep the SEABED is and barely
     a function of how deep YOU are. The reasoning was sound for the two city
     reference photographs it was tuned on (both taken a few metres down, one
     over sand and one over the abyss). It is wrong the moment anyone actually
     descends: the owner's shark refs are the same water at two eye depths —
     bright sunlit blue near the surface, dark desaturated blue-green twelve
     metres down — and the old weights moved `k` by 0.16 across that whole dive.
     Diving did essentially nothing to the picture.

     THE REBALANCE, and why it is not just "swap the numbers". What the eye
     reads horizontally underwater is two separate things:
       * how much sunlight has survived the water ABOVE you — that is `dive`,
         and it is the term that must dominate, because it is the only one that
         changes when you swim down;
       * whether there is a bright bottom close enough to bounce light back —
         that is `1 - basin`, and it is what keeps a sandbar turquoise no matter
         what. Its influence has to FADE as you leave it behind, which is what
         the negative cross term does.

           k = 0.40 * basin + 0.72 * dive - 0.14 * basin * dive

     Solved so the approved CITY deep frame is arithmetically unchanged: at the
     open-ocean anchor (62 m bed, 11 m eye) this is 0.799 against the old 0.800.
     The city's shallows come out LIGHTER (a 30 m bed at 4 m eye: 0.49 against
     0.62 — which is the direction ref 3 wanted anyway), and a dive over the
     island's shelf finally goes dark: 12 m down over 25 m of water is 0.75,
     where the old weights gave 0.35.

     Then: the day factor (a night dive really is black), the inland-lake green
     shift, and a gentle Beer-Lambert trim on the eye depth alone. Writes into
     `out` (r,g,b in 0..1) — allocation-free. */
  const _tint = { r: 0, g: 0, b: 0 };
  function medium(eyeDepth, bedDepth, murk, inland, day, out) {
    const basin = smoothstep(BASIN_LIGHT, BASIN_DARK, bedDepth);
    const dive = clamp01(eyeDepth / DIVE_DARK);
    const k = clamp01(basin * 0.40 + dive * 0.72 - basin * dive * 0.14);
    rampAt(k, out);
    // spectral trim — red first, over the metres the eye itself has descended
    const e = Math.max(0, eyeDepth) * murk;
    out.r *= Math.exp(-EXT_R * e) * day;
    out.g *= Math.exp(-EXT_G * e) * day;
    out.b *= Math.exp(-EXT_B * e) * day;
    if (inland > 0) {   // a lake is green water, not blue water
      out.r += (LAKE_LIGHT.r * day - out.r) * inland * 0.55;
      out.g += (LAKE_LIGHT.g * day - out.g) * inland * 0.55;
      out.b += (LAKE_LIGHT.b * day - out.b) * inland * 0.55;
    }
    return k;
  }

  /* THE SIGHTING RANGE OF THIS WATER, AT THIS EYE, RIGHT NOW.
     Allocation-free: writes into `out` and returns it.

       out.c/kd    the medium's optics here (1/m)
       out.eps     the threshold contrast the eye is working at right now
       out.lum     nadir adaptation luminance at the eye (cd/m^2)
       out.r0      the LEVEL sighting range, metres  =  ln(C0_LEVEL/eps) / c
       out.aniso   \  the two floats the fog shader needs. See below.
       out.sil     /

     WHAT DEPTH IS ALLOWED TO DO. Nothing to `c` — it is the same water.
     Duntley's equation has no depth term in it at all; depth enters ONLY
     through the eye, by changing which adaptation luminance you are working
     at. Beam attenuation is measured to be near depth-invariant (Tyler's Lake
     Pend Oreille profile moves ~12% over 5-55 m), and in clear open ocean it
     usually DROPS below the mixed layer.

     So the range shortens with depth exactly as much as the water's own Kd
     says it should, and no more. Run the numbers and that turns out to be
     almost nothing where it matters: in clear sea in full sun the nadir
     luminance does not reach the Weber knee until about 170 m down, so the
     level range at 5 m and at 30 m is NUMERICALLY IDENTICAL. In a lake
     (Kd 0.22) the knee arrives at 35 m; at night it is already past before you
     get wet. That is the whole "it gets darker, not foggier" claim, and it is
     the reason the old 40 -> 16 m ramp had to go.

     THE TWO SHADER FLOATS. The full range law is
         R(u) = ln(|C0(u)| / eps) / (c - Kd*u)
     which is not linear in u, and the fog shader gets one multiply on the path
     length. So the CPU solves the law at u = +1 and u = -1 and hands over the
     two coefficients of the shader's own shape,
         m(u) = (1 - aniso*u) * (1 + sil * max(0, -u))
     which is exact at u = -1, 0, +1 and monotone in between. `aniso` carries
     the medium's own anisotropy plus the small upward contrast bonus; `sil`
     carries the DOWNWARD penalty, which is where the C0 asymmetry nearly all
     lives (looking down at a countershaded animal over the deep is the one
     direction where camouflage actually works). */
  /* ============================================================
     THE PLAYABILITY LAYER — AND IT IS A DEPARTURE, LABELLED AS ONE.

     OWNER (2026-09-01): "underwater my shark can't see a shark 20 feet ahead
     that's dumb I want to see farther."

     Everything above this block is physics with citations attached, and it is
     RIGHT: clear tropical water really does close at ~38 m, and a countershaded
     animal seen from above really is worth about C0 = 0.2. The trouble is that
     this is a game about hunting other animals, and three of those correct
     numbers multiply into a sea where the thing you are hunting does not exist
     until it is inside your jaw. Measured on the live page before this change:

       daylight, looking level          33.4 m      fine
       daylight, looking DOWN at a shark 17.5 m     the pose the game is played in
       full dark, looking level         ~17 m
       full dark, looking DOWN          ~4.7 m      <- twenty feet. the complaint.
       the surf band, any light          ~2.9 m     <- and this is the shore, where
                                                       most of the hunting happens

     So the physical constants are left exactly as they are, with their papers
     still true next to them, and the three that erase the game are overridden
     HERE where the departure is visible and named. Changing EPS_MAX in place
     would have quietly turned Blackwell's citation into a lie.

       C0_DOWN 0.20 -> 0.55. The single biggest term, and the most defensible
       to move: 0.2 is an IDEALLY countershaded body against unlit gloom, and
       these animals are lit by the scene, moving, and edged with fins that
       break their own silhouette. Duntley's own bracket for a real target is
       wide; 0.55 sits inside it and stops the sea from swallowing the prey.

       EPS_MAX 0.45 -> 0.055. The scotopic branch is allowed to raise the
       threshold contrast 55x, which is what turns night into four metres. A
       dark sea should be DIM, not blind — you are a shark, and the game is
       still playable at 3am. 0.055 is ~7x the daylight threshold, so night is
       still markedly shorter-sighted, just not a blindfold.

       GAIN 1.35 on the solved range, flat. The owner asked to see farther in
       general, not only at night, and this is the honest way to say "the
       simulation is calibrated for a human diver deciding whether a thing is
       THERE, and a player needs to decide what it is DOING."

     And a FLOOR, because no lighting or water type should be allowed to put
     the range inside the animal. 10 m is still by far the murkiest water in
     the game (against 45 m of open sea) and it keeps the surf readable as
     milk without making the shore unplayable. */
  const PLAY_C0_DOWN = 0.55, PLAY_EPS_MAX = 0.055, PLAY_GAIN = 1.35, PLAY_FLOOR = 10;

  function sightRange(eyeDepth, bedDepth, inland, sun01, out) {
    const stir = 1 - smoothstep(SURF_STIR, SURF_CLEAR, bedDepth);
    let c = C_SEA + (C_SURF - C_SEA) * stir;
    let kd = KD_SEA + (KD_SURF - KD_SEA) * stir;
    let gain = GAIN_SEA + (GAIN_SURF - GAIN_SEA) * stir;
    if (inland > 0) {
      c += (C_LAKE - c) * inland; kd += (KD_LAKE - kd) * inland;
      gain += (GAIN_LAKE - gain) * inland;
    }
    /* THE CLARITY GAIN (see the block by the Jerlov table). Blended on the
       same two mixes as c and Kd so the wash stays the wash, and applied to
       BOTH so Kd/c — the whole up/down asymmetry — comes out unchanged. */
    c /= gain; kd /= gain;

    // Adaptation luminance at the eye, and the threshold contrast that buys.
    const E = E_NIGHT + (E_NOON - E_NIGHT) * Math.pow(clamp01(sun01), E_SHAPE);
    const L = Math.max(1e-7, R_INF * E * Math.exp(-kd * Math.max(0, eyeDepth)) / Math.PI);
    const eps = L >= EPS_KNEE ? EPS_DAY
      : Math.min(PLAY_EPS_MAX, Math.max(EPS_DAY,
          EPS_SEE * (EPS_SCOTO_A * Math.pow(L, -0.25) - EPS_SCOTO_B)));

    // ln(C0/eps) at the three anchors — the numerator of R at each.
    const aUp = Math.log(C0_UP / eps), aLv = Math.log(C0_LEVEL / eps);
    const aDn = Math.log(Math.max(1.02, PLAY_C0_DOWN / eps));   // never let it go negative
    const k = kd / c;
    // R(+1)/R(0) and R(-1)/R(0), from the full law.
    const up = (aUp / aLv) / Math.max(0.35, 1 - k);
    const dn = (aDn / aLv) / (1 + k);
    // ...solved back into the shader's two coefficients.
    const aniso = Math.max(0, Math.min(0.65, 1 - 1 / Math.max(1.0001, up)));
    const sil = Math.max(0, Math.min(2.5, 1 / Math.max(0.05, (1 + aniso) * dn) - 1));

    out.c = c; out.kd = kd; out.eps = eps; out.lum = L;
    out.aniso = aniso; out.sil = sil;
    out.r0 = Math.max(PLAY_FLOOR, (aLv / c) * PLAY_GAIN);
    return out;
  }
  const _sight = { c: C_SEA, kd: KD_SEA, eps: EPS_DAY, lum: 700, aniso: 0.36, sil: 0.40, r0: 36 };
  // The shader's own path-length shape, so a tool and a pixel cannot disagree.
  function sightMul(aniso, sil, u) {
    const uu = u < -1 ? -1 : (u > 1 ? 1 : u);
    return Math.max(0.30, (1 - aniso * uu) * (1 + sil * Math.max(0, -uu)));
  }

  /* THE MEASUREMENT SEAM. Everything that wants to reason about "can this be
     seen from here" — tools/shark-sight-check.mjs, the ba preset, and
     modes/shark_sim.js deciding how far out an arrival has to be to go
     unwatched — asks this instead of re-deriving the model. rangeAt(u) is the
     shader's own formula, so a tool and a pixel cannot disagree. */
  CBZ.waterSight = {
    get r0() { return _sight.r0; },
    get aniso() { return submerged ? _sight.aniso : 0; },
    get sil() { return submerged ? _sight.sil : 0; },
    get c() { return _sight.c; },
    get kd() { return _sight.kd; },
    get eps() { return _sight.eps; },
    get lum() { return _sight.lum; },
    // How far you can see a body whose direction from the eye has upward
    // component u. Above water this is the mode's own fog far, unchanged.
    rangeAt: function (u) {
      const far = (CBZ.scene && CBZ.scene.fog && CBZ.scene.fog.far) || _sight.r0;
      if (!submerged) return far;
      return far / sightMul(_sight.aniso, _sight.sil, u);
    },
    // The longest sight line this water has, i.e. straight up. What a spawner
    // must clear if its arrivals are to go unwatched.
    maxRange: function () { return CBZ.waterSight.rangeAt(1); },
  };

  function rgb(t, a) {
    return "rgba(" + Math.round(Math.max(0, Math.min(1, t.r)) * 255) + "," +
      Math.round(Math.max(0, Math.min(1, t.g)) * 255) + "," +
      Math.round(Math.max(0, Math.min(1, t.b)) * 255) + "," + a + ")";
  }

  // The screen row (0..100 %) of the real waterline, by PROJECTING a point on
  // the live surface a few metres ahead through the live camera. Returns <0
  // when the line is above the viewport (i.e. you are fully under).
  function waterlineRow(surfY) {
    const cam = CBZ.camera;
    if (!cam) return -1;
    // 5m ahead along the camera's own forward vector, snapped to the surface.
    const e = cam.matrixWorld.elements;
    const fx = -e[8], fz = -e[10];
    const fl = Math.hypot(fx, fz) || 1;
    _probe.set(_eye.x + (fx / fl) * 5, surfY, _eye.z + (fz / fl) * 5);
    _probe.project(cam);
    if (!Number.isFinite(_probe.y)) return -1;
    return (1 - _probe.y) * 50;      // NDC +1 (top) -> 0%, -1 (bottom) -> 100%
  }

  /* THE LENS GOING THROUGH THE FILM — not a body hitting the sea.

     This used to be `CBZ.waterSplashAt(eye, 1.0)`, and waterSplashAt's contract
     is `{ kind: "body", mass: 78 }` — a SEVENTY-EIGHT KILOGRAM DIVER, thrown a
     full crown, a rebound jet and a settling ring, at the CAMERA's position, on
     the frame the CAMERA crossed the waterline. Two things were wrong with it:

       • it double-counted. A swimmer going in already fires its own body hit
         from city/swim.js's enterWater on the frame the swimmer enters; this
         fired a second, identical splash a few frames later when the eye
         followed the head down.
       • on a SHARK it was the owner's complaint. A chase camera trails the
         animal, so the lens goes under whole frames after the body does —
         MEASURED (tools/splash-timing-check.mjs, ridden megalodon): the
         animal's entry crossing fired on frame 36 and this fired a second
         full-size splash on frame 57. Twenty-one frames later. A splash with
         nobody in it, going off in the wake.

     What is physically here is a lens passing through a film of water: droplets
     across the glass and a dimple, nothing more. The BODY's splash is owned by
     whoever owns the body. */
  function lensBreak() {
    if (typeof CBZ.waterEmit !== "function") return;
    const cam = CBZ.camera;
    if (!cam) return;
    const free = typeof CBZ.waterEmitFree === "function" ? CBZ.waterEmitFree() : 40;
    const n = Math.max(4, Math.min(12, Math.round(free * 0.12)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283185307;
      const r = 0.10 + Math.random() * 0.32;
      CBZ.waterEmit({
        x: _eye.x + Math.cos(a) * r, y: _eye.y + 0.05 + Math.random() * 0.18, z: _eye.z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.5 + Math.random() * 1.1),
        vy: 0.9 + Math.random() * 2.0,
        vz: Math.sin(a) * (0.5 + Math.random() * 1.1),
        size: 0.06 + Math.random() * 0.07, grow: -0.02,
        ttl: 0.28 + Math.random() * 0.3, alpha: 0.85,
      });
    }
    CBZ.waterEmit({ x: _eye.x, y: 0, z: _eye.z, ride: true, ring: true,
      size: 0.3, grow: 1.6, ttl: 0.55, alpha: 0.5 });
  }

  // ============================================================
  //  MAIN PASS
  // ============================================================
  // Order 99.6: after core/daynight.js (2) has set the fog colour, after
  // systems/weather.js (90/91) has tinted it, after city/world.js's sea tick
  // (93), city/mode.js's per-frame fog range write (94) and core/sky.js (99)
  // have read it — so nothing overwrites us in the same frame. onAlways,
  // because the water keeps existing while paused.
  CBZ.onAlways(99.6, function (dt) {
    wrapSfx();                        // lazy-retry until audio.js has published
    const scene = CBZ.scene;
    if (!scene) return;
    const g = CBZ.game;
    // "Is there water in this world", not "is this the city". The survival
    // island is water too — its sea is the same surge-driven surface — and this
    // whole treatment was dark there purely because the ONE oracle below
    // (cityWaterAt / citySeaHeightAt, via eyeDepth) only answered for the city.
    // world/water_survival.js makes it answer for both; this is the gate that
    // was keeping the answer from being asked.
    const gone = off() || !g || !(CBZ.waterModeOn ? CBZ.waterModeOn() : g.mode === "city");

    const depth = gone ? -1 : eyeDepth();
    // A little hysteresis so a crest rolling past the eye cannot strobe the
    // whole treatment on and off frame by frame.
    const want = submerged ? depth > 0.0 : depth > 0.06;

    if (want && !submerged) {
      submerged = true;
      ensureDom();
      buildFx();
      enterFog(scene);
      if (fxRoot) fxRoot.visible = true;
      lensBreak();
    } else if (!want && submerged) {
      submerged = false;
      exitFog(scene);
      hideFx();
    }

    // Fade the tint in/out rather than snapping; ~0.22s each way.
    const target = submerged ? 1 : 0;
    const step = Math.min(1, (dt || 0.016) * 5.5);
    shown += (target - shown) * step;
    if (shown < 0.002) shown = 0;
    // The audio muffle rides its own slightly slower ramp (~0.28s), so the
    // world does not go dull the instant a wave laps your ear.
    muffle += (target - muffle) * Math.min(1, (dt || 0.016) * 3.6);
    if (muffle < 0.004) muffle = 0;

    // what is in the water at the eye, and how fast it is going
    readMurk(gone ? -1 : depth, dt);
    torrent = shown * smoothstep(0.7, 4.0, flowSpd);
    const hearing = !!(g && g.state === "playing") && CFG.WATER_MUFFLE !== false;
    if (CBZ.audioUnderwater) CBZ.audioUnderwater(hearing ? muffle : 0, murkK);
    if (CBZ.torrentVoice) CBZ.torrentVoice(hearing ? torrent : 0, hearing ? torrent * (0.35 + 0.65 * murkK) : 0);

    // THE GROUND MUST TAKE THE WATER'S COLOUR. world/terrain_overhaul.js dials
    // fog down to 12% on the backdrop/shelf tiles so distant ranges recede
    // properly in air; underwater that left the seabed shaded as if it were a
    // metre away and it read as a flat pale sheet nine metres down. Ease the
    // scale to 1 on the same ~0.22 s ramp as the tint, so the bottom fogs into
    // the medium exactly like everything else and surfacing restores every
    // consumer's authored dial.
    if (CBZ.terrainFogScaleSubmerged) CBZ.terrainFogScaleSubmerged(shown);

    // THE LIGHT GOES DOWN WITH THE EYE. Order 99.6 is after every mode's own
    // light writer (survival.js @93, city/mode.js @94, core/gfx.js @94.5), so
    // this always scales a fresh authored value — see driveLight's note.
    driveLight(depth, shown);

    breathVignette();
    // Nothing below costs anything unless the treatment is on screen. `_eye`
    // is only current when eyeDepth() ran this frame, so never read it here
    // on a frame we skipped.
    if (!submerged && shown <= 0.002) {
      if (overlay && overlay.style.display !== "none") overlay.style.display = "none";
      // Dry: the fog goes back to being a sphere. This is the ONLY value at
      // which a dry frame is bit-identical to the pre-anisotropy build.
      if (CBZ.setFogAniso) CBZ.setFogAniso(0, 0);
      return;
    }

    const d01 = Math.max(0, Math.min(1, depth / BLACKOUT));
    const day = CBZ.dayness != null ? (0.16 + 0.84 * CBZ.dayness) : 1;
    const inland = CBZ.waterInlandFactorAt ? CBZ.waterInlandFactorAt(_eye.x, _eye.z) : 0;
    // THE WATER COLUMN UNDER THE EYE. This is the number the whole look is
    // graded by, and it is the same one city/swim.js clamps the swimmer
    // against and world/terrain_overhaul.js draws the bed from — so the
    // colour, the floor and the collision are one story. (The old code asked
    // cityWaterDepthAt directly and then made the shallows MURKIER, which is
    // backwards: shallow water over sand is the clearest water there is.)
    const bedDepth = CBZ.citySeaBedDepthAt ? CBZ.citySeaBedDepthAt(_eye.x, _eye.z)
      : (CBZ.cityWaterDepthAt ? CBZ.cityWaterDepthAt(_eye.x, _eye.z) : 24);
    // MURK is now ONLY the lake term. The open sea is clean water; how far you
    // can see in it is the fog RANGE below, not a density fudge.
    const density = 1 + (MURK_LAKE - 1) * inland;
    kDepth = medium(Math.max(0, depth), bedDepth, density, inland, day, _tint);
    /* THE SIGHTING RANGE, solved from the same three facts the colour is
       graded on — but through the optics, not through the grade. `shown` fades
       the anisotropy in over the same 0.22 s as everything else, so breaking
       the surface does not snap the far field sideways. */
    sightRange(Math.max(0, depth), bedDepth, inland,
      CBZ.dayness != null ? CBZ.dayness : 1, _sight);
    /* NOT MULTIPLIED BY `shown`. These two are properties of the WATER, so
       they are constant for a whole dive and setFogAniso's program walk costs
       nothing in steady state — where easing them in would have made the walk
       run on every frame of the transition for no visible gain, since the fog
       RANGE itself switches instantly at the surface crossing anyway. */
    /* THE SUSPENSION (see THE FLOOD IS NOT THE SEA): the colour, the range
       and the grade all go to the mud by the same murkK, after the clear-water
       solve, so a plume's edge eases between the two. */
    if (murkK > 0) {
      const dl = day * (0.10 + 0.90 * Math.exp(-Math.max(0, depth) / 1.3));
      _tint.r += (MURK_C.r * dl - _tint.r) * murkK;
      _tint.g += (MURK_C.g * dl - _tint.g) * murkK;
      _tint.b += (MURK_C.b * dl - _tint.b) * murkK;
      const r = MURK_R_THIN + (MURK_R_THICK - MURK_R_THIN) * smoothstep(0.3, 0.95, murk);
      _sight.r0 += (r - _sight.r0) * murkK;
      _sight.aniso *= 1 - murkK; _sight.sil *= 1 - murkK;
      kDepth += (1 - kDepth) * 0.6 * murkK;
    }
    if (CBZ.setFogAniso) CBZ.setFogAniso(submerged ? _sight.aniso : 0, submerged ? _sight.sil : 0);
    // SURFACE-FROM-BELOW (ref 5): looking up toward the sun, the ceiling is
    // bright and rippling; looking down or out, it is not. One dot product,
    // faded out by the eye's own depth and by the day.
    const el = clamp01(camElevation());
    glow = Math.pow(el, 1.35) * (1 - d01 * 0.85) * day * (1 - inland * 0.6) * (1 - murkK);

    if (overlay) {
      const vis = submerged || shown > 0.002;
      if (overlay.style.display !== (vis ? "block" : "none")) overlay.style.display = vis ? "block" : "none";
      if (vis) {
        // Shallow turquoise is a LIGHT veil; deep navy is a heavy one.
        // HOW HEAVY THE VEIL IS. 0.60 + 0.36k put a 64%-opaque sheet over a
        // sandbar, which is what turned a cream bottom into a grey one — in
        // ref 3 the near sand is very nearly its own colour and only the
        // DISTANCE goes turquoise, and distance is the fog's job, not the
        // overlay's. Through the deep k (~0.8) this still evaluates to the
        // shipped 0.888; at k = 0.1 it is 0.43 instead of 0.64.
        /* THE VEIL MUST NOT BE THE PICTURE (2026-08-29). At the deep k this
           evaluated to 0.96, which means the RENDERED FRAME — the sea, the
           bed, the other sharks — reached the screen at four percent strength
           and everything else you were looking at was a DOM gradient. That was
           survivable while the fog range was 16 m, because at 16 m everything
           past a body length was already the medium's own colour and the
           overlay was painting over a flat frame anyway. It is not survivable
           now: the whole point of the range rework above is that an animal at
           twenty metres has contrast again, and a 96% wash spends it.

           A veil is path radiance, and path radiance is a function of
           DISTANCE, which a screen-space div cannot know. So the division of
           labour is: the FOG owns distance (it already converges on exactly
           this colour), and the overlay owns only the two things fog cannot
           express — the vertical shape of the column (bright ceiling, dark
           floor) and the near-field tint that says you are inside a medium.
           Both of those survive at 0.72; at 0.96 they were the entire image.

           HOW FAR DOWN, MEASURED RATHER THAN GUESSED. Duntley says a body at
           18 m in this water keeps exp(-c*18) = exp(-2.29) = 10% of its
           inherent contrast, and 10% is far above the ~2% an eye needs. The
           veil then multiplies THAT: at 0.96 it left 0.4%, invisible; at 0.72
           it leaves 2.8%, right on the threshold; at 0.45 it leaves 5.5%,
           which is comfortably seen. So 0.45 is not a taste call — it is the
           largest veil that does not spend the range this wave just bought.

           The ramp's SHALLOW end barely moves (k = 0.1 gives 0.35 against the
           old 0.43), because the shallows were never the problem: this only
           reshapes the deep end, where the sheet had reached 96%. */
        // in the mud the veil IS most of the picture: there is nothing past a
        // metre to keep contrast for
        const veil = Math.min(0.45, 0.30 + kDepth * 0.46);
        overlay.style.opacity = String((veil + (0.80 - veil) * murkK) * shown);
        if (rays) rays.style.opacity = String(Math.max(0, 0.34 - d01 * 0.34) * shown * (1 - murkK));
        paintOverlay(depth, kDepth);
      }
    }

    if (!submerged || !myFog) return;

    if (fxRoot) {
      fxRoot.visible = true;
      const surf = _eye.y + depth;
      driveFx(_eye.x, _eye.z, surf, Math.max(0, depth), day, _tint);
    }

    // Adopt a foreign write (core/quality.js changing tier mid-dive, or
    // city/mode.js's per-frame range write at order 94) so surfacing restores
    // the CURRENT range instead of the pre-dive one.
    if (lastNear >= 0 && (myFog.near !== lastNear || myFog.far !== lastFar)) {
      savedNear = myFog.near; savedFar = myFog.far;
    }

    /* Quality tiers scale the whole world's view distance. Underwater that
       lever buys almost nothing — the seabed and the animals are drawn by
       their own LOD, not by the fog range, so a shorter slab saves fill and
       little else — while it costs the player exactly the thing this wave is
       about. 0.62 turned a 26 m sea into a 16 m one on the tier most phones
       land in, which is where the complaint came from. Narrowed to 0.85: the
       lowest tier still concedes something, and it is 3 m rather than 10. */
    const q = CBZ.qScale ? CBZ.qScale(0.85, 1.0) : 1;
    // The FOG colour is the medium, warmed toward the surface glow by how far
    // up you are looking. THREE.Fog carries one colour, so this is where the
    // "bright ceiling" reaches the geometry — the DOM gradient in paintOverlay
    // carries the part with a vertical shape. No post pass, no second render.
    // Kept low ON PURPOSE. Fog colour is applied to EVERY distant fragment, so
    // a large glow blend does not read as "a bright ceiling up there" — it
    // reads as haze over the entire frame. The ceiling's shape belongs to the
    // DOM gradient below; this is only the light it spills onto geometry.
    const gm = glow * 0.30;
    _fogC.setRGB(
      _tint.r + (SURFACE_GLOW.r * day - _tint.r) * gm,
      _tint.g + (SURFACE_GLOW.g * day - _tint.g) * gm,
      _tint.b + (SURFACE_GLOW.b * day - _tint.b) * gm);
    myFog.color.copy(_fogC);
    fogCReady = true;              // _fogC is now a real colour for the 98.9 pass
    // ...and an empty pixel falls back to the water rather than to daylight.
    if (CFG.WATER_UW_SKY_SEAM === false || depth < 0.9) releaseSky(scene);
    else { _bgC.copy(_fogC); holdSky(scene); }
    // Visibility by `k`, not by eye depth: a metre under the surface in a 60 m
    // trench is already dark blue with the far wall gone, and ten metres down
    // over a sandbar still reads the bottom (ref 3).
    /* THE RANGE IS THE WATER'S, NOT THE COLOUR GRADE'S. `far` is now R0 out of
       sightRange() — a horizontal sighting range solved from this medium's own
       beam attenuation — and the DIRECTION half of Duntley's law lives in the
       shader, where it can be evaluated per fragment against the actual
       bearing of the thing you are looking at.

       WHAT WAS HERE BEFORE, AND WHY BOTH HALVES OF IT WERE WRONG:
         `farK` ramped 40 -> 16 m off `kDepth`, the COLOUR grade, which is 72%
         the eye's own depth. Diving thickened the water. It does not.
         `(1 + glow*0.9)` was a look-up bonus keyed on WHERE THE CAMERA POINTS
         and faded out by (1 - d01*0.85), i.e. it switched itself off exactly
         as you went deep — the one place the upward advantage is largest. And
         being a camera-pitch term it could not help at all with the owner's
         actual case: a shark 20 m above you and 15 m out, while you look
         level, is at u = 0.8 and should be the most visible animal in the sea.
         The shader's per-fragment u gives it that; a camera scalar never could.
       The lake divisor is gone from here too: murk is now inside `c`, where it
       belongs, so it shortens the range through the physics instead of through
       a post-multiply. */
    myFog.far = _sight.r0 * (q + (1 - q) * murkK);
    /* THE FIRST FEW METRES OF WATER ARE GLASS (2026-08-25). `near` was a flat
       0.4 m, which means smoothstep started eating a body the moment it left
       the lens: at the phone's own tier (far ~17 m) the ridden shark four to
       eight metres ahead was already 12-45% dissolved into the medium, and
       that is the rest of the owner's "the shark is BLUE". None of the
       reference photographs behave that way — clear water is glass at close
       range and only the DISTANCE hazes; the great white at six metres in the
       master reference is at full contrast against a dark column.

       So `near` becomes a fraction of the range instead of a constant. It is
       tied to `far` and not fixed in metres because "how far can you see"
       already varies 40 m to 16 m across this file's own ramp, and a constant
       near that reads as clear in the shallows would be most of the deep's
       entire visible range. At 0.22:
         shallow (far 40)  clear to  8.8 m, closed by 40 m
         mid     (far 24)  clear to  5.3 m, closed by 24 m
         deep    (far 16)  clear to  3.5 m, closed by 16 m
       FAR IS UNTOUCHED, so nothing about the far field moves: everything at
       25 m and beyond still closes into exactly the dark blue he approved.
       This only reshapes the curve between the lens and the haze.

       0.15 AND NOT 0.22, on the second pass: 0.22 also unfogged the SHELF at
       twelve metres, and a bed that reads lighter than the water above it is
       the exact "light blue under" the owner rejected. 0.15 keeps the first
       few metres glass (a body at 6 m is 7% fogged where it used to be 19%)
       and hands the mid-field back to the medium. */
    myFog.near = myFog.far * 0.15;
    lastNear = myFog.near; lastFar = myFog.far;
  });

  // How far UP the camera is looking: +1 straight at the surface, 0 level,
  // -1 straight at the bed. The camera's world matrix third column is its
  // +Z (backward) axis, so forward.y is -e[9].
  function camElevation() {
    const cam = CBZ.camera;
    if (!cam) return 0;
    return -cam.matrixWorld.elements[9];
  }

  // The screen row (0..100 %) of the eye-level HORIZON. Seen from under a flat
  // surface this is exactly where the water ceiling stops and the open column
  // begins, so it is the anchor the brightness gradient hangs on. Projecting a
  // far point at the eye's OWN height gets it right for any pitch and roll
  // without a single trigonometric assumption about the lens.
  function horizonRow() {
    const cam = CBZ.camera;
    if (!cam) return 50;
    const e = cam.matrixWorld.elements;
    const fx = -e[8], fz = -e[10];
    const fl = Math.hypot(fx, fz);
    if (fl < 1e-4) return camElevation() > 0 ? 100 : -100;   // straight up/down
    _probe.set(_eye.x + (fx / fl) * 900, _eye.y, _eye.z + (fz / fl) * 900);
    _probe.project(cam);
    if (!Number.isFinite(_probe.y)) return 50;
    return (1 - _probe.y) * 50;
  }

  // The tint gradient is rebuilt from the live extinction colour, and CLIPPED
  // at the projected waterline so straddling the surface reads as half in,
  // half out. Both writes are change-gated: a CSS background string is not
  // something to hand the style engine 60 times a second for no reason.
  const _c1 = { r: 0, g: 0, b: 0 }, _c2 = { r: 0, g: 0, b: 0 }, _c3 = { r: 0, g: 0, b: 0 };
  function paintOverlay(depth, k) {
    const surfY = _eye.y + depth;
    // The projected waterline is only trustworthy while the eye is genuinely
    // AT the surface. Deeper (or looking straight down, where the probe falls
    // behind the camera and the projection flips) the line is off-screen by
    // definition, so the tint simply covers everything.
    let row = 0;
    if (depth > 0 && depth < 1.2) {
      const r = waterlineRow(surfY);
      if (r > 0 && r < 100 && _probe.z < 1) row = r;
    }
    // THE VERTICAL SHAPE (refs 4 and 5). Every one of the photographs is a
    // gradient, not a flat wash: bright where the surface is, saturating
    // downward into the dark. The eye-level horizon is where that turn
    // happens, so the gradient is anchored on the projected horizon row and
    // the top stop is lifted toward the surface glow by how far up you look.
    // Clamped into the visible band so a straight-down view still shows the
    // ordinary bright-to-deep fall rather than a single flat colour.
    let hz = horizonRow();
    if (!(hz > row + 6)) hz = row + 6;
    if (hz > 96) hz = 96;
    // top: the ceiling. Lifted toward SURFACE_GLOW by `glow`, and always a
    // little brighter than the medium so the column has a direction.
    // The baseline lift is deliberately SMALL — a level gaze in ref 5 is
    // nearly as dark at the top of frame as at the bottom, and the old
    // 1.45x+0.18 constant was what kept the deep reading as a bright postcard
    // blue no matter where you looked. Almost all of the brightening is now
    // `gl`, i.e. actually pointing at the surface.
    // THE LIFT IS NOW SCALED BY DEPTH, and that is the shallow wash fixed at
    // its source. A FLAT +0.04/+0.05/+0.07 is nothing on ref 5's near-black
    // navy but it is a bleach on ref 3's light turquoise: at k = 0.1 the tint
    // is already (0.44, 0.81, 0.79), so 1.16x plus the offset clipped the top
    // stop to white and every frame that looked up read pale grey. Both terms
    // are keyed to k, and the coefficients are chosen so that at the deep k
    // (~0.8) they evaluate to the shipped 1.16/1.14/1.12 and 0.040/0.050/0.070
    // EXACTLY — the approved deep frame is arithmetically unchanged.
    const gl = glow, lift = 1.05 + 0.14 * k;
    _c1.r = _tint.r * lift + 0.0500 * k + (SURFACE_GLOW.r - _tint.r) * gl * 0.70;
    _c1.g = _tint.g * lift + 0.0625 * k + (SURFACE_GLOW.g - _tint.g) * gl * 0.70;
    _c1.b = _tint.b * lift + 0.0875 * k + (SURFACE_GLOW.b - _tint.b) * gl * 0.70;
    // mid: the medium itself, at the horizon.
    _c2.r = _tint.r * 0.86; _c2.g = _tint.g * 0.90; _c2.b = _tint.b * 0.96;
    // BOTTOM — the column looking DOWN. 0.24/0.28/0.46 is ref 5's dark
    // corners, and it is right for the deep; over a sandbar it is a lie. In
    // ref 3 the downward view is the BRIGHTEST part of the picture (all that
    // sand throwing light back), so a fixed 76% darkening painted the shallow
    // bed grey-blue no matter how warm its albedo was — and shot 01 looks down.
    // `dkf` reaches 1 by mid depth, so the deep corners are byte-identical and
    // the shallows keep the medium's own turquoise instead of a navy veil.
    const dkf = smoothstep(0.15, 0.55, k);
    _c3.r = _tint.r * (0.78 - 0.54 * dkf);
    _c3.g = _tint.g * (0.80 - 0.52 * dkf);
    _c3.b = _tint.b * (0.92 - 0.46 * dkf);
    /* THE VEIL IS LIGHT OVER SAND AND HEAVY IN THE DEEP, on every stop — and
       since 2026-08-25 it also LEANS. Owner, on the master reference: "color
       bands should be gradient darker as it gets deeper — not light blue, dark
       blue, and light blue under." Once the band above stopped painting a
       stripe through the middle, the remaining fault was that this gradient
       was too flat to read as a gradient at all: at the deep k its top stop
       sat at 0.37 and its bottom at 0.80.

       ONLY THE BOTTOM MOVES, and the first cut of this got that wrong. Taking
       the TOP stop down as well (to unveil a near body up there) lightened
       every frame by a lot more than it looked like it would, and it lightened
       it in the one direction the reference photographs will not tolerate: the
       rendered water under this overlay is a pale cyan, because the fog colour
       is a dark navy in LINEAR space and the ACES pass plus the sRGB encode
       lift it a very long way. The overlay is authored in sRGB bytes straight
       off the linear tint, so it is the ONLY layer in the stack whose colour
       is already reference-shaped (red near zero) — thinning it is thinning
       the thing that makes the frame look like the photograph. The near-body
       problem it was aimed at was never this layer's fault anyway; it was the
       veil bug in water_spec.js, and a properly shaded shark carries its own
       contrast straight through a 0.27 veil.
       So the top stop is exactly what shipped and only the bottom leans:
       deep-k spread 0.37->0.80 becomes 0.37->0.88. */
    const bright = rgb(_c1, (0.26 + k * 0.14 + gl * 0.14).toFixed(3));
    const mid = rgb(_c2, (0.36 + k * 0.24).toFixed(3));
    // ...and its WEIGHT. 0.54 at k = 0.1 is a heavy navy sheet laid over a
    // sunlit sandbar; ref 3's downward view is barely veiled at all near the
    // lens and only the DISTANCE goes teal, which is the fog's job. Solved to
    // hit the shipped 0.796 at the deep k (~0.8) exactly.
    const deep = rgb(_c3, (0.36 + k * 0.65).toFixed(3));
    const top = row.toFixed(1);
    const mid1 = (row + (hz - row) * 0.55).toFixed(1);
    const bg = "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0) " + top + "%, " +
      bright + " " + top + "%, " + bright + " " + mid1 + "%, " +
      mid + " " + hz.toFixed(1) + "%, " + deep + " 100%)";
    if (bg !== lastBg) { lastBg = bg; overlay.style.background = bg; }
    if (meniscus) {
      // Only while the eye is genuinely AT the surface — a straddle, not a dive.
      const near = Math.max(0, 1 - Math.abs(depth) / 0.30);
      const op = near * shown;
      if (Math.abs(row - lastLine) > 0.4) { lastLine = row; meniscus.style.top = top + "%"; }
      meniscus.style.opacity = String(op * 0.9);
    }
  }

  // ---- low-air warning -----------------------------------------------------
  // Reads city/swim.js's meter through the published seam. No card, no toast,
  // as the air runs out the hurt cues build (systems/eyes.js: rim, grey, heart)
  // and the view itself stays open: you always see.
  function breathVignette() {
    if (CFG.WATER_BREATH_HUD === false || !CBZ.citySwimState || !CBZ.eyes) return;
    const st = CBZ.citySwimState();
    const b = st && Number.isFinite(st.breath) ? st.breath : 1;
    const under = !!(st && (st.headUnder || submerged));
    const urgency = under ? Math.max(0, Math.min(1, (0.30 - b) / 0.30)) : 0;
    CBZ.eyes.hurt(urgency * 0.9, "air");
  }

  // ============================================================
  //  CAMERA — order 50.5, strictly AFTER systems/camera.js (50)
  // ============================================================
  // camera.js writes the final position and FOV inside ONE function at
  // onAlways(50) and there is no later writer, so hooking just past it means
  // we always see its finished result and can never be clobbered mid-frame.
  let camFov = 0, sway = 0;
  let wobApplied = false;
  const _wobE = new THREE.Euler(0, 0, 0, "YXZ");
  const _wobQ = new THREE.Quaternion(), _wobInv = new THREE.Quaternion(), _wobAfter = new THREE.Quaternion();
  CBZ.onAlways(50.5, function (dt) {
    const cam = CBZ.camera;
    if (!cam) return;
    // last frame's tumble comes back off first if nothing rewrote the lens
    if (wobApplied && cam.quaternion.equals(_wobAfter)) cam.quaternion.multiply(_wobInv);
    wobApplied = false;
    // Our in-world FX live on layer 2. simulation.js's overview takes the
    // camera's mask exclusively (layers.set(1)); only re-enable ours while the
    // camera is in its normal mask, so we never break that.
    if (fxRoot && (cam.layers.mask & 1)) cam.layers.enable(FX_LAYER);

    if (CFG.WATER_CAM_UW === false || off()) { camFov = 0; return; }
    const k = shown;                       // the same 0.22s ease as the tint
    if (k <= 0.002) { camFov = 0; return; }

    // A scoped optic OWNS the lens. Precedence (identical to camera.js's own
    // tail and fpsmode.js's FP block): a fitted gunsmith optic > the lockon
    // scope > everything else. Writing FOV without this check is precisely
    // what re-creates the "fake scope" bug, so we simply stand down.
    const scoped = (CBZ.fpsScopeFov && CBZ.fpsScopeFov()) || (CBZ.cityScopeFov && CBZ.cityScopeFov());
    if (!scoped) {
      // Seed from camera.js's live lens the first frame under, or the ease
      // would run up from 0 and briefly show a telescope.
      if (camFov <= 1) camFov = cam.fov;
      // Water's refractive index magnifies ~1.33x, which reads as a narrower
      // lens. A few degrees is plenty; more feels like a zoom.
      const want = cam.fov - 5.5 * k;
      camFov += (want - camFov) * Math.min(1, (dt || 0.016) * 6);
      if (camFov > 1 && Math.abs(cam.fov - camFov) > 0.01) {
        cam.fov = camFov;
        cam.updateProjectionMatrix();
      }
    } else camFov = cam.fov;

    // A slow neutral-buoyancy drift. Sub-centimetre-to-centimetre offsets, so
    // it can never push the eye through the collision solve camera.js just did.
    sway += (dt || 0.016);
    cam.position.x += Math.sin(sway * 0.53) * 0.035 * k;
    cam.position.y += Math.sin(sway * 0.79 + 1.1) * 0.045 * k;
    cam.position.z += Math.cos(sway * 0.61 + 2.3) * 0.035 * k;
    /* TUMBLED. In fast water the eye is thrown about: a lurch along the
       current, a heave, and a roll and pitch that never settle. Sums of
       incommensurate sines (no allocation, no RNG draw). camera.js rewrites
       the orientation every frame on every rig that matters; for one that
       does not, last frame's tilt is taken back off first, so it can never
       wind up. */
    const tq = torrent * k;
    if (tq > 0.01) {
      const s = sway;
      const n1 = Math.sin(s * 1.73) * 0.55 + Math.sin(s * 3.11 + 1.7) * 0.30 + Math.sin(s * 5.9 + 0.4) * 0.15;
      const n2 = Math.sin(s * 2.07 + 2.2) * 0.55 + Math.sin(s * 3.67 + 0.3) * 0.30 + Math.sin(s * 6.3 + 2.9) * 0.15;
      const n3 = Math.sin(s * 1.31 + 4.1) * 0.6 + Math.sin(s * 4.3 + 1.1) * 0.4;
      const fl = flowSpd > 1e-3 ? 1 / flowSpd : 0;
      const lurch = (0.5 + 0.5 * n3) * 0.16 * tq;
      cam.position.x += flowU * fl * lurch + n2 * 0.06 * tq;
      cam.position.y += n1 * 0.09 * tq;
      cam.position.z += flowV * fl * lurch - n1 * 0.06 * tq;
      _wobE.set(n2 * 0.07 * tq, n3 * 0.05 * tq, n1 * 0.16 * tq);
      _wobQ.setFromEuler(_wobE);
      cam.quaternion.multiply(_wobQ);
      _wobInv.copy(_wobQ).invert();
      _wobAfter.copy(cam.quaternion);
      wobApplied = true;
    }
  });

  // ============================================================
  //  AUDIO MUFFLE — reuse audio.js's existing far-field bus
  // ============================================================
  // systems/audio.js:738 routes any sfx whose opts.dist exceeds FAR_DIST (60)
  // through ensureFarBus(): an 820Hz lowpass + slap delay. That IS a muffle
  // bus; it just happens to be addressed by distance. So while the head is
  // under we hand every diegetic call a distance past the trip point and trim
  // the volume — a genuine lowpass over the whole mix, zero new audio code,
  // zero edits to a file we do not own.
  const FAR_TRIP = 61;
  let sfxWrapped = false;
  function wrapSfx() {
    if (sfxWrapped) return;
    const base = CBZ.sfx;
    if (typeof base !== "function") return;    // audio.js not parsed yet — retry
    if (base._uwMuffleWrapped) { sfxWrapped = true; return; }   // idempotent
    const w = function (name, opts) {
      const m = muffle;
      if (m > 0.35 && CFG.WATER_MUFFLE !== false && CFG.WATER_UNDERWATER !== false) {
        // never mutate the caller's options object — several call sites reuse one
        const o = {};
        if (opts) for (const key in opts) o[key] = opts[key];
        o.dist = Math.max(+o.dist || 0, FAR_TRIP);
        o.volume = (o.volume == null ? 1 : o.volume) * (1 - 0.30 * m);
        return base.call(this, name, o);
      }
      return base.call(this, name, opts);
    };
    // Carry every existing wrapper marker forward, exactly as the explosion
    // wrapper chain rule requires, so a later wrap can still detect its own.
    for (const key in base) { try { w[key] = base[key]; } catch (e) {} }
    w._uwMuffleWrapped = true;
    CBZ.sfx = w;
    sfxWrapped = true;
  }
  wrapSfx();

  // Read-only probes for anything that wants to branch on submersion (audio
  // muffling, oxygen UI, a future post pass). Never a setter.
  CBZ.cityCameraSubmerged = function () { return submerged; };
  CBZ.cityCameraDepth = function () { const d = eyeDepth(); return d > 0 ? d : 0; };
  // How muffled the mix currently is (0..1) — published so a future audio
  // system can read the same ramp instead of re-deriving it.
  CBZ.cityWaterMuffle = function () { return muffle; };
  // What is in the water at the eye (THE FLOOD IS NOT THE SEA): the eased
  // turbidity, its grade weight, the current, and how hard it is throwing you.
  CBZ.waterMurk = function () {
    return { murk: +murk.toFixed(3), k: +murkK.toFixed(3), flowSpeed: +flowSpd.toFixed(2),
      torrent: +torrent.toFixed(3), range: +_sight.r0.toFixed(2) };
  };
  // for tools/shader checks: the grit cloud's material, built on demand
  CBZ._uwSnowMaterial = function () { if (!snow) buildSnow(); return snow.material; };
})();
