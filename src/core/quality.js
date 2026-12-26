/* ============================================================
   core/quality.js — adaptive quality ("smoothmaxx").
   Auto-scales render resolution + shadow detail to hold ~60fps on
   any GPU. Strong devices get full-res crisp shadows; weak ones step
   down quietly instead of dropping frames, and step back up when
   there's headroom — nothing is permanently nerfed.

   CBZ.qualityLocked (default false) lets src/systems/settings.js pin a
   manual tier: sampleFPS() below no-ops while it's true, and
   CBZ.setQualityLevel(n) is the one call the settings panel needs to set
   qLevel + applyQuality() together (capped at the live host-aware
   CBZ.qualityTopTier()). The title screen starts with an explicit, persistent
   Medium preset; Settings can still opt back into adaptive quality.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const renderer = CBZ.renderer, sun = CBZ.sun;

  // With MSAA handling edge aliasing (config.js pixelPlan decides it per
  // machine), a lower pixel ratio looks nearly identical to brute-force
  // supersampling but renders far fewer pixels, so the top tiers are capped
  // lower than the screen. Comparable sharpness, noticeably smoother.
  // Each tier also carries a ped LOD ({ vis, shadow } in world units). The city
  // is DRAW-CALL bound, not pixel bound (full rigs are ~16 calls each), so the
  // single most effective thing a weak tier can do is render FEWER full rigs —
  // pulling in their visibility radius and killing their shadows. Resolution
  // scaling (pr) alone never fixed it because pixels were never the bottleneck.
  // fog  = city fog.far per tier (near scales with it). These are honest view
  //        distances: the world has real distant buildings/coast/terrain now,
  //        so fog is atmosphere rather than a curtain hiding fake skyline art.
  // cull = FULL-DETAIL radius for static city groups (core/farcull.js); beyond
  //        it real buildings continue as one measured instanced skyline draw,
  //        while invisible rooms/windows stop consuming thousands of calls.
  // gfx = the RENDER-REALISM budget (core/gfx.js, core/lights.js,
  //       world/materials.js, world/textures_surface.js all read it via
  //       CBZ.gfxTier). Every field degrades to "exactly what shipped before"
  //       at tier 0, which must stay at least as cheap as it always was:
  //   lightGain  scales the LOGICAL light intensities for the installed tone
  //              map (1.0 = no tone map / no compensation).
  //   exposure   multiplies renderer.toneMappingExposure.
  //   bounce     0..1 scale on the ground-bounce fill (0 = light held at zero).
  //   shadowHalf ortho shadow-frustum HALF-size in world units for city play.
  //              WHAT IT IS SIZED BY (Dec 2026): a post, a bollard, a man, the
  //              trunk of a tree are 0.15 to 0.5 m wide. At 300 m of box on 1024
  //              points (0.29 m each, and as much normal bias) none of them was in
  //              the map, and on 2048 a blur of 2.2 points spread what was over half
  //              a metre: only houses threw a shadow. So a point is 9 to 14 cm in
  //              every tier now and the blur about as wide; the box is smaller, holds
  //              fewer casters, and thins out at its edge (core/renderer.js).
  //              Smaller = far more shadow texels per metre. The old hard-coded
  //              190 gave 0.186 u/texel at 2048; 110 gives 0.107 — 1.7x sharper
  //              contact shadows for free (the map size never changes).
  //   env        attach the PMREM environment to Standard materials.
  //   normals    procedural normal/roughness maps (world/textures_surface.js).
  //   pbr        promote merged Lambert world geometry to Standard + env + the
  //              in-material ground-AO/detail-normal grade (core/gfx.js).
  //   aniso      anisotropic filtering cap for the surface library.
  // ---- DEVICE TIERING (2026-09-27, owner: "very hard to run on my iPad") ----
  // config.js classifies the machine before anything renders. Probe GPU once
  // up front so QUALITY/GFX can size desktop Tier 4 shadows and auto defaults.
  const DEVICE = CBZ.deviceClass || "desktop";
  const MOBILE = DEVICE !== "desktop";
  let GPU = "", MAX_TEX = 4096;
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    GPU = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    const rawMaxTex = +gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (Number.isFinite(rawMaxTex) && rawMaxTex >= 512) MAX_TEX = rawMaxTex;
  } catch (e) {}
  // A desktop whose GPU is an integrated/mobile part (Intel iGPU, Mali, Adreno)
  // starts where an iPad does and lets the auto governor climb. SwiftShader is
  // NOT on this list: every headless tool renders through it and must keep
  // seeing the desktop defaults it was calibrated on.
  const LOW_GPU = !MOBILE && /Intel|Mali|Adreno|PowerVR|Microsoft Basic|llvmpipe/i.test(GPU) && !/SwiftShader/i.test(GPU);
  CBZ.gpuName = GPU;
  CBZ.lowPowerGPU = LOW_GPU;

  const GFX = [
    { lightGain: 1.00, exposure: 1.00, bounce: 0.00, shadowHalf: 190, shadowRadius: 0,   env: false, normals: false, pbr: false, aniso: 1  }, // 0 — no shadow pass at all
    { lightGain: 1.00, exposure: 0.98, bounce: 0.55, shadowHalf: 95,  shadowRadius: 1.0, env: false, normals: true,  pbr: false, aniso: 2  }, // 1
    { lightGain: 1.00, exposure: 1.00, bounce: 0.85, shadowHalf: 105, shadowRadius: 1.3, env: true,  normals: true,  pbr: false, aniso: 4  }, // 2
    { lightGain: 1.00, exposure: 1.02, bounce: 1.00, shadowHalf: 100, shadowRadius: 1.4, env: true,  normals: true,  pbr: true,  aniso: 8  }, // 3
    { lightGain: 1.00, exposure: 1.04, bounce: 1.00, shadowHalf: 110, shadowRadius: 2.0, env: true,  normals: true,  pbr: true,  aniso: 16 }, // 4
  ];

  // 2048 at shadowHalf=110 is already 10.7 cm/texel (center of the 9-14 cm spec)
  // and cuts Tier 4 shadow rasterization fillrate and VRAM by 4x vs 4096.
  const TIER4_SHADOW = (CBZ.CONFIG && CBZ.CONFIG.ULTRA_SHADOW && !MOBILE && !LOW_GPU) ? Math.min(4096, MAX_TEX) : Math.min(2048, MAX_TEX);
  const QUALITY = [
    // Even emergency mode remains legible. The city is dominated by draw
    // submission/shadow work, so crushing DPR to 0.28 blurred the image without
    // reliably moving the bottleneck. Emergency instead disables the sun pass
    // and trims render distance/actors while keeping a sane resolution floor.
    // (a tier's pixel ratio is not in this table: config.js pixelPlan has it, per kind of machine)
    { shadow: 512,  crowd: 180,  ped: { vis: 52,  shadow: 0  }, sunShadow: false, fog: 480,  cull: 260 },  // 0 — Fast preset: crisp, clean horizon
    { shadow: DEVICE === "phone" ? 1024 : 1536, crowd: 360,  ped: { vis: 66,  shadow: 28 }, fog: 680,  cull: 340 },  // 1
    { shadow: DEVICE === "desktop" ? 2048 : 1536, crowd: 520,  ped: { vis: 82,  shadow: 38 }, fog: 920,  cull: 420 },  // 2
    // The actor visibility leak used to spend ~2.3k calls before the scenery
    // was considered. With that fixed, High/Best can show the real skyline and
    // landforms while farcull still rejects geometry only after it is fogged.
    // Aircraft use a wider full-detail bubble and the same measured proxies.
    { shadow: 2048,         crowd: 720,  ped: { vis: 98,  shadow: 42 }, fog: 1250, cull: 440 },  // 3
    { shadow: TIER4_SHADOW, crowd: 1000, ped: { vis: 115, shadow: 50 }, fog: 1650, cull: 520 },  // 4 — full world
  ];
  // Auto-quality ceilings. The player can still pick Best by hand; the
  // governor just never climbs a tablet past Balanced or a phone past Fast.
  const AUTO_TOP = DEVICE === "phone" ? 1 : (DEVICE === "tablet" ? 2 : (LOW_GPU ? 3 : 4));
  const AUTO_START = DEVICE === "phone" ? 0 : ((DEVICE === "tablet" || LOW_GPU) ? 1 : 3);
  const DEVICE_AUTO = MOBILE || LOW_GPU;

  // Published live so any renderer-side system can read the current budget
  // without importing the table. Set before the first applyQuality() below.
  CBZ.gfxTier = GFX[2];
  CBZ.gfxTiers = GFX;
  const QUALITY_LABELS = ["Fastest", "Fast", "Balanced", "High", "Best"];
  const TITLE_PRESETS = { fast: 0, medium: 2, best: 4 };
  // The title makes the tradeoff explicit. Medium is a stable first-run choice;
  // Settings still offers the five fine-grained tiers and an Auto opt-in.
  let qLevel = 2, titlePreset = "medium", applyingTitlePreset = false;
  // Changing DPR/shadow storage can itself hitch. Do not feed that transition
  // back into the sampler and trigger a downgrade cascade.
  let qualitySettlingUntil = 0;

  // ---- manual override (pause-screen Performance↔Quality slider) ----------
  // Default is full auto (the adaptive sampler below). Dragging the slider
  // pins qLevel to the chosen tier and disables auto-adjust entirely — a
  // manual choice should stick, not get silently overridden. Persisted so it
  // survives a reload.
  CBZ.qualityAuto = false;
  CBZ.qualityLocked = true;
  // A weak device boots AUTO at its own starting tier. A choice saved before
  // device tiering existed (the old one-size Medium pin, or a Best tapped on
  // the iPad once) is not honoured there: only a pick stamped with THIS device
  // class (cbz_qualityDevice, written by the title buttons) pins the tier.
  let deviceAuto = DEVICE_AUTO;
  try { if (DEVICE_AUTO && localStorage.getItem("cbz_qualityDevice") === DEVICE) deviceAuto = false; } catch (e) {}
  if (deviceAuto) {
    qLevel = AUTO_START;
    titlePreset = "auto";
    CBZ.qualityAuto = true;
    CBZ.qualityLocked = false;
  }
  CBZ.qualityDeviceAuto = deviceAuto;
  if (!deviceAuto) {
    let hasSaved = false;
    try {
      const savedPreset = localStorage.getItem("cbz_qualityPreset");
      const saved = localStorage.getItem("cbz_qualityLevel");
      if (savedPreset && TITLE_PRESETS[savedPreset] != null) {
        titlePreset = savedPreset;
        qLevel = TITLE_PRESETS[savedPreset];
        hasSaved = true;
      } else if (saved !== null) {
        const n = parseInt(saved, 10);
        if (n >= 0 && n < QUALITY.length) {
          qLevel = n;
          titlePreset = n <= 1 ? "fast" : (n >= 4 ? "best" : "medium");
          hasSaved = true;
        }
      }
    } catch (e) {}
    // Capable desktops with no saved user override boot at High (Tier 3) with
    // Auto enabled so they get full PBR + sharp shadows and auto-climb to Tier 4.
    if (!hasSaved && !MOBILE && !LOW_GPU) {
      qLevel = 3;
      titlePreset = "auto";
      CBZ.qualityAuto = true;
      CBZ.qualityLocked = false;
    }
  }

  // The title card says what the machine is running, even when nobody chose:
  // under auto the nearest preset lights up and the label names the device,
  // so an iPad shows "Graphics: auto for this iPad" over a lit Fast button
  // instead of a Medium it never really ran.
  const DEVICE_WORD = DEVICE === "phone" ? "phone"
    : (DEVICE === "tablet" ? (/iPad|Macintosh/.test(navigator.userAgent || "") ? "iPad" : "tablet") : "machine");
  function syncTitlePresetUI() {
    const nearest = qLevel <= 1 ? "fast" : (qLevel >= 4 ? "best" : "medium");
    const auto = CBZ.qualityLocked === false && !!CBZ.qualityAuto;
    const buttons = document.querySelectorAll("[data-quality-preset]");
    for (let i = 0; i < buttons.length; i++) {
      const active = buttons[i].getAttribute("data-quality-preset") === nearest;
      buttons[i].classList.toggle("active", active);
      buttons[i].classList.toggle("auto", active && auto);
      buttons[i].setAttribute("aria-pressed", active && !auto ? "true" : "false");
    }
    const labels = document.querySelectorAll("#qualityPreset .quality-preset-label");
    for (let i = 0; i < labels.length; i++) {
      labels[i].textContent = auto ? (DEVICE_AUTO ? "Graphics: auto for this " + DEVICE_WORD : "Graphics: auto") : "Graphics";
    }
  }

  // ONE setQualityLevel for both manual surfaces (pause slider + settings
  // panel): pins the tier, disables auto (qualityAuto=false is what the
  // sampler checks), persists, and never exceeds the live host-aware ceiling.
  function setQualityLevel(n) {
    n = Math.max(0, Math.min(QUALITY.length - 1, n | 0));
    n = Math.min(n, topTier());
    qLevel = n;
    titlePreset = n <= 1 ? "fast" : (n >= 4 ? "best" : "medium");
    CBZ.qualityAuto = false;
    try {
      localStorage.setItem("cbz_qualityLevel", String(n));
      // A fine-grained Settings choice (tiers 1 or 3 included) must not be
      // overwritten by an older three-button preset on the next reload.
      if (!applyingTitlePreset) localStorage.removeItem("cbz_qualityPreset");
      localStorage.setItem("cbz_qualityDevice", DEVICE);
    } catch (e) {}
    CBZ.qualityDeviceAuto = false;
    dynRes = 1; resNoShed = 0; resNoGive = 0; resShedFails = 0; resGiveFails = 0; resUnbought = 0;
    applyQuality();
    return qLevel;
  }
  CBZ.setQualityLevel = setQualityLevel;
  CBZ.qualityLabels = QUALITY_LABELS;
  CBZ.syncQualityPresetUI = syncTitlePresetUI;
  CBZ.setQualityPreset = function (id) {
    if (TITLE_PRESETS[id] == null) id = "medium";
    titlePreset = id;
    CBZ.qualityLocked = true;
    let level;
    applyingTitlePreset = true;
    try { level = setQualityLevel(TITLE_PRESETS[id]); }
    finally { applyingTitlePreset = false; }
    try { localStorage.setItem("cbz_qualityPreset", id); localStorage.setItem("cbz_qualityDevice", DEVICE); } catch (e) {}
    CBZ.qualityDeviceAuto = false;
    try {
      window.dispatchEvent(new CustomEvent("cbzqualitypreset", { detail: { id: id, level: level } }));
    } catch (e) {}
    return level;
  };
  // Owner-facing shadow override (auto|off|low|high) — re-applies live so a
  // settings toggle or console call takes effect without a reload. applyQuality
  // (hoisted below) owns the actual sun.castShadow / mapSize write.
  CBZ.setShadowMode = function (mode) {
    CBZ.CONFIG = CBZ.CONFIG || {};
    CBZ.CONFIG.CITY_SHADOW_MODE = mode;
    try { applyQuality(); } catch (e) { console.error("[setShadowMode]", e); }
    return CBZ.CONFIG.CITY_SHADOW_MODE;
  };

  // ---- QUALITY-V2 (smarter FEEL-aware tier control) -----------------------
  // Gated behind CBZ.qualityV2 (default ON). When OFF we retain the legacy
  // visible-frame sampler, with the same background-visibility safety guard.
  // V2 fixes three things the old sampler got wrong for FEEL:
  //
  //   1) TRUE frame time. loop.js calls sampleFPS(dt) with the WORLD dt, which
  //      is clamped to 0.05 and further scaled by hit-stop/slow-mo. Under load
  //      (~0.2s/frame) that clamp makes the sampler think every frame is 50ms
  //      (= "20fps") no matter how bad it really is — so it can't tell a 5fps
  //      grind from a 20fps one and reacts to a LIE. V2 instead times its OWN
  //      performance.now() gaps between calls = the real wall-clock frame time.
  //
  //   2) STEADY BEATS SPIKY. A session whose MEAN fps looks ok but whose frames
  //      are spiky feels worse than a steady lower fps (frame-time consistency,
  //      not average, is what reads as smooth — Martin Fuller / Doug Binks DRS
  //      notes; askagamedev). V2 adds a step-DOWN trigger on the window's p95
  //      frame time (we reject the single worst outlier so a lone GC/upload
  //      hitch never nukes a tier), independent of the mean.
  //
  //   3) HOSTING COSTS. When this client is the elected sim-host it carries the
  //      whole NPC/traffic/physics world for the guests too — measurably more
  //      load than solo. V2 caps the eligible TOP tier one notch lower while
  //      hosting so a demo doesn't tank the host. Re-evaluated every window, so
  //      a mid-session host promotion/demotion (networld becomeHost) is handled
  //      with NO net hook here. Solo (net inactive → isHost()===false) is never
  //      biased — full fidelity preserved.
  //
  // React on a SHORTER window (0.5s) so a real slump is caught fast; keep the
  // up-step hysteresis STRONG (need several good windows) + a brief cooldown
  // after any down-step so we never ping-pong (DRS oscillation is itself felt
  // as stutter — ktcplay/Apex). Nothing here touches population, AI, sim dt or
  // any net hook: only the pre-existing pr/shadow/crowd-render/pedLOD knobs.
  if (CBZ.qualityV2 === undefined) CBZ.qualityV2 = true;

  // ---- MANUAL QUALITY LOCK (src/systems/settings.js) -----------------------
  // The settings panel lets a player pick a fixed tier instead of letting the
  // V2/legacy sampler drive it. CBZ.qualityLocked is the ONLY new piece of
  // state needed for that: when true, sampleFPS() below returns immediately
  // before touching qLevel, so a manual pick sticks until the player flips
  // back to Auto. CBZ.setQualityLevel is the
  // single entry point settings.js calls — it owns the qLevel write + the
  // applyQuality() call so the panel never has to poke qLevel directly.
  if (CBZ.qualityLocked === undefined) CBZ.qualityLocked = false;
  // (setQualityLevel is defined once above — shared by the pause slider and
  // the settings panel; it already clamps to the host-aware ceiling.)
  CBZ.getQualityLevel = function () { return qLevel; };
  CBZ.qualityTierCount = QUALITY.length;

  // host-aware eligible-top-tier cap. Live-evaluated so promotion is handled.
  function topTier() {
    // Hosting is measured by the same frame sampler as everything else. A good
    // GPU must not be denied Best quality merely because this client is host.
    // The player's own pick may be Best on any device; AUTO stops at the device
    // ceiling (a tablet never auto-climbs past Balanced, a phone past Fast).
    return (CBZ.qualityLocked === false && CBZ.qualityAuto) ? AUTO_TOP : QUALITY.length - 1;
  }
  CBZ.qualityTopTier = topTier; // exposed so the settings panel can grey out / cap its slider

  // ---- shadow-frustum info (for core/daynight.js's texel-snapped re-centering)
  // The ortho frustum's world-space WIDTH changes at runtime (city/mode.js and
  // modes/survival.js both widen it for their arenas), so this reads the LIVE
  // camera rect rather than caching the boot-time value — texel size must track
  // whatever frustum is actually active this frame. Returns a reused object
  // (called once/frame from onAlways(2); no allocation churn).
  const _shadowInfo = { width: 140, mapSize: 2048, texel: 140 / 2048 };
  CBZ.shadowFrustumInfo = function () {
    const cam = sun.shadow && sun.shadow.camera;
    const width = cam ? (cam.right - cam.left) : _shadowInfo.width;
    const mapSize = sun.shadow.mapSize.x || _shadowInfo.mapSize;
    _shadowInfo.width = width;
    _shadowInfo.mapSize = mapSize;
    _shadowInfo.texel = width / mapSize;
    return _shadowInfo;
  };

  function syncSliderUI() {
    const slider = document.getElementById("qualitySlider");
    const label = document.getElementById("qualityCurrentLabel");
    if (slider) slider.value = qLevel;
    if (label) label.textContent = QUALITY_LABELS[qLevel];
    syncTitlePresetUI();
  }

  // ---- quality-change listener bus ----------------------------------------
  // Systems with tier-dependent state that can't just read CBZ.qScale live
  // every frame (fog ranges, InstancedMesh counts, receiveShadow flips…)
  // register here and get called after every tier change. Fired once at boot
  // too (via the applyQuality() below), so late registrants should self-apply
  // on registration if they need boot-time state.
  const qListeners = [];
  if (Array.isArray(CBZ._pendingQualityListeners)) {
    for (let i = 0; i < CBZ._pendingQualityListeners.length; i++) qListeners.push(CBZ._pendingQualityListeners[i]);
    CBZ._pendingQualityListeners.length = 0;
  }
  CBZ.onQualityChange = function (fn) { qListeners.push(fn); try { fn(qLevel); } catch (e) {} };

  // ---- DYNAMIC RESOLUTION ---------------------------------------------------
  // dynRes multiplies the tier's pixel ratio. The governor in sampleFPS moves
  // it (fill-rate relief with no shader recompile, no rebuilt shadow map, no
  // change to what is in the world) BEFORE it may drop a whole tier. Only ever
  // <= 1: it sheds pixels under load and returns them when there is headroom;
  // it never supersamples past the tier. What a tier's ratio is, the cap on
  // pixels and the floor the governor may reach are config.js pixelPlan's.
  let dynRes = 1;
  const PLAN = CBZ.pixelPlan;
  const DPR = devicePixelRatio || 1;   // read once, as the tier table always did
  function machine() { return PLAN.machine({ dpr: DPR }); }
  function setRenderScale() {
    const m = machine();
    // (PHONE_HD or a tier can move the floor under a scale already shed)
    dynRes = Math.max(dynRes, PLAN.scaleFloor(m, qLevel));
    const pr = PLAN.ratio(m, qLevel, dynRes);
    CBZ.dynResScale = dynRes;
    // Only reallocate the WebGL drawing buffer (setPixelRatio calls setSize
    // internally in Three r187) when the ratio genuinely moves enough to matter.
    if (Math.abs(renderer.getPixelRatio() - pr) >= 0.04) renderer.setPixelRatio(pr);
  }
  CBZ.refreshRenderScale = setRenderScale;

  /* ---- THE PIXEL GOVERNOR -------------------------------------------------
     Pixels are shed first and given back first, on every machine. On a phone
     under PHONE_HD (config.js pixelPlan) the governor also CHECKS ITS WORK,
     because a phone downtown is usually waiting on its main thread, not its
     GPU, and the old governor could not tell: it shed to the floor for no
     frames gained and then waited for a frame rate that never came to give
     them back, so the owner looked at the floor (pixel ratio 1.0, stretched 3x).
       shed    below RES_DOWN, or short of RES_UP while the main thread is not
               the limit: in ONE step sized to the shortfall (to 75% of the
               scale at most), so a phone that cannot carry the ceiling is off
               it in the first window.
       verdict the next full window. If the rate did not rise 6% and the main
               thread is pressed, pixels are not what is slow: they go back
               and shedding stops (20 s, doubling to 5 min; sooner if the rate
               falls a fifth further, the thread eases, or the rate recovers).
               With the thread NOT pressed one such step proves nothing (the
               load may have grown meanwhile) and it stands; two running mean
               the GPU's time is not in its pixels (geometry), and both go
               back: the tier is the lever then, not the picture.
       a steady 30 is the display's cap, EXCEPT when the main thread sat idle a
               whole refresh in every frame: then the GPU may be what holds it
               at 30, and only the floor can say. One step to the floor; still
               30 means a real cap, and everything comes back for a minute or
               more.
       give    with headroom (RES_UP), under a 30 cap, or while the main thread
               is what a frame waits for (more pixels are then free): a tenth
               at a time after two good windows. Each step is judged too: a
               rate that fell 6% takes it back and waits (12 s, doubling to
               a minute: short, because the wait is also how long a passing
               load keeps the pixels down after it has gone).
     The rate all of this reads is the window's WITHOUT its two longest
     frames: this game stalls on streaming, and a stall is not fill rate.
     Two readings of the main thread, both from core/loop.js's CBZ.frameWorkMs
     against the time between frames: `pressed` (it worked two thirds of the
     time: the thread is the limit) and `idle` (a mean 16 ms unspent, a whole
     60 Hz refresh: a frame at 30 was not waiting for the thread). Neither
     is trusted alone; every step they prompt is judged by the frame rate
     that follows it. */
  // (declared here, above the first applyQuality(): it clears resPend)
  const RES_DOWN = MOBILE ? 45 : 52;
  const RES_UP = MOBILE ? 54 : 58;     // (a desktop's is V_FPS_UP, the rate a tier needs too)
  const RES_SPARE_MS = 16, RES_BUSY = 0.65;
  const RES_SETTLE = 500;      // ms of frames ignored after a step under PHONE_HD (the reallocation's own hitch); 1500 elsewhere, as it was
  let _work = 0, _workN = 0;   // main-thread ms this window, and the frames that reported it
  let resPend = null;          // the step just taken: { shed, from, rate, capped, at }
  let resNoShed = 0, resNoShedRate = 0, resNoShedEases = false, resShedFails = 0;   // "pixels are not what is slow here": until, at what rate, ends when the thread eases, times running
  let resUnbought = 0, resUnboughtFrom = 1;   // sheds running that bought nothing with the thread not pressed, and the scale before the first
  let resNoGive = 0, resGiveFails = 0;                     // "that was too many pixels": until, times running
  const resLog = [];           // the last steps, for CBZ.pixelState()
  /* THE PICTURE CHANGES SIZE WHEN THE CARD HAS NOTHING IN HAND. New buffers are not given out before what was drawn into the
     old ones is done, and the page waits for that: 41 ms in the middle of a walk (looks/tour/f2, 24 Dec 2026), and it was the
     card that was behind, or it would not have come to this. So the change is made at the beginning of a step in which the card
     has nothing left to do (core/loop.js cardFree), the page is not behind either, and the step before was no long one: four
     seconds it waits for such a one, and what is asked for meanwhile is one change with it. Nothing is judged before it is made. */
  let resize = null, stepWas = 0, stepAt = 0;
  const RESIZE_WAIT = 4000;
  function resizeSoon(settleMs) {
    const m = machine(), want = Math.max(dynRes, PLAN.scaleFloor(m, qLevel));
    const pr = PLAN.ratio(m, qLevel, want);
    if (Math.abs(renderer.getPixelRatio() - pr) < 0.04) { CBZ.dynResScale = want; return; }
    if (resize) resize.ms = settleMs; else resize = { t: performance.now(), ms: settleMs };
  }
  function resizeTick() {
    const Q = resize, now = performance.now(), free = !CBZ.cardFree || CBZ.cardFree();
    const calm = free && !(CBZ.stepLoad && CBZ.stepLoad() > 0) && stepWas < 34 && !(+CBZ.frameWorkMs > 20);
    // Never force a Metal/ANGLE backbuffer reallocation on top of an active GPU
    // queue in live play — wait until the card is free (or at least non-stalled).
    if (!calm) {
      if (!free && CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) return;
      if (now - Q.t < RESIZE_WAIT) return;
    }
    resize = null; setRenderScale(); const t = performance.now() + Q.ms; if (!(qualitySettlingUntil > t)) qualitySettlingUntil = t;
  }
  /* NOT TO AND FRO. Thirty-one changes in a tour of 140 seconds (looks/tour/bl4), each 10 to 36 ms: a crowd came, the pixels
     went; it passed, they came back. So a change is followed by four seconds of none, and every turn within forty seconds of
     the last change doubles that, to a minute; a minute and a half of peace and it is four again. A picture well below its
     rate need wait only a third of it. */
  const DWELL = 4000; let resDwell = DWELL, resAt = -1e9, resDir = 0;
  function resMay(now, urgent) { return !resize && now - resAt >= (urgent ? resDwell / 3 : resDwell); }
  function resTurn(now, from, to) {
    const dir = to > from ? 1 : to < from ? -1 : 0; if (!dir) return;
    if (now - resAt > 90000) resDwell = DWELL;
    else if (resDir && dir !== resDir && now - resAt < Math.max(40000, resDwell * 1.5)) resDwell = Math.min(60000, resDwell * 2);
    resDir = dir; resAt = now;
  }
  function resStep(to, now, settleMs, rate, why) {
    const from = dynRes, r3 = function (v) { return Math.round(v * 1000) / 1000; };
    dynRes = to; resTurn(now, from, to);
    resizeSoon(settleMs);
    qualitySettlingUntil = now + settleMs;
    resLog.push({ t: Math.round(now / 100) / 10, from: r3(from), to: r3(dynRes), pr: renderer.getPixelRatio(), fps: Math.round(rate * 10) / 10, why: why });
    if (resLog.length > 16) resLog.shift();
  }

  /* A PHONE'S SUN CASTS FOR A WHOLE LIFE OR NOT AT ALL. Whether it does is in every lit program,
     so the tier that brought it forty seconds into play brought sixty new programs with it, and a
     shadow under everybody where there had been none. In play the governor still moves the pixels, the
     fog and the people; what it saw of this phone is written down, and the next life begins with it,
     decided before the world is built (systems/state.js present), so its programs are made behind the
     card. Without the shadow: three quarters of a minute at full rate and full pixels, and the next one
     has it. With it: a dozen seconds under forty a second, and the next six do without.
     The first life has none. ?cfg_SHADOW_SWITCH_PLAY=1: with the tier, in play, as it was. */
  const SUN_KEY = "cbz_phoneSun", SUN_HELD_S = 45, SUN_BAD_S = 12, SUN_REST = 6;
  let lifeSun = false, sunHeld = 0, sunBad = 0;
  if (CBZ.CONFIG.SHADOW_SWITCH_PLAY == null) CBZ.CONFIG.SHADOW_SWITCH_PLAY = DEVICE !== "phone";
  function sunNote(v) { try { if (v === undefined) return parseInt(localStorage.getItem(SUN_KEY), 10) || 0; localStorage.setItem(SUN_KEY, String(v)); } catch (e) {} return 0; }
  function sunKept() { return DEVICE === "phone" && !CBZ.CONFIG.SHADOW_SWITCH_PLAY && CBZ.qualityAuto && !CBZ.qualityLocked; }
  lifeSun = DEVICE === "phone" && sunNote() === 1;
  CBZ.sunForLife = function (born) {                          // before a world is built (born: for a new life in it)
    if (DEVICE !== "phone") return;
    const n = sunNote();
    if (n < 0 && born) sunNote(n + 1);
    sunHeld = sunBad = 0;
    const was = lifeSun; lifeSun = n === 1;
    if (lifeSun !== was && sunKept()) applyQuality();
  };
  function sunLearn(fps, spiky, capped) {                     // (once a window of play)
    if (!sunKept()) return;
    if (lifeSun) { if (fps < 40 && !capped) { if ((sunBad += V_WIN) >= SUN_BAD_S) sunNote(-SUN_REST); } else sunBad = Math.max(0, sunBad - V_WIN / 2); return; }
    if (qLevel >= 1 && dynRes >= 1 && fps >= V_FPS_UP - 2 && !spiky) { if ((sunHeld += V_WIN) >= SUN_HELD_S && sunNote() === 0) sunNote(1); }
    else sunHeld = Math.max(0, sunHeld - V_WIN);
  }

  function applyQuality() {
    const q = QUALITY[qLevel];
    CBZ.qualityLevel = qLevel;
    // Publish the render-realism budget BEFORE the listener fan-out below, so
    // every gfx listener (core/gfx.js, world/materials.js) reads this tier's
    // row rather than the previous one on the frame the tier changes.
    CBZ.gfxTier = GFX[qLevel] || GFX[2];
    syncSliderUI();
    CBZ.crowdRenderBudget = q.crowd;
    if (CBZ.refreshCrowdBudget) CBZ.refreshCrowdBudget();
    CBZ.pedLOD = q.ped;
    if (CBZ.refreshPedLOD) CBZ.refreshPedLOD();
    if (CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) resizeSoon(1500); else setRenderScale();
    // Three r128 setPixelRatio() already reapplies the cached logical size.
    // A second setSize() repeated the drawing-buffer reset/allocation work.
    // Shadow policy: the quality tier sets the baseline (tier 0 kills the sun
    // shadow outright — a full shadow-map render every frame is the single
    // biggest GPU cost, way more impactful than shrinking its resolution). The
    // owner-facing CBZ.CONFIG.CITY_SHADOW_MODE then OVERRIDES it without dropping
    // the whole tier, so shadows can be tuned in isolation (the #2 GPU cost per
    // the round-3 teardown). Keep the PCFSoft type fixed — flipping shadowMap.type
    // at runtime would force a recompile of every material (39k of them).
    let wantShadow = q.sunShadow !== false, wantMap = q.shadow;
    const kept = sunKept();
    if (kept) { wantShadow = lifeSun; wantMap = QUALITY[1].shadow; }
    const smode = CBZ.CONFIG && CBZ.CONFIG.CITY_SHADOW_MODE;
    if (smode === "off") wantShadow = false;
    else if (smode === "low") { wantShadow = true; wantMap = Math.min(wantMap, 1024); }
    else if (smode === "high") { wantShadow = true; wantMap = Math.max(2048, wantMap); }
    if (wantShadow && sun.shadow.mapSize.x !== wantMap) {
      sun.shadow.mapSize.set(wantMap, wantMap);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    sun.shadow.radius = (kept ? GFX[1].shadowRadius : CBZ.gfxTier && CBZ.gfxTier.shadowRadius) || 1.0;
    // (in play, through the warm: the switch is in every program's key, core/fxwarm.js shadowFlipWarm)
    // (always handed over in play, even unchanged: a newer tier cancels a pending switch)
    if (CBZ.game && CBZ.game.state === "playing" && CBZ.shadowFlipWarm) CBZ.shadowFlipWarm(sun, wantShadow);
    else sun.castShadow = wantShadow;
    if (!wantShadow && !sun.castShadow && sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true);
    else renderer.shadowMap.needsUpdate = true;
    // per-tier draw distance: city fog range + the farcull radius. Published
    // as plain numbers: core/sight.js turns cityFogFar into the fog the city
    // draws (city/mode.js writes scene.fog from it every frame, so nothing is
    // written to the fog here) and core/farcull.js reads cityCullRadius every
    // sweep. Survival/prison fog is owned per-frame by their own overrides.
    CBZ.cityFogFar = q.fog;
    // (a phone changes to the far copy of a building sooner: past 200 m on a
    // screen 390 points wide the trim of a real one is under a pixel, and
    // seventeen of them across the bay were 370,000 triangles)
    CBZ.cityCullRadius = CBZ.deviceClass === "phone" ? Math.round(q.cull * 0.77) : q.cull;
    resPend = null;   // (the next window's frame rate is the new tier's, not a pixel step's)
    for (const fn of qListeners) { try { fn(qLevel); } catch (e) { console.error("[quality listener]", e); } }
    const stamp = typeof performance !== "undefined" ? performance.now() : Date.now();
    qualitySettlingUntil = stamp + 800;
  }
  applyQuality();
  // Release shadow-map VRAM immediately once a deferred shadowFlipWarm() commits castShadow = false.
  if (CBZ.onAlways) {
    CBZ.onAlways(1.3, function () {
      if (!sun.castShadow && sun.shadow && sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    });
  }

  const titleButtons = document.querySelectorAll("[data-quality-preset]");
  for (let i = 0; i < titleButtons.length; i++) {
    titleButtons[i].addEventListener("click", function () {
      CBZ.setQualityPreset(this.getAttribute("data-quality-preset"));
    });
  }
  syncTitlePresetUI();

  // rolling FPS sampler with hysteresis (no quality ping-pong)
  const WARMUP_S = MOBILE ? 3.5 : 5.0;
  let _accum = 0, _frames = 0, _window = 0, _good = 0, _warmup = WARMUP_S, _wasPlaying = false;
  CBZ.resetQualityWarmup = function (sec) {
    _warmup = Math.max(_warmup, sec != null ? +sec : WARMUP_S);
    _accum = 0; _frames = 0; _window = 0; _good = 0; _work = 0; _workN = 0; resPend = null;
    _vWorst = 0; _v2nd = 0; _vBadRun = 0; _vSpikeRun = 0; _vLongRun = 0; _vEmergencyRun = 0; _vPrev = 0;
  };

  // V2 state: true-frame-time timing + per-window spike tracking + cooldown.
  // _vPrev is the wall-clock timestamp of the previous sampleFPS call; the gap
  // between calls IS the true frame time (loop.js calls us once per frame, near
  // the top, BEFORE the world updates — so this is the full real frame delta).
  const V_WIN = 0.75;         // s — enough frames to distinguish load from a hitch
  const V_FPS_DOWN = 50;      // mean-fps step-down threshold (matches old 50)
  const V_FPS_UP = 58;        // mean-fps step-up threshold (matches old 58)
  const V_GOOD_NEED = 4;      // up-step needs 4 good 0.75s windows (~3s) — strong
                              // hysteresis so we rise cautiously, never twitchy
  const V_SPIKE_MS = MOBILE ? 90 : 48; // p95 frame-time over this = "spiky" → step down
                                       // even if the mean looks fine (steady beats spiky)
  const V_SPIKE_NEED = MOBILE ? 2 : 3; // need persistent spike windows so transient
                                       // asset/shader streams never strip desktop tiers
  let _vPrev = 0;             // performance.now() of last call (0 = uninit)
  let _vWorst = 0, _v2nd = 0; // worst + 2nd-worst true frame ms this window
                              // (p95 ≈ 2nd-worst → the single outlier is ignored)
  let _vCool = 0;             // step-up cooldown (windows) after any step-down
  let _vSpikeRun = 0;         // consecutive spiky windows
  let _vBadRun = 0;           // sustained mean-load windows (one is never enough)
  let _vEmergencyRun = 0;     // very-low-fps windows before tier 0 is allowed
  let _vLongRun = 0;          // consecutive visible >250ms frames (real severe load)

  function resetVWindow(resetPrev) {
    _accum = 0; _frames = 0; _window = 0; _vWorst = 0; _v2nd = 0; _work = 0; _workN = 0;
    // (a pause, a hidden tab: a pixel step taken before it cannot be judged after it)
    if (resetPrev) { _vPrev = 0; resPend = null; }
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", function () {
      resetVWindow(true);
      _vBadRun = 0; _vEmergencyRun = 0; _vSpikeRun = 0; _vLongRun = 0; _good = 0;
    });
  }

  function sampleFPS(dt) {
    // manual pin — user's choice, no auto-adjustment. Two flags feed this:
    // qualityAuto=false (pause-screen slider) and qualityLocked=true (settings
    // panel); either one wins over the auto-tuner.
    if (!CBZ.qualityAuto || CBZ.qualityLocked) return;
    // Only frames of actual PLAY say anything about the world's cost. The
    // title card and pause menus draw a fraction of it: sampled there, an
    // iPad would climb to Balanced before the city is even built, and the
    // build reads tier-scaled budgets (population, traffic, grass) then.
    if (CBZ.game && CBZ.game.state !== "playing") {
      _wasPlaying = false;
      resetVWindow(true);
      _vBadRun = 0; _vEmergencyRun = 0; _vSpikeRun = 0; _vLongRun = 0; _good = 0;
      return;
    }
    if (!_wasPlaying) {
      _wasPlaying = true;
      // Give shader compilation, scenery cell splitting, and first uploads a
      // full grace window so startup hitches never strip desktop tiers/shadows.
      _warmup = WARMUP_S;
      resetVWindow(true);
      _vBadRun = 0; _vEmergencyRun = 0; _vSpikeRun = 0; _vLongRun = 0; _good = 0;
      return;
    }
    // Visibility is a correctness guard for both V2 and the opt-in legacy
    // sampler. Some browsers deliver sparse background callbacks; accumulating
    // those as render frames would manufacture a low-FPS window.
    if (typeof document !== "undefined" && document.visibilityState && document.visibilityState !== "visible") {
      resetVWindow(true);
      _vBadRun = 0; _vEmergencyRun = 0; _vSpikeRun = 0; _vLongRun = 0; _good = 0;
      return;
    }

    // ---- legacy path (flag off): original visible-frame timing --------------
    if (!CBZ.qualityV2) {
      if (_warmup > 0) { _warmup -= dt; return; } // ignore first 1.5s of upload jank
      _accum += dt; _frames++; _window += dt;
      if (_window < 1) return;
      const fps = _frames / _accum;
      _accum = 0; _frames = 0; _window = 0;
      if (fps < 50 && qLevel > 0) { qLevel--; applyQuality(); _good = 0; }
      else if (fps >= 58) { if (++_good >= 3 && qLevel < QUALITY.length - 1) { qLevel++; applyQuality(); _good = 0; } }
      else { _good = 0; }
      return;
    }

    // ---- V2 path : true frame time + p95 spike trigger + host bias ---------
    const now = (typeof performance !== "undefined") ? performance.now() : Date.now();
    if (_vPrev === 0) { _vPrev = now; return; }   // first call: no prior stamp
    let trueMs = now - _vPrev;                     // REAL wall-clock frame time
    _vPrev = now;
    // A tier's own drawing-buffer/shadow-map realloc must not feed back into
    // another downgrade. Likewise, a multi-second debugger/tab gap is not GPU
    // load (hidden documents were already rejected above).
    if (trueMs <= 0 || trueMs > 5000 || now < qualitySettlingUntil) {
      resetVWindow(false);
      _vLongRun = 0;
      return;
    }
    const trueDt = trueMs / 1000;
    if (resize) { resetVWindow(false); return; }   // (the last change is not made yet: what is measured is the old picture)

    // Advance warmup with a capped wall delta so a genuinely slow machine can
    // eventually leave warmup, without letting one loading pause consume it.
    if (_warmup > 0) { _warmup -= Math.min(trueDt, 0.25); resetVWindow(false); return; }

    // One 250-5000ms frame is a load/GC/debugger hitch and is ignored. Three in
    // succession while the document is visible is unambiguously sustained,
    // severe load; step only one tier, then let applyQuality's settle window
    // absorb the resize. This closes the old <4fps blind spot without allowing
    // a single hitch to cascade through quality levels.
    if (trueMs > 250) {
      resetVWindow(false);
      _vBadRun = 0; _vSpikeRun = 0; _good = 0;
      _vLongRun++;
      CBZ.qualityAutoStats = { fps: 1000 / trueMs, p95: trueMs, level: qLevel, longFrames: _vLongRun };
      if (_vLongRun >= (MOBILE ? 3 : 5) && qLevel > ((!MOBILE && !LOW_GPU) ? 1 : 0)) {
        qLevel--; applyQuality(); _vCool = 4; _vEmergencyRun = 0; _vLongRun = 0;
      }
      return;
    }
    _vLongRun = 0;

    _accum += trueDt; _frames++; _window += trueDt;
    const workMs = +CBZ.frameWorkMs;   // the frame that just ended (core/loop.js)
    if (workMs >= 0) { _work += Math.min(workMs, trueMs); _workN++; }
    // track worst + 2nd-worst frame this window for a cheap p95 (no array)
    if (trueMs > _vWorst) { _v2nd = _vWorst; _vWorst = trueMs; }
    else if (trueMs > _v2nd) { _v2nd = trueMs; }

    if (_window < V_WIN) return;
    const fps = _frames / _accum;
    const p95 = (_frames >= 4) ? _v2nd : 0;  // need a few frames for p95 to mean
                                             // anything; else don't spike-trigger
    const top = topTier();                   // host-aware eligible ceiling (live)
    // the main thread's share of the window, known only if every frame reported
    const timed = _workN === _frames;
    const spare = timed ? (_accum * 1000 - _work) / _frames : -1;
    const busy = timed ? _work / (_accum * 1000) : -1;
    // the rate of the window without its two longest frames: a stall is not fill rate
    const coreFps = _frames > 6 ? (_frames - 2) / (_accum - (_vWorst + _v2nd) / 1000) : fps;
    // window done — reset accumulators
    _accum = 0; _frames = 0; _window = 0; _vWorst = 0; _v2nd = 0; _work = 0; _workN = 0;
    if (_vCool > 0) _vCool--;
    CBZ.qualityAutoStats = { fps, p95, level: qLevel, badWindows: _vBadRun, emergencyWindows: _vEmergencyRun, res: dynRes, spare, busy };

    // SPIKY? p95 frame time too high → the session reads as stutter even if the
    // mean is acceptable. Require it to persist (V_SPIKE_NEED) so a lone hitch
    // is forgiven; then step down once and arm the cooldown.
    const spiky = p95 > 0 && p95 > V_SPIKE_MS;
    if (spiky) _vSpikeRun++; else _vSpikeRun = 0;

    // 1) if we're above the host-aware ceiling, drop toward it immediately.
    if (qLevel > top) { qLevel--; applyQuality(); _good = 0; _vCool = 4; return; }

    // A display (or iOS Low Power Mode) that caps rAF at 30Hz delivers a
    // metronome-steady ~33ms. That is the ceiling, not load: shedding pixels
    // or tiers there would blur and strip the world for zero frames gained.
    const capped30 = fps > 27.5 && fps < 31.5 && p95 > 0 && p95 < 37;
    sunLearn(fps, spiky, capped30);
    const downFps = MOBILE ? 40 : V_FPS_DOWN;
    if (fps < downFps && !capped30) _vBadRun++; else _vBadRun = 0;
    if (fps < 22) _vEmergencyRun++; else _vEmergencyRun = 0;

    // 1b) PIXELS FIRST (THE PIXEL GOVERNOR, above). Off a phone: below ~45fps
    // (52 on desktop) shed 10% of the resolution per window down to the floor
    // before any tier is touched, and give it back 10% at a time after four
    // smooth windows.
    const M = machine(), V = PLAN.hd(M), dynMin = PLAN.scaleFloor(M, qLevel);
    const idle = spare >= RES_SPARE_MS, pressed = busy >= RES_BUSY;
    // (under PHONE_HD pixels are judged on the core rate: this game stalls on streaming, and a
    // window with a stall in it says nothing about how many pixels the GPU can carry)
    const rate = V ? coreFps : fps;
    // (and "below" reaches up to RES_UP unless the main thread is the limit: a GPU that makes 49
    // is dropping every fifth refresh, and one step of pixels makes it a steady 60)
    const below = rate < RES_DOWN || (V && rate < RES_UP && busy >= 0 && !pressed);
    if (resPend) {
      const pd = resPend;
      resPend = null;
      if (V && now - pd.at < 8000) {
        if (pd.shed) {
          const bought = rate >= pd.rate * 1.06 || rate >= RES_UP;
          let failed = false, back = pd.from, why = "shedding bought no frames and the main thread is the limit: pixels back";
          if (pd.capped) { failed = capped30; why = "still a steady 30 at the floor: the display's cap, pixels back"; }
          else if (bought) resUnbought = 0;
          else if (pressed) failed = true;
          else if (busy < 0) { failed = true; why = "shedding bought no frames: pixels back"; }   // (thread timing unknown: the rate alone decides)
          else {
            // the rate did not rise, yet the thread is not what is slow. Once proves nothing (the
            // load may have grown in the meantime). Twice running, the GPU's time is not in its
            // pixels (geometry, most likely): both steps back, and the tier is the lever.
            if (resUnbought++ === 0) resUnboughtFrom = pd.from;
            if (resUnbought >= 2) { failed = true; back = resUnboughtFrom; why = "two sheds bought no frames: the GPU's time is not in its pixels, pixels back"; }
          }
          if (failed) {
            resShedFails++; resUnbought = 0;
            resNoShed = now + Math.min(300000, (pd.capped ? 60000 : 20000) * Math.pow(2, resShedFails - 1));
            resNoShedRate = rate; resNoShedEases = !pd.capped && pressed;
            resStep(back, now, RES_SETTLE, rate, why);
            return;
          }
          if (bought) resShedFails = 0;
        } else if (rate < RES_UP && (rate < pd.rate * 0.94 || (pd.rate >= RES_DOWN && below && !capped30))) {
          resGiveFails++;
          resNoGive = now + Math.min(60000, 12000 * Math.pow(2, resGiveFails - 1));
          _good = 0; _vCool = Math.max(_vCool, 3);
          resStep(pd.from, now, RES_SETTLE, rate, "that was too many pixels: one step back");
          return;
        } else resGiveFails = 0;
      }
    }
    let held = false;
    if (V && now < resNoShed) {
      if (rate >= RES_UP) { resNoShed = 0; resShedFails = 0; }
      // (what it was learned from no longer holds: the rate fell a fifth further, or it was
      // learned from a pressed thread and the thread has eased)
      else if (rate < resNoShedRate * 0.8 || (resNoShedEases && busy >= 0 && !pressed)) resNoShed = 0;
      else held = true;
    }
    const atFloor = dynRes <= dynMin + (V ? 0.05 : 1e-3);
    const probe30 = V && capped30 && idle;
    if (!atFloor && !held && resMay(now, rate < RES_DOWN * 0.85) && below && (!capped30 || probe30)) {
      let next;
      if (!V) next = Math.max(dynMin, Math.round((dynRes - 0.1) * 100) / 100);
      else if (probe30) next = dynMin;
      else {
        next = Math.round(dynRes * Math.max(0.75, Math.min(0.92, Math.sqrt(rate / (RES_UP + 4)))) * 100) / 100;
        if (next < dynMin + 0.05) next = dynMin;
      }
      if (V) resPend = { shed: true, from: dynRes, rate: rate, capped: probe30, at: now };
      _good = 0; _vCool = Math.max(_vCool, 3);
      resStep(next, now, V ? RES_SETTLE : 1500, rate, probe30 ? "a steady 30 with the main thread idle: to the floor, to see" : (rate < RES_DOWN ? "below " + RES_DOWN : "short of " + RES_UP + " and the main thread is not the limit") + ": shed");
      return;
    }
    if (dynRes < 1 && (rate >= RES_UP || (V && (capped30 || pressed))) && !spiky && _vCool === 0 && !(V && now < resNoGive)) {
      if (resMay(now, false) && ++_good >= (V ? 2 : 4)) {
        let next = Math.min(1, Math.round((dynRes + 0.1) * 100) / 100);
        if (V && next > 0.95) next = 1;
        if (V) resPend = { shed: false, from: dynRes, rate: rate, at: now };
        _good = 0;
        resStep(next, now, V ? RES_SETTLE : 1500, rate, rate >= RES_UP ? "headroom: pixels back" : (capped30 ? "a steady 30: pixels back" : "the main thread is the limit: pixels back"));
      }
      return;
    }

    // 2) sustained mean load. Auto quality normally stops at Balanced: a
    // 30/40Hz display or CPU-bound draw stream should not destroy presentation
    // chasing an impossible 60. Fast is allowed below 28fps; the shadow-off
    // emergency tier requires four genuinely dire windows below 22fps. On a
    // phone/tablet the governor holds 40fps rather than 50 and may reach the
    // shadowless tier below 30 (only once resolution is already at its floor).
    let autoFloor = fps < 28 ? 1 : 2;
    if (!MOBILE && !LOW_GPU) autoFloor = (fps < 16 && _vEmergencyRun >= 8) ? 1 : 2;
    if (MOBILE) autoFloor = fps < 30 ? 0 : 1;
    if ((MOBILE || LOW_GPU) && fps < 22 && _vEmergencyRun >= 4) autoFloor = 0;
    // (pixels are spent at the floor, and also where they were shown not to be what is slow)
    const resSpent = atFloor || fps < 20 || held;
    if (_vBadRun >= 2 && qLevel > autoFloor && resSpent) {
      // Keep the shed scale rather than bouncing dynRes back up and immediately
      // re-triggering another backbuffer reallocation freeze; the headroom path
      // returns pixels once frame rate recovers.
      qLevel--; applyQuality(); _good = 0; _vSpikeRun = 0; _vCool = 4; _vBadRun = 0;
      return;
    }

    // 3) steady-beats-spiky: sustained p95 spikes → shed a tier even if mean ok.
    if (_vSpikeRun >= V_SPIKE_NEED && qLevel > 2) {
      qLevel--; applyQuality(); _good = 0; _vSpikeRun = 0; _vCool = 6; return;
    }

    // 4) headroom → step UP, but only when smooth (mean high AND not spiky),
    //    not during the post-down cooldown, never above the host-aware ceiling,
    //    and never ahead of the pixels: a machine that cannot have all of this
    //    tier's does not get the next tier's world.
    if (fps >= V_FPS_UP && !spiky && _vCool === 0) {
      if (++_good >= V_GOOD_NEED && qLevel < top && dynRes >= 1) { qLevel++; applyQuality(); _good = 0; }
    } else {
      _good = 0;
    }
  }

  CBZ.sampleFPS = function (dt) { const t = performance.now(); stepWas = t - stepAt; stepAt = t; if (resize) resizeTick(); sampleFPS(dt); };

  /* What is being drawn and why, in one read-only call: the real drawing
     buffer and its sample count, the megabytes those come to, this tier's
     ceiling and floor, and where the pixel governor stands. */
  CBZ.pixelState = function () {
    const m = machine(), cv = renderer.domElement || {}, now = typeof performance !== "undefined" ? performance.now() : Date.now();
    let samples = 0, antialias = null;
    try { const gl = renderer.getContext(); samples = gl.getParameter(gl.SAMPLES) | 0; antialias = !!gl.getContextAttributes().antialias; } catch (e) {}
    const w = cv.width | 0, h = cv.height | 0, floor = PLAN.scaleFloor(m, qLevel), st = CBZ.qualityAutoStats || {};
    const r1 = function (v) { return Math.round(v * 10) / 10; };
    return {
      device: DEVICE, dpr: DPR, css: [m.w, m.h], hd: PLAN.hd(m), tier: qLevel, auto: !!CBZ.qualityAuto && !CBZ.qualityLocked,
      pixelRatio: renderer.getPixelRatio(), buffer: [w, h], megapixels: Math.round(w * h / 1000) / 1000,
      samples: samples, antialias: antialias, bootAA: CBZ.bootAA || null, bufferMB: r1(PLAN.bytes(w * h, samples) / 1048576),
      ceiling: PLAN.ratio(m, qLevel, 1), floor: PLAN.ratio(m, qLevel, floor), scale: Math.round(dynRes * 1000) / 1000, scaleFloor: Math.round(floor * 1000) / 1000,
      governor: {
        dwellS: Math.round(resDwell / 1000),
        fps: st.fps != null ? r1(st.fps) : null, p95: st.p95 != null ? r1(st.p95) : null,
        spareMs: st.spare >= 0 ? r1(st.spare) : null, busy: st.busy >= 0 ? Math.round(st.busy * 100) / 100 : null,
        judging: resPend ? (resPend.shed ? "a shed" : "a give") : null,
        noShedForS: Math.max(0, Math.round((resNoShed - now) / 1000)), shedFails: resShedFails,
        noGiveForS: Math.max(0, Math.round((resNoGive - now) / 1000)), giveFails: resGiveFails,
        steps: resLog.slice(-8),
      },
    };
  };

  // The pause-card quality slider was removed — systems/settings.js's panel is
  // the single performance surface and drives setQualityLevel directly.
  // syncSliderUI() above self-no-ops with the DOM gone.
})();
